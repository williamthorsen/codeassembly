import { mintId } from '@williamthorsen/memex';

import type { IdMinter } from '../types.ts';

/**
 * Creates an id minter whose ids keep memex's time part and replace the random part with a counter, so that a test
 * can predict every id: The first id minted at a time ends in `…0001`, the second in `…0002`.
 */
export function createSequentialMinter(): IdMinter {
  let count = 0;
  return (at) => {
    count += 1;
    return `${mintId(at).slice(0, TIME_LENGTH)}${String(count).padStart(RANDOM_LENGTH, '0')}`;
  };
}

// region | Helpers

/** The length of a ULID's random part. */
const RANDOM_LENGTH = 16;

/** The length of a ULID's time part. */
const TIME_LENGTH = 10;

// endregion | Helpers
