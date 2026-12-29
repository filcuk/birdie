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
    description: 'Breeze in the trees and a busy chorus of woodland birds.',
    groups: [
      { group: 'wind', level: 35, position: 0, channels: { 'wind-breeze': 'moderate' } },
      { group: 'trees', level: 40, position: 0, channels: { 'trees-rustling-leaves': 'moderate' } },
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
      { group: 'birds-chaffinch', level: 45, position: -0.2, channels: { 'birds-chaffinch-song': 'low' } },
      { group: 'birds-great-tit', level: 45, position: 0.65, channels: { 'birds-great-tit-song': 'low' } },
      { group: 'birds-woodpecker', level: 35, position: -0.7, channels: { 'birds-woodpecker-drumming': 'low' } },
    ],
  },
  {
    id: 'pond',
    name: 'Pond',
    description: 'Running water and frogs, with a few birds nearby.',
    groups: [
      { group: 'water', level: 45, position: 0, channels: { 'water-rushing-stream': 'moderate' } },
      { group: 'wind', level: 20, position: 0, channels: { 'wind-breeze': 'moderate' } },
      { group: 'frogs', level: 55, position: -0.3, channels: { 'frogs-croak': 'moderate' } },
      { group: 'frogs', level: 45, position: 0.5, channels: { 'frogs-croak': 'low' } },
      { group: 'birds-wren', level: 40, position: 0.6, channels: { 'birds-wren-song': 'low', 'birds-wren-chirp': 'low' } },
      { group: 'birds-blackbird', level: 40, position: -0.6, channels: { 'birds-blackbird-song': 'low' } },
    ],
  },
];

export const MODES_BY_ID = new Map(MODES.map((m) => [m.id, m]));
