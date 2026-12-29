import { mount } from 'svelte';
import App from './App.svelte';
import './app.css';
import { reload } from './lib/lab.svelte';
import { forgetTracks } from './lib/tracks';

const app = mount(App, { target: document.getElementById('app')! });

// Agents writing rounds, scores or audio while the lab is open.
import.meta.hot?.on('lab:data', () => {
  forgetTracks();
  void reload();
});

export default app;
