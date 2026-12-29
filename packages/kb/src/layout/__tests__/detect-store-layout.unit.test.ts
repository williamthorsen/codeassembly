import { describe, expect, it } from 'vitest';

import { makeStore } from '../../test-utils/make-store.ts';
import { createMemoryFileSource } from '../../test-utils/memory-file-source.ts';
import { detectStoreLayout, requireLegacyLayout } from '../detect-store-layout.ts';
import { isKbLayoutError } from '../kb-layout-error.ts';
import { STORE_MANIFEST_FILE } from '../store-layout.ts';

describe(detectStoreLayout, () => {
  it('reports the legacy layout for a store root without a store manifest', async () => {
    const store = await makeStore({});

    expect(await detectStoreLayout(store)).toBe('legacy');
  });

  it('reports the memex layout for a store root that contains a store manifest', async () => {
    const store = await makeStore({ [STORE_MANIFEST_FILE]: 'spec-version: 1\n' });

    expect(await detectStoreLayout(store)).toBe('memex');
  });

  it('reads the listing of a file source in place of the filesystem', async () => {
    const memex = createMemoryFileSource('/store', { [STORE_MANIFEST_FILE]: 'spec-version: 1\n' });
    const legacy = createMemoryFileSource('/store', { '.kb/config.yaml': '' });

    expect(await detectStoreLayout('/store', memex)).toBe('memex');
    expect(await detectStoreLayout('/store', legacy)).toBe('legacy');
  });
});

describe(requireLegacyLayout, () => {
  it('returns for a store in the legacy layout', async () => {
    const store = await makeStore({});

    await expect(requireLegacyLayout(store, 'writeNote')).resolves.toBeUndefined();
  });

  it('throws a layout error naming the store, the layout, and the operation for a store in the memex layout', async () => {
    const store = await makeStore({ [STORE_MANIFEST_FILE]: 'spec-version: 1\n' });

    const refusal = requireLegacyLayout(store, 'writeNote');

    await expect(refusal).rejects.toSatisfy(isKbLayoutError);
    await expect(refusal).rejects.toMatchObject({ layout: 'memex', storePath: store });
    await expect(refusal).rejects.toThrow(/writeNote/);
  });

  it('appends a remedy to the message', async () => {
    const store = await makeStore({ [STORE_MANIFEST_FILE]: 'spec-version: 1\n' });

    await expect(requireLegacyLayout(store, 'writeNote', 'use another writer')).rejects.toThrow(
      /writeNote does not support yet; use another writer$/,
    );
  });
});
