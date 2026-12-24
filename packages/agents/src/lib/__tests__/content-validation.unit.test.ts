import { mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { type ContentDefect, validateContentRoot } from '../content-validation.ts';
import { ALL_HARNESS_IDS } from '../harness.ts';

const NON_BREAKING_SPACE = '\u{A0}';

describe(validateContentRoot, () => {
  let root: string;

  beforeEach(async () => {
    // Built under the OS temp dir rather than the repo tree: This repo has a `.agents/codeassembly.yaml` at its
    // root, so an in-tree fixture would be below a declaration and could not show that none is consulted.
    root = path.join(tmpdir(), `agents-test-validate-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    await mkdir(root, { recursive: true });
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('passes a content root containing every artifact type, without any declaration above it', async () => {
    await writeSkill(root, 'alpha');
    await writeSubagent(root, 'helper');
    await writeRulebook(root, 'house-style');
    await writeCollection(root, 'starter', { skills: ['alpha'], subagents: ['helper'] });

    expect(await validateContentRoot(root, ALL_HARNESS_IDS)).toEqual([]);
  });

  it('reports a collection member that the root does not contain', async () => {
    await writeCollection(root, 'starter', { skills: ['no-such-skill'] });

    const defects = await validateContentRoot(root, ALL_HARNESS_IDS);

    expect(defects).toHaveLength(1);
    expect(defects[0]).toMatchObject({ file: 'collections/starter.md', kind: 'dependency' });
    expect(defects[0]?.detail).toContain('no-such-skill');
  });

  it('reports a dependency edge to an artifact that the root does not contain, naming the edge', async () => {
    await writeSkill(root, 'alpha', { dependencies: { subagents: ['canary'] } });

    const defects = await validateContentRoot(root, ALL_HARNESS_IDS);

    expect(defects).toHaveLength(1);
    expect(defects[0]).toMatchObject({ file: 'skills/alpha/SKILL.md', kind: 'dependency' });
    expect(defects[0]?.detail).toMatch(/subagent "canary", named by skill:alpha, was not found/);
  });

  it('reports a body token naming an artifact that the root does not contain, naming the edge', async () => {
    await writeSkill(root, 'alpha', { body: 'Delegate to {subagent:canary}.' });

    const defects = await validateContentRoot(root, ALL_HARNESS_IDS);

    expect(defects).toHaveLength(1);
    expect(defects[0]).toMatchObject({ file: 'skills/alpha/SKILL.md', kind: 'dependency' });
    expect(defects[0]?.detail).toMatch(/subagent "canary", named by skill:alpha, was not found/);
  });

  it('reports a broken in-body anchor in a subagent that the root contains', async () => {
    await writeSubagent(root, 'lib-helper', { body: 'See [the missing part](#nowhere).' });

    const defects = await validateContentRoot(root, ALL_HARNESS_IDS);

    expect(defects).toHaveLength(1);
    expect(defects[0]).toMatchObject({ file: 'subagents/lib-helper.md', kind: 'render' });
  });

  it('reports an unmapped tool placeholder in a skill support file, which does not have a SKILL.md', async () => {
    await writeSkill(root, 'alpha');
    await writeFileAt(root, 'skills/_data/reference.md', '# Reference\n\nRun {tool:NoSuchTool} to proceed.\n');

    const defects = await validateContentRoot(root, ALL_HARNESS_IDS);

    expect(defects).toHaveLength(1);
    expect(defects[0]).toMatchObject({ file: 'skills/_data', kind: 'render' });
    expect(defects[0]?.detail).toContain('NoSuchTool');
  });

  it('passes a support entry that the installer copies verbatim rather than rendering', async () => {
    await writeSkill(root, 'alpha');
    await writeFileAt(root, 'skills/notes.json', '{ "note": "installed as a plain copy" }\n');
    await writeFileAt(root, 'skills/_data/logo.svg', '<svg />\n');

    expect(await validateContentRoot(root, ALL_HARNESS_IDS)).toEqual([]);
  });

  it('reports every defect in one run rather than stopping at the first', async () => {
    await writeCollection(root, 'starter', { skills: ['no-such-skill'] });
    await writeSubagent(root, 'helper', { body: 'See [the missing part](#nowhere).' });
    await writeRulebook(root, 'house-style', { body: 'Read [the notes](../../notes.md).' });

    const defects = await validateContentRoot(root, ALL_HARNESS_IDS);

    expect(new Set(filesOf(defects))).toEqual(
      new Set(['collections/starter.md', 'guidance/rulebooks/house-style.md', 'subagents/helper.md']),
    );
  });

  it('reports a body-local defect once, however many harnesses render it', async () => {
    await writeSubagent(root, 'helper', { body: 'See [the missing part](#nowhere).' });

    const defects = await validateContentRoot(root, ALL_HARNESS_IDS);

    expect(defects).toHaveLength(1);
    expect(defects[0]?.detail).not.toContain('claude');
  });

  it('names the affected harnesses when a defect occurs in only some of them', async () => {
    await writeSkill(root, 'alpha', { body: 'Invoke {tool:NoSuchTool}.', supportedHarnesses: ['claude'] });

    const defects = await validateContentRoot(root, ALL_HARNESS_IDS);

    expect(defects).toHaveLength(1);
    expect(defects[0]?.detail).toContain('(claude)');
  });

  it('reports a skill whose frontmatter still declares the retired harnesses key', async () => {
    await writeSkill(root, 'alpha', { retiredHarnesses: ['claude'] });

    const defects = await validateContentRoot(root, ALL_HARNESS_IDS);

    expect(defects).toHaveLength(1);
    expect(defects[0]?.kind).toBe('frontmatter');
    expect(defects[0]?.file).toBe('skills/alpha/SKILL.md');
    expect(defects[0]?.detail).toContain('supported-harnesses');
  });

  it('reports the retired key even when the skill also declares the current one', async () => {
    await writeSkill(root, 'alpha', { retiredHarnesses: ['claude'], supportedHarnesses: ['claude'] });

    const defects = await validateContentRoot(root, ALL_HARNESS_IDS);

    expect(defects).toHaveLength(1);
    expect(defects[0]?.kind).toBe('frontmatter');
  });

  it('reports an overlay that still declares the retired _tools mapping', async () => {
    await writeSkill(root, 'alpha');
    await writeFileAt(root, 'subagents/_data/claude.yaml', '_tools:\n  Read: Read\n\n_defaults:\n  model: sonnet\n');

    const defects = await validateContentRoot(root, ['claude']);

    expect(defects).toHaveLength(1);
    expect(defects[0]?.kind).toBe('frontmatter');
    expect(defects[0]?.file).toBe('subagents/_data/claude.yaml');
    expect(defects[0]?.detail).toContain('_tools');
  });

  it('reports the retired _tools mapping once per harness whose overlay declares it', async () => {
    await writeSkill(root, 'alpha');
    await writeFileAt(root, 'subagents/_data/claude.yaml', '_tools:\n  Read: Read\n');
    await writeFileAt(root, 'subagents/_data/rovo.yaml', '_defaults: {}\n');

    const defects = await validateContentRoot(root, ALL_HARNESS_IDS);

    expect(defects).toHaveLength(1);
    expect(defects[0]?.file).toBe('subagents/_data/claude.yaml');
  });

  it('reports an overlay it cannot parse rather than throwing', async () => {
    await writeFileAt(root, 'subagents/_data/claude.yaml', '_defaults:\n  model: [unclosed\n');

    const defects = await validateContentRoot(root, ['claude']);

    expect(defects).toHaveLength(1);
    expect(defects[0]?.kind).toBe('frontmatter');
    expect(defects[0]?.file).toBe('subagents/_data/claude.yaml');
  });

  it('passes an overlay declaring frontmatter defaults alone', async () => {
    await writeSkill(root, 'alpha');
    await writeFileAt(root, 'subagents/_data/claude.yaml', '_defaults:\n  model: sonnet\n');

    expect(await validateContentRoot(root, ALL_HARNESS_IDS)).toEqual([]);
  });

  it("renders a root subagent against the root's own overlay", async () => {
    await writeSubagent(root, 'alpha');
    await writeFileAt(root, 'subagents/_data/claude.yaml', '_defaults:\n  description: Use {tool:NoSuchTool}\n');

    const defects = await validateContentRoot(root, ['claude']);

    expect(defects).toHaveLength(1);
    expect(defects[0]).toMatchObject({ file: 'subagents/alpha.md', kind: 'render' });
    expect(defects[0]?.detail).toContain('NoSuchTool');
  });

  it('passes a skill that declares only the current harness-narrowing key', async () => {
    await writeSkill(root, 'alpha', { supportedHarnesses: ['claude'] });

    expect(await validateContentRoot(root, ALL_HARNESS_IDS)).toEqual([]);
  });

  it('reports two skill-delivery rulebooks that resolve to one skill name', async () => {
    await writeRulebook(root, 'first', { delivery: 'skill', skillName: 'shared-name' });
    await writeRulebook(root, 'second', { delivery: 'skill', skillName: 'shared-name' });

    const defects = await validateContentRoot(root, ALL_HARNESS_IDS);

    expect(defects).toHaveLength(1);
    expect(defects[0]).toMatchObject({ kind: 'collision' });
    expect(defects[0]?.detail).toContain('shared-name');
  });

  it('reports a guidance hook named like a rulebook, naming every artifact that declares it', async () => {
    await writeRulebook(root, 'house-style');
    await writeSkill(root, 'alpha', { body: '<!-- guidance-hook: house-style -->' });
    await writeSubagent(root, 'helper', { body: '<!-- guidance-hook: house-style -->' });

    const defects = await validateContentRoot(root, ALL_HARNESS_IDS);

    expect(defects).toHaveLength(1);
    expect(defects[0]).toMatchObject({ file: 'guidance/rulebooks/house-style.md', kind: 'collision' });
    expect(defects[0]?.detail).toContain('declared by skill "alpha", subagent "helper"');
  });

  it('passes a guidance hook whose name differs from every rulebook slug', async () => {
    await writeRulebook(root, 'house-style');
    await writeSkill(root, 'alpha', { body: '<!-- guidance-hook: style-preferences -->' });

    expect(await validateContentRoot(root, ALL_HARNESS_IDS)).toEqual([]);
  });

  it('renders a rulebook token in a skill body and in a subagent body', async () => {
    await writeRulebook(root, 'house-style', { delivery: 'skill', skillName: 'style-rules' });
    await writeSkill(root, 'alpha', { body: 'See {rulebook:house-style}.' });
    await writeSubagent(root, 'helper', { body: 'See {rulebook:house-style}.' });

    expect(await validateContentRoot(root, ALL_HARNESS_IDS)).toEqual([]);
  });

  it('reports a skill body token naming a rulebook that does not deploy a skill to invoke', async () => {
    await writeRulebook(root, 'house-style', { delivery: 'ambient' });
    await writeSkill(root, 'alpha', { body: 'See {rulebook:house-style}.' });

    const defects = await validateContentRoot(root, ALL_HARNESS_IDS);

    expect(defects[0]).toMatchObject({ file: 'skills/alpha/SKILL.md', kind: 'render' });
    expect(defects[0]?.detail).toContain('ambient-only rulebook');
  });

  it('reports a subagent body token naming a rulebook that does not deploy a skill to invoke', async () => {
    await writeRulebook(root, 'house-style', { delivery: 'ambient' });
    await writeSubagent(root, 'helper', { body: 'See {rulebook:house-style}.' });

    const defects = await validateContentRoot(root, ALL_HARNESS_IDS);

    expect(defects[0]).toMatchObject({ file: 'subagents/helper.md', kind: 'render' });
    expect(defects[0]?.detail).toContain('ambient-only rulebook');
  });

  it('renders a subagent that injects a rulebook, and reports one injecting an ambient-only rulebook', async () => {
    await writeRulebook(root, 'house-style', { delivery: 'skill' });
    await writeRulebook(root, 'ambient-only', { delivery: 'ambient' });
    await writeSubagent(root, 'helper', { rulebooks: ['house-style'] });
    await writeSubagent(root, 'stray', { rulebooks: ['ambient-only'] });

    const defects = await validateContentRoot(root, ALL_HARNESS_IDS);

    expect(defects.filter((defect) => defect.file === 'subagents/helper.md')).toEqual([]);
    expect(defects.find((defect) => defect.file === 'subagents/stray.md')).toMatchObject({ kind: 'render' });
  });

  it('reports a rulebook link target outside every harness home', async () => {
    await writeRulebook(root, 'house-style', { body: 'Read [the notes](../../notes.md).' });

    const defects = await validateContentRoot(root, ALL_HARNESS_IDS);

    // The target is also missing, which the link rule reports beside the render defect.
    expect(defects.filter((defect) => defect.kind === 'render')).toEqual([
      expect.objectContaining({ file: 'guidance/rulebooks/house-style.md' }),
    ]);
  });

  it('reports a content rule defect alongside the render defects', async () => {
    await writeSkill(root, 'alpha', { body: `Indented${NON_BREAKING_SPACE}reason.` });
    await writeSubagent(root, 'helper', { body: 'See [the missing part](#nowhere).' });

    const defects = await validateContentRoot(root, ALL_HARNESS_IDS);

    expect(defects.map(({ file, kind }) => ({ file, kind }))).toEqual([
      { file: 'subagents/helper.md', kind: 'render' },
      { file: 'skills/alpha/SKILL.md', kind: 'codepoint' },
    ]);
  });

  it('reports an unusable content root on its own, without attempting the stages that need one', async () => {
    const defects = await validateContentRoot(path.join(root, 'absent'), ALL_HARNESS_IDS);

    expect(defects).toEqual([{ file: '.', kind: 'root', detail: 'Content root is unusable: does not exist.' }]);
  });

  // The root also contains a defect that the later stages would report, so a second entry would mean they ran anyway.
  it('reports an unsupported content format on its own, naming the declared and supported formats', async () => {
    await writeFileAt(root, 'codeassembly-content.yaml', 'format: 5\n');
    await writeCollection(root, 'starter', { skills: ['no-such-skill'] });

    const defects = await validateContentRoot(root, ALL_HARNESS_IDS);

    expect(defects).toEqual([
      {
        file: '.',
        kind: 'root',
        detail: 'Content root declares content format 5; this codeassembly supports content formats 1, 2, 3, and 4.',
      },
    ]);
  });

  it('reports a manifest that will not parse, naming the file', async () => {
    await writeFileAt(root, 'codeassembly-content.yaml', 'format: [1\n');

    const defects = await validateContentRoot(root, ALL_HARNESS_IDS);

    expect(defects).toHaveLength(1);
    expect(defects[0]).toMatchObject({ file: '.', kind: 'root' });
    expect(defects[0]?.detail).toContain('codeassembly-content.yaml');
  });

  it('validates a root declaring a supported content format', async () => {
    await writeFileAt(root, 'codeassembly-content.yaml', 'format: 1\n');
    await writeSkill(root, 'alpha');

    expect(await validateContentRoot(root, ALL_HARNESS_IDS)).toEqual([]);
  });

  it('reports an optional token under a format that predates the form, naming the token and the remedy', async () => {
    await writeFileAt(root, 'codeassembly-content.yaml', 'format: 1\n');
    await writeSkill(root, 'alpha');
    await writeSkill(root, 'create-pr', { body: 'Delegate to {skill?:alpha}.' });

    const defects = await validateContentRoot(root, ALL_HARNESS_IDS);

    expect(defects).toHaveLength(1);
    expect(defects[0]).toMatchObject({ file: 'skills/create-pr/SKILL.md', kind: 'root' });
    expect(defects[0]?.detail).toContain('{skill?:alpha}');
    expect(defects[0]?.detail).toContain('Declare format 2');
  });

  it('reports an @unclaimed collection under a format that predates the token, naming the remedy', async () => {
    await writeFileAt(root, 'codeassembly-content.yaml', 'format: 2\n');
    await writeSkill(root, 'alpha');
    await writeFileAt(root, 'collections/triage.md', "---\nname: triage\nmembers: '@unclaimed'\n---\n\n# Triage\n");

    const defects = await validateContentRoot(root, ALL_HARNESS_IDS);

    expect(defects).toHaveLength(1);
    expect(defects[0]).toMatchObject({ file: 'collections/triage.md', kind: 'root' });
    expect(defects[0]?.detail).toContain('Declare format 3');
  });

  it('accepts an @unclaimed collection under format 3', async () => {
    await writeFileAt(root, 'codeassembly-content.yaml', 'format: 3\n');
    await writeSkill(root, 'alpha');
    await writeFileAt(root, 'collections/triage.md', "---\nname: triage\nmembers: '@unclaimed'\n---\n\n# Triage\n");

    expect(await validateContentRoot(root, ALL_HARNESS_IDS)).toEqual([]);
  });

  it('reports an optional token that a root contains only in an unreferenced partial', async () => {
    await writeFileAt(root, 'codeassembly-content.yaml', 'format: 1\n');
    await writeFileAt(root, 'skills/_partials/delegate.md', 'Delegate to {subagent?:planner}.\n');

    expect(filesOf(await validateContentRoot(root, ALL_HARNESS_IDS))).toEqual(['skills/_partials/delegate.md']);
  });

  it('accepts an optional token once the root declares the format that honors it', async () => {
    await writeFileAt(root, 'codeassembly-content.yaml', 'format: 2\n');
    await writeSkill(root, 'alpha');
    await writeSkill(root, 'create-pr', { body: 'Delegate to {skill?:alpha}.' });

    expect(await validateContentRoot(root, ALL_HARNESS_IDS)).toEqual([]);
  });

  it('reports a delegate slot under a format that predates the directive, naming the remedy', async () => {
    await writeFileAt(root, 'codeassembly-content.yaml', 'format: 3\n');
    await writeSkill(root, 'create-pr', { body: '<!-- delegate-slot: pr-create [github] -->' });

    const defects = await validateContentRoot(root, ALL_HARNESS_IDS);

    expect(defects).toHaveLength(1);
    expect(defects[0]).toMatchObject({ file: 'skills/create-pr/SKILL.md', kind: 'root' });
    expect(defects[0]?.detail).toContain('Declare format 4');
  });

  it('accepts a delegate slot and its delegate under format 4', async () => {
    await writeFileAt(root, 'codeassembly-content.yaml', 'format: 4\n');
    await writeSkill(root, 'create-pr', { body: '<!-- delegate-slot: pr-create [github, bitbucket] -->' });
    await writeFileAt(
      root,
      'skills/create-gh-pr/SKILL.md',
      '---\nname: create-gh-pr\ndelegate:\n  slot: pr-create\n  platform: github\n---\n\n# Create\n',
    );

    expect(await validateContentRoot(root, ALL_HARNESS_IDS)).toEqual([]);
  });

  it('reports a near-miss delegate-slot directive as a render defect', async () => {
    await writeFileAt(root, 'codeassembly-content.yaml', 'format: 4\n');
    await writeSkill(root, 'create-pr', { body: '<!-- delegate-slots: pr-create [github] -->' });

    const defects = await validateContentRoot(root, ALL_HARNESS_IDS);

    expect(defects).toEqual([
      expect.objectContaining({
        file: 'skills/create-pr/SKILL.md',
        kind: 'render',
        detail: expect.stringContaining('reason=unrecognized-directive'),
      }),
    ]);
  });

  it('accepts a required token under format 1, which the form predates', async () => {
    await writeFileAt(root, 'codeassembly-content.yaml', 'format: 1\n');
    await writeSkill(root, 'alpha');
    await writeSkill(root, 'create-pr', { body: 'Delegate to {skill:alpha}.' });

    expect(await validateContentRoot(root, ALL_HARNESS_IDS)).toEqual([]);
  });
});

/** The defect files in sorted order, the shape an assertion on "which artifacts were reported" reads most clearly. */
function filesOf(defects: ReadonlyArray<ContentDefect>): ReadonlyArray<string> {
  return defects.map((defect) => defect.file).toSorted();
}

/** Writes `content` to a content-root-relative path, creating the intervening directories. */
async function writeFileAt(root: string, relPath: string, content: string): Promise<void> {
  const filePath = path.join(root, relPath);
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, content, 'utf8');
}

/** Writes a collection whose `members:` are the given per-type slug lists. */
async function writeCollection(
  root: string,
  slug: string,
  members: Record<string, ReadonlyArray<string>>,
): Promise<void> {
  const memberLines = Object.entries(members).flatMap(([type, slugs]) => [
    `  ${type}:`,
    ...slugs.map((member) => `    - ${member}`),
  ]);
  const frontmatter = [
    '---',
    `name: ${slug}`,
    `description: ${slug} fixture collection`,
    'members:',
    ...memberLines,
    '---',
  ];
  await writeFileAt(root, `collections/${slug}.md`, `${frontmatter.join('\n')}\n\n# ${slug}\n`);
}

/** Writes a rulebook, defaulting to ambient delivery and a body with nothing to reject. */
async function writeRulebook(
  root: string,
  slug: string,
  options: { body?: string; delivery?: string; skillName?: string } = {},
): Promise<void> {
  const frontmatter = [
    '---',
    `slug: ${slug}`,
    `description: ${slug} fixture rulebook`,
    `delivery: ${options.delivery ?? 'ambient'}`,
    ...(options.skillName === undefined ? [] : [`skill-name: ${options.skillName}`]),
    '---',
  ];
  await writeFileAt(
    root,
    `guidance/rulebooks/${slug}.md`,
    `${frontmatter.join('\n')}\n\n# ${slug}\n\n${options.body ?? 'Body.'}\n`,
  );
}

/** Writes a skill directory, optionally scoped to some harnesses or with a `dependencies:` block or custom body. */
async function writeSkill(
  root: string,
  slug: string,
  options: {
    body?: string;
    dependencies?: Record<string, ReadonlyArray<string>>;
    /** Emits the retired `harnesses:` key instead of the current one, for the pass that reports it. */
    retiredHarnesses?: ReadonlyArray<string>;
    supportedHarnesses?: ReadonlyArray<string>;
  } = {},
): Promise<void> {
  const frontmatter = [
    '---',
    `name: ${slug}`,
    `description: ${slug} fixture skill`,
    ...(options.supportedHarnesses === undefined
      ? []
      : ['supported-harnesses:', ...options.supportedHarnesses.map((id) => `  - ${id}`)]),
    ...(options.retiredHarnesses === undefined
      ? []
      : ['harnesses:', ...options.retiredHarnesses.map((id) => `  - ${id}`)]),
    ...renderDependencies(options.dependencies),
    '---',
  ];
  await writeFileAt(
    root,
    `skills/${slug}/SKILL.md`,
    `${frontmatter.join('\n')}\n\n# ${slug}\n\n${options.body ?? 'Body.'}\n`,
  );
}

/** Writes a subagent `.md` file, optionally containing a custom body or a `rulebooks:` injection list. */
async function writeSubagent(
  root: string,
  slug: string,
  options: { body?: string; rulebooks?: ReadonlyArray<string> } = {},
): Promise<void> {
  const frontmatter = [
    '---',
    `name: ${slug}`,
    `description: ${slug} fixture subagent`,
    ...(options.rulebooks === undefined ? [] : ['rulebooks:', ...options.rulebooks.map((slug) => `  - ${slug}`)]),
    '---',
  ];
  await writeFileAt(
    root,
    `subagents/${slug}.md`,
    `${frontmatter.join('\n')}\n\n# ${slug}\n\n${options.body ?? 'Body.'}\n`,
  );
}

/** Renders a `dependencies:` frontmatter block, or nothing when the artifact declares none. */
function renderDependencies(dependencies: Record<string, ReadonlyArray<string>> | undefined): ReadonlyArray<string> {
  if (dependencies === undefined) {
    return [];
  }
  return [
    'dependencies:',
    ...Object.entries(dependencies).flatMap(([type, slugs]) => [`  ${type}:`, ...slugs.map((slug) => `    - ${slug}`)]),
  ];
}
