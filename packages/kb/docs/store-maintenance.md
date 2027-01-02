# Maintaining a store

How a store is formatted, which checks its hooks and CI run, how it converts to the memex layout, and how its repository setup is checked. The [README](../README.md) introduces the package.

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

A store in the memex layout overrides `records/sources/**` in place of `content/sources/**`. Neither is stylistic, and the scaffolded file states this reasoning in its own header so that the reasoning stays with the store. The override makes Prettier skip every [source record](records.md#source-records), which contains a document verbatim with a digest of its bytes: Formatted, the document would no longer match its digest. `embeddedLanguageFormatting: off` leaves a note's YAML frontmatter unformatted. If Prettier formatted the frontmatter, it would break a long `tags` or `addressed-by` list across several lines, which `renderNote` would put back onto one the next time anything writes the note. Without this option the formatter and the note writer rewrite each other's output without end, and every note with a list past the print width is rewritten on each pass.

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
- `kb check` for the store's own rules; see [kb check](cli.md#kb-check).
- The kb readyup kit for the store's canonical files; see [Checking a store's repository setup](#checking-a-stores-repository-setup).

In a memex store, `kb check` compares the records with a base. The pre-push hook uses the merge-base of the branch's upstream and HEAD. CI uses the pull request's base commit or the push's previous commit. A CI run whose clone does not contain such a commit, such as a `workflow_dispatch` run, a push that creates the branch, or a force-push, passes `kb check` no base, and `kb check` warns that the comparison did not run.

Every store shares one definition of these checks, kept in this repository: the reusable workflow [`.github/workflows/kb-checks.yaml`](../../../.github/workflows/kb-checks.yaml) and the lefthook config [`lefthook/kb-hooks.yml`](../lefthook/kb-hooks.yml). Both pin the versions of Prettier, readyup, and kb that they run, so a version bump made there reaches every store. The kb workspace's `versionReferences` in [`.config/release-kit.config.ts`](../../../.config/release-kit.config.ts) declare both files, so `release-kit prepare` rewrites their kb pins on each kb release. The release commit sets the new kb version in both files before the publish workflow puts that version on npm, so every store's checks fail until the publish succeeds; when a publish fails, rerun it. A Prettier or readyup bump is made in both files by hand, and a test fails while the two disagree. A store keeps only two stubs, which `kb create` and `kb scaffold` write: `.github/workflows/code-quality.yaml`, whose one job calls the shared workflow at `main` on the runner that the repository's `CI_RUNS_ON` variable names, and `lefthook.yml`, which loads the shared hooks through lefthook `remotes` and refetches them hourly. `kb scaffold` also refreshes them in a clone where they are installed.

The stubs are the same in every store. A store adds hooks of its own in `lefthook-local.yml`, which lefthook merges with `lefthook.yml`, and CI of its own in a workflow file of its own.

To move a store onto the shared definitions:

1. Move any hook of the store's own into `lefthook-local.yml`, and any CI job into a workflow file of its own: `kb scaffold --force` replaces `lefthook.yml` and `code-quality.yaml` outright.
2. Run `kb scaffold --force` in the store, and commit the result.
3. Run `lefthook install` in each clone of the store. lefthook must be installed on the machine. A later `kb scaffold` in a clone that has the hooks installed refreshes them itself.

## Converting a store to the memex layout

Each store converts once, on one clone, with [`kb convert`](cli.md#kb-convert). A second conversion would mint a second set of record ids, so the order matters:

1. Merge every machine's pending records into the store's default branch. kb cannot check this step, because one clone does not see the records that another machine has not pushed. A record written in the legacy layout and merged after the conversion stays under `content/`, which `kb check` reports as `store.content-folder`.
2. Run `kb convert --dry-run --all` on one machine, and resolve each refusal that it reports.
3. In one clone of the store, run `kb convert`, then `prettier --write .`, commit what Prettier changed, run `kb check`, and push the commits. The conversion lengthens links without realigning the tables that contain them, so Prettier realigns them; a link in a table is written with `\|`, which keeps the link intact in the realigned table. The command refuses a kb older than the newest release, a clone that differs from its upstream, and one whose upstream is already converted; see [`kb convert`](cli.md#kb-convert) for its refusals. Two clones that convert at the same moment remain possible: The second push is then rejected, before anything merges.

The conversion declares its kb's writer level as `min-writer-level` in the store's `.kb/config.yaml`, so that a writer of an older level refuses the store and names the upgrade. A writer in another clone that is still in the legacy layout refuses to write once a fetch has brought the converted upstream, and names the pull. Both refusals come from writers of the release that introduced them and later ones; see [Store layouts](records.md#store-layouts). A writer of an earlier release writes regardless, so the first conversion after that release still needs every machine's writers on that release or later.

A link into the converted store from a store still in the legacy layout reports `wikilinks.store-unavailable`, a warning, because a link by title cannot resolve to a memex record; see [Linking into another store](store-config.md#linking-into-another-store).

## Checking a store's repository setup

The package publishes a [readyup](https://www.npmjs.com/package/readyup) kit that checks each file of the canonical set in a store's repository: A managed file must match the seed of the kb version that the kit comes from, and a seeded file must be present. Each failing check names its fix, `kb scaffold` for an absent file and `kb scaffold --force` for a stale one.

The shared checks run the kit at the kb version that they pin. A store that has not adopted them runs the kit by hand. It does not have a `package.json` that depends on kb, so readyup's `npm:` source cannot reach the kit; run it from the published package instead, naming the kb version:

```bash
npx --yes --package readyup rdy run --url https://unpkg.com/@williamthorsen/kb@<version>/.readyup/kits/default.js
```

The kit of the `codeassembly` package checks the agent wiring that a store shares with every repository, such as `.agents/preferences.yaml` and the `AGENTS.md` import.
