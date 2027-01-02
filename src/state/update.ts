// When to apply a new version of the app. Pure, so it can be tested; UpdateHint uses it.

export interface UpdateFacts {
  /** A new version is installed and waiting. */
  available: boolean;
  /** Something is playing (or loading), which a reload would stop. */
  playing: boolean;
  /** The page is on screen, so a reload is not a surprise later. */
  visible: boolean;
}

/** Apply it by itself only when that interrupts nothing; otherwise the note offers it. */
export function shouldApplyUpdate({ available, playing, visible }: UpdateFacts): boolean {
  return available && !playing && visible;
}

/** How often to look for a new version while the app stays open, besides each return to the screen. */
export const UPDATE_CHECK_MS = 60 * 60 * 1000;
