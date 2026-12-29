// Lock-screen title and play/pause through the Media Session API.

export interface MediaControls {
  play: () => void;
  pause: () => void;
}

const supported = () => typeof navigator !== 'undefined' && 'mediaSession' in navigator;

export function setupMediaSession(title: string, controls: MediaControls) {
  if (!supported()) return;
  navigator.mediaSession.metadata = new MediaMetadata({ title, artist: 'Birdie' });
  const handlers: [MediaSessionAction, () => void][] = [
    ['play', controls.play],
    ['pause', controls.pause],
    ['stop', controls.pause],
  ];
  for (const [action, handler] of handlers) {
    try {
      navigator.mediaSession.setActionHandler(action, handler);
    } catch {
      // Action not supported by this browser.
    }
  }
}

export function setMediaTitle(title: string) {
  if (supported() && navigator.mediaSession.metadata) navigator.mediaSession.metadata.title = title;
}

export function setPlaybackState(state: MediaSessionPlaybackState) {
  if (supported()) navigator.mediaSession.playbackState = state;
}
