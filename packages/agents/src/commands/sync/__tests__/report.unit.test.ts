import { describe, expect, it } from 'vitest';

import { renderDryRunReport, renderSyncReport } from '../report.ts';
import type { SyncOutcome } from '../sync-plan.ts';
import { buildReconciledOutcome } from '../test-utils/build-reconciled-outcome.ts';
import { joinLineText } from '../test-utils/join-line-text.ts';

const HOME_HOST = '/home/.claude/CLAUDE.md';
const LOCAL_HOST = '/project/CLAUDE.local.md';

/**
 * A phrase unique to each guidance-hook advisory's rendered line. Shared so that the per-kind tests and the
 * nothing-rendered test anchor on one set: A phrase that appears in only some kinds' lines would let the latter
 * pass while a regression emits one of the others.
 */
const ADVISORY_ANCHORS = {
  'bound-undeclared': 'whose delivery does not name',
  'bound-unreached': 'the binding delivers nothing',
  'declared-unbound': 'guidance-hook delivery that nothing binds',
} as const;

describe('dropped-harness retraction', () => {
  const DROPPED = {
    harnessId: 'rovo',
    skillDirs: ['/project/.rovo/skills/consult-alpha'],
    subagentFiles: ['/project/.rovo/agents/entry-drafter.md'],
    supportPaths: ['/project/.rovo/skills/_sources'],
    ambientHost: { kind: 'delete', path: '/project/AGENTS.local.md' },
    promptsYml: { kind: 'rewrite', path: '/project/.rovo/prompts.yml', content: 'prompts:\n' },
  } as const;

  it('names every surface on the live path, under a header naming the harness', () => {
    const output = joinLineText(renderSyncReport(buildReconciledOutcome({ droppedHarnesses: [DROPPED] })));

    expect(output).toContain('Retracted harness dropped from the declaration: rovo');
    expect(output).toContain('  removed skill /project/.rovo/skills/consult-alpha');
    expect(output).toContain('  removed subagent /project/.rovo/agents/entry-drafter.md');
    expect(output).toContain('  removed source support /project/.rovo/skills/_sources');
    expect(output).toContain('  removed /project/AGENTS.local.md');
    expect(output).toContain('  stripped the codeassembly region from /project/.rovo/prompts.yml');
  });

  it('names every surface on the dry-run path', () => {
    const output = joinLineText(renderDryRunReport(buildReconciledOutcome({ droppedHarnesses: [DROPPED] })));

    expect(output).toContain('  retract harness dropped from the declaration: rovo');
    expect(output).toContain('    remove skill /project/.rovo/skills/consult-alpha');
    expect(output).toContain('    remove /project/AGENTS.local.md');
    expect(output).toContain('    strip the codeassembly region from /project/.rovo/prompts.yml');
  });

  it('says the ambient region is stripped when the host survives it', () => {
    const output = joinLineText(
      renderSyncReport(
        buildReconciledOutcome({
          droppedHarnesses: [
            {
              ...DROPPED,
              ambientHost: { kind: 'rewrite', path: HOME_HOST, content: '# Guidance\n' },
            },
          ],
        }),
      ),
    );

    expect(output).toContain(`  stripped the ambient region from ${HOME_HOST}`);
  });

  it('warns about a damaged ambient host on both paths, outside the harness block', () => {
    const damaged = {
      ...DROPPED,
      ambientHost: { kind: 'damaged', path: '/project/AGENTS.local.md' },
    } as const;
    const warning =
      '[warning] Skipping ambient retraction: /project/AGENTS.local.md has a damaged ambient region. ' +
      'Repair the codeassembly-ambient markers and re-run, or the withdrawn guidance keeps loading.';

    expect(joinLineText(renderSyncReport(buildReconciledOutcome({ droppedHarnesses: [damaged] })))).toContain(warning);
    expect(joinLineText(renderDryRunReport(buildReconciledOutcome({ droppedHarnesses: [damaged] })))).toContain(
      warning,
    );
  });

  it('does not name an ambient action for a damaged host, whose block contains only the other removals', () => {
    const output = joinLineText(
      renderSyncReport(
        buildReconciledOutcome({
          droppedHarnesses: [{ ...DROPPED, ambientHost: { kind: 'damaged', path: '/project/AGENTS.local.md' } }],
        }),
      ),
    );

    expect(output).toContain('  removed skill /project/.rovo/skills/consult-alpha');
    expect(output).not.toContain('removed /project/AGENTS.local.md');
    expect(output).not.toContain('stripped the ambient region');
  });

  it('does not render a block header for a harness whose only residue is a damaged host', () => {
    const damagedOnly = {
      harnessId: 'rovo',
      skillDirs: [],
      subagentFiles: [],
      supportPaths: [],
      ambientHost: { kind: 'damaged', path: '/project/AGENTS.local.md' },
      promptsYml: undefined,
    } as const;

    expect(joinLineText(renderSyncReport(buildReconciledOutcome({ droppedHarnesses: [damagedOnly] })))).not.toContain(
      'Retracted harness dropped from the declaration',
    );
    expect(joinLineText(renderDryRunReport(buildReconciledOutcome({ droppedHarnesses: [damagedOnly] })))).not.toContain(
      'retract harness dropped from the declaration',
    );
  });

  it('does not add a line when the run did not drop any harness', () => {
    expect(joinLineText(renderSyncReport(buildReconciledOutcome()))).not.toContain('dropped from the declaration');
    expect(joinLineText(renderDryRunReport(buildReconciledOutcome()))).not.toContain('dropped from the declaration');
  });
});

describe('ambient-host skips', () => {
  it('reports a skip that names a problem on both paths, in the same words', () => {
    const outcome = buildReconciledOutcome({
      ambientHosts: [
        { hostPath: HOME_HOST, plan: { kind: 'skip', reason: { cause: 'stale-install', status: 'missing' } } },
      ],
    });
    const sentence = `${HOME_HOST} does not exist. Run \`codeassembly install\`, then re-run \`sync --global\`.`;

    expect(joinLineText(renderDryRunReport(outcome))).toContain(sentence);
    expect(joinLineText(renderSyncReport(outcome))).toContain(sentence);
  });

  it('reports a skip that names an ordinary outcome on neither path', () => {
    const outcome = buildReconciledOutcome({
      ambientHosts: [{ hostPath: LOCAL_HOST, plan: { kind: 'skip', reason: { cause: 'not-needed' } } }],
    });

    expect(joinLineText(renderDryRunReport(outcome))).not.toContain(LOCAL_HOST);
    expect(joinLineText(renderSyncReport(outcome))).not.toContain(LOCAL_HOST);
  });

  it('raises a reported skip on the warning stream of a live run', () => {
    const outcome = buildReconciledOutcome({
      ambientHosts: [{ hostPath: HOME_HOST, plan: { kind: 'skip', reason: { cause: 'damaged-region' } } }],
    });

    expect(renderSyncReport(outcome).filter((line) => line.level === 'warn')).toHaveLength(1);
  });
});

describe('references', () => {
  const REFERENCE = { name: 'next-docs', summary: 'Read it.', target: '/home/me/app/docs', displayPath: '~/app/docs' };

  it('names each reference and its displayed path on a dry run', () => {
    expect(joinLineText(renderDryRunReport(buildReconciledOutcome({ references: [REFERENCE] })))).toContain(
      '  point reference "next-docs" at ~/app/docs',
    );
  });

  it('prints no reference line when none is declared', () => {
    expect(joinLineText(renderDryRunReport(buildReconciledOutcome()))).not.toContain('point reference');
  });
});

describe('retirements', () => {
  it('reports a retired rulebook tree on both paths, as pending in a dry run and as done in a live one', () => {
    const outcome = buildReconciledOutcome({
      retirements: [{ kind: 'neutral-rulebooks', dir: '/project/.agents/rulebooks' }],
    });

    expect(joinLineText(renderDryRunReport(outcome))).toContain(
      '[dry-run] sync would retire the neutral rulebook tree /project/.agents/rulebooks',
    );
    expect(joinLineText(renderSyncReport(outcome))).toContain(
      'Retired the neutral rulebook tree /project/.agents/rulebooks',
    );
  });

  it('distinguishes a host emptied of everything but retired blocks from one merely stripped', () => {
    const emptied = buildReconciledOutcome({
      retirements: [{ kind: 'ambient-host', hostPath: LOCAL_HOST, emptied: true }],
    });
    const stripped = buildReconciledOutcome({
      retirements: [{ kind: 'ambient-host', hostPath: LOCAL_HOST, emptied: false }],
    });

    expect(joinLineText(renderSyncReport(emptied))).toContain(
      `Deleted ${LOCAL_HOST}, which contained only retired rulebook blocks`,
    );
    expect(joinLineText(renderSyncReport(stripped))).toContain(`Retired the rulebook blocks in ${LOCAL_HOST}`);
  });
});

describe('unignored hosts', () => {
  it('warns on both paths about a host that the run writes and git does not ignore', () => {
    const outcome = buildReconciledOutcome({ unignoredHosts: [LOCAL_HOST] });

    for (const lines of [renderDryRunReport(outcome), renderSyncReport(outcome)]) {
      const warning = lines.find((line) => line.text.includes('is not git-ignored'));

      expect(warning?.level).toBe('warn');
      expect(warning?.text).toContain(LOCAL_HOST);
    }
  });
});

describe('missing sources', () => {
  it('warns on both paths, naming the source and its declared path', () => {
    const outcome = buildReconciledOutcome({
      missingSources: [{ name: 'org', dir: '/repo/guidance', declaredAs: 'path' }],
    });

    for (const lines of [renderDryRunReport(outcome), renderSyncReport(outcome)]) {
      const warning = lines.find((line) => line.text.includes('does not exist'));

      expect(warning?.level).toBe('warn');
      expect(warning?.text).toContain('"org"');
      expect(warning?.text).toContain('/repo/guidance');
    }
  });

  it('warns once per missing source', () => {
    const outcome = buildReconciledOutcome({
      missingSources: [
        { name: 'org', dir: '/repo/guidance', declaredAs: 'path' },
        { name: 'team', dir: '/repo/team', declaredAs: 'path' },
      ],
    });

    for (const lines of [renderDryRunReport(outcome), renderSyncReport(outcome)]) {
      expect(lines.filter((line) => line.text.includes('does not exist'))).toHaveLength(2);
    }
  });

  it('offers a path-entry source the remedies allowed by its declaration', () => {
    const outcome = buildReconciledOutcome({
      missingSources: [{ name: 'org', dir: '/repo/guidance', declaredAs: 'path' }],
    });

    const warning = renderSyncReport(outcome).find((line) => line.text.includes('"org"'));

    expect(warning?.text).toContain('Create the directory');
    expect(warning?.text).toContain('correct the source');
  });

  it("conditions a package source's remedy on who maintains the package", () => {
    const outcome = buildReconciledOutcome({
      missingSources: [
        { name: '@acme/guidance', dir: '/repo/node_modules/@acme/guidance/content', declaredAs: 'package' },
      ],
    });

    const warning = renderSyncReport(outcome).find((line) => line.text.includes('@acme/guidance'));

    expect(warning?.text).toContain('names that path');
    expect(warning?.text).toContain('if this project maintains the package');
    expect(warning?.text).toContain('report the omission upstream');
  });
});

describe('guidance-hook advisories', () => {
  it('warns on both paths that a bound rulebook does not claim the hook route', () => {
    const outcome = buildReconciledOutcome({
      guidanceHookAdvisories: [{ kind: 'bound-undeclared', slug: 'layout-preferences', hook: 'impl' }],
    });

    for (const lines of [renderDryRunReport(outcome), renderSyncReport(outcome)]) {
      const advisory = lines.find((line) => line.text.includes(ADVISORY_ANCHORS['bound-undeclared']));

      expect(advisory?.level).toBe('warn');
      expect(advisory?.text).toContain('layout-preferences');
      expect(advisory?.text).toContain('impl');
    }
  });

  it('advises on both paths that a binding does not reach any body at all, naming the declared hooks', () => {
    const outcome = buildReconciledOutcome({
      guidanceHookAdvisories: [{ kind: 'bound-unreached', hook: 'impl', declaredHooks: ['glossary', 'impl-prefs'] }],
    });

    for (const lines of [renderDryRunReport(outcome), renderSyncReport(outcome)]) {
      const advisory = lines.find((line) => line.text.includes(ADVISORY_ANCHORS['bound-unreached']));

      expect(advisory?.level).toBe('info');
      expect(advisory?.text).toContain('"impl" is bound');
      expect(advisory?.text).toContain('declare: "glossary", "impl-prefs".');
    }
  });

  it('says that no hook is declared when a binding is unreached and the deployed bodies declare none', () => {
    const outcome = buildReconciledOutcome({
      guidanceHookAdvisories: [{ kind: 'bound-unreached', hook: 'impl', declaredHooks: [] }],
    });

    const advisory = renderSyncReport(outcome).find((line) => line.text.includes(ADVISORY_ANCHORS['bound-unreached']));

    expect(advisory?.text).toContain("don't declare any guidance hook.");
  });

  it('advises on both paths that a declared hook route is going unused', () => {
    const outcome = buildReconciledOutcome({
      guidanceHookAdvisories: [{ kind: 'declared-unbound', slug: 'layout-preferences' }],
    });

    for (const lines of [renderDryRunReport(outcome), renderSyncReport(outcome)]) {
      const advisory = lines.find((line) => line.text.includes(ADVISORY_ANCHORS['declared-unbound']));

      expect(advisory?.level).toBe('info');
      expect(advisory?.text).toContain('layout-preferences');
    }
  });

  it('does not add a line to either path when the declaration and the deliveries agree', () => {
    const outcome = buildReconciledOutcome();

    for (const lines of [renderDryRunReport(outcome), renderSyncReport(outcome)]) {
      const anchors = Object.values(ADVISORY_ANCHORS);

      expect(lines.filter((line) => anchors.some((anchor) => line.text.includes(anchor)))).toEqual([]);
    }
  });
});

describe('guidance-hook resolution', () => {
  const guidanceHooks = [
    { hook: 'glossary', slugs: [] },
    { hook: 'impl', slugs: ['naming', 'layout-preferences'] },
  ];

  it('names each declared hook and the rulebooks that would fill it on a dry run', () => {
    const text = joinLineText(renderDryRunReport(buildReconciledOutcome({ guidanceHooks })));

    expect(text).toContain('  leave guidance hook "glossary" unfilled (no deployed rulebook is bound to it)');
    expect(text).toContain('  fill guidance hook "impl" with "naming", "layout-preferences"');
  });

  it('counts the filled hooks on a live run', () => {
    const text = joinLineText(renderSyncReport(buildReconciledOutcome({ guidanceHooks })));

    expect(text).toContain('Filled 1 of 2 declared guidance hook(s).');
  });

  it('does not add a line to either path when no hook is declared', () => {
    const outcome = buildReconciledOutcome();

    for (const lines of [renderDryRunReport(outcome), renderSyncReport(outcome)]) {
      expect(lines.filter((line) => line.text.includes('guidance hook'))).toEqual([]);
    }
  });
});

describe('resolution report', () => {
  const RESOLUTION = [
    { type: 'skill', slug: 'plan', source: 'org', shadowedSources: [] },
    { type: 'rulebook', slug: 'style', source: 'org', shadowedSources: ['team', 'codeassembly'] },
    { type: 'rulebook', slug: 'comments', source: 'team', shadowedSources: ['codeassembly'] },
  ] as const;

  it('names the source of each artifact on a dry run, and every source that it shadows', () => {
    const output = joinLineText(renderDryRunReport(buildReconciledOutcome({ resolutionReport: RESOLUTION })));

    expect(output).toContain(
      [
        '[dry-run] sync would resolve:',
        '  rulebook  comments  ← source "team" (shadows source "codeassembly")',
        '  rulebook  style     ← source "org" (shadows sources "team", "codeassembly")',
        '  skill     plan      ← source "org"',
      ].join('\n'),
    );
  });

  it('warns on a live run about each artifact that shadows a lower-precedence source', () => {
    const warnings = renderSyncReport(buildReconciledOutcome({ resolutionReport: RESOLUTION })).filter(
      (line) => line.level === 'warn',
    );

    expect(warnings.map((line) => line.text)).toStrictEqual([
      '2 artifacts shadow a lower-precedence source: rulebook "comments" (source "team" over source "codeassembly"), ' +
        'rulebook "style" (source "org" over sources "team", "codeassembly")',
    ]);
  });

  it('does not warn on a live run when no artifact shadows another source', () => {
    const output = joinLineText(renderSyncReport(buildReconciledOutcome({ resolutionReport: [RESOLUTION[0]] })));

    expect(output).not.toContain('shadow');
  });
});

describe('targeting', () => {
  it('names the harness set and what settled it on both paths', () => {
    const outcome = buildReconciledOutcome({ targets: { harnessIds: ['claude', 'rovo'], origin: 'detection' } });

    expect(joinLineText(renderDryRunReport(outcome))).toContain('Targeting claude, rovo (detected in ~).');
    expect(joinLineText(renderSyncReport(outcome))).toContain('Targeting claude, rovo (detected in ~).');
  });
});

describe('a scope with no declaration', () => {
  it('tells a project scope there is nothing to sync', () => {
    const outcome: SyncOutcome = {
      kind: 'no-declaration',
      declarationPath: '/project/.agents/codeassembly.yaml',
      scope: 'project',
    };

    expect(joinLineText(renderSyncReport(outcome))).toBe('No .agents/codeassembly.yaml found. Nothing to sync.');
  });

  it('points the global scope at the command that creates one', () => {
    const outcome: SyncOutcome = {
      kind: 'no-declaration',
      declarationPath: '/home/.agents/codeassembly.yaml',
      scope: 'global',
    };

    expect(joinLineText(renderSyncReport(outcome))).toContain('codeassembly init --global');
  });
});
