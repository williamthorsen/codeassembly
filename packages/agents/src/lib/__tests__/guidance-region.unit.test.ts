import { describe, expect, it } from 'vitest';

import { createGuidanceRegion } from '../guidance-region.ts';

const region = createGuidanceRegion('codeassembly-tracked');

const BODY = '<!-- rulebook:shell -->\n# Shell\n\nQuote variables.\n<!-- /rulebook:shell -->';
const FILLED = `<!-- codeassembly-tracked:start -->\n${BODY}\n<!-- codeassembly-tracked:end -->`;

describe(createGuidanceRegion, () => {
  it('names its markers after the region', () => {
    expect(region.openMarker).toBe('<!-- codeassembly-tracked:start -->');
    expect(region.closeMarker).toBe('<!-- codeassembly-tracked:end -->');
  });

  it('creates, then injects into, a region below existing content', () => {
    const appended = region.append('# Agents\n', BODY);

    expect(appended).toBe(`# Agents\n\n${FILLED}\n`);
    expect(region.inject(appended, 'New body.')).toBe(
      '# Agents\n\n<!-- codeassembly-tracked:start -->\nNew body.\n<!-- codeassembly-tracked:end -->\n',
    );
  });

  it('locates a single region by its markers, and nothing in a damaged file', () => {
    const content = `# Agents\n\n${FILLED}\n`;
    const location = region.locate(content);

    expect(location && content.slice(location.start, location.end)).toBe(FILLED);
    expect(region.locate(`${FILLED}\n${FILLED}`)).toBeUndefined();
    expect(region.locate('# Agents\n')).toBeUndefined();
  });

  it('re-injects an identical body byte-identically', () => {
    const appended = region.append('', BODY);

    expect(region.inject(appended, BODY)).toBe(appended);
  });

  it('ignores the markers of another region', () => {
    const ambient = '<!-- codeassembly-ambient:start -->\nx\n<!-- codeassembly-ambient:end -->\n';

    expect(region.classify(ambient)).toBe('absent');
    expect(region.classify(`${ambient}\n${FILLED}\n`)).toBe('complete');
  });

  it('classifies a stray marker or a second region as malformed and refuses to inject', () => {
    const doubled = `${FILLED}\n\n${FILLED}\n`;
    const unmatched = '<!-- codeassembly-tracked:start -->\nbody\n';

    expect(region.classify(doubled)).toBe('malformed');
    expect(region.classify(unmatched)).toBe('malformed');
    expect(() => region.inject(doubled, BODY)).toThrow(/codeassembly-tracked/);
  });

  it('removes the region and rejoins the surrounding text', () => {
    expect(region.remove(`# Agents\n\n${FILLED}\n\n## Tail\n`)).toBe('# Agents\n\n## Tail\n');
    expect(region.remove(`${FILLED}\n`)).toBe('');
  });

  it('extracts and strips the region content', () => {
    expect(region.extractContent(`${FILLED}\n`)).toBe(BODY);
    expect(region.stripContent(`${FILLED}\n`)).toBe(
      '<!-- codeassembly-tracked:start -->\n<!-- codeassembly-tracked:end -->\n',
    );
  });
});
