<!-- readme-type: library -->

# @williamthorsen/kb

Foundation library for knowledge-base tooling.
Provides knowledge-base discovery, registry loading, frontmatter parsing and writing, tag canonicalization, and type-blind vault-integrity checks.
It underpins the planned `@williamthorsen/kb-mcp` server and the knowledge-base skills, among them `kb-retrieve` (assertion recall) and `kb-retrieve-events` (event recall), `kb-add`, `kb-curate`, `capture-event`, and `kb-update-events`.

<!-- section:release-notes --><!-- /section:release-notes -->

## Exports

The package exposes fifteen subpath entries plus a root barrel:

| Entry               | Description                                                                    |
| ------------------- | ------------------------------------------------------------------------------ |
| `.`                 | The most-used types plus `buildVaultIndex`                                     |
| `./check`           | `check`: Config-driven enumeration composed with vault integrity and the lints |
| `./config`          | `.kb/config.yaml` loading and the typed `KbLoaderError` that the loaders throw |
| `./create`          | `create`: Scaffold a new store and register it in `kb.yaml`                    |
| `./discovery`       | KB root discovery and `kb.yaml` registry loading, merging, and writing         |
| `./filesystem`      | Filesystem-existence helpers with an explicit absence policy                   |
| `./frontmatter`     | Note parsing into typed frontmatter                                            |
| `./layout`          | The store's on-disk layout: every path inside a `.kb/` store derives from here |
| `./note-io`         | Type-blind note read/write as an ordered frontmatter field map                 |
| `./records`         | The typed `assertion`/`event`/`source` record parsers and renderers            |
| `./scaffold`        | The canonical set that a store contains, and the idempotent writer over it     |
| `./store`           | `openKbStore` and the record writers: Read and write records in either layout  |
| `./sources`         | `writeSource` and `findSource`: Store and look up verbatim external documents  |
| `./tags`            | `.kb/tag-aliases.yaml` loading, tag canonicalization, and the standard tags    |
| `./taxonomy`        | `.kb/taxonomy.yaml` loading, comment-preserving declaration, and path mapping  |
| `./vault-integrity` | Type-blind `[[link]]` scanning, resolution, and basename-uniqueness checks     |

## Knowledge-base discovery

`findKbRoot({ startDir })` walks ancestor directories looking for a `.kb/` folder and returns the first match (or `null` at the filesystem root).

```ts
import { findKbRoot } from '@williamthorsen/kb/discovery';

const root = await findKbRoot({ startDir: process.cwd() });
```

## The `kb.yaml` registry

A KB registry declares one or more knowledge bases. `loadKbRegistry` reads three optional registry files and merges them in this order:

- **user-global**: `~/.agents/kb.yaml`
- **user-local**: `~/.agents/kb.local.yaml`, for one machine's departures from a user-global file that several machines share
- **project-local**: `<projectDir>/.agents/kb.yaml`

```yaml
# .agents/kb.yaml
default_kb: coding
feedback_kb: team
kbs:
  coding:
    path: ~/vaults/coding
    description: Personal coding knowledge base
    readonly: false
    repo: example-owner/coding-kb
  team:
    path: ../shared/team-kb
    description: Shared team knowledge base
    in_default_scope: true
```

The top-level `default_kb` key names the machine's default knowledge base: the single KB that searches and discovery-based writes fall back on when a store is neither named nor discovered. It must name an entry under `kbs`; a value that matches none fails the load. Set, change, or clear it from the command line with `kb set-default`.

The top-level `feedback_kb` key names the knowledge base that receives feedback about agent guidance: the KB read by the pass that refines that guidance. It follows the same rules as `default_kb`: It must name an entry under `kbs`, and a value that matches none fails the load. The `kb` command doesn't have a subcommand that sets it; edit the registry file.

Configuration keys, per KB entry under `kbs.<name>`:

| Key                | Required | Meaning                                                                                                                                                                                                                 |
| ------------------ | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `path`             | yes      | KB root directory; `~` expands to `$HOME`, relative paths resolve against the registry file's directory                                                                                                                 |
| `description`      | no       | Human-readable description                                                                                                                                                                                              |
| `in_default_scope` | no       | When `true`, places the KB in the default scope of retrieval tools, which then search it without being asked to search every registered KB; `false` doesn't remove a KB that `default_kb` names or that discovery finds |
| `readonly`         | no       | Marks the KB as read-only                                                                                                                                                                                               |
| `repo`             | no       | The GitHub repository from which the KB is cloned, as `owner/name` (the form that `gh repo clone` takes); the kb tooling records it for consumers and doesn't clone anything                                            |

An entry's name is also what a [store-qualified wikilink](#linking-into-another-store) names: `[[coding:Note title]]` resolves against the KB registered as `coding`.

### Merge semantics

`loadKbRegistry` merges the registries by KB name:

- The user-local file's top-level `drop` list **removes** user-global entries. A name in `drop` that the user-global file doesn't register fails the load.
- User-local entries **override** user-global entries with the same name field by field: Each key that the user-local entry sets replaces the user-global value, and the rest are kept. An entry that `drop` removed and the user-local file redefines is replaced whole.
- User-local entries with a new name are **added**, and must set `path`.
- Project entries **replace** user entries with the same name whole, including entries that the user-local file overrode.
- Project entries with a new name are **appended**.
- Each of `default_kb` and `feedback_kb` takes the **project** value, else the **user-local** value, else the user-global value, and resolves to the named entry from the merged set. Only that value must match an entry, so a user-local `default_kb` stands in for a user-global one that names a dropped KB.
- Relative `path` values resolve against the directory of the file that declares them.
- Path existence is not checked at load time.

`loadKbRegistry` reads the project file only when its caller passes `projectDir`. The capture helpers of `codeassembly-guidance` don't pass it, so a capture resolves its store, `default_kb`, and `feedback_kb` from the user files alone; `capture-event`'s [Store selection](https://github.com/williamthorsen/codeassembly-guidance/blob/main/packages/guidance/content/skills/capture-event/SKILL.md#store-selection) states the rule.

```yaml
# ~/.agents/kb.local.yaml
default_kb: scratch
drop: [team]
kbs:
  coding:
    path: ~/work/coding # overrides only the path of the user-global entry
  scratch:
    path: ~/vaults/scratch
```

The user-local path defaults to the user-global path with `.local` before its extension, so a caller that passes `userConfigPath` reads the user-local file beside it. `userLocalConfigPath` names another file, and `null` skips the tier. `config.sources` reports each file that was read, the user-local one as `userLocal`, and each entry's `source` is `user-local` when the user-local file added or overrode it.

```ts
import { loadKbRegistry } from '@williamthorsen/kb/discovery';

const config = await loadKbRegistry({ projectDir: process.cwd() });
// config.entries: KbRegistryEntry[] with absolute, resolved paths
```

## The addressed-by/addresses relation

`addressed-by`/`addresses` is an inverse-pair relation that links a problem record to whatever was done about it: a fix, a mitigation, an improved guidance note. Both are optional, multi-valued list fields:

- `addressed-by` (on the problem record, available on `assertion` and `event`) is the canonical, recall-facing field: a list of references to whatever addressed the problem. It is the only viable store when the responder is external, so its entries are heterogeneous: a KB wikilink or relative path, a commit SHA, a PR/issue ref, or a URL. The field's shape is validated as a list by the record parser, while its entries are free-form. It is set on events with `kb-update-events` and on assertions with `kb-edit`.
- `addresses` (on a KB-note responder, available on `assertion`) is the optional inverse for the rare "what does this address?" query. It is **non-authoritative**: keeping it in sync would be an N-file write, so `kb-curate` deliberately does not enforce it.

The relation is many-to-many (one response can address many problems, and one problem can accrue many responses) and recall reports it flat, without walking chains. This is distinct from `supersedes`/`superseded-by`, which _deprecates_ a record through an enforced 1:1 chain; an addressed problem is not deprecated. It remains a true observation whose recurrence is worth keeping.

## Store layouts

A store is in one of two layouts. A store in the legacy layout keeps its records under `content/`, which `./layout` describes. A store in the [memex](https://www.npmjs.com/package/@williamthorsen/memex) layout contains a `store.yaml` at its root and keeps its records under `records/`, in the format that memex specifies. `detectStoreLayout(storePath)`, exported from `./layout`, reports which one a store is in.

`openKbStore`, from `./store`, reads either layout and returns the same records from both:

```ts
import { openKbStore } from '@williamthorsen/kb/store';

const reader = await openKbStore({ root: storePath });
const { records, problems } = await reader.listObservations(); // also listAssertions, listSources
const source = await reader.findSource('email:<abc@mail.example.com>');
```

The records take memex's field names: An observation is what the legacy layout calls an event, and a source is a memex `document` of kind `source`. `src/store/domain.ts` defines the record types. Two kinds of field differ by layout: Only the memex layout gives an assertion or a source an `id`, and a reference such as `supersedes` is returned as written, a `[[title]]` link in the legacy layout and a `<slug>--<ulid>` stem in the memex layout. Records come back in ascending order of their store-relative paths, and `problems` lists each file that does not map onto a record, with its errors. The reader does not validate a store against its schemas; `memex check` does. Given `files`, a memex `FileSource`, the reader reads those files in place of the directory.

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

Each writer returns `{ ok: true, record }` with the record as written, or `{ ok: false, reason, errors }` with `reason` one of `exists`, `invalid`, and `not-found`, and throws only on an I/O failure. A writer never sets a timestamp of its own: The caller passes `createdAt` and `updatedAt`. In the memex layout, a create appends one file without reading the rest of the store, and an update opens the store and rewrites only the fields whose values change. Each writer's doc comment states what it does in each layout.

`writeSource` and `findSource`, from `./sources`, `writeTaxonomy`, `scaffold`, `kb scaffold`, and `kb taxonomy init` also work in both layouts. `check` and `kb check` work in both layouts, as [A store in the memex layout](#a-store-in-the-memex-layout) states. `writeNote` works in the legacy layout alone: It throws a `KbLayoutError` for a store in the memex layout and names the record writers.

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

A note cites a source record by putting the link that `writeSource` and `findSource` return, such as `[[source-3f2a…]]`, or `[[<slug>--<ulid>]]` in the memex layout, in its `sources` list, beside any URLs. A citation names a source record in the same store. The managed `.prettierrc.yaml` keeps Prettier from reformatting the folder of source records; see [The two config files](#the-two-config-files).

## Frontmatter parsing and writing

`parseNote({ path })` (or `parseNoteContent({ content })`) parses a note into a `ParsedNote` containing typed `Frontmatter`:
The `title`, `recordType`, `created`, `updated`, and `tags` fields are strongly typed and any other fields are preserved in an `extra` map.

Date fields are strings, never JS `Date` objects. YAML parse errors are recorded in `ParsedNote.frontmatterRaw.parseError` rather than thrown;
missing files (when a path is given) throw.

Writing is type-blind and lives in `@williamthorsen/kb/note-io`. `readNote(path)` (or `readNoteContent(content)`) splits a note into an insertion-ordered frontmatter field map and a body, and `writeNote(path, fields, body)` (or `renderNote(fields, body)`) renders them back, with string lists in flow style. A note written this way reads back to the same fields and body.

## Tags

`loadAliases({ kbRoot })` reads `.kb/tag-aliases.yaml` into an `AliasMap`, rejecting collisions and self-aliases at load time; an absent file yields an empty map.
`canonicalize(tag, aliases)` resolves a tag to its canonical form; `findAliasFor(tag, aliases)` returns the canonical form only when the input is a known alias.

`STANDARD_TAGS` lists the disposition tags that every store inherits (`deferred`, `obsolete`, and `rejected`), each with a one-line meaning, so that every skill applies them by the same name. A store is never required to use one, and it can alias its own spelling to one in `.kb/tag-aliases.yaml`. The set is defined in code rather than seeded into each store's files, because a seed would reach only stores created after it and would leave a copy in each store to drift.

## Vault integrity

`checkVaultIntegrity(notes)` runs whole-vault, type-blind checks over a `{ path, body, bodyStartLine }[]` note set: An unresolved `[[link]]` is an error (`wikilinks.unresolved`), and a basename shared by two or more notes is one vault-wide warning (`wikilinks.basename`). `buildVaultIndex(notes)` builds the basename → paths index shared by the layer and curate's wikilink rewriter.

A second argument, `{ foreignStores, sourceVisibility }`, resolves [store-qualified links](#linking-into-another-store) against the stores that they name; when the caller doesn't supply any stores, the layer treats every target as store-local, which is what `buildVaultIndex`'s other consumers get.

`scanWikilinks(body)` yields each link in a note body, with its store qualifier and target separated, and is the single definition of what counts as a link. `lookupKey(target)` reduces a target to the key that `VaultIndex` uses. The subpath exports `checkVaultIntegrity`, `buildVaultIndex`, `scanWikilinks`, and `lookupKey`, and not the parse primitives from which they are built: A consumer that detects or rewrites links calls `scanWikilinks`.

```ts
import { checkVaultIntegrity } from '@williamthorsen/kb/vault-integrity';

const findings = checkVaultIntegrity(notes);
```

## Checking a store

`check({ kbRoot })` runs a store's full check in one call, in either layout, and returns the store's `layout` with its result. In the legacy layout, it loads `.kb/config.yaml`, `.kb/tag-aliases.yaml`, and `.kb/taxonomy.yaml`, enumerates the notes that the config selects (inside a git working tree, the enumeration drops [ignored notes](#ignored-notes)), and composes whole-vault integrity and taxonomy drift with the `tag-alias` and `paths` lints. It doesn't validate frontmatter, which record types own at write time, except that of [source records](#source-records), which are immutable. It returns **both** the enumerated notes and the findings, so that a consumer can layer its own detectors over the same enumeration without walking the store twice.

```ts
import { check } from '@williamthorsen/kb/check';

const { notes, findings } = await check({ kbRoot });
```

The package doesn't export the lints from any subpath, so `check`, and the `kb check` command built on it, is the only way to run them. Two type-blind per-note lints catch what write-time record validation can't: `tag-alias` (warning) reports alias-vocabulary drift, and `paths.user-home` (error) reports a hardcoded `/Users/{name}/` path in captured content. The `taxonomy.*` rules, all warnings, report drift between a store's assertion folders and its declared taxonomy, and a `shared` store that doesn't declare one (see [`.kb/taxonomy.yaml`](#the-declared-structure-kbtaxonomyyaml)). The `sources.*` rules, all errors, check [source records](#source-records): a record that doesn't parse, whose document no longer matches its digest, or whose file name doesn't derive from its `external-id`, and a `sources` entry that doesn't resolve to a source record in the store; `src/lints/sources.ts` lists them. They see the notes that the store's `targets` and `exclude` admit, as every rule does. A source record's body is a verbatim document, so the `wikilinks` rules don't scan its links and `paths.user-home` doesn't scan it at all. The `config.*` rules, all warnings, report what [`.kb/config.yaml`](#the-store-configuration-kbconfigyaml) leaves undeclared or contradicts: `config.scope-missing`, `config.kind-missing`, `config.repo-missing` for a `project` store without a `repo`, and `config.repo-unexpected` for a `domain` store with one. Both families' findings have `scope: 'vault'`: They describe the store rather than any one note. A consumer that narrows a report to selected notes must keep them rather than filter them out by path.

A structural defect in any loaded file throws a `KbLoaderError` (see below). Any other error from enumeration or the checks propagates unchanged.

`enumerateNotes({ kbRoot, config })` performs the legacy layout's enumeration on its own, and `enumerateNotePaths({ kbRoot, config })` returns the same note set as store-root-relative paths without opening a single note. Both are exported from `@williamthorsen/kb/check`; the paths-only variant serves a caller that needs the note set's shape rather than its content.

`check`, `enumerateNotes`, and `enumerateNotePaths` each take an optional `git`, a `KbGit` adapter that answers the enumeration's repository queries. It defaults to one that runs git. A consumer's tests can pass an object that implements `KbGit` and returns fixed answers, so that they don't need a real repository; `@williamthorsen/kb/check` exports the `KbGit` type and its `GitAnswer` result type.

### A store in the memex layout

In the memex layout, `check` opens the store alone through memex and reports memex's validation findings under the `memex.` prefix, such as `memex.schema` and `memex.unresolved-reference`. They take the place of the `wikilinks.*` rules and of the `sources.*` rules that parse source records and resolve citations of them. A memex finding has `scope: 'note'` only when its file is a record. Because no other store is opened, a reference into another store does not resolve; [Linking into another store](#linking-into-another-store) applies to the legacy layout. The notes are the store's records, at store-root-relative paths under `records/`.

`tag-alias`, `paths.user-home`, which skips source records, `taxonomy.*`, over the folders under `records/assertions/`, and `config.*` run as in the legacy layout. `config.*` reads `scope` and `visibility` from `store.yaml`, where a `public` store counts as `shared`, and `kind` and `repo` from `.kb/config.yaml`. `targets` and `exclude` do not select anything, and `config.targets-ignored` (warning) reports either one when `.kb/config.yaml` declares it.

The store checks, all errors, report what memex does not know about a `kb` store; `src/check/memex-store-checks.ts` lists them. They report a leftover `content/` folder, which a writer that still uses the legacy layout creates; a `store.yaml` that lacks or changes an entry of `kb`'s declaration, which `KB_MEMEX_RECORD_TYPES` and `KB_MEMEX_SIDECARS` define in `./layout`; an observation outside `records/observations/` or a source outside `records/sources/`; a copy of a shipped schema that is missing or differs from the one that `kb` ships, which `kb scaffold --force` replaces; a source whose document no longer matches its digest; and two sources with one `external-id`, which concurrent writes can produce because memex cannot create a record exclusively.

Given a base commit through `history: { commit }`, `check` also compares the store's observations and sources with the records of the same id in that commit, which it reads through memex's `readGitTree`. `history.provenance-changed` (error) reports an observation whose provenance field, as `src/check/history-findings.ts` lists them, differs from the base, and `history.source-changed` (error) reports a source whose frontmatter or document differs; the fields that `kb`'s writers change stay editable. A record new or deleted since the base, and a base without `store.yaml`, such as the commit before a store's conversion, are not compared. `history.not-compared` (warning, `scope: 'vault'`) reports a base that `check` could not read or open, or the reason passed as `history: { unavailable }`. Without `history`, `check` does not compare, and the legacy layout ignores it.

A `store.yaml` that memex cannot read throws a `KbLoaderError`.

### The store configuration: `.kb/config.yaml`

`.kb/config.yaml` declares what the store is for, which notes a check enumerates, and what the store's notes may disclose. `scope`, `kind`, and `repo` don't have defaults: `kb create` writes them, and `kb check` warns about a store that leaves them undeclared. Every other key falls back to its default when the file or the key is absent.

```yaml
# .kb/config.yaml
scope: Decisions and lessons about the kb package.
kind: project
repo: williamthorsen/codeassembly
targets:
  - 'content/**/*.md'
exclude:
  - '**/node_modules/**'
visibility: private
```

| Key          | Default                  | Meaning                                                                                              |
| ------------ | ------------------------ | ---------------------------------------------------------------------------------------------------- |
| `scope`      | none                     | One sentence stating what belongs in the store; an agent that chooses a store for a note reads it    |
| `kind`       | none                     | `project` for a store that serves one repository, or `domain` for a store that covers a subject area |
| `repo`       | none                     | The repository that a `project` store serves, as `owner/name`; a `domain` store doesn't declare one  |
| `targets`    | `['content/**/*.md']`    | Glob patterns (store-root-relative) selecting which notes a check enumerates                         |
| `exclude`    | `['**/node_modules/**']` | Glob patterns excluded from enumeration even when a target matches                                   |
| `visibility` | `private`                | `shared` or `private`, by what the notes may disclose; decides which stores may link into this one   |

`shared` means that every note is written to be publishable, whether or not the store has a remote yet; `private` means that a note may contain detail that must never leave the author.

A `kind` outside the two values, an empty `scope`, or a `repo` that isn't `owner/name` is a structural defect, which `loadKbConfig` throws as a `KbLoaderError`.

`scope`, `kind`, `repo`, and `visibility` belong here rather than in the registry entry because they are intrinsic to the store: One store cloned on two machines has one visibility, whereas a per-machine declaration could let the two disagree silently. `visibility` governs [linking into another store](#linking-into-another-store), and a `shared` store must [declare a taxonomy](#the-declared-structure-kbtaxonomyyaml).

Matching uses dotfile-insensitive globbing, so dot-directories (`.kb`, `.git`, `.agents`) are skipped without naming them. The default targets the `content/`-scoped layout; a store with a different layout overrides `targets` to match. `loadKbConfig({ kbRoot })` returns the effective config and is exported from `@williamthorsen/kb/config`.

#### Ignored notes

When the store is in a git working tree, the repository's ignore rules narrow the selection further. A note is enumerated when git tracks it, or when the repository's ignore rules don't cover it. A note that the repository ignores is therefore neither checked nor available as a wikilink target, so the check reports a link pointing at one as `wikilinks.unresolved`. That is the correct reading: Such a link is broken for every clone but the author's. This lets a store gitignore a scratch area and keep uncommitted notes there without the store's lints gating them; the `.gitignore` that `kb create` writes ignores `local/` and `*.local.md` for that purpose.

A store outside a git working tree, or a machine without git installed, keeps the filesystem walk alone. So does a `git` adapter whose `listScope` returns `undefined`. When the repository ignores every note that the walk found, which happens when a parent repository ignores the store's own directory, the run says so on stderr rather than reporting an empty note set as clean.

### Linking into another store

A wikilink names a store by qualifying its target: `[[fde:Note title]]` resolves `Note title` in the store registered as `fde`, whereas a bare `[[Note title]]` stays inside the store being checked. A qualifier is recognized only when the text before the first colon is non-empty and doesn't contain whitespace or `/`, so a title that happens to contain a colon resolves whole.

Direction is decided by `visibility`: A link may point at a store as shareable as its own or more so, never at a less shareable one. A private note may therefore link to the share-safe assertion from which its detail was stripped, while the reverse is refused, because a note's title tends to be its claim and a link into a private store discloses that claim through the link itself.

Only the stores that a run's own links name are consulted, and each is enumerated under its own `targets`/`exclude` and its own repository's ignore rules, reading note paths alone. A run whose links don't qualify any store doesn't read the registry.

| Rule                            | Severity | Reported when                                                                       |
| ------------------------------- | -------- | ----------------------------------------------------------------------------------- |
| `wikilinks.disallowed-store`    | error    | The named store is less shareable than the one being checked                        |
| `wikilinks.registry-unloadable` | error    | A run with qualified links could not load `kb.yaml`; vault-scoped, reported once    |
| `wikilinks.store-unavailable`   | warning  | The named store is registered but could not be read here, so the link is unverified |
| `wikilinks.unknown-store`       | error    | `kb.yaml` doesn't declare the named store                                           |
| `wikilinks.unresolved`          | error    | The named store doesn't contain a note of that basename                             |

`wikilinks.store-unavailable` is a warning rather than an error because a store absent from this machine leaves its links unverifiable rather than broken: A correct link should not fail a check run on a machine that has not cloned the target.

A run that reports `wikilinks.registry-unloadable` reports nothing per link. The run didn't look up any store, so whether one is registered is undetermined, and naming each link would send the reader to fix a registration that may already be correct.

### The declared structure: `.kb/taxonomy.yaml`

`.kb/taxonomy.yaml` states where a store's assertions are meant to live. It is the source of truth for intended structure: Folders on disk are derived from it, not the reverse. It governs `content/assertions/` only, since `content/events/` is flat and ULID-keyed.

```yaml
# .kb/taxonomy.yaml
domains:
  engineering: Software engineering practice
  engineering/tooling: Build, test, and development tooling
provisional:
  engineering/tooling/versioning: Release and version management
  languages:
```

Two disjoint maps of domain path to one-line description. `domains` contains reviewed declarations and `provisional` contains those declared but not yet reviewed; promotion is writing a description and moving the line up. A domain may be declared without a description, as `languages` is above.

Keys are relative to `content/assertions/` and may nest to any depth. Parents are not implied: Declaring `engineering/tooling` does not declare `engineering`. A path declared in both maps fails the load, as does a malformed key: one that restates the `content/assertions/` prefix, or that has a leading or trailing slash, an empty segment, or a `.`/`..` segment.

In a `private` store, an absent taxonomy and one present but declaring nothing are both valid and report nothing. A `shared` store must declare at least one domain, because its domain descriptions are the filing contract between its contributors, and `taxonomy.missing` reports one that doesn't, whether or not the store contains any notes. Three more warnings report drift once a store has adopted a taxonomy:

| Rule                  | Meaning                                                               |
| --------------------- | --------------------------------------------------------------------- |
| `taxonomy.missing`    | A `shared` store's taxonomy is absent or doesn't declare any domains. |
| `taxonomy.undeclared` | A folder contains notes but isn't declared as a domain.               |
| `taxonomy.unused`     | A declared domain doesn't have a note at or beneath it.               |
| `taxonomy.orphan`     | A declared domain's parent is undeclared.                             |

All four are warnings, so they don't fail `kb check`. `kb taxonomy init` derives a starting taxonomy from the notes that a store contains.

A domain counts as used when any note lives at or beneath it, so a grouping domain that contains only subfolders is not reported unused. A domain inside a `config.exclude` subtree is exempt from `taxonomy.unused`, since its notes are never enumerated.

`loadTaxonomy({ kbRoot })` reads both blocks into one map of domain path to `{ description, provisional }`, and `writeTaxonomy({ kbRoot, declarations })` declares domains while preserving the file's existing comments, key order, and formatting. `resolveDomain(relativePath)` maps a store-root-relative note path to the domain that contains it (`undefined` for a non-assertion or a note at the assertions root), and `resolveParent(path)` yields a domain's parent (`undefined` at the top level). Because the drift rules and the back-fill both derive their answers from this pair, a consumer that classifies notes against the taxonomy stays in agreement with what `kb check` reports. All four are exported from `@williamthorsen/kb/taxonomy`.

## The `kb` command

The package provides a `kb` bin with five subcommands: `check`, `create`, `scaffold`, `set-default`, and `taxonomy`. `kb --version` (or `-V`) prints the package's version, and `kb --help` lists the commands and the global options.

### kb create

`kb create` scaffolds a new knowledge base in the current directory and registers it in the user-global `~/.agents/kb.yaml`.

```bash
kb create --scope "Coding notes." --kind domain                 # scaffold the current directory, register under its name
kb create --scope "Notes about kb." --kind project --repo williamthorsen/codeassembly
kb create --scope "Coding notes." --kind domain --name coding   # register under an explicit name
kb create --scope "Coding notes." --kind domain --description "Coding notes"   # describe the registry entry
kb create --scope "Coding notes." --kind domain --no-register   # scaffold without writing the registry
```

`--scope` and `--kind` are required, and `kb create` writes them, with `--repo`, into [`.kb/config.yaml`](#the-store-configuration-kbconfigyaml). `--kind project` requires `--repo <owner/name>`, and `--kind domain` rejects it. A missing or invalid declaration is a usage error (exit 2), and the command writes nothing.

It creates these files and directories:

| Path                                              | Contents                                                                                                                                                                                    |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.agents/preferences.yaml`                        | The store's name as `project.slug`, and `#` as `project.ticket_ref_prefix`, which the agent skills read                                                                                     |
| `.claude/CLAUDE.md`                               | An import of the repository-root `AGENTS.md`, which `/update-project-guidance` authors                                                                                                      |
| `.editorconfig`                                   | Width, indentation, and line endings; see [Formatting a knowledge base](#formatting-a-knowledge-base)                                                                                       |
| `.github/workflows/code-quality.yaml`             | A CI stub that calls the shared checks; see [Checks for a store's hooks and CI](#checks-for-a-stores-hooks-and-ci)                                                                          |
| `.gitignore`                                      | The Obsidian, OS, local-only, and installed-tool paths that every store leaves untracked                                                                                                    |
| `.kb/config.yaml`                                 | The declared `scope`, `kind`, and `repo`, above the commented check defaults                                                                                                                |
| `.kb/tag-aliases.yaml`                            | An empty `aliases: {}` map                                                                                                                                                                  |
| `.prettierrc.yaml`                                | The canonical formatting config; see [Formatting a knowledge base](#formatting-a-knowledge-base)                                                                                            |
| `content/`, `content/events/`, `content/sources/` | The note tree; `capture-event` writes events to `content/events/`, `kb-update-events` edits them in place, and `writeSource` writes [source records](#source-records) to `content/sources/` |
| `content/sources/.gitattributes`                  | `-text`, which keeps git from converting a [source record](#source-records)'s line endings                                                                                                  |
| `lefthook.yml`                                    | A git-hook stub that loads the shared hooks; see [Checks for a store's hooks and CI](#checks-for-a-stores-hooks-and-ci)                                                                     |
| `README.md`                                       | The store's name as its title, and the declared `scope`                                                                                                                                     |

The commented check defaults are serialized from the in-package `defaultKbConfig` and the Prettier config from `canonicalPrettierConfig`, so a new store cannot drift from the bundled values.

The name defaults to the directory's base name; `--name` overrides it and `--no-register` scaffolds without writing the registry. `--description` sets the new entry's description, and requires registration: Combining it with `--no-register` is a usage error. The registry write preserves any existing comments in `kb.yaml` and leaves the `kbs:` entries alphabetically ordered, which tidies a registry that has drifted out of order as stores are added. `kb create` refuses to overwrite: It exits 2 if the directory already contains a `.kb/` store, or if the chosen name is already registered in the user-global or user-local registry. Use `kb scaffold` to add canonical files to a store that already exists.

`kb create` also keeps a default knowledge base set, judging from the user-global registry alone, which is the file that it writes. When that registry's top-level `default_kb` pointer is unset and the new store is the only KB that it registers, the new store becomes the default. When it registers other KBs and `default_kb` is unset, `kb create` prompts for one on an interactive terminal, and points to `kb set-default` when stdin is not interactive. An existing `default_kb` is never overwritten.

### kb scaffold

`kb scaffold` writes into an existing knowledge base any canonical file that it lacks, so that a store created before a given file existed can acquire it.

```bash
kb scaffold                  # back-fill the nearest ancestor .kb/ store
kb scaffold --kb coding      # back-fill the named store from the kb.yaml registry
kb scaffold --force          # also replace every managed file with a fresh seed
```

The canonical set is the one that `kb create` writes, defined once and shared by both commands so that neither can drift from the other. When a store lacks `.kb/config.yaml`, `kb scaffold` writes it without `scope` or `kind`, so `kb check` warns until they are added. The `.agents/preferences.yaml` seed names the store after its registry entry, or, for a store that isn't registered, after its repository's main worktree, so that a run from a linked worktree doesn't take the worktree's directory name. `.kb/taxonomy.yaml` is not part of it: `kb taxonomy init` derives that file's content from the notes that a store already contains rather than writing a fixed template.

The store's layout selects the set: A store whose root contains `store.yaml` receives `records/`, `records/observations/`, `records/sources/`, its `.gitattributes`, and copies of the kb schemas in `schemas/` in place of `content/` and its folders. `kb scaffold` does not write `store.yaml`, so it scaffolds a directory without one in the legacy layout. `kb scaffold --help` lists each layout's set.

Each canonical file is either managed or seeded, as [`src/scaffold/canonical-set.ts`](src/scaffold/canonical-set.ts) declares. kb owns a managed file whole, such as `.editorconfig`, `.prettierrc.yaml`, and a memex store's schema copies. A seeded file is the store's once written. An existing file is left untouched unless `--force` is given, which replaces each managed file with a fresh seed and discards any edits to it; a seeded file, such as `.kb/config.yaml` or `.kb/tag-aliases.yaml`, is never replaced. A store therefore keeps ignore rules of its own in `.git/info/exclude` or in a subdirectory's `.gitignore`, hooks of its own in `lefthook-local.yml`, and CI of its own in a workflow file of its own. A directory doesn't have content to replace, so `--force` applies to files alone. The command reports each canonical path as `created`, `present`, or `replaced`.

In a clone where lefthook's hooks are installed, `kb scaffold` then runs `lefthook install`, which refreshes lefthook's copy of the [shared hooks](#checks-for-a-stores-hooks-and-ci), so that a pin raised there takes effect in the store at once. The command reports whether the refresh ran; a refresh that does not run leaves the exit code at 0. `kb scaffold --help` gives the wording of the report.

Store resolution matches `kb check`: the nearest ancestor `.kb/` directory, or a `--kb <name>` entry in the merged `kb.yaml` registry. The command exits 2 on three grounds: the store doesn't resolve, the registry marks the resolved store `readonly`, or the resolved path doesn't contain a `.kb/`. The last keeps the command to back-filling a store rather than creating one, which is `kb create`'s job; a registry entry names a path without guaranteeing that a store exists there.

### kb set-default

`kb set-default` sets, clears, or interactively chooses the user-global default knowledge base: the top-level `default_kb` pointer in `~/.agents/kb.yaml`.

```bash
kb set-default coding   # set default_kb to the registered KB "coding"
kb set-default --none   # clear default_kb
kb set-default          # list the registered KBs and choose interactively
```

With a name, it sets `default_kb` to that KB, exiting 2 if the name is not registered. With `--none`, it clears the pointer. Without arguments on an interactive terminal, it lists the registered KBs, marking the current default and offering a `(none)` option, and writes the choice; cancelling with an empty line leaves the registry unchanged. Without arguments on a non-interactive stdin, it exits 2 rather than hanging. The command accepts and lists only the KBs that the user-global registry itself registers, because other machines that share that file lack this machine's user-local entries, and its writes preserve existing comments and formatting. When the user-local registry sets `default_kb`, which overrides the written value on this machine, the command says so after the write.

### kb check

`kb check` validates a store's notes, or the records of a store in the memex layout, and reports the findings. Without path arguments it checks every note; path arguments or `--vs` scope the run to a subset.

```bash
kb check                       # check every note in the nearest ancestor .kb/ store
kb check --kb coding           # check the named store from the kb.yaml registry
kb check --json                # emit a JSON report
kb check content/assertions    # check only the notes under a directory
kb check 'content/**/*.md'     # check only the notes that a glob matches (quote it)
kb check --vs=main             # check only the notes changed since a ref
kb check --base=origin/main    # compare a memex store's records with a base
```

`kb check` resolves the store from the nearest ancestor `.kb/` directory, or from a `--kb <name>` entry in the merged `kb.yaml` registry (see [Merge semantics](#merge-semantics)). The default output groups findings by file; `--json` emits `{ store, summary, findings }`. A clean run's status glyph prints as an emoji on a terminal and as a word elsewhere; `--output-style <auto|plain|rich>`, which every `kb` command accepts, or `KB_OUTPUT_STYLE` forces either. The command is read-only and never writes to the store.

**Targeting.** Path arguments and `--vs` each scope the run to a subset of notes; they are mutually exclusive, and both compose with `--kb` and `--json`. Cross-note rules always resolve against the whole store, and a store-qualified link against the whole store that it names, so a targeted run never misreports a link to an unselected note; only the report and the exit code narrow to the selection.

- **`[paths...]`**: One or more glob patterns, files, or directories (store-root-relative). Because the command expands globs itself, a quoted glob behaves the same as a shell-expanded one. A directory checks every note beneath it. A path that doesn't match any note is a usage error, unless it names a real non-note (a README, a triage note, or a file that `exclude` or git rules out), which is skipped silently.
- **`--vs <ref>`**: The notes changed between the working tree and the merge-base of `<ref>` and HEAD. The diff follows renames (checking the destination), includes uncommitted edits to tracked notes, and excludes deletions, so a run over a `git mv`-heavy migration batch reports the notes that the batch actually touched.

Because the exit code reflects only the selected notes, a per-batch or pre-commit gate can pass while the rest of the vault still has a migration backlog.

**Base.** In the memex layout, the command compares the store's observations and sources with the records at a base, as [A store in the memex layout](#a-store-in-the-memex-layout) describes. `--base <ref>` sets the base to the merge-base of `<ref>` and HEAD; without it, the base is the merge-base of `@{upstream}` and HEAD, which the shared pre-push hook relies on. `--base` composes with every other option, and a store in the legacy layout accepts it without being compared.

Exit codes:

| Code | Meaning                                                                                                                                                                       |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0`  | No error-severity findings in the checked notes (warnings are allowed). A run that doesn't select any notes also exits 0.                                                     |
| `1`  | One or more error-severity findings in the checked notes.                                                                                                                     |
| `2`  | A usage error, an unresolvable store or `--vs` or `--base` ref, a path that doesn't match any note, or a malformed `config`, `tag-aliases`, `taxonomy`, or `store.yaml` file. |

A finding with `scope: 'vault'` describes the store rather than any one note, so it is reported under every run, including a targeted one, a `--vs` one, and one that didn't match any notes at all.

### kb taxonomy

`kb taxonomy init` derives a starting taxonomy from the notes that a store already contains, so that a taxonomy can be introduced to a populated store without every folder being reported as undeclared.

```bash
kb taxonomy init             # declare every folder containing notes, and its ancestors
kb taxonomy init --kb coding # back-fill the named store from the kb.yaml registry
kb taxonomy init --merge     # add only the domains that an existing taxonomy omits
```

Every derived domain is written under `provisional:` without a description: The command cannot invent descriptions, and provisional already means "declared, not yet reviewed". Because the command derives the domains from the same enumeration that `kb check` reads, a later `kb check` doesn't report any taxonomy drift for a back-filled store. In a store in the memex layout, it derives them from the folders of the store's assertions under `records/assertions/`.

Without `--merge`, a store that already declares a taxonomy is left untouched and the command exits 2.

## Formatting a knowledge base

A knowledge base is formatted by Prettier, invoked directly. kb owns the configuration and scaffolds it; it does not run the formatter and does not bundle one. A store therefore needs Prettier available on the machine and the two config files that `kb create` and `kb scaffold` write, and nothing else: It doesn't need a `package.json`, a lockfile, or a linter or TypeScript configuration.

```bash
prettier --write .   # format the store
prettier --check .   # report drift without writing
```

Prettier 3 reads `.gitignore` and `.prettierignore` by default, so neither command needs a flag to skip what the repository ignores, and it loads a config file from a directory that doesn't contain a `package.json`.

### The two config files

`.editorconfig` contains everything that more than one tool reads:

```ini
root = true

[*]
charset = utf-8
end_of_line = lf
indent_size = 2
indent_style = space
insert_final_newline = true
max_line_length = 120
trim_trailing_whitespace = true

[*.md]
trim_trailing_whitespace = false
```

Prettier reads this file, and so does every editor that supports EditorConfig, which is why the width and the indentation live here rather than in the Prettier config. `max_line_length` becomes Prettier's `printWidth` and `indent_size` its `tabWidth`, so a store that left them unset would format at Prettier's default width of 80 and would tell an editor nothing at all.

The `[*.md]` exemption is the one entry that is not self-explanatory. Two trailing spaces are a hard line break in Markdown, and Prettier preserves them; an editor trimming trailing whitespace on save would destroy a break that the formatter deliberately keeps.

`.prettierrc.yaml` contains the settings for which `.editorconfig` doesn't have a key:

```yaml
embeddedLanguageFormatting: off
overrides:
  - files: content/sources/**
    options:
      requirePragma: true
```

A store in the memex layout overrides `records/sources/**` in place of `content/sources/**`. Neither is stylistic, and the scaffolded file states this reasoning in its own header so that the reasoning stays with the store. The override makes Prettier skip every [source record](#source-records), which contains a document verbatim with a digest of its bytes: Formatted, the document would no longer match its digest. `embeddedLanguageFormatting: off` leaves a note's YAML frontmatter unformatted. If Prettier formatted the frontmatter, it would break a long `tags` or `addressed-by` list across several lines, which `renderNote` would put back onto one the next time anything writes the note. Without this option the formatter and the note writer rewrite each other's output without end, and every note with a list past the print width is rewritten on each pass.

A store that must keep a file that Prettier cannot format, such as a lockfile or a fixture whose defect is the point, names it in a `.prettierignore`. That file is the one exemption and is not scaffolded, since a fresh store has nothing to put in it.

### Migrating a store off a `package.json` toolchain

A store that keeps a `package.json` only to obtain Prettier can retire it.

1. Install Prettier where the store is edited, if it is not already there: `pnpm add --global prettier`.
2. Run `kb scaffold` in the store to write `.editorconfig` and `.prettierrc.yaml`. An `.editorconfig` that the store already has is reported as `present` and left alone, so compare it against the canonical file above and reconcile the two by hand; `kb scaffold --force` replaces it outright.
3. Delete `package.json`, the lockfile, `pnpm-workspace.yaml`, `.npmrc`, and any `eslint.config.*`, `tsconfig.json`, and dependency-upgrade config. Delete the superseded `.prettierrc.*` too; keep `.prettierignore` if it names anything still present.
4. Check that `.editorconfig` still sets the width. Prettier reads it for every key that the Prettier config leaves unset, so a store whose `max_line_length` disagrees with the canonical 120 is formatted to its own value, and two stores that disagree are formatted differently.
5. Move the hooks and CI onto the shared definitions, as [Checks for a store's hooks and CI](#checks-for-a-stores-hooks-and-ci) describes. lefthook was installed by `package.json`'s `prepare` script, so it now needs installing on the machine.
6. Delete any CI workflow that ran `pnpm run check`; the shared checks don't assume a `package.json`.
7. Format once: `prettier --write .`. Commit the result on its own, so that the reformatting does not obscure later diffs.

A store with its own note checker needs one more step before it is retired: Compare its rules against what `kb check` covers, and port anything missing. `kb check` validates wikilinks, tag aliases, hardcoded home paths, and taxonomy drift, and deliberately leaves frontmatter validity to the record types that own it at write time.

A store without a `package.json` runs steps 1, 2, 5, and 7, and skips 3, 4, and 6: It has nothing to retire, only Prettier to install, the config and the shared checks to adopt, and a first format to run.

## Checks for a store's hooks and CI

A store runs three checks before a push and in CI, and formats its staged files before a commit:

- `prettier --check .` for formatting; see [Formatting a knowledge base](#formatting-a-knowledge-base).
- `kb check` for the store's own rules; see [kb check](#kb-check).
- The kb readyup kit for the store's canonical files; see [Checking a store's repository setup](#checking-a-stores-repository-setup).

Every store shares one definition of these checks, kept in this repository: the reusable workflow [`.github/workflows/kb-checks.yaml`](../../.github/workflows/kb-checks.yaml) and the lefthook config [`lefthook/kb-hooks.yml`](lefthook/kb-hooks.yml). Both pin the versions of Prettier, readyup, and kb that they run, so a version bump made there reaches every store. The kb workspace's `versionReferences` in [`.config/release-kit.config.ts`](../../.config/release-kit.config.ts) declare both files, so `release-kit prepare` rewrites their kb pins on each kb release. The release commit sets the new kb version in both files before the publish workflow puts that version on npm, so every store's checks fail until the publish succeeds; when a publish fails, rerun it. A Prettier or readyup bump is made in both files by hand, and a test fails while the two disagree. A store keeps only two stubs, which `kb create` and `kb scaffold` write: `.github/workflows/code-quality.yaml`, whose one job calls the shared workflow at `main` on the runner that the repository's `CI_RUNS_ON` variable names, and `lefthook.yml`, which loads the shared hooks through lefthook `remotes` and refetches them hourly. `kb scaffold` also refreshes them in a clone where they are installed.

The stubs are the same in every store. A store adds hooks of its own in `lefthook-local.yml`, which lefthook merges with `lefthook.yml`, and CI of its own in a workflow file of its own.

To move a store onto the shared definitions:

1. Move any hook of the store's own into `lefthook-local.yml`, and any CI job into a workflow file of its own: `kb scaffold --force` replaces `lefthook.yml` and `code-quality.yaml` outright.
2. Run `kb scaffold --force` in the store, and commit the result.
3. Run `lefthook install` in each clone of the store. lefthook must be installed on the machine. A later `kb scaffold` in a clone that has the hooks installed refreshes them itself.

## Checking a store's repository setup

The package publishes a [readyup](https://www.npmjs.com/package/readyup) kit that checks each file of the canonical set in a store's repository: A managed file must match the seed of the kb version that the kit comes from, and a seeded file must be present. Each failing check names its fix, `kb scaffold` for an absent file and `kb scaffold --force` for a stale one.

The shared checks run the kit at the kb version that they pin. A store that has not adopted them runs the kit by hand. It does not have a `package.json` that depends on kb, so readyup's `npm:` source cannot reach the kit; run it from the published package instead, naming the kb version:

```bash
npx --yes --package readyup rdy run --url https://unpkg.com/@williamthorsen/kb@<version>/.readyup/kits/default.js
```

The kit of the `codeassembly` package checks the agent wiring that a store shares with every repository, such as `.agents/preferences.yaml` and the `AGENTS.md` import.

## Error and exception model

The checks **return** findings; they never throw. Loaders (`loadKbConfig`, `loadAliases`, `loadTaxonomy`) **throw** a typed `KbLoaderError` on structural defects or malformed YAML, with the offending file path named in the message. `KbLoaderError` (exported from `@williamthorsen/kb/config`) declares a `kind: 'KbLoaderError'` discriminant, paired with an `isKbLoaderError` type guard, so that a caller can distinguish a recoverable config or alias defect from any other throw. A writer throws a `KbLayoutError` (exported from `@williamthorsen/kb/layout`, with its `isKbLayoutError` guard) for a store in a layout that it does not write; see [Store layouts](#store-layouts). An underlying failure, such as a YAML parse error, is attached as the thrown error's `cause`. `loadKbRegistry` throws a plain `Error` on its own structural defects. I/O errors other than a missing optional file propagate.
