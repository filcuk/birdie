// Pure summary of a lock-screen test session.

export interface Heartbeat {
  /** Wall clock, ms since epoch. */
  wall: number;
  /** AudioContext.currentTime, seconds. */
  audio: number;
  /** AudioContext.state. */
  state: string;
  /** document.visibilityState === 'visible'. */
  visible: boolean;
  /** Seconds of calls still queued ahead, measured before the refill. */
  lead: number;
  /** Paused by the user (play/pause button or lock-screen control). */
  paused: boolean;
}

export type Verdict = 'pass' | 'fail' | 'too short' | 'no data';

export interface Summary {
  wallSeconds: number;
  audioSeconds: number;
  /** Wall time minus audio time; grows when the audio clock stalls. */
  driftSeconds: number;
  hiddenSeconds: number;
  maxGapSeconds: number;
  minLeadSeconds: number;
  notRunningBeats: number;
  beats: number;
  verdict: Verdict;
}

export const PASS_SECONDS = 30 * 60;
export const MAX_DRIFT_SECONDS = 5;

export function summarize(beats: readonly Heartbeat[]): Summary {
  const empty: Summary = {
    wallSeconds: 0,
    audioSeconds: 0,
    driftSeconds: 0,
    hiddenSeconds: 0,
    maxGapSeconds: 0,
    minLeadSeconds: 0,
    notRunningBeats: 0,
    beats: beats.length,
    verdict: 'no data',
  };
  if (beats.length < 2) return empty;

  // Time spent paused by the user is left out of every figure.
  let wallSeconds = 0;
  let audioSeconds = 0;
  let hiddenSeconds = 0;
  let maxGapSeconds = 0;
  for (let i = 1; i < beats.length; i++) {
    const prev = beats[i - 1];
    if (prev.paused) continue;
    const gap = (beats[i].wall - prev.wall) / 1000;
    wallSeconds += gap;
    audioSeconds += beats[i].audio - prev.audio;
    maxGapSeconds = Math.max(maxGapSeconds, gap);
    if (!prev.visible) hiddenSeconds += gap;
  }

  // The first beat is taken right after start, before anything is queued.
  const active = beats.filter((b) => !b.paused);
  const leads = beats.slice(1).filter((b) => !b.paused).map((b) => b.lead);
  const minLeadSeconds = leads.length ? Math.min(...leads) : 0;
  const notRunningBeats = active.filter((b) => b.state !== 'running').length;
  const driftSeconds = wallSeconds - audioSeconds;

  const healthy = driftSeconds < MAX_DRIFT_SECONDS && minLeadSeconds > 0 && notRunningBeats === 0;
  const verdict: Verdict = !healthy ? 'fail' : hiddenSeconds < PASS_SECONDS ? 'too short' : 'pass';

  return {
    wallSeconds,
    audioSeconds,
    driftSeconds,
    hiddenSeconds,
    maxGapSeconds,
    minLeadSeconds,
    notRunningBeats,
    beats: beats.length,
    verdict,
  };
}
