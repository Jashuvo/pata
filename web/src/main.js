// Starts the app: picks where files come from, builds the window, names the commands.
import { macHost } from './host-mac.js';
import { browserHost } from './host-browser.js';
import { openStore, prefs, flush, onPref } from './store.js';
import { Library } from './library.js';
import { App } from './app.js';
import { command, run, listen } from './commands.js';
import { rail } from './rail.js';
import { bar, side } from './bar.js';
import { home, offerDefault } from './home.js';
import { quickOpen } from './quick.js';
import { findbar } from './findbar.js';
import { watchLook, lookPanel, nudge, isShown, showPanel, smoothly, onPaper } from './look.js';
import { speech } from './speech.js';
import { page, notesAsMarkdown } from './page.js';
import { saveHTML } from './export.js';
import { $, h, toast, copyText, setClipboard, popover, closePopover } from './ui.js';
import { basename } from './path.js';
import { layOutLines, colour, forgetGrammars } from './code.js';

export async function start(host) {
  const boot = await host.boot();
  host.home = boot.home ?? '';
  openStore(host.store, boot);
  setClipboard(host.copy);
  const library = new Library(host);
  const app = new App(host, library);
  document.body.classList.toggle('mac', host.kind === 'mac');

  // Commands ------------------------------------------------------------------
  const open = () => !!app.doc;
  const pickFiles = async () => { const got = await host.openFiles().catch(() => { toast('The open panel did not appear.'); return []; }); for (const p of got ?? []) await app.open(p, { newTab: true }); };
  const addFolder = async path => {
    if (!path) return;
    if (!prefs.roots.includes(path)) prefs.roots = [...prefs.roots, path];
    if (!isShown('rail')) showPanel('rail');
    await library.add(path);
    app.rewatch();
    const readme = library.roots.get(path)?.files.find(f => /^readme\./i.test(basename(f)));
    if (!app.doc && readme) app.open(readme);
  };
  command('open', 'Open file', 'cmd+o', pickFiles);
  command('openFolder', 'Add folder', 'shift+cmd+o', async () => addFolder(await host.openFolder().catch(() => null)));
  command('quick', 'Quick open', 'cmd+p cmd+k', () => quickOpen(app), { hidden: true });
  command('commands', 'All commands', 'shift+cmd+p', () => quickOpen(app, '>'), { hidden: true });
  command('welcome', 'See what Pata can do', '', async () => { await showWelcome(app); });
  command('closeTab', 'Close tab', 'cmd+w', () => (app.tabs.length ? app.closeTab() : host.close?.()), { hidden: true });
  command('reopenTab', 'Reopen closed tab', 'shift+cmd+t', () => app.open(app.closed.path, { newTab: true }), { when: () => !!app.closed });
  command('nextTab', 'Next tab', 'ctrl+tab', () => app.goTab((app.at + 1) % app.tabs.length), { when: () => app.tabs.length > 1, hidden: true });
  command('prevTab', 'Previous tab', 'ctrl+shift+tab', () => app.goTab((app.at - 1 + app.tabs.length) % app.tabs.length), { when: () => app.tabs.length > 1, hidden: true });
  command('back', 'Back', 'cmd+[', () => app.history(-1), { hidden: true });
  command('forward', 'Forward', 'cmd+]', () => app.history(1), { hidden: true });
  const finder = findbar(app);
  command('find', 'Find on this page', 'cmd+f', () => finder.show(), { when: open });
  command('findNext', 'Next match', 'cmd+g', () => finder.step(1), { when: open, hidden: true });
  command('findPrev', 'Previous match', 'shift+cmd+g', () => finder.step(-1), { when: open, hidden: true });
  command('searchFiles', 'Search all your files', 'shift+cmd+f', () => files.focusSearch());
  command('rail', 'Show or hide your files', 'cmd+\\', () => showPanel('rail'));
  command('side', 'Show or hide the contents', 'alt+cmd+\\', () => showPanel('side'));
  command('justPage', 'Just the page', 'shift+cmd+d', () => { const show = !prefs.rail && !prefs.side; smoothly(() => { prefs.rail = show; prefs.side = show; }); });
  command('bigger', 'Bigger text', 'cmd+= shift+cmd+=', () => nudge('size', 1));
  command('smaller', 'Smaller text', 'cmd+-', () => nudge('size', -1));
  command('actual', 'Normal text size', 'cmd+0', () => { prefs.size = 18; });
  command('wider', 'Wider lines', '', () => nudge('width', 2));
  command('narrower', 'Narrower lines', '', () => nudge('width', -2));
  command('settings', 'Text and colours', 'cmd+,', () => lookPanel(app));
  command('default', 'Open .md files with Pata', '', () => offerDefault(app), { when: () => host.canDefault });
  command('changes', 'See what changed', '', () => { panels.to('changes'); app.change = null; app.goChange(1, true); }, { when: open });
  command('nextChange', 'Next change', 'alt+cmd+down n', () => app.goChange(1), { when: () => !!app.doc?.changes.length });
  command('prevChange', 'Previous change', 'alt+cmd+up p', () => app.goChange(-1), { when: () => !!app.doc?.changes.length });
  command('markRead', 'Mark as read', 'shift+cmd+u', () => { app.markRead(); toast('Marked as read'); }, { when: open });
  command('follow', 'Follow edits as they are made', 'shift+cmd+j', () => { prefs.follow = !prefs.follow; toast(prefs.follow ? 'Following: the page moves to each edit as it is saved' : 'The page stays where you are'); }, { when: () => host.canWatch });
  command('compareFile', 'Compare with another file', '', () => app.compareWithFile(), { when: open });
  command('nextHeading', 'Next heading', 'j', () => heading(1), { when: open, hidden: true });
  command('prevHeading', 'Previous heading', 'k', () => heading(-1), { when: open, hidden: true });
  command('fold', 'Fold every section', '', () => app.doc.foldAll(Math.min(...app.doc.headings.map(x => x.level)) + (app.doc.headings.filter(x => x.level === 1).length === 1 ? 1 : 0)), { when: () => !!app.doc?.headings.length });
  command('unfold', 'Unfold every section', '', () => app.doc.foldAll(0), { when: () => !!app.doc?.folded.size });
  command('source', 'Show the Markdown source', 'cmd+u', () => source(app), { when: open });
  const voice = speech(app);
  command('speak', 'Read aloud', 'shift+cmd+l', () => voice.toggle(), { when: open });
  command('linked', 'Which files link here', '', () => panels.linkedFrom(), { when: () => open() && library.roots.size > 0 });
  command('copyMarkdown', 'Copy the file’s Markdown', '', () => copyText(app.doc.text), { when: open });
  command('copyPath', 'Copy the file’s path', 'alt+cmd+c', () => copyText(app.doc.path), { when: () => open() && host.kind === 'mac' });
  command('copyNotes', 'Copy highlights as Markdown', '', () => copyText(notesAsMarkdown(app.doc), 'Highlights copied'), { when: () => !!app.doc?.marks.length });
  command('edit', 'Edit in another app', 'cmd+e', () => edit(app), { when: () => open() && host.kind === 'mac' });
  command('editWith', 'Choose the app to edit in', '', () => { prefs.editor = ''; edit(app); }, { when: () => open() && host.kind === 'mac' });
  command('reveal', 'Show in Finder', 'alt+cmd+r', () => host.reveal(app.doc.path).catch(() => {}), { when: () => open() && host.canReveal });
  command('saveHTML', 'Save as HTML', 'shift+cmd+s', () => saveHTML(app), { when: () => open() && host.canSave });
  command('print', 'Print or save as PDF', 'alt+cmd+p', () => onPaper(app, () => host.print()).catch(() => toast('Printing did not start.')), { when: open });
  command('refresh', 'Look for new files', 'cmd+r', () => { library.rescan(); if (app.doc) app.sync(app.doc); }, { when: () => host.canWatch });

  function heading(way) {
    const top = app.stage.getBoundingClientRect().top + 40, all = app.doc.blocks.filter(b => b.level && !b.el.hidden).map(b => b.el);
    const { going } = app, at = going ? all.findIndex(el => el.contains(going.node)) : -1; // pressed again on the way there: one further
    const to = at >= 0 ? all[at + way] : way > 0 ? all.find(el => el.getBoundingClientRect().top > top + 4) : all.findLast(el => el.getBoundingClientRect().top < top - 24);
    app.jump(to ?? (way < 0 ? app.doc.blocks[0]?.el : null), { smooth: true });
  }

  // Window --------------------------------------------------------------------
  bar(app);
  const files = rail(app), panels = side(app), start = home(app);
  page(app, voice);
  watchLook(app);
  notice(app);
  listen({ menuBar: host.kind === 'mac' });
  addEventListener('resize', () => app.resized());
  app.addEventListener('drawn', () => app.fit());
  // A minute after you turn to another app, let go of what only a quick return would need.
  addEventListener('blur', () => { clearTimeout(app.resting); app.resting = setTimeout(() => { app.trim(app.doc, 1); forgetGrammars(); }, 60_000); });
  addEventListener('focus', () => clearTimeout(app.resting));
  onPref(key => key === 'webImages' && prefs.webImages && app.doc?.loadWebImages());

  if (host.takeDrop) {
    addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('dropping'); });
    addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('dropping'); });
    addEventListener('drop', async e => {
      e.preventDefault();
      document.body.classList.remove('dropping');
      const { files: got, folders } = await host.takeDrop(e.dataTransfer);
      for (const f of folders) await addFolder(f);
      if (!folders.length) for (const p of got.slice(0, 12)) await app.open(p, { newTab: true });
      if (!got.length) toast('That holds no Markdown files.');
    });
  }

  // What the Mac app says to the page.
  let letGo = () => {};
  globalThis.pata = {
    command: id => { letGo(); run(id); },
    async open(paths) {
      for (const p of paths) {
        const s = await host.stat(p).catch(() => null);
        if (s?.folder) await addFolder(p); else await app.open(p, { newTab: true });
      }
    },
    disk: events => app.onDisk(events),
    dropping: over => document.body.classList.toggle('dropping', over),
    focus: () => { if (app.doc && host.canWatch) app.sync(app.doc); },
    flush: async () => { if (app.doc) app.keepPlace(); await flush(); return true; },
  };

  // Files the Mac asked to open come first; otherwise carry on with the last tabs.
  for (const r of prefs.roots) library.roots.set(r, { files: [], state: 'reading' });
  if (host.kind === 'mac') {
    app.tabs = prefs.tabs.map(path => ({ path, back: [], next: [] }));
    const at = Math.min(prefs.at, app.tabs.length - 1);
    if (boot.open?.length) { app.at = app.tabs.length - 1; await globalThis.pata.open(boot.open); }
    else if (at >= 0) await app.goTab(at);
  } else await showWelcome(app);
  if (!app.doc) app.home();
  start.draw();
  // Keys go to the page, not to the search box macOS would pick.
  const toPage = () => (app.doc ? app.stage : $('#home')).focus({ preventScroll: true });
  const settle = () => { if (document.activeElement === document.body) toPage(); };
  settle();
  const notYou = e => { if (e.target.matches?.('input')) toPage(); }; // as the window opens, the Mac may still pick it
  document.addEventListener('focusin', notYou);
  letGo = () => { document.removeEventListener('focusin', notYou); for (const t of ['pointerdown', 'keydown']) document.removeEventListener(t, letGo, true); };
  for (const t of ['pointerdown', 'keydown']) document.addEventListener(t, letGo, true);
  for (const t of ['show', 'home']) app.addEventListener(t, settle);
  await host.ready?.();
  setTimeout(letGo, 1500);
  library.rescan();
  return app;
}

async function showWelcome(app) {
  const { default: text } = await import('./welcome.js');
  const path = '/Pata/Welcome.md';
  if (!app.docs.has(path)) {
    const { Doc } = await import('./doc.js');
    const doc = new Doc({ ...app.host, canWrite: false, exists: async () => false, imageURL: () => null }, path);
    doc.saved = {};
    doc.stamp = null;
    doc.builtIn = true;
    const before = text.replace('Changes show up as they happen', 'Changes show up').replace(/\n- \*\*Highlights[^\n]*/, '');
    await doc.draw(text);
    await doc.compareWith({ kind: 'seen', label: 'in this example', text: before });
    for (const t of ['drawn', 'folded', 'changes', 'links', 'painted', 'marks']) doc.addEventListener(t, () => app.doc === doc && app.say(t));
    app.docs.set(path, doc);
  }
  const i = app.tabs.findIndex(t => t.path === path);
  if (i >= 0) await app.goTab(i);
  else { app.tabs.push({ path, back: [], next: [] }); app.at = app.tabs.length - 1; await app.show(app.docs.get(path)); }
}

/** Slim messages above the page: a file that went away, pictures that were held back. */
function notice(app) {
  const el = $('#notice');
  const draw = () => {
    const { doc } = app;
    const held = doc?.waitingImages.filter(w => w.box.isConnected).length ?? 0;
    const parts = doc?.lost ? [h('span', 'This file was moved or deleted. You are reading the last copy.'), h('button', { type: 'button', onclick: () => app.closeTab() }, 'Close')]
      : held && !doc.quiet ? [h('span', `${held} ${held === 1 ? 'picture is' : 'pictures are'} on the web. Loading ${held === 1 ? 'it' : 'them'} tells those sites you opened this file.`),
        h('button', { type: 'button', onclick: () => { doc.loadWebImages(); draw(); } }, 'Load'), h('button.dim', { type: 'button', onclick: () => { doc.quiet = true; draw(); } }, 'Not now')] : [];
    el.replaceChildren(...parts);
    el.hidden = !parts.length;
  };
  for (const t of ['show', 'home', 'lost', 'drawn', 'links']) app.addEventListener(t, draw);
}

async function source(app) {
  const { doc, stage } = app;
  const old = stage.querySelector('.source');
  if (old) { const line = +old.dataset.line; old.remove(); doc.article.hidden = false; app.toLine(line); return; }
  const line = app.line();
  const code = h('code'), view = h('div.source', { dataset: { line } }, h('pre.code', { dir: 'auto' }, code));
  const text = doc.text.replace(/\r\n?/g, '\n');
  layOutLines(code, text);
  doc.article.hidden = true;
  stage.append(view);
  code.querySelectorAll('.line')[line]?.scrollIntoView?.({ block: 'start' });
  colour(code, text, 'markdown').catch(() => {});
  const leave = () => { view.remove(); doc.article.hidden = false; app.removeEventListener('show', leave); };
  app.addEventListener('show', leave);
}

async function edit(app) {
  const { host, doc } = app;
  const line = app.line();
  const go = async e => { try { await host.edit(e.id, doc.path, line); } catch { toast(`${e.name} did not open.`); } };
  const all = await host.editors().catch(() => []);
  const known = all.find(e => e.id === prefs.editor);
  if (known) { go(known); return; }
  if (!all.length) { toast('No text editor was found.'); return; }
  popover($('#look'), h('div.menu', h('h3', 'Edit with'), all.map(e => h('button', { type: 'button', onclick: () => { closePopover(); prefs.editor = e.id; go(e); } }, e.name)), h('p', 'Pata remembers your choice. Your edits show here as you save.')), { label: 'Edit with' });
}

if (!globalThis.PATA_TEST) start(globalThis.webkit?.messageHandlers?.pata ? macHost() : browserHost()).catch(e => { console.error(e); $('#home').replaceChildren(h('div.home', h('h1', 'Pata could not start'), h('p.lead', String(e?.message ?? e)))); });
