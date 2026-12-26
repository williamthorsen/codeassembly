import { describe, expect, it } from 'vitest';

import type { RenderedSkillEntry } from '../skill-transform.ts';
import { collectSupportCitations, selectSupportEntries } from '../support-citations.ts';

const ROOT = '~/.claude/skills/_sources/guide';

describe(collectSupportCitations, () => {
  it('reads the path of a rewritten Markdown link, without its fragment', () => {
    const text = `See [the table](${ROOT}/_data/resolution.md#auto-resolve).`;

    expect(collectSupportCitations(text, ROOT)).toEqual(['_data/resolution.md']);
  });

  it('reads a path in inline code and drops the punctuation that ends its sentence', () => {
    const text = `Read \`${ROOT}/_data/work-types.json\` first. Then read ${ROOT}/_data/notes.md.`;

    expect(collectSupportCitations(text, ROOT)).toEqual(['_data/work-types.json', '_data/notes.md']);
  });

  it('ends a path at a table-cell separator and keeps a directory citation', () => {
    const text = `| ${ROOT}/_data/a.md| x |\nConfiguration lives in ${ROOT}/_data/.`;

    expect(collectSupportCitations(text, ROOT)).toEqual(['_data/a.md', '_data']);
  });

  it('lists each path once and ignores another namespace that shares the prefix', () => {
    const text = `${ROOT}/_data/a.md ${ROOT}/_data/a.md ${ROOT}-extra/_data/b.md`;

    expect(collectSupportCitations(text, ROOT)).toEqual(['_data/a.md']);
  });
});

describe(selectSupportEntries, () => {
  it('selects the seeded entries and the entries that they cite, transitively', () => {
    const entries = [
      markdown('_data/a.md', `See ${ROOT}/_data/b.md.`),
      markdown('_data/b.md', `See ${ROOT}/_data/c.json.`),
      asset('_data/c.json'),
      markdown('_data/unused.md', `See ${ROOT}/_data/a.md.`),
    ];

    expect(relPaths(selectSupportEntries(entries, ['_data/a.md'], ROOT))).toEqual([
      '_data/a.md',
      '_data/b.md',
      '_data/c.json',
    ]);
  });

  it('selects every entry beneath a cited directory', () => {
    const entries = [asset('_data/brief/a.md'), asset('_data/brief/sub/b.md'), asset('_data/other.md')];

    expect(relPaths(selectSupportEntries(entries, ['_data/brief'], ROOT))).toEqual([
      '_data/brief/a.md',
      '_data/brief/sub/b.md',
    ]);
  });

  it('matches whole segments, so a path that prefixes a file name selects nothing', () => {
    const entries = [asset('_data/work-types.json')];

    expect(selectSupportEntries(entries, ['_data/work'], ROOT)).toEqual([]);
  });

  it('terminates on a citation cycle', () => {
    const entries = [markdown('_data/a.md', `${ROOT}/_data/b.md`), markdown('_data/b.md', `${ROOT}/_data/a.md`)];

    expect(relPaths(selectSupportEntries(entries, ['_data/b.md'], ROOT))).toEqual(['_data/a.md', '_data/b.md']);
  });
});

// region | Helpers

/** Builds a rendered asset entry at `relPath`. */
function asset(relPath: string): RenderedSkillEntry {
  return { kind: 'asset', relPath, srcPath: `/src/${relPath}` };
}

/** Builds a rendered Markdown entry at `relPath` containing `content`. */
function markdown(relPath: string, content: string): RenderedSkillEntry {
  return { kind: 'markdown', relPath, content };
}

/** Lists the relative paths of `entries`. */
function relPaths(entries: ReadonlyArray<RenderedSkillEntry>): ReadonlyArray<string> {
  return entries.map((entry) => entry.relPath);
}

// endregion | Helpers
