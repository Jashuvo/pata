// Formulas for Finder's preview, loaded only when a file has one. MathML needs no fonts or styles of its own.
import katex from '../vendor/katex.js';
globalThis.pataMaths = (tex, options) => katex.renderToString(tex, options);
