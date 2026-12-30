import { detectStoreLayout } from '../layout/detect-store-layout.ts';
import { resolveKbDir } from '../layout/store-layout.ts';
import { loadKbConfig } from './load-config.ts';
import { readStoreSettings, type StoreSettings } from './read-store-settings.ts';

/**
 * Returns the `visibility` and `scope` of the store at `storePath`, in either layout: from `store.yaml` in a memex
 * store, whatever `.kb/config.yaml` declares, and from `.kb/config.yaml`, with its defaults, in a legacy store. Throws
 * a `KbLoaderError` when the file that it reads has a structural defect; other I/O errors propagate.
 */
export async function loadStoreSettings(storePath: string): Promise<StoreSettings> {
  if ((await detectStoreLayout(storePath)) === 'memex') return readStoreSettings(storePath);

  const { scope, visibility } = await loadKbConfig({ kbRoot: { path: storePath, kbDir: resolveKbDir(storePath) } });
  return { ...(scope !== undefined && { scope }), visibility };
}
