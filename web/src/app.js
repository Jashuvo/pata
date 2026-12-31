// The app's state: tabs, history, which file is showing, and keeping it in step with the disk.
import { Doc, MAX_BYTES } from './doc.js';
import { record, remember, prefs } from './store.js';
import { basename, isInside, splitTarget, resolve, READABLE } from './path.js';
import { $, toast, plural, h, copyText, ask } from './ui.js';
import { linkOf } from './enhance.js';

const READ_AFTER = 4000; // a file counts as read once it has been on screen this long
const DRAWN = 2;          // files kept drawn, the one on screen included. Other tabs hold only a path, and are read again when you go back

export class App extends EventTarget {
  constructor(host, library) {
    super();
    Object.assign(this, { host, library, tabs: [], at: -1, docs: new Map(), doc: null, kept: new Map(), stage: $('#stage') });
    this.stage.addEventListener('scroll', () => { this.scrolled ??= requestAnimationFrame(() => { this.scrolled = null; this.onScroll(); }); }, { passive: true });
    this.stage.addEventListener('scroll', e => { if (e.target !== this.stage) this.edge(e.target); }, { passive: true, capture: true });
    this.stage.addEventListener('scrollend', e => { if (e.target === this.stage) this.arrive(); });
    for (const t of ['wheel', 'pointerdown', 'keydown']) document.addEventListener(t, e => { if (!e.key || /^( |Arrow|Page|Home|End)/.test(e.key)) this.going = null; }, { passive: true, capture: true }); // the reader took over
  }
  say(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
  get tab() { return this.tabs[this.at] ?? null; }

  // Opening ------------------------------------------------------------------
  async open(path, { line, frag, words, newTab = false, quiet = false } = {}) {
    if (!path) return false;
    const existing = this.tabs.findIndex(t => t.path === path);
    let doc;
    try { doc = await this.load(path); } catch (e) {
      if (!quiet) toast(why(e, path));
      return false;
    }
    if (existing >= 0) this.at = existing;
    else if (newTab || !this.tab) { this.tabs.splice(this.at + 1, 0, { path, back: [], next: [] }); this.at += 1; }
    else { const t = this.tab; t.back.push({ path: t.path, line: this.line() }); t.next = []; t.path = path; }
    await this.show(doc, { line, frag, words });
    return true;
  }

  async load(path) {
    let doc = this.docs.get(path);
    if (doc) { this.docs.delete(path); this.docs.set(path, doc); return doc; }
    const s = await this.host.stat(path);
    if (s.folder) throw new Error('EISDIR');
    if (s.size > MAX_BYTES) throw new Error('EFBIG');
    const [{ text }, saved] = await Promise.all([this.host.read(path), record(path)]);
    const { folded = [], baseline = null, quiet = false, webImages = prefs.webImages } = this.kept.get(path) ?? {};
    this.kept.delete(path);
    doc = new Doc(this.host, path, { webImages });
    Object.assign(doc, { folded: new Set(folded), baseline, quiet });
    doc.stamp = s;
    doc.saved = saved;
    doc.marks = saved.marks ?? [];
    doc.allowTicks = () => this.allowTicks(doc);
    if (!doc.baseline && saved.readText != null && saved.readText !== text) doc.baseline = { kind: 'seen', label: 'since you last read it', text: saved.readText };
    await doc.draw(text);
    doc.addEventListener('marks', () => { remember(path, { marks: doc.marks.map(({ at, ...m }) => m) }); this.say('marks'); });
    for (const type of ['drawn', 'folded', 'changes', 'links', 'painted']) doc.addEventListener(type, () => this.doc === doc && this.say(type));
    doc.addEventListener('stale', () => { toast('The file changed on disk, so I left it alone.'); this.sync(doc); });
    this.docs.set(path, doc);
    this.trim(doc);
    return doc;
  }
  /** Lets go of the files drawn longest ago, and remembers what was folded, compared and allowed in them. */
  trim(coming = this.doc, most = DRAWN) {
    for (const [path, d] of this.docs) {
      if (this.docs.size <= most) break;
      if (d === coming || d === this.doc || d.builtIn || d.lost) continue;
      if (this.tabs.some(t => t.path === path)) this.kept.set(path, { folded: [...d.folded], baseline: d.baseline?.kind === 'seen' ? null : d.baseline, quiet: d.quiet, webImages: d.webImages });
      d.dispose();
      this.docs.delete(path);
    }
  }

  async show(doc, { line, frag, words } = {}) {
    if (this.doc && this.doc !== doc) this.leave();
    const first = this.doc !== doc;
    this.doc = doc;
    this.held = this.going = null;
    if (first) {
      this.stage.replaceChildren(doc.article);
      doc.repaint();
      this.fit();
    }
    this.save();
    document.body.classList.remove('at-home');
    this.say('show');
    const saved = doc.place ?? doc.saved.place;
    if (frag) this.jump(doc.find(frag), { flash: true });
    else if (line != null) this.toLine(line, { flash: true });
    else if (first && saved) this.toPlace(saved);
    else if (first) this.stage.scrollTop = 0;
    if (words) this.say('findwords', words);
    clearTimeout(this.reading);
    this.reading = setTimeout(() => this.read(doc), READ_AFTER);
    if (!doc.builtIn) remember(doc.path, { opened: Date.now(), title: doc.title, name: doc.name });
    this.onScroll();
  }
  /** Notes the text on screen as read. The marks for what changed stay until you leave or clear them. */
  read(doc) {
    doc.wasRead = true;
    if (!doc.builtIn && doc.text.length < 3_000_000) remember(doc.path, { readText: doc.text, readAt: Date.now() });
  }
  markRead() { const { doc } = this; if (!doc) return; this.read(doc); doc.compareWith(null); }
  leave() {
    const { doc } = this;
    clearTimeout(this.reading);
    if (!doc) return;
    this.keepPlace();
    if (doc.wasRead && !doc.builtIn && doc.baseline?.kind === 'seen') { doc.baseline = null; doc.showChanges(); }
    doc.wasRead = false;
  }

  home() { this.leave(); this.doc = null; document.body.classList.add('at-home'); this.say('home'); }
  closeTab(i = this.at) {
    if (!this.tabs[i]) return;
    if (i === this.at) this.leave();
    this.closed = this.tabs[i];
    this.tabs.splice(i, 1);
    const showing = i === this.at;
    if (i < this.at || this.at >= this.tabs.length) this.at -= 1;
    if (!this.tabs.length) { this.at = -1; this.doc = null; this.save(); this.home(); }
    else if (showing) { this.doc = null; this.goTab(this.at); }
    else { this.save(); this.say('tabs'); }
  }
  async goTab(i) {
    const t = this.tabs[i];
    if (!t) return;
    try { const doc = await this.load(t.path); this.at = i; await this.show(doc); } catch (e) { toast(why(e, t.path)); this.tabs.splice(i, 1); this.at = Math.min(this.at, this.tabs.length - 1); this.tabs.length ? this.goTab(Math.max(0, this.at)) : this.home(); }
  }
  async history(way) {
    const t = this.tab, from = way < 0 ? 'back' : 'next', to = way < 0 ? 'next' : 'back';
    if (!t || !t[from].length) return;
    const step = t[from].pop();
    try {
      const doc = await this.load(step.path);
      t[to].push({ path: t.path, line: this.line() });
      t.path = step.path;
      await this.show(doc, step.line == null ? {} : { line: step.line });
    } catch (e) { toast(why(e, step.path)); this.say('tabs'); }
  }
  save() {
    if (this.host.kind === 'mac') { prefs.tabs = this.tabs.map(t => t.path).filter(p => !this.docs.get(p)?.builtIn); prefs.at = this.at; }
    this.rewatch();
  }

  // Where you are ------------------------------------------------------------
  /** The first block still on screen, and how far through it the top edge is. */
  place() {
    const { doc, stage } = this;
    if (!doc?.blocks.length) return null;
    const top = stage.getBoundingClientRect().top + 24;
    const shown = doc.blocks.filter(b => !b.el.hidden);
    let lo = 0, hi = shown.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (shown[mid].el.getBoundingClientRect().bottom > top) hi = mid; else lo = mid + 1; }
    const b = shown[lo], r = b.el.getBoundingClientRect();
    return { line: b.start, part: r.height ? Math.min(1, Math.max(0, (top - r.top) / r.height)) : 0, el: b.el, head: b.src.slice(0, 80) };
  }
  line() { return this.place()?.line ?? 0; }
  get progress() {
    const { scrollTop, scrollHeight, clientHeight } = this.stage;
    return scrollHeight - clientHeight < 40 ? 1 : Math.min(1, scrollTop / (scrollHeight - clientHeight));
  }
  keepPlace() {
    this.arrive();
    const p = this.place();
    if (!p || !this.doc) return;
    this.doc.place = { line: p.line, part: p.part, head: p.head };
    if (!this.doc.builtIn) remember(this.doc.path, { place: this.doc.place, progress: this.progress });
  }
  toPlace({ line, part = 0, head }) {
    if (!line && !part) { this.stage.scrollTop = 0; return; }
    let b = this.doc.blockAtLine(line);
    if (head && b && b.src.slice(0, 80) !== head) b = this.doc.blocks.find(x => x.src.slice(0, 80) === head) ?? b; // the file grew above it
    if (!b) return;
    const go = () => { const r = b.el.getBoundingClientRect(); this.stage.scrollTop += r.top - this.stage.getBoundingClientRect().top - 24 + r.height * part; };
    go();
    requestAnimationFrame(go); // once more, when heights are known
  }
  jump(node, { flash = false, smooth = false, center = false } = {}) {
    if (!node) return;
    this.doc.reveal(node);
    const go = behavior => {
      const r = node.getBoundingClientRect(), s = this.stage.getBoundingClientRect();
      this.stage.scrollTo({ top: this.stage.scrollTop + r.top - s.top - (center ? Math.max(28, (s.height - r.height) / 2.4) : 28), behavior });
    };
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.going = null;
    if (smooth && !calm) { go('smooth'); this.going = { node, land: () => go('instant') }; this.onScroll(); }
    else { go('instant'); requestAnimationFrame(() => go('instant')); }
    if (flash) { node.classList.remove('flash'); void node.offsetWidth; node.classList.add('flash'); setTimeout(() => node.classList.remove('flash'), 1600); }
  }
  /** Ends a slide to a heading at that heading, wherever it had got to: panels and windows change size meanwhile. */
  arrive() {
    const { going } = this;
    this.going = null;
    if (going?.node.isConnected) going.land();
  }
  toLine(line, how) { this.jump(this.doc.elementAtLine(line), how); }
  onScroll() {
    if (!this.doc) return;
    this.say('scroll');
    clearTimeout(this.placing);
    this.placing = setTimeout(() => { this.placing = null; if (!this.held) this.keepPlace(); }, 700);
  }
  /** The window changed size: the lines break elsewhere now, so go back to the words you were at. */
  resized() {
    if (this.going) { this.arrive(); this.held = this.place(); }
    this.held ??= !this.placing && this.doc?.place || null;
    if (this.held) this.toPlace(this.held);
    clearTimeout(this.fitting);
    this.fitting = setTimeout(() => { this.fit(); if (this.held) this.toPlace(this.held); this.held = null; }, 150);
  }
  /** Lets a table or a diagram that needs it use the margins. */
  fit() {
    if (!this.doc) return;
    const { article } = this.doc;
    const boxes = [...article.querySelectorAll('.b > .tablebox > .scroll, .b > .codebox > pre, .b > .diagram')];
    for (const x of boxes) x.closest('.b').classList.remove('wide');
    article.classList.add('natural'); // tables at the width they would like, only while this looks
    const wide = boxes.filter(x => x.scrollWidth > x.clientWidth + 6 || (x.firstElementChild?.nodeName === 'IMG' && x.firstElementChild.width > x.clientWidth));
    article.classList.remove('natural');
    for (const x of wide) x.closest('.b').classList.add('wide');
    for (const x of boxes) this.edge(x);
  }
  /** A table that goes on past the edge fades out there. */
  edge(x) {
    if (x.parentElement?.classList.contains('tablebox')) x.parentElement.classList.toggle('goes-on', x.scrollWidth - x.clientWidth - Math.abs(x.scrollLeft) > 4);
  }

  // The disk -----------------------------------------------------------------
  /** Asks the Mac to say when these files or folders change. Nothing here ever polls. */
  rewatch() {
    if (!this.host.canWatch) return;
    const files = [...new Set(this.tabs.map(t => t.path))].filter(p => !this.docs.get(p)?.builtIn), roots = [...this.library.roots.keys()];
    const key = JSON.stringify([files, roots]);
    if (key === this.watched) return;
    this.watched = key;
    this.host.watch(files, roots).catch(e => console.warn('Live updates are off:', e));
  }
  /** The Mac reports what changed: { path, folder } */
  async onDisk(events) {
    if (events.some(e => e.folder)) this.library.rescan();
    for (const path of new Set(events.filter(e => !e.folder).map(e => e.path))) {
      const doc = this.docs.get(path);
      if (doc && (doc === this.doc || this.tabs.some(t => t.path === path))) await this.sync(doc);
      if (this.inLibrary(path)) this.library.touch(path, await this.host.exists(path));
    }
    this.say('disk');
  }
  async sync(doc) {
    if (doc.builtIn) return;
    let s;
    try { s = await this.host.stat(doc.path); } catch (e) {
      if (/^ENOENT/.test(e.message) && !doc.lost) { doc.lost = true; if (doc === this.doc) this.say('lost'); }
      return;
    }
    if (doc.lost) { doc.lost = false; this.say('lost'); }
    if (doc.stamp && s.mtime === doc.stamp.mtime && s.size === doc.stamp.size) return;
    if (s.size > MAX_BYTES) return;
    const text = await this.host.read(doc.path).then(r => r.text, () => null);
    if (text == null) return;
    doc.stamp = s;
    if (text === doc.text) return;
    if (!doc.baseline) doc.baseline = { kind: 'seen', label: 'since you opened it', text: doc.text };
    if (doc.baseline.text === text) doc.baseline = null;
    const here = doc === this.doc, keep = here ? this.place() : null, was = keep?.el.getBoundingClientRect().top;
    if (!(await doc.draw(text))) return;
    if (!here || doc !== this.doc) return;
    if (keep?.el.isConnected) this.stage.scrollTop += keep.el.getBoundingClientRect().top - was;
    this.fit();
    clearTimeout(this.reading);
    this.reading = setTimeout(() => this.read(doc), READ_AFTER);
    if (prefs.follow && doc.latest) { this.jump(doc.latest.el, { flash: true, smooth: true, center: true }); return; }
    if (Date.now() - (this.told ?? 0) > 15_000 && doc.changes.length) {
      this.told = Date.now();
      toast(`${doc.name} changed: ${plural(doc.changes.length, 'edit')}`, { action: 'Show', run: () => this.goChange(1, true) });
    }
  }
  goChange(way, fromStart = false) {
    const list = this.doc?.changes ?? [];
    if (!list.length) return;
    this.change = fromStart || this.change == null ? (way > 0 ? 0 : list.length - 1) : (this.change + way + list.length) % list.length;
    this.jump(list[Math.min(this.change, list.length - 1)].el, { flash: true, center: true });
    this.say('change');
  }
  /** Shows what another file has that this one does not, and the other way round. */
  async compareWithFile() {
    const [path] = (await this.host.openFiles().catch(() => [])) ?? [];
    if (!path || !this.doc) return;
    try {
      const { text } = await this.host.read(path);
      await this.doc.compareWith({ kind: 'file', label: `compared with ${basename(path)}`, text });
      this.doc.changes.length ? this.goChange(1, true) : toast('The two files say the same.');
    } catch (e) { toast(why(e, path)); }
  }
  async allowTicks(doc) {
    if (prefs.ticksAllowed) return true;
    const yes = await ask({
      title: 'Tick boxes in your files?',
      body: h('p', `Ticking a box changes that one character in the file on disk, here ${doc.name}. Pata makes no other edits to your files.`),
      buttons: [{ label: 'Leave files alone', value: false }, { label: 'Allow ticking', value: true, primary: true }],
    });
    if (yes) prefs.ticksAllowed = true;
    return !!yes;
  }

  // Links --------------------------------------------------------------------
  async follow(a, { newTab = false } = {}) {
    const l = linkOf(a);
    if (!l) return;
    const { path: target, frag } = splitTarget(l.raw);
    if (l.kind === 'jump') {
      const el = l.raw === '#' || l.raw === '#top' ? this.doc.article.firstElementChild : this.doc.find(frag);
      if (!el) { toast(`This file has no section “${frag}”.`); return; }
      this.tab.back.push({ path: this.doc.path, line: this.line() });
      this.tab.next = [];
      this.jump(el, { flash: true });
      this.say('tabs');
      return;
    }
    if (l.kind === 'address') { copyText(l.raw.replace(/^(mailto|tel):/i, '').split('?')[0], 'Address copied'); return; }
    if (l.kind === 'other') { toast('Pata does not open this kind of link.'); return; }
    if (l.kind === 'wiki') {
      const [name, part = ''] = l.raw.split('#');
      if (!name) { const own = this.doc.headings.find(x => x.text.toLowerCase() === part.toLowerCase()); if (own) this.jump(this.doc.find(own.id), { flash: true }); return; }
      if (this.library.roots.size === 0) { toast('Open the folder that holds this file, and page links will work.'); return; }
      const path = this.library.findPage(this.doc.path, name);
      if (!path) { toast(`No file called “${name}” in your folders.`); return; }
      if (await this.open(path, { newTab }) && part) { const x = this.doc.headings.find(q => q.text.toLowerCase() === part.toLowerCase()); if (x) this.jump(this.doc.find(x.id), { flash: true }); }
      return;
    }
    const path = this.host.home && target.startsWith('~/') ? this.host.home + target.slice(1) : resolve(this.doc.path, target);
    const s = await this.host.stat(path).catch(() => null);
    if (!s) { toast(`Nothing at ${l.raw}`); return; }
    if (s.folder) {
      for (const n of ['README.md', 'readme.md', 'index.md']) if (await this.host.exists(path + '/' + n)) { this.open(path + '/' + n, { newTab }); return; }
      if (this.host.canReveal) this.offerReveal(path, 'This is a folder.');
      return;
    }
    if (READABLE.test(path) || (/^(licen[cs]e|copying|notice|authors|changelog|makefile|dockerfile)$/i.test(basename(path)) && s.size < 1_000_000)) { this.open(path, { newTab, frag }); return; }
    if (this.host.canReveal) this.offerReveal(path, 'Pata only opens Markdown and plain text.');
  }
  /** Files of other kinds are never opened from a document, only shown in Finder, and only when asked. */
  offerReveal(path, reason) { toast(reason, { action: 'Show in Finder', run: () => this.host.reveal(path).catch(e => toast(why(e, path))) }); }

  inLibrary(path) { return [...this.library.roots.keys()].some(r => isInside(r, path)); }
}

export function why(e, path) {
  const name = basename(path), code = /^E[A-Z]+/.exec(e?.message ?? '')?.[0];
  return { ENOENT: `${name} is no longer there.`, EACCES: `macOS did not let Pata read ${name}.`, EPERM: `Pata was not allowed to read ${name}.`, EISDIR: `${name} is a folder.`, ETYPE: `${name} is not a text file that Pata reads.`, EFBIG: `${name} is over 25 MB, which is more than Pata opens.` }[code] ?? `${name} could not be opened.`;
}
