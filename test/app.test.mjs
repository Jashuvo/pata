import { page, folder, standIn, test, eq, ok, go, until, wait, calls, painted } from './bench.mjs';
import { writeFileSync, readFileSync, renameSync, rmSync } from 'node:fs';

page();
const dir = folder({
  'README.md': '# Tool\n\nSee [the plan](docs/plan.md#phase-two), [gone](nope.md), [[plan|wiki plan]] and [site](https://example.com).\n\n![logo](img/logo.png)\n\n![badge](https://img.example.com/b.svg)\n',
  'docs/plan.md': '---\ntitle: The plan\n---\n# Plan\n\nPhase one is setup.\n\n## Phase one\n\n- [ ] first\n- [x] second\n\n## Phase two\n\nShip the zebra release.\n\n### Detail\n\nSmall print.\n',
  'docs/bn.md': '# বাংলা\n\nবাংলা লেখা সহজে পড়া যায়।\n\nالنص العربي يُكتب من اليمين\n',
  'CLAUDE.md': '# Rules\n\nAlways read @docs/plan.md first.\n',
});
const store = new Map();
const host = standIn({ store, versions: { abcdef1234567: '# Plan\n\nPhase zero.\n' } });
const { start } = await import('../web/src/main.js');
const { run } = await import('../web/src/commands.js');
const { prefs, flush } = await import('../web/src/store.js');
const app = await start(host);
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
const plan = dir + '/docs/plan.md';

test('gives the first keys to the page, not to the search box', () => {
  const box = $('#rail input'), key = () => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', bubbles: true }));
  box.focus(); eq(document.activeElement.id, 'home', 'the Mac put the keys in the search box');
  key(); box.focus(); ok(document.activeElement === box, 'you cannot type in the search box');
  $('#home').focus();
});

test('starts on the start page', () => { ok(document.body.classList.contains('at-home'), 'not at home'); ok($('#home h1').textContent.includes('Open something'), $('#home').textContent); });

test('adds a folder, lists it, and opens its README', async () => {
  host.next = dir; run('openFolder');
  await until(() => app.doc, 'README');
  eq(app.doc.name, 'README.md');
  eq($$('#shelf .row').map(r => r.querySelector('.name').textContent), [dir.split('/').pop(), 'docs', 'README.md', 'CLAUDE.md']);
  ok(calls.some(c => c[0] === 'watch' && c[2][0] === dir), 'not watching the folder');
});

test('marks broken links and holds web pictures back', async () => {
  await until(() => app.doc.broken, 'link check');
  eq(app.doc.broken.map(a => a.textContent), ['gone']);
  ok(!$('#notice').hidden && $('#notice').textContent.startsWith('1 picture is on the web'), $('#notice').textContent);
  eq([...app.doc.article.querySelectorAll('img')].map(i => i.src), ['pata://image' + dir + '/img/logo.png']);
  app.doc.loadWebImages();
  ok([...app.doc.article.querySelectorAll('img')].some(i => i.src === 'pata://web/' + encodeURIComponent('https://img.example.com/b.svg')), 'web picture not loaded after consent');
  const site = [...app.doc.article.querySelectorAll('a')].find(a => a.textContent === 'site');
  eq([site.target, site.rel], ['_blank', 'noopener noreferrer']);
});

test('follows links, wiki links and @imports, with back and forward', async () => {
  click([...app.doc.article.querySelectorAll('a')].find(a => a.textContent === 'the plan'));
  await until(() => app.doc.path === plan, 'the plan');
  eq(app.doc.title, 'The plan');
  eq(app.doc.headings.map(x => [x.level, x.text, x.line]), [[1, 'Plan', 3], [2, 'Phase one', 7], [2, 'Phase two', 12], [3, 'Detail', 16]]);
  run('back'); await until(() => app.doc.name === 'README.md', 'back');
  run('forward'); await until(() => app.doc.path === plan, 'forward');
  run('back'); await until(() => app.doc.name === 'README.md', 'back');
  click(app.doc.article.querySelector('a.wiki')); await until(() => app.doc.path === plan, 'wiki link');
  await app.open(dir + '/CLAUDE.md', { newTab: true });
  click(app.doc.article.querySelector('a.import')); await until(() => app.doc.path === plan, 'import');
});

test('ticks a box in the file and nowhere else', async () => {
  const before = readFileSync(plan, 'utf8');
  prefs.ticksAllowed = true;
  const box = app.doc.article.querySelector('.tick');
  box.checked = true; box.dispatchEvent(new Event('change'));
  await until(() => readFileSync(plan, 'utf8') !== before, 'the tick');
  eq(readFileSync(plan, 'utf8'), before.replace('[ ] first', '[x] first'));
  await until(() => app.doc.parsed.tasksDone === 2, 'the count');
  ok($('#side-foot').textContent.includes('2 of 2 tasks done'), $('#side-foot').textContent);
});

test('refuses a tick when the file changed underneath', async () => {
  writeFileSync(plan, readFileSync(plan, 'utf8').replace('- [x] first', '- [x] first, renamed'));
  const now = readFileSync(plan, 'utf8');
  const box = app.doc.article.querySelector('.tick');
  box.checked = false; box.dispatchEvent(new Event('change'));
  await until(() => app.doc.text === now, 'fresh text');
  eq(readFileSync(plan, 'utf8'), now);
});

test('shows what changed when the file changes on disk, without redrawing the rest', async () => {
  app.doc.compareWith(null);
  const same = app.doc.blocks.find(b => b.src === '# Plan').el;
  const next = readFileSync(plan, 'utf8').replace('Phase one is setup.', 'Phase one is setup and tests.').replace('Small print.\n', '') + '\nA wholly new ending.\n';
  writeFileSync(plan + '.tmp', next); renameSync(plan + '.tmp', plan); // the way editors save
  await pata.disk([{ path: plan, folder: false }]);
  ok(app.doc.blocks.find(b => b.src === '# Plan').el === same, 'an unchanged block was drawn again');
  eq(app.doc.changes.map(c => c.type).sort(), ['added', 'changed', 'removed']);
  ok(!$('.changes').hidden && $('.changes').textContent.trim() === '3 changes', $('.changes').textContent);
  await wait(90);
  eq(painted.get('changed'), [' and tests']);
  click(app.doc.article.querySelector('.is-changed > .was'));
  ok(app.doc.article.querySelector('.before').textContent.includes('Phase one is setup.'), 'no earlier text');
  run('markRead'); eq(app.doc.changes.length, 0);
});

test('follows edits when asked, to the block that was just written', async () => {
  prefs.follow = true;
  const now = readFileSync(plan, 'utf8');
  writeFileSync(plan, now + '\nThe newest line.\n');
  await app.onDisk([{ path: plan, folder: false }]);
  eq(app.doc.latest.src, 'The newest line.');
  await until(() => app.doc.latest.el.classList.contains('flash'), 'the page to move there');
  prefs.follow = false;
  writeFileSync(plan, now);
  await app.onDisk([{ path: plan, folder: false }]);
});

test('compares with a Git version', async () => {
  prefs.panel = 'changes'; app.say('changes');
  click($('.pick')); await until(() => $('.menu button span'), 'commits');
  click($('.menu button:has(span)')); await until(() => app.doc.baseline, 'baseline');
  eq(app.doc.baseline.label, 'since the last commit');
  app.doc.compareWith(null); prefs.panel = 'outline';
});

test('highlights survive edits above them and a restart', async () => {
  const node = app.doc.index.nodes.find(n => n.data.includes('zebra')), at = node.data.indexOf('zebra');
  const r = document.createRange(); r.setStart(node, at); r.setEnd(node, at + 5);
  app.doc.markSelection(r, 'green', 'my note');
  eq(painted.get('mark-green'), ['zebra']);
  writeFileSync(plan, readFileSync(plan, 'utf8').replace('# Plan\n', '# Plan\n\nA new first paragraph about a horse.\n'));
  await pata.disk([{ path: plan, folder: false }]);
  await wait(90);
  eq(painted.get('mark-green'), ['zebra']);
  await flush();
  const kept = JSON.parse(store.get(plan));
  eq([kept.marks[0].quote, kept.marks[0].note, 'at' in kept.marks[0]], ['zebra', 'my note', false]);
  run('copyNotes'); eq(calls.at(-1), ['clipboard', '# Highlights from The plan\n\n> zebra\n\nmy note\n']);
});

test('finds on the page, with patterns and whole words', async () => {
  run('find'); const f = $('#find');
  const look = async v => { f.value = v; f.dispatchEvent(new Event('input')); await wait(130); return [$('.count').textContent, painted.get('find') ?? []]; };
  eq(await look('phase'), ['1 of 3', ['Phase', 'Phase', 'Phase']]);
  eq((await look('nothing here'))[0], 'No matches');
  click($('[title="Regular expression"]')); eq((await look('phase\\s\\w+'))[1], ['Phase one', 'Phase one', 'Phase two']);
  eq((await look('(('))[0], 'Not a valid pattern');
  click($('[title="Regular expression"]')); click($('[title="Close"]'));
});

test('searches every file, then opens at the line', async () => {
  const box = $('#search'); box.value = 'zebra'; box.dispatchEvent(new Event('input'));
  await until(() => $('.hit'), 'hits');
  eq([$$('.found').length, $('.hit b').textContent], [1, 'zebra']);
  click($('.hit')); await until(() => $('#find').value === 'zebra', 'find words');
  box.value = ''; box.dispatchEvent(new Event('input'));
  await until(() => $('.tree'), 'the tree');
  $('#findbar').hidden = true;
});

test('quick open ranks names, headings and commands', async () => {
  const { score } = await import('../web/src/quick.js');
  const rank = (q, l) => l.map(p => [score(p, q), p]).sort((a, b) => b[0] - a[0])[0][1];
  eq(rank('plan', ['/a/explanation.md', '/plans/readme.md', '/b/plan.md']), '/b/plan.md');
  eq(score('/a/b.md', 'zz'), 0);
  run('quick'); const i = $('.quick input');
  i.value = '#two'; i.dispatchEvent(new Event('input')); eq($$('.quick li span').map(x => x.textContent), ['Phase two']);
  i.value = '>print'; i.dispatchEvent(new Event('input')); eq($('.quick li span').textContent, 'Print or save as PDF');
  i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); ok(!$('.quick'), 'still open');
});

test('folds sections and opens them again for a jump', () => {
  app.doc.fold('phase-two', true);
  const small = app.doc.blocks.find(b => b.src.startsWith('### Detail'));
  ok(small.el.hidden, 'not folded'); app.jump(app.doc.find('detail')); ok(!small.el.hidden, 'not opened');
});

test('sets Bengali and Arabic apart and lets each run its own way', async () => {
  await app.open(dir + '/docs/bn.md');
  const p = [...app.doc.article.querySelectorAll('p')];
  eq(p.map(x => [x.lang, x.dir]), [['bn', 'auto'], ['ar', 'auto']]);
  eq(app.doc.counts.words, 11);
});

test('sorts a table by numbers and back', async () => {
  writeFileSync(dir + '/t.md', '| n | v |\n|---|--:|\n| a | 10 |\n| b | 9 |\n| c | 1,200 |\n');
  await app.open(dir + '/t.md');
  const th = app.doc.article.querySelectorAll('th')[1], col = () => [...app.doc.article.querySelectorAll('td:first-child')].map(x => x.textContent).join('');
  click(th); eq(col(), 'bac'); click(th); eq(col(), 'cab'); click(th); eq(col(), 'abc');
  eq(app.doc.article.querySelector('td:last-child').align, 'right');
});

test('colours code without changing its text', async () => {
  const code = 'const a = "<b>";\n// done\n';
  writeFileSync(dir + '/c.md', '```js title="a.js" {1}\n' + code + '```\n\n```nosuch\nx\n```\n\n```terraform\nresource "a" "b" {}\n```\n\n```gdscript\nfunc _ready():\n\tpass\n```\n\n```bash\n$ ls\nout\n```\n');
  await app.open(dir + '/c.md');
  const box = app.doc.article.querySelectorAll('.codebox');
  await until(() => [0, 2, 3].every(i => box[i].querySelector('.line span')), 'colours');
  eq(box[0].querySelector('code').textContent, code.trimEnd()); eq(box[0].querySelector('figcaption span').textContent, 'a.js');
  ok(box[0].querySelector('.line').classList.contains('lit'), 'line 1 not lit'); eq(box[1].querySelector('code').textContent, 'x');
  click(box[4].querySelector('[title="Copy"]')); eq(calls.at(-1), ['clipboard', 'ls']);
});

test('draws maths as maths', async () => {
  writeFileSync(dir + '/m.md', 'Cost $5 and $10. Area $a^2$.\n\n$$\n\\frac{1}{2}\n$$\n');
  await app.open(dir + '/m.md');
  await until(() => app.doc.article.querySelectorAll('.katex').length === 2, 'maths');
  ok(app.doc.article.textContent.includes('Cost $5 and $10.'), 'prices became maths');
});

test('saves one HTML file with no scripts and no links to the app', async () => {
  globalThis.fetch = async u => ({ text: async () => readFileSync(new URL(u), 'utf8'), blob: async () => { throw 0; } });
  await app.open(dir + '/README.md');
  run('saveHTML'); await until(() => calls.at(-1)[0] === 'save', 'the save');
  const html = calls.at(-1)[2];
  ok(html.startsWith('<!doctype html>') && html.includes("default-src 'none'"), 'no policy'); ok(!/<script|pata:\/\/|<button|<input/.test(html), html.match(/<script|pata:\/\/.{20}|<button|<input/)?.[0]);
  ok(html.includes('href="docs/plan.md#phase-two"'), 'link lost');
});

test('prints and saves on white, then goes back to night colours', async () => {
  const root = document.documentElement, seen = [];
  prefs.look = 'dark';
  eq(root.dataset.mode, 'dark');
  host.print = async () => { seen.push(root.dataset.mode); await wait(20); seen.push(root.dataset.mode); };
  run('print');
  await until(() => seen.length === 2 && root.dataset.mode === 'dark', 'the print to end');
  eq(seen, ['light', 'light']);
  prefs.look = 'auto';
});

test('in a narrow window the side panels only lie over the page while you use them', () => {
  const real = globalThis.matchMedia, b = document.body.classList;
  globalThis.matchMedia = q => ({ matches: q.includes('max-width'), addEventListener() {} });
  run('side');
  ok(b.contains('side-over') && prefs.side, 'not shown over the page');
  $('#stage').dispatchEvent(new Event('pointerdown', { bubbles: true }));
  ok(!b.contains('side-over') && prefs.side, 'still over the page, or forgotten for wide windows');
  globalThis.matchMedia = real;
});

test('keeps only two files drawn, and folds survive', async () => {
  for (let i = 0; i < 5; i++) writeFileSync(`${dir}/many-${i}.md`, `# Many ${i}\n\n## One\n\ntext ${i}\n\n## Two\n\nmore\n`);
  const before = app.tabs.length;
  await app.open(`${dir}/many-0.md`, { newTab: true });
  app.doc.fold('one');
  for (let i = 1; i < 5; i++) await app.open(`${dir}/many-${i}.md`, { newTab: true });
  ok([...app.docs.values()].filter(d => !d.builtIn).length <= 2, `${app.docs.size} drawn`);
  ok(!app.docs.has(`${dir}/many-0.md`), 'the first is still drawn');
  await app.goTab(app.tabs.findIndex(t => t.path.endsWith('many-0.md')));
  eq([app.doc.name, [...app.doc.folded]], ['many-0.md', ['one']]);
  for (let i = 0; i < 5; i++) { app.closeTab(app.tabs.findIndex(t => t.path.endsWith(`many-${i}.md`))); await wait(20); }
  eq(app.tabs.length, before);
});

test('keeps the line breaks that were meant, and joins wrapped lines', async () => {
  const { meantBreaks } = await import('../web/src/markdown.js');
  const kept = text => meantBreaks(text.split('\n')).map(Number).join('');
  eq(kept('**Title:** A clock stops\n**Length:** 6:54\n**File:** out/ep10.mp4 (plus the captions beside it, in Bengali)'), '011');
  eq(kept('A: He ordered his own rope chopped #shorts\nB: Why elevators don\'t fall #shorts\nC: The elevator that would not fall, told in under a minute'), '011');
  eq(kept('বাবার জানাজার দিন\nঘড়ি থেমে গেল'), '01');
  eq(kept('12 Lake Road\nChattogram 4000\nBangladesh'), '011');
  eq(kept('This paragraph was wrapped by a program at a fixed number of columns, so every\nline is as full as it can be, and none of these line ends mean anything to the\nreader.'), '000');
  eq(kept('This one was wrapped by hand\nin a narrow window and goes\non like any sentence.'), '000');
  writeFileSync(dir + '/lines.md', '# Lines\n\n**Title:** One\n**Length:** 6:54\n\n> [!NOTE]\n> Owner: Asha\n> Due: Friday\n\n- a point that\n  goes on\n');
  await app.open(dir + '/lines.md', { newTab: true });
  eq([...app.doc.article.querySelectorAll('br')].length, 2);
  ok(app.doc.article.querySelector('.callout p:last-child br'), 'the callout lost its line break');
  app.closeTab(); await wait(20);
});

test('shows plain text as text: wrapped, in its own script, copied with a click', async () => {
  writeFileSync(dir + '/text.md', '# Text\n\nTitle `বাবার জানাজার দিন` and `npm run build`.\n\n```text\nএকটা লম্বা লাইন যা পাতার চেয়ে চওড়া\n```\n\n```\n+--+    +--+\n|a |    |b |\n```\n\n```js\nlet a = 1;\n```\n');
  await app.open(dir + '/text.md', { newTab: true });
  const boxes = $$('.codebox');
  eq(boxes.map(b => ['bare', 'wrap'].filter(c => b.classList.contains(c)).join(' ')), ['bare wrap', 'bare', '']);
  eq($$('.doc code').map(c => c.classList.contains('s-bn')), [true, false, true, false, false]);
  const seen = () => calls.filter(c => c[0] === 'clipboard').map(c => c[1]), had = seen().length;
  click($$('.doc p code')[1]);
  await until(() => seen().length > had, 'the copy');
  eq(seen().at(-1), 'npm run build');
  app.closeTab(); await wait(20);
});

test('a slide to a heading gets there, whatever changes size on the way', async () => {
  await app.open(plan, { newTab: true }); await wait(20);
  const { stage } = app, el = app.doc.find('phase-two'), rect = el.getBoundingClientRect, slide = stage.scrollTo;
  el.getBoundingClientRect = () => ({ top: 900 - stage.scrollTop, bottom: 920 - stage.scrollTop, height: 20, width: 600, left: 0, right: 600 });
  stage.scrollTo = o => { if (o.behavior !== 'smooth') stage.scrollTop = o.top; }; // a window out of sight never moves it
  const from = how => { stage.scrollTop = 0; app.jump(el, { smooth: true }); eq(stage.scrollTop, 0); how(); };
  from(() => app.arrive()); eq(stage.scrollTop, 872);
  from(() => { run('side'); }); await wait(30); ok(stage.scrollTop > 800, `the panel stopped it at ${stage.scrollTop}`); run('side'); await wait(30);
  from(() => app.resized()); ok(stage.scrollTop > 800, `the window stopped it at ${stage.scrollTop}`); await wait(200);
  from(() => document.dispatchEvent(new Event('wheel'))); app.arrive(); eq(stage.scrollTop, 0, 'pulled the page away from the reader');
  from(() => {}); await wait(800); eq(stage.scrollTop, 872, 'never got there');
  Object.assign(stage, { scrollTo: slide }); el.getBoundingClientRect = rect;
  app.closeTab(); await wait(20);
});

test('fades a table out where it goes on past the edge', async () => {
  writeFileSync(dir + '/edge.md', '# Edge\n\n| A | B |\n|---|---|\n| 1 | 2 |\n');
  await app.open(dir + '/edge.md', { newTab: true });
  const x = $('.doc .scroll'), on = () => $('.doc .tablebox').classList.contains('goes-on');
  app.fit(); ok(!on(), 'faded though it fits');
  for (const [k, v] of [['scrollWidth', 900], ['clientWidth', 600]]) Object.defineProperty(x, k, { value: v, configurable: true });
  app.fit(); ok(on(), 'no sign that there is more');
  x.scrollLeft = 300; x.dispatchEvent(new Event('scroll')); ok(!on(), 'still faded at the end');
  app.closeTab(); await wait(20);
});

test('gives long table columns room, and short ones none', async () => {
  const long = 'A sentence that goes on for quite a while, so that a narrow column would set it one word to a line.';
  writeFileSync(dir + '/wide.md', `# Wide\n\n| Day | Title | Hook | Concept |\n|---|---|---|---|\n| Mon | A title of some words here | ${long.slice(0, 60)} | ${long} |\n`);
  await app.open(dir + '/wide.md', { newTab: true });
  eq($$('.doc th').map(t => t.className.split(' ').filter(c => c.startsWith('w-')).join()), ['', 'w-1', 'w-2', 'w-3']);
  app.closeTab(); await wait(20);
});

test('opens the colours panel in one piece, and only a press elsewhere in the window shuts it', async () => {
  const press = (el, at) => el.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: at, clientY: at }));
  click($('#look'));
  eq([$$('.pop .looks').length, $$('.pop .choices').length, $$('.looks .looks').length], [1, 3, 0]);
  press($('.pop span'), 5); ok($('.pop'), 'a press inside shut it');
  press(document.body, -1); ok($('.pop'), 'a press outside the window shut it');
  press(document.body, 5); ok(!$('.pop'), 'still open');
});

test('names headings the way GitHub does, and reads emoji and front matter when they turn up', async () => {
  const { slugger, parse, ready } = await import('../web/src/markdown.js');
  const s = slugger();
  eq(['Hello, World!', 'Hello World', 'Hello World 1', 'বাংলা লেখা', 'C++ & C#', 'snake_case-and-dash', '...', 'x² Ⅳ'].map(s), ['hello-world', 'hello-world-1', 'hello-world-1-1', 'বাংলা-লেখা', 'c--c', 'snake_case-and-dash', 'section', 'x-ⅳ']);
  const text = '---\ntitle: T\n---\n\nShip it :rocket:\n';
  await ready(text);
  const p = parse(text);
  eq([p.front.data.title, p.blocks[0].html.includes('🚀')], ['T', true]);
});

test('comes back to the same tabs and place', async () => {
  await flush();
  const p = JSON.parse(store.get('prefs')); eq([p.tabs.length > 0, p.roots], [true, [dir]]);
  ok(JSON.parse(store.get('index'))[plan].title === 'The plan', 'no title in the index');
});

test('closes tabs down to the start page, and notices a deleted file', async () => {
  rmSync(dir + '/README.md'); await pata.disk([{ path: dir + '/README.md', folder: false }]);
  ok($('#notice').textContent.includes('moved or deleted'), $('#notice').textContent);
  ok(!app.library.files.includes(dir + '/README.md'), 'still listed');
  while (app.tabs.length) { app.closeTab(); await wait(30); }
  ok(document.body.classList.contains('at-home'), 'not home'); ok($('#home h1').textContent.includes('Pick up'), $('#home h1').textContent);
});
await go();
