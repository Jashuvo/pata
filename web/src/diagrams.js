// Mermaid diagrams. Mermaid is a large library that turns a stranger's text into markup, so it never runs beside
// the app: it runs in a hidden frame with an origin of its own, which cannot see this page, its storage or the disk.
// What comes back is shown only as a picture, where SVG cannot run anything. The frame is dropped when idle.
let frame = null, count = 0, idle;
const waiting = new Map();

function start() {
  return frame ??= new Promise((ok, no) => {
    const el = document.createElement('iframe');
    el.setAttribute('sandbox', 'allow-scripts'); // and nothing else: no same origin, no pop-ups, no forms
    el.setAttribute('aria-hidden', 'true');
    el.tabIndex = -1;
    el.className = 'diagram-frame';
    const stop = () => { clearTimeout(late); removeEventListener('message', hear); el.remove(); frame = null; };
    const fail = () => { stop(); no(new Error('Diagrams did not start.')); };
    const late = setTimeout(fail, 20_000);
    const hear = ({ source, data }) => {
      if (source !== el.contentWindow || !data || typeof data !== 'object') return;
      if ('ready' in data) { clearTimeout(late); data.ready ? ok({ to: el.contentWindow, stop }) : fail(); }
      else { waiting.get(data.id)?.(data); waiting.delete(data.id); }
    };
    addEventListener('message', hear);
    el.src = new URL('diagram.html', document.baseURI).href;
    document.body.append(el);
  });
}

/** @returns {Promise<{url, width, height}>} a picture of the diagram; rejects with Mermaid's own message */
export async function draw(text, colours, dark) {
  clearTimeout(idle);
  const { to, stop } = await start();
  const id = ++count;
  try {
    const answer = await new Promise((ok, no) => {
      const late = setTimeout(() => { waiting.delete(id); no(new Error('This diagram took too long to draw.')); }, 15_000);
      waiting.set(id, d => { clearTimeout(late); ok(d); });
      to.postMessage({ id, text, colours, dark }, '*');
    });
    if (typeof answer.svg !== 'string') throw new Error(String(answer.error ?? 'This diagram could not be drawn.'));
    const px = n => Math.min(8000, Math.max(20, Number(n) || 600));
    return { url: URL.createObjectURL(new Blob([answer.svg], { type: 'image/svg+xml' })), width: px(answer.width), height: px(answer.height) };
  } finally {
    clearTimeout(idle);
    if (!waiting.size) idle = setTimeout(stop, 15_000);
  }
}
