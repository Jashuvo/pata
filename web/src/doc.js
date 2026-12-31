// One open file: its text, its drawn blocks, and everything that depends on them.
import { parse, ready, counts } from './markdown.js';
import { clean, ID } from './safe.js';
import { enhance, finishAll, dropAll } from './enhance.js';
import { compareBlocks, compareWords } from './changes.js';
import { TextIndex, locate, paint } from './textindex.js';
import { h, icon, debounce, plural } from './ui.js';
import { basename, resolve, splitTarget } from './path.js';
import { linkOf } from './enhance.js';

export const MAX_BYTES = 25_000_000;
const MARKS = ['yellow', 'green', 'blue', 'rose'];
// Lets the window answer between batches. A message, not a timer: timers are held back while the window is not showing yet.
const bell = new MessageChannel(), sleepers = [];
bell.port1.onmessage = () => sleepers.shift()?.();
const breathe = () => new Promise(r => { sleepers.push(r); bell.port2.postMessage(0); });

/** Blocks to clean together. A block with HTML of its own always goes alone, so it cannot spill into the next. */
function* batches(blocks) {
  let batch = [];
  for (const b of blocks) {
    if (b.raw || batch.length === 40) { if (batch.length) yield batch; batch = []; }
    if (b.raw) yield [b]; else batch.push(b);
  }
  if (batch.length) yield batch;
}

export class Doc extends EventTarget {
  constructor(host, path, { webImages = false } = {}) {
    super();
    this.host = host;
    this.path = path;
    this.name = basename(path);
    this.article = h('article.doc', { lang: 'en' });
    this.text = null;
    this.blocks = [];      // what markdown.js returns, each with .el once drawn
    this.urls = [];        // object URLs to release
    this.waitingImages = [];
    this.webImages = webImages;
    this.marks = [];
    this.changes = [];
    this.baseline = null;  // { kind: 'seen' | 'commit' | 'file', label, text }
    this.folded = new Set();
    this.moved = debounce(() => this.repaint(), 60);
  }

  say(type) { this.dispatchEvent(new Event(type)); }

  /** Draws the text. Blocks that did not change keep their place on the page, so nothing jumps. */
  async draw(text) {
    const turn = this.turn = {};
    await ready(text, this.baseline?.text);
    if (this.turn !== turn) return false;
    const parsed = parse(text, { name: this.name });
    const kept = new Map();
    for (const b of this.blocks) if (b.el) kept.has(b.html) ? kept.get(b.html).push(b.el) : kept.set(b.html, [b.el]);
    let since = performance.now();
    for (const b of parsed.blocks) b.el = kept.get(b.html)?.shift();
    const fresh = parsed.blocks.filter(b => !b.el);
    for (const batch of batches(fresh)) {
      const parts = batch.length > 1 && clean(batch.map(b => `<section>${b.html}</section>`).join(''));
      const whole = parts && parts.children.length === batch.length;
      batch.forEach((b, i) => {
        b.el = h('section.b', { class: 'k-' + b.kind + (b.level ? ' h-' + b.level : '') });
        b.el.append(...(whole ? parts.children[i].childNodes : clean(b.html).childNodes));
        if (b.level) this.addFold(b);
        enhance(b.el, this);
      });
      if (performance.now() - since > 24) {
        await breathe();
        if (this.turn !== turn) return false;
        since = performance.now();
      }
    }
    this.latest = fresh.at(-1) ?? null; // where the last edit was, for following along
    Object.assign(this, { text, parsed, blocks: parsed.blocks, headings: parsed.headings, counts: counts(text) });
    this.sections = new Map(this.blocks.map(b => [b.el, b]));
    this.title = String(parsed.front?.data.title ?? '') || parsed.headings.find(x => x.level === 1)?.text || this.name;
    this.article.classList.toggle('long', this.blocks.length > 700);

    for (const el of this.article.querySelectorAll(':scope > [data-extra]')) el.remove();
    let at = this.article.firstChild;
    for (const { el } of this.blocks) {
      if (el === at) at = at.nextSibling;
      else this.article.insertBefore(el, at);
    }
    while (at) { const next = at.nextSibling; at.remove(); at = next; }
    if (parsed.front) this.article.prepend(frontCard(parsed.front));
    if (!this.blocks.length && !parsed.front) this.article.append(h('p.empty', { dataset: { extra: '' } }, 'This file is empty.'));

    for (const id of this.folded) if (!this.headings.some(x => x.id === id)) this.folded.delete(id);
    this.applyFolds();
    this.showChanges();
    this.repaint();
    this.say('drawn');
    this.checkLinks(turn);
    return true;
  }

  blockOf(node) {
    let el = node.nodeType === 1 ? node : node.parentElement;
    while (el && el.parentElement !== this.article) el = el.parentElement;
    return el ? this.sections.get(el) ?? null : null;
  }
  blockAtLine(line) {
    let best = this.blocks[0] ?? null;
    for (const b of this.blocks) { if (b.start > line) break; if (b.end > b.start) best = b; }
    return best;
  }
  /** The element drawn from a source line, as close as the page can tell. */
  elementAtLine(line) {
    const b = this.blockAtLine(line);
    if (!b) return null;
    let best = b.el;
    for (const el of b.el.querySelectorAll('[data-l]')) if (b.start + +el.dataset.l <= line && el.offsetParent !== null) best = el;
    return best;
  }
  lineOf(node) {
    const b = this.blockOf(node);
    if (!b) return 0;
    const el = (node.nodeType === 1 ? node : node.parentElement)?.closest('[data-l]');
    return b.start + (el && b.el.contains(el) ? Math.max(0, +el.dataset.l) : 0);
  }
  find(id) {
    const want = ID + id;
    return this.article.querySelector(`[id="${CSS.escape(want)}"]`) ?? [...this.article.querySelectorAll('[id]')].find(e => e.id.toLowerCase() === want.toLowerCase()) ?? null;
  }

  // Folding ------------------------------------------------------------------
  addFold(b) {
    const heading = b.el.firstElementChild;
    const button = h('button.fold', { type: 'button', 'data-ui': '', 'aria-label': 'Fold this section', 'aria-expanded': 'true', title: 'Fold this section' }, icon('down', 16));
    button.addEventListener('click', () => this.fold(this.sections.get(b.el).id));
    heading?.append(button);
  }
  fold(id, shut = !this.folded.has(id)) {
    shut ? this.folded.add(id) : this.folded.delete(id);
    this.applyFolds();
    this.say('folded');
  }
  foldAll(level) {
    this.folded = new Set(level ? this.headings.filter(x => x.level >= level).map(x => x.id) : []);
    this.applyFolds();
    this.say('folded');
  }
  applyFolds() {
    let hideBelow = 0;
    for (const b of this.blocks) {
      const inside = hideBelow && !(b.level && b.level <= hideBelow);
      if (!inside) hideBelow = 0;
      b.el.hidden = !!inside;
      if (b.level) {
        const shut = this.folded.has(b.id);
        b.el.classList.toggle('shut', shut);
        b.el.querySelector('.fold')?.setAttribute('aria-expanded', String(!shut));
        if (!inside && shut) hideBelow = b.level;
      }
    }
  }
  /** Opens whatever hides an element: folded sections and closed <details>. */
  reveal(node) {
    const b = this.blockOf(node);
    if (b?.el.hidden) {
      const i = this.blocks.indexOf(b);
      let level = 7;
      for (let k = i; k >= 0; k--) {
        const x = this.blocks[k];
        if (x.level && x.level < level) { if (k !== i) this.folded.delete(x.id); level = x.level; }
      }
      this.applyFolds();
      this.say('folded');
    }
    for (let d = (node.nodeType === 1 ? node : node.parentElement)?.closest('details'); d; d = d.parentElement?.closest('details')) d.open = true;
  }

  // What changed -------------------------------------------------------------
  async compareWith(baseline) {
    if (baseline) await ready(baseline.text);
    this.baseline = baseline && baseline.text !== this.text ? baseline : null;
    this.showChanges();
    this.repaint();
    this.say('changes');
  }
  showChanges() {
    for (const b of this.blocks) { b.el.classList.remove('is-added', 'is-changed'); b.el.querySelector(':scope > .was')?.remove(); b.el.querySelector(':scope > .before')?.remove(); b.words = null; }
    for (const el of this.article.querySelectorAll(':scope > .gone')) el.remove();
    this.changes = this.baseline ? compareBlocks(parse(this.baseline.text, { name: this.name }).blocks, this.blocks) : [];
    for (const c of this.changes) {
      const now = this.blocks[c.at];
      if (c.type === 'removed') {
        const lines = c.old.reduce((n, o) => n + Math.max(1, o.end - o.start), 0);
        const mark = h('div.gone', { dataset: { extra: '', ui: '' } });
        const label = h('button', { type: 'button', 'aria-expanded': 'false', onclick: () => {
          const open = mark.querySelector('.before');
          open ? open.remove() : mark.append(this.old(c.old));
          label.setAttribute('aria-expanded', String(!open));
        } }, `${plural(lines, 'line')} removed here`);
        mark.append(label);
        this.article.insertBefore(mark, now?.el ?? null);
        c.el = mark;
        c.label = (c.old[0].src.trim().split('\n')[0] || 'Removed text').slice(0, 140);
        continue;
      }
      c.el = now.el;
      c.label = now.src.trim().split('\n')[0].slice(0, 140);
      now.el.classList.add(c.type === 'added' ? 'is-added' : 'is-changed');
      if (c.type === 'changed') {
        now.words = c.old[0];
        const was = h('button.was', { type: 'button', 'data-ui': '', 'aria-expanded': 'false', onclick: () => {
          const open = now.el.querySelector(':scope > .before');
          open ? open.remove() : now.el.append(this.old(c.old));
          was.setAttribute('aria-expanded', String(!open));
        } }, 'Before');
        now.el.append(was);
      }
    }
  }
  /** An earlier version of some blocks, drawn without tools. */
  old(blocks) {
    const box = h('div.before', { 'data-ui': '' });
    for (const o of blocks) {
      const part = clean(o.html);
      for (const img of part.querySelectorAll('img')) img.replaceWith(img.alt || 'Picture');
      for (const a of part.querySelectorAll('a')) a.replaceWith(...a.childNodes);
      for (const t of part.querySelectorAll('.task')) t.replaceWith(t.dataset.on === '1' ? '☑ ' : '☐ ');
      for (const t of part.querySelectorAll('table')) { const s = h('div.scroll'); t.replaceWith(s); s.append(t); }
      for (const el of part.querySelectorAll('[id]')) el.removeAttribute('id');
      for (const el of part.querySelectorAll('.mermaid,.math')) el.classList.add('raw');
      box.append(part);
    }
    return box;
  }

  // Highlights and other paint ----------------------------------------------
  get index() { return this.textIndex ??= new TextIndex(this.article); }
  repaint() {
    this.textIndex = null;
    if (this.article.isConnected) {
      const words = [];
      for (const b of this.blocks) {
        if (!b.words || b.el.querySelector(':scope > .diagram, :scope > .math')) continue;
        const was = new TextIndex(h('div', clean(b.words.html))), now = new TextIndex(b.el);
        const { added } = compareWords(was.text, now.text);
        words.push(...added.map(r => now.range(r.from, r.to)));
      }
      paint('changed', words);
      for (const m of this.marks) m.at = locate(this.index.text, m);
      for (const c of MARKS) paint('mark-' + c, this.marks.filter(m => m.at && m.colour === c).map(m => this.index.range(m.at.from, m.at.to)));
    }
    this.say('painted');
  }
  markSelection(range, colour, note = '') {
    const { index } = this;
    let from = index.offset(range.startContainer, range.startOffset), to = index.offset(range.endContainer, range.endOffset);
    while (from < to && /\s/.test(index.text[from])) from++;
    while (to > from && /\s/.test(index.text[to - 1])) to--;
    if (to <= from) return null;
    const m = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), colour, note, quote: index.text.slice(from, to), before: index.text.slice(Math.max(0, from - 40), from), after: index.text.slice(to, to + 40), made: Date.now() };
    this.marks.push(m);
    this.repaint();
    this.say('marks');
    return m;
  }
  markAt(node, offset) {
    const pos = this.index.offset(node, offset);
    return this.marks.filter(m => m.at && pos >= m.at.from && pos <= m.at.to).sort((a, b) => (a.at.to - a.at.from) - (b.at.to - b.at.from))[0] ?? null;
  }
  removeMark(id) { this.marks = this.marks.filter(m => m.id !== id); this.repaint(); this.say('marks'); }
  marksChanged() { this.repaint(); this.say('marks'); }

  // Links and pictures -------------------------------------------------------
  async checkLinks(turn) {
    const broken = [];
    const seen = new Map();
    for (const a of this.article.querySelectorAll('.to-file, .to-jump')) {
      const { kind, raw } = linkOf(a) ?? {};
      if (!raw) continue;
      let ok;
      if (kind === 'jump') ok = raw === '#' || raw === '#top' || !!this.find(splitTarget(raw).frag);
      else {
        const path = resolve(this.path, splitTarget(raw).path);
        if (!seen.has(path)) seen.set(path, await this.host.exists(path).catch(() => true));
        if (this.turn !== turn) return;
        ok = seen.get(path);
      }
      a.classList.toggle('broken', !ok);
      a.title = ok ? '' : `Nothing at ${raw}`;
      if (!ok) broken.push(a);
    }
    this.broken = broken;
    this.say('links');
  }
  loadWebImages() {
    this.webImages = true;
    for (const { box, img, load } of this.waitingImages.splice(0)) if (box.isConnected) { box.replaceWith(img); load(); }
    this.say('links');
  }

  /** Ticks or clears one task in the file itself, if the line on disk is still the one on the page. */
  async tick(line, on) {
    if (this.allowTicks && !(await this.allowTicks())) return false;
    const expected = this.text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n')[line];
    try {
      const { text, size, mtime } = await this.host.tick(this.path, line, on, expected);
      this.stamp = { size, mtime };
      await this.draw(text);
      return true;
    } catch { this.say('stale'); return false; }
  }

  finish() { return finishAll(this.article); }
  dispose() { this.turn = null; dropAll(this.article); this.moved.cancel(); for (const u of this.urls) URL.revokeObjectURL(u); this.urls = []; }
}

function frontCard({ data }) {
  const show = (v, depth = 0) => {
    if (v == null) return '';
    if (Array.isArray(v)) return depth > 1 ? '…' : v.slice(0, 40).map(x => (x && typeof x === 'object' ? show(x, depth + 1) : h('span.tag', { dir: 'auto' }, String(x).slice(0, 200))));
    if (typeof v === 'object') return depth > 1 ? '…' : h('dl', Object.entries(v).slice(0, 20).map(([k, x]) => [h('dt', k), h('dd', { dir: 'auto' }, show(x, depth + 1))]));
    return String(v).slice(0, 2000);
  };
  const entries = Object.entries(data).slice(0, 60);
  return h('details.front', { dataset: { extra: '' }, open: entries.length <= 6 },
    h('summary', plural(entries.length, 'property', 'properties')),
    h('dl', entries.map(([k, v]) => [h('dt', k), h('dd', { dir: 'auto' }, show(v))])));
}
