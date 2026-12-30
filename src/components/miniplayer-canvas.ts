// The picture-only miniplayer for browsers without Document Picture-in-Picture (Firefox):
// it is drawn on a canvas, played as a muted video, and popped out with the browser's own
// picture-in-picture button. Only the parts that can be tested without a browser live here.

export type PopOutKind = 'document' | 'video';

/** Size of the drawn miniplayer, in canvas pixels (twice the size it is shown at, for sharpness). */
export const MINI_SIZE = { width: 640, height: 240 };

/**
 * How this browser can pop the player out, if at all: a real window where Document
 * Picture-in-Picture exists, else a video on desktops. Touch screens get neither, as
 * Firefox on Android pops out only fullscreen video.
 */
export function popOutKind(win: {
  documentPictureInPicture?: unknown;
  matchMedia?: (query: string) => { matches: boolean };
}): PopOutKind | null {
  if (win.documentPictureInPicture) return 'document';
  if (win.matchMedia?.('(pointer: fine)').matches) return 'video';
  return null;
}

/**
 * What to do so the video plays exactly while the mix does. The picture-in-picture
 * window's button plays and pauses the video, so the page follows the video's events;
 * this says when they already agree, so neither side echoes the other.
 */
export function videoAction(videoPaused: boolean, playerPlaying: boolean): 'play' | 'pause' | null {
  if (videoPaused && playerPlaying) return 'play';
  if (!videoPaused && !playerPlaying) return 'pause';
  return null;
}

/** `text` cut to fit `maxWidth`, ending in an ellipsis if cut. `measure` gives a string's width. */
export function fitText(text: string, maxWidth: number, measure: (s: string) => number): string {
  if (measure(text) <= maxWidth) return text;
  let end = text.length;
  while (end > 0 && measure(`${text.slice(0, end).trimEnd()}…`) > maxWidth) end--;
  return end > 0 ? `${text.slice(0, end).trimEnd()}…` : '';
}
