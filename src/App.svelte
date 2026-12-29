<script lang="ts">
  // Temporary dev page for listening to the engine. Replaced by the real interface in plan step 4.
  import { AudioEngine, type EngineState, type OutputRoute } from './audio/engine';
  import { SOUNDS } from './data/sounds';

  const defaults: Record<string, number> = {
    wind: 40,
    rustle: 30,
    water: 0,
    'bird-high': 60,
    'bird-low': 40,
    frog: 0,
  };

  let route: OutputRoute = $state('element');
  let values: Record<string, number> = $state({ ...defaults });
  let master = $state(80);
  let engineState: EngineState = $state('stopped');
  let error = $state('');
  let engine: AudioEngine | null = null;

  function getEngine() {
    if (!engine) {
      engine = new AudioEngine(SOUNDS, {
        route,
        title: 'Birdie (dev)',
        onStateChange: (s) => (engineState = s),
      });
      engine.setMaster(master);
      for (const [id, v] of Object.entries(values)) engine.setValue(id, v);
    }
    return engine;
  }

  async function toggle() {
    error = '';
    try {
      await getEngine().toggle();
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
  }

  async function reset() {
    await engine?.close();
    engine = null;
  }

  function setValue(id: string, v: number) {
    values[id] = v;
    engine?.setValue(id, v);
  }

  function setMaster(v: number) {
    master = v;
    engine?.setMaster(v);
  }
</script>

<main>
  <h1>Birdie engine (dev)</h1>
  <p>Generated stand-in sounds. Recordings come in a later step.</p>

  <fieldset disabled={engineState !== 'stopped'}>
    <legend>Output route</legend>
    <label><input type="radio" bind:group={route} value="element" /> Through an audio element</label>
    <label><input type="radio" bind:group={route} value="direct" /> Direct to output</label>
  </fieldset>

  <div class="buttons">
    <button onclick={toggle} disabled={engineState === 'loading'}>
      {engineState === 'playing' ? 'Pause' : engineState === 'loading' ? 'Loading…' : 'Play'}
    </button>
    {#if engineState !== 'stopped'}<button onclick={reset}>Stop</button>{/if}
  </div>
  {#if error}<p class="error">{error}</p>{/if}

  <label class="slider">
    <span>Master</span>
    <input type="range" min="0" max="100" value={master} oninput={(e) => setMaster(+e.currentTarget.value)} />
    <output>{master}</output>
  </label>

  {#each SOUNDS as sound (sound.id)}
    <label class="slider">
      <span>{sound.name}</span>
      <input
        type="range"
        min="0"
        max="100"
        value={values[sound.id]}
        oninput={(e) => setValue(sound.id, +e.currentTarget.value)}
      />
      <output>{values[sound.id]}</output>
    </label>
  {/each}
</main>

<style>
  :global(body) {
    font-family: system-ui, sans-serif;
    margin: 0;
    line-height: 1.4;
  }
  main {
    max-width: 36rem;
    margin: 0 auto;
    padding: 1rem;
  }
  fieldset label {
    display: block;
    padding: 0.4rem 0;
  }
  .buttons {
    display: flex;
    gap: 0.5rem;
    margin: 1rem 0;
  }
  button {
    font-size: 1.1rem;
    padding: 0.7rem 1.2rem;
  }
  .error {
    color: #c0392b;
  }
  .slider {
    display: grid;
    grid-template-columns: 10rem 1fr 2.5rem;
    align-items: center;
    gap: 0.5rem;
    padding: 0.4rem 0;
  }
  output {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
</style>
