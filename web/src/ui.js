// Small DOM helpers. Text always goes in as text: nothing here parses HTML except the app's own icon shapes.
import icons from './icons.js';

export const $ = (sel, root = document) => root.querySelector(sel);

/** h('button.primary', { onclick }, 'Open') */
export function h(spec, props, ...children) {
  const [tag, ...classes] = spec.split('.');
  const el = document.createElement(tag || 'div');
  if (classes.length) el.className = classes.join(' ');
  if (props && (typeof props !== 'object' || props.nodeType || Array.isArray(props))) { children.unshift(props); props = null; }
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className += ' ' + v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'style') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k in el && !['list', 'form'].includes(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(3).filter(c => c != null && c !== false).map(c => (c.nodeType ? c : String(c))));
  return el;
}

const iconSource = new DOMParser();
export function icon(name, size = 18) {
  const svg = iconSource.parseFromString(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icons[name] ?? ''}</svg>`,
    'image/svg+xml').documentElement;
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('aria-hidden', 'true');
  return document.importNode(svg, true);
}

export const iconButton = (name, label, onclick, props = {}) =>
  h('button.icon', { type: 'button', title: label, 'aria-label': label, onclick, ...props }, icon(name));

export function toast(message, { action, run, ms = 4500 } = {}) {
  const box = $('#toasts');
  const el = h('div.toast', { role: 'status' }, h('span', message),
    action && h('button', { type: 'button', onclick: () => { el.remove(); run(); } }, action));
  box.append(el);
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => el.remove(), ms);
  return el;
}

/** A panel anchored to an element or a point. Closes on Escape, a click elsewhere, or a second press. */
let openPop = null;
export function closePopover() { openPop?.close(); }
export function popover(anchor, content, { cls = '', focus = true, label = '' } = {}) {
  if (openPop && openPop.anchor === anchor && anchor.nodeType) { openPop.close(); return null; }
  closePopover();
  const el = h('div.pop', { class: cls, role: 'dialog', 'aria-label': label }, content);
  const before = document.activeElement;
  document.body.append(el);
  const place = () => {
    const r = anchor.nodeType ? anchor.getBoundingClientRect() : anchor;
    const w = el.offsetWidth, t = el.offsetHeight, gap = 8;
    const x = Math.min(Math.max(gap, r.left + r.width / 2 - w / 2), innerWidth - w - gap);
    const below = r.bottom + gap, fits = below + t <= innerHeight - gap;
    el.style.left = Math.round(x) + 'px';
    el.style.top = Math.round(fits || r.top - gap - t < gap ? Math.min(below, Math.max(gap, innerHeight - t - gap)) : r.top - gap - t) + 'px';
  };
  place();
  const inWindow = e => e.clientX >= 0 && e.clientY >= 0 && e.clientX <= innerWidth && e.clientY <= innerHeight;
  const away = e => { if (inWindow(e) && !el.contains(e.target) && !(anchor.nodeType && anchor.contains(e.target))) pop.close(); };
  const esc = e => { if (e.key === 'Escape') { e.stopPropagation(); pop.close(); if (before?.isConnected) before.focus?.(); } };
  addEventListener('pointerdown', away, true);
  el.addEventListener('keydown', esc);
  const pop = openPop = {
    anchor, el, place,
    close() {
      removeEventListener('pointerdown', away, true);
      el.remove();
      if (openPop === pop) openPop = null;
    },
  };
  if (focus) (el.querySelector('[autofocus]') ?? el.querySelector('button,input,textarea'))?.focus();
  return pop;
}

/** A question in the middle of the window. Resolves to the value of the pressed button, or null. */
export function ask({ title, body, buttons }) {
  return new Promise(done => {
    const finish = v => { dlg.remove(); before?.focus?.(); done(v); };
    const before = document.activeElement;
    const dlg = h('div.veil', { onclick: e => e.target === dlg && finish(null), onkeydown: e => e.key === 'Escape' && (e.stopPropagation(), finish(null)) },
      h('div.sheet', { role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
        h('h2', title), body,
        h('div.row.end', buttons.map(b => h('button', { type: 'button', class: b.primary ? 'primary' : 'plain', onclick: () => finish(b.value) }, b.label)))));
    document.body.append(dlg);
    (dlg.querySelector('.primary') ?? dlg.querySelector('button')).focus();
  });
}

export const plural = (n, one, many = one + 's') => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;

export function ago(ms) {
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return plural(Math.floor(s / 3600), 'hour') + ' ago';
  if (s < 86400 * 7) return plural(Math.floor(s / 86400), 'day') + ' ago';
  return new Date(ms).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function debounce(fn, ms) {
  let t;
  const run = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  run.cancel = () => clearTimeout(t);
  return run;
}

let clipboard = text => navigator.clipboard.writeText(text);
export const setClipboard = fn => { clipboard = fn; };
export async function copyText(text, said = 'Copied') {
  try { await clipboard(text); toast(said); return true; } catch { toast('That could not be copied.'); return false; }
}
