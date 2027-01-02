import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describeError } from '@williamthorsen/toolbelt.errors';
import { parse } from 'yaml';
import type { z } from 'zod';

import { CONFIG_FILE } from '../layout/index.ts';
import { isEnoent, isRecord } from '../type-guards.ts';
import type { KbRoot } from '../types.ts';
import { configFileShape, type KbConfig } from './config-schema.ts';
import { defaultKbConfig } from './default-config.ts';
import { KbLoaderError } from './kb-loader-error.ts';

/**
 * Loads the effective check configuration for a KB root. Returns {@link defaultKbConfig} verbatim when
 * `.kb/config.yaml` does not exist; a file present but omitting a field inherits that field's default.
 *
 * Structural defects (malformed YAML, wrong types) throw a {@link KbLoaderError} naming the file. I/O errors other than
 * a missing file propagate.
 */
export async function loadKbConfig(input: { kbRoot: KbRoot }): Promise<KbConfig> {
  const data = await readConfigFile(input.kbRoot);
  if (data === undefined) {
    return defaultKbConfig;
  }

  return {
    targets: data.targets ?? defaultKbConfig.targets,
    exclude: data.exclude ?? defaultKbConfig.exclude,
    visibility: data.visibility ?? defaultKbConfig.visibility,
    ...(data.scope !== undefined && { scope: data.scope }),
    ...(data.kind !== undefined && { kind: data.kind }),
    ...(data.repo !== undefined && { repo: data.repo }),
    ...(data['min-writer-level'] !== undefined && { minWriterLevel: data['min-writer-level'] }),
  };
}

/**
 * Lists the keys that a KB root's `.kb/config.yaml` declares itself, which tells a declared value from a default.
 * Returns an empty set when the file does not exist, and throws as {@link loadKbConfig} does.
 */
export async function readDeclaredConfigKeys(input: { kbRoot: KbRoot }): Promise<ReadonlySet<keyof ConfigFile>> {
  const data = await readConfigFile(input.kbRoot);
  return new Set(data === undefined ? [] : CONFIG_FILE_KEYS.filter((key) => data[key] !== undefined));
}

/**
 * Reads the `min-writer-level` that a KB root's `.kb/config.yaml` declares, validating that key alone, so that a store
 * writer does not refuse over a defect in a key that it does not use. Returns `undefined` when the file or the key is
 * absent, and throws a {@link KbLoaderError} for malformed YAML or a value that is not a positive integer.
 */
export async function readMinWriterLevel(input: { kbRoot: KbRoot }): Promise<number | undefined> {
  const parsed = await readConfigYaml(input.kbRoot);
  if (!isRecord(parsed)) return undefined;
  const result = configFileShape.shape['min-writer-level'].safeParse(parsed['min-writer-level']);
  if (!result.success) {
    const path = join(input.kbRoot.path, CONFIG_FILE);
    throw new KbLoaderError(`${path}: invalid config.yaml: ${result.error.issues[0]?.message ?? 'unknown error'}`);
  }
  return result.data;
}

// region | Helpers

/** The on-disk shape of `.kb/config.yaml`, before defaults fill it. */
type ConfigFile = z.infer<typeof configFileShape>;

/** Every key that `.kb/config.yaml` can declare. */
const CONFIG_FILE_KEYS = configFileShape.keyof().options;

/** Reads and validates `.kb/config.yaml`, returning `undefined` when the file does not exist. */
async function readConfigFile(kbRoot: KbRoot): Promise<ConfigFile | undefined> {
  const path = join(kbRoot.path, CONFIG_FILE);
  const parsed = await readConfigYaml(kbRoot);
  if (parsed === undefined) {
    return undefined;
  }

  const result = configFileShape.safeParse(parsed ?? {});
  if (!result.success) {
    throw new KbLoaderError(`${path}: invalid config.yaml: ${result.error.issues[0]?.message ?? 'unknown error'}`);
  }
  return result.data;
}

/**
 * Reads and parses `.kb/config.yaml` without validating it, returning `undefined` when the file does not exist and
 * `null` for an empty file. Throws a {@link KbLoaderError} for malformed YAML.
 */
async function readConfigYaml(kbRoot: KbRoot): Promise<unknown> {
  const path = join(kbRoot.path, CONFIG_FILE);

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
    return parse(text) ?? null;
  } catch (error) {
    throw new KbLoaderError(`${path}: malformed YAML: ${describeError(error)}`, { cause: error });
  }
}

// endregion | Helpers
