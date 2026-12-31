// The page for Finder's preview, made as one string: there is no document here to clean HTML with, so a file's own HTML
// is written out again from a short list of plain tags. The page also forbids every script, frame, form and address.
import { parse, renderRules, useYaml, md } from './markdown.js';
import emoji from '../vendor/emoji.js';
import * as yaml from '../vendor/yaml.js';
import { scriptOf, isText, canWrap } from './script.js';

const esc = md.utils.escapeHtml;
md.use(emoji, { shortcuts: {} });
useYaml(yaml);

const TAGS = new Set(`a abbr b blockquote br caption center cite code dd del details dfn div dl dt em figcaption figure h1 h2 h3 h4 h5 h6 hr i img ins kbd li
  mark ol p picture pre q rp rt ruby s samp section small span strike strong sub summary sup table tbody td tfoot th thead time tr tt u ul var wbr`.split(/\s+/));
const WITH_INSIDES = new Set('script style iframe object embed svg math template noscript noembed noframes textarea select video audio title xmp plaintext'.split(' '));
const ATTRS = new Set('align alt colspan dir height lang open reversed rowspan start title valign width'.split(' '));
const web = v => (/^(?:https?:\/\/|mailto:|#)/i.test(v.trim()) ? v.trim() : null);
const inside = v => (/^data:image\/(?:png|jpe?g|gif|webp|avif);/i.test(v) ? v : null);
const noPicture = alt => `<span class="no-image">${alt || 'Picture'}</span>`;

/** A file's own HTML, tag by tag, keeping only what is on the lists above. */
export function plainHtml(html) {
  let out = '', i = 0, skip = null;
  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt < 0) { if (!skip) out += html.slice(i); break; }
    if (!skip) out += html.slice(i, lt);
    if (html.startsWith('<!--', lt)) { const e = html.indexOf('-->', lt + 4); if (e < 0) break; i = e + 3; continue; }
    const m = /^<(\/?)([a-z][a-z0-9-]*)/i.exec(html.slice(lt, lt + 40));
    if (!m) { if (!skip) out += '&lt;'; i = lt + 1; continue; }
    // to the end of the tag, passing over quoted values
    const attrs = [];
    const re = /[\s/]*(?:([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?|(>))/y;
    re.lastIndex = lt + m[0].length;
    let end = -1;
    for (let a; (a = re.exec(html));) { if (a[5]) { end = re.lastIndex; break; } if (attrs.length < 40) attrs.push([a[1].toLowerCase(), a[2] ?? a[3] ?? a[4] ?? '']); }
    if (end < 0) { if (!skip) out += '&lt;'; i = lt + 1; if (html.indexOf('>', i) < 0) { if (!skip) out += esc(html.slice(i)); break; } continue; }
    i = end;
    const tag = m[2].toLowerCase(), close = !!m[1];
    if (skip) { if (close && tag === skip) skip = null; continue; }
    if (WITH_INSIDES.has(tag)) { if (!close) skip = tag; continue; }
    if (!TAGS.has(tag)) continue;
    if (close) { out += `</${tag}>`; continue; }
    const get = n => attrs.find(a => a[0] === n)?.[1] ?? '';
    const text = v => esc(md.utils.unescapeAll(v));
    if (tag === 'img') { const src = inside(get('src')); out += src ? `<img src="${esc(src)}" alt="${text(get('alt'))}">` : noPicture(text(get('alt'))); continue; }
    let kept = attrs.filter(([n]) => ATTRS.has(n)).map(([n, v]) => ` ${n}="${text(v)}"`).join('');
    if (tag === 'a') { const to = web(md.utils.unescapeAll(get('href'))); if (to) kept += ` href="${esc(to)}"`; }
    out += `<${tag}${kept}>`;
  }
  return out;
}

const plain = (t, i) => plainHtml(t[i].content);
let maths = null;
function formula(tex, display) {
  if (maths === null) { globalThis.pataLoad?.('maths'); maths = globalThis.pataMaths ?? false; }
  if (!maths) return `<code>${esc(tex)}</code>`;
  try { return maths(tex, { displayMode: display, output: 'mathml', throwOnError: false, trust: false, strict: 'ignore', maxSize: 30, maxExpand: 400 }); } catch { return `<code>${esc(tex)}</code>`; }
}
Object.assign(renderRules, {
  html_block: (t, i) => (t[i].meta === 'ours' ? t[i].content : plain(t, i)),
  html_inline: plain,
  image: (t, i) => { const src = inside(t[i].attrGet('src') ?? ''), alt = esc(t[i].content); return src ? `<img src="${esc(src)}" alt="${alt}">` : noPicture(alt); },
  math: (t, i) => `<span class="math${t[i].meta ? ' block' : ''}">${formula(t[i].content, t[i].meta)}</span>`,
  mathblock: (t, i) => `<div class="math block">${formula(t[i].content, true)}</div>\n`,
  task: (t, i) => `<input class="tick" type="checkbox" disabled${t[i].meta.on ? ' checked' : ''}>`,
  wiki: (t, i) => `<a>${esc(t[i].meta.label)}</a>`,
  import: (t, i) => `<a class="import">@${esc(t[i].content)}</a>`,
  table_open: () => '<div class="tablebox"><div class="scroll"><table>', table_close: () => '</table></div></div>\n',
  link_open: (t, i) => { const to = web(t[i].attrGet('href') ?? ''); return to ? `<a href="${esc(to)}">` : '<a>'; },
  fence: (t, i) => {
    const info = md.utils.unescapeAll(t[i].info).trim(), lang = (/^[^\s{,]+/.exec(info)?.[0] ?? '').toLowerCase();
    if (lang === 'math' || lang === 'katex') return `<div class="math block">${formula(t[i].content, true)}</div>\n`;
    const title = /(?:title|filename|file)=(?:"([^"]*)"|(\S+))/i.exec(info);
    return box(t[i].content, lang === 'mermaid' ? 'Diagram, drawn when you open the file in Pata' : title?.[1] ?? title?.[2] ?? (isText(lang) ? '' : lang));
  },
  code_block: (t, i) => box(t[i].content, ''),
  code_inline: (t, i) => `<code${face(t[i].content)}>${esc(t[i].content)}</code>`,
});
const face = text => { const s = scriptOf(text, 0.05); return s ? ` class="s-${s}"` : ''; };
/** With no name it is plain text, which wraps and is set in its own script. */
const box = (code, name) => {
  const text = code.replace(/\n$/, '');
  return `<figure class="codebox${name ? '' : canWrap(text) ? ' bare wrap' : ' bare'}">${name ? `<figcaption><span>${esc(name)}</span></figcaption>` : ''}<pre dir="ltr"><code${name ? '' : face(text)}>${esc(text)}</code></pre></figure>\n`;
};

const script = src => { const s = scriptOf(src); return s ? ' s-' + s : ''; };
const facts = data => `<details class="front"${Object.keys(data).length <= 6 ? ' open' : ''}><summary>Properties</summary><dl>${Object.entries(data).slice(0, 60).map(([k, v]) =>
  `<dt>${esc(k)}</dt><dd dir="auto">${v == null ? '' : Array.isArray(v) ? v.slice(0, 40).map(x => `<span class="tag">${esc(typeof x === 'object' ? JSON.stringify(x) : String(x)).slice(0, 200)}</span>`).join('') : esc(typeof v === 'object' ? JSON.stringify(v) : String(v)).slice(0, 2000)}</dd>`).join('')}</dl></details>`;

const MOST = 400_000; // characters: a glance does not need more, and it keeps the space bar quick
globalThis.pataPreview = (text, name) => {
  let rest = '';
  if (text.length > MOST) { text = text.slice(0, text.lastIndexOf('\n', MOST) + 1 || MOST); rest = '<p class="rest">This file goes on. Open it to read the rest.</p>'; }
  const { blocks, front } = parse(text, { name });
  const body = blocks.map(b => `<section class="b k-${b.kind}${b.level ? ' h-' + b.level : ''}${script(b.src)}">${b.html}</section>`).join('\n');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'">`
    + `<title>${esc(name)}</title><style>${PREVIEW_CSS}</style></head><body><article class="doc">${front ? facts(front.data) : ''}${body || '<p class="empty">This file is empty.</p>'}${rest}</article></body></html>`;
};
