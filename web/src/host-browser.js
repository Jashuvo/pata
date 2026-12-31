// The page opened in a browser: files come from a picker or a drop, read-only, for this visit. Also used by the tests.
import { normalize, READABLE, IMAGE, MARKDOWN, isInside } from './path.js';
import { h } from './ui.js';

export function browserHost() {
  const files = new Map(); // made-up path -> File
  const urls = new Map();
  const add = list => list.flatMap(([path, file]) => {
    const p = normalize('/' + path);
    if (!READABLE.test(p) && !IMAGE.test(p)) return [];
    files.set(p, file);
    return READABLE.test(p) ? [p] : [];
  });
  const get = p => { const f = files.get(p); if (!f) throw new Error('ENOENT'); return f; };
  const pick = folder => new Promise(done => {
    const input = h('input', { type: 'file', multiple: true });
    if (folder) input.webkitdirectory = true;
    else input.accept = '.md,.markdown,.mdown,.mkd,.mdx,.txt,text/markdown,text/plain';
    input.addEventListener('cancel', () => done([]));
    input.addEventListener('change', () => done([...input.files].map(f => [f.webkitRelativePath || 'Opened files/' + f.name, f])));
    input.click();
  });
  const keep = key => { try { return localStorage.getItem(key); } catch { return null; } };
  return {
    kind: 'browser', home: '', canWrite: false, canWatch: false, canReveal: false, canGit: false, canPrint: true, canSave: false, canDefault: false,
    async boot() { return { prefs: keep('pata:prefs'), index: keep('pata:index'), open: [], home: '', version: '' }; },
    async openFiles() { return add(await pick(false)); },
    async openFolder() { const got = add(await pick(true)); return got.length ? '/' + got[0].split('/')[1] : null; },
    async read(p) { const f = get(p); return { text: await f.text(), size: f.size, mtime: f.lastModified }; },
    async stat(p) {
      if (files.has(p)) return { size: files.get(p).size, mtime: files.get(p).lastModified, folder: false };
      if ([...files.keys()].some(k => isInside(p, k))) return { size: 0, mtime: 0, folder: true };
      throw new Error('ENOENT');
    },
    async exists(p) { return this.stat(p).then(() => true, () => false); },
    async scan(root) { return { files: [...files.keys()].filter(p => isInside(root, p) && MARKDOWN.test(p)), full: false }; },
    imageURL(p) { if (!files.has(p)) return null; if (!urls.has(p)) urls.set(p, URL.createObjectURL(files.get(p))); return urls.get(p); },
    copy: text => navigator.clipboard.writeText(text),
    async print() { print(); },
    async takeDrop(transfer) {
      const entries = [...transfer.items].map(i => i.webkitGetAsEntry?.()).filter(Boolean);
      const out = [], folders = [];
      const walk = async (entry, at, depth) => {
        if (entry.isFile) out.push([at + entry.name, await new Promise((ok, no) => entry.file(ok, no))]);
        else if (depth < 12 && !['node_modules', '.git'].includes(entry.name) && out.length < 5000) {
          const reader = entry.createReader();
          for (let batch; (batch = await new Promise((ok, no) => reader.readEntries(ok, no))).length;) for (const e of batch) await walk(e, at + entry.name + '/', depth + 1);
        }
      };
      for (const e of entries) { if (e.isDirectory) folders.push('/' + e.name); await walk(e, e.isDirectory ? '' : 'Opened files/', 0); }
      return { files: add(out), folders };
    },
    store: {
      async get(path) { return keep('pata:' + path); },
      async put(path, json) { try { localStorage.setItem('pata:' + path, json); } catch { /* full or off */ } },
      async drop(path) { try { localStorage.removeItem('pata:' + path); } catch { /* off */ } },
    },
  };
}
