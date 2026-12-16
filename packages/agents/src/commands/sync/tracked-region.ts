import { normalizeForAnchorScan } from '../../lib/anchor-resolution.ts';
import { createGuidanceRegion, type GuidanceRegionState } from '../../lib/guidance-region.ts';
import { removeAllRulebooks } from '../../lib/sentinel-inliner.ts';

/** The region in a tracked file that `sync` owns, delimited by `codeassembly-tracked` markers. */
export const TRACKED_REGION = createGuidanceRegion('codeassembly-tracked');

/**
 * Classifies the tracked region of `content` as written and as a reader sees it, with fenced code blanked. The two
 * differ when a fence shows the markers as an example, which the region transforms cannot tell from the real region.
 */
export function classifyTrackedRegion(content: string): {
  readonly raw: GuidanceRegionState;
  readonly outsideFences: GuidanceRegionState;
} {
  return {
    raw: TRACKED_REGION.classify(content),
    outsideFences: TRACKED_REGION.classify(normalizeForAnchorScan(content)),
  };
}

/** Removes every rulebook sentinel block outside the tracked region of `content`, leaving the region as it is. */
export function removeRulebookBlocksOutsideTrackedRegion(content: string): string {
  const region = TRACKED_REGION.locate(content);
  return region === undefined
    ? removeAllRulebooks(content)
    : removeAllRulebooks(content.slice(0, region.start)) +
        content.slice(region.start, region.end) +
        removeAllRulebooks(content.slice(region.end));
}
