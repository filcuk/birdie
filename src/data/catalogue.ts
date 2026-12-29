// Everything the user can add to the mix, grouped by category. A voice can be
// listed before it can be synthesised or recorded; `SOUNDS` in sounds.ts holds
// the ones the engine can actually play.

export type CategoryId = 'wind' | 'trees' | 'water' | 'birds' | 'frogs' | 'insects';

export interface Category {
  id: CategoryId;
  name: string;
}

/** Fixed order: visualiser stacking and legend follow it. Colours live in CSS (`--cat-<id>`). */
export const CATEGORIES: Category[] = [
  { id: 'wind', name: 'Wind' },
  { id: 'trees', name: 'Trees' },
  { id: 'water', name: 'Water' },
  { id: 'birds', name: 'Birds' },
  { id: 'frogs', name: 'Frogs' },
  { id: 'insects', name: 'Insects' },
];

/** `bed` plays continuously (level only); `call` comes and goes (level and frequency). */
export type VoiceKind = 'bed' | 'call';

export interface Voice {
  id: string;
  category: CategoryId;
  /** Optional sub-group, for example the bird species. */
  group?: string;
  name: string;
  kind: VoiceKind;
}

const v = (category: CategoryId, kind: VoiceKind, name: string, group?: string): Voice => {
  const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const id = [category, group && slug(group), slug(name)].filter(Boolean).join('-');
  return { id, category, kind, name, group };
};

const bird = (species: string, ...voices: [VoiceKind, string][]) =>
  voices.map(([kind, name]) => v('birds', kind, name, species));

export const VOICES: Voice[] = [
  v('wind', 'bed', 'Breeze'),
  v('wind', 'bed', 'Gusts'),
  v('wind', 'bed', 'Whistling'),
  v('wind', 'bed', 'Howling'),

  v('trees', 'bed', 'Rustling leaves'),
  v('trees', 'bed', 'Swaying branches'),
  v('trees', 'call', 'Creaking wood'),
  v('trees', 'call', 'Falling leaves'),

  v('water', 'bed', 'Rushing stream'),
  v('water', 'bed', 'Trickle'),
  v('water', 'bed', 'Babbling brook'),
  v('water', 'bed', 'Lake shore'),
  v('water', 'bed', 'Waterfall'),
  v('water', 'bed', 'Light rain'),
  v('water', 'bed', 'Rain on leaves'),
  v('water', 'call', 'Dripping'),

  ...bird('Blackbird', ['call', 'Chirp'], ['call', 'Song']),
  ...bird('Robin', ['call', 'Chirp'], ['call', 'Song']),
  ...bird('Great tit', ['call', 'Chirp'], ['call', 'Song']),
  ...bird('Chaffinch', ['call', 'Chirp'], ['call', 'Song']),
  ...bird('Wren', ['call', 'Chirp'], ['call', 'Song']),
  ...bird('Woodpecker', ['call', 'Call'], ['call', 'Drumming']),

  v('frogs', 'call', 'Croak'),
  v('frogs', 'call', 'Chirp'),
  v('frogs', 'call', 'Trill'),
  v('frogs', 'call', 'Bellow'),
  v('frogs', 'call', 'Squeak'),
  v('frogs', 'call', 'Ticking'),
  v('frogs', 'call', 'Shriek'),

  v('insects', 'bed', 'Crickets'),
  v('insects', 'bed', 'Cicadas'),
  v('insects', 'call', 'Bumblebee'),
  v('insects', 'call', 'Grasshopper'),
];

export const VOICES_BY_ID = new Map(VOICES.map((voice) => [voice.id, voice]));

export const voiceLabel = (voice: Voice) => (voice.group ? `${voice.group} · ${voice.name}` : voice.name);
