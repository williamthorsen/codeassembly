import { cp } from 'node:fs/promises';
import { join } from 'node:path';

import { commitAll, initGitRepo } from './git-repo.ts';
import { makeTempDir } from './make-temp-dir.ts';

/** The legacy store that the conversion tests convert. */
const LEGACY_FIXTURE = join(import.meta.dirname, '..', 'convert', '__tests__', 'fixtures', 'legacy');

/**
 * Copies the conversion tests' legacy store into a new git repository, at `subdirectory` when one is given, and
 * commits it as the repository's initial commit. Returns the repository's root and the store's path.
 */
export async function makeLegacyStoreRepo(subdirectory?: string): Promise<{ repo: string; store: string }> {
  const repo = await makeTempDir('kb-convert-');
  const store = subdirectory === undefined ? repo : join(repo, subdirectory);
  await cp(LEGACY_FIXTURE, store, { recursive: true });
  initGitRepo(repo);
  commitAll(repo, 'Add the legacy store');
  return { repo, store };
}
