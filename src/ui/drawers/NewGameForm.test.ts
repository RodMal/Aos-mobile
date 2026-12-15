import { describe, expect, it } from 'vitest';
import {
  SERAPHON_PLACEHOLDER,
  SERAPHON_SUNCLAW_KROAK,
  SERAPHON_SUNCLAW_STARHOST,
  SYLVANETH_LORDS_OF_THE_CLAN,
  type ArmyList,
} from '../../data/lists.js';
import { createEngine, createScenario } from '../../engine/index.js';
import { newSession } from '../game/session.js';
import { effectiveDeployMode, listHasDeployReserve } from '../game/deployMode.js';

describe('NewGameForm quick start with reserve / deep-strike abilities (M5k)', () => {
  it('detects reserve-deploy abilities from faction data (keyword or id), never by list id', () => {
    expect(listHasDeployReserve(SERAPHON_SUNCLAW_STARHOST)).toBe(true);
    expect(listHasDeployReserve(SERAPHON_SUNCLAW_KROAK)).toBe(true);
    expect(listHasDeployReserve(SYLVANETH_LORDS_OF_THE_CLAN)).toBe(false);
    expect(listHasDeployReserve(SERAPHON_PLACEHOLDER)).toBe(false);

    // Any custom list containing a unit with a DEPLOY reserve ability (e.g. The Hunt Begins).
    const customWithHunt: ArmyList = {
      ...SERAPHON_PLACEHOLDER,
      id: 'custom-hunt-test',
      units: [
        ...SERAPHON_PLACEHOLDER.units,
        { name: 'Saurus Scar-Veteran on Aggradon (Scourge of Aqshy)', regiment: 3 },
      ],
    };
    expect(listHasDeployReserve(customWithHunt)).toBe(true);
  });

  it('forces deploy mode on Quick start when either army has reserve / deep-strike abilities', () => {
    expect(
      effectiveDeployMode(false, [SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]),
    ).toBe(true);
    expect(
      effectiveDeployMode(false, [SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN]),
    ).toBe(true);
    expect(effectiveDeployMode(false, [SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_PLACEHOLDER])).toBe(
      false,
    );
    expect(effectiveDeployMode(true, [SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_PLACEHOLDER])).toBe(
      true,
    );
  });

  it('starting a session with effectiveDeployMode enters deployment when Hunters are present', () => {
    const lists: [ArmyList, ArmyList] = [SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST];
    const engine = createEngine(createScenario(lists));
    const deploy = effectiveDeployMode(false, lists);
    expect(deploy).toBe(true);
    const session = newSession(engine, 1, 0, { deploy });
    const d = engine.decision(session.state);
    expect(d?.kind).toBe('place');
    expect(d?.kind === 'place' && d.reason).toBe('deploy');
  });
});
