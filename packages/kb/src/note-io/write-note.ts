import { dirname } from 'node:path';

import { findKbRoot } from '../discovery/find-kb-root.ts';
import { writeAtomic } from '../filesystem/write-atomic.ts';
import { requireLegacyLayout } from '../layout/detect-store-layout.ts';
import { requireStoreWritable } from '../store/guard-store-write.ts';
import { renderFrontmatterFields } from './yaml-fields.ts';

const FENCE = '---';

/**
 * Renders a field map and body to note content: the opening fence, the frontmatter, the closing fence, one blank line,
 * then the body. A single leading newline on the body is dropped so that the blank line is not doubled, keeping the
 * output stable across read/write cycles. A note whose body is then empty ends at the closing fence, without the blank
 * line, which Prettier would otherwise remove.
 */
export function renderNote(fields: Record<string, unknown>, body: string): string {
  const frontmatter = renderFrontmatterFields(fields);
  const normalizedBody = body.startsWith('\n') ? body.slice(1) : body;
  const head = `${FENCE}\n${frontmatter}\n${FENCE}\n`;
  return normalizedBody === '' ? head : `${head}\n${normalizedBody}`;
}

const MEMEX_REMEDY =
  'write its records with createObservation, updateObservation, createAssertion, updateAssertion, or ' +
  'supersedeAssertion from @williamthorsen/kb/store';

/**
 * Atomically writes a note to `path`. See {@link writeAtomic} for the guarantee and its failure behavior. Throws a
 * `KbWriteGuardError` when `path` is inside a store that refuses this release's writes, and a `KbLayoutError` when it
 * is inside a store in the memex layout, whose records the record writers of `./store` write.
 */
export async function writeNote(path: string, fields: Record<string, unknown>, body: string): Promise<void> {
  const root = await findKbRoot({ startDir: dirname(path) });
  if (root !== null) {
    await requireStoreWritable({ root: root.path });
    await requireLegacyLayout(root.path, 'writeNote', MEMEX_REMEDY);
  }
  await writeAtomic(path, renderNote(fields, body));
}
