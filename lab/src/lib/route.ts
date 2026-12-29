// Pages of the lab, from the address: #round/7, #sounds, #sound/<id>, #view/<id>/7+6+stream~187293.wav, #notes.

import { parseSource, sourceKey, type Source } from './model';

export type Route =
  | { page: 'round'; n: number }
  | { page: 'sounds' }
  | { page: 'sound'; id: string }
  | { page: 'view'; id: string; sources: Source[] }
  | { page: 'notes' };

export function parseRoute(hash: string, rounds: number[], sounds: string[]): Route {
  const [view, arg, more] = hash.replace(/^#/, '').split('/');
  if (view === 'sound' && sounds.includes(arg)) return { page: 'sound', id: arg };
  if (view === 'view' && sounds.includes(arg)) {
    const sources = (more ?? '').split('+').map((t) => parseSource(decodeURIComponent(t))).filter((s): s is Source => s !== null);
    return { page: 'view', id: arg, sources };
  }
  // The viewer's first address, #view/7/<id>.
  if (view === 'view' && rounds.includes(Number(arg)) && sounds.includes(more)) return { page: 'view', id: more, sources: [{ round: Number(arg) }] };
  if (view === 'sounds') return { page: 'sounds' };
  if (view === 'notes') return { page: 'notes' };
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
      return `#view/${route.id}/${route.sources.map((s) => encodeURIComponent(sourceKey(s))).join('+')}`;
    default:
      return `#${route.page}`;
  }
}
