// Renders synthesised sounds to WAV the way the engine plays them (filter and
// level drift included), so they can be measured or compared without a browser.
// Usage: node scripts/render_sounds.mjs <out-dir> [sound-id-part ...]
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'vite';

const SR = 48000;
const SECONDS = 40;
const [outDir, ...only] = process.argv.slice(2);
if (!outDir) throw new Error('Usage: node scripts/render_sounds.mjs <out-dir> [sound-id-part ...]');

/** One-channel Web Audio biquad with a frequency that changes over time. */
function biquad(data, type, q, freqAt) {
  const out = new Float32Array(data.length);
  let [x1, x2, y1, y2, b0, b1, b2, a1, a2] = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < data.length; i++) {
    if (i % 128 === 0) {
      const w = (2 * Math.PI * Math.min(freqAt(i / SR), SR / 2 - 1)) / SR;
      const cos = Math.cos(w);
      // Low-pass and high-pass take Q in dB, band-pass takes it as a plain number.
      const alpha = Math.sin(w) / (2 * (type === 'bandpass' ? q : 10 ** (q / 20)));
      const a0 = 1 + alpha;
      if (type === 'bandpass') [b0, b1, b2] = [alpha / a0, 0, -alpha / a0];
      else if (type === 'lowpass') [b0, b1, b2] = [(1 - cos) / 2 / a0, (1 - cos) / a0, (1 - cos) / 2 / a0];
      else if (type === 'highpass') [b0, b1, b2] = [(1 + cos) / 2 / a0, -(1 + cos) / a0, (1 + cos) / 2 / a0];
      else throw new Error(`Filter ${type} is not supported here`);
      [a1, a2] = [(-2 * cos) / a0, (1 - alpha) / a0];
    }
    const x = data[i];
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    [x2, x1, y2, y1] = [x1, x, y1, y];
    out[i] = y;
  }
  return out;
}

function writeWav(path, [left, right]) {
  const buf = Buffer.alloc(44 + left.length * 4);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(buf.length - 8, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(left.length * 4, 40);
  const pcm = (x) => Math.round(Math.max(-1, Math.min(1, x)) * 32767);
  for (let i = 0; i < left.length; i++) {
    buf.writeInt16LE(pcm(left[i]), 44 + i * 4);
    buf.writeInt16LE(pcm(right[i]), 46 + i * 4);
  }
  writeFileSync(path, buf);
}

const db = (x) => (20 * Math.log10(x)).toFixed(1);

const server = await createServer({
  configFile: false,
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
try {
  const load = (path) => server.ssrLoadModule(path);
  const { SOUNDS, ACCENTS, MATERIAL, materialFor } = await load('/src/data/sounds.ts');
  /** Needs ffmpeg on the PATH. */
  const decode = (file) => {
    const args = ['-v', 'error', '-i', join('public', file), '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'];
    const raw = execFileSync('ffmpeg', args, { maxBuffer: 2 ** 28 });
    return new Float32Array(new Uint8Array(raw).buffer);
  };
  const materialOf = (sound) => Object.fromEntries(materialFor(sound).map((name) => [name, { data: decode(MATERIAL[name].file), slot: MATERIAL[name].slot }]));
  const { bedSamples } = await load('/src/synth/beds.ts');
  const { callClips } = await load('/src/synth/calls.ts');
  const { hash, seededRng } = await load('/src/synth/util.ts');
  const { DriftQueue } = await load('/src/audio/modulation.ts');
  const { CallQueue } = await load('/src/audio/scheduler.ts');
  mkdirSync(outDir, { recursive: true });

  /** Rare events are heard over their bed, one after another, as at their own pace none might come in 40 s. */
  const bedOf = (id) => SOUNDS.find((s) => s.accents?.includes(id));
  const playBed = (sound, material, n) => {
    const texture = bedSamples(sound.generator, SR, hash(sound.id), material);
    const rng = seededRng(99);
    const [freq, level] = ['frequency', 'level'].map((key) => {
      const queue = new DriftQueue(sound.drift[key], rng);
      queue.start(0);
      queue.refill(0);
      return queue;
    });
    return texture.map((ch) => {
      const looped = Float32Array.from({ length: n }, (_, i) => ch[i % ch.length]);
      const y = biquad(looped, sound.filter, sound.q, (t) => freq.valueAt(t));
      let g = 0;
      for (let i = 0; i < n; i++) {
        if (i % 128 === 0) g = level.valueAt(i / SR);
        y[i] *= g;
      }
      return y;
    });
  };

  for (const sound of [...SOUNDS, ...ACCENTS]) {
    if (only.length && !only.some((part) => sound.id.includes(part))) continue;
    const n = SECONDS * SR;
    let out = [new Float32Array(n), new Float32Array(n)];
    const material = materialOf(sound);
    const recorded = sound.type === 'call' && sound.files.map((file) => [decode(file)]);
    const started = performance.now();
    let took;
    if (sound.type === 'bed') {
      out = playBed(sound, material, n);
      took = performance.now() - started;
    } else if (bedOf(sound.id)) {
      out = playBed(bedOf(sound.id), materialOf(bedOf(sound.id)), n);
      const clips = recorded.length ? recorded : callClips(sound.generator, SR, hash(sound.id), material);
      took = performance.now() - started;
      let at = SR;
      for (const clip of clips) {
        const length = clip[0].length;
        if (at + length > n) break;
        // As the engine places it in the middle, at the average call's level: mono is shared between the ears.
        out.forEach((ch, side) => {
          const from = clip[side] ?? clip[0];
          const gain = 0.8 * (clip.length > 1 ? 1 : Math.SQRT1_2);
          for (let i = 0; i < length; i++) ch[at + i] += gain * from[i];
        });
        at += length + 2 * SR;
      }
    } else {
      const clips = recorded.length ? recorded : callClips(sound.generator, SR, hash(sound.id), material);
      took = performance.now() - started;
      const queue = new CallQueue(clips.length, sound.timing, seededRng(99));
      queue.reset(100, 0);
      for (const call of queue.refill(0)) {
        const [clip] = clips[call.clip];
        const angle = ((call.pan * 0.25 + 1) * Math.PI) / 4;
        for (let i = 0; i * call.rate < clip.length - 1; i++) {
          const at = Math.floor(call.time * SR) + i;
          if (at >= n) break;
          const pos = i * call.rate;
          const j = Math.floor(pos);
          const x = call.gain * (clip[j] + (pos - j) * ((clip[j + 1] ?? 0) - clip[j]));
          out[0][at] += x * Math.cos(angle);
          out[1][at] += x * Math.sin(angle);
        }
      }
    }
    let [sum, peak] = [0, 0];
    for (const ch of out) for (const x of ch) [sum, peak] = [sum + x * x, Math.max(peak, Math.abs(x))];
    writeWav(join(outDir, `${sound.id}.wav`), out);
    console.log(`${sound.id}  rms ${db(Math.sqrt(sum / (2 * n)))} dB  peak ${db(peak)} dB  made in ${Math.round(took)} ms`);
  }
} finally {
  await server.close();
}
