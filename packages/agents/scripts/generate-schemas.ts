import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { resolveSelfVersion } from '@williamthorsen/toolbelt.packaging';

import { buildDeclarationSchema, DECLARATION_SCHEMA_FILE_NAME } from '../src/lib/declaration-json-schema.ts';

// Write the published schema into `schemas/`, stamped with this package's version.
const outputDir = path.resolve(import.meta.dirname, '..', 'schemas');
mkdirSync(outputDir, { recursive: true });
writeFileSync(
  path.join(outputDir, DECLARATION_SCHEMA_FILE_NAME),
  `${JSON.stringify(buildDeclarationSchema(resolveSelfVersion(import.meta.url)), undefined, 2)}\n`,
  'utf8',
);
