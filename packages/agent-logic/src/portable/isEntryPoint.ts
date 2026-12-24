import { realpathSync } from 'node:fs';
import path from 'node:path';

/**
 * Reports whether the module at `moduleFilename` is the script that Node was started with. Takes the module's
 * `import.meta.filename`, which Node gives as a real path, so the script path is resolved through symlinks before
 * the two are compared.
 */
export function isEntryPoint(moduleFilename: string, argv: readonly string[] = process.argv): boolean {
  const script = argv[1];
  if (script === undefined) {
    return false;
  }
  try {
    return realpathSync(path.resolve(script)) === moduleFilename;
  } catch {
    return false;
  }
}
