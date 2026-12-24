import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { collectHeadingPositions, type HeadingPosition, normalizeForAnchorScan } from './anchor-resolution.ts';
import { locateInvocationTokens } from './invocation-tokens.ts';
import { listSupportEntries } from './library-catalog.ts';
import { isRewritableLinkTarget, MARKDOWN_LINK_REGEX } from './path-rewriter.ts';

/** Finds the section map of the support entry at an absolute path, or `undefined` when the path is not one. */
export type CarrierReader = (absolutePath: string) => Promise<SectionCarriers | undefined>;

/** For one support entry, the targets of its required tokens, keyed by every enclosing heading slug. */
export type SectionCarriers = ReadonlyMap<string, ReadonlyArray<SectionTarget>>;

/** A skill or subagent named by a required invocation token in a support entry. */
export interface SectionTarget {
  readonly kind: 'skill' | 'subagent';
  readonly slug: string;
}

/**
 * Collects the targets of the required tokens in every support-entry section that `body` links by fragment, resolving
 * each link against `hostFile`, deduplicated in link order. A bare link contributes nothing, and a link to a heading
 * contributes the tokens of its subsections too.
 */
export async function collectLinkedSectionTargets(
  body: string,
  hostFile: string,
  readCarriers: CarrierReader,
): Promise<ReadonlyArray<SectionTarget>> {
  const targets = new Map<string, SectionTarget>();
  for (const match of normalizeForAnchorScan(body).matchAll(MARKDOWN_LINK_REGEX)) {
    const link = match[2];
    if (link === undefined || !isRewritableLinkTarget(link)) {
      continue;
    }
    const [pathPart, section] = link.split('#', 2);
    if (pathPart === undefined || pathPart === '' || section === undefined) {
      continue;
    }
    const carriers = await readCarriers(path.resolve(path.dirname(hostFile), pathPart));
    for (const target of carriers?.get(section) ?? []) {
      targets.set(`${target.kind}:${target.slug}`, target);
    }
  }
  return [...targets.values()];
}

/**
 * Creates a reader for the support entries under `contentDir`'s `skills/`: Markdown files that are, or sit inside, an
 * entry that `listSupportEntries` returns. It lists the entries once and parses each file once, and it returns
 * `undefined` for any other path and for a file that it cannot read, which the link check reports.
 */
export function createSupportEntryCarrierReader(contentDir: string): CarrierReader {
  const skillsDir = path.join(contentDir, 'skills');
  let entries: Promise<ReadonlySet<string>> | undefined;
  const parsed = new Map<string, Promise<SectionCarriers | undefined>>();

  return async (absolutePath) => {
    const relative = path.relative(skillsDir, absolutePath);
    const [entry] = relative.split(path.sep);
    if (entry === undefined || entry === '..' || path.isAbsolute(relative) || !absolutePath.endsWith('.md')) {
      return undefined;
    }
    entries ??= listSupportEntries(skillsDir).then((names) => new Set(names));
    if (!(await entries).has(entry)) {
      return undefined;
    }
    const cached = parsed.get(absolutePath);
    if (cached !== undefined) {
      return cached;
    }
    const carriers = readFile(absolutePath, 'utf8').then(mapTokenCarriers, () => undefined);
    parsed.set(absolutePath, carriers);
    return carriers;
  };
}

/**
 * Maps each heading slug in a support entry to the targets of the required skill and subagent tokens that its section
 * encloses. A `{rulebook:}` token is left out, because the render pass rejects one in a support entry.
 */
export function mapTokenCarriers(body: string): SectionCarriers {
  const normalized = normalizeForAnchorScan(body);
  const headings = collectHeadingPositions(normalized);
  const sections = new Map<string, Map<string, SectionTarget>>();

  for (const token of locateInvocationTokens(normalized)) {
    if (token.kind === 'rulebook' || token.optional) {
      continue;
    }
    const target: SectionTarget = { kind: token.kind, slug: token.slug };
    for (const heading of listEnclosingSlugs(headings, token.index)) {
      const targets = sections.get(heading) ?? new Map<string, SectionTarget>();
      targets.set(`${target.kind}:${target.slug}`, target);
      sections.set(heading, targets);
    }
  }
  return new Map([...sections].map(([heading, targets]) => [heading, [...targets.values()]]));
}

// region | Helpers

/**
 * Lists the anchor slugs of every heading whose section encloses `index`, outermost first. A heading opens a section
 * that runs until the next heading of its level or shallower.
 */
function listEnclosingSlugs(headings: ReadonlyArray<HeadingPosition>, index: number): ReadonlyArray<string> {
  const open: Array<HeadingPosition> = [];
  for (const heading of headings) {
    if (heading.index > index) {
      break;
    }
    while ((open.at(-1)?.level ?? 0) >= heading.level) {
      open.pop();
    }
    open.push(heading);
  }
  return open.map((heading) => heading.slug);
}

// endregion | Helpers
