/** View state that is not part of the game: selection, drawers, drafts and the camera. */
import { create } from 'zustand';
import type {
  AttackMode,
  UnitId,
  UnitOption,
  Violation,
  WeaponTargets,
} from '../../engine/index.js';
import { oublietteAssignable } from '../../engine/index.js';
import type { AttackPlan } from './attackPlan.js';
import type { DiceMoment } from './diceMoment.js';
import type { PlacementDraft } from './placementEdit.js';
import type { Muted, PainPlan } from './reactionSkip.js';

export type Drawer = 'roster' | 'log' | 'army' | 'menu' | 'tactics' | 'battleplan' | null;

export type CameraRequest =
  | { kind: 'unit'; unit: UnitId; zoom: boolean; onlyIfHidden: boolean }
  /** Show all of these units at once, e.g. an attacker and its targets. */
  | { kind: 'frame'; units: UnitId[]; onlyIfHidden?: boolean }
  /**
   * Bring `units` into view, with the enemies in `near` beside them. Nothing moves while they are
   * all in view already or, with `enough: 'one'`, while one of them is.
   */
  | { kind: 'home'; units: UnitId[]; near: UnitId[]; enough: 'all' | 'one' }
  | { kind: 'zoom'; factor: number }
  | { kind: 'fit' };

export interface DraftState extends PlacementDraft {
  violations: Violation[];
  /** Per-model adjustment mode. */
  adjust: boolean;
  /** The model being adjusted. */
  activeModel: number | null;
}

export interface AttackState {
  unit: UnitId;
  mode: AttackMode;
  options: WeaponTargets[];
  plan: AttackPlan;
  allOutAttack: boolean;
}

/** An ability or targeted command the player has opened and is about to use. */
export interface AbilityPick {
  unit: UnitId;
  option: Extract<UnitOption, { t: 'ability' } | { t: 'command' }>;
  target: UnitId | null;
  /** Abilities that take several targets (`maxTargets`): the ones picked so far. */
  targets?: UnitId[];
  /** Abilities that target a point (`pointRange`, Crest of Chotec): the spot tapped, in inches. */
  point?: { x: number; y: number };
}

/**
 * True when `id` may be added to the targets picked so far. Bound for the Great Oubliette gives
 * each target a part of its own that is within 3" of it (I118), so two units near only one part
 * cannot both be picked.
 */
export function canAddAbilityTarget(
  pick: { option: { partTargets?: UnitId[][] } | object; targets?: UnitId[] },
  id: UnitId,
): boolean {
  const parts = 'partTargets' in pick.option ? pick.option.partTargets : undefined;
  if (!parts) return true;
  return oublietteAssignable(parts, [...(pick.targets ?? []), id]);
}

/** Picks or unpicks `id` on a multi-target ability, up to its `maxTargets`. */
export function toggleAbilityTarget(pick: AbilityPick, id: UnitId): AbilityPick {
  const max = pick.option.t === 'ability' ? (pick.option.maxTargets ?? 1) : 1;
  const now = pick.targets ?? [];
  if (now.includes(id)) return { ...pick, targets: now.filter((t) => t !== id) };
  if (now.length >= max) return pick;
  if (!canAddAbilityTarget(pick, id)) return pick;
  return { ...pick, targets: [...now, id] };
}

export interface ChooserState {
  units: UnitId[];
  /** Screen position of the tap, relative to the board. */
  x: number;
  y: number;
}

/** An arrow on the board, from one unit to another. */
export interface BoardArrow {
  from: UnitId;
  to: UnitId;
}

/** One end of a measurement: a unit (measured base edge to base edge) or a free point. */
export type MeasureEnd = { kind: 'unit'; id: UnitId } | { kind: 'point'; x: number; y: number };

export interface MeasureState {
  on: boolean;
  a: MeasureEnd | null;
  b: MeasureEnd | null;
}

/** The next tap of the measuring tool: fills the first end, then the second, then starts over. */
export function measureTap(m: MeasureState, end: MeasureEnd): MeasureState {
  if (!m.a || m.b) return { on: m.on, a: end, b: null };
  return { ...m, b: end };
}

interface UiStore {
  selected: UnitId | null;
  sheetExpanded: boolean;
  drawer: Drawer;
  chooser: ChooserState | null;
  draft: DraftState | null;
  attack: AttackState | null;
  abilityPick: AbilityPick | null;
  confirm: { text: string; action: () => void; ok: string } | null;
  measure: MeasureState;
  /** Shade where the creeping overgrowth reaches. */
  showOvergrowth: boolean;
  setShowOvergrowth(v: boolean): void;
  camera: (CameraRequest & { nonce: number }) | null;
  /** Height of the bottom sheet in px, so the board can keep the table above it. */
  sheetHeight: number;
  /**
   * The zoom (px per inch) rounded down to a coarse step. Changes only when the zoom crosses
   * a step, so label decluttering can re-render rarely instead of on every pinch frame.
   */
  zoomBucket: number;
  /** Units a prompt wants pointed out on the board (the trigger of a reaction, a tapped unit). */
  flagged: UnitId[];
  setFlagged(ids: UnitId[]): void;
  /** Battlefield terrain features (by ID) a prompt wants pointed out, e.g. for The Burgeoning. */
  flaggedTerrain: string[];
  setFlaggedTerrain(ids: string[]): void;
  /** Numbers on the board for a question's options (terrain or objective id), and which are picked. */
  optionMarks: { id: string; n: number; picked: boolean }[];
  setOptionMarks(marks: { id: string; n: number; picked: boolean }[]): void;
  /**
   * A terrain pick in progress: a tap on one of the `candidates` (battlefield terrain or faction
   * terrain IDs) on the board calls `onPick`. Candidates are outlined via `flagged*`.
   */
  terrainPick: { candidates: string[]; onPick(id: string): void } | null;
  setTerrainPick(p: { candidates: string[]; onPick(id: string): void } | null): void;
  /** Where the sheet shows a prompt about the board (a reaction), in place of its own content. */
  promptSlot: HTMLElement | null;
  setPromptSlot(el: HTMLElement | null): void;
  /** True while the player has put such a prompt away to use the board; a bar brings it back. */
  promptHidden: boolean;
  setPromptHidden(v: boolean): void;
  /** Such a prompt is showing: a tap on one of `candidates` picks it, on another unit shows it. */
  promptPick: { candidates: UnitId[]; onPick(id: UnitId): void } | null;
  setPromptPick(p: { candidates: UnitId[]; onPick(id: UnitId): void } | null): void;
  /** What the player asked not to be asked about again this phase. */
  muted: Muted | null;
  setMuted(m: Muted | null): void;
  /** Rage dice already chosen for the units whose damage is still to come. */
  painPlan: PainPlan | null;
  setPainPlan(p: PainPlan | null): void;
  /** The roll being shown over the board. */
  dice: DiceMoment | null;
  setDice(d: DiceMoment | null): void;
  /** Who acts on whom, drawn on the board while a prompt asks about it. */
  arrows: BoardArrow[];
  setArrows(a: BoardArrow[]): void;
  select(id: UnitId | null): void;
  setSheetExpanded(v: boolean): void;
  /** True while the NPC is choosing an action (shown as "Thinking…"). */
  npcThinking: boolean;
  setNpcThinking(v: boolean): void;
  openDrawer(d: Drawer): void;
  setChooser(c: ChooserState | null): void;
  setDraft(d: DraftState | null): void;
  setAttack(a: AttackState | null): void;
  setAbilityPick(p: AbilityPick | null): void;
  ask(text: string, ok: string, action: () => void): void;
  closeConfirm(): void;
  setMeasure(m: MeasureState): void;
  moveCamera(req: CameraRequest): void;
  setSheetHeight(h: number): void;
  reset(): void;
}

let nonce = 0;

export const useUi = create<UiStore>((set) => ({
  selected: null,
  sheetExpanded: false,
  drawer: null,
  chooser: null,
  draft: null,
  attack: null,
  abilityPick: null,
  confirm: null,
  measure: { on: false, a: null, b: null },
  showOvergrowth: true,
  setShowOvergrowth: (v) => set({ showOvergrowth: v }),
  camera: null,
  sheetHeight: 0,
  zoomBucket: 10,
  flagged: [],
  setFlagged: (ids) => set({ flagged: ids }),
  flaggedTerrain: [],
  setFlaggedTerrain: (ids) => set({ flaggedTerrain: ids }),
  optionMarks: [],
  setOptionMarks: (marks) => set({ optionMarks: marks }),
  terrainPick: null,
  setTerrainPick: (p) => set({ terrainPick: p }),
  promptSlot: null,
  setPromptSlot: (el) => set({ promptSlot: el }),
  promptHidden: false,
  setPromptHidden: (v) => set({ promptHidden: v }),
  promptPick: null,
  setPromptPick: (p) => set({ promptPick: p }),
  muted: null,
  setMuted: (m) => set({ muted: m }),
  painPlan: null,
  setPainPlan: (p) => set({ painPlan: p }),
  dice: null,
  setDice: (d) => set({ dice: d }),
  arrows: [],
  setArrows: (a) => set({ arrows: a }),
  select: (id) => set({ selected: id, chooser: null, sheetExpanded: false, abilityPick: null }),
  setSheetExpanded: (v) => set({ sheetExpanded: v }),
  npcThinking: false,
  setNpcThinking: (v) => set({ npcThinking: v }),
  openDrawer: (d) => set({ drawer: d, chooser: null }),
  setChooser: (c) => set({ chooser: c }),
  setDraft: (d) => set({ draft: d }),
  setAttack: (a) => set({ attack: a }),
  setAbilityPick: (p) => set({ abilityPick: p }),
  ask: (text, ok, action) => set({ confirm: { text, ok, action } }),
  closeConfirm: () => set({ confirm: null }),
  setMeasure: (m) => set({ measure: m }),
  moveCamera: (req) => set({ camera: { ...req, nonce: ++nonce } }),
  setSheetHeight: (h) => set({ sheetHeight: h }),
  reset: () =>
    set({
      selected: null,
      sheetExpanded: false,
      drawer: null,
      chooser: null,
      draft: null,
      attack: null,
      abilityPick: null,
      terrainPick: null,
      muted: null,
      painPlan: null,
      dice: null,
      confirm: null,
      measure: { on: false, a: null, b: null },
    }),
}));
