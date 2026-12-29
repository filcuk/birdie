// The sound lab's local server, as a Vite plugin: lab data, saving the listener's feedback, the
// audio of every round and the real recordings the sounds are measured against. Reachable from
// this computer only.
import { createReadStream, existsSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const LAB = dirname(fileURLToPath(import.meta.url));
const AUDIO = resolve(LAB, '..', 'input', 'rounds');
const REFERENCE = resolve(LAB, '..', 'input', 'reference');
const TYPES = { '.ogg': 'audio/ogg', '.oga': 'audio/ogg', '.wav': 'audio/wav', '.flac': 'audio/flac', '.mp3': 'audio/mpeg' };
const FEEDBACK = process.env.LAB_FEEDBACK ?? join(LAB, 'feedback.json');
/** Files the agent writes; the page reloads its data when they change. Feedback is the page's own. */
const WATCHED = ['rounds.json', 'scores.json', 'critic.json', 'NOTES.md'].map((f) => resolve(LAB, f));

const json = (file) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {});

const audioType = (name) => TYPES[name.slice(name.lastIndexOf('.')).toLowerCase()];

/** The critic's ranges of the real recordings per kind, from its caches beside the folders. */
function ranges() {
  if (!existsSync(REFERENCE)) return {};
  return Object.fromEntries(
    readdirSync(REFERENCE)
      .filter((f) => f.endsWith('.critic.json'))
      .map((f) => [f.slice(0, -'.critic.json'.length), json(join(REFERENCE, f)).ranges ?? {}]),
  );
}

/** Real recordings by kind: the files directly in each folder of input/reference. */
function references() {
  if (!existsSync(REFERENCE)) return {};
  return Object.fromEntries(
    readdirSync(REFERENCE, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => [d.name, readdirSync(join(REFERENCE, d.name)).filter(audioType).sort()])
      .filter(([, files]) => files.length),
  );
}

function everything() {
  const { sounds, rounds } = json(join(LAB, 'rounds.json'));
  const audio = Object.fromEntries(rounds.map(({ n }) => {
    const dir = join(AUDIO, String(n));
    return [n, existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.ogg')).map((f) => f.slice(0, -4)) : []];
  }));
  return {
    sounds,
    rounds,
    audio,
    scores: json(join(LAB, 'scores.json')),
    critic: json(join(LAB, 'critic.json')),
    feedback: json(FEEDBACK),
    notes: readFileSync(join(LAB, 'NOTES.md'), 'utf8'),
    references: references(),
    ranges: ranges(),
  };
}

/** Saves one entry: the note on a round, or the rating, note and done mark of one sound in it. */
function save({ round, sound, rating, done, note }) {
  const { sounds, rounds } = json(join(LAB, 'rounds.json'));
  if (!rounds.some((r) => r.n === round) || (sound !== undefined && !Object.hasOwn(sounds, sound))) throw new Error('Unknown round or sound');
  const text = String(note ?? '').trim().slice(0, 10_000);
  const all = json(FEEDBACK);
  const entry = (all[round] ??= { note: '', sounds: {} });
  if (sound === undefined) entry.note = text;
  else {
    const kept = {
      ...(Number.isInteger(rating) && rating >= 1 && rating <= 5 && { rating }),
      ...(typeof done === 'boolean' && { done }),
      ...(text && { note: text }),
    };
    if (Object.keys(kept).length) entry.sounds[sound] = kept;
    else delete entry.sounds[sound];
  }
  // Written beside it first, so a crash cannot leave half a file.
  writeFileSync(`${FEEDBACK}.tmp`, `${JSON.stringify(all, null, 2)}\n`);
  renameSync(`${FEEDBACK}.tmp`, FEEDBACK);
}

function sendAudio(req, res, file) {
  const size = statSync(file).size;
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
  const start = range ? Number(range[1]) : 0;
  const end = Math.min(range?.[2] ? Number(range[2]) : size - 1, size - 1);
  if (start > end) return res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
  res.writeHead(range ? 206 : 200, {
    'Content-Type': audioType(file),
    'Content-Length': end - start + 1,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-cache',
    ...(range && { 'Content-Range': `bytes ${start}-${end}/${size}` }),
  });
  createReadStream(file, { start, end }).pipe(res);
}

/** Other websites open in the browser must not reach the lab, even through a renamed host. */
function local(req) {
  const host = (req.headers.host ?? '').replace(/:\d+$/, '');
  const origin = req.headers.origin;
  return ['localhost', '127.0.0.1'].includes(host) && (!origin || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin));
}

async function handle(req, res) {
  const send = (status, type, body) => res.writeHead(status, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store' }).end(body);
  try {
    if (!local(req)) return send(403, 'text/plain', 'Forbidden');
    const { pathname } = new URL(req.url, 'http://localhost');
    if (req.method === 'POST' && pathname === '/api/feedback') {
      if (req.headers['content-type'] !== 'application/json') return send(415, 'text/plain', 'JSON only');
      let body = '';
      for await (const chunk of req.setEncoding('utf8')) {
        body += chunk;
        if (body.length > 50_000) return send(413, 'text/plain', 'Too long');
      }
      save(JSON.parse(body));
      return send(200, 'application/json', '{}');
    }
    if (req.method !== 'GET') return send(405, 'text/plain', 'Not allowed');
    if (pathname === '/api/data') return send(200, 'application/json', JSON.stringify(everything()));
    const audio = /^\/api\/audio\/(\d+)\/([a-z-]+)\.ogg$/.exec(pathname);
    const file = audio && join(AUDIO, audio[1], `${audio[2]}.ogg`);
    if (file && existsSync(file)) return sendAudio(req, res, file);
    // Only names the listing has, so no path can lead out of the folder.
    const ref = /^\/api\/reference\/([^/]+)\/([^/]+)$/.exec(pathname);
    if (ref) {
      const [kind, name] = [decodeURIComponent(ref[1]), decodeURIComponent(ref[2])];
      if (references()[kind]?.includes(name)) return sendAudio(req, res, join(REFERENCE, kind, name));
    }
    send(404, 'text/plain', 'Not found');
  } catch (error) {
    send(400, 'text/plain', String(error.message));
  }
}

export function labApi() {
  return {
    name: 'birdie-lab-api',
    configureServer(server) {
      server.watcher.add([...WATCHED, AUDIO]);
      let timer;
      const changed = (file) => {
        const path = resolve(file);
        if (!WATCHED.includes(path) && !path.startsWith(AUDIO)) return;
        // A round writes many files at once: tell the page once they are done.
        clearTimeout(timer);
        timer = setTimeout(() => server.ws.send({ type: 'custom', event: 'lab:data' }), 400);
      };
      for (const event of ['add', 'change', 'unlink']) server.watcher.on(event, changed);
      server.middlewares.use((req, res, next) => (req.url?.startsWith('/api/') ? handle(req, res) : next()));
    },
  };
}
