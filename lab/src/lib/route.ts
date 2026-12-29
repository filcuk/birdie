// Pages of the lab, from the address: #round/7, #sounds, #sound/<id>, #view/<n>/<id>, #notes.

export type Route =
  | { page: 'round'; n: number }
  | { page: 'sounds' }
  | { page: 'sound'; id: string }
  | { page: 'view'; n: number; id: string }
  | { page: 'notes' };

export function parseRoute(hash: string, rounds: number[], sounds: string[]): Route {
  const [view, arg, more] = hash.replace(/^#/, '').split('/');
  if (view === 'sound' && sounds.includes(arg)) return { page: 'sound', id: arg };
  if (view === 'view' && rounds.includes(Number(arg)) && sounds.includes(more)) return { page: 'view', n: Number(arg), id: more };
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
      return `#view/${route.n}/${route.id}`;
    default:
      return `#${route.page}`;
  }
}
