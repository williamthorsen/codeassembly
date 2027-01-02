import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { pathExists } from '../../filesystem/exists.ts';
import { renderWriterOutputs } from '../../test-utils/render-writer-outputs.ts';
import { WRITER_LEVEL } from '../writer-level.ts';

const LEVEL_DIR = join(import.meta.dirname, 'fixtures', 'writer-level', String(WRITER_LEVEL));

describe('WRITER_LEVEL', () => {
  it('has a fixture directory', async () => {
    expect(
      await pathExists(LEVEL_DIR),
      `a raised WRITER_LEVEL needs its fixture directory, ${LEVEL_DIR}, holding what each writer writes at that level`,
    ).toBe(true);
  });

  it('fixes what every record writer writes', async () => {
    const outputs = await renderWriterOutputs();

    for (const [name, output] of Object.entries(outputs)) {
      const path = join(LEVEL_DIR, name);
      const fixture = (await pathExists(path)) ? await readFile(path, 'utf8') : undefined;

      expect(
        output,
        `${name} differs from its fixture at writer level ${WRITER_LEVEL}: a change to what a writer writes raises ` +
          'WRITER_LEVEL and adds a fixture directory for the new level (see writer-level.ts)',
      ).toBe(fixture);
    }
  });
});
