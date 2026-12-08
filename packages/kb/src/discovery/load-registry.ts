import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, extname, isAbsolute, join, resolve } from 'node:path';

import { describeError } from '@williamthorsen/toolbelt.errors';
import { chainError } from '@williamthorsen/toolbelt.errors/candidate';
import { parse } from 'yaml';

import { isEnoent } from '../type-guards.ts';
import type { KbRegistry, KbRegistryEntry } from '../types.ts';
import { kbRegistryFileSchema, kbRegistryLocalFileSchema } from './kb-registry-schema.ts';

const USER_CONFIG_RELATIVE = join('.agents', 'kb.yaml');
const PROJECT_CONFIG_RELATIVE = join('.agents', 'kb.yaml');

/** A top-level `kb.yaml` key that assigns a role to one registered KB. */
type RoleKey = 'default_kb' | 'feedback_kb';

/** One registry file's raw role pointers. */
type RolePointers = Partial<Record<RoleKey, string>>;

/** One registry file's normalized entries and its raw role pointers. */
type RegistryFileContents = { entries: KbRegistryEntry[] } & RolePointers;

/** The fields that a user-local entry sets, normalized, keyed by the alias that it adds or overrides. */
type UserLocalEntry = Partial<Omit<KbRegistryEntry, 'name' | 'source'>> & { name: string };

/** The user-local file's path, its normalized entries, the aliases that it drops, and its raw role pointers. */
type UserLocalFileContents = { path: string; entries: UserLocalEntry[]; drop: string[] } & RolePointers;

/** The outcome of a no-throw registry load: the resolved config plus a captured error message when loading failed. */
export interface KbRegistryLoadResult {
  /** The merged registry, or an empty config when loading threw. */
  config: KbRegistry;
  /** The thrown error's message, present only when `loadKbRegistry` failed. */
  error?: string;
}

/**
 * Loads and merges the user-global (`~/.agents/kb.yaml`), user-local (`~/.agents/kb.local.yaml`), and project-local
 * (`.agents/kb.yaml`) KB registries into a normalized `KbRegistry`.
 *
 * The user-local tier drops user-global entries, overrides them field by field, and adds entries; project entries then
 * replace merged entries whole by name. Each role pointer resolves against the merged entries, the project's value
 * winning over the user-local one and the user-local one over the user-global one. The package README's "Merge
 * semantics" section states the rules in full. Every file is optional; the user-local path defaults to the user-global
 * path with `.local` before its extension, and `userLocalConfigPath: null` skips the tier. Malformed YAML, a structural
 * defect, a `drop` or a role pointer that does not match any KB, and a new user-local alias without `path` throw.
 */
export async function loadKbRegistry(input: LoadKbRegistryInput = {}): Promise<KbRegistry> {
  const home = input.home ?? homedir();
  const userConfigPath = input.userConfigPath ?? join(home, USER_CONFIG_RELATIVE);
  const userLocalConfigPath =
    input.userLocalConfigPath === undefined ? deriveUserLocalConfigPath(userConfigPath) : input.userLocalConfigPath;
  const projectConfigPath =
    input.projectDir === undefined ? undefined : join(input.projectDir, PROJECT_CONFIG_RELATIVE);

  const userFile = await loadRegistryFile(userConfigPath, 'user', home);
  const userLocalFile =
    userLocalConfigPath === null ? undefined : await loadUserLocalRegistryFile(userLocalConfigPath, home);
  const projectFile =
    projectConfigPath === undefined ? undefined : await loadRegistryFile(projectConfigPath, 'project', home);

  const userEntries =
    userLocalFile === undefined
      ? (userFile?.entries ?? [])
      : applyUserLocalTier(userFile?.entries ?? [], userLocalFile, userConfigPath);
  const merged = mergeEntries(userEntries, projectFile?.entries ?? []);

  const tiers: RoleTier[] = [];
  if (projectFile !== undefined && projectConfigPath !== undefined) {
    tiers.push({ pointers: projectFile, path: projectConfigPath });
  }
  if (userLocalFile !== undefined) tiers.push({ pointers: userLocalFile, path: userLocalFile.path });
  if (userFile !== undefined) tiers.push({ pointers: userFile, path: userConfigPath });
  const defaultKb = resolveRoleKb(merged, 'default_kb', tiers, userLocalFile);
  const feedbackKb = resolveRoleKb(merged, 'feedback_kb', tiers, userLocalFile);

  const sources: KbRegistry['sources'] = {};
  if (userFile !== undefined) sources.user = userConfigPath;
  if (userLocalFile !== undefined) sources.userLocal = userLocalFile.path;
  if (projectConfigPath !== undefined && projectFile !== undefined) {
    sources.project = projectConfigPath;
  }

  return {
    entries: merged,
    ...(defaultKb !== undefined && { defaultKb }),
    ...(feedbackKb !== undefined && { feedbackKb }),
    sources,
  };
}

/** Where `loadKbRegistry` looks for each registry tier. */
export interface LoadKbRegistryInput {
  /** The user-global registry; defaults to `~/.agents/kb.yaml`. */
  userConfigPath?: string;
  /** The user-local registry; defaults to the user-global path with `.local` before its extension, `null` skips it. */
  userLocalConfigPath?: string | null;
  /** The directory whose `.agents/kb.yaml` is the project-local registry; omitted, the tier is skipped. */
  projectDir?: string;
  home?: string;
}

/**
 * Loads the merged `kb.yaml` registry without throwing, capturing any failure message instead of presenting it.
 *
 * When `loadKbRegistry` throws, the result degrades to an empty config and contains the thrown message in `error`; the
 * caller decides whether and how to report that message. Absent registry files are a success, which `loadKbRegistry`
 * returns as an empty config.
 */
export async function tryLoadKbRegistry(input: LoadKbRegistryInput = {}): Promise<KbRegistryLoadResult> {
  try {
    return { config: await loadKbRegistry(input) };
  } catch (error) {
    return { config: { entries: [], sources: {} }, error: describeError(error) };
  }
}

// region | Helpers

/** One registry tier's role pointers and the path of the file that declares them. */
interface RoleTier {
  pointers: RolePointers;
  path: string;
}

/**
 * Applies the user-local tier to the user-global entries: removes the dropped aliases, overrides the remaining
 * entries field by field, and adds the new aliases. Throws naming the user-local file when a dropped alias is not a
 * user-global entry or a new alias does not declare `path`.
 */
function applyUserLocalTier(
  userEntries: KbRegistryEntry[],
  userLocalFile: UserLocalFileContents,
  userConfigPath: string,
): KbRegistryEntry[] {
  const byName = new Map(userEntries.map((entry) => [entry.name, entry]));
  for (const alias of userLocalFile.drop) {
    if (!byName.has(alias)) {
      throw new Error(`${userLocalFile.path}: drop "${alias}" does not match any KB in ${userConfigPath}`);
    }
  }
  for (const alias of userLocalFile.drop) {
    byName.delete(alias);
  }

  for (const { name, ...fields } of userLocalFile.entries) {
    const base = byName.get(name);
    if (base !== undefined) {
      byName.set(name, { ...base, ...fields, source: 'user-local' });
      continue;
    }
    if (fields.path === undefined) {
      throw new Error(
        `${userLocalFile.path}: kbs.${name} must declare path because ${userConfigPath} does not register it`,
      );
    }
    byName.set(name, { name, ...fields, path: fields.path, source: 'user-local' });
  }
  return byName.values().toArray();
}

/** Derives the default user-local path: the user-global path with `.local` inserted before its extension. */
function deriveUserLocalConfigPath(userConfigPath: string): string {
  const extension = extname(userConfigPath);
  return join(dirname(userConfigPath), `${basename(userConfigPath, extension)}.local${extension}`);
}

/** Expands a leading `~` or `~/` against the home directory; throws when `HOME` is unset. */
function expandTilde(value: string, home: string): string {
  if (value !== '~' && !value.startsWith('~/')) {
    return value;
  }
  if (home === '') {
    throw new Error(`cannot expand "${value}": HOME is not set`);
  }
  return value === '~' ? home : join(home, value.slice(2));
}

/**
 * Reads and validates one user-global or project-local registry file, returning its entries and raw role pointers
 * (if any). Returns `undefined` when the file is absent; throws on malformed YAML or a structural defect.
 */
async function loadRegistryFile(
  path: string,
  source: KbRegistryEntry['source'],
  home: string,
): Promise<RegistryFileContents | undefined> {
  const parsed = await readRegistryYaml(path);
  if (parsed === undefined) {
    return undefined;
  }
  if (parsed.value === null || parsed.value === undefined) {
    return { entries: [] };
  }

  const result = kbRegistryFileSchema.safeParse(parsed.value);
  if (!result.success) {
    throw new Error(`${path}: invalid kb.yaml: ${result.error.issues[0]?.message ?? 'unknown error'}`);
  }

  const configDir = dirname(path);
  const entries: KbRegistryEntry[] = [];

  const fileEntries = Object.entries(result.data.kbs ?? {});
  for (const [name, fileEntry] of fileEntries) {
    entries.push({
      name,
      path: resolvePath(fileEntry.path, configDir, home),
      source,
      ...(fileEntry.description !== undefined && { description: fileEntry.description }),
      ...(fileEntry.in_default_scope !== undefined && { inDefaultScope: fileEntry.in_default_scope }),
      ...(fileEntry.readonly !== undefined && { readonly: fileEntry.readonly }),
      ...(fileEntry.repo !== undefined && { repo: fileEntry.repo }),
    });
  }

  return {
    entries,
    ...(result.data.default_kb !== undefined && { default_kb: result.data.default_kb }),
    ...(result.data.feedback_kb !== undefined && { feedback_kb: result.data.feedback_kb }),
  };
}

/**
 * Reads and validates the user-local registry file, returning the fields that each entry sets, the dropped aliases,
 * and the raw role pointers. Returns `undefined` when the file is absent; throws on malformed YAML or a structural
 * defect.
 */
async function loadUserLocalRegistryFile(path: string, home: string): Promise<UserLocalFileContents | undefined> {
  const parsed = await readRegistryYaml(path);
  if (parsed === undefined) {
    return undefined;
  }
  if (parsed.value === null || parsed.value === undefined) {
    return { path, entries: [], drop: [] };
  }

  const result = kbRegistryLocalFileSchema.safeParse(parsed.value);
  if (!result.success) {
    throw new Error(`${path}: invalid kb.local.yaml: ${result.error.issues[0]?.message ?? 'unknown error'}`);
  }

  const configDir = dirname(path);
  const entries = Object.entries(result.data.kbs ?? {}).map(([name, fileEntry]): UserLocalEntry => ({
    name,
    ...(fileEntry.path !== undefined && { path: resolvePath(fileEntry.path, configDir, home) }),
    ...(fileEntry.description !== undefined && { description: fileEntry.description }),
    ...(fileEntry.in_default_scope !== undefined && { inDefaultScope: fileEntry.in_default_scope }),
    ...(fileEntry.readonly !== undefined && { readonly: fileEntry.readonly }),
    ...(fileEntry.repo !== undefined && { repo: fileEntry.repo }),
  }));

  return {
    path,
    entries,
    drop: result.data.drop ?? [],
    ...(result.data.default_kb !== undefined && { default_kb: result.data.default_kb }),
    ...(result.data.feedback_kb !== undefined && { feedback_kb: result.data.feedback_kb }),
  };
}

/** Merges user entries with project entries: project replaces by name and appends new names. */
function mergeEntries(userEntries: KbRegistryEntry[], projectEntries: KbRegistryEntry[]): KbRegistryEntry[] {
  const byName = new Map<string, KbRegistryEntry>();
  for (const entry of userEntries) {
    byName.set(entry.name, entry);
  }
  for (const entry of projectEntries) {
    byName.set(entry.name, entry);
  }
  return byName.values().toArray();
}

/**
 * Reads and parses one registry file's YAML. Returns `undefined` when the file is absent; throws naming the file on
 * malformed YAML.
 */
async function readRegistryYaml(path: string): Promise<{ value: unknown } | undefined> {
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    if (isEnoent(error)) {
      return undefined;
    }
    throw error;
  }

  try {
    return { value: parse(text) };
  } catch (error) {
    throw chainError(`${path}: malformed YAML`, error);
  }
}

/**
 * Resolves a role pointer to its merged entry, taking the value from the first tier that sets the key. Returns
 * `undefined` when no tier sets it; throws naming that tier's file when the name does not match any registered KB,
 * noting the user-local file when it dropped the alias.
 */
function resolveRoleKb(
  entries: KbRegistryEntry[],
  key: RoleKey,
  tiers: RoleTier[],
  userLocalFile: UserLocalFileContents | undefined,
): KbRegistryEntry | undefined {
  const tier = tiers.find((candidate) => candidate.pointers[key] !== undefined);
  const name = tier?.pointers[key];
  if (tier === undefined || name === undefined) {
    return undefined;
  }
  const match = entries.find((entry) => entry.name === name);
  if (match === undefined) {
    const droppedNote = userLocalFile?.drop.includes(name) === true ? ` (dropped by ${userLocalFile.path})` : '';
    throw new Error(`${tier.path}: ${key} "${name}" does not match any registered KB${droppedNote}`);
  }
  return match;
}

/** Resolves a `path` value: expands a leading tilde, then resolves a relative path against the config dir. */
function resolvePath(value: string, configDir: string, home: string): string {
  const expanded = expandTilde(value, home);
  return isAbsolute(expanded) ? expanded : resolve(configDir, expanded);
}

// endregion | Helpers
