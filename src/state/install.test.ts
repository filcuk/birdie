import { describe, expect, it } from 'vitest';
import { installWay } from './install';

const firefoxAndroid = 'Mozilla/5.0 (Android 17; Mobile; rv:162.0) Gecko/162.0 Firefox/162.0';
const firefoxDesktop = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:162.0) Gecko/20100101 Firefox/162.0';
const chromeAndroid = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
const facts = { installed: false, dismissed: false, offered: false, userAgent: firefoxAndroid };

describe('installWay', () => {
  it('points at the menu in Firefox on Android', () => {
    expect(installWay(facts)).toBe('menu');
  });

  it('opens the dialog where the browser offers it, and only then', () => {
    expect(installWay({ ...facts, userAgent: chromeAndroid })).toBe(null);
    expect(installWay({ ...facts, userAgent: chromeAndroid, offered: true })).toBe('prompt');
  });

  it('says nothing where it cannot be installed', () => {
    expect(installWay({ ...facts, userAgent: firefoxDesktop })).toBe(null);
  });

  it('says nothing once installed or closed', () => {
    expect(installWay({ ...facts, installed: true, offered: true })).toBe(null);
    expect(installWay({ ...facts, dismissed: true, offered: true })).toBe(null);
  });
});
