# Rules decisions

Where the engine had to interpret or simplify a rule, it is written down so the owner can overrule it. The rulings are in `docs/rulings/`, one file per 50 numbers: I613 is in `docs/rulings/I600-I649.md`. The readings for Nighthaunt, Lumineth Realm-lords and Idoneth Deepkin (I900 onward) are in their plans in `docs/factions/`.

- **Find one:** `grep -rhE '^- \*\*I613\b' docs/rulings docs/factions`; by unit or rule: `grep -rih 'kroak' docs/rulings | cut -c1-600`. Do not read the files whole.
- **Add one:** take the next free block of 50 for your faction or task, in a new file, so that no other branch edits it (check that `docs/factions/` does not use it). One line: `- **I750 Rule (task):** the reading used.` Tables are not used: one long row would re-pad all the others.
- **Not confirmed yet:** list it in the same file under "Awaiting the owner's ruling". All of them: `grep -rA99 "^## Awaiting" docs/rulings`.
- The owner's rulings are final. When one changes a reading, change its line and add "Confirmed by the owner, <date>" or "Corrected by the owner, <date>".
