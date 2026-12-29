import type { FileSource } from '@williamthorsen/memex';

/** Creates a memex file source over store-relative paths held in memory, which memex opens read-only. */
export function createMemoryFileSource(root: string, files: Readonly<Record<string, string>>): FileSource {
  return {
    root,
    listFiles: () => Promise.resolve(Object.keys(files).toSorted()),
    readFile: (path) => readMemoryFile(files, path),
    readBytes: async (path) => new TextEncoder().encode(await readMemoryFile(files, path)),
  };
}

// region | Helpers

/** Returns a file's content, rejecting as the filesystem does for a path that the source does not hold. */
function readMemoryFile(files: Readonly<Record<string, string>>, path: string): Promise<string> {
  const content = files[path];
  if (content === undefined) {
    return Promise.reject(Object.assign(new Error(`ENOENT: no such file: ${path}`), { code: 'ENOENT' }));
  }
  return Promise.resolve(content);
}

// endregion | Helpers
