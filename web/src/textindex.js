// The readable text of a drawn document as one string, with a way back from string positions to the page.
// Find, highlights, "what changed" and reading aloud all work on this. App controls and maths are left out.
const SKIP = '[data-ui], .katex, .math';
const BLOCK = new Set(['P', 'LI', 'TR', 'PRE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'DIV', 'SECTION', 'SUMMARY', 'DETAILS', 'DT', 'DD', 'FIGCAPTION', 'FIGURE', 'UL', 'OL', 'TABLE']);

export class TextIndex {
  constructor(root) {
    this.root = root;
    this.nodes = [];
    this.starts = [];
    let text = '', lastBlock = null;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode: n => (n.nodeType === 1 ? (n.matches(SKIP) ? NodeFilter.FILTER_REJECT : n.nodeName === 'BR' ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP) : NodeFilter.FILTER_ACCEPT),
    });
    const blockOf = n => { let p = n.parentNode; while (p !== root && !BLOCK.has(p.nodeName) && p.nodeName !== 'TD' && p.nodeName !== 'TH') p = p.parentNode; return p; };
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.nodeType === 1) { text += '\n'; continue; }
      const block = blockOf(n);
      if (block !== lastBlock) {
        if (!n.data.trim() && block.nodeName !== 'PRE') continue; // the line breaks between tags
        if (text && !text.endsWith('\n')) text += block.nodeName === 'TD' || block.nodeName === 'TH' ? '\t' : '\n';
        lastBlock = block;
      }
      this.nodes.push(n);
      this.starts.push(text.length);
      text += n.data;
    }
    this.text = text;
  }

  /** Index of the text node that holds a position. */
  at(pos) {
    let lo = 0, hi = this.starts.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (this.starts[mid] <= pos) lo = mid; else hi = mid - 1; }
    return lo;
  }

  range(from, to) {
    if (!this.nodes.length || to <= from) return null;
    const a = this.at(from), b = this.at(to - 1);
    const r = document.createRange();
    const put = (i, pos) => Math.min(Math.max(0, pos - this.starts[i]), this.nodes[i].data.length);
    r.setStart(this.nodes[a], put(a, from));
    r.setEnd(this.nodes[b], put(b, to));
    return r;
  }

  /** The string position of a point in the page, or the nearest one after it. */
  offset(node, off) {
    if (node.nodeType === 3) {
      this.places ??= new Map(this.nodes.map((n, i) => [n, i]));
      const i = this.places.get(node);
      if (i != null) return this.starts[i] + off;
    }
    const r = document.createRange();
    r.setStart(node, off);
    let lo = 0, hi = this.nodes.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (r.comparePoint(this.nodes[mid], 0) < 0) lo = mid + 1; else hi = mid; }
    return lo < this.nodes.length ? this.starts[lo] : this.text.length;
  }
}

/** Finds a remembered quote again, preferring the place whose surroundings match best. */
export function locate(text, { quote, before = '', after = '' }) {
  let best = -1, score = -1;
  for (let i = text.indexOf(quote), n = 0; i >= 0 && n < 500; i = text.indexOf(quote, i + 1), n++) {
    let s = 0;
    while (s < before.length && text[i - 1 - s] === before[before.length - 1 - s]) s++;
    let e = 0;
    while (e < after.length && text[i + quote.length + e] === after[e]) e++;
    if (s + e > score) { score = s + e; best = i; }
  }
  return best < 0 ? null : { from: best, to: best + quote.length };
}

/** Paints ranges with the CSS Custom Highlight API, which never touches the document's own nodes. */
export function paint(name, ranges) {
  if (!globalThis.CSS?.highlights) return;
  const list = ranges.filter(Boolean);
  if (list.length) CSS.highlights.set(name, new Highlight(...list));
  else CSS.highlights.delete(name);
}
