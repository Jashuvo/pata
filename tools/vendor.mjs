// Rebuilds web/vendor from the pinned packages in package.json. The app itself has no build step.
import { build } from 'esbuild';
import { cp, mkdir, readFile, readdir, writeFile, rm } from 'node:fs/promises';
import { bundledLanguagesInfo } from 'shiki/bundle/full';

const V = 'web/vendor/';
await rm(V, { recursive: true, force: true });
await mkdir(V + 'langs', { recursive: true });
await mkdir(V + 'fonts', { recursive: true });

// markdown-it's published file sets every field of every token with Object.defineProperty, which costs a seventh of the
// time it takes to read a file. Plain assignment does the same thing here.
const plainFields = { name: 'plain-fields', setup(b) {
  b.onLoad({ filter: /markdown-it[\\/]dist[\\/]markdown-it\.mjs$/ }, async ({ path }) => {
    const source = await readFile(path, 'utf8');
    const contents = source.replace(/(function _defineProperty\(e, r, t\) \{)[\s\S]*?\n\}/, '$1 e[r] = t; return e; }');
    if (contents === source) throw new Error('markdown-it changed how it sets fields: look at this again');
    return { contents, loader: 'js' };
  });
} };
const bundle = (contents, out) => build({ plugins: [plainFields],
  stdin: { contents, resolveDir: process.cwd(), loader: 'js' },
  bundle: true, format: 'esm', minify: true, target: 'chrome120', outfile: V + out, legalComments: 'eof', logLevel: 'error',
});

await Promise.all([
  bundle(`export { default as MarkdownIt } from 'markdown-it';
    export { default as footnote } from 'markdown-it-footnote';
    export { default as deflist } from 'markdown-it-deflist';
    export { default as mark } from 'markdown-it-mark';
    export { default as ins } from 'markdown-it-ins';
    export { default as abbr } from 'markdown-it-abbr';
`, 'markdown.js'),
  bundle(`export { full as default } from 'markdown-it-emoji';`, 'emoji.js'),
  bundle(`export { load, JSON_SCHEMA } from 'js-yaml';`, 'yaml.js'),
  bundle(`export { default } from 'dompurify';`, 'purify.js'),
  bundle(`export { diffArrays } from 'diff';`, 'diff.js'),
  bundle(`export { default } from 'katex';`, 'katex.js'),
  bundle(`export { createHighlighterCore, createCssVariablesTheme } from '@shikijs/core';
    export { createJavaScriptRegexEngine } from '@shikijs/engine-javascript';`, 'shiki.js'),
]);
await cp('node_modules/mermaid/dist/mermaid.min.js', V + 'mermaid.min.js');

// Code languages, one small file each, loaded only when a document uses them.
const wanted = `bash shellscript shellsession powershell bat fish docker yaml json jsonc json5 jsonl toml ini xml html css scss less
  javascript typescript jsx tsx vue svelte astro python ruby php java kotlin swift dart go rust c cpp csharp fsharp vb objective-c
  scala groovy lua perl r julia sql plsql graphql prisma terraform hcl bicep apache make cmake diff git-commit git-rebase
  gdscript gdshader gdresource glsl hlsl wgsl proto markdown mdx latex regex razor http log csv dotenv properties elixir erlang
  haskell ocaml clojure zig nix solidity viml awk applescript jinja liquid handlebars pug systemd kusto promql ssh-config
  codeowners asm wasm matlab`.split(/\s+/);
const names = {};
const chosen = bundledLanguagesInfo.filter(l => wanted.includes(l.id));
for (const l of chosen) for (const n of [l.id, ...(l.aliases ?? [])]) names[n] = l.id;
await build({
  entryPoints: Object.fromEntries(chosen.map(l => [l.id, `node_modules/@shikijs/langs/dist/${l.id}.mjs`])),
  bundle: true, splitting: true, format: 'esm', minify: true, outdir: V + 'langs', logLevel: 'error', chunkNames: 'part-[hash]',
});
// nginx's grammar is Pata's own, see web/grammars/nginx.js.
await cp('web/grammars/nginx.js', V + 'langs/nginx.js');
names.nginx = 'nginx';
await writeFile(V + 'langs/names.js', 'export default ' + JSON.stringify(names) + ';\n');
console.log('languages', chosen.length, 'missing:', wanted.filter(w => !chosen.some(l => l.id === w)).join(' ') || 'none');

// KaTeX styles, woff2 only
let css = await readFile('node_modules/katex/dist/katex.min.css', 'utf8');
css = css.replace(/,url\([^)]*\.woff\) format\("woff"\)/g, '').replace(/,url\([^)]*\.ttf\) format\("truetype"\)/g, '');
await writeFile(V + 'katex.css', css);
for (const f of await readdir('node_modules/katex/dist/fonts')) if (f.endsWith('.woff2')) await cp('node_modules/katex/dist/fonts/' + f, V + 'fonts/' + f);

// Faces for Bengali and Arabic. Latin text uses the Mac's own New York, San Francisco and SF Mono.
for (const f of ['@fontsource-variable/noto-serif-bengali/files/noto-serif-bengali-bengali-wght-normal.woff2', '@fontsource/amiri/files/amiri-arabic-400-normal.woff2', '@fontsource/amiri/files/amiri-arabic-700-normal.woff2']) await cp('node_modules/' + f, V + 'fonts/' + f.split('/').pop());

const licences = {};
for (const p of ['markdown-it', 'markdown-it-footnote', 'markdown-it-deflist', 'markdown-it-mark', 'markdown-it-ins', 'markdown-it-abbr', 'markdown-it-emoji', 'js-yaml', 'dompurify', 'diff', 'katex', 'mermaid', '@shikijs/core', '@shikijs/langs', 'lucide-static', '@fontsource-variable/noto-serif-bengali', '@fontsource/amiri']) {
  const j = JSON.parse(await readFile(`node_modules/${p}/package.json`, 'utf8'));
  licences[p] = `${j.version} (${j.license})`;
}
await writeFile(V + 'versions.json', JSON.stringify(licences, null, 2) + '\n');
