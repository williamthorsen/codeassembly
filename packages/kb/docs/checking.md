# Checking a store

What `check` and `kb check` report about a store, in either layout, and the vault-integrity primitives on which the checks are built. The [README](../README.md) introduces the package.

`check({ kbRoot })` runs a store's full check in one call, in either layout, and returns the store's `layout` with its result. In the legacy layout, it loads `.kb/config.yaml`, `.kb/tag-aliases.yaml`, and `.kb/taxonomy.yaml`, enumerates the notes that the config selects (inside a git working tree, the enumeration drops [ignored notes](store-config.md#ignored-notes)), and composes whole-vault integrity and taxonomy drift with the `tag-alias` and `paths` lints. It doesn't validate frontmatter, which record types own at write time, except that of [source records](records.md#source-records), which are immutable. It returns **both** the enumerated notes and the findings, so that a consumer can layer its own detectors over the same enumeration without walking the store twice.

```ts
import { check } from '@williamthorsen/kb/check';

const { notes, findings } = await check({ kbRoot });
```

The package doesn't export the lints from any subpath, so `check`, and the `kb check` command built on it, is the only way to run them. Two type-blind per-note lints catch what write-time record validation can't: `tag-alias` (warning) reports alias-vocabulary drift, and `paths.user-home` (error) reports a hardcoded `/Users/{name}/` path in captured content. The `taxonomy.*` rules, all warnings, report drift between a store's assertion folders and its declared taxonomy, and a `shared` store that doesn't declare one (see [`.kb/taxonomy.yaml`](store-config.md#the-declared-structure-kbtaxonomyyaml)). The `sources.*` rules, all errors, check [source records](records.md#source-records): a record that doesn't parse, whose document no longer matches its digest, or whose file name doesn't derive from its `external-id`, and a `sources` entry that doesn't resolve to a source record in the store; `src/lints/sources.ts` lists them. They see the notes that the store's `targets` and `exclude` admit, as every rule does. A source record's body is a verbatim document, so the `wikilinks` rules don't scan its links and `paths.user-home` doesn't scan it at all. The `config.*` rules, all warnings, report what [`.kb/config.yaml`](store-config.md#the-store-configuration-kbconfigyaml) leaves undeclared or contradicts: `config.scope-missing`, `config.kind-missing`, `config.repo-missing` for a `project` store without a `repo`, and `config.repo-unexpected` for a `domain` store with one. Both families' findings have `scope: 'vault'`: They describe the store rather than any one note. A consumer that narrows a report to selected notes must keep them rather than filter them out by path.

A structural defect in any loaded file throws a `KbLoaderError` (see below). Any other error from enumeration or the checks propagates unchanged.

`enumerateNotes({ kbRoot, config })` performs the legacy layout's enumeration on its own, and `enumerateNotePaths({ kbRoot, config })` returns the same note set as store-root-relative paths without opening a single note. Both are exported from `@williamthorsen/kb/check`; the paths-only variant serves a caller that needs the note set's shape rather than its content.

`check`, `enumerateNotes`, and `enumerateNotePaths` each take an optional `git`, a `KbGit` adapter that answers the enumeration's repository queries. It defaults to one that runs git. A consumer's tests can pass an object that implements `KbGit` and returns fixed answers, so that they don't need a real repository; `@williamthorsen/kb/check` exports the `KbGit` type and its `GitAnswer` result type.

## A store in the memex layout

In the memex layout, `check` opens the store alone through memex and reports memex's validation findings under the `memex.` prefix, such as `memex.schema` and `memex.unresolved-reference`. They take the place of the `wikilinks.*` rules and of the `sources.*` rules that parse source records and resolve citations of them. A memex finding has `scope: 'note'` only when its file is a record. Because no other store is opened, a reference into another store does not resolve; [Linking into another store](store-config.md#linking-into-another-store) applies to the legacy layout. The notes are the store's records, at store-root-relative paths under `records/`.

`tag-alias`, `paths.user-home`, which skips source records, `taxonomy.*`, over the folders under `records/assertions/`, and `config.*` run as in the legacy layout. `config.*` reads `scope` and `visibility` from `store.yaml`, where a `public` store counts as `shared`, and `kind` and `repo` from `.kb/config.yaml`. `targets` and `exclude` do not select anything, and `config.targets-ignored` (warning) reports either one when `.kb/config.yaml` declares it.

The store checks, all errors, report what memex does not know about a `kb` store; `src/check/memex-store-checks.ts` lists them. They report a leftover `content/` folder, which a writer that still uses the legacy layout creates; a `store.yaml` that lacks or changes an entry of `kb`'s declaration, which `KB_MEMEX_RECORD_TYPES` and `KB_MEMEX_SIDECARS` define in `./layout`; an observation outside `records/observations/` or a source outside `records/sources/`; a copy of a shipped schema that is missing or differs from the one that `kb` ships, which `kb scaffold --force` replaces; a source whose document no longer matches its digest; and two sources with one `external-id`, which concurrent writes can produce because memex cannot create a record exclusively.

Given a base commit through `history: { commit }`, `check` also compares the store's observations and sources with the records of the same id in that commit, which it reads through memex's `readGitTree`. `history.provenance-changed` (error) reports an observation whose provenance field, as `src/check/history-findings.ts` lists them, differs from the base, and `history.source-changed` (error) reports a source whose frontmatter or document differs; the fields that `kb`'s writers change stay editable. A record new or deleted since the base, and a base without `store.yaml`, such as the commit before a store's conversion, are not compared. `history.not-compared` (warning, `scope: 'vault'`) reports a base that `check` could not read or open, or the reason passed as `history: { unavailable }`. Without `history`, `check` does not compare, and the legacy layout ignores it.

A `store.yaml` that memex cannot read throws a `KbLoaderError`.

## Vault integrity

`checkVaultIntegrity(notes)` runs whole-vault, type-blind checks over a `{ path, body, bodyStartLine }[]` note set: An unresolved `[[link]]` is an error (`wikilinks.unresolved`), and a basename shared by two or more notes is one vault-wide warning (`wikilinks.basename`). `buildVaultIndex(notes)` builds the basename → paths index shared by the layer and curate's wikilink rewriter.

A second argument, `{ foreignStores, sourceVisibility }`, resolves [store-qualified links](store-config.md#linking-into-another-store) against the stores that they name; when the caller doesn't supply any stores, the layer treats every target as store-local, which is what `buildVaultIndex`'s other consumers get.

`scanWikilinks(body)` yields each link in a note body, with its store qualifier and target separated, and is the single definition of what counts as a link. `lookupKey(target)` reduces a target to the key that `VaultIndex` uses. The subpath exports `checkVaultIntegrity`, `buildVaultIndex`, `scanWikilinks`, and `lookupKey`, and not the parse primitives from which they are built: A consumer that detects or rewrites links calls `scanWikilinks`.

```ts
import { checkVaultIntegrity } from '@williamthorsen/kb/vault-integrity';

const findings = checkVaultIntegrity(notes);
```

## Error and exception model

The checks **return** findings; they never throw. Loaders (`loadKbConfig`, `loadAliases`, `loadTaxonomy`) **throw** a typed `KbLoaderError` on structural defects or malformed YAML, with the offending file path named in the message. `KbLoaderError` (exported from `@williamthorsen/kb/config`) declares a `kind: 'KbLoaderError'` discriminant, paired with an `isKbLoaderError` type guard, so that a caller can distinguish a recoverable config or alias defect from any other throw. A writer throws a `KbLayoutError` (exported from `@williamthorsen/kb/layout`, with its `isKbLayoutError` guard) for a store in a layout that it does not write; see [Store layouts](records.md#store-layouts). An underlying failure, such as a YAML parse error, is attached as the thrown error's `cause`. `loadKbRegistry` throws a plain `Error` on its own structural defects. I/O errors other than a missing optional file propagate.
