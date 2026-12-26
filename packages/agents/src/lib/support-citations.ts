import type { RenderedSkillEntry } from './skill-transform.ts';

/**
 * Lists the paths beneath one source's support namespace that `text` names, relative to that namespace, in order of
 * appearance and without duplicates. `namespaceRoot` is the deployed directory of the namespace as rendered text
 * spells it, such as `~/.claude/skills/_sources/codeassembly-guidance`.
 *
 * A path ends at whitespace, a quote, a bracket, a brace, `|`, or `#`, and trailing sentence punctuation is dropped,
 * so a fragment, a table cell, and the end of a sentence all terminate it.
 */
export function collectSupportCitations(text: string, namespaceRoot: string): ReadonlyArray<string> {
  const prefix = `${namespaceRoot.replace(/\/+$/, '')}/`;
  const cited = new Set<string>();
  for (let start = text.indexOf(prefix); start !== -1; start = text.indexOf(prefix, start + prefix.length)) {
    const rest = text.slice(start + prefix.length);
    const path = (PATH_REGEX.exec(rest)?.[0] ?? '').replace(TRAILING_PUNCTUATION_REGEX, '');
    if (path !== '') {
      cited.add(path);
    }
  }
  return [...cited];
}

/**
 * Lists the entries that `cited` names exactly or contains as a directory, matching on whole path segments.
 */
export function matchSupportEntries(
  entries: ReadonlyArray<RenderedSkillEntry>,
  cited: string,
): ReadonlyArray<RenderedSkillEntry> {
  const directory = `${cited.replace(/\/+$/, '')}/`;
  return entries.filter((entry) => entry.relPath === cited || entry.relPath.startsWith(directory));
}

/**
 * Selects the support entries that a source delivers: those named by `seeds`, then every entry that a selected
 * Markdown entry cites beneath `namespaceRoot`, until nothing new is selected. Returned in the order of `entries`.
 *
 * A path selects the entry that it names exactly, or every entry beneath it when it names a directory, matching on
 * whole segments, so `_data/work` selects neither `_data/work-types.json` nor anything else. A path that selects
 * nothing is ignored. Assets are selected but not scanned, because they are copied byte-for-byte.
 */
export function selectSupportEntries(
  entries: ReadonlyArray<RenderedSkillEntry>,
  seeds: Iterable<string>,
  namespaceRoot: string,
): ReadonlyArray<RenderedSkillEntry> {
  const selected = new Set<string>();
  const pending = [...seeds];
  for (let cited = pending.pop(); cited !== undefined; cited = pending.pop()) {
    for (const entry of matchSupportEntries(entries, cited)) {
      if (selected.has(entry.relPath)) {
        continue;
      }
      selected.add(entry.relPath);
      if (entry.kind === 'markdown') {
        pending.push(...collectSupportCitations(entry.content, namespaceRoot));
      }
    }
  }
  return entries.filter((entry) => selected.has(entry.relPath));
}

// region | Helpers

/** Matches the longest run of characters that a cited path may contain, from the start of the text. */
const PATH_REGEX = /^[^\s`'"()<>[\]{}|#]+/;

/** Matches sentence punctuation and separators that end a cited path rather than belong to it. */
const TRAILING_PUNCTUATION_REGEX = /[.,;:!?/]+$/;

// endregion | Helpers
