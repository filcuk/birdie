import { mount } from 'svelte';
import App from './App.svelte';
import './app.css';
import { reload } from './lib/lab.svelte';

const app = mount(App, { target: document.getElementById('app')! });

// Agents writing rounds, scores or audio while the lab is open.
import.meta.hot?.on('lab:data', () => void reload());

export default app;
