import type { Faction } from './schema/index.js';

/**
 * The December 2026 battlescroll's points (GW "Battle Profiles and Rules Updates, December
 * 2026", the starred rows), applied over the BSData-derived faction files until a data refresh
 * brings them in (RULES-DECISIONS I299, data/SOURCE.md). The faction JSON is never edited by
 * hand, so the new prices live here, keyed by the data's ids. Each entry also names the price
 * it replaces: `pointsUpdate.test.ts` fails when the data no longer has that price (a refresh
 * landed), so the entry can be dropped instead of silently doing nothing.
 *
 * `points: 0` means free: the entry's `points` key is removed, as the schema omits 0 (not for warscrolls).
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
  'flesh-eater-courts': {
    warscrolls: [
      { id: '2f4b-8632-d9fe-ac87', name: 'Abhorrant Cardinal', was: 130, points: 120 },
      { id: '3a7-f618-ba4d-9f6f', name: 'Abhorrant Gorewarden', was: 140, points: 120 },
      { id: '40ae-fea8-d025-4a21', name: 'Crypt Infernal Courtier', was: 140, points: 120 },
      { id: '483a-7f4e-15c1-de78', name: 'Crypt Flayers', was: 140, points: 120 },
      { id: '490b-968d-8f29-a26f', name: 'Crypt Haunter Courtier', was: 120, points: 100 },
      { id: '52f6-b3c0-7891-bb69', name: 'Grand Justice Gormayne', was: 110, points: 100 },
      { id: '61ff-6e69-0f1f-5444', name: 'Royal Decapitator (Scourge of Aqshy)', was: 100, points: 90 },
      { id: '766f-2e05-b46a-4aa', name: 'Charnel Throne', was: 10, points: 0 },
      { id: '7f54-ad67-e5ae-972d', name: 'Royal Decapitator', was: 100, points: 80 },
      { id: '9246-4272-bb2c-513d', name: 'High Falconer Felgryn', was: 120, points: 110 },
      { id: '9840-3911-50d4-532d', name: 'Varghulf Courtier', was: 100, points: 80 },
      { id: 'a128-61d2-15ef-31d9', name: 'Varghulf Courtier (Scourge of Aqshy)', was: 110, points: 90 },
      { id: 'a8f1-a33f-35de-8e08', name: 'Royal Beastflayers', was: 120, points: 110 },
      { id: 'b0a4-76e1-de3-9384', name: 'Ushoran, Mortarch of Delusion', was: 450, points: 430 },
      { id: 'bda3-d9b7-ac69-2c8a', name: 'Crypt Horrors', was: 150, points: 140 },
      { id: 'c3e8-13a9-161d-1573', name: 'Abhorrant Ghoul King on Royal Terrorgheist', was: 400, points: 390 },
      { id: 'e3c-b6aa-e6eb-d03f', name: 'Abhorrant Ghoul King', was: 100, points: 90 },
      { id: 'eac0-ccfe-4b67-34a', name: 'Abhorrant Ghoul King on Royal Zombie Dragon', was: 400, points: 390 },
    ],
    enhancements: [
      { id: 'fc56-d61d-3c54-e2fb', name: 'Stronger in Madness', was: 10, points: 0 },
      { id: '71b-ae31-9725-b6a0', name: 'Savage Beyond Reason', was: 40, points: 20 },
      { id: 'f6cf-5f0e-94d4-de67', name: 'Charnel Vestments', was: 20, points: 10 },
      { id: '2f1e-638e-7ac8-61e7', name: 'The Grisly Pennant', was: 10, points: 0 },
    ],
    formations: [],
  },
  ironjawz: {
    warscrolls: [
      { id: '2ccb-7f24-4e64-9431', name: "Maw-grunta with Hakkin' Krew", was: 250, points: 230 },
      { id: '3520-fc6a-d4fc-1c1f', name: 'Tuskboss on Maw-grunta', was: 270, points: 250 },
    ],
    enhancements: [
      { id: 'b3e5-4550-0c4c-48de', name: 'Horn of Shattatusk', was: 20, points: 0 },
      ],
      formations: [],
    },
  kruleboyz: {
    warscrolls: [
      { id: '60a9-d871-f253-146c', name: 'Snatchaboss on Sludgeraker Beast', was: 180, points: 170 },
      { id: 'f4bd-5870-3b31-97e4', name: 'Beast-skewer Killbow', was: 130, points: 120 },
    ],
    enhancements: [
      { id: 'd2ca-b06d-4b39-52e1', name: "Sly 'Un", was: 10, points: 20 },
      { id: 'd0ce-c921-80c1-5b80', name: "Quick 'Un", was: 20, points: 10 },
      { id: '530e-e423-5ad0-7e24', name: "Spittin' 'Un", was: 20, points: 10 },
      ],
      formations: [],
    },
  // On the owner's yes (2026-12-25): these three whole, checked against every row of GW's tables.
  'ogor-mawtribes': {
    warscrolls: [
      { id: '7ad4-12cf-f68d-953f', name: 'Cleavers', was: 220, points: 210 },
      { id: 'bdf9-1644-707-f0df', name: 'Frost Sabres', was: 70, points: 80 },
      { id: 'e445-5f3b-4228-8bd3', name: 'Frostlord on Stonehorn', was: 340, points: 320 },
      { id: 'e1b4-2fef-26cc-81c4', name: 'Frostlord on Thundertusk', was: 280, points: 260 },
      { id: 'e93b-4897-f014-9b88', name: 'Gluttons', was: 210, points: 220 },
      { id: '8d6b-1912-d60a-5163', name: 'Gorger Mawpack', was: 240, points: 250 },
      { id: '5b64-1820-427e-0379', name: 'Gutseers', was: 200, points: 190 },
      { id: 'cdfc-5bdb-a479-48fa', name: 'Hunters with Sabrefangs', was: 170, points: 180 },
      { id: 'ebcd-aa92-94f1-c1be', name: 'Huskard on Thundertusk', was: 280, points: 260 },
      { id: '7ea4-f81b-b7cc-b16e', name: 'Ironguts', was: 200, points: 190 },
      { id: '4781-28ae-2385-ff02', name: 'Maulbeast Cavalry', was: 280, points: 270 },
      { id: 'a30d-9041-ffdb-5a33', name: 'Maulbeast Raiders', was: 210, points: 190 },
      { id: 'bbbf-3088-d9ef-ab3e', name: 'Morga the Mighty, Overtyrant', was: 420, points: 400 },
    ],
    enhancements: [],
    formations: [
      { id: 'ae26-07a1-9b69-4549', name: 'Maw-Cult Fanatics', was: 10, points: 0 },
    ],
  },
  'blades-of-khorne': {
    warscrolls: [
      { id: '2724-10df-1094-e344', name: 'Bloodmaster, Herald of Khorne', was: 120, points: 110 },
      { id: '9c54-dbf9-f5be-a8b3', name: 'Deathbringer', was: 110, points: 120 },
      { id: '182c-a6ee-9890-fe8e', name: 'Karanak', was: 110, points: 120 },
      { id: 'b1a1-2377-3fa4-f264', name: 'Skarbrand', was: 430, points: 420 },
      { id: '62-1d37-fc6c-515f', name: 'Skulltaker', was: 120, points: 110 },
      { id: 'ceca-2c22-4282-1f0d', name: 'Bloodletters', was: 150, points: 160 },
      { id: '56a4-8ffd-c124-2c3f', name: 'Khorgorath', was: 120, points: 90 },
      { id: 'f1ab-e54f-103c-3c0b', name: 'Mighty Skullcrushers', was: 200, points: 190 },
      { id: '597f-3928-bede-9c43', name: 'Skull Cannon', was: 120, points: 110 },
    ],
    enhancements: [
      { id: '4e60-c59e-a6eb-2766', name: "Ar'gath, the King of Blades", was: 0, points: 10 },
      { id: 'c1a3-84ec-a924-fc39', name: 'Blade-Limbs', was: 20, points: 10 },
    ],
    formations: [],
  },
  'disciples-of-tzeentch': {
    warscrolls: [
      { id: 'b352-db5e-477a-5db6', name: 'Fatemaster', was: 150, points: 170 },
      { id: '4c5d-ac6e-7aa5-6d98', name: 'Kairos Fateweaver', was: 400, points: 380 },
      { id: '6dc0-c258-8f57-d9ac', name: 'Lord of Change', was: 380, points: 390 },
      { id: '6cb0-cc58-9cee-f204', name: 'Blue Horrors and Brimstone Horrors', was: 120, points: 130 },
      { id: '6521-3929-9006-d830', name: 'Burning Chariot of Tzeentch', was: 130, points: 140 },
      { id: 'd804-1f1-49e2-880', name: 'Chaos Spawn of Tzeentch', was: 60, points: 70 },
      { id: '2631-6ae3-b25b-2bbf', name: 'Pink Horrors', was: 170, points: 160 },
    ],
    enhancements: [
      { id: 'd409-de41-d21f-7630', name: 'Silver Summoner', was: 10, points: 20 },
      { id: '18e0-da7a-b468-3b4d', name: 'Tome of Scorched Insight', was: 20, points: 0 },
      { id: '459b-9a0f-860c-80d5', name: 'Vision of Destined Conquest', was: 30, points: 10 },
    ],
    formations: [],
  },
};

function priced<T extends { id: string; points?: number | null }>(
  item: T,
  byId: Map<string, PointsChange>,
  /** Warscrolls keep a price of 0. */
  keepsZero = false,
): T {
  const change = byId.get(item.id);
  if (!change) return item;
  const copy = { ...item };
  if (change.points > 0 || keepsZero) copy.points = change.points;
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
    warscrolls: faction.warscrolls.map((w) => priced(w, warscrolls, true)),
    enhancements: faction.enhancements.map((t) => ({
      ...t,
      options: t.options.map((o) => priced(o, enhancements)),
    })),
    battleFormations: faction.battleFormations.map((f) => priced(f, formations)),
    lores: faction.lores.map((l) => priced(l, lores)),
  };
}
