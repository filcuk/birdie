// Shared helpers for sample generation. Everything works on plain Float32Arrays.

export type Rng = () => number;

/** Small deterministic generator so generated sounds are the same on every load. */
export function seededRng(seed: number): Rng {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** FNV-1a hash, used to turn sound IDs into seeds. */
export function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

export const between = (rng: Rng, lo: number, hi: number) => lo + rng() * (hi - lo);

/**
 * Makes a buffer loop seamlessly: `data` must be `length + fade` samples long.
 * The extra tail is crossfaded into the start, and the result is `length` samples.
 */
export function crossfadeLoop(data: Float32Array, length: number): Float32Array {
  const fade = data.length - length;
  const out = data.slice(0, length);
  for (let i = 0; i < fade; i++) {
    const k = i / fade;
    // Equal-power crossfade suits uncorrelated noise.
    out[i] = data[i] * Math.sin((k * Math.PI) / 2) + data[length + i] * Math.cos((k * Math.PI) / 2);
  }
  return out;
}

export function whiteNoise(n: number, rng: Rng): Float32Array {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = rng() * 2 - 1;
  return out;
}

export function brownNoise(n: number, rng: Rng): Float32Array {
  const out = new Float32Array(n);
  let v = 0;
  for (let i = 0; i < n; i++) {
    v = (v + 0.02 * (rng() * 2 - 1)) / 1.02;
    out[i] = v * 3.5;
  }
  return out;
}

/** Paul Kellet's economy pink noise filter. */
export function pinkNoise(n: number, rng: Rng): Float32Array {
  const out = new Float32Array(n);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < n; i++) {
    const w = rng() * 2 - 1;
    b0 = 0.99765 * b0 + w * 0.099046;
    b1 = 0.963 * b1 + w * 0.2965164;
    b2 = 0.57 * b2 + w * 1.0526913;
    out[i] = (b0 + b1 + b2 + w * 0.1848) * 0.11;
  }
  return out;
}

/** Scales so the loudest sample is at `peak`. */
export function normalize(data: Float32Array, peak = 0.9): Float32Array {
  let max = 0;
  for (const x of data) max = Math.max(max, Math.abs(x));
  if (max > 0) {
    const k = peak / max;
    for (let i = 0; i < data.length; i++) data[i] *= k;
  }
  return data;
}

/**
 * Keeps peaks below `ceiling` by turning the sound down for a few milliseconds around
 * each one, so its shape survives; cutting peaks off sounds electronic. Works in a loop.
 */
export function limit(channels: Float32Array[], ceiling: number): Float32Array[] {
  const BLOCK = 64;
  const length = channels[0].length;
  const blocks = Math.ceil(length / BLOCK);
  const wrap = (b: number) => (b + blocks) % blocks;
  const need = Float32Array.from({ length: blocks }, (_, b) => {
    let top = 0;
    for (const ch of channels) for (let i = b * BLOCK; i < Math.min(length, (b + 1) * BLOCK); i++) top = Math.max(top, Math.abs(ch[i]));
    return top > ceiling ? ceiling / top : 1;
  });
  // The lowest gain nearby, then an average over a narrower stretch: smooth, and never too late.
  const low = need.map((_, b) => {
    let least = 1;
    for (let i = -7; i <= 7; i++) least = Math.min(least, need[wrap(b + i)]);
    return least;
  });
  const gain = low.map((_, b) => {
    let sum = 0;
    for (let i = -6; i <= 6; i++) sum += low[wrap(b + i)];
    return sum / 13;
  });
  for (const ch of channels) {
    for (let i = 0; i < length; i++) {
      const b = Math.floor(i / BLOCK);
      ch[i] *= gain[b] + ((gain[wrap(b + 1)] - gain[b]) * (i % BLOCK)) / BLOCK;
    }
  }
  return channels;
}
