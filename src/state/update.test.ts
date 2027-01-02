import { describe, expect, it } from 'vitest';
import { shouldApplyUpdate } from './update';

const facts = { available: true, playing: false, visible: true };

describe('shouldApplyUpdate', () => {
  it('applies a waiting version when nothing is playing and the app is on screen', () => {
    expect(shouldApplyUpdate(facts)).toBe(true);
  });

  it('never interrupts playback', () => {
    expect(shouldApplyUpdate({ ...facts, playing: true })).toBe(false);
  });

  it('waits until the app is back on screen', () => {
    expect(shouldApplyUpdate({ ...facts, visible: false })).toBe(false);
  });

  it('does nothing without a new version', () => {
    expect(shouldApplyUpdate({ ...facts, available: false })).toBe(false);
  });
});
