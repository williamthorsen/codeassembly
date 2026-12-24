import { describe, expect, it } from 'vitest';

import type { CollectionDetail } from '../library-show-collection.ts';
import { renderCollectionDetail } from '../render-collection-detail.ts';

describe(renderCollectionDetail, () => {
  it('renders the heading, then each section with its count and one aligned line per artifact', () => {
    const output = renderCollectionDetail(
      makeDetail({
        members: { rulebooks: [], skills: ['people-report'], subagents: [], collections: ['base'] },
        deploys: { rulebooks: ['typescript-conventions'], skills: ['people-report'], subagents: [] },
      }),
      'plain',
    );

    expect(output.split('\n')).toEqual([
      'recommended  (source: codeassembly)',
      '',
      'Members: 2',
      '  skill       people-report',
      '  collection  base',
      '',
      'Deploys: 2',
      '  rulebook    typescript-conventions',
      '  skill       people-report',
    ]);
  });

  it('names a computed membership beside the count', () => {
    const output = renderCollectionDetail(makeDetail({ membership: '@library' }), 'plain');

    expect(output).toContain('Members: 0 (@library)');
  });

  it('prints only the count of an empty section', () => {
    const lines = renderCollectionDetail(makeDetail({}), 'plain').split('\n');

    expect(lines.slice(2)).toEqual(['Members: 0', '', 'Deploys: 0']);
  });

  it('leads each type with its glyph under the rich style', () => {
    const output = renderCollectionDetail(
      makeDetail({ deploys: { rulebooks: [], skills: ['people-report'], subagents: [] } }),
      'rich',
    );

    expect(output).toContain('🪄 skill');
  });
});

// region | Helpers

/** Builds an explicit, empty collection detail, overridden by `overrides`. */
function makeDetail(overrides: Partial<CollectionDetail>): CollectionDetail {
  return {
    slug: 'recommended',
    source: 'codeassembly',
    dir: '/content',
    membership: 'explicit',
    members: { rulebooks: [], skills: [], subagents: [], collections: [] },
    deploys: { rulebooks: [], skills: [], subagents: [] },
    ...overrides,
  };
}

// endregion | Helpers
