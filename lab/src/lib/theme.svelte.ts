// Colours for the viewer's canvases, light and dark. Validated with the dataviz palette checks
// against the card colours in app.css (--card): the waveform pair as an ordinal ramp, the
// spectrogram as a one-hue sequential ramp that starts at the card and grows away from it, the
// series (one per sound compared, at most four) as categorical slots in their fixed order. On the
// light card three of the series fall below 3:1, so the spectrum chart labels its lines and has a
// table. The ratings, 1 (Bad) to 5 (Perfect), are an ordinal ramp of the same blue, each step
// with the ink that reads best on it.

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
  /** One colour per sound compared, by slot: blue, orange, aqua, yellow. */
  series: string[];
  /** Ratings 1 to 5, and the ink for a digit on each. */
  ratings: string[];
  ratingInk: string[];
}

const LIGHT: ChartColours = {
  surface: '#ffffff',
  peak: '#84b9f3',
  rms: '#1757ac',
  grid: '#d5dad6',
  spectrum: ['#ffffff', '#cce3fd', '#9dc8f7', '#6aabf1', '#338ced', '#2370cd', '#1757ac', '#0e3d7e'],
  series: ['#257de0', '#f47230', '#00b894', '#f2a600'],
  ratings: ['#84b9f3', '#519ced', '#257de0', '#1b64be', '#0f4a96'],
  ratingInk: ['#1c211e', '#1c211e', '#ffffff', '#ffffff', '#ffffff'],
};

const DARK: ChartColours = {
  surface: '#1f2421',
  peak: '#1757ac',
  rms: '#84b9f3',
  grid: '#39403b',
  spectrum: ['#1f2421', '#0e3d7e', '#1757ac', '#2370cd', '#338ced', '#6aabf1', '#9dc8f7', '#cce3fd'],
  series: ['#338ced', '#e76624', '#00a888', '#d28e05'],
  ratings: ['#1757ac', '#2370cd', '#338ced', '#6aabf1', '#9dc8f7'],
  ratingInk: ['#ffffff', '#ffffff', '#161917', '#161917', '#161917'],
};

export const colours = (): ChartColours => (theme.dark ? DARK : LIGHT);
