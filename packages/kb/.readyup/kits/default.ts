import { defineRdyKit } from 'readyup';
import { readFile } from 'readyup/check-utils';

import { CANONICAL_FILES } from '../../src/scaffold/canonical-set.ts';
import { judgeCanonicalFile } from '../lib/canonical-file-check.ts';

const MANAGED_FIX =
  "Run `kb scaffold` to write an absent file. To replace a stale one, first move any hook of the store's own into " +
  '`lefthook-local.yml`, any CI job into a workflow file of its own, and any ignore rule into `.git/info/exclude` or a ' +
  "subdirectory's `.gitignore`, then run `kb scaffold --force`";

const SEEDED_FIX = 'Run `kb scaffold` to write the seed, then edit it for the store';

/**
 * Repository-setup checks published by `@williamthorsen/kb` to every knowledge base: each file of the canonical set
 * that `kb create` and `kb scaffold` write, present, and current where kb owns its content.
 */
export default defineRdyKit({
  description: 'Knowledge-base repository setup',
  checklists: [
    {
      name: 'repository',
      checks: CANONICAL_FILES.map((file) => ({
        name: file.ownership === 'managed' ? `${file.path} matches the kb seed` : `${file.path} is present`,
        check: () => {
          const verdict = judgeCanonicalFile(file, readFile(file.path));
          return verdict.ok ? true : { ok: false, detail: verdict.detail };
        },
        fix: file.ownership === 'managed' ? MANAGED_FIX : SEEDED_FIX,
      })),
    },
  ],
});
