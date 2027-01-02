# The `kb` command

What each `kb` subcommand does beyond what its `--help` prints. The [README](../README.md) introduces the package.

The package provides a `kb` bin with six subcommands: `check`, `convert`, `create`, `scaffold`, `set-default`, and `taxonomy`. `kb --version` (or `-V`) prints the package's version, and `kb --help` lists the commands and the global options.

## kb create

`kb create` scaffolds a new knowledge base in the current directory and registers it in the user-global `~/.agents/kb.yaml`.

```bash
kb create --scope "Coding notes." --kind domain                 # scaffold the current directory, register under its name
kb create --scope "Notes about kb." --kind project --repo williamthorsen/codeassembly
kb create --scope "Coding notes." --kind domain --name coding   # register under an explicit name
kb create --scope "Coding notes." --kind domain --description "Coding notes"   # describe the registry entry
kb create --scope "Coding notes." --kind domain --no-register   # scaffold without writing the registry
```

`--scope` and `--kind` are required, and `kb create` writes them, with `--repo`, into [`.kb/config.yaml`](store-config.md#the-store-configuration-kbconfigyaml). `--kind project` requires `--repo <owner/name>`, and `--kind domain` rejects it. A missing or invalid declaration is a usage error (exit 2), and the command writes nothing.

It creates these files and directories:

| Path                                              | Contents                                                                                                                                                                                              |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.agents/preferences.yaml`                        | The store's name as `project.slug`, and `#` as `project.ticket_ref_prefix`, which the agent skills read                                                                                               |
| `.claude/CLAUDE.md`                               | An import of the repository-root `AGENTS.md`, which `/update-project-guidance` authors                                                                                                                |
| `.editorconfig`                                   | Width, indentation, and line endings; see [Formatting a knowledge base](store-maintenance.md#formatting-a-knowledge-base)                                                                             |
| `.github/workflows/code-quality.yaml`             | A CI stub that calls the shared checks; see [Checks for a store's hooks and CI](store-maintenance.md#checks-for-a-stores-hooks-and-ci)                                                                |
| `.gitignore`                                      | The Obsidian, OS, local-only, and installed-tool paths that every store leaves untracked                                                                                                              |
| `.kb/config.yaml`                                 | The declared `scope`, `kind`, and `repo`, above the commented check defaults                                                                                                                          |
| `.kb/tag-aliases.yaml`                            | An empty `aliases: {}` map                                                                                                                                                                            |
| `.prettierrc.yaml`                                | The canonical formatting config; see [Formatting a knowledge base](store-maintenance.md#formatting-a-knowledge-base)                                                                                  |
| `content/`, `content/events/`, `content/sources/` | The note tree; `capture-event` writes events to `content/events/`, `kb-update-events` edits them in place, and `writeSource` writes [source records](records.md#source-records) to `content/sources/` |
| `content/sources/.gitattributes`                  | `-text`, which keeps git from converting a [source record](records.md#source-records)'s line endings                                                                                                  |
| `lefthook.yml`                                    | A git-hook stub that loads the shared hooks; see [Checks for a store's hooks and CI](store-maintenance.md#checks-for-a-stores-hooks-and-ci)                                                           |
| `README.md`                                       | The store's name as its title, and the declared `scope`                                                                                                                                               |

The commented check defaults are serialized from the in-package `defaultKbConfig` and the Prettier config from `canonicalPrettierConfig`, so a new store cannot drift from the bundled values.

The name defaults to the directory's base name; `--name` overrides it and `--no-register` scaffolds without writing the registry. `--description` sets the new entry's description, and requires registration: Combining it with `--no-register` is a usage error. The registry write preserves any existing comments in `kb.yaml` and leaves the `kbs:` entries alphabetically ordered, which tidies a registry that has drifted out of order as stores are added. `kb create` refuses to overwrite: It exits 2 if the directory already contains a `.kb/` store, or if the chosen name is already registered in the user-global or user-local registry. Use `kb scaffold` to add canonical files to a store that already exists.

`kb create` also keeps a default knowledge base set, judging from the user-global registry alone, which is the file that it writes. When that registry's top-level `default_kb` pointer is unset and the new store is the only KB that it registers, the new store becomes the default. When it registers other KBs and `default_kb` is unset, `kb create` prompts for one on an interactive terminal, and points to `kb set-default` when stdin is not interactive. An existing `default_kb` is never overwritten.

## kb scaffold

`kb scaffold` writes into an existing knowledge base any canonical file that it lacks, so that a store created before a given file existed can acquire it.

```bash
kb scaffold                  # back-fill the nearest ancestor .kb/ store
kb scaffold --kb coding      # back-fill the named store from the kb.yaml registry
kb scaffold --force          # also replace every managed file with a fresh seed
```

The canonical set is the one that `kb create` writes, defined once and shared by both commands so that neither can drift from the other. When a store lacks `.kb/config.yaml`, `kb scaffold` writes it without `scope` or `kind`, so `kb check` warns until they are added. The `.agents/preferences.yaml` seed names the store after its registry entry, or, for a store that isn't registered, after its repository's main worktree, so that a run from a linked worktree doesn't take the worktree's directory name. `.kb/taxonomy.yaml` is not part of it: `kb taxonomy init` derives that file's content from the notes that a store already contains rather than writing a fixed template.

The store's layout selects the set: A store whose root contains `store.yaml` receives `records/`, `records/observations/`, `records/sources/`, its `.gitattributes`, and copies of the kb schemas in `schemas/` in place of `content/` and its folders. `kb scaffold` does not write `store.yaml`, so it scaffolds a directory without one in the legacy layout. `kb scaffold --help` lists each layout's set.

Each canonical file is either managed or seeded, as [`src/scaffold/canonical-set.ts`](../src/scaffold/canonical-set.ts) declares. kb owns a managed file whole, such as `.editorconfig`, `.prettierrc.yaml`, and a memex store's schema copies. A seeded file is the store's once written. An existing file is left untouched unless `--force` is given, which replaces each managed file with a fresh seed and discards any edits to it; a seeded file, such as `.gitignore`, `.kb/config.yaml`, or `.kb/tag-aliases.yaml`, is never replaced. A store therefore keeps hooks of its own in `lefthook-local.yml` and CI of its own in a workflow file of its own. A directory doesn't have content to replace, so `--force` applies to files alone. The command reports each canonical path as `created`, `present`, or `replaced`.

In a clone where lefthook's hooks are installed, `kb scaffold` then runs `lefthook install`, which refreshes lefthook's copy of the [shared hooks](store-maintenance.md#checks-for-a-stores-hooks-and-ci), so that a pin raised there takes effect in the store at once. The command reports whether the refresh ran; a refresh that does not run leaves the exit code at 0. `kb scaffold --help` gives the wording of the report.

Store resolution matches `kb check`: the nearest ancestor `.kb/` directory, or a `--kb <name>` entry in the merged `kb.yaml` registry. The command exits 2 on four grounds: the store doesn't resolve, the registry marks the resolved store `readonly`, the resolved path doesn't contain a `.kb/`, or the store refuses this release's writes, as [Store layouts](records.md#store-layouts) states. The third keeps the command to back-filling a store rather than creating one, which is `kb create`'s job; a registry entry names a path without guaranteeing that a store exists there.

## kb set-default

`kb set-default` sets, clears, or interactively chooses the user-global default knowledge base: the top-level `default_kb` pointer in `~/.agents/kb.yaml`.

```bash
kb set-default coding   # set default_kb to the registered KB "coding"
kb set-default --none   # clear default_kb
kb set-default          # list the registered KBs and choose interactively
```

With a name, it sets `default_kb` to that KB, exiting 2 if the name is not registered. With `--none`, it clears the pointer. Without arguments on an interactive terminal, it lists the registered KBs, marking the current default and offering a `(none)` option, and writes the choice; cancelling with an empty line leaves the registry unchanged. Without arguments on a non-interactive stdin, it exits 2 rather than hanging. The command accepts and lists only the KBs that the user-global registry itself registers, because other machines that share that file lack this machine's user-local entries, and its writes preserve existing comments and formatting. When the user-local registry sets `default_kb`, which overrides the written value on this machine, the command says so after the write.

## kb check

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

`kb check` resolves the store from the nearest ancestor `.kb/` directory, or from a `--kb <name>` entry in the merged `kb.yaml` registry (see [Merge semantics](registry.md#merge-semantics)). The default output groups findings by file; `--json` emits `{ store, summary, findings }`. A clean run's status glyph prints as an emoji on a terminal and as a word elsewhere; `--output-style <auto|plain|rich>`, which every `kb` command accepts, or `KB_OUTPUT_STYLE` forces either. The command is read-only and never writes to the store.

**Targeting.** Path arguments and `--vs` each scope the run to a subset of notes; they are mutually exclusive, and both compose with `--kb` and `--json`. Cross-note rules always resolve against the whole store, and a store-qualified link against the whole store that it names, so a targeted run never misreports a link to an unselected note; only the report and the exit code narrow to the selection.

- **`[paths...]`**: One or more glob patterns, files, or directories (store-root-relative). Because the command expands globs itself, a quoted glob behaves the same as a shell-expanded one. A directory checks every note beneath it. A path that doesn't match any note is a usage error, unless it names a real non-note (a README, a triage note, or a file that `exclude` or git rules out), which is skipped silently.
- **`--vs <ref>`**: The notes changed between the working tree and the merge-base of `<ref>` and HEAD. The diff follows renames (checking the destination), includes uncommitted edits to tracked notes, and excludes deletions, so a run over a `git mv`-heavy migration batch reports the notes that the batch actually touched.

Because the exit code reflects only the selected notes, a per-batch or pre-commit gate can pass while the rest of the vault still has a migration backlog.

**Base.** In the memex layout, the command compares the store's observations and sources with the records at a base, as [A store in the memex layout](checking.md#a-store-in-the-memex-layout) describes. `--base <ref>` sets the base to the merge-base of `<ref>` and HEAD; without it, the base is the merge-base of `@{upstream}` and HEAD. [Checks for a store's hooks and CI](store-maintenance.md#checks-for-a-stores-hooks-and-ci) states the base that each shared check uses. `--base` composes with every other option, and a store in the legacy layout accepts it without being compared.

Exit codes:

| Code | Meaning                                                                                                                                                                       |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0`  | No error-severity findings in the checked notes (warnings are allowed). A run that doesn't select any notes also exits 0.                                                     |
| `1`  | One or more error-severity findings in the checked notes.                                                                                                                     |
| `2`  | A usage error, an unresolvable store or `--vs` or `--base` ref, a path that doesn't match any note, or a malformed `config`, `tag-aliases`, `taxonomy`, or `store.yaml` file. |

A finding with `scope: 'vault'` describes the store rather than any one note, so it is reported under every run, including a targeted one, a `--vs` one, and one that didn't match any notes at all.

## kb convert

`kb convert` converts a store from the legacy layout to the [memex layout](records.md), applying the conversion that `convertStore` in [`src/convert/`](../src/convert/) computes. It resolves the store as `kb scaffold` does: `--kb <name>`, or the nearest ancestor `.kb/`. [Converting a store to the memex layout](store-maintenance.md#converting-a-store-to-the-memex-layout) states when to run it.

```bash
kb convert --dry-run --all   # report what converting every registered store would do
kb convert --kb notes        # convert the store registered as notes
```

The command converts the store in two commits in the store's repository, limited to the store's directory. The first renames every moved file with `git mv` and changes nothing else, so `git log --follow` follows each file across it. The second rewrites the moved records, writes `store.yaml` and the memex layout's canonical files, declares the converting kb's writer level as `min-writer-level` in `.kb/config.yaml`, and removes `.kb/schema.yaml`. It writes a seeded file, such as `.gitignore`, only when the store lacks it, so a store's `.gitignore` keeps every entry of its own. The second commit stages only the paths that the conversion writes or deletes, so a file that the store ignores stays untracked. A store without any file to move, such as one without records, gets the second commit alone, and its `commits` lacks `move`. Both commits skip the repository's git hooks: The store's pre-commit hook runs Prettier, and in the first commit the legacy `.prettierrc.yaml`, which exempts only `content/sources/**`, would let it reformat the source records under `records/sources/`, whose documents must match their digests. The command also removes each folder that the moves empty, which git does not track; a folder that still contains an ignored file stays, and `kb check` then reports it.

The store's `id` is the name of the `kb.yaml` registry entry whose path is the store, and its `title` is that entry's `description`. The command refuses, without writing anything, a store that:

- already has `store.yaml`
- is not in a git working tree, or has uncommitted or untracked files
- has no registry entry, or an entry without a `description` or marked `readonly`
- is on a branch without an upstream that can be fetched, whose upstream already has `store.yaml`, or whose `HEAD` is behind, ahead of, or diverged from its upstream, because another clone may have converted the store
- contains anything that the conversion refuses, such as a record that does not parse or a link to another store

It also refuses every store when the running kb is older than the newest release of `@williamthorsen/kb` on the npm registry, or when the registry cannot be reached, because a conversion relies on the newest release's safeguards. `npx --yes @williamthorsen/kb@latest convert` runs the newest release.

Every run, `--dry-run` included, looks up the newest release and fetches the branch's upstream, which updates its remote-tracking ref. `--dry-run` (`-n`) reports the conversion and every refusal and writes nothing to the store. `--all`, which requires `--dry-run`, reports every store in the registry, and names each one whose path is not a directory on this machine as absent; a conversion itself runs on one clone at a time. The text report gives each store's counts of moves, writes, and deletions; `--verbose` (`-v`) lists each one. `--json` prints `{ "stores": [...] }`: each entry has the store's `name`, `path`, `status` (`planned`, `converted`, `failed`, `refused`, or `absent`), and `refusals` (`{ path, reason }`, with `.` for the store as a whole); a `planned`, `converted`, or `failed` entry adds `conversion`, with its `moves`, the paths that it `writes`, and its `deletions`; a `converted` entry adds the `commits`, `move` and `rewrite`; and a `failed` entry, for a conversion that stopped partway, adds `failure`, with the `step` at which it stopped, git's `message`, and the `moveCommit` when the move commit was made.

A conversion that stops after the first commit leaves that commit in place and names it on stderr. Discarding the store's uncommitted changes and running `git reset --keep HEAD~1` returns the store to its state before the conversion.

Exit codes:

| Code | Meaning                                                                           |
| ---- | --------------------------------------------------------------------------------- |
| `0`  | The store converted, or the dry run found no refusal. An absent store is not one. |
| `1`  | A store was refused, or the conversion stopped partway.                           |
| `2`  | A usage error, an unresolvable store, or a `kb.yaml` that does not load.          |

## kb taxonomy

`kb taxonomy init` derives a starting taxonomy from the notes that a store already contains, so that a taxonomy can be introduced to a populated store without every folder being reported as undeclared.

```bash
kb taxonomy init             # declare every folder containing notes, and its ancestors
kb taxonomy init --kb coding # back-fill the named store from the kb.yaml registry
kb taxonomy init --merge     # add only the domains that an existing taxonomy omits
```

Every derived domain is written under `provisional:` without a description: The command cannot invent descriptions, and provisional already means "declared, not yet reviewed". Because the command derives the domains from the same enumeration that `kb check` reads, a later `kb check` doesn't report any taxonomy drift for a back-filled store. In a store in the memex layout, it derives them from the folders of the store's assertions under `records/assertions/`.

Without `--merge`, a store that already declares a taxonomy is left untouched and the command exits 2. So does a store that refuses this release's writes, as [Store layouts](records.md#store-layouts) states.
