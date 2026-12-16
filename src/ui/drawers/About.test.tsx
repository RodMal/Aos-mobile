/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import championJson from '../../ai/params/champion.json';
import { RULES_VERSION } from '../game/rulesVersion.js';
import { About } from './About.js';

const pkgText = readFileSync(new URL('../../../package.json', import.meta.url), 'utf8');
const pkg = JSON.parse(pkgText) as { version: string };
const source = readFileSync(new URL('../../../data/SOURCE.md', import.meta.url), 'utf8');
// The data commit (D1a: the owner's fork of the BSData data, see data/SOURCE.md).
const bsdata = /aos-data-ogp\]\([^)]*\) \(branch `[^`]+`\) at commit `([0-9a-f]{40})`/.exec(
  source,
)![1]!;

describe('About', () => {
  const html = renderToStaticMarkup(<About onClose={() => {}} />);

  it('shows the app version from package.json', () => {
    expect(html).toContain(`>${pkg.version}<`);
  });
  it('shows the rules version', () => {
    expect(html).toContain(`>${RULES_VERSION}<`);
  });
  it('shows the NPC champion version', () => {
    expect(html).toContain(`champion v${championJson.version}`);
  });
  it('shows the BSData commit recorded in data/SOURCE.md', () => {
    expect(html).toContain(`>${bsdata.slice(0, 8)}<`);
    expect(html).toContain(`title="${bsdata}"`);
  });
});
