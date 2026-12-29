import { describe, expect, it } from 'vitest';

import { MEMEX_ASSERTIONS_DIR } from '../../layout/index.ts';
import { deriveDomains, resolveDomain } from '../domain-paths.ts';

describe(resolveDomain, () => {
  it('takes the domain relative to the assertions root that it is given', () => {
    expect(resolveDomain('records/assertions/a/b/note--01M8Z0000000000000000000AB.md', MEMEX_ASSERTIONS_DIR)).toBe(
      'a/b',
    );
    expect(resolveDomain('content/assertions/a/b/Note.md', MEMEX_ASSERTIONS_DIR)).toBeUndefined();
    expect(resolveDomain('content/assertions/a/b/Note.md')).toBe('a/b');
  });
});

describe(deriveDomains, () => {
  it('derives each domain and its ancestors under the assertions root that it is given', () => {
    const paths = ['records/assertions/a/b/x.md', 'records/assertions/c/y.md', 'records/observations/z.md'];

    expect(deriveDomains(paths, MEMEX_ASSERTIONS_DIR)).toStrictEqual(['a', 'a/b', 'c']);
  });
});
