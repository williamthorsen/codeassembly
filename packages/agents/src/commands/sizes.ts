import { homedir } from 'node:os';
import process from 'node:process';

import { formatBytes } from '../deployed-sizes/format-bytes.ts';
import { readRecordLines, selectLatestSnapshot } from '../deployed-sizes/read-record.ts';
import { renderAggregates } from '../deployed-sizes/render-aggregates.ts';
import { resolveRecordPath } from '../deployed-sizes/resolve-record-path.ts';
import type { SizeSnapshot } from '../deployed-sizes/types.ts';
import { emitReport } from '../lib/emit-report.ts';
import { type AgentsGit, realGit } from '../lib/git.ts';
import type { ReportLine } from '../lib/report-line.ts';
import { resolveRepo } from '../shared/resolve-repo.ts';

/**
 * Reports the latest snapshot of the domain matching the working directory, or of the home domain under `--global`,
 * ranking its documents by descending size with the three aggregates beneath them.
 *
 * It reads the record rather than the deployed tree, so it works in a worktree that never deploys. An absent record is
 * the ordinary case for such a worktree, so it prints the `sync` command that would create one rather than failing.
 */
export async function sizesCommand(
  options: { global: boolean },
  // eslint-disable-next-line unicorn/prefer-options-parameter -- `git` is an injected dependency, not options.
  cwd: string = process.cwd(),
  homeDir: string = homedir(),
  git: AgentsGit = realGit,
): Promise<void> {
  const recordPath = resolveRecordPath(
    options.global
      ? { home: homeDir, domain: 'home' }
      : { home: homeDir, domain: 'repo', repo: await resolveRepo(cwd, git) },
  );
  emitReport(renderSizesReport(selectLatestSnapshot(await readRecordLines(recordPath)), options.global));
}

/**
 * Renders what the command reports: the ranking and the aggregates, or the `sync` command that would create an
 * absent record. Assets are excluded from the ranking, which shows what a session loads, and reported as the asset
 * total alone.
 */
export function renderSizesReport(snapshot: SizeSnapshot | undefined, global: boolean): ReadonlyArray<ReportLine> {
  if (snapshot === undefined) {
    const command = global ? 'codeassembly sync --global' : 'codeassembly sync';
    return [{ level: 'info', text: `A deployment hasn't been recorded here. Run \`${command}\` to record one.` }];
  }
  return renderSnapshot(snapshot);
}

// region | Helpers

/** Renders one snapshot's document ranking and the three aggregates beneath it. */
function renderSnapshot(snapshot: SizeSnapshot): ReadonlyArray<ReportLine> {
  const documents = Object.entries(snapshot.files)
    .filter(([, file]) => file.kind === 'document')
    .map(([key, file]) => ({ key, bytes: file.bytes }))
    .toSorted((left, right) => right.bytes - left.bytes || left.key.localeCompare(right.key));

  const width = Math.max(0, ...documents.map((document) => formatBytes(document.bytes).length));
  const lines: Array<ReportLine> = [
    { level: 'info', text: `Deployment recorded ${snapshot.recordedAt} by codeassembly ${snapshot.version}` },
    { level: 'info', text: '' },
  ];
  for (const document of documents) {
    lines.push({ level: 'info', text: `  ${formatBytes(document.bytes).padStart(width)}  ${document.key}` });
  }

  lines.push(
    { level: 'info', text: '' },
    ...renderAggregates(snapshot.aggregates, documents.length),
    { level: 'info', text: '' },
    {
      level: 'info',
      text: 'A description is counted in the always-loaded total and again inside its document, so the totals do not sum to a whole.',
    },
  );
  return lines;
}

// endregion | Helpers
