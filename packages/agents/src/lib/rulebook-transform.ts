import path from 'node:path';

import { assertAnchorsResolve } from './anchor-resolution.ts';
import { fillDelegateSlots } from './delegate-slots.ts';
import { stripGuidanceHooks } from './guidance-hooks.ts';
import {
  extractInvocationEdges,
  resolveRulebookToken,
  rewriteInvocationTokens,
  type RulebookInvocationCatalog,
} from './invocation-tokens.ts';
import {
  listRewritableLinkTargets,
  type ResolveLinkAnchor,
  rewriteMarkdownPaths,
  rewriteSkillsReferences,
  rewriteTemplateVariables,
  type TemplateVariables,
} from './path-rewriter.ts';
import type { HarnessId } from './types.ts';

/** The per-harness inputs on which a rulebook body render depends, resolved once per harness by the caller. */
export interface RulebookRenderContext extends TemplateVariables {
  /** Maps a resolved Markdown link target, relative to the content root, to the path at which it deploys. */
  readonly anchor: ResolveLinkAnchor;
  /** Sigil prefixed to a rendered `{skill:<slug>}` or `{rulebook:<slug>}` token (e.g. `/` for Claude). */
  readonly skillSigil: string;
  /** Sigil prefixed to a rendered `{subagent:<slug>}` token (empty on both current harnesses). */
  readonly subagentSigil: string;
  /** The deployed rulebooks that a `{rulebook:<slug>}` token may address, keyed by slug. */
  readonly rulebooks: RulebookInvocationCatalog;
}

/**
 * Builds one harness's rulebook render context for a rulebook owned by `supportNamespace`. Threaded rather than
 * rebuilt per call site so that every render of a rulebook body for one harness uses the same anchor.
 */
export type ResolveRulebookContext = (harnessId: HarnessId, supportNamespace: string) => RulebookRenderContext;

/**
 * Content-root-relative directory in which a rulebook source lives. Anchoring the rewrite here lets a rulebook
 * address a sibling tree the way its own source tree is laid out.
 */
const RULEBOOK_SOURCE_DIR = 'guidance/rulebooks';

/**
 * Content-root children that a rulebook link target may address, because each deploys to a same-named directory
 * under every harness home. `subagents/` is excluded: A subagent definition is dispatched rather than read, so
 * a link into one is not worth authoring. `_partials/`, `collections/`, and `guidance/` never deploy as files at all.
 */
const LINKABLE_ROOTS: ReadonlyArray<string> = ['scripts', 'skills'];

/**
 * Renders one rulebook's neutral body for a single harness: Guidance-hook declarations are stripped, relative
 * Markdown links become that harness's absolute paths, invocation tokens become that harness's sigil plus the slug
 * that they invoke, and template variables expand. In-body anchors, link targets, and rulebook tokens are validated
 * after the strip, so that a reference that the delivery pipeline cannot honor fails the run instead of deploying as
 * a dead address.
 *
 * Because both delivery modes render through here, the strip covers the `consult-<slug>` skill that a rulebook
 * deploys as and the ambient region into which its body is spliced.
 *
 * `slug` anchors link rewriting: A relative target resolves against `guidance/rulebooks/<slug>.md`, matching the
 * rulebook's location in its content root, and the context's anchor maps that result to its deployed path.
 * A `{rulebook:<slug>}` token renders the deployed skill name of the rulebook that it names, which is why the context
 * includes the deployed set.
 */
export function renderRulebookBody(body: string, slug: string, context: RulebookRenderContext): string {
  // Labelled by source path, whereas the asserts below name the slug: This rejection is raised identically for skills
  // and subagents, so it identifies a rulebook the way it identifies them.
  const sourceLabel = `${RULEBOOK_SOURCE_DIR}/${slug}.md`;
  const stripped = stripGuidanceHooks(body, sourceLabel);
  // A rulebook never renders against a deployed set of delegates, so a slot in its body is rejected.
  fillDelegateSlots(stripped, undefined, context.skillSigil, sourceLabel);
  assertAnchorsResolve(stripped, sourceLabel);
  assertLinkTargetsAreDeliverable(stripped, slug);
  assertRulebookTokensResolve(stripped, slug, context.rulebooks);
  const pathRewritten = rewriteSkillsReferences(rewriteMarkdownPaths(stripped, sourceLabel, context.anchor), (target) =>
    context.anchor(`skills/${target}`),
  );
  const tokenRewritten = rewriteInvocationTokens(pathRewritten, context, sourceLabel, context.rulebooks);
  return rewriteTemplateVariables(tokenRewritten, context);
}

// region | Helpers

/**
 * Throws when any rewritable link target in `body` names a location that the delivery pipeline never creates: one
 * escaping the content root, or one rooted outside `LINKABLE_ROOTS`. Every offending target is reported together, so
 * that an author fixing a rulebook sees the whole list rather than one target per run.
 *
 * Existence is not checked here. A target resolves against the deployed tree, which unions the content of every
 * declared source. Testing it against the one content root that this rulebook came from would reject a project or
 * machine-local rulebook's link to another source's content.
 */
function assertLinkTargetsAreDeliverable(body: string, slug: string): void {
  const rejections: Array<string> = [];
  for (const target of listRewritableLinkTargets(body)) {
    const reason = describeRejection(target);
    if (reason !== undefined) {
      rejections.push(`  ${target} -- ${reason}`);
    }
  }

  if (rejections.length > 0) {
    throw new Error(
      `Rulebook "${slug}" contains ${rejections.length} unusable Markdown link target(s). A rulebook may link only ` +
        `into ${LINKABLE_ROOTS.join('/ and ')}/, the trees that deploy under every harness home:\n` +
        rejections.join('\n'),
    );
  }
}

/**
 * Throws when any `{rulebook:<slug>}` token in `body` names a rulebook that does not deploy a skill to invoke. Every
 * offending token is reported together, matching how link targets are reported, so that an author fixing a rulebook
 * sees the whole list rather than one token per run.
 */
function assertRulebookTokensResolve(body: string, slug: string, rulebooks: RulebookInvocationCatalog): void {
  const rejections: Array<string> = [];
  for (const target of extractInvocationEdges(body).rulebooks) {
    const resolution = resolveRulebookToken(target, rulebooks);
    if (resolution.kind === 'rejected') {
      rejections.push(`  {rulebook:${target}} -- it ${resolution.reason}`);
    }
  }

  if (rejections.length > 0) {
    throw new Error(
      `Rulebook "${slug}" contains ${rejections.length} unusable invocation token(s):\n${rejections.join('\n')}`,
    );
  }
}

/** Names why a link target cannot be delivered, or `undefined` when it resolves into a linkable root. */
function describeRejection(target: string): string | undefined {
  const hashIndex = target.indexOf('#');
  const pathPart = hashIndex === -1 ? target : target.slice(0, hashIndex);
  const resolved = path.posix.normalize(path.posix.join(RULEBOOK_SOURCE_DIR, pathPart));

  if (resolved === '..' || resolved.startsWith('../')) {
    return 'escapes the content root';
  }
  if (resolved.startsWith(`${RULEBOOK_SOURCE_DIR}/`)) {
    const targetSlug = path.posix.basename(resolved, '.md');
    return `names rulebook "${targetSlug}", which is invoked rather than linked: Write {rulebook:${targetSlug}} instead`;
  }
  const root = resolved.split('/', 1)[0];
  if (root === undefined || !LINKABLE_ROOTS.includes(root)) {
    return `resolves to "${resolved}", which is not under a linkable root`;
  }
  return undefined;
}

// endregion | Helpers
