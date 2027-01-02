import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { createRecord, type MemexRecord, mintId, openStores, type Store } from '@williamthorsen/memex';

import { writeAtomic } from '../filesystem/write-atomic.ts';
import { writeExclusive } from '../filesystem/write-exclusive.ts';
import { detectStoreLayout, type StoreLayout } from '../layout/detect-store-layout.ts';
import { ASSERTIONS_DIR, ASSERTIONS_SEGMENT, MEMEX_ASSERTIONS_DIR, MEMEX_ASSERTIONS_FOLDER } from '../layout/index.ts';
import { isValidDate } from '../note-io/field-validators.ts';
import { readNote } from '../note-io/read-note.ts';
import { renderNote } from '../note-io/write-note.ts';
import { renderAssertion } from '../records/assertion.ts';
import { isEnoent } from '../type-guards.ts';
import type { KbAssertionSource, KbStoredAssertion } from './domain.ts';
import { guardStoreWrite } from './guard-store-write.ts';
import { buildLegacyAssertion, mapLegacyAssertion } from './map-legacy.ts';
import { buildMemexAssertion, mapMemexAssertion } from './map-memex.ts';
import { findRequiredRemovals, mergeExtra } from './record-changes.ts';
import {
  diffMemexContent,
  type KbWriteRefusal,
  type KbWriteResult,
  refuse,
  refuseFromFindings,
  resultFromMapping,
  wrapMemexContent,
} from './write-result.ts';

/** A new assertion: every domain field but its path and id, which the writer derives. */
export type NewAssertion = Omit<KbStoredAssertion, 'recordType' | 'path' | 'id'>;

/**
 * The changes that {@link updateAssertion} makes. Each named field is set; `verifiedAt`, `supersedes`, or `sources` set
 * to `undefined` is removed. `extra` merges into the record's other fields, and a key set to `undefined` there is
 * removed. The writer does not set any timestamp itself: `updatedAt` changes only when the caller names it.
 */
export interface AssertionChanges {
  title?: string;
  body?: string;
  tags?: string[];
  addressedBy?: string[];
  updatedAt?: string;
  verifiedAt?: string | undefined;
  supersedes?: string | undefined;
  sources?: KbAssertionSource[] | undefined;
  extra?: Record<string, unknown>;
}

/** The two assertions that {@link supersedeAssertion} links, as written. */
export interface SupersededPair {
  old: KbStoredAssertion;
  new: KbStoredAssertion;
}

/**
 * Writes a new assertion in `folder`, a slash-separated path under the assertions root or `null` for the root itself,
 * in the layout that the store at `root` has. The legacy layout names the file after the title, so a title that cannot
 * be a file name is refused as `invalid` and a title that the folder already contains as `exists`. The memex layout
 * writes through `createRecord`, which does not parse the rest of the store, with an id minted from `createdAt`, so
 * that ids sort by creation time; it names the file after the title's slug and the id, so two assertions may share a
 * title there. A folder that leaves the assertions root, or that begins with `assertions/`, is refused as `invalid`.
 */
export async function createAssertion(input: {
  root: string;
  folder: string | null;
  assertion: NewAssertion;
}): Promise<KbWriteResult<KbStoredAssertion>> {
  const { root, assertion } = input;
  const inputDefects = [describeFolderDefect(input.folder), describeExtraDefect(assertion.extra)].filter(isDefined);
  if (inputDefects.length > 0) return refuse('invalid', inputDefects);
  const writable = await guardStoreWrite({ root });
  if (!writable.ok) return refuse('outdated', [writable.message]);
  const folderSegments = input.folder === null ? [] : [input.folder];

  if ((await detectStoreLayout(root)) === 'memex') {
    if (!isValidDate(assertion.createdAt)) {
      return refuse('invalid', ['created-at: expected a YYYY-MM-DD or YYYY-MM-DDTHH:MM:SSZ date']);
    }
    const id = mintId(new Date(assertion.createdAt));
    const content = buildMemexAssertion({ recordType: 'assertion', id, path: '', ...assertion });
    const guard = mapMemexAssertion(wrapMemexContent(content, MEMEX_ASSERTIONS_DIR));
    if (!guard.ok) return refuse('invalid', guard.errors);
    const directory = [MEMEX_ASSERTIONS_FOLDER, ...folderSegments].join('/');
    const written = await createRecord(root, { ...content, directory });
    return written.ok ? resultFromMapping(mapMemexAssertion(written.record)) : refuseFromFindings(written.findings);
  }

  const titleDefect = describeTitleDefect(assertion.title);
  if (titleDefect !== undefined) return refuse('invalid', [titleDefect]);
  const relativePath = [ASSERTIONS_DIR, ...folderSegments, `${assertion.title.trim()}.md`].join('/');
  const { fields, body } = renderAssertion(buildLegacyAssertion({ recordType: 'assertion', path: '', ...assertion }));
  const guard = mapLegacyAssertion(fields, body, relativePath);
  if (!guard.ok) return refuse('invalid', guard.errors);
  const path = join(root, relativePath);
  await mkdir(dirname(path), { recursive: true });
  if (!(await writeExclusive(path, renderNote(fields, body)))) {
    return refuse('exists', [`the store already contains ${relativePath}`]);
  }
  return resultFromMapping(mapLegacyAssertion(fields, body, relativePath));
}

/**
 * Writes `assertion` in `folder`, as {@link createAssertion} does, as the replacement of the assertion at the
 * store-relative `path`, which is read and validated first. The memex layout writes through `Store.supersede`, which
 * sets the new record's `supersedes` to the old record's filename stem and leaves the old record as it is. The legacy
 * layout sets the new note's `supersedes` and the old note's `superseded-by`, each to the other note's store-relative
 * path; when the old note's write fails after the new note was created, the error is thrown and the new note stays.
 */
export async function supersedeAssertion(input: {
  root: string;
  path: string;
  folder: string | null;
  assertion: NewAssertion;
}): Promise<KbWriteResult<SupersededPair>> {
  const { root, path, assertion } = input;
  const inputDefects = [describeFolderDefect(input.folder), describeExtraDefect(assertion.extra)].filter(isDefined);
  if (inputDefects.length > 0) return refuse('invalid', inputDefects);
  const writable = await guardStoreWrite({ root });
  if (!writable.ok) return refuse('outdated', [writable.message]);
  const layout = await detectStoreLayout(root);
  const opened = await openForUpdate(root, layout);
  const old = await opened.load(path);
  if (!old.ok) return old;

  if (layout === 'memex') {
    const { store } = opened;
    if (store === undefined || old.memex === undefined) return notFound(path);
    if (!isValidDate(assertion.createdAt)) {
      return refuse('invalid', ['created-at: expected a YYYY-MM-DD or YYYY-MM-DDTHH:MM:SSZ date']);
    }
    const id = mintId(new Date(assertion.createdAt));
    const { supersedes: _supersedes, ...replacement } = assertion;
    const content = buildMemexAssertion({ recordType: 'assertion', id, path: '', ...replacement });
    const guard = mapMemexAssertion(wrapMemexContent(content, MEMEX_ASSERTIONS_DIR));
    if (!guard.ok) return refuse('invalid', guard.errors);
    const directory = [MEMEX_ASSERTIONS_FOLDER, ...(input.folder === null ? [] : [input.folder])].join('/');
    const written = await store.supersede(old.memex.id, { ...content, directory });
    if (!written.ok) return refuseFromFindings(written.findings);
    const mapped = mapMemexAssertion(written.record);
    return mapped.ok ? { ok: true, record: { old: old.record, new: mapped.record } } : refuse('invalid', mapped.errors);
  }

  const created = await createAssertion({ root, folder: input.folder, assertion: { ...assertion, supersedes: path } });
  if (!created.ok) return created;
  const nextOld = applyAssertionChanges(old.record, { extra: { 'superseded-by': created.record.path } });
  if (!nextOld.ok) return nextOld;
  const writtenOld = await opened.write(old, nextOld.record);
  if (!writtenOld.ok) throw new Error(`${path} could not be marked superseded: ${writtenOld.errors.join('; ')}`);
  return { ok: true, record: { old: writtenOld.record, new: created.record } };
}

/**
 * Changes the named fields of the assertion at the store-relative `path`, in the layout that the store at `root` has,
 * and never renames its file. A path that is not an assertion of the store is refused as `not-found`. The memex layout
 * updates the record through memex, which opens the whole store and rewrites only the fields whose values change.
 */
export async function updateAssertion(input: {
  root: string;
  path: string;
  changes: AssertionChanges;
}): Promise<KbWriteResult<KbStoredAssertion>> {
  const extraDefect = describeExtraDefect(input.changes.extra ?? {});
  if (extraDefect !== undefined) return refuse('invalid', [extraDefect]);
  const writable = await guardStoreWrite({ root: input.root });
  if (!writable.ok) return refuse('outdated', [writable.message]);
  const opened = await openForUpdate(input.root, await detectStoreLayout(input.root));
  const target = await opened.load(input.path);
  if (!target.ok) return target;
  const next = applyAssertionChanges(target.record, input.changes);
  if (!next.ok) return next;
  return opened.write(target, next.record);
}

// region | Helpers

/** An assertion read for an update: the domain record and, in the memex layout, the memex record that it maps. */
type UpdateTarget =
  | { ok: true; record: KbStoredAssertion; memex?: MemexRecord }
  | { ok: false; reason: KbWriteRefusal; errors: string[] };

/** The operations through which an update reads, validates, and writes assertions in one layout. */
interface AssertionUpdater {
  /** The memex store that the updater opened, in the memex layout. */
  store?: Store | undefined;
  load(path: string): Promise<UpdateTarget>;
  write(target: UpdateTarget & { ok: true }, next: KbStoredAssertion): Promise<KbWriteResult<KbStoredAssertion>>;
}

/** A record's frontmatter and body, as a writer renders them. */
interface RecordContent {
  fields: Record<string, unknown>;
  body: string;
}

/** The changeable fields that an assertion cannot lose. */
const REQUIRED_FIELDS = ['addressedBy', 'body', 'tags', 'title', 'updatedAt'] as const;

/** Applies `changes` to `assertion`, or refuses a change that would remove a required field. */
function applyAssertionChanges(
  assertion: KbStoredAssertion,
  changes: AssertionChanges,
): KbWriteResult<KbStoredAssertion> {
  const removals = findRequiredRemovals(changes, REQUIRED_FIELDS);
  if (removals.length > 0) return refuse('invalid', removals);
  const { verifiedAt: _verifiedAt, ...withoutVerifiedAt } = assertion;
  const afterVerifiedAt = 'verifiedAt' in changes ? withoutVerifiedAt : assertion;
  const { supersedes: _supersedes, ...withoutSupersedes } = afterVerifiedAt;
  const afterSupersedes = 'supersedes' in changes ? withoutSupersedes : afterVerifiedAt;
  const { sources: _sources, ...withoutSources } = afterSupersedes;
  const base = 'sources' in changes ? withoutSources : afterSupersedes;
  return {
    ok: true,
    record: {
      ...base,
      ...(changes.title !== undefined && { title: changes.title }),
      ...(changes.body !== undefined && { body: changes.body }),
      ...(changes.tags !== undefined && { tags: changes.tags }),
      ...(changes.addressedBy !== undefined && { addressedBy: changes.addressedBy }),
      ...(changes.updatedAt !== undefined && { updatedAt: changes.updatedAt }),
      ...(changes.verifiedAt !== undefined && { verifiedAt: changes.verifiedAt }),
      ...(changes.supersedes !== undefined && { supersedes: changes.supersedes }),
      ...(changes.sources !== undefined && { sources: changes.sources }),
      extra: mergeExtra(assertion.extra, changes.extra),
    },
  };
}

/** Describes why `extra` cannot be written, or returns `undefined`: `sources` has a typed field of its own. */
function describeExtraDefect(extra: Readonly<Record<string, unknown>>): string | undefined {
  return Object.hasOwn(extra, 'sources') ? 'extra.sources: pass sources as the typed sources field' : undefined;
}

/**
 * Describes why `folder` cannot hold an assertion, or returns `undefined` for a folder under the assertions root. The
 * archetype segment is the writer's, so a folder that repeats it would nest the assertion a level deeper than meant.
 */
function describeFolderDefect(folder: string | null): string | undefined {
  if (folder === null) return undefined;
  const segments = folder.split('/');
  if (folder.includes('\\') || segments.some((segment) => ['', '.', '..'].includes(segment))) {
    return `folder "${folder}" is not a slash-separated path under the assertions root`;
  }
  const restated = [ASSERTIONS_SEGMENT, ASSERTIONS_DIR, MEMEX_ASSERTIONS_DIR].find(
    (prefix) => folder === prefix || folder.startsWith(`${prefix}/`),
  );
  if (restated !== undefined) {
    return `folder "${folder}" must not begin with "${restated}/"; pass the topic path under the assertions root`;
  }
  return undefined;
}

/** Describes why a title cannot name a legacy assertion's file, or returns `undefined` for one that can. */
function describeTitleDefect(title: string): string | undefined {
  const trimmed = title.trim();
  if (trimmed === '') return 'title is empty after trimming whitespace';
  if (trimmed.includes('/') || trimmed.includes('\\')) return 'title cannot contain path separators';
  if (trimmed.includes('\0')) return 'title cannot contain null bytes';
  if (trimmed.includes('\n') || trimmed.includes('\r')) return 'title cannot contain newlines';
  // A title of `.` or `..` would name the hidden file `.md` or `..md`.
  if (trimmed === '.' || trimmed === '..') return `title cannot be "${trimmed}"`;
  return undefined;
}

/** Reports whether `value` is defined. */
function isDefined<T>(value: T | undefined): value is T {
  return value !== undefined;
}

/** Refuses a path that does not name an assertion of the store. */
function notFound(path: string): { ok: false; reason: 'not-found'; errors: string[] } {
  return { ok: false, reason: 'not-found', errors: [`the store does not contain an assertion at ${path}`] };
}

/** Opens the updater of a layout. */
async function openForUpdate(root: string, layout: StoreLayout): Promise<AssertionUpdater> {
  return layout === 'memex' ? openMemexUpdater(root) : openLegacyUpdater(root);
}

/** Opens the legacy-layout updater, which reads and rewrites one note file per assertion. */
function openLegacyUpdater(root: string): AssertionUpdater {
  return {
    load: async (path) => {
      if (!path.startsWith(`${ASSERTIONS_DIR}/`) || !path.endsWith('.md')) return notFound(path);
      let note;
      try {
        note = await readNote(join(root, path));
      } catch (error) {
        if (isEnoent(error)) return notFound(path);
        throw error;
      }
      if (note.error !== undefined) return refuse('invalid', [note.error]);
      const mapped = mapLegacyAssertion(note.fields, note.body, path);
      return mapped.ok ? mapped : refuse('invalid', mapped.errors);
    },
    write: async (target, next) => {
      const rendered = renderLegacyContent(next);
      if (!rendered.ok) return rendered;
      const { fields, body } = rendered.record;
      await writeAtomic(join(root, target.record.path), renderNote(fields, body));
      return resultFromMapping(mapLegacyAssertion(fields, body, target.record.path));
    },
  };
}

/** Opens the memex-layout updater over one snapshot of the store. */
async function openMemexUpdater(root: string): Promise<AssertionUpdater> {
  const store: Store | undefined = (await openStores([root])).stores[0];

  return {
    store,
    load: (path) => {
      const current = store?.list({ recordType: 'assertion' }).find((record) => record.path === path);
      if (current === undefined) return Promise.resolve(notFound(path));
      const mapped = mapMemexAssertion(current);
      return Promise.resolve(mapped.ok ? { ...mapped, memex: current } : refuse('invalid', mapped.errors));
    },
    write: async (target, next) => {
      const rendered = renderMemexContent(next, target.record.path);
      if (!rendered.ok) return rendered;
      const current = target.memex;
      if (store === undefined || current === undefined) return notFound(target.record.path);
      const written = await store.update(current.id, diffMemexContent(current, rendered.record));
      return written.ok ? resultFromMapping(mapMemexAssertion(written.record)) : refuseFromFindings(written.findings);
    },
  };
}

/** Renders a legacy assertion's frontmatter and body, or refuses one that does not parse back. */
function renderLegacyContent(next: KbStoredAssertion): KbWriteResult<RecordContent> {
  const rendered = renderAssertion(buildLegacyAssertion(next));
  const guard = mapLegacyAssertion(rendered.fields, rendered.body, next.path);
  return guard.ok ? { ok: true, record: rendered } : refuse('invalid', guard.errors);
}

/** Renders a memex assertion's frontmatter and body, or refuses one that does not map back onto the domain model. */
function renderMemexContent(next: KbStoredAssertion, path: string): KbWriteResult<RecordContent> {
  const content = buildMemexAssertion(next);
  const guard = mapMemexAssertion(wrapMemexContent(content, path));
  return guard.ok ? { ok: true, record: content } : refuse('invalid', guard.errors);
}

// endregion | Helpers
