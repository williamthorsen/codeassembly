/**
 * Returns `extra` with `changes` merged into it, removing each key that `changes` sets to `undefined`. Without
 * `changes`, returns `extra` unchanged.
 */
export function mergeExtra(
  extra: Readonly<Record<string, unknown>>,
  changes: Readonly<Record<string, unknown>> | undefined,
): Record<string, unknown> {
  const changed = Object.entries(changes ?? {});
  const removed = new Set(changed.filter(([, value]) => value === undefined).map(([key]) => key));
  return Object.fromEntries([
    ...Object.entries(extra).filter(([key]) => !removed.has(key)),
    ...changed.filter(([, value]) => value !== undefined),
  ]);
}

/**
 * Lists an error for each of `required` that `changes` names with the value `undefined`, which would remove a field
 * that the record cannot lose. The types of the changes rule this out for a typed caller; the check covers the rest.
 */
export function findRequiredRemovals<K extends string>(
  changes: Readonly<Partial<Record<K, unknown>>>,
  required: readonly K[],
): string[] {
  return required
    .filter((key) => Object.hasOwn(changes, key) && changes[key] === undefined)
    .map((key) => `${key}: a required field cannot be removed`);
}
