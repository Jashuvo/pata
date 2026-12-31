// What Pata remembers, all of it on this Mac in ~/Library/Application Support/Pata:
//   prefs   your settings and open tabs
//   index   one short line per file you opened: when, how far, its title
//   a record per file: where you stopped, the text you last read, your highlights
const DEFAULTS = {
  edition: 2, look: 'auto', palette: 'glass', font: 'serif', size: 18, width: 36, wrap: false, numbers: false, webImages: false, ticksAllowed: false,
  rail: true, side: true, panel: 'outline', roots: [], shut: [], tabs: [], at: -1, editor: '', rate: 1, follow: false,
};
const LIGHT = ['name', 'title', 'opened', 'progress', 'readAt'];
let backend = null, values = { ...DEFAULTS }, index = {};
const listeners = new Set(), waiting = new Map(), queues = new Map();

const parse = s => { try { return JSON.parse(s) ?? {}; } catch { return {}; } };
export function openStore(store, saved) {
  backend = store;
  const kept = parse(saved.prefs);
  if (!kept.edition) delete kept.palette; // the second version has a new look: show it once, then keep what they pick
  values = { ...DEFAULTS, ...kept, edition: 2 };
  index = parse(saved.index);
}
/** Writes soon, so that a burst of changes makes one write. */
function later(key, value) {
  clearTimeout(waiting.get(key)?.timer);
  const run = () => { waiting.delete(key); return backend?.put(key, JSON.stringify(value())).catch(e => console.warn('Not saved:', key, e)); };
  waiting.set(key, { timer: setTimeout(run, 500), run });
}
/** Writes everything still waiting; the Mac app calls this before it quits. */
export const flush = async () => { await Promise.all([...waiting.values()].map(w => { clearTimeout(w.timer); return w.run(); })); await Promise.all(queues.values()); };

export const prefs = new Proxy({}, {
  get: (_, key) => values[key],
  set(_, key, value) {
    values[key] = value;
    later('prefs', () => values);
    for (const fn of listeners) fn(key, value);
    return true;
  },
});
export const onPref = fn => listeners.add(fn);

export async function record(path) { return parse(await backend.get(path).catch(() => null)); }

/** Merges changes into what is known about a file. Calls for one file run one after another. */
export function remember(path, changes) {
  const light = Object.fromEntries(Object.entries(changes).filter(([k]) => LIGHT.includes(k)));
  const heavy = Object.fromEntries(Object.entries(changes).filter(([k]) => !LIGHT.includes(k)));
  if (Object.keys(light).length) {
    index[path] = { ...index[path], ...light };
    const all = Object.entries(index);
    if (all.length > 300) for (const [p] of all.sort((a, b) => (a[1].opened ?? 0) - (b[1].opened ?? 0)).slice(0, all.length - 300)) delete index[p];
    later('index', () => index);
  }
  if (!Object.keys(heavy).length) return Promise.resolve();
  const next = (queues.get(path) ?? Promise.resolve()).then(async () => backend.put(path, JSON.stringify({ ...(await record(path)), ...heavy })))
    .catch(e => console.warn('Not saved:', path, e))
    .finally(() => queues.get(path) === next && queues.delete(path));
  queues.set(path, next);
  return next;
}
export const seenAt = path => index[path]?.readAt ?? 0;
export function forget(path) { delete index[path]; later('index', () => index); return backend.drop(path).catch(() => {}); }
/** Files you opened, latest first. */
export const recents = () => Object.entries(index).map(([path, r]) => ({ path, ...r })).filter(r => r.opened).sort((a, b) => b.opened - a.opened);
