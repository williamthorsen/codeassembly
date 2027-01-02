<!-- readme-type: library -->

# @williamthorsen/kb

Foundation library and `kb` command for knowledge bases of Markdown notes: finding a store, reading and writing its records, and checking it. It underpins the knowledge-base skills, among them `kb-retrieve`, `kb-retrieve-events`, `kb-add`, `kb-curate`, `capture-event`, and `kb-update-events`.

<!-- section:release-notes --><!-- /section:release-notes -->

## Install

```bash
pnpm add @williamthorsen/kb             # the library
pnpm add --global @williamthorsen/kb    # the kb command
```

## Usage

Read a store's records, in either [store layout](docs/records.md#store-layouts), and check the store:

```ts
import { check } from '@williamthorsen/kb/check';
import { openKbStore } from '@williamthorsen/kb/store';

const { records } = await (await openKbStore({ root: storePath })).listAssertions();
const { findings } = await check({ kbRoot: storePath });
```

Create a store, then check it:

```bash
kb create --scope "Coding notes." --kind domain
kb check
```

## Exports

The package exposes fifteen subpath entries plus a root barrel:

| Entry               | Description                                                                    |
| ------------------- | ------------------------------------------------------------------------------ |
| `.`                 | The most-used types plus `buildVaultIndex`                                     |
| `./check`           | `check`: Config-driven enumeration composed with vault integrity and the lints |
| `./config`          | Store settings in either layout, `.kb/config.yaml`, and `KbLoaderError`        |
| `./create`          | `create`: Scaffold a new store and register it in `kb.yaml`                    |
| `./discovery`       | KB root discovery and `kb.yaml` registry loading, merging, and writing         |
| `./filesystem`      | Filesystem-existence helpers with an explicit absence policy                   |
| `./frontmatter`     | Note parsing into typed frontmatter                                            |
| `./layout`          | The store's on-disk layout: every path inside a `.kb/` store derives from here |
| `./note-io`         | Type-blind note read/write as an ordered frontmatter field map                 |
| `./records`         | The typed `assertion`/`event`/`source` record parsers and renderers            |
| `./scaffold`        | The canonical set that a store contains, and the idempotent writer over it     |
| `./store`           | `openKbStore`, the record writers, and the guard that every writer consults    |
| `./sources`         | `writeSource` and `findSource`: Store and look up verbatim external documents  |
| `./tags`            | `.kb/tag-aliases.yaml` loading, tag canonicalization, and the standard tags    |
| `./taxonomy`        | `.kb/taxonomy.yaml` loading, comment-preserving declaration, and path mapping  |
| `./vault-integrity` | Type-blind `[[link]]` scanning, resolution, and basename-uniqueness checks     |

The guard compares a store's `min-writer-level` with `WRITER_LEVEL`, from `./store`; the description of `WRITER_LEVEL` in [`src/store/writer-level.ts`](src/store/writer-level.ts) states when a change raises it.

## Documentation

- [Knowledge-base registry](docs/registry.md): How a store is found, and how the `kb.yaml` registry files declare and merge stores.
- [Store configuration](docs/store-config.md): What `.kb/config.yaml`, `.kb/taxonomy.yaml`, and `.kb/tag-aliases.yaml` declare, and which stores may link into which.
- [Records](docs/records.md): The two store layouts, the record readers and writers, source records, and note parsing.
- [Checking a store](docs/checking.md): What `check` and `kb check` report, the vault-integrity primitives, and the error model.
- [The `kb` command](docs/cli.md): What each subcommand does beyond its `--help`.
- [Maintaining a store](docs/store-maintenance.md): Formatting a store, the shared hooks and CI, converting a store to the memex layout, and the readyup kit that checks a store's setup.
