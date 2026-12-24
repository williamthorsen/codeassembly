import { type DelegateCatalog, fillDelegateSlots } from './delegate-slots.ts';
import { mergeFrontmatter } from './frontmatter-merger.ts';
import { assertFilledAnchorsResolve, fillGuidanceHooks, type GuidanceHookFills } from './guidance-hooks.ts';
import { rewriteInvocationTokens, type RulebookInvocationCatalog } from './invocation-tokens.ts';
import {
  type ResolveLinkAnchor,
  rewriteMarkdownPaths,
  rewriteSkillsReferences,
  rewriteTemplateVariables,
  type TemplateVariables,
} from './path-rewriter.ts';
import { stripSourceOnlyFrontmatter } from './source-only-frontmatter.ts';
import { injectDeclaredRulebooks } from './subagent-rulebook-injection.ts';
import { rewriteToolNames } from './tool-name-rewriter.ts';

/** The harness-specific inputs on which a subagent render depends, resolved once per harness by the caller. */
export interface SubagentRenderContext extends TemplateVariables {
  /** Raw harness overlay YAML, feeding the frontmatter `_defaults`/per-agent merge. */
  readonly overlayYaml: string;
  /** The subagent file's path relative to the subagents tree root, anchoring relative Markdown link rewrites. */
  readonly fileRelPath: string;
  /** Content-relative source path (e.g. `subagents/canary.md`) used only as the unmapped-tool error reference. */
  readonly sourceLabel: string;
  /** Maps a resolved Markdown link target, relative to the content root, to the path at which it deploys. */
  readonly anchor: ResolveLinkAnchor;
  /** Sigil prefixed to a rendered `{skill:<slug>}` invocation token (e.g. `/` for Claude). */
  readonly skillSigil: string;
  /** Sigil prefixed to a rendered `{subagent:<slug>}` invocation token (empty on both current harnesses). */
  readonly subagentSigil: string;
  /**
   * The deployed rulebooks that a `{rulebook:<slug>}` token may address. Required rather than optional: Every pass
   * that renders a subagent resolves a declaration, since `install` deploys none.
   */
  readonly rulebooks: RulebookInvocationCatalog;
  /**
   * Guidance bound to each hook that the subagent's body may declare. Absent for every caller that doesn't
   * resolve a declaration (`install` and `validate`), so that the transform strips every hook directive from their
   * output.
   */
  readonly guidanceHookFills?: GuidanceHookFills | undefined;
  /** The deployed delegates that a delegate slot in the subagent's body may render. */
  readonly delegates?: DelegateCatalog | undefined;
}

/**
 * Renders a subagent's harness-specific deployed body from its include-expanded source: resolves guidance-hook
 * declarations, fills delegate slots, compiles any `rulebooks:` injection into `skills:`, strips the source-only
 * frontmatter keys, merges the harness overlay frontmatter, rewrites `{tool:NAME}` placeholders, rewrites relative
 * Markdown links, then expands template variables.
 *
 * The injection precedes the overlay merge, so that the overlay takes precedence in the deployed frontmatter and its
 * line-based replacement runs over the re-serialized text rather than being undone by it. Pure string in,
 * marker-free string out: Both `install` and `sync` compose ownership/provenance marking around it. In-body anchors
 * are validated on the resolved text, ahead of every rewrite, so that the verdict holds for every harness and a
 * collision between host and bound guidance is caught.
 *
 * This function resolves hooks, rather than the caller beside its include expansion, so that every path that renders
 * a subagent body passes through them. The fill precedes the frontmatter merge, and a directive written inside the
 * frontmatter block fails rather than splicing prose into YAML.
 *
 * `anchor` and `homeDir` are distinct fields because they answer different questions: The anchor places a link
 * target, or a `{harness_home_dir}/skills/` reference, in whichever tree deploys it, while `homeDir` expands every
 * other `{harness_home_dir}` token, which names the harness home.
 */
export function renderSubagentForHarness(expandedSource: string, context: SubagentRenderContext): string {
  const { overlayYaml, harnessId, fileRelPath, sourceLabel, anchor, skillSigil, subagentSigil, rulebooks } = context;
  const filled = fillGuidanceHooks(expandedSource, context.guidanceHookFills, sourceLabel);
  assertFilledAnchorsResolve(filled, sourceLabel);
  const slotted = fillDelegateSlots(filled.content, context.delegates, skillSigil, sourceLabel);
  const injected = injectDeclaredRulebooks(slotted, rulebooks, sourceLabel);
  const merged = mergeFrontmatter(stripSourceOnlyFrontmatter(injected), overlayYaml);
  const rewrittenTools = rewriteToolNames(merged, harnessId, sourceLabel);
  const rewrittenInvocations = rewriteInvocationTokens(
    rewrittenTools,
    { skillSigil, subagentSigil },
    sourceLabel,
    rulebooks,
  );
  const rewrittenPaths = rewriteSkillsReferences(
    rewriteMarkdownPaths(rewrittenInvocations, fileRelPath, anchor),
    (target) => anchor(`skills/${target}`),
  );
  return rewriteTemplateVariables(rewrittenPaths, context);
}
