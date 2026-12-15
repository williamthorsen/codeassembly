import { describe, expect, it } from 'vitest';

import { buildSourcePath, deriveSourceBasename } from '../../layout/index.ts';
import { readNoteContent } from '../../note-io/read-note.ts';
import { renderFrontmatterFields } from '../../note-io/yaml-fields.ts';
import { computeSourceDigest, renderSource } from '../../records/source.ts';
import { isSourceRecordPath, sourceFindings, type SourcesNote } from '../sources.ts';

const EXTERNAL_ID = 'email:<abc@mail.example.com>';
const CITATION = `[[${deriveSourceBasename(EXTERNAL_ID)}]]`;

describe(sourceFindings, () => {
  it('reports nothing for a valid source record cited by an assertion', () => {
    const notes = [makeSourceNote(), makeCitingNote([CITATION, 'https://example.com/terms'])];

    expect(sourceFindings(notes)).toEqual([]);
  });

  it('reports each missing required field of a source record as sources.invalid', () => {
    const note = toNote(buildSourcePath(EXTERNAL_ID), '---\nrecordType: source\n---\n\nBody');

    expect(rulesAndMessages(sourceFindings([note]))).toEqual([
      ['sources.invalid', 'missing required field: external-id'],
      ['sources.invalid', 'missing required field: author'],
      ['sources.invalid', 'missing required field: date'],
      ['sources.invalid', 'missing required field: recipients'],
      ['sources.invalid', 'missing required field: digest'],
    ]);
  });

  it('reports a source record without frontmatter as sources.invalid', () => {
    const note = toNote(buildSourcePath(EXTERNAL_ID), 'Just a document.');

    expect(sourceFindings([note]).map((finding) => finding.rule)).toEqual(['sources.invalid']);
  });

  it('reports a source record whose body changed after it was written', () => {
    const note = makeSourceNote();
    const edited = { ...note, body: `${note.body}An added line.\n` };

    expect(sourceFindings([edited]).map((finding) => finding.rule)).toEqual(['sources.body-changed']);
  });

  it('reports a source record whose file name does not derive from its external-id', () => {
    const note = {
      ...makeSourceNote(),
      relativePath: 'content/sources/renamed.md',
      path: '/kb/content/sources/renamed.md',
    };

    expect(sourceFindings([note]).map((finding) => finding.rule)).toEqual(['sources.misplaced']);
  });

  it.each([
    ['resolves to no note', [makeCitingNote(['[[source-000000000000000000000000]]'])]],
    ['names another store', [makeSourceNote(), makeCitingNote([`[[other:${deriveSourceBasename(EXTERNAL_ID)}]]`])]],
    [
      'resolves to a note outside content/sources/',
      [toNote('content/assertions/Plain.md', '---\n---\n'), makeCitingNote(['[[Plain]]'])],
    ],
    [
      'resolves to an invalid source record',
      [toNote(buildSourcePath(EXTERNAL_ID), '---\nrecordType: source\n---\n'), makeCitingNote([CITATION])],
    ],
    [
      'shares its basename with another note',
      [
        makeSourceNote(),
        toNote(`content/assertions/${deriveSourceBasename(EXTERNAL_ID)}.md`, '---\n---\n'),
        makeCitingNote([CITATION]),
      ],
    ],
  ])('reports a citation that %s', (_label, notes) => {
    const findings = sourceFindings(notes).filter((finding) => finding.rule === 'sources.citation-unresolved');

    expect(findings).toHaveLength(1);
    expect(findings[0]?.path).toBe('/kb/content/assertions/Citing.md');
  });

  it('skips a sources entry that is not a wikilink', () => {
    expect(sourceFindings([makeCitingNote(['https://example.com', 'RFC 9110'])])).toEqual([]);
  });
});

describe(isSourceRecordPath, () => {
  it('matches only paths inside content/sources/', () => {
    expect(isSourceRecordPath('content/sources/source-a.md')).toBe(true);
    expect(isSourceRecordPath('content/sources-archive/a.md')).toBe(false);
    expect(isSourceRecordPath('content/assertions/a.md')).toBe(false);
  });
});

// region | Helpers

/** Builds the note of an assertion that cites through its `sources` list. */
function makeCitingNote(sources: string[]): SourcesNote {
  return {
    path: '/kb/content/assertions/Citing.md',
    relativePath: 'content/assertions/Citing.md',
    fields: { recordType: 'assertion', title: 'Citing', sources },
    body: '\nBody.\n',
  };
}

/** Builds the note of a valid source record for {@link EXTERNAL_ID}, as the writer stores it. */
function makeSourceNote(): SourcesNote {
  const document = 'Dear all,\n\nThe terms are [[unresolvable]] and live in /Users/someone/terms.\n';
  const { fields, body } = renderSource({
    recordType: 'source',
    externalId: EXTERNAL_ID,
    date: '2026-12-01',
    author: 'sender@example.com',
    recipients: [],
    digest: computeSourceDigest(document),
    extra: {},
    document,
  });
  return toNote(buildSourcePath(EXTERNAL_ID), `---\n${renderFrontmatterFields(fields)}\n---\n${body}`);
}

/** Projects findings to their rule and message pairs. */
function rulesAndMessages(findings: readonly { rule: string; message: string }[]): [string, string][] {
  return findings.map((finding) => [finding.rule, finding.message]);
}

/** Reads raw note content at a store-relative path into a note under the store root `/kb`. */
function toNote(relativePath: string, content: string): SourcesNote {
  const { fields, body, error } = readNoteContent(content);
  return { path: `/kb/${relativePath}`, relativePath, fields, body, ...(error !== undefined && { error }) };
}

// endregion | Helpers
