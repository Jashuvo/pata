// Two things a look at the screen can miss: colours too faint to read, and class names that mean one thing in the
// window and another in the document.
import { readFileSync } from 'node:fs';
import { test, ok, go } from './bench.mjs';

const css = f => readFileSync(new URL(`../web/css/${f}.css`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

const blocks = [...css('theme').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sel, body]) => ({ sel: sel.trim(), vars: Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*([^;]+)/g)].map(m => [m[1], m[2].trim()])) }));
function colours(palette, mode) {
  const v = {};
  for (const { sel, vars } of blocks) {
    const p = /\[data-palette="(\w+)"\]/.exec(sel)?.[1], dark = sel.includes('[data-mode="dark"]') && !sel.includes(':not([data-mode="dark"])'), light = sel.includes(':not([data-mode="dark"])');
    if (!sel.startsWith(':root') || sel.includes('data-font') || (p && p !== palette) || (dark && mode !== 'dark') || (light && mode === 'dark')) continue;
    Object.assign(v, vars);
  }
  return name => { let x = v[name]; while (x?.startsWith('var(')) x = v[x.slice(4, -1)]; return x; };
}
const light = hex => { const [r, g, b] = (hex.length === 4 ? hex.slice(1).split('').map(c => c + c) : hex.slice(1).match(/../g)).map(c => { const x = parseInt(c, 16) / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const PAIRS = [
  ...['--ink', '--dim', '--link', '--good', '--warn', '--bad', '--info', '--plum'].map(c => [c, '--page']),
  ...['--ink', '--dim', '--link'].flatMap(c => [[c, '--soft'], [c, '--press']]),
  ...['good', 'warn', 'bad', 'info', 'plum'].flatMap(c => [[`--${c}`, `--${c}-soft`], ['--ink', `--${c}-soft`]]),
  ...['yellow', 'green', 'blue', 'rose'].map(c => ['--ink', `--hl-${c}`]),
  ...['constant', 'string', 'comment', 'keyword', 'parameter', 'function', 'string-expression', 'punctuation', 'link'].map(c => [`--c-token-${c}`, '--soft']),
  ['--ink', '--sun-soft'], ['--link', '--sun-soft'], ['--on-sun', '--sun'], ['--page', '--link'],
  ['--frame-ink', '--frame'], ['--frame-ink', '--frame-on'], ['--frame-dim', '--frame'], ['--frame-mark', '--frame'], ['--frame-strong', '--frame-on'], ['--frame-dim', '--frame-on'],
];
for (const palette of ['glass', 'leaf', 'ink', 'river', 'sand']) for (const mode of ['light', 'dark']) test(`text is easy to read: ${palette}, ${mode}`, () => {
  const find = colours(palette, mode);
  // Glass: what the Mac's sidebar material comes to over an ordinary desktop, near enough
  const of = name => (palette === 'glass' && ['--frame', '--frame-on'].includes(name) ? (mode === 'dark' ? { '--frame': '#262b29', '--frame-on': '#3a3f3d' } : { '--frame': '#e4e8e6', '--frame-on': '#d0d6d3' })[name] : find(name));
  const faint = PAIRS.map(([a, b]) => [a, b, contrast(of(a), of(b))]).filter(x => x[2] < 4.5).map(([a, b, r]) => `${a} on ${b} ${r.toFixed(2)}`);
  ok(!faint.length, faint.join(', '));
});

test('a switch that is off does not look as if it were on', () => {
  const mix = (a, b, part) => '#' + a.slice(1).match(/../g).map((x, i) => Math.round(parseInt(x, 16) * part + parseInt(b.slice(1).match(/../g)[i], 16) * (1 - part)).toString(16).padStart(2, '0')).join('');
  const full = c => (c.length === 4 ? '#' + c.slice(1).split('').map(x => x + x).join('') : c), part = +/"switch"\][^}]*var\(--dim\) (\d+)%/.exec(css('app'))[1] / 100;
  for (const palette of ['glass', 'leaf', 'ink', 'river', 'sand']) for (const mode of ['light', 'dark']) {
    const find = n => full(colours(palette, mode)(n)), r = contrast(mix(find('--dim'), find('--page'), part), find('--link'));
    ok(r > 2, `${palette}, ${mode}: ${r.toFixed(2)}`);
  }
});

test('no class means one thing in the window and another in the document', () => {
  const bare = f => new Set([...css(f).replace(/@font-face\s*\{[^}]*\}/g, '').matchAll(/([^{};]+)\{/g)].flatMap(m => m[1].split(/,(?![^(]*\))/)).map(s => s.trim()).filter(s => /^\.[\w-]+(?::[\w-]+(?:\([^)]*\))?|\.[\w-]+)*$/.test(s)).flatMap(s => [...s.replace(/\([^)]*\)/g, '').matchAll(/\.([a-z][\w-]*)/g)].map(m => m[1])));
  const all = f => new Set([...css(f).matchAll(/\.([a-z][\w-]*)/g)].map(m => m[1]));
  const fine = new Set(['icon', 'doc']); // the same thing in both places
  const both = [...bare('app')].filter(c => all('doc').has(c) && !fine.has(c)).concat([...bare('doc')].filter(c => all('app').has(c) && !fine.has(c)));
  ok(!both.length, both.join(', '));
});
await go();
