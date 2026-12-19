import { FENCE_REGEX } from './guidance-hooks.ts';
import { artifactTargetsHarness } from './harness.ts';
import type { HarnessId } from './types.ts';

/**
 * Recognition and filling of the `<!-- delegate-slot: <name> [<platform>, ...] -->` directive, the named slot that an
 * orchestrator body declares for the platform delegates that deploy beside it. Every function is a pure string
 * transform without filesystem access.
 *
 * The grammar mirrors the guidance-hook directive's: A directive occupies a full line, tolerates surrounding
 * whitespace, and is never recognized inline. A directive inside a fenced code block is content, so a fenced example
 * stays an example. The `delegate-slot:` token is disjoint from both the `slot:` tokens that `_partials/README.md`
 * reserves and the `guidance-hook:` directive.
 */

/** Matches a delegate-slot directive on its own line. The captured group is the payload after the colon. */
const SLOT_DIRECTIVE_REGEX = /^[ \t]*<!--[ \t]*delegate-slot:[ \t]*(.*?)[ \t]*-->[ \t]*$/;

/**
 * Matches a full-line comment whose opening token is a near-miss of `delegate-slot:`: a plural, a space or nothing for
 * the hyphen, a different case, or the token without a payload. Tested only once the directive pattern has failed.
 */
const SLOT_LIKE_REGEX = /^[ \t]*<!--[ \t]*delegate[ \t-]?slots?[ \t]*(?::[^>]*)?-->[ \t]*$/i;

/** A directive's payload: the slot name, then the bracketed platform set. */
const PAYLOAD_REGEX = /^(\S+)[ \t]+\[([^\]]*)\]$/;

/** The kebab-case, letter-led slug grammar that a slot name and a platform key must satisfy. */
const SLUG_REGEX = /^[a-z][a-z0-9-]*$/;

/** Reason a body's delegate slots were rejected, reported in error messages. */
export type DelegateSlotFailureReason =
  | 'duplicate-platform'
  | 'duplicate-slot'
  | 'empty-set'
  | 'malformed-name'
  | 'malformed-platform'
  | 'no-deployed-set'
  | 'out-of-set-delegate'
  | 'unrecognized-directive';

/**
 * The deployed delegates that a slot may render, keyed by slot name, then by platform key, to the delegate skill's
 * slug. Built per harness, so a delegate that excludes the harness is absent from it.
 */
export type DelegateCatalog = ReadonlyMap<string, ReadonlyMap<string, string>>;

/** Two or more delegates that serve one slot and platform, so that neither can fill it. */
export interface DelegateConflict {
  readonly slot: string;
  readonly platform: string;
  readonly slugs: ReadonlyArray<string>;
}

/** The slot and the platform that a delegate skill's `delegate:` frontmatter field names. */
export interface DelegateDeclaration {
  readonly slot: string;
  readonly platform: string;
}

/** A delegate-slot declaration in a body: the slot name, its platform set in render order, and its 1-based line. */
export interface DelegateSlotDeclaration {
  readonly name: string;
  readonly platforms: ReadonlyArray<string>;
  readonly lineNumber: number;
}

/**
 * Error thrown when a body's delegate-slot directives cannot be honored. Raised from the render pass, so `validate`
 * reports it as a defect and `sync` fails the run.
 */
export class DelegateSlotError extends Error {
  override readonly name = 'DelegateSlotError';
  readonly reason: DelegateSlotFailureReason;

  constructor(message: string, reason: DelegateSlotFailureReason) {
    super(message);
    this.reason = reason;
  }
}

/**
 * Indexes delegates by slot and platform, and reports each slot and platform that more than one delegate serves. A
 * conflicting pair is left out of the catalog, so that a slot never renders an arbitrary one of them.
 */
export function buildDelegateCatalog(
  delegates: ReadonlyArray<{ readonly slug: string; readonly delegate: DelegateDeclaration }>,
): { readonly catalog: DelegateCatalog; readonly conflicts: ReadonlyArray<DelegateConflict> } {
  const slugsByKey = new Map<string, Map<string, Array<string>>>();
  for (const { slug, delegate } of delegates) {
    const byPlatform = slugsByKey.get(delegate.slot) ?? new Map<string, Array<string>>();
    slugsByKey.set(delegate.slot, byPlatform);
    byPlatform.set(delegate.platform, [...(byPlatform.get(delegate.platform) ?? []), slug]);
  }

  const catalog = new Map<string, ReadonlyMap<string, string>>();
  const conflicts: Array<DelegateConflict> = [];
  for (const [slot, byPlatform] of slugsByKey) {
    const served = new Map<string, string>();
    for (const [platform, slugs] of byPlatform) {
      const [only] = slugs;
      if (slugs.length === 1 && only !== undefined) {
        served.set(platform, only);
      } else {
        conflicts.push({ slot, platform, slugs: slugs.toSorted() });
      }
    }
    catalog.set(slot, served);
  }
  return { catalog, conflicts };
}

/**
 * Builds one harness's catalog from the skills that deploy there, leaving out a skill that excludes the harness and
 * each slot and platform that more than one deployed delegate serves.
 */
export function buildHarnessDelegateCatalog(
  skills: ReadonlyArray<{
    readonly slug: string;
    readonly delegate?: DelegateDeclaration;
    readonly targetHarnesses?: ReadonlyArray<HarnessId>;
  }>,
  harnessId: HarnessId,
): DelegateCatalog {
  const delegates: Array<{ readonly slug: string; readonly delegate: DelegateDeclaration }> = [];
  for (const skill of skills) {
    if (skill.delegate !== undefined && artifactTargetsHarness(skill, harnessId)) {
      delegates.push({ slug: skill.slug, delegate: skill.delegate });
    }
  }
  return buildDelegateCatalog(delegates).catalog;
}

/**
 * Replaces every delegate-slot directive in `body` with one line per platform of its set: the platform's delegate
 * invocation, or a statement that none is deployed with an instruction to stop. Throws whatever `listDelegateSlots`
 * rejects, a directive in a body rendered without a catalog, and a catalog delegate whose platform is outside its
 * slot's set.
 */
export function fillDelegateSlots(
  body: string,
  catalog: DelegateCatalog | undefined,
  skillSigil: string,
  sourceLabel: string,
): string {
  const declarations = listDelegateSlots(body, sourceLabel);
  if (declarations.length === 0) {
    return body;
  }
  const [first] = declarations;
  if (catalog === undefined) {
    throw new DelegateSlotError(
      `Delegate slot declared where no deployed set is known: ${sourceLabel}:${first?.lineNumber ?? 0} ` +
        `slot="${first?.name ?? ''}" reason=no-deployed-set. Declare a delegate slot in a skill or subagent body.`,
      'no-deployed-set',
    );
  }

  const byLine = new Map(declarations.map((declaration) => [declaration.lineNumber, declaration]));
  return body
    .split('\n')
    .map((line, index) => {
      const declaration = byLine.get(index + 1);
      return declaration === undefined
        ? line
        : renderSlot(declaration, catalog.get(declaration.name), skillSigil, sourceLabel);
    })
    .join('\n');
}

/**
 * Collects every delegate slot that `body` declares outside a fenced code block, in source order. Throws
 * `DelegateSlotError` for a near-miss directive, a malformed name or platform key, an empty set, a platform listed
 * twice, and a slot declared twice, each anchored to `sourceLabel` and the offending line.
 */
export function listDelegateSlots(body: string, sourceLabel: string): ReadonlyArray<DelegateSlotDeclaration> {
  const declarations: Array<DelegateSlotDeclaration> = [];
  const firstLineByName = new Map<string, number>();
  let openFence: string | undefined;

  for (const [index, line] of body.split('\n').entries()) {
    const fence = FENCE_REGEX.exec(line)?.[1];
    if (openFence !== undefined) {
      if (fence !== undefined && fence[0] === openFence[0] && fence.length >= openFence.length) {
        openFence = undefined;
      }
      continue;
    }
    if (fence !== undefined) {
      openFence = fence;
      continue;
    }

    const lineNumber = index + 1;
    const where = `${sourceLabel}:${lineNumber}`;
    const payload = SLOT_DIRECTIVE_REGEX.exec(line)?.[1];
    if (payload === undefined) {
      if (SLOT_LIKE_REGEX.test(line)) {
        throw new DelegateSlotError(
          `Line resembles the delegate-slot directive but does not match its shape: ${where} line="${line.trim()}" ` +
            'reason=unrecognized-directive. The directive is `<!-- delegate-slot: name [platform, ...] -->`.',
          'unrecognized-directive',
        );
      }
      continue;
    }

    const declaration = parsePayload(payload, where, lineNumber);
    const firstLine = firstLineByName.get(declaration.name);
    if (firstLine !== undefined) {
      throw new DelegateSlotError(
        `Delegate slot declared twice: ${where} slot="${declaration.name}" firstDeclaredAt=${firstLine} ` +
          'reason=duplicate-slot',
        'duplicate-slot',
      );
    }
    firstLineByName.set(declaration.name, lineNumber);
    declarations.push(declaration);
  }

  return declarations;
}

// region | Helpers

/** Parses a directive's payload into a declaration, throwing on every grammar violation. */
function parsePayload(payload: string, where: string, lineNumber: number): DelegateSlotDeclaration {
  const match = PAYLOAD_REGEX.exec(payload);
  const name = match?.[1];
  const list = match?.[2];
  if (name === undefined || list === undefined) {
    throw new DelegateSlotError(
      `Delegate-slot directive does not match its shape: ${where} payload="${payload}" ` +
        'reason=unrecognized-directive. The directive is `<!-- delegate-slot: name [platform, ...] -->`.',
      'unrecognized-directive',
    );
  }
  if (!SLUG_REGEX.test(name)) {
    throw new DelegateSlotError(
      `Delegate-slot directive names a malformed slot: ${where} slot="${name}" reason=malformed-name. ` +
        'A slot name is kebab-case and letter-led.',
      'malformed-name',
    );
  }

  const platforms = list
    .split(',')
    .map((key) => key.trim())
    .filter((key) => key !== '');
  if (platforms.length === 0) {
    throw new DelegateSlotError(
      `Delegate slot declares an empty platform set: ${where} slot="${name}" reason=empty-set`,
      'empty-set',
    );
  }
  const seen = new Set<string>();
  for (const platform of platforms) {
    if (!SLUG_REGEX.test(platform)) {
      throw new DelegateSlotError(
        `Delegate slot names a malformed platform key: ${where} slot="${name}" platform="${platform}" ` +
          'reason=malformed-platform. A platform key is kebab-case and letter-led.',
        'malformed-platform',
      );
    }
    if (seen.has(platform)) {
      throw new DelegateSlotError(
        `Delegate slot lists a platform twice: ${where} slot="${name}" platform="${platform}" ` +
          'reason=duplicate-platform',
        'duplicate-platform',
      );
    }
    seen.add(platform);
  }

  return { name, platforms, lineNumber };
}

/** Renders one slot as one line per platform of its set, in set order. */
function renderSlot(
  declaration: DelegateSlotDeclaration,
  served: ReadonlyMap<string, string> | undefined,
  skillSigil: string,
  sourceLabel: string,
): string {
  const delegates = served ?? new Map<string, string>();
  for (const [platform, slug] of delegates) {
    if (!declaration.platforms.includes(platform)) {
      throw new DelegateSlotError(
        `Delegate serves a platform outside its slot's set: ${sourceLabel}:${declaration.lineNumber} ` +
          `slot="${declaration.name}" platform="${platform}" delegate="${slug}" ` +
          `set="${declaration.platforms.join(', ')}" reason=out-of-set-delegate`,
        'out-of-set-delegate',
      );
    }
  }
  return declaration.platforms
    .map((platform) => {
      const slug = served?.get(platform);
      return slug === undefined
        ? `- \`${platform}\`: No delegate is deployed for this platform. Stop, and report that no \`${platform}\` ` +
            'delegate is deployed.'
        : `- \`${platform}\`: ${skillSigil}${slug}`;
    })
    .join('\n');
}

// endregion | Helpers
