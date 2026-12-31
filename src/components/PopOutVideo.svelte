<script lang="ts">
  // The miniplayer as a muted video of a canvas, for browsers that pop out only video
  // (Firefox). The browser's picture-in-picture window plays and pauses the video, and the
  // mix follows. The video has no sound, so the media controls stay with the keep-alive tone.
  import { onMount } from 'svelte';
  import { player } from '../state/player.svelte';
  import { MINI_SIZE, fitText, videoAction } from './miniplayer-canvas';
  import { METER_ZONES, SILENT_METER, meterHeight, meterStep, type MeterBar } from './visualiser';

  /** How often the picture is redrawn. Browsers slow it to about once a second in a background tab. */
  const DRAW_MS = 250;

  let video: HTMLVideoElement;
  /** What the page itself last asked of the video, so its own play and pause are not taken as the user's. */
  let pending: 'play' | 'pause' | null = null;
  let pauseTimer: ReturnType<typeof setTimeout> | undefined;

  function statusText() {
    if (player.status === 'loading') return 'Loading…';
    if (!player.playing) return 'Paused';
    return player.muted ? 'Playing, muted' : 'Playing';
  }

  function zoneColour(db: number, colour: (name: string) => string) {
    if (db >= METER_ZONES.red) return colour('--critical');
    if (db >= METER_ZONES.amber) return colour('--warning');
    return colour('--good');
  }

  function playVideo() {
    pending = 'play';
    return video.play().catch(() => (pending = null));
  }

  /** Brings the video in line with the mix. A pause waits for the picture to show "Paused" first. */
  function sync() {
    clearTimeout(pauseTimer);
    const action = videoAction(video.paused, player.playing);
    if (action === 'play') void playVideo();
    else if (action === 'pause') {
      pauseTimer = setTimeout(() => {
        if (videoAction(video.paused, player.playing) !== 'pause') return;
        pending = 'pause';
        video.pause();
      }, DRAW_MS * 2);
    }
  }

  /** The video was played or paused: by the page (ignored) or from the picture-in-picture window. */
  function follow() {
    const state = video.paused ? 'pause' : 'play';
    if (pending === state) {
      pending = null;
      return;
    }
    pending = null;
    if (videoAction(video.paused, player.playing)) void player.toggle();
  }

  onMount(() => {
    const canvas = document.createElement('canvas');
    canvas.width = MINI_SIZE.width;
    canvas.height = MINI_SIZE.height;
    const ctx = canvas.getContext('2d')!;
    let bars: MeterBar[] = [SILENT_METER, SILENT_METER];
    let last = performance.now();

    const draw = () => {
      const now = performance.now();
      const seconds = Math.min(1, Math.max(0, now - last) / 1000);
      last = now;
      const peaks = player.engine.peaks();
      bars = bars.map((bar, i) => meterStep(bar, peaks[i] ?? 0, seconds));

      const style = getComputedStyle(document.documentElement);
      const colour = (name: string) => style.getPropertyValue(name).trim();
      const { width, height } = MINI_SIZE;
      const pad = 32;
      ctx.fillStyle = colour('--surface-1');
      ctx.fillRect(0, 0, width, height);

      // Play state: the square key of PlayButton, with its lamp and the symbol it shows.
      const r = 48;
      const cx = pad + r;
      const top = 40;
      ctx.fillStyle = colour('--surface-3');
      ctx.beginPath();
      ctx.roundRect(pad, top, 2 * r, 2 * r, 16);
      ctx.fill();
      ctx.fillStyle =
        player.status === 'loading' ? colour('--warning') : player.playing ? colour('--good') : colour('--text-secondary');
      ctx.beginPath();
      ctx.roundRect(cx - 22, top + 14, 44, 11, 5);
      ctx.fill();
      // The symbol sits a little low, below the lamp; the text is centred on the key.
      const cy = top + r + 10;
      const textY = top + r;
      ctx.fillStyle = colour('--text-primary');
      if (player.playing) {
        ctx.fillRect(cx - 16, cy - 20, 11, 40);
        ctx.fillRect(cx + 5, cy - 20, 11, 40);
      } else {
        ctx.beginPath();
        ctx.moveTo(cx - 12, cy - 22);
        ctx.lineTo(cx + 22, cy);
        ctx.lineTo(cx - 12, cy + 22);
        ctx.closePath();
        ctx.fill();
      }

      const x = cx + r + 28;
      const textWidth = width - x - pad;
      ctx.textBaseline = 'middle';
      ctx.fillStyle = colour('--text-primary');
      ctx.font = '600 40px system-ui, sans-serif';
      ctx.fillText(fitText(player.mixName, textWidth, (s) => ctx.measureText(s).width), x, textY - 22);
      ctx.fillStyle = colour('--text-secondary');
      ctx.font = '28px system-ui, sans-serif';
      ctx.fillText(statusText(), x, textY + 24);

      // The two master meter bars, laid flat.
      const barWidth = width - 2 * pad;
      bars.forEach((bar, i) => {
        const y = 172 + i * 26;
        ctx.fillStyle = colour('--surface-3');
        ctx.fillRect(pad, y, barWidth, 16);
        ctx.fillStyle = zoneColour(bar.level, colour);
        ctx.fillRect(pad, y, barWidth * meterHeight(bar.level), 16);
        if (bar.held > bar.level) {
          ctx.fillStyle = colour('--text-secondary');
          ctx.fillRect(pad + barWidth * meterHeight(bar.held) - 2, y, 4, 16);
        }
      });
    };

    draw();
    const stream = canvas.captureStream();
    video.srcObject = stream;
    // Played once even while the mix is paused, so the video has a picture to pop out.
    void playVideo().then(sync);
    const timer = setInterval(draw, DRAW_MS);
    return () => {
      clearInterval(timer);
      clearTimeout(pauseTimer);
      for (const track of stream.getTracks()) track.stop();
      video.srcObject = null;
    };
  });

  $effect(() => {
    void player.playing;
    if (video?.srcObject) sync();
  });
</script>

<video bind:this={video} muted playsinline width={MINI_SIZE.width / 2} height={MINI_SIZE.height / 2} onplay={follow} onpause={follow}></video>

<style>
  video {
    display: block;
    width: 100%;
    height: auto;
    border-radius: 0.4rem;
    background: var(--surface-1);
  }
</style>
