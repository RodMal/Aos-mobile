/**
 * Two turns in a row are the biggest swing of a game: said once, over the top bar, as the second
 * one starts. It waits for the scores before it, never takes a tap and goes by itself; the top bar
 * then marks the turn until it is over.
 */
import { useEffect, useState } from 'react';
import type { PlayerId } from '../../engine/index.js';
import { playerName } from '../game/engine.js';
import { useDoubleTurn, useGameState, useHuman } from '../game/hooks.js';
import { useGame } from '../game/instance.js';

const SHOW_MS = 4000;

/** The double turn already announced, so it is not again when a summary or a drawer closes. */
let announced = '';

export function DoubleTurnBanner() {
  const player = useDoubleTurn();
  const { round } = useGameState();
  // A new one for each round, so each starts its own clock.
  return player === null ? null : <Banner key={round} player={player} />;
}

function Banner({ player }: { player: PlayerId }) {
  const human = useHuman();
  const { round, seizedThisRound } = useGameState();
  const gameId = useGame((s) => s.gameId);
  const key = `${gameId}:${round}`;
  const [over, setOver] = useState(() => key === announced);
  useEffect(() => {
    if (over) return;
    const t = setTimeout(() => {
      announced = key;
      setOver(true);
    }, SHOW_MS);
    return () => clearTimeout(t);
  }, [key, over]);
  if (over) return null;
  const mine = player === human;
  return (
    <div
      className={`double-turn ${mine ? 'friendly' : 'enemy'}`}
      role="status"
      data-testid="double-turn"
    >
      <strong>Double turn</strong>
      <span>
        {mine ? 'You take' : `${playerName(player)} take`} two turns in a row.
        {seizedThisRound === player &&
          (mine
            ? ' Your battle tactics do not score in this one.'
            : ' Their battle tactics do not score in this one.')}
      </span>
    </div>
  );
}
