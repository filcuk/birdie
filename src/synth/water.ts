// Water beds built from single events. Running water is heard through its bubbles:
// each drop over a stone traps air, and the air rings. A steady hiss alone sounds like a radio.

import { piece, type Material, type Piece } from './material';
import { logBetween, natural, type Curve, type Texture } from './texture';
import { between } from './util';

interface Spot {
  pan: number;
  /** Lowest and highest pitch of its bubbles, Hz. */
  hz: [number, number];
  /** Bubbles per second while it is babbling. */
  perSecond: number;
  level: number;
  /** Seconds between changes of mood; short makes it chatter. */
  gap: [number, number];
  /** Above 1 it pauses more often between gurgles. */
  shape: number;
  /** Lower gives more loud bubbles among the small ones. */
  rarity?: number;
  /** From 0 (stops and starts) to 1 (runs evenly). */
  calm?: number;
  /** How much of its range the pitch wanders over, 0 to 1; less keeps its brightness steady. */
  drift?: number;
}

/** One place where water tumbles: its bubbles come in runs, and the pitch wanders within each run. */
function babble(t: Texture, spot: Spot) {
  const { rng } = t;
  const mood = t.wander(spot.gap, spot.shape);
  const calm = spot.calm ?? 0;
  const busy = t.curve((_, b) => calm + (1 - calm) * mood(b));
  const pitch = t.wander([spot.gap[0] * 0.6, spot.gap[1] * 0.8]);
  const [lo, hi] = spot.hz;
  const drift = spot.drift ?? 1;
  for (const at of t.times(spot.perSecond, busy)) {
    const centre = lo * (hi / lo) ** ((1 - drift) / 2 + drift * t.at(pitch, at));
    const hz = Math.min(hi * 1.3, Math.max(lo * 0.8, centre * 2 ** between(rng, -0.45, 0.45)));
    t.tone({
      at,
      hz,
      level: spot.level * natural(rng, 0.12, spot.rarity ?? 1.5) * (0.4 + 0.6 * t.at(busy, at)),
      rise: rng() ** 3 * 0.12,
      attack: between(rng, 0.001, 0.004),
      pan: spot.pan + between(rng, -0.1, 0.1),
    });
  }
}

/** Water slapping down: a soft, round burst with a duller one under it. */
function slap(t: Texture, at: number, level: number, hz: number, pan: number) {
  const { rng } = t;
  t.grain({ at, level, hz, q: 0.5, attack: between(rng, 0.02, 0.07), decay: between(rng, 0.05, 0.16), pan });
  t.grain({ at: at + between(rng, 0.01, 0.05), level: level * 0.6, hz: hz * between(rng, 0.35, 0.6), q: 0.6, attack: 0.03, decay: between(rng, 0.06, 0.15), pan });
}

/** The finest bubbles, too small and many to tell apart. Quiet and all tone: noisy specks sound like a worn record. */
function sparkle(t: Texture, perSecond: number, level: number, hz: [number, number]) {
  const { rng } = t;
  const busy = t.wander([0.3, 1.2]);
  for (const at of t.times(perSecond, t.curve((_, b) => 0.5 + 0.5 * busy(b)))) {
    t.tone({ at, level: level * natural(rng, 0.25, 2), hz: logBetween(rng, ...hz), rise: 0.02, attack: 0.001, pan: between(rng, -1, 1) });
  }
}

/**
 * A rush of water at one place, rising and easing, never quite steady. `gap` is how often it changes,
 * in seconds; `sweep` how far its colour follows (it brightens as it swells); `flicker` its quick tremble.
 */
function rush(t: Texture, hz: number, level: number, pan: number, { q = 0.5, depth = 0.6, gap = [0.25, 1.3] as [number, number], sweep = 0.6, flicker = 0.4 } = {}): Curve {
  const surge = t.wander(gap, 1.2);
  const tremble = t.wander([0.06, 0.25]);
  const strength = t.curve((_, b) => level * (1 - depth + depth * surge(b)) * (1 - flicker / 2 + flicker * tremble(b)));
  t.layer({ filter: 'band', hz: t.curve((_, b) => hz * (1.05 - sweep / 2 + sweep * surge(b))), q, gain: strength, pan });
  return surge;
}

/**
 * A river: a deep, wide body of water moving calmly past, swelling slowly here and there,
 * with a dull gurgle under it. Bright, quickly changing rushes make it a raging torrent.
 */
export function river(t: Texture) {
  const heave = t.wander([3, 8]);
  t.layer({ noise: 'brown', filter: 'low', hz: 500, gain: t.curve((_, b) => 0.14 + 0.03 * heave(b)) });
  t.layer({ filter: 'low', hz: t.curve((_, b) => 2000 + 400 * heave(b)), gain: t.curve((_, b) => 0.3 + 0.04 * heave(b)) });
  for (const [hz, pan, level] of [[380, -0.5, 0.3], [600, 0.5, 0.28], [900, -0.1, 0.24], [1400, 0.75, 0.16], [2200, -0.8, 0.1]]) {
    rush(t, hz, level, pan, { depth: 0.25, gap: [1.5, 4.5] });
  }
  for (const pan of [-0.5, 0.5]) babble(t, { pan, hz: [280, 850], perSecond: 45, level: 0.1, gap: [0.8, 3], shape: 1, rarity: 2.8, calm: 0.5 });
  t.space(0.1, 0.3, 2500);
}

/**
 * A gentle, shallow stream: a soft, even run of bubbles with hardly any rush under it. More flow, or so
 * many bubbles that they blur, is a big river with a waterfall behind it.
 */
export function stream(t: Texture) {
  t.layer({ filter: 'band', hz: 1000, q: 0.35, gain: 0.02 });
  // The flow keeps its colour: rushes that brighten as they swell make it oscillate.
  const steady = { depth: 0.25, gap: [2, 5] as [number, number], sweep: 0.1, flicker: 0.1 };
  rush(t, 650, 0.024, -0.45, steady);
  rush(t, 1400, 0.024, 0.5, steady);
  // The shimmer over the stones: real streams reach up here, and without it only the bubbling is heard.
  rush(t, 3400, 0.017, 0.15, steady);
  // Even runs of small, alike bubbles; variety belongs to the brook. The low, round ones are few and soft: they are the bubbling.
  for (const [lo, hi, pan, level] of [[420, 900, -0.55, 0.028], [650, 1400, 0.35, 0.033], [1000, 2300, -0.1, 0.042], [1500, 3800, 0.7, 0.046]]) {
    babble(t, { pan, hz: [lo, hi], perSecond: 34, level, gap: [2, 5], shape: 0.8, rarity: 3, calm: 0.65, drift: 0.5 });
  }
  sparkle(t, 170, 0.03, [2000, 7500]);
  t.space(0.12, 0.3, 3500);
}

/**
 * A thread of water running into a small pool: soft, light bubbles that run evenly, close in
 * pitch and strength. Its pitch hardly wanders, or the whole trickle sways up and down. Nothing surges: noise that swells or changes colour under it is sloshing.
 */
export function trickle(t: Texture) {
  // A film of flow, held still. Louder is heard as white noise behind the trickle (0.026 was), a low one as a
  // waterfall nearby (round 11), and with too little the bubbles' bursts stand bare and slosh.
  rush(t, 1900, 0.02, 0.1, { q: 0.7, depth: 0.12, gap: [2, 5], sweep: 0.08, flicker: 0.1 });
  // Round 2's many bubbles over their whole range of pitch, running more evenly.
  for (const [lo, hi, pan, level, perSecond] of [[650, 1500, -0.2, 0.06, 70], [1000, 2800, 0.2, 0.065, 95], [1700, 4200, 0, 0.05, 80]]) {
    babble(t, { pan, hz: [lo, hi], perSecond, level, gap: [1.5, 4], shape: 1, rarity: 2.2, calm: 0.85, drift: 0.3 });
  }
  sparkle(t, 220, 0.03, [1800, 6000]);
  t.space(0.12, 0.25, 2500);
}

/** Shallow water chattering over stones: a few small falls, each with its own voice and rhythm. */
export function brook(t: Texture) {
  t.layer({ filter: 'band', hz: 1100, q: 0.35, gain: 0.04 });
  // The flow holds still: rushes that swell and brighten slosh.
  const steady = { depth: 0.25, gap: [1.5, 4] as [number, number], sweep: 0.15, flicker: 0.12 };
  rush(t, 700, 0.045, -0.4, steady);
  rush(t, 1800, 0.032, 0.5, steady);
  // Lively, but no single bubble jumps out: few loud ones, in soft runs that never stop.
  for (const [lo, hi, pan, level] of [[430, 950, -0.55, 0.075], [600, 1500, 0.35, 0.072], [900, 2300, -0.1, 0.056], [1300, 3000, 0.7, 0.044]]) {
    babble(t, { pan, hz: [lo, hi], perSecond: 75, level, gap: [0.5, 2.2], shape: 0.9, rarity: 3, calm: 0.45, drift: 0.6 });
  }
  sparkle(t, 300, 0.028, [1500, 6000]);
  t.space(0.12, 0.3, 3000);
}

/** Water stepping down over many small falls, each at its own place, pitch and strength, splashing into its own pool. */
export function cascades(t: Texture) {
  const { rng } = t;
  t.layer({ filter: 'low', hz: 3000, gain: 0.15 });
  // Each fall pours steadily; surging noise sounds like wind, and many slaps like sloshing.
  for (const [hz, pan, level] of [[480, -0.7, 0.22], [750, 0.6, 0.24], [1200, -0.25, 0.2], [1900, 0.85, 0.16], [3000, 0.2, 0.11], [4300, -0.9, 0.07]]) {
    const surge = rush(t, hz, level, pan, { q: 0.6, depth: 0.25, gap: [0.8, 2.5] });
    babble(t, { pan, hz: [Math.max(380, hz * 0.5), hz * 1.2], perSecond: 60, level: level * 0.6, gap: [0.2, 0.9], shape: 1.1, rarity: 2.2, calm: 0.3 });
    for (const at of t.times(0.3, surge)) slap(t, at, level * 0.7 * natural(rng, 0.3, 2), hz * between(rng, 0.9, 1.4), pan);
  }
  sparkle(t, 260, 0.05, [1800, 6500]);
  t.space(0.12, 0.35, 3500);
}

/**
 * Small waves on a lake shore, close enough to hear the water itself: each one swells, tips over with a
 * soft slap, runs up the shore hissing, then drains back through the pebbles with a fizz of tiny bubbles.
 */
export function lapping(t: Texture) {
  const { rng, seconds } = t;
  const waves: { start: number; rise: number; size: number; side: number }[] = [];
  for (let at = between(rng, 0, 1); at < seconds - 5; at += between(rng, 4.5, 9)) {
    // Water gathers slowly before it tips over; under two seconds it is a splash.
    waves.push({ start: at, rise: between(rng, 2.2, 4), size: between(rng, 0.4, 1), side: between(rng, -0.45, 0.45) });
  }
  const swell = t.humps(waves.map((w) => ({ ...w, fall: between(rng, 1.3, 2.4) })));
  const wash = t.humps(waves.map((w) => ({ start: w.start + w.rise * 0.45, rise: w.rise * 0.55 + 0.35, fall: between(rng, 2, 3.8), size: w.size })));
  const drain = t.humps(waves.map((w) => ({ start: w.start + w.rise + 0.7, rise: 0.7, fall: between(rng, 1.8, 3.2), size: w.size })));
  // The rest of the lake: small waves landing further along the shore, dull, never quite still. It gives the near ones a place.
  const far = t.humps(Array.from({ length: Math.round(seconds / 2.4) }, () => ({ start: rng() * seconds, rise: between(rng, 1.2, 2.6), fall: between(rng, 1.8, 3.5), size: between(rng, 0.3, 1) })));
  t.layer({ filter: 'band', hz: t.curve((_, b) => 380 + 260 * far(b)), q: 0.5, gain: t.curve((_, b) => 0.02 + 0.07 * far(b)) });
  t.layer({ filter: 'low', hz: t.curve((_, b) => 300 + 260 * swell(b)), gain: t.curve((_, b) => 0.1 + 0.5 * swell(b)) });
  t.layer({ filter: 'band', hz: t.curve((_, b) => 600 + 550 * wash(b)), q: 0.5, gain: t.curve((_, b) => 0.03 + 0.55 * wash(b)) });
  t.layer({ filter: 'band', hz: t.curve((_, b) => 2600 + 1600 * wash(b)), q: 0.4, gain: t.curve((_, b) => 0.012 + 0.26 * wash(b)) });
  t.layer({ filter: 'band', hz: 6000, q: 0.4, gain: t.curve((_, b) => 0.006 + 0.07 * wash(b) + 0.06 * drain(b)) });
  for (const w of waves) {
    const tip = w.start + w.rise;
    for (let i = 1 + Math.floor(rng() * 3); i > 0; i--) slap(t, tip + between(rng, -0.15, 0.5), 0.3 * w.size * between(rng, 0.4, 1), logBetween(rng, 500, 1200), w.side + between(rng, -0.4, 0.4));
    // The water running back between the pebbles, and the foam bursting: many small bubbles, thinning out.
    for (let i = Math.floor(w.size * 170); i > 0; i--) {
      const at = tip + 0.25 + 3 * rng() ** 1.4;
      t.tone({ at, level: 0.055 * w.size * natural(rng, 0.2, 2), hz: logBetween(rng, 900, 5500), rise: 0.03, attack: 0.001, pan: w.side + between(rng, -0.6, 0.6) });
    }
  }
  // Ripples between the waves.
  babble(t, { pan: -0.2, hz: [450, 1100], perSecond: 9, level: 0.05, gap: [0.5, 2.5], shape: 1.6, rarity: 2.4 });
  babble(t, { pan: 0.4, hz: [550, 1500], perSecond: 9, level: 0.045, gap: [0.5, 2.5], shape: 1.6, rarity: 2.4 });
  t.space(0.07, 0.35, 3500);
}

/**
 * Waves breaking on rocks, unhurried: a heave, a crash in several places, spray falling back,
 * and then the water drawing off the rocks, a long falling hiss that ends in a few last runnels.
 */
export function rockWaves(t: Texture) {
  const { rng, seconds } = t;
  const starts: number[] = [];
  for (let at = 0; at < seconds - 6; at += between(rng, 7.5, 13)) starts.push(at);
  const waves = starts.map((start) => ({ start, rise: between(rng, 1.8, 3.2), size: natural(rng, 0.45, 1.5), drawn: between(rng, 3.2, 5) }));
  const heave = t.humps(waves.map((w) => ({ ...w, fall: 2 })));
  const wash = t.humps(waves.map((w) => ({ start: w.start + w.rise * 0.8, rise: 0.6, fall: between(rng, 2.8, 4.5), size: w.size })));
  const retreat = t.humps(waves.map((w) => ({ start: w.start + w.rise + 1.6, rise: 1.3, fall: w.drawn, size: w.size })));
  t.layer({ noise: 'brown', filter: 'low', hz: 260, gain: t.curve((_, b) => 0.1 + 0.32 * heave(b)) });
  t.layer({ filter: 'band', hz: t.curve((_, b) => 450 + 900 * heave(b)), q: 0.5, gain: t.curve((_, b) => 0.05 + 0.4 * heave(b) ** 2) });
  t.layer({ filter: 'band', hz: t.curve((_, b) => 500 + 700 * wash(b)), q: 0.5, gain: t.curve((_, b) => 0.045 + 0.55 * wash(b)) });
  t.layer({ filter: 'band', hz: t.curve((_, b) => 1500 + 2600 * wash(b)), q: 0.4, gain: t.curve((_, b) => 0.02 + 0.36 * wash(b)) });
  // Drawing back: thinner than the crash, and lower as it runs out.
  t.layer({ filter: 'band', hz: t.curve((_, b) => 1300 + 2200 * retreat(b)), q: 0.6, gain: t.curve((_, b) => 0.2 * retreat(b)) });

  for (const w of waves) {
    const hit = w.start + w.rise;
    const side = between(rng, -0.6, 0.6);
    for (let i = 0; i < 2 + Math.floor(rng() * 4); i++) {
      const at = hit + (i ? between(rng, 0.08, 1.1) : 0);
      const pan = side + between(rng, -0.4, 0.4);
      const level = w.size * (i ? between(rng, 0.25, 0.7) : 1);
      t.grain({ at, level: level * 1.2, hz: between(rng, 130, 260), q: 0.7, attack: 0.035, decay: between(rng, 0.12, 0.25), pan });
      t.grain({ at, level: level * 0.9, hz: between(rng, 600, 1400), q: 0.5, attack: 0.045, decay: between(rng, 0.25, 0.55), pan });
      t.grain({ at: at + 0.03, level: level * 0.5, hz: between(rng, 2600, 5000), q: 0.5, attack: 0.07, decay: between(rng, 0.3, 0.7), pan });
    }
    // Spray pattering back, thinning out.
    for (let i = Math.floor(w.size * 320); i > 0; i--) {
      const at = hit + 0.2 + 2.2 * rng() ** 1.6;
      t.grain({ at, level: 0.24 * w.size * natural(rng, 0.2, 2), hz: logBetween(rng, 900, 4500), q: 0.7, attack: 0.0015, decay: between(rng, 0.004, 0.012), pan: side + between(rng, -0.6, 0.6) });
    }
    // Runnels finding their way down between the rocks as the wave draws off.
    for (let i = Math.floor(w.size * 190); i > 0; i--) {
      const at = hit + 1.6 + (w.drawn + 1) * rng() ** 1.25;
      t.tone({ at, level: 0.05 * w.size * natural(rng, 0.2, 2), hz: logBetween(rng, 450, 2600), rise: 0.03, attack: 0.002, pan: side + between(rng, -0.7, 0.7) });
    }
  }
  // Faint: more of it buzzes when a wave breaks.
  t.space(0.07, 0.6, 2200);
}

/** Stretches of real rain long enough to stay rain. Under a second each, blended all the time, it blurs into something like a bad recording. */
const RAIN_WEAVE = { piece: [1.6, 4] as [number, number], blend: 0.45, pitch: 0.02 };

/**
 * Light rain, arranged from a real one: stretches of it woven anew with its own small drops left as they
 * fell, and a few single drops close by. Loud ones sound like a crackling speaker.
 */
export function lightRain(t: Texture, material: Material) {
  const { rng } = t;
  const density = t.wander([3, 9]);
  t.weave(piece(material, 'rain-air'), t.curve((_, b) => 0.8 + 0.25 * density(b)), RAIN_WEAVE);
  const drops = piece(material, 'leaf-drops');
  // Never faster than they fell: sped up, they knock on steel pots. Many soft ones, so that none stands alone.
  for (const at of t.times(7, t.curve((_, b) => 0.3 + 0.7 * density(b)))) {
    t.hit(drops, { at, which: rng(), level: 0.27 * natural(rng, 0.3, 3), rate: between(rng, 0.72, 1), pan: between(rng, -0.8, 0.8) });
  }
}

/** One drop on a leaf, then what rolls off it lands lower down. Heavy drops also knock the leaf itself. */
function leafDrop(t: Texture, drops: Piece, at: number, level: number, pan: number) {
  const { rng } = t;
  t.hit(drops, { at, which: rng(), level, rate: between(rng, 0.8, 1.15), pan });
  if (level > 0.7) t.hit(drops, { at, which: between(rng, 0.3, 1), level: level * 0.9, rate: between(rng, 0.42, 0.62), pan });
  if (rng() < 0.4) {
    const later = at + between(rng, 0.08, 0.22);
    t.hit(drops, { at: later, which: rng(), level: level * between(rng, 0.25, 0.5), rate: between(rng, 0.6, 0.85), pan: pan + between(rng, -0.15, 0.15) });
  }
}

/** Rain on leaves, arranged from a real one: its texture woven anew, single drops falling on leaves close by. */
export function leafRain(t: Texture, material: Material) {
  const { rng } = t;
  const density = t.wander([4, 11]);
  // The rain itself holds its level, or the whole sound wavers; only the drops close by come and go.
  t.weave(piece(material, 'leaf-rain-air'), 0.75, RAIN_WEAVE);
  t.weave(piece(material, 'rain-air'), 0.4, RAIN_WEAVE);
  const drops = piece(material, 'leaf-drops');
  for (const at of t.times(15, t.curve((_, b) => 0.55 + 0.45 * density(b)))) {
    leafDrop(t, drops, at, 1.25 * natural(rng, 0.2, 1.8), between(rng, -0.85, 0.85));
  }
}

/**
 * Rain on a tent, heard from inside: the patter of a real one woven anew, and nothing on top. Its own drops
 * close overhead stand far out of the patter and reach both ears: turned down, or in one ear, it is a mere hiss.
 */
export function tentRain(t: Texture, material: Material) {
  const density = t.wander([2.5, 8]);
  t.weave(piece(material, 'tent-air'), t.curve((_, b) => 0.8 + 0.2 * density(b)), { ...RAIN_WEAVE, cross: 0.5 });
}

/**
 * Driving rain: a real downpour in the wind, thrown past in sheets that build over a few seconds and slacken
 * again, with heavy drops spattering close by at the height of each. Its depth is in the lows: the wind pushing behind
 * the rain, and the ground drumming under it. Thin rain that hardly swells is shallow.
 */
export function drivingRain(t: Texture, material: Material) {
  const { rng, seconds } = t;
  const sheets: { start: number; rise: number; fall: number; size: number }[] = [];
  for (let at = between(rng, 0, 3); at < seconds; at += between(rng, 4, 11)) {
    sheets.push({ start: at, rise: between(rng, 1.2, 3), fall: between(rng, 2.5, 6), size: natural(rng, 0.35, 1.4) });
  }
  const heavy = t.humps(sheets);
  const force = t.curve((_, b) => Math.min(1.3, heavy(b)));
  const buffet = t.wander([0.4, 2]);
  // A second downpour further off, duller, a little behind the near one.
  t.weave(piece(material, 'storm-rain-air'), t.curve((s) => 0.16 + 0.3 * t.at(force, s - 0.8)), { ...RAIN_WEAVE, pitch: 0.06 });
  t.space(0.2, 0.5, 1500);
  t.layer({ noise: 'brown', filter: 'low', hz: t.curve((_, b) => 130 + 130 * force(b)), gain: t.curve((_, b) => 0.05 + 0.2 * force(b) * (0.6 + 0.4 * buffet(b))) });
  t.weave(piece(material, 'storm-rain-air'), t.curve((_, b) => 0.3 + 0.75 * force(b)), { ...RAIN_WEAVE, cross: 0.3 });
  const drops = piece(material, 'leaf-drops');
  for (const at of t.times(38, t.curve((_, b) => Math.min(1, 0.12 + 0.8 * heavy(b))))) {
    t.hit(drops, { at, which: rng(), level: 0.5 * natural(rng, 0.2, 2.2), rate: between(rng, 0.6, 1.1), pan: between(rng, -0.95, 0.95) });
  }
}

/**
 * A waterfall: the deep, steady roar of falling water. It never stands still: heavier sheets
 * come down now and then, swelling the roar for a few seconds, and spray hisses up and
 * settles. Single slaps and bubbles sound like a pool or a bath, not like falling water.
 */
export function waterfall(t: Texture) {
  const { rng, seconds } = t;
  const flow = t.wander([1.5, 5]);
  const sheets: { start: number; rise: number; fall: number; size: number }[] = [];
  for (let at = between(rng, 0, 3); at < seconds; at += between(rng, 4, 11)) {
    sheets.push({ start: at, rise: between(rng, 0.6, 1.6), fall: between(rng, 1.5, 4), size: natural(rng, 0.35, 1.5) });
  }
  const heavy = t.humps(sheets);
  t.layer({ filter: 'low', hz: 12000, gain: t.curve((_, b) => 0.6 + 0.1 * flow(b) + 0.12 * heavy(b)) });
  t.layer({ noise: 'brown', filter: 'low', hz: t.curve((_, b) => 700 + 400 * heavy(b)), gain: t.curve((_, b) => 0.36 + 0.1 * flow(b) + 0.22 * heavy(b)) });
  for (const [hz, pan] of [[320, -0.45], [560, 0.5], [900, 0], [1500, -0.8], [2300, 0.8]]) {
    const own = rush(t, hz, 0.34, pan, { q: 0.6, depth: 0.45, gap: [0.6, 2.2] });
    // Spray thrown up where it lands, hissing out slowly.
    for (const at of t.times(0.5, t.curve((_, b) => Math.min(1, 0.3 * own(b) + 0.8 * heavy(b))))) {
      t.grain({ at, level: 0.3 * natural(rng, 0.4, 2), hz: between(rng, 2500, 5500), q: 0.5, attack: between(rng, 0.25, 0.6), decay: between(rng, 0.4, 0.9), pan: pan + between(rng, -0.25, 0.25) });
    }
  }
  t.space(0.12, 0.4, 3500);
}
