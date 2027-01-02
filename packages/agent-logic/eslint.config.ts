import { createConfig, patterns } from '@williamthorsen/eslint-config-typescript';
import { defineConfig } from 'eslint/config';

import baseConfig from '../../eslint.config.ts';

const config = defineConfig([
  ...baseConfig,
  {
    // Limit the React config to TypeScript: It does not set `files`, and its type-aware rules abort on JSON and YAML.
    files: patterns.typeScriptFiles,
    extends: [await createConfig.react()],
  },
  {
    files: patterns.testFiles,
    extends: [await createConfig.reactTestingLibrary()],
  },
  {
    // The corpus's `render*` functions return Markdown, not a rendered component.
    files: ['src/corpus/__tests__/**'],
    rules: { 'testing-library/render-result-naming-convention': 'off' },
  },
]);

export default config;
