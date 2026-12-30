// Working together on the sounds: notes the listener pins to moments of a version, and the
// questions the agent asks them, open or blind. Pure, so it can be tested.

import { parseSource, usableSources, type Answer, type LabData, type Pin, type Question } from './model';

/** A pin with the round whose feedback keeps it. */
export interface PlacedPin extends Pin {
  round: number;
}

/** Every pin on a sound, oldest round first, then along the sound. */
export function pinsOf(data: LabData, id: string): PlacedPin[] {
  return data.rounds
    .flatMap(({ n }) => (data.feedback[n]?.pins ?? []).filter((p) => p.sound === id).map((p) => ({ ...p, round: n })))
    .sort((a, b) => a.round - b.round || a.at - b.at);
}

export const newPinId = (now = Date.now(), random = Math.random) => `p${now.toString(36)}${Math.floor(random() * 36 ** 3).toString(36)}`;

/** Answers beyond the options. */
export const OTHER_CHOICES = [
  { key: 'same', label: 'No difference' },
  { key: 'unsure', label: "Can't tell" },
];

export const answerOf = (data: LabData, q: Question): Answer | undefined => {
  const a = data.feedback[q.round]?.answers?.[q.id];
  return a && (a.choice || a.note) ? a : undefined;
};

/** A question the lab can show: a known round and sound, and every option to hand. */
export function usable(data: LabData, q: Question): boolean {
  if (!data.rounds.some((r) => r.n === q.round) || !data.sounds[q.sound]) return false;
  const sources = q.options.map((o) => parseSource(o.source));
  if (sources.some((s) => s === null)) return false;
  return usableSources(data, q.sound, sources as NonNullable<(typeof sources)[number]>[]).length === q.options.length;
}

/** Questions still waiting for an answer, newest round first. */
export const openQuestions = (data: LabData) => data.questions.filter((q) => usable(data, q) && !answerOf(data, q)).sort((a, b) => b.round - a.round);

/** A small, steady hash, so a blind question shuffles the same way every time. */
function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** The options in the order shown, lettered A, B, C…; a blind question is shuffled by its id. */
export function arrange(q: Question): { key: string; source: string; letter: string }[] {
  const options = [...q.options];
  if (q.blind) {
    let seed = hash(q.id);
    for (let i = options.length - 1; i > 0; i--) {
      seed = Math.imul(seed ^ (seed >>> 15), 2246822507) >>> 0;
      const j = seed % (i + 1);
      [options[i], options[j]] = [options[j], options[i]];
    }
  }
  return options.map((o, i) => ({ ...o, letter: String.fromCharCode(65 + i) }));
}
