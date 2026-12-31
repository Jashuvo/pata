// Saves the open document as one HTML file that needs nothing else: pictures and styles go inside it, scripts never do.
import { h, toast } from './ui.js';
import { linkOf } from './enhance.js';
import { onPaper } from './look.js';

const asData = async url => {
  const blob = await (await fetch(url)).blob();
  return new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });
};

export async function standalone(doc) {
  await doc.finish();
  const copy = doc.article.cloneNode(true);
  const were = doc.article.querySelectorAll('a'), now = copy.querySelectorAll('a');
  now.forEach((a, i) => { const l = linkOf(were[i]); if (l && l.kind !== 'wiki') a.setAttribute('href', l.kind === 'jump' ? '#d-' + l.raw.slice(1) : l.raw); a.removeAttribute('role'); a.removeAttribute('tabindex'); });
  for (const el of copy.querySelectorAll('input.tick')) el.replaceWith(el.checked ? '☑ ' : '☐ ');
  for (const el of copy.querySelectorAll('[data-ui], .katex-html')) el.remove();
  for (const el of copy.querySelectorAll('[hidden]')) el.hidden = false;
  for (const el of copy.querySelectorAll('.is-added,.is-changed,.shut')) el.classList.remove('is-added', 'is-changed', 'shut');
  for (const el of copy.querySelectorAll('[tabindex]')) el.removeAttribute('tabindex');
  for (const img of copy.querySelectorAll('img')) {
    try { if (!img.src.startsWith('data:')) img.src = await asData(img.src); } catch { img.replaceWith(h('em', `[${img.alt || 'picture'}]`)); }
  }
  const css = (await Promise.all(['css/theme.css', 'css/doc.css'].map(f => fetch(new URL(f, document.baseURI)).then(r => r.text())))).join('\n');
  const page = document.implementation.createHTMLDocument(doc.title);
  const root = page.documentElement;
  root.lang = 'en';
  Object.assign(root.dataset, { mode: 'light', palette: document.documentElement.dataset.palette ?? 'leaf', font: document.documentElement.dataset.font ?? 'serif' });
  root.style.cssText = document.documentElement.style.cssText;
  const meta = (name, content) => { const m = page.createElement('meta'); m.setAttribute(...name); if (content) m.setAttribute('content', content); return m; };
  const style = page.createElement('style');
  style.textContent = css + '\nbody{margin:0;background:var(--page)}';
  page.head.prepend(meta(['charset', 'utf-8']), meta(['http-equiv', 'Content-Security-Policy'], "default-src 'none'; img-src data:; style-src 'unsafe-inline'"), meta(['name', 'viewport'], 'width=device-width'));
  page.head.append(style);
  page.body.append(page.importNode(copy, true));
  return '<!doctype html>\n' + root.outerHTML;
}

export async function saveHTML(app) {
  const { doc } = app;
  if (!doc) return;
  try {
    const html = await onPaper(app, () => standalone(doc));
    const path = await app.host.save(doc.name.replace(/\.\w+$/, '') + '.html', html);
    if (path) toast('Saved as HTML', { action: 'Show in Finder', run: () => app.host.reveal(path) });
  } catch (e) { console.warn(e); toast('The page could not be saved.'); }
}
