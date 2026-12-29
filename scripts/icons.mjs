// Builds every app icon in `public/` from `design/icon.svg`.
// Variants: rounded SVG favicon, favicon.ico, full-bleed PNGs (Apple, PWA) and maskable PNGs
// (art shrunk to 80% so Android's circle or squircle mask never clips it).
import { readFileSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const source = readFileSync(new URL('../design/icon.svg', import.meta.url), 'utf8')
  .replace(/<!--[\s\S]*?-->\s*/g, '');
const out = (name) => new URL(`../public/${name}`, import.meta.url);

if (!source.includes('<rect id="bg"') || !source.includes('<g id="art">')) {
  throw new Error('design/icon.svg must contain <rect id="bg"> and <g id="art">');
}

const rounded = source.replace('<rect id="bg"', '<rect id="bg" rx="96"');
const maskable = source.replace(
  '<g id="art">',
  '<g id="art" transform="translate(256 256) scale(.8) translate(-256 -256)">',
);

const png = (svg, size) =>
  new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng();

// An ICO file can hold PNG images directly: a 6-byte header, a 16-byte entry per image, then the data.
function ico(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = 6 + 16 * images.length;
  const entries = images.map(({ size, data }) => {
    const e = Buffer.alloc(16);
    e.writeUInt8(size % 256, 0);
    e.writeUInt8(size % 256, 1);
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(data.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += data.length;
    return e;
  });
  return Buffer.concat([header, ...entries, ...images.map((i) => i.data)]);
}

writeFileSync(out('icon.svg'), rounded);
writeFileSync(out('favicon.ico'), ico([16, 32, 48].map((size) => ({ size, data: png(rounded, size) }))));
writeFileSync(out('apple-touch-icon.png'), png(source, 180));
for (const size of [192, 512]) {
  writeFileSync(out(`icon-${size}.png`), png(source, size));
  writeFileSync(out(`icon-maskable-${size}.png`), png(maskable, size));
}
console.log('Icons written to public/');
