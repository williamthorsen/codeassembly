import { describe, expect, it } from 'vitest';

import { makeMemexStore } from '../../test-utils/make-store.ts';
import { isKbLoaderError } from '../kb-loader-error.ts';
import { mapMemexVisibility, readStoreSettings } from '../read-store-settings.ts';

describe(readStoreSettings, () => {
  it('reads the scope and the visibility of store.yaml', async () => {
    const store = await makeMemexStore({ 'store.yaml': 'spec-version: 1\nscope: Team notes.\nvisibility: shared\n' });

    expect(await readStoreSettings(store)).toEqual({ scope: 'Team notes.', visibility: 'shared' });
  });

  it('maps a public store to shared', async () => {
    const store = await makeMemexStore({ 'store.yaml': 'spec-version: 1\nvisibility: public\n' });

    expect(await readStoreSettings(store)).toEqual({ visibility: 'shared' });
  });

  it('reads an empty scope as absent, and an absent or unknown visibility as private', async () => {
    const absent = await makeMemexStore({ 'store.yaml': "spec-version: 1\nscope: ''\n" });
    const unknown = await makeMemexStore({ 'store.yaml': 'spec-version: 1\nvisibility: everyone\n' });

    expect(await readStoreSettings(absent)).toEqual({ visibility: 'private' });
    expect(await readStoreSettings(unknown)).toEqual({ visibility: 'private' });
  });

  it('throws a KbLoaderError for a store.yaml that is not a mapping', async () => {
    const store = await makeMemexStore({ 'store.yaml': '- one\n- two\n' });

    await expect(readStoreSettings(store)).rejects.toSatisfy(isKbLoaderError);
  });
});

describe(mapMemexVisibility, () => {
  it('keeps private and maps shared and public to shared', () => {
    expect([mapMemexVisibility('private'), mapMemexVisibility('shared'), mapMemexVisibility('public')]).toEqual([
      'private',
      'shared',
      'shared',
    ]);
  });
});
