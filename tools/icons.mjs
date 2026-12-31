// Writes web/src/icons.js from the lucide-static package (ISC licence).
import { readFile, writeFile } from 'node:fs/promises';
const icons = {
  sidebar: 'panel-left', panel: 'panel-right', back: 'chevron-left', forward: 'chevron-right', down: 'chevron-down', up: 'chevron-up',
  close: 'x', search: 'search', file: 'file-text', folder: 'folder', open: 'folder-open', text: 'a-large-small', outline: 'list-tree',
  changes: 'git-compare', notes: 'highlighter', ask: 'message-circle-question-mark', more: 'ellipsis', copy: 'copy', check: 'check',
  play: 'play', pause: 'pause', stop: 'square', link: 'link', unlink: 'unlink', image: 'image-off', note: 'info', tip: 'lightbulb',
  important: 'message-square-warning', warning: 'triangle-alert', caution: 'octagon-alert', quote: 'quote', example: 'list',
  clock: 'clock', trash: 'trash-2', reveal: 'folder-search', edit: 'square-pen', wrap: 'wrap-text', sort: 'arrow-up-down',
  shield: 'shield-check', eye: 'eye', plus: 'plus', minus: 'minus', history: 'history', command: 'command', hash: 'hash', speak: 'volume-2',
  print: 'printer', fold: 'fold-vertical', unfold: 'unfold-vertical', wide: 'move-horizontal', code: 'code', save: 'download', refresh: 'refresh-cw', page: 'focus',
};
let out = '// Made by tools/icons.mjs from Lucide (ISC licence).\nexport default {\n';
for (const [name, file] of Object.entries(icons)) {
  const svg = await readFile(`node_modules/lucide-static/icons/${file}.svg`, 'utf8');
  out += `  ${name}: ${JSON.stringify(svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace('</svg>', '').replace(/\s+/g, ' ').trim())},\n`;
}
await writeFile('web/src/icons.js', out + '};\n');
