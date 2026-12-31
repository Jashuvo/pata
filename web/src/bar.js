// The strip above the page: back and forward, tabs, what changed, and the look of the text.
import { h, icon, iconButton, $, plural, popover, closePopover, toast, ago } from './ui.js';
import { prefs, onPref } from './store.js';
import { basename, dirname, tidy } from './path.js';
import { run, keysFor, pretty } from './commands.js';
import { isShown } from './look.js';

const tip = (label, id) => label + (keysFor(id) ? `  ${pretty(keysFor(id).split(' ')[0])}` : '');

export function bar(app) {
  const el = $('#bar');
  const back = iconButton('back', tip('Back', 'back'), () => run('back'));
  const next = iconButton('forward', tip('Forward', 'forward'), () => run('forward'));
  const tabs = h('div.tabs', { role: 'tablist', 'aria-label': 'Open files' });
  const changed = h('button.changes', { type: 'button', hidden: true, onclick: () => run('changes') });
  const text = iconButton('text', tip('Text and colours', 'settings'), () => run('settings'), { id: 'look' });
  const panel = iconButton('panel', tip('Contents and highlights', 'side'), () => run('side'));
  el.append(iconButton('sidebar', tip('Files', 'rail'), () => run('rail')), back, next, tabs, changed, text, panel);

  function draw() {
    const { tab } = app;
    back.disabled = !tab?.back.length;
    next.disabled = !tab?.next.length;
    const names = app.tabs.map(t => basename(t.path));
    tabs.replaceChildren(...app.tabs.map((t, i) => {
      const on = i === app.at && !!app.doc, twin = names.filter(n => n === names[i]).length > 1 || app.tabs.length === 1;
      return h('div.tab', { class: on ? 'on' : '', title: tidy(t.path, app.host.home), onauxclick: e => e.button === 1 && app.closeTab(i) },
        h('button', { type: 'button', role: 'tab', 'aria-selected': String(on), onclick: () => app.goTab(i) },
          twin && h('small', basename(dirname(t.path)) + ' / '), h('span', { dir: 'auto' }, names[i])),
        iconButton('close', 'Close', () => app.closeTab(i)));
    }));
    tabs.querySelector('.on')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    drawChanges();
  }
  function drawChanges() {
    const n = app.doc?.changes.length ?? 0;
    changed.hidden = !n;
    if (n) { changed.replaceChildren(icon('changes', 15), h('span', plural(n, 'change'))); changed.title = `${plural(n, 'change')} ${app.doc.baseline.label}`; }
  }
  for (const t of ['show', 'home', 'tabs']) app.addEventListener(t, draw);
  for (const t of ['changes', 'drawn']) app.addEventListener(t, drawChanges);

  // With no Mac title bar above it, the empty part of the strip moves the window.
  if (app.host.drag) {
    el.addEventListener('mousedown', e => { if (e.button === 0 && !e.target.closest('button,input,.tab')) app.host.drag().catch(() => {}); });
    el.addEventListener('dblclick', e => { if (!e.target.closest('button,input,.tab')) app.host.zoom().catch(() => {}); });
  }
  draw();
}

/** The right side: contents, what changed, highlights. */
export function side(app) {
  const body = $('#side-body'), head = $('#side-tabs'), foot = $('#side-foot');
  const VIEWS = { outline: 'Contents', changes: 'Changes', notes: 'Highlights' };
  let spy = [], now = -1, linked = null;

  function draw() {
    head.replaceChildren(...Object.entries(VIEWS).map(([id, label]) => {
      const n = id === 'changes' ? app.doc?.changes.length : id === 'notes' ? app.doc?.marks.length : 0;
      return h('button', { type: 'button', role: 'tab', 'aria-selected': String(prefs.panel === id), onclick: () => { prefs.panel = id; draw(); } }, label, n ? h('small', String(n)) : null);
    }));
    ({ outline, changes, notes }[prefs.panel] ?? outline)();
    drawFoot();
  }

  // The outline is drawn like a leaf: a stem that fills as you read, and a vein per section as long as its text.
  function outline() {
    const { doc } = app;
    spy = [];
    now = -1;
    if (!doc) { body.replaceChildren(); return; }
    if (!doc.headings.length) { body.replaceChildren(h('p.hint', 'This file has no headings.')); return; }
    const least = Math.min(...doc.headings.map(x => x.level));
    const lengths = doc.headings.map((x, i) => (doc.headings[i + 1]?.line ?? doc.parsed.lines) - x.line);
    const most = Math.max(...lengths);
    const rows = doc.headings.map((x, i) => h('li', { class: 'd' + Math.min(4, x.level - least) },
      h('button', { type: 'button', title: x.text.length > 60 ? x.text : null, style: { '--vein': (0.15 + 0.85 * Math.sqrt(lengths[i] / most)).toFixed(2) }, onclick: () => app.jump(doc.find(x.id), { smooth: true }) }, h('span', { dir: 'auto' }, x.text || 'Untitled'))));
    body.replaceChildren(h('ol.stem', rows));
    spy = doc.blocks.filter(b => b.level).map(b => b.el);
    follow();
  }
  function follow() {
    if (prefs.panel !== 'outline' || !spy.length || !isShown('side')) return;
    const line = app.stage.getBoundingClientRect().top + 90;
    let lo = 0, hi = spy.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (spy[mid].hidden || spy[mid].getBoundingClientRect().top <= line) lo = mid + 1; else hi = mid; }
    let i = app.progress === 1 ? spy.length - 1 : lo - 1;
    while (i > 0 && spy[i].hidden) i--;
    if (i === now) return;
    const rows = body.querySelectorAll('.stem > li');
    now = i;
    rows.forEach((r, n) => { r.classList.toggle('read', n < i); r.classList.toggle('here', n === i); });
    const row = rows[i];
    if (row) { const r = row.getBoundingClientRect(), b = body.getBoundingClientRect(); if (r.top < b.top + 40 || r.bottom > b.bottom - 40) body.scrollTop += r.top - b.top - b.height / 2.5; }
  }

  function changes() {
    const { doc } = app;
    if (!doc) { body.replaceChildren(); return; }
    const picker = h('button.pick', { type: 'button', onclick: e => compareMenu(app, e.currentTarget) }, doc.baseline ? doc.baseline.label[0].toUpperCase() + doc.baseline.label.slice(1) : 'Compare with…', icon('down', 14));
    const words = { added: 'New', changed: 'Edited', removed: 'Removed' };
    body.replaceChildren(picker, doc.changes.length
      ? h('ol.list', doc.changes.map((c, i) => h('li', h('button', { type: 'button', class: c.type, onclick: () => { app.change = i; app.jump(c.el, { flash: true, center: true }); } }, h('small', words[c.type]), h('span', { dir: 'auto' }, plainLine(c.label))))))
      : h('p.hint', doc.baseline ? 'Nothing is different.' : 'Nothing has changed since you last read this file. When something does, each edit is marked here and on the page.'),
      app.host.canWatch && !doc.builtIn ? h('label.setting', h('span', 'Follow edits as they are made'), h('input', { type: 'checkbox', role: 'switch', checked: prefs.follow, onchange: e => { prefs.follow = e.target.checked; } })) : '',
      doc.changes.length && doc.baseline.kind === 'seen' ? h('button.wide', { type: 'button', onclick: () => run('markRead') }, icon('check', 16), 'Mark as read') : '');
  }

  function notes() {
    const { doc } = app;
    if (!doc) { body.replaceChildren(); return; }
    const order = [...doc.marks].sort((a, b) => (a.at?.from ?? 1e12) - (b.at?.from ?? 1e12));
    body.replaceChildren(order.length
      ? h('ol.list', order.map(m => h('li', h('button', { type: 'button', class: 'mark ' + m.colour, onclick: e => {
        if (!m.at) { editMark(app, m, e.currentTarget); return; }
        const r = doc.index.range(m.at.from, m.at.to);
        app.jump(r.startContainer.parentElement, { center: true });
      } }, h('span', { dir: 'auto' }, m.quote.length > 180 ? m.quote.slice(0, 180) + '…' : m.quote), m.note && h('em', { dir: 'auto' }, m.note), !m.at && h('small', 'No longer in the file')))))
      : h('p.hint', 'Select some text on the page to highlight it or add a note. Highlights are kept beside the file and never change it.'),
      order.length ? h('button.wide', { type: 'button', onclick: () => run('copyNotes') }, icon('copy', 16), 'Copy all as Markdown') : '');
  }

  function drawFoot() {
    const { doc } = app;
    if (!doc) { foot.replaceChildren(); return; }
    const { tasks, tasksDone } = doc.parsed;
    foot.replaceChildren(
      ...(tasks ? [h('div.fact', h('span', `${tasksDone} of ${tasks} tasks done`), h('div.meter', h('i', { style: { width: `${(100 * tasksDone) / tasks}%` } })))] : []),
      ...(doc.broken?.length ? [h('button.fact', { type: 'button', onclick: () => { app.bad = ((app.bad ?? -1) + 1) % doc.broken.length; app.jump(doc.broken[app.bad], { flash: true, center: true }); } }, icon('unlink', 14), plural(doc.broken.length, 'broken link'))] : []),
      ...(linked?.path === doc.path && linked.from.length ? [h('button.fact', { type: 'button', onclick: e => popover(e.currentTarget, h('div.menu', linked.from.map(p => h('button', { type: 'button', onclick: () => { closePopover(); app.open(p); } }, basename(p), h('small', basename(dirname(p)))))), { label: 'Files that link here' }) }, icon('link', 14), `Linked from ${plural(linked.from.length, 'file')}`)] : []));
  }

  for (const t of ['show', 'home', 'drawn']) app.addEventListener(t, draw);
  onPref(key => { if (key === 'follow' && prefs.panel === 'changes') draw(); });
  document.addEventListener('panels', () => { now = -1; follow(); }); // you may have moved on while the panel was hidden
  app.addEventListener('changes', draw);
  app.addEventListener('marks', draw);
  app.addEventListener('links', drawFoot);
  app.addEventListener('scroll', follow);
  app.addEventListener('folded', () => { now = -1; follow(); });
  return {
    draw, to: id => { prefs.panel = id; if (!isShown('side')) run('side'); draw(); },
    /** Reading every file to see who links here is only done when asked. */
    async linkedFrom() { const { doc } = app; if (!doc) return; linked = { path: doc.path, from: await app.library.linkedFrom(doc.path) }; if (!isShown('side')) run('side'); drawFoot(); if (!linked.from.length) toast('No file in your folders links to this one.'); },
  };
}
const plainLine = s => s.replace(/^[\s>#*+-]+|^\d+[.)]\s+/, '').replace(/[*_`]{1,3}/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').trim() || s;

function compareMenu(app, anchor) {
  const { doc, host } = app;
  const list = h('div.menu',
    h('button', { type: 'button', onclick: () => { closePopover(); app.compareWithFile(); } }, 'Another file…'),
    doc.baseline && h('button', { type: 'button', onclick: () => { closePopover(); doc.compareWith(null); } }, 'Stop comparing'));
  const pop = popover(anchor, list, { label: 'Compare with' });
  if (!pop || !host.canGit) return;
  const wait = h('p', 'Looking for earlier versions in Git…');
  list.append(wait);
  host.commits(doc.path).then(all => {
    wait.remove();
    if (!all?.length) { list.append(h('p', 'This file has no history in Git.')); return; }
    list.append(h('h3', 'Earlier versions in Git'), ...all.map((c, i) => h('button', { type: 'button', onclick: async () => {
      closePopover();
      const text = await host.versionAt(doc.path, c.id).catch(() => null);
      if (text == null) { toast('That version could not be read.'); return; }
      await doc.compareWith({ kind: 'commit', label: i ? `since “${c.subject.slice(0, 40)}”` : 'since the last commit', text });
      if (!doc.changes.length) toast('The file is the same as in that version.');
    } }, h('span', i ? c.subject : `Last commit: ${c.subject}`), h('small', ago(c.at)))));
    pop.place();
  }, () => wait.replaceWith(h('p', 'Git could not be read here.')));
}

export function editMark(app, m, anchor) {
  const { doc } = app;
  const note = h('textarea', { rows: 3, placeholder: 'Add a note', value: m.note, 'aria-label': 'Note', autofocus: true });
  note.addEventListener('input', () => { m.note = note.value; doc.marksChanged(); });
  popover(anchor, h('div.markbox',
    h('div.row', ['yellow', 'green', 'blue', 'rose'].map(c => h('button.dot', { type: 'button', class: c, 'aria-label': c, 'aria-pressed': String(m.colour === c), onclick: e => { m.colour = c; for (const d of e.currentTarget.parentElement.children) d.setAttribute('aria-pressed', String(d === e.currentTarget)); doc.marksChanged(); } })),
      h('span.gap'), iconButton('trash', 'Remove highlight', () => { closePopover(); doc.removeMark(m.id); })),
    note), { label: 'Highlight' });
}
