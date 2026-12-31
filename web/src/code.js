// Code colours. Shiki reads the same grammars as VS Code; each language loads only when a file uses it.
import names from '../vendor/langs/names.js';

let engine;
const loaded = new Map();
/** Lets go of the grammars. They come back when a file next needs them. */
export function forgetGrammars() { engine = null; loaded.clear(); }
async function highlighter() {
  return engine ??= (async () => {
    const { createHighlighterCore, createCssVariablesTheme, createJavaScriptRegexEngine } = await import('../vendor/shiki.js');
    const theme = createCssVariablesTheme({ name: 'pata', variablePrefix: '--c-', fontStyle: true });
    return createHighlighterCore({ themes: [theme], langs: [], engine: createJavaScriptRegexEngine({ forgiving: true }) });
  })();
}

export const languageId = lang => names[lang] ?? null;

/** Splits code into one <span class="line"> per line. Colours come later, line by line, so the text never moves. */
export function layOutLines(code, text, { marks = new Set(), diff = false } = {}) {
  code.replaceChildren();
  text.split('\n').forEach((line, i) => {
    if (i) code.append('\n');
    const el = document.createElement('span');
    el.className = 'line' + (marks.has(i + 1) ? ' lit' : '') + (diff && /^\+(?!\+\+)/.test(line) ? ' add' : '') + (diff && /^-(?!--)/.test(line) ? ' del' : '');
    el.textContent = line;
    code.append(el);
  });
}

export async function colour(code, text, lang) {
  const id = languageId(lang);
  if (!id || text.length > 120_000) return false;
  const hl = await highlighter();
  if (!loaded.has(id)) loaded.set(id, import(new URL(`../vendor/langs/${id}.js`, import.meta.url).href).then(m => hl.loadLanguage(m.default)));
  await loaded.get(id);
  const { tokens } = hl.codeToTokens(text, { lang: id, theme: 'pata' });
  const lines = code.querySelectorAll(':scope > .line');
  if (lines.length !== tokens.length) return false;
  tokens.forEach((line, i) => {
    lines[i].replaceChildren(...line.map(t => {
      if (!t.color || t.color === 'var(--c-foreground)') return document.createTextNode(t.content);
      const s = document.createElement('span');
      s.style.color = t.color;
      if (t.fontStyle & 1) s.style.fontStyle = 'italic';
      if (t.fontStyle & 2) s.style.fontWeight = '700';
      s.textContent = t.content;
      return s;
    }));
  });
  return true;
}

/** Reads `title="app.js" {1,4-6}` after a fence's language. */
export function readInfo(info) {
  const title = /(?:title|filename|file)=(?:"([^"]*)"|'([^']*)'|(\S+))/i.exec(info);
  const marks = new Set();
  for (const part of /\{([\d,\s-]+)\}/.exec(info)?.[1].split(',') ?? []) {
    const [a, b = a] = part.split('-').map(Number);
    for (let n = a; n <= Math.min(b, a + 2000); n++) marks.add(n);
  }
  return { title: title ? title[1] ?? title[2] ?? title[3] : '', marks };
}
