/** Shared prompt chrome: the modal frame, the sheet prompt, a die face and the peek bar. */
import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../components/Icon.js';
import { useUi } from '../game/uiStore.js';

export function Modal({
  title,
  children,
  testId,
}: {
  title: string;
  children: ReactNode;
  testId: string;
}) {
  return (
    <div className="modal-wrap" role="dialog" aria-modal="true" aria-label={title}>
      <div className="scrim" />
      <section className="modal" data-testid={testId}>
        <h2>{title}</h2>
        {children}
      </section>
    </div>
  );
}

/**
 * A prompt about the game in progress (a reaction, a choice between rounds): it takes the place of the sheet's content, so
 * the board stays in view and can be moved and tapped. It can be put away for the whole board; a
 * bar then brings it back, as it does when a drawer is opened over it.
 */
export function SheetPrompt({
  title,
  titleTestId,
  children,
  testId,
  label,
}: {
  title: string;
  titleTestId?: string;
  children: ReactNode;
  testId: string;
  /** What the bar says is waiting while it is put away; a reaction unless told otherwise. */
  label?: string;
}) {
  const slot = useUi((s) => s.promptSlot);
  const hidden = useUi((s) => s.promptHidden);
  const drawer = useUi((s) => s.drawer);
  const before = useRef<string | null>(null);
  useEffect(() => {
    // It is due now: whatever drawer is open (the log, say) closes so it cannot hide it.
    const ui = useUi.getState();
    before.current = ui.selected;
    ui.openDrawer(null);
    ui.setSheetExpanded(false);
    return () => useUi.getState().setPromptHidden(false);
  }, []);
  const reopen = () => {
    const ui = useUi.getState();
    // The unit card opened meanwhile closes again.
    if (hidden && ui.selected !== before.current) ui.select(before.current);
    ui.setPromptHidden(false);
  };
  return (
    <>
      {(hidden || drawer !== null) && <PeekBar onReopen={reopen} label={label} />}
      {slot &&
        !hidden &&
        createPortal(
          <section className="panel prompt-panel" aria-label={title} data-testid={testId}>
            <header className="prompt-head">
              <h2 className="panel-title" data-testid={titleTestId}>
                {title}
              </h2>
              <button
                className="btn small-btn"
                data-testid="reaction-see-map"
                onClick={() => useUi.getState().setPromptHidden(true)}
              >
                <Icon name="chevron" size={16} />
                Hide
              </button>
            </header>
            {children}
          </section>,
          slot,
        )}
    </>
  );
}

/** Shown on the end-of-turn prompts: what waits behind them. */
export function EndOfTurnNote() {
  return (
    <p className="small end-turn-note" data-testid="end-turn-note">
      The turn is ending. End-of-turn abilities (heals, Huntmaster&apos;s Strike) come after the
      pending reactions, so deal with these first.
    </p>
  );
}

export function Die({ value }: { value: number }) {
  return (
    <span className="die" aria-label={`rolled ${value}`}>
      {value}
    </span>
  );
}

/** The collapsed form of a prompt: a small bar that leaves the board free. */
export function PeekBar({
  onReopen,
  label = 'Reaction',
}: {
  onReopen: () => void;
  /** What is waiting: "Reaction", "Choice"... */
  label?: string;
}) {
  const overDrawer = useUi((s) => s.drawer !== null);
  return (
    <div
      className={`peek-bar ${overDrawer ? 'low' : ''}`}
      data-testid="reaction-bar"
      role="region"
      aria-label={label}
    >
      <span className="peek-label">{label} waiting</span>
      <button
        className="btn primary"
        data-testid="reaction-reopen"
        onClick={() => {
          useUi.getState().openDrawer(null);
          onReopen();
        }}
      >
        Back to {label.toLowerCase()}
      </button>
    </div>
  );
}
