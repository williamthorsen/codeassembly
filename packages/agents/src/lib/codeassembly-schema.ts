import path from 'node:path';

import { chainError } from '@williamthorsen/toolbelt.errors/candidate';
import { parse as parseYaml } from 'yaml';
import { z } from 'zod';

import { isGuidanceHookName } from './guidance-hooks.ts';
import { ALL_HARNESS_IDS, HARNESSES } from './harness.ts';

/** A declaration entry: a bare slug string or a `{ name }` object with tolerated unknown keys, normalized to `{ name }`. */
export const EntrySchema = z
  .union([z.string(), z.object({ name: z.string() }).loose()])
  .transform((entry) => (typeof entry === 'string' ? { name: entry } : entry));

/**
 * A `harnesses` entry: an ordinary declaration entry whose name must be a known harness. Validating here rather than
 * where the block is resolved puts the file and the offending entry's path into the error, since only the parser
 * knows both. The ids constrain the input, so a JSON Schema derived from it lists them.
 */
const HarnessEntrySchema = z
  .union([z.enum(ALL_HARNESS_IDS), z.object({ name: z.enum(ALL_HARNESS_IDS) }).loose()], {
    error: () => `expected a harness id (${ALL_HARNESS_IDS.join(', ')}) or a { name } entry naming one`,
  })
  .transform((entry) => (typeof entry === 'string' ? { name: entry } : entry));

/**
 * A declared content source: a directory structured like the `codeassembly-guidance` package's `content/`, named either
 * by a `path` or by the installed `package` that contains it. A path source requires `name`; a package source's `name`
 * is optional and defaults to the package name when the declaration is resolved. Unknown keys pass through
 * (`.loose()`) so that a later version can add per-source config without a breaking change, mirroring `EntrySchema`.
 */
export const SourceSchema = z
  .object({
    name: z.string().min(1).optional(),
    path: z.string().min(1).optional(),
    package: z.string().min(1).optional(),
  })
  .loose()
  /* eslint-disable @typescript-eslint/no-unsafe-never -- `z.NEVER` is Zod's return after `addIssue`: The issue fails
     the parse, so the value never reaches a caller. */
  .transform((entry, context): DeclarationSource => {
    const { name, path, package: packageName, ...rest } = entry;
    if (path !== undefined && packageName !== undefined) {
      context.addIssue({ code: 'custom', message: 'a source declares either `path` or `package`, not both' });
      return z.NEVER;
    }
    if (packageName !== undefined) {
      return name === undefined ? { ...rest, package: packageName } : { ...rest, name, package: packageName };
    }
    if (path === undefined) {
      context.addIssue({ code: 'custom', message: 'a source declares a `path` (with a `name`) or a `package`' });
      return z.NEVER;
    }
    if (name === undefined) {
      context.addIssue({ code: 'custom', message: 'a source that declares a `path` also declares its `name`' });
      return z.NEVER;
    }
    return { ...rest, name, path };
  });
/* eslint-enable @typescript-eslint/no-unsafe-never */

/**
 * A declared reference: a path inside an installed dependency that `sync` points the agent at, with the pointer's text
 * authored by the consumer. `resolve-from` names the directory from which the package is resolved, relative to the
 * directory that contains the declaring file's `.agents/`. Unknown keys pass through, as on `SourceSchema`.
 */
export const ReferenceSchema = z
  .object({
    name: z.string().regex(/^[a-z0-9-]+$/, 'reference name must be lowercase kebab-case'),
    package: z.string().min(1),
    path: z.string().min(1),
    summary: z.string().min(1),
    'resolve-from': z.string().min(1).optional(),
  })
  .loose();

/**
 * A tracked-guidance target: a Markdown file in the repository, relative to the directory that contains `.agents/`,
 * and the rulebooks that `sync` renders into it, in order.
 */
export const TrackedGuidanceSchema = z
  .object({
    path: z
      .string()
      .min(1)
      .superRefine((target, context) => {
        const problem = describeTrackedPathProblem(target);
        if (problem !== undefined) {
          context.addIssue({ code: 'custom', message: problem });
        }
      }),
    rulebooks: z.array(z.string().min(1)).min(1),
  })
  .strict();

/**
 * Schema for a single grouped `codeassembly.yaml` declaration. The top level is closed (an unrecognized key triggers
 * an error); entries are open (unknown keys pass through). Each block resolves to `{ use, drop }` lists; an absent or
 * null block is omitted. `packages` and `harnesses` reuse that same block shape, so `use`, `drop`, and `root` apply
 * to a package name and a harness id exactly as they do to an artifact slug.
 *
 * `home-writer` is a scalar setting about the run. It takes effect only in the home domain, where the guard on
 * `install` and `sync --global` reads it, and a project-domain file declaring it is rejected by name.
 *
 * `harnesses` governs where a run deploys rather than which artifacts it deploys, and it is the one key that resolves
 * across the home and project domains rather than within one of them.
 *
 * `guidance-hooks` is the one map-valued key: Each hook name owns a `{ use, drop }` block of its own, so a tier binds
 * to one hook without disturbing another.
 *
 * `tracked-guidance` names files that git tracks, so only the committed project file may declare it: The home domain
 * is rejected here, and the `.local` tier by `resolveDeclaration`, which knows which file is which.
 */
export const CodeAssemblySchema = z
  .object({
    root: z
      .boolean()
      .default(false)
      .meta({ description: 'Ignore every broader-scope declaration, sources included, and start from this file.' }),
    'home-writer': z.string().optional().meta({
      description:
        "Names the machine's designated home-domain writer. Read only from ~/.agents/codeassembly.yaml or its .local override.",
    }),
    harnesses: optionalHarnessDeclaration().meta({
      description: 'The harnesses that a run deploys to, by id. Omitted, a run targets every installed harness.',
    }),
    sources: optionalSourceList().meta({
      description:
        'The content directories from which artifacts resolve: a { name, path } pair, or a { package } naming an installed package.',
    }),
    references: optionalReferenceList().meta({
      description:
        "Documentation inside an installed dependency that sync points the agent at, with the pointer's text.",
    }),
    packages: optionalTypeDeclaration().meta({
      description: 'Installed packages whose whole guidance catalog sync deploys, each named by its package name.',
    }),
    rulebooks: optionalTypeDeclaration().meta({
      description: 'The rulebooks that this file adopts or drops, by slug.',
    }),
    skills: optionalTypeDeclaration().meta({ description: 'The skills that this file adopts or drops, by slug.' }),
    subagents: optionalTypeDeclaration().meta({
      description: 'The subagents that this file adopts or drops, by slug.',
    }),
    collections: optionalTypeDeclaration().meta({
      description:
        "The collections that this file adopts or drops, by slug. Each pulls in its members' transitive closure.",
    }),
    'guidance-hooks': optionalGuidanceHookBindings().meta({
      description: 'For each guidance-hook name, the rulebooks that fill the hook, as a { use, drop } block.',
    }),
    'tracked-guidance': optionalTrackedGuidanceList().meta({
      description:
        'Markdown files in the repository into which sync renders the named rulebooks verbatim. Read only from the committed .agents/codeassembly.yaml.',
    }),
  })
  .strict()
  .meta({
    description:
      'A CodeAssembly declaration: the guidance that codeassembly sync deploys. Validates .agents/codeassembly.yaml, ~/.agents/codeassembly.yaml, and their .local overrides.',
  });

/** A parsed, validated `codeassembly.yaml` declaration from one file in the scope chain. */
export type CodeAssemblyDeclaration = z.infer<typeof CodeAssemblySchema>;

/** Which tier pair a declaration file belongs to. Only the home pair may declare a home-domain key. */
export type DeclarationDomain = 'home' | 'project';

/**
 * One type's block: the artifacts that this file adds (`use`) and those that it subtracts from inherited tiers
 * (`drop`).
 */
export type TypeDeclaration = z.infer<ReturnType<typeof typeDeclarationSchema>>;

/** The `guidance-hooks` block: each hook name that this file binds, mapped to that hook's own `{ use, drop }` lists. */
export type GuidanceHookBindings = z.infer<ReturnType<typeof guidanceHookBindingsSchema>>;

/**
 * The `harnesses` block: the harnesses that this file targets (`use`) and those that it subtracts from inherited
 * tiers (`drop`).
 */
export type HarnessDeclaration = z.infer<ReturnType<typeof harnessDeclarationSchema>>;

/** A normalized declaration entry: always `{ name }`, with any unknown authoring keys preserved. */
export type DeclarationEntry = z.infer<typeof EntrySchema>;

/**
 * A declared content source as authored: a `{ name, path }` pair, or a `{ package, name? }` entry, with any unknown keys
 * preserved at runtime.
 */
export type DeclarationSource =
  | { readonly name: string; readonly path: string; readonly package?: undefined }
  | { readonly name?: string; readonly package: string; readonly path?: undefined };

/** A tracked-guidance target as authored. */
export type DeclarationTrackedGuidance = z.infer<typeof TrackedGuidanceSchema>;

/** A declared reference as authored, with any unknown keys preserved. */
export type DeclarationReference = z.infer<typeof ReferenceSchema>;

/**
 * Parses and validates one `codeassembly.yaml` file's contents into a typed declaration. An empty or comment-only
 * file yields a declaration with `root: false` and without type blocks. Throws a readable error, naming `sourceLabel`
 * when provided, for malformed YAML, an unknown top-level key, a non-mapping top level, an invalid entry, or a
 * home-domain key in a project-domain file.
 *
 * `domain` defaults to `project`, the reading under which every key is checked against the narrower legal set, so a
 * caller that omits it cannot silently admit a key that would then go unread.
 */
export function parseCodeAssemblyFile(
  raw: string,
  sourceLabel?: string,
  domain: DeclarationDomain = 'project',
): CodeAssemblyDeclaration {
  const where = sourceLabel === undefined ? '' : ` in ${sourceLabel}`;

  let parsed: unknown;
  try {
    parsed = parseYaml(raw);
  } catch (error: unknown) {
    throw chainError(`Invalid codeassembly.yaml${where}: malformed YAML`, error);
  }

  // An empty or comment-only document parses to nullish; treat it as "nothing declared".
  const result = CodeAssemblySchema.safeParse(parsed ?? {});
  if (!result.success) {
    const detail = result.error.issues
      .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid codeassembly.yaml${where}: ${detail}`);
  }

  if (domain === 'project' && result.data['home-writer'] !== undefined) {
    throw new Error(
      `Invalid codeassembly.yaml${where}: \`home-writer\` names the machine's home-domain writer and is read only ` +
        'from ~/.agents/codeassembly.yaml (or its .local override), so it does not take effect here.',
    );
  }

  if (domain === 'home' && result.data['tracked-guidance'].length > 0) {
    throw new Error(
      `Invalid codeassembly.yaml${where}: \`tracked-guidance\` names files in a repository and is read only from ` +
        "a project's committed .agents/codeassembly.yaml, so it does not take effect here.",
    );
  }

  return result.data;
}

// region | Helpers

/**
 * Names why a tracked-guidance path cannot be a target, or `undefined` when it can: It must be a relative Markdown
 * path inside the repository, and not a file or directory that `sync` already writes for a harness.
 */
function describeTrackedPathProblem(target: string): string | undefined {
  if (path.posix.isAbsolute(target) || path.win32.isAbsolute(target) || target.startsWith('~')) {
    return 'a tracked-guidance path is relative to the directory that contains .agents/';
  }
  const normalized = path.posix.normalize(target);
  if (normalized === '..' || normalized.startsWith('../')) {
    return 'a tracked-guidance path stays inside the repository';
  }
  if (!normalized.endsWith('.md')) {
    return 'a tracked-guidance path names a Markdown (.md) file';
  }
  const harnesses = ALL_HARNESS_IDS.map((id) => HARNESSES[id]);
  if (harnesses.some((config) => normalized === config.localGuidanceFileName)) {
    return `${normalized} is the machine-local ambient host that sync writes, which git ignores`;
  }
  const harnessDir = harnesses.find((config) => normalized.startsWith(`${config.homeDir}/`));
  if (harnessDir !== undefined) {
    return `a tracked-guidance path is not under ${harnessDir.homeDir}/, which sync manages`;
  }
  return undefined;
}

/**
 * Builds the `guidance-hooks` schema: hook name to that hook's `{ use, drop }` block. Keys are held to the grammar
 * enforced by the directive, so a name that a body could not declare is rejected where it is written rather than going
 * quietly unfilled.
 */
function guidanceHookBindingsSchema() {
  return z.record(
    z.string().refine(isGuidanceHookName, 'guidance-hook name must be lowercase kebab-case and letter-led'),
    typeDeclarationSchema(),
  );
}

/** Resolves an absent `guidance-hooks` key, or one whose value is `null`, to `undefined` rather than a validation error. */
function optionalGuidanceHookBindings() {
  return guidanceHookBindingsSchema()
    .nullish()
    .transform((value) => value ?? undefined);
}

/** Builds the closed `{ use, drop }` schema for the `harnesses` block, each list defaulting to empty. */
function harnessDeclarationSchema() {
  return z
    .object({
      use: z.array(HarnessEntrySchema).default([]),
      drop: z.array(HarnessEntrySchema).default([]),
    })
    .strict();
}

/** Resolves an absent `harnesses` key, or one whose value is `null`, to `undefined` rather than a validation error. */
function optionalHarnessDeclaration() {
  return harnessDeclarationSchema()
    .nullish()
    .transform((value) => value ?? undefined);
}

/** Builds the closed `{ use, drop }` schema for one type's block, each list defaulting to empty. */
function typeDeclarationSchema() {
  return z
    .object({
      use: z.array(EntrySchema).default([]),
      drop: z.array(EntrySchema).default([]),
    })
    .strict();
}

/** Resolves an absent type key, or one whose value is `null`, to `undefined` rather than a validation error. */
function optionalTypeDeclaration() {
  return typeDeclarationSchema()
    .nullish()
    .transform((value) => value ?? undefined);
}

/** Resolves an absent `references` key, or one whose value is `null`, to an empty list. */
function optionalReferenceList() {
  return z
    .array(ReferenceSchema)
    .nullish()
    .transform((value) => value ?? []);
}

/**
 * Resolves an absent `tracked-guidance` key, or one whose value is `null`, to an empty list, and rejects two entries
 * that name the same file.
 */
function optionalTrackedGuidanceList() {
  return z
    .array(TrackedGuidanceSchema)
    .nullish()
    .transform((value) => value ?? [])
    .superRefine((targets, context) => {
      const seen = new Set<string>();
      for (const [index, target] of targets.entries()) {
        const normalized = path.posix.normalize(target.path);
        if (seen.has(normalized)) {
          context.addIssue({ code: 'custom', path: [index, 'path'], message: `${normalized} is declared twice` });
        }
        seen.add(normalized);
      }
    });
}

/** Resolves an absent `sources` key, or one whose value is `null` (all entries commented out), to an empty list. */
function optionalSourceList() {
  return z
    .array(SourceSchema)
    .nullish()
    .transform((value) => value ?? []);
}

// endregion | Helpers
