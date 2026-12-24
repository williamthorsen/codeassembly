import { parseFrontmatter } from './frontmatter-merger.ts';
import { SUPPORTED_HARNESSES_KEY } from './harness.ts';

/**
 * The frontmatter keys that the deploy pass reads from a skill's or a subagent's source and that no harness reads:
 * `dependencies` resolves the deploy closure, and `supported-harnesses` narrows which harnesses receive the artifact.
 * A key belongs here only when nothing reads it from deployed output, because generated output must not contain an
 * instruction that has already been applied, which a reader cannot tell from a live one.
 */
export const SOURCE_ONLY_FRONTMATTER_KEYS: ReadonlyArray<string> = ['dependencies', SUPPORTED_HARNESSES_KEY];

/**
 * Matches the frontmatter line of any source-only key. Anchored at line start and closed by the colon, which keeps it
 * from matching a longer key that ends in the same word.
 */
const SOURCE_ONLY_KEY_LINE = new RegExp(String.raw`^(?:${SOURCE_ONLY_FRONTMATTER_KEYS.join('|')})\s*:`);

/**
 * Removes every source-only key from a file's frontmatter, dropping each key line and the block-continuation lines
 * beneath it. Every other line is kept byte for byte, and content that does not declare any source-only key is
 * returned unchanged.
 */
export function stripSourceOnlyFrontmatter(content: string): string {
  const { lines, body } = parseFrontmatter(content);
  if (lines.every((line) => !SOURCE_ONLY_KEY_LINE.test(line))) {
    return content;
  }

  const kept: Array<string> = [];
  let skippingBlock = false;
  for (const line of lines) {
    if (skippingBlock) {
      // A block sequence may sit at the key's own indentation, so a `- ` line also continues the value.
      if ((/^\s/.test(line) && line.trim() !== '') || /^-(?:\s|$)/.test(line)) {
        continue;
      }
      skippingBlock = false;
    }
    if (SOURCE_ONLY_KEY_LINE.test(line)) {
      skippingBlock = true;
      continue;
    }
    kept.push(line);
  }
  return `---\n${kept.join('\n')}\n---\n${body}`;
}
