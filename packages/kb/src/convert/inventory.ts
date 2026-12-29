import type { FileSource } from '@williamthorsen/memex';
import { parseDocument } from 'yaml';

import { configFileShape, type StoreVisibility } from '../config/config-schema.ts';
import { defaultKbConfig } from '../config/default-config.ts';
import { CONFIG_FILE, CONTENT_DIR } from '../layout/store-layout.ts';
import { readNoteContent } from '../note-io/read-note.ts';
import { mapLegacyAssertion, mapLegacyEvent, mapLegacySource } from '../store/map-legacy.ts';
import type { ConversionRefusal, InventoriedRecord } from './types.ts';

/** A legacy store's files, sorted into records and the other files under `content/`, with its declared config. */
export interface StoreInventory {
  /** Every store-relative path of the store. */
  files: readonly string[];
  records: InventoriedRecord[];
  /** The Markdown files under `content/` that are not records, with their text. */
  notes: NonRecordNote[];
  /** The store-relative paths under `content/` that are neither records nor Markdown notes. */
  otherFiles: string[];
  /** The text of `.kb/config.yaml`, when the store has one. */
  configText?: string;
  scope?: string;
  visibility: StoreVisibility;
}

/** A Markdown file under `content/` that is not a record: its text, split where its body begins. */
export interface NonRecordNote {
  path: string;
  /** The text before the body: the frontmatter block, or empty for a note without one. */
  head: string;
  body: string;
}

/**
 * Reads a legacy store and sorts the files under `content/` into records and other files. A record is a Markdown file
 * whose frontmatter declares `recordType`; it is refused when it does not parse as the record type that it declares.
 * A Markdown file whose frontmatter is not valid YAML is refused too, because it may be a record. `scope` and
 * `visibility` are read from `.kb/config.yaml`, and a store that does not declare `scope` is refused.
 */
export async function inventoryStore(
  files: FileSource,
): Promise<{ inventory: StoreInventory; refusals: ConversionRefusal[] }> {
  const paths = (await files.listFiles()).toSorted();
  const refusals: ConversionRefusal[] = [];
  const inventory: StoreInventory = {
    files: paths,
    records: [],
    notes: [],
    otherFiles: [],
    visibility: defaultKbConfig.visibility,
  };

  for (const path of paths) {
    if (!path.startsWith(`${CONTENT_DIR}/`)) continue;
    if (!path.endsWith('.md')) {
      inventory.otherFiles.push(path);
      continue;
    }
    const classified = classifyNote(path, await files.readFile(path));
    if ('reason' in classified) refusals.push(classified);
    else if ('record' in classified) inventory.records.push(classified);
    else inventory.notes.push(classified);
  }

  const config = await readConfig(files, paths);
  if (config.refusal !== undefined) refusals.push(config.refusal);
  if (config.text !== undefined) inventory.configText = config.text;
  if (config.scope !== undefined) inventory.scope = config.scope;
  if (config.visibility !== undefined) inventory.visibility = config.visibility;
  if (config.scope === undefined && config.refusal === undefined) {
    refusals.push({ path: CONFIG_FILE, reason: 'the store does not declare a scope, which store.yaml requires' });
  }
  return { inventory, refusals };
}

// region | Helpers

/** Classifies one Markdown file under `content/` as a record, a note that is not a record, or a refusal. */
function classifyNote(path: string, content: string): InventoriedRecord | NonRecordNote | ConversionRefusal {
  const note = readNoteContent(content);
  const head = content.slice(0, content.length - note.body.length);
  if (note.error !== undefined) {
    // A file without a frontmatter block is a note; a block that is not valid YAML may hide a record.
    return head === ''
      ? { path, head, body: note.body }
      : { path, reason: `the frontmatter does not parse: ${note.error}` };
  }
  const recordType = note.fields['recordType'];
  if (recordType === undefined) return { path, head, body: note.body };

  const mapped = mapRecord(recordType, note.fields, note.body, path);
  if (mapped === undefined) {
    return { path, reason: `recordType ${JSON.stringify(recordType)} is not assertion, event, or source` };
  }
  return mapped.ok ? mapped.record : { path, reason: `the record does not parse: ${mapped.errors.join('; ')}` };
}

/**
 * Maps a record's fields by its declared type, keeping the text after its frontmatter as `tail`, or returns
 * `undefined` for a type that a legacy store does not have.
 */
function mapRecord(
  recordType: unknown,
  fields: Record<string, unknown>,
  tail: string,
  path: string,
): { ok: true; record: InventoriedRecord } | { ok: false; errors: string[] } | undefined {
  switch (recordType) {
    case 'assertion': {
      const mapped = mapLegacyAssertion(fields, tail, path);
      return mapped.ok ? { ok: true, record: { recordType: 'assertion', path, record: mapped.record, tail } } : mapped;
    }
    case 'event': {
      const mapped = mapLegacyEvent(fields, tail, path);
      return mapped.ok
        ? { ok: true, record: { recordType: 'observation', path, record: mapped.record, tail } }
        : mapped;
    }
    case 'source': {
      const mapped = mapLegacySource(fields, tail, path);
      return mapped.ok ? { ok: true, record: { recordType: 'source', path, record: mapped.record, tail } } : mapped;
    }
    default:
      return undefined;
  }
}

/** Reads `scope` and `visibility` from `.kb/config.yaml`, or the refusal of a file that does not parse. */
async function readConfig(
  files: FileSource,
  paths: readonly string[],
): Promise<{ text?: string; scope?: string; visibility?: StoreVisibility; refusal?: ConversionRefusal }> {
  if (!paths.includes(CONFIG_FILE)) return {};
  const text = await files.readFile(CONFIG_FILE);
  const document = parseDocument(text);
  const yamlError = document.errors[0]?.message;
  if (yamlError !== undefined)
    return { text, refusal: { path: CONFIG_FILE, reason: `the file does not parse: ${yamlError}` } };
  const parsed = configFileShape.safeParse(document.toJS() ?? {});
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');
    return { text, refusal: { path: CONFIG_FILE, reason: `the file is not a valid config: ${issues}` } };
  }
  return {
    text,
    ...(parsed.data.scope !== undefined && { scope: parsed.data.scope }),
    ...(parsed.data.visibility !== undefined && { visibility: parsed.data.visibility }),
  };
}

// endregion | Helpers
