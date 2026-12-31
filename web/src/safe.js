// The gate between a file's HTML and the page. Everything a document draws passes through clean().
// What it lets through is close to GitHub's list: no scripts, styles, forms, frames, media or SVG.
import DOMPurify from '../vendor/purify.js';

const TAGS = `a abbr b bdo blockquote br caption center cite code dd del details dfn div dl dt em figcaption figure h1 h2 h3 h4 h5 h6 hr i img ins kbd li
  mark ol p picture pre q rp rt ruby s samp section small source span strike strong sub summary sup table tbody td tfoot th thead time tr tt u ul var wbr`.split(/\s+/);
const ATTRS = `align alt class colspan datetime dir height href id lang media name open reversed rowspan start title type valign value width
  data-l data-lang data-info data-on data-wiki data-src data-srcset`.split(/\s+/);
const CLASSES = new Set(`w-1 w-2 w-3 math block mermaid code task has-task callout note tip important warning caution example quote callout-title wiki import
  footnotes footnote-item footnote-ref footnote-backref`.split(/\s+/));
/** Every id from a file gets this in front, so it can never be mistaken for one of the app's own. */
export const ID = 'd-';

const purify = DOMPurify;
purify.addHook('beforeSanitizeAttributes', node => {
  // Pictures are fetched by the app after a check, never by the browser straight from the file.
  if (node.nodeName !== 'IMG' && node.nodeName !== 'SOURCE') return;
  for (const name of ['src', 'srcset']) {
    const v = node.getAttribute(name);
    node.removeAttribute(name);
    node.removeAttribute('data-' + name);
    if (v) node.setAttribute('data-' + name, v);
  }
});
purify.addHook('uponSanitizeAttribute', (node, data) => {
  if (data.attrName === 'class') {
    data.attrValue = data.attrValue.split(/\s+/).filter(c => CLASSES.has(c)).join(' ');
    if (!data.attrValue) data.keepAttr = false;
  } else if (data.attrName === 'id' || data.attrName === 'name') {
    data.attrValue = ID + data.attrValue;
  } else if (data.attrName.startsWith('data-') && !ATTRS.includes(data.attrName)) data.keepAttr = false;
});

const OPTIONS = {
  ALLOWED_TAGS: TAGS, ALLOWED_ATTR: ATTRS, ALLOW_ARIA_ATTR: false, ALLOW_DATA_ATTR: true, ALLOW_UNKNOWN_PROTOCOLS: false,
  ALLOWED_URI_REGEXP: /^(?:https?:|mailto:|tel:|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i,
  FORBID_CONTENTS: ['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'template', 'noscript', 'noembed', 'noframes', 'textarea', 'select', 'video', 'audio', 'title', 'xmp', 'plaintext'],
  RETURN_DOM_FRAGMENT: true,
};

/** @returns {DocumentFragment} nodes with nothing in them that can run, load or submit */
export function clean(html) {
  if (!purify.isSupported) { // never fall back to raw HTML
    const f = document.createDocumentFragment();
    f.append(new DOMParser().parseFromString(html, 'text/html').body.textContent);
    return f;
  }
  return purify.sanitize(html, OPTIONS);
}
