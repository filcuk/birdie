// Campfire.

import { logBetween, natural, type Texture } from './texture';
import { between } from './util';

/** Wood snapping: a sharp crack, the log's short knock under it, and the ground sending a little back. */
function crack(t: Texture, at: number, level: number, pan: number) {
  const { rng } = t;
  const hz = logBetween(rng, 2000, 8000);
  // Big cracks last longer and reach lower. A bright, very short edge keeps them crisp.
  t.grain({ at, level, hz, q: between(rng, 0.6, 1.3), decay: between(rng, 0.0005, 0.0016) * (1 + 1.5 * level), pan });
  t.grain({ at, level: level * 0.6, hz: between(rng, 7000, 10000), q: 0.5, decay: 0.0003, pan });
  if (level > 0.12) {
    t.grain({ at, level: level * 0.8, hz: logBetween(rng, 500, 1300), q: 1.2, decay: between(rng, 0.003, 0.007), pan });
    t.grain({ at: at + between(rng, 0.004, 0.012), level: level * 0.25, hz: hz * 0.5, q: 0.6, attack: 0.002, decay: 0.012, pan: -pan * 0.6 });
  }
  if (level > 0.4) t.tone({ at, level: level * 0.4, hz: between(rng, 110, 240), decay: 0.014, rise: -0.15, attack: 0.001, pan });
}

/** How loud the flames are, beside round 9, where they sounded like wind. */
const FLAME = 0.35;

/** A spark or splinter: only the bright edge of a crack. */
function spark(t: Texture, at: number, level: number, pan: number) {
  const { rng } = t;
  t.grain({ at, level, hz: logBetween(rng, 7000, 14000), q: 0.7, decay: between(rng, 0.0003, 0.0012), pan });
}

/**
 * Flames burn steadily low down, embers sizzle, and the wood crackles in
 * flurries with quiet spells between: single snaps, and splits that run along the grain.
 * It has depth: the back of the fire is duller and blurred by the ground, the front crisp and dry.
 * The flames are only just there: any louder, or swelling, they are wind. What happens now and
 * then (cascades of pops, logs shifting, a bang) comes from `fireEvent`, as this repeats.
 */
export function fire(t: Texture) {
  const { rng } = t;
  const heat = t.wander([2, 7]);
  const flap = t.wander([0.08, 0.3], 1.4);
  // Flurries, then real calm.
  const busy = t.wander([0.8, 5], 2.6);

  // The back of the fire: knocks and snaps deep between the logs, then the air around them.
  for (const at of t.times(9, t.curve((_, b) => 0.2 + 0.8 * busy(b)))) {
    const level = 0.5 * natural(rng, 0.06, 1.3);
    const pan = between(rng, -0.9, 0.9);
    t.grain({ at, level, hz: logBetween(rng, 350, 2600), q: between(rng, 0.7, 1.4), attack: 0.0008, decay: between(rng, 0.002, 0.008), pan });
  }
  t.space(0.3, 0.4, 2200);

  // A steady burn that only flutters a little; a strong, quick flutter sounds like a wavering flame.
  const flame = t.curve((_, b) => (0.85 + 0.15 * heat(b)) * (0.9 + 0.1 * flap(b)));
  t.layer({ noise: 'brown', filter: 'low', hz: 130, gain: t.curve((_, b) => FLAME * 0.24 * flame(b)) });
  t.layer({ filter: 'band', hz: 420, q: 0.5, gain: t.curve((_, b) => FLAME * 0.05 * flame(b)) });
  t.layer({ filter: 'band', hz: 4500, q: 0.4, gain: t.curve((_, b) => 0.004 + 0.003 * heat(b)) });

  // Embers ticking all the time, very small, and brighter sparks among them.
  for (const at of t.times(45, t.curve((_, b) => 0.25 + 0.75 * busy(b)))) crack(t, at, 0.035 * natural(rng, 0.2, 1.6), between(rng, -0.5, 0.5));
  for (const at of t.times(16, t.curve((_, b) => 0.12 + 0.88 * busy(b)))) spark(t, at, 0.42 * natural(rng, 0.1, 1.2), between(rng, -0.7, 0.7));
  for (const at of t.times(8, t.curve((_, b) => 0.05 + 0.95 * busy(b)))) crack(t, at, natural(rng, 0.05, 1.15), between(rng, -0.55, 0.55));
  // A split running along a log: snaps that come faster, then stop.
  for (const start of t.times(0.4)) {
    const pan = between(rng, -0.5, 0.5);
    const level = natural(rng, 0.1, 1.4);
    let gap = between(rng, 0.03, 0.09);
    let at = start;
    for (let i = 3 + Math.floor(rng() * 9); i > 0; i--) {
      crack(t, at, level * between(rng, 0.25, 1), pan);
      at += gap * between(rng, 0.4, 1.6);
      gap *= 0.88;
    }
  }
  // A lone pop or two; most come in cascades.
  for (const at of t.times(0.035)) pop(t, at, natural(rng, 0.25, 1.4), between(rng, -0.6, 0.6));
  // Steam escaping from damp wood, now and then, never twice alike.
  for (const at of t.times(0.035)) {
    t.grain({ at, level: between(rng, 0.012, 0.04), hz: logBetween(rng, 2500, 8000), q: between(rng, 0.4, 1.2), attack: between(rng, 0.08, 0.5), decay: between(rng, 0.1, 0.9), pan: between(rng, -0.4, 0.4) });
  }
}

/** Steam forced through a crack in the wood: a thin, rough squeal that drops as the pressure goes. Noise in a narrow band, as a clean tone is a video game. */
function shriek(t: Texture, at: number, level: number, pan: number) {
  const { rng } = t;
  const hz = logBetween(rng, 2600, 6000);
  const seconds = between(rng, 0.05, 0.22);
  const fall = between(rng, 0.72, 1.05);
  for (let s = 0; s < seconds; s += between(rng, 0.004, 0.009)) {
    const u = s / seconds;
    t.grain({ at: at + s, level: level * Math.min(1, u / 0.15) * (1 - u) ** 0.8 * between(rng, 0.5, 1), hz: hz * fall ** u * between(rng, 0.96, 1.04), q: 9, attack: 0.002, decay: between(rng, 0.004, 0.01), pan });
  }
}

/** Sap or water trapped in a log bursting: louder and fuller than a crack. No two alike: dull thumps, dry snaps, and high ones that shriek. */
function pop(t: Texture, at: number, size: number, pan: number) {
  const { rng } = t;
  const kind = rng();
  if (kind < 0.33) {
    // From inside a thick log: a soft thump with no edge.
    t.tone({ at, level: 1.2 * size, hz: between(rng, 65, 130), decay: between(rng, 0.03, 0.055), rise: -0.2, attack: 0.002, pan });
    t.grain({ at, level: 1.8 * size, hz: logBetween(rng, 280, 750), q: 0.8, attack: 0.001, decay: between(rng, 0.008, 0.018), pan });
    t.grain({ at, level: 0.5 * size, hz: logBetween(rng, 1200, 2400), q: 0.6, attack: 0.0006, decay: 0.003, pan });
  } else if (kind < 0.72) {
    // Dry and bright: a snap with a little wood behind it.
    t.grain({ at, level: 2.7 * size, hz: logBetween(rng, 3200, 9000), q: 0.5, decay: between(rng, 0.0008, 0.002), pan });
    t.grain({ at, level: 1.1 * size, hz: logBetween(rng, 700, 2200), q: 0.7, decay: between(rng, 0.003, 0.006), pan });
    t.tone({ at, level: 0.3 * size, hz: between(rng, 110, 210), decay: 0.015, rise: -0.2, attack: 0.001, pan });
  } else {
    // High: a splitting snap, and steam shrieking out after it.
    t.grain({ at, level: 3 * size, hz: logBetween(rng, 6500, 12000), q: 0.6, decay: between(rng, 0.0008, 0.0018), pan });
    t.grain({ at, level: 0.8 * size, hz: logBetween(rng, 2200, 4200), q: 1.4, decay: between(rng, 0.003, 0.007), pan });
    shriek(t, at + between(rng, 0.001, 0.02), size * between(rng, 0.3, 0.7), pan);
  }
  // Some burst twice.
  if (rng() < 0.3) crack(t, at + between(rng, 0.03, 0.12), size * between(rng, 0.4, 0.9), pan);
  // Sparks and bits of bark landing after it; the dry ones throw more.
  for (let i = Math.floor(between(rng, 2, kind < 0.33 ? 5 : 12)); i > 0; i--) {
    const later = at + 0.02 + 0.7 * rng() ** 2;
    (rng() < 0.5 ? spark : crack)(t, later, 0.25 * size * rng(), pan + between(rng, -0.4, 0.4));
  }
}

/** Steam or resin hissing out of the wood: uneven, fading, never a clean "tss". */
function hiss(t: Texture, at: number, level: number, seconds: number) {
  const { rng } = t;
  const hz = logBetween(rng, 3000, 6500);
  for (let s = 0; s < seconds; s += between(rng, 0.03, 0.09)) {
    const fade = Math.min(1, s / 0.1) * (1 - s / seconds) ** 1.5;
    t.grain({ at: at + s, level: level * fade * between(rng, 0.3, 1), hz: hz * between(rng, 0.8, 1.25), q: 0.6, attack: between(rng, 0.015, 0.04), decay: between(rng, 0.03, 0.08) });
  }
}

/** The fire breaks into a hollow: a few pops feel their way, then a rush of them, then stragglers. */
function cascade(t: Texture, start: number, seconds: number, size: number) {
  const { rng } = t;
  const count = Math.round(seconds * between(rng, 9, 16) * (0.5 + 0.5 * size));
  const peak = between(rng, 0.3, 0.55);
  for (let i = 0; i < count; i++) {
    // Two draws averaged crowd the middle; pulled towards the peak, with a long thin tail.
    const u = (rng() + rng()) / 2;
    const at = start + seconds * (u < 0.5 ? 2 * u * peak : peak + (2 * u - 1) * (1 - peak));
    const level = size * natural(rng, 0.08, 1.1);
    const pan = between(rng, -0.4, 0.4);
    if (level > 0.45 * size) pop(t, at, level * 0.6, pan);
    else (rng() < 0.3 ? spark : crack)(t, at, level, pan);
  }
}

/** A heavy piece of wood knocking against another or landing in the coals: dull, short and low, no ring. */
function thud(t: Texture, at: number, level: number) {
  const { rng } = t;
  t.tone({ at, level: level * 0.8, hz: between(rng, 65, 110), decay: between(rng, 0.03, 0.06), rise: -0.15, attack: 0.003 });
  t.grain({ at, level: level * 1.6, hz: between(rng, 180, 420), q: 0.8, attack: 0.002, decay: between(rng, 0.015, 0.035) });
  t.grain({ at, level: level * 0.5, hz: between(rng, 900, 1900), q: 0.6, attack: 0.001, decay: between(rng, 0.006, 0.015) });
}

/** A log burnt through: it creaks and splits, gives way, tumbles into the coals and stirs them up. */
function logs(t: Texture) {
  const { rng } = t;
  // Fibres tearing, faster and faster.
  const tear = between(rng, 0.3, 1);
  for (let i = Math.floor(between(rng, 6, 16)); i > 0; i--) crack(t, 0.05 + tear * rng() ** 0.5, 0.35 * natural(rng, 0.15, 1.5), between(rng, -0.2, 0.2));
  let at = 0.05 + tear;
  let level = between(rng, 0.6, 1);
  crack(t, at, level * 0.8, 0);
  // One to four knocks, each softer, at the uneven pace of something rolling.
  for (let i = 1 + Math.floor(rng() * 4); i > 0; i--) {
    thud(t, at, level);
    // Embers crumble under it.
    for (let j = Math.floor(between(rng, 5, 14)); j > 0; j--) {
      t.grain({ at: at + between(rng, 0, 0.25), level: level * 0.25 * rng(), hz: logBetween(rng, 600, 3500), q: 0.8, attack: 0.0015, decay: between(rng, 0.003, 0.012) });
    }
    at += between(rng, 0.09, 0.38);
    level *= between(rng, 0.45, 0.85);
  }
  hiss(t, at - 0.1, 0.07, between(rng, 1, 2.4));
  cascade(t, at - 0.15, between(rng, 1.8, 3.2), between(rng, 0.35, 0.6));
}

/** A big pocket of sap going off: a crack like a shot, its thump, and a shower of sparks. From a deep boom inside a thick log to a high, splitting one. */
function bang(t: Texture) {
  const { rng } = t;
  const at = 0.02;
  // 0 is all boom, 1 all crack.
  const high = rng();
  const up = 0.55 * 3.4 ** high;
  t.grain({ at, level: 1.2 + 3.2 * high, hz: 3000 * up, q: 0.4, decay: between(rng, 0.002, 0.004) });
  t.grain({ at, level: 3, hz: between(rng, 600, 900) * up, q: 0.5, decay: between(rng, 0.01, 0.018) / up ** 0.5 });
  t.grain({ at: at + 0.002, level: 3 - 1.6 * high, hz: between(rng, 170, 260) * up ** 0.6, q: 0.7, attack: 0.002, decay: between(rng, 0.03, 0.055) / up ** 0.6 });
  t.tone({ at, level: 2.6 - 1.9 * high, hz: between(rng, 58, 80) * up ** 0.4, decay: between(rng, 0.06, 0.1) / up ** 0.5, rise: -0.25, attack: 0.002 });
  if (high > 0.55) shriek(t, at + 0.01, 0.5 * high, 0);
  // Bark and embers thrown out, raining down.
  for (let i = Math.floor(between(rng, 25, 50)); i > 0; i--) (rng() < 0.6 ? spark : crack)(t, at + 0.04 + 1.6 * rng() ** 2, 0.5 * natural(rng, 0.08, 1.4), 0);
  hiss(t, at + 0.05, 0.08, between(rng, 0.8, 1.6));
  if (rng() < 0.3 + 0.4 * (1 - high)) thud(t, at + between(rng, 0.3, 0.8), 0.35);
}

export type FireEvent = 'fire-pops' | 'fire-logs' | 'fire-bang';

/** Something that happens in the fire now and then. The engine places it, so it never comes back in step. */
export function fireEvent(t: Texture, kind: FireEvent) {
  const { rng } = t;
  if (kind === 'fire-logs') logs(t);
  else if (kind === 'fire-bang') bang(t);
  else cascade(t, 0.02, between(rng, 1.5, 5), between(rng, 0.5, 1));
  // The ground and the trees around send a little back; more after a bang.
  t.space(kind === 'fire-bang' ? 0.12 : 0.05, 0.5, 2200);
}
