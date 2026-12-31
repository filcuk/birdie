// Everything the user can add to the mix. The mix is made of *groups* (a bird
// species, a kind of water or human-made sound, or a whole category such as Wind); each group holds
// *voices* (Robin: Song, Alarm call; Wind: Breeze, Gusts, …). A voice can be listed before
// it can be played; `SOUNDS` in sounds.ts holds the ones the engine can play.

export type CategoryId = 'wind' | 'trees' | 'water' | 'birds' | 'frogs' | 'insects' | 'human';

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
  { id: 'human', name: 'Human-made' },
];

/** `bed` plays continuously (on or off); `call` comes and goes (off, low, moderate, frequent). */
export type VoiceKind = 'bed' | 'call';

export interface Voice {
  id: string;
  category: CategoryId;
  group: string;
  name: string;
  kind: VoiceKind;
}

/** Where a bird species lives; Add a sound lists birds by it once there is more than one. */
export type Origin = 'Europe' | 'East Africa';

export interface Group {
  id: string;
  category: CategoryId;
  name: string;
  voices: Voice[];
  /** Birds only. */
  origin?: Origin;
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');

/**
 * Kind and name of a voice. Its ID is the group's ID and the name as a slug, unless a third item
 * fixes the last part: renamed voices keep their ID, so saved mixes and recorded sessions still find them.
 */
type VoiceSpec = [VoiceKind, string] | [VoiceKind, string, string];

function group(category: CategoryId, name: string, id: string, voices: VoiceSpec[]): Group {
  return {
    id,
    category,
    name,
    voices: voices.map(([kind, voice, fixed]) => ({
      id: `${id}-${fixed ?? slug(voice)}`,
      category,
      group: id,
      name: voice,
      kind,
    })),
  };
}

/** A whole category as one group, for example Wind. */
const categoryGroup = (category: CategoryId, name: string, voices: VoiceSpec[]) =>
  group(category, name, category, voices);

const bird = (species: string, origin: Origin, voices: VoiceSpec[]): Group => ({
  ...group('birds', species, `birds-${slug(species)}`, voices),
  origin,
});

/** A kind of sound within a category: Running water, Rain, City, … (IDs `water-running`, `human-city`). */
const kind = (category: CategoryId, name: string, voices: VoiceSpec[]) =>
  group(category, name, `${category}-${slug(name.split(' ')[0])}`, voices);
const water = (name: string, voices: VoiceSpec[]) => kind('water', name, voices);

export const GROUPS: Group[] = [
  categoryGroup('wind', 'Wind', [
    // Was called Breeze; it keeps its ID.
    ['bed', 'Strong wind', 'breeze'],
    ['bed', 'Breeze', 'light-breeze'],
    ['bed', 'Gusts'],
    ['bed', 'Whistling'],
    ['bed', 'Howling'],
  ]),
  kind('wind', 'Storm', [
    ['call', 'Distant thunder'],
    ['call', 'Close thunder'],
    ['bed', 'Driving rain'],
  ]),
  categoryGroup('trees', 'Trees', [
    ['bed', 'Rustling leaves'],
    ['bed', 'Deep canopy'],
    ['bed', 'Swaying branches'],
    ['call', 'Creaking wood'],
  ]),
  // Water comes in very different kinds, so each is its own group.
  water('Running water', [
    ['bed', 'Stream'],
    ['bed', 'River'],
    ['bed', 'Trickle'],
    ['bed', 'Babbling brook'],
  ]),
  water('Shore', [
    ['bed', 'Lapping waves'],
    ['bed', 'Waves on rocks'],
  ]),
  water('Rain', [
    ['bed', 'Light rain'],
    ['bed', 'Rain on leaves'],
    ['call', 'Dripping'],
  ]),
  water('Waterfall', [
    ['bed', 'Waterfall'],
    ['bed', 'Cascades'],
  ]),
  bird('Blackbird', 'Europe', [
    ['call', 'Song'],
    ['call', 'Alarm call', 'chirp'],
  ]),
  bird('Robin', 'Europe', [
    ['call', 'Song'],
    ['call', 'Alarm call', 'chirp'],
  ]),
  bird('Great tit', 'Europe', [
    ['call', 'Song'],
    ['call', 'Call', 'chirp'],
  ]),
  bird('Chaffinch', 'Europe', [
    ['call', 'Song'],
    ['call', 'Call', 'chirp'],
  ]),
  bird('Wren', 'Europe', [
    ['call', 'Song'],
    ['call', 'Alarm call', 'chirp'],
  ]),
  bird('Mistle thrush', 'Europe', [['call', 'Song']]),
  bird('Song thrush', 'Europe', [['call', 'Song']]),
  bird('Black redstart', 'Europe', [['call', 'Song']]),
  bird('Chiffchaff', 'Europe', [['call', 'Song']]),
  bird('Marsh warbler', 'Europe', [['call', 'Song']]),
  bird('Cuckoo', 'Europe', [['call', 'Call']]),
  bird('Chough', 'Europe', [['call', 'Call']]),
  bird('Curlew', 'Europe', [['call', 'Call']]),
  bird('Barn owl', 'Europe', [['call', 'Screech', 'call']]),
  bird('Tawny owl', 'Europe', [['call', 'Hoots and calls', 'call']]),
  bird('Woodpecker', 'Europe', [
    ['call', 'Drumming'],
    ['call', 'Call'],
  ]),
  bird('White-browed robin-chat', 'East Africa', [['call', 'Song']]),
  bird('Red-chested cuckoo', 'East Africa', [['call', 'Call']]),
  bird('Black-headed gonolek', 'East Africa', [['call', 'Duet', 'song']]),
  categoryGroup('frogs', 'Frogs', [
    ['call', 'Croak'],
    ['call', 'Chirp'],
    ['call', 'Trill'],
    ['call', 'Bellow'],
    ['call', 'Squeak'],
    ['call', 'Ticking'],
    ['call', 'Shriek'],
  ]),
  categoryGroup('insects', 'Insects', [
    ['bed', 'Crickets'],
    ['bed', 'Cicadas'],
    ['call', 'Bumblebee'],
    ['call', 'Grasshopper'],
  ]),
  // Human-made sounds have little in common either, so each setting is its own group.
  kind('human', 'Camping', [
    ['bed', 'Campfire'],
    ['bed', 'Cooking pot'],
    ['bed', 'Rain on a tent'],
    ['call', 'Guitar'],
  ]),
  kind('human', 'Walking', [
    ['call', 'Gravel'],
    ['call', 'Snow'],
    ['call', 'Sand'],
    ['call', 'Road'],
    ['call', 'Dry leaves'],
    ['call', 'Snapping sticks'],
  ]),
  kind('human', 'City', [['bed', 'City traffic']]),
  kind('human', 'Crowd', [['call', 'Distant voices']]),
  kind('human', 'Countryside', [
    ['call', 'Church bells'],
    ['call', 'Train passing'],
    ['call', 'Sheep'],
    ['call', 'Cowbells'],
  ]),
];

export const GROUPS_BY_ID = new Map(GROUPS.map((g) => [g.id, g]));
export const VOICES: Voice[] = GROUPS.flatMap((g) => g.voices);
export const VOICES_BY_ID = new Map(VOICES.map((v) => [v.id, v]));

export const voiceLabel = (voice: Voice) => `${GROUPS_BY_ID.get(voice.group)!.name} · ${voice.name}`;
