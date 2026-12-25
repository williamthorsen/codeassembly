import type { GlobalPackageLookup } from '../global-packages.ts';

/** How a stub lookup describes the global location that it searched without finding a package. */
export const STUB_GLOBAL_LOCATION = 'stub global packages';

/** Returns a global-package lookup that reports the directories in `dirs`, by package name, and misses every other. */
export function makeStubGlobalPackages(dirs: Readonly<Record<string, string>> = {}): GlobalPackageLookup {
  return (name) => {
    const dir = dirs[name];
    return Promise.resolve(dir === undefined ? { searched: STUB_GLOBAL_LOCATION } : { dir });
  };
}
