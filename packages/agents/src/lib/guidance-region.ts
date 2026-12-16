/**
 * Idempotent management of one codeassembly-owned region within a Markdown guidance file, delimited by
 * `<!-- <name>:start -->` / `<!-- <name>:end -->` marker lines. Every function is a pure string transform that does not
 * access the filesystem, and every one depends on the host containing at most one region of its name.
 */

/** The state of a host's region: no markers at all, exactly one well-formed region, or anything else. */
export type GuidanceRegionState = 'absent' | 'complete' | 'malformed';

/** The transforms over one named region, as `createGuidanceRegion` builds them. */
export interface GuidanceRegion {
  readonly closeMarker: string;
  readonly openMarker: string;
  /**
   * Appends a region containing `body` to `content`, separated from any existing text by a blank line. Content that
   * is blank yields the region alone. The caller must have established that `content` does not contain a region:
   * Appending to content that already contains one produces a malformed host.
   */
  readonly append: (content: string, body: string) => string;
  /**
   * Reports whether `content` doesn't contain any markers, contains exactly one well-formed region, or contains a
   * region that a transform must not touch. Malformed covers an unmatched marker, a close marker preceding its open,
   * and any duplication: two regions, or a stray marker beside a well-formed one. Each of those either destroys text
   * on the next injection or leaves a second region permanently stale, so the caller must repair the host rather than
   * write to it.
   */
  readonly classify: (content: string) => GuidanceRegionState;
  /**
   * Returns the region's inner content without surrounding newlines (an empty string for an empty region), or
   * `undefined` unless exactly one well-formed region is present, so that a caller preserving region content cannot
   * copy text that the region does not own.
   */
  readonly extractContent: (content: string) => string | undefined;
  /**
   * Returns the offsets of the region's first and last characters, markers included, or `undefined` unless exactly one
   * well-formed region is present, so that a caller can transform the text around the region without touching it.
   */
  readonly locate: (content: string) => { readonly start: number; readonly end: number } | undefined;
  /** True when the content contains exactly one well-formed region. */
  readonly has: (content: string) => boolean;
  /**
   * Replaces the region's content with `body`, keeping the markers. Throws unless exactly one well-formed region is
   * present, because a malformed region's replacement span includes text that the region does not own. Re-injecting
   * an identical body yields byte-identical content.
   */
  readonly inject: (content: string, body: string) => string;
  /**
   * Removes the region along with its markers, closing the gap that it leaves: Text on either side is rejoined by a
   * single blank line, and content containing nothing but the region yields the empty string. Content without a
   * complete region is returned unchanged.
   */
  readonly remove: (content: string) => string;
  /** Empties the region's content, keeping the markers. Content without a complete region is returned unchanged. */
  readonly stripContent: (content: string) => string;
}

/**
 * Builds the transforms over the region whose markers are named `name`, such as `codeassembly-ambient`.
 * `missingRegionMessage` replaces the error that `inject` raises on a host without a well-formed region, so that the
 * error can name the remedy for that region.
 */
export function createGuidanceRegion(name: string, missingRegionMessage?: string): GuidanceRegion {
  const openMarker = `<!-- ${name}:start -->`;
  const closeMarker = `<!-- ${name}:end -->`;
  const open = escapeRegExp(openMarker);
  const close = escapeRegExp(closeMarker);

  // Anchored and lazy, so on content containing a stray marker above a well-formed region it matches from the stray
  // marker through the region's close marker: Replacing that match discards every line between them.
  const regionPattern = new RegExp(String.raw`^${open}\n([\s\S]*?)^${close}[ \t]*$`, 'm');
  // Anchored like `regionPattern`, so that a marker matched here is one that could take part in a region match, while
  // a mention inside prose (indented, or inline) is not mistaken for one.
  const openMarkerLine = new RegExp(`^${open}$`, 'gm');
  const closeMarkerLine = new RegExp(String.raw`^${close}[ \t]*$`, 'gm');

  function renderRegion(body: string): string {
    const trimmed = body.replace(/\n+$/, '');
    return trimmed === '' ? `${openMarker}\n${closeMarker}` : `${openMarker}\n${trimmed}\n${closeMarker}`;
  }

  function classify(content: string): GuidanceRegionState {
    const openCount = countMatches(content, openMarkerLine);
    const closeCount = countMatches(content, closeMarkerLine);
    if (openCount === 0 && closeCount === 0) {
      return 'absent';
    }
    return openCount === 1 && closeCount === 1 && regionPattern.test(content) ? 'complete' : 'malformed';
  }

  function has(content: string): boolean {
    return classify(content) === 'complete';
  }

  return {
    closeMarker,
    openMarker,
    append(content, body) {
      const region = `${renderRegion(body)}\n`;
      return content.trim() === '' ? region : `${content.replace(/\n*$/, '\n')}\n${region}`;
    },
    classify,
    extractContent(content) {
      const match = has(content) ? regionPattern.exec(content) : null;
      return match === null ? undefined : (match[1] ?? '').replace(/\n+$/, '');
    },
    has,
    locate(content) {
      const match = has(content) ? regionPattern.exec(content) : null;
      return match === null ? undefined : { start: match.index, end: match.index + match[0].length };
    },
    inject(content, body) {
      if (!has(content)) {
        throw new Error(
          missingRegionMessage ?? `The guidance file does not contain a well-formed \`${name}\` region to inject into.`,
        );
      }
      // Replace via a function so that `$`-sequences in the body are not treated as replacement patterns.
      return content.replace(regionPattern, () => renderRegion(body));
    },
    remove(content) {
      const match = has(content) ? regionPattern.exec(content) : null;
      if (match === null) {
        return content;
      }
      const before = content.slice(0, match.index).replace(/\s+$/, '');
      const after = content
        .slice(match.index + match[0].length)
        .replace(/^\s+/, '')
        .replace(/\s+$/, '');
      const joined = before === '' || after === '' ? `${before}${after}` : `${before}\n\n${after}`;
      return joined === '' ? '' : `${joined}\n`;
    },
    stripContent(content) {
      return has(content) ? content.replace(regionPattern, () => renderRegion('')) : content;
    },
  };
}

// region | Helpers

/** Counts the anchored marker lines matched by `pattern`, which must be global so that the count covers the host. */
function countMatches(content: string, pattern: RegExp): number {
  return (content.match(pattern) ?? []).length;
}

/** Escapes `text` for literal use inside a regular expression. */
function escapeRegExp(text: string): string {
  return text.replaceAll(/[$()*+.?[\\\]^{|}]/g, String.raw`\$&`);
}

// endregion | Helpers
