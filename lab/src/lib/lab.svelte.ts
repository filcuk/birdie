// The lab's shared state: its data, kept up to date while agents write to it, and the saver.

import { withNote, type ClipNoteChange } from './clip-notes';
import type { Answer, LabData, Pin, SoundFeedback } from './model';
import { roundFeedback } from './model';
import { postFeedback, Saver } from './saver';
import type { CandidateChange, CandidateVerdict, ClipVerdict } from './verdicts';
import { applyVerdict } from './verdicts';

export const lab = $state<{ data: LabData | null; error: string; status: string }>({ data: null, error: '', status: '' });

export const saver = new Saver(postFeedback, (text) => (lab.status = text));

async function fetchData(): Promise<LabData> {
  const res = await fetch('/api/data');
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function load() {
  try {
    lab.data = await fetchData();
  } catch {
    lab.error = 'The lab is not running. Start it with "npm run lab" in the project folder, then open http://localhost:5320.';
  }
}

/** Agents wrote new rounds, scores or audio. The listener's own feedback on this page stays as it is. */
export async function reload() {
  if (!lab.data) return load();
  const fresh = await fetchData();
  lab.data = { ...fresh, feedback: lab.data.feedback, verdicts: lab.data.verdicts, clipNotes: lab.data.clipNotes };
}

/** Applies a change on the page the way the server will, then saves it. */
function changeCandidate(change: CandidateChange, key: string) {
  const all: Record<string, unknown> = { candidates: $state.snapshot(lab.data!.verdicts) };
  applyVerdict(all, lab.data!.candidates, change);
  lab.data!.verdicts = (all.candidates ?? {}) as Record<string, CandidateVerdict>;
  saver.save(`candidate/${change.voice}/${key}`, () => ({ candidate: change }));
}

/** The listener's verdict on a candidate bird (`clip` unset) or on one of its clips; `null` clears it. */
export function changeVerdict(voice: string, verdict: ClipVerdict | null, clip?: string) {
  changeCandidate({ voice, verdict, ...(clip !== undefined && { clip }) }, clip ?? '');
}

/** Kept as typed on the page (the server trims it), so a space being typed is not taken away. */
export function changeCandidateNote(voice: string, note: string) {
  lab.data!.verdicts = { ...lab.data!.verdicts, [voice]: { ...lab.data!.verdicts[voice], note } };
  saver.save(`candidate/${voice}/note`, () => ({ candidate: { voice, note: lab.data!.verdicts[voice]?.note ?? '' } }));
}

/** Reports or notes one of the app's recorded clips; the note is kept as typed, like a candidate's. */
export function changeClipNote(change: ClipNoteChange) {
  const { voice, clip } = change;
  lab.data!.clipNotes = { ...lab.data!.clipNotes, [voice]: withNote(lab.data!.clipNotes[voice] ?? [], change) };
  saver.save(`clip/${voice}/${clip.source}/${clip.start}/${clip.nth ?? 1}/${clip.signature ?? ''}`, () => ({ clipNote: change }));
}

/** Changes the listener's feedback on one sound and saves it. */
export function changeSound(n: number, id: string, part: Partial<SoundFeedback>) {
  const sounds = roundFeedback(lab.data!, n).sounds;
  const next = { ...sounds[id], ...part };
  for (const key of Object.keys(part) as (keyof SoundFeedback)[]) if (part[key] === undefined) delete next[key];
  sounds[id] = next;
  saver.save(`${n}/${id}`, () => ({ round: n, sound: id, ...sounds[id] }));
}

export function changeRoundNote(n: number, note: string) {
  const entry = roundFeedback(lab.data!, n);
  entry.note = note;
  saver.save(String(n), () => ({ round: n, note: entry.note }));
}

/** Adds, changes or, with an empty note, removes a pinned note, kept with round n's feedback. */
export function changePin(n: number, pin: Pin) {
  const entry = roundFeedback(lab.data!, n);
  const others = (entry.pins ?? []).filter((p) => p.id !== pin.id);
  entry.pins = pin.note.trim() ? [...others, pin] : others;
  saver.save(`${n}/pin/${pin.id}`, () => ({ round: n, pin }));
}

/** Answers one of the agent's questions, asked in round n. */
export function changeAnswer(n: number, question: string, answer: Answer) {
  const entry = roundFeedback(lab.data!, n);
  entry.answers = { ...entry.answers, [question]: answer };
  saver.save(`${n}/answer/${question}`, () => ({ round: n, answer: { question, ...entry.answers![question] } }));
}
