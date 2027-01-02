# Records

How a store keeps its records: the two store layouts, the record readers and writers, source records, the addressed-by relation, and type-blind note parsing and writing. The [README](../README.md) introduces the package.

## Store layouts

A store is in one of two layouts. A store in the legacy layout keeps its records under `content/`, which `./layout` describes. A store in the [memex](https://www.npmjs.com/package/@williamthorsen/memex) layout contains a `store.yaml` at its root and keeps its records under `records/`, in the format that memex specifies. `detectStoreLayout(storePath)`, exported from `./layout`, reports which one a store is in.

`openKbStore`, from `./store`, reads either layout and returns the same records from both:

```ts
import { openKbStore } from '@williamthorsen/kb/store';

const reader = await openKbStore({ root: storePath });
const { records, problems } = await reader.listObservations(); // also listAssertions, listSources
const source = await reader.findSource('email:<abc@mail.example.com>');
```

The records take memex's field names: An observation is what the legacy layout calls an event, and a source is a memex `document` of kind `source`. `src/store/domain.ts` defines the record types. Two kinds of field differ by layout: Only the memex layout gives an assertion or a source an `id`, and a reference such as `supersedes` is returned as written, a `[[title]]` link in the legacy layout and a `<slug>--<ulid>` stem in the memex layout. An assertion's `sources` is a list whose entries are `{ record }`, a reference as written, or `{ url, kind, ref }`, material outside the store with at least one of those fields; `KbAssertionSource` in `src/store/domain.ts` defines the entry. Records come back in ascending order of their store-relative paths, and `problems` lists each file that does not map onto a record, with its errors. The reader does not validate a store against its schemas; `memex store check` does. Given `files`, a memex `FileSource`, the reader reads those files in place of the directory.

A memex-layout store declares `kb`'s record types through the schemas that the package ships in `schemas/v1/`, such as `@williamthorsen/kb/schemas/v1/observation.schema.json`: one for an observation, and overlays for an assertion and a source.

The record writers of `./store` write the layout that a store is in, and `openKbStore` reads back the record that they write:

```ts
import { createAssertion, createObservation, updateObservation } from '@williamthorsen/kb/store';

const created = await createObservation({ root: storePath, observation }); // { id, createdAt, title, cwd, ... }
const updated = await updateObservation({ root: storePath, id, changes: { addressedBy: ['abc1234'] } });
const asserted = await createAssertion({ root: storePath, folder: 'tooling', assertion });
```

| Writer               | Writes                                                                                        |
| -------------------- | --------------------------------------------------------------------------------------------- |
| `createObservation`  | A new observation, under its id                                                               |
| `updateObservation`  | The named fields of an observation; a change to a provenance field, such as `cwd`, is refused |
| `createAssertion`    | A new assertion in a folder under the assertions root                                         |
| `updateAssertion`    | The named fields of an assertion, without renaming its file                                   |
| `supersedeAssertion` | A new assertion that replaces an existing one, with the pointers that link the two            |

Each writer returns `{ ok: true, record }` with the record as written, or `{ ok: false, reason, errors }` with `reason` one of `exists`, `invalid`, `not-found`, and `outdated`, and throws only on an I/O failure. A writer never sets a timestamp of its own: The caller passes `createdAt` and `updatedAt`. An assertion writer renders `sources` in the store's layout and refuses as `invalid` a `sources` key in `extra`, and an entry that the layout cannot hold: in the legacy layout, an external entry other than a bare `url` that has the form `<scheme>://…`, and in the memex layout, a `record` that is not a stem. In the memex layout, a create appends one file without reading the rest of the store, and an update opens the store and rewrites only the fields whose values change. Each writer's doc comment states what it does in each layout.

Before it reads or writes, each writer asks `guardStoreWrite`, from `./store`, whether the store accepts this release's writes, and refuses as `outdated` when it does not:

- the store's `.kb/config.yaml` declares a `min-writer-level` above `WRITER_LEVEL`, or a value or a file that cannot be read; see [The store configuration](store-config.md#the-store-configuration-kbconfigyaml)
- the store is in the legacy layout and the remote-tracking ref of its branch's upstream already has `store.yaml`, because another clone converted the store; the message names `git pull`

The upstream check reads the ref as the last fetch left it, without fetching, and does not run for a store outside a git repository, on a branch without an upstream, or when git fails; `kb check` reports a legacy write that it misses as `store.content-folder`. `writeSource`, `writeNote`, `writeTaxonomy`, and `scaffold` make the same check and throw a `KbWriteGuardError` instead, which `isKbWriteGuardError` recognizes. A release before the one that introduced the check writes regardless.

`writeSource` and `findSource`, from `./sources`, `writeTaxonomy`, `scaffold`, `kb scaffold`, and `kb taxonomy init` also work in both layouts. `check` and `kb check` work in both layouts, as [A store in the memex layout](checking.md#a-store-in-the-memex-layout) states. `writeNote` works in the legacy layout alone: It throws a `KbLayoutError` for a store in the memex layout and names the record writers.

## Source records

A source record stores an external document, such as an email, verbatim, so that a note can cite the words on which it rests. The record is immutable evidence: `writeSource` never overwrites one, and `kb check` reports one whose document has changed.

```ts
import { findSource, writeSource } from '@williamthorsen/kb/sources';

const externalId = 'email:<abc@mail.example.com>';
const found = await findSource({ storePath, externalId });
if (found.status === 'absent') {
  const source = { externalId, date: '2026-12-01T10:00:00Z', author, recipients, title: subject, document };
  const { link } = await writeSource({ storePath, source }); // cite `link` in a note's `sources` list
}
```

In the legacy layout, `writeSource` stores the record at `content/sources/source-{hash}.md`, where the hash derives from the external identifier, so `findSource` reads one file rather than scanning the store. In the memex layout, it writes a `document` of kind `source` to `records/sources/`, named after its title and a new id, and `findSource` reads the files of that folder alone; the doc comment of `writeSource` states what memex refuses there. Either way, it returns `exists` rather than throwing when a record for the identifier is already there. The body after the frontmatter's blank separator line is the document, byte for byte, line endings included; the scaffolded `.gitattributes` in the folder of source records keeps git from converting them. The frontmatter states where the document came from:

| Field         | Required | Contents                                                                                                           |
| ------------- | -------- | ------------------------------------------------------------------------------------------------------------------ |
| `recordType`  | Yes      | `source`                                                                                                           |
| `external-id` | Yes      | An identifier unique per document, namespaced by its kind, such as `email:<message-id>`, so two kinds cannot clash |
| `date`        | Yes      | The document's date, in UTC, as `YYYY-MM-DD` or `YYYY-MM-DDTHH:MM:SSZ`                                             |
| `author`      | Yes      | Who wrote the document                                                                                             |
| `recipients`  | Yes      | A list of addressees, empty for a document without any                                                             |
| `title`       | No       | The document's own title, such as an email's subject                                                               |
| `digest`      | Yes      | `sha256:` and the hex SHA-256 of the document, which `writeSource` computes                                        |

A note cites a source record by putting the link that `writeSource` and `findSource` return, such as `[[source-3f2a…]]`, or `[[<slug>--<ulid>]]` in the memex layout, in its `sources` list, beside any URLs. A citation names a source record in the same store. The managed `.prettierrc.yaml` keeps Prettier from reformatting the folder of source records; see [The two config files](store-maintenance.md#the-two-config-files).

## The addressed-by/addresses relation

`addressed-by`/`addresses` is an inverse-pair relation that links a problem record to whatever was done about it: a fix, a mitigation, an improved guidance note. Both are optional, multi-valued list fields:

- `addressed-by` (on the problem record, available on `assertion` and `event`) is the canonical, recall-facing field: a list of references to whatever addressed the problem. It is the only viable store when the responder is external, so its entries are heterogeneous: a KB wikilink or relative path, a commit SHA, a PR/issue ref, or a URL. The field's shape is validated as a list by the record parser, while its entries are free-form. It is set on events with `kb-update-events` and on assertions with `kb-edit`.
- `addresses` (on a KB-note responder, available on `assertion`) is the optional inverse for the rare "what does this address?" query. It is **non-authoritative**: keeping it in sync would be an N-file write, so `kb-curate` deliberately does not enforce it.

The relation is many-to-many (one response can address many problems, and one problem can accrue many responses) and recall reports it flat, without walking chains. This is distinct from `supersedes`/`superseded-by`, which _deprecates_ a record through an enforced 1:1 chain; an addressed problem is not deprecated. It remains a true observation whose recurrence is worth keeping.

## Frontmatter parsing and writing

`parseNote({ path })` (or `parseNoteContent({ content })`) parses a note into a `ParsedNote` containing typed `Frontmatter`:
The `title`, `recordType`, `created`, `updated`, and `tags` fields are strongly typed and any other fields are preserved in an `extra` map.

Date fields are strings, never JS `Date` objects. YAML parse errors are recorded in `ParsedNote.frontmatterRaw.parseError` rather than thrown;
missing files (when a path is given) throw.

Writing is type-blind and lives in `@williamthorsen/kb/note-io`. `readNote(path)` (or `readNoteContent(content)`) splits a note into an insertion-ordered frontmatter field map and a body, and `writeNote(path, fields, body)` (or `renderNote(fields, body)`) renders them back, with string lists in flow style. A note written this way reads back to the same fields and body.
