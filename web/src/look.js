// Text and colours: applies the settings to the page, and the panel that changes them.
import { h, icon, iconButton, $, popover, closePopover } from './ui.js';
import { prefs, onPref } from './store.js';
import { offerDefault } from './home.js';

export const PALETTES = { glass: 'Glass', leaf: 'Leaf', ink: 'Ink', river: 'River', sand: 'Sand' };
const FONTS = { serif: 'Serif', sans: 'Sans', round: 'Round', mono: 'Mono' };
const night = matchMedia('(prefers-color-scheme: dark)');
const STEP = { size: [13, 30], width: [26, 60] };

/** Below these widths a panel lies over the page, and only while you use it. */
const OVER = { rail: '(max-width: 760px)', side: '(max-width: 1020px)' };
const lies = name => matchMedia(OVER[name]).matches;
export const isShown = name => (lies(name) ? document.body.classList.contains(name + '-over') : prefs[name]);
export function showPanel(name, on = !isShown(name)) {
  return smoothly(() => { if (lies(name)) document.body.classList.toggle(name + '-over', on); else prefs[name] = on; }).then(() => document.dispatchEvent(new Event('panels')));
}
/** Slides the page to its new width in one short move, where macOS can and the reader has not asked for less motion. */
export function smoothly(change) {
  if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const t = document.startViewTransition(change);
    for (const p of [t.ready, t.finished]) p.catch(() => {}); // a window out of sight skips the motion, not the change
    return t.updateCallbackDone;
  }
  change();
  return Promise.resolve();
}

export function applyLook(app) {
  const root = document.documentElement;
  const mode = prefs.look === 'auto' ? (night.matches ? 'dark' : 'light') : prefs.look;
  const turned = root.dataset.mode && root.dataset.mode + root.dataset.palette !== mode + prefs.palette;
  Object.assign(root.dataset, { mode, palette: prefs.palette in PALETTES ? prefs.palette : 'glass', font: prefs.font });
  root.style.setProperty('--size', prefs.size + 'px');
  root.style.setProperty('--measure', prefs.width + 'em');
  const b = document.body.classList;
  b.toggle('no-rail', !prefs.rail);
  b.toggle('no-side', !prefs.side);
  b.toggle('numbers', prefs.numbers);
  b.toggle('wrap-code', prefs.wrap);
  app.host.frame?.(getComputedStyle(root).getPropertyValue('--frame').trim(), prefs.rail && !lies('rail') ? 264 : 84, root.dataset.palette === 'glass', prefs.look).catch(() => {});
  if (turned) for (const f of app.doc?.article.querySelectorAll('.diagram') ?? []) f.repaint?.(); // diagrams carry their own colours
}

export function watchLook(app) {
  const keepingPlace = () => { app.arrive(); const p = app.place(); applyLook(app); if (p) { app.toPlace({ line: p.line, part: p.part, head: p.head }); app.fit(); } };
  onPref(key => {
    if (['size', 'width', 'font', 'wrap', 'numbers', 'rail', 'side'].includes(key)) keepingPlace();
    else if (['look', 'palette'].includes(key)) applyLook(app);
  });
  night.addEventListener('change', () => applyLook(app));
  matchMedia(OVER.rail).addEventListener('change', () => applyLook(app));
  const away = names => { for (const n of names) document.body.classList.remove(n + '-over'); };
  $('#stage').addEventListener('pointerdown', () => away(['rail', 'side']));
  app.addEventListener('show', () => away(['rail']));
  applyLook(app);
}
/** Paper is white. Diagrams are drawn again for it, and the page takes its own colours back afterwards. */
export async function onPaper(app, job) {
  app.arrive();
  const root = document.documentElement, p = app.place();
  const back = () => p && app.toPlace(p); // laying the page out for paper takes it back to the top
  await app.doc.finish();
  if (root.dataset.mode !== 'dark') { try { return await job(); } finally { back(); } }
  root.dataset.mode = 'light';
  try {
    await Promise.all([...app.doc.article.querySelectorAll('.diagram')].map(f => f.repaint?.()));
    return await job();
  } finally { applyLook(app); back(); }
}
export const nudge = (key, by) => { prefs[key] = Math.min(STEP[key][1], Math.max(STEP[key][0], prefs[key] + by)); };

export function lookPanel(app) {
  const group = (key, options, label) => h('div.choices', { role: 'radiogroup', 'aria-label': label, class: key }, Object.entries(options).map(([id, name]) =>
    h('button', { type: 'button', role: 'radio', 'aria-checked': String(prefs[key] === id), dataset: { v: id }, onclick: e => { prefs[key] = id; for (const x of e.currentTarget.parentElement.children) x.setAttribute('aria-checked', String(x === e.currentTarget)); } },
      key === 'palette' ? h('i') : null, name)));
  const stepper = (key, label, by, show) => {
    const out = h('output', show(prefs[key]));
    const go = d => () => { nudge(key, d); out.textContent = show(prefs[key]); };
    return h('div.setting', h('span', label), iconButton('minus', `${label}: less`, go(-by)), out, iconButton('plus', `${label}: more`, go(by)));
  };
  const toggle = (key, label, after) => {
    const box = h('input', { type: 'checkbox', role: 'switch', checked: prefs[key] });
    box.addEventListener('change', () => { prefs[key] = box.checked; after?.(box.checked); });
    return h('label.setting', h('span', label), box);
  };
  popover($('#look'), h('div.looks',
    group('look', { auto: 'Auto', light: 'Light', dark: 'Dark' }, 'Appearance'),
    group('palette', PALETTES, 'Colours'),
    group('font', FONTS, 'Typeface'),
    stepper('size', 'Text size', 1, v => String(v)),
    stepper('width', 'Line width', 2, v => String(v)),
    toggle('wrap', 'Wrap long code lines'),
    toggle('numbers', 'Line numbers in code'),
    app.host.webImageURL && toggle('webImages', 'Load pictures from the web', on => on && app.doc?.loadWebImages()),
    app.host.canDefault && h('button.wide', { type: 'button', onclick: () => { closePopover(); offerDefault(app); } }, icon('open', 16), 'Open .md files with Pata…')), { label: 'Text and colours', focus: false });
}
