// Draws mac/icon.svg at every size a Mac icon needs and packs them into mac/Pata.icns.
import { Resvg } from '@resvg/resvg-js';
import { readFileSync, writeFileSync } from 'node:fs';
const svg = readFileSync('mac/icon.svg', 'utf8');
const png = size => Buffer.from(new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng());
const parts = [['ic11', 32], ['ic12', 64], ['ic07', 128], ['ic13', 256], ['ic08', 256], ['ic14', 512], ['ic09', 512], ['ic10', 1024]].map(([type, size]) => {
  const data = png(size), head = Buffer.alloc(8);
  head.write(type, 0, 'latin1'); head.writeUInt32BE(data.length + 8, 4);
  return Buffer.concat([head, data]);
});
const body = Buffer.concat(parts), head = Buffer.alloc(8);
head.write('icns', 0, 'latin1'); head.writeUInt32BE(body.length + 8, 4);
writeFileSync('mac/Pata.icns', Buffer.concat([head, body]));
writeFileSync(process.argv[2] ?? '/dev/null', png(512));
