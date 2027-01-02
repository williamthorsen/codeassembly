import { createAssertion, type NewAssertion, supersedeAssertion, updateAssertion } from '../store/write-assertion.ts';
import { createObservation, type NewObservation, updateObservation } from '../store/write-observation.ts';
import { copyFixtureStore } from './copy-fixture-store.ts';
import { readDirectoryFiles } from './read-directory-files.ts';

/**
 * Runs every record writer on a fresh copy of each layout's fixture store with fixed inputs, and returns what each
 * call wrote, keyed by `<layout>/<writer>-<case>.txt`. Each value lists the files that the call added or changed, in
 * path order, under a `=== <path> ===` line. An id that a writer mints reads as `{minted-id}`, because it differs on
 * every run.
 */
export async function renderWriterOutputs(): Promise<Record<string, string>> {
  const outputs: Record<string, string> = {};
  for (const layout of LAYOUTS) {
    for (const writerCase of WRITER_CASES) {
      const root = await copyFixtureStore(layout);
      const before = await readDirectoryFiles(root);
      const result = await writerCase.write({ root, layout });
      if (!result.ok) throw new Error(`${layout}/${writerCase.name}: ${result.errors.join('; ')}`);
      outputs[`${layout}/${writerCase.name}.txt`] = serializeChanges(before, await readDirectoryFiles(root));
    }
  }
  return outputs;
}

// region | Helpers

/** A fixture store's layout. */
type Layout = 'legacy' | 'memex';

/** One writer call whose output the writer level fixes. */
interface WriterCase {
  name: string;
  write(input: { root: string; layout: Layout }): Promise<{ ok: true } | { ok: false; errors: string[] }>;
}

/** The fixture stores' observation that the update case changes. */
const EXISTING_OBSERVATION_ID = '01M8RGR080DGXHVM439037BC3H';

/** The fixture stores' assertion that the update and supersede cases change, in each layout. */
const EXISTING_ASSERTION_PATHS: Record<Layout, string> = {
  legacy: 'content/assertions/tooling/Prettier reflows Markdown tables.md',
  memex: 'records/assertions/tooling/prettier-reflows-markdown-tables--01M6A6FT00X189XMNG7FX7ZBA5.md',
};

/** The home directory against which an observation's `cwd` is written. */
const HOME = '/home/tester';

const LAYOUTS: readonly Layout[] = ['legacy', 'memex'];

/** Matches a ULID, the form of every record id. */
const ULID_PATTERN = /[0-9A-HJKMNP-TV-Z]{26}/g;

const NEW_ASSERTION: NewAssertion = {
  title: 'Prettier keeps list markers',
  createdAt: '2026-12-03',
  updatedAt: '2026-12-03',
  tags: ['formatting'],
  addressedBy: [],
  extra: { diataxis: 'reference' },
  body: 'Prettier keeps the marker that a list uses.\n',
};

const NEW_OBSERVATION: NewObservation = {
  id: '01M8Z0000000000000000000AB',
  createdAt: '2026-12-03T09:30:00Z',
  title: 'A new observation',
  session: 'session-9',
  cwd: `${HOME}/repos/example`,
  tags: ['writing'],
  addressedBy: [],
  impact: 'medium',
  extra: { repo: 'example/repo' },
  body: 'What happened.\n',
};

const WRITER_CASES: readonly WriterCase[] = [
  {
    name: 'create-assertion',
    write: ({ root }) => createAssertion({ root, folder: 'tooling/lists', assertion: NEW_ASSERTION }),
  },
  {
    name: 'create-observation',
    write: ({ root }) => createObservation({ root, observation: NEW_OBSERVATION, home: HOME }),
  },
  {
    name: 'supersede-assertion',
    write: ({ root, layout }) =>
      supersedeAssertion({ root, path: EXISTING_ASSERTION_PATHS[layout], folder: 'tooling', assertion: NEW_ASSERTION }),
  },
  {
    name: 'update-assertion',
    write: ({ root, layout }) =>
      updateAssertion({
        root,
        path: EXISTING_ASSERTION_PATHS[layout],
        changes: { body: 'Prettier reflows every table.\n', tags: ['formatting', 'tables'], updatedAt: '2026-12-04' },
      }),
  },
  {
    name: 'update-observation',
    write: ({ root }) =>
      updateObservation({
        root,
        id: EXISTING_OBSERVATION_ID,
        changes: { title: 'A changed title', tags: ['writing', 'changed'], impact: 'high' },
        home: HOME,
      }),
  },
];

/** Lists the files that `after` adds or changes relative to `before`, replacing each id that was minted by the call. */
function serializeChanges(before: Record<string, string>, after: Record<string, string>): string {
  const known = new Set(Object.entries(before).flatMap(([path, text]) => `${path}\n${text}`.match(ULID_PATTERN) ?? []));
  const changed = Object.keys(after)
    .filter((path) => before[path] !== after[path])
    .toSorted();
  const text = changed.map((path) => `=== ${path} ===\n${after[path] ?? ''}`).join('\n');
  return text.replaceAll(ULID_PATTERN, (id) => (known.has(id) || id === NEW_OBSERVATION.id ? id : '{minted-id}'));
}

// endregion | Helpers
