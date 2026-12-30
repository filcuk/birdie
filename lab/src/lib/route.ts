// Pages of the lab, from the address: #round/7, #sounds, #sound/<id>, #view/<id>/7+6+stream~187293.wav
// (and a moment or stretch after it: /12.5 or /12.5-15), #questions, #sessions, #clips, #notes.

import { parseSource, sourceKey, type Source } from './model';

export type Route =
  | { page: 'round'; n: number }
  | { page: 'sounds' }
  | { page: 'sound'; id: string }
  | { page: 'view'; id: string; sources: Source[]; moment?: Moment }
  | { page: 'questions' }
  | { page: 'sessions' }
  | { page: 'clips' }
  | { page: 'notes' };

/** A moment in seconds, or a stretch. */
export type Moment = { at: number; end?: number };

export function parseMoment(text: string | undefined): Moment | undefined {
  const m = /^(\d+(?:\.\d+)?)(?:-(\d+(?:\.\d+)?))?$/.exec(text ?? '');
  if (!m) return undefined;
  const at = Number(m[1]);
  const end = m[2] === undefined ? undefined : Number(m[2]);
  return end !== undefined && end > at ? { at, end } : { at };
}

const round2 = (v: number) => String(Math.round(v * 100) / 100);
export const momentText = (m: Moment) => (m.end === undefined ? round2(m.at) : `${round2(m.at)}-${round2(m.end)}`);

export function parseRoute(hash: string, rounds: number[], sounds: string[]): Route {
  const [view, arg, more, when] = hash.replace(/^#/, '').split('/');
  if (view === 'sound' && sounds.includes(arg)) return { page: 'sound', id: arg };
  if (view === 'view' && sounds.includes(arg)) {
    const sources = (more ?? '').split('+').map((t) => parseSource(decodeURIComponent(t))).filter((s): s is Source => s !== null);
    const moment = parseMoment(when);
    return moment ? { page: 'view', id: arg, sources, moment } : { page: 'view', id: arg, sources };
  }
  // The viewer's first address, #view/7/<id>.
  if (view === 'view' && rounds.includes(Number(arg)) && sounds.includes(more)) return { page: 'view', id: more, sources: [{ round: Number(arg) }] };
  if (view === 'sounds') return { page: 'sounds' };
  if (view === 'notes') return { page: 'notes' };
  if (view === 'questions') return { page: 'questions' };
  if (view === 'sessions') return { page: 'sessions' };
  if (view === 'clips') return { page: 'clips' };
  const n = Number(arg);
  return { page: 'round', n: view === 'round' && rounds.includes(n) ? n : Math.max(...rounds) };
}

export function href(route: Route): string {
  switch (route.page) {
    case 'round':
      return `#round/${route.n}`;
    case 'sound':
      return `#sound/${route.id}`;
    case 'view':
      return `#view/${route.id}/${route.sources.map((s) => encodeURIComponent(sourceKey(s))).join('+')}${route.moment ? `/${momentText(route.moment)}` : ''}`;
    default:
      return `#${route.page}`;
  }
}
