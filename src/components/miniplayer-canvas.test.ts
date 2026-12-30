import { describe, expect, it } from 'vitest';
import { fitText, popOutKind, videoAction } from './miniplayer-canvas';

const media = (fine: boolean) => (query: string) => ({ matches: query === '(pointer: fine)' && fine });

describe('popOutKind', () => {
  it('prefers a real window where there is Document Picture-in-Picture', () => {
    expect(popOutKind({ documentPictureInPicture: {}, matchMedia: media(true) })).toBe('document');
  });
  it('falls back to a video on desktops', () => {
    expect(popOutKind({ matchMedia: media(true) })).toBe('video');
  });
  it('offers nothing on touch screens', () => {
    expect(popOutKind({ matchMedia: media(false) })).toBeNull();
    expect(popOutKind({})).toBeNull();
  });
});

describe('videoAction', () => {
  it('plays or pauses the video to match the mix', () => {
    expect(videoAction(true, true)).toBe('play');
    expect(videoAction(false, false)).toBe('pause');
  });
  it('does nothing once they agree, so neither echoes the other', () => {
    expect(videoAction(false, true)).toBeNull();
    expect(videoAction(true, false)).toBeNull();
  });
});

describe('fitText', () => {
  const measure = (s: string) => s.length;
  it('keeps text that fits', () => {
    expect(fitText('Forest', 6, measure)).toBe('Forest');
  });
  it('cuts with an ellipsis, without a space before it', () => {
    expect(fitText('Pond at dusk', 6, measure)).toBe('Pond…');
  });
  it('gives nothing when not even the ellipsis fits', () => {
    expect(fitText('Forest', 0, measure)).toBe('');
  });
});
