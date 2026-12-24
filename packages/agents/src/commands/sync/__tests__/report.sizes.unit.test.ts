import { describe, expect, it } from 'vitest';

import { DEFAULT_GROWTH_CEILING_BYTES, type SizeReport } from '../../../deployed-sizes/build-size-report.ts';
import type { SizeAggregates } from '../../../deployed-sizes/types.ts';
import type { SizeReportOutcome } from '../record-deployed-sizes.ts';
import { renderDryRunReport, renderSyncReport } from '../report.ts';
import type { SyncOutcome } from '../sync-plan.ts';
import { buildReconciledOutcome } from '../test-utils/build-reconciled-outcome.ts';
import { buildSyncPlan } from '../test-utils/build-sync-plan.ts';
import { joinLineText } from '../test-utils/join-line-text.ts';

describe('deployed sizes', () => {
  it('states each changed document, its change, and its size after the deployment', () => {
    const output = joinLineText(
      renderSyncReport(
        withSizes({
          changes: [
            { kind: 'resized', key: 'claude/skills/plan/SKILL.md', bytes: 12_698, delta: 1331, explained: 0 },
            { kind: 'added', key: 'claude/skills/new/SKILL.md', bytes: 512, delta: 512, explained: 0 },
            { kind: 'removed', key: 'claude/skills/old/SKILL.md', bytes: 0, delta: -8294, explained: 0 },
          ],
        }),
      ),
    );

    expect(output).toContain('Deployed sizes:');
    expect(output).toContain('+1.3 KiB  claude/skills/plan/SKILL.md  (12.4 KiB)');
    expect(output).toContain('+512 B  claude/skills/new/SKILL.md  (added, 512 B)');
    expect(output).toContain('-8.1 KiB  claude/skills/old/SKILL.md  (removed)');
  });

  it('states a changed partial once, naming the explained bytes, its own delta, its documents, and its size', () => {
    const output = joinLineText(
      renderSyncReport(
        withSizes({
          changes: [
            {
              kind: 'expansion',
              key: 'partial:codeassembly/_partials/plain-speech.md',
              bytes: 1229,
              delta: 132,
              explainedDocumentCount: 17,
            },
          ],
        }),
      ),
    );

    expect(output).toContain('+2.2 KiB  codeassembly/_partials/plain-speech.md  (+132 B × 17 documents, 1.2 KiB)');
  });

  it('states one document for a partial that explains one document', () => {
    const output = joinLineText(
      renderSyncReport(
        withSizes({
          changes: [
            {
              kind: 'expansion',
              key: 'partial:codeassembly/_partials/only.md',
              bytes: 300,
              delta: 100,
              explainedDocumentCount: 1,
            },
          ],
        }),
      ),
    );

    expect(output).toContain('× 1 document,');
  });

  it('marks a document line as a residual when its partials explain part of its growth', () => {
    const output = joinLineText(
      renderSyncReport(
        withSizes({
          changes: [
            { kind: 'resized', key: 'claude/skills/plan/SKILL.md', bytes: 73_600, delta: 1000, explained: 400 },
          ],
        }),
      ),
    );

    expect(output).toContain('+600 B  claude/skills/plan/SKILL.md  (residual, 71.9 KiB)');
  });

  it('aligns the delta column across both kinds of change', () => {
    const lines = renderSyncReport(
      withSizes({
        changes: [
          {
            kind: 'expansion',
            key: 'partial:codeassembly/_partials/wide.md',
            bytes: 300,
            delta: 500,
            explainedDocumentCount: 20,
          },
          { kind: 'resized', key: 'a.md', bytes: 1100, delta: 100, explained: 0 },
        ],
      }),
    );
    const changeLines = lines.filter((line) => line.text.includes('  (')).map((line) => line.text);

    expect(changeLines).toStrictEqual([
      '  +9.8 KiB  codeassembly/_partials/wide.md  (+500 B × 20 documents, 300 B)',
      '    +100 B  a.md  (1.1 KiB)',
    ]);
  });

  it('states the three aggregates and the command that ranks every document', () => {
    const output = joinLineText(
      renderSyncReport(
        withSizes({
          documentCount: 3,
          aggregates: {
            alwaysLoaded: { total: 3072, ambientRegions: 1024, skillDescriptions: 1536, subagentDescriptions: 512 },
            onInvocation: 2048,
            assets: 600_000,
          },
        }),
      ),
    );

    expect(output).toContain('Always loaded:  3.0 KiB');
    expect(output).toContain('On invocation:  2.0 KiB across 3 document(s)');
    expect(output).toContain('Assets:         585.9 KiB');
    expect(output).toContain('Run `codeassembly sizes` to rank every deployed document by size.');
  });

  it('states the aggregates and the closing line alone when nothing changed', () => {
    const lines = renderSyncReport(withSizes({}));
    const output = joinLineText(lines);

    expect(output).toContain('Deployed sizes:');
    expect(output).toContain('Always loaded:');
    expect(lines.filter((line) => line.text.includes('  ('))).toEqual([]);
  });

  it('says that a deployment is the first recorded one, and warns about nothing', () => {
    const output = joinLineText(renderSyncReport(withSizes({ isFirstRecorded: true })));

    expect(output).toContain('This is the first recorded deployment here, so nothing is compared to it.');
  });

  it('names the streamlining skill for a document whose source the reader maintains', () => {
    const output = joinLineText(
      renderSyncReport(
        withSizes({ warnings: [{ key: 'claude/skills/plan/SKILL.md', bytes: 12_698, mayStreamline: true }] }),
      ),
    );

    expect(output).toContain('claude/skills/plan/SKILL.md has passed the 5.0 KiB growth ceiling (12.4 KiB).');
    expect(output).toContain('Run the `streamline-guidance` skill on its source to reduce it.');
  });

  it('withholds the streamlining skill for a document whose source the reader does not maintain', () => {
    const output = joinLineText(
      renderSyncReport(
        withSizes({ warnings: [{ key: 'claude/skills/plan/SKILL.md', bytes: 12_698, mayStreamline: false }] }),
      ),
    );

    expect(output).toContain('has passed the 5.0 KiB growth ceiling');
    expect(output).not.toContain('streamline-guidance');
  });

  it('states the ceiling that the run applied', () => {
    const output = joinLineText(
      renderSyncReport(
        withSizes({ ceilingBytes: 8192, warnings: [{ key: 'a.md', bytes: 9000, mayStreamline: false }] }),
      ),
    );

    expect(output).toContain('a.md has passed the 8.0 KiB growth ceiling (8.8 KiB).');
  });

  it('sends each growth warning to the warning stream and the rest of the block to the info stream', () => {
    const lines = renderSyncReport(
      withSizes({
        changes: [{ kind: 'resized', key: 'a.md', bytes: DEFAULT_GROWTH_CEILING_BYTES, delta: 1, explained: 0 }],
        warnings: [{ key: 'a.md', bytes: DEFAULT_GROWTH_CEILING_BYTES, mayStreamline: false }],
      }),
    );

    expect(lines.filter((line) => line.level === 'warn')).toEqual([
      { glyph: 'warning', level: 'warn', text: 'a.md has passed the 5.0 KiB growth ceiling (5.0 KiB).' },
    ]);
  });

  it('states one warning and nothing else when the pass failed', () => {
    const outcome: SyncOutcome = {
      kind: 'reconciled',
      plan: buildSyncPlan(),
      sizes: { kind: 'failed', invalidManifest: false, message: 'EACCES: permission denied' },
    };
    const output = joinLineText(renderSyncReport(outcome));

    expect(output).toContain("[warning] The deployment's sizes were not recorded: EACCES: permission denied");
    expect(output).not.toContain('Deployed sizes:');
  });

  it('leads the size block with a warning when the install manifest was invalid', () => {
    const lines = renderSyncReport(withSizes({}, true));
    const heading = lines.findIndex((line) => line.text === 'Deployed sizes:');

    expect(lines[heading + 1]).toEqual({
      glyph: 'warning',
      indent: 2,
      level: 'warn',
      text: 'The install manifest is invalid or incompatible, so the sizes leave out the files that install deployed.',
    });
  });

  it('does not warn about the install manifest when it was valid', () => {
    expect(joinLineText(renderSyncReport(withSizes({})))).not.toContain('install manifest');
  });

  it('keeps the invalid-manifest warning when the pass failed after reading the manifest', () => {
    const outcome: SyncOutcome = {
      kind: 'reconciled',
      plan: buildSyncPlan(),
      sizes: { kind: 'failed', invalidManifest: true, message: 'EACCES: permission denied' },
    };
    const output = joinLineText(renderSyncReport(outcome));

    expect(output).toContain('[warning] The install manifest is invalid or incompatible');
    expect(output).toContain("[warning] The deployment's sizes were not recorded: EACCES: permission denied");
  });

  it("states nothing at all for an outcome without sizes, such as a dry run's", () => {
    expect(joinLineText(renderSyncReport(buildReconciledOutcome()))).not.toContain('Deployed sizes:');
    expect(joinLineText(renderDryRunReport(buildReconciledOutcome()))).not.toContain('Deployed sizes:');
  });
});

// region | Helpers

/** A reconciled outcome containing one measured size report, stated only in the fields that an assertion reads. */
function withSizes(report: Partial<SizeReport>, invalidManifest = false): SyncOutcome {
  const sizes: SizeReportOutcome = {
    kind: 'measured',
    invalidManifest,
    report: {
      changes: [],
      warnings: [],
      ceilingBytes: DEFAULT_GROWTH_CEILING_BYTES,
      aggregates: zeroAggregates(),
      documentCount: 0,
      isFirstRecorded: false,
      ...report,
    },
  };
  return { kind: 'reconciled', plan: buildSyncPlan(), sizes };
}

/** Aggregates stating zero throughout, which a size assertion overrides when it reads them. */
function zeroAggregates(): SizeAggregates {
  return {
    alwaysLoaded: { total: 0, ambientRegions: 0, skillDescriptions: 0, subagentDescriptions: 0 },
    onInvocation: 0,
    assets: 0,
  };
}

// endregion | Helpers
