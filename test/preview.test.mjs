// Finder's preview, run the way macOS runs it: the built script alone, in an engine with no page and no Node.
import vm from 'node:vm';
import { readFileSync, readdirSync } from 'node:fs';
import { page, test, eq, ok, go } from './bench.mjs';
import { RUNS } from './attacks.mjs';
page();
const code = f => readFileSync(new URL(`../dist/preview/${f}.js`, import.meta.url), 'utf8');
const engine = () => { const c = vm.createContext({}); c.pataLoad = part => vm.runInContext(code(part), c); vm.runInContext(code('preview'), c); return (text, name = 'a.md') => c.pataPreview(text, name); };
const make = engine();
const read = html => new DOMParser().parseFromString(html, 'text/html');

test('sets a page with headings, tables, ticks, code, callouts and formulas', () => {
  const d = read(make('---\ntitle: Plan\ntags: [a, b]\n---\n# Hi\n\n- [ ] one\n- [x] two\n\n| a | b |\n|---|--:|\n| 1 | 2 |\n\n```js\nlet x;\n```\n\n> [!TIP] Go\n> now\n\nSum $a^2$ :rocket:\n\nবাংলা লেখা\n'));
  eq([d.querySelector('h1').textContent, d.querySelectorAll('.tick').length, d.querySelectorAll('.tick[checked]').length, d.querySelector('td[align]')?.textContent, d.querySelector('.codebox figcaption').textContent, d.querySelector('.callout.tip .callout-title').textContent, d.querySelectorAll('math').length, d.querySelectorAll('.front dt').length, d.querySelectorAll('.s-bn').length],
    ['Hi', 2, 1, '2', 'js', 'Go', 1, 2, 1]);
  ok(d.body.textContent.includes('🚀'), 'no emoji');
  ok(d.querySelector('style').textContent.includes('prefers-color-scheme'), 'no night colours');
});
test('sets text between backticks in its own script, and wraps text boxes', () => {
  const d = read(make('Title `বাবার জানাজার দিন` and `npm i`\n\n```text\nগল্প, bangla golpo, bangla story\n```\n\n```\n+--+    +--+\n```\n\n```sh\nls\n```\n\n| Day | Concept |\n|---|---|\n| Mon | ' + 'word '.repeat(30) + '|\n'));
  eq([...d.querySelectorAll('code')].map(c => c.className), ['s-bn', '', 's-bn', '', '']);
  eq([...d.querySelectorAll('.codebox')].map(c => c.className), ['codebox bare wrap', 'codebox bare', 'codebox']);
  eq([...d.querySelectorAll('th')].map(c => c.className), ['', 'w-3']);
});
test('keeps plain HTML, as READMEs use it', () => {
  const d = read(make('<p align="center"><b>Tool</b><br><a href="https://x.example" onclick="hit()">site</a> <img src="logo.png" alt="Logo"></p>\n\n<details><summary>More</summary>\n\ntext\n\n</details>\n\nA 1 < 2 & 3 > 2 <kbd>⌘</kbd>'));
  eq([d.querySelector('p').getAttribute('align'), d.querySelector('p a').href, d.querySelector('.no-image').textContent, d.querySelector('details summary').textContent, d.querySelector('kbd').textContent], ['center', 'https://x.example/', 'Logo', 'More', '⌘']);
  ok(d.body.textContent.includes('A 1 < 2 & 3 > 2'), d.body.textContent);
});
const FINE = new Set('SECTION ARTICLE P DIV SPAN A IMG BR HR H1 H2 H3 H4 H5 H6 UL OL LI BLOCKQUOTE PRE CODE EM STRONG B I S DEL INS MARK SUB SUP TABLE THEAD TBODY TFOOT TR TH TD CAPTION DETAILS SUMMARY FIGURE FIGCAPTION SMALL DL DT DD ABBR KBD Q CENTER TT'.split(' '));
test(`${RUNS.length} attacks leave nothing that can act`, () => {
  for (const a of RUNS) for (const text of [a, `para ${a} para`, `<div>\n\n${a}\n\n</div>`]) {
    const d = read(make(text)), bad = [];
    ok(d.head.querySelector('meta[http-equiv]').content.startsWith("default-src 'none'"), 'no policy');
    for (const el of d.body.querySelectorAll('*')) {
      if (!el.closest('math') && !FINE.has(el.nodeName) && !el.matches('input.tick[disabled]')) bad.push(el.nodeName);
      for (const x of el.attributes) if (/^on/i.test(x.name) || (x.name === 'style' && !el.closest('math')) || (['href', 'src', 'srcset', 'action', 'srcdoc', 'data', 'xlink:href'].includes(x.name) && !/^(https?:\/\/|mailto:|#|data:image\/(png|jpe?g|gif|webp|avif);)/i.test(x.value))) bad.push(`${x.name}=${x.value}`);
    }
    eq(bad, [], 'in: ' + text);
    eq(d.head.querySelectorAll('script,link,base,meta[http-equiv=refresh]').length, 0);
  }
});
for (const [name, text] of Object.entries({ tags: '<b '.repeat(60_000), quotes: '<a b="'.repeat(60_000), comments: '<!--'.repeat(60_000), attributes: '<b ' + 'x=y '.repeat(90_000), brackets: '['.repeat(50_000), skipped: '<script>'.repeat(40_000), 'one long line': 'x'.repeat(5_000_000) }))
  test('stays quick: ' + name, () => { const t = performance.now(); make(text); ok(performance.now() - t < 1500, `${(performance.now() - t).toFixed(0)} ms`); });
test('is ready soon enough for the space bar', () => {
  const text = readFileSync(new URL('../web/welcome.md', import.meta.url), 'utf8');
  const t = performance.now(); const fresh = engine(), a = performance.now(); fresh(text); const b = performance.now();
  console.log(`     start ${(a - t).toFixed(0)} ms, first page with formulas ${(b - a).toFixed(0)} ms, page of ${(make(text).length / 1e3).toFixed(0)} KB`);
  ok(b - t < 1500, 'slow');
});
await go();
