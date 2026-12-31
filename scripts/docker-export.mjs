// Builds the container image and saves it to a file for `docker load`.
// Tagged `latest` plus the latest git tag, if there is one.
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { appVersion } from './app-version.mjs';

const IMAGE = 'ghcr.io/filcuk/birdie';
const cwd = fileURLToPath(new URL('..', import.meta.url));

function git(...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function docker(...args) {
  const { status, error } = spawnSync('docker', args, { cwd, stdio: 'inherit' });
  if (error) console.error(`Could not run docker: ${error.message}`);
  if (status !== 0) process.exit(status || 1);
}

// The tag itself, whatever the environment says.
delete process.env.BIRDIE_VERSION;
const version = appVersion();
// For the build, which has no git history (docker-compose.yml).
if (version) process.env.BIRDIE_VERSION = version;
if (!version) {
  console.warn('No git tag found: exporting as latest only.');
} else {
  if (git('rev-parse', `${version}^{commit}`) !== git('rev-parse', 'HEAD')) {
    console.warn(`Warning: there are commits after ${version}; the image will include them.`);
  }
  if (git('status', '--porcelain')) {
    console.warn(`Warning: there are uncommitted changes; the image will differ from ${version}.`);
  }
}

const tags = [`${IMAGE}:latest`];
docker('compose', 'build');
if (version) {
  tags.push(`${IMAGE}:${version}`);
  docker('tag', tags[0], tags[1]);
}

const file = `birdie-${version ?? 'latest'}.tar`;
docker('save', '-o', file, ...tags);
console.log(`Saved ${tags.join(' and ')} to ${file}`);
