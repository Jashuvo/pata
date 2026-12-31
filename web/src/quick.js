// Quick open: type a few letters of a file, a heading (#) or a command (>).
import { h, icon, $ } from './ui.js';
import { basename, tidy, where } from './path.js';
import { recents } from './store.js';
import { commands, run, pretty } from './commands.js';

/** Letters in order, better when together, at word starts and in the file's name. Returns 0 for no match. */
export function score(text, query) {
  const t = text.toLowerCase(), q = query.toLowerCase().replace(/\s+/g, '');
  if (!q) return 1;
  const straight = t.lastIndexOf(q), name = t.lastIndexOf('/') + 1;
  if (straight >= 0) return 1000 - Math.min(400, t.length) + (straight >= name ? 500 : 0) + (straight === name ? 300 : 0);
  let i = 0, total = 0, last = -2;
  for (let k = 0; k < t.length && i < q.length; k++) {
    if (t[k] !== q[i]) continue;
    total += last === k - 1 ? 8 : /[^\p{L}\p{N}]/u.test(t[k - 1] ?? '/') ? 6 : 1;
    if (k >= name) total += 2;
    last = k;
    i++;
  }
  return i === q.length ? total : 0;
}

export function quickOpen(app, start = '') {
  $('.veil')?.remove();
  const before = document.activeElement;
  const input = h('input', { type: 'text', value: start, placeholder: 'Find a file. # for headings, > for commands', 'aria-label': 'Quick open', spellcheck: false, autocomplete: 'off' });
  const list = h('ul', { role: 'listbox' });
  const veil = h('div.veil.top', { onpointerdown: e => e.target === veil && close() }, h('div.quick', { role: 'dialog', 'aria-label': 'Quick open' }, h('label', icon('search'), input), list));
  const close = () => { veil.remove(); before?.focus?.(); };
  let items = [], at = 0, turn = 0, beyond = [];

  const fileItem = path => ({ label: basename(path), hint: where(path), title: tidy(path, app.host.home), icon: 'file', go: e => app.open(path, { newTab: !!e?.metaKey }) });
  function find() {
    const v = input.value;
    if (v.startsWith('>')) {
      const q = v.slice(1).trim();
      return commands().map(c => [score(c.label, q), { label: c.label, keys: c.keys, icon: c.icon, go: () => run(c.id) }]).filter(([s]) => s).sort((a, b) => b[0] - a[0]).map(x => x[1]);
    }
    if (v.startsWith('#')) {
      const q = v.slice(1).trim();
      return (app.doc?.headings ?? []).map((x, i) => [score(x.text, q) || 0, i, { label: x.text, level: x.level, icon: 'hash', go: () => app.jump(app.doc.find(x.id), { flash: true }) }]).filter(([s]) => s).sort((a, b) => (q ? b[0] - a[0] : 0) || a[1] - b[1]).map(x => x[2]);
    }
    const q = v.trim(), late = recents().map(r => r.path);
    const all = [...new Set([...late, ...app.library.files])];
    if (!q) return late.slice(0, 12).map(fileItem);
    const ranked = all.map(p => [score(p, q) + (late.includes(p) && score(p, q) ? 60 : 0), p]).filter(([s]) => s).sort((a, b) => b[0] - a[0]).slice(0, 40).map(x => x[1]);
    return [...new Set([...ranked, ...beyond.filter(p => score(p, q))])].slice(0, 50).map(fileItem);
  }
  function draw(keep = false) {
    items = find();
    if (!keep) at = 0;
    at = Math.min(at, Math.max(0, items.length - 1));
    list.replaceChildren(...(items.length ? items.map((x, i) => h('li', { role: 'option', title: x.title ?? '', 'aria-selected': String(i === at), onclick: e => pick(i, e), onpointermove: () => { if (at !== i) { at = i; mark(); } } },
      icon(x.icon, 16), h('span', { dir: 'auto', style: x.level ? { 'padding-inline-start': (x.level - 1) * 12 + 'px' } : {} }, x.label), x.hint && h('small', x.hint), x.keys && h('kbd', pretty(x.keys.split(' ')[0])))) : [h('li.none', input.value.trim() ? 'Nothing matches' : 'Files you open will show here')]));
  }
  const mark = () => { [...list.children].forEach((li, i) => li.setAttribute('aria-selected', String(i === at))); list.children[at]?.scrollIntoView?.({ block: 'nearest' }); };
  const pick = (i, e) => { const x = items[i]; if (!x) return; close(); x.go(e); };
  input.addEventListener('input', () => {
    draw();
    const mine = ++turn, q = input.value.trim();
    if (app.host.findByName && q.length >= 3 && !/^[>#]/.test(q)) setTimeout(async () => { // the rest of the Mac, by name, once you pause
      if (mine !== turn) return;
      const more = await app.host.findByName(q).catch(() => []);
      if (mine === turn && more.length && veil.isConnected) { beyond = more; draw(true); }
    }, 220);
  });
  input.addEventListener('keydown', e => {
    if (e.isComposing) return;
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); at = (at + 1) % Math.max(1, items.length); mark(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); at = (at - 1 + items.length) % Math.max(1, items.length); mark(); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(at, e); }
  });
  document.body.append(veil);
  draw();
  input.focus();
}
