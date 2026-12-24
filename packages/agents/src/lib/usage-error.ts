/** The exit code of a usage error, which a script tells apart from the exit 1 of a check that found problems. */
export const USAGE_ERROR_EXIT_CODE = 2;

/** An error in the invocation itself, such as a missing argument or an invalid value, on which the CLI exits 2. */
export class UsageError extends Error {
  override readonly name = 'UsageError';
}

/** Reports whether `error` is a `UsageError`. */
export function isUsageError(error: unknown): error is UsageError {
  return error instanceof UsageError;
}
