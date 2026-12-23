import type { Faction } from './schema/index.js';

/**
 * The December 2026 battlescroll's points (GW "Battle Profiles and Rules Updates, December
 * 2026", the starred rows), applied over the BSData-derived faction files until a data refresh
 * brings them in (RULES-DECISIONS I299, data/SOURCE.md). The faction JSON is never edited by
 * hand, so the new prices live here, keyed by the data's ids. Each entry also names the price
 * it replaces: `pointsUpdate.test.ts` fails when the data no longer has that price (a refresh
 * landed), so the entry can be dropped instead of silently doing nothing.
 *
 * `points: 0` means free: the entry's `points` key is removed, as the schema omits 0.
 */
export interface PointsChange {
  id: string;
  /** The name in the data, for readers and the test's message. */
  name: string;
  /** The price in the pinned data (0 when the data has none). */
  was: number;
  points: number;
}

export interface FactionPointsUpdate {
  warscrolls: PointsChange[];
  enhancements: PointsChange[];
  formations: PointsChange[];
  lores?: PointsChange[];
}

/** Which battlescroll the prices come from, for the UI and the docs. */
export const POINTS_UPDATE_NAME = 'December 2026 battlescroll';

export const POINTS_UPDATE: Partial<Record<string, FactionPointsUpdate>> = {
  sylvaneth: {
    warscrolls: [
      { id: 'efc2-ef9b-4eee-a341', name: 'Alarielle the Everqueen', was: 620, points: 660 },
      { id: 'f6f4-66ce-c346-42ed', name: 'Belthanos, First Thorn of Kurnoth', was: 290, points: 300 },
      { id: 'b3b6-f91d-754d-af73', name: 'Drycha Hamadreth', was: 250, points: 260 },
      { id: '1902-0dee-b6d1-0f58', name: 'Grove Guardian', was: 200, points: 190 },
      { id: '72e5-d623-ac8c-14a1', name: 'The Lady of Vines', was: 280, points: 260 },
      { id: '438e-768a-7545-d329', name: 'Warsong Revenant', was: 190, points: 210 },
      {
        id: '9ea2-174b-8d35-0f18',
        name: 'Treelord Ancient (Scourge of Aqshy)',
        was: 290,
        points: 260,
      },
      {
        id: 'a457-63b8-99fb-b82f',
        name: 'Kurnoth Hunters with Kurnoth Greatbows',
        was: 190,
        points: 170,
      },
      {
        id: 'a522-3c8c-8a44-3ca3',
        name: 'Kurnoth Hunters with Kurnoth Greatswords (Scourge of Aqshy)',
        was: 220,
        points: 210,
      },
      { id: '766a-54f1-440b-b878', name: 'Revenant Seekers', was: 180, points: 170 },
      { id: 'bede-574b-208d-f486', name: 'Spite-Revenants', was: 100, points: 110 },
      { id: '8d4f-cdc2-f74f-daac', name: 'Spiterider Lancers', was: 230, points: 220 },
    ],
    enhancements: [
      { id: 'dec7-46cb-e9df-e167', name: 'Glamourweave', was: 20, points: 10 },
      { id: 'ecb4-a20b-99ed-27da', name: 'Aspect of Heartwood', was: 10, points: 20 },
    ],
    formations: [],
  },
  seraphon: {
    warscrolls: [
      {
        id: 'f354-afb4-3845-9bfe',
        name: 'Slann Starmaster (Scourge of Aqshy)',
        was: 230,
        points: 210,
      },
    ],
    enhancements: [
      { id: '2793-953d-0f67-5888', name: 'Lord of Space and Time', was: 20, points: 0 },
    ],
    formations: [],
  },
  'daughters-of-khaine': {
    warscrolls: [
      {
        id: '1e3d-3078-af9f-43d8',
        name: 'Melusai Ironscale (Scourge of Aqshy)',
        was: 150,
        points: 170,
      },
      { id: 'd65a-2556-6d7f-ad62', name: 'Blood Hags', was: 150, points: 140 },
      { id: '192e-9619-7359-2e5c', name: 'Khinerai Heartrenders', was: 100, points: 110 },
      { id: '2194-f219-8c36-54d2', name: 'Khinerai Lifetakers', was: 110, points: 120 },
      { id: '0683-943c-7667-2b67', name: 'Sisters of Slaughter', was: 110, points: 100 },
      { id: 'f3b2-f764-110e-fbe5', name: 'Witch Aelves', was: 120, points: 110 },
    ],
    enhancements: [
      { id: 'f212-a892-cb3d-3501', name: 'Loyal Unto Death', was: 0, points: 10 },
      { id: 'd6bf-cfa1-b439-9898', name: 'Honoured Among Sects', was: 0, points: 10 },
      { id: 'd60a-298e-9b66-7b30', name: 'Witchbrew', was: 0, points: 20 },
    ],
    formations: [
      { id: '8b93-cab5-fc0f-61a4', name: 'Coven of Blood', was: 20, points: 30 },
      { id: '85d1-5b5c-67a3-f30a', name: 'Fervent Ritualists', was: 10, points: 0 },
    ],
  },
  'cities-of-sigmar': {
    warscrolls: [
      { id: '4e2b-f8f0-8fad-1d28', name: 'Amethyst Knellmage', was: 110, points: 100 },
      { id: 'bead-f727-a5cc-fde1', name: 'Callis and Toll', was: 240, points: 220 },
      { id: '2325-8939-e7a3-5c84', name: 'Conqueror Cogfort', was: 420, points: 400 },
      {
        id: '6c28-ad39-4f2d-7a41',
        name: 'Erasmus Zonn, the Enlightened One',
        was: 160,
        points: 150,
      },
      { id: 'd898-284d-8946-d04f', name: 'Galen and Doralia ven Denst', was: 140, points: 130 },
      { id: 'c11a-fad2-bb2a-d00c', name: 'Mallus Forgepriest', was: 130, points: 120 },
      {
        id: '16c9-ff28-9e7d-8702',
        name: 'Tahlia Vedra, Lioness of the Parch',
        was: 340,
        points: 320,
      },
      { id: '8186-4957-8449-590c', name: 'Ironweld Great Cannon', was: 140, points: 130 },
      { id: 'f9e7-7b02-8660-65f7', name: 'Wildercorps Hunters', was: 120, points: 110 },
    ],
    enhancements: [],
    formations: [],
  },
  // From the owner's list as the official app prints it (data 514, 2026-12-22): both lores are
  // free there (RULES-DECISIONS I720). The rest of the faction's December prices are not known.
  'khazalite-holds': {
    warscrolls: [],
    enhancements: [],
    formations: [],
    lores: [
      { id: '312e-0ebd-04c0-f79e', name: 'Resonance of the Runes', was: 10, points: 0 },
      { id: 'e069-3a9b-743d-d98d', name: 'Ancestor God Recitations', was: 10, points: 0 },
    ],
  },
  // From the owner's list as their list builder prints it (data v44, 2026-12-22): two units have
  // moved, by the same amount each way (I901). The faction's other December prices are not known.
  nighthaunt: {
    warscrolls: [
      { id: 'd5e7-8080-3243-6c22', name: 'Krulghast Cruciator', was: 150, points: 160 },
      { id: '4b64-f4ae-a675-d024', name: 'Bladegheist Revenants', was: 200, points: 190 },
    ],
    enhancements: [],
    formations: [],
  },
  // On the owner's yes (2026-12-23): both factions whole, checked against every row of GW's tables.
  'lumineth-realm-lords': {
    warscrolls: [
      { id: '2e0b-1a0a-3d2b-8fef', name: 'Vanari Lord Regent on Lightcourser', was: 130, points: 110 },
      { id: '6c1c-46a5-96d3-3786', name: 'Scinari Loreseeker (Scourge of Aqshy)', was: 140, points: 120 },
      { id: '8f4-ae60-8a15-6d7d', name: 'Vanari Dawnriders', was: 200, points: 190 },
      { id: 'a437-24d5-468c-7f1d', name: 'Alarith Stonemage (Scourge of Aqshy)', was: 140, points: 130 },
      { id: 'b32e-9c8a-a294-9abe', name: 'Vanari Bladelords', was: 140, points: 130 },
      { id: 'c336-da82-9495-8766', name: 'Archmage Teclis and Celennar, Spirit of Hysh', was: 640, points: 610 },
      { id: 'f6dc-5ecd-a783-3fa4', name: 'Avalenor, the Stoneheart King', was: 390, points: 370 },
    ],
    enhancements: [],
    formations: [],
  },
  'idoneth-deepkin': {
    warscrolls: [
      { id: '2f12-e371-2aa-baa2', name: 'Eidolon of Mathlann, Aspect of the Storm', was: 280, points: 260 },
      { id: '301e-efbe-65c3-bf78', name: 'Volturnos, High King of the Deep', was: 190, points: 170 },
      { id: '4a97-b100-c4de-f706', name: 'Akhelian Ishlaen Guard', was: 170, points: 160 },
      { id: '6bd1-ab10-e0f1-5a1b', name: 'Isharann Tidecaster (Scourge of Aqshy)', was: 120, points: 110 },
      { id: '91f6-6340-d95c-b89d', name: 'Akhelian Allopex', was: 160, points: 150 },
      { id: '9ca1-3e30-fb7-44c0', name: 'Eidolon of Mathlann, Aspect of the Sea', was: 310, points: 290 },
      { id: 'b3e9-4dba-c419-550', name: 'Isharann Tidecaster', was: 100, points: 110 },
      { id: 'bf44-ec35-5b38-b2db', name: 'Mathaela, Oracle of the Abyss', was: 150, points: 180 },
      { id: 'd246-cc8a-5345-552d', name: 'Namarti Reavers (Scourge of Aqshy)', was: 100, points: 130 },
      { id: 'ef74-f822-eae2-d57c', name: 'Ikon of the Storm', was: 130, points: 140 },
      { id: 'f3a8-6043-25e2-51ea', name: 'Akhelian Morrsarr Guard', was: 160, points: 150 },
      { id: 'f462-e74d-b319-9dbc', name: 'Namarti Reavers', was: 110, points: 130 },
    ],
    enhancements: [
      { id: 'ed84-bc2d-9950-1763', name: 'Abyssal Dweller', was: 0, points: 10 },
      { id: '69a4-0d65-f178-60e9', name: 'Ironshell Barnacles', was: 20, points: 30 },
    ],
    formations: [
      { id: '774e-d412-d1d8-3925', name: 'Akhelian Beastmasters', was: 20, points: 50 },
    ],
  },
};

function priced<T extends { id: string; points?: number | null }>(
  item: T,
  byId: Map<string, PointsChange>,
): T {
  const change = byId.get(item.id);
  if (!change) return item;
  const copy = { ...item };
  if (change.points > 0) copy.points = change.points;
  else Reflect.deleteProperty(copy, 'points');
  return copy;
}

const index = (changes: PointsChange[]): Map<string, PointsChange> =>
  new Map(changes.map((c) => [c.id, c]));

/** The faction with this battlescroll's prices; the input is not changed. */
export function withPointsUpdate(slug: string, faction: Faction): Faction {
  const update = POINTS_UPDATE[slug];
  if (!update) return faction;
  const warscrolls = index(update.warscrolls);
  const enhancements = index(update.enhancements);
  const formations = index(update.formations);
  const lores = index(update.lores ?? []);
  return {
    ...faction,
    warscrolls: faction.warscrolls.map((w) => priced(w, warscrolls)),
    enhancements: faction.enhancements.map((t) => ({
      ...t,
      options: t.options.map((o) => priced(o, enhancements)),
    })),
    battleFormations: faction.battleFormations.map((f) => priced(f, formations)),
    lores: faction.lores.map((l) => priced(l, lores)),
  };
}
