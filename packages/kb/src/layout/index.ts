// The single owner of the store's on-disk layout. Every site that creates, resolves, or inspects a path inside a store
// derives it from here, so the layout has one definition rather than a convention re-declared at each call site.

export {
  ALIASES_FILE,
  ASSERTIONS_DIR,
  ASSERTIONS_SEGMENT,
  buildEventPath,
  CI_WORKFLOW_FILE,
  CLAUDE_MEMORY_FILE,
  CONFIG_FILE,
  CONTENT_DIR,
  EDITORCONFIG_FILE,
  EVENTS_DIR,
  GITIGNORE_FILE,
  KB_DIR,
  LEFTHOOK_FILE,
  PREFERENCES_FILE,
  PRETTIER_CONFIG_FILE,
  README_FILE,
  resolveAssertionsDir,
  resolveEventPath,
  resolveEventsDir,
  resolveKbDir,
  TAXONOMY_FILE,
} from './store-layout.ts';
