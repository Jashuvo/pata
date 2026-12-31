// Files that try to run something, reach the app, or hang it.
import { RUNS } from './attacks.mjs';
import { page, folder, standIn, test, eq, ok, go, wait, calls } from './bench.mjs';
page();
const dir = folder({ 'x.md': 'x' });
const { Doc } = await import('../web/src/doc.js');
const { clean } = await import('../web/src/safe.js');
const { openStore, prefs } = await import('../web/src/store.js');
const host = standIn(); openStore(host.store, {});
const draw = async (text, name = '/tmp/h.md') => { const d = new Doc(host, name); document.body.append(d.article); await d.draw(text); await wait(5); return d; };

const allowed = new Set('SECTION P DIV SPAN A IMG BR HR H1 H2 H3 H4 H5 H6 UL OL LI BLOCKQUOTE PRE CODE EM STRONG B I S DEL INS MARK SUB SUP TABLE THEAD TBODY TFOOT TR TH TD CAPTION DETAILS SUMMARY FIGURE FIGCAPTION BUTTON INPUT SMALL DL DT DD ABBR KBD Q CENTER TT'.split(' '));

/** Everything a drawn document holds that could act. The app's own controls sit in [data-ui] or are task ticks. */
function dangers(root) {
  const bad = [];
  for (const el of root.querySelectorAll('*')) {
    const ours = el.closest('[data-ui], .callout-title > svg, .no-image, .katex, .katex-error');
    if (!ours && !allowed.has(el.nodeName) || (!ours && el.nodeName === 'INPUT' && !el.matches('.tick')) || (!ours && el.nodeName === 'BUTTON')) bad.push('tag ' + el.nodeName);
    for (const a of el.attributes) {
      if (/^on/i.test(a.name)) bad.push(a.name);
      if (a.name === 'style' && !ours && !el.closest('.line')) bad.push('style ' + a.value);
      if (['href', 'src', 'xlink:href', 'action', 'formaction', 'srcset', 'data', 'srcdoc'].includes(a.name) && !/^(https?:\/\/|pata:\/\/(image|web)\/|blob:|data:image\/)/.test(a.value)) bad.push(`${a.name}=${a.value}`);
    }
  }
  return bad;
}
globalThis.hit = window.hit = () => { throw new Error('a file ran something'); };

test(`${RUNS.length} attacks leave nothing that can act`, async () => {
  for (const attack of RUNS) for (const text of [attack, `para ${attack} para`, `<div>\n\n${attack}\n\n</div>`]) {
    const d = await draw(text);
    eq(dangers(d.article), [], 'in: ' + text);
    d.article.remove();
  }
});
test('a file cannot pass for part of the app', async () => {
  const d = await draw('<div id="stage" class="veil toast pop primary">x</div>\n\n<a name="toasts">y</a>\n\n# Home\n\n# search\n\n<p data-ui="" data-extra="">z</p>');
  eq([...d.article.querySelectorAll('[id]')].map(e => e.id), ['d-stage', 'd-home', 'd-search']);
  ok(!d.article.querySelector('.veil,.toast,.pop,.primary'), 'kept an app class');
  ok(![...d.article.querySelectorAll('p')].some(p => p.hasAttribute('data-ui')), 'kept data-ui');
  ok(document.getElementById('toasts').parentElement === document.body, 'the app lost its own element');
});
test('names that shadow page features are harmless', async () => {
  await draw('<img name="body"><img name="querySelector"><a id="getElementById">x</a><img id="createElement"><img name=documentElement>');
  ok(document.body.nodeName === 'BODY' && typeof document.querySelector === 'function' && typeof document.createElement === 'function', 'shadowed');
});
test('no picture from the web is asked for before a yes, by any spelling', async () => {
  const d = await draw(['![a](https://t.example/1.png)', '<img src="//t.example/2.png">', '<img srcset="https://t.example/3.png 2x">', '<picture><source srcset="https://t.example/4.png"><img src="https://t.example/5.png"></picture>', '![a](http://t.example/6.png)', '<img src="HTTPS://t.example/7.png">', '<img src=" https://t.example/8.png">'].join('\n\n'));
  eq([...d.article.querySelectorAll('img,source')].map(i => i.outerHTML), []);
});
test('pictures on disk are asked for only through the checked address', async () => {
  const d = await draw('![a](../../etc/passwd)\n\n![b](/etc/passwd)\n\n![c](file:///etc/passwd)\n\n![d](pata://app/src/main.js)', '/Users/t/docs/h.md');
  eq([...d.article.querySelectorAll('img')].map(i => i.src), ['pata://image/Users/etc/passwd', 'pata://image/etc/passwd']); // the Mac side refuses both: see mac/tests
});
test('links to programs and other files are never opened, only offered in Finder', async () => {
  const { App } = await import('../web/src/app.js'); const { Library } = await import('../web/src/library.js');
  const d2 = folder({ 'a.md': '[run](evil.command) [app](Evil.app) [out](../../../../../../etc/hosts)', 'evil.command': '#!/bin/sh\n', 'Evil.app/Contents/x': '1' });
  const app = new App(host, new Library(host));
  await app.open(d2 + '/a.md');
  const n = calls.length;
  for (const a of app.doc.article.querySelectorAll('a')) await app.follow(a);
  eq(calls.slice(n).filter(c => c[0] !== 'watch'), []); eq(app.doc.name, 'a.md');
});
test('the page has no way to run a program or write a file of its choosing', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../web/src/host-mac.js', import.meta.url), 'utf8');
  eq([...src.matchAll(/call\('(\w+)'/g)].map(m => m[1]).filter(o => /exec|run|spawn|write|delete|remove|open$/i.test(o)), []);
  const { readdirSync } = await import('node:fs');
  for (const f of readdirSync(new URL('../web/src/', import.meta.url))) {
    if (['diagram-frame.js', 'welcome.js', 'icons.js'].includes(f)) continue;
    const s = readFileSync(new URL('../web/src/' + f, import.meta.url), 'utf8');
    ok(!/\binnerHTML\b(?! runs)|outerHTML\s*=|insertAdjacentHTML|document\.write|\beval\(|new Function/.test(s.replace(/\/\/.*$/gm, '')), f + ' parses HTML or runs text');
  }
});
const quick = (name, text, ms = 3000) => test(`stays quick: ${name}`, async () => { const t = performance.now(); const d = await draw(text); const took = performance.now() - t; d.article.remove(); ok(took < ms, `${took.toFixed(0)} ms`); });
quick('10,000 unclosed tags', '<div>\n\n'.repeat(10_000), 9000);
quick('5,000 nested quotes', '>'.repeat(5000) + ' x');
quick('deeply nested HTML', '<b>'.repeat(2000) + 'x');
quick('nested lists', Array.from({ length: 200 }, (_, i) => ' '.repeat(i * 2) + '- x').join('\n'));
quick('50,000 brackets', '['.repeat(50_000));
quick('50,000 stars and underscores', '*_'.repeat(25_000));
quick('unclosed maths, code and comments', '$$\n'.repeat(3000) + '```\n'.repeat(1) + '<!--'.repeat(3000));
quick('one line of a million letters', 'a'.repeat(1_000_000));
quick('YAML that points at itself', '---\na: &a [x,x,x,x,x,x,x,x,x]\nb: &b [*a,*a,*a,*a,*a,*a,*a,*a,*a]\nc: &c [*b,*b,*b,*b,*b,*b,*b,*b,*b]\nd: &d [*c,*c,*c,*c,*c,*c,*c,*c,*c]\ne: &e [*d,*d,*d,*d,*d,*d,*d,*d,*d]\nf: [*e,*e,*e,*e,*e,*e,*e,*e,*e]\n---\nx');
quick('maths that expands without end', '$$\\def\\a{\\a\\a}\\a$$');
await go();
