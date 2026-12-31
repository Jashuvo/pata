// Everything the app can do, by name. The Mac menu bar, the keyboard, the quick-open list and buttons all run these.
const list = new Map();
const PICTURES = {
  open: 'open', openFolder: 'folder', welcome: 'tip', reopenTab: 'history', find: 'search', searchFiles: 'search', rail: 'sidebar', side: 'panel', justPage: 'page',
  bigger: 'plus', smaller: 'minus', actual: 'text', wider: 'wide', narrower: 'wide', settings: 'text', default: 'check', changes: 'changes', nextChange: 'down', prevChange: 'up',
  markRead: 'check', follow: 'eye', compareFile: 'changes', fold: 'fold', unfold: 'unfold', source: 'code', speak: 'speak', linked: 'link', copyMarkdown: 'copy', copyPath: 'copy',
  copyNotes: 'notes', edit: 'edit', editWith: 'edit', reveal: 'reveal', saveHTML: 'save', print: 'print', refresh: 'refresh',
};
let last = { id: '', at: 0 };

export function command(id, label, keys, run, { when = () => true, hidden = false } = {}) { list.set(id, { id, label, keys, run, when, hidden, icon: PICTURES[id] ?? 'command' }); }
export function run(id) {
  const c = list.get(id);
  if (!c || !c.when()) return false;
  if (last.id === id && performance.now() - last.at < 60) return true; // the same press arriving twice
  last = { id, at: performance.now() };
  c.run();
  return true;
}
export const commands = () => [...list.values()].filter(c => !c.hidden && c.when());
export const keysFor = id => list.get(id)?.keys ?? '';

const SIGNS = { cmd: '⌘', shift: '⇧', alt: '⌥', ctrl: '⌃', up: '↑', down: '↓', tab: '⇥' };
/** "shift+cmd+f" as "⇧⌘F" */
export const pretty = keys => keys.split('+').map(k => SIGNS[k] ?? k.toUpperCase()).join('');

/** In a browser there is no menu bar, so the page listens for the shortcuts itself. */
export function listen({ menuBar }) {
  addEventListener('keydown', e => {
    if (e.isComposing) return;
    const typing = e.target.closest?.('input:not([type=checkbox]),textarea,[contenteditable]');
    const cmd = e.metaKey || (!/Mac/.test(navigator.platform) && e.ctrlKey);
    if (cmd && menuBar) return; // the Mac menu bar handles these
    const parts = [e.ctrlKey && !cmd && 'ctrl', e.altKey && 'alt', e.shiftKey && 'shift', cmd && 'cmd'].filter(Boolean);
    const key = { ArrowUp: 'up', ArrowDown: 'down', Tab: 'tab' }[e.key] ?? (e.code.startsWith('Key') ? e.code.slice(3).toLowerCase() : e.key.toLowerCase());
    if (!cmd && !parts.includes('ctrl') && typing) return;
    const press = [...parts, key].join('+');
    for (const c of list.values()) if (c.keys && c.keys.split(' ').includes(press) && c.when()) { e.preventDefault(); run(c.id); return; }
  });
}
