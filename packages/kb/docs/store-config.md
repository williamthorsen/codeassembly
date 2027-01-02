# Store configuration

The files under `.kb/` that declare what a store is for and how it is structured: `.kb/config.yaml`, `.kb/taxonomy.yaml`, and `.kb/tag-aliases.yaml`, and the linking rules that a store's visibility decides. A loader that finds a structural defect in one of these files throws a `KbLoaderError`; see [Error and exception model](checking.md#error-and-exception-model). The [README](../README.md) introduces the package.

## The store configuration: `.kb/config.yaml`

`.kb/config.yaml` declares what the store is for, which notes a check enumerates, and what the store's notes may disclose. `scope`, `kind`, and `repo` don't have defaults: `kb create` writes them, and `kb check` warns about a store that leaves them undeclared. `min-writer-level` is absent until `kb convert` declares it. Every other key falls back to its default when the file or the key is absent.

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

| Key                | Default                  | Meaning                                                                                              |
| ------------------ | ------------------------ | ---------------------------------------------------------------------------------------------------- |
| `scope`            | none                     | One sentence stating what belongs in the store; an agent that chooses a store for a note reads it    |
| `kind`             | none                     | `project` for a store that serves one repository, or `domain` for a store that covers a subject area |
| `repo`             | none                     | The repository that a `project` store serves, as `owner/name`; a `domain` store doesn't declare one  |
| `targets`          | `['content/**/*.md']`    | Glob patterns (store-root-relative) selecting which notes a check enumerates                         |
| `exclude`          | `['**/node_modules/**']` | Glob patterns excluded from enumeration even when a target matches                                   |
| `visibility`       | `private`                | `shared` or `private`, by what the notes may disclose; decides which stores may link into this one   |
| `min-writer-level` | none                     | The lowest writer level that may write to the store; `kb convert` declares it                        |

`shared` means that every note is written to be publishable, whether or not the store has a remote yet; `private` means that a note may contain detail that must never leave the author.

A `kind` outside the two values, an empty `scope`, a `repo` that isn't `owner/name`, or a `min-writer-level` that isn't a positive integer is a structural defect, which `loadKbConfig` throws as a `KbLoaderError`.

`min-writer-level` is in this file in both layouts. Every writer of the package refuses a store whose `min-writer-level` is above the `WRITER_LEVEL` of its release, as [Store layouts](records.md#store-layouts) states; a release before the one that introduced the key does not read it.

`scope`, `kind`, `repo`, and `visibility` belong here rather than in the registry entry because they are intrinsic to the store: One store cloned on two machines has one visibility, whereas a per-machine declaration could let the two disagree silently. `visibility` governs [linking into another store](#linking-into-another-store), and a `shared` store must [declare a taxonomy](#the-declared-structure-kbtaxonomyyaml).

A store in the memex layout declares `scope` and `visibility` in its `store.yaml` instead; see [Store layouts](records.md#store-layouts). `loadStoreSettings(storePath)`, exported from `@williamthorsen/kb/config`, returns a store's `visibility` and `scope` in either layout: from `store.yaml` in a memex store, where a `public` store counts as `shared`, whatever this file declares, and from this file, with its defaults, in a legacy store.

Matching uses dotfile-insensitive globbing, so dot-directories (`.kb`, `.git`, `.agents`) are skipped without naming them. The default targets the `content/`-scoped layout; a store with a different layout overrides `targets` to match. `loadKbConfig({ kbRoot })` returns the effective config and is exported from `@williamthorsen/kb/config`.

### Ignored notes

When the store is in a git working tree, the repository's ignore rules narrow the selection further. A note is enumerated when git tracks it, or when the repository's ignore rules don't cover it. A note that the repository ignores is therefore neither checked nor available as a wikilink target, so the check reports a link pointing at one as `wikilinks.unresolved`. That is the correct reading: Such a link is broken for every clone but the author's. This lets a store gitignore a scratch area and keep uncommitted notes there without the store's lints gating them; the `.gitignore` that `kb create` writes ignores `local/` and `*.local.md` for that purpose.

A store outside a git working tree, or a machine without git installed, keeps the filesystem walk alone. So does a `git` adapter whose `listScope` returns `undefined`. When the repository ignores every note that the walk found, which happens when a parent repository ignores the store's own directory, the run says so on stderr rather than reporting an empty note set as clean.

## Linking into another store

A wikilink names a store by qualifying its target: `[[fde:Note title]]` resolves `Note title` in the store registered as `fde`, whereas a bare `[[Note title]]` stays inside the store being checked. A qualifier is recognized only when the text before the first colon is non-empty and doesn't contain whitespace or `/`, so a title that happens to contain a colon resolves whole.

Direction is decided by `visibility`: A link may point at a store as shareable as its own or more so, never at a less shareable one. A private note may therefore link to the share-safe assertion from which its detail was stripped, while the reverse is refused, because a note's title tends to be its claim and a link into a private store discloses that claim through the link itself.

Only the stores that a run's own links name are consulted, and each is enumerated under its own `targets`/`exclude` and its own repository's ignore rules, reading note paths alone. A run whose links don't qualify any store doesn't read the registry. A named store in the memex layout takes its `visibility` from its `store.yaml`. It is not enumerated, because a link by title cannot resolve to a memex record: Once the direction check passes, the link reports `wikilinks.store-unavailable`.

| Rule                            | Severity | Reported when                                                                       |
| ------------------------------- | -------- | ----------------------------------------------------------------------------------- |
| `wikilinks.disallowed-store`    | error    | The named store is less shareable than the one being checked                        |
| `wikilinks.registry-unloadable` | error    | A run with qualified links could not load `kb.yaml`; vault-scoped, reported once    |
| `wikilinks.store-unavailable`   | warning  | The named store is registered but could not be read here, so the link is unverified |
| `wikilinks.unknown-store`       | error    | `kb.yaml` doesn't declare the named store                                           |
| `wikilinks.unresolved`          | error    | The named store doesn't contain a note of that basename                             |

`wikilinks.store-unavailable` is a warning rather than an error because a store absent from this machine, or converted to the memex layout, leaves its links unverifiable rather than broken: A correct link should not fail a check run on a machine that has not cloned the target, or in a store whose target converted first.

A run that reports `wikilinks.registry-unloadable` reports nothing per link. The run didn't look up any store, so whether one is registered is undetermined, and naming each link would send the reader to fix a registration that may already be correct.

## The declared structure: `.kb/taxonomy.yaml`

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

## Tags

`loadAliases({ kbRoot })` reads `.kb/tag-aliases.yaml` into an `AliasMap`, rejecting collisions and self-aliases at load time; an absent file yields an empty map.
`canonicalize(tag, aliases)` resolves a tag to its canonical form; `findAliasFor(tag, aliases)` returns the canonical form only when the input is a known alias.

`STANDARD_TAGS` lists the disposition tags that every store inherits (`deferred`, `obsolete`, and `rejected`), each with a one-line meaning, so that every skill applies them by the same name. A store is never required to use one, and it can alias its own spelling to one in `.kb/tag-aliases.yaml`. The set is defined in code rather than seeded into each store's files, because a seed would reach only stores created after it and would leave a copy in each store to drift.
