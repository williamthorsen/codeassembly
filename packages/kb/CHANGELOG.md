# Changelog

All notable changes to this project will be documented in this file.

## 0.23.0 — 2027-01-02

### 🎉 Features

- Adds the `min-writer-level` key to `.kb/config.yaml`, which makes every record writer of a release with a lower `WRITER_LEVEL` refuse the store: `createAssertion`, `updateAssertion`, `supersedeAssertion`, `createObservation`, and `updateObservation` return the new `outdated` refusal, `writeNote`, `writeSource`, `writeTaxonomy`, and `scaffold` throw a `KbWriteGuardError`, and `kb scaffold` and `kb taxonomy` exit with code 2. (#2489)
- Makes every record writer refuse to write to a legacy-layout clone whose upstream already contains `store.yaml` as of the last fetch, because another clone converted the store, and names `git pull` as the remedy. (#2489)
- Makes `kb convert` refuse to convert when the running kb is older than the newest `@williamthorsen/kb` release on npm or when the registry lookup fails, naming `npx --yes @williamthorsen/kb@latest convert` as the remedy, and sets `min-writer-level` in the converted store so that older writers refuse it. (#2489)

### 🐛 Bug fixes

- Upgrade lint packages and fix EdgeDragPan's leaked drag listeners (#2490)

  Fixes the issue that `StatechartCanvas` kept panning its chart and calling `onPan` after it unmounted in the middle of a drag on a transition, and upgrades the repository's lint packages, replacing `eslint-plugin-react` with `@eslint-react/eslint-plugin` in `codeassembly-agent-logic`.

- Fixes the issue that `kb convert` wrote a record link on a Markdown table row with a bare `|` label separator, which ended the table cell and broke the link, by writing `\|` on table rows. (#2491)
- Fixes the issue that `kb check` and `kb convert` read a table-escaped wikilink such as `[[Target\|Label]]` as a link to a target named `Target\`, which misreported or misresolved the link, including in a relation value such as `supersedes`. (#2491)
- Fixes the issue that the closing message of `kb convert` and the conversion steps in the store-maintenance guide left out running `prettier --write .` and committing its changes before the push, the step that realigns the tables whose links the conversion made longer. (#2491)
- Fixes the issue that `kb convert` and `kb scaffold --force` replaced a store's `.gitignore` with the canonical seed and dropped the store's own entries, and that the readyup kit reported a store's edited `.gitignore` as differing from its seed. (#2492)
- Fixes the issue that the rewrite commit of `kb convert` staged the whole store directory and committed untracked files that the store ignores; it now stages only the paths that the conversion writes or deletes. (#2492)

## 0.22.1 — 2027-01-01

### 🐛 Bug fixes

- Fixes the issue that `kb convert` converted a store again, with a second set of record ids, in a clone that had not pulled a conversion pushed from another clone, by making the command fetch the branch's upstream and refuse a branch without a fetchable upstream, an upstream that already has `store.yaml`, and a `HEAD` that differs from the upstream. (#2484)

## 0.22.0 — 2026-12-31

### 🎉 Features

- Adds a typed `sources` field to `KbStoredAssertion`, whose entries are `KbAssertionSource` values (`{ record }` or `{ url, kind, ref }`). The store readers parse that field in both the legacy and the memex layout, and the assertion writers render it in the store's layout and refuse as `invalid` an entry that the layout cannot hold. (#2481)

## 0.21.1 — 2026-12-30

### Notes

- Forced version bump.

## 0.21.0 — 2026-12-30

### 🎉 Features

- Adds `loadStoreSettings(storePath)` to `@williamthorsen/kb/config`, which returns a store's `visibility` and `scope` from `store.yaml` in a memex-layout store, counting a `public` store as `shared`, and from `.kb/config.yaml` with its defaults in a legacy store. (#2479)

## 0.20.0 — 2026-12-29

### 🎉 Features

- Makes the shared `kb-checks.yaml` workflow pass the pull request's base commit, or the push's previous commit, to `kb check --base`, so that `kb check` compares a memex store's records with that commit rather than warning that the comparison did not run. (#2472)
- Adds the `kb convert` command, which converts a store to the memex layout in a commit of `git mv` renames followed by a rewrite commit, so that `git log --follow` follows each moved file, and which refuses a store that is already converted, unregistered, outside git, or has uncommitted changes; `kb convert --dry-run --all` reports what converting every registered store would do. (#2476)
- Makes `kb scaffold` read the scope of a memex-layout store, and `kb check` the visibility of a linked one, from its `store.yaml`, and makes `kb check` report a permitted link into a memex store as the `wikilinks.store-unavailable` warning, because a link by title cannot resolve to a memex record. (#2476)

### 🏗️ Internal features

- Adds `convertStore` in `packages/kb/src/convert/convert-store.ts`, which returns the moves, writes, and deletions that convert a legacy kb store to the memex layout, or every refusal from every stage at once, each with the store-relative path to which it applies. (#2474)
- Defines the conversion that `convertStore` computes: Each assertion and source gets a `<slug>--<ulid>` file name, every file under `content/` moves to `records/` with `events/` renamed to `observations/`, fields take their memex names, wikilinks and Markdown links, including their anchors, point to the new paths and heading texts, `store.yaml` is written and `.kb/config.yaml` rewritten, and `.kb/schema.yaml` is deleted. (#2474)
- Has `convertStore` open the converted store in memory through memex and return each error that memex reports as a refusal, which means that a returned conversion passes memex validation. (#2474)

### 🧪 Tests

- Adds tests for a memex-layout source whose document does not end with a newline: A `writeSource` test writes a CRLF document and reads it back byte for byte through `findSource`, and a tool test asserts that `kb check` does not report any finding for such a source. (#2473)

### 📚 Documentation

- Names `memex store check` in place of the deprecated `memex check` as the command that validates a store against its schemas in `packages/kb/docs/records.md`. (#2477)

## 0.19.0 — 2026-12-29

### 🎉 Features

- Adds `openKbStore`, exported from `@williamthorsen/kb/store`, which reads the observations, assertions, and sources of a store in either the legacy layout or the memex layout and returns them as one set of record types with memex field names. (#2461)
- Ships the memex schemas for an observation and the overlays for an assertion and a source in `schemas/v1/`, exported as `@williamthorsen/kb/schemas/*`, so that a memex-layout store can declare `kb`'s record types. (#2461)
- Adds `detectStoreLayout`, which reports a store whose root contains `store.yaml` as memex-layout, and makes `writeNote`, `writeSource`, `writeTaxonomy`, `scaffold`, and `check` throw a `KbLayoutError` for such a store, and `kb scaffold`, `kb check`, and `kb taxonomy init` exit 2 for one. (#2461)
- Adds `createObservation`, `updateObservation`, `createAssertion`, `updateAssertion`, and `supersedeAssertion` to `@williamthorsen/kb/store`, each of which writes a record in the layout that the store is in and returns either the record as written or a refusal whose reason is `exists`, `invalid`, or `not-found`. (#2463)
- Extends `writeSource` and `findSource` to a memex store, in which `writeSource` writes a `document` of kind `source` to `records/sources/` and `findSource` looks it up by its `external-id`. (#2463)
- Extends `scaffold` and `kb scaffold`, which refused a memex store, to write that layout's canonical set into one: `records/` with its observations and sources folders, the sources folder's `.gitattributes`, a Prettier override for `records/sources/**`, and copies of the kb schemas. (#2463)
- Extends `kb taxonomy init` and `writeTaxonomy` to a memex store, for which `kb taxonomy init` derives the domains from the folders of the assertions under `records/assertions/`. (#2463)
- Names the `@williamthorsen/kb/store` record writers in the `KbLayoutError` that `writeNote` throws for a path inside a memex store. (#2463)
- Exports the store-relative paths of the memex layout from `@williamthorsen/kb/layout`, such as `RECORDS_DIR`, `MEMEX_SOURCES_DIR`, and `SCHEMA_COPY_FILES`. (#2463)
- Extends `kb check` and `check` to validate a store in the memex layout, which they refused before, by reporting memex's validation findings under the `memex.` prefix and running the `tag-alias`, `paths`, `taxonomy`, and `config` lints over the store's records. (#2468)
- Adds store checks to `kb check` for a memex-layout store, which report as errors a leftover `content/` folder, a `store.yaml` that lacks `kb`'s record-type declaration, an observation or source outside its folder, a schema copy that is missing or differs from the shipped one, a source whose document no longer matches its digest, and two sources with one `external-id`. (#2468)
- Adds `KB_MEMEX_RECORD_TYPES`, `KB_MEMEX_SIDECARS`, and `findDeclarationDefects` to `./layout`, which define the `store.yaml` declaration of `kb`'s record types, including the `verbatim` setting under which `writeSource` writes a source document that contains `[[...]]` text byte for byte, and report each entry that a manifest lacks or declares differently. (#2468)
- Adds a comparison to `kb check` that reports an observation in a memex store whose provenance fields (`id`, `record-type`, `created-at`, `session`, `cwd`, `repo`, `harness`) changed since a base commit as `history.provenance-changed`, and a source whose frontmatter or document changed as `history.source-changed`, warning with `history.not-compared` when the base cannot be resolved or opened. (#2469)
- Adds the `--base <ref>` option to `kb check`, which compares the store with the merge-base of `<ref>` and HEAD in place of the default merge-base of the branch's upstream and HEAD, and exits with code 2 when `<ref>` does not resolve. (#2469)
- Adds a `history` option to the `check()` function, which takes either `{ commit }` to compare a memex store with that commit or `{ unavailable }` to report the reason given as a `history.not-compared` warning. (#2469)

### ⚙️ Tooling

- Replaces `import.meta.main`, which Node provides only from 24.2, in the agent-logic corpus, schema, and instructions scripts and in the kb `truncate-millisecond-captured-at.ts` script with a check that compares `import.meta.filename` with the real path of `process.argv[1]`, which makes the scripts run on Node 24.0 and 24.1 instead of exiting without doing anything. (#2448)

### 📦 Dependencies

- Adds `@williamthorsen/memex` 0.1.0 as a dependency of `@williamthorsen/kb` and raises the package's `engines.node` range from `>=24` to `>=24.16.0`, which memex requires. (#2461)
- Upgrades `@williamthorsen/memex` from 0.1.0 to 0.2.0, which renames the record-type setting `slug` to `has-slug` and accepts a wider range of `date` values. (#2468)

### 📚 Documentation

- Moves the reference sections of the `kb` README into `checking.md`, `cli.md`, `records.md`, `registry.md`, `store-config.md`, and `store-maintenance.md` under `packages/kb/docs/`, which keeps the README under npm's size limit once release-kit adds the release notes, and points the `kb create` and `kb scaffold` help at `docs/store-maintenance.md`. (#2471)

## 0.18.0 — 2026-12-24

### 🎉 Features

- Adds the `taxonomy.missing` warning, which `kb check` reports once for a `shared` store whose `.kb/taxonomy.yaml` is absent or doesn't declare any domains, and whose message names `kb taxonomy init` as the command that derives the domains from the store's notes. (#2445)

### 📚 Documentation

- Replaces the `--store @default` and `--store @feedback` rules restated in `packages/kb/README.md` with a link to `capture-event`'s "Store selection" section, and states that a capture reads `default_kb`, `feedback_kb`, and store entries from the user registry files alone because the capture helpers of `codeassembly-guidance` don't pass `projectDir` to `loadKbRegistry`. (#2442)

## 0.17.1 — 2026-12-23

### 🐛 Bug fixes

- Fixes the issue that `kb scaffold` left a clone's pre-push hook running the previous pin of the shared hooks for up to a day, by having the command run `lefthook install` in a clone whose lefthook hooks are installed and report the result in a `Shared hooks:` line, with a failed refresh reported on stderr and the exit code left at 0. (#2434)
- Shortens the refetch interval of the shared hooks in the seed `lefthook.yml` from 24 hours to 1 hour, which limits how long a clone runs an outdated pin when `kb scaffold` has not run in it; an existing store adopts the new seed through `kb scaffold --force`. (#2434)

## 0.17.0 — 2026-12-23

### 🎉 Features

- Adds `--version` and `-V` to the `kb` command, which print the package's version and exit 0, and lists them with `--help` and `-h` in the top-level help. (#2432)

### 🐛 Bug fixes

- Fixes the issue that a store scaffolded by kb 0.16.0 failed the repository-setup check of the shared `kb-checks.yaml` workflow and `kb-hooks.yml` hooks, whose 0.14.0 kit reported that the store's `.prettierrc.yaml` differs from its seed, by raising their kb pin to 0.16.0 for both `kb check` and the readyup kit. (#2426)

### ⚙️ Tooling

- Declare the kb pins as release-kit version references (#2431)

  Declares the kb pins in `.github/workflows/kb-checks.yaml` and `packages/kb/lefthook/kb-hooks.yml` as `versionReferences` of the kb workspace in `.config/release-kit.config.ts`, so that `release-kit prepare` rewrites them whenever it bumps kb, including in a run outside the release workflow, and removes the `scripts/prepare-release.ts` wrapper and `scripts/sync-kb-check-pins.ts`, which had set the pins only in that workflow.

### 📦 Dependencies

- Upgrade lint packages (#2428)

  Upgrades `@williamthorsen/eslint-config-typescript` from 23.2.1 to 23.3.0 and `typescript-eslint` from 8.76.0 to 8.77.0. Replaces the inline numeric escape sequences in `agent-logic`, `agents`, and `kb` with named constants, as required by `unicorn/no-magic-escape-sequences`, which the new config version enforces.

### 📚 Documentation

- Documents in the kb README that a release commit sets the new kb version in the shared checks before the publish workflow puts it on npm, so every store's checks fail until the publish succeeds and a failed publish must be rerun. (#2426)

## 0.16.0 — 2026-12-15

### 🎉 Features

- Adds the `source` record type and the `@williamthorsen/kb/sources` subpath, whose `writeSource` stores an external document verbatim with a SHA-256 digest and never overwrites an existing record, and whose `findSource` looks up a record by its external identifier. (#2412)
- Extends `kb check` to report a source record that does not parse, whose document no longer matches its digest, or whose file name does not derive from its `external-id`, and a `sources` citation that does not resolve to a source record in the store, and stops it from linting the links and paths inside a record's verbatim body. (#2412)
- Makes `kb create` and `kb scaffold` create `content/sources/`, with a managed `content/sources/.gitattributes` and a `.prettierrc.yaml` override that keep git's line-ending conversion and Prettier from changing a source record's bytes and failing its digest check. (#2412)

## 0.15.0 — 2026-12-08

### 🎉 Features

- Adds a user-local registry tier to `loadKbRegistry`, read from `~/.agents/kb.local.yaml` by default and merged between the user-global and project registries, in which a `drop` list removes user-global KBs, an entry of the same name overrides a user-global entry field by field, and an entry with a new name adds a KB on this machine. (#2372)
- Makes `kb create` and `kb set-default` decide the default KB and validate names against the shared user-global `kb.yaml` alone, while `kb create` refuses a name that `kb.local.yaml` registers and `kb set-default` reports a user-local `default_kb` that overrides the written value on this machine. (#2372)

## 0.14.1 — 2026-12-08

### ♻️ Refactoring

- Resolves the new unicorn reports by moving optional positional parameters into options objects, among them the `baseDir` parameter of run-core's exported `resolveBaseDir`, by replacing `String#match` with `RegExp#exec`, and by disabling `unicorn/prefer-options-parameter` at each `agents` signature whose trailing parameter is an injected `git` or `importEsbuild` test seam. (#2368)

## 0.14.0 — 2026-12-02

### 🎉 Features

- Adds a `.gitignore` to the files that `kb create` and `kb scaffold` write, which leaves Obsidian's `.obsidian/` workspace state, `.DS_Store`, machine-local notes under `local/` and `*.local.md`, and `node_modules/` untracked. (#2346)
- Adds the reusable workflow `.github/workflows/kb-checks.yaml` and the lefthook config `packages/kb/lefthook/kb-hooks.yml`, which run `prettier --check` and `kb check` with the same pinned versions of `prettier` and `@williamthorsen/kb`, so that a knowledge base runs identical checks in its git hooks and in CI. (#2349)
- Makes `kb create` and `kb scaffold` write a `lefthook.yml` stub and a `.github/workflows/code-quality.yaml` stub, which load the shared hooks and call the shared workflow at `main`, so that a version bump made in the shared files reaches every store without an edit to the store. (#2349)
- Publishes a readyup kit (a set of repository-setup checks run by `rdy`) in `@williamthorsen/kb` that reports a canonical file absent from a store's repository, or a managed file that differs from its kb seed, and names `kb scaffold` or `kb scaffold --force` as the fix. (#2352)
- Adds `.agents/preferences.yaml`, `README.md`, and `.claude/CLAUDE.md` to the files that `kb create` and `kb scaffold` write only when absent, and makes `kb scaffold` take an unregistered store's project slug from the name of its repository's main worktree rather than from a linked worktree's directory. (#2352)
- Limits `kb scaffold --force` to replacing the files that kb manages, leaving a store's `.kb/config.yaml` and `.kb/tag-aliases.yaml` as they are. (#2352)
- Adds an optional `repo` key to a `kb.yaml` entry, which names the KB's GitHub repository in `owner/name` form and which the loaded `KbRegistryEntry` returns as `repo`; the registry rejects a value in any other form. (#2353)
- Adds a repository-setup check to the shared `.github/workflows/kb-checks.yaml` workflow and the pre-push hooks in `lefthook/kb-hooks.yml`, which runs the readyup kit from `@williamthorsen/kb@0.14.0` to report a store's missing or stale canonical files, and raises the `kb check` pin in both files to the same kb version. (#2355)

### 🐛 Bug fixes

- Fixes the issue that every event written by `kb` recorded its `cwd` field as an absolute path under the home directory, which exposed the username and which `kb check` reported as a `paths.user-home` error. (#2347)
- Fixes the issue that `renderNote` ended a note with an empty body with a blank line after the closing fence, which Prettier under kb's canonical `.prettierrc.yaml` removed, and the note writer and the formatter then kept rewriting each other's output. (#2350)

### 📚 Documentation

- Adds a section to the `kb` README that names the two checks that a store's pre-commit hook and CI run, `prettier --check .` and `kb check`. (#2346)

## 0.13.0 — 2026-12-01

### 🎉 Features

- 🚨 **Breaking:** Requires `kb create` and the `create()` function of `@williamthorsen/kb/create` to declare the new store's `scope` and `kind`, plus `repo` for a `project` store, and writes that declaration into the store's `.kb/config.yaml`. (#2340)
- Adds the `scope`, `kind`, and `repo` keys to `.kb/config.yaml`, which `loadKbConfig` validates and returns, so that a store can state what belongs in it and whether it serves one repository or a subject area. (#2340)
- Adds `config.*` warnings to `kb check` for a store whose `.kb/config.yaml` omits `scope` or `kind`, omits `repo` for a `project` store, or declares `repo` for a `domain` store. (#2340)
- Keeps the `scope`, `kind`, and `repo` that a store's `.kb/config.yaml` declares when `kb scaffold --force` replaces that file with a fresh seed. (#2340)

### ⚙️ Tooling

- Upgrade the lint and TypeScript config packages (#2280)

  Upgrades `@williamthorsen/eslint-config-typescript` to 22.0.0, `@williamthorsen/strict-lint` to 15.0.0, and `@williamthorsen/tsconfig` to 0.13.0, and removes the TypeScript import resolver and its `eslint-import-resolver-typescript` dev dependency from the root lint setup.

### 📚 Documentation

- Redefines the `visibility` values of `.kb/config.yaml` in the `kb` README, the `StoreVisibility` doc comment, and the seeded config header by intent: `shared` means that every note is written to be publishable, whether or not the store has a remote yet, and `private` means that a note may contain detail that must never leave the author. (#2272)

## 0.12.0 — 2026-11-13

### 🎉 Features

- Adds an optional boolean `in_default_scope` key to `kb.yaml` registry entries, which the registry loader exposes as `inDefaultScope` on the loaded entry and rejects when its value is not a boolean, as an initial step toward letting retrieval tools search a KB by default without making it the `default_kb`. (#2270)

## 0.11.3 — 2026-11-12

### Notes

- Forced version bump.

## 0.11.2 — 2026-11-09

### ⚙️ Tooling

- Adds `packages/kb/scripts/truncate-millisecond-captured-at.ts`, which truncates each event's millisecond `captured-at` to second precision in the store named by `--kb` or in the nearest `.kb/` directory, changes only that line, and writes the result only under `--write`. (#2252)

## 0.11.1 — 2026-11-02

### 🐛 Bug fixes

- Fixes the issue that `codeassembly`, `@williamthorsen/kb`, and `codeassembly-run-core` failed to resolve for a consumer that enables the `source` export condition, such as `codeassembly bundle-helpers` or a TypeScript project that sets `customConditions: ["source"]`, because the condition pointed at TypeScript files that the published packages don't contain. (#2244)

## 0.11.0 — 2026-11-01

### 🎉 Features

- Orders the human report of `kb check` by file path and, within a file, by line, so that a file's position no longer depends on which rule reported it first; the `--json` output keeps the findings in their original order. (#2187)
- Exports `STANDARD_TAGS` and the `StandardTag` type from `@williamthorsen/kb/tags`, which list the disposition tags `deferred`, `obsolete`, and `rejected` that every store shares, each with a one-line meaning. (#2212)

### 🐛 Bug fixes

- Fixes the issue that `kb create` left its scaffold behind when the registry reported a name collision at write time, which made a retry under another name fail with `kb-exists`; `kb create` now removes the files that it created and any of its directories left empty. (#2187)

## 0.10.0 — 2026-10-23

### 🎉 Features

- Adds an optional `git` parameter, which defaults to running git, to `check`, `enumerateNotes`, and `enumerateNotePaths`, and exports the `KbGit` adapter type and its `GitAnswer` result type from `@williamthorsen/kb/check`, so that a consumer's tests can supply fixed answers to the repository queries instead of creating a real repository. (#2077)

### ♻️ Refactoring

- Moves every git invocation in kb, with the parsing of its output, into the `realGit` adapter in `git/git.ts`, which replaces `run-git.ts` and `list-git-scope.ts`, and passes the adapter through `run`, `kb check`, `kb taxonomy`, and changed-path resolution. (#2077)
- Converts property accesses on index signatures to bracket notation in every package, as `noPropertyAccessFromIndexSignature` requires. (#2153)

### 🧪 Tests

- Replaces the real git repositories in kb's enumeration, `check`, `kb check --vs`, and changed-path tests with `makeFakeGit`, a fake adapter that returns fixed answers, and moves the tests that no longer run git from the `tool` tier to `unit`. (#2077)

### 📚 Documentation

- Rewrites comments, READMEs, design docs, test titles, and the `kb taxonomy` help text in `packages/kb`, `packages/run-core`, `docs/`, and `scripts/` to follow the current writing rules. (#2127)
- Revise the agents package's prose against the current writing rules (#2128)

  Revises the comments, docs, test names, and printed messages of `packages/agents` against the current writing rules, which completes the `revise-prose` sweep of the package. The CLI's warnings now say that a guidance template or a script "is provided by more than one content root" instead of "is shipped by more than one content root".

## 0.9.0 — 2026-10-10

### 🎉 Features

- Treat the negative-quantifier construction as a plain-speech defect (#1866)

  Treats the negative-quantifier construction as a plain-speech defect, and adds a `negative-quantifier` detector to `revise-prose` that reports it. Removes the construction from the library's own guidance, including the reduced-object-relative rule's exhibits, which modeled it.

- Adds an optional `feedback_kb` key to the `kb.yaml` registry, which names the KB that receives feedback about agent guidance and follows the `default_kb` rules for validation and project-over-user precedence. (#1868)
- Replaces the `✓` that leads the `kb check` clean-run line with ✅ on a terminal and `PASS` elsewhere, and adds an `--output-style <auto|plain|rich>` option to every `kb` command and a `KB_OUTPUT_STYLE` variable to force either style. (#1897)

### 🐛 Bug fixes

- Rewords the messages and errors printed by `codeassembly`, `kb`, and the skill helpers that used "no" as a determiner, such as `no notes matched` and `no .kb/ was discovered`, which did not say whether the thing was missing or failed to match; the error codes are unchanged. (#1889)

### 🧪 Tests

- Replaces the hand-rolled `process.stderr` spies and the console output rebuilt from spy call records in the repo's tests with `captureStdio` from `@williamthorsen/toolbelt.testing`, which restores the stream when the test scope exits and buffers console output into `stdout` and `stderr`. (#2003)

### 📚 Documentation

- Rewrites "no" used as a determiner in comments, READMEs, and test titles across the repository. (#1889)

## 0.8.1 — 2026-09-21

### 🐛 Bug fixes

- Fix writing-rule violations in skill data, partials, and skills a to l (#1711)

  - Fixes writing-rule violations in shared skill data, skill partials, and a range of skills.

### 📚 Documentation

- Sweep the agents CLI, README, and scripts against the writing rules (#1735)

  - Repairs the writing-rule violations in the agents package's CLI, commands and tests, README, build and shell scripts, and `.readyup` kit, and extends those repairs to the `packages/kb` and `packages/mcp` bin wrappers, which copy the agents wrapper's comments.
  - Changes the wording of printed CLI lines, among them `status`'s `Not installed`, `install`'s warnings, and the sync report's ambient-host and rulebook-retirement lines, together with the test assertions that pin them.

- Apply comment discipline outside packages/agents (#1750)

  - Fixes three defects: The `mcp` staleness scan reported a stale build after an edit under `__fixtures__`, `__mocks__`, or `test-utils`, its stale-build warning named a rebuild command that does not exist, and `scripts/replace-separator-comments.ts` skipped the `.config` directory.
  - Derives the expected event types in the `mcp` protocol test from `runEventSchema`, so that a type added to the schema fails the test until the flow emits it.

- Align prose outside packages/agents with the writing rules (#1752)

  - Aligns the `kb create` help text and the `kb taxonomy` output and the `taxonomy.undeclared` and `taxonomy.unused` lint messages to align with writing conventions.

- Apply comment discipline to the agents tooling and the bin wrappers (#1769)

  - Deletes from the 14 `make-*-smoke-test.ts` builders the three rules that they repeated, leaving each header with the fixture that it creates and the pipeline that its own run covers. Each rule is documented once: two already on `SmokeTestInvocation` and in the smoke-test runner's header, and the third now on `SmokeTestInvocation`.
  - Converges the comment blocks of `packages/agents/bin/codeassembly.js`, `packages/kb/bin/kb.js`, and `packages/mcp/bin/codeassembly-mcp.js` on one wording, and deletes from all three the wrapper rationale that `packages/agents/README.md` documents.
  - Corrects two comments that stated something false: `install-launchers.sh`'s manual-`--help` rationale named `getopts`, which that script never calls, and `make-emit-event-smoke-test.ts` pointed at a PATH hazard that the file that it named does not document.

## 0.8.0 — 2026-09-13

### 🎉 Features

- Resolve wikilinks from a private store into a shared one (#1617)

  - Adds the store-qualified wikilink `[[store:Note title]]`, whose prefix names an entry in the merged `kb.yaml` registry, so that `kb check` resolves the link against that store rather than reporting `wikilinks.unresolved`.
  - Adds `visibility` to `.kb/config.yaml`, taking `shared` or `private` and defaulting to `private`, which sets the permitted direction: a link may point at a store as shareable as its own or more so.
  - Adds three findings for a qualified link that does not resolve, `wikilinks.unknown-store` and `wikilinks.disallowed-store` as errors and `wikilinks.store-unavailable` as a warning, so that a correct link into a store that this machine has not cloned is reported as unverifiable rather than broken.

- Add a second-person rule to the writing preferences (#1634)

  - Bans the use of the 2nd person in user- and developer-facing documentation prose.
  - Adds `second-person` to the rule names that `revise-prose` and `prose-reviser` accept, alongside `plain-speech`, so a sweep repairs a site or records a rejection under it though no detector reports its sites.
  - Moves the rulebook's `version` to `3`, so that a bound repository re-sweeps and re-adjudicates the rejections recorded under the old version.

### 🪦 Removed

- 🚨 **Breaking:** Remove the wikilink-parse primitives from the vault-integrity subpath (#1680)

  - Removes `countNewlines`, `extractTarget`, `hasNonMarkdownExtension`, `maskFencedCode`, `maskInlineCode`, and `WIKILINK` from `@williamthorsen/kb/vault-integrity`.

  Migration: Call `scanWikilinks` to find the wikilinks in a note body and their targets, in place of a scan assembled from the removed primitives.

### 📚 Documentation

- Remove jargon from description of note selection (#1640)

  - Replaces jargon with ordinary terms across `packages/kb`'s README and doc comments.

- Correct the README's claims about kb's exported functions and inputs (#1684)

  - Replaces the description of `writeFrontmatter`, which no longer exists, with a description of note writing through `@williamthorsen/kb/note-io`, and limits the `./frontmatter` exports row to parsing.
  - Documents the lints as rules that run only inside `check`, replacing the signatures of `tagAliasFindings`, `pathsFindings`, and `taxonomyFindings`, which are not exported by any subpath.

## 0.7.0 — 2026-09-08

### 🎉 Features

- 🚨 **Breaking:** Add kb scaffold to back-fill canonical files into an existing store (#1584)

  - Adds the `kb scaffold` command, which writes the canonical files (`.kb/config.yaml` and `.kb/tag-aliases.yaml`) into a knowledge base. Files are created if missing, or replaced if `--force` is used.
  - Narrows what `kb create` reports to the paths that it actually created.

  Migration: import `renderAliasesSeed` and `renderConfigSeed` from `@williamthorsen/kb/scaffold` instead of `@williamthorsen/kb/create`.

- Add canonical formatting configs so a store formats without a toolchain (#1586)

  - Adds `.editorconfig` and `.prettierrc.yaml` to the canonical file set, so that `kb create` writes them into a new store and `kb scaffold` back-fills them into an existing one.
  - Puts width, indentation, and line endings in `.editorconfig`, which editors read as well as Prettier.
  - Sets `embeddedLanguageFormatting: off` in `.prettierrc.yaml`, which keeps Prettier from reflowing note frontmatter that the kb's note writer would flatten again.

### 🐛 Bug fixes

- Stop checking gitignored notes (#1587)

  - Stops `kb check` from checking notes matching patterns in `.gitignore`. It now checks only those files that are tracked by git or new and not gitignored.
  - Makes a link pointing at a gitignored note report `wikilinks.unresolved`, since such a link is broken for every clone but the author's.
  - Fixes `kb check <path>` and `kb check --vs <ref>` for a note with an accented name, which on macOS matched nothing and could select unrelated files in its place.

  Migration: Track a gitignored note that other notes link to, or remove the wikilinks pointing at it.

## 0.6.2 — 2026-09-01

### 🧪 Tests

- Consolidate console silencing on toolbelt.vitest's silenceConsole (#1413)

  Consolidates console silencing across the test suites on `silenceConsole` from `@williamthorsen/toolbelt.vitest/candidate`, replacing a local copy of that function and hand-rolled `vi.spyOn(console, …)` pairs. The conversion also closes a spy leak in agents' `captureList`, where a throw from the command under test left `console.info` and `console.warn` mocked for the rest of the file.

### 📦 Dependencies

- Upgrade all dependencies and adopt nmr's Vitest factory defaults (#1427)

  Upgrades eight dependencies, most notably `@williamthorsen/nmr` to 0.34.0. That upgrade moves source resolution and git isolation into nmr's Vitest factory, so the repo's hand-rolled `.config/vitest/` layer is deleted, and a package carries a Vitest config only where it configures something of its own.

  Separately, `@types/node` is declared in every workspace package and named in the root `tsconfig.json`'s `types`, which TypeScript 6 requires for a package that imports a `node:` builtin.

- Declare the configuration files' dependencies and restore the lint rules that enforce them (#1428)

  Declares `eslint`, `@williamthorsen/nmr`, and `vite` in every package whose configuration files import them, and pins each once in the workspace catalog. Restores two `eslint-plugin-n` import rules the root configuration had switched off, so that a configuration file importing a package not declared in its own manifest now fails the lint gate.

- Consolidate shared dependency pins into the catalog and guard the rule (#1432)

  Moves every dependency pinned by two or more manifests into `pnpm-workspace.yaml`'s `catalog:` block. A test enforces the use of the catalog whenever a dependency has more than one consumer or is already listed in the catalog.

## 0.6.1 — 2026-08-20

### ♻️ Refactoring

- Extract the duplicated atomic-write sequence into one helper (#1306)

  Extracts duplicated code into a shared `writeAtomic` function that atomically writes content to a temp file and then renames it. Also fixes an issue where a temporary file could be left on disk after a failed write.

- Split the multi-concern test-helper modules and move each to its importers' tier (#1315)

  Reorganizes the test helpers across `agents`, `factory`, `kb`, and `mcp` into `test-utils/` directories, one concern per file named for its subject and placed at the nearest common ancestor of the tests importing it.

  Separately, the unused `normalizeFindings` function is deleted.

### 🧪 Tests

- Enforce the barrels rule and anchor the invalid-fixture globs (#1320)

  Adds a guard to enforce the rule against barrel files: An `index.ts` that exists only to re-export its neighbors is permitted at a package's published entry points, and now also at a lint-enforced vendor boundary, but nowhere else.

  Separately, narrows the lint and format exemption for deliberately-broken test fixtures to the ones that need it, and renames files so that only malformed fixtures match the pattern.

### ⚙️ Tooling

- Activate import/extensions so a .js specifier naming a .ts file fails lint (#1311)

  Adds `eslint-import-resolver-typescript` and wires it into the repo-root ESLint config, so `import/extensions` now reports a relative `.js` specifier that names a `.ts` file, dynamic `import()` included. `packages/factory` is currently exempt.

  Separately, every package's `eslint.config.ts` now extends the repo-root config instead of importing `@williamthorsen/eslint-config-typescript` directly. That inheritance is what carries the resolver into a per-workspace lint run, and a guard fails when a package config bypasses the root.

## 0.6.0 — 2026-08-13

### 🎉 Features

- Attach causes to kb's loader errors and retire its lint deferral (#1272)

  Errors `kb` raises on malformed input now carry the underlying parse error as their cause. Callers constructing one of these errors themselves can attach a cause. When `kb` reports a thrown error that carries no message, the diagnostic now names the error's class instead of trailing off empty.

### ♻️ Refactoring

- Fix lint and retire rule deferrals (#1265)

  Fixes deferred lint violations in the `lifecycle`, `run-core`, and `foreman` packages and removes the cap on the severity of associated rules when a strict-lint check is run.

- Consolidate error-message extraction on toolbelt.errors' describeError (#1284)

  Consolidates error-message extraction across the workspace on `@williamthorsen/toolbelt.errors`, replacing the local copies each package had defined under its own name. The repository's exact-version dependency rule now accepts shared pins (via `catalog:`) as an alternative and enforces sharing over duplication. The packages that stated no Node requirement now declare the workspace's Node 24 minimum.

### ⚙️ Tooling

- Remove shelled nmr calls from package manifests (#1291)

  `nmr build` no longer reaches nmr through a shell, so a failing package build reports the step that failed instead of the whole nested subtree, and interrupting a run stops what would have followed. Five packages had a `build` override doing that: `kb`, `lifecycle`, `mcp`, and `run-core` restated a default nmr already supplies and now resolve `build` to its built-in `['compile']`, and `codeassembly`'s two post-compile steps move into its `build:post` hook. The warning nmr printed for each, five on every build, goes with them.

  A root test keeps the pattern out: It fails when any manifest in the repo, the monorepo root's included, declares a script reaching `nmr`. It catches the forms nmr's own warning misses, `npx nmr` and `pnpm --recursive exec nmr` among them, and exempts the npm lifecycle names along with root's `bootstrap`.

- Upgrade eslint-config-typescript to 10 and complete manifest metadata (#1301)

  Upgrades `@williamthorsen/eslint-config-typescript` to v10 and adds missing `package.json` values required by rules activated in the upgrade.

  `codeassembly`'s empty `exports` had been the declaration that the package has no library surface. This has been changed to `{"./package.json": "./package.json"}`, which complies with the new rules without exposing an importable module.

## 0.5.0 — 2026-08-08

### 🎉 Features

- Register a new store with a description and keep the registry sorted (#1237)

  Adds a `--description` flag to `kb create`, so that a new knowledge base can be given a description as it is created. Alphabetical ordering of keys in `kb.yaml` is now enforced on every write.

  Also fixes an issue where creating a knowledge base under an empty name could leave a stray registry entry. Across the CLI, a flag given an empty value is now refused.

## 0.4.0 — 2026-08-07

### 🎉 Features

- Add the .kb/taxonomy.yaml format with drift reporting and back-fill (#1210)

  Introduces `.kb/taxonomy.yaml`, in which a knowledge base declares the structure of its assertions. `kb check` now reports three kinds of drift between that declaration and the folders on disk: a folder that holds notes nothing declares, a declared area that holds no notes, and a declared area whose parent is undeclared. A knowledge base that already holds notes can adopt a declaration in one pass with the new `kb taxonomy init`, and `--merge` adds only what an existing declaration omits.

- Guide kb-add note placement with the store's declared taxonomy (#1223)

  Improves classification of captured knowledge-base notes by aligning with the domains declared by the KB's taxonomy rather than looking to the directory structure. If a note is filed in a folder not covered by a domain, that folder is now added to the base's taxonomy. A domain added without confirmation is recorded as awaiting review.

## 0.3.1 — 2026-08-05

### 🧪 Tests

- Name every test file's isolation tier (#1185)

  Every test file now embeds the name of its tier (unit or tool), each of which can be run separately (`nmr test:unit` or `nmr test:tool`). Git isolation settings that had previously been removed from the root-level test configurations are now restored.

## 0.3.0 — 2026-08-04

### 🎉 Features

- Make codeassembly and kb CLI tools publishable (#1164)

  The `codeassembly` CLI now installs from npm, and its `install` and `sync` commands deploy the rulebooks, skills, and subagents it ships into any consuming project. The knowledge-base library `@williamthorsen/kb` and the session-lifecycle event package `codeassembly-lifecycle` are published alongside it.

### ♻️ Refactoring

- Rename packages to publishable names (#1157)

  Renames CodeAssembly packages in preparation for their initial publication. The package responsible for deploying and syncing agent guidance is now called `codeassembly`.

### ⚙️ Tooling

- Move compilation out of the install lifecycle into a bootstrap step (#1102)

  Fixes an issue where installation of dependencies failed intermittently. Reaching a usable tree afterward now takes one command, `pnpm run bootstrap`, and every workflow that needs a built tree runs it. A command-line tool invoked before bootstrapping now points to a command that exists.

- Migrate Vitest to nmr's centralized model (#1154)

  Changes Vitest configuration so that test suites are selected by project ("unit", "integration", and "app"), eliminating the need for category-specific configuration files. Every package keeps a single Vitest config file, which composes the repo's shared settings rather than carrying its own copy. The nmr fmt command now formats shell scripts as well, and the corresponding package-file scripts have been removed as redundant.

- Run every test in the default gate, classified by what it reaches (#1155)

  Upgrades `nmr` to 0.24, which changes Vitest configuration so that test suites are selected by a tier ("unit", "tool", "localhost", and "remote") corresponding to the services they use. `nmr test:unit` and `nmr test:tool` each run one of these; `nmr test:all` runs every suite. All tests are covered by the default run. `nmr test:integration` no longer exists, and no tests carry the `.int.` infix. The upgraded `nmr` includes a caching feature that skips checks that already succeeded against an identical working tree.

## 0.2.0 — 2026-07-18

### 🎉 Features

- Add a config-driven kb check CLI and library export (#735)

  Adds a `kb check` command (and matching `@codeassembly/kb/check` export) that validates an entire knowledge-base store against its rules in one step. Each store controls what gets checked through a new `.kb/config.yaml`, and the command's exit codes let it gate scripts and CI. A malformed config, schema, or tag-alias file now stops the run with a clear error instead of being quietly worked around.

- Add a kb create command to provision new KB stores (#755)

  Adds a `kb create` command that provisions a new knowledge base in one step, replacing the manual copy-and-edit of a bespoke provisioning script. It scaffolds the store's starter configuration and content folders and registers the store so the other kb tools discover it. Re-running is safe: it will not overwrite an existing store or claim a name that is already registered. The command is available both on the command line and as a library export.

- Alphabetize the default schema's field lists and add diataxis to assertion (#760)

  A Diátaxis documentation type is now a recognized optional field on assertion notes, and new stores provisioned by `kb create` recognize it from the start.

- Add note targeting to kb check via paths and --vs (#769)

  `kb check` now accepts positional arguments specifying a subset of notes to check (glob patterns, files, or directories) and a `--vs=<ref>` option to check only the notes changed versus a git ref.

- 🚨 **Breaking:** Adopt explicit-UTC second-precision timestamps for KB date fields (#773)

  KB note dates and event capture times are now recorded as UTC timestamps precise to the second, so a note can no longer be saved as verified before it was created. The older date-only form is still accepted, so notes in existing stores stay valid. The agent-supplied `--last-verified` flag is removed; callers that pass it now get an unknown-flag error. Adding the first note to a store that previously had none now switches on store-wide verification-staleness checks in `kb-curate`, surfacing older unmarked notes as re-verification candidates.

- 🚨 **Breaking:** Designate the default KB with a top-level default_kb pointer (#786)

  Designates each machine's default knowledge base with a single top-level `default_kb` key in `kb.yaml`, naming a registered KB. The named KB is the fallback for knowledge-base search and the default destination for `capture-event`, so lessons meant for the current environment stay out of shared project knowledge bases.

  🚨 **Breaking:** Replaces the per-entry `default: true` flag — set a top-level `default_kb: <name>` instead. `capture-event` with no `--store` now records to the `default_kb` rather than a hardcoded `codeassembly` store, and refuses the capture when neither is set.

- Add an addressed-by/addresses relation linking problems to their responses (#787)

  Adds optional `addressed-by` and `addresses` fields to knowledge-base records, so the actions taken to fix or mitigate a problem can be recorded on the problem, the fix, or both.

- Add a kb set-default command for the default knowledge base (#798)

  Adds a `kb set-default` command for choosing the machine's default knowledge base from the command line — by name, or interactively from a list of registered knowledge bases. Previously the default could only be changed by hand-editing the registry file.

- Set the default knowledge base when creating one (#799)

  `kb create` now configures a default knowledge base automatically, so a new user no longer has to run a separate command before working with one. When no default is set yet, the newly created knowledge base becomes the default; when other knowledge bases are already registered without a default, `kb create` prompts for which one to use on an interactive terminal, or points to `kb set-default` when run non-interactively.

- Record the agent harness in captured events (#822)

  The `capture-event` skill now records which agent platform produced each event alongside the model. Anyone recalling or analyzing events can tell them apart by the platform whose guidance was in effect when they were captured.

- Add kb-update-events for batch event editing (#867)

  Adds a `kb-update-events` command that lets agents annotate events already captured in the knowledge store, either marking them as addressed by a reference or replacing their tags. Previously, events were frozen at capture; they can now be updated after the fact. A single invocation can update many events at once, reporting success or failure for each.

- Add kb-retrieve-events for event recall (#872)

  Adds `kb-retrieve-events`, a command for recalling captured events on their own terms. It ranks results by how often a pattern recurs and then by recency, and shows each event's summary, capture time, and repository, along with how many matched events share that repository and any record of what was done about the problem. `kb-retrieve` now returns assertions only; when a query matches only events, each command's empty result points to its sibling. A note that has lost its record type still appears under `kb-retrieve`.

- Add a mutable impact rating to events (#901)

  Events in the knowledge base can now carry an optional impact rating (low, medium, high, or critical) denoting the estimated impact of addressing the event.

### 🐛 Bug fixes

- Require an explicit --store on every capture-event call (#806)

  Fixes an issue where recording an event with `capture-event` could silently file it in the default knowledge base whenever the destination store was left unspecified, misfiling events that should have gone elsewhere. Naming the destination with `--store` is now required: omitting it refuses the capture and reports the available stores and which one is the registry default. The registry default is still reachable, now by naming it explicitly with `--store @default`.

- Scope kb-retrieve recall to the configured note set (#829)

  Fixes an issue where searching with `kb-retrieve` could return markdown files that aren't notes, such as a top-level README or a draft under an excluded path, even though the rest of the toolchain never treats them as part of the knowledge base. Searches now return only the notes the knowledge base declares, the same set the `kb check` command validates against.

- Support events from a harness that exposes no session id (#981)

  Fixes an issue where agents running on a harness that exposes no session id could not capture events at all. Events already stored without a session id can now be marked as addressed, retagged, or rated for impact, so an event whose problem has since been fixed no longer resurfaces as a live candidate on every recall.

### 🏗️ Internal features

- Add type-blind note I/O and declared per-type record modules (#858)

  The kb package can now read and write the two knowledge-store record shapes: the knowledge entries themselves and the observations captured to refine them, each on its own terms, so an observation no longer carries fields that belong only to a knowledge entry. Fields it doesn't recognize are preserved unchanged, so records survive a read-write round trip intact.

### ♻️ Refactoring

- Rename @codeassembly/kb-core to @codeassembly/kb (#726)

  Renames the knowledge-base foundation package from `@codeassembly/kb-core` to `@codeassembly/kb`; code that depends on it should update its import to the new name. The registry loader for `kb.yaml` is also renamed, so in-repo callers should switch to the new loader and its return type.

- Redesign the record taxonomy around a stored recordType discriminant (#742)

  Settles the knowledge-base record taxonomy ahead of publication: Each record now declares whether it is an assertion or an event, instead of having that type guessed from its other fields, so a misfiled record can no longer be silently treated as the wrong kind. A store's `.kb/schema.yaml` must now declare its record-type vocabulary in the new single-list form; the older two-level and flat shapes no longer load and fail with a clear error. The `capture-event` skill no longer accepts `--type` or `--correction` and records a plain event, and the `--type` label on `kb-add` is now optional. Recall now groups repeated events by repository.

- Consolidate duplicated kb test helpers into a shared module (#758)

  Consolidates the knowledge-base package's duplicated test helpers — temporary-directory setup, path-existence checks, and KB scaffolding — into one shared test-support module.

- Remove the unused immutable record-type schema flag (#765)

  Removes the `immutable` field from the record-type schema in `.kb/schema.yaml`. The field was never enforced, so its presence implied a write-once guarantee that authors never actually had. A schema that still declares `immutable:` keeps loading, with the key now ignored rather than rejected.

- Normalize declaration ordering across the kb package (#770)

  Every source file in the kb package now follows a single declaration-ordering convention — exported declarations first, non-exported helpers grouped at the end — so a developer can locate any function by its position rather than learning each file's own arrangement.

- Route the assertion write commands through KbAssertion (#959)

  kb-add and kb-edit now enforce the same assertion contract as the rest of the knowledge-base pipeline, so a note that doesn't conform is refused up front with a specific reason instead of slipping through to a late, generic validation failure.

- Replace rule engine with a type-blind vault-integrity layer (#961)

  Refocuses `kb check` on cross-note integrity instead of per-note frontmatter validation: it now flags wikilinks that resolve to no note and note basenames shared by two or more notes. A duplicate basename is now reported once per vault, rather than once per link that references it.

  The per-store schema override is gone: `kb create` no longer writes `.kb/schema.yaml`, any existing file is ignored, and the record types are now fixed rather than configurable per store. When validation fails, `capture-event` now reports plain error messages.

  For `@codeassembly/kb` consumers, the `@codeassembly/kb/rules` and `@codeassembly/kb/schema` subpaths are removed, and a new `@codeassembly/kb/vault-integrity` subpath is added.

- Give the store's on-disk layout a single owner (#992)

  Consolidates a knowledge base's on-disk layout (its metadata directory and its note tree) behind a single source of truth that the rest of the codebase reads from, so moving any part of the layout can no longer leave other code pointing at the old location. Previously these conventions were duplicated, and a single drift could silently disable an event store's immutability guarantee. Separately, removes a source of intermittent failures in the agents test suite.

### 🧪 Tests

- Use full timestamps in test fixtures, not bare dates (#826)

  Test fixtures now seed date fields with full-precision UTC timestamps, the same form real notes carry, instead of bare day-only dates that no writer actually produces. Fixtures that deliberately exercise legacy day-only date parsing and validation keep their bare dates.

### ⚙️ Tooling

- Fix type resolution in the published kb and run-core packages (#975)

  Fixes the published form of `@codeassembly/kb` and `@codeassembly/run-core`: Installing either package previously delivered no usable type declarations, and a packed copy carried no build output at all. Types now resolve correctly for consumers of both packages, which unblocks the pending `nmr` upgrade.

- Migrate build to nmr-compile and give mcp an entry point (#1001)

  Building the monorepo's TypeScript packages is now a single compile step that emits both JavaScript and type declarations, so the separate typings pass and a repo-local build script are both gone. When the MCP server is started before the build has run, it now reports that the build output is missing instead of failing with a cryptic module-resolution error, and when a package's command-line tool fails to start, it now reports the real cause instead of always advising a rebuild.

<!-- Generated by release-kit. Do not edit this file. Use .meta/changelog-overrides.json to override entries. -->
