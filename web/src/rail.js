// The left side: search, your folders, and what you read lately.
import { h, icon, iconButton, $, debounce, plural, popover, closePopover } from './ui.js';
import { basename, tidy, where } from './path.js';
import { prefs, recents } from './store.js';
import { run } from './commands.js';
import { isShown, showPanel } from './look.js';

const MANY = 300;

export function rail(app) {
  const shelf = $('#shelf'), box = $('#search');
  let query = '', hunt = null;
  const showAll = new Set();

  const file = (path, label = basename(path), hint = '', two = false) => h('button.row.file', { class: two ? 'two' : '',
    type: 'button', title: tidy(path, app.host.home), dataset: { path }, 'aria-current': app.doc?.path === path ? 'page' : null,
    onclick: e => app.open(path, { newTab: e.metaKey || e.ctrlKey }),
    onauxclick: e => e.button === 1 && app.open(path, { newTab: true }),
  }, h('span.name', { dir: 'auto' }, label), hint && h('small', hint));

  function folder(node, depth, root) {
    const shut = depth ? !prefs.shut.includes('+' + node.path) : prefs.shut.includes(node.path);
    const toggle = () => {
      const key = depth ? '+' + node.path : node.path; // the top level starts open, the rest starts closed
      prefs.shut = prefs.shut.includes(key) ? prefs.shut.filter(k => k !== key) : [...prefs.shut, key].slice(-400);
      draw();
    };
    const row = h('button.row.folder', { type: 'button', 'aria-expanded': String(!shut), onclick: toggle, title: tidy(node.path, app.host.home) }, icon('forward', 14), h('span.name', { dir: 'auto' }, node.name));
    const line = depth ? row : h('div.root', row, iconButton('more', 'Folder options', e => popover(e.currentTarget, h('div.menu',
      app.host.canReveal && h('button', { type: 'button', onclick: () => { closePopover(); app.host.reveal(root); } }, 'Show in Finder'),
      h('button', { type: 'button', onclick: () => { closePopover(); app.library.remove(root); prefs.roots = prefs.roots.filter(r => r !== root); app.rewatch(); } }, 'Remove from Pata'),
      h('p', 'The folder itself stays where it is.')), { label: 'Folder options' })));
    if (shut) return h('li', line);
    const files = showAll.has(node.path) ? node.files : node.files.slice(0, MANY);
    return h('li', line, h('ul', { style: { '--depth': depth + 1 } },
      [...node.folders.values()].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true })).map(f => folder(f, depth + 1, root)),
      files.map(f => h('li', file(f.path, f.name))),
      files.length < node.files.length && h('li', h('button.row.more', { type: 'button', onclick: () => { showAll.add(node.path); draw(); } }, `${node.files.length - files.length} more`))));
  }

  function draw() {
    if (query) return;
    const top = shelf.scrollTop, focus = document.activeElement?.dataset?.path;
    const parts = [];
    for (const [root, entry] of app.library.roots) {
      const tree = app.library.tree(root);
      parts.push(h('ul.tree', folder(tree, 0, root)));
      if (entry.state === 'missing') parts.push(h('p.hint', 'This folder is not there now. If it is on an external drive, connect the drive.'));
      else if (entry.state === 'full') parts.push(h('p.hint', 'This folder is very large, so only its first 5,000 files are listed.'));
      else if (entry.state === 'ready' && !entry.files.length) parts.push(h('p.hint', 'No Markdown files in here yet.'));
    }
    const lately = recents().filter(r => !app.inLibrary(r.path)).slice(0, 8);
    if (lately.length) parts.push(h('h2', 'Read lately'), h('ul.tree', lately.map(r => h('li', file(r.path, r.name, where(r.path), true)))));
    if (!parts.length) parts.push(h('p.hint', 'Add a folder and every Markdown file in it shows here.'));
    shelf.replaceChildren(...parts);
    shelf.scrollTop = top;
    if (focus) shelf.querySelector(`[data-path="${CSS.escape(focus)}"]`)?.focus();
  }

  /** Bold for the words that were looked for, as text and never as markup. */
  function lit(text, terms) {
    const low = text.toLowerCase(), first = Math.max(0, Math.min(...terms.map(t => low.indexOf(t)).filter(i => i >= 0), text.length) - 30);
    const cut = (first ? '…' : '') + text.slice(first, first + 150);
    const out = [];
    let i = 0;
    const lower = cut.toLowerCase();
    while (i < cut.length) {
      const next = terms.map(t => [lower.indexOf(t, i), t.length]).filter(([p]) => p >= 0).sort((a, b) => a[0] - b[0])[0];
      if (!next) { out.push(cut.slice(i)); break; }
      out.push(cut.slice(i, next[0]), h('b', cut.slice(next[0], next[0] + next[1])));
      i = next[0] + next[1];
    }
    return out;
  }
  const search = debounce(async () => {
    hunt?.abort();
    if (!query) { draw(); return; }
    const { signal } = hunt = new AbortController();
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    const found = await app.library.search(query, signal);
    if (signal.aborted) return;
    shelf.replaceChildren(
      h('h2', found.length ? plural(found.length, 'file') : app.library.roots.size ? 'Nothing found' : 'Add a folder to search it'),
      ...found.map(f => h('div.found',
        file(f.path, basename(f.path), f.count ? String(f.count) : ''),
        f.hits.map(x => h('button.hit', { type: 'button', dir: 'auto', onclick: e => app.open(f.path, { line: x.line, words: query, newTab: e.metaKey }) }, lit(x.text.trim(), terms))))));
    shelf.scrollTop = 0;
  }, 160);

  box.addEventListener('input', () => { query = box.value.trim(); query ? search() : (hunt?.abort(), search.cancel(), draw()); });
  box.addEventListener('keydown', e => {
    if (e.key === 'Escape') { box.value = query = ''; hunt?.abort(); search.cancel(); draw(); $('#stage').focus(); }
    if (e.key === 'ArrowDown' || e.key === 'Enter') { const b = shelf.querySelector('button.row, button.hit'); if (b) { e.preventDefault(); e.key === 'Enter' ? b.click() : b.focus(); } }
  });
  shelf.addEventListener('keydown', e => {
    const rows = [...shelf.querySelectorAll('button.row, button.hit')], i = rows.indexOf(document.activeElement);
    if (i < 0) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); rows[i + 1]?.focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); (rows[i - 1] ?? box).focus(); }
    const open = rows[i].getAttribute('aria-expanded');
    if ((e.key === 'ArrowRight' && open === 'false') || (e.key === 'ArrowLeft' && open === 'true')) {
      e.preventDefault();
      rows[i].click();
      shelf.querySelectorAll('button.row, button.hit')[i]?.focus();
    }
  });

  $('#rail-open').append(icon('file', 16), 'Open file');
  $('#rail-open').addEventListener('click', () => run('open'));
  $('#rail-folder').append(icon('folder', 16), 'Add folder');
  $('#rail-folder').addEventListener('click', () => run('openFolder'));
  app.library.addEventListener('change', draw);
  for (const t of ['show', 'home']) app.addEventListener(t, draw);
  draw();
  return { focusSearch: async () => { if (!isShown('rail')) await showPanel('rail', true); box.focus(); box.select(); }, draw };
}
