// Modes: ready-made mixes. Choosing one replaces the mix; editing it afterwards
// turns it into a custom mix.

import type { Frequency } from '../state/mix';

export interface ModeGroup {
  group: string;
  level: number;
  /** Where its calls come from, -1 (left) to 1 (right). */
  position: number;
  channels: Record<string, Frequency>;
}

export interface Mode {
  id: string;
  name: string;
  description: string;
  groups: ModeGroup[];
}

export const MODES: Mode[] = [
  {
    id: 'forest',
    name: 'Forest',
    description: 'Breeze in the trees, the odd creaking trunk and a busy chorus of woodland birds.',
    groups: [
      { group: 'wind', level: 35, position: 0, channels: { 'wind-breeze': 'moderate' } },
      {
        group: 'trees',
        level: 40,
        position: 0,
        channels: { 'trees-rustling-leaves': 'moderate', 'trees-deep-canopy': 'moderate', 'trees-creaking-wood': 'low' },
      },
      {
        group: 'birds-blackbird',
        level: 60,
        position: -0.5,
        channels: { 'birds-blackbird-song': 'moderate', 'birds-blackbird-chirp': 'low' },
      },
      {
        group: 'birds-robin',
        level: 50,
        position: 0.45,
        channels: { 'birds-robin-song': 'moderate', 'birds-robin-chirp': 'low' },
      },
      { group: 'birds-wren', level: 45, position: 0.15, channels: { 'birds-wren-song': 'low' } },
      { group: 'birds-great-tit', level: 45, position: 0.65, channels: { 'birds-great-tit-song': 'low' } },
      { group: 'birds-chaffinch', level: 40, position: -0.2, channels: { 'birds-chaffinch-song': 'low' } },
      { group: 'birds-song-thrush', level: 40, position: -0.75, channels: { 'birds-song-thrush-song': 'low' } },
    ],
  },
  {
    id: 'pond',
    name: 'Pond',
    description: 'A gentle stream and frogs, with a few birds nearby.',
    groups: [
      { group: 'water-running', level: 45, position: 0, channels: { 'water-running-stream': 'moderate' } },
      { group: 'wind', level: 20, position: 0, channels: { 'wind-breeze': 'moderate' } },
      { group: 'frogs', level: 55, position: -0.3, channels: { 'frogs-croak': 'moderate', 'frogs-chirp': 'low' } },
      { group: 'frogs', level: 45, position: 0.5, channels: { 'frogs-croak': 'low', 'frogs-bellow': 'low' } },
      { group: 'birds-wren', level: 40, position: 0.6, channels: { 'birds-wren-song': 'low', 'birds-wren-chirp': 'low' } },
      // Sings from the tall plants by the water.
      { group: 'birds-marsh-warbler', level: 35, position: 0.2, channels: { 'birds-marsh-warbler-song': 'low' } },
      { group: 'birds-blackbird', level: 40, position: -0.6, channels: { 'birds-blackbird-song': 'low' } },
    ],
  },
  {
    id: 'meadow',
    name: 'Meadow',
    description: 'Grasshoppers and bumblebees in the sun, with birds along the hedge.',
    groups: [
      { group: 'wind', level: 42, position: 0, channels: { 'wind-breeze': 'moderate' } },
      {
        group: 'insects',
        level: 55,
        position: -0.4,
        channels: { 'insects-grasshopper': 'frequent', 'insects-bumblebee': 'moderate' },
      },
      {
        group: 'insects',
        level: 45,
        position: 0.5,
        channels: { 'insects-grasshopper': 'moderate', 'insects-bumblebee': 'low' },
      },
      { group: 'birds-great-tit', level: 45, position: 0.6, channels: { 'birds-great-tit-song': 'moderate' } },
      {
        group: 'birds-robin',
        level: 40,
        position: -0.6,
        channels: { 'birds-robin-song': 'low', 'birds-robin-chirp': 'low' },
      },
      { group: 'birds-blackbird', level: 35, position: 0.2, channels: { 'birds-blackbird-song': 'low' } },
      { group: 'birds-cuckoo', level: 30, position: 0.8, channels: { 'birds-cuckoo-call': 'low' } },
    ],
  },
  {
    id: 'village',
    name: 'Village',
    description: 'Garden birds, sheep in the next field, now and then church bells and someone passing on the gravel.',
    groups: [
      { group: 'wind', level: 24, position: 0, channels: { 'wind-breeze': 'moderate' } },
      { group: 'human-countryside', level: 36, position: 0.6, channels: { 'human-countryside-church-bells': 'low' } },
      { group: 'human-countryside', level: 34, position: -0.7, channels: { 'human-countryside-sheep': 'low' } },
      { group: 'birds-blackbird', level: 48, position: -0.3, channels: { 'birds-blackbird-song': 'moderate' } },
      {
        group: 'birds-robin',
        level: 42,
        position: 0.4,
        channels: { 'birds-robin-song': 'low', 'birds-robin-chirp': 'low' },
      },
      { group: 'human-walking', level: 45, position: 0.1, channels: { 'human-walking-gravel': 'low' } },
    ],
  },
  {
    id: 'rain',
    name: 'Rainy day',
    description: 'Rain on the leaves, steady dripping and the odd bird.',
    groups: [
      {
        group: 'water-rain',
        level: 50,
        position: 0.2,
        channels: { 'water-rain-rain-on-leaves': 'moderate', 'water-rain-light-rain': 'moderate', 'water-rain-dripping': 'frequent' },
      },
      { group: 'wind', level: 20, position: 0, channels: { 'wind-breeze': 'moderate' } },
      {
        group: 'birds-robin',
        level: 40,
        position: -0.5,
        channels: { 'birds-robin-song': 'low', 'birds-robin-chirp': 'low' },
      },
      { group: 'birds-wren', level: 35, position: 0.6, channels: { 'birds-wren-song': 'low' } },
      // Its recording was made in the rain.
      { group: 'birds-chiffchaff', level: 35, position: -0.1, channels: { 'birds-chiffchaff-song': 'low' } },
    ],
  },
  {
    id: 'windy',
    name: 'Windy wood',
    description: 'Gusts that sweep through the leaves and make the trees creak.',
    groups: [
      { group: 'wind', level: 40, position: 0, channels: { 'wind-breeze': 'moderate', 'wind-gusts': 'moderate' } },
      {
        group: 'trees',
        level: 45,
        position: -0.2,
        channels: {
          'trees-rustling-leaves': 'moderate',
          'trees-deep-canopy': 'moderate',
          'trees-swaying-branches': 'moderate',
          'trees-creaking-wood': 'moderate',
        },
      },
      { group: 'birds-great-tit', level: 40, position: 0.6, channels: { 'birds-great-tit-song': 'low' } },
      {
        group: 'birds-blackbird',
        level: 40,
        position: -0.6,
        channels: { 'birds-blackbird-song': 'low', 'birds-blackbird-chirp': 'low' },
      },
      // The 'stormcock' sings through wind and rain from the treetops.
      { group: 'birds-mistle-thrush', level: 40, position: 0.2, channels: { 'birds-mistle-thrush-song': 'low' } },
    ],
  },
  {
    id: 'campfire',
    name: 'Campfire',
    description: 'A crackling fire by a trickle of water, with frogs, owls and someone picking a guitar in the dusk.',
    groups: [
      { group: 'human-camping', level: 70, position: 0, channels: { 'human-camping-campfire': 'moderate' } },
      // A card of its own, so it can sit below the fire.
      { group: 'human-camping', level: 46, position: 0.4, channels: { 'human-camping-guitar': 'low' } },
      { group: 'water-running', level: 36, position: 0, channels: { 'water-running-trickle': 'moderate' } },
      { group: 'wind', level: 26, position: 0, channels: { 'wind-breeze': 'moderate' } },
      { group: 'frogs', level: 40, position: -0.6, channels: { 'frogs-croak': 'low', 'frogs-chirp': 'low' } },
      // Grasshoppers sing in the sun and fall quiet at dusk; a barn owl screeches over the fields instead.
      { group: 'birds-barn-owl', level: 30, position: 0.7, channels: { 'birds-barn-owl-call': 'low' } },
      { group: 'birds-blackbird', level: 30, position: 0.4, channels: { 'birds-blackbird-song': 'low' } },
      { group: 'birds-tawny-owl', level: 28, position: -0.3, channels: { 'birds-tawny-owl-call': 'low' } },
    ],
  },
  {
    id: 'summer-night',
    name: 'Summer night',
    description: 'Crickets in the warm dark, a tawny owl and, once in a while, a train far away.',
    groups: [
      { group: 'insects', level: 58, position: 0, channels: { 'insects-crickets': 'moderate' } },
      { group: 'wind', level: 22, position: 0, channels: { 'wind-breeze': 'moderate' } },
      { group: 'birds-tawny-owl', level: 36, position: -0.5, channels: { 'birds-tawny-owl-call': 'low' } },
      { group: 'human-countryside', level: 32, position: 0.7, channels: { 'human-countryside-train-passing': 'low' } },
    ],
  },
  {
    id: 'african-woodland',
    name: 'African woodland',
    description: 'Warm wind in the leaves of a Kenyan woodland, a robin-chat singing and gonoleks duetting.',
    groups: [
      { group: 'wind', level: 30, position: 0, channels: { 'wind-breeze': 'moderate' } },
      { group: 'trees', level: 35, position: 0, channels: { 'trees-rustling-leaves': 'moderate' } },
      {
        group: 'birds-white-browed-robin-chat',
        level: 55,
        position: -0.4,
        channels: { 'birds-white-browed-robin-chat-song': 'moderate' },
      },
      {
        group: 'birds-black-headed-gonolek',
        level: 45,
        position: 0.5,
        channels: { 'birds-black-headed-gonolek-song': 'low' },
      },
      { group: 'birds-red-chested-cuckoo', level: 40, position: 0.1, channels: { 'birds-red-chested-cuckoo-call': 'low' } },
    ],
  },
];

export const MODES_BY_ID = new Map(MODES.map((m) => [m.id, m]));
