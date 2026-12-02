import { CONTENT_DIR } from '../layout/index.ts';
import type { KbConfig } from './config-schema.ts';

// Kept apart from the zod schema, so that a consumer of the default, such as the bundled readyup kit, doesn't load zod.

/**
 * The configuration applied when `.kb/config.yaml` is absent or omits a field. The default exclude names `node_modules`
 * alone, because `createNoteScopeMatcher` already excludes dot-directories. Visibility defaults to the safer of the two
 * values, so a store that has not declared itself never widens what may link into it.
 */
export const defaultKbConfig: KbConfig = {
  targets: [`${CONTENT_DIR}/**/*.md`],
  exclude: ['**/node_modules/**'],
  visibility: 'private',
};
