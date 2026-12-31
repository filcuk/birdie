// Whether to suggest installing the app, and how. Pure, so it can be tested; InstallHint shows it.

/** `prompt`: the browser lets the page open its install dialog. `menu`: only the browser's own menu can install it. */
export type InstallWay = 'prompt' | 'menu';

export interface InstallFacts {
  /** Running as the installed app already. */
  installed: boolean;
  /** The hint was closed before. */
  dismissed: boolean;
  /** The browser offered its install dialog (`beforeinstallprompt`; Chrome and its relatives). */
  offered: boolean;
  userAgent: string;
}

/** How to suggest it, or null to say nothing: there is no use pointing at a menu that may not have it. */
export function installWay({ installed, dismissed, offered, userAgent }: InstallFacts): InstallWay | null {
  if (installed || dismissed) return null;
  if (offered) return 'prompt';
  return /\bAndroid\b/.test(userAgent) && /\bFirefox\/\d/.test(userAgent) ? 'menu' : null;
}
