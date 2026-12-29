import { posix } from 'node:path';

import { deriveSlug } from '@williamthorsen/memex';

import { CONTENT_DIR, MEMEX_OBSERVATIONS_FOLDER, RECORDS_DIR } from '../layout/store-layout.ts';
import type { StoreInventory } from './inventory.ts';
import type { ConversionRefusal, FileMove, IdMinter, InventoriedRecord } from './types.ts';

/** A record's identity in the memex layout. */
export interface AssignedRecord {
  record: InventoriedRecord;
  id: string;
  /** The filename stem, `<slug>--<ulid>` or the bare id, which a reference names. */
  stem: string;
  /** The store-relative path after the moves. */
  newPath: string;
  /** The text that labels a link to the record: its title, or its legacy basename when it does not have one. */
  title: string;
}

/** The new path of every file under `content/`, and the identity of every record. */
export interface PathAssignment {
  moves: FileMove[];
  /** Each record's identity, by its legacy path. */
  records: ReadonlyMap<string, AssignedRecord>;
  /** Each file's store-relative path after the moves, by its legacy path. */
  newPaths: ReadonlyMap<string, string>;
}

/**
 * Gives each assertion and source an id minted from its creation time and each record its memex filename, and moves
 * every file under `content/` to the same path under `records/`, with `events/` renamed to `observations/`. An
 * observation keeps its id. A record whose title does not yield a slug, and a move onto a file that the store already
 * contains, are refused.
 */
export function assignPaths(
  inventory: StoreInventory,
  mint: IdMinter,
): { assignment: PathAssignment; refusals: ConversionRefusal[] } {
  const refusals: ConversionRefusal[] = [];
  const records = new Map<string, AssignedRecord>();
  const newPaths = new Map<string, string>();

  for (const record of inventory.records) {
    const identity = assignIdentity(record, mint);
    if ('reason' in identity) {
      refusals.push(identity);
      continue;
    }
    const newPath = posix.join(posix.dirname(mapContentPath(record.path)), `${identity.stem}.md`);
    records.set(record.path, { record, ...identity, newPath });
    newPaths.set(record.path, newPath);
  }
  for (const path of [...inventory.notes.map((note) => note.path), ...inventory.otherFiles]) {
    newPaths.set(path, mapContentPath(path));
  }

  const existing = new Set(inventory.files);
  const moves: FileMove[] = [];
  for (const [from, to] of newPaths) {
    if (existing.has(to)) refusals.push({ path: from, reason: `the store already contains ${to}` });
    else moves.push({ from, to });
  }
  return { assignment: { moves, records, newPaths }, refusals };
}

/** Returns the path under `records/` of a path under `content/`, with `events/` renamed to `observations/`. */
export function mapContentPath(path: string): string {
  const relative = path.slice(CONTENT_DIR.length + 1);
  const renamed = relative.startsWith(`${LEGACY_EVENTS_FOLDER}/`)
    ? `${MEMEX_OBSERVATIONS_FOLDER}${relative.slice(LEGACY_EVENTS_FOLDER.length)}`
    : relative;
  return `${RECORDS_DIR}/${renamed}`;
}

// region | Helpers

/** The folder under `content/` that contains a legacy store's events. */
const LEGACY_EVENTS_FOLDER = 'events';

/** Returns a record's id, stem, and label, or the refusal of a title that does not yield a slug. */
function assignIdentity(
  inventoried: InventoriedRecord,
  mint: IdMinter,
): Omit<AssignedRecord, 'record' | 'newPath'> | ConversionRefusal {
  if (inventoried.recordType === 'observation') {
    const { id, title } = inventoried.record;
    return { id, stem: id, title };
  }
  const legacyBasename = posix.basename(inventoried.path, '.md');
  const { title, createdAt } =
    inventoried.recordType === 'assertion'
      ? { title: inventoried.record.title, createdAt: inventoried.record.createdAt }
      : { title: inventoried.record.title ?? legacyBasename, createdAt: inventoried.record.date };
  const slug = deriveSlug(title);
  if (slug === '')
    return { path: inventoried.path, reason: `the title ${JSON.stringify(title)} does not yield a slug` };
  const id = mint(new Date(createdAt));
  return { id, stem: `${slug}--${id}`, title };
}

// endregion | Helpers
