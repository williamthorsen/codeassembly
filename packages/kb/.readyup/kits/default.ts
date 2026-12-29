import { defineRdyKit } from 'readyup';
import { readFile } from 'readyup/check-utils';

import { STORE_MANIFEST_FILE } from '../../src/layout/index.ts';
import { CANONICAL_FILES, type CanonicalFile } from '../../src/scaffold/canonical-set.ts';
import { judgeCanonicalFile } from '../lib/canonical-file-check.ts';

const MANAGED_FIX =
  "Run `kb scaffold` to write an absent file. To replace a stale one, first move any hook of the store's own into " +
  '`lefthook-local.yml`, any CI job into a workflow file of its own, and any ignore rule into `.git/info/exclude` or a ' +
  "subdirectory's `.gitignore`, then run `kb scaffold --force`";

const SEEDED_FIX = 'Run `kb scaffold` to write the seed, then edit it for the store';

/**
 * Repository-setup checks published by `@williamthorsen/kb` to every knowledge base: each file of the canonical set
 * that `kb create` and `kb scaffold` write, present, and current where kb owns its content. A file of one layout's set
 * is skipped in a store of the other layout.
 */
export default defineRdyKit({
  description: 'Knowledge-base repository setup',
  checklists: [
    {
      name: 'repository',
      checks: CANONICAL_FILES.map((file) => ({
        name: nameCheck(file),
        check: () => {
          const verdict = judgeCanonicalFile(file, readFile(file.path));
          return verdict.ok ? true : { ok: false, detail: verdict.detail };
        },
        skip: () => {
          if (file.layout === undefined) return false;
          const layout = readFile(STORE_MANIFEST_FILE) === undefined ? 'legacy' : 'memex';
          return file.layout === layout ? false : `belongs to the ${file.layout} layout`;
        },
        fix: file.ownership === 'managed' ? MANAGED_FIX : SEEDED_FIX,
      })),
    },
  ],
});

// region | Helpers

/** Names the check of a canonical file, adding the layout of a file that belongs to one layout. */
function nameCheck(file: CanonicalFile): string {
  const claim = file.ownership === 'managed' ? `${file.path} matches the kb seed` : `${file.path} is present`;
  return file.layout === undefined ? claim : `${claim} for the ${file.layout} layout`;
}

// endregion | Helpers
