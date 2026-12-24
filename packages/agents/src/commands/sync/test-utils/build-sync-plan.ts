import type { SyncPlan } from '../sync-plan.ts';
import { EMPTY_TRACKED_GUIDANCE_PLAN } from '../tracked-targets.ts';

/** A sync plan containing nothing, so a test states only the fields on which its assertion depends. */
export function buildSyncPlan(overrides: Partial<SyncPlan> = {}): SyncPlan {
  return {
    targets: { harnessIds: ['claude'], origin: 'declaration' },
    droppedHarnesses: [],
    resolutionReport: [],
    ambientHosts: [],
    references: [],
    unignoredHosts: [],
    trackedGuidance: EMPTY_TRACKED_GUIDANCE_PLAN,
    retirements: [],
    resolved: [],
    harnessSkillTargets: [],
    skillOrphansByDir: [],
    resolvedSkills: [],
    declaredSkillOrphansByDir: [],
    resolvedSubagents: [],
    harnessSubagentTargets: [],
    subagentOrphansByDir: [],
    sourceSupportPlans: [],
    sourceSupportRetractions: [],
    promptsYmlPaths: [],
    missingSources: [],
    undeclaredPackages: [],
    guidanceHookAdvisories: [],
    guidanceHooks: [],
    ...overrides,
  };
}
