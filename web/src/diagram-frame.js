// Runs inside the sandboxed frame from diagrams.js: takes a diagram's text, answers with an SVG as plain text.
let drawn = 0;
addEventListener('message', async ({ data }) => {
  const { id, text, colours, dark } = data;
  try {
    mermaid.initialize({
      startOnLoad: false, securityLevel: 'strict', suppressErrorRendering: true, theme: 'base', darkMode: dark,
      fontFamily: '-apple-system, "Helvetica Neue", sans-serif', themeVariables: colours, themeCSS: '.node rect:not(.divider){rx:9px;ry:9px} .edgeLabel p{padding:0 5px}',
      flowchart: { curve: 'basis', padding: 14, nodeSpacing: 44, rankSpacing: 48 },
    });
    const { svg } = await mermaid.render('m' + (++drawn), text);
    const box = document.createElement('div');
    box.innerHTML = svg;
    const el = box.querySelector('svg');
    const [, , width, height] = (el.getAttribute('viewBox') ?? '0 0 600 400').split(/[\s,]+/).map(Number);
    el.setAttribute('width', width);
    el.setAttribute('height', height);
    el.style.maxWidth = '';
    parent.postMessage({ id, svg: new XMLSerializer().serializeToString(el), width, height }, '*');
  } catch (e) {
    parent.postMessage({ id, error: String(e?.message ?? e).slice(0, 600) }, '*');
  }
});
parent.postMessage({ ready: typeof mermaid === 'object' }, '*');
