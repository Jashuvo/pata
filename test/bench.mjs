// Runs the real app code in Node: jsdom for the page, and a stand-in for the Mac side that works on a real folder.
// jsdom draws nothing, so these tests check what the app does, not how it looks.
import { JSDOM } from 'jsdom';
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, statSync, readdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';

const ROOT = new URL('../web/', import.meta.url);
export const painted = new Map();
export const calls = [];
export const wait = ms => new Promise(r => setTimeout(r, ms));
export async function until(test, what = 'something', ms = 4000) { const end = Date.now() + ms; for (;;) { const v = await test(); if (v) return v; if (Date.now() > end) throw new Error('Waited too long for ' + what); await wait(10); } }

export function page() {
  const dom = new JSDOM(readFileSync(new URL('index.html', ROOT), 'utf8').replace(/<script[\s\S]*?<\/script>/, ''), { url: pathToFileURL(new URL('index.html', ROOT).pathname).href, pretendToBeVisual: true });
  const w = dom.window;
  for (const k of ['window', 'document', 'DOMParser', 'Node', 'NodeFilter', 'HTMLElement', 'Element', 'Event', 'EventTarget', 'CustomEvent', 'KeyboardEvent', 'MouseEvent', 'FileReader', 'getSelection', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'XMLSerializer', 'DocumentFragment', 'HTMLTemplateElement', 'NamedNodeMap', 'Text', 'Comment', 'File'])
    Object.defineProperty(globalThis, k, { value: k === 'window' ? w : typeof w[k] === 'function' && !/^[A-Z]/.test(k) ? w[k].bind(w) : w[k], configurable: true, writable: true });
  Object.defineProperty(globalThis, 'navigator', { value: { platform: 'MacIntel', clipboard: { writeText: async t => calls.push(['clipboard', t]) } }, configurable: true });
  globalThis.addEventListener = w.addEventListener.bind(w);
  globalThis.removeEventListener = w.removeEventListener.bind(w);
  globalThis.innerWidth = 1280; globalThis.innerHeight = 800;
  globalThis.matchMedia = q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
  globalThis.Highlight = class { constructor(...r) { this.ranges = r; } };
  globalThis.CSS = { escape: s => String(s).replace(/[^\p{L}\p{N}_-]/gu, c => '\\' + c), highlights: { set: (k, v) => painted.set(k, v.ranges.map(String)), delete: k => painted.delete(k) } };
  const box = { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 };
  w.Range.prototype.getBoundingClientRect = () => ({ ...box });
  w.Element.prototype.scrollTo = function (o) { this.scrollTop = o.top ?? 0; };
  w.Element.prototype.scrollIntoView = function () { calls.push(['scrollIntoView', this]); };
  globalThis.PATA_TEST = true;
  return dom;
}

export function folder(files) {
  const dir = mkdtempSync(join(tmpdir(), 'pata-'));
  for (const [name, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, name)), { recursive: true }); writeFileSync(join(dir, name), text); }
  return dir;
}

/** Does what mac/main.m does, in Node. mac/ has its own tests for the real thing. */
export function standIn({ open = [], store = new Map(), versions = {} } = {}) {
  const err = e => { throw new Error(`${e.code ?? 'EIO'}: ${e.message}`); };
  const stat = p => { try { const s = statSync(p); return { size: s.size, mtime: s.mtimeMs, folder: s.isDirectory() }; } catch (e) { return err(e); } };
  const host = {
    kind: 'mac', home: '', canWrite: true, canWatch: true, canReveal: true, canGit: true, canPrint: true, canSave: true, canDefault: true,
    boot: async () => ({ prefs: store.get('prefs') ?? null, index: store.get('index') ?? null, open, home: '/Users/test', version: '1' }),
    openFiles: async () => host.next ?? [], openFolder: async () => host.next ?? null,
    read: async p => { calls.push(['read', p]); try { return { text: readFileSync(p, 'utf8'), ...stat(p) }; } catch (e) { return err(e); } },
    stat: async p => stat(p), exists: async p => { try { stat(p); return true; } catch { return false; } },
    scan: async root => { const files = []; const walk = d => { for (const e of readdirSync(d, { withFileTypes: true })) { if (['.git', 'node_modules'].includes(e.name)) continue; const p = join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.mdx?$/.test(p)) files.push(p); } }; try { walk(root); } catch (e) { err(e); } return { files, full: false }; },
    tick: async (p, line, on, expected) => { const l = readFileSync(p, 'utf8').split('\n'); if (l[line].replace(/\r$/, '') !== expected) throw new Error('ESTALE'); l[line] = l[line].replace(/\[[ xX]\]/, on ? '[x]' : '[ ]'); writeFileSync(p, l.join('\n')); return { text: l.join('\n'), ...stat(p) }; },
    watch: async (files, roots) => { calls.push(['watch', files, roots]); }, imageURL: p => 'pata://image' + p.split('/').map(encodeURIComponent).join('/'), webImageURL: u => 'pata://web/' + encodeURIComponent(u),
    copy: async t => { calls.push(['clipboard', t]); }, save: async (n, t) => { calls.push(['save', n, t]); return '/Users/test/Desktop/' + n; }, print: async () => {}, reveal: async p => { calls.push(['reveal', p]); },
    editors: async () => [{ name: 'Zed', id: 'dev.zed.Zed' }], edit: async (e, p, l) => { calls.push(['edit', e, p, l]); }, commits: async () => Object.keys(versions).map((id, i) => ({ id, at: Date.now() - i * 1e6, subject: 'commit ' + i })), versionAt: async (p, id) => versions[id],
    ready: async () => {}, close: async () => {}, recentMarkdown: async () => [], findByName: async () => [], isDefault: async () => false, makeDefault: async () => { calls.push(['makeDefault']); }, frame: async () => {}, drag: async () => {}, zoom: async () => {},
    store: { get: async k => store.get(k) ?? null, put: async (k, v) => { store.set(k, v); }, drop: async k => { store.delete(k); } }, kept: store,
  };
  return host;
}

const tests = [];
export const test = (name, fn) => tests.push([name, fn]);
export function eq(a, b, note = '') { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error(`${note}\n   got  ${x?.slice(0, 700)}\n   want ${y?.slice(0, 700)}`); }
export function ok(v, note) { if (!v) throw new Error(note); }
export async function go(only = process.argv[2]) {
  let bad = 0;
  const some = tests.filter(([n]) => !only || (only[0] === '!' ? !n.includes(only.slice(1)) : n.includes(only)));
  for (const [name, fn] of some) { try { await fn(); console.log('ok   ' + name); } catch (e) { bad++; console.log('FAIL ' + name + '\n   ' + (e.stack ?? e).split('\n').slice(0, 7).join('\n   ')); } }
  console.log(bad ? `${bad} of ${some.length} failed` : `all ${some.length} passed`);
  process.exit(bad ? 1 : 0);
}
export { rmSync };
