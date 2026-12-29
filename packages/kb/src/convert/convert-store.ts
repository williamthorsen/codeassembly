import { type FileSource, mintId, openStores } from '@williamthorsen/memex';
import { describeError } from '@williamthorsen/toolbelt.errors';

import { STORE_MANIFEST_FILE } from '../layout/store-layout.ts';
import { assignPaths } from './assign-paths.ts';
import { convertRecords } from './convert-records.ts';
import { inventoryStore } from './inventory.ts';
import { buildLinkContext, rewriteSidecarBody } from './rewrite-links.ts';
import { buildStoreFiles } from './store-files.ts';
import type { ConversionRefusal, ConversionResult, IdMinter, StoreConversion } from './types.ts';

/**
 * Computes the conversion of the legacy store that `files` holds to the memex layout, without writing anything: the
 * moves of every file under `content/` to `records/`, then the writes and deletions that rewrite the moved records
 * and the store's own files. It returns every refusal that blocks the conversion, from every stage at once. A
 * conversion that the stages accept is applied in memory and validated through memex, and each error that memex
 * reports becomes a refusal, so a returned conversion always yields a valid store.
 */
export async function convertStore(input: {
  files: FileSource;
  id: string;
  title: string;
  mintId?: IdMinter;
}): Promise<ConversionResult> {
  const { files } = input;
  const { inventory, refusals } = await inventoryStore(files);
  const assigned = assignPaths(inventory, input.mintId ?? ((at) => mintId(at)));
  refusals.push(...assigned.refusals);
  const { assignment } = assigned;
  const context = buildLinkContext(inventory, assignment);

  const writes = new Map<string, string>();
  for (const note of inventory.notes) {
    const body = rewriteSidecarBody(note.body, note.path, context);
    const newPath = assignment.newPaths.get(note.path);
    if (body !== note.body && newPath !== undefined) writes.set(newPath, `${note.head}${body}`);
  }
  const records = convertRecords(context);
  refusals.push(...records.refusals);
  for (const [path, text] of records.texts) writes.set(path, text);
  const storeFiles = await buildStoreFiles({ files, inventory, assignment, id: input.id, title: input.title });
  for (const [path, text] of storeFiles.writes) writes.set(path, text);

  if (refusals.length > 0) return { ok: false, refusals };
  const conversion: StoreConversion = {
    moves: assignment.moves,
    writes: Object.fromEntries([...writes].toSorted(([a], [b]) => (a < b ? -1 : 1))),
    deletions: storeFiles.deletions,
  };
  const findings = await validateConversion(files, conversion);
  return findings.length > 0 ? { ok: false, refusals: findings } : { ok: true, conversion };
}

// region | Helpers

/** Returns a read-only file source over the store as it reads once `conversion` is applied. */
function createConvertedFileSource(files: FileSource, conversion: StoreConversion): FileSource {
  const sourceOf = new Map(conversion.moves.map((move) => [move.to, move.from]));
  const removed = new Set([...conversion.moves.map((move) => move.from), ...conversion.deletions]);
  const encoder = new TextEncoder();
  return {
    root: files.root,
    listFiles: async () => {
      const kept = (await files.listFiles()).filter((path) => !removed.has(path));
      return [...new Set([...kept, ...sourceOf.keys(), ...Object.keys(conversion.writes)])].toSorted();
    },
    readFile: async (path) => conversion.writes[path] ?? files.readFile(sourceOf.get(path) ?? path),
    readBytes: async (path) => {
      const written = conversion.writes[path];
      return written === undefined ? files.readBytes(sourceOf.get(path) ?? path) : encoder.encode(written);
    },
  };
}

/** Validates the converted store through memex and returns each error that it reports as a refusal. */
async function validateConversion(files: FileSource, conversion: StoreConversion): Promise<ConversionRefusal[]> {
  let stores;
  try {
    stores = await openStores([createConvertedFileSource(files, conversion)]);
  } catch (error) {
    return [{ path: STORE_MANIFEST_FILE, reason: `memex cannot open the converted store: ${describeError(error)}` }];
  }
  const findings = await stores.validate();
  return findings
    .filter((finding) => finding.severity === 'error')
    .map((finding) => ({ path: finding.path, reason: `${finding.code}: ${finding.message}` }));
}

// endregion | Helpers
