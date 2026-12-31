// How long the reader's own work takes on a long file. Drawing by the web view comes on top and is not measured here.
import { page } from './bench.mjs';
page();
const { parse } = await import('../web/src/markdown.js'); const { compareBlocks } = await import('../web/src/changes.js'); const { clean } = await import('../web/src/safe.js');
let text = '# Long\n\n';
for (let i = 0; text.length < 1_000_000; i++) text += `## Section ${i}\n\nA paragraph with **bold**, \`code\`, a [link](x${i}.md) and বাংলা, long enough to wrap over a line or two on a normal screen, as real ones do.\n\n- [ ] task ${i}\n- [x] done\n\n| a | b |\n|---|--:|\n| ${i} | ${i * 7} |\n\n\`\`\`js\nconst x = ${i};\n\`\`\`\n\n`;
const time = (name, f, n = 5) => { const all = []; let v; for (let i = 0; i < n; i++) { const t = performance.now(); v = f(); all.push(performance.now() - t); } console.log(name.padEnd(52), Math.min(...all).toFixed(0).padStart(5) + ' ms'); return v; };
console.log((text.length / 1e6).toFixed(2), 'MB,', text.split('\n').length, 'lines');
const a = time('read into blocks', () => parse(text)); console.log(a.blocks.length, 'blocks');
const b = parse(text.replace('task 500\n', 'task five hundred\n'));
time('find one edit in it', () => compareBlocks(a.blocks, b.blocks));
const small = text.slice(0, 40_000); const s = time('read a 40 KB file into blocks', () => parse(small));
time('clean that 40 KB file (jsdom, slower than a browser)', () => { for (let i = 0; i < s.blocks.length; i += 40) clean(s.blocks.slice(i, i + 40).map(x => `<section>${x.html}</section>`).join('')); }, 3);
process.exit();
