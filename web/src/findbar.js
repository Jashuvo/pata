// Find on the page: counts, whole words, case, patterns. Matches are painted without touching the document.
import { h, iconButton, $, debounce } from './ui.js';
import { paint } from './textindex.js';

export function findbar(app) {
  const el = $('#findbar');
  const input = h('input', { type: 'text', id: 'find', placeholder: 'Find on this page', 'aria-label': 'Find on this page', spellcheck: false, autocomplete: 'off' });
  const count = h('span.count', { role: 'status' });
  const opts = { case: false, word: false, pattern: false };
  const option = (key, label, face) => h('button.opt', { type: 'button', title: label, 'aria-label': label, 'aria-pressed': 'false', onclick: e => { opts[key] = !opts[key]; e.currentTarget.setAttribute('aria-pressed', String(opts[key])); look(); input.focus(); } }, face);
  el.append(input, count, option('case', 'Match case', 'Aa'), option('word', 'Whole words', 'W'), option('pattern', 'Regular expression', '.*'),
    iconButton('up', 'Previous match', () => step(-1)), iconButton('down', 'Next match', () => step(1)), iconButton('close', 'Close', () => hide()));
  let hits = [], at = -1;

  function expression() {
    const v = input.value;
    if (!v) return null;
    let src = opts.pattern ? v : v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    if (opts.word) src = `(?<![\\p{L}\\p{N}_])(?:${src})(?![\\p{L}\\p{N}_])`;
    try { return new RegExp(src, opts.case ? 'gu' : 'giu'); } catch { return undefined; }
  }
  function look({ stay = false } = {}) {
    hits = [];
    const re = expression(), { doc } = app;
    el.classList.toggle('bad', re === undefined);
    if (re && doc) {
      const stop = performance.now() + 400;
      for (const m of doc.index.text.matchAll(re)) {
        if (m[0]) hits.push({ from: m.index, to: m.index + m[0].length });
        if (hits.length >= 5000 || performance.now() > stop) break;
      }
    }
    paint('find', hits.map(x => doc.index.range(x.from, x.to)));
    if (!hits.length) { at = -1; paint('find-now', []); }
    else if (!stay || at < 0) { at = nearest(); go(); }
    else { at = Math.min(at, hits.length - 1); paint('find-now', [doc.index.range(hits[at].from, hits[at].to)]); }
    say();
  }
  const say = () => { count.textContent = re_bad() ? 'Not a valid pattern' : !input.value ? '' : hits.length ? `${at + 1} of ${hits.length}${hits.length >= 5000 ? '+' : ''}` : 'No matches'; };
  const re_bad = () => el.classList.contains('bad');
  /** The first match at or below the top of the screen. */
  function nearest() {
    const top = app.stage.getBoundingClientRect().top;
    let lo = 0, hi = hits.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; const r = app.doc.index.range(hits[mid].from, hits[mid].to); if (r.getBoundingClientRect().bottom < top) lo = mid + 1; else hi = mid; }
    return lo % hits.length;
  }
  function go() {
    const hit = hits[at];
    if (!hit) return;
    const r = app.doc.index.range(hit.from, hit.to);
    app.doc.reveal(r.startContainer);
    paint('find-now', [r]);
    const box = r.getBoundingClientRect(), s = app.stage.getBoundingClientRect();
    if (box.top < s.top + 60 || box.bottom > s.bottom - 60) app.stage.scrollTop += box.top - s.top - s.height / 3;
  }
  function step(way) {
    if (el.hidden) { show(); return; }
    if (!hits.length) return;
    at = (at + way + hits.length) % hits.length;
    go();
    say();
  }
  function show(words) {
    el.hidden = false;
    const picked = String(getSelection());
    if (words) input.value = words;
    else if (picked && picked.length < 80 && !picked.includes('\n')) input.value = picked.trim();
    input.focus();
    input.select();
    if (input.value) look();
  }
  function hide() { el.hidden = true; hits = []; paint('find', []); paint('find-now', []); app.stage.focus({ preventScroll: true }); }
  input.addEventListener('input', debounce(() => look(), 90));
  el.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.stopPropagation(); hide(); }
    if (e.key === 'Enter' && e.target === input) { e.preventDefault(); step(e.shiftKey ? -1 : 1); }
  });
  app.addEventListener('painted', () => { if (!el.hidden) look({ stay: true }); });
  app.addEventListener('show', () => { if (!el.hidden) look({ stay: true }); });
  app.addEventListener('home', () => { if (!el.hidden) hide(); });
  app.addEventListener('findwords', e => { el.hidden = false; input.value = e.detail; opts.pattern = false; look({ stay: true }); });
  return { show, hide, step, get open() { return !el.hidden; } };
}
