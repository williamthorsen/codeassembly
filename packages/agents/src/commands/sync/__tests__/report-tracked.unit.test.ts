import { describe, expect, it } from 'vitest';

import { renderDryRunReport, renderSyncReport } from '../report.ts';
import { renderTrackedCheckReport } from '../report-tracked.ts';
import type { SyncOutcome } from '../sync-plan.ts';
import { buildSyncPlan } from '../test-utils/build-sync-plan.ts';
import type { PlannedTrackedTarget, TrackedGuidancePlan } from '../tracked-targets.ts';

const CURRENT: PlannedTrackedTarget = {
  relativePath: 'AGENTS.md',
  hostPath: '/repo/AGENTS.md',
  action: 'inject',
  current: 'same',
  content: 'same',
};

const STALE: PlannedTrackedTarget = {
  relativePath: 'docs/AGENTS.md',
  hostPath: '/repo/docs/AGENTS.md',
  action: 'create',
  current: undefined,
  content: 'new',
};

describe(renderTrackedCheckReport, () => {
  it('passes when nothing is declared, including when the project lacks a declaration', () => {
    const missing: SyncOutcome = { kind: 'no-declaration', declarationPath: '/repo/.agents/x.yaml', scope: 'project' };

    expect(renderTrackedCheckReport(withTracked({}))).toEqual({
      lines: [{ level: 'info', text: 'No tracked guidance is declared.' }],
      isStale: false,
    });
    expect(renderTrackedCheckReport(missing).isStale).toBe(false);
  });

  it('passes when every target is current, still warning about an ignored target', () => {
    const report = renderTrackedCheckReport(withTracked({ targets: [CURRENT], ignoredTargets: ['AGENTS.md'] }));

    expect(report.isStale).toBe(false);
    expect(report.lines.map((line) => line.level)).toEqual(['info', 'warn']);
    expect(report.lines[0]?.text).toBe('Tracked guidance is current in 1 file(s).');
  });

  it('fails on a stale target and a region to retract, listing each', () => {
    const report = renderTrackedCheckReport(
      withTracked({ targets: [CURRENT, STALE], retractions: [{ relativePath: 'OLD.md', hostPath: '', content: '' }] }),
    );

    expect(report.isStale).toBe(true);
    expect(report.lines.map((line) => line.text)).toEqual([
      expect.stringContaining('out of date in 2 file(s)'),
      'docs/AGENTS.md',
      'OLD.md',
    ]);
  });
});

describe('tracked guidance in the sync reports', () => {
  it('lists the planned tracked writes and retractions in a dry run', () => {
    const lines = renderDryRunReport(
      withTracked({
        targets: [CURRENT, STALE],
        retractions: [{ relativePath: 'GONE.md', hostPath: '', content: undefined }],
      }),
    ).map((line) => line.text);

    expect(lines).toEqual(
      expect.arrayContaining([
        '  leave tracked guidance AGENTS.md unchanged',
        '  create tracked guidance docs/AGENTS.md',
        '  delete GONE.md, which contains only a tracked-guidance region',
      ]),
    );
  });

  it('names only the tracked files that a live run changed', () => {
    const lines = renderSyncReport(withTracked({ targets: [CURRENT, STALE] })).map((line) => line.text);

    expect(lines).toContain('Rendered tracked guidance into docs/AGENTS.md.');
    expect(lines).not.toContain('Rendered tracked guidance into AGENTS.md.');
  });
});

// region | Helpers

/** Builds a reconciled outcome whose plan contains only the given tracked guidance. */
function withTracked(overrides: Partial<TrackedGuidancePlan>): SyncOutcome {
  return {
    kind: 'reconciled',
    plan: buildSyncPlan({ trackedGuidance: { targets: [], retractions: [], ignoredTargets: [], ...overrides } }),
  };
}

// endregion | Helpers
