import type { SyncOutcome, SyncPlan } from '../sync-plan.ts';
import { buildSyncPlan } from './build-sync-plan.ts';

/** Wraps a plan as the outcome returned by a completed reconciliation. */
export function buildReconciledOutcome(overrides: Partial<SyncPlan> = {}): SyncOutcome {
  return { kind: 'reconciled', plan: buildSyncPlan(overrides) };
}
