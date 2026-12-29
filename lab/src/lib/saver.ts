// Saving the listener's feedback. Each control changes the data at once; the server gets it a
// moment later, one request at a time. What fails goes along with the next change.

export type Post = (body: unknown) => Promise<void>;

const DELAY_MS = 600;

export class Saver {
  private waiting = new Map<string, { body: () => unknown; timer: ReturnType<typeof setTimeout> }>();
  private failed = new Map<string, () => unknown>();
  private sending = Promise.resolve();

  constructor(
    private readonly post: Post,
    private readonly status: (text: string) => void,
  ) {}

  /** Queues the latest state of one entry; `body` is read when it is sent. */
  save(key: string, body: () => unknown) {
    clearTimeout(this.waiting.get(key)?.timer);
    for (const [k, b] of this.failed) if (k !== key) this.queue(k, b);
    this.failed.clear();
    this.queue(key, body);
  }

  /** Sends everything waiting now, for example before leaving the page. */
  flush(): Promise<void> {
    for (const key of [...this.waiting.keys()]) this.send(key);
    return this.sending;
  }

  private queue(key: string, body: () => unknown) {
    this.waiting.set(key, { body, timer: setTimeout(() => this.send(key), DELAY_MS) });
  }

  private send(key: string) {
    const entry = this.waiting.get(key);
    if (!entry) return;
    clearTimeout(entry.timer);
    this.waiting.delete(key);
    this.status('Saving…');
    this.sending = this.sending.then(async () => {
      try {
        await this.post(entry.body());
        if (!this.waiting.size && !this.failed.size) this.status('Saved');
      } catch {
        this.status('Not saved: is "npm run lab" still running? Change anything to try again.');
        this.failed.set(key, entry.body);
      }
    });
  }
}

export const postFeedback: Post = async (body) => {
  const res = await fetch('/api/feedback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    keepalive: true,
  });
  if (!res.ok) throw new Error(await res.text());
};
