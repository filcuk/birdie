// Rough logo drafts for icon-preview.html, to compare directions. Not used by the app or by
// `npm run icons`. Delete this file and its section in the preview once one is chosen.
const TILE = { bg: '#2c6e7f', shade: '#235a68', main: '#f0c05a', line: '#eaf4f0', dark: '#173d47' };
const LIGHT = { main: '#e8b04a', line: '#2c6e7f', dark: '#173d47' };
const DARK = { main: '#f0c05a', line: '#eaf4f0', dark: '#173d47' };

const svg = (body, box = '0 0 512 512') =>
  'data:image/svg+xml,' +
  encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="${box}">${body}</svg>`);

// The stem as in icon.svg: a wave that swells in the middle of the vane and settles into the quill.
function wave(end) {
  let d = '';
  for (let y = -205; y <= end; y += 3) {
    const x = 15 * Math.exp(-(((y + 45) / 95) ** 2)) * Math.sin((2 * Math.PI * (y + 177)) / 56);
    d += `${d ? 'L' : 'M'}${x.toFixed(1)},${y}`;
  }
  return `${d}L0,${end}`;
}

const VANE = 'M0,-228 C40,-200 66,-150 66,-80 C66,10 40,90 0,148 C-30,100 -50,20 -52,-60 C-54,-140 -30,-200 0,-228Z';
const SPLITS = 'M26,-104 L74,-142 L74,-120Z M32,-34 L80,-72 L80,-50Z M-24,-80 L-64,-112 L-64,-92Z';

// `cut` is what is taken out of the vane, `over` what is drawn on top; both along the feather.
const feather = (place, p, cut, over) => `
  <mask id="cut" maskUnits="userSpaceOnUse" x="-300" y="-300" width="600" height="600">
    <rect x="-300" y="-300" width="600" height="600" fill="#fff"/>${cut}
  </mask>
  <g transform="${place} rotate(45)"><g mask="url(#cut)"><path d="${VANE}" fill="${p.main}"/></g>${over}</g>`;

const stem = (d, width, colour) =>
  `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;

const plain = (p, place = 'translate(258 254) scale(1.12)') =>
  feather(place, p, stem(wave(235), 26, '#000') + `<path d="${SPLITS}"/>`, stem(wave(235), 11, p.line));

// 1. The quill ends in a jack plug: collar, sleeve, ring and tip.
const patch = (p, place = 'translate(271 241) scale(1.12)') =>
  feather(place, p, stem(wave(165), 28, '#000'), `
    ${stem(wave(165), 12, p.line)}
    <rect x="-21" y="158" width="42" height="46" rx="8" fill="${p.line}"/>
    <rect x="-12" y="209" width="24" height="24" fill="${p.main}"/>
    <path d="M-12,238 H12 V246 L7,252 L11,260 L0,274 L-11,260 L-7,252 L-12,246Z" fill="${p.main}"/>`);

// 2. A cassette from the front, with ears; the reels are the eyes and the thick foot the mouth, with two teeth.
// The foot is as dark as the window and the teeth pale in every scheme, with a dark lip
// above them, so they never fade into the shell.
const cat = (p) => {
  const eye = (x) => `<circle cx="${x}" cy="262" r="41" fill="${p.main}"/>
    <ellipse cx="${x}" cy="262" rx="10" ry="30" fill="${p.dark}"/>`;
  return `
    <path d="M84,230 V112 Q84,88 104,102 L198,172 H314 L408,102 Q428,88 428,112 V230Z" fill="${p.line}"/>
    <rect x="60" y="166" width="392" height="252" rx="30" fill="${p.line}"/>
    <rect x="98" y="206" width="316" height="112" rx="56" fill="${p.dark}"/>
    ${eye(162)}${eye(350)}
    <path d="M146,418 L166,344 H346 L366,418Z" fill="${p.dark}"/>
    <path d="M194,358 H232 L213,398Z M280,358 H318 L299,398Z" fill="#eaf4f0"/>`;
};

// 3. A key as in the interface, let into the tile, with the print on it lit.
const key = (art) => `
  <defs>
    <linearGradient id="face" x2="0" y2="1"><stop stop-color="#37829a"/><stop offset="1" stop-color="#2f7588"/></linearGradient>
    <radialGradient id="glow"><stop stop-color="#ffd884" stop-opacity=".5"/><stop offset="1" stop-color="#ffd884" stop-opacity="0"/></radialGradient>
  </defs>
  <rect x="72" y="92" width="368" height="362" rx="62" fill="#000" opacity=".16"/>
  <rect x="72" y="82" width="368" height="362" rx="62" fill="#153c47"/>
  <rect x="72" y="64" width="368" height="362" rx="62" fill="#5fa5b8"/>
  <rect x="72" y="69" width="368" height="357" rx="60" fill="url(#face)"/>
  <circle cx="262" cy="240" r="172" fill="url(#glow)"/>${art}`;

// 4. The stem is a fader's track, with its cap across the vane.
const fader = (p) =>
  feather('translate(258 254) scale(1.12)', p,
    stem('M0,-170 V235', 28, '#000') + '<rect x="-66" y="-66" width="132" height="72" rx="20"/>', `
    ${stem('M0,-170 V235', 11, p.line)}
    <rect x="-55" y="-55" width="110" height="50" rx="11" fill="${p.line}"/>
    <rect x="-42" y="-34" width="84" height="8" rx="4" fill="${p.main}"/>`);

const PLAIN_BOX = '46 50 414 414';
const PATCH_BOX = '46 46 420 420';
const tile = (art, bg = TILE.bg) => `<rect width="512" height="512" fill="${bg}"/>${art}`;
// Shrunk to 80% for Android's masks, as in `scripts/icons.mjs`.
const small = (art) => `<g transform="translate(256 256) scale(.8) translate(-256 -256)">${art}</g>`;

const onKey = 'scale(.76)';
const drafts = [
  { name: 'Current', note: 'For comparison.', bg: TILE.bg, art: plain(TILE), bare: plain, box: PLAIN_BOX },
  { name: '1. Patch lead', note: 'The quill ends in a jack plug, like the Follow cables. No splits in the vane.', bg: TILE.bg, art: patch(TILE), bare: patch, box: PATCH_BOX },
  { name: '2. Cassette cat', note: 'Reels for eyes, the thick foot for a mouth, with two teeth.', bg: TILE.bg, art: cat(TILE), bare: cat, box: '46 46 420 420' },
  { name: '3. Lit key', note: 'The current feather on a key. Favicon and title stay the plain feather.', bg: TILE.shade, art: key(plain(TILE, `translate(257 244) ${onKey}`)), bare: plain, box: PLAIN_BOX },
  { name: '1 + 3. Patch lead on a lit key', note: 'The key on install icons only; favicon and title are draft 1.', bg: TILE.shade, art: key(patch(TILE, `translate(267 234) ${onKey}`)), bare: patch, box: PATCH_BOX },
  { name: '4. Fader', note: 'The stem is the track, with a cap across the vane.', bg: TILE.bg, art: fader(TILE), bare: fader, box: PLAIN_BOX },
];

const holder = document.getElementById('drafts');
for (const d of drafts) {
  const full = svg(tile(d.art, d.bg));
  const masked = svg(tile(small(d.art), d.bg));
  const shaped = (src, size, shape) => {
    const img = icon(src, size);
    img.className = shape;
    return img;
  };
  const section = document.createElement('section');
  const heading = document.createElement('h2');
  heading.textContent = d.name;
  const note = document.createElement('p');
  note.textContent = d.note;
  const tiles = document.createElement('div');
  tiles.className = 'row';
  tiles.append(
    fig(shaped(full, 192, 'ios'), '192'),
    fig(shaped(full, 60, 'ios'), 'iOS 60'),
    fig(shaped(masked, 72, 'circle'), 'Android circle'),
    fig(shaped(masked, 72, 'squircle'), 'Android squircle'),
  );
  const schemes = document.createElement('div');
  schemes.className = 'row schemes';
  section.append(heading, note, tiles, schemes);
  for (const [scheme, palette] of [['light', LIGHT], ['dark', DARK]]) {
    const src = svg(d.bare(palette), d.box);
    const box = document.createElement('div');
    box.className = `scheme ${scheme} row`;
    const tab = document.createElement('div');
    tab.className = 'tab';
    tab.append(icon(src, 16), 'Birdie');
    const title = document.createElement('div');
    title.className = 'title';
    title.append(icon(src, 32), 'Birdie');
    const badge = document.createElement('div');
    badge.className = 'badge';
    badge.append(icon(src, 24), 'Birdie');
    box.append(
      fig(tab, `${scheme} tab`),
      fig(title, 'title now'),
      fig(badge, 'title as a badge'),
      fig(icon(src, 96), '96'),
      fig(pixels(src, 32, 3), '32 px ×3'),
      fig(pixels(src, 16, 4), '16 px ×4'),
    );
    schemes.append(box);
  }
  holder.append(section);
}
