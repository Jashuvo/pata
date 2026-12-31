// What happens when you click, select or look closer inside a document.
import { h, iconButton, $, popover, closePopover, copyText } from './ui.js';
import { linkOf } from './enhance.js';
import { editMark } from './bar.js';
import { splitTarget } from './path.js';

export function page(app, voice) {
  const { stage } = app;

  stage.addEventListener('click', e => {
    const a = e.target.closest('a');
    if (a && stage.contains(a)) { const l = linkOf(a); if (l && l.kind !== 'web') { e.preventDefault(); note(a, l) || app.follow(a, { newTab: e.metaKey || e.ctrlKey }); } return; }
    const img = e.target.closest('img.ready');
    if (img && !img.closest('a')) { lightbox(img); return; }
    if (!app.doc || String(getSelection()).trim() || e.target.closest('[data-ui],button,input,summary,th.sorts')) return;
    const spot = document.caretPositionFromPoint?.(e.clientX, e.clientY) ?? document.caretRangeFromPoint?.(e.clientX, e.clientY);
    const node = spot?.offsetNode ?? spot?.startContainer;
    const m = node?.nodeType === 3 && app.doc.article.contains(node) ? app.doc.markAt(node, spot.offset ?? spot.startOffset) : null;
    if (m) { editMark(app, m, { left: e.clientX, top: e.clientY - 8, bottom: e.clientY + 8, width: 0 }); return; }
    const code = codeAt(e.target);
    if (code && e.detail < 2) copyText(code.textContent, `Copied ${code.textContent.length > 42 ? code.textContent.slice(0, 40) + '…' : code.textContent}`);
  });
  stage.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches?.('a[role=link]')) app.follow(e.target, { newTab: e.metaKey }); });

  /** Something short between backticks, which one click copies: a command, a title, a tag. */
  const codeAt = el => { const c = el.closest?.('code'); return c && !c.closest('pre, a, .before') ? c : null; };

  /** A footnote shows where you are, instead of taking you to the end and back. */
  function note(a, l) {
    if (l.kind !== 'jump' || !a.closest('.footnote-ref')) return false;
    const item = app.doc.find(splitTarget(l.raw).frag);
    if (!item) return false;
    const copy = h('div.doc.footnote-pop', [...item.childNodes].map(n => n.cloneNode(true)));
    for (const x of copy.querySelectorAll('.footnote-backref,[data-ui]')) x.remove();
    for (const x of copy.querySelectorAll('[id]')) x.removeAttribute('id');
    popover(a, copy, { label: 'Footnote', focus: false });
    return true;
  }

  // Select text: colours, a note, copy, read aloud.
  let shown = null;
  const offer = () => {
    const s = getSelection();
    if (!app.doc || !s.rangeCount || s.isCollapsed || !String(s).trim()) return;
    const range = s.getRangeAt(0);
    if (!app.doc.article.contains(range.commonAncestorContainer)) return;
    const mark = colour => () => { const m = app.doc.markSelection(range, colour); getSelection().removeAllRanges(); closePopover(); return m; };
    shown = popover(range.getBoundingClientRect(), h('div.row.select',
      ['yellow', 'green', 'blue', 'rose'].map(c => h('button.dot', { type: 'button', class: c, title: `Highlight in ${c}`, 'aria-label': `Highlight in ${c}`, onclick: mark(c) })),
      iconButton('edit', 'Highlight and add a note', () => { const at = range.getBoundingClientRect(), m = mark('yellow')(); if (m) editMark(app, m, at); }),
      iconButton('copy', 'Copy', () => { copyText(String(s)); closePopover(); }),
      iconButton('speak', 'Read aloud from here', () => { const from = app.doc.index.offset(range.startContainer, range.startOffset); closePopover(); voice.start(from); })),
    { focus: false, label: 'Selected text' });
  };
  stage.addEventListener('pointerup', () => setTimeout(offer, 10));
  document.addEventListener('selectionchange', () => { if (shown && getSelection().isCollapsed) { shown.el.isConnected && shown.close(); shown = null; } });

  // Shows where a link goes before you press it.
  const status = $('#where');
  stage.addEventListener('pointerover', e => {
    const a = e.target.closest?.('a'), l = a && linkOf(a);
    if (!a && codeAt(e.target)) { status.hidden = false; status.textContent = 'Click to copy'; return; }
    status.hidden = !l || l.kind === 'jump';
    if (l) status.textContent = l.raw.length > 160 ? l.raw.slice(0, 160) + '…' : l.raw;
  });
  stage.addEventListener('pointerleave', () => { status.hidden = true; });

  function lightbox(img) {
    const big = h('img', { src: img.src, alt: img.alt, draggable: false });
    const before = document.activeElement;
    let zoom = 0;
    const frame = h('div.photo', { tabIndex: -1, role: 'dialog', 'aria-label': img.alt || 'Picture',
      onclick: e => (e.target === big ? size(zoom ? 0 : 1) : shut()),
      onkeydown: e => { if (e.key === 'Escape') { e.stopPropagation(); shut(); } if (e.key === '+' || e.key === '=') size((zoom || 1) * 1.25); if (e.key === '-') size((zoom || 1) / 1.25); if (e.key === '0') size(0); },
    }, big);
    const size = z => {
      zoom = z && Math.min(6, Math.max(0.2, z));
      frame.classList.toggle('zoomed', !!zoom);
      big.style.width = zoom ? (img.naturalWidth || img.width) * zoom + 'px' : '';
    };
    frame.addEventListener('wheel', e => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); size((zoom || 1) * Math.exp(-e.deltaY / 200)); } }, { passive: false });
    const shut = () => { frame.remove(); before?.focus?.({ preventScroll: true }); };
    if (img.closest('.diagram')) frame.classList.add('paper');
    document.body.append(frame);
    frame.focus();
  }
}

export function notesAsMarkdown(doc) {
  const marks = [...doc.marks].sort((a, b) => (a.at?.from ?? 1e12) - (b.at?.from ?? 1e12));
  return `# Highlights from ${doc.title}\n\n` + marks.map(m => m.quote.split('\n').map(l => '> ' + l).join('\n') + (m.note ? `\n\n${m.note}` : '')).join('\n\n') + '\n';
}
