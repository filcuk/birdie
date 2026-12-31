// Campfire: the crackle is synthesised; its thunks, shifting logs and some of its snaps are real wood.

import { piece, type Material } from './material';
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
  if (level > 0.4) t.grain({ at, level: level * 0.6, hz: between(rng, 250, 480), q: 1, attack: 0.001, decay: 0.008, pan });
}

/** A real log knocking on another. `deep` from 0 to 1 leans it towards the lowest ones, which come first in the material. */
function thunk(t: Texture, material: Material, at: number, level: number, pan: number, deep = 0.5) {
  const { rng } = t;
  t.hit(piece(material, 'log-knocks'), { at, which: rng() ** (1 + 2 * deep), level, rate: between(rng, 1 - 0.3 * deep, 1.05), pan });
}

/** A real twig breaking. */
function snap(t: Texture, material: Material, at: number, level: number, pan: number) {
  t.hit(piece(material, 'twig-snaps'), { at, which: t.rng(), level, rate: between(t.rng, 0.8, 1.15), pan });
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
export function fire(t: Texture, material: Material) {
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
  // Now and then a log settles against another, back there or nearer: the bass that the crackle lacks.
  for (const at of t.times(0.08)) thunk(t, material, at, 0.8 * natural(rng, 0.25, 1.6), between(rng, -0.7, 0.7), 0.6);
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
  for (const at of t.times(0.9, t.curve((_, b) => 0.1 + 0.9 * busy(b)))) snap(t, material, at, 0.75 * natural(rng, 0.15, 1.3), between(rng, -0.6, 0.6));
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
  for (const at of t.times(0.035)) pop(t, material, at, natural(rng, 0.25, 1.4), between(rng, -0.6, 0.6));
  // Steam escaping from damp wood, now and then, never twice alike.
  for (const at of t.times(0.035)) {
    t.grain({ at, level: between(rng, 0.012, 0.04), hz: logBetween(rng, 2500, 8000), q: between(rng, 0.4, 1.2), attack: between(rng, 0.08, 0.5), decay: between(rng, 0.1, 0.9), pan: between(rng, -0.4, 0.4) });
  }
}

/**
 * Sap or water trapped in a log bursting: louder and fuller than a crack, and still bright. Real ones have their
 * middle near 3 kHz and little below 500 Hz; a low tone under each buried that, and made all of them the same dull
 * thump. No two alike: each has its own pitch, length and share of wood, and about one in three knocks the log it sits in,
 * so some are thunks while the rest stay high.
 */
function pop(t: Texture, material: Material, at: number, size: number, pan: number) {
  const { rng } = t;
  // 0 is deep in a thick log, 1 a dry splinter at the front.
  const dry = rng();
  const hz = 1500 * 5 ** dry * between(rng, 0.8, 1.25);
  // The burst itself, then a rough tail as the fibres tear, longer for some.
  t.grain({ at, level: 2.6 * size, hz, q: between(rng, 0.45, 0.9), decay: logBetween(rng, 0.0008, 0.0035), pan });
  t.grain({ at: at + 0.001, level: between(rng, 0.15, 0.6) * size, hz: hz * between(rng, 0.6, 1.1), q: 0.5, attack: 0.001, decay: logBetween(rng, 0.004, 0.016), pan });
  // The log's own knock: every piece of wood has another.
  t.grain({ at, level: (1.9 - 1.2 * dry) * size, hz: logBetween(rng, 420, 1700), q: between(rng, 0.9, 2.4), attack: 0.0004, decay: logBetween(rng, 0.004, 0.014), pan });
  if (dry < 0.25) t.grain({ at, level: 1.1 * size, hz: between(rng, 190, 380), q: 0.9, attack: 0.001, decay: between(rng, 0.012, 0.022), pan });
  if (rng() < 0.35) thunk(t, material, at, between(rng, 0.7, 1.5) * size, pan, 0.7);
  else if (rng() < 0.3) snap(t, material, at, between(rng, 0.5, 1.1) * size, pan);
  // Some burst twice, or tear on in a short run.
  if (rng() < 0.35) {
    let later = at;
    for (let i = 1 + Math.floor(rng() * 4); i > 0; i--) crack(t, (later += between(rng, 0.012, 0.07)), size * between(rng, 0.3, 0.9), pan);
  }
  // Sparks and bits of bark landing after it; the dry ones throw more.
  for (let i = Math.floor(between(rng, 2, 5 + 7 * dry)); i > 0; i--) {
    const later = at + 0.02 + 0.7 * rng() ** 2;
    (rng() < 0.4 ? spark : crack)(t, later, 0.25 * size * rng(), pan + between(rng, -0.4, 0.4));
  }
}

/** Steam or resin hissing out of the wood: uneven, fading, never a clean "tss". */
function hiss(t: Texture, at: number, level: number, seconds: number) {
  const { rng } = t;
  const hz = logBetween(rng, 1800, 4000);
  for (let s = 0; s < seconds; s += between(rng, 0.03, 0.09)) {
    const fade = Math.min(1, s / 0.1) * (1 - s / seconds) ** 1.5;
    t.grain({ at: at + s, level: level * fade * between(rng, 0.3, 1), hz: hz * between(rng, 0.8, 1.25), q: 0.6, attack: between(rng, 0.015, 0.04), decay: between(rng, 0.03, 0.08) });
  }
}

/** The fire breaks into a hollow: a few pops feel their way, then a rush of them, then stragglers. */
function cascade(t: Texture, material: Material, start: number, seconds: number, size: number) {
  const { rng } = t;
  const count = Math.round(seconds * between(rng, 9, 16) * (0.5 + 0.5 * size));
  const peak = between(rng, 0.3, 0.55);
  for (let i = 0; i < count; i++) {
    // Two draws averaged crowd the middle; pulled towards the peak, with a long thin tail.
    const u = (rng() + rng()) / 2;
    const at = start + seconds * (u < 0.5 ? 2 * u * peak : peak + (2 * u - 1) * (1 - peak));
    const level = size * natural(rng, 0.08, 1.1);
    const pan = between(rng, -0.6, 0.6);
    if (level > 0.45 * size) pop(t, material, at, level * 0.6, pan);
    else (rng() < 0.3 ? spark : crack)(t, at, level, pan);
  }
}

/**
 * A log burnt through: it creaks and splits, gives way, and pieces shift and knock against each other as they settle
 * into the coals and stir them up. The knocks and the shifting are real logs; made ones had no wood in them.
 */
function logs(t: Texture, material: Material) {
  const { rng } = t;
  const side = between(rng, -0.3, 0.3);
  // Fibres tearing, faster and faster.
  const tear = between(rng, 0.3, 1);
  for (let i = Math.floor(between(rng, 4, 12)); i > 0; i--) {
    const [when, loud, pan] = [0.05 + tear * rng() ** 0.5, 0.35 * natural(rng, 0.15, 1.5), side + between(rng, -0.2, 0.2)];
    if (rng() < 0.3) snap(t, material, when, loud, pan);
    else crack(t, when, loud, pan);
  }
  let at = 0.05 + tear;
  let level = between(rng, 0.7, 1);
  const shift = (when: number, loud: number) => t.hit(piece(material, 'log-shifts'), { at: when, which: rng(), level: loud, rate: between(rng, 0.75, 1), pan: side + between(rng, -0.35, 0.35) });
  shift(at - between(rng, 0, 0.25), level * between(rng, 0.6, 1));
  // Two to five knocks, each softer, at the uneven pace of something rolling.
  for (let i = 2 + Math.floor(rng() * 4); i > 0; i--) {
    const pan = side + between(rng, -0.35, 0.35);
    thunk(t, material, at, 1.3 * level, pan, 0.8);
    // Embers crumble under it.
    for (let j = Math.floor(between(rng, 10, 24)); j > 0; j--) {
      t.grain({ at: at + between(rng, 0, 0.35), level: level * 0.45 * rng(), hz: logBetween(rng, 900, 5500), q: 0.8, attack: 0.0008, decay: between(rng, 0.002, 0.009), pan: pan + between(rng, -0.2, 0.2) });
    }
    at += between(rng, 0.1, 0.5);
    level *= between(rng, 0.5, 0.88);
  }
  // Often it moves once more before it lies still.
  if (rng() < 0.6) shift(at + between(rng, 0.1, 0.7), between(rng, 0.3, 0.6));
  hiss(t, at - 0.1, 0.025, between(rng, 1, 2.4));
  cascade(t, material, at - 0.15, between(rng, 1.8, 3.2), between(rng, 0.25, 0.5));
}

/**
 * A big pocket of sap going off: a crack like a shot, its thump, and a shower of sparks to both sides. From one deep in
 * a thick log to a dry, splitting one; some go off in two or three, and some kick a log loose. Steam shrieking
 * after it was a creature.
 */
function bang(t: Texture, material: Material) {
  const { rng } = t;
  // 0 is all boom, 1 all crack.
  const high = rng();
  const up = 0.55 * 3.4 ** high;
  const shot = (at: number, size: number, pan: number) => {
    t.grain({ at, level: (3 + 2.4 * high) * size, hz: 2600 * up, q: 0.4, decay: between(rng, 0.002, 0.004), pan });
    t.grain({ at, level: 3 * size, hz: between(rng, 600, 900) * up, q: 0.5, decay: between(rng, 0.01, 0.018) / up ** 0.5, pan: pan * 0.7 });
    t.grain({ at: at + 0.002, level: (3 - 1.6 * high) * size, hz: between(rng, 170, 260) * up ** 0.6, q: 0.7, attack: 0.002, decay: between(rng, 0.03, 0.055) / up ** 0.6, pan: pan * 0.4 });
    t.tone({ at, level: (0.9 - 0.7 * high) * size, hz: between(rng, 58, 80) * up ** 0.4, decay: between(rng, 0.06, 0.1) / up ** 0.5, rise: -0.25, attack: 0.002 });
    // The log it sits in, struck from inside.
    thunk(t, material, at, between(rng, 1, 2) * size, pan * 0.5, 1 - high);
    snap(t, material, at, between(rng, 0.8, 1.8) * size, -pan);
  };
  const at = 0.02;
  const pan = between(rng, -0.4, 0.4);
  const shots = 1 + (rng() < 0.45 ? 1 : 0) + (rng() < 0.2 ? 1 : 0);
  // A lesser one may lead, and the full one follow.
  const leads = shots > 1 && rng() < 0.5;
  let when = at;
  for (let i = 0; i < shots; i++) {
    shot(when, (leads ? i === shots - 1 : i === 0) ? 1 : between(rng, 0.25, 0.6), i ? between(rng, -0.7, 0.7) : pan);
    when += between(rng, 0.05, 0.35);
  }
  // It tears on for a moment as the wood splits.
  for (let i = Math.floor(between(rng, 3, 8 + 10 * high)); i > 0; i--) crack(t, at + 0.006 + between(rng, 0.09, 0.3) * rng() ** 1.5, between(rng, 0.4, 1.5), pan + between(rng, -0.4, 0.4));
  // Bark and embers thrown out to both sides, raining down.
  for (let i = Math.floor(between(rng, 25, 60)); i > 0; i--) {
    const later = rng() ** 2;
    (rng() < 0.6 ? spark : crack)(t, at + 0.04 + 1.6 * later, 0.5 * natural(rng, 0.08, 1.4), between(rng, -1, 1) * (0.4 + 0.6 * later));
  }
  hiss(t, at + 0.05, 0.035, between(rng, 0.8, 1.6));
  // What it knocked loose.
  for (let i = Math.floor(rng() * 3); i > 0; i--) thunk(t, material, at + between(rng, 0.3, 1.1), between(rng, 0.3, 0.8), between(rng, -0.8, 0.8), 0.8);
}

export type FireEvent = 'fire-pops' | 'fire-logs' | 'fire-bang';

/** Something that happens in the fire now and then. The engine places it, so it never comes back in step. */
export function fireEvent(t: Texture, kind: FireEvent, material: Material) {
  const { rng } = t;
  if (kind === 'fire-logs') logs(t, material);
  else if (kind === 'fire-bang') bang(t, material);
  else cascade(t, material, 0.02, between(rng, 1.5, 5), between(rng, 0.5, 1));
  // The ground and the trees around send a little back; more after a bang.
  t.space(kind === 'fire-bang' ? 0.16 : 0.05, kind === 'fire-bang' ? 0.8 : 0.5, 2200);
}
