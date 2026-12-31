// The viewer, opened inside the card being reviewed rather than on its own page. One at a time, as
// there is one deck. The links stay ordinary ones: with Ctrl, or in a new tab, they open the page.

import { tick } from 'svelte';
import type { Attachment } from 'svelte/attachments';
import { lab } from './lab.svelte';
import { parseRoute, type Route } from './route';

type ViewRoute = Extract<Route, { page: 'view' }>;

class Place {
  /** The card it is open in, and what it shows. `turn` changes with every link followed. */
  open = $state.raw<{ owner: string; route: ViewRoute; turn: number } | null>(null);
  #turn = 0;

  show(owner: string, route: ViewRoute) {
    this.open = { owner, route, turn: ++this.#turn };
  }

  /** Other sounds in the same viewer. */
  change(route: ViewRoute) {
    if (this.open) this.open = { ...this.open, route };
  }

  close(owner?: string) {
    if (!owner || this.open?.owner === owner) this.open = null;
  }
}

export const place = new Place();

/** Whether a click asks for this page to follow the link, not for a new tab or window. */
export const plainClick = (e: Pick<MouseEvent, 'button' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey' | 'defaultPrevented'>) =>
  !e.defaultPrevented && e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey;

/** Links to the viewer inside this card open it in the card; the card stays where it is on the screen. */
export const viewsInPlace = (owner: string): Attachment<HTMLElement> => (card) => {
  const follow = async (e: MouseEvent) => {
    const link = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#view/"]');
    if (!link || link.dataset.page !== undefined || !plainClick(e) || !lab.data) return;
    const route = parseRoute(link.hash, lab.data.rounds.map((r) => r.n), Object.keys(lab.data.sounds));
    if (route.page !== 'view') return;
    e.preventDefault();
    const before = card.getBoundingClientRect().top;
    place.show(owner, route);
    await tick();
    // One that closed further up would pull this card with it.
    scrollBy(0, card.getBoundingClientRect().top - before);
    const viewer = card.querySelector<HTMLElement>('[data-viewer]');
    viewer?.focus({ preventScroll: true });
    const top = viewer?.getBoundingClientRect().top ?? 0;
    if (top < 0 || top > innerHeight * 0.5) scrollBy({ top: top - innerHeight * 0.15 });
  };
  card.addEventListener('click', follow);
  return () => {
    card.removeEventListener('click', follow);
    place.close(owner);
  };
};
