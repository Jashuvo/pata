// Reads the page aloud with the Mac's own voices, one sentence at a time, and shows where it is.
import { h, iconButton, $, toast } from './ui.js';
import { paint } from './textindex.js';
import { scriptOf } from './script.js';
import { prefs } from './store.js';

const sentences = new Intl.Segmenter(undefined, { granularity: 'sentence' });
export function split(text, from = 0) {
  const out = [];
  for (const { segment, index } of sentences.segment(text.slice(from))) {
    for (const m of segment.matchAll(/[^\n\t]+/g)) if (/[\p{L}\p{N}]/u.test(m[0])) out.push({ from: from + index + m.index, to: from + index + m.index + m[0].length, text: m[0].trim() });
  }
  return out;
}

export function speech(app) {
  const synth = globalThis.speechSynthesis;
  const el = $('#speaker');
  let list = [], at = 0, on = false, turn = 0;

  const voiceFor = lang => { const all = synth.getVoices(); return all.find(v => v.default && v.lang.startsWith(lang)) ?? all.find(v => v.lang.replace('_', '-').toLowerCase().startsWith(lang)) ?? null; };
  function say() {
    const mine = ++turn, voices = synth.getVoices();
    let s, lang, voice;
    for (; (s = list[at]); at++) {
      lang = scriptOf(s.text) || (document.documentElement.lang || 'en').slice(0, 2);
      voice = voiceFor(lang);
      if (voice || lang === 'en' || !voices.length) break; // else this Mac has no voice for the language: move on
    }
    if (!s || !on) { stop(); return; }
    const u = new SpeechSynthesisUtterance(s.text);
    u.lang = voice?.lang ?? lang;
    if (voice) u.voice = voice;
    u.rate = prefs.rate;
    u.onend = () => { if (mine === turn && on) { at++; say(); } };
    u.onerror = e => { if (mine === turn && !['interrupted', 'canceled'].includes(e.error)) stop(); };
    const r = app.doc?.index.range(s.from, s.to);
    paint('spoken', [r]);
    if (r) { app.doc.reveal(r.startContainer); const b = r.getBoundingClientRect(), v = app.stage.getBoundingClientRect(); if (b.top < v.top + 40 || b.bottom > v.bottom - 90) app.stage.scrollTop += b.top - v.top - v.height / 3; }
    synth.speak(u);
  }
  function start(from) {
    if (!synth || !app.doc) { toast('No voices are available here.'); return; }
    list = split(app.doc.index.text, from ?? app.doc.index.offset(app.place()?.el ?? app.doc.article, 0));
    at = 0;
    if (!list.length) return;
    synth.cancel();
    on = true;
    el.hidden = false;
    draw();
    say();
  }
  function stop() { on = false; turn++; synth?.cancel(); el.hidden = true; paint('spoken', []); }
  function hop(way) { at = Math.max(0, Math.min(list.length - 1, at + way)); turn++; synth.cancel(); on = true; draw(); say(); }
  function draw() {
    const rates = [0.8, 1, 1.2, 1.5, 1.8];
    el.replaceChildren(iconButton('back', 'Previous sentence', () => hop(-1)),
      iconButton(on ? 'pause' : 'play', on ? 'Pause' : 'Go on', () => { if (on) { on = false; turn++; synth.cancel(); } else { on = true; say(); } draw(); }),
      iconButton('forward', 'Next sentence', () => hop(1)),
      h('button.opt', { type: 'button', title: 'Speed', onclick: e => { prefs.rate = rates[(rates.indexOf(prefs.rate) + 1) % rates.length]; e.currentTarget.textContent = prefs.rate + '×'; } }, prefs.rate + '×'),
      iconButton('close', 'Stop reading', stop));
  }
  for (const t of ['show', 'home']) app.addEventListener(t, () => el.hidden || stop());
  return { start, stop, toggle: () => (el.hidden ? start() : stop()) };
}
