import { cp } from 'node:fs/promises';
import { join } from 'node:path';

import { addBareUpstream, commitAll, initGitRepo } from './git-repo.ts';
import { makeTempDir } from './make-temp-dir.ts';

/** The legacy store that the conversion tests convert. */
const LEGACY_FIXTURE = join(import.meta.dirname, '..', 'convert', '__tests__', 'fixtures', 'legacy');

/**
 * Copies the conversion tests' legacy store into a new git repository, at `subdirectory` when one is given, and
 * commits it as the repository's initial commit. Unless `upstream` is false, it pushes that commit to a new bare
 * repository that the current branch tracks. Returns the repository's root, the store's path, and the bare
 * repository's path, if any.
 */
export async function makeLegacyStoreRepo(
  options: { subdirectory?: string; upstream?: boolean } = {},
): Promise<{ repo: string; store: string; remote: string | undefined }> {
  const repo = await makeTempDir('kb-convert-');
  const store = options.subdirectory === undefined ? repo : join(repo, options.subdirectory);
  await cp(LEGACY_FIXTURE, store, { recursive: true });
  initGitRepo(repo);
  commitAll(repo, 'Add the legacy store');
  const remote = options.upstream === false ? undefined : await addBareUpstream(repo);
  return { repo, store, remote };
}
