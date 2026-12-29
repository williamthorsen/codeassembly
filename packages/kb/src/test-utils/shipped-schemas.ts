import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { findPackageRoot } from '@williamthorsen/toolbelt.packaging';

/**
 * Reads the package's shipped schemas, keyed by the store-relative path `schemas/<file>` that a store copies them to.
 */
export async function readShippedSchemaFiles(): Promise<Record<string, string>> {
  const directory = join(findPackageRoot(import.meta.url), 'schemas', 'v1');
  const names = (await readdir(directory)).filter((name) => name.endsWith('.schema.json'));
  const entries = await Promise.all(
    names.map(async (name) => [`schemas/${name}`, await readFile(join(directory, name), 'utf8')] as const),
  );
  return Object.fromEntries(entries);
}
