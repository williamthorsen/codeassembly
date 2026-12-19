import { describe, expect, it } from 'vitest';

import {
  buildDelegateCatalog,
  type DelegateCatalog,
  DelegateSlotError,
  fillDelegateSlots,
  listDelegateSlots,
} from '../delegate-slots.ts';

const SOURCE_LABEL = 'skills/create-pr/SKILL.md';
const DIRECTIVE = '<!-- delegate-slot: pr-create [github, bitbucket] -->';

describe(buildDelegateCatalog, () => {
  it('indexes each delegate by slot and platform', () => {
    const { catalog, conflicts } = buildDelegateCatalog([
      { slug: 'create-gh-pr', delegate: { slot: 'pr-create', platform: 'github' } },
      { slug: 'merge-gh-pr', delegate: { slot: 'pr-merge', platform: 'github' } },
    ]);

    expect(conflicts).toEqual([]);
    expect(catalog.get('pr-create')?.get('github')).toBe('create-gh-pr');
    expect(catalog.get('pr-merge')?.get('github')).toBe('merge-gh-pr');
  });

  it('reports two delegates for one slot and platform and leaves both out', () => {
    const { catalog, conflicts } = buildDelegateCatalog([
      { slug: 'create-gh-pr', delegate: { slot: 'pr-create', platform: 'github' } },
      { slug: 'alt-gh-pr', delegate: { slot: 'pr-create', platform: 'github' } },
    ]);

    expect(conflicts).toEqual([{ slot: 'pr-create', platform: 'github', slugs: ['alt-gh-pr', 'create-gh-pr'] }]);
    expect(catalog.get('pr-create')?.has('github')).toBe(false);
  });
});

describe(fillDelegateSlots, () => {
  it('renders every platform as not deployed when no delegate serves the slot', () => {
    const body = `# Create PR\n\n${DIRECTIVE}\n\nNext.`;

    expect(fillDelegateSlots(body, new Map(), '/', SOURCE_LABEL)).toBe(
      '# Create PR\n\n' +
        '- `github`: No delegate is deployed for this platform. Stop, and report that no `github` delegate is deployed.\n' +
        '- `bitbucket`: No delegate is deployed for this platform. Stop, and report that no `bitbucket` delegate is ' +
        'deployed.\n\nNext.',
    );
  });

  it('renders one deployed delegate with the harness sigil and the unserved platform as not deployed', () => {
    const catalog = catalogOf({ 'pr-create': { github: 'create-gh-pr' } });

    expect(fillDelegateSlots(DIRECTIVE, catalog, '!', SOURCE_LABEL).split('\n')).toEqual([
      '- `github`: !create-gh-pr',
      '- `bitbucket`: No delegate is deployed for this platform. Stop, and report that no `bitbucket` delegate is ' +
        'deployed.',
    ]);
  });

  it('renders several delegates in the order of the slot set', () => {
    const catalog = catalogOf({ 'pr-create': { bitbucket: 'create-bitbucket-pr', github: 'create-gh-pr' } });

    expect(fillDelegateSlots(DIRECTIVE, catalog, '/', SOURCE_LABEL)).toBe(
      '- `github`: /create-gh-pr\n- `bitbucket`: /create-bitbucket-pr',
    );
  });

  it('returns a body without a directive unchanged, whether or not a catalog is given', () => {
    const body = 'Mention `<!-- delegate-slot: pr-create [github] -->` inline.';

    expect(fillDelegateSlots(body, undefined, '/', SOURCE_LABEL)).toBe(body);
    expect(fillDelegateSlots(body, new Map(), '/', SOURCE_LABEL)).toBe(body);
  });

  it('rejects a directive in a body rendered without a deployed set', () => {
    expectReason(() => fillDelegateSlots(DIRECTIVE, undefined, '/', SOURCE_LABEL), 'no-deployed-set');
  });

  it('rejects a delegate whose platform is outside the slot set', () => {
    const catalog = catalogOf({ 'pr-create': { gitlab: 'create-gitlab-pr' } });

    expectReason(() => fillDelegateSlots(DIRECTIVE, catalog, '/', SOURCE_LABEL), 'out-of-set-delegate');
  });
});

describe(listDelegateSlots, () => {
  it('collects every declared slot with its set and 1-based line', () => {
    const body = `Intro.\n  ${DIRECTIVE}  \n<!-- delegate-slot: pr-merge [github] -->`;

    expect(listDelegateSlots(body, SOURCE_LABEL)).toEqual([
      { name: 'pr-create', platforms: ['github', 'bitbucket'], lineNumber: 2 },
      { name: 'pr-merge', platforms: ['github'], lineNumber: 3 },
    ]);
  });

  it('ignores a directive inside a fenced code block', () => {
    const body = `\`\`\`markdown\n${DIRECTIVE}\n<!-- delegate-slots: x -->\n\`\`\``;

    expect(listDelegateSlots(body, SOURCE_LABEL)).toEqual([]);
  });

  it('ignores the guidance-hook and reserved slot grammars', () => {
    const body = '<!-- guidance-hook: preferences -->\n<!-- slot: preferences -->\n<!-- /slot -->';

    expect(listDelegateSlots(body, SOURCE_LABEL)).toEqual([]);
  });

  it.each([
    ['a plural token', '<!-- delegate-slots: pr-create [github] -->', 'unrecognized-directive'],
    ['a space for the hyphen', '<!-- delegate slot: pr-create [github] -->', 'unrecognized-directive'],
    ['a missing set', '<!-- delegate-slot: pr-create -->', 'unrecognized-directive'],
    ['an empty set', '<!-- delegate-slot: pr-create [ ] -->', 'empty-set'],
    ['a malformed name', '<!-- delegate-slot: PR_create [github] -->', 'malformed-name'],
    ['a malformed platform', '<!-- delegate-slot: pr-create [GitHub] -->', 'malformed-platform'],
    ['a repeated platform', '<!-- delegate-slot: pr-create [github, github] -->', 'duplicate-platform'],
    ['a slot declared twice', `${DIRECTIVE}\n${DIRECTIVE}`, 'duplicate-slot'],
  ])('rejects %s', (_label, body, reason) => {
    expectReason(() => listDelegateSlots(body, SOURCE_LABEL), reason);
  });
});

// region | Helpers

/** Builds a catalog from a nested record of slot, platform, and delegate slug. */
function catalogOf(record: Record<string, Record<string, string>>): DelegateCatalog {
  return new Map(Object.entries(record).map(([slot, byPlatform]) => [slot, new Map(Object.entries(byPlatform))]));
}

/** Asserts that `run` throws a `DelegateSlotError` with `reason`. */
function expectReason(run: () => unknown, reason: string): void {
  try {
    run();
  } catch (error: unknown) {
    expect(error).toBeInstanceOf(DelegateSlotError);
    expect(error instanceof DelegateSlotError ? error.reason : undefined).toBe(reason);
    return;
  }
  expect.fail(`expected a DelegateSlotError with reason ${reason}`);
}

// endregion | Helpers
