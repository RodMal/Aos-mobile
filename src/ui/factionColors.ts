/**
 * One colour per faction for the menus (list rows, faction chips): a quick way to tell armies
 * apart now that there are many. Pack factions and any faction not named here get the muted ink.
 */
import type { FactionSlug } from '../data/catalog.js';

const COLOURS: Record<string, string> = {
  sylvaneth: '#8cbf6a',
  seraphon: '#3fbfae',
  'daughters-of-khaine': '#d4566a',
  'cities-of-sigmar': '#6f9be0',
  'ogor-mawtribes': '#d29a4c',
  'blades-of-khorne': '#d23a2f',
  'disciples-of-tzeentch': '#9b7cf0',
  'khazalite-holds': '#e8743b',
  nighthaunt: '#7fd6d0',
  'lumineth-realm-lords': '#e9d58c',
  'idoneth-deepkin': '#3f9fc4',
  'flesh-eater-courts': '#c98ba8',
  ironjawz: '#d9c23a',
  kruleboyz: '#8fa03a',
};

export function factionColour(slug: FactionSlug): string {
  return COLOURS[slug] ?? 'var(--muted)';
}
