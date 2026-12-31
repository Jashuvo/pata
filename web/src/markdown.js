// Turns Markdown text into a list of blocks. Each block knows its source lines and its HTML.
// The HTML from here is NOT safe to show: safe.js cleans it before it reaches the page.
import { MarkdownIt, footnote, deflist, mark, ins, abbr } from '../vendor/markdown.js';
import { READABLE } from './path.js';

const CALLOUTS = {
  note: 'note', info: 'note', todo: 'note', abstract: 'note', summary: 'note', tldr: 'note', question: 'note', help: 'note', faq: 'note',
  tip: 'tip', hint: 'tip', success: 'tip', check: 'tip', done: 'tip',
  important: 'important', example: 'example', quote: 'quote', cite: 'quote',
  warning: 'warning', attention: 'warning', caution: 'caution', danger: 'caution', error: 'caution', bug: 'caution', failure: 'caution', fail: 'caution', missing: 'caution',
};

export const md = new MarkdownIt({ html: true, linkify: true, maxNesting: 60 });
md.linkify.set({ fuzzyLink: false, fuzzyEmail: false, fuzzyIP: false }); // else "README.md" becomes a web address
md.use(footnote).use(deflist).use(mark).use(ins).use(abbr);

// Emoji names and front matter need large tables, so each loads the first time a file has one.
let yaml = null, emoji = false;
export const useYaml = m => { yaml = m; };
export const renderRules = md.renderer.rules;
/** Resolves once parse() can read these texts in full. */
export async function ready(...texts) {
  const jobs = [];
  if (!emoji && texts.some(t => /:[a-z0-9_+-]+:/i.test(t ?? ''))) jobs.push(import('../vendor/emoji.js').then(m => { if (!emoji) { emoji = true; md.use(m.default, { shortcuts: {} }); } }));
  if (!yaml && texts.some(t => /^\uFEFF?---[ \t]*\r?\n/.test(t ?? ''))) jobs.push(import('../vendor/yaml.js').then(m => { yaml = m; }));
  await Promise.all(jobs);
}

/** Names for headings, made the way GitHub makes them, so that links written for GitHub work here. */
export function slugger() {
  const used = new Map();
  return text => {
    const base = text.toLowerCase().replace(/[^\p{Alphabetic}\p{M}\p{Nd}\p{Pc}\- ]/gu, '').replace(/ /g, '-') || 'section';
    let id = base;
    while (used.has(id)) { used.set(base, used.get(base) + 1); id = `${base}-${used.get(base)}`; }
    used.set(id, 0);
    return id;
  };
}
const esc = md.utils.escapeHtml;

// $inline$ and \(inline\) maths. The guards keep "$5 and $10" and "$HOME/$USER" as plain text.
md.inline.ruler.before('escape', 'math', (state, silent) => {
  const { src, pos } = state;
  let open, close;
  if (src.startsWith('\\(', pos)) [open, close] = ['\\(', '\\)'];
  else if (src.startsWith('$$', pos)) [open, close] = ['$$', '$$'];
  else if (src[pos] === '$') [open, close] = ['$', '$'];
  else return false;
  const from = pos + open.length;
  let end = from;
  while ((end = src.indexOf(close, end)) >= 0 && src[end - 1] === '\\' && close !== '\\)') end += 1;
  if (end < 0 || end === from || end >= state.posMax) return false;
  if (open === '$' && (/\s/.test(src[from]) || /\s/.test(src[end - 1]) || /[\p{L}\p{N}]/u.test(src[end + 1] ?? ''))) return false;
  if (!silent) {
    const t = state.push('math', 'span', 0);
    t.content = src.slice(from, end);
    t.meta = open === '$$';
  }
  state.pos = end + close.length;
  return true;
});
md.renderer.rules.math = (t, i) => `<span class="math${t[i].meta ? ' block' : ''}">${esc(t[i].content)}</span>`;

md.block.ruler.before('fence', 'mathblock', (state, start, endLine, silent) => {
  const lineAt = n => state.src.slice(state.bMarks[n] + state.tShift[n], state.eMarks[n]);
  if (state.sCount[start] - state.blkIndent >= 4) return false;
  const first = lineAt(start);
  const close = first.startsWith('$$') ? '$$' : first.startsWith('\\[') ? '\\]' : null;
  if (!close) return false;
  const rest = first.slice(2).trimEnd();
  let line = start, body;
  if (rest.length > 2 && rest.endsWith(close)) body = rest.slice(0, -2);
  else {
    if (rest.includes(close)) return false;
    const lines = [rest];
    for (line = start + 1; line < endLine; line++) {
      const text = lineAt(line).trimEnd();
      if (text.endsWith(close)) { lines.push(text.slice(0, -2)); break; }
      lines.push(text);
    }
    if (line >= endLine) return false;
    body = lines.join('\n');
  }
  if (silent) return true;
  state.line = line + 1;
  const t = state.push('mathblock', 'div', 0);
  t.block = true;
  t.content = body.trim();
  t.map = [start, state.line];
  return true;
}, { alt: ['paragraph', 'blockquote', 'list'] });
md.renderer.rules.mathblock = (t, i) => `<div class="math block">${esc(t[i].content)}</div>\n`;

// [[Page]], [[Page#Heading|label]] and ![[picture.png]]
md.inline.ruler.before('link', 'wiki', (state, silent) => {
  const m = /^(!?)\[\[([^[\]\n|]+)(?:\|([^[\]\n]+))?\]\]/.exec(state.src.slice(state.pos, state.pos + 400));
  if (!m) return false;
  if (!silent) {
    const t = state.push('wiki', 'a', 0);
    t.meta = { embed: !!m[1], target: m[2].trim(), label: (m[3] ?? m[2]).trim() };
  }
  state.pos += m[0].length;
  return true;
});
md.renderer.rules.wiki = (t, i) => {
  const { embed, target, label } = t[i].meta;
  return embed && /\.(png|jpe?g|gif|webp|svg|avif)$/i.test(target)
    ? `<img src="${esc(encodeURI(target))}" alt="${esc(label)}">`
    : `<a class="wiki" data-wiki="${esc(target)}">${esc(label)}</a>`;
};

// CLAUDE.md, AGENTS.md and the like pull in other files with @path/to/file.md
md.inline.ruler.before('text', 'import', (state, silent) => {
  if (!state.env.agentFile || state.src[state.pos] !== '@' || /[\w`]/.test(state.src[state.pos - 1] ?? ' ')) return false;
  const m = /^@((?:~|\.{1,2})?\/?[\w.-]+(?:\/[\w.-]+)*\.\w+)/.exec(state.src.slice(state.pos, state.pos + 300));
  if (!m || !READABLE.test(m[1])) return false;
  if (!silent) {
    const t = state.push('import', 'a', 0);
    t.content = m[1];
  }
  state.pos += m[0].length;
  return true;
});
md.renderer.rules.import = (t, i) => `<a class="import" href="${esc(encodeURI(t[i].content))}">@${esc(t[i].content)}</a>`;

md.renderer.rules.fence = (tokens, i) => {
  const t = tokens[i];
  const info = md.utils.unescapeAll(t.info).trim();
  const lang = (/^[^\s{,]+/.exec(info)?.[0] ?? '').toLowerCase();
  if (lang === 'mermaid') return `<div class="mermaid" data-l="${t.attrGet('data-l') ?? 0}">${esc(t.content)}</div>\n`;
  if (lang === 'math' || lang === 'katex') return `<div class="math block">${esc(t.content)}</div>\n`;
  return `<pre class="code" data-l="${t.attrGet('data-l') ?? 0}" data-lang="${esc(lang)}" data-info="${esc(info.slice(lang.length).trim())}"><code>${esc(t.content.replace(/\n$/, ''))}</code></pre>\n`;
};
md.renderer.rules.code_block = (tokens, i) => `<pre class="code" data-l="${tokens[i].attrGet('data-l') ?? 0}" data-lang="" data-info=""><code>${esc(tokens[i].content.replace(/\n$/, ''))}</code></pre>\n`;
md.renderer.rules.footnote_block_open = () => '<section class="footnotes"><ol>';
md.renderer.rules.footnote_block_close = () => '</ol></section>';
md.renderer.rules.task = (t, i) => `<span class="task" data-l="${t[i].meta.line}" data-on="${t[i].meta.on ? 1 : 0}"></span>`;

const plain = token => (token.children ?? []).reduce((s, c) =>
  s + (c.type === 'text' || c.type === 'code_inline' || c.type === 'math' || c.type === 'emoji' || c.type === 'text_special' ? c.content
    : c.type === 'softbreak' || c.type === 'hardbreak' ? ' ' : c.type === 'wiki' ? c.meta.label : c.type === 'import' ? '@' + c.content : c.type === 'image' ? plain(c) : ''), '');

// Markdown joins lines that have no blank line between them. That is right for a paragraph wrapped at 80 columns, and
// wrong for "Title: …" over "Length: …" or an address, where each line was meant. This tells the two apart.
const ITEM = /^(?:[*_]{2,3}[^*_]|[*_`]{0,3}[\p{L}\p{N}][^:]{0,48}:(?:[*_`]{0,3})(?:\s|$)|\p{Extended_Pictographic}|#[\p{L}\p{N}]|@[\p{L}\p{N}_]|\(?\d{1,3}[.):]|https?:|[•●▪◦‣·→►✓✔✗✘☑☐–—]\s)/u;
export function meantBreaks(lines) {
  const n = lines.length, none = new Array(n).fill(false);
  if (n < 2 || n > 400) return none;
  const len = lines.map(l => [...l].length), most = Math.max(...len);
  // Wrapped by a program: no line had room for the first word of the next.
  if (most >= 60 && lines.every((l, i) => i === n - 1 || len[i] + 1 + lines[i + 1].split(/\s/, 1)[0].length > most)) return none;
  const short = most <= 60 && lines.every((l, i) => !i || !/^[*_`"'(]*\p{Ll}/u.test(l));
  return lines.map((l, i) => i > 0 && (short || ITEM.test(l)));
}
/** Gives a table's columns room for what they hold, so that a long one is not squeezed to a word a line. */
function widths(tokens, i) {
  const heads = [], most = [];
  let col = 0;
  for (let rows = 0; i < tokens.length && tokens[i].type !== 'table_close' && rows < 60; i++) {
    const t = tokens[i];
    if (t.type === 'tr_open') { col = 0; rows++; }
    else if (t.type === 'th_open') heads[col] = t;
    else if (t.type === 'inline') { most[col] = Math.max(most[col] ?? 0, plain(t).length); col++; }
  }
  heads.forEach((h, n) => { const w = most[n] >= 90 ? 3 : most[n] >= 45 ? 2 : most[n] >= 20 ? 1 : 0; if (w) h.attrJoin('class', 'w-' + w); });
}
function keepBreaks(inline) {
  if (!inline.content.includes('\n')) return;
  const lines = inline.content.split('\n').map(l => l.trim());
  const ends = inline.children.filter(c => c.type === 'softbreak' || c.type === 'hardbreak');
  if (ends.length !== lines.length - 1) return; // a line end inside code or a tag
  const from = lines[0].startsWith('[!') ? 1 : 0; // the first line of a callout is its name
  meantBreaks(lines.slice(from)).forEach((keep, i) => { if (keep) ends[i + from - 1].type = 'hardbreak'; });
}

md.core.ruler.push('pata', state => {
  const { tokens, env } = state;
  const slug = slugger();
  env.headings = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type === 'heading_open') {
      const text = plain(tokens[i + 1]).trim();
      const id = slug(text);
      t.attrSet('id', id);
      env.headings.push({ level: +t.tag[1], text, id, line: t.map[0] });
    }
    if (t.type === 'inline' && tokens[i - 2]?.type === 'list_item_open' && tokens[i - 1].type === 'paragraph_open') {
      const first = t.children[0], m = first?.type === 'text' && /^\[([ xX])\](?:\s|$)/.exec(first.content);
      if (m) {
        first.content = first.content.slice(m[0].length);
        const box = new state.Token('task', 'span', 0);
        box.meta = { line: tokens[i - 2].map[0], on: m[1] !== ' ' };
        t.children.unshift(box);
        tokens[i - 2].attrJoin('class', 'has-task');
        env.tasks = (env.tasks ?? 0) + 1;
        if (box.meta.on) env.tasksDone = (env.tasksDone ?? 0) + 1;
      }
    }
    if (t.type === 'inline' && tokens[i - 1]?.type === 'paragraph_open') keepBreaks(t);
    if (t.type === 'table_open') widths(tokens, i);
    if (t.type === 'blockquote_open' && tokens[i + 1]?.type === 'paragraph_open') callout(tokens, i, state.Token);
  }
});

function callout(tokens, i, Token) {
  const inline = tokens[i + 2], first = inline?.children?.[0];
  // "[!NOTE]" can arrive split over several text tokens, so read the first source line.
  const head = /^\[!([\w-]+)\]([+-]?)[ \t]*(.*)$/.exec(inline.content.split('\n')[0]);
  if (!head || first?.type !== 'text') return;
  const kind = CALLOUTS[head[1].toLowerCase()] ?? 'note';
  let depth = 0, end = i;
  for (; end < tokens.length; end++) {
    if (tokens[end].type === 'blockquote_open') depth++;
    if (tokens[end].type === 'blockquote_close' && --depth === 0) break;
  }
  const fold = head[2];
  tokens[i].tag = tokens[end].tag = fold ? 'details' : 'div';
  tokens[i].attrJoin('class', `callout ${kind}`);
  if (fold === '+') tokens[i].attrSet('open', '');
  const title = new Token('html_block', '', 0);
  const text = head[3] || head[1][0].toUpperCase() + head[1].slice(1).toLowerCase().replace(/-/g, ' ');
  const tag = fold ? 'summary' : 'p';
  title.content = `<${tag} class="callout-title">${md.renderInline(text)}</${tag}>`;
  title.meta = 'ours';
  title.raw = text.includes('<');
  const cut = inline.children.findIndex(c => c.type === 'softbreak' || c.type === 'hardbreak');
  inline.children = cut < 0 ? [] : inline.children.slice(cut + 1);
  inline.content = inline.content.split('\n').slice(1).join('\n');
  if (!inline.children.length) tokens.splice(i + 1, 3, title);
  else tokens.splice(i + 1, 0, title);
}

const DIRS = new Set(['paragraph_open', 'heading_open', 'bullet_list_open', 'ordered_list_open', 'list_item_open', 'blockquote_open', 'th_open', 'td_open', 'dt_open', 'dd_open']);
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);

/** Every tag in a piece of HTML, in one pass, so that a hostile file cannot make it slow. */
export function tagsIn(html) {
  const out = [], missing = new Set();
  const find = (what, from) => { // remembers what no longer occurs, so it is never searched for twice
    if (missing.has(what)) return -1;
    const at = html.indexOf(what, from);
    if (at < 0) missing.add(what);
    return at;
  };
  let i = 0;
  while ((i = html.indexOf('<', i)) >= 0) {
    if (html.startsWith('<!--', i)) { const e = find('-->', i + 4); if (e < 0) break; i = e + 3; continue; }
    const m = /^<(\/?)([a-zA-Z][\w-]*)/.exec(html.slice(i, i + 40));
    if (!m) { i++; continue; }
    let k = i + m[0].length;
    for (;;) {
      const end = find('>', k);
      if (end < 0) return out;
      let q = k;
      while (q < end && html[q] !== '"' && html[q] !== "'") q++;
      const shut = q < end ? find(html[q], q + 1) : -1;
      if (shut < end) { k = end + 1; break; } // no quote, or one that closes before this ">" or never
      k = shut + 1;
    }
    out.push({ tag: m[2].toLowerCase(), close: !!m[1], self: html[k - 2] === '/' });
    i = k;
  }
  return out;
}

/** Finds top-level groups whose raw HTML spans several blocks, such as <details> … </details>, so they are drawn as one. */
function joinHtml(groups) {
  const stack = [], join = new Array(groups.length).fill(-1);
  groups.forEach((g, gi) => {
    for (const t of g.tokens) {
      if (t.type !== 'html_block' || t.meta === 'ours') continue;
      for (const { tag, close, self } of tagsIn(t.content)) {
        if (VOID.has(tag) || self) continue;
        if (!close) { if (stack.length < 200) stack.push({ tag, gi }); continue; }
        for (let k = stack.length - 1; k >= 0; k--) {
          if (stack[k].tag !== tag) continue;
          join[stack[k].gi] = Math.max(join[stack[k].gi], gi);
          stack.length = k;
          break;
        }
      }
    }
  });
  const out = [];
  for (let i = 0; i < groups.length; i++) {
    let end = Math.max(i, join[i]);
    const g = groups[i];
    for (let k = i + 1; k <= end; k++) {
      end = Math.max(end, join[k]);
      g.tokens.push(...groups[k].tokens);
      if (groups[k].end) g.end = groups[k].end;
    }
    out.push(g);
    i = end;
  }
  return out;
}

const FRONT = /^---[ \t]*\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/;

/** Call ready() with the text first.
    @returns {{blocks: {html,src,start,end,kind,level?,raw}[], headings, front, tasks, tasksDone, lines}} */
export function parse(text, { name = '' } = {}) {
  text = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\0/g, '\uFFFD');
  const lines = text.split('\n');
  let front = null, body = text;
  const f = FRONT.exec(text);
  if (f && yaml) {
    try {
      const data = yaml.load(f[1], { schema: yaml.JSON_SCHEMA });
      if (data && typeof data === 'object' && !Array.isArray(data)) {
        const used = f[0].replace(/\n$/, '').split('\n').length;
        front = { data, lines: used, src: f[1] };
        body = '\n'.repeat(used) + lines.slice(used).join('\n'); // keeps line numbers true
      }
    } catch { /* not front matter after all: show it as written */ }
  }
  const env = { agentFile: /^(claude|agents?|gemini|copilot-instructions|memory|skill)(\.local)?\.md$/i.test(name) };
  const tokens = md.parse(body, env);

  let groups = [], depth = 0, cur = null;
  for (const t of tokens) {
    if (!cur) { cur = { tokens: [], start: t.map?.[0] ?? null, end: t.map?.[1] ?? null }; groups.push(cur); }
    cur.tokens.push(t);
    depth += t.nesting;
    if (depth === 0) cur = null;
  }
  groups = joinHtml(groups);
  const blocks = groups.map(g => {
    const start = g.start ?? lines.length;
    let end = g.end ?? start;
    while (end > start && !lines[end - 1]?.trim()) end--;
    for (const t of g.tokens) {
      if (t.map && (t.nesting === 1 || t.type === 'fence' || t.type === 'code_block')) t.attrSet('data-l', String(t.map[0] - start));
      if (DIRS.has(t.type)) t.attrSet('dir', 'auto');
      const align = /text-align:(\w+)/.exec(t.attrGet('style') ?? '');
      if (align) { t.attrs = t.attrs.filter(a => a[0] !== 'style'); t.attrSet('align', align[1]); }
      for (const c of t.children ?? []) if (c.type === 'task') c.meta.line -= start;
    }
    const first = g.tokens[0];
    const block = {
      html: md.renderer.render(g.tokens, md.options, env),
      src: g.start == null ? g.tokens.filter(t => t.type === 'inline').map(t => t.content).join('\n') : lines.slice(start, end).join('\n'),
      start, end, kind: first.type.replace(/_open$/, ''),
      raw: g.tokens.some(t => (t.type === 'html_block' && (t.meta !== 'ours' || t.raw)) || t.children?.some(c => c.type === 'html_inline')),
    };
    if (first.type === 'heading_open') { block.level = +first.tag[1]; block.id = first.attrGet('id'); }
    return block;
  });
  return { blocks, headings: env.headings ?? [], front, tasks: env.tasks ?? 0, tasksDone: env.tasksDone ?? 0, lines: lines.length };
}

/** Link targets in a file, for "linked from" and broken-link checks. */
export function linksIn(text, name) {
  const found = [];
  const walk = list => { for (const t of list ?? []) {
    if (t.type === 'link_open') found.push(t.attrGet('href'));
    else if (t.type === 'wiki') found.push('[[' + t.meta.target);
    else if (t.type === 'import') found.push(t.content);
    walk(t.children);
  } };
  walk(md.parse(text, { agentFile: /^(claude|agents?)/i.test(name) }));
  return found;
}

export function counts(text) {
  const prose = text.replace(FRONT, '').replace(/^(`{3,}|~{3,})[\s\S]*?^\1/gm, ' ').replace(/<[^>]+>/g, ' ').replace(/\]\([^)]*\)/g, ' ');
  const words = (prose.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}'’_-]*/gu) ?? []).length;
  let ascii = 0;
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) < 128) ascii++;
  return { words, minutes: Math.max(1, Math.round(words / 225)), tokens: Math.round(ascii / 3.8 + (text.length - ascii) * 0.9) };
}
