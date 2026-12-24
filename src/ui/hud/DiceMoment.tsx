/**
 * A short roll of the dice over the board for a charge or a big spell (UX8): about half a second of
 * rolling, then the result. It never holds the game up: a tap anywhere ends it and still does what
 * it was meant to do.
 */
import { useEffect, useState } from 'react';
import { chargeOdds } from '../game/chargeOdds.js';
import { diceMoment, type DiceMoment as Moment } from '../game/diceMoment.js';
import { scenario } from '../game/engine.js';
import { useHuman } from '../game/hooks.js';
import { useGame } from '../game/instance.js';
import { useSettings } from '../game/settings.js';
import { useUi } from '../game/uiStore.js';

const ROLL_MS = 500;
const SHOW_MS = 1000;

/** Where the pips of each face sit, on a 3 by 3 grid numbered from the top left. */
const PIPS: Record<number, number[]> = {
  1: [4],
  2: [2, 6],
  3: [2, 4, 6],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function Face({ value }: { value: number }) {
  return (
    <svg className="moment-die" viewBox="0 0 30 30" aria-hidden="true">
      <rect x="1" y="1" width="28" height="28" rx="6" />
      {(PIPS[value] ?? []).map((n) => (
        <circle key={n} cx={7.5 + (n % 3) * 7.5} cy={7.5 + Math.floor(n / 3) * 7.5} r="2.6" />
      ))}
    </svg>
  );
}

let nonce = 0;

/** Starts a moment when an action rolls dice worth one. Off in tests, unless they ask for it. */
function useDiceWatch(): void {
  const on = useSettings((s) => s.dice);
  const fast = useGame((s) => s.fast);
  const wanted = on && (!fast || new URLSearchParams(window.location.search).get('dice') === '1');
  useEffect(() => {
    if (!wanted) return;
    return useGame.subscribe((now, before) => {
      const [h, was] = [now.session.history, before.session.history];
      // Only a new action of the game being played: not a resumed game, a new one or an undo.
      if (now.gameId !== before.gameId || h.length !== was.length + 1) return;
      const last = h[h.length - 1]!;
      const roll = diceMoment(last.events, last.before.units, (id) => {
        const { dice, targets } = chargeOdds(scenario, last.before, last.before.units[id]!);
        return targets[0] ? { dice, need: targets[0].need } : null;
      });
      if (roll) useUi.getState().setDice({ ...roll, nonce: ++nonce });
    });
  }, [wanted]);
}

export function DiceMoment() {
  useDiceWatch();
  const moment = useUi((s) => s.dice);
  return moment ? <Rolling key={moment.nonce} moment={moment} /> : null;
}

function Rolling({ moment }: { moment: Moment }) {
  const human = useHuman();
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [rolling, setRolling] = useState(!calm);
  const [faces, setFaces] = useState(moment.dice);
  useEffect(() => {
    const end = () => useUi.getState().setDice(null);
    const spin = setInterval(
      () => setFaces(moment.dice.map(() => 1 + Math.floor(Math.random() * 6))),
      70,
    );
    const land = setTimeout(
      () => {
        clearInterval(spin);
        setFaces(moment.dice);
        setRolling(false);
        if (useSettings.getState().vibrate) navigator.vibrate?.(moment.good ? [15, 40, 25] : 40);
      },
      calm ? 0 : ROLL_MS,
    );
    const over = setTimeout(end, (calm ? 0 : ROLL_MS) + SHOW_MS);
    window.addEventListener('pointerdown', end, true);
    window.addEventListener('keydown', end, true);
    return () => {
      clearInterval(spin);
      clearTimeout(land);
      clearTimeout(over);
      window.removeEventListener('pointerdown', end, true);
      window.removeEventListener('keydown', end, true);
    };
  }, [moment, calm]);
  return (
    <div
      className={`dice-moment ${moment.player === human ? 'friendly' : 'enemy'} ${rolling ? 'rolling' : 'landed'}`}
      data-testid="dice-moment"
      role="status"
    >
      <p className="moment-title">{moment.title}</p>
      <div className="moment-dice">
        {faces.map((f, i) => (
          <Face key={i} value={f} />
        ))}
      </div>
      <p className={`moment-verdict ${moment.good ? 'good' : 'bad'}`}>
        {rolling ? '\u00a0' : `${moment.total} · ${moment.verdict}`}
      </p>
    </div>
  );
}
