/**
 * The codeassembly-owned ambient region within a harness guidance file (e.g. `~/.claude/CLAUDE.md`), delimited by
 * `<!-- codeassembly-ambient:start -->` / `<!-- codeassembly-ambient:end -->` markers. Its location is `install`'s
 * authority (the guidance templates contain an empty region); its content is `sync`'s (regenerated wholesale from the
 * resolved ambient rulebooks on each run). `guidance-region.ts` documents each transform.
 */

import { createGuidanceRegion, type GuidanceRegionState } from './guidance-region.ts';

/** The state of a host's ambient region. */
export type AmbientRegionState = GuidanceRegionState;

const ambientRegion = createGuidanceRegion(
  'codeassembly-ambient',
  'The guidance file does not contain an ambient region to inject into; it contains the region only once `install` has rendered it.',
);

export const AMBIENT_OPEN_MARKER = ambientRegion.openMarker;
export const AMBIENT_CLOSE_MARKER = ambientRegion.closeMarker;

/** Appends an ambient region containing `body` to `content`, which must not contain one. */
export const appendAmbientRegion = ambientRegion.append;

/** Reports whether `content` contains no ambient markers, one well-formed region, or a damaged one. */
export const classifyAmbientRegion = ambientRegion.classify;

/** Returns the ambient region's inner content, or `undefined` unless exactly one well-formed region is present. */
export const extractAmbientRegionContent = ambientRegion.extractContent;

/** True when the content contains exactly one well-formed ambient region. */
export const hasAmbientRegion = ambientRegion.has;

/** Replaces the ambient region's content with `body`; throws unless `install` has rendered a well-formed region. */
export const injectAmbientRegion = ambientRegion.inject;

/** Removes the ambient region along with its markers. */
export const removeAmbientRegion = ambientRegion.remove;

/** Empties the ambient region's content, so that hashes computed over the result ignore what `sync` wrote there. */
export const stripAmbientRegionContent = ambientRegion.stripContent;
