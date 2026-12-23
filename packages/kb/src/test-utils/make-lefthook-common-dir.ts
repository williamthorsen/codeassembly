import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { makeTempDir } from './make-temp-dir.ts';

/**
 * Creates a stand-in for a repository's git common dir. With `installed`, it contains the checksum file that
 * `lefthook install` writes, which marks lefthook's hooks as installed.
 */
export async function makeLefthookCommonDir(input: { installed: boolean }): Promise<string> {
  const commonDir = await makeTempDir('kb-lefthook-common-');
  if (input.installed) {
    await mkdir(join(commonDir, 'info'));
    await writeFile(join(commonDir, 'info', 'lefthook.checksum'), '');
  }
  return commonDir;
}
