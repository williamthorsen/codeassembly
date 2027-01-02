/**
 * The typed error thrown by a store writer that does not return a `KbWriteResult`, when the store refuses its writes.
 * The `kind` discriminant lets a caller recognize it without relying on `instanceof` surviving a bundle boundary.
 */
export class KbWriteGuardError extends Error {
  readonly kind = 'KbWriteGuardError' as const;
  readonly reason = 'outdated' as const;
  readonly storePath: string;

  /** Names the error after its class and records the store that refused the write. */
  constructor(input: { storePath: string; message: string }) {
    super(input.message);
    this.name = 'KbWriteGuardError';
    this.storePath = input.storePath;
  }
}

/** Type guard narrowing an unknown throw to a {@link KbWriteGuardError} via its `kind` discriminant. */
export function isKbWriteGuardError(error: unknown): error is KbWriteGuardError {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const candidate: { kind?: unknown } = error;
  return candidate.kind === 'KbWriteGuardError';
}
