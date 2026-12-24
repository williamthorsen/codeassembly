import { describe, expect, it } from 'vitest';

import { stripSourceOnlyFrontmatter } from '../source-only-frontmatter.ts';

describe(stripSourceOnlyFrontmatter, () => {
  it('removes a block `dependencies:` mapping with its indented lines', () => {
    const source = [
      '---',
      'name: canary',
      'dependencies:',
      '  skills:',
      '    - save-artifact',
      '  rulebooks: [shell-conventions]',
      'description: Canary skill',
      '---',
      '',
      '# Canary',
      '',
    ].join('\n');

    expect(stripSourceOnlyFrontmatter(source)).toBe('---\nname: canary\ndescription: Canary skill\n---\n\n# Canary\n');
  });

  it.each([
    ['scalar', 'supported-harnesses: claude'],
    ['flow', 'supported-harnesses: [claude, rovo]'],
    ['block', 'supported-harnesses:\n  - claude\n  - rovo'],
    ['unindented block', 'supported-harnesses:\n- claude\n- rovo'],
  ])('removes a %s `supported-harnesses:` value', (_form, declaration) => {
    const source = `---\nname: canary\n${declaration}\npublishes-branch: false\n---\n\n# Canary\n`;

    expect(stripSourceOnlyFrontmatter(source)).toBe('---\nname: canary\npublishes-branch: false\n---\n\n# Canary\n');
  });

  it('removes every source-only key and keeps the other lines in their order', () => {
    const source = [
      '---',
      'name: canary',
      'supported-harnesses: [claude]',
      'delegate:',
      '  slot: create-ticket',
      '  platform: github',
      'dependencies:',
      '  skills: [save-artifact]',
      'publishes-branch: false',
      '---',
      '# Canary',
    ].join('\n');

    expect(stripSourceOnlyFrontmatter(source)).toBe(
      [
        '---',
        'name: canary',
        'delegate:',
        '  slot: create-ticket',
        '  platform: github',
        'publishes-branch: false',
        '---',
        '# Canary',
      ].join('\n'),
    );
  });

  it('returns content without a source-only key unchanged', () => {
    const source = '---\nname: canary\ndescription:   spaced  \n---\n\n# Canary\n';

    expect(stripSourceOnlyFrontmatter(source)).toBe(source);
  });

  it('leaves a longer key that ends in a source-only key alone', () => {
    const source = '---\nname: canary\nx-dependencies: [a]\n---\n\n# Canary\n';

    expect(stripSourceOnlyFrontmatter(source)).toBe(source);
  });

  it('leaves a source-only key that appears only in the body alone', () => {
    const source = '---\nname: canary\n---\n\ndependencies:\n  skills: [a]\n';

    expect(stripSourceOnlyFrontmatter(source)).toBe(source);
  });
});
