import { spawnSync } from 'node:child_process';

import { findRepoRoot, syncKbCheckPins } from './sync-kb-check-pins.ts';

// Run as the release workflow's `prepare-command`, which appends `--only`, `--bump`, and `--force` to it.
const result = spawnSync('release-kit', ['prepare', ...process.argv.slice(2)], { stdio: 'inherit' });

if (result.error !== undefined) {
  console.error(`Could not run release-kit prepare: ${result.error.message}`);
  process.exit(1);
}
if (result.signal !== null) {
  console.error(`release-kit prepare was stopped by ${result.signal}.`);
  process.exit(1);
}
if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

for (const file of syncKbCheckPins(findRepoRoot())) {
  console.info(`Synced the kb pin in ${file}`);
}
