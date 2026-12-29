// Colours for the viewer's canvases, light and dark. Validated with the dataviz palette checks
// against the card colours in app.css (--card): the waveform pair as an ordinal ramp, the
// spectrogram as a one-hue sequential ramp that starts at the card and grows away from it.

const query = matchMedia('(prefers-color-scheme: dark)');

export const theme = $state({ dark: query.matches });

query.addEventListener('change', (e) => (theme.dark = e.matches));

export interface ChartColours {
  /** The card behind the charts. */
  surface: string;
  /** Peak envelope of the waveform. */
  peak: string;
  /** RMS envelope, drawn over the peaks. */
  rms: string;
  /** Grid lines. */
  grid: string;
  /** Quiet to loud. */
  spectrum: string[];
}

const LIGHT: ChartColours = {
  surface: '#ffffff',
  peak: '#84b9f3',
  rms: '#1757ac',
  grid: '#d5dad6',
  spectrum: ['#ffffff', '#cce3fd', '#9dc8f7', '#6aabf1', '#338ced', '#2370cd', '#1757ac', '#0e3d7e'],
};

const DARK: ChartColours = {
  surface: '#1f2421',
  peak: '#1757ac',
  rms: '#84b9f3',
  grid: '#39403b',
  spectrum: ['#1f2421', '#0e3d7e', '#1757ac', '#2370cd', '#338ced', '#6aabf1', '#9dc8f7', '#cce3fd'],
};

export const colours = (): ChartColours => (theme.dark ? DARK : LIGHT);
