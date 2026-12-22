/** The built-in lists as a dropdown, grouped by faction. */
import { factionLabel } from '../../data/catalog.js';
import type { ArmyList } from '../../data/lists.js';

export function BuiltInSelect({
  lists,
  value,
  label,
  placeholder,
  testId,
  onPick,
}: {
  lists: readonly ArmyList[];
  value: string;
  label: string;
  placeholder: string;
  testId: string;
  onPick(list: ArmyList | null): void;
}) {
  const factions = [...new Set(lists.map((l) => l.faction))];
  return (
    <select
      className="select"
      aria-label={label}
      data-testid={testId}
      value={value}
      onChange={(e) => onPick(lists.find((l) => l.id === e.target.value) ?? null)}
    >
      <option value="">{placeholder}</option>
      {factions.map((f) => (
        <optgroup key={f} label={factionLabel(f)}>
          {lists
            .filter((l) => l.faction === f)
            .map((l) => (
              <option key={l.id} value={l.id}>
                {l.title}
              </option>
            ))}
        </optgroup>
      ))}
    </select>
  );
}
