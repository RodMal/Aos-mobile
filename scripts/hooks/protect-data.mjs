// Claude Code PreToolUse hook (.claude/settings.json): stops an edit of the generated game data
// before it is made. Exit code 2 blocks the edit and shows the message to Claude.
import { readFileSync } from 'node:fs';
import { DATA_MESSAGE, isProtectedDataPath } from './rules.mjs';

const { tool_input: input } = JSON.parse(readFileSync(0, 'utf8'));
if (isProtectedDataPath(input?.file_path ?? '')) {
  console.error(DATA_MESSAGE);
  process.exit(2);
}
