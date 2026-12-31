// Makes a cleaned block useful: working links, pictures, maths, diagrams, code tools, sortable tables, ticks.
import { h, icon, iconButton, copyText } from './ui.js';
import { colour, layOutLines, readInfo, languageId } from './code.js';
import { draw } from './diagrams.js';
import { resolve, splitTarget } from './path.js';
import { scriptOf, isText, canWrap } from './script.js';

const near = 'IntersectionObserver' in globalThis ? new IntersectionObserver(list => {
  for (const e of list) if (e.isIntersecting) { near.unobserve(e.target); jobs.get(e.target)?.(); jobs.delete(e.target); }
}, { root: document.getElementById('stage'), rootMargin: '900px 0px' }) : null; // a screen ahead, so nothing pops in as you scroll
const jobs = new Map();
function whenNear(el, job) { if (near) { jobs.set(el, job); near.observe(el); } else job(); }
/** Runs everything still waiting to come into view, before printing or saving a copy. */
export async function finishAll(root) {
  await Promise.all([...jobs].filter(([el]) => root.contains(el)).map(([el, job]) => { near?.unobserve(el); jobs.delete(el); return job(); }));
}

/** Forgets what was waiting in a document that is being let go. */
export function dropAll(root) { for (const el of jobs.keys()) if (root.contains(el)) { near?.unobserve(el); jobs.delete(el); } }

const links = new WeakMap();
export const linkOf = a => links.get(a);

export function enhance(root, doc) {
  for (const el of root.querySelectorAll('p,li,h1,h2,h3,h4,h5,h6,blockquote,td,th,dd,dt,summary')) {
    if (!el.hasAttribute('dir')) el.setAttribute('dir', 'auto');
    const lang = scriptOf(el.textContent);
    if (lang) { el.lang = lang; el.classList.add('s-' + lang); }
  }
  for (const c of root.querySelectorAll('code')) { // text for people, even between backticks, reads better in its own face than in a code face
    const pre = c.closest('pre'), s = !pre || isText(pre.dataset.lang ?? '') ? scriptOf(c.textContent, 0.05) : '';
    if (s) c.classList.add('s-' + s);
  }
  for (const c of root.querySelectorAll('.callout')) c.querySelector(':scope > .callout-title')?.prepend(icon(['note', 'tip', 'important', 'warning', 'caution', 'quote', 'example'].find(k => c.classList.contains(k)) ?? 'note'));
  for (const a of root.querySelectorAll('a')) link(a);
  for (const p of root.querySelectorAll('picture')) picture(p);
  for (const img of root.querySelectorAll('img')) image(img, doc);
  for (const m of root.querySelectorAll('.math')) maths(m, doc);
  for (const m of root.querySelectorAll('.mermaid')) diagram(m, doc);
  for (const pre of root.querySelectorAll('pre')) code(pre, doc);
  for (const t of root.querySelectorAll('table')) table(t);
  for (const t of root.querySelectorAll('.task')) task(t, doc);
}

function link(a) {
  const wiki = a.dataset.wiki, raw = wiki ?? a.getAttribute('href');
  if (!raw) return;
  const web = !wiki && /^https?:/i.test(raw);
  const kind = wiki ? 'wiki' : web ? 'web' : raw.startsWith('#') ? 'jump' : /^(mailto|tel):/i.test(raw) ? 'address' : /^[a-z][\w+.-]*:/i.test(raw) ? 'other' : 'file';
  links.set(a, { kind, raw });
  a.classList.add('to-' + kind);
  if (web) { a.target = '_blank'; a.rel = 'noopener noreferrer'; return; }
  a.removeAttribute('href'); // the app opens these itself
  a.setAttribute('role', 'link');
  a.tabIndex = 0;
}

function picture(p) {
  const img = p.querySelector('img');
  if (!img) { p.remove(); return; }
  const dark = document.documentElement.dataset.mode === 'dark';
  for (const s of p.querySelectorAll('source')) {
    const want = /prefers-color-scheme:\s*(dark|light)/.exec(s.media)?.[1];
    if (want && (want === 'dark') === dark && s.dataset.srcset) img.dataset.src = s.dataset.srcset.split(/[\s,]/)[0];
    s.remove();
  }
}

function image(img, doc) {
  const raw = img.dataset.src ?? '';
  const alt = img.alt;
  const missing = why => {
    const box = h('span.no-image', { title: raw.slice(0, 300) }, icon('image', 16), h('span', alt || 'Picture'), h('small', { 'data-ui': '' }, why));
    img.replaceWith(box);
    return box;
  };
  // The address names a file for the app to fetch: the Mac side checks that it is a picture before it sends anything.
  const show = (url, why, broken) => whenNear(img, () => new Promise(done => {
    img.addEventListener('load', () => { img.classList.add('ready'); doc.moved(); done(); }, { once: true });
    img.addEventListener('error', () => { missing(why).classList.toggle('broken', broken); done(); }, { once: true });
    img.src = url;
  }));
  img.decoding = 'async';
  img.draggable = false;
  if (/^data:image\/(png|jpe?g|gif|webp|avif|svg\+xml)[;,]/i.test(raw)) { img.src = raw; img.classList.add('ready'); return; }
  if (/^(https?:)?\/\//i.test(raw)) {
    const url = raw.startsWith('//') ? 'https:' + raw : raw;
    if (!doc.host.webImageURL || !url.startsWith('https:')) { missing('on the web'); return; }
    const load = () => show(doc.host.webImageURL(url), 'did not load', false);
    if (doc.webImages) load();
    else doc.waitingImages.push({ box: missing('not loaded'), img, load });
    return;
  }
  if (!raw || /^[a-z][\w+.-]*:/i.test(raw)) { missing('not shown'); return; }
  const url = doc.host.imageURL(resolve(doc.path, splitTarget(raw).path));
  url ? show(url, 'not found', true) : missing('not found').classList.add('broken');
}

let katex;
function maths(el, doc) {
  const tex = el.textContent, display = el.classList.contains('block');
  el.dir = 'ltr';
  whenNear(el, async () => {
    try {
      katex ??= Promise.all([import('../vendor/katex.js'), styles('../vendor/katex.css')]).then(([m]) => m.default);
      (await katex).render(tex, el, { displayMode: display, throwOnError: false, trust: false, strict: 'ignore', maxSize: 30, maxExpand: 400, errorColor: 'var(--bad)' });
      el.title = '';
    } catch { el.textContent = tex; el.classList.add('raw'); }
    doc.moved();
  });
}
function styles(path) {
  return new Promise(done => {
    const el = h('link', { rel: 'stylesheet', href: new URL(path, import.meta.url).href });
    el.onload = el.onerror = done;
    document.head.append(el);
    setTimeout(done, 3000);
  });
}

/** A colour variable as the browser resolves it, for things outside the page's own styles. */
export function resolved(name) {
  const probe = h('i', { style: { color: `var(${name})`, position: 'absolute' } });
  document.body.append(probe);
  const c = getComputedStyle(probe).color;
  probe.remove();
  return c;
}

function diagram(el, doc) {
  const text = el.textContent;
  const fig = h('figure.diagram', { dataset: { l: el.dataset.l } }, h('div.wait', { 'data-ui': '' }, 'Drawing the diagram…'));
  el.replaceWith(fig);
  const paint = async () => {
    const dark = document.documentElement.dataset.mode === 'dark';
    const c = Object.fromEntries(['--page', '--ink', '--dim', '--line', '--soft', '--link', '--sun-soft'].map(n => [n, resolved(n)]));
    try {
      const pic = await draw(text, {
        useGradient: false, dropShadow: 'none', edgeLabelBackground: c['--page'], background: c['--page'], primaryColor: c['--soft'], primaryTextColor: c['--ink'], primaryBorderColor: c['--link'], lineColor: c['--dim'], textColor: c['--ink'],
        secondaryColor: c['--sun-soft'], tertiaryColor: c['--page'], tertiaryBorderColor: c['--line'], noteBkgColor: c['--sun-soft'], noteTextColor: c['--ink'], fontSize: '15px',
      }, dark);
      if (fig.url) { URL.revokeObjectURL(fig.url); doc.urls.splice(doc.urls.indexOf(fig.url), 1); }
      doc.urls.push(fig.url = pic.url);
      const img = h('img.ready', { src: pic.url, alt: 'Diagram: ' + text.trim().split('\n').slice(0, 2).join(' ').slice(0, 120), width: pic.width, height: pic.height, draggable: false });
      fig.replaceChildren(img, h('div.tools', { 'data-ui': '' }, iconButton('copy', 'Copy the diagram’s text', () => copyText(text))));
    } catch (e) {
      const pre = h('pre.code', h('code'));
      layOutLines(pre.firstChild, text.replace(/\n$/, ''));
      fig.replaceChildren(h('p.diagram-error', { 'data-ui': '' }, icon('warning', 16), ' ' + e.message.split('\n')[0]), pre);
    }
    doc.moved();
  };
  fig.repaint = paint;
  whenNear(fig, paint);
}

function code(pre, doc) {
  const el = pre.querySelector('code') ?? pre;
  if (!pre.classList.contains('code')) { pre.classList.add('code', 'plain'); pre.dir = 'ltr'; return; } // <pre> written as HTML
  const text = el.textContent, lang = pre.dataset.lang ?? '';
  const { title, marks } = readInfo(pre.dataset.info ?? '');
  layOutLines(el, text, { marks, diff: lang === 'diff' || lang === 'patch' });
  pre.dir = 'ltr';
  pre.tabIndex = 0;
  const box = h('figure.codebox', { dataset: { l: pre.dataset.l ?? '0' } });
  const prose = isText(lang);
  if (prose && !title) box.classList.add('bare');
  if (prose && canWrap(text)) box.classList.add('wrap');
  pre.replaceWith(box);
  box.append(
    h('figcaption', { 'data-ui': '' },
      h('span', title || lang || 'text'),
      box.matches('.bare.wrap') ? null : iconButton('wrap', 'Wrap long lines', () => box.classList.toggle('wrap')),
      iconButton('copy', 'Copy', async e => {
        const b = e.currentTarget;
        const prompt = /^(sh|bash|zsh|shell|console|shellsession)$/.test(lang) && /^\$ /m.test(text);
        if (await copyText(prompt ? text.split('\n').filter(l => l.startsWith('$ ')).map(l => l.slice(2)).join('\n') : text)) { b.replaceChildren(icon('check')); setTimeout(() => b.replaceChildren(icon('copy')), 1400); }
      })),
    pre);
  if (languageId(lang)) whenNear(box, () => colour(el, text, lang).then(ok => ok && doc.moved(), e => console.warn('No colours for', lang, e)));
}

function table(t) {
  const head = t.tHead?.rows[0], body = t.tBodies[0];
  const box = h('div.tablebox');
  t.replaceWith(box);
  box.append(h('div.scroll', { tabIndex: 0 }, t));
  if (!head || !body || body.rows.length < 3 || [...t.querySelectorAll('td,th')].some(c => c.colSpan > 1 || c.rowSpan > 1)) return;
  const original = [...body.rows];
  const value = (row, i) => row.cells[i]?.textContent.trim() ?? '';
  [...head.cells].forEach((th, i) => {
    th.tabIndex = 0;
    th.title = 'Sort by this column';
    th.classList.add('sorts');
    const sort = () => {
      const next = { '': 'ascending', ascending: 'descending', descending: '' }[th.ariaSort ?? th.getAttribute('aria-sort') ?? ''];
      for (const c of head.cells) c.removeAttribute('aria-sort');
      let rows = original;
      if (next) {
        th.setAttribute('aria-sort', next);
        const number = s => { const m = /^[^\d-]{0,3}(-?[\d,]*\.?\d+)\s*%?\D{0,6}$/.exec(s); return m ? +m[1].replace(/,/g, '') : NaN; };
        const numeric = original.every(r => !value(r, i) || !Number.isNaN(number(value(r, i))));
        rows = [...original].sort((a, b) => (numeric ? (number(value(a, i)) || 0) - (number(value(b, i)) || 0) : value(a, i).localeCompare(value(b, i), undefined, { numeric: true })) * (next === 'ascending' ? 1 : -1));
      }
      body.append(...rows);
    };
    th.addEventListener('click', e => !e.target.closest('a') && !String(getSelection()) && sort());
    th.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sort(); } });
  });
  box.append(h('div.tools', { 'data-ui': '' }, iconButton('copy', 'Copy as a table for a spreadsheet', () =>
    copyText([head, ...body.rows].map(r => [...r.cells].map(c => c.textContent.trim().replace(/\s+/g, ' ')).join('\t')).join('\n'), 'Table copied'))));
}

function task(el, doc) {
  const line = +el.dataset.l, on = el.dataset.on === '1';
  const box = h('input.tick', { type: 'checkbox', checked: on, 'aria-label': 'Done', disabled: !doc.host.canWrite });
  if (!doc.host.canWrite) box.title = 'Ticking works in the installed app';
  box.addEventListener('change', async () => {
    const block = doc.blockOf(box);
    if (!block || !(await doc.tick(block.start + line, box.checked))) box.checked = !box.checked;
  });
  el.replaceWith(box);
  box.closest('li')?.classList.toggle('done', on);
}
