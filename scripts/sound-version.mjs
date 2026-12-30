// A short fingerprint of everything that shapes the generated sounds and the list of clips.
// Compositions carry it, so a replay can tell whether the sounds have changed since.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'src');

export function soundVersion(src = SRC) {
  const synth = readdirSync(resolve(src, 'synth')).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));
  const files = [...synth.sort().map((f) => `synth/${f}`), 'data/sounds.ts', 'data/recordings.json', 'data/material.json'];
  const sum = createHash('sha256');
  // Line endings differ between checkouts of the same version.
  for (const f of files) sum.update(`${f}\n${readFileSync(resolve(src, f), 'utf8').replaceAll('\r\n', '\n')}\n`);
  return sum.digest('hex').slice(0, 12);
}
