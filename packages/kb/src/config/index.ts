export {
  configFileShape,
  isAtLeastAsShareable,
  type KbConfig,
  type KbDeclaration,
  type KbDeclaredKeys,
  type KbKind,
  REPO_PATTERN,
  type StoreVisibility,
} from './config-schema.ts';
export { defaultKbConfig } from './default-config.ts';
export { isKbLoaderError, KbLoaderError } from './kb-loader-error.ts';
export { loadKbConfig } from './load-config.ts';
export { loadStoreSettings } from './load-store-settings.ts';
export { createNoteScopeMatcher, type NoteScopeMatcher } from './note-scope.ts';
export type { StoreSettings } from './read-store-settings.ts';
