// "What changed": compares two versions of a file block by block, then word by word inside a block.
import { diffArrays } from '../vendor/diff.js';

const seg = new Intl.Segmenter(undefined, { granularity: 'word' });
export const words = s => [...seg.segment(s)].map(x => x.segment);

/** @returns {{type:'added'|'changed'|'removed', at:number, count?:number, old?:object[]}[]} in reading order; `at` is a position in `now` */
export function compareBlocks(before, now) {
  const key = b => b.src.trim();
  const a = before.filter(b => key(b)), nowIndex = [];
  const b = now.filter((x, i) => key(x) && nowIndex.push(i));
  const parts = diffArrays(a.map(key), b.map(key), { maxEditLength: 4000 })
    ?? [{ removed: true, count: a.length }, { added: true, count: b.length }];
  const out = [];
  let i = 0, j = 0;
  const position = n => nowIndex[n] ?? now.length;
  for (let p = 0; p < parts.length; p++) {
    const part = parts[p];
    if (!part.added && !part.removed) { i += part.count; j += part.count; continue; }
    const next = parts[p + 1];
    const pair = next && (part.removed ? next.added : next.removed);
    const removed = part.removed ? part.count : pair ? next.count : 0;
    const added = part.added ? part.count : pair ? next.count : 0;
    if (pair) p++;
    out.push(...match(a.slice(i, i + removed), b.slice(j, j + added)).map(m => (
      m.now == null ? { type: 'removed', at: position(j + m.before), old: m.old }
        : { type: m.old ? 'changed' : 'added', at: position(j + m.now), old: m.old })));
    i += removed;
    j += added;
  }
  return out;
}

/** Pairs old blocks with the new block they turned into, keeping both in order. */
function match(old, now) {
  const out = [];
  let from = 0, gone = [];
  now.forEach((n, ni) => {
    let hit = -1;
    for (let k = from; k < Math.min(old.length, from + 12); k++) if (likeness(old[k], n) > 0.35) { hit = k; break; }
    if (hit < 0) { out.push({ now: ni }); return; }
    if (hit > from) out.push({ now: null, before: ni, old: old.slice(from, hit) });
    out.push({ now: ni, old: [old[hit]] });
    from = hit + 1;
  });
  gone = old.slice(from);
  if (gone.length) out.push({ now: null, before: now.length, old: gone });
  return out;
}

function likeness(a, b) {
  if (a.kind !== b.kind) return 0;
  const bag = s => new Set(words(s.src.slice(0, 6000)).filter(w => /[\p{L}\p{N}]/u.test(w)));
  const x = bag(a), y = bag(b);
  if (!x.size || !y.size) return x.size === y.size ? 1 : 0;
  let same = 0;
  for (const w of x) if (y.has(w)) same++;
  return (2 * same) / (x.size + y.size);
}

/** The parts of `now` that are not in `before`, as string positions, and the words that went. */
export function compareWords(before, now) {
  const a = words(before), b = words(now);
  const parts = a.length + b.length > 20_000 ? null : diffArrays(a, b, { maxEditLength: 1500 });
  if (!parts) return { added: [{ from: 0, to: now.length }], removed: [] };
  const added = [], removed = [];
  let pos = 0;
  for (const p of parts) {
    const text = p.value.join('');
    if (p.removed) { if (text.trim()) removed.push(text.trim()); continue; }
    if (p.added && text.trim()) {
      const last = added.at(-1);
      if (last && !now.slice(last.to, pos).trim()) last.to = pos + text.length;
      else added.push({ from: pos, to: pos + text.length });
    }
    pos += text.length;
  }
  return { added, removed };
}
