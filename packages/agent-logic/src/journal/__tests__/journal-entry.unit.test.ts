import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const ENTRY = resolve(dirname(fileURLToPath(import.meta.url)), '../index.ts');

describe('the ./journal entry', () => {
  it('imports neither a component nor a stylesheet', () => {
    const { local, external } = collectImports(ENTRY);

    expect(local.filter((path) => !path.endsWith('.ts'))).toEqual([]);
    expect(external.filter((specifier) => specifier.endsWith('.css'))).toEqual([]);
    expect(new Set(external)).toEqual(new Set(['@williamthorsen/readout-journal', 'react', 'zod']));
  });
});

// region | Helpers
const IMPORT_PATTERN = /^(?:import|export)\b[^'"]*?from\s+'([^']+)'|^import\s+'([^']+)'/gmu;

/** Returns the local modules that the entry reaches through relative imports, and the packages that they import. */
function collectImports(entry: string): { local: string[]; external: string[] } {
  const local = new Set<string>();
  const external = new Set<string>();
  const pending = [entry];
  let path = pending.pop();
  while (path !== undefined) {
    if (!local.has(path)) {
      local.add(path);
      for (const match of readFileSync(path, 'utf8').matchAll(IMPORT_PATTERN)) {
        const specifier = match[1] ?? match[2] ?? '';
        if (specifier.startsWith('.')) pending.push(resolve(dirname(path), specifier));
        else external.add(specifier);
      }
    }
    path = pending.pop();
  }
  return { local: [...local], external: [...external] };
}
// endregion | Helpers
