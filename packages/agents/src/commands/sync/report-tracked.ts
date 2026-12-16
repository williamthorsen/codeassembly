import type { ReportLine } from '../../lib/report-line.ts';
import type { SyncOutcome } from './sync-plan.ts';
import { listStaleTrackedPaths, type PlannedTrackedTarget, type TrackedGuidancePlan } from './tracked-targets.ts';

/** The report of `sync --check`, and whether it found a tracked file that a sync would change. */
export interface TrackedCheckReport {
  readonly lines: ReadonlyArray<ReportLine>;
  readonly isStale: boolean;
}

/**
 * Warns about each declared tracked target that git ignores, which an agent that sees only the checkout never reads.
 */
export function describeIgnoredTrackedTargets(plan: TrackedGuidancePlan): ReadonlyArray<ReportLine> {
  return plan.ignoredTargets.map((relativePath) => ({
    glyph: 'warning',
    level: 'warn',
    text:
      `${relativePath} is declared under \`tracked-guidance\` but git ignores it, so an agent that sees only the ` +
      'checkout does not read it. Name a file that git tracks, or stop ignoring this one.',
  }));
}

/** Describes each tracked write and retraction that a dry run would perform, as indented lines of its write list. */
export function describePlannedTrackedGuidance(plan: TrackedGuidancePlan): ReadonlyArray<ReportLine> {
  return [
    ...plan.targets.map((target) => ({
      level: 'info' as const,
      text:
        target.current === target.content
          ? `  leave tracked guidance ${target.relativePath} unchanged`
          : `  ${describeTargetAction(target)} tracked guidance ${target.relativePath}`,
    })),
    ...plan.retractions.map((retraction) => ({
      level: 'info' as const,
      text:
        retraction.content === undefined
          ? `  delete ${retraction.relativePath}, which contains only a tracked-guidance region`
          : `  remove the tracked-guidance region from ${retraction.relativePath}`,
    })),
  ];
}

/** Reports each tracked file that a live run changed. */
export function describeTrackedDeliveries(plan: TrackedGuidancePlan): ReadonlyArray<ReportLine> {
  return [
    ...plan.targets
      .filter((target) => target.current !== target.content)
      .map((target) => ({ level: 'info' as const, text: `Rendered tracked guidance into ${target.relativePath}.` })),
    ...plan.retractions.map((retraction) => ({
      level: 'info' as const,
      text: `Retracted tracked guidance from ${retraction.relativePath}.`,
    })),
  ];
}

/**
 * Renders what `sync --check` reports: each tracked file that a sync would change, or that every declared target is
 * current. An ignored target is warned about without making the check fail.
 */
export function renderTrackedCheckReport(outcome: SyncOutcome): TrackedCheckReport {
  const plan = outcome.kind === 'reconciled' ? outcome.plan.trackedGuidance : undefined;
  if (plan === undefined || (plan.targets.length === 0 && plan.retractions.length === 0)) {
    return { lines: [{ level: 'info', text: 'No tracked guidance is declared.' }], isStale: false };
  }
  const stale = listStaleTrackedPaths(plan);
  const warnings = describeIgnoredTrackedTargets(plan);
  if (stale.length === 0) {
    return {
      lines: [
        { glyph: 'passed', level: 'info', text: `Tracked guidance is current in ${plan.targets.length} file(s).` },
        ...warnings,
      ],
      isStale: false,
    };
  }
  return {
    lines: [
      {
        glyph: 'failed',
        level: 'error',
        text: `Tracked guidance is out of date in ${stale.length} file(s). Run \`codeassembly sync\` and commit the result:`,
      },
      ...stale.map((relativePath) => ({ indent: 2, level: 'error' as const, text: relativePath })),
      ...warnings,
    ],
    isStale: true,
  };
}

// region | Helpers

/** Names the write that a dry run would perform on a stale target. */
function describeTargetAction(target: PlannedTrackedTarget): string {
  switch (target.action) {
    case 'append':
      return 'append';
    case 'create':
      return 'create';
    case 'inject':
      return 'update';
  }
}

// endregion | Helpers
