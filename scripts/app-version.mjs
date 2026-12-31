// The app's version: the latest git tag, for example "v0.2.1", or null without one.
// The container build has no git history, so it is told in BIRDIE_VERSION.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

export function appVersion() {
  if (process.env.BIRDIE_VERSION) return process.env.BIRDIE_VERSION;
  try {
    const options = { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] };
    return execFileSync('git', ['describe', '--tags', '--abbrev=0'], options).trim() || null;
  } catch {
    return null;
  }
}
