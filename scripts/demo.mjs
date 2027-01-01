// Records the short animation in `README.md` (`design/demo.avif`): plays the real app in a
// browser without a window, with the mouse moved by the script, and encodes what it drew.
// Run it again after the interface changes: `npm run demo`, or `npm run demo -- <file.avif>`
// to write somewhere else. Needs ffmpeg with SVT-AV1 on the PATH, and Chrome or Edge.
//
// `setup` runs off camera and `action` is recorded, in one go: a cut, or a step that swaps the whole
// screen, is hard to follow. Controls are found by their accessible names, so a renamed one stops
// the script instead of being skipped.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { build, preview } from 'vite';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = resolve(process.argv[2] ?? join(ROOT, 'design/demo.avif'));

/** The window; tall enough for the cassettes, the cards and the timeline of Windy wood at once. */
const VIEW = { width: 1120, height: 1120 };
/** Width of the animation, about that of a README on GitHub at double density. */
const WIDTH = 1120;
const FPS = 24;
/** Lower is better and bigger (0–63). */
const QUALITY = 30;
/** Seconds it fades in and out, to and from the colour of the page, so it does not jump as it starts again. */
const FADE = 0.7;

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/** The mouse, moved as a hand would. */
function hand(page) {
  let at = { x: VIEW.width * 0.6, y: VIEW.height * 0.35 };
  async function to(x, y, ms = 800) {
    const from = at;
    const start = performance.now();
    for (let t = 0; t < 1; ) {
      t = Math.min(1, (performance.now() - start) / ms);
      const eased = t * t * (3 - 2 * t);
      await page.mouse.move(from.x + (x - from.x) * eased, from.y + (y - from.y) * eased);
      await wait(12);
    }
    at = { x, y };
  }
  /** The middle of a control. */
  async function point(target) {
    const box = await target.boundingBox({ timeout: 5000 });
    if (!box) throw new Error(`Not on the page: ${target}`);
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    // Otherwise the press would land on something else, such as the playback panel.
    const clear = await target.evaluate((el, { x, y }) => el.contains(document.elementFromPoint(x, y)), at);
    if (!clear) throw new Error(`Covered or out of view; is the window (VIEW) tall enough? ${target}`);
    return at;
  }
  async function click(target, ms) {
    const { x, y } = await point(target);
    await to(x, y, ms);
    await page.mouse.down();
    await wait(120);
    await page.mouse.up();
  }
  return { to, click };
}

const cassette = (page, name) => page.getByRole('radiogroup', { name: 'Mix', exact: true }).getByRole('radio', { name });

/** Plays at three times the speed for a while, so there is something on the timeline. */
async function fill(page, ms) {
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const faster = page.getByRole('button', { name: 'Faster' });
  while (await faster.isEnabled()) await faster.click();
  await wait(ms);
  await page.getByRole('button', { name: /^Speed/ }).click();
  await wait(400);
}

const MINE = 'Windy night';

async function setup(page) {
  // An own mix, for its handwritten label. Any change to a ready-made one makes it Custom, and naming that saves it.
  await cassette(page, /^Windy wood/).click();
  const follow = page.getByRole('switch', { name: /: follow / }).first();
  await follow.click();
  await follow.click();
  await cassette(page, /^Custom/).click();
  await page.getByLabel('Name', { exact: true }).fill(MINE);
  await page.getByLabel('Description', { exact: true }).fill('Gusts in the trees and a few birds.');
  await page.getByRole('button', { name: 'Close' }).click();
  await fill(page, 24_000);
}

async function action(page, mouse) {
  const mine = cassette(page, new RegExp(`^${MINE}`));
  await wait(1500);
  // Cassettes: look along the shelf and come back, then read the back of the one playing.
  await mouse.click(cassette(page, /^Forest/), 1100);
  await wait(1500);
  await mouse.click(mine, 1100);
  await wait(1400);
  await mouse.click(mine, 300);
  await wait(1400);
  await mouse.click(page.getByRole('button', { name: 'Close' }));
  await wait(1400);
  // Another mix, last, as everything changes with it.
  await mouse.click(cassette(page, /^Pond/), 1200);
  await wait(1300);
  await mouse.click(cassette(page, /^Pond/), 500);
  await wait(3000);
}

/**
 * Runs in the page before the app: the same calls each time, no install hint, dialogs that fade
 * in and out (in the app they open at once, which is a jolt to watch), and a dot for the mouse,
 * which is not in the picture otherwise.
 */
function prepare() {
  let seed = 7;
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  localStorage.setItem('birdie.installhint', 'closed');
  addEventListener('DOMContentLoaded', () => {
    const style = document.createElement('style');
    style.textContent = `
      dialog, dialog::backdrop { opacity: 0; transition: opacity .5s, display .5s allow-discrete, overlay .5s allow-discrete; }
      dialog[open], dialog[open]::backdrop { opacity: 1; }
      @starting-style { dialog[open], dialog[open]::backdrop { opacity: 0; } }`;
    document.head.append(style);
    const dot = document.createElement('div');
    dot.popover = 'manual';
    dot.style.cssText =
      'position:fixed;inset:0 auto auto 0;margin:-11px;width:22px;height:22px;box-sizing:border-box;padding:0;' +
      'border:2px solid #fff;border-radius:50%;background:rgb(255 255 255/.35);box-shadow:0 0 5px rgb(0 0 0/.7);' +
      'pointer-events:none;transition:scale .1s,background .1s';
    document.body.append(dot);
    dot.showPopover();
    const press = (down) => {
      dot.style.scale = down ? '.7' : '1';
      dot.style.background = `rgb(255 255 255/${down ? 0.9 : 0.35})`;
    };
    addEventListener('pointermove', (e) => (dot.style.translate = `${e.clientX}px ${e.clientY}px`), true);
    addEventListener('pointerdown', () => press(true), true);
    addEventListener('pointerup', () => press(false), true);
    // A dialog opens over everything; the dot goes back on top.
    new MutationObserver((changes) => {
      if (!changes.some((c) => c.target.matches('dialog[open]'))) return;
      dot.hidePopover();
      dot.showPopover();
    }).observe(document.body, { subtree: true, attributeFilter: ['open'] });
  });
}

async function launch() {
  const options = { args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', '--hide-scrollbars'] };
  for (const channel of ['chrome', 'msedge']) {
    try {
      return await chromium.launch({ ...options, channel });
    } catch (e) {
      if (!/is not found|doesn't exist/i.test(e.message)) throw e;
    }
  }
  throw new Error('Needs Chrome or Edge installed.');
}

/** Records `action` as PNG files in `dir`; returns them with how long each is shown. */
async function record(page, dir, action) {
  const session = await page.context().newCDPSession(page);
  const shots = [];
  session.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    shots.push({ data, time: metadata.timestamp });
    session.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  await session.send('Page.startScreencast', { format: 'png' });
  await action();
  await session.send('Page.stopScreencast');
  await session.detach();
  return shots.map(({ data, time }, i) => {
    const file = `${String(i).padStart(5, '0')}.png`;
    writeFileSync(join(dir, file), Buffer.from(data, 'base64'));
    return { file, seconds: i + 1 < shots.length ? shots[i + 1].time - time : 1 / FPS };
  });
}

function encode(dir, frames, seconds) {
  const list = join(dir, 'frames.txt');
  writeFileSync(list, frames.map((f) => `file '${f.file}'\nduration ${Math.max(0.001, f.seconds).toFixed(4)}\n`).join(''));
  const fade = (way, start) => `fade=${way}:st=${start.toFixed(2)}:d=${FADE}:color=0x191919`;
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error', '-f', 'concat', '-i', list,
    '-vf', `fps=${FPS},${fade('in', 0)},${fade('out', seconds - FADE)},scale=${WIDTH}:-2:flags=lanczos:out_color_matrix=bt709:out_range=tv,format=yuv420p10le`,
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'iec61966-2-1',
    // Variance boost keeps the dark, flat parts clean; without it moving things leave faint streaks there.
    '-c:v', 'libsvtav1', '-preset', '6', '-crf', String(QUALITY),
    '-svtav1-params', 'scm=1:enable-variance-boost=1:variance-boost-strength=3',
    '-loop', '0', OUT,
  ], { stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, SVT_LOG: '1' } });
}

const dir = mkdtempSync(join(tmpdir(), 'birdie-demo-'));
let server, browser;
try {
  // A build of its own: it opens far quicker than from the dev server, and `dist/` is left alone.
  console.log('Building');
  const outDir = join(dir, 'app');
  await build({ root: ROOT, logLevel: 'error', build: { outDir, emptyOutDir: true } });
  server = await preview({ root: ROOT, logLevel: 'error', build: { outDir }, preview: { port: 5330, host: '127.0.0.1' } });
  browser = await launch();
  console.log('Preparing');
  const page = await browser.newPage({ viewport: VIEW, colorScheme: 'dark', reducedMotion: 'no-preference', serviceWorkers: 'block' });
  page.on('pageerror', (e) => console.error(`In the page: ${e.message}`));
  await page.addInitScript(prepare);
  await page.goto(server.resolvedUrls.local[0]);
  await page.evaluate(() => document.fonts.ready);
  await setup(page);

  console.log('Recording');
  const mouse = hand(page);
  await mouse.to(VIEW.width * 0.6, VIEW.height * 0.35, 0);
  const frames = await record(page, dir, () => action(page, mouse));
  await page.close();
  console.log('Encoding');
  const seconds = frames.reduce((sum, f) => sum + f.seconds, 0);
  encode(dir, frames, seconds);
  console.log(`${OUT}: ${seconds.toFixed(1)} s, ${frames.length} frames drawn, ${(statSync(OUT).size / 1e6).toFixed(2)} MB`);
} finally {
  await browser?.close();
  await server?.close();
  rmSync(dir, { recursive: true, force: true });
}
