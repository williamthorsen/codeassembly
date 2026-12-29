import type { KbObservation, KbStoredAssertion, KbStoredSource } from '../store/domain.ts';

/** The changes that convert a legacy store to the memex layout, which a caller applies as two commits. */
export interface StoreConversion {
  /** Store-relative renames for the move commit; content unchanged. */
  moves: readonly FileMove[];
  /** The full text of each file that the rewrite commit creates or changes, by its path after the moves. */
  writes: Readonly<Record<string, string>>;
  /** Store-relative paths that the rewrite commit removes. */
  deletions: readonly string[];
}

/** One store-relative rename. */
export interface FileMove {
  from: string;
  to: string;
}

/** A reason that a store cannot be converted, and the store-relative file to which it applies. */
export interface ConversionRefusal {
  path: string;
  reason: string;
}

/** The conversion of a store, or every refusal that blocks it. */
export type ConversionResult = { ok: true; conversion: StoreConversion } | { ok: false; refusals: ConversionRefusal[] };

/** A legacy record that parsed, with its file's store-relative path, frontmatter, and the text after the frontmatter. */
export type InventoriedRecord =
  | { recordType: 'assertion'; path: string; record: KbStoredAssertion; tail: string }
  | { recordType: 'observation'; path: string; record: KbObservation; tail: string }
  | { recordType: 'source'; path: string; record: KbStoredSource; tail: string };

/** Mints a record id from its creation time. */
export type IdMinter = (at: Date) => string;
