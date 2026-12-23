/**
 * Pure army list text importer (L4): parses Warhammer Age of Sigmar app share text and New
 * Recruit plain-text exports, resolving faction, battle formation, lores, battle tactic cards,
 * regiments, general, reinforcement, enhancements, weapon loadouts and faction terrain against
 * the BSData catalog in `data/factions/*.json`.
 *
 * Pure core: no DOM, React, `Math.random`, `Date.now` or network access. Anything that cannot be
 * matched is returned in `unmatched` with its original line and never silently dropped.
 */
import {
  factionLabel,
  factionOf,
  factionSlugs,
  matchEnhancement,
  matchFaction,
  matchFormation,
  matchLoreRef,
  matchTacticCard,
  matchWarscroll,
  normalizeName,
  TACTIC_CARDS,
  type BattleTacticCard,
  type FactionSlug,
} from './catalog.js';
import { listPoints, type ArmyList, type ArmyListUnit } from './lists.js';
import type { Faction, Warscroll } from './schema/index.js';

export interface ResolvedUnitIds {
  warscrollId: string;
  enhancementIds: string[];
  weaponIds: Record<string, string>;
}

export interface ResolvedListIds {
  factionId: string;
  formationId: string;
  spellLoreId?: string;
  prayerLoreId?: string;
  manifestationLoreId?: string;
  tacticCardIds: [string, string];
  factionTerrainId?: string;
  units: ResolvedUnitIds[];
}

export interface ListImportResult {
  list: ArmyList | null;
  /** Original lines (or inline items) that could not be matched to the game data. */
  unmatched: string[];
  /** Non-fatal notes (defaulted fields, points differences, missing faction, etc.). */
  warnings: string[];
  /** BSData ids resolved for every matched item, or null when no list could be built. */
  resolvedIds: ResolvedListIds | null;
}

interface PreparedLine {
  raw: string;
  clean: string;
  indent: number;
  bulleted: boolean;
  text: string;
  headingText: string;
}

interface ParsedUnit {
  warscroll: Warscroll;
  regiment: number;
  general: boolean;
  reinforced: boolean;
  enhancements: string[];
  enhancementIds: string[];
  weapons: Record<string, number>;
  weaponIds: Record<string, string>;
}

type Section =
  | 'header'
  | 'config'
  | 'regiment'
  | 'terrain'
  | 'tactics'
  | 'lores'
  | 'spellLore'
  | 'prayerLore'
  | 'manifestationLore'
  | 'auxiliary'
  | 'renown';

const bareKeyword = (k: string): string => k.replace(/\s*\(.*\)$/, '').toUpperCase();
const isFactionTerrain = (w: Warscroll): boolean =>
  w.keywords.some((k) => bareKeyword(k) === 'FACTION TERRAIN');

/** Replaces curly quotes, unicode dashes and non-breaking spaces with ASCII equivalents. */
function normalizeTypography(s: string): string {
  return s
    .replace(/[\u2018\u2019\u201A\u201B\u2032`]/g, "'")
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[\u00A0\u2000-\u200B\uFEFF]/g, ' ');
}

function measureIndent(line: string): number {
  let n = 0;
  for (const ch of line) {
    if (ch === ' ') n += 1;
    else if (ch === '\t') n += 2;
    else break;
  }
  return n;
}

function stripBullet(clean: string): { bulleted: boolean; text: string } {
  const m = clean.match(/^(?:[•◦▪‣+*]|-(?=\s+))\s*(.+)$/);
  if (m) return { bulleted: true, text: m[1]!.trim() };
  return { bulleted: false, text: clean };
}

/** Strips New Recruit markdown headings (`## ...`), trailing points and `++ ... ++` wrappers. */
function stripHeadingChrome(s: string): string {
  const noHash = s.replace(/^#+\s*/, '').trim();
  const noPts = stripTrailingPoints(noHash).text;
  return noPts
    .replace(/^\++\s*/, '')
    .replace(/\s*\++$/, '')
    .trim();
}

/**
 * Strips trailing points annotations like `(410)`, `(410 pts)`, `[410 pts]`, `2000/2000 pts`, or
 * `- 410 pts` without touching non-numeric parentheticals such as `(Scourge of Ghyran)` or `(Kroak)`.
 */
function stripTrailingPoints(s: string): { text: string; points: number | null } {
  let text = s.trim();
  let points: number | null = null;
  let changed = true;
  while (changed) {
    changed = false;
    const patterns: RegExp[] = [
      // "2000/2000 pts" or "2000 / 2000 points"
      /\s*(?:[-–—|]\s*)?\(?\[?(\d+)\s*\/\s*\d+\s*(?:pts?|points?)\]?\)?$/i,
      // "[410 pts]" or "[410]"
      /\s*(?:[-–—]\s*)?\[\s*(\d+)\s*(?:pts?|points?)?\s*\]$/i,
      // "(410 pts)" or "(410)"
      /\s*(?:[-–—]\s*)?\(\s*(\d+)\s*(?:pts?|points?)?\s*\)$/i,
      // "(10) Points", as the app writes an enhancement's price
      /\s*(?:[-–—]\s*)?\(\s*(\d+)\s*\)\s*(?:pts?|points?)$/i,
      // "- 410 pts" or "410 pts"
      /\s+(?:[-–—]\s*)?(\d+)\s*(?:pts?|points?)$/i,
    ];
    for (const re of patterns) {
      const m = text.match(re);
      if (m) {
        if (points === null) points = Number(m[1]);
        text = text.slice(0, m.index).trim();
        changed = true;
        break;
      }
    }
  }
  text = text.replace(/\s*[-–—|:]\s*$/, '').trim();
  return { text, points };
}

function isDivider(clean: string): boolean {
  return /^[-=_*~]{3,}$/.test(clean);
}

function isBoilerplate(clean: string): boolean {
  const h = stripHeadingChrome(clean);
  if (!h) return true;
  if (isDivider(h)) return true;
  if (/^created with\b/i.test(h)) return true;
  if (/^exported (?:from|with|by)\b/i.test(h)) return true;
  if (/^app\s*:\s*[\d.]+/i.test(h)) return true;
  if (/^(?:app|server|data)\s+version\s*:/i.test(h)) return true;
  if (/^https?:\/\//i.test(h)) return true;
  if (/^general'?s?\s+handbook\b/i.test(h)) return true;
  if (/^grand\s+alliance\s*[:-]/i.test(h)) return true;
  if (
    /^(?:drops|auxiliaries|auxiliary\s+units?|wounds|health|regiments|points\s+limit|battle\s+size|points|total|pts|show\/hide\s+options|battlepack|season|game\s+type)\s*[:-]/i.test(
      h,
    )
  ) {
    return true;
  }
  // Standalone total line such as "2000/2000 pts", "Total 2000 pts", "TOTAL: 2000/2000 pts"
  if (/^(?:total\s*[:-]?\s*)?\d+(?:\s*\/\s*\d+)?\s*(?:pts?|points?)$/i.test(h)) return true;
  return false;
}

function extractTotalPoints(clean: string): number | null {
  const h = stripHeadingChrome(clean);
  const slash = h.match(/(?:^|\s|\(|\[)(\d+)\s*\/\s*\d+\s*(?:pts?|points?)\)?\]?$/i);
  if (slash) return Number(slash[1]);
  const total = h.match(/^(?:total|points|pts)\s*[:-]\s*(\d+)(?:\s*\/\s*\d+)?\s*(?:pts?|points?)?$/i);
  if (total) return Number(total[1]);
  const standalone = h.match(/^(\d+)\s*(?:pts?|points?)$/i);
  if (standalone) return Number(standalone[1]);
  return null;
}

function prepareLines(input: string): PreparedLine[] {
  const out: PreparedLine[] = [];
  for (const line of input.split(/\r?\n/)) {
    const raw = line.trim();
    if (!raw) continue;
    const indent = measureIndent(line);
    const clean = normalizeTypography(raw).replace(/\s+/g, ' ').trim();
    if (!clean || isDivider(clean)) continue;
    const { bulleted, text } = stripBullet(clean);
    const headingText = stripTrailingPoints(stripHeadingChrome(text)).text;
    out.push({ raw, clean, indent, bulleted, text, headingText });
  }
  return out;
}

/** Splits a composite header like `Seraphon | Sunclaw Starhost` or `Seraphon - Sunclaw Starhost`. */
function splitHeaderSegments(s: string): string[] {
  if (s.includes('|')) return s.split('|').map((p) => p.trim()).filter(Boolean);
  if (/\s-\s/.test(s)) return s.split(/\s-\s/).map((p) => p.trim()).filter(Boolean);
  if (s.includes(':')) return s.split(':').map((p) => p.trim()).filter(Boolean);
  return [s];
}

function detectFaction(lines: PreparedLine[]): { faction: FactionSlug | null; inferred: boolean } {
  // 1. Explicit `Faction: ...` or `Army: ...` line.
  for (const l of lines) {
    const m = l.text.match(/^(?:faction|army)\s*[:-]\s*(.+)$/i);
    if (m) {
      const hit = matchFaction(stripTrailingPoints(m[1]!).text);
      if (hit) return { faction: hit, inferred: false };
    }
  }
  // 2. Standalone faction line or composite header line (`Seraphon | Sunclaw Starhost`, etc.).
  for (const l of lines) {
    const stripped = stripTrailingPoints(stripHeadingChrome(l.text)).text;
    const direct = matchFaction(stripped);
    if (direct) return { faction: direct, inferred: false };
    for (const seg of splitHeaderSegments(stripped)) {
      const hit = matchFaction(seg);
      if (hit) return { faction: hit, inferred: false };
    }
  }
  // 3. Fallback: infer uniquely from battle formations or warscrolls present in the paste.
  const scores = new Map<FactionSlug, number>();
  for (const slug of factionSlugs()) scores.set(slug, 0);
  for (const l of lines) {
    const stripped = stripTrailingPoints(stripHeadingChrome(l.text)).text
      .replace(/^\d+\s*x\s+/i, '')
      .trim();
    for (const slug of factionSlugs()) {
      if (matchFormation(slug, stripped) || matchWarscroll(slug, stripped)) {
        scores.set(slug, (scores.get(slug) ?? 0) + 1);
      }
    }
  }
  const ranked = [...scores.entries()].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  if (ranked.length === 1 || (ranked.length > 1 && ranked[0]![1] > ranked[1]![1])) {
    return { faction: ranked[0]![0], inferred: true };
  }
  return { faction: null, inferred: false };
}

function stripEnhancementChrome(text: string): string {
  let s = stripTrailingPoints(text).text;
  s = s
    .replace(
      /^(?:heroic\s+traits?|artefacts?(?:\s+of\s+power)?|monstrous\s+traits?|aspects?\s+of\s+the\s+deepwoods?|enhancements?)\s*[:-]\s*/i,
      '',
    )
    .replace(
      /\s*\((?:heroic\s+trait|artefact(?:\s+of\s+power)?|monstrous\s+trait|aspect\s+of\s+the\s+deepwoods?|enhancement)\)\s*$/i,
      '',
    )
    .trim();
  return s;
}

function matchWeaponOnWarscroll(
  warscroll: Warscroll,
  rawName: string,
): Warscroll['weapons'][number] | null {
  const candidates = new Set<string>();
  const base = normalizeName(rawName);
  if (!base) return null;
  candidates.add(base);
  if (base.endsWith('s') && base.length > 2) candidates.add(base.slice(0, -1));
  if (base.endsWith('es') && base.length > 3) candidates.add(base.slice(0, -2));
  for (const w of warscroll.weapons) {
    const wn = normalizeName(w.name);
    if (candidates.has(wn)) return w;
    if (wn.endsWith('s') && candidates.has(wn.slice(0, -1))) return w;
  }
  return null;
}

function tryParseWeaponOption(
  warscroll: Warscroll,
  text: string,
): { weapon: Warscroll['weapons'][number]; count: number } | null {
  const cleaned = stripTrailingPoints(text)
    .text.replace(/^weapons?\s*[:-]\s*/i, '')
    .trim();
  // "2x Moonstone Hammer", "2 x Moonstone Hammers"
  const prefix = cleaned.match(/^(\d+)\s*x\s+(.+)$/i);
  if (prefix) {
    const w = matchWeaponOnWarscroll(warscroll, prefix[2]!);
    if (w) return { weapon: w, count: Number(prefix[1]) };
  }
  // "Moonstone Hammer x2", "Moonstone Hammer x 2"
  const suffixX = cleaned.match(/^(.+?)\s+x\s*(\d+)$/i);
  if (suffixX) {
    const w = matchWeaponOnWarscroll(warscroll, suffixX[1]!);
    if (w) return { weapon: w, count: Number(suffixX[2]) };
  }
  // "Moonstone Hammer (2)"
  const suffixParen = text.trim().match(/^(.+?)\s*\(\s*(\d+)\s*\)$/);
  if (suffixParen) {
    const w = matchWeaponOnWarscroll(warscroll, suffixParen[1]!);
    if (w) return { weapon: w, count: Number(suffixParen[2]) };
  }
  return null;
}

function isCommandModelNote(warscroll: Warscroll, text: string): boolean {
  const cleaned = stripTrailingPoints(text)
    .text.replace(/^\d+\s*x\s+/i, '')
    .trim();
  const n = normalizeName(cleaned);
  if (n === 'champion') return warscroll.keywords.some((k) => bareKeyword(k) === 'CHAMPION');
  if (n === 'musician') return warscroll.keywords.some((k) => bareKeyword(k) === 'MUSICIAN');
  if (n === 'standard bearer')
    return warscroll.keywords.some((k) => bareKeyword(k) === 'STANDARD BEARER');
  return false;
}

function tryApplyUnitModifier(faction: FactionSlug, unit: ParsedUnit, text: string): boolean {
  const stripped = stripTrailingPoints(text).text;
  const norm = normalizeName(stripped);
  if (!norm) return false;

  if (norm === 'general') {
    unit.general = true;
    return true;
  }
  if (norm === 'reinforced') {
    unit.reinforced = true;
    return true;
  }

  const enhCandidate = stripEnhancementChrome(text);
  const enh = matchEnhancement(faction, enhCandidate);
  if (enh) {
    if (!unit.enhancementIds.includes(enh.option.id)) {
      unit.enhancements.push(enh.option.name);
      unit.enhancementIds.push(enh.option.id);
    }
    return true;
  }

  const weapon = tryParseWeaponOption(unit.warscroll, text);
  if (weapon) {
    unit.weapons[weapon.weapon.name] = weapon.count;
    unit.weaponIds[weapon.weapon.name] = weapon.weapon.id;
    return true;
  }

  if (isCommandModelNote(unit.warscroll, text)) {
    return true;
  }

  return false;
}

interface UnitLineMatch {
  warscroll: Warscroll;
  leadingCount: number | null;
  inlineModifiers: string[];
}

function tryMatchUnitLine(faction: FactionSlug, text: string): UnitLineMatch | null {
  let working = text.trim();
  const inlineModifiers: string[] = [];

  // New Recruit inline colon modifiers after points, e.g.
  // "Saurus Scar-Veteran on Carnosaur [200 pts]: Incandescent Rectrices, Armour Cruncher [10 pts]"
  // or "Lord Kroak [410 pts]: General"
  const colonIdx = working.indexOf(':');
  if (colonIdx > 0) {
    const left = working.slice(0, colonIdx).trim();
    const right = working.slice(colonIdx + 1).trim();
    const leftProbe = stripTrailingPoints(left)
      .text.replace(/^\d+\s*x\s+/i, '')
      .replace(/\s*\((?:general|reinforced)\)\s*/gi, ' ')
      .trim();
    if (right && matchWarscroll(faction, leftProbe)) {
      working = left;
      inlineModifiers.push(
        ...right
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean),
      );
    }
  }

  // Leading model/unit count prefix, e.g. "6x Kroxigor [400 pts]" or "1x Lord Kroak (410)"
  let leadingCount: number | null = null;
  const countMatch = working.match(/^(\d+)\s*x\s+(.+)$/i);
  if (countMatch) {
    leadingCount = Number(countMatch[1]);
    working = countMatch[2]!.trim();
  }

  // Strip trailing points first.
  working = stripTrailingPoints(working).text;

  // Extract explicit `(General)` or `(Reinforced)` parentheticals without touching Scourge variants.
  let tagChanged = true;
  while (tagChanged) {
    tagChanged = false;
    const tag = working.match(/\s*\((general|reinforced)\)\s*$/i);
    if (tag) {
      inlineModifiers.push(tag[1]!);
      working = working.slice(0, tag.index).trim();
      working = stripTrailingPoints(working).text;
      tagChanged = true;
    }
  }

  // 1. Try matching the full name first (keeps commas like "Belthanos, First Thorn of Kurnoth").
  const exact = matchWarscroll(faction, working);
  if (exact) return { warscroll: exact, leadingCount, inlineModifiers };

  // 1b. The GW app writes a season variant as a prefix, "Scourge of Aqshy: Huskard on
  // Thundertusk"; the data names it "Huskard on Thundertusk (Scourge of Aqshy)" (OM3).
  const season = working.match(/^(Scourge of [^:]+):\s*(.+)$/i);
  if (season) {
    const hit = matchWarscroll(faction, `${season[2]!.trim()} (${season[1]!.trim()})`);
    if (hit) return { warscroll: hit, leadingCount, inlineModifiers };
  }

  // 2. If there are commas, try stripping trailing comma-separated modifiers, e.g.
  // "Kroxigor, Reinforced, 2x Moonstone Hammer".
  if (working.includes(',')) {
    const parts = working.split(',').map((p) => p.trim());
    for (let cut = parts.length - 1; cut >= 1; cut--) {
      const candidate = parts.slice(0, cut).join(', ');
      const hit = matchWarscroll(faction, candidate);
      if (hit) {
        const trailing = parts.slice(cut).filter(Boolean);
        return {
          warscroll: hit,
          leadingCount,
          inlineModifiers: [...trailing, ...inlineModifiers],
        };
      }
    }
  }

  return null;
}

function detectSectionHeader(
  headingText: string,
  clean: string,
): { kind: 'section'; section: Section; regiment?: number } | null {
  const h = stripTrailingPoints(stripHeadingChrome(clean)).text;
  if (/^general'?s?\s+regiment$/i.test(h)) {
    return { kind: 'section', section: 'regiment', regiment: 0 };
  }
  const regNum = h.match(/^regiment\s*(\d+)$/i);
  if (regNum) {
    return { kind: 'section', section: 'regiment', regiment: Number(regNum[1]) };
  }
  if (/^regiment$/i.test(h)) {
    return { kind: 'section', section: 'regiment' };
  }
  if (/^faction\s+terrain$/i.test(h)) return { kind: 'section', section: 'terrain' };
  if (/^battle\s+tactics?(?:\s+cards?)?$/i.test(h)) return { kind: 'section', section: 'tactics' };
  if (/^spell\s+lore$/i.test(h)) return { kind: 'section', section: 'spellLore' };
  if (/^prayer\s+lore$/i.test(h)) return { kind: 'section', section: 'prayerLore' };
  if (/^manifestation\s+lore$/i.test(h)) return { kind: 'section', section: 'manifestationLore' };
  if (/^lores$/i.test(h)) return { kind: 'section', section: 'lores' };
  if (/^(?:auxiliary\s+units?|auxiliaries)$/i.test(h))
    return { kind: 'section', section: 'auxiliary' };
  if (/^regiments?\s+of\s+renown$/i.test(h)) return { kind: 'section', section: 'renown' };
  if (/^configuration$/i.test(h)) return { kind: 'section', section: 'config' };
  if (/^(?:army\s+roster|army\s+composition|battle\s+formation)$/i.test(h)) {
    return { kind: 'section', section: 'header' };
  }
  // Also handle regiment headers with trailing labels, e.g. "General's Regiment (1110)" already
  // stripped by stripTrailingPoints above, or "Regiment 1:"
  if (/^general'?s?\s+regiment$/i.test(headingText)) {
    return { kind: 'section', section: 'regiment', regiment: 0 };
  }
  return null;
}

/**
 * Parses a pasted army list (GW AoS app share format or New Recruit plain-text export) into an
 * `ArmyList` resolved against the faction BSData catalog. Pure.
 */
export function importList(text: string, id = 'imported'): ListImportResult {
  const lines = prepareLines(text);
  if (lines.length === 0) {
    return {
      list: null,
      unmatched: [],
      warnings: ['Paste an army list to import.'],
      resolvedIds: null,
    };
  }

  const detected = detectFaction(lines);
  if (!detected.faction) {
    const supported = factionSlugs().map(factionLabel).join(', ');
    const candidateLines = lines
      .filter((l) => !isBoilerplate(l.clean) && !detectSectionHeader(l.headingText, l.clean))
      .slice(0, 5)
      .map((l) => l.raw);
    return {
      list: null,
      unmatched: candidateLines,
      warnings: [`Could not identify a supported faction (${supported}).`],
      resolvedIds: null,
    };
  }

  const factionSlug = detected.faction;
  const faction = factionOf(factionSlug);
  const unmatched: string[] = [];
  const warnings: string[] = [];

  if (detected.inferred) {
    warnings.push(`No faction header found; assumed ${factionLabel(factionSlug)}.`);
  }

  let section: Section = 'header';
  let title: string | null = null;
  let seenFactionLine = false;
  let statedTotalPoints: number | null = null;
  let formation: Faction['battleFormations'][number] | null = null;
  const lores: {
    spell?: Faction['lores'][number];
    prayer?: Faction['lores'][number];
    manifestation?: Faction['lores'][number];
  } = {};
  const tacticCards: BattleTacticCard[] = [];
  const terrainState: { value: Warscroll | null } = { value: null };

  let regimentNum = 0;
  let nextRegimentNum = 1;
  const units: ParsedUnit[] = [];
  let currentUnit: ParsedUnit | null = null;

  const assignLore = (
    ref: Faction['lores'][number],
    expectedKind?: 'spell' | 'prayer' | 'manifestation',
  ): boolean => {
    if (expectedKind && ref.kind !== expectedKind) return false;
    lores[ref.kind] = ref;
    return true;
  };

  const handleTacticValue = (value: string, rawLine: string): void => {
    const stripped = stripTrailingPoints(value).text;
    const direct = matchTacticCard(stripped);
    if (direct) {
      tacticCards.push(direct);
      return;
    }
    const parts = stripped
      .split(/[,;|/]/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length === 0) {
      unmatched.push(rawLine);
      return;
    }
    let anyFailed = false;
    for (const part of parts) {
      const card = matchTacticCard(part);
      if (card) tacticCards.push(card);
      else anyFailed = true;
    }
    if (anyFailed) unmatched.push(rawLine);
  };

  const handleLoreValue = (
    value: string,
    rawLine: string,
    expectedKind?: 'spell' | 'prayer' | 'manifestation',
  ): void => {
    const stripped = stripTrailingPoints(value).text;
    if (!stripped || /^none$/i.test(stripped) || stripped === '-') return;
    const ref = matchLoreRef(factionSlug, stripped);
    if (ref && assignLore(ref, expectedKind)) return;
    // The GW app names a lore's season after it, "Proclamations of Murder (Scourge of Aqshy)";
    // when the data has no such variant the lore is the plain one (BK3, I471).
    const season = stripped.match(/^(.+?)\s*\(\s*Scourge of [^)]+\)$/i);
    if (season && !ref) {
      const plain = matchLoreRef(factionSlug, season[1]!);
      if (plain && assignLore(plain, expectedKind)) return;
    }
    unmatched.push(rawLine);
  };

  const addMatchedUnit = (match: UnitLineMatch, rawLine: string): void => {
    if (isFactionTerrain(match.warscroll)) {
      terrainState.value = match.warscroll;
      currentUnit = null;
      return;
    }
    const reinforced =
      match.leadingCount !== null &&
      match.warscroll.reinforce.allowed &&
      match.leadingCount === match.warscroll.unitSize * 2;
    const parsed: ParsedUnit = {
      warscroll: match.warscroll,
      regiment: regimentNum,
      general: false,
      reinforced,
      enhancements: [],
      enhancementIds: [],
      weapons: {},
      weaponIds: {},
    };
    for (const mod of match.inlineModifiers) {
      if (!tryApplyUnitModifier(factionSlug, parsed, mod)) {
        unmatched.push(`${rawLine} (${mod})`);
      }
    }
    units.push(parsed);
    currentUnit = parsed;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const { raw, clean, indent, bulleted, text, headingText } = line;

    // Track stated total points from line 0 or standalone total lines.
    if (i === 0 || /^(?:total|points|pts)\b/i.test(clean) || /^\d+\s*\/\s*\d+/.test(clean)) {
      const pts = extractTotalPoints(clean);
      if (pts !== null && statedTotalPoints === null) statedTotalPoints = pts;
    }

    // 1. Section headers always switch section (even out of config/header/regiment).
    const sec = detectSectionHeader(headingText, clean);
    if (sec) {
      section = sec.section;
      currentUnit = null;
      if (sec.section === 'regiment') {
        if (sec.regiment !== undefined) {
          regimentNum = sec.regiment;
          if (sec.regiment > 0) nextRegimentNum = Math.max(nextRegimentNum, sec.regiment + 1);
        } else {
          regimentNum = nextRegimentNum++;
        }
      }
      continue;
    }

    // 2. Boilerplate lines (GHB, Drops, Created with..., App version, totals).
    if (isBoilerplate(clean)) continue;

    // 3. Inline labelled directives recognised anywhere (GW app + New Recruit).
    const factionLabelMatch = text.match(/^(?:faction|army)\s*[:-]\s*(.+)$/i);
    if (factionLabelMatch) {
      seenFactionLine = true;
      continue;
    }
    const formationLabelMatch = text.match(/^battle\s+formation\s*[:-]\s*(.+)$/i);
    if (formationLabelMatch) {
      const val = stripTrailingPoints(formationLabelMatch[1]!).text;
      const hit = matchFormation(factionSlug, val);
      if (hit) formation = hit;
      else unmatched.push(raw);
      continue;
    }
    const spellMatch = text.match(/^spell\s+lore\s*[:-]\s*(.+)$/i);
    if (spellMatch) {
      handleLoreValue(spellMatch[1]!, raw, 'spell');
      continue;
    }
    const prayerMatch = text.match(/^prayer\s+lore\s*[:-]\s*(.+)$/i);
    if (prayerMatch) {
      handleLoreValue(prayerMatch[1]!, raw, 'prayer');
      continue;
    }
    const manifMatch = text.match(/^manifestation\s+lore\s*[:-]\s*(.+)$/i);
    if (manifMatch) {
      handleLoreValue(manifMatch[1]!, raw, 'manifestation');
      continue;
    }
    const tacticsMatch = text.match(/^battle\s+tactics?(?:\s+cards?)?\s*[:-]\s*(.+)$/i);
    if (tacticsMatch) {
      handleTacticValue(tacticsMatch[1]!, raw);
      continue;
    }
    const terrainMatch = text.match(/^faction\s+terrain\s*[:-]\s*(.+)$/i);
    if (terrainMatch) {
      const val = stripTrailingPoints(terrainMatch[1]!).text;
      if (val && !/^none$/i.test(val) && val !== '-') {
        const w = matchWarscroll(factionSlug, val);
        if (w && isFactionTerrain(w)) terrainState.value = w;
        else unmatched.push(raw);
      }
      continue;
    }

    // 4. Section-specific parsing.
    if (section === 'config') continue;

    if (section === 'auxiliary' || section === 'renown') {
      unmatched.push(raw);
      continue;
    }

    if (section === 'spellLore') {
      handleLoreValue(text, raw, 'spell');
      continue;
    }
    if (section === 'prayerLore') {
      handleLoreValue(text, raw, 'prayer');
      continue;
    }
    if (section === 'manifestationLore') {
      handleLoreValue(text, raw, 'manifestation');
      continue;
    }
    if (section === 'lores') {
      handleLoreValue(text, raw);
      continue;
    }
    if (section === 'tactics') {
      handleTacticValue(text, raw);
      continue;
    }
    if (section === 'terrain') {
      const val = stripTrailingPoints(text).text;
      if (!val || /^none$/i.test(val) || val === '-') continue;
      const w = matchWarscroll(factionSlug, val);
      if (w && isFactionTerrain(w)) terrainState.value = w;
      else unmatched.push(raw);
      continue;
    }

    if (section === 'header') {
      const stripped = stripTrailingPoints(stripHeadingChrome(text)).text;
      // Standalone faction line (`Seraphon`).
      if (matchFaction(stripped) === factionSlug) {
        seenFactionLine = true;
        continue;
      }
      // Composite `Faction | Formation` line.
      if (stripped.includes('|')) {
        const parts = stripped.split('|').map((p) => p.trim());
        if (parts.length === 2 && matchFaction(parts[0]!) === factionSlug) {
          seenFactionLine = true;
          const hit = matchFormation(factionSlug, parts[1]!);
          if (hit) formation = hit;
          else unmatched.push(raw);
          continue;
        }
      }
      // Bare battle formation line (`Sunclaw Starhost`).
      const formHit = matchFormation(factionSlug, stripped);
      if (formHit) {
        formation = formHit;
        continue;
      }
      // Bare lore line in header.
      const loreHit = matchLoreRef(factionSlug, stripped);
      if (loreHit) {
        assignLore(loreHit);
        continue;
      }
      // Bare tactic card in header.
      const cardHit = matchTacticCard(stripped);
      if (cardHit) {
        tacticCards.push(cardHit);
        continue;
      }
      // Bare faction terrain in header.
      const terrainHit = matchWarscroll(factionSlug, stripped);
      if (terrainHit && isFactionTerrain(terrainHit)) {
        terrainState.value = terrainHit;
        continue;
      }
      // First line before faction/formation is the user's list title (keep original dashes/case).
      if (i === 0 && !seenFactionLine) {
        const rawTitle = stripTrailingPoints(stripHeadingChrome(raw)).text;
        if (rawTitle) title = rawTitle;
        // New Recruit first line often looks like "Seraphon - Sunclaw Starhost - [2000 pts]".
        const segs = splitHeaderSegments(stripped);
        if (segs.length >= 2 && matchFaction(segs[0]!) === factionSlug) {
          const maybeForm = matchFormation(factionSlug, segs[1]!);
          if (maybeForm) formation = maybeForm;
        }
        continue;
      }
      unmatched.push(raw);
      continue;
    }

    // section === 'regiment'
    if (bulleted || indent >= 2) {
      if (currentUnit && tryApplyUnitModifier(factionSlug, currentUnit, text)) {
        continue;
      }
      // Support lists whose units themselves are bulleted (`- Saurus Warriors (140)`).
      const bulletUnit = tryMatchUnitLine(factionSlug, text);
      if (bulletUnit) {
        addMatchedUnit(bulletUnit, raw);
        continue;
      }
      unmatched.push(raw);
      continue;
    }

    // Unbulleted, unindented line inside a regiment: unit first, then fallback to unit modifier.
    const unitMatch = tryMatchUnitLine(factionSlug, text);
    if (unitMatch) {
      addMatchedUnit(unitMatch, raw);
      continue;
    }
    if (currentUnit && tryApplyUnitModifier(factionSlug, currentUnit, text)) {
      continue;
    }
    // Unknown unit line: clear currentUnit so any bullets under it don't attach to the previous unit.
    currentUnit = null;
    unmatched.push(raw);
  }

  if (units.length === 0) {
    warnings.push('No units could be matched from the pasted text.');
    return { list: null, unmatched, warnings, resolvedIds: null };
  }

  // Sort units stably by regiment order (General's Regiment = 0 first).
  const sortedUnits = units
    .map((u, idx) => ({ u, idx }))
    .sort((a, b) => a.u.regiment - b.u.regiment || a.idx - b.idx)
    .map(({ u }) => u);

  // If no explicit `General` marker appeared, the first unit of Regiment 0 is the general when eligible.
  if (!sortedUnits.some((u) => u.general)) {
    const reg0First = sortedUnits.find((u) => u.regiment === 0);
    if (reg0First && reg0First.warscroll.canBeGeneral) {
      reg0First.general = true;
    }
  }

  // Formation fallback so the returned list satisfies ArmyListSchema.
  if (!formation) {
    formation = faction.battleFormations[0]!;
    warnings.push(`No battle formation found; defaulted to "${formation.name}".`);
  }

  // Battle tactic cards fallback so the returned list satisfies ArmyListSchema's 2-tuple.
  const finalCards: BattleTacticCard[] = [];
  for (const c of tacticCards) {
    if (finalCards.length < 2) finalCards.push(c);
  }
  if (tacticCards.length > 2) {
    warnings.push(`More than 2 battle tactic cards found; kept the first two.`);
  }
  if (finalCards.length < 2) {
    const chosenIds = new Set(finalCards.map((c) => c.id));
    const defaults: string[] = [];
    for (const c of TACTIC_CARDS) {
      if (finalCards.length >= 2) break;
      if (!chosenIds.has(c.id)) {
        finalCards.push(c);
        chosenIds.add(c.id);
        defaults.push(c.name);
      }
    }
    warnings.push(
      tacticCards.length === 0
        ? `No battle tactic cards found; defaulted to ${defaults.join(' and ')}.`
        : `Only one battle tactic card found; defaulted the second to ${defaults[0]!}.`,
    );
  }

  const finalTitle = (title ?? `${factionLabel(factionSlug)} – ${formation.name}`)
    .trim()
    .slice(0, 100);

  const listUnits: ArmyListUnit[] = sortedUnits.map((u) => {
    const entry: ArmyListUnit = { name: u.warscroll.name, regiment: u.regiment };
    if (u.reinforced) entry.reinforced = true;
    if (u.general) entry.general = true;
    if (u.enhancements.length > 0) entry.enhancements = u.enhancements;
    if (Object.keys(u.weapons).length > 0) entry.weapons = u.weapons;
    return entry;
  });

  const list: ArmyList = {
    id,
    title: finalTitle,
    faction: factionSlug,
    formation: formation.name,
    ...(lores.spell ? { spellLore: lores.spell.name } : {}),
    ...(lores.prayer ? { prayerLore: lores.prayer.name } : {}),
    ...(lores.manifestation ? { manifestationLore: lores.manifestation.name } : {}),
    tacticCards: [finalCards[0]!.name, finalCards[1]!.name],
    units: listUnits,
    ...(terrainState.value ? { factionTerrain: terrainState.value.name } : {}),
  };

  const resolvedIds: ResolvedListIds = {
    factionId: faction.id,
    formationId: formation.id,
    ...(lores.spell ? { spellLoreId: lores.spell.id } : {}),
    ...(lores.prayer ? { prayerLoreId: lores.prayer.id } : {}),
    ...(lores.manifestation ? { manifestationLoreId: lores.manifestation.id } : {}),
    tacticCardIds: [finalCards[0]!.id, finalCards[1]!.id],
    ...(terrainState.value ? { factionTerrainId: terrainState.value.id } : {}),
    units: sortedUnits.map((u) => ({
      warscrollId: u.warscroll.id,
      enhancementIds: u.enhancementIds,
      weaponIds: u.weaponIds,
    })),
  };

  const computedTotal = listPoints(list).total;
  if (statedTotalPoints !== null && statedTotalPoints !== computedTotal) {
    warnings.push(
      `Pasted total was ${statedTotalPoints} pts, but the game data totals ${computedTotal} pts.`,
    );
  }

  return { list, unmatched, warnings, resolvedIds };
}
