// Puts the finished web part in dist/web: one small start-up script, and the heavy parts in files of their own
// that load only when a document needs them.
import { build, transform } from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile, readdir, stat } from 'node:fs/promises';

const D = 'dist/web/';
await writeFile('web/src/welcome.js', '// Made by tools/build.mjs from web/welcome.md\nexport default ' + JSON.stringify(await readFile('web/welcome.md', 'utf8')) + ';\n');
if (process.argv.includes('--welcome')) process.exit();
await rm('dist', { recursive: true, force: true });
await mkdir(D + 'css', { recursive: true });

const { metafile } = await build({
  entryPoints: ['web/src/main.js'], bundle: true, splitting: true, format: 'esm', minify: true, target: 'safari17', outdir: D + 'src', chunkNames: '[name]-[hash]', logLevel: 'error', metafile: true,
});
await cp('web/vendor/langs', D + 'vendor/langs', { recursive: true });
await cp('web/vendor/fonts', D + 'vendor/fonts', { recursive: true });
for (const f of ['katex.css', 'mermaid.min.js', 'versions.json']) await cp('web/vendor/' + f, D + 'vendor/' + f);
await cp('web/src/diagram-frame.js', D + 'src/diagram-frame.js');
for (const f of ['index.html', 'diagram.html']) await cp('web/' + f, D + f);
for (const f of await readdir('web/css')) await cp('web/css/' + f, D + 'css/' + f);

// Finder's preview: one plain script, one more for formulas, and the Leaf colours by day and night.
const theme = (await readFile('web/css/theme.css', 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
const rule = sel => { const at = theme.indexOf('\n' + sel + ' {'); if (at < 0) throw new Error('theme.css has no ' + sel); return theme.slice(theme.indexOf('{', at) + 1, theme.indexOf('}', at)); };
const doc = (await readFile('web/css/doc.css', 'utf8')).replace(/@media print \{[\s\S]*$/, '').replace(/::highlight\([^}]*\}/g, '');
const css = [...theme.matchAll(/\n(:root) \{([^}]*)\}/g)].map(m => `:root{${m[2]}}`).join('') + `@media (prefers-color-scheme:dark){:root{${rule(':root[data-mode="dark"]')}}}` + doc
  + '*,*::before,*::after{box-sizing:border-box}html{color-scheme:light dark}body{margin:0;background:var(--page);-webkit-font-smoothing:antialiased}.doc{--size:16px;padding-bottom:3em}.codebox figcaption span{opacity:.9}.codebox.bare pre{padding-inline-end:16px}::-webkit-scrollbar{width:11px;height:11px}::-webkit-scrollbar-track,::-webkit-scrollbar-corner{background:transparent}::-webkit-scrollbar-thumb{border:3px solid transparent;border-radius:6px;background:color-mix(in srgb,var(--dim) 42%,transparent) content-box}.rest{color:var(--dim);border-top:1px solid var(--line);padding-top:1em}';
await mkdir('dist/preview', { recursive: true });
await build({ entryPoints: { preview: 'web/src/preview.js', maths: 'web/src/preview-maths.js' }, bundle: true, format: 'iife', minify: true, target: 'safari17', outdir: 'dist/preview', logLevel: 'error', define: { PREVIEW_CSS: JSON.stringify((await transform(css, { loader: 'css', minify: true })).code) } });

const size = async p => { const s = await stat(p); return s.isDirectory() ? (await Promise.all((await readdir(p)).map(f => size(p + '/' + f)))).reduce((a, b) => a + b, 0) : s.size; };
const first = new Set(), add = f => { if (first.has(f)) return; first.add(f); for (const i of metafile.outputs[f].imports) if (i.kind === 'import-statement') add(i.path); };
add(D + 'src/main.js');
const start = [D + 'index.html', ...first, ...(await readdir(D + 'css')).filter(f => f !== 'diagram.css').map(f => D + 'css/' + f)];
console.log('whole app', ((await size(D)) / 1e6).toFixed(1), 'MB; read at start', ((await Promise.all(start.map(size))).reduce((a, b) => a + b, 0) / 1e3).toFixed(0), 'KB');
