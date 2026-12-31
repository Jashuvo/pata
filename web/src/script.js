// Which script a piece of text is in, and whether a code box holds text to read or something to line up.
const SCRIPTS = [['bn', /[\u0980-\u09FF]/], ['ar', /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFEFC]/], ['he', /[\u0590-\u05FF]/], ['hi', /[\u0900-\u097F]/]];

/** The script a text is written in, when it is not Latin. `least` is the share of letters that decides it. */
export function scriptOf(text, least = 0.4) {
  const letters = text.slice(0, 400).match(/\p{L}/gu) ?? [];
  if (letters.length) for (const [lang, re] of SCRIPTS) if (letters.filter(c => re.test(c)).length > letters.length * least) return lang;
  return '';
}
/** A code box for text: no language, or one that says so. */
export const isText = lang => /^(|text|txt|plain|plaintext)$/.test(lang);
/** Text wraps. Drawings and columns made of characters do not. */
export const canWrap = text => !/[\u2500-\u259F]|\S {3,}\S/.test(text);
