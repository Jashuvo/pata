// The folders in the sidebar: which Markdown files they hold, what the files say, and which files link to which.
import { MARKDOWN, basename, dirname, relative, resolve, splitTarget, isInside } from './path.js';
import { linksIn } from './markdown.js';

const LIMIT = { bytes: 60_000_000, one: 2_000_000 };
const IDLE = 90_000; // texts read for a search are let go after this long

export class Library extends EventTarget {
  constructor(host) { super(); this.host = host; this.roots = new Map(); this.texts = new Map(); }

  async add(root) {
    if (!this.roots.has(root)) this.roots.set(root, { files: [], state: 'reading' });
    this.changed();
    await this.scan(root);
  }
  remove(root) { this.roots.delete(root); this.changed(); }
  changed() { this.dispatchEvent(new Event('change')); }

  async scan(root) {
    const entry = this.roots.get(root);
    if (!entry || entry.busy) return;
    entry.busy = true;
    let found = [], full = false, failed = false;
    try { ({ files: found, full } = await this.host.scan(root)); } catch { failed = true; }
    entry.busy = false;
    if (!this.roots.has(root)) return;
    const files = found.sort(order(root));
    const same = files.length === entry.files.length && files.every((f, i) => f === entry.files[i]);
    const state = failed ? 'missing' : full ? 'full' : 'ready';
    if (same && entry.state === state) return;
    Object.assign(entry, { files, state });
    this.changed();
  }
  rescan() { return Promise.all([...this.roots.keys()].map(r => this.scan(r))); }
  /** Takes in one file that appeared, went or changed, without reading the whole folder again. */
  touch(path, exists) {
    this.texts.delete(path);
    let moved = false;
    for (const [root, entry] of this.roots) {
      if (!isInside(root, path) || !MARKDOWN.test(path)) continue;
      const has = entry.files.includes(path);
      if (exists === has) continue;
      entry.files = exists ? [...entry.files, path].sort(order(root)) : entry.files.filter(f => f !== path);
      moved = true;
    }
    if (moved) this.changed();
  }

  get files() { return [...new Set([...this.roots.values()].flatMap(r => r.files))]; }
  rootOf(path) { return [...this.roots.keys()].filter(r => isInside(r, path)).sort((a, b) => b.length - a.length)[0] ?? null; }

  /** The folder as a nested tree holding only what leads to a Markdown file. */
  tree(root) {
    const top = { name: basename(root) || '/', path: root, folders: new Map(), files: [] };
    for (const path of this.roots.get(root)?.files ?? []) {
      let at = top, dir = root;
      const parts = relative(root, path).split('/');
      const name = parts.pop();
      for (const p of parts) {
        dir += '/' + p;
        if (!at.folders.has(p)) at.folders.set(p, { name: p, path: dir, folders: new Map(), files: [] });
        at = at.folders.get(p);
      }
      at.files.push({ name, path });
    }
    return top;
  }

  /** Reads every file's text once. The texts are dropped again when nobody has searched for a while. */
  async load(signal) {
    clearTimeout(this.idle);
    this.idle = setTimeout(() => this.texts.clear(), IDLE);
    let total = 0;
    await pool(this.files, 8, async path => {
      if (signal?.aborted || total > LIMIT.bytes) return;
      try {
        if (this.texts.has(path)) return;
        const s = await this.host.stat(path);
        if (s.size > LIMIT.one) return;
        total += s.size;
        this.texts.set(path, { text: (await this.host.read(path)).text });
      } catch { this.texts.delete(path); }
    });
  }

  async search(words, signal) {
    await this.load(signal);
    const terms = words.toLowerCase().split(/\s+/).filter(Boolean);
    const phrase = words.trim().toLowerCase();
    const out = [];
    if (!terms.length) return out;
    for (const path of this.files) {
      if (signal?.aborted) return [];
      const text = this.texts.get(path)?.text;
      if (text == null) continue;
      const low = text.toLowerCase();
      if (!terms.every(t => low.includes(t))) continue;
      const hits = [];
      let score = low.includes(phrase) ? 10 : 0;
      text.split('\n').forEach((line, n) => {
        const l = line.toLowerCase();
        const exact = l.includes(phrase);
        if (!exact && !terms.some(t => l.includes(t))) return;
        const heading = /^#{1,6}\s/.test(line);
        score += (exact ? 3 : 1) * (heading ? 3 : 1);
        hits.push({ line: n, text: line, rank: (exact ? 4 : 0) + terms.filter(t => l.includes(t)).length + (heading ? 1 : 0) });
      });
      if (basename(path).toLowerCase().includes(phrase)) score += 20;
      const best = hits.sort((a, b) => b.rank - a.rank || a.line - b.line).slice(0, 4).sort((a, b) => a.line - b.line);
      out.push({ path, score: Math.min(score, 200), count: hits.length, hits: best });
    }
    return out.sort((a, b) => b.score - a.score).slice(0, 80);
  }

  /** Where a [[wiki link]] leads: the same folder first, then the nearest file of that name. */
  findPage(from, target) {
    const name = target.replace(/^\/+/, '');
    const wants = MARKDOWN.test(name) ? [name] : [name + '.md', name + '.markdown', name + '.mdx'];
    for (const w of wants) {
      const beside = resolve(from, w);
      if (this.files.includes(beside)) return beside;
      const low = '/' + w.toLowerCase();
      const others = this.files.filter(f => f.toLowerCase().endsWith(low)).sort((a, b) => a.length - b.length);
      if (others.length) return others[0];
    }
    return null;
  }

  leadsTo(from, link) {
    if (link.startsWith('[[')) return this.findPage(from, link.slice(2).split('#')[0]);
    if (/^[a-z][\w+.-]*:/i.test(link) || link.startsWith('#')) return null;
    return resolve(from, splitTarget(link).path);
  }

  /** Files that link to this one. */
  async linkedFrom(path, signal) {
    await this.load(signal);
    const out = [], stem = basename(path).replace(/\.\w+$/, '').toLowerCase();
    for (const other of this.files) {
      if (signal?.aborted) return [];
      const t = this.texts.get(other);
      if (other === path || !t) continue;
      const low = t.text.toLowerCase();
      if (!low.includes(stem) && !low.includes(encodeURI(stem).toLowerCase())) continue; // cannot name this file
      t.links ??= linksIn(t.text, basename(other));
      if (t.links.some(l => this.leadsTo(other, l) === path)) out.push(other);
    }
    return out;
  }
}

const order = root => (a, b) => {
  const da = relative(root, dirname(a)), db = relative(root, dirname(b));
  if (da !== db) return da < db ? -1 : 1;
  const top = f => (/^readme\./i.test(basename(f)) ? 0 : 1);
  return top(a) - top(b) || basename(a).localeCompare(basename(b), 'en', { numeric: true });
};

export async function pool(items, size, work) {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(size, queue.length) }, async () => { while (queue.length) await work(queue.shift()); }));
}
