/** The battleplan being played: how it scores, its twist, and which objective is which. */
import { objectiveLabel } from '../game/eventText.js';
import { playerName, scenario } from '../game/engine.js';
import { useGameState, useHuman } from '../game/hooks.js';
import { useGame } from '../game/instance.js';
import { BattleplanRules } from '../battleplans/BattleplanRules.js';
import { battleplanNow, OBJECTIVE_KINDS } from '../battleplans/battleplanText.js';
import { ObjectiveGlyph } from '../battleplans/ObjectiveGlyph.js';
import { Drawer } from './Drawer.js';

export function BattleplanDrawer() {
  const id = useGame((s) => s.session.battleplan);
  const state = useGameState();
  const human = useHuman();
  const { battlefield } = scenario;
  const terrainName = (t: string) => battlefield.terrain.find((x) => x.id === t)?.name ?? t;
  const now = battleplanNow(id, state, terrainName, objectiveLabel);
  const objectives = battlefield.objectives.filter((o) => !state.removedObjectives?.includes(o.id));
  return (
    <Drawer title={battlefield.name} testId="battleplan">
      {now.length > 0 && (
        <ul className="battleplan-now" data-testid="battleplan-now">
          {now.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      <BattleplanRules id={id} />
      <h3>Objectives</h3>
      <ul className="objective-list" data-testid="objective-list">
        {objectives.map((o) => {
          const by = state.objectives.find((x) => x.id === o.id)?.controller ?? null;
          return (
            <li key={o.id} className={`objective-key kind-${o.kind}`}>
              <svg viewBox="-1.2 -1.2 2.4 2.4" width="26" height="26" aria-hidden="true">
                <ObjectiveGlyph kind={o.kind} />
              </svg>
              <span>{OBJECTIVE_KINDS[o.kind] ?? objectiveLabel(o.id)}</span>
              <span className={by === null ? 'muted' : by === human ? 'friendly' : 'enemy'}>
                {by === null ? 'No one' : by === human ? 'You' : playerName(by)}
              </span>
            </li>
          );
        })}
      </ul>
    </Drawer>
  );
}
