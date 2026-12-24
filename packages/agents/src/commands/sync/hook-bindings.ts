import { artifactTargetsHarness } from '../../lib/harness.ts';
import { indexRulebooksBySlug, type ResolvedRulebook } from '../../lib/rulebook-deploy.ts';
import type { HarnessId } from '../../lib/types.ts';

/**
 * Collects every disagreement between the rulebooks bound by a declaration and the delivery that those rulebooks
 * declare. The function does not throw on a disagreement: Each is reported to the reader as a line, because a binding
 * and a `delivery` are written by different people and a run whose output is correct must not fail over their
 * disagreement.
 *
 * Order is fixed so that both reports render alike: The bound findings follow the bindings in declaration order, each
 * hook's own finding ahead of its rulebooks', and the unbound ones follow `resolved`, whose order the closure walk
 * fixes.
 */
export function findGuidanceHookAdvisories(
  bindings: ReadonlyMap<string, ReadonlyArray<string>>,
  resolved: ReadonlyArray<ResolvedRulebook>,
  declaredHooks: ReadonlySet<string>,
): ReadonlyArray<GuidanceHookAdvisory> {
  const bySlug = indexRulebooksBySlug(resolved);
  const advisories: Array<GuidanceHookAdvisory> = [];
  const boundSlugs = new Set<string>();
  const declaredHookNames = [...declaredHooks].toSorted();

  for (const [hook, slugs] of bindings) {
    // Reported once for the hook rather than per rulebook: The binding delivers nothing, whatever it names.
    if (!declaredHooks.has(hook)) {
      advisories.push({ kind: 'bound-unreached', hook, declaredHooks: declaredHookNames });
    }
    for (const slug of slugs) {
      boundSlugs.add(slug);
      const rulebook = readBoundRulebook(bySlug, slug, hook);
      if (!rulebook.hook) {
        advisories.push({ kind: 'bound-undeclared', slug, hook });
      }
    }
  }

  for (const rulebook of resolved) {
    // Measured against every hook's bindings at once: A rulebook bound anywhere is delivered by a hook, as it declares.
    if (rulebook.hook && !boundSlugs.has(rulebook.slug)) {
      advisories.push({ kind: 'declared-unbound', slug: rulebook.slug });
    }
  }

  return advisories;
}

/**
 * A disagreement between what a declaration's guidance-hook bindings do and what they find: a rulebook whose
 * `delivery` does not match the binding, or a hook not declared by any body. Every kind is advisory: A rulebook's
 * delivery is written by its author and a binding by its consumer, so a mismatch is not always the consumer's to fix
 * and never fails their run.
 *
 * `bound-unreached` is keyed on the hook rather than a rulebook, because one mistyped hook name leaves every
 * rulebook bound under it undelivered at once. It lists the declared hooks, ordered by name, for the reader to
 * compare the bound name against.
 */
export type GuidanceHookAdvisory =
  | { readonly kind: 'bound-undeclared'; readonly slug: string; readonly hook: string }
  | { readonly kind: 'bound-unreached'; readonly hook: string; readonly declaredHooks: ReadonlyArray<string> }
  | { readonly kind: 'declared-unbound'; readonly slug: string };

/** A guidance hook declared by a deployed body, and the slugs of the rulebooks that fill it; empty when none does. */
export interface GuidanceHookResolution {
  readonly hook: string;
  readonly slugs: ReadonlyArray<string>;
}

/**
 * Lists each guidance hook declared by the run's deployed bodies, ordered by name, with the bound rulebooks that fill
 * it in binding order. A bound rulebook fills a hook when it resolved and deploys to at least one targeted harness,
 * the conditions under which `buildGuidanceHookFills` renders it into some harness's fill.
 */
export function listGuidanceHookResolutions(
  bindings: ReadonlyMap<string, ReadonlyArray<string>>,
  resolved: ReadonlyArray<ResolvedRulebook>,
  declaredHooks: ReadonlySet<string>,
  harnessIds: ReadonlyArray<HarnessId>,
): ReadonlyArray<GuidanceHookResolution> {
  const bySlug = indexRulebooksBySlug(resolved);
  return [...declaredHooks].toSorted().map((hook) => ({
    hook,
    slugs: (bindings.get(hook) ?? []).filter((slug) => {
      const rulebook = bySlug.get(slug);
      return rulebook !== undefined && harnessIds.some((harnessId) => artifactTargetsHarness(rulebook, harnessId));
    }),
  }));
}

// region | Helpers

/**
 * Returns the resolved rulebook that a binding names. A binding seeds the closure, so its absence here is a defect in
 * this command rather than in what the user declared, and it is reported as one.
 */
function readBoundRulebook(
  bySlug: ReadonlyMap<string, ResolvedRulebook>,
  slug: string,
  hook: string,
): ResolvedRulebook {
  const rulebook = bySlug.get(slug);
  if (rulebook === undefined) {
    throw new Error(`Rulebook "${slug}", bound to guidance hook "${hook}", is not in the deploy closure.`);
  }
  return rulebook;
}

// endregion | Helpers
