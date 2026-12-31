export type {
  KbAssertionSource,
  KbExternalSource,
  KbObservation,
  KbStoredAssertion,
  KbStoredSource,
  MapRecordResult,
} from './domain.ts';
export { type KbReadProblem, type KbReadResult, type KbStoreReader, openKbStore } from './open-kb-store.ts';
export {
  type AssertionChanges,
  createAssertion,
  type NewAssertion,
  supersedeAssertion,
  type SupersededPair,
  updateAssertion,
} from './write-assertion.ts';
export {
  createObservation,
  type NewObservation,
  type ObservationChanges,
  updateObservation,
} from './write-observation.ts';
export type { KbWriteRefusal, KbWriteResult } from './write-result.ts';
