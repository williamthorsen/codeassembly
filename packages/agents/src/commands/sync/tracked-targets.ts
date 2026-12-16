import { existsSync } from 'node:fs';
import { mkdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';

import { describeError } from '@williamthorsen/toolbelt.errors';

import { collectHeadingSlugs, normalizeForAnchorScan } from '../../lib/anchor-resolution.ts';
import type { DeclaredTrackedGuidance, ResolvedDeclaration } from '../../lib/codeassembly-manifest.ts';
import type { ContentDefect } from '../../lib/content-defects.ts';
import type { SourceResolver } from '../../lib/content-sources.ts';
import { writeIfChanged } from '../../lib/fs-helpers.ts';
import type { AgentsGit } from '../../lib/git.ts';
import { stripGuidanceHooks } from '../../lib/guidance-hooks.ts';
import { createGuidanceRegion } from '../../lib/guidance-region.ts';
import { locateInvocationTokens } from '../../lib/invocation-tokens.ts';
import { MARKDOWN_LINK_REGEX } from '../../lib/path-rewriter.ts';
import { type ResolvedRulebook, resolveRulebook } from '../../lib/rulebook-deploy.ts';
import { injectRulebook, removeAllRulebooks } from '../../lib/sentinel-inliner.ts';
import { isMissingFile } from '../../lib/type-guards.ts';
import type { SyncDomain } from './sync-domain.ts';

/** The region in a tracked file that `sync` owns, delimited by `codeassembly-tracked` markers. */
export const TRACKED_REGION = createGuidanceRegion('codeassembly-tracked');

/** What a sync writes to, or retracts from, the tracked files of a repository. */
export interface TrackedGuidancePlan {
  readonly targets: ReadonlyArray<PlannedTrackedTarget>;
  readonly retractions: ReadonlyArray<PlannedTrackedRetraction>;
  /** The declared targets that git ignores, which an agent that sees only the checkout never reads. */
  readonly ignoredTargets: ReadonlyArray<string>;
}

/** A tracked file no longer declared, and what removing its region leaves: content, or `undefined` to delete it. */
export interface PlannedTrackedRetraction {
  readonly relativePath: string;
  readonly hostPath: string;
  readonly content: string | undefined;
}

/** A declared tracked file, its current content, and the content that a sync writes there. */
export interface PlannedTrackedTarget {
  readonly relativePath: string;
  readonly hostPath: string;
  readonly action: 'append' | 'create' | 'inject';
  readonly current: string | undefined;
  readonly content: string;
}

/** The plan of a run that does not render any tracked guidance. */
export const EMPTY_TRACKED_GUIDANCE_PLAN: TrackedGuidancePlan = { targets: [], retractions: [], ignoredTargets: [] };

/** Writes each planned target and carries out each retraction. */
export async function deliverTrackedGuidance(plan: TrackedGuidancePlan): Promise<void> {
  for (const target of plan.targets) {
    await mkdir(path.dirname(target.hostPath), { recursive: true });
    await writeIfChanged(target.hostPath, target.content);
  }
  for (const retraction of plan.retractions) {
    await (retraction.content === undefined
      ? rm(retraction.hostPath, { force: true })
      : writeIfChanged(retraction.hostPath, retraction.content));
  }
}

/** Lists the repository-relative paths whose content a sync would change: a stale target, or a region to retract. */
export function listStaleTrackedPaths(plan: TrackedGuidancePlan): ReadonlyArray<string> {
  return [
    ...plan.targets.filter((target) => target.current !== target.content).map((target) => target.relativePath),
    ...plan.retractions.map((retraction) => retraction.relativePath),
  ];
}

/**
 * Removes every rulebook sentinel block outside the tracked region of `content`, leaving the region as it is. Only
 * `sync` writes those blocks, and outside a tracked region they are the output of an earlier delivery into the same
 * file.
 */
export function removeRulebookBlocksOutsideTrackedRegion(content: string): string {
  const region = TRACKED_REGION.locate(content);
  return region === undefined
    ? removeAllRulebooks(content)
    : removeAllRulebooks(content.slice(0, region.start)) +
        content.slice(region.start, region.end) +
        removeAllRulebooks(content.slice(region.end));
}

/**
 * Plans the tracked guidance that the repository declares: Resolves each target's rulebooks, renders them verbatim
 * into the target's region, and plans the retraction of a region that the declaration no longer names. Returns every
 * defect that would make the written file wrong for an agent that sees only the checkout, rather than throwing, so
 * that the run reports them with the other pre-write gates. Writes nothing. The home domain does not have a checkout,
 * so it plans nothing.
 */
export async function planTrackedGuidance(
  declaration: ResolvedDeclaration,
  domain: SyncDomain,
  resolver: SourceResolver,
  git: AgentsGit,
): Promise<{ plan: TrackedGuidancePlan; defects: ReadonlyArray<ContentDefect> }> {
  if (domain.ambient === 'harness-home') {
    return { plan: EMPTY_TRACKED_GUIDANCE_PLAN, defects: [] };
  }
  const projectRoot = domain.baseDir;
  const defects: Array<ContentDefect> = [];
  const targets: Array<PlannedTrackedTarget> = [];
  const ignoredTargets: Array<string> = [];

  for (const declared of declaration.trackedGuidance) {
    const hostPath = path.join(projectRoot, declared.path);
    const body = await renderTrackedBody(declared, hostPath, resolver, defects);
    const current = await readCurrent(hostPath);
    const state = current === undefined ? 'missing' : TRACKED_REGION.classify(current);
    if (state === 'malformed') {
      defects.push({
        file: hostPath,
        kind: 'target',
        detail:
          'Refusing to render tracked guidance into a file with a damaged codeassembly-tracked region (an unmatched ' +
          'marker, or more than one region). Repair the markers, then re-run.',
      });
      continue;
    }
    const content = buildTargetContent(
      current === undefined ? undefined : removeRulebookBlocksOutsideTrackedRegion(current),
      state,
      body,
    );
    defects.push(...(await findUnresolvableLinkDefects(body, content, hostPath, projectRoot, git)));
    targets.push({ relativePath: declared.path, hostPath, action: chooseAction(state), current, content });
    if ((await git.checkIgnored(projectRoot, hostPath)) === true) {
      ignoredTargets.push(declared.path);
    }
  }

  const declaredPaths = new Set(declaration.trackedGuidance.map((declared) => declared.path));
  const retractions = await planRetractions(projectRoot, declaredPaths, git, defects);
  return { plan: { targets, retractions, ignoredTargets }, defects };
}

// region | Helpers

/**
 * The line with which a tracked region opens, so that a reader who finds generated guidance knows where it comes from
 * and that an edit there is lost.
 */
const TRACKED_REGION_NOTE =
  '<!-- Generated by `codeassembly sync` from the rulebooks that .agents/codeassembly.yaml names under ' +
  '`tracked-guidance`. Edits inside this region are overwritten. -->';

/** Matches a template variable that a harness render would expand. */
const TEMPLATE_VARIABLE_REGEX = /\{harness_(?:guidance_file|home_dir|id)\}/g;

/** Matches a link target that names a URL scheme, such as `https:`, which resolves outside the checkout. */
const URL_SCHEME_REGEX = /^[a-z][\d+.a-z-]*:/i;

/** Builds the file content that a sync writes: the host with its region replaced, created, or appended. */
function buildTargetContent(
  current: string | undefined,
  state: 'absent' | 'complete' | 'missing',
  body: string,
): string {
  return state === 'complete' && current !== undefined
    ? TRACKED_REGION.inject(current, body)
    : TRACKED_REGION.append(current ?? '', body);
}

/** Names the write that a target's state calls for. */
function chooseAction(state: 'absent' | 'complete' | 'missing'): PlannedTrackedTarget['action'] {
  if (state === 'complete') {
    return 'inject';
  }
  return state === 'missing' ? 'create' : 'append';
}

/** Describes why a fragment does not name exactly one heading in `content`, or returns `undefined` when it does. */
function describeFragmentProblem(fragment: string, content: string): string | undefined {
  const matches = collectHeadingSlugs(normalizeForAnchorScan(content)).get(fragment) ?? 0;
  if (matches === 0) {
    return 'whose fragment does not name any heading in that file';
  }
  return matches > 1 ? `whose fragment names ${matches} headings in that file` : undefined;
}

/** Describes why one link target does not resolve in the checkout, or returns `undefined` when it does. */
async function describeLinkProblem(
  target: string,
  content: string,
  hostPath: string,
  projectRoot: string,
  git: AgentsGit,
): Promise<string | undefined> {
  if (target.startsWith('#')) {
    return describeFragmentProblem(target.slice(1), content);
  }
  if (target.startsWith('/') || target.startsWith('~')) {
    return 'an absolute path, which resolves on one machine rather than in the checkout';
  }
  // A template variable is reported by the harness-bound check, with the rulebook that contains it.
  if (target.startsWith('{')) {
    return undefined;
  }
  return await findLinkProblem(target, hostPath, projectRoot, git);
}

/**
 * Reports each value in a rulebook body that only a harness render can fill: a harness restriction, which a file read
 * by every harness cannot honor, and each template variable or invocation token outside code, which the verbatim body
 * would otherwise contain as dead text.
 */
function findHarnessBoundDefects(
  rulebook: ResolvedRulebook,
  body: string,
  declared: DeclaredTrackedGuidance,
  hostPath: string,
): ReadonlyArray<ContentDefect> {
  const problems: Array<string> = [];
  if (rulebook.targetHarnesses !== undefined) {
    problems.push(`declares \`supported-harnesses: [${rulebook.targetHarnesses.join(', ')}]\``);
  }
  const scanned = normalizeForAnchorScan(body);
  const variables = new Set(scanned.match(TEMPLATE_VARIABLE_REGEX));
  if (variables.size > 0) {
    problems.push(`contains the template variable(s) ${[...variables].join(', ')}`);
  }
  const tokens = new Set(
    locateInvocationTokens(scanned).map((token) => `{${token.kind}${token.optional ? '?' : ''}:${token.slug}}`),
  );
  if (tokens.size > 0) {
    problems.push(`contains the invocation token(s) ${[...tokens].join(', ')}`);
  }
  return problems.map((problem) => ({
    file: hostPath,
    kind: 'render',
    detail:
      `Rulebook "${rulebook.slug}", rendered verbatim into ${declared.path} by ${declared.declaredIn}, ${problem}, ` +
      'which only a harness render can fill. Remove it from the rulebook, or render another rulebook there.',
  }));
}

/** Describes why a relative link target does not resolve in the checkout, or returns `undefined` when it does. */
async function findLinkProblem(
  target: string,
  hostPath: string,
  projectRoot: string,
  git: AgentsGit,
): Promise<string | undefined> {
  const hashIndex = target.indexOf('#');
  const filePart = hashIndex === -1 ? target : target.slice(0, hashIndex);
  const fragment = hashIndex === -1 ? '' : target.slice(hashIndex + 1);
  const file = path.resolve(path.dirname(hostPath), filePart);
  const relative = path.relative(projectRoot, file);
  if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    return 'which leaves the repository';
  }
  if (!existsSync(file)) {
    return 'whose file is not present in the checkout';
  }
  if ((await git.checkIgnored(projectRoot, file)) === true) {
    return 'whose file git ignores, so a checkout does not contain it';
  }
  if (fragment === '') {
    return undefined;
  }
  if (!file.endsWith('.md')) {
    return 'whose fragment names a heading in a file that is not Markdown';
  }
  return describeFragmentProblem(fragment, await readFile(file, 'utf8'));
}

/**
 * Reports each link in the rendered region body that does not resolve in the checkout. A relative target resolves
 * against the tracked file's directory, and a fragment-only target against the file as it will be written. A URL
 * resolves outside the checkout and passes; an absolute or home-anchored path names one machine and fails.
 */
async function findUnresolvableLinkDefects(
  body: string,
  content: string,
  hostPath: string,
  projectRoot: string,
  git: AgentsGit,
): Promise<ReadonlyArray<ContentDefect>> {
  const defects: Array<ContentDefect> = [];
  const seen = new Set<string>();
  for (const match of normalizeForAnchorScan(body).matchAll(MARKDOWN_LINK_REGEX)) {
    const target = match[2]?.trim().split(/\s/, 1)[0];
    if (target === undefined || target === '' || seen.has(target) || URL_SCHEME_REGEX.test(target)) {
      continue;
    }
    seen.add(target);
    const problem = await describeLinkProblem(target, content, hostPath, projectRoot, git);
    if (problem !== undefined) {
      defects.push({ file: hostPath, kind: 'link', detail: `Links to \`${target}\`, ${problem}.` });
    }
  }
  return defects;
}

/**
 * Plans the removal of each tracked region that the declaration no longer names, found by searching the repository's
 * Markdown files for the region's open marker. A file that only mentions the marker in prose does not contain a
 * region and is left alone. Outside a git repository the search cannot answer, and nothing is retracted.
 */
async function planRetractions(
  projectRoot: string,
  declaredPaths: ReadonlySet<string>,
  git: AgentsGit,
  defects: Array<ContentDefect>,
): Promise<ReadonlyArray<PlannedTrackedRetraction>> {
  const candidates = (await git.listFilesContaining(projectRoot, TRACKED_REGION.openMarker)) ?? [];
  const retractions: Array<PlannedTrackedRetraction> = [];
  for (const candidate of candidates) {
    const relativePath = path.posix.normalize(candidate.split(path.sep).join('/'));
    if (!relativePath.endsWith('.md') || declaredPaths.has(relativePath)) {
      continue;
    }
    const hostPath = path.join(projectRoot, relativePath);
    const current = await readCurrent(hostPath);
    if (current === undefined) {
      continue;
    }
    const state = TRACKED_REGION.classify(current);
    if (state === 'malformed') {
      defects.push({
        file: hostPath,
        kind: 'target',
        detail:
          'Refusing to retract tracked guidance from a file with a damaged codeassembly-tracked region (an ' +
          'unmatched marker, or more than one region). Repair the markers, then re-run.',
      });
    } else if (state === 'complete') {
      const remaining = TRACKED_REGION.remove(current);
      retractions.push({ relativePath, hostPath, content: remaining.trim() === '' ? undefined : remaining });
    }
  }
  return retractions;
}

/** Reads a host's content, or returns `undefined` when the file does not exist. */
async function readCurrent(hostPath: string): Promise<string | undefined> {
  try {
    return await readFile(hostPath, 'utf8');
  } catch (error: unknown) {
    if (isMissingFile(error)) {
      return undefined;
    }
    throw error;
  }
}

/**
 * Renders the region body of one target: the generated-region note, then one sentinel block per rulebook in
 * declaration order, each containing the rulebook's body with only its guidance-hook declarations removed. Adds a
 * defect for each rulebook that does not resolve or that only a harness render could fill.
 */
async function renderTrackedBody(
  declared: DeclaredTrackedGuidance,
  hostPath: string,
  resolver: SourceResolver,
  defects: Array<ContentDefect>,
): Promise<string> {
  let blocks = '';
  for (const slug of declared.rulebooks) {
    let rulebook: ResolvedRulebook;
    let body: string;
    try {
      rulebook = await resolveRulebook(slug, resolver);
      body = stripGuidanceHooks(rulebook.body, path.relative(rulebook.contentRoot, rulebook.srcPath));
    } catch (error: unknown) {
      defects.push({
        file: declared.declaredIn,
        kind: 'resolution',
        detail: `\`tracked-guidance\` renders rulebook "${slug}" into ${declared.path}: ${describeError(error)}`,
      });
      continue;
    }
    defects.push(...findHarnessBoundDefects(rulebook, body, declared, hostPath));
    blocks = injectRulebook(blocks, slug, body, rulebook.version);
  }
  return `${TRACKED_REGION_NOTE}\n${blocks}`;
}

// endregion | Helpers
