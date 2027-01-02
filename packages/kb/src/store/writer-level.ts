/**
 * The writer-compatibility level of this release's writers. A store whose `.kb/config.yaml` declares a
 * `min-writer-level` above it refuses every write of this release. Raise it in a change that makes a writer of an
 * older release unsafe on a store that this release writes: one that changes what a writer writes, which the
 * writer-level fixture test reports, or one that adds a safeguard that older writers lack, which only review can tell.
 * Raising it also needs a fixture directory for the new level.
 */
export const WRITER_LEVEL = 1;
