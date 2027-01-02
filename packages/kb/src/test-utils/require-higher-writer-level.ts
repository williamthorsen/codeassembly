import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { CONFIG_FILE } from '../layout/index.ts';
import { WRITER_LEVEL } from '../store/writer-level.ts';
import { isEnoent } from '../type-guards.ts';

/** Declares in the store's `.kb/config.yaml` a `min-writer-level` one above this release's, creating the file. */
export async function requireHigherWriterLevel(root: string): Promise<void> {
  const path = join(root, CONFIG_FILE);
  let text = '';
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    if (!isEnoent(error)) throw error;
  }
  const separator = text === '' || text.endsWith('\n') ? '' : '\n';
  await writeFile(path, `${text}${separator}min-writer-level: ${WRITER_LEVEL + 1}\n`, 'utf8');
}
