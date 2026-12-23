/** Prompt router: picks the component for the human's pending decision. */
import { useEffect } from 'react';
import type { Decision } from '../../engine/index.js';
import { dispatch } from '../game/actions.js';
import { scenario } from '../game/engine.js';
import { useGameState, useHuman, useHumanDecision } from '../game/hooks.js';
import { useGame } from '../game/instance.js';
import { afterPain, plannedPain, skipsReaction } from '../game/reactionSkip.js';
import { useSettings } from '../game/settings.js';
import { useUi } from '../game/uiStore.js';
import { CreepingDreadPrompt } from './CreepingDreadPrompt.js';
import { FugitivePrompt } from './FugitivePrompt.js';
import { PrayerPrompt } from './PrayerPrompt.js';
import { PainPrompt } from './PainPrompt.js';
import { PackChoicePrompt } from './PackChoicePrompt.js';
import { PlaceOfPowerPrompt } from './PlaceOfPowerPrompt.js';
import { PriorityPrompt } from './PriorityPrompt.js';
import { RerollPrompt } from './RerollPrompt.js';
import { ReactionPrompt } from './ReactionPrompt.js';
import { EndlessGrowthPrompt } from './EndlessGrowthPrompt.js';
import { ScryPrompt } from './ScryPrompt.js';
import { SweepPrompt } from './SweepPrompt.js';
import { SeasonPrompt } from './SeasonPrompt.js';

export { ConfirmDialog } from './ConfirmDialog.js';
export { Chooser } from './Chooser.js';
export { GameEnd } from './GameEnd.js';

/**
 * Answers a reaction that needs no question: true while it does. The answer goes through the
 * engine like the player's own, so the game record stays complete.
 */
function useSkippedReaction(d: Decision | null): boolean {
  const state = useGameState();
  const muted = useUi((s) => s.muted);
  const plan = useUi((s) => s.painPlan);
  const askEvery = useSettings((s) => s.askEvery);
  const reaction = d?.kind === 'reaction' ? d : null;
  const pain = reaction?.options.find((o) => o.ability === 'fightThroughThePain');
  const planned = pain ? plannedPain(plan, state, pain) : null;
  const skip =
    !!reaction && planned === null && skipsReaction(scenario, state, reaction, muted, askEvery);
  const unit = pain?.unit;
  useEffect(() => {
    // `state` guards against answering whatever comes next if the effect runs twice.
    if ((!skip && planned === null) || useGame.getState().session.state !== state) return;
    if (planned !== null && unit) {
      const ui = useUi.getState();
      ui.setPainPlan(afterPain(ui.painPlan, unit));
      if (planned > 0) {
        dispatch({ t: 'ability', unit, abilityId: 'fight-through-the-pain', rageDice: planned });
        return;
      }
    }
    dispatch({ t: 'pass' });
  }, [skip, planned, unit, state]);
  return skip || planned !== null;
}

export function DecisionPrompts() {
  const d = useHumanDecision();
  const state = useGameState();
  const human = useHuman();
  const skipped = useSkippedReaction(d);
  if (!d || skipped) return null;
  if (d.kind === 'priority') return <PriorityPrompt d={d} />;
  if (d.kind === 'fugitive') {
    return <FugitivePrompt key="fugitive" d={d} />;
  }
  if (d.kind === 'prayer') return <PrayerPrompt key={`${d.unit}:${d.points}`} d={d} />;
  if (d.kind === 'reaction') {
    const glamour = d.options.find((o) => o.ability === 'glamourweave');
    if (glamour?.reroll)
      return (
        <RerollPrompt
          key={`${d.trigger}:${glamour.reroll.die}:${glamour.reroll.weapon}`}
          option={glamour}
        />
      );
    const pain = d.options.find((o) => o.ability === 'fightThroughThePain');
    if (pain) {
      return (
        <PainPrompt
          key={d.trigger}
          d={d}
          option={pain}
          fury={state.players[human].furyLevel ?? 0}
        />
      );
    }
    return <ReactionPrompt key={d.trigger} d={d} />;
  }
  if (d.kind === 'placeOfPower') return <PlaceOfPowerPrompt d={d} />;
  if (d.kind === 'alarielleSeason') {
    return <SeasonPrompt key={state.round} d={d} />;
  }
  if (d.kind === 'scry') return <ScryPrompt key={`${d.unit}:${d.dice.join('')}`} d={d} />;
  if (d.kind === 'endlessGrowth') {
    return <EndlessGrowthPrompt key={`${d.unit}:${d.stage}`} d={d} />;
  }
  if (d.kind === 'sweep') return <SweepPrompt key={d.unit} d={d} />;
  if (d.kind === 'packChoice') {
    return <PackChoicePrompt key={`${d.packId}:${d.key}:${state.stack.length}`} d={d} />;
  }
  if (d.kind === 'battleplanChoice') {
    return <PackChoicePrompt key={`${d.battleplanId}:${d.key}:${state.stack.length}`} d={d} />;
  }
  if (d.kind === 'creepingDread') {
    return <CreepingDreadPrompt key={state.round * 10 + state.turnIndex} d={d} />;
  }
  return null;
}
