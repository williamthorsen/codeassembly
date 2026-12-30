import { rm } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { CONFIG_FILE } from '../../layout/store-layout.ts';
import { makeMemexStore, makeStore } from '../../test-utils/make-store.ts';
import { isKbLoaderError } from '../kb-loader-error.ts';
import { loadStoreSettings } from '../load-store-settings.ts';

describe(loadStoreSettings, () => {
  it('reads the scope and the visibility of .kb/config.yaml in a legacy store', async () => {
    const store = await makeStore({ [CONFIG_FILE]: 'scope: Team notes.\nvisibility: shared\n' });

    expect(await loadStoreSettings(store)).toEqual({ scope: 'Team notes.', visibility: 'shared' });
  });

  it('returns the defaults for a legacy store without .kb/config.yaml', async () => {
    const store = await makeStore({});
    await rm(join(store, CONFIG_FILE));

    expect(await loadStoreSettings(store)).toEqual({ visibility: 'private' });
  });

  it('reads store.yaml in a memex store, mapping public to shared', async () => {
    const store = await makeMemexStore({ 'store.yaml': 'spec-version: 1\nscope: Team notes.\nvisibility: public\n' });

    expect(await loadStoreSettings(store)).toEqual({ scope: 'Team notes.', visibility: 'shared' });
  });

  it('ignores the visibility and scope of .kb/config.yaml in a memex store', async () => {
    const store = await makeMemexStore({
      [CONFIG_FILE]: 'scope: Stale scope.\nvisibility: private\n',
      'store.yaml': 'spec-version: 1\nscope: Team notes.\nvisibility: shared\n',
    });

    expect(await loadStoreSettings(store)).toEqual({ scope: 'Team notes.', visibility: 'shared' });
  });

  it('throws a KbLoaderError for a malformed file in either layout', async () => {
    const legacy = await makeStore({ [CONFIG_FILE]: 'visibility: [\n' });
    const memex = await makeMemexStore({ 'store.yaml': '- one\n- two\n' });

    await expect(loadStoreSettings(legacy)).rejects.toSatisfy(isKbLoaderError);
    await expect(loadStoreSettings(memex)).rejects.toSatisfy(isKbLoaderError);
  });
});
