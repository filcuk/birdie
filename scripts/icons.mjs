// Builds every app icon in `public/` from `design/icon.svg`.
// Install icons keep the tile (#bg): full-bleed PNGs (Apple, PWA) and maskable PNGs, with the art
// shrunk to 80% so Android's circle or squircle mask never clips it.
// The favicon and the in-app title go without it ("bare"), with the art scaled to fill the square.
// The SVG takes the #light colours only on a light background; the ICO, for browsers without
// SVG favicons, always does.
import { readFileSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const source = readFileSync(new URL('../design/icon.svg', import.meta.url), 'utf8')
  .replace(/<!--[\s\S]*?-->\s*/g, '');
const out = (name) => new URL(`../public/${name}`, import.meta.url);

for (const part of ['<rect id="bg"', '<g id="art">', '<style id="light">']) {
  if (!source.includes(part)) throw new Error(`design/icon.svg must contain ${part}`);
}

const SIZE = 512;
const png = (svg, size) =>
  new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng();
const moveArt = (svg, transform) => svg.replace('<g id="art">', `<g id="art" transform="${transform}">`);

// Bounds of everything drawn, from the rendered pixels (resvg's own boxes leave out masked shapes).
function bounds(svg) {
  const { width, pixels } = new Resvg(svg).render();
  let x0 = width, y0 = width, x1 = 0, y1 = 0;
  for (let i = 3; i < pixels.length; i += 4) {
    if (pixels[i] === 0) continue;
    const x = ((i - 3) / 4) % width, y = Math.floor((i - 3) / 4 / width);
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + 1); y1 = Math.max(y1, y + 1);
  }
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

const maskable = moveArt(source, `translate(${SIZE / 2} ${SIZE / 2}) scale(.8) translate(${-SIZE / 2} ${-SIZE / 2})`);

const untiled = source.replace(/<rect id="bg"[^>]*\/>\s*/, '').replace('<svg ', '<svg class="bare" ');
const box = bounds(untiled);
const fit = (SIZE * 0.96) / Math.max(box.width, box.height);
const bare = moveArt(
  untiled,
  `translate(${SIZE / 2} ${SIZE / 2}) scale(${fit.toFixed(4)}) translate(${-(box.x + box.width / 2)} ${-(box.y + box.height / 2)})`,
);
const favicon = bare.replace(
  /<style id="light">([\s\S]*?)<\/style>/,
  '<style id="light">@media (prefers-color-scheme: light) {$1}</style>',
);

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

writeFileSync(out('icon.svg'), favicon);
writeFileSync(out('favicon.ico'), ico([16, 32, 48].map((size) => ({ size, data: png(bare, size) }))));
writeFileSync(out('apple-touch-icon.png'), png(source, 180));
for (const size of [192, 512]) {
  writeFileSync(out(`icon-${size}.png`), png(source, size));
  writeFileSync(out(`icon-maskable-${size}.png`), png(maskable, size));
}
console.log('Icons written to public/');
