// POSIX paths as plain strings. Used for real files and for the browser's virtual ones.
export const MARKDOWN = /\.(md|markdown|mdown|mkdn?|mdwn|mdx|mdc|rmd|qmd)$/i;
export const READABLE = /\.(md|markdown|mdown|mkdn?|mdwn|mdx|mdc|rmd|qmd|txt|text|rst|org)$/i;
export const IMAGE = /\.(png|jpe?g|gif|webp|avif|svg|bmp|ico)$/i;

export const basename = p => p.slice(p.lastIndexOf('/') + 1);
export const dirname = p => p.slice(0, p.lastIndexOf('/')) || '/';

export function normalize(p) {
  const out = [];
  for (const part of p.split('/')) {
    if (part === '..') out.pop();
    else if (part && part !== '.') out.push(part);
  }
  return '/' + out.join('/');
}

/** Resolves a link target against the folder of the file that holds it. */
export function resolve(fromFile, target) {
  return normalize(target.startsWith('/') ? target : dirname(fromFile) + '/' + target);
}

/** Splits "a/b.md?x#frag" into a decoded path and fragment. */
export function splitTarget(raw) {
  const hash = raw.indexOf('#');
  const frag = hash < 0 ? '' : raw.slice(hash + 1);
  const path = (hash < 0 ? raw : raw.slice(0, hash)).replace(/\?.*$/, '');
  return { path: decode(path), frag: decode(frag) };
}
const decode = s => { try { return decodeURIComponent(s); } catch { return s; } };

export const isInside = (dir, p) => p === dir || p.startsWith(dir === '/' ? '/' : dir + '/');
export const relative = (dir, p) => (isInside(dir, p) ? p.slice(dir === '/' ? 1 : dir.length + 1) : p);
/** Shortens the home folder to ~ for display. */
export const tidy = (p, home) => (home && isInside(home, p) ? '~' + p.slice(home.length) : p);

/** The last two folders a file is in, which say more than the start of a long path. */
export const where = path => dirname(path).split('/').filter(Boolean).slice(-2).join(' / ');
