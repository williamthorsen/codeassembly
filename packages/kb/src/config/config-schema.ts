import { z } from 'zod';

import { CONTENT_DIR } from '../layout/index.ts';

/** Matches a GitHub repository written as `owner/name`, the form that `gh --repo` takes. */
export const REPO_PATTERN = /^[\w.-]+\/[\w.-]+$/;

/**
 * The on-disk `.kb/config.yaml` shape. Every field is optional so that a file may override only the key that it cares
 * about; an absent field falls back to {@link defaultKbConfig}.
 */
export const configFileShape = z.object({
  targets: z.array(z.string()).optional(),
  exclude: z.array(z.string()).optional(),
  visibility: z.enum(['private', 'shared']).optional(),
  scope: z.string().trim().min(1, 'scope must not be empty').optional(),
  kind: z.enum(['domain', 'project']).optional(),
  repo: z.string().regex(REPO_PATTERN, 'repo must be a GitHub repository in the form owner/name').optional(),
});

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

/**
 * Whether a link from a store of `source` visibility may resolve into one of `target` visibility. A link never
 * increases disclosure: It may point at a store as shareable as its own or more so, never at a less shareable one.
 */
export function isAtLeastAsShareable(input: { source: StoreVisibility; target: StoreVisibility }): boolean {
  return VISIBILITY_RANK[input.target] >= VISIBILITY_RANK[input.source];
}

/** The effective check configuration, in which a default fills every field that `.kb/config.yaml` omits. */
export interface KbConfig {
  /** Glob patterns (slash-separated, kbRoot-relative) selecting which notes `check` enumerates. */
  targets: readonly string[];
  /** Glob patterns excluded from enumeration even when a target matches. */
  exclude: readonly string[];
  /** Whether the store's notes are written to be publishable, which decides what may link into it. */
  visibility: StoreVisibility;
  /** One sentence stating what belongs in the store; absent until the store declares it. */
  scope?: string;
  /** Whether the store serves one repository (`project`) or a subject area (`domain`). */
  kind?: KbKind;
  /** The repository that a `project` store serves, as `owner/name`. */
  repo?: string;
}

/** A complete declaration of what a store is for, as `kb create` writes it into `.kb/config.yaml`. */
export type KbDeclaration = { scope: string } & ({ kind: 'project'; repo: string } | { kind: 'domain' });

/** The keys of `.kb/config.yaml` that declare what a store is for, each present only when declared. */
export type KbDeclaredKeys = Pick<KbConfig, 'kind' | 'repo' | 'scope'>;

/** Whether a store serves one repository or a subject area. */
export type KbKind = NonNullable<z.infer<typeof configFileShape>['kind']>;

/**
 * What a store's notes may disclose: In a `shared` store every note is written to be publishable, whether or not the
 * store has a remote yet; in a `private` store a note may contain detail that must never leave the author.
 */
export type StoreVisibility = NonNullable<z.infer<typeof configFileShape>['visibility']>;

// region | Helpers

/** Orders the visibility values so that a link's direction is a numeric comparison. */
const VISIBILITY_RANK: Record<StoreVisibility, number> = {
  private: 0,
  shared: 1,
};

// endregion | Helpers
