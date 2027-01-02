import { rm } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { CONFIG_FILE } from '../../layout/index.ts';
import { makeStore } from '../../test-utils/make-store.ts';
import { guardStoreWrite, requireStoreWritable } from '../guard-store-write.ts';
import { isKbWriteGuardError } from '../kb-write-guard-error.ts';
import { WRITER_LEVEL } from '../writer-level.ts';

describe(guardStoreWrite, () => {
  it('accepts a store whose config does not declare a level', async () => {
    const root = await makeStore({});

    expect(await guardStoreWrite({ root })).toStrictEqual({ ok: true });
  });

  it('accepts a store without .kb/config.yaml', async () => {
    const root = await makeStore({});
    await rm(join(root, CONFIG_FILE));

    expect(await guardStoreWrite({ root })).toStrictEqual({ ok: true });
  });

  it('accepts a store that requires this release level or a lower one', async () => {
    const root = await makeStore({ [CONFIG_FILE]: `min-writer-level: ${WRITER_LEVEL}\n` });

    expect(await guardStoreWrite({ root })).toStrictEqual({ ok: true });
  });

  it('refuses a store that requires a higher level, naming both levels', async () => {
    const required = WRITER_LEVEL + 1;
    const root = await makeStore({ [CONFIG_FILE]: `min-writer-level: ${required}\n` });

    const guard = await guardStoreWrite({ root });

    expect(guard).toMatchObject({ ok: false, reason: 'outdated' });
    expect(guard.ok ? '' : guard.message).toContain(`requires writer level ${required}`);
    expect(guard.ok ? '' : guard.message).toContain(`at level ${WRITER_LEVEL}`);
  });

  it.each(['0', '1.5', 'two'])('refuses a min-writer-level of %s', async (value) => {
    const root = await makeStore({ [CONFIG_FILE]: `min-writer-level: ${value}\n` });

    expect(await guardStoreWrite({ root })).toMatchObject({ ok: false, reason: 'outdated' });
  });

  it('refuses a config that is not valid YAML', async () => {
    const root = await makeStore({ [CONFIG_FILE]: 'min-writer-level: [\n' });

    expect(await guardStoreWrite({ root })).toMatchObject({ ok: false, reason: 'outdated' });
  });

  it('ignores a defect in a key that it does not read', async () => {
    const root = await makeStore({ [CONFIG_FILE]: 'visibility: everyone\n' });

    expect(await guardStoreWrite({ root })).toStrictEqual({ ok: true });
  });
});

describe(requireStoreWritable, () => {
  it('throws a KbWriteGuardError for a store that refuses the write', async () => {
    const root = await makeStore({ [CONFIG_FILE]: `min-writer-level: ${WRITER_LEVEL + 1}\n` });

    await expect(requireStoreWritable({ root })).rejects.toSatisfy(isKbWriteGuardError);
    await expect(requireStoreWritable({ root })).rejects.toMatchObject({ reason: 'outdated', storePath: root });
  });

  it('resolves for a store that accepts the write', async () => {
    const root = await makeStore({});

    await expect(requireStoreWritable({ root })).resolves.toBeUndefined();
  });
});
