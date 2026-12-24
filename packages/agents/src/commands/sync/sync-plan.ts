import type { ArtifactType } from '../../lib/artifact-types.ts';
import type { DeclaredSource } from '../../lib/declared-sources.ts';
import type { ResolvedRulebook } from '../../lib/rulebook-deploy.ts';
import type { ResolvedSkill } from '../../lib/skill-deploy.ts';
import type { ResolvedSubagent } from '../../lib/subagent-deploy.ts';
import type { ResolvedHarnessTargets } from '../../lib/target-harnesses.ts';
import type { PlannedAmbientHost, PlannedReference } from './ambient-hosts.ts';
import type { DroppedHarnessRetraction } from './harness-retraction.ts';
import type { GuidanceHookAdvisory, GuidanceHookResolution } from './hook-bindings.ts';
import type { Retirement } from './legacy-retirement.ts';
import type { SizeReportOutcome } from './record-deployed-sizes.ts';
import type { HarnessSkillTarget, HarnessSubagentTarget } from './render-contexts.ts';
import type { SourceSupportPlan } from './source-support.ts';
import type { TrackedGuidancePlan } from './tracked-targets.ts';

/** A scope without a `codeassembly.yaml` to act on, and the tier whose remedy the report names. */
export interface MissingDeclaration {
  readonly kind: 'no-declaration';
  readonly declarationPath: string;
  readonly scope: 'global' | 'project';
}

/**
 * One deployed artifact's resolution outcome: its type and slug, the source from which it resolved, and the
 * lower-precedence sources that provide the same slug. Drives both the dry-run resolution report and the real-run
 * shadow warning.
 */
export interface ResolutionEntry {
  readonly type: ArtifactType;
  readonly slug: string;
  readonly source: string;
  readonly shadowedSources: ReadonlyArray<string>;
}

/**
 * What a sync resolved and what it did, or what it would have done under `--dry-run`.
 *
 * `sizes` belongs to the outcome rather than the plan, because the plan describes what a sync resolved and would do,
 * and a dry run shares it; sizes exist only on a live run, which is the one that deployed something to measure.
 */
export type SyncOutcome =
  MissingDeclaration | { readonly kind: 'reconciled'; readonly plan: SyncPlan; readonly sizes?: SizeReportOutcome };

/**
 * Everything a sync resolved, and every write, retraction, and warning that it produced. Both reports render from this
 * one plan, so any condition that one report describes is available to the other in the same terms. The closing
 * summary's counts are derived from these same fields rather than stored alongside them, which keeps a count and the
 * enumeration that it summarizes from disagreeing.
 */
export interface SyncPlan {
  readonly targets: ResolvedHarnessTargets;
  /**
   * What each harness dropped by the declaration still contains from a previous sync, one entry per harness with any.
   */
  readonly droppedHarnesses: ReadonlyArray<DroppedHarnessRetraction>;
  readonly resolutionReport: ReadonlyArray<ResolutionEntry>;
  readonly ambientHosts: ReadonlyArray<PlannedAmbientHost>;
  /** The declared references delivered into every ambient host, in precedence order. */
  readonly references: ReadonlyArray<PlannedReference>;
  /**
   * Hosts written by the run that git does not ignore, reported so that machine-local guidance does not become a
   * commit candidate.
   */
  readonly unignoredHosts: ReadonlyArray<string>;
  /** The tracked files that the declaration renders rulebooks into, and the regions that it no longer names. */
  readonly trackedGuidance: TrackedGuidancePlan;
  readonly retirements: ReadonlyArray<Retirement>;
  readonly resolved: ReadonlyArray<ResolvedRulebook>;
  readonly harnessSkillTargets: ReadonlyArray<HarnessSkillTarget>;
  readonly skillOrphansByDir: ReadonlyArray<{ skillsDir: string; orphans: ReadonlyArray<string> }>;
  readonly resolvedSkills: ReadonlyArray<ResolvedSkill>;
  readonly declaredSkillOrphansByDir: ReadonlyArray<{ skillsDir: string; orphans: ReadonlyArray<string> }>;
  readonly resolvedSubagents: ReadonlyArray<ResolvedSubagent>;
  readonly harnessSubagentTargets: ReadonlyArray<HarnessSubagentTarget>;
  readonly subagentOrphansByDir: ReadonlyArray<{ subagentsDir: string; orphans: ReadonlyArray<string> }>;
  /**
   * One entry per source that would deliver support content, naming its namespace dir and how many files are written
   * there.
   */
  readonly sourceSupportPlans: ReadonlyArray<SourceSupportPlan>;
  /** Namespace paths under each target's support root not claimed by any declared source. */
  readonly sourceSupportRetractions: ReadonlyArray<string>;
  readonly promptsYmlPaths: ReadonlyArray<string>;
  /** Declared sources whose directory does not exist, and so contribute nothing to resolution. */
  readonly missingSources: ReadonlyArray<DeclaredSource>;
  /** Dependencies providing guidance that the project has not declared. */
  readonly undeclaredPackages: ReadonlyArray<string>;
  /** Disagreements between the declaration's guidance-hook bindings and what those bindings reach. */
  readonly guidanceHookAdvisories: ReadonlyArray<GuidanceHookAdvisory>;
  /** Each guidance hook that the deployed bodies declare, with the rulebooks that fill it. */
  readonly guidanceHooks: ReadonlyArray<GuidanceHookResolution>;
}
