import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** The shared knowledge-base check files, relative to the repository root, that pin the kb version that they run. */
export const KB_CHECK_FILES = ['packages/kb/lefthook/kb-hooks.yml', '.github/workflows/kb-checks.yaml'];

const KB_PACKAGE_MANIFEST = 'packages/kb/package.json';
const SEMVER = String.raw`\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?`;
const KB_PIN_PREFIX = '@williamthorsen/kb@';
const KB_PIN_RE = new RegExp(`${KB_PIN_PREFIX}${SEMVER}`, 'g');

/** The versions of the tools that a shared check file pins, each undefined when the file does not pin it. */
export interface PinnedVersions {
  kb: string | undefined;
  prettier: string | undefined;
  readyup: string | undefined;
}

/** Returns the repository root, the parent of this script's directory. */
export function findRepoRoot(): string {
  return path.resolve(import.meta.dirname, '..');
}

/** Reads the version that kb's `package.json` declares. */
export function readKbVersion(root: string): string {
  const manifest: unknown = JSON.parse(readFileSync(path.join(root, KB_PACKAGE_MANIFEST), 'utf8'));
  if (typeof manifest !== 'object' || manifest === null || !('version' in manifest)) {
    throw new Error(`${KB_PACKAGE_MANIFEST} does not declare a version.`);
  }
  const { version } = manifest;
  if (typeof version !== 'string') {
    throw new TypeError(`${KB_PACKAGE_MANIFEST} declares a version that is not a string.`);
  }
  return version;
}

/** Returns the version of every kb pin in a shared check file's text, in order of appearance. */
export function readKbPins(text: string): string[] {
  return text
    .matchAll(KB_PIN_RE)
    .map((match) => match[0].slice(KB_PIN_PREFIX.length))
    .toArray();
}

/** Reads the kb, Prettier, and readyup versions that a shared check file pins, taking the first pin of each. */
export function readPinnedVersions(text: string): PinnedVersions {
  return {
    kb: matchVersion(text, KB_PIN_PREFIX),
    prettier: matchVersion(text, String.raw`\bprettier@`),
    readyup: matchVersion(text, String.raw`\breadyup@`),
  };
}

/** Replaces every kb pin in a shared check file's text with the given version, leaving the rest of the text as is. */
export function rewriteKbPins(text: string, version: string): string {
  return text.replaceAll(KB_PIN_RE, () => `${KB_PIN_PREFIX}${version}`);
}

/**
 * Rewrites the kb pins of every shared check file under the repository root to the version in kb's `package.json`,
 * writing only the files whose text changes, and returns the paths written. Throws when a file does not pin kb.
 */
export function syncKbCheckPins(root: string): string[] {
  const version = readKbVersion(root);
  const written: string[] = [];
  for (const file of KB_CHECK_FILES) {
    const filePath = path.join(root, file);
    const text = readFileSync(filePath, 'utf8');
    if (readPinnedVersions(text).kb === undefined) {
      throw new Error(`${file} does not pin @williamthorsen/kb, so its kb version cannot be synced.`);
    }
    const rewritten = rewriteKbPins(text, version);
    if (rewritten === text) continue;
    writeFileSync(filePath, rewritten);
    written.push(file);
  }
  return written;
}

if (import.meta.main) {
  for (const file of syncKbCheckPins(findRepoRoot())) {
    console.info(`Synced the kb pin in ${file}`);
  }
}

// region | Helpers

/** Returns the version that follows the first match of a pin prefix, or undefined when the text lacks one. */
function matchVersion(text: string, prefix: string): string | undefined {
  return new RegExp(`${prefix}(${SEMVER})`).exec(text)?.[1];
}

// endregion | Helpers
