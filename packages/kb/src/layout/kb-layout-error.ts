import type { StoreLayout } from './detect-store-layout.ts';

/**
 * The typed error thrown by an operation that a store's layout does not support, such as a legacy writer given a store
 * in the memex layout. The `kind` discriminant lets a caller recognize it without relying on `instanceof` surviving a
 * bundle boundary.
 */
export class KbLayoutError extends Error {
  readonly kind = 'KbLayoutError' as const;
  readonly layout: StoreLayout;
  readonly storePath: string;

  /** Names the error after its class and records the store and the layout that it found. */
  constructor(input: { storePath: string; layout: StoreLayout; message: string }) {
    super(input.message);
    this.name = 'KbLayoutError';
    this.layout = input.layout;
    this.storePath = input.storePath;
  }
}

/** Type guard narrowing an unknown throw to a {@link KbLayoutError} via its `kind` discriminant. */
export function isKbLayoutError(error: unknown): error is KbLayoutError {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const candidate: { kind?: unknown } = error;
  return candidate.kind === 'KbLayoutError';
}
