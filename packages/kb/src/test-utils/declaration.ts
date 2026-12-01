import type { KbDeclaration } from '../config/config-schema.ts';

/** A complete declaration for a store that a test creates. */
export const TEST_DECLARATION: KbDeclaration = { scope: 'Notes for a test store.', kind: 'domain' };

/** The `kb create` flags that pass {@link TEST_DECLARATION}. */
export const TEST_DECLARATION_ARGS: readonly string[] = ['--scope', TEST_DECLARATION.scope, '--kind', 'domain'];
