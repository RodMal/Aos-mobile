/** The versions behind this build, opened from the menu (F5). Every value comes from code. */
import { useEffect } from 'react';
import { version as appVersion } from '../../../package.json';
import rulesetJson from '../../../data/ruleset.json';
import championJson from '../../ai/params/champion.json';
import { RULES_VERSION } from '../game/rulesVersion.js';

export interface AboutRow {
  label: string;
  value: string;
  /** The full value when the one shown is shortened. */
  full?: string;
}

export function aboutRows(): AboutRow[] {
  const bsdata = rulesetJson.dataVersion;
  return [
    { label: 'App version', value: appVersion },
    { label: 'Rules version', value: String(RULES_VERSION) },
    { label: 'Computer opponent', value: `champion v${championJson.version}` },
    { label: 'BSData commit', value: bsdata.slice(0, 8), full: bsdata },
  ];
}

export function About({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="modal-wrap about-wrap" role="dialog" aria-modal="true" aria-label="About">
      <div className="scrim" onClick={onClose} />
      <section className="modal about" data-testid="about">
        <h2>About</h2>
        <dl>
          {aboutRows().map((r) => (
            <div key={r.label} className="about-row">
              <dt className="muted small">{r.label}</dt>
              <dd data-testid={`about-${r.label.toLowerCase().replace(/ /g, '-')}`} title={r.full}>
                {r.value}
              </dd>
            </div>
          ))}
        </dl>
        <p className="muted small">
          Game data from the community BSData project. Warhammer Age of Sigmar is © Games Workshop.
          Unofficial fan project.
        </p>
        <button className="btn primary wide" onClick={onClose} data-testid="about-close">
          Close
        </button>
      </section>
    </div>
  );
}
