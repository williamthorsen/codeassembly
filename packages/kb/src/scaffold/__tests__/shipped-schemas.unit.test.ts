import { readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vitest';

import { renderShippedSchemasModule, SHIPPED_SCHEMAS_MODULE_PATH } from '../../../scripts/write-shipped-schemas.ts';
import { readShippedSchemaFiles } from '../../test-utils/shipped-schemas.ts';
import { SHIPPED_SCHEMAS } from '../shipped-schemas.ts';

describe('SHIPPED_SCHEMAS', () => {
  it('contains every schema in schemas/v1/, byte for byte', async () => {
    expect(SHIPPED_SCHEMAS, 'The shipped schemas are stale. Run `node scripts/write-shipped-schemas.ts`.').toEqual(
      await readShippedSchemaFiles(),
    );
  });

  it('is the module that the generator renders', async () => {
    expect(await readFile(SHIPPED_SCHEMAS_MODULE_PATH, 'utf8')).toBe(await renderShippedSchemasModule());
  });
});
