// Renders the synthesised sounds for one round of the sound lab and keeps the ones that
// differ from the round before, so side effects of shared code show up too.
// Usage: npm run lab:round -- <round number>     (needs ffmpeg)
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ROUNDS = join(ROOT, 'input', 'rounds');
const AT_ONCE = 6;

async function pool(items, work) {
  const queue = [...items];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    while (queue.length) await work(queue.shift());
  }));
}

async function decode(file) {
  const args = ['-v', 'error', '-i', file, '-ac', '1', '-ar', '48000', '-f', 'f32le', '-'];
  const { stdout } = await run('ffmpeg', args, { encoding: 'buffer', maxBuffer: 2 ** 28 });
  return new Float32Array(new Uint8Array(stdout).buffer);
}

/** Same arrangement at the same loudness. */
function same(a, b) {
  let [ab, aa, bb] = [0, 0, 0];
  for (let i = 0; i < Math.min(a.length, b.length); i++) [ab, aa, bb] = [ab + a[i] * b[i], aa + a[i] ** 2, bb + b[i] ** 2];
  return ab / Math.sqrt(aa * bb) > 0.98 && Math.abs(10 * Math.log10(aa / bb)) < 0.5;
}

/** Encodes WAV renders into input/rounds/<n>, leaving out sounds that did not change. */
export async function store(n, wavDir) {
  const out = join(ROUNDS, String(n));
  mkdirSync(out, { recursive: true });
  const result = { changed: [], same: [] };
  await pool(readdirSync(wavDir).filter((f) => f.endsWith('.wav')), async (wav) => {
    const id = wav.slice(0, -4);
    const file = join(out, `${id}.ogg`);
    await run('ffmpeg', ['-v', 'error', '-y', '-i', join(wavDir, wav), '-c:a', 'libvorbis', '-q:a', '6', file]);
    let before = n - 1;
    while (before >= 0 && !existsSync(join(ROUNDS, String(before), `${id}.ogg`))) before--;
    const unchanged = before >= 0 && same(...(await Promise.all([file, join(ROUNDS, String(before), `${id}.ogg`)].map(decode))));
    if (unchanged) rmSync(file);
    result[unchanged ? 'same' : 'changed'].push(id);
  });
  return { changed: result.changed.sort(), same: result.same.sort() };
}

async function main() {
  const n = Number(process.argv[2]);
  const { sounds, rounds } = JSON.parse(readFileSync(join(ROOT, 'lab', 'rounds.json'), 'utf8'));
  const last = Math.max(...rounds.map((r) => r.n));
  if (!Number.isInteger(n) || n < last || n > last + 1) throw new Error(`Usage: npm run lab:round -- <${last} or ${last + 1}>`);
  const wavDir = join(ROOT, 'input', 'synth', `round-${n}`);
  rmSync(wavDir, { recursive: true, force: true });
  await pool(Object.keys(sounds).filter((id) => !sounds[id].retired), async (id) => {
    await run('node', ['scripts/render_sounds.mjs', wavDir, id], { cwd: ROOT, timeout: 120_000 });
    if (!existsSync(join(wavDir, `${id}.wav`))) throw new Error(`${id} was not rendered`);
  });
  const { changed, same: kept } = await store(n, wavDir);
  const described = rounds.find((r) => r.n === n)?.changes ?? {};
  console.log(`Changed since the last version (${changed.length}):`);
  for (const id of changed) console.log(`  ${id}${described[id] ? '' : '   <- not described in lab/rounds.json'}`);
  console.log(`Unchanged: ${kept.length}`);
  for (const id of Object.keys(described)) if (!changed.includes(id)) console.log(`Described as changed, but sounds the same: ${id}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
