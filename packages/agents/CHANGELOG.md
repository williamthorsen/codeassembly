# Changelog

All notable changes to this project will be documented in this file.

## 0.30.1 — 2027-01-02

### 🐛 Bug fixes

- Upgrade lint packages and fix EdgeDragPan's leaked drag listeners (#2490)

  Fixes the issue that `StatechartCanvas` kept panning its chart and calling `onPan` after it unmounted in the middle of a drag on a transition, and upgrades the repository's lint packages, replacing `eslint-plugin-react` with `@eslint-react/eslint-plugin` in `codeassembly-agent-logic`.

## 0.30.0 — 2026-12-29

### 🎉 Features

- Limits the support files that `codeassembly sync` delivers to `skills/_sources/<name>/` to those that the deployed skills, rulebooks, and subagents cite, directly or through another delivered support file, plus those that the harness guidance file written by `install` cites in a `sync --global`, and removes every other support file at the next `sync`. (#2455)
- Adds the `support:` key to the content root's manifest, which lists paths relative to the root's `skills/` that `sync` delivers whenever the root is declared, with a directory entry covering every file beneath it and an entry that names nothing under `skills/` failing the run before any file is written. (#2455)
- Adds each support file that the run would remove because nothing cites or declares it any longer to the `sync --dry-run` report, and replaces the "(source provides none)" label of an emptied namespace with "(nothing cited or declared)". (#2455)
- Limits the support files that `renderContentRoot` returns to the ones that its rendered files cite or that the root's `support:` key declares, matching what `sync` delivers, and reports a failure for any `support:` entry that does not match a support file under `skills/`. (#2455)

### 🐛 Bug fixes

- Fixes the issue that `codeassembly bundle-helpers --check` reported a rebuilt bundle as differing from a fresh build until the bundle was committed, by comparing with the working tree rather than `HEAD` and reporting a declared bundle absent from the working tree as missing. (#2456)
- Fixes the issue that the rebuild command printed by a failed `bundle-helpers --check` failed when pasted at a repository root whose `package.json` does not declare the content root, by naming the content root in `--content` as an absolute path. (#2456)

## 0.29.0 — 2026-12-25

### 🎉 Features

- Resolves a package declared in the home declaration from pnpm's global installation when the `node_modules` chain does not contain it, reading its path from `pnpm list --global` at each run, and adds that location to the list of searched locations in the "not installed" error. (#2453)

## 0.28.0 — 2026-12-25

### 🎉 Features

- Treats each required `{skill:<slug>}` or `{subagent:<slug>}` token in a support-entry section that a rulebook, skill, or subagent links by fragment as a dependency of the linking artifact, so that the CLI deploys the token's target with it, including the targets of tokens in subsections of a linked heading. (#2449)
- Stops `codeassembly validate` from asking a skill or subagent to declare under `dependencies:` the target of a token in a support-entry section that it links, while still reporting a support-entry token, required or optional, whose target the content root does not contain. (#2449)

## 0.27.0 — 2026-12-24

### 🎉 Features

- Replaces the global usage that `codeassembly validate --help` and `codeassembly sync --help` printed with a help page for each command, which lists the command's options, states the question that the command answers, and points to the other command. (#2437)
- Makes `codeassembly validate` suggest `codeassembly sync --dry-run` in its error when it cannot find a content root, and after a clean report when `.agents/codeassembly.yaml` exists, stating that `validate` does not read that file. (#2437)
- Gives each `codeassembly` command, including `install`, `uninstall`, `init`, `status`, `sizes`, `bundle-helpers`, `library`, and `generate`, its own `--help`, which prints the command's synopsis, options, and examples rather than the global usage. (#2439)
- Makes `codeassembly --help` and `codeassembly <command> --help` print help and exit 0 even when the other arguments contain an unknown option, a missing or invalid value, or an unknown command. (#2439)
- Trims the global usage that `codeassembly --help` prints to `--output-style`, `--help`, and `--version`, the options that every command reads, and points to `codeassembly <command> --help` for the rest. (#2439)
- Prints the usage to stderr rather than stdout after an argument error: the global usage after a missing or unknown command, and the command's own help after an unknown `library` subcommand or `generate` target. (#2439)
- Changes the exit code of a `codeassembly` usage error from 1 to 2, which separates it from the exit 1 of a check that found problems: An unknown or missing command or subcommand, a misapplied `--check`, an invalid option value or `--output-style`, and a missing content root for `validate` now exit 2, as the new "Exit codes" section of the agents README lists. (#2440)
- Adds the `codeassembly library show-collection <slug>` command, which prints the source from which a collection resolves, its declared members, and every rulebook, skill, and subagent that declaring it deploys, as text or with `--json` as one JSON document. (#2441)
- Adds a report of guidance hooks to `codeassembly sync`, in which `--dry-run` lists each hook that the deployed skills and subagents declare with the rulebooks that would fill it, and a live run reports how many of the declared hooks it filled. (#2444)
- Lists the declared guidance hooks in the `sync` advisory about a binding whose hook isn't declared by any deployed skill or subagent, so that a mistyped hook name can be compared with the real ones. (#2444)
- Adds a `collision` defect to `codeassembly validate` for a guidance hook that a skill or subagent declares under the slug of one of the same content root's rulebooks, naming every artifact that declares the hook. (#2444)

### 🐛 Bug fixes

- Fixes the issue that `codeassembly install`, `status`, and `uninstall` warned of an invalid install manifest by saying that its installation records 'will be reset', which `install --dry-run` and a run that targets no harness never did, by giving each command a warning that states what its own run does with the records. (#2443)
- Fixes the issue that, when the install manifest was invalid, the size block of `codeassembly sync` reported sizes that left out the files deployed by `install` without stating that it had left them out. (#2443)
- Fixes the issue that a deployed skill's `SKILL.md` and a deployed subagent kept the `dependencies:` frontmatter key, and that a deployed subagent also kept `supported-harnesses:`, which made an instruction that the deploy pass had already applied look like a live one. (#2446)

### ♻️ Refactoring

- Makes the `agents` typecheck fail when a command listed in `COMMAND_NAMES` does not have a case in the CLI's dispatch switch. (#2439)

## 0.26.0 — 2026-12-23

### 🎉 Features

- Changes `codeassembly init --global` to scaffold `~/.agents/codeassembly.yaml` without declaring any collection, with `recommended` as a commented `collections:` entry that a user uncomments to opt in. (#2435)

## 0.25.0 — 2026-12-23

### 🎉 Features

- Adds `--version` and `-V` to the `codeassembly` command, which print the package's version, unless `--help` is also given, and exit 0. (#2432)

### ♻️ Refactoring

- Replaces the local package-version and package-root helpers in agent-logic and agents with `resolveSelfVersion` and `findPackageRoot` from `@williamthorsen/toolbelt.packaging`, now pinned in the workspace catalog. (#2432)

### 📦 Dependencies

- Upgrade lint packages (#2428)

  Upgrades `@williamthorsen/eslint-config-typescript` from 23.2.1 to 23.3.0 and `typescript-eslint` from 8.76.0 to 8.77.0. Replaces the inline numeric escape sequences in `agent-logic`, `agents`, and `kb` with named constants, as required by `unicorn/no-magic-escape-sequences`, which the new config version enforces.

## 0.24.0 — 2026-12-19

### 🎉 Features

- Adds the delegate-slot directive `<!-- delegate-slot: <name> [<platform>, ...] -->` and a skill's `delegate:` field, which names a `slot` and a `platform`, and renders each slot into one line per platform that names the delegate deployed to the same harness or tells the agent to stop when none is deployed, under content format 4. (#2420)
- Makes `validate` report delegate-slot defects across all of a root's skills and subagents, such as a delegate whose slot isn't declared by any skill or subagent body, a delegate platform outside its slot's set, or two delegates for one slot and platform, and makes `sync` fail before writing when the deployed set contains a conflicting or out-of-set delegate. (#2420)

### 🧪 Tests

- Moves the `resolveDeclaration` sources tests from `codeassembly-manifest.unit.test.ts` to a new `codeassembly-manifest.sources.unit.test.ts`, which brings the original file within the `max-lines` limit that `nmr lint:check` enforces. (#2418)

## 0.23.1 — 2026-12-17

### 🐛 Bug fixes

- Fixes the issue that the header written by `codeassembly init --global` into `~/.agents/codeassembly.yaml` implied that the file declares artifacts for every project's `sync`, by stating that `codeassembly sync --global` deploys them into `~/.claude` and `~/.rovo`, that only `harnesses` applies to projects, and that `init --global` never changes an existing file. (#2416)

### 📚 Documentation

- Corrects the user-global tier entry in `packages/agents/docs/project-declaration.md`, which said that `init --global` declares `all` by default, to point to the Collections section, which names the collections that `init --global` seeds. (#2416)

## 0.23.0 — 2026-12-16

### 🎉 Features

- Adds the `tracked-guidance` key to the committed `.agents/codeassembly.yaml`, through which `codeassembly sync` renders the listed rulebooks verbatim into a `codeassembly-tracked` region of each named Markdown file and leaves the text outside that region as written. (#2414)
- Makes `sync` fail before writing any file, dry run included, when a tracked-guidance rulebook does not resolve, contains a link that does not resolve in the checkout, a template variable, an invocation token, or a `supported-harnesses` restriction, or when a tracked region is damaged. (#2414)
- Makes `sync` remove the tracked region from a file that the declaration no longer names, and delete the file when the region was its only content. (#2414)
- Adds `sync --check`, which writes nothing and exits 1 when a tracked-guidance check fails or when a sync would change a tracked file, for use in CI. (#2414)

## 0.22.1 — 2026-12-08

### ♻️ Refactoring

- Resolves the new unicorn reports by moving optional positional parameters into options objects, among them the `baseDir` parameter of run-core's exported `resolveBaseDir`, by replacing `String#match` with `RegExp#exec`, and by disabling `unicorn/prefer-options-parameter` at each `agents` signature whose trailing parameter is an injected `git` or `importEsbuild` test seam. (#2368)

## 0.22.0 — 2026-12-02

### 🎉 Features

- Adds a check to the `codeassembly` readyup kit that reports a repository without `.agents/preferences.yaml`, the file from which the agent skills read the project slug and the ticket reference prefix. (#2352)

## 0.21.0 — 2026-11-16

### 🎉 Features

- Publishes a JSON Schema for every tier of the declaration (`codeassembly.yaml` and its `.local` override, in the project and in the home directory) as `codeassembly/schemas/codeassembly.v1.json`, with an `$id` that names the release on unpkg, though it does not check three rules that only `sync` enforces, which [Schema](docs/project-declaration.md#schema) lists. (#2273)
- Makes `codeassembly init` and `codeassembly init --global` start the scaffolded `codeassembly.yaml` with a `yaml-language-server` modeline that names the schema of the running release. (#2273)
- Adds the `--growth-ceiling-kib <n>` option to `codeassembly sync` and the `CODEASSEMBLY_GROWTH_CEILING_KIB` environment variable, which replace the fixed 5 KiB growth ceiling with a positive whole number of KiB, and the sync rejects any other value before it writes anything. (#2275)

### ⚙️ Tooling

- Upgrade the lint and TypeScript config packages (#2280)

  Upgrades `@williamthorsen/eslint-config-typescript` to 22.0.0, `@williamthorsen/strict-lint` to 15.0.0, and `@williamthorsen/tsconfig` to 0.13.0, and removes the TypeScript import resolver and its `eslint-import-resolver-typescript` dev dependency from the root lint setup.

## 0.20.2 — 2026-11-12

### 📚 Documentation

- Replaces `~/repos/projects/` with `~/repos/oss/` in the `home-writer` example in `packages/agents/docs/project-declaration.md` and in the deployed guidance path in `docs/repository-split.md`. (#2267)

## 0.20.1 — 2026-11-09

### 🐛 Bug fixes

- Fixes the issue that `codeassembly init --global` and the missing-source error suggested a guidance path inside a clone of this repository, which no longer contains the guidance library, by naming `~/repos/codeassembly-guidance/packages/guidance/content` instead. (#2251)

## 0.20.0 — 2026-11-02

### 🎉 Features

- Adds a `--json` option to `codeassembly library list`, which prints each declared source's name, absolute content directory, and artifacts in precedence order. (#2231)

### 🐛 Bug fixes

- Fixes the issue that `codeassembly`, `@williamthorsen/kb`, and `codeassembly-run-core` failed to resolve for a consumer that enables the `source` export condition, such as `codeassembly bundle-helpers` or a TypeScript project that sets `customConditions: ["source"]`, because the condition pointed at TypeScript files that the published packages don't contain. (#2244)

## 0.19.0 — 2026-11-01

### 🎉 Features

- Makes `codeassembly generate label-map` write `.meta/label-map.json` with `root` as the only scope when the `packages` list in `pnpm-workspace.yaml` does not resolve to any workspace, which happens when its globs match nothing, when its exclusions remove every match, or when it does not declare a positive pattern. (#2184)

### 📦 Dependencies

- Upgrades `@williamthorsen/toolbelt.testing` to 0.7.0, `@williamthorsen/toolbelt.vitest` to 0.11.0, and the patch releases of `@williamthorsen/toolbelt.errors`, `@williamthorsen/toolbelt.strings`, `@williamthorsen/eslint-config-typescript`, and `@williamthorsen/tsconfig`. (#2190)

## 0.18.0 — 2026-10-23

### 🎉 Features

- Makes `delivery` a required rulebook frontmatter field, so that `codeassembly sync` rejects a rulebook that omits it with a message saying the field is required, where it previously treated the rulebook as `ambient`. (#2087)
- Adds the `disposition:` collection key (`public`, `personal`, or `opt-in`, the claim that membership makes about the members) and the `standalone:` artifact key, and makes `codeassembly validate` report as a `disposition` defect an artifact that no disposition covers, a standalone artifact that a collection lists or reaches, and a collection whose closure reaches beyond what its disposition permits. (#2137)
- Adds content format 3 and its computed `'@unclaimed'` members token, which resolves to every artifact of the collection's content root that does not declare `standalone:` and that is not listed by any collection with a `disposition:`; `codeassembly validate` reports the token in a root that declares a lower format. (#2137)

### ♻️ Refactoring

- Moves the git calls in `packages/agents` into the `AgentsGit` adapter, which `sync`, `sync --global`, `sizes`, `install`, and `bundle-helpers` receive as a parameter, so that their tests pass a fake adapter instead of creating git repositories. (#2071)
- Restructures code across the packages and the catwalk demo to satisfy the new `unicorn` rules, mostly by turning trailing `if` blocks into early returns and `continue` guards, and adds `ESNext.Array` to the root `tsconfig.json` `lib` so that `Array.fromAsync` typechecks. (#2152)
- Converts property accesses on index signatures to bracket notation in every package, as `noPropertyAccessFromIndexSignature` requires. (#2153)
- Brings the oversized `agents` modules under the `max-lines` ceiling by moving argument parsing into `parse-args.ts`, script and harness-guidance installation into `install-scripts.ts` and `install-harness-guidance.ts`, the render gates into `render-gates.ts`, the report describers into four `report-*.ts` subject modules, the pre-write phase of `reconcileDomain` into `resolveDomain` and `resolveDomainArtifacts`, and the resolver's invocation-token tests into their own file. (#2161)

### 📦 Dependencies

- Upgrades `@williamthorsen/nmr-core` to 0.13.4, `@williamthorsen/release-kit` to 14.2.2, `prettier` to 3.9.10, `readyup` to 0.41.1, and `v11y-check` to 0.19.3. (#2149)
- Upgrades `readyup` from 0.41.1 to 0.42.0 and recompiles the root and `agents` kits, which `rdy compile` now compiles without a `checks-vary-by-directory` warning. (#2163)
- Upgrades `happy-dom` to 21.0.3, `@williamthorsen/release-kit` to 14.2.4, `@williamthorsen/nmr-core` to 0.13.5, `v11y-check` to 0.19.5, and pnpm to 12.14.0, and leaves `lefthook` at 2.2.1 because 2.2.2 was published without provenance. (#2169)

### 📚 Documentation

- Replaces vague verbs, figurative phrasing, the determiner "no", and `where` clauses that stated a condition across the comments, docs, README, test names, readyup checks, and printed messages of `packages/agents`, including the duplicate-content-root warnings and the near-miss guidance-hook directive message. (#2128)

## 0.17.0 — 2026-10-10

### 🎉 Features

- Write Change trailers into the merge commit and admit scope lists (#1818)

  - Adds one `Change:` trailer per change entry to the squash-merge body that `merge-pr` publishes, so that a pull request's recorded entries reach the default branch as records rather than as prose.
  - Admits a comma-separated list in the commit grammar's `{scope}` token, so that one change entry belonging to two workspaces renders as one title or trailer: `agents,kb|feat: Add the store-qualified wikilink`.

- Report and repair a pull request that carries no change record (#1824)

  - Adds the `add-change-record` skill, which drafts the change entries through `summarize-change` and, on the author's consent, appends a `change-record` block to a GitHub pull request whose body has none, while on Bitbucket it shows the block for the author to paste by hand.
  - Extends `merge-pr` to offer `add-change-record` when the pull request carries no change record and the checkout stands at its head commit, resolving the merge again over the updated body so that the block's entries reach the merge commit as `Change:` trailers.

- Replace the lede cutter with a prose lede that the drafter writes (#1829)

  - Replaces the selected bullets in a change summary's `## What` and in `merge-pr`'s merge-commit lede with two or three sentences of prose that the `entry-drafter` subagent now writes above its entry list.
  - Removes the `lede-cutter` subagent, leaving one subagent dispatch on the lede path where `summarize-change` and `merge-pr` each made two.

- Add migration to a change entry (#1839)

  Adds an optional one-line `migration` to a change entry, which `entry-drafter` writes on an entry that breaks a consumer or drops or deprecates published surface and `summarize-change` renders under that entry's bullet in `## Details`, so that an upgrade instruction stays with the entry that needs it rather than with the whole change.

- Changes `merge-pr` to write the change entries into the merge-commit body as a `change-record` block, in place of `Change:` trailers, recording each entry's `scopes` as a list and its `migration` together with the pull-request number and the ticket reference, and to write no block when the pull request records no entries. (#1840)
- Adds a check that stops `merge-pr` before merging when the approved body does not yield the block's entry count under the rules that release-kit applies. (#1840)
- Makes `capture-lede-decision` remove every `change-record` block from a merged body before it records the lede, and keeps it removing the trailing `Change:` trailers of earlier merges. (#1840)
- Stops `summarize-change` and `entry-drafter` from writing a `Migration:` paragraph below the lede, since `## Details` and the merge commit's block already contain each entry's `migration`. (#1840)
- Makes `create-pr` label a pull request with every type and scope that its change entries or its effective record name, plus `breaking` when either is breaking, in place of the effective record's type and scope alone. (#1844)
- Adds the `describe-change resolve-labels` subcommand, which reads the entries in a body file's last `change-record` block and returns the labels that `.meta/label-map.json` maps their types and scopes to, together with the labels for the record passed by `--type`, `--scope`, and `--breaking`. (#1844)
- Makes `describe-change resolve-merge` rank the `change-record` block's entries into the merge title's scope, type, and breaking marker, instead of reading the block's stored `consolidated_record`. (#1845)
- Makes `resolve-merge` resolve the record for a block with no entries, including one with an unreadable entry list, from the labels and the commits, as it does when no block exists, while still applying the block's overrides; previously the block's stored `consolidated_record` supplied that record. (#1845)
- Makes `describe-change resolve-merge` report a defect for each change entry whose type `work-types.json` does not declare or whose breaking marker breaks its type's policy, naming the entry by its 0-based index in the defect's `entry` field. (#1846)
- Adds the `describe-change amend-entry` subcommand, which sets the type or breaking marker of one change entry in a pull-request body file and refuses any amendment that would leave the entry defective. (#1846)
- Makes `merge-pr` settle each defective change entry before the merge by asking for a corrected type or marker, amending the entry in a fresh read of the pull-request body, and writing the body back to the pull request; on Bitbucket, which documents no way to write a description, the skill stops and shows the amended block for the author to paste. (#1846)
- Requires in the `williamthorsen-collaboration-preferences` rulebook that an environment blocker that the user can clear appear in the action-items block as an ask naming the action that clears it, and that the agent not report the blocked step as done until that action is taken. (#1848)
- Adds a blocked-step option group to the `review-branch` next-steps block, which offers to clear the blocker and re-run the step or to accept the review without it, and which appears even on a review with no findings. (#1848)
- Directs the plans written by `plan` and `design-and-plan` to check a resource's availability before naming it as a risk and to ask for a resource that only the user can supply rather than accept a degraded fallback, and adds a matching check to `plan-reviewer`. (#1848)
- Adds `project.scopes` to the project's `.agents/preferences.yaml`, a list of directories, each with a `path` and an optional `name`, that `describe-change resolve-scopes` treats as scopes without making them workspaces, giving the longest containing directory the path and letting a declared name override a package directory's basename. (#1851)
- Makes `resolve-scopes` skip with a warning a `project.scopes` entry whose path is absolute, outside the repository, missing, or not a directory, and ignore `project.scopes` in the global `~/.agents/preferences.yaml`, while malformed YAML in the project preferences file stops the run. (#1851)
- Directs `entry-drafter` to write no entry for an update to a bookkeeping record, such as a sweep ledger under `.agents/`. (#1854)
- Adds a rule to the `williamthorsen-code-layout-preferences` rulebook that directs agents to put a non-secret value in a config file whose stem is not `.env`, such as `settings.yaml`, and a machine-local one in a gitignored file with a `.local` segment, such as `settings.local.yaml`, unless instructed otherwise. (#1858)
- Adds a line-wrapping rule to the `williamthorsen-comment-preferences` rulebook, which directs an agent to reflow a wrapped comment paragraph from the line that an edit pushed past the width of the paragraph's other lines, changing only whitespace and without asking first. (#1860)
- Adds a handoff pass to `design-and-plan` and `plan`, which now write the ticket and plan as drafts, dispatch `handoff-reviewer` on them after the main-session completeness sweep, fold in what it returns, ask the user any question that the conversation never settled, and save once. (#1861)
- Adds the `handoff-reviewer` subagent, which reads a ticket and a plan with no session context, verifies their paths and claims against the repository, and returns the questions that it would ask the author, the decisions left to it to invent, and the claims that the repository does not confirm. (#1861)
- Adds a sentence to the plain-speech rule that rejects a negative quantifier as the subject of a relative clause ("a condition that no user could observe") and directs the writer to name the actor and negate the verb, and raises the `plain-speech` unit to version 8, which marks files swept at version 7 for a new `revise-prose` sweep. (#1866)
- Adds a `negative-quantifier` detector to `revise-prose`, which reports a relative clause whose subject opens with `no`, and binds the rule to the `plain-speech` unit with a sweep version of its own. (#1866)
- Adds `--store @feedback` to `capture-event` and `kb-update-events`, which resolves to the registry's `feedback_kb` as `@default` resolves to `default_kb` and fails with `no-feedback-store` when that key is unset. (#1868)
- Adds a "Missing tools and resources" section to `williamthorsen-tooling-preferences`, which directs an agent to exhaust the routes that need no developer action, such as an ephemeral runner, a redirected cache path, or a service that the project defines, before reporting a tool, dependency, or service as missing, and to ask for an unobtainable resource while keeping the task. (#1872)
- Limits the same section so that it licenses no write that mutates shared state, such as a global install or a widened sandbox grant, and permits using a credential already present only when the task's plan or the developer names the command that reads it. (#1872)
- Changes the environment-blocker clause in `williamthorsen-collaboration-preferences` to count a blocker as an ask only once the new section's routes are exhausted, and to ask for the missing resource rather than name an action for the developer. (#1872)
- Changes the action-items spec and the post-review blocked-step options to treat a missing tool as a blocker only after those routes fail, and makes the first blocked-step option name the action that supplies the resource, such as a login, rather than the blocked step for the developer to run. (#1872)
- Skips the handoff pass in `design-and-plan` and `plan` for a plan that the session classifies at complexity level 1–2, and reports the skip in one line that names the level. (#1876)
- Replaces the flat 20-round verification budget of `handoff-reviewer` with 4 rounds plus 2 per plan task, capped at 20, and limits its checks to the claims on which a task's outcome depends. (#1876)
- Replaces the judgment gate in the `option-format` partial with a marker gate, which directs the agent to render a menu only when the two strongest options are both ■■□, when the list is unmarked, or when the decision falls in a closed gated class (public API or contract shape, remote shared state, irreversible action, spend, or a preference without evidence), and to take and record every other decision; a gated action still waits for the developer's authorization. (#1877)
- Adds a `## Decisions taken` section to the feature and spike plan templates, in which the agent records each call that it took in place of an ask, with a one-line reason and a `(provisional)` mark when the call awaits a checkpoint. (#1877)
- Reduces `design-and-plan` to two checkpoints, ticket approval and plan approval, by merging its design and ticket phases and replacing its one-question-per-message clarifying step with a single review of the remaining asks at the ticket checkpoint. (#1877)
- Removes the directives in `collaborate` and `update-project-guidance` that put asks to the developer one per turn, and directs both skills to decide what the gate allows and to collect the remaining asks into one review. (#1877)
- Rewrites the collaboration-preferences and workflow-preferences rulebooks and `scope-and-deferral.md` to pair each decision that they previously handed to the developer with the agent's recommendation and the developer's veto, and restates the marker gate in the collaboration rulebook. (#1877)
- Adds a repeatable `--rule <id>` argument to `/revise-prose` that limits a run to the named rules, so that checking one changed rule no longer sweeps every other rule that the sweep record does not cover, and stops the run on an id that the skill's documents do not declare. (#1882)
- Extends the `negative-quantifier` rule of the plain-speech guidance, now at version 2, to every determiner "no" and directs the writer to negate the verb and name where the absence was observed, rather than swap in another negative quantifier such as "none of the tests". (#1883)
- Makes `revise-prose` report every determiner "no" as a `negative-quantifier` candidate, tagged by position as `existential`, `relative`, or `other`, and skip fixed idioms such as "no longer" and "no stronger than", the pronoun "no one", and hyphenated compounds. (#1883)
- Adds a `Branch deletion` line to the `merge-gh-pr` completion output, which reports a branch already removed by the repository or with its fork as `already-deleted` rather than as a failed deletion. (#1887)
- Has `revise-prose` decide each questionable site from the surrounding code, the tests and docs that quote it, and other batches' repairs of the same wording, and record a verdict and reason for it in the summary and, for a rejection, in the sweep record's `rejections`. (#1888)
- Limits the questionables that `revise-prose` presents to the user to sites that need information outside the repository or that fall in the gated class, and gives each row a recommendation that applies unless the user names the row. (#1888)
- Adds an "asserted text" questionable ground to `prose-reviser` for a site quoted by a file outside its batch, such as a test expectation, and has `revise-prose` update the quoting files in the closing commit when it applies the repair. (#1888)
- Replaces Orchestrate with Split the ticket in the next-steps menu of `design-and-plan`, `plan`, `refine-plan`, and `save-plan`, and recommends it only when a plan is too large for one implement-and-review pass and contains two or more pieces that each ship and can be verified on their own, naming the size and the pieces on the option's `➕` line. (#1890)
- Makes Implement the menu's recommendation for every plan that matches neither Refine plan nor Split the ticket, whatever the number of modules or packages that it touches, because the closing menu of `implement-plan` chooses the review depth from the diff that the implementation produced. (#1890)
- Adds the procedure for a selected Split the ticket, which directs the agent to confirm the composed ticket bodies once, create the pieces through `create-ticket` with parent and blocker links, rewrite the originating ticket to the first piece or to an umbrella, and save a plan for each piece so that its session starts at Implement. (#1890)
- Has `summarize-change` decide the change's work type and correct each drafted entry's type by the work-type test, stating each decision in one line, where it previously asked the developer to choose between two close types. (#1891)
- Has `merge-pr` settle each type and breaking-marker defect by the work-type test and the type's `breakingPolicy` rather than by asking which type to take, and asks once to authorize every amendment that rewrites the pull-request body. (#1891)
- Adds the `accessibility-conventions` rulebook, delivered ambient and as `consult-accessibility-conventions` in the `recommended` collection, which puts usability before style and sets WCAG 2.2 AA contrast for text, minimum sizes of 14px for body text and 12px for secondary text, a limit of two text colour tiers, and a contrast check to run whenever colour tokens change. (#1892)
- Adds an instruction to the plan template used by `plan` and `design-and-plan` that points a task which defines colour tokens, styles text, or builds a page, prototype, or UI component to `consult-accessibility-conventions`, and that requires the task's key decisions to state the contrast and size requirements and the contrast check. (#1892)
- Adds a rule to the `williamthorsen-ticketing-preferences` rulebook that directs an agent splitting a ticket in two to keep the first piece in the originating ticket, alongside the existing rule that a split into three or more makes the originating ticket an umbrella. (#1894)
- Adds a section to the `williamthorsen-ticketing-preferences` rulebook that admits a figure in a ticket body only when it defines the work, such as a budget, a threshold, or a value checked by an acceptance criterion, and directs a reader not to re-measure, report, or correct a count that has since drifted. (#1895)
- Directs the drift check in `assess-ticket` to leave a measured count out of the assumptions that it compares against the codebase, so that a figure that has changed since the ticket was written does not produce a drift verdict. (#1895)
- Adds a top-level `references` list to `codeassembly.yaml`, whose entries each name a `package`, a `path` inside it, a `summary`, and an optional `resolve-from` directory, and which `codeassembly sync` writes into each targeted harness's ambient region as the summary followed by the resolved `node_modules` path. (#1896)
- Makes `codeassembly sync` fail before writing any file, dry run included, when a declared reference's package is not installed, its `resolve-from` is not a directory, or its `path` is absolute, leaves the package, or does not exist. (#1896)
- Adds a line to the `codeassembly sync --dry-run` report that names the resolved path of each declared reference. (#1896)
- Adds a plain output style to `codeassembly`, which prints status glyphs as words such as `PASS`, `WARN`, and `HINT` to a stream that is not a terminal, in CI, or under `TERM=linux`, and adds `--output-style <auto|plain|rich>` and `CODEASSEMBLY_OUTPUT_STYLE` to force either style. (#1897)
- Replaces the ⚠️ warning and 🗑️ removal glyphs in `codeassembly` output with 🟠 and 🧹, because terminals disagree on the width of an emoji that ends in U+FE0F. (#1897)
- Makes `codeassembly library list` show each artifact type as its label alone in plain style, with the columns still aligned. (#1897)
- Adds an `apostrophes` rule to the `williamthorsen-writing-preferences` rulebook, which requires a possessive or a contraction to keep its apostrophe and directs content that a command's quoting cannot hold through a file or a quoted heredoc. (#1898)
- Adds an `apostrophes` detector to `revise-prose`, which reports two shapes of dropped apostrophe for `prose-reviser` to repair or reject: `own` used as an adjective without a possessive before it (`the rule own example`), and an apostrophe-less contraction that is not also a word (`dont`, `isnt`). (#1898)
- Extends the `gh-body-file` contract from a fixed list of `gh`, `git`, and `acli` commands to every command that takes composed content, and names a second hazard: An agent drops an apostrophe that a single-quoted argument cannot hold. (#1898)
- Replaces Orchestrated review in `implement-plan`'s closing menu with Split the branch, which the menu recommends only when the realized diff is too large for one `review-branch` pass and a prefix of its commits ships on its own, and which names the diff's size and each piece's commit range. (#1901)
- Adds the procedure that Split the branch runs in the session after one confirmation: It runs the plan's verification gates at each seam, creates a ticket and a local branch for each new piece without pushing, and changes only the acceptance criteria of the originating ticket. (#1901)
- Makes `codeassembly validate` report each relative Markdown link whose target file exists in neither the content root nor the library, and each `#fragment` that matches zero or several headings in its target file. (#1905)
- Makes `codeassembly validate` report a non-breaking space in an authored file, a helper-script invocation that lacks the `{harness_home_dir}/scripts/` prefix, and an include or guidance-hook directive followed by a heading that would render nested under the injected content. (#1905)
- Makes `codeassembly validate` report a `{skill:…}` or `{subagent:…}` token in a support entry that resolves from neither the root nor the library or whose target a linking skill or subagent does not declare, and, under `guidance/shared/`, any relative link and a skill named in prose that does not deploy to every harness. (#1905)
- Adds the `groom-backlog` skill, which asks one bulk decision per `scope:` label, closes the tickets that its policy resolves at high confidence, presents the remaining escalations in digest pages for the user to decide, and posts each outcome as a ticket comment with a `codeassembly-triage` marker. (#1906)
- Adds the `ticket-assessor` subagent, which assesses one ticket non-interactively by the same five-dimension procedure as `assess-ticket` and returns its verdicts, a recommended disposition, and the ticket's dependency and overlaps as one JSON block. (#1906)
- Adds the `codeassembly bundle-helpers` command, which bundles each helper listed under `helpers:` in a content root's `codeassembly-content.yaml` into a self-contained `.mjs` file with esbuild options that the tool fixes for every repository. (#1908)
- Adds the `--check` flag to `bundle-helpers`, which writes nothing and fails on a bundle that differs from a fresh build, isn't recorded at `HEAD`, or is a tracked `.mjs` under the content root that isn't produced by any helper. (#1908)
- Declares `esbuild` `^0.28.2` as an optional peer of `codeassembly`, which a repository that runs `bundle-helpers` must install and a repository that only runs `sync` or `install` doesn't need. (#1908)
- Adds the `codeassembly/api` subpath, whose `renderContentRoot`, `listCatalog`, `resolveClosure`, `readArtifact`, and `validateContentRoot` functions let the tests of a content root, a directory that ships rulebooks, skills, and subagents, read that content as each harness deploys it without importing anything from the tool's internals. (#1912)
- Extends `codeassembly validate` to render each harness's guidance file, so that the command reports a defect in that file as a `render` defect. (#1912)
- 🚨 **Breaking:** Makes `sync`, `sync --global`, `install`, and `library list` resolve every artifact only from the `sources:` and `packages:` entries in `codeassembly.yaml`, instead of from a built-in library, and stop with `NoContentSourceError` before writing anything, `--dry-run` included, when those entries do not name a content source whose directory exists. (#1921)
- 🚨 **Breaking:** Moves the CodeAssembly library's support files, such as `skills/_data/`, from the flat slot that `install` deployed to `skills/_sources/<name>/`, which `sync` populates for every source, and makes `install` retract the flat copies that earlier installs deployed. (#1921)
- Resolves a `{harness_home_dir}/skills/<path>` reference in inline code or a command to the place where `<path>` deploys, in the same way as a Markdown link, so that content can name a support file without naming its source's namespace. (#1921)
- Adds a `validate` check that reports a `{harness_home_dir}/skills/` or `{harness_home_dir}/scripts/` reference whose file the content root does not contain, and skips a reference that contains a placeholder. (#1921)
- 🚨 **Breaking:** Makes `validate` and the `codeassembly/api` functions resolve a content root alone, so that a link, a dependency edge, or an invocation token naming an artifact outside the root is a defect instead of resolving from the built-in library. (#1921)
- Extends `library list` to list the artifacts of every declared source in a `source` column that marks a row shadowed by a higher-precedence source, and adds `--global` to read the home declaration instead of the project's. (#1921)
- Extends the `sync` shadow warning to every artifact that a higher-precedence source shadows in a lower one, naming both sources, instead of only an artifact that shadows the built-in library. (#1921)
- Adds a commented `sources:` entry naming a clone of the CodeAssembly library to the `~/.agents/codeassembly.yaml` that `init --global` scaffolds. (#1921)
- Makes `streamline-guidance` record each run in `.agents/streamline-guidance.yaml`, with the run's date and the deployed size in bytes of each file that the run read, measured after the run's cuts, and adds each file's last review date and its growth since that review to the skill's summary. (#1929)
- Adds the Claude-only `index-prototypes` skill, which publishes a ticket's prototypes on one artifact page as cards that each show a screenshot linking to the prototype, and which keeps the sources and screenshots under `prototypes/` in the ticket's artifact directory for a later session to revise. (#1931)
- Adds reject, rank, and winner controls to the index page, whose verdicts the page saves through its `db` capability for every viewer to see and the skill reads back to report the winner and ranking. (#1931)
- Adds keyboard control to the index page: The arrow keys move between cards, `x` rejects a card, `w` marks the winner, and `1`–`9` set the rank. (#1931)
- Moves the CodeAssembly library and its helpers from the `codeassembly` package into the new `codeassembly-guidance` package at `packages/guidance`, whose support files deploy under `_sources/codeassembly-guidance/`. (#1933)
- Adds `expandIncludes`, `buildIncludeGraph`, and `isHarnessDeployPath` to `codeassembly/api`, so that a content root's helpers can expand includes, traverse the include graph, and skip a harness's deployed copies without importing the tool's internals. (#1933)
- Adds a `package:` form of the `sources:` entry, which resolves an installed package through the module resolver and contributes only the artifacts that the declaration names, rather than the whole catalog that `packages:` adopts. (#1937)
- Lets `codeassembly.local.yaml` replace a package source with a local clone of the package by repeating the source's name with a `path`. (#1937)
- Adds the `supported-harnesses:` rulebook frontmatter field, which restricts the rulebook's ambient region, rulebook skill, and hook fill to the named harnesses under both `sync` and content-root rendering, and makes `sync` retract what it previously deployed to a harness that the rulebook now excludes. (#2009)
- Makes a `{rulebook:<slug>}` token or a subagent `rulebooks:` entry fail the run when its body deploys to a harness that the rulebook excludes, with an error that names the harnesses to which the rulebook deploys. (#2009)
- Extends the shared-guidance reference rule to report a shared file that names the skill of a rulebook narrowed to a subset of harnesses, as the rule already does for a narrowed skill. (#2009)
- Adds a harness-restricted rulebook's supported harnesses to its delivery cell in `library list`, for example `ambient, skill (claude)`. (#2009)
- Derives the scopes that `codeassembly generate label-map` writes to `.meta/label-map.json` from the workspaces matched by the `packages` globs in `pnpm-workspace.yaml`, with `!` exclusions applied, and names each scope after its workspace directory. (#2025)
- Makes `codeassembly generate label-map` exit with an error that names the cause and the declared patterns, without writing `.meta/label-map.json`, when the globs in `pnpm-workspace.yaml` do not match any workspace. (#2025)

### 🪦 Removed

- 🚨 **Breaking:** Removes `consolidated_record` from the `change-record` block and from the `sources.block` report of `resolve-merge`, while a block rendered before this change still reads with the key ignored. (#1849)
- 🚨 **Breaking:** Removes the `--scope`, `--type`, and `--breaking` flags from `describe-change.mjs render-block`, which now refuses them as unknown flags. (#1849)
- 🚨 **Breaking:** Removes the `divergence` notice from `resolve-merge` and lets the record ranked from the block's entries stand when the entries are stale, instead of replacing it with the commits' record. (#1849)
- Removes `required` from the `breakingPolicy` values that the `work-types.json` schema accepts, since no type declares it any longer. (#1857)
- 🚨 **Breaking:** Removes the content library from the published `codeassembly` package, which no longer contains `dist/content/`. (#1921)
- 🚨 **Breaking:** Removes the session-lifecycle hooks from `codeassembly install`, which now deletes the hook entries that earlier installs wrote into the Claude and Rovo configs instead of writing them, together with the `configure-hooks` command, the `--print` and `--skip-hooks` options, and the hook report in `codeassembly status`. (#1925)
- 🚨 **Breaking:** Removes the `emit-event` skill and the lifecycle-event instructions from the skills that called it, such as `create-pr`, `merge-pr`, and `orchestrate`; the `emit_event` tool of the CodeAssembly MCP server is a separate system and remains. (#1925)
- Removes the "Grown since last streamlined" block from the report that a live `sync` prints, and keeps the growth-ceiling warning. (#1929)
- 🚨 **Breaking:** Remove the codeassembly-mcp server (#1945)

  Removes the `codeassembly-mcp` server and its `codeassembly` registration in `.claude/settings.json`, because its five run-management tools served only the orchestration engine, which has been retired. Keeps the v3 run format in `codeassembly-run-core` as a read-only format, so that existing v3 runs stay readable after the removal of the only tool that wrote them.

### 🐛 Bug fixes

- Stop narrating a declined record write to the user (#1835)

  Fixes the issue that agents were invited by the artifact doctrine to tell the user about a record write that they had declined. `guidance/shared/AGENTS.md` now says that such a write is not a skipped step and produces no user-facing text, and that a user's request for one gets a one-line decline naming the alternative. The marker that opens each `pull-request` and `merge` record now tells the reading agent what to do. Previously it warned of the damage that an edit causes.

- Make the drafted lede summarize the change rather than restate entries (#1836)

  Stops `entry-drafter` from writing a lede, the summary paragraph that heads a pull-request description, that retells each of the change's entries, which its lede rule caused by directing the drafter to restate an entry at more length. Directs the drafter to include a fact from the entries only when the lede needs it to say what the change is about, and admits a one-sentence lede in place of the fixed two or three sentences.

- Stop narrating clean state at the merge approval gate (#1837)

  Stops `merge-pr` from reporting a clean state at its approval gate, so that the gate shows a line between the proposed merge and the confirmation only when that line names a condition that blocks or complicates the merge. The change also removes rationale and maintainer notes from `merge-pr` and revises the wording of `merge-pr` and `create-pr` for plain speech.

- Rewrites sentences in the `scope-and-deferral` and `complexity-classification` references that assigned an action to something that does not perform it or used a figure in place of a literal phrase, naming the agent as the actor instead. (#1852)
- Stops one `root` entry, such as a sweep-ledger update, from erasing the scope that `describe-change` consolidates for a branch that is otherwise one workspace's work, which left the merge title unscoped. (#1854)
- Stops `describe-change` from adding the `scope:root` label to a pull request whose entries also name a workspace. (#1854)
- Corrects "Scope values" in `title-templates.md` and the `agents` README to give a change to root and exactly one workspace that workspace's scope rather than `*`, which contradicted `commit-conventions.md`. (#1854)
- Stops `describe-change` from consolidating a branch to no scope when a process-tier entry (such as `deps`, `docs`, or `tooling`) names a workspace beyond the one that the branch's public- or internal-tier entries agree on. (#1856)
- Stops `entry-drafter` from scoping an entry by the paths of an edit that only supports its outcome, or from giving that edit an entry of its own, which let a catalog move in another workspace add that workspace to the branch's scopes. (#1856)
- Stops `describe-change` from reporting a `policy-violation` on a `drop` that omits the breaking marker, which `entry-drafter` prescribes for removing surface that was never published. (#1857)
- Removes the negative-quantifier construction from the library's skills, collections, and partials, including the reduced-object-relative rule's worst-shape exhibit and preferred repair, which modeled the construction for any agent that followed the rule. (#1866)
- Stops `handoff-reviewer` from spending its whole turn limit on verification and returning no report, by raising its `maxTurns` from 15 to 30 and capping verification at 20 self-counted rounds, after which it reports each unreached claim as not checked. (#1867)
- Adds the instruction that the completeness sweep lacked for a handoff reviewer that returns no report: Resume it once for its report, and when that fails or the harness cannot resume a subagent, save the drafts without the pass and report that it returned nothing. (#1867)
- Fixes `capture-feedback` sending feedback about agent guidance to `@default`, where the pass that refines that guidance does not read it, by routing every capture from `capture-feedback` and `migrate-feedback-memories` through `--store @feedback`. (#1868)
- Fixes the option-format contract and the `williamthorsen-collaboration-preferences` rulebook, which let a `➖` state a trivial cost without its size and left a leader ■■□ when every alternative was disqualified, by requiring each con to state its consequence and adding a leader check that runs before the gate. (#1878)
- Makes the option-format contract state a two-sided tradeoff once above the list, rather than as a `➖` on one option and a matching `➕` on another that the reader counts as separate reasons. (#1878)
- Removes the claim in `recommendation-gradient.md` that markers leave nothing to override, and states instead that the gate is only as reliable as the markers that it reads. (#1878)
- Rewrites the option examples in `recommendation-gradient.md`, the `option-format` and `action-items` partials, and the `collaborate` and `update-jira-ticket` skills, which showed menus that the gate would have decided and cons on every option, and adds an example whose recommended option has no `➖`. (#1878)
- Stops `entry-drafter` and `summarize-change` from recording an entry's `text` or `migration` unquoted, which let YAML read a space followed by `#` as the start of a comment and drop the rest of the text. (#1880)
- Makes `consolidate-entries`, `render-block`, and the reader of a pull request's `change-record` block refuse an entry whose `text` or `migration` a YAML comment cuts short, naming the entry, the field, and the dropped text, where they previously accepted the shortened value without an error. (#1880)
- Rewrites each determiner "no" in the skills, subagents, rulebooks, and partials under `packages/agents/content`, which broke the plain-speech rule that the same guidance states. (#1883)
- Stops `merge-gh-pr` from asking for permission after `merge-pr` has already obtained approval, by replacing a shell command that contained a `gh api -X DELETE` call and a brace-group guard with a single `node` call to a helper bundled with the skill. (#1887)
- Stops the shell from expanding backticks and `$(…)` in a squash-merge title by passing the title to `gh` through a file. (#1887)
- Stops `merge-gh-pr` from deleting the head branch of a pull request that `gh pr merge` accepted but did not merge, such as one placed in a merge queue. (#1887)
- Rewords the messages and errors printed by `codeassembly`, `kb`, and the skill helpers that used "no" as a determiner, such as `no notes matched` and `no .kb/ was discovered`, which did not say whether the thing was missing or failed to match; the error codes are unchanged. (#1889)
- Stops `summarize-change` from replacing a type passed as `--type` with the work-type test's type, which left the developer unable to override the test. (#1891)
- Stops the `option-format` gate and the `williamthorsen-collaboration-preferences` rulebook from permitting a menu for a close call that a governing document decides, such as a change's work type under the work-type test. (#1891)
- Fixes the issue that the `where` rule of `williamthorsen-writing-preferences` did not name the eventive frame "Fixes an issue where ...", because its only repair example used `whose`, which does not apply to an abstract noun; the rule now repairs the frame to "Fixes the issue that ...", and its sweep version rises to 2 so that a `revise-prose` sweep re-examines text that passed under the old wording. (#1893)
- Fixes the issue that `entry-drafter` wrote "Fixes an issue where ..." or the fused participle "Stops `foo` crashing ..." in a fix entry and in the lede; its `fix` bullet now states that a defect-naming entry opens "Fixes the issue that ...". (#1893)
- Fixes the issue that the next-steps menu of `design-and-plan`, `plan`, `refine-plan`, and `save-plan` said that the planning conversation contained the plan's design decisions, which agents relayed to the user as a warning that the saved ticket and plan were incomplete. (#1922)
- Fixes the issue that the published `codeassembly-content-specification` rulebook gave every consumer doctrine that applies only to the CodeAssembly repository, such as its collection dispositions, the rule that a collection enumerates every member, and the markers that name the library's own test suites as enforcing a rule. (#1926)
- Fixes the issue that `codeassembly generate label-map` wrote a `$schema` URL that returns 404, by building the URL from the label-map schema in `@williamthorsen/change-grammar` at the version that the installed release-kit resolves. (#2000)
- Fixes the issue that `codeassembly generate label-map` searched for release-kit from the CLI's own install location rather than from the target project, and could therefore read a release-kit other than the one that the project uses, or none. (#2000)
- Fixes the issue that `codeassembly install` reported a linked script as modified once the script's source changed, and skipped it with "Skipping modified item" unless `--force` was set. (#2014)
- Fixes the issue that `codeassembly uninstall` and the pruning of orphaned entries deleted a regular file that had replaced a linked entry, even without `--force`. (#2014)
- Fixes the issue that `codeassembly install --link` failed with `EEXIST` when a dangling link was at the destination. (#2014)
- Fixes the issue that `codeassembly install` wrote a copied file through a dangling link at the destination into the link's former target, instead of replacing the link. (#2014)

### ⚡ Performance

- Removes from the `scope-and-deferral` reference the passages that restate one of its rules or direct nothing, such as a second statement that the branch signals are starting points rather than gates, and removes two such sentences from `complexity-classification`, leaving each instruction stated once. (#1852)
- Shortens the `handoff-reviewer` body that each dispatch loads by removing the `writing-preferences` rulebook and the concision guidance, which governed no text that the dispatching session keeps. (#1876)

### ♻️ Refactoring

- Embeds `work-types.json` in the `describe-change`, `select-lede-exemplars`, and `capture-lede-decision` bundles at build time, so that each helper resolves work types without a `_data` directory beside its deployed location. (#1914)
- Moves the installed-package lookup from `package-sources.ts` into `lib/find-installed-package.ts`, which `generate-label-map` now uses as well. (#2000)
- Replaces the hardcoded `TYPE_MAP` in `codeassembly generate label-map` with types derived from `CANONICAL_TAXONOMY` by `deriveLabelMap`, and regenerates `.meta/label-map.json`, which lists the same types in taxonomy order. (#2007)

### 🧪 Tests

- Moves the assertions about the real content library, from the full-catalog install and the sync canaries to the live `work-types.json` invariants, out of the tool's suites into `packages/agents/content/__tests__/`. (#1902)
- Replaces the library reads in the tool's suites under `packages/agents/src/` with synthetic fixtures: a hand-written taxonomy under `describe-change/__tests__/fixtures/`, a mocked `existsSync` for the content-directory resolver, and a temp library for the declared-source sync. (#1902)
- Adds synthetic cases for the tool behaviors that only the moved suites had exercised: a link-mode install rewriting a relative link in a support file, an all-harness install writing each harness its own guidance file, and the defect check admitting a record with or without the breaking marker under an optional policy. (#1902)
- Adds `library-validation.unit.test.ts`, which runs `validate` over `packages/agents/content/` against every harness, and deletes the content tests whose checks `validate` now performs. (#1905)
- Rewrites the library's content tests against `codeassembly/api`, so that they import nothing from the tool's internals except helper source that moves with the content. (#1912)
- Splits the 2,700-line `sync.tool.test.ts` into one file per topic so that Vitest can schedule them across workers, and moves their shared setup into `test-utils/create-sync-fixture.ts`. (#1990)
- Replaces the hand-rolled `process.stderr` spies and the console output rebuilt from spy call records in the repo's tests with `captureStdio` from `@williamthorsen/toolbelt.testing`, which restores the stream when the test scope exits and buffers console output into `stdout` and `stderr`. (#2003)

### ⚙️ Tooling

- Switches the build and the bundle check of this package's helpers from the deleted `scripts/bundle-skill-helpers.ts` to `codeassembly bundle-helpers` and the `helpers:` list in `content/codeassembly-content.yaml`, leaving every tracked bundle byte-identical. (#1908)

### 📦 Dependencies

- Removes `@williamthorsen/kb` and `ulid` from the runtime dependencies of `codeassembly`, since only the moved helpers used them. (#1933)

### 📚 Documentation

- Rewrites "no" used as a determiner in comments, READMEs, and test titles across the repository. (#1889)
- Moves the subsections of "Project declaration" to `docs/project-declaration.md` and the preferences schema and full example to `docs/preferences.md`, which cuts `packages/agents/README.md` to about 16,000 characters so that the npm package page no longer truncates it. (#1909)

## 0.16.0 — 2026-09-21

### 🎉 Features

- Declare a report id for every prose rule, detected or not (#1687)

  - Adds `williamthorsen-comment-preferences` to the rulebooks that `revise-prose` sweeps and that `prose-reviser` applies.
  - Directs `revise-prose` and `prose-reviser` to take each rule's id from the `<!-- rule: <id> -->` marker beneath its heading, rather than from a list kept by hand, and adds that marker to each rule in `williamthorsen-writing-preferences` and `williamthorsen-comment-preferences` that lacked one.
  - Specifies that a rule without a marker, such as one in a rulebook from outside this repository, takes the kebab-case form of its heading as its id.
  - Makes `revise-prose.mjs detect` accept a `--rule` naming a rule that has no mechanical detector, and list such rules under `rules.undetected`, which the sweep summary reports to make a misspelt marker id visible.

- Sweep prose in the content guidance, partials, and collections (#1703)

  - Revises prose across guidance documents.
  - Bumps the version of the 12 rulebooks whose deployed text changed and of the `plain-speech` unit, which re-opens every repository's recorded sweep coverage for the `plain-speech` unit and the comment and writing preferences.

- Forbid giving an action to a subject that does not perform it (#1707)

  - Extends the `plain-speech` rule to forbid making data, a file, or a part of a document the subject of an action that an agent or a command performs, and to forbid a passive that omits an actor needed by the reader.
  - Stops the second-person rule in `williamthorsen-writing-preferences` from recommending a recast that makes an artifact the subject of an action that it does not perform.
  - Bumps the `plain-speech` unit to version 6, so that a `revise-prose` sweep covers again the files that a sweep covered at an earlier version.

- Sweep content guidance and partials at current writing-rule versions (#1708)

  - Adds a rule to the "Version bumps" section of `codeassembly-content-specification`, now at version 21: The author of a `revise-prose` repair keeps the rulebook's version, because a raised version stops `revise-prose` from counting the coverage recorded by the same sweep.

- Exclude verbatim extracts from the prose sweep and fix skills m to z (#1720)

  - Revises prose in a range of skill files to align with writing rules.
  - Adds a `vendored` skip reason to `revise-prose`, which excludes from the sweep any file that has a comment line containing both "Extracted verbatim from" and "Do not edit" and reports it under that reason in `filesSkipped`.

- Declare a sweep version on each prose rule and pin each rule's section (#1727)

  - Adds a version to the rule marker, written `<!-- rule: <id> <version> -->` and set to `1` on every rule in the library, as a first step toward keying `revise-prose` coverage per rule rather than per rulebook.
  - States in `codeassembly-content-specification` when a rule's sweep version rises: when some text that complied with the old wording could fail the new one, or when unsure, but not for a relaxation, a clarification, or a rewording.

- Key prose-sweep coverage and rejections per rule (#1728)

  - Makes a raised sweep version reset coverage and mark rejections stale for that rule alone in the `.agents/revise-prose.yaml` sweep record, and stops a change to a rulebook's `version` from doing so for every rule in the rulebook.
  - Excludes from the record any rule that declares no sweep version, and adds a "Not recorded" line naming each such rule to `revise-prose`'s closing summary.
  - Changes the record's shape, which a `revise-prose` installed before this change reads as covering nothing, or refuses as `invalid-record` when the record holds a rejection.

- Apply only the unswept rules in each prose-sweep batch (#1729)

  - Limits the rules that `prose-reviser` applies and reports in each `revise-prose` batch to the versioned rules still unswept in at least one of the batch's files, plus every rule without a sweep version, so that raising one rule's sweep version no longer re-sweeps the other versioned rules.

- Allow the where that defines a symbol in the writing preferences (#1731)

  - Specifies that the `where` rule in `williamthorsen-writing-preferences` permits the word only for a place or for stating what a symbol, variable, placeholder, or value in a preceding expression stands for, and that a `where` that states a condition, such as "the entry where `role` is `coder`", remains a violation.
  - Raises the `williamthorsen-writing-preferences` version from 8 to 9 without raising the `where` rule's sweep version, so its recorded coverage and rejections stay current in a `revise-prose` record keyed on each rule's sweep version and no longer count in a record still keyed on the rulebook version.
  - Stops `revise-prose` from writing a `roots` list shared by several rules as a YAML anchor and aliases, which the next `record` run expanded into full lists in its diff.

- Add a derivation test to the comment-discipline audit (#1740)

  - Adds a fourth test to the comment-discipline audit: A doc comment that lists the items below it now fails, because that list copies each item's own description and goes out of date. The test directs the author to state the one rule that the items follow, and to leave the rest to each item's own description.

- Close the plain-speech settled-term exemption to an enumerated list (#1741)

  - Closes the settled-term exemption in the `plain-speech` writing rule to the six terms that its sweep calibration enumerates.
  - Limits the calibration's mannered-prose test to constructed figures, so plain technical vocabulary such as "inlines the partial" is not a candidate for repair.
  - Raises `unit-version: plain-speech` from 6 to 7, which re-opens the `plain-speech` coverage that `revise-prose` recorded for every repository swept at 6.

- Sweep the sweep, change, and lede helpers against the writing rules (#1742)

  - Changes the lines that `select-lede-exemplars` prints, among them the warning for a work type that neither the taxonomy nor the corpus record gives a tier.

- Replace the abbreviation ban with a test for obscure abbreviations (#1754)

  - Replaces the blanket abbreviation ban in `naming-conventions.md` with a test that permits abbreviations used in ordinary speech.
  - Permits `fn` because `function` is a reserved word.
  - Replaces the looser test in the file's "Unit-of-measure suffixes" section with the rule that decides an unlisted unit, namely that the suffix takes the unit's conventional written form.

- Direct the planner to read the skills that a plan's tasks invoke (#1768)

  - Directs the planner, through the plan template shared by the `plan` and `design-and-plan` skills, to read each skill that a task invokes and to record in the task's key decisions that skill's ordering relative to other skills, its default target when the task passes no argument, and the preconditions that it states.
  - Requires the planner to add the missing task when an ordering constraint names a skill that no task invokes.

- Size streamlining targets by what they deploy (#1778)

  - Adds `deployedBytes` beside `bytes` in the output of `streamline-guidance resolve`, sizing each file by what an agent loads: a document's size once its includes are expanded, and a partial's own size times the number of documents that reach it.
  - Restates the `streamline-guidance` skill's Before/After/Saved summary in deployed bytes, so a run reports what its cuts removed from what agents load rather than from the source.

- Keep the statement of the change in the lede when the title names it (#1787)

  - Modifies the `lede-drafter` subagent so that it is no longer instructed to avoid duplicating the title's content in the lede bullets.

- Ban jargon in an authored title (#1788)

  - Adds a "No jargon" rule to `title-voice.md`, the guidance for a title authored for a ticket, commit, pull request, or squash merge.

- Cut ticket splits finer and raise an oversized ticket before design (#1790)

  - Directs a ticket split, in the `williamthorsen-ticketing-preferences` rulebook, to err toward more and smaller tickets when the count is a judgment, and gives the test that decides a piece: whether it ships and can be verified on its own.
  - Extends ticket evaluation with that test, so that an agent raises the split for a ticket holding two or more independently shippable pieces before design begins rather than once its tasks are decomposed.

- Record each deployment's sizes and rank them with a sizes command (#1789)

  - Adds a size-recording pass at the end of every live `sync`, which measures every file that `sync` and `install` deployed and appends a snapshot to a JSONL record under `~/.codeassembly/deployed-sizes/`, outside every repository.
  - Adds a `sizes` command, which ranks the last recorded deployment's documents by size and reports three totals beneath them: the bytes that load into every session, the bytes that load when something opens a document, and the files that load into no context.
  - Gates that append on two conditions, a measurement differing from the previous snapshot and a deployed source commit that is an ancestor of the default branch, so that the record tracks the default branch's sizes rather than those of each branch under development.

- Report each live sync's size change (#1793)

  - Adds a size report to each live `sync`, listing every document that the deployment added, removed, or resized with its change in bytes and, when it remains, its size after the deployment, then the always-loaded, on-invocation, and asset totals and a closing line naming the `sizes` command.
  - Adds a growth warning for each document that the deployment takes from below 5 KiB to at or above it, naming the `streamline-guidance` skill only for a document whose source sits inside the current repository and outside `node_modules`.

- Stop merge-pr from prompting for a lede rating after every merge (#1798)

  - Stops `merge-pr` from asking the author to rate the lede, the "What"-section bullets of the merged pull request; the flow now ends by reporting whether the merge happened.
  - Restricts `capture-lede-decision` to the author's own invocation.

- Attribute a partial's fan-out to one report line (#1800)

  - Attributes an edit to a partial, the shared content that the expander inlines into every document that includes it, to one report line naming the partial, its per-document delta, and the number of deployed documents whose growth it explains, in place of the near-identical line that each of those documents used to print.
  - Reports as a residual the part of a resized document's delta that its changed partials do not explain, and orders partial and document lines together by the bytes that each accounts for.

- Report each document's growth since its last streamlining review (#1807)

  - Adds a "Grown since last streamlined:" block to the live sync's size report, listing each guidance document that has grown since the streamlining review that last read it, ranked by growth and stating the date of that review.
  - Extends the `streamline-guidance` process with a marking step, which appends to the deployed-size records a review marker naming every document that the run read, whether or not the run applied a cut.

- Add stand to the plain-speech watchlist (#1808)

  - Adds `stand` to the plain-speech calibration's "Words to look for" list, which gives `builds` and `creates` as the plain replacements for the figure "stands up" and names the senses that stay: "stands in for" a substitute, and a claim or a passive that stands.

- Add a resolve-scopes subcommand that maps paths to their workspaces (#1811)

  - Adds a `resolve-scopes` subcommand to `describe-change.mjs`, which maps each `--path` given to the scope that owns it, the basename of the innermost workspace directory containing it or `root` for a path that no workspace contains, and reports the sorted union of those scopes alongside the per-path mapping.

- Derive the change summary's Details and What from a drafted entry list (#1812)

  - Stops `summarize-change` from restating the diff in prose under `## Details`, which now renders one bullet per outcome of the change, grouped into a subsection per work type.
  - Makes `## What` a selection of those same bullets, so the lede and `## Details` state each outcome in one wording rather than two.
  - Adds bare `#scope` tags to the `## Details` bullets of a branch whose outcomes do not all name the same scopes.
  - Extends the breaking prefix to the merge-commit body and the changelog, where a breaking outcome previously appeared as an unmarked bullet above a migration paragraph.
  - Rebuilds `merge-pr`'s fallback merge-commit body from the same entries, for a pull request whose own body is too thin to use.

  Migration: Replace `lede-drafter` with `entry-drafter` in every skill, collection, tool grant, and dispatch that names it, and read the subagent's return as the fenced YAML entry list under `## Entries` rather than as a bullet list. A redispatch after a rejection still returns plain text, one replacement per rejected passage, so a caller that parses YAML unconditionally fails on that path.

- Record change entries in the change-record block and consolidate them (#1815)

  - Adds `entries` and `entries_commit` to the `change-record` block: the entries drafted by `entry-drafter`, each with its `type`, `scopes`, `breaking`, and `text`, and the short SHA of the commit at which they were drafted, both reported by `describe-change.mjs resolve-merge` under `sources.block`, so that a tool gets the entries as data instead of parsing the rendered `## Details` list.
  - Makes `summarize-change` consolidate the change summary's `scope`, `type`, and `breaking` from the entries drafted by `entry-drafter` rather than from the commit subjects, so that the scope is resolved from the paths touched and not read from the prefix that the author typed.
  - Moves the rendering of the `change-record` block from `create-pr` to `summarize-change`, which ends the change summary's body with it, and makes `create-pr` copy that block into the pull-request body, or report that the pull request has no change record when the summary contains no block, which is the case for a summary saved before this change.
  - Changes which record `describe-change.mjs resolve-merge` uses, and `merge-pr` therefore proposes, when the `change-record` block's consolidated record and the commits' disagree: the block's record if its entries were drafted at the pull request's head commit, and the commits' record otherwise, as previously in every case.

### 🐛 Bug fixes

- Allow a result-stating so and detect only bare or repeated uses (#1701)

  - Drops the previously proposed repairs and adds a quantitative requirement: at least three sentences between one clause-joining `so` and the next.
  - Narrows the `revise-prose` `so` detector.

- Keep live rejections and retire reviewed stale ones on a re-sweep (#1705)

  - Fixes that issue that `revise-prose` deleted earlier sweeps' rejections (recorded decisions not to repair a flagged phrase) in the files that it swept again. A new sweep now preserves a rejection if its phrase still appears in its file.
  - Fixes the issue that `revise-prose` kept rejections made under an older version of the rules after a sweep under a new version covered their files.
  - Stops counting stale candidates toward either the rejected count or the total of `prose-reviser`'s "a file that is mostly rejections" ground, which reported every remaining repair in a file as questionable when the swept rules had changed version and the subagent rejected most of those candidates again.

- Fix writing-rule violations in skill data, partials, and skills a to l (#1711)

  - Fixes writing-rule violations in shared skill data, skill partials, and a range of skills.

- Describe each work type and inline the test that decides between them (#1713)

  - Adds a `description` to every type in `work-types.json`, and includes in `commit-conventions`, `create-commit`, `create-ticket`, `merge-pr`, and `summarize-change` a work-type test under which guidance written for any repository takes the type of the same change to source code, guidance on working in one repository and that repository's agent configuration take `ai`, and a change confined to code comments takes `docs`.
  - Changes `revise-prose` to commit each batch with the type and scope that `create-commit` derives from its files, rather than with `docs` for every batch.

- Reduce title-voice.md to the rules of an authored title (#1714)

  - Fixes violations of writing rules in `title-voice.md` and reduces its size by 60%.

- Write and remove orchestrate's run breadcrumb on every path (#1722)

  - Fixes the issue that artifacts saved during an `orchestrate` run with the MCP server unavailable contained no `run_id` in their frontmatter, although the run had one.
  - Fixes the issue that artifacts saved in a worktree after an `orchestrate` run whose MCP connection dropped mid-run could receive that run's `run_id`, because the skill did not say whether to remove `.claude/tmp/active-run-dir` in that case.

- Fix stale run_id on artifacts written after an interrupted run (#1726)

  - Stops `resolve-frontmatter.sh` from adding an interrupted orchestrated run's `run_id` to every artifact that a skill or subagent later wrote in the same worktree, a defect caused by the `.claude/tmp/active-run-dir` file that `orchestrate` removed only when a run finished.
  - Makes `resolve-frontmatter.sh` emit `run_id` only when a caller passes `--override run_id=<id>`, and makes `orchestrate` and the subagents that it dispatches pass that override for the artifacts of a run.

- Fix writing-rule violations in the content subagents, scripts, and tests (#1733)

  - Fixes writing-rule violations in the subagent bodies that `codeassembly` deploys, in the shell helpers that its skills invoke, and in the content test suites and their helpers.

- Require a real bug before a change is typed as a fix (#1770)

  - Fixes the typing error that published deliberate improvements as bug fixes, by adding to `commit-conventions`, `create-commit`, `create-ticket`, `merge-pr`, and `summarize-change` a test that admits `fix` only when a consumer meets the changed behavior and that behavior differed from what its author intended.
  - Corrects the tier tiebreak in `commit-conventions`, which read as a direction to promote a change to the higher tier: it applies only when more than one type genuinely applies, and it governs a pull request and a merge commit as well as a single commit.
  - Admits a repair into `internal` in `work-types.json`, since the test routes a repair that no consumer meets away from `fix` and `internal` previously covered only adding or extending a capability that consumers do not use directly.

- Say that a feedback capture records evidence rather than changing behavior (#1791)

  - Fixes the `williamthorsen-workflow-preferences` rulebook's claim that capturing feedback propagates a correction to every project and machine, which led agents to report a captured correction as already in force; the rulebook now states that `capture-feedback` records evidence and that behavior is unchanged until a later refinement pass writes the lesson into deployed guidance.

- Truncate on grapheme boundaries and share one terminal-width rule (#1795)

  - Stops `feedback-memories list --verbose` from cutting a truncated description in the middle of a character, which yielded fewer emoji than the width allowed and turned a joined emoji sequence into a replacement character.
  - Widens `library-list`'s output to 120 columns when it is piped rather than written to a terminal, matching `feedback-memories` and wrapping each description onto fewer lines.

- Permit correcting a saved artifact and stop agents narrating the rule (#1801)

  - Fixes the issue that agents refused to correct a saved plan, review, or summary that nothing had consumed yet and proposed a duplicate artifact instead; the guidance now applies a motive test, which permits correction of a record that got its own subject wrong and forbids editing one to reflect what has happened since.
  - Fixes the issue that agents announced an edit that they had declined to make; the guidance now forbids mentioning the doctrine, announcing an unmade write, and offering to reconcile a record with current state.

### 🤖 Agentic support

- Require guidance edits to cut what new text makes redundant (#1776)

  - Adds a convention to the "Adding guidance" section of the `codeassembly-content-specification` rulebook: An author who changes a guidance file is instructed to identify what the new text makes redundant, in that file or in any other, and trim it in the same change.
  - Adds an offer of a `streamline-guidance` run when the change leaves the guidance file larger than before, which gives that skill its first reference from an authoring surface.

### 📚 Documentation

- Sweep the agents library modules against the writing rules (#1734)

  - Revises the comments, doc comments, and test names across `packages/agents/src/lib` and its tests to align with the writing rule set.
  - Changes message text in ten of the library modules, among them `anchor-resolution.ts`'s unresolvable-anchor report and `declared-sources.ts`'s missing-source remedy.

- Sweep the agents CLI, README, and scripts against the writing rules (#1735)

  - Repairs the writing-rule violations in the agents package's CLI, commands and tests, README, build and shell scripts, and `.readyup` kit, and extends those repairs to the `packages/kb` and `packages/mcp` bin wrappers, which copy the agents wrapper's comments.
  - Changes the wording of printed CLI lines, among them `status`'s `Not installed`, `install`'s warnings, and the sync report's ambient-host and rulebook-retirement lines, together with the test assertions that pin them.

- Apply comment discipline to the kb, event, and session helpers (#1746)

  - Deletes comments that restated the declaration beneath them, listed error codes or flags declared elsewhere, repeated the steps of their own function body, or named a helper's consumers, which removes a net of about 650 lines across 123 files under `packages/agents/src`.
  - Replaces the write probe in the unwritable-directory test in `derive-session-context/__tests__/cli.tool.test.ts`, which checked a path that nothing creates, and makes the test skip rather than pass when `chmod` does not make the directory unwritable.

- Align prose in the kb, event, and session helpers with the writing rules (#1747)

  - Revises comments, doc descriptions, test titles, and test-fixture prose across these modules to align with plain-speech doctrine and the writing conventions.
  - Changes five printed strings, among them the `feedback-memories` usage line and the `kb-add` `invalid-folder` message, and rebuilds the seven helper bundles that compile them.

- Align prose outside packages/agents with the writing rules (#1752)

  - Aligns the `kb create` help text and the `kb taxonomy` output and the `taxonomy.undeclared` and `taxonomy.unused` lint messages to align with writing conventions.

- Run the comment-discipline deletion pass over the agents content tree (#1761)

  - Deletes 127 lines of superfluous comments from the shell scripts and tests under `packages/agents/content`.
  - Fixes the `shellcheck disable=SC2086` directive in `resolve-frontmatter.sh`: shellcheck cannot parse the `--` rationale delimiter, so the suppression did not apply.

- Apply the comment-deletion pass to packages/agents/src/lib (#1763)

  - Cuts 416 comment lines from `packages/agents/src/lib`: restatement of the code below, headers enumerating a module's consumers, and the `@param` and `@returns` tags.
  - Adds descriptions to the helpers and fixture builders that had none.

- Delete the restating comments in the agents commands, shared, and tests (#1766)

  - Removes superfluous comments.

- Delete the restating comments in the prose, change, and lede helpers (#1767)

  - Removes superfluous comments.

- Apply comment discipline to the agents tooling and the bin wrappers (#1769)

  - Deletes from the 14 `make-*-smoke-test.ts` builders the three rules that they repeated, leaving each header with the fixture that it creates and the pipeline that its own run covers. Each rule is documented once: two already on `SmokeTestInvocation` and in the smoke-test runner's header, and the third now on `SmokeTestInvocation`.
  - Converges the comment blocks of `packages/agents/bin/codeassembly.js`, `packages/kb/bin/kb.js`, and `packages/mcp/bin/codeassembly-mcp.js` on one wording, and deletes from all three the wrapper rationale that `packages/agents/README.md` documents.
  - Corrects two comments that stated something false: `install-launchers.sh`'s manual-`--help` rationale named `getopts`, which that script never calls, and `make-emit-event-smoke-test.ts` pointed at a PATH hazard that the file that it named does not document.

## 0.15.0 — 2026-09-13

### 🎉 Features

- Add a mannered-prose test to the plain-speech rule and its calibration (#1610)

  - Adds a mannered-prose test to the plain-speech rule.
  - Bumps the `plain-speech` unit version, so that the next sweep re-checks files.

- Resolve wikilinks from a private store into a shared one (#1617)

  - Adds the store-qualified wikilink `[[store:Note title]]`, whose prefix names an entry in the merged `kb.yaml` registry, so that `kb check` resolves the link against that store rather than reporting `wikilinks.unresolved`.
  - Adds `visibility` to `.kb/config.yaml`, taking `shared` or `private` and defaulting to `private`, which sets the permitted direction: a link may point at a store as shareable as its own or more so.
  - Adds three findings for a qualified link that does not resolve, `wikilinks.unknown-store` and `wikilinks.disallowed-store` as errors and `wikilinks.store-unavailable` as a warning, so that a correct link into a store that this machine has not cloned is reported as unverifiable rather than broken.

- Record plain-speech sweep rejections and reuse them on later sweeps (#1622)

  - Adds `plain-speech` to the rules that the `.agents/revise-prose.yaml` sweep record stores, where it previously accepted only the two rules that `revise-prose` detects.
  - Passes each sweep batch the sites that an earlier sweep already judged, so that `prose-reviser` skips them instead of judging them again.
  - Omits from that list a rejection recorded at an older version of its rulebook unit, so that `prose-reviser` judges the site again after the unit's version changes.

- Add an all-purpose-verb test and a word watchlist to plain speech (#1624)

  - Adds a third test to the `plain-speech` rule, which targets vague verbs that can be used with any subject and object.
  - Lists words to target in the `revise-prose` sweep calibration.
  - Bumps the `plain-speech` unit to version 4, so that every repository's `.agents/revise-prose.yaml` re-opens its plain-speech coverage.

- Add a second-person rule to the writing preferences (#1634)

  - Bans the use of the 2nd person in user- and developer-facing documentation prose.
  - Adds `second-person` to the rule names that `revise-prose` and `prose-reviser` accept, alongside `plain-speech`, so a sweep repairs a site or records a rejection under it though no detector reports its sites.
  - Moves the rulebook's `version` to `3`, so that a bound repository re-sweeps and re-adjudicates the rejections recorded under the old version.

- Retire the lede doctrine into the drafter and cutter (#1646)

  - Moves the rules that only the deleted `skills/_data/lede-voice.md` stated into `lede-drafter.md`, so they now govern the subagent that writes a lede: per-work-type rules for what a bullet must state, and two further conditions on the migration paragraph.
  - Replaces the hand-written composition in `merge-pr`'s thin-body fallback with the `lede-drafter` and `lede-cutter` dispatch pair that `summarize-change` uses, so no path publishes a merge body written against a checklist.
  - Changes `capture-lede-decision`'s `doctrine-hash` to digest the deployed `lede-drafter.md` and `lede-cutter.md`, so a doctrine generation marks a change in what governed the draft, and adds `--subagents-dir` because the harness names that directory `agents` on Claude and `subagents` on Rovo.
  - Corrects `commit-conventions.md` to state that a branch commit body feeds `summarize-change`'s drafter rather than the changelog, which under a squash merge is built from the merge commit alone, and bumps the rulebook to version 3.

  Migration: Remove any include of `_partials/voice-checklist.md` from custom skills or rulebooks, since that partial is deleted along with `skills/_data/lede-voice.md`.

- Add an optional form to the invocation-token grammar (#1650)

  - Adds `{skill?:<slug>}` and `{subagent?:<slug>}`, which render exactly as their required forms do but leave the target out of the deploy closure, so a body names an ecosystem-specific artifact without also deploying it.
  - Adds content format 2 to the formats that `codeassembly` accepts, so that a content root carrying an optional token declares 2 and an older `codeassembly` refuses the root rather than deploying the token's literal text.
  - Confines the optional form to skill and subagent tokens, so `{rulebook?:<slug>}` fails the run with an error naming the two forms that take it.

- 🚨 **Breaking:** Replace describe-change.sh with an engine-backed bundle (#1651)

  - Adds `--parse <surface> <string>`, which reads a rendered commit, ticket, pull-request, or merge title back into the scope, type, breaking marker, title, ticket reference, and pull-request number that it carries.
  - Adds a `--breaking` flag that sets the marker; `--type feat!` stays accepted and split.
  - Moves this repository's commit and merge templates to the nested `[[{scope}|]{type}: ]` form, so a change with no scope keeps its work type, whereas the flat `[{scope}|{type}: ]` dropped the type along with the scope.
  - Switches preference loading to the `yaml` library in place of a line scanner, so that a template survives every YAML quoting form and malformed YAML fails.
  - Adds a round-trip check at preference load that stops the run on a template that the engine cannot invert.

  Migration: Invoke `node {harness_home_dir}/scripts/describe-change.mjs` where content named `{harness_home_dir}/scripts/describe-change.sh`, since the bundle carries no shebang and will not run without the `node` prefix; change a piped-scope template from `[{scope}|{type}: ]` to `[[{scope}|]{type}: ]` to keep the work type on a change with no scope; and quote a `{title}` that a template names unquoted, which the loader now reports and skips rather than truncating in silence.

- Fix a lede bullet to one outcome and decide its naming by consumption (#1654)

  - Fixes the scope of a `lede-drafter` bullet to one outcome rather than one edit, so several edits serving one outcome are reported in a single bullet and a second outcome takes a second bullet.
  - Decides `lede-drafter`'s backticking by what the reader consumes, so a package, command, or file that the reader uses is backticked and a token that a bullet merely names, such as a section heading or an internal value, is quoted; the rule previously left the decision to a list of kinds, which marked up a flag that the reader never sees.
  - Directs `lede-drafter` to name what an artifact does for the reader in place of the internal call that the change edited.

- 🚨 **Breaking:** Move the Atlassian skills into an opt-in collection (#1656)

  - Adds the `atlassian` collection, whose members are `create-bitbucket-pr`, `merge-bb-pr`, `review-bb-pr`, and `update-jira-ticket`, removes the same four from `triage`, and cuts every edge that reached them.

  Migration: Add `atlassian` to the `collections: use:` list of any declaration that relied on `create-pr`, `merge-pr`, `review-pr`, `create-ticket`, `align-ticket-with-implementation`, `design-and-plan`, or `refine-plan` to deploy a Bitbucket or Jira skill, or add the wanted skill to `skills: use:` instead, since declaring the collection deploys all four members, whereas the general skill deployed only the one that it named.

- Derive a branch's change classification with the change-grammar engine (#1658)

  - Adds a `--classify {base-ref}` mode to `describe-change.mjs`, which reports a branch's scope, type, and breaking flag as JSON, taking the highest-ranked type among its commits. It reports every subject that matches no `commit.title_format` template and every entry whose breaking marker disagrees with its type's policy.
  - Adds a repeatable `--ticket-label` flag to `--classify`, which resolves a linked ticket's labels through `.meta/label-map.json` to a `ticket_type` that a caller can check against the branch's type. If the labels do not include a work type or name more than one, it reports nothing for the work type.
  - Adds a repeatable `--extra-list-item KEY=VALUE` flag to `resolve-frontmatter.sh`, which appends one item per use to a frontmatter list and keeps an item that contains a comma whole, where `--extra-list` splits it.
  - Maps the `drop` work type, which previously received no label, to `removal` and the `deprecate` work type to `deprecation` rather than `deprecate` in the label map written by `codeassembly generate label-map`. A repository that regenerates its map needs both labels in its tracker.

- Add a rulebook stating what belongs in a README (#1660)

  - Adds `readme-conventions` to the `recommended` collection as the `consult-readme-conventions` skill, which states what a README leads with, keeps, and omits for each of seven types: application, CLI tool, library, configuration package, monorepo root, content repository, and internal package.
  - Directs an agent that writes a README to record the README's type on its first line as `<!-- readme-type: <slug> -->`, and an agent that revises one to follow that marker, adding it where it is missing.
  - Makes `consult-readme-conventions` a dependency of `design-and-plan`, `plan`, and `update-project-guidance`, so that declaring any of the three also deploys it.

- Record the derived classification in change summaries, PRs, and commits (#1661)

  - Switches `summarize-change` from counting commit prefixes to classifying the branch's commits, and adds to the change summary's frontmatter a `changes` list of the classified changes and a `breaking` field that replaces the `!` on `type`.
  - Adds `--scope` and `--type` to `summarize-change` and passes `create-pr`'s overrides to them, so each override is recorded beside the derived value in the change summary, and a type override now applies before the lede's tier is chosen from the type.
  - Adds a step to `summarize-change` that records a GitHub ticket's type label as `ticket_type` and, in an interactive session where the label differs from the branch's type, asks the developer to keep the branch's type or take the ticket's before the lede is drafted.
  - Makes `create-pr` end the pull-request body with a fenced `change-record` block that records the scope, type, and breaking marker derived for the branch, together with the commit from which they were derived and any override.
  - Extends `condense-branch` to write one `Change:` trailer per classified change into the squashed commit's message, so that classifying the squashed commit returns the same changes as classifying the branch before the squash.
  - Adds a step to `create-ticket` that decides the ticket's scope and type from the change that the ticket requests, rather than taking them from the conversation.

- Add a streamline-guidance skill that cuts guidance bloat in steps (#1662)

  - Adds a review step so that the skill applies only the cuts that the user chooses from one numbered table of proposed removals, rewordings, and merges.
  - Adds four cumulative levels, selected with `--level`: `cautious` proposes at most two of the safest cuts per run; `conservative` cuts only text that directs nothing; `moderate`, the default, keeps every instruction available to the agent, stated once or enforced by a check; and `aggressive` cuts text that nothing shows to be necessary.
  - Introduces `.agents/streamline-guidance.yaml`, which contains the cuts that the user declines, so that a later run does not propose one again while its text remains.
  - Adds final steps that require an applied run to bump the `version` of each rulebook whose instructions a cut changed, pass the project's quality gate, and commit its edits as one commit.

- Prescribe where as locative only in the writing preferences (#1665)

  - Adds guidance to the `williamthorsen-writing-preferences` rulebook restricting the use of "where" to the locative sense.
  - Names a report id in `prose-reviser` for each writing-preferences rule not covered by a detector, `capitalization-after-colon`, `second-person`, `sentence-case`, and `where`, in place of `second-person` alone, so a rejection under any of them reaches `revise-prose` under a stable name that maps to the unit stating the rule.
  - Bumps the rulebook to version `4`, so `revise-prose` re-adjudicates a rejection recorded at the unit's earlier version rather than skipping it.

- 🚨 **Breaking:** Take the merge title and classification from the pull request's record (#1668)

  - Stops `merge-pr` from repeating in the merge title a `scope|type:` prefix already typed into the pull-request title, and from dropping the breaking marker.
  - Adds a divergence notice to `merge-pr`'s approval gate, showing both classifications where the recorded one and the one derived from the branch's commits disagree, the record deciding the merge while the branch has not moved and the derivation deciding it once it has.
  - Stops `merge-pr` from merging where the classification has no type, names a type absent from the taxonomy, or violates the repository's breaking-change policy, asking the author to settle each at the approval gate.
  - Keeps the `change-record` block and the trailing `Closes` lines out of the merge body, which contains the pull request's `## What` section alone.
  - Lets `capture-lede-decision` record a change that names no scope, and adds a `--breaking` flag beside the `!` suffix on `--type`.

  Migration: Pass `--scope` alongside `--type` where `capture-lede-decision` should record a scope. A run passing any of `--type`, `--scope`, or `--breaking` now takes the whole identity from those flags instead of filling the rest from the change summary, and `--scope` or `--breaking` without `--type` fails.

- 🚨 **Breaking:** Replace the describe-change modes with subcommands (#1676)

  - Moves `ticket_type` from the `consolidate-branch` output to a separate `resolve-ticket-type` subcommand, which reads only the repository's label map.
  - Stops a defective title template from refusing `render-block` and `resolve-ticket-type`, neither of which loads title templates.

  Migration: In each skill or script not deployed by `codeassembly` that runs `describe-change.mjs`, start each invocation with a subcommand: `render-titles` for a run with no mode flag, `consolidate-branch --base {base}` for `--classify`, `parse-title <surface> <subject>` for `--parse`, `render-block` for `--record-block`, and `resolve-merge --base {base}` for `--resolve-merge {base}`. Read `ticket_type` from `resolve-ticket-type`, passing one `--ticket-label` per ticket label. A run that names no subcommand now exits 1 with a usage error instead of rendering titles, and `render-block` now refuses an `--override-type` that contains `!`.

- Record sweep detector rules and add where and second-person detectors (#1677)

  - Stops `revise-prose` from skipping a recorded file when the run names a detector rule that the file's last sweep did not run, so a detector added at an unchanged rulebook version still runs on files already swept.
  - Adds `rules` to each unit's coverage in `.agents/revise-prose.yaml`, listing the detector rules that its sweeps ran, and treats a unit recorded without it as having run no detector, so the first sweep that names a detector rule covers previously recorded files again.
  - Adds detectors for the `where` and `second-person` rules, so `prose-reviser` receives candidates for both, and exempts skill and subagent bodies, including partials under `skills/_partials/` and `subagents/_partials/`, from `second-person`, since their pronouns address the agent that the document instructs.

- 🚨 **Breaking:** Rename the change record's fields and apply overrides in one place (#1678)

  - Adds a `resolve-effective-record` subcommand to `describe-change.mjs`, which applies scope, type, and breaking-marker overrides to a record and reports the resulting `effective_record` with its `missing-type`, `undeclared-type`, and `policy-violation` defects.
  - Renames the output keys of `describe-change.mjs consolidate-branch` from `head` and `unclassified` to `consolidated_record` and `unmatched`, and renames the `unclassified` defect that `resolve-merge` reports to `missing-type`.
  - Changes the `change-record` block to a required `title` followed by `consolidated_record` and `overrides` groups, each omitted when empty, and makes `render-block` require `--title`.
  - Renames the change summary's `scope_override`, `type_override`, and `breaking_override` frontmatter fields to `override_scope`, `override_type`, and `override_breaking` in every skill that writes or reads them, `capture-lede-decision` included.

  Migration: Read `consolidated_record` and `unmatched` from `consolidate-branch` in place of `head` and `unclassified`; for a branch with no entries, `consolidated_record` is an object whose `scope`, `type`, and `breaking` are `null`, whereas `head` was `null`. Pass `--title` to `render-block`, and match `missing-type` in place of `unclassified` among `resolve-merge`'s defects. In each skill or script not deployed by `codeassembly` that reads the change summary's override fields, read `override_scope`, `override_type`, and `override_breaking`, and re-run `summarize-change` on a branch whose change summary predates this change. A pull request whose `change-record` block was written before this change reads as malformed at merge, which then resolves from the pull request's labels and commits.

- 🚨 **Breaking:** Report which source supplied each field of a resolved merge (#1682)

  - Adds an `effective_sources` field to the output of `describe-change.mjs resolve-merge`, which names the source that last set each of `title`, `scope`, `type`, `breaking`, and `ticket_ref`: `block`, `block_overrides`, `commits`, `labels`, `pr_title`, `pr_title_verbatim`, or `flags`.
  - Replaces the output's `head`, `recorded`, `derived`, and `labeled` records with `effective_record`, which holds the resolved record, and `sources`, which holds the record read from each source (the pull request's change-record block, the commits, the labels, and the pull-request title) whether or not the resolution used it.
  - Replaces the notices `candidate-head`, `derivation-unavailable`, `malformed-record`, and `title-fallback` with `commits-unavailable`, `malformed-block`, `pr-title-divergence`, and `pr-title-unparsed`, and reports `divergence` with `sources` and `fields` in place of `used` and `shown`.
  - Extends the check of the pull-request title's prefix against the resolved record to runs with `--override-title`, so that `pr-title-divergence` and `pr-title-unparsed` are raised whether or not the title is overridden.

  Migration: In any consumer of `describe-change.mjs resolve-merge` output, read the resolved record from `effective_record` instead of `head`, the bare title from `effective_record.title` instead of `title`, and the ticket reference from `effective_record.ticket_ref` instead of `ticket_ref`. Read the block, commits, and labels records from `sources` instead of `recorded`, `derived`, and `labeled`, and match the new notice codes. A record in `sources` is present whenever its source was read, and `sources.labels` is always present, so use `effective_sources` rather than the presence of a record to tell which source the resolution used.

- Replace clause-joining so with a connective that names the relation (#1683)

  - Refines the `williamthorsen-writing-preferences` rulebook to forbid ambiguous use of "so" and adds a corresponding detector to `revise-prose`.
  - Bumps the `williamthorsen-writing-preferences` rulebook to version 5, which re-opens every repository's recorded sweep coverage for review.

- Allow the breaking marker on fix and perf changes (#1686)

  - Allows the breaking marker on `fix` and `perf` changes: `work-types.json` sets `breakingPolicy` to `optional` on both, and `consolidate-branch` and `resolve-effective-record` accept a `fix!` or `perf!`.
  - Revises the breaking-changes section of the `commit-conventions` rulebook to list `fix` and `perf` as optional and to state why `deprecate` and the internal- and process-tier types still forbid the marker.

### 🪦 Removed

- 🚨 **Breaking:** Drop the commit field from the change-record block (#1670)

  - Makes a merge take the head derived from the pull request's commits over the `head` recorded in the `change-record` block whenever the two disagree, and use the recorded value only when the commits cannot be read, as on a fork whose commits cannot be fetched.

  Migration: Remove the value passed to `describe-change.mjs --record-block`. To set a pull request's head by hand, put it in the block's `overrides` rather than editing its `head`, which a merge now replaces with the derived head whenever the commits can be read.

- 🚨 **Breaking:** Remove the wikilink-parse primitives from the vault-integrity subpath (#1680)

  - Removes `countNewlines`, `extractTarget`, `hasNonMarkdownExtension`, `maskFencedCode`, `maskInlineCode`, and `WIKILINK` from `@williamthorsen/kb/vault-integrity`.

  Migration: Call `scanWikilinks` to find the wikilinks in a note body and their targets, in place of a scan assembled from the removed primitives.

### 🐛 Bug fixes

- Record a breaking change's lede decision (#1608)

  - Fixes the issue that `capture-lede-decision` refused every breaking change with `unresolved-identity`, which kept every breaking lede out of the decision corpus.
  - Adds a `breaking` field and a `breaking` tag to such a record, so `kb-retrieve-events --tag breaking` recalls the breaking decisions on their own.

- Repair the plain-speech calibration's prose and drop an exemption (#1618)

  - Narrows what a `revise-prose` sweep leaves alone to two grounds: a domain term on which the corpus has settled, and a rewrite that would change what the text directs.
  - Bumps the `unit-version: plain-speech` version to 3, which re-opens every repository's recorded plain-speech coverage for review.

- Print a bash fence's value rather than capturing it into a variable (#1621)

  - Fixes an issue where `create-gh-pr` and `create-ticket` failed TLS verification when creating a pull request or an issue. Each now invokes `gh` bare rather than capturing its output into a shell variable, which the sandbox `gh *` exclusion does not match.
  - Fixes the issues that made the pull-request, ticket, and commit skills submit an empty title or ticket id and drop every label. Each step now prints the value it resolves, and each later step takes that value as literal text rather than through a shell variable.
  - Fixes an issue where `create-commit` lost the commit message before `git commit` received it, and one where `condense-branch` let the shell expand backticks and `$(…)` in a body. Each now passes the message through a file.

- Fix Bash invocations that read unassigned shell variables (#1625)

  - Replaces the shell variables in the `resolve-frontmatter.sh` invocations across the skills and subagents with placeholders that the agent substitutes as literal text, since a Bash invocation expands such a variable to nothing.
  - Corrects the bundled-helper invocation in the `kb-*` skills and `update-jira-ticket`, whose path expanded to a file that does not exist, so the call reached nothing.
  - Names the diff base as `{default_branch}` in the skills that run a `git diff`, in place of a shell variable that a Bash invocation expands to nothing.

- Sweep revise-prose's own doctrine files against the plain-speech rule (#1627)

  - Aligns `revise-prose/SKILL.md`, `subagents/prose-reviser.md`, and `_partials/target-file-set-resolution.md` with `revise-prose`'s own doctrine.
  - Modifies `codeassembly-content-specification` to require a sweep of the plain-speech rule, its calibration, or the associated skill and subagent if any of those files is edited.

- Root every scratch directory at a template the agent sandbox permits (#1633)

  - Fixes an issue where a failed `mktemp -d` routed an agent's verification writes into the working repo. Every skill and guidance file that prescribes a scratch directory now names a template rooted at `${TMPDIR:-/tmp}`.
  - Fixes an issue where concurrent sessions overwrote each other's staged files in `revise-prose` and `capture-lede-decision`. Both now stage them in a directory created by `mktemp -d` rather than under the uid-scoped `$TMPDIR`.
  - Fixes an issue where the empty-path hazard reached only a reader of the shellspec section. `shell-conventions` states it in its strict-mode rules, where a script author reads it: `cd ""` returns 0, so `set -e` does not catch a directory variable that came out empty.

- Match a recorded rejection to its site by containment, not by a hash (#1635)

  - Fixes an issue where `revise-prose` re-reported a site adjudicated by an earlier sweep as an open candidate, whenever the recorded phrase and the detector's span differed in length or in the form of an inline code span.
  - Drops `hash` from the sweep record's schema, so the next `revise-prose record` run rewrites a record that still holds one without those lines.

### 🏗️ Internal features

- Add a change-grammar engine that renders and parses surface templates (#1645)

  - Adds a `packages/agents/src/change-grammar`, whose `render` and `parse` functions walk one node tree compiled from a surface template, so that a rendered subject parses back into the record that produced it.
  - Declares four template conventions (`pipedScope`, `conventionalCommits`, `typeOnly`, and `bracketedScope`) over a grammar whose groups nest, so a type keeps its prefix where a change does not name a scope and a `*` scope renders as nothing.
  - Bounds the directory with a `files`-scoped ESLint block refusing an import from outside it, a Node builtin, and `process`, so that the engine can move to another repository unchanged.

### 🧪 Tests

- Flag every templateless mktemp call and suffixed template (#1672)

  - Extends the `mktemp` guard in `scratch-directory-conventions.unit.test.ts`, which flagged only a call whose first flag was `-d` or `--directory`, to a call naming neither a template nor a `-p`/`--tmpdir` option, since the agent sandbox refuses such a call whatever its flags.
  - Adds a scan that flags a template with text after its X run, such as `x.XXXXXX.patch`, since macOS substitutes only a trailing X run and such a template therefore names one fixed path.

## 0.14.0 — 2026-09-08

### 🎉 Features

- Sweep YAML and Markdown frontmatter, and count every held-out file (#1555)

  - Adds YAML to the file types that `revise-prose` sweeps.
  - Adds a Markdown file's YAML frontmatter to what `revise-prose` reads, so a shipped skill or subagent `description:` is no longer skipped.
  - Fixes `revise-prose` reporting a clean sweep over files that no extractor reads, which now count as `ineligible`.

- Require the lede drafter to write bullets from rated exemplars (#1563)

  - Changes the lede drafter's form to a list of bullets, each required to state the benefit of an operation unless the benefit is self-evident.
  - Instructs the drafter to use only "strong"-rated ledes as exemplars.
  - Replaces the shared concision rule in `lede-drafter.md` with a "What to leave out" section stating the rule that a lede drops true facts.

- Add a deletion-only lede-cutter to summarize-change (#1567)

  Adds a `lede-cutter` subagent, which receives a drafted lede's bullets and returns the ones its reader would act on. Deleting whole bullets is the whole of its authority.

  Adds a cut step to `summarize-change`, which dispatches the cutter over the verified lede and rejects a return that reworded a bullet or kept none.

  Adds `--with-pair` to `select-lede-exemplars`, which reports each record's agent lede, merged lede, and author comment, so the cutter calibrates against the author's own edits. Without the flag the payload is unchanged, so the lede drafter still receives merged ledes alone.

  Tells the lede writer that every surface renders the change's title above the lede, and makes a bullet restating that title the first one the cutter drops.

- Lead testing-conventions with what a test is for (#1570)

  - Rules out three kinds of test in `testing-conventions`: one guarding a change made on purpose, one guarding code that the repository did not author, and one guarding a difference that costs nothing until noticed.
  - Requires an agent that proposes a ruled-out test to stop, state the case, and wait for approval rather than write the test.

- Add a fact-routing rule to implement-plan's closing report (#1579)

  - Adds a "Fact routing" section to the `implement-plan` skill, directing how to route a fact by its audience: A fact for the user goes into the closing response, and a fact for a reviewer goes into the commit body, the pull-request description, or a comment in the source.

- Add canonical formatting configs so a store formats without a toolchain (#1586)

  - Adds `.editorconfig` and `.prettierrc.yaml` to the canonical file set, so that `kb create` writes them into a new store and `kb scaffold` back-fills them into an existing one.
  - Puts width, indentation, and line endings in `.editorconfig`, which editors read as well as Prettier.
  - Sets `embeddedLanguageFormatting: off` in `.prettierrc.yaml`, which keeps Prettier from reflowing note frontmatter that the kb's note writer would flatten again.

- 🚨 **Breaking:** State the rulebook slug naming convention and rename its one exception (#1596)

  - Renames the `understanding-codeassembly` rulebook to `generated-content-policy` to align with the rulebook naming convention.

  Migration: In a `codeassembly.yaml` that declares `understanding-codeassembly`, change the slug to `generated-content-policy`. The old slug resolves to no rulebook, and the run fails naming the directories searched.

- 🚨 **Breaking:** Rename live-worktree-conventions to live-worktree-policy (#1600)

  - Stops `select-lede-exemplars` from rejecting a `--type` that carries the breaking-change marker, such as `feat!`, which was causing the exemplars for a breaking change to be drawn from the whole public tier instead of the specific work type.

  Migration: In a `.agents/codeassembly.yaml` that declares `live-worktree-conventions` under `rulebooks.use`, change the slug to `live-worktree-policy`. The old slug resolves to no rulebook, and the run fails with a not-found error.

### 🐛 Bug fixes

- Fix the lede audit so it catches and repairs a wrong-subject bullet (#1585)

  - Adds prose-style checks to `summarize-change`'s lede audit.
  - Limits a redispatch to the passages that failed.
  - Directs `summarize-change` to ask the developer for a replacement or an explicit acceptance where two redispatches do not converge.

- Stop checking gitignored notes (#1587)

  - Stops `kb check` from checking notes matching patterns in `.gitignore`. It now checks only those files that are tracked by git or new and not gitignored.
  - Makes a link pointing at a gitignored note report `wikilinks.unresolved`, since such a link is broken for every clone but the author's.
  - Fixes `kb check <path>` and `kb check --vs <ref>` for a note with an accented name, which on macOS matched nothing and could select unrelated files in its place.

  Migration: Track a gitignored note that other notes link to, or remove the wikilinks pointing at it.

- Stop the deriver storing a ticket or PR URL on the default branch (#1594)

  - Stops the session-context deriver from storing a ticket or pull-request URL against the repository's default branch, and clears one already stored there, so that a skill run from that branch no longer resolves an unrelated session's ticket and `merge-pr` with no `--pr` no longer targets an unrelated pull request.
  - Adds the skipped branch association to `create-ticket`'s completion output when a ticket is created on the default branch, where the deriver's refusal reaches only stderr.

- Fix the body-file path handoff that published a default body (#1602)

  - Fixes the issue that a composed pull-request, issue, or comment body could be silently replaced by the platform's default. Every body-file call now assigns an absolute scratch path and refuses a missing or empty file.
  - Adds a check to `merge-gh-pr` that reads the body file back immediately before `gh pr merge` and refuses a merge whose content is not the approved body, since a squash commit on a protected default branch cannot be amended.
  - Fixes `create-ticket`'s Jira work-item creation, which passed `acli --description-file` an unset path, so the composed description never reached the command.

### 🏗️ Internal features

- State and enforce when a rulebook's version must be bumped (#1572)

  - Updates `codeassembly-content-specification` to state that a rulebook's `version` tracks its deployed body after includes expand, so an edit to an included partial is a content change for every rulebook that includes it; an edit to a linked `_data/` file is not.
  - Changes the `agents` build, bundle-check, smoke, and install scripts and the CLI tool test to run under `node` rather than `tsx`, whose unix-domain-socket IPC fails with `EPERM` in an environment permitting no unix sockets.

### ♻️ Refactoring

- Decompose sync.ts into topic modules that declare their own types (#1554)

  Splits `commands/sync/sync.ts` into one module per concern, each declaring its own types, so `report.ts` reads each type from the module that owns it. `sync.ts` keeps the two command entry points and `reconcileDomain`.

  Separately, each ambient host is now read once per run rather than twice.

### 🧪 Tests

- Guard every shellspec hook against a failed mktemp (#1577)

  - Adds the `make_tmpdir`, `remove_tmpdir`, `enter_tmpdir`, and `leave_tmpdir` helper functions and converts every hook in the five shellspec suites under `content/scripts/__tests__/` to call them, so that a failed `mktemp -d` stops the hook before it writes fixtures into the invoking directory.
  - Rewrites the nested hooks in `resolve_frontmatter_test.sh` to build their repositories in the directory that the enclosing `Describe` supplies, so the suite no longer leaves one temporary directory behind per context.
  - Adds a "Shellspec hooks" section to the `shell-conventions` rulebook, stating that `set -e` is shell-global and unusable inside a hook, and that the step creating the workspace takes an explicit guard.

## 0.13.0 — 2026-09-04

### 🎉 Features

- Name each rulebook's version in its deployed output (#1532)

  Adds a `<!-- rulebook-version: <version> -->` line to every deployed rulebook, directly below the marker that names its slug. `sync` writes the line on all three delivery routes: the ambient block in a harness guidance file, the guidance-hook fill spliced into a skill or subagent body, and the rulebook skill file. The line is not added if the source rulebook does not declare a version.

- Add em-dash detection, batching, and a sweep record to the prose helper (#1533)

  Extends the prose-sweep helper behind the `revise-object-relatives` skill with em-dash detection, batching, and a per-repository record. `--rule` names each rule to detect and `--unit` the versioned document that owns it, so one run covers every rule to which a repository is bound.

  The sweep now partitions the whole scanned file set into batches sized to what one agent context holds, each batch whole files cut on a directory boundary. Files linked by a shared sentence form a single batch, and those batches lead the run, so every copy of a recurring passage is adjudicated once.

  A new `record` command folds a run's outcome into `.agents/revise-prose.yaml`, which holds each unit's version, sweep date, and covered path roots alongside every rejection settled during the run. A later run skips a batch already covered at the current unit versions and drops a candidate matching a rejection at those versions; a rejection recorded against an older version comes back marked stale, so a revised rule re-opens the judgment rather than discarding it.

- 🚨 **Breaking:** Replace revise-object-relatives with revise-prose, a full rule-set sweep (#1543)

  Adds the `revise-prose` skill, which sweeps a repository's prose against the plain-speech rule and the writing rules that the repository's own rulebooks declare, then repairs what it finds. The skill packs the prose-bearing files into batches, dispatches a new `prose-reviser` subagent per batch (four at a time), commits each batch once its subagent returns, and then asks the user about the sites that the subagents would not decide alone. It records the sweep in `.agents/revise-prose.yaml`, so a later run skips what is already covered at each rule's current version. On a repository's first sweep, the first batch runs alone, and the skill shows its report and its diff before committing anything.

  Applying repairs is the default. `--dry-run` reports the candidates and writes nothing.

  Also adds the plain-speech sweep calibration, a versioned document that both the skill and the subagent inline.

  Migration: Invoke `revise-prose` in place of `revise-object-relatives`, which is removed. Drop `--apply`, which no longer exists, and add `--dry-run` to any invocation that relied on the old report-only default.

- Commit review fixes in the step that implements them (#1548)

  Renames the review next-steps menu's `Implement directly` option to `Implement directly and commit`. The commit is composed per `create-commit` and is always a new commit rather than an amend, and nothing is pushed.

  `respond-to-review` commits its fixes on the same terms.

### 🐛 Bug fixes

- Deploy each rulebook version exactly as it is declared (#1534)

  Fixes an issue where a rulebook's `version` could be altered when included in deployed output: YAML reads an unquoted `1.10` as the number `1.1`, so the shortened value is what landed on the `<!-- rulebook-version: ... -->` line. A `version` is now accepted only as a quoted string.

  Migration: Change any unquoted version numbers in rulebooks to quoted strings.

- Mask inline code spans so the prose sweep stops reporting code tokens (#1535)

  Fixes an issue where the `revise-object-relatives` sweep read the content of an inline code span as prose. Every inline code span is now replaced with a single placeholder, `«codespan»`, before a detector reads the text, in every kind of file that the sweep reads.

- Require 4-space list nesting where a Bitbucket body is composed (#1541)

  Fixes an issue where a nested bullet flattened in a Bitbucket pull-request description: Bitbucket Cloud renders with Python-Markdown, which reads a 2-space indent as a sibling of its parent rather than a child. `summarize-change` and `merge-pr` now require a nested list item to be indented 4 spaces. GitHub accepts either width, so the one rule covers both hosts.

- Report every defect found by a failed sync, and record the attempt (#1547)

  Fixes an issue where a failed `codeassembly sync --global` left the previously deployed guidance in effect with no signal outside the run. A failed sync now reports every defect that its pre-write gates found and announces that nothing was written. The home-domain provenance record now carries the last attempt as well as the last write. `codeassembly status` reports the failed attempt and the age of the deployed guidance.

- Replace the bound-ambient sync advisory with a content-test guard (#1551)

  Removes the `bound-ambient` advisory from `codeassembly sync`. It warned that a rulebook reaching a session through both `ambient` delivery and a guidance-hook fill delivers its text twice, and told the reader to drop one of the two routes. Neither route can be dropped where a skill parses what the fill delivers, so the warning appeared on every run with no remedy the reader could apply.

### 🤖 Agentic support

- Provide migration instructions instead of recap (#1538)

  Revises `lede-voice.md` to make the `Migration:` paragraph an instruction rather than a labelled recap of the change. Guidance on how to write the paragraph is added, and conflicting rules have been corrected.

  The voice-audit checklist, the `title-voice.md` artifact, and the `summarize-change` skill are adjusted to align with the changes.

- Draft ledes from a reader and a question instead of the diff (#1545)

  Rewrites the `lede-drafter` subagent's assignment as one question: "What is this PR about?" The subagent is asked to answer that question for a given reader: the package's user at public tier, or a contributor at internal and process tiers.

  Rebuilds `lede-voice.md` around those two readers, deriving its content rules from them and cutting the per-type rules that they already supply.

  `summarize-change` gains a verification pass that checks the draft's claims, with authority to strike or correct a claim but not to add one. Its audit requires the "Details" section to cover every fact the lede reports, where it previously required that no fact appear in both.

  Separately, `select-lede-exemplars` accepts `--tier` as an alternative to `--type`, for a dispatch that resolved no work type.

## 0.12.0 — 2026-09-02

### 🎉 Features

- State the plain-speech rule as a reader test rather than a verb list (#1521)

  Restates the shared plain-speech rule in `_partials/plain-speech.md` as a reader test rather than a list of verb choices: A sentence passes when a reader who does not share the author's first language parses it on one pass. The test is structural rather than lexical, so a domain term stays, and the verb pairs remain as illustration.

  The rule now states its scope: practical documentation, code comments, and chat, with presentational text as the one carve-out. It also outranks the register of the surrounding documents. `lede-drafter` includes the rule rather than restating it.

- Replace the create-ticket Jira stub with a work-item creation path (#1518)

  Adds Jira work-item creation to the `create-ticket` skill. It creates the work item through whichever Jira client the machine offers, records the relationships confirmed during the run, and attaches a saved plan as a comment; with no client available it saves the ticket locally.

  Two new preferences keys move both per-run decisions into configuration: `integrations.jira.project_key` holds the key of the Jira project, and `integrations.jira.issue_types` maps work types to Jira issue-type names.

### 🐛 Bug fixes

- Report git's own diagnostic rather than an inferred cause (#1506)

  Fixes an issue where the helper scripts blamed a missing ref or an absent repository whenever git failed for any reason. They now report git's own message, and distinguish a repository that git cannot read from the condition that each script checks.

  Separately, `merge-bb-pr` stops issuing a redundant read after a Bitbucket merge, and the slug rule for artifact filenames is consolidated into `artifact-conventions.md`.

- Fix the sweep's four blind spots and widen the rule to oblique gaps (#1513)

  Fixes the reduced-object-relative writing rule, which placed a gap in a prepositional phrase outside its scope. The rule now covers that gap. Also fixes an issue where the `revise-object-relatives` sweep missed four classes of target.

- Extend the Jira checkbox rule to issue creation and every client (#1514)

  Fixes an issue where the `update-jira-ticket` skill's checklist rule did not reach issue creation, so acceptance criteria written as `- [ ]` went into Jira as literal `\[ \]` brackets.

  `acli` is now listed with the other clients, on the Markdown path and ranked below a connected `contentFormat` tool.

- Name what referenced a missing artifact (#1515)

  Fixes an issue where `sync` failed over a missing artifact without naming what referenced it: The error gave the slug and every location searched, and nothing more. Where the missing slug comes from a `codeassembly.yaml` declaration, the error now names the declaring tier, home or project, and the path of every chain file that declares it, so a committed declaration and its `.local` variant are distinguishable. Where it comes from a dependency, a collection member, or a body invocation token, the error names the referring artifact.

- Route acli to an ADF path rather than one that authors Markdown (#1516)

  Fixes an issue where `update-jira-ticket` routed `acli` to the Markdown path, whose first step was to author Markdown. `acli` parses a Markdown description as Jira wiki markup, so `## Problem` arrives as a nested numbered item and punctuation comes back backslash-escaped. `acli` now has an ADF path of its own, which requires the authored Markdown to be converted to ADF and passed through `--description-file`.

- Fix reporting of the prepositional-phrase gap in both directions (#1522)

  Fixes an issue where the `revise-object-relatives` sweep both over- and under-reported the prepositional-phrase gap. Additionally, two cases that should not have been reported are now removed from the sweep.

- Close five blind spots in the reduced-object-relative sweep (#1528)

  Fixes an issue where the `revise-object-relatives` sweep missed five shapes that the rule covers.

## 0.11.0 — 2026-09-01

### 🎉 Features

- Add a bar for whether a proposed test earns its place (#1431)

  Adds a bar to the `testing-conventions` skill for whether a proposed test earns its place. Every site that mandates a test criterion now points to the bar, not to the carve-outs alone, and `review-criteria` instructs an agent not to recommend any test that fails to clear the bar. "When in doubt, write the test" is retired.

- Consolidate the title-authoring rules into title-voice.md (#1435)

  Consolidates guidance on authoring a title into a new `title-voice.md` document. Every skill and subagent that composes a title routes to the new file.

  The file adds two new rules: Backticks should not be used in a title, and the 72-character bound measures the authored string. It also distinguishes among titles used for tickets, PR titles, and commit messages.

- Add a comment-preferences hook and extend two others to plan subagents (#1445)

  Adds `comment-preferences`, a guidance hook declared by the six subagents that write or judge source comments. The hook allows these subagents to receive guidance unavailable to them ambiently (through CLAUDE.md or AGENTS.md).

  Also extends `implementation-preferences` to the five subagents that produce or judge an implementation plan, and extends `ticketing-preferences` to `planner`.

- Give each subagent the shared doctrine its role requires (#1447)

  Inlines into each subagent the sections of `guidance/shared/AGENTS.md` its role's work requires, and composes that file from the same `_partials/` sources, so that interactive sessions and subagents receive the same common guidance.

  Separately, `Code descriptions` drops its triviality carve-out: A description is now required for every function, method, class, and component.

- Add a content-format manifest and refuse an unsupported format (#1472)

  Adds `codeassembly-content.yaml`, the manifest in which a content root declares its content-format contract. `sync`, `sync --global`, `install`, and `validate` refuse a root declaring a format the tool does not support, before any file is written.

  A root without a manifest is treated as content format 1, so a producer shipping content without one keeps working. Unknown keys pass through, so a later tool can read a key that an older one ignores. The built-in library declares `format: 1` as the exemplar that a producer copies.

- Record a five-level quality rating with each lede decision (#1474)

  Gives `capture-lede-decision` a five-level quality rating, `poor` through `exemplary`, for the lede that shipped. The skill asks the author to rate the lede rather than to call it accepted or revised, and derives the verdict from whether the agent's lede and the merged lede differ.

  Separately, `select-lede-exemplars` takes `--min-quality`, admitting only records at or above the named level and reading every record when none is named. Records captured before this change do not have a rating and are omitted whenever a level filter is used.

- 🚨 **Breaking:** Source-scope the subagent overlay and move tool names into the tool (#1479)

  The extra frontmatter written into a subagent definition now comes from the source that defines the subagent, in a file at `subagents/_data/{harness}.yaml`, rather than the built-in library's copy of that file.

  An author writes `{tool:Read}` in subagent and skill text where a tool name belongs, and `codeassembly` substitutes whatever the target harness calls that tool.

  The per-harness tool mappings formerly declared in the harness file (`subagents/_data/{harness}.yaml`) have been relocated to `codeassembly` itself.

  Migration: Delete the `_tools:` block from any harness file that contains one. If a content source defines subagents but has no harness file, subagents will deploy with their authored frontmatter alone; override this by adding a harness file that duplicates the `_defaults:` block from the library's own file.

- Let a declared source ship install's scripts and harness templates (#1482)

  Extends `codeassembly install` to read scripts and harness guidance templates from declared sources. A declared source can now hold `scripts/` and `guidance/_harnesses/` directories alongside the skills, subagents, rulebooks, and collections it already could; `install` reads them from every declared source in precedence order, falling back to the built-in library.

  `install` merges scripts by file name. When one root holds a script, it deploys that script; when two roots have a script with the same file name, the higher-precedence root's copy is deployed and a warning is shown. A harness's guidance template is treated as a unit: `install` takes the whole directory from the highest-precedence root that holds a template, reads `guidance/shared/AGENTS.md` from that same root, and warns when it skips a template held by another root.

  For a file read from a declared source, `install` writes a provenance marker giving the file's path within the source, the source's name, and the source directory, instead of the CodeAssembly URL it writes for a library file.

- Gate review findings on a named change and preview it in the menu (#1485)

  The review criteria now require that every finding be paired with a proposed change, which can be a single edit or a choice among alternatives. A problem for which the reviewer cannot propose a change can only be presented as an insight. The post-review menu now includes the proposed source edit for each open finding, so the reader sees in advance what "Implement directly" would do.

- Resolve install's harness targeting from the declaration (#1486)

  Adds declaration-based harness targeting to `codeassembly install`. It now takes its harness set from the `harnesses:` block of the user-global `codeassembly.yaml`, as `sync` does, and falls back to detecting installed harness homes when no file in that chain declares one. Declaring a harness whose home directory does not yet exist installs into it, creating the home.

  Dropping a harness from the declaration retracts it: The next `install` removes that harness's tracked files, unwires its session-lifecycle hook entries, and drops it from the manifest. An empty declared set retracts every harness. A user-modified file is kept without `--force`, and `--dry-run` previews the removals. Retraction follows the declaration alone, so `--harness <id>` narrows a single run without retracting the harnesses it leaves out.

  `install` also reports which harnesses it targets and what decided them.

- Forbid the reduced object relative in agent-written prose (#1493)

  Refines the `williamthorsen-writing-preferences` rulebook to help avoid awkward sentence structures. First, the rulebook now bans use of the reduced object relative, a construction excessively used by agents today. Second, the agentive `by`-phrase is now exempt from the plain-speech rule against the passive voice.

- Add a skill that sweeps a repository for the reduced object relative (#1495)

  Adds a `revise-object-relatives` skill that sweeps a repository's prose to reduce overuse of the object relative construction. The skill reads Markdown body text, comments in TypeScript, JavaScript, and shell, and multi-word string literals, but not deployed, saved artifacts, or machine-generated files.

  `revise-object-relatives` and `revise-comments` now state the target-file-set rule once, in a shared partial, so that `revise-comments` uses the same exclusions.

- Merge Bitbucket pull requests and re-read the PR after the merge gate (#1499)

  Adds Bitbucket merging to `merge-pr` and fixes Bitbucket reviews in `review-pr`, so a Bitbucket pull request is now reviewed and merged through the skills.

  Separately, fixes an issue where an edit made to a pull request while `merge-pr` waited for approval was discarded, and the merge published the superseded title and body.

- Add a rulebook for the live deployment-worktree convention (#1500)

  Adds `live-worktree-conventions`, a rulebook stating that a repository keeping a worktree on a `live` branch deploys from that worktree rather than from the main one, that a merged change reaches the machine only once the developer advances `live` to it, and that authoring belongs in a branch worktree, never through `.live`. Delivery is ambient, so the rulebook reaches an agent at launch.

  The rulebook is standalone rather than a collection member, so each repository carrying a `live` worktree declares it directly.

### 🪦 Removed

- 🚨 **Breaking:** Retire the ~/.agents/AGENTS.md deployment and repoint its consumers (#1442)

  Modifies `codeassembly install` so that it no longer deploys `~/.agents/AGENTS.md`. An existing copy will be removed if it contains no custom content. The file was a verbatim copy of text every harness already loads from its own guidance file.

  Adds a `{harness_guidance_file}` token so a skill, subagent, or rulebook body can name whichever guidance file the target harness loads. `update-project-guidance` reads global guidance through it, and the subagents that pointed at the retired path now name the repository's own `AGENTS.md` alone.

### 🐛 Bug fixes

- Replace the artifact-write carve-out with an in-file seal marker (#1397)

  Removes the artifacts doctrine's standing permission to update a saved artifact, and deletes the two writes it existed to authorize: `create-pr`'s `pr:` backfill into the change summary, and `plan-orchestrable-steps`'s frontmatter prepend onto the planner's plan snapshot.

  Puts the rule in the artifact instead of in standing guidance. Every saved artifact now opens with a one-line seal marker declaring it a point-in-time record, not to be edited to match anything downstream and not to have its divergence from current state reported.

- Seal a ticket's authoring-time sections from hindsight revision (#1416)

  Seals a ticket's `## Problem`, `## Context`, and `## Proposed solution` against revision in hindsight. `align-ticket-with-implementation` described `## Proposed solution` as recording the approach the branch took, which read as licence to rewrite a proposal authored before the work so that it matched what shipped. The skill now cuts its behavior by whether a prior ticket exists: Where one does, it reproduces those three sections verbatim and revises `## Acceptance criteria` alone, the one part an implementation can falsify.

  The post-review menus lose the narrative-rewrite path with it. `_partials/next-steps-after-review.md` drops its `Rewrite: {## Section}` preview notation, and its source-divergence sub-block now edits the PR description alone, leaving every ticket edit to the Deviations sub-block. A divergence between a proposal and what was built belongs in the pull-request description instead.

  Separately, the shared artifacts guidance states the sealing rule in its own right, ahead of the acceptance-criteria allowance that had carried it, and bounds it to the point work is handed to implementation. Design comes before that point, so `design-and-plan` may still rewrite a raw ticket in full.

- Make the remote issue a write target of ticket alignment (#1420)
- Add an upstream-first cross-repo default and reserve sequencing calls for the developer (#1429)

  Adds a `## Cross-repo sequencing` section to `williamthorsen-workflow-preferences` setting upstream-first as the default order where work would be better done in a dependency: land the upstream change, publish it, upgrade here, then change downstream. A downstream workaround ahead of the upstream change is ruled out, and a condition that would displace the default is named as something to raise rather than resolve.

  Separately, the "settle whose call it is" gate in `williamthorsen-collaboration-preferences` and in the `option-format` partial reserves sequencing and scheduling for the developer without exception, and the rulebook's Persona section bounds advocacy to a single statement of the case.

- Replace the sequencing carve-out with a test on what the order changes (#1439)

  Revises the guidance on ownership of sequencing and sizing decisions to clarify that decisions on sequencing and sizing to produce optimal code are the agent's responsibility, whereas decisions that change only timing are the developer's.

- Warn rather than fail when a declared source directory is missing (#1440)

  Fixes an issue where a `sync` run failed if a declared source's directory did not exist. `sync` now continues without the missing source and reports a warning. A similar warning is issued if a package declares a content directory but that directory is missing.

  `sync` still fails, before any file is written, if a file sits at the declared path or above it, or if the directory is unreadable.

- Deliver writing guidance to lede-drafter and guard its reach (#1490)

  Fixes an issue where the `williamthorsen-writing-preferences` rulebook did not reach `lede-drafter`, the subagent that drafts the "What" section of a change summary and pull request. The subagent definition now declares the guidance hook that delivers the rulebook.

- Number the lede rating menu from poor to exemplary (#1492)

  Fixes an issue where the rating menu in `capture-lede-decision` numbered the quality levels highest-first, so an author reading `1` as the worst rating on a five-point scale recorded the inverse of what they intended. The menu now runs ascending, from `1` for `poor` to `5` for `exemplary`.

- Retract a harness dropped from the harnesses declaration on sync (#1494)

  Fixes an issue where a harness dropped from the `harnesses:` declaration kept every skill, subagent, and guidance region deployed to it by an earlier `sync`. No command removed what was left there, so a developer still using that harness kept loading guidance that the declaration had withdrawn.

  `sync` and `sync --global` now retract from a dropped harness: its skills, subagents, per-source support, ambient region, and `prompts.yml` region. Every removal is gated on a sync provenance marker or a well-formed sync-owned region, so a hand-authored file survives. Narrowing a run with `--harness` retracts nothing, since it names the run's target rather than declaring the other harnesses unwanted.

- Prefer the remote issue over a ticket snapshot copied from it (#1502)

  Fixes an issue where `review-branch` chose the local ticket snapshot over the remote issue that it copied. The two candidates were ranked by recency, and a snapshot is saved after the remote write that it copies, so its filename timestamp was always the later one.

  A ticket snapshot whose body is a copy of the ticket of record now says so in a `copies_remote` frontmatter field, and `review-branch` reads that field ahead of the recency comparison and takes the remote. `align-ticket-with-implementation`, `create-ticket`, and `design-and-plan` each set the field from what they already know at save time. A snapshot carrying no such claim, including one saved by `--write-target=local` and one whose remote write failed, is still chosen by recency.

- Hold out files marked @generated or Generated by/Do not edit (#1503)

  Fixes an issue where the `revise-object-relatives` sweep reported candidates from generated files because not all skip markers were recognized. `@generated` and a `Generated by … Do not edit` comment have been added to the recognized skip markers. A marker counts only if it opens a comment line.

### ♻️ Refactoring

- Repunctuate the skill reference data (#1389)

  Repunctuates every em-dash under `skills/_data/`, containing the guidance documents referenced by CodeAssembly skills.

- Repunctuate the subagent and orchestrate prose (#1392)

  Repunctuates every em-dash in `subagents/` and `skills/orchestrate/`, the subagent library and the engine that dispatches it.

- Plainify the skill bodies from design-and-plan through kb-update-events (#1398)

  Rewrites the skill bodies from `design-and-plan` through `kb-update-events` in the plain-speech register. `design-and-plan` and `implement-plan` now read in a single register with the partials they inline. The remaining skill bodies follow in later changes.

  Separately, fixes `kb-edit`'s stale pointer, which sent vault-hygiene work to `kb-curate` "once it ships" after `kb-curate` had shipped.

- Repunctuate the skill bodies from align-ticket-with-implementation through create-ticket (#1399)

  Repunctuates every em-dash in the skill directories sorting from `align-ticket-with-implementation` through `create-ticket`, except in `brainstorming/SKILL.md`, which the extracted-verbatim marker holds out of a corpus prose sweep.

- Repunctuate the skill bodies from migrate-feedback-memories through revise-comments (#1400)

  Repunctuates every em-dash in the skill directories sorting from `migrate-feedback-memories` through `revise-comments`.

- Repunctuate the skill bodies from save-artifact through wrap-up (#1401)

  Repunctuates every em-dash in the skill directories sorting from `save-artifact` through `wrap-up`, except the `&mdash;` row of `update-jira-ticket`'s character-reference table.

- Repunctuate the skill bodies from design-and-plan through merge-pr (#1403)

  Repunctuates every em-dash in the skill directories sorting from `design-and-plan` through `merge-pr`.

- Replace hand-rolled error handling and process-exit mocking with toolbelt helpers (#1408)

  Replaces hand-rolled error handling across `agents`, `factory`, and `fleet` with `describeError` and `isError` from `@williamthorsen/toolbelt.errors`. Sites that fell back to a domain literal now report what was actually thrown, and `useRunStatus` exposes its `error` as a message string, matching its sibling hook.

  Separately, the `generate-label-map` tests drop their hand-rolled `process.exit` and console mocks for `throwOnProcessExit` and `silenceConsole` from `@williamthorsen/toolbelt.vitest`.

- Point the rovo harness home at ~/.rovo (#1424)

  Migrates the `codeassembly install` and `codeassembly sync` commands to use Rovo's new standard directory. Skills, subagents, scripts, and guidance for the Rovo harness are now deployed to `~/.rovo` instead of `~/.rovodev`.

### 🧪 Tests

- Guard the corpus against em-dashes and repunctuate the script and test prose (#1404)

  Adds a build guard that fails when an em-dash (U+2014) or a non-breaking space (U+00A0) reaches an authored file under `packages/agents/content/`, and repunctuates the em-dash sites that remained in the `scripts/` and `__tests__/` comments. `content-rendering.unit.test.ts` becomes `banned-codepoints.unit.test.ts`, and its non-breaking-space scan, which read Markdown alone, joins the new ban behind one listing of the corpus.

- Consolidate console silencing on toolbelt.vitest's silenceConsole (#1413)

  Consolidates console silencing across the test suites on `silenceConsole` from `@williamthorsen/toolbelt.vitest/candidate`, replacing a local copy of that function and hand-rolled `vi.spyOn(console, …)` pairs. The conversion also closes a spy leak in agents' `captureList`, where a throw from the command under test left `console.info` and `console.warn` mocked for the rest of the file.

### ⚙️ Tooling

- Track the skill-helper bundles behind a drift check (#1471)

  Commits the 14 skill-helper `.mjs` bundles under `packages/agents/content/`, so a plain checkout includes runnable helpers without the need to install or build. An entry in `.gitattributes` keeps their contents out of diffs, both locally and in review.

  Also adds a `--check` mode to `bundle-skill-helpers.ts`. When this option is passed, the script reports any bundle that no longer matches its source or isn't the target of any source. The check runs in a root `check:strict:post` hook.

### 📦 Dependencies

- Upgrade all dependencies and adopt nmr's Vitest factory defaults (#1427)

  Upgrades eight dependencies, most notably `@williamthorsen/nmr` to 0.34.0. That upgrade moves source resolution and git isolation into nmr's Vitest factory, so the repo's hand-rolled `.config/vitest/` layer is deleted, and a package carries a Vitest config only where it configures something of its own.

  Separately, `@types/node` is declared in every workspace package and named in the root `tsconfig.json`'s `types`, which TypeScript 6 requires for a package that imports a `node:` builtin.

- Declare the configuration files' dependencies and restore the lint rules that enforce them (#1428)

  Declares `eslint`, `@williamthorsen/nmr`, and `vite` in every package whose configuration files import them, and pins each once in the workspace catalog. Restores two `eslint-plugin-n` import rules the root configuration had switched off, so that a configuration file importing a package not declared in its own manifest now fails the lint gate.

- Consolidate shared dependency pins into the catalog and guard the rule (#1432)

  Moves every dependency pinned by two or more manifests into `pnpm-workspace.yaml`'s `catalog:` block. A test enforces the use of the catalog whenever a dependency has more than one consumer or is already listed in the catalog.

- Upgrade eslint-config-typescript to 12.0.1 (#1454)

  Upgrades `@williamthorsen/eslint-config-typescript` to v12, which adds the `no-unpublished-barrel` and `no-floating-disposable` rules to the preset extended by this repo. Fixes the lint violations surfaced by the new rules.

### 🤖 Agentic support

- Add the lede-drafter subagent and dispatch it from summarize-change (#1480)

  Adds a `lede-drafter` subagent that composes the lede of a change summary in an isolated context, and rewires `summarize-change` to dispatch that subagent instead of composing the lede in session. The drafter is directed to gather every fact first-hand and to take no prose from its caller.

  The calling agent now has authority only to delete or relocate information from the lede in `summarize-change`'s pre-save audit. Any other defect in the draft is redispatched to the subagent.

  Separately, the content specification now allows the use of a denylist, as an alternative to the existing allowlist, to control which tools are available to a subagent.

## 0.10.0 — 2026-08-20

### 🎉 Features

- Rule out re-pinning wording after a wording-only change (#1317)

  Adds a rule to the `testing-conventions` skill to help avoid churn resulting from minor wording changes. When a test breaks due to a wording change, agents are instructed to test only the wording that matters, and not to insist on an exact match.

- Add an umbrella criterion convention to ticket guidance (#1319)

  Adds a convention to `ticket-criteria-conventions.md` requiring an umbrella ticket to state explicitly that "Every child is closed" must be one of the acceptance criteria. The conventions are included into `create-ticket`, `design-and-plan`, and `align-ticket-with-implementation`.

- Let a rulebook inline partials and be reachable from a skill or subagent (#1329)

  Gives a rulebook the standing a skill already had in the `agents` content pipeline:

  - A rulebook inlines `_partials/` content through the same include directives a skill or subagent uses, resolved against its own source's root. A token inside an inlined partial becomes a dependency edge for the rulebook that inlines it.
  - A `{rulebook:<slug>}` token renders in a skill or subagent body, resolving to the target's deployed skill name, and pulls that target into the deploy closure with no `dependencies:` entry declaring it.
  - A subagent declares `rulebooks:` beside `skills:`. `sync` merges each target's deploy name into the deployed `skills:` frontmatter and drops the source key, so a spent instruction does not reach generated output where it would read as a live one.

- 🚨 **Breaking:** Replace the commit skill with a conventions rulebook and create-commit (#1337)

  Adds a `create-commit` skill carrying the procedure for making a commit: what one commit holds, what to stage, how the title renders through `describe-change.sh`, and how the body is composed. The conventions the message is composed to now ship as the `commit-conventions` rulebook, which deploys as the `consult-commit-conventions` skill.

  Migration: The `commit` skill no longer resolves. A declaration naming it names `create-commit` for the procedure, `commit-conventions` for the conventions, or both.

- Replace the Jira ask-the-user rule with an acli-first fetch cascade (#1344)

  Replaces `ticket-source-resolution.md`'s rule that Jira has no automated fetch with a three-tier cascade: Atlassian's `acli`, then a connected Jira read tool identified by its parameter shape, then asking for pasted content. `acli` leads because its invocation is identical on every machine and it is reachable from a subagent's `Bash` tool, which is not true for any MCP tool.

  Separately, `design-and-plan` now routes a consented Jira remote-issue update to `update-jira-ticket` rather than reporting that automated update is unsupported.

- Restructure the lede doctrine and reframe the voice checklist (#1345)

  Restructures `lede-voice.md` around a stated two-axis principle: A lede's altitude is constant at the accomplishment level, and its focus is keyed to the work type's tier. A lede's length is now limited to three sentences.

  The `voice-checklist.md` partial now instructs the agent to take the reader's perspective and stick to the budget. The instruction to mention highlights is replaced by a deletion test to help the agent cut lengthy lists.

- Add a plain-speech rule for practical documentation (#1353)

  Adds a plain-speech rule to the agent guidance library, requiring the plain word and a named actor in practical documentation such as tickets, plans, PR descriptions, commit messages, and comments, and reserving creative prose for persuasive documentation. The rule is stated once in `_partials/plain-speech.md` and reaches interactive sessions through `guidance/shared/AGENTS.md` and every subagent through an inlined copy. Narrows `lede-voice.md`'s craft licence to concreteness, so it no longer licenses a figurative verb.

- Amend the em-dash rule and repunctuate the doctrine, partials, and collections (#1388)

  Amends the em-dash rule in `williamthorsen-writing-preferences.md` to settle the one case it left open: A dash separating an identifier from its label is a delimiter rather than punctuation, and takes a colon.

  Applies that convention across the whole content library, and repunctuates the guidance rulebooks, the collection manifests, and the shared prose the skills inline.

### 🐛 Bug fixes

- Gate the review divergence callout on criteria, not timestamps (#1305)

  Revises the guidance in `review-branch` to correct the issue that agents treated any difference in timestamps between remote and local versions of a ticket as worthy of a warning. The new guidance surfaces a divergence only when the local snapshot guided the review, and only when their acceptance criteria differ enough to change a verdict.

- Move the writing rules into their rulebook and align the corpus (#1326)

  Moves sentence-case and colon-capitalization rules out of `guidance/shared/AGENTS.md` into `williamthorsen-writing-preferences.md` and routes them to the 12 prose-composing subagents through a new `writing-preferences` guidance hook. Separately, the content corpus has been swept to align with the rules.

  A `HookGuard` row and a new `writing-preferences-reach.unit.test.ts` pin the hook's reach set, the rulebook's `ambient` delivery, and the single-statement rule.

- Add a diff-audit step between making a change and reporting it (#1333)

  Fixes a gap in agent guidance by instructing agents to check the consequences of their changes before declaring them done. This addresses the problem that findings fixed by an agent in response to a review frequently triggered new findings. The new guidance reaches the `implement-plan`, `respond-to-review`, and `revise-comments` skills and both modes of the `orchestrated-coder` subagent.

- Stop warning of double delivery when only subagents declare the hook (#1338)

  Fixes an issue where `codeassembly sync` could falsely warn that a rulebook would reach an agent twice. The warning fired whenever a rulebook bound to a guidance hook also delivered `ambient`. It now fires only where a deployed skill declares that hook, and names the skills responsible.

  Separately, `sync` now reports when a binding is mapped to a hook not declared by any deployed skill or subagent.

- Amend the plain-speech rule and plainify the partials, rulebooks, and collections (#1362)

  Restates the plain-speech rule to prefer the clearest verb; the language requiring a "named actor" has been discarded. Rewrites the partials, rulebooks, and collection bodies under `packages/agents/content/` to align with the rule. The skills and subagents follow in later changes.

- Gate option menus on whose call it is and recalibrate the marker (#1377)

  Revises the option-menu guidance to reserve menus for decisions that are genuinely the developer's: those turning on a preference, priority, or budget that only they hold. A call the evidence already settles is stated as a decision with its reason, and an ask that authorizes a consequential or hard-to-reverse action stays the developer's regardless of confidence. Recommendation strength now tracks the confidence actually held rather than a fixed default, and pros and cons are listed only where real, never invented to make a settled call look like an open choice.

### 🏗️ Internal features

- Add select-lede-exemplars, which selects author-approved ledes by work type (#1349)

  Adds `select-lede-exemplars`, a bundled helper in the harness scripts tree that reads author-approved ledes of a requested work type out of the `codeassembly` knowledge store and emits them as JSON, newest first. A type too scarce to fill the request widens to its tier-mates and then to any type, and the result names which widening it took.

  Separately, the lede-decision body headings and the `work-types.json` reader move into shared modules, so `capture-lede-decision`, which writes a decision record, and the new helper, which reads one, share a single definition of each.

- Add authoring doctrine on how broad a guidance change goes (#1378)

  Adds an `Adding guidance` section to the `codeassembly-content-specification` rulebook: A guidance fix should touch the fewest surfaces that plausibly account for the behavior, and extend further only after the minimal change has been seen to fail.

### ♻️ Refactoring

- Split the multi-concern test-helper modules and move each to its importers' tier (#1315)

  Reorganizes the test helpers across `agents`, `factory`, `kb`, and `mcp` into `test-utils/` directories, one concern per file named for its subject and placed at the nearest common ancestor of the tests importing it.

  Separately, the unused `normalizeFindings` function is deleted.

- Plainify the skill reference data (#1365)

  Rewrites the shared reference files under `skills/_data/` to follow the plain-speech rule.

  Separately, `title-templates.md` pointed at `commit/SKILL.md` for the commit-side scope rules. That skill no longer exists, so the pointer now names `consult-commit-conventions`, which states them.

- Plainify the skill partials (#1366)

  Rewrites the skill partials under `packages/agents/content/skills/_partials/` in the plain-speech register. `option-format.md` and `action-items.md` now read in a single register with the `_data` documents that wrap them.

- Plainify the skill bodies from add-test-ids through create-ticket (#1368)

  Rewrites the skill bodies from `add-test-ids` through `create-ticket` in the plain-speech register. `collaborate`, `create-commit`, and `create-ticket` now read in a single register with the partials they inline. The remaining skill bodies follow in later changes.

- Plainify the skill bodies from merge-bb-pr through refine-plan (#1370)

  Rewrites the skill bodies from `merge-bb-pr` through `refine-plan` in the plain-speech register, `orchestrate/SKILL.md` and its `review-cycle` module among them.

- Plainify the skill bodies from respond-to-review through wrap-up (#1373)

  Rewrites the skill bodies from `respond-to-review` through `wrap-up` in the plain-speech register.

- Plainify the subagent and script prose (#1374)

  Rewrites the subagent prompts and the helper scripts' comments in the plain-speech register.

- Plainify the TypeScript prose and mark the extracted content (#1376)

  Rewrites the comments, doc descriptions, assertion messages, and test titles in `packages/agents/content`'s TypeScript in the plain-speech register.

  Separately, marks the eleven files copied from the superpowers plugin as extracted content.

### 🧪 Tests

- Enforce the barrels rule and anchor the invalid-fixture globs (#1320)

  Adds a guard to enforce the rule against barrel files: An `index.ts` that exists only to re-export its neighbors is permitted at a package's published entry points, and now also at a lint-enforced vendor boundary, but nowhere else.

  Separately, narrows the lint and format exemption for deliberately-broken test fixtures to the ones that need it, and renames files so that only malformed fixtures match the pattern.

### ⚙️ Tooling

- Activate import/extensions so a .js specifier naming a .ts file fails lint (#1311)

  Adds `eslint-import-resolver-typescript` and wires it into the repo-root ESLint config, so `import/extensions` now reports a relative `.js` specifier that names a `.ts` file, dynamic `import()` included. `packages/factory` is currently exempt.

  Separately, every package's `eslint.config.ts` now extends the repo-root config instead of importing `@williamthorsen/eslint-config-typescript` directly. That inheritance is what carries the resolver into a per-workspace lint run, and a guard fails when a package config bypasses the root.

### 🤖 Agentic support

- Bound the lede by relevance instead of length (#1379)

  Replaces the lede doctrine's altitude test in `lede-voice.md` and `voice-checklist.md`: A clause earns its place in the lede by changing the reader's next move.

  Removes the three-sentence budget with no length rule in its place, deletes `Comprehension is the floor`, and cuts the invitation to craft from `Emphasize the highlights`, which now states that reference documentation and migration detail are what the reader finds after clicking through.

## 0.9.0 — 2026-08-13

### 🎉 Features

- Link new tickets to their blockers and parents (#1249)

  The `create-ticket` skill now instructs agents to propose a blocked-by, blocking, or parent relationship when the reason for creating the ticket implies one, confirm it with the user, and to record it on the tracker itself rather than as prose in the ticket body. The `--blocked-by`, `--blocking`, and `--parent` flags set the relationship directly.

- Guard home-domain writes and record their provenance (#1254)

  Developers who run `codeassembly` from more than one checkout can now designate one installation as canonical to avoid having different installations write different, possibly incompatible, versions of CodeAssembly content. Secondary installations are prevented from performing `install` and `sync --global` operations unless an explicit override is passed. `codeassembly status` now reports which installation last updated the guidance.

- Let a rulebook declare that a guidance hook is how it is reached (#1259)

  Rulebooks can now name `hook` in their `delivery`, declaring that a guidance-hook binding is the route they take into an agent's context. `sync` now warns when a binding and a rulebook disagree: a bound rulebook that never claims the route, and one that is also delivered ambiently, so its text reaches the session twice. Neither fails the run.

  An empty `delivery` list is now rejected. It previously parsed and named no route at all, so the rulebook deployed nowhere with nothing to say so; a rulebook carrying one must name at least one of `ambient`, `hook`, and `skill` before it will sync.

- Add a personal tooling-preferences rulebook (#1257)

  Adds a personal tooling-preferences rulebook that instructs agents to prefer `rg` and `fd` (over `grep` and `find`) when searching from the shell. Also records a personal preference instruction not to report post-merge worktree state or offer to perform branch cleanup. Guidance about `pnpm` and `tsc` commands has been removed.

- Add a ticketing-preferences hook to the skills that split and create tickets (#1268)

  Creates a hook for ticketing preferences that is included into the guidance for planning, creating tickets, and updating tickets after review. Also adds a personal ticketing-preferences rulebook.

- Replace the lede doctrine with corpus-derived guidance and retire the changelog-writer (#1286)

  Replaces the lede doctrine in `lede-voice.md` with corpus-derived guidance: The change is the subject of a lede, mechanism is substance rather than detail to route away, and 11 per-type sections, most anchored by an author-approved exemplar, take the place of four general rules.

  The `changelog-writer` subagent is removed. `summarize-change` now composes the `## What` section inline from the diff, and `voice-checklist`, `commit`, and `merge-pr` reach the doctrine by reference.

- Add a refresh path that edits an existing AGENTS.md instead of redrafting it (#1287)

  Refines the `update-project-guidance` skill so that modification of an existing `AGENTS.md` is performed differently from generation of a new one. If an existing file already contains substantive guidance, the skill instructs an agent to edit it in place, making only the revisions needed to align its content with the codebase.

  Separately, the published `guidance` checklist now also checks that the repository-root `AGENTS.md` file is harness-neutral and contains no CodeAssembly-managed rulebook regions.

- Specify artifact mutability and its sanctioned exceptions (#1297)

  Adds a mutability rule for saved artifacts to the shared `AGENTS.md` and to `artifact-conventions.md`. A saved artifact is specified as a point-in-time record, not a document to be rewritten to match a later human edit or a rebase.

  Separately, `merge` gains a definition in the ticket-level artifact-type lists, a type `merge-gh-pr` writes and `capture-lede-decision` reads.

- State mutability and name the lede reader at the artifact type lists (#1303)

  Revises `artifact-conventions.md` to make it clear that a saved artifact is a point-in-time record, not a living document. The change is intended to prevent agents from updating artifacts whenever downstream facts change.

  Separately, `save-artifact` drops its own three artifact-type lists, leaving `artifact-conventions.md` as the single list, correcting drift between the two and preventing its recurrence.

### 🐛 Bug fixes

- Keep a skill's own sections out of injected guidance (#1266)

  Fixes an issue where three deployed skills presented their own sections as subsections of the shared guidance inlined into them rather than at the skill's own level. Skill and rulebook authors are now instructed where shared guidance may be inserted relative to the section that follows it, and content that breaks the rule is now flagged.

- Rewrite links, tokens, and template variables in a Markdown file support entry (#1273)

  Fixes an issue where a Markdown file placed directly in a package's skills directory, rather than in a subdirectory, was installed with its relative links pointing nowhere and its placeholder tokens left as literal text. Such a file now fails when it carries an unsupported rulebook reference.

- Extend the no-hard-wrapping instruction to every GitHub composer (#1275)

  Fixes a gap in the guidance against breaking a paragraph across lines: Agents are now instructed to follow it wherever they compose a GitHub issue or pull-request body, not only in a commit message. For a file kept in a repository, the guidance now defers to that project's own formatter.

- Present and classify discretionary findings as actionable (#1295)

  Fixes the post-review next-steps menu, which `review-branch` and `review-pr` withheld if the only findings were recommendations or suggestions. The menu is now triggered by every actionable finding.

  Separately, orchestration stops reading discretionary findings as an absence of findings. A suggestion-only review now has a criticality of `low` rather than `none`. The approval threshold now defaults to `medium`, and no effort preset sets it lower.

- Require plain bullets for checklists on both update-jira-ticket paths (#1302)

  Refines the guidance in `update-jira-ticket` to work around Jira's poor handling of checklist items. Agents are instructed to replace checklist items with plain bullets when submitting Markdown and with plain `<li>` elements when submitting HTML.

### ♻️ Refactoring

- Fix lint and retire rule deferrals (#1265)

  Fixes deferred lint violations in the `lifecycle`, `run-core`, and `foreman` packages and removes the cap on the severity of associated rules when a strict-lint check is run.

- Hoist unreadable for-of expressions and promote the lint rule to an error (#1276)

  Fixes lint in the `agents` package: Every `for…of` header now names what it iterates rather than burying the expression inline.

- Retire the deferred-lint mechanism and adopt toolbelt.errors in agents (#1279)

  Fixes all outstanding lint issues and removes the cap that downgraded the severity of associated rules during strict-lint runs. Error reporting in the `agents` package is improved to include the underlying cause. Directory and file names with special dollar-sign sequences are now handled safely during deployment.

- Consolidate error-message extraction on toolbelt.errors' describeError (#1284)

  Consolidates error-message extraction across the workspace on `@williamthorsen/toolbelt.errors`, replacing the local copies each package had defined under its own name. The repository's exact-version dependency rule now accepts shared pins (via `catalog:`) as an alternative and enforces sharing over duplication. The packages that stated no Node requirement now declare the workspace's Node 24 minimum.

### ⚙️ Tooling

- Remove shelled nmr calls from package manifests (#1291)

  `nmr build` no longer reaches nmr through a shell, so a failing package build reports the step that failed instead of the whole nested subtree, and interrupting a run stops what would have followed. Five packages had a `build` override doing that: `kb`, `lifecycle`, `mcp`, and `run-core` restated a default nmr already supplies and now resolve `build` to its built-in `['compile']`, and `codeassembly`'s two post-compile steps move into its `build:post` hook. The warning nmr printed for each, five on every build, goes with them.

  A root test keeps the pattern out: It fails when any manifest in the repo, the monorepo root's included, declares a script reaching `nmr`. It catches the forms nmr's own warning misses, `npx nmr` and `pnpm --recursive exec nmr` among them, and exempts the npm lifecycle names along with root's `bootstrap`.

- Upgrade eslint-config-typescript to 10 and complete manifest metadata (#1301)

  Upgrades `@williamthorsen/eslint-config-typescript` to v10 and adds missing `package.json` values required by rules activated in the upgrade.

  `codeassembly`'s empty `exports` had been the declaration that the package has no library surface. This has been changed to `{"./package.json": "./package.json"}`, which complies with the new rules without exposing an importable module.

## 0.8.0 — 2026-08-09

### 🎉 Features

- Fill guidance hooks from codeassembly.yaml bindings at sync time (#1243)

  Guidance hooks are now enabled. A user or project maps rulebooks to a hook in `codeassembly.yaml`, and that guidance is placed inside the skill or subagent definition where the hook sits.

- Carry implementation preferences into code-writing and reviewing agents (#1245)

  Coding and reviewing skills, along with the instructions of subagents who perform coding and reviewing, now include any custom implementation guidance defined by the user or project. Custom guidance is provided by assigning a rulebook to the `implementation-preferences` hook in a `codeassembly.yaml` file.

### 🐛 Bug fixes

- Recognize every deployed file, in every session (#1241)

  Fixes the issue that files deployed by CodeAssembly could be mistaken as editable. Agents are now instructed how to recognize CodeAssembly-deployed files, how to locate the source files, and how to redeploy after source files are updated.

## 0.7.0 — 2026-08-08

### 🎉 Features

- Add capture-feedback to the recommended collection (#1228)

  Adds the `capture-feedback` skill to the `recommended` collection and refines the guidance instructing agents how and where to save feedback as knowledge-base events.

  Separately, tests for that skill and its dependencies are no longer deployed alongside them or shipped in the published package.

- Label the regions sync writes as generated (#1235)

  Guidance files installed by codeassembly, along with the Rovo Dev prompt index, now carry a note that marks the managed block as generated, names where its content comes from, and warns that anything written inside the block is replaced on the next sync.

### 🐛 Bug fixes

- Remove sync's advice to pin a detected harness set (#1229)

  Fixes an issue where `sync` recommended declaring a harness set in projects that have none, even though a harness-neutral project has no harness requirement to declare.

- Bind lede-decision capture to the corpus it serves (#1240)

  Fixes an issue where lede decisions could be saved into the wrong store. Decisions are now saved by default into the `codeassembly` store, and a call to save them to `--store @default` (which could point to any arbitrary store) is refused. If the targeted store is unreachable, the author is told before being asked to decide.

### ♻️ Refactoring

- Source nmr's guidance from the installed package alone (#1230)

  `nmr`'s usage guidance now reaches agent sessions from a single source bundled with the currently installed package. A second copy (installed through the previous distribution mechanism) has been removed. In a fresh clone, the guidance is available once `pnpm run bootstrap` runs.

- Hold project guidance to a cheatsheet (#1233)

  Removes most content from AGENTS.md into its relevant project-level README files, avoiding the injection of unnecessary detail into an agent's context on launch. The `update-project-guidance` skill now instructs agents to perform a similar streamlining and separation when updating guidance in other repos. A mechanical test checks whether the file fits within a 200-line budget.

- Report the same conditions from sync's preview and its real run (#1234)

  `sync` and a `sync --dry-run` now report the same conditions in the same words. A dry run no longer reports a skipped ambient delivery that names no problem. A real `sync` now reports the legacy guidance blocks retired by the run. Both modes warn when a guidance file to be written by the run is not git-ignored.

## 0.6.0 — 2026-08-07

### 🎉 Features

- Gate the boolean prefix on a test and add the tail rule it rests on (#1195)

  Refines guidance in the `naming-conventions` guide on how to name variables, with the aim of improving code clarity, readability, and consistency. Booleans are the main focus.

- 🚨 **Breaking:** Rename the harness id to rovo and qualify the frontmatter key (#1199)

  Renames the internal ID for the Rovo Dev harness from `rovodev` to `rovo`. `--harness rovo` replaces `--harness rovodev` in every command.

  Separately, renames the `harnesses` frontmatter key (which narrows a skill to particular harnesses) to `supported-harnesses:` to avoid confusion.

- Report the retired `harnesses:` frontmatter key from `validate` (#1204)

  `codeassembly validate` now reports every skill whose frontmatter still declares the retired `harnesses:` key instead of `supported-harnesses:`, and exits non-zero.

  This is a safeguard for the recent retirement of the old key. Use of the old key in a skill's declaration would have silently deployed to every harness.

- Make a vetted subset of the library declarable (#1207)

  Vetted guidance artifacts (skills, subagents, and rulebooks) are now organized into two nascent collections: `recommended` (generally applicable) and `williamthorsen` (the maintainer's personal rulebooks). The `triage` collection contains all unvetted guidance. The `all` set continues to deploy all guidance.

- Add the .kb/taxonomy.yaml format with drift reporting and back-fill (#1210)

  Introduces `.kb/taxonomy.yaml`, in which a knowledge base declares the structure of its assertions. `kb check` now reports three kinds of drift between that declaration and the folders on disk: a folder that holds notes nothing declares, a declared area that holds no notes, and a declared area whose parent is undeclared. A knowledge base that already holds notes can adopt a declaration in one pass with the new `kb taxonomy init`, and `--merge` adds only what an existing declaration omits.

- Allow an artifact to belong to more than one collection (#1219)

  A library artifact can now belong to more than one collection: The vetted collections may overlap, and a collection outside the disposition scheme is now a plain bundle whose membership makes no claim about its members. Exclusivity remains only for the two dispositions that assert an absence: A standalone artifact belongs to no collection, and a triage artifact holds no vetted membership.

- Declare which harnesses sync targets (#1221)

  Guidance artifacts declared by a project (skills, subagents, rulebooks, and their dependencies) are now automatically deployed into every installed harness, and no longer depend on detection of a previous deployment when identifying which harnesses to target. Target harnesses can be declared for the user, for the project, or for a single copy of it, with command-line options available as overrides. The deployment report names the harnesses it targeted and how they were decided.

- Guide kb-add note placement with the store's declared taxonomy (#1223)

  Improves classification of captured knowledge-base notes by aligning with the domains declared by the KB's taxonomy rather than looking to the directory structure. If a note is filed in a folder not covered by a domain, that folder is now added to the base's taxonomy. A domain added without confirmation is recorded as awaiting review.

### 🪦 Removed

- 🚨 **Breaking:** Retire the bundled Bitbucket inline-comment script (#1198)

  Removes the `bb-pr-inline-comment` skill. Review guidance now directs agents to post inline pull-request comments through a Bitbucket MCP server or the Bitbucket REST API instead. Guidance for detecting the workspace and repository from a Bitbucket remote now covers the URL form that a Bitbucket clone sets.

- 🚨 **Breaking:** Dissolve `common-mistakes` into its consumers' guidance (#1217)

  Retires the `common-mistakes` skill; declarations that name it must drop the entry. Declaring a collection no longer pulls in the maintainer's personal rulebooks as a side effect. `anti-patterns` takes over rules the retired skill carried: agents are now instructed not to edit installer-generated files in place, and `any` and type assertions count as suppressions. `aspect-test-reviewer` and `orchestrated-coder` are now instructed on `testing-conventions` and `typescript-testing-conventions`, and `orchestrated-coder` also on `development-workflows`.

### 🐛 Bug fixes

- Bar acceptance-criteria revision prompts to genuine conflicts (#1212)

  Revises the code-review guidance to limit the circumstances under which the agent should offer to revise the acceptance criteria (AC). In particular, an implementation that goes beyond the AC or achieves them via a different route is not cause for revision. Revisions are offered only when the implementation materially deviates from or deliberately drops AC; where the review has already raised a finding on that behavior, the guidance is to leave the AC as written rather than restate them around the code. Work that is merely unbuilt, and work beyond what the AC asked, stay in the review's compliance report rather than prompting a ticket edit.

## 0.5.0 — 2026-08-05

### 🎉 Features

- Recognize and strip guidance-hook directives at every render seam (#1173)

  Adds initial support for guidance hooks: Hooks can now be declared in any deployable guidance file. A faulty hook declaration -- such as an unsupported name or duplicate declaration -- aborts the deployment with a diagnostic error message.

  Substitution of actual content for the hook will come later. For now, the hooks are simply stripped from the deployed content.

- Deliver a source's skill support files into its own namespace (#1178)

  Guidance packages can now ship the shared reference files their skills and rulebooks read, and those files reach every harness a consumer syncs to. A package can name those files freely, including names another package or the built-in library already uses.

- Move personal collaboration and workflow preferences into declarable rulebooks (#1181)

  Extracts the maintainer's personal instructions on persona, prompt formatting, and workflow from the shared agent guidance into separate rulebooks: `williamthorsen-collaboration-preferences` and `williamthorsen-workflow-preferences`. The latter includes new preferences relating to ticket structure, splitting, and relationship to PRs. Commit-convention guidance is reduced to a reference to the commit skill.

- 🚨 **Breaking:** Adopt the repository-root AGENTS.md as the project guidance slot (#1183)

  Project guidance has been moved from the custom `.agents/PROJECT.md` file to the conventional `AGENTS.md` location in the project root. The `update-project-guidance` skill is corrected to point the `.claude/CLAUDE.md` include directive to that location.

  The package now publishes readiness checks for the existence, correctness, and freshness of the guidance file. `check-project-staleness.sh`, `claude.sh`, and `rovo.sh` are removed along with their installer entries.

### 🧪 Tests

- Name every test file's isolation tier (#1185)

  Every test file now embeds the name of its tier (unit or tool), each of which can be run separately (`nmr test:unit` or `nmr test:tool`). Git isolation settings that had previously been removed from the root-level test configurations are now restored.

## 0.4.0 — 2026-08-04

### 🎉 Features

- Let reviewers emit gated insights into review artifacts (#1031)

  Code-review agents are now permitted to record "insights" -- non-obvious knowledge worth preserving, such as a pattern, gotcha, or architectural learning that isn't an actionable finding -- in their reviews. Previously a reviewer who noticed such knowledge had to drop it or force it into a finding it didn't fit. The housekeeping steps that follow a review are now instructed to collect these insights, so the knowledge is carried forward instead of being rediscovered later.

- Rule out absence-of-removed-code tests (#1032)

  Agents are now instructed not to add a test whose only purpose is to assert that removed code, text, or behavior stays gone, and reviewers are now instructed not to recommend one. The guidance directs that a removal-only change needs no new test, and that confirming a removal is complete belongs in a one-time pre-merge check rather than a permanent absence assertion.

- Add a redundancy rule to the lede-voice doctrine (#1058)

  The changelog-voice doctrine gains a third drafting rule that aims to reduce verbosity by eliminating statements containing trivial or redundant information. The drafting checklist and the automated draft audit now screen for it too, and the audit gains the cross-sentence comparison it previously could not make.

- Add a no-second-person rule to the lede-voice doctrine (#1070)

  Agents composing changelog and release-notes entries are now instructed not to use the second person.

- Deliver ambient rulebooks mechanically, retiring GLOBAL.md (#1075)

  A rule declared in a rulebook holds in every session, on both Claude Code and Rovo Dev. Previously it held only when an agent chose to look it up, so one session could obey it and the next ignore it, with nothing to show which had happened. Claude Code's built-in Explore and Plan agents are the exception; they do not pick up global rules.

  Machine-specific guidance can be declared through a local source rather than committed to the repository.

  `~/.agents/GLOBAL.md` is retired: `sync --global` removes it, preserving any hand-written content. Upgrading requires running `install` once before the first `sync --global`.

- Show the proposed edit above post-review menu options (#1078)

  Agents offering next steps after a code review are now instructed to show the exact edit an option would make to the ticket or pull request description above the numbered options, flagging any part of that edit that would settle or obviate an open review finding.

- Deliver project ambient rulebooks per harness (#1113)

  Fixes an asymmetry in the availability of project guidance by revising the delivery mechanism. That guidance is now delivered through the harness's `.local.md` files, which guarantees injection into either harness's main agent. Ambient rulebooks should now be the preferred way to deliver guidance to both harnesses.

  Because those files are git-ignored, `codeassembly-agents sync` must be run once in each worktree of a repository. `sync` no longer generates content in `.agents/PROJECT.md` or `.agents/rulebooks/`.

- Adopt a dependency's guidance by naming the package (#1121)

  A project can now adopt guidance accompanying a package by naming the package in `codeassembly.yaml`. This brings in every rulebook, skill, and subagent that the package carries. The `sync` command and `drop` key support this new guidance-delivery method.

  A package makes its guidance available by naming the content directory in its `package.json`.

- Sync guidance at build and install so an upgrade cannot leave it stale (#1123)

  Guidance artifacts declared by a project are now redeployed automatically, so that a fresh worktree, or a tree whose declared package has changed, carries artifacts matching what is installed. A project that consumes guidance from a package can wire the same refresh to its own install using the new `sync --warn-only` flag, which reports a failed sync as a warning rather than aborting.

- Render rulebook links and path tokens per harness (#1124)

  Rulebooks can now address a file by linking to it: A Markdown link to a skill or script, or a home-directory placeholder anywhere in the body, reaches each harness with that harness's own absolute path filled in. A link target that names a place no harness creates is now rejected with an error naming the rulebook and the target. Links opening with a home-directory placeholder now resolve in skills and subagents as well.

- Honor invocation tokens in rulebook bodies (#1129)

  A rulebook can now route an agent to another skill, subagent, or rulebook as a direct invocation rather than a name mentioned in prose, and each delivery renders that invocation in the form the receiving harness understands. A rulebook that routes to a missing target, or to one that deploys nothing an agent can invoke, now fails the run rather than shipping a dead reference. Naming a routing target is now enough to have it deployed alongside the rulebook that names it.

- Capture lede decisions as an accumulating corpus (#1132)

  After a pull request merges, agents are now instructed to ask the author whether the agent's lede (the paragraph summarizing the change) shipped as written or was rewritten before merge. Each decision adds to a body of evidence for refining the lede guidance: the agent's draft, the text that shipped, and the guidance in force at the time. A pull request that merged elsewhere can be recorded on request.

- Check a package's own guidance content before it ships (#1138)

  Adds a `validate` command that checks the CodeAssembly guidance bundled with a package and reports all defects found. The check covers every type of content and all harnesses to which it could be deployed.

- Establish personal rulebooks for code layout and TypeScript preferences (#1144)

  Adds two rulebooks describing code-layout and TypeScript conventions for agent-authored code, covering such topics as naming conventions, placement of test helpers and fixture data, use of JSDoc params, and preference for named exports. The `code-patterns` and `typescript-conventions` skills have been removed, and their content has been absorbed into the new rulebooks.

- Make codeassembly and kb CLI tools publishable (#1164)

  The `codeassembly` CLI now installs from npm, and its `install` and `sync` commands deploy the rulebooks, skills, and subagents it ships into any consuming project. The knowledge-base library `@williamthorsen/kb` and the session-lifecycle event package `codeassembly-lifecycle` are published alongside it.

### 🐛 Bug fixes

- Normalize action and question label identifiers across asks blocks (#1025)

  Fixes inconsistent identifiers in prompts that ask more than one thing: Some asks carried no identifier, and numbering restarted with each list, so a bare "1" was ambiguous and a secondary ask was easy to miss. Agents are now instructed to give every ask in such a prompt a distinct identifier, so a user can answer them all at once by identifier on one line instead of retyping a prose label.

- Name the side effects an approval ask authorizes (#1029)

  Fixes an issue where merging a pull request that also deleted the remote branch required a separate approval just for that deletion. Agents are now instructed to include the branch deletion in the approval they request for a merge, so that a single approval covers both. More broadly, any request for approval must now name the consequential, hard-to-reverse side effects it authorizes, such as force-pushing or closing an issue.

- Reject an anchor link that names no heading (#1135)

  A link pointing at a heading in its own document now fails `sync` and `install` when no such heading exists, or when two do. Every path that renders or ships a body carries the check (rulebooks, skills, subagents, and the guidance files `install` deploys). If the check fails, the deployment is aborted before anything is written.

- State doc-description form and make comment mood opt-in (#1151)

  Comment discipline now requires descriptions that describe "what the function does" and class and component descriptions that say "what the thing is". Function descriptions must start with a verb, and any other opening is declared nonstandard. The guidance also states how long a description may run and which constants, interfaces, and types warrant a description at all.

  Grammatical mood is no longer prescribed universally. The `williamthorsen-comment-preferences` rulebook declares a preference for the third-person indicative in descriptions and the imperative in inline comments.

- Anchor a project-deployed link where its target deploys (#1159)

  Fixes an issue where cross-references between guidance files that `sync` deploys into a project worked only if the linked guidance was also installed in the user's home directory, silently degrading agent output for anyone else.

### 🏗️ Internal features

- Retire input.received and redundant skill.progress emits (#1030)

  The instrumented skills no longer emit routine mid-run progress milestones or a redundant resume signal, and that resume signal is retired from the lifecycle-event vocabulary entirely. Fleet monitoring still derives the same waiting and resume states from a slimmer per-run event stream.

- Extend lifecycle-event instrumentation to five high-traffic skills (#1034)

  Sessions running plan, refine-plan, design-and-plan, and merge-pr, along with orchestrated runs, now surface in the live lane view. A watcher sees each run start, where it pauses waiting on a specific question or approval, the artifacts it saves, and how it ends: completed, stopped, or declined. In design-and-plan, every question in the design dialogue now surfaces individually, so a watcher can tell at a glance which one a paused session is waiting on. Orchestrated runs are labeled with the workflow that launched them.

- Add lifecycle workspace with the canonical envelope, vocabulary & lane fold (#1049)

  Introduces `@codeassembly/lifecycle`, a shared workspace package that houses the canonical lifecycle-event envelope, the event vocabulary, and the fold that turns a lane's events into session and lane state. The package is dependency-free and browser-bundle-safe.

### ♻️ Refactoring

- Remove the ambient ripgrep dependency from the test suite (#1097)

  Tests and the post-build smoke check no longer depend on ripgrep. Separately, the knowledge-base retrieval skills now fail with an explicit error when ripgrep returns output they cannot interpret, instead of reporting an empty result when matching notes exist.

- Rename the authoring rulebook and mark its enforced rules (#1092)

  Renames the rulebook for authoring CodeAssembly skills, subagents, rulebooks, and collections from `authoring-guidance` to `codeassembly-content-specification`, which authors now consult through the `consult-codeassembly-content-specification` skill. Each rule now marks whether violating it breaks the build, fails a test, or carries no automated check because the rule is house style.

- Rename packages to publishable names (#1157)

  Renames CodeAssembly packages in preparation for their initial publication. The package responsible for deploying and syncing agent guidance is now called `codeassembly`.

### ⚙️ Tooling

- Move compilation out of the install lifecycle into a bootstrap step (#1102)

  Fixes an issue where installation of dependencies failed intermittently. Reaching a usable tree afterward now takes one command, `pnpm run bootstrap`, and every workflow that needs a built tree runs it. A command-line tool invoked before bootstrapping now points to a command that exists.

- Migrate Vitest to nmr's centralized model (#1154)

  Changes Vitest configuration so that test suites are selected by project ("unit", "integration", and "app"), eliminating the need for category-specific configuration files. Every package keeps a single Vitest config file, which composes the repo's shared settings rather than carrying its own copy. The nmr fmt command now formats shell scripts as well, and the corresponding package-file scripts have been removed as redundant.

- Run every test in the default gate, classified by what it reaches (#1155)

  Upgrades `nmr` to 0.24, which changes Vitest configuration so that test suites are selected by a tier ("unit", "tool", "localhost", and "remote") corresponding to the services they use. `nmr test:unit` and `nmr test:tool` each run one of these; `nmr test:all` runs every suite. All tests are covered by the default run. `nmr test:integration` no longer exists, and no tests carry the `.int.` infix. The upgraded `nmr` includes a caching feature that skips checks that already succeeded against an identical working tree.

## 0.3.0 — 2026-07-18

### 🎉 Features

- Make recommendation-gradient the interactive default (#532)

  Promotes the recommendation-gradient format from a per-skill reference to a universal interactive convention. Whenever an agent presents 2+ numbered options to the user — in any skill, or with no skill active — each option is now expected to carry a strength marker (■■■/■■□/■□□/□□□) and `➕`/`➖` pros and cons. Adds a `Q1`/`Q2` identifier convention so users can reference answers unambiguously when a single response stacks multiple option-style questions. Switches the indent character that visually separates pros/cons from each option title to a non-breaking space, so the indent survives whitespace normalization in agent output rather than collapsing.

- Delimit publishable content in merge approval prompt (#533)

  Improves the legibility of the pre-merge approval prompt by wrapping the merge commit's title and body in inward-pointing triangle delimiters. Anything outside the triangles — strategy and deletion fields, CI status, free-form commentary — is unambiguously metadata; anything inside is what will actually be published. The same delimiter treatment is applied to the Bitbucket "auto-merge unavailable" fallback notice so the two merge-preview surfaces stay visually consistent.

- Document code+mark restriction in update-jira-ticket (#534)

  Adds a "Composition rules" section to the `update-jira-ticket` skill documenting that `<code>` cannot be combined with other inline marks (`<strong>`, `<em>`, `<a>`, `<strike>`, `<u>`, `<sub>`, `<sup>`) on the same text run, in either nesting direction. Agents encountering this trigger now find the rule by section heading rather than running a bisection cycle. Also extends the existing Confluence-namespace exclusion to cover `<ri:*>` resource identifiers alongside `<ac:*>`, since both have the same failure mode in ADF.

- Inline shared guidance into platform files at install time (#539)

  Improves how shared agent instructions reach platform AI assistants. Source guidance files now use a build-time include directive (`<!-- include: {source-relative-path} -->`) that the installer resolves and inlines directly into the platform-specific files. The previous mechanism (inline `@~/path` runtime references) was unreliable.

- Extract release-notes voice into shared rules (#549)

  Tightens the voice rules that `summarize-change` and `commit` apply when authoring `## What` sections, commit bodies, and PR descriptions. The rules are now centralized in a single shared file with two mechanically enforceable checks — a per-sentence outcome test and an identifier ban — that catch verbose drafts which previously slipped past softer tests.

- Add critical-evaluation guidance to collaboration skill (#550)

  Agents working in interactive mode now treat requests for an opinion — phrasings like "WDYT?", "Is this right?", "Any concerns?", or "Should we…?" — as invitations to critical evaluation rather than validation. When invited, agents are directed to engage with the merits, broaden the frame beyond the developer's immediate framing, verify when their knowledge may be stale, and push back civilly when they disagree.

- Add work-type emojis and breaking tag to PR descriptions (#554)

  PR descriptions now use canonical emojis in section headers and tag breaking changes inline, mirroring release-notes rendering. Several work-type labels are refreshed to match those release-notes conventions.

- Treat tickets as requests; design as if from the beginning (#562)

  Agents working from tickets now treat them as requests rather than specifications and explicitly consider whether the proposed change is worth making at all. When proposing designs, agents target the shape the code would have had if the new behavior had been there from the start, treating workarounds, carve-outs, and bolt-ons as anti-patterns to avoid.

  The new behavior applies wherever tickets are turned into designs: `design-and-plan`, `assess-ticket`, `plan`, and `software-engineering` all consume the updated guidance.

- Auto-retry interrupted reviewer dispatches (#566)

  Orchestrated runs no longer fall back to manual review when an individual reviewer runs out of turns mid-investigation. The engine retries the reviewer once with a tighter prompt, recovering automatically from interruptions that previously required a fresh run.

- Replace /review-change with /review-branch and /review-pr (#570)

  Code review now has two commands. `/review-branch` reviews the current branch against a diff base; `/review-pr <id>` reviews a pull request and evaluates the implementation against both the linked ticket and the PR description. Both accept `--diff-base=<ref>` (default: project's default branch) and `--ticket=<source>` (default: auto-resolved). The previous `/review-change` is removed; to review a specific commit, check it out and run `/review-branch --diff-base=<ref>~1`.

- Support partials in skills and subagent definitions (#571)

  Authors of subagent and skill markdown can now extract repeated content into shared partials and reference them via include directives, with optional inline slot content for per-call variation. This eliminates the cross-file drift that was already producing false-positive findings during automated review.

- Restructure voice and format rules to enforce inline at point-of-use (#573)

  Voice rules — the per-sentence outcome test and identifier ban — and an explicit audit step are now part of every voice-authoring skill at the point of authoring. Agents encounter the rules in their working context just before producing voice content, rather than through a forward reference that was reliably skipped.

- Redefine 👍🏼👎🏼 as a confirmation contract (#586)

  Redefines the `👍🏼👎🏼` marker in agent prompt formatting as a confirmation contract with fixed comprehension semantics. A clear affirmation proceeds with the proposed action; a clear negation stops; anything else — including positive commentary that isn't a clear go-ahead — is conversation, not inferred approval. The marker can be appended to any prompt seeking confirmation, including phrasings with an alternative clause (e.g., "Apply these revisions (say no if you'd like to adjust something else first)?").

- Require repo-relative paths in review finding locations (#594)

  Code-review findings now reference files using repo-relative paths, so readers can identify the right file without grepping when the repo has multiple files with the same name. The path also appears at the top of each finding for at-a-glance scanning.

- Unify artifact frontmatter under a canonical metadata schema (#596)

  Every artifact written by an agent — reviews, devlogs, plans, change summaries, response files, run summaries, deferred-findings, and orchestrated subagent outputs — now carries the same canonical metadata under a single documented schema. Identifying which branch and PR an artifact applies to is zero-effort post-write. Existing artifacts are not modified.

- Guide agents to prefer partials over duplicated content (#598)

  The `code-simplification-reviewer` subagent now consults project-documented DRY mechanisms (partials, includes, snippets, macros) before recommending pointer-indirection as a remediation for duplication. Where the project documents a single-source mechanism that preserves verbatim consumer output, the reviewer recommends that mechanism instead.

- Revise `respond-to-review` to be less deferential to reviewer recommendations (#600)

  Sharpens `respond-to-review` so the agent no longer accepts reviewer recommendations that move, promote, or restructure code or guidance without verifying that the destination's stated doctrine actually accommodates it. For such recommendations, pushback is the default posture; acceptance requires affirmative evidence: The destination's doctrine must clearly accommodate the change, and the move must resolve a real duplication or location problem.

  Hedging language in a recommendation is now treated as a signal that the premise needs independent verification rather than as license to accept on the reviewer's word.

- Make subagent tool-name references platform-portable (#601)

  Subagents and skills now render with each platform's native tool names in body prose. Authors reference tools by canonical name via `{tool:NAME}` placeholders; per-platform mappings live in `content/subagents/_data/{platform}.yml` under a new `_tools:` key. Typos in placeholder names abort install with a file-and-line-anchored error. Frontmatter `tools:` lines and Claude installs are unchanged.

- Add change-narrating voice and jargon to lede-voice (#602)

  Adds two new sections to `lede-voice` — one on change-narrating voice (verbs like `introduces`, `now`, `no longer`), and one on jargon discipline (define-while-naming when the audience may not share a term of art). Tightens the identifier rule so allowed identifiers still earn their words at the lede: A top-level config-file path is named only when the reader needs to act on it, not just to acknowledge that one exists.

  The inline audit checklist for commit-message authoring now names its own limits, pointing readers at the new sections for register and jargon judgments it doesn't test.

- Discourage code-level detail in design-and-plan tickets (#614)

  The `design-and-plan` skill emits tickets whose approach section is now titled `Proposed solution` and is constrained to outcome and architectural fit. File paths, line numbers, code, and syntax-level prescription are out of scope for that section; they belong in the implementation plan.

- Stop reporting "behavior unchanged" in changelog entries (#615)

  Agents are now instructed to avoid reporting "behavior unchanged" in changelog entries and commit bodies.

- Decouple review dispositions from reviewer framing (#616)

  The `respond-to-review` skill now decides review dispositions on whether the change belongs in the codebase, not on the reviewer's suggested handling. Hybrid forms like `ACCEPT (follow-up)` are no longer valid; the disposition vocabulary remains ACCEPT, REJECT, and PARTIAL.

- Add changelog-writer subagent (#620)

  Introduces a `changelog-writer` subagent that composes, rewrites, or audits changelog and release-notes entries against the lede-voice doctrine. The `summarize-change` skill now dispatches it when composing the `## What` section, so PR-description voice is enforced without authors needing to internalize the rules.

- Apply recommendation gradient to all substantive option choices (#625)

  Expands the recommendation gradient to cover every option-style choice with substantive tradeoffs, including the next-steps menus shown after a plan or review. Confirmation prompts (`👍🏼👎🏼`) are now reserved for procedural approve-or-redirect cases.

  Post-plan and post-review menus now surface an additional option: "Implement directly with follow-up review".

  Guidance on presentation of options has been refined: Pros and cons must relate to the specific decision at hand, not restate an option's inherent properties.

- Surface ticket-vs-PR-description divergence in /review-pr (#628)

  Adds a "Specification consistency" section to `/review-pr` output that flags divergence across the ticket, PR description, and implementation, with a per-aspect breakdown and an overall verdict. When there is a divergence, options to address the divergence are presented.

  Renames the `ex-post-facto` skill to `align-ticket-with-implementation`.

- Add kb-retrieve skill for querying the knowledge base (#645)

  Adds a new `/kb-retrieve` slash command that searches configured knowledge bases for notes relevant to a query and returns ranked results annotated with freshness, volatility, and deprecation status. The default search covers the project-local knowledge base and the global vault; `--all-kbs` widens the search to every registered knowledge base, and `--type`, `--tag`, and `--folder` narrow it.

- Add kb-add skill for capturing knowledge-base notes (#652)

  Adds a `/kb-add` skill for capturing knowledge-base notes from a chat. The agent classifies the note, pulls related entries via `/kb-retrieve` for cross-referencing, and proposes the draft for confirmation before writing — or writes it directly when invoked with `--auto`.

- Add comment discipline to agent guidance and review pipeline (#659)

  Introduces a comment-discipline rule that instructs agents writing code to omit common over-commenting patterns: next-line paraphrasing, conversation references, ephemeral ticket references, tutorial-style file headers, and defensive prose about unreachable cases. `/review-branch` now flags any such patterns that slip through.

- Add test-structure discipline to agent guidance and review pipeline (#669)

  Agents writing tests in this codebase are now instructed to use parameterized tables or named helpers to avoid repetitive setup, instead of leaving near-identical copies for the reader that obscure variation among tests. Adjacent tests with buried variation are now flagged during review.

- Add kb-edit skill for post-creation note maintenance (#676)

  Adds a `kb-edit` skill for modifying existing knowledge-base notes: refreshing dates, re-verifying a note without counting it as a content edit, appending text, replacing tags, and superseding one note with another. Previously the only way to change an existing note was to edit the file by hand. The `readonly: true` flag in a KB's `kb.yaml` is now honored on writes from both `kb-edit` and `kb-add`; previously the flag was accepted but ignored.

- Add /revise-comments to audit and edit existing comments (#680)

  Adds a `/revise-comments` command that applies the project's comment-discipline rules to a target file set, rewriting or removing comments in place and reporting what changed in each file. By default it operates on the files committed on the current branch; explicit paths extend its reach to legacy code or uncommitted work, and `--dry-run` previews the edits without writing. Test comments and intentional `eslint-disable` directives are left untouched.

- Add kb-curate skill for vault-wide KB hygiene (#681)

  Adds a `/kb-curate` skill that audits a knowledge base for hygiene problems: broken links between notes, hardcoded home-directory paths, tags that have drifted from their canonical form, verification that is stale or was never recorded, and broken supersede chains between notes. It reports findings without touching the vault by default; run with `--apply` and it additionally repairs the two issues it can fix safely, normalizing drifted tags and reconnecting stale links whose target is unambiguous.

- Treat suppression directives as reviewable design signals (#686)

  Adds guidance that treats a lint or type suppression as a design signal rather than a routine fix. Authors are now directed to try reworking the code, reconfiguring the rule, or defining a scoped exception before suppressing inline, and to attach a rationale to any suppression they keep, naming the rule, why it doesn't apply, and the alternatives rejected. Reviewers now flag suppressions introduced by the change under review as findings, rather than skipping them as routine lint.

- Consolidate the kb.yaml loader and surface registry defects in kb-retrieve (#695)

  When the knowledge-base registry is broken — a malformed config file, or an entry pointing at a directory that no longer exists — `kb-retrieve` now names the specific defect instead of reporting a generic "no knowledge base configured" or "no notes matched." The warning appears even when other knowledge bases still return results, so a broken setup is a one-line fix rather than a multi-step hunt.

- Skip HTML sanitization for the markdown Jira-update tool (#710)

  The Jira-update skill now chooses its update path based on which Jira tool the agent has, rather than steering every agent through HTML sanitization. When the available tool accepts Markdown, the skill directs the update to be authored and submitted as Markdown directly, sparing the agent the work of producing sanitized HTML it never needed.

- Add event capture and a kind-aware record-store core (#717)

  Introduces a way for agents to capture a mistake or a passing observation the moment it happens, in a single phrase, and save it to a centralized store. Agents can recall these observations later, ranked by how often and how recently the same kind of issue has recurred, so the patterns worth acting on rise to the top.

- Relocate event records to content/events/ and document the fix-tag convention (#719)

  Documents how to record a solved problem in the capture-event skill, so past fixes can later be recalled together as a group. Captured event records are now filed alongside the knowledge store's other content rather than at its root.

- Add a config-driven kb check CLI and library export (#735)

  Adds a `kb check` command (and matching `@codeassembly/kb/check` export) that validates an entire knowledge-base store against its rules in one step. Each store controls what gets checked through a new `.kb/config.yaml`, and the command's exit codes let it gate scripts and CI. A malformed config, schema, or tag-alias file now stops the run with a clear error instead of being quietly worked around.

- Add init and sync commands for the project rulebook library (#738)

  Adds rulebooks: a project can now opt into specific units of agent guidance instead of taking all of it or none. Run `codeassembly-agents init` to scaffold the project's rulebook declaration, list the rulebooks the project wants in `.agents/rulebooks.yaml`, then run `codeassembly-agents sync` to apply the declaration. Re-running sync makes no further changes once a project is in sync, and removing a rulebook from the declaration retracts its guidance on the next sync. Shell-script conventions are available as the first rulebook.

- Add skill delivery mode for rulebooks (#754)

  Adds on-demand skill delivery for rulebooks, which previously could only ship as always-on ambient guidance. A project that declares a rulebook for skill delivery now gets it installed by `codeassembly-agents sync` as guidance that agents invoke only when relevant, rather than carrying it at all times. Undeclaring the rulebook or switching it away from skill delivery removes the generated skill on the next sync, and hand-authored skills are left untouched. The shell-conventions rulebook now ships in both ambient and skill form.

- Add a kb create command to provision new KB stores (#755)

  Adds a `kb create` command that provisions a new knowledge base in one step, replacing the manual copy-and-edit of a bespoke provisioning script. It scaffolds the store's starter configuration and content folders and registers the store so the other kb tools discover it. Re-running is safe: it will not overwrite an existing store or claim a name that is already registered. The command is available both on the command line and as a library export.

- Rename the Diátaxis --type flag to --diataxis (#757)

  The `kb-add` and `kb-retrieve` skills now take a `--diataxis` flag for setting and filtering a note's Diátaxis label, replacing the former `--type` flag, which is now rejected.

- Honor the schema recall policy in kb-retrieve (#764)

  A knowledge base store's recall policy now controls how `kb-retrieve` ranks a record type's notes; previously the policy was declared but had no effect on retrieval. Custom record types now rank by whichever policy they declare, so their notes can be ordered by recency, or by how often and how recently they recur.

- 🚨 **Breaking:** Adopt explicit-UTC second-precision timestamps for KB date fields (#773)

  KB note dates and event capture times are now recorded as UTC timestamps precise to the second, so a note can no longer be saved as verified before it was created. The older date-only form is still accepted, so notes in existing stores stay valid. The agent-supplied `--last-verified` flag is removed; callers that pass it now get an unknown-flag error. Adding the first note to a store that previously had none now switches on store-wide verification-staleness checks in `kb-curate`, surfacing older unmarked notes as re-verification candidates.

- Unify plan and design-and-plan on a shared plan template (#782)

  The `plan` skill now turns a ticket directly into an implementation plan, so a user who already has a solid ticket can skip the interactive design dialogue that `design-and-plan` runs and go straight to planning. Plans from `plan` and `design-and-plan` are now interchangeable: The orchestrated pipeline trusts a plan from `plan` as much as one from `design-and-plan`.

- 🚨 **Breaking:** Designate the default KB with a top-level default_kb pointer (#786)

  Designates each machine's default knowledge base with a single top-level `default_kb` key in `kb.yaml`, naming a registered KB. The named KB is the fallback for knowledge-base search and the default destination for `capture-event`, so lessons meant for the current environment stay out of shared project knowledge bases.

  🚨 **Breaking:** Replaces the per-entry `default: true` flag — set a top-level `default_kb: <name>` instead. `capture-event` with no `--store` now records to the `default_kb` rather than a hardcoded `codeassembly` store, and refuses the capture when neither is set.

- Add an addressed-by/addresses relation linking problems to their responses (#787)

  Adds optional `addressed-by` and `addresses` fields to knowledge-base records, so the actions taken to fix or mitigate a problem can be recorded on the problem, the fix, or both.

- Store and reuse resolved ticket and PR URLs in the branch manifest (#789)

  Resolved ticket and pull-request URLs are now remembered, so a remote URL is supplied at most once instead of re-pasted on every command that needs it. After a URL is resolved (or a ticket or PR is created), later commands reuse it automatically; a stored URL that no longer points at its ticket or PR is dropped and re-resolved, and a newer user-supplied URL replaces the stored one. The `review-pr` command no longer requires a PR argument when a PR URL is already remembered.

- Add a kb-edit operation to append addressed-by references (#808)

  Lets a knowledge-base author record what addressed a problem (a fix, a mitigation, a PR, a commit, or a URL) with a single `kb-edit` command, instead of hand-editing a note's frontmatter, so that recalling the problem later surfaces the response alongside it. A single command can attach the same reference to several records at once, linking one response to every incident it addressed.

- Default ticket-emitting skills to concise tickets (#811)

  Skills that produce tickets (`design-and-plan`, `create-ticket`, and `align-ticket-with-implementation`) have been revised to encourage concision. Agents are instructed to omit design-process narrative, in particular.

- Record the agent harness in captured events (#822)

  The `capture-event` skill now records which agent platform produced each event alongside the model. Anyone recalling or analyzing events can tell them apart by the platform whose guidance was in effect when they were captured.

- 🚨 **Breaking:** Rename platform to harness (runtime) and scm (VCS host) (#832)

  The `--platform` install flag is replaced by `--harness` for selecting which agent runtime to target. Projects now set their version-control host with a `scm` key in `.agents/preferences.yaml`; an existing `platform` key keeps working as a deprecated alias. Authors should switch any scripts that pass `--platform` over to `--harness`, and rename `platform` to `scm` in their preferences before the alias is removed.

- Rename collaboration skill to collaborate and make it user-invocable (#837)

  The `collaboration` skill is renamed to `collaborate` and can now be invoked directly as a command, rather than running only when an interactive session triggers it.

- Name skill-delivered rulebooks with a consult- prefix (#839)

  Rulebooks delivered as skills are now invoked as `/consult-<slug>` (for example, `/consult-shell-conventions`) rather than the bare slug, so the command reads as bringing the guidance to bear rather than asking for its raw contents. Authors can override the generated command name from the rulebook's frontmatter. Declaring two skill-delivered rulebooks whose commands collide now fails the sync with an error naming both, instead of silently overwriting one.

- 🚨 **Breaking:** Introduce the codeassembly.yaml rulebook declaration format (#866)

  Adds a new `.agents/codeassembly.yaml` file through which projects opt into shared rulebooks. A project can adopt rulebooks, drop ones it inherits from a broader scope, or opt out of broader scopes entirely, and a gitignored local file holds per-checkout overrides.

  The former `.agents/rulebooks.yaml` is no longer read. The `shell-conventions` guidance is no longer installed automatically as a standalone skill; a project now receives it by declaring the `shell-conventions` rulebook and running `codeassembly-agents sync`.

- Add kb-update-events for batch event editing (#867)

  Adds a `kb-update-events` command that lets agents annotate events already captured in the knowledge store, either marking them as addressed by a reference or replacing their tags. Previously, events were frozen at capture; they can now be updated after the fact. A single invocation can update many events at once, reporting success or failure for each.

- Add library list command to enumerate artifacts (#868)

  Adds a `library list` command to the `codeassembly-agents` CLI that lists every available rulebook, skill, and subagent in one place, so users can discover what the library offers without reading the source tree.

- Add kb-retrieve-events for event recall (#872)

  Adds `kb-retrieve-events`, a command for recalling captured events on their own terms. It ranks results by how often a pattern recurs and then by recency, and shows each event's summary, capture time, and repository, along with how many matched events share that repository and any record of what was done about the problem. `kb-retrieve` now returns assertions only; when a query matches only events, each command's empty result points to its sibling. A note that has lost its record type still appears under `kb-retrieve`.

- 🚨 **Breaking:** Make skills declarable & deployable via codeassembly.yaml (#873)

  Projects can now opt individual skills into delivery by declaring them in `codeassembly.yaml`, so a skill reaches only the projects that ask for it instead of every catalogued skill installing everywhere. Running `sync` delivers each declared skill into the project and withdraws it again once its declaration is removed.

- Make subagents declarable and deployable via codeassembly.yaml (#875)

  Subagents can now be declared in codeassembly.yaml and deployed per project, the same way rulebooks and skills already can. Declaring a subagent for a project delivers it to that project; removing the declaration retracts it, so subagents are no longer installed globally with no way to opt in. The library listing now shows whether each subagent is delivered globally or by per-project declaration.

- Add collections and transitive dependency resolution (#876)

  Projects can now opt into a curated set of artifacts in one line: declaring a collection in `codeassembly.yaml` deploys every artifact it depends on, and everything those depend on in turn. Any artifact can now declare its own dependencies, so deploying one brings along its full set. A `recommended` collection ships as a curated starter set projects can opt into, and `library list` now lists collections alongside rulebooks, skills, and subagents.

- Add capture-feedback skill (#882)

  Adds a `capture-feedback` skill that records information about a desired behavior modification at the time when an undesired behavior is observed.

- Add a user-global deployment domain via sync --global (#884)

  Adds `codeassembly-agents sync --global`, which deploys skills, subagents, and rulebooks at the user level so guidance declared once applies across every project without per-repo setup. By default it enables the recommended set, so a single run lands a ready-to-use baseline. Skills and subagents a user authored or installed by hand are never overwritten or deleted, and a bare `sync` run from the home directory is refused with a pointer to `sync --global`.

- Add collection members key with computed @library membership (#889)

  Introduces an `all` collection that deploys the entire content library (every rulebook, skill, and subagent) and automatically includes newly added artifacts, so there is no list to maintain by hand. The guidance artifacts in a collection are now declared as `members` rather than `dependencies`.

- Resolve and persist ticket URLs for bare or omitted references (#890)

  For platforms whose URL can't be derived from the ticket ID, the ticket URL can now be resolved relative to a base URL specified in preferences. Resolved ticket URLs persist across sessions; once a URL is supplied or constructed, later commands need no ticket argument.

- Apply skill transforms when sync deploys declared skills (#893)

  Skills that use include directives, tool-name placeholders, or relative Markdown links now deploy correctly through `sync`. When a skill's include directives or tool-name placeholders can't be resolved for a target harness, `sync` fails the run and writes nothing.

- 🚨 **Breaking:** Retire unconditional install (#894)

  The full catalog of skills, subagents, and rulebooks can now be deployed to a home or project by opting into it with a single declaration. For a home, the new `init --global` command scaffolds that opt-in, and `sync --global` deploys the catalog into the home agent directories. Breaking: `install` no longer deploys the catalog; it now handles only shared guidance, harness-specific content, scripts, and support data. Existing setups need a one-time migration: re-run `install` to prune the old catalog copies, then run `sync --global`.

- Add authoring-guidance rulebook for agents (#896)

  Adds guidance instructing agents how to author a CodeAssembly skill, subagent, rulebook, or collection: how to declare dependencies between artifacts, how a collection lists its members, the frontmatter fields each artifact type takes, and the naming rules.

- Add a mutable impact rating to events (#901)

  Events in the knowledge base can now carry an optional impact rating (low, medium, high, or critical) denoting the estimated impact of addressing the event.

- Add `{skill:}` and `{subagent:}` invocation tokens (#905)

  Lets skill and subagent authors invoke another skill or subagent inline with a single token that renders to the form each harness expects and is automatically counted as a dependency. The invocation no longer has to be declared as a separate dependency and kept in sync with the prose that performs it. A token naming a skill or subagent that doesn't exist now fails the deploy, the same as a missing declared dependency.

- Surface event impact in recall and filter by it (#906)

  Adds a `--min-impact` filter to `kb-retrieve-events` that restricts results to events rated at or above a chosen impact level, so triaging to the observations most worth acting on takes a single step. Each event's impact rating now appears in the results.

- Make events editable until pushed to the remote (#910)

  Knowledge-base events are now editable until pushed to the shared store. This avoids a situation where an event captured inaccurately or by mistake required a second, duplicate capture to correct it. Once pushed, an event can be overridden by means of deliberate override.

- Generate project-scoped Rovo Dev prompts.yml on sync (#911)

  Syncing a project now adds its skills to Rovo Dev's list of available skills. Previously a synced skill could be invoked only by typing its exact name and never appeared in that list. Prompt entries hand-authored in the project are preserved, and the list stays current as project skills are added or removed.

- 🚨 **Breaking:** Deploy harness-specific skills via the declarative mechanism (#912)

  Skills can now target specific coding-agent harnesses, so a single skill can serve several harnesses without keeping a separate copy for each; a skill that declares no targets deploys to every harness. Installing no longer deploys skills or generates Rovo Dev's `prompts.yml`; skills reach a harness only when declared and synced, and syncing merges that file rather than overwriting it, so hand-authored entries survive. The library listing now shows which harnesses each skill targets.

- Establish the concision spine and wire the ticket and review-comment gates (#923)

  Introduces a shared concision principle for agents to apply when authoring code comments, changelog entries, tickets, review findings, and review comments, with the aim of making each of these more concise.

- Extend compose-time concision to plans, devlogs, summaries (#925)

  Extends the concision guidance that already governs tickets and review comments to plans, devlogs, and chat summaries, with the aim of making these artifacts tighter and easier to scan.

- Default interactive chat to concise with deep-dive opt-in (#926)

  Agents in interactive sessions are instructed to provide concise replies, leading with the answer or recommendation and holding the full walk-through until the reader asks to go deeper, but continuing to surface any flaw, risk, or dissent worth raising.

- Route generalizable feedback to capture-feedback, not memory (#929)

  Agents are now instructed to store generalizable corrections and conventions in a shared knowledge base rather than local memory. Per-project memories are now reserved for facts that are genuinely local and shouldn't propagate.

- Add migrate-feedback-memories skill to route memories home (#930)

  Adds a `migrate-feedback-memories` skill that consolidates the feedback memories accumulated on a machine, routing each to its proper home in a single reviewable pass. Generalizable lessons are captured into the shared knowledge base, each carrying a record of where it originated, so they propagate to every project and machine; memories already captured elsewhere or otherwise redundant are removed; and genuinely local notes are left in place. Nothing changes until the full routing plan is approved, and re-running after a completed migration makes no further changes.

- Scope feedback-memory migration per store and ground triage in each project (#931)

  The feedback-memory migration can now run one project store at a time, so a machine holding many memories no longer has to be migrated in a single sweeping pass. Each memory is now routed against the guidance its origin project has already established, rather than judged in isolation. A store whose origin project is no longer present on the machine is now routed anyway instead of stalling the run. A memory that records an agent breaking an established rule is now kept as a tracked mistake rather than deleted as redundant.

- Resolve rulebooks from user-declared content sources (#935)

  Adds support for drawing rulebooks from user-specified content directories, not just from the built-in library. A user can now override a rulebook the library ships or supply one the library lacks.

- Support skills and subagents from user-declared content sources (#945)

  Skills and subagents declared from a user's own content sources now deploy from those sources, not only from the built-in library. When a source and the built-in library both define a skill or subagent with the same name, the one from the source takes precedence. A source skill or subagent may reuse shared content from within its own source, but referencing content outside that source is rejected. Declaring collections from a source is not yet supported.

- Add a feedback-memories list command and rename the toolbox (#946)

  Adds a `feedback-memories list` command that inventories agent feedback memories across every project on the machine, reporting for each project how many it holds, when its most recent memory was last modified, and whether any memory files were found but couldn't be read. A verbose mode adds each memory's one-line description alongside the paths of any unreadable files, and the inventory can be narrowed to a single project.

- Report the source each deployed artifact resolved from (#947)

  Running `sync` now surfaces the origin of each deployed artifact, whether a declared content source or the built-in library, so a declared source masking a same-name built-in artifact (a shadow) no longer goes unnoticed. Running `sync --dry-run` shows the full origin report for every artifact, while a real run stays quiet unless a shadow occurs, then warns.

- Keep implementation detail out of ticket drafts (#948)

  The `design-and-plan`, `create-ticket`, and `align-ticket-with-implementation` skills now instruct agents to leave implementation mechanism (specific files, API and config names, step-by-step procedure) out of the ticket and defer it to the implementation, while retaining the detail that is the change's actual subject. For bug and refactoring tickets, the instruction keeps the existing code they change and defers only the fix procedure.

- Support collections from user-declared content sources (#951)

  A collection declared in a user content source now deploys its members, just like one from the built-in library; previously such a collection could not be used at all. When a user-source collection opts into the entire catalog, it draws that source's own artifacts rather than the built-in ones. Collections were the last artifact type limited to the built-in library, so a user content source can now supply every artifact type.

- Support a PR number as a branch and artifact identifier (#954)

  Adds support for a pull request with no backing ticket to serve the same role a ticket ID does: Naming a branch `PR-123` now gives that PR its own artifact directory and a stable reference. In a project with a configured ticket base URL (such as a Jira instance), `PR-<n>` no longer resolves to a link for a nonexistent ticket.

- Add spike mode to the ticket and plan authoring skills (#955)

  Adds an opt-in spike mode to the ticket- and plan-authoring skills, for investigations whose goal is to answer a question and enable a decision rather than ship software. A spike ticket centers on the question under investigation, a timebox, and a findings deliverable, with acceptance criteria expressed as questions to answer and decisions to enable rather than observable-behavior checkboxes. A spike plan is organized around lines of inquiry (each stating what it probes, how, and when it is answered) rather than a create-modify-test task list.

- Resolve the PR URL from a PR-based branch identity (#956)

  On a PR-based branch, the pull-request URL is now resolved automatically, so PR-aware skills — reviewing a PR, responding to review feedback, merging — pick it up from the branch instead of requiring the URL to be supplied again each session.

- Standardize ticket-authoring doctrine across the emitting skills (#968)

  The three ticket-authoring skills now reference one consistent standard for the ticket structure. The conventions for test and documentation acceptance criteria now apply to all three skills instead of only one.

- Default to folding discovered work into the current change (#969)

  Agents are now guided to treat a ticket as a signal rather than a boundary: Work discovered mid-task that the problem requires, or that is cheap and serves the ticket's goal, folds into the current change by default. Spinning off a separate ticket now calls for a stated reason beyond the ticket's silence, and the scope decision rests with the person, not the agent.

- Frame agent-guidance changes as instructions, not accomplished behavior (#970)

  Agents composing changelog and commit entries are now instructed to describe the change to guidance rather than a modified downstream behavior that the change itself cannot guarantee.

- 🚨 **Breaking:** Disambiguate the memory-store selector and accept its displayed label (#979)

  Renames the `migrate-feedback-memories` store selector from `--store` to `--memory-store`, which accepts the project label the skill displays when listing stores, not only the path-mangled directory name. Naming a store that does not exist, or a label that two stores share, now fails with an error instead of silently completing as though there were nothing to migrate. Across the skills, `--store` now refers only to the knowledge-base store that `capture-event`, `capture-feedback`, and the `kb-*` skills write to.

- Add an action-items convention that separates asks from prose (#982)

  Agents are now instructed to end any response containing an ask with a single labelled block of action items, placed last. Agents are forbidden from embedding asks in conversational text.

  Agents are also now instructed to nest an option's reasoning beneath the option, fixing an issue where pros and cons would not be correctly indented in terminals that discard whitespace indents.

- 🚨 **Breaking:** Rename and generalize the upgrade-dependencies skill (#1003)

  Extends the dependency-upgrade guidance to any project managed by `package.json`, not just pnpm/Node projects. The guidance is now built to hold up on difficult major-version upgrades and to stay accurate as package-manager ecosystems change. The skill is now invoked as `upgrade-dependencies`; the former `upgrading-dependencies` name no longer resolves.

- Add an implement-plan skill for the implementation phase (#1016)

  Adds an `implement-plan` skill, bringing the implementation phase under the same governance the rest of the ticket lifecycle already had. An agent handed a saved feature plan is now instructed to carry it through to a finished branch: treating the ticket's acceptance criteria as the contract wherever plan and code disagree, leaving the plan itself unedited, and running the plan's own verification gates. The instructions hold whether the plan was written moments earlier in the same conversation or handed cold to a fresh session.

  The menu offered after planning now presents three options rather than four, its two implement options collapsed into a single Implement. Whether the finished work wants a review pass is now decided once there is a diff to judge, rather than before any code exists.

- Add a managed event-hook utility for Rovo config.yml (#1017)

  Adds a utility for managing a project's own Rovo hooks within a shared config that other tools also write to. Callers can add their hooks, check whether each is present, missing, or has drifted from its intended form, and remove the ones they added. Hooks, comments, and settings written by other tools are left untouched, and a config that can't be parsed is never rewritten.

- Add a personal rulebook with em-dash usage rule (#1024)

  Introduces `williamthorsen-writing-preferences`, an opt-in personal writing rulebook that instructs agents never to emit the em-dash character. Where a dash is genuinely the best choice, agents are told to write it as two hyphens (`--`); otherwise, to choose the punctuation or wording that names the relationship.

### 🐛 Bug fixes

- Treat menu omission as drop in /wrap-up (#541)

  Fixes an issue where the `/wrap-up` skill required users to explicitly drop findings they did not want to ticket. Findings the user does not select for ticket creation are now dropped silently — and still recorded in the wrap-up report and the deferred-findings artifact, so user discretion is preserved. The "Drop findings" menu action is removed.

- Stop under-recommending direct implementation (#557)

  Fixes the next-steps menu that pushed bounded single-package work to orchestration when a single review pass would have caught what mattered. Direct implementation is now recommended for that class, with two follow-up paths: direct implementation alone for changes a review pass would not improve, and direct implementation paired with a review pass otherwise.

- Raise reviewer max_turns defaults (#564)

  Mitigates the issue that reviewer agents in orchestrated runs were sometimes killed mid-investigation by `max_turns` exhaustion, forcing a full re-dispatch and wasting the prior round's work. Default ceilings now provide a 30–50% margin over observed worst-case tool-call counts.

- Prohibit `version_message` argument in update-jira-ticket (#579)

  Fixes the recurring wasted retry that agents trigger by passing a hallucinated `version_message` argument to `update_jira_issue` (and `create_jira_issue`). The `update-jira-ticket` skill now explicitly prohibits the argument.

- Restore gradient usage with skill-local pointers (#582)

  Fixes the failure of agents to use the recommendation-gradient format when presenting numbered option-style questions — including in plan refinement, merge composition, and project-guidance setup, where the format previously didn't appear.

- Remove `<pre>` from update-jira-ticket allowlist (#585)

  Removes `<pre>` from the elements permitted in `update_jira_issue` HTML payloads. Eliminates a class of opaque `INVALID_INPUT` failures that occurred when multi-line `<pre><code>` blocks contained quoted strings or apostrophes.

  Multi-line code samples are now rendered as multiple `<p><code>` paragraphs or a single `<p>` with `<br>` separators and inline `<code>`. Single-line code continues to use inline `<code>` inside `<p>` or `<li>` as before.

- Fix shellspec test suite hangs in agents package (#609)

  Fixes two indefinite-hang bugs in the agents package: the shellspec test suite (`pnpm -F agents test:sh`) hung on common developer configurations, and PR-lookup calls (`gh pr list`, `curl`) hung on stock macOS. The shell-test suite now also runs automatically as part of `nmr -F agents test` and `nmr ci`. No migration required.

- Use {platform_home_dir} for helper-script invocations (#613)

  Fixes an issue where skills and subagents looked for a helper script in the wrong location, then wasted tool calls guessing at the install path.

- Make skill tool-name references platform-portable (#619)

  Fixes the issue that Claude-specific tool names were being invoked by some skills. Skills installed for Rovo Dev now use that platform's native tool names. References to `WebFetch` are reworded tool-neutrally because Rovo Dev has no native web-fetch counterpart and web access flows through MCP servers or shell tools.

- Codify dispatch precondition for resolve-frontmatter (#626)

  Fixes a confusing failure when a subagent runs `resolve-frontmatter.sh` and the branch manifest is missing. The error now identifies the dispatcher as the party that must invoke `get-session-context` before dispatch, distinguishes that skill from a script, and points to the precondition contract documented in `artifact-conventions.md`.

- Make resolve-frontmatter work from any subdirectory (#627)

  Fixes an issue where `resolve-frontmatter` failed with a manifest-missing error when invoked from any subdirectory of the repository. The script now resolves its manifest correctly regardless of the working directory, and when the manifest is genuinely absent the error message names the absolute path that was checked.

- Make installable content paths resolve outside the monorepo (#632)

  Fixes silent failures and broken references in installed skills and subagents when run outside this monorepo. `changelog-writer` audit results from non-monorepo contexts before this fix were unverified and should be rerun.

- Skip .DS_Store and stray entries during rovodev install (#633)

  Fixes a crash in `codeassembly-agents install --platform rovodev` that occurred when the destination skills directory contained any non-directory entry, such as a `.DS_Store` file dropped in by macOS Finder. Install now skips stray non-directory entries and completes normally.

- Add update-jira-ticket pre-flight validator and rework recovery protocol (#654)

  Fixes two failure modes in the `update-jira-ticket` skill:
  - Agents repeatedly failing to update Jira tickets. A pre-flight check now catches the HTML patterns the MCP tool rejects and reports specific findings instead of opaque errors.
  - "PROBE delete me" tickets leaking into the user's backlog. Probe creation is now opt-in and carries a label for one-query JQL cleanup.

- Replace `get-session-context` skill with a bundled TS deriver (#663)

  Fixes an issue where artifact writes failed when the branch manifest had not yet been initialized. Subagents and shell scripts can now create the manifest themselves instead of depending on a separate skill to do it as a side effect.

- Tolerate unknown keys in `.agents/preferences.yaml` (#666)

  Fixes an issue where skills that read `.agents/preferences.yaml` or `~/.agents/preferences.yaml` failed when the file contained keys outside the codeassembly schema.

- Fix `&` corruption in rendered titles on bash 5.2+ (#667)

  Fixes an issue where titles containing `&` were silently corrupted when generated by the `commit`, `create-ticket`, `create-pr`, and `merge-pr` skills, so a title like `Add A & B` came out as `Add A {title} B`. Workarounds such as avoiding `&` in titles are no longer needed.

- Move user-global KB config to `~/.agents/kb.yaml` (#675)

  Fixes an issue where Rovo Dev installations of the `kb-add` and `kb-retrieve` skills resolved the user-global KB registry as empty; only Claude Code installations could read it. The user-global config path is now `~/.agents/kb.yaml` instead of `~/.claude/kb.yaml`. Users with an existing file at the old path must move it; there is no fallback.

- Tighten review-finding thresholds for genuine improvements (#679)

  Cuts review noise from style-preference Suggestions and cosmetic Warnings. Reviewers must now produce evidence that a non-defect finding (Warning, TODO, Recommendation, or Suggestion) names a real improvement over the existing code, not merely an alternative; FIXME remains exempt as a defect claim.

- Stop resolving the pr field at artifact-write time; set it only in PR-aware skills (#687)

  Fixes several issues relating to PR lookup: Lookup was being performed by numerous skills even when no remote branch or PR existed; lookup failed for Bitbucket repos when API credentials were not found, even MCP server was available to perform the lookup.

  Writing an artifact no longer triggers a network PR lookup, so artifact writes are faster and no longer depend on transport availability. In MCP-only Bitbucket environments, this removes a misleading credentials-failure message that previously appeared on nearly every write.

- Keep change-summary ledes outcome-shaped (#688)

  Revises the guidance on writing change summaries for documentation changes, instructing agents to describe what readers of the doc will do or know differently, instead of restating what the page says. This guidance applies across the changelog, commit, and merge flows alike, and headlines should now lead with the reader-facing outcome rather than a list of what changed.

- Forbid interactive UI controls when prompting the user (#692)

  Fixes an issue where coding agents would sometimes pop up an interactive picker for multiple-choice and clarifying questions instead of asking them in plain text. Agents are now directed always to present these questions as numbered text option lists, consistently across the supported agent platforms.

- Self-anchor agents helpers at the git repo root (#703)

  Fixes the agents bundled helpers so they work correctly when run from any subdirectory of a repository, not just the directory where the session started. Running a helper from a subdirectory no longer leaves stray `.agents/` directories behind there, and configured project preferences are now honored wherever the helper runs.

- Give the lede pipeline authority to cut supplied mechanism (#708)

  Strengthens agent guidance to fix an issue where implementation detail could leak into the headline section of a generated change summary or PR description, even though that section is meant to carry only the outcome. Detail-heavy changes should now result in a clean headline. A final-review pass has been added to ensure more reliable results.

- Reframe legacy finding-ID rule to prevent ID collisions (#712)

  Fixes a case where two findings in the same code review could be given the same reference number, so a bare reference like "T1" was ambiguous about which finding it meant. Every finding in a review now carries a distinct reference, and a citation points to exactly one finding.

- Drop branch-cleanup advice and deletion-status fields from merge output (#722)

  Fixes an issue where the completion output and saved record after a GitHub PR merge drifted off the merge result, appending unrequested local-branch cleanup steps and reporting branch-deletion statuses that only restated the deletion choice the user had already made.

- Resolve review spec source by recency with an explicit override (#753)

  Fixes an issue where branch and pull-request reviews could flag already-specified work as unplanned or off-spec, because they graded the implementation against a ticket snapshot frozen at planning time even after the ticket had moved on. Reviews now grade against whichever copy of the ticket is more current — the live remote issue or the local snapshot — and each review states which copy it used and when that copy was last updated. A new `--spec-source=remote|local` option lets a reviewer override that choice when they know which copy is authoritative.

- Exclude top-level skills/_partials/ from skill installation (#788)

  Fixes the issue where installing skills left a stray `_partials` directory in the target skills tree.

- Expand templated script paths in installed subagents (#797)

  Fixes an issue where an agent following an installed subagent's instructions could not run a helper script the subagent named, because the named path pointed nowhere; the scripts now resolve to runnable, absolute paths. Separately, orchestrated commits no longer occasionally ship without the configured commit-title prefix.

- Repair collaboration skill's mistake-recording step (#805)

  Fixes an issue where an agent following the collaboration skill's mistake-recording step failed to record the correction, so feedback captured right after a skill's guidance proved inadequate was silently lost. Such skill-caused mistakes are now tagged so they can be recalled together when deciding which skills to revise.

- Require an explicit --store on every capture-event call (#806)

  Fixes an issue where recording an event with `capture-event` could silently file it in the default knowledge base whenever the destination store was left unspecified, misfiling events that should have gone elsewhere. Naming the destination with `--store` is now required: omitting it refuses the capture and reports the available stores and which one is the registry default. The registry default is still reachable, now by naming it explicitly with `--store @default`.

- Stop reviewers emitting self-disqualifying findings (#804)

  Fixes an issue where code reviews surfaced findings that disqualified themselves, such as a recommendation hedged with "no action needed in this change" or a suggestion gated on a condition that isn't currently met. Reviews now carry only findings the author can act on in the change under review.

- Gate kb-add's registry default behind an explicit @default sentinel (#814)

  Fixes an issue where `kb-add` silently wrote a note to the registry's default knowledge base when no destination was named. With no `--kb` flag and no surrounding `.kb/` directory, `kb-add` now refuses and lists the registered knowledge bases instead of guessing; the registry default is reachable only by passing `--kb @default`. The same guardrail applies to `kb-curate`.

- Stop --retag from bumping updated for curatorial tag edits (#823)

  Fixes an issue where retagging a knowledge-base note with `kb-edit --retag` updated the note's last-changed timestamp. A tag cleanup is curatorial, so it no longer makes a record read as more recently changed than it actually is. The `kb-edit` skill also now spells out which editing operations count as a substantive change and which leave the record's recency untouched.

- Write kb-add assertions under content/assertions (#819)

  Notes added with `kb-add` now land in their correct location within the knowledge base instead of at its root, where misfiled notes fell outside the organized content tree. `kb-add` files each assertion under `content/assertions/`, and the `--folder` flag now names only the topic to file it under, rather than the full path.

- Scope kb-retrieve recall to the configured note set (#829)

  Fixes an issue where searching with `kb-retrieve` could return markdown files that aren't notes, such as a top-level README or a draft under an excluded path, even though the rest of the toolchain never treats them as part of the knowledge base. Searches now return only the notes the knowledge base declares, the same set the `kb check` command validates against.

- Prune stale files on install (#836)

  Fixes an issue where `install` left behind previously installed files whose source had since been deleted, so obsolete skills, subagents, scripts, and guidance could keep turning up where agents would discover and load them. Installing now removes these stale files; ones the user has modified are preserved unless `--force` is passed, and `--dry-run` previews the removals.

- Make a no-findings review a valid, full-score result (#838)

  Fixes a pattern where code reviews padded a clean change with low-value findings and then docked its score to match. A change with nothing to fix now earns a full score, and the review reports no findings rather than manufacturing some. Findings of every severity now move the score, closing a gap where the lowest-severity ones piled up without affecting it.

- Remove dangling owned symlinks during uninstall (#844)

  Fixes an issue where uninstalling left behind broken symlinks the tool had installed whose source file no longer existed, instead of removing them. A managed symlink whose target has changed is also now removed during uninstall rather than left in place, so clearing it no longer requires a force flag.

- Wire comment-discipline into respond-to-review (#845)

  The `respond-to-review` skill now directs the agent to apply `comment-discipline` when it edits code to implement an accepted finding, so comments describe what the code does rather than narrating the change, restating the reviewer's concern, or citing the finding that prompted the edit.

- Deploy a subagent's injected skills with sync (#900)

  Fixes an issue where deploying a subagent declaring a skill but not declaring that skill as a dependency could leave it pointing at a skill that was never installed. The skills a subagent injects at runtime are now automatically treated as dependencies and deployed when it is synced. An injected skill that does not exist in the library now fails the sync with a clear not-found error instead of being silently skipped.

- Skip support directories with no installable files (#903)

  Fixes an issue where `install` could abort partway through when a skill support directory contained nothing installable, such as a directory holding only a stray `.DS_Store`. These directories are now skipped, and the install completes normally.

- Declare cross-artifact runtime dependencies (#908)

  Fixes an issue where a skill installed on its own, without the other skills or subagents it invokes, would fail at runtime when it tried to call one that wasn't installed. Installing a skill now also installs the ones it invokes. Within a skill, references to the skills it invokes now render with the command prefix of the active agent tool rather than a fixed slash.

- Prevent create-ticket from mis-associating backlog tickets (#928)

  Fixes an issue where creating a backlog or follow-up ticket while working on a branch that already owned a different ticket overwrote the branch's ticket link and recorded the branch's id in the new ticket's saved files.

- Attribute migrated feedback events to their origin project (#942)

  Fixes an issue where migrating per-project feedback lessons into the shared knowledge base attributed each lesson to the migration run rather than the project it came from, so unrelated lessons were miscounted as a single recurring one. Migrated lessons are now attributed to their origin project.

- Dedup migrated memories by topic, not session id alone (#949)

  Fixes an issue where migrating feedback memories could permanently discard a memory whose lesson had not been captured anywhere else. A memory is now removed only once the knowledge base genuinely holds its lesson.

- Render self-referential and cross-skill invocations per harness (#957)

  Fixes an issue where a skill command named in a skill's or subagent's prose (its own command or a sibling skill's) rendered with the wrong prefix on harnesses other than Claude. Separately, a skill that only names another skill in passing no longer drags that named skill into the deployment.

- Inline output-shaping specs so skills cannot improvise them (#980)

  Addresses malformed next-steps menus and option-style questions: dropped numbering, a recommendation that didn't match the top-rated option, and menus that never appeared at all. Skills presenting these blocks are now instructed to build them from formatting rules the skill states directly. A companion rule directs that any shared instruction an agent must reproduce be stated in the skill that uses it, while material it only consults stays in a linked reference.

- Support events from a harness that exposes no session id (#981)

  Fixes an issue where agents running on a harness that exposes no session id could not capture events at all. Events already stored without a session id can now be marked as addressed, retagged, or rated for impact, so an event whose problem has since been fixed no longer resurfaces as a live candidate on every recall.

- Carry comment discipline in every agent that writes comments (#983)

  Fixes an issue where agents wrote source comments that argued the change to a reviewer, piled on counterfactuals, or narrated the code's history. Every agent that writes or judges a comment is now instructed on what belongs in one, including the orchestration agents, which previously carried no comment standard at all. The instruction now governs comment text wherever an agent writes it, including a replacement comment proposed inside a review finding. Reviews themselves are held to a narrower bar: They may ask for a comment only when it would record a constraint the code cannot show.

- Recommend refine-plan only when decisions remain unsettled (#990)

  Fixes an issue where agents frequently recommended a `refine-plan` pass on plans whose decisions had already been settled during design. Agents are now instructed to recommend the pass only when a decision the plan depends on is still unsettled, and to name that decision in the recommendation itself.

- Remove the visualization hooks that logged an error on every prompt (#995)

  Fixes an issue where submitting a prompt from a repository subdirectory logged a spurious "No such file or directory" error, cluttering the logs and chat history.

- Sweep ticket and plan for missed decisions before saving (#1015)

  Fixes a gap where tickets and plans could be saved without what the design conversation settled (rejected alternatives, agreed constraints and scope boundaries, edge cases, success criteria), leaving users to ask for a completeness pass by hand after the artifacts were already presented as done. Agents running `design-and-plan` or `plan` are now instructed to check both artifacts against the conversation before saving and to fold in whatever is missing, reporting the amendments without reopening approval. `design-and-plan` is also instructed to offer the remote-issue update after this check rather than before it, and only when the refined ticket differs from what the issue already carries.

- Rebuild post-review next steps on the reviewer/author role model (#1020)

  Fixes the issue that agents were offering inappropriate next steps (such as redesign or replanning) after a code review. Agents are now instructed to offer only the steps of handing findings to the author, addressing findings directly, or updating a misaligned ticket or PR description. The offered choices are fitted to where the review began, so a pull-request review and a local-branch review present different options for routing the findings.

### 🏗️ Internal features

- Migrate label-map schema reference to release-kit (#530)

  Generated `.meta/label-map.json` files now reference the release-kit-hosted JSON schema in place of the codeassembly-hosted URL, and the `internal` commit type maps to the `internal` label (renamed from `utility` to align with release-kit's preset). Existing label-map files keep validating without changes: the previous schema URL points at an immutable git tag that continues to resolve.

- Add an emit-event skill helper and lifecycle event envelope v0 (#998)

  Skills can now emit session-lifecycle events (a run's progress, an artifact written, input requested or received, a pull request created) to a live, per-session log, so a watching surface can read it and show what a session is doing as it runs. Emission never blocks the calling skill and cannot fail from its side, so a telemetry problem never interrupts or alters the run being observed.

- Instrument review-branch, respond-to-review, and create-pr with lifecycle events (#999)

  The three most-used interactive skills (branch review, responding to review, and PR creation) are now instructed to emit lifecycle events throughout a run, so a watching surface can render what a session is doing as it works. The skills are instructed to treat emission as best-effort, so it never blocks or changes the work it observes.

- Add a managed hook-entry utility for Claude Code settings.json (#1011)

  Adds the ability to install CodeAssembly's own hook entries into Claude Code's settings file, check whether they are present, and remove them again. Installing is safe to rerun and brings a drifted entry back into line, and removal reaches entries left behind by earlier versions.

- Emit session-lifecycle events via harness hooks (#1021)

  Session lifecycle is now visible on both the Claude Code and Rovo Dev harnesses. A session appears the moment it opens, no longer staying invisible until its first tracked activity, and is marked ended when it exits or switches away rather than lingering as idle. Each turn boundary (a prompt submitted or a response finished) is now reflected as it happens, so the waiting-on-user state no longer rides an unreliable signal.

### ♻️ Refactoring

- Unify Jira-style ticket ID extraction across skills (#529)

  Aligns the two ticket-ID extraction implementations (`get-ticket-id` Bash script and `get-session-context` zero-Bash spec) on a single canonical contract: case-insensitive `[A-Za-z]{2,}-[0-9]+`, first occurrence wins, uppercased on output. Trailing `.N` sub-ticket suffixes and `-description` slugs are tolerated in input but excluded from the canonical ID by greedy-digit boundary behavior. Author- and scope-prefixed branches (`wt/MAC-130`, `wthorsen/MAC-130`) and mixed-case inputs (`wt/compPlaN-795`) now produce identical, uppercased IDs from both extractors. The shared contract lives at `_data/ticket-id-extraction.md` and is cited from both consumer skills.

- Remove duplicated rules from shared AGENTS.md (#547)

  The shared agent-guidance file is trimmed to remove two rules whose actions only the main agent performs — the PR test-plan rule and the insight-recording rule. Both rules remain enforced inside their owning skills (`create-pr`, `summarize-change`, `merge-pr` for PR test plans; `wrap-up` for insights); behavior is unchanged.

- Stop duplicating work-type tiers in commit/SKILL.md (#551)

  The `commit` skill no longer enumerates work-type tier membership inline; tier membership is now sourced exclusively from the canonical taxonomy. Tier glosses (consumer-facing, not consumer-facing, tooling and supporting work) are preserved so dependent prose in the same skill remains self-supporting. Type assignments are unchanged.

- Emit complete YAML frontmatter from resolve-frontmatter.sh (#604)

  Skills and subagents authoring artifacts no longer compose YAML frontmatter by hand: `resolve-frontmatter.sh` now emits the complete frontmatter, which callers prepend verbatim. The `_partials/frontmatter-via-script.md` partial is removed. Existing `--format json` callers are unchanged.

- Consolidate acceptance-criteria scaffold into a partial (#691)

  The `create-ticket`, `align-ticket-with-implementation`, and `design-and-plan` skills now generate acceptance criteria in one consistent format: Must/Should/Nice-have tiers with checkbox items, omitting any tier that has no items. Tickets created with these skills no longer carry a "Fix lint" criterion.

- Deduplicate filesystem-existence and type-guard helpers (#700)

  Consolidates the duplicated filesystem-existence checks and the repeated error and plain-object type guards into shared helpers, so each behavior now has a single definition rather than near-identical private copies that could drift apart. Previously these copies silently disagreed on which errors meant "absent" — some re-threw permission errors while others swallowed them — and which copy you happened to edit decided the behavior; that choice is now deliberate and documented per caller.

- Deduplicate the isRecord type guard across factory and run-core (#707)

  Consolidates a duplicated type guard onto a single shared definition per package. The unified guard also rejects malformed array data, so such data can no longer surface bogus reviewer names in the rendered run visualizations.

- Rename @codeassembly/kb-core to @codeassembly/kb (#726)

  Renames the knowledge-base foundation package from `@codeassembly/kb-core` to `@codeassembly/kb`; code that depends on it should update its import to the new name. The registry loader for `kb.yaml` is also renamed, so in-repo callers should switch to the new loader and its return type.

- Redesign the record taxonomy around a stored recordType discriminant (#742)

  Settles the knowledge-base record taxonomy ahead of publication: Each record now declares whether it is an assertion or an event, instead of having that type guessed from its other fields, so a misfiled record can no longer be silently treated as the wrong kind. A store's `.kb/schema.yaml` must now declare its record-type vocabulary in the new single-list form; the older two-level and flat shapes no longer load and fail with a clear error. The `capture-event` skill no longer accepts `--type` or `--correction` and records a plain event, and the `--type` label on `kb-add` is now optional. Recall now groups repeated events by repository.

- Replace js-yaml with the yaml library (#743)

  Consolidates all YAML parsing on a single library, removing a redundant YAML dependency that overlapped with it.

- Remove the unused immutable record-type schema flag (#765)

  Removes the `immutable` field from the record-type schema in `.kb/schema.yaml`. The field was never enforced, so its presence implied a write-once guarantee that authors never actually had. A schema that still declares `immutable:` keeps loading, with the key now ignored rather than rejected.

- Consolidate duplicated parseTagList and readAll helpers (#781)

  Consolidates two duplicated internal helpers onto single shared definitions. Both helpers also gain direct unit-test coverage they previously lacked.

- Rename PlatformConfig dir-name fields to *DirName (#801)

  Renames the platform's directory-name fields to distinguish them from resolved-path fields.

- Set the shell-conventions rulebook to skill-only delivery (#916)

  Shell-script conventions no longer load into every agent session's standing guidance. They now surface only on demand, keeping that guidance out of the context of sessions that aren't writing shell scripts.

- Narrow resolveClosure to SourceResolver only (#941)

  Consolidates the internal artifact-resolution API on a single calling convention.

- Route the assertion write commands through KbAssertion (#959)

  kb-add and kb-edit now enforce the same assertion contract as the rest of the knowledge-base pipeline, so a note that doesn't conform is refused up front with a specific reason instead of slipping through to a late, generic validation failure.

- Replace rule engine with a type-blind vault-integrity layer (#961)

  Refocuses `kb check` on cross-note integrity instead of per-note frontmatter validation: it now flags wikilinks that resolve to no note and note basenames shared by two or more notes. A duplicate basename is now reported once per vault, rather than once per link that references it.

  The per-store schema override is gone: `kb create` no longer writes `.kb/schema.yaml`, any existing file is ignored, and the record types are now fixed rather than configurable per store. When validation fails, `capture-event` now reports plain error messages.

  For `@codeassembly/kb` consumers, the `@codeassembly/kb/rules` and `@codeassembly/kb/schema` subpaths are removed, and a new `@codeassembly/kb/vault-integrity` subpath is added.

- Route the capture-event add path through KbEvent (#966)

  Amending a captured event no longer reorders its unchanged frontmatter fields.

- Give the store's on-disk layout a single owner (#992)

  Consolidates a knowledge base's on-disk layout (its metadata directory and its note tree) behind a single source of truth that the rest of the codebase reads from, so moving any part of the layout can no longer leave other code pointing at the old location. Previously these conventions were duplicated, and a single drift could silently disable an event store's immutability guarantee. Separately, removes a source of intermittent failures in the agents test suite.

- Separate the smoke-test code from the bundle build tooling (#996)

  Building the skill-helper bundles no longer creates temporary directories or a throwaway git repository. The build now does only build work, rather than also standing up smoke-test fixtures.

- Remove client-side event-immutability enforcement (#997)

  `capture-event --amend` now rewrites an event in place whether or not it has been pushed; the `--allow-pushed` override flag previously needed to amend a pushed event is removed. To correct an event that may already have been shared, agents are now instructed to append a superseding event with `kb-update-events --add-addressed-by` rather than rewrite it.

### 🧪 Tests

- Add edge-case tests for artifact-frontmatter YAML emission (#618)

  Closes three edge-case coverage gaps in artifact-frontmatter YAML emission: canonical field ordering, the bare-colon quoting boundary, and embedded single quotes in list elements.

- Pin --kb resolution for a single-entry default registry (#698)

  Adds a regression test covering `kb-add`'s `--kb` selection against a registry that holds a single knowledge base marked as the default.

- Use full timestamps in test fixtures, not bare dates (#826)

  Test fixtures now seed date fields with full-precision UTC timestamps, the same form real notes carry, instead of bare day-only dates that no writer actually produces. Fixtures that deliberately exercise legacy day-only date parsing and validation keep their bare dates.

- Rationalize install-command tests onto fixtures to remove timeout flakes (#870)

  Shrinks and streamlines install-command tests to avoid intermittent timeout failures that surfaced unpredictably under parallel-worker load.

- Run real-install tests only as a deliberate integration step (#917)

  Fixes a testing issue where unit test runs in the agents package could intermittently fail when a real content-library install runs long under load and overruns the test timeout. The real-install tests responsible now run only on demand, as a deliberate integration step invoked with `nmr test:integration`.

### ⚙️ Tooling

- Exclude generated files from Prettier formatting
- Allow test:sh to run selected shellspec tests (#610)

  The `test:sh` script in `@codeassembly/agents` now accepts positional arguments and forwards them to `shellspec`. Callers can run a single test file, a subset of files, or apply shellspec flags such as `--example PATTERN`, instead of always running the full suite.

- Migrate build to nmr-compile and give mcp an entry point (#1001)

  Building the monorepo's TypeScript packages is now a single compile step that emits both JavaScript and type declarations, so the separate typings pass and a repo-local build script are both gone. When the MCP server is started before the build has run, it now reports that the build output is missing instead of failing with a cryptic module-resolution error, and when a package's command-line tool fails to start, it now reports the real cause instead of always advising a rebuild.

## 0.2.0 — 2026-05-04

### 🎉 Features

- Update run-index.json incrementally during parallel review (#69)

  Updates the orchestrate skill's review-cycle module and the factory visualization to support incremental `run-index.json` writes at every state transition during the review cycle. Adds per-phase `startedAt`/`completedAt` timestamps, an iteration-level structure for `parallelReview`, and fixes a phase-inference bug where `isPhaseEvaluated()` conflated "data present" with "phase completed."

- Add rich summary sections to orchestrated run output (#88)

  Expands the Phase 5 (Summary) template in the orchestrate skill with three new sections — "What was built", "Insights", and "Deferred items" — that capture interpretive, ephemeral content previously lost when orchestration conversations ended. Adds an instruction for the orchestrator to present the same rich summary in conversation, matching the artifact.

  Also adds an instruction for the orchestrator to present the same summary in the conversation after writing the artifact.

- Add post-session wrap-up skill (#95)

  Add a `/wrap-up` skill that provides post-session housekeeping — detecting session type, identifying deferred items and discoveries, presenting a tailored checklist, and delegating to existing skills after user confirmation. Integrate it as a prompted Phase 6 in the orchestration engine.

- Refine wrap-up: numbered findings, action menu

  Replace the checklist format with an inventory of prefixed, numbered items (fixme F1, todo T1, insight I1, etc.) and a numbered action menu, making it easy to see proposed actions and give per-item instructions.

- Migrate orchestrator to MCP and v3 events (#133)

  Rewrite orchestrate SKILL.md and review-cycle module to drive run state via MCP tool calls (init_run, emit_event, register_artifact, complete_run, get_run_state) instead of direct JSON file reads/writes. Replace all run-index.json state writes with emit_event calls, replace artifact array management with register_artifact calls, and replace final status write with complete_run.

  Add get_run_state calls at 5 decision points in the review cycle for cumulative state decisions with MCP-unavailable fallback. Formalize strict subagent return contracts across all 7 subagent files — omitting fields or unrecognized values now cause phase failure with no fallback parsing. Add v3 event-sourced format specification to artifact-conventions.md documenting all 13 event types, the run-log.jsonl format, and the new run directory layout.

  Extract the repeated `get_run_state` fallback clause (6 occurrences across SKILL.md and review-cycle.md) into a single policy statement in each file's preamble section. Remove the duplicate version-mapping sentence from artifact-conventions.md's v3 backward compatibility subsection. Add a reader note at the top of the v2 Schema section directing to the v3 section for new runs.

  Run directories are now stored at `.ai/runs/{ticketId}/{runId}/` instead of `.ai/runs/{runId}/`. When no ticket ID is provided to `init_run`, one is auto-generated in the format `{YYYYMMDD}-{4 hex chars}`.

- Add --mode=lite to orchestrate-dev skill (#143)

  Adds a new `--mode=lite` preset to the `orchestrate-dev` skill, positioning it between `vibe` (fast + lenient) and the default (balanced). Lite mode skips architecture and planning phases for speed but enforces low approval/budget thresholds with up to 2 review rounds, enabling meaningful fix cycles that `vibe` mode cannot provide.

- Add /refine-plan skill for plan review and refinement (#159)

  Adds a `/refine-plan` skill that performs a single review-and-revise round on saved implementation plans, checking for completeness (decision gaps the coder would fill) and correctness (factual accuracy against the codebase). The skill dispatches two new subagents — `plan-reviewer` for analysis and `plan-reviser` for incorporating findings and user answers into a refined plan.

- Replace timestamp prefixes with sequential counters on run artifacts (#170)

  Replaces the `{file-timestamp}` prefix on orchestrated-run artifact filenames with a two-digit sequential counter (`{NN}`), so artifacts sort by creation order instead of sharing an identical timestamp. All four orchestration documentation files are updated: the engine skill, the review-cycle module, the artifact conventions reference, and the save-artifact skill.

  Model: claude-opus-4-6
  Workspaces: agents

- Make review fan-out mode-aware and remove lite mode (#203)

  Thread `aspect_reviewers` through the mode cascade so modes control review fan-out, and remove `--lite` mode (superseded by #199 auto-sizing).

  orchestrate-dev: Remove lite mode argument, preset column, and pipeline section. Add `aspect_reviewers` row to mode preset table — vibe sets all to `false` (deactivated), default/strict use `—` (file-pattern defaults). Use `excluded` for phases not in pipeline to disambiguate from `—`.

  orchestrate: Remove lite from wrapper reference. Add `{aspect_reviewers}` to review-cycle context preparation, derived via shared conversation context.

  review-cycle: Add `{aspect_reviewers}` to inputs table. Replace preferences.yaml activation lookup with two-step resolution (override then file-pattern default). Make aspect-code-reviewer dispatch conditional. Add key-to-reviewer mapping annotations.

- Replace orchestration mode system with effort system (#206)

  Replace `--mode=vibe|lite|strict` with `--effort=low|medium|high` across the orchestration system. Effort defines a ceiling on permitted investment — the orchestrator right-sizes to the task; the effort level determines how far it is allowed to go.

  Key changes:

  - Rewrite orchestrate-dev/SKILL.md with effort presets, resolution cascade, piggybacking rule, and deferred-item handling. Single pipeline replaces per-mode variants.
  - Revise finding scheme from per-category severity names to canonical criticality levels (high/medium/low/none). Max-severity-wins replaces quantity-based aggregation.
  - Add `effort`, `approvalThreshold`, `budgetThreshold` to run-core types, Zod schemas, event-folder, and all three parser paths (v1/v2/v3).
  - Remove `fixLowFindings` field and `--fix-low`/`--no-fix-low` CLI aliases entirely — no consumers remain.
  - Update orchestrate/SKILL.md and orchestrate-review/SKILL.md with effort references.
  - Update all factory and MCP fixture/test construction sites for new type shape.

  Model: claude-opus-4-6
  Workspaces: agents, factory, mcp, run-core

- Create sprite-loading infrastructure for catwalk (#228)

  Replaces the catwalk visualization's geometric primitives (circles + text for station agents, rectangles + text for the orchestrator) with pixel art sprites loaded from PNG sprite sheets. Introduces a sprite loading/caching module, placeholder SVG sprite sheet assets, a Vite static import mapping layer, and refactors both actor classes to render via `Animation` + `GraphicsGroup`.

- Add artifact-write safeguards to subagent prompts (#229)

  Adds four independent safeguards to prevent subagents from exhausting their turn budgets before writing artifact files. Changes span all 10 subagent definitions, the orchestrate SKILL.md turn-budget table, and the review-cycle.md dispatch calls — 12 markdown content files in total.

- Create find-orchestration-savings skill to identify token waste (#232)

  Add a `find-orchestration-savings` skill and supporting infrastructure for analyzing completed orchestrated runs to identify token waste, suggest efficiency improvements, and surface resource misallocation. Extends the run-log event schema with optional usage metrics (`tokens`, `toolUses`, `durationMs`) on four event types and folds them into `CanonicalRunStatus`. The savings analyzer is auto-triggered on Haiku during Phase 5 of the orchestrate pipeline.

  Model: claude-opus-4-6
  Workspaces: agents, run-core

- Add design-and-plan skill for interactive design + planning (#234)

  Adds a new `design-and-plan` skill that provides an interactive, multi-phase workflow for turning a task into a well-defined ticket and an actionable implementation plan. The skill guides the user through understanding, design convergence, ticket refinement, plan generation, and artifact saving — producing two artifacts (a refined ticket and an implementation plan) before stopping.

- Use plan provenance and trust level when calibrating orchestration effort (#265)

  Adds provenance headers to plan artifacts and trust-tiered phase skipping to the orchestration pipeline. Plan-producing skills (`design-and-plan`, `plan-orchestrable-steps`, `refine-plan`) now emit YAML frontmatter identifying the authoring skill, creation timestamp, and codebase state. The orchestrator parses these headers, scores trust (high/medium/low), and adjusts the pipeline — skipping redundant architecture and planning phases for trusted plans.

- Wire up usage metrics for savings analysis (#275)

  Wires up the existing `run-core` usage metrics infrastructure end-to-end so that the orchestrate skill and review-cycle module emit token-based usage data on all completion events, and the savings analyzer prefers those metrics over timestamp-derived duration for cost comparisons.

- Add bb-pr-inline-comment skill (#276)

  Adds a new `bb-pr-inline-comment` skill that posts inline comments on Bitbucket pull requests anchored to specific file paths and line numbers via the REST API. The skill consists of a SKILL.md documentation file and a companion shell script that handles auto-detection of workspace, repository, and PR ID from the git context, with three-tier authentication (bot credentials, API token env var, macOS keychain).

- Add variable naming conventions (#284)

  Creates a `_data/naming-conventions.md` reference file with four variable naming rules (no abbreviations, unit-of-measure suffixes, verb-led function names, boolean prefixes). Wires it into the `code-patterns` skill and add `code-patterns` to the orchestrated-coder's skill list so the coder agent follows these conventions during implementation.

- Show waiting-for-input state in factory visualization (#292)

  Adds end-to-end visibility for when an orchestrated run pauses for user input (permission prompts, elicitation dialogs, idle prompts). New `waiting_for_input` and `input_received` events flow through run-core's event log and Zod schemas into the canonical status model. The factory catwalk visualization derives a `waiting` state for the orchestrator, rendering a concerned animation at reduced opacity. Claude Code hooks detect input-waiting states and emit events to the run log automatically.

- Add plan provenance to save-plan and refinedBy field (#317)

  Adds provenance recording to `/save-plan` and introduces a `refinedBy` field in plan provenance to separate authoring origin from refinement processing. Updates `/refine-plan` to always produce `refinedBy: refine-plan` (including for plans with no prior provenance), and extends the orchestrate trust evaluation with a "refinement-elevated" classification capped at medium trust.

- Add next-steps resumption prompt to plan-producing skills (#329)

  Adds a standardized next-steps resumption prompt to the three plan-producing skills (`design-and-plan`, `refine-plan`, `save-plan`). Creates a shared `_data/next-steps-after-plan.md` reference file that defines the canonical format — three options (Refine plan, Orchestrate, Implement directly) with `▶`/`·` markers, "(recommended)" label, platform-agnostic skill invocation syntax, and priority-ordered recommendation rules. Also adds a conditional ticket-update prompt to `refine-plan`.

- Add ticket compliance checking to review-change skill (#331)

  Adds optional ticket compliance checking to the `review-change` skill. When a ticket is available (via explicit argument or auto-resolved from the artifact directory), branch-scope reviews now include a "Ticket compliance" section that maps acceptance criteria to implementation status. A new shared data file `_data/next-steps-after-review.md` defines the format and recommendation rules for a conditional post-review next-steps prompt.

- Add update-project-guidance skill (#349)

  Add the `update-project-guidance` user-invocable skill to the agents package. The skill generates or refreshes `.agents/PROJECT.md` for any repository through a 3-phase process: discover codebase sources, classify findings by scope (project-specific vs general), and produce a concise project guidance file with interactive review before writing.

- Add numbered options and context-clearing to next-steps prompts (#355)

  Replaces `▶`/`·` markers with numbered options, emojis, and bold recommended labels in both `_data/next-steps-after-plan.md` and `_data/next-steps-after-review.md`. Adds per-option context-clearing guidance and `~/`-relative path formatting. Updates inline example blocks in consuming skills (`design-and-plan`, `refine-plan`, `save-plan`) to match the new format.

- Add staleness and relevancy check to design-and-plan skill (#356)

  Add a heuristic-gated staleness and relevancy check to the `design-and-plan` skill. When a ticket may be out of date (last updated > 3 days ago and > 5 commits since), the skill prompts the user before running the check. Two override arguments (`--check-staleness`, `--skip-staleness`) provide explicit caller control.

- Add assess-ticket skill and extract shared ticket resolution (#359)

  Add a standalone `assess-ticket` skill that evaluates a ticket against the current codebase across three dimensions — drift, relevance, and progress — each producing a constrained enum verdict with traffic-light emoji and supporting evidence. Extract the ticket-source resolution table (previously duplicated in `design-and-plan` and `review-change`) into a shared `_data/ticket-source-resolution.md` reference with a new auto-resolve path that derives tickets from the branch name and environment.

- Add shared complexity rubric and quick-fix pass to wrap-up (#362)

  Adds a shared four-level complexity classification rubric (`_data/complexity-classification.md`) and integrates it into three consuming skills: `wrap-up` gains a quick-fix pass that lets agents apply trivial/mechanical fixes immediately, and both `next-steps-after-plan` and `next-steps-after-review` now reference the shared rubric instead of inline prose criteria.

- Add people-report skill (#365)

  Adds a new shared `people-report` skill that generates HR analytics reports (headcount, attrition, diversity, org health) from user-provided employee data. The skill accepts CSV or tabular data in any format, infers column meanings adaptively, and produces structured markdown reports.

- Add PROJECT.md staleness check and agent launchers (#367)

  Adds shell scripts that check whether `.agents/PROJECT.md` is out of date before launching an AI agent session. A staleness heuristic counts meaningful commits since PROJECT.md was last modified, filtering out commits that only touch package manifests and lock files. Launcher scripts for Claude Code and Rovo Dev run the check and then exec into the respective agent command with all arguments forwarded. An installer symlinks the scripts into a directory on PATH.

- Add severity to legacy findings (#369)

  Replaces the flat `L{n}` legacy finding category with severity-tagged IDs using a `-L` suffix (`F3-L`, `W2-L`, `T1-L`, etc.) across all review-producing skills and agents. Legacy findings now carry the same severity letter as their non-legacy counterpart, sharing the numbering sequence with author findings of the same letter.

- Add complexity classification to assess-ticket and as standalone skill (#371)

  Adds a fourth dimension (complexity) to assess-ticket alongside drift, relevance, and progress. Complexity uses a size scale (⚪/🟢/🟠/🔴) rather than the concern scale of the other dimensions, classifying tickets as trivial, mechanical, involved, or architectural using the existing 4-level rubric.

  Creates `/classify-complexity` as a standalone user-invocable skill with richer output (Scope, Drivers, Risks sections). Both skills reference the shared rubric in `_data/complexity-classification.md` but define their investigation processes independently.

- Skip complexity assessment when progress is complete (#373)

  When the `assess-ticket` skill runs in mode `all` and the progress verdict is `complete`, the complexity investigation is now skipped and its output section omitted. Two locations in the skill definition were updated: the investigation step (to skip the work) and the output step (to omit the section).

- Prompt for next steps after non-baseline assessment verdicts (#375)

  Adds a follow-up action prompt to the `assess-ticket` skill that presents numbered actions when any assessment verdict is non-baseline. Actions are grouped by type (♻️ update, 🏁 close, 💬 comment) and the user selects by number.

- Require tests with code changes across orchestration pipeline (#380)

  Adds targeted guidance to six existing files across the agents content directory so that every layer of the orchestration pipeline enforces test-accompaniment for code changes. The `testing-conventions` skill defines the canonical rule and narrow carve-outs; `design-and-plan` requires test criteria in ticket and plan acceptance criteria; `orchestrated-planner` includes test coverage in step design principles; `orchestrated-coder` mandates writing tests as part of the deliverable; and both `orchestrated-reviewer` and `aspect-test-reviewer` verify acceptance criteria are satisfied, with F-level classification for unmet test requirements.

- Allow commit prefixes to be configured for user and for repo (#387)

  Replaces hardcoded `{workspace}|{WORK_TYPE}:` prefix assembly across agent skills with a deterministic bash script (`describe-change.sh`) that resolves the correct prefix for each context (commit, ticket, PR) from user and project preferences. Extends the agents CLI installer to deploy scripts alongside skills, and updates all consuming skills and the `orchestrated-coder` subagent to call the script instead of constructing prefixes from prose rules.

- Add guidance file install, uninstall, and status support (#389)

  Adds guidance files as a new content type in the agents CLI. Shared guidance (`~/.agents/AGENTS.md`) installs unconditionally before platform detection, and per-platform shims (`~/.claude/CLAUDE.md`, `~/.rovodev/AGENTS.md`) install inside the per-platform loop alongside skills and subagents. All guidance files are tracked in the manifest with drift detection, and supported by the install, uninstall, and status commands.

- Improve outcome-first guidance across change-summary & commit skills (#406)

  Establishes outcome-first writing as a consistent convention across change summaries, commit messages, and condensed branch descriptions, ensuring agents lead with what a change accomplishes rather than how it was implemented.

- Add project guidelines reading to 9 subagent definitions (#408)

  Ensures all codebase-touching subagents read CLAUDE.md and .agents/PROJECT.md as the first step of their process, closing the gap where 9 of 11 agents operated without project context.

- Add GitHub label application to create-ticket skill (#410)

  Enables the `create-ticket` skill to automatically apply GitHub labels for scope and work type when creating issues, using a repo-level mapping file generated by release-kit. Also adds a `platform` field to the preferences/manifest pipeline so skills can distinguish GitHub from Bitbucket repos.

- Rationalize PR creation skills with platform-specific delegates (#411)

  Restructures PR creation into a single user-facing orchestrator (`create-pr`) that delegates platform-specific API calls to internal skills (`create-gh-pr`, `create-bitbucket-pr`). Adds structured YAML frontmatter to `summarize-change` output, enabling downstream consumers to read scope, type, and title without parsing markdown. Retires `prepare-pr`, whose responsibilities are now absorbed by the orchestrator and delegates.

- Adopt release-notes voice in commit/change-summary skills (#417)

  Promotes release-notes voice as the primary rule for commit bodies and the PR `## What` section, so release notes and changelog entries read naturally for users and developers without merger-time rewriting. Adds cross-type examples (`fix`, `feat`, `internal`, `refactor`, `deps`) demonstrating that the same voice applies across every work type. Makes the title/body voice split explicit in the `commit` skill — titles remain imperative (the coder's task), bodies adopt release-notes voice — and cross-references `summarize-change` as the canonical source so future refinements land in one place.

- Add `generate label-map` CLI command with JSON Schema and readyup check (#420)

  Adds a `generate label-map` command to the `codeassembly-agents` CLI that scaffolds `.meta/label-map.json` with canonical commit-type mappings and package-scope entries derived from `packages/*/` subdirectories. The generated file includes a `$schema` reference for IDE integration. Includes a JSON Schema at `packages/agents/schemas/label-map.json` for validation tooling, and a presence check in the default readyup kit that warns when the label map is missing.

- Make devlogs ticket-scoped and add linking frontmatter (#434)

  Adds ticket scoping and linking frontmatter to devlogs created by `/create-devlog`. When a ticket is in session, devlogs now save alongside other ticket-level artifacts under `tickets/{ticket-id}/` instead of the flat project-scoped `devlogs/` directory; when no ticket is in session (research/exploration), the existing project-scoped path is preserved as a fallback. Newly created devlogs carry a YAML frontmatter header recording `provenance` (skill, timestamp, baseSha, isInteractive), `ticket_id`, `run_id`, `branch`, and `commits` — linking each entry back to its ticket, orchestrated run (when applicable), branch, and the commits it summarizes.

- Add provenance markers to generated files (#447)

  Prevents silent loss of edits to installed skills, subagents, and shared guidance by marking every generated file with a visible "GENERATED FILE" header that links to the file's canonical source in this repository. Agents (and humans) reading an installed file now see, before the frontmatter keys, that edits will be overwritten on the next install and where the source actually lives.

- Require outcome-first framing in commit titles (#454)

  Modifies the `commit` skill to require titles to describe the outcome a change delivers, not the mechanism it uses. Titles previously satisfied every written rule yet left readers of the changelog and release notes with no sense of what was fixed, added, or improved.

- Have Rovo Dev present choices as numbered text (#457)

  Replaces Rovo Dev's arrow-key `ask_user_questions` prompts with a numbered plain-text list, which is easier to scan and accepts free-form replies.

  Introduces `codeassembly-guidance.md` as a platform-scoped addendum that lives alongside the Rovo wrapper and is `@`-referenced from it. Future platform-specific guidance can layer on the same way — the install pipeline already enumerates every file in `content/guidance/_platforms/{platformId}/`, so no install-code changes were required.

- Have /design-and-plan evaluate tickets on their merits (#463)

  Adds an "Evaluate the ticket on its merits" step to the `/design-and-plan` skill, so the agent now critically assesses each ticket's framing, scope, proposed solution, and title accuracy before forming clarifying questions or designing a solution. When the evaluation surfaces a divergence from the ticket as written, the agent raises it to the user instead of carrying the ticket's framing forward unchanged.

- Append `Closes` line to PRs and expose `ticket_ref` (#465)

  If a ticket ID can be determined, a PR created via `create-pr` now includes a `Closes {ticket_ref}` line at the end of the PR body.

- Add update-jira-ticket skill to prevent INVALID_INPUT failures (#470)

  Adds a new user-invocable skill, `update-jira-ticket`, to prevent the recurring opaque `INVALID_INPUT` failure when updating a Jira issue's description or comment via the `update_jira_issue` MCP tool. The skill prescribes a narrow HTML allowlist, forbids observed failure triggers, and the tool's file-path mode), and provides a bounded recovery protocol that records structured failure data so escalation decisions can be made.

- Render commit, ticket, PR, and merge titles from declarative templates (#475)

  Replaces the prefix-resolver in `describe-change.sh` with a declarative title-templating model. Each surface — commit, GitHub issue, PR, and squash-merge commit — now has its own `*.title_format` template that the script renders into a complete title from five tokens (`{scope}`, `{type}`, `{title}`, `{ticket_ref}`, `{pr_number}`). Optional `[...]` groups drop entirely when any inner token is empty, so a single template like `[{ticket_ref} ][{scope}|{type}: ]{title}[ (#{pr_number})]` collapses gracefully across every state a title might be rendered in.

- Render ticket reference consistently in artifact headings (#479)

  Improves consistency of artifact headings across review and summary skills by rendering them from the `ticket_ref` field exposed by `get-session-context`, replacing the previously hand-rolled `{TICKET}` placeholder convention used at five sites. Fixes a latent bug in `create-ticket` where the heading on GitHub-style projects produced `# 461: Title` instead of the correct `# #461: Title` (missing the `#` sigil).

- Persist deferred findings from /wrap-up sessions (#482)

  Adds a `deferred-findings` ticket-level artifact that `/wrap-up` writes at Phase 4. It records what remains to be done after a session — skipped findings (deferred without tracking) plus cross-references to any tickets created (deferred with tracking). Insights, applied quick fixes, and posted devlog content are out of scope; the artifact is a focused index of unfinished work, not a session summary.

- Add recommendation gradient to clarifying questions (#483)

  Adds a recommendation gradient that agents apply when asking numbered clarifying questions, so each option carries a strength label and a brief rationale of inline pros and cons instead of arriving as a bare list. The strength is conveyed by a four-level marker — ■■■ strongly recommended, ■■□ recommended, ■□□ weakly recommended, □□□ not recommended — and the developer can tell at a glance whether the agent is leaning strongly, weakly, or has no preference at all (in which case the markers are omitted entirely).

- Adopt cost-aware three-lane disposition for findings and follow-ups (#485)

  Adds a cost-aware mental model for ticket creation, so agents stop reflexively filing tickets for trivial follow-ups whose per-ticket overhead would exceed the underlying work. Every finding is now routed into one of three explicit lanes — **do now** (drive-by), **batch later** (one ticket covering several related items), or **separate ticket** (one ticket per substantive item) — and the user retains discretion to drop any finding through an explicit action rather than menu omission.

- Adopt plural tickets_created and drop counts (#487)

  Lets `/wrap-up`'s deferred-findings artifact record batch tickets — a single ticket addressing multiple findings — without schema contortion. The `tickets_created` frontmatter field now uses a uniform `items: [<ID>, …]` shape for both single-finding and batch entries, replacing the prior singular `item: <ID>`. Also removes the redundant `counts.ticketed` counter, which was fully derivable from `tickets_created.length`.

- Surface recommendation-gradient format at point of use (#488)

  Surfaces the recommendation-gradient format at the point of use in clarifying-question callsites, so agents reliably produce numbered questions with the prescribed marker glyphs and inline pros/cons rationale instead of confabulating the format from priors. Also relocates the canonical spec to a dedicated `_data/` reference doc, keeping the `collaboration` skill focused on its declared scope.

- Reframe `## What` guidance around outside-reader audience (#492)

  Sharpens the `summarize-change` skill's guidance for the `## What` section — the bullet that becomes a changelog entry and, for significant changes, a release note. The guidance now leads with a concrete audience (an outside developer scanning the changelog or an end user opening release notes) and gives writers an explicit checklist (the release-notes test), a one-paragraph soft length ceiling of about 100 words, and a second worked example of the diff-inventory failure mode. The existing per-work-type examples and the original Bad/Good pair are preserved.

- Codify design priorities: correctness over convenience (#493)

  Codifies a design-priorities principle for shared agent guidance: when ranking design options, prioritize the right decision over the most convenient one. Correctness considerations — behavioral correctness, API quality, architectural soundness, testability, maintainability — rank options. Convenience considerations — level of effort, blast radius, consistency with existing code, scope minimization — are secondary, a tiebreaker among correctness-equivalent options at most. Adds the principle as a single source of truth under skill data, with thin cross-references from the recommendation-gradient, software-engineering, design-and-plan, and plan skills so the rule is encountered wherever skills present design alternatives.

- Add merge-pr skill family and rename merge config section (#495)

  Adds a `/merge-pr` skill that composes a merge-commit message and executes a GitHub PR merge through `gh`, removing the need to hand-type `gh pr merge` flags. The skill resolves scope and type from PR labels (or commit majority when labels aren't conclusive), composes the merge-commit body from the live PR description's `## What` section, and aways requests approval before invoking the API.

- Add advisability dimension to /assess-ticket (#498)

  Adds an Advisability dimension to the `/assess-ticket` skill, capturing the agent's recommendation on whether to implement a ticket as written.

  The dimension synthesizes four shared evaluation facets — problem reality, scope correctness, solution soundness, and title accuracy — into one of three verdicts: `advisable`, `questionable`, or `inadvisable`.

  Non-baseline verdicts surface follow-up actions: `questionable` prompts a "Revise ticket" option that coexists with the existing "Update ticket" option as a separate next step, and `inadvisable` prompts "Close as inadvisable".

- Mark skips and successes in install/uninstall output (#499)

  Adds emoji prefixes to the output of `agents-files install` and `agents-files uninstall`: every skip and "no … directory" warning now starts with `⚠️ `, and the per-platform `Installed N items …` and `Removed N items, skipped N modified items` summary lines start with `✅ `. Skipped items — such as a hand-modified file the installer leaves untouched, or a missing source directory — now stand out from surrounding progress lines instead of blending into them. Section headers, `Manifest updated.`, dry-run preview lines, and `agents-files status` output are unchanged.

- Canonicalize finding icons; switch Suggestion to ☝️ (#500)

  Adopts canonical icons for finding categories so code-review output, wrap-up inventories, and review responses render the same severity cue. The Suggestion icon changes from 💡 to ☝️, and 💡 becomes the canonical Insight icon shared by wrap-up and chat summaries. The duplicate finding-scheme table that lived in the review-criteria skill is removed in favor of a link to the canonical scheme, so the table has one source of truth.

- Resolve merge-pr scope and type via a tested script (#502)

  Replaces ~30 lines of prose pseudocode in the `merge-pr` skill with a tested bash script that resolves scope and type deterministically across agent invocations. The script reports each dimension as resolved (with a value) or ambiguous (with a candidates list), so different agents running the skill against the same branch now produce identical resolutions where they previously could drift on tie-breaking, prefix-matching, and breaking-change marker handling.

- Show pros and cons in a list instead of inline (#503)

  Improves the readability of clarifying-question option lists. When the agent presents a numbered list of options with pros and cons, each `➕` and `➖` item now appears on its own line indented three spaces under the option title, rather than running inline after the title separated by semicolons. The rule applies uniformly to every option — including those with only a single pro or con — so the prompts have predictable shape regardless of how many items each option carries.

- Add preferences.yaml schema and normalize default_remote (#509)

  Adds a JSON Schema for `.agents/preferences.yaml` so editors can autocomplete and validate the configuration that drives the agents toolchain, and so the schema's shape is published for downstream tools that depend on it. Top-level sections are strictly typed (typos in section names are caught), user-keyed maps (integrations, model overrides, artifact paths) remain extensible, and the orchestration severity-threshold fields are constrained to known values. Also normalizes `repository.default_remote` from a single-element list to a singular object — the configured shape now matches what every consumer in the repo actually reads.

- Pre-load reviewer context for unfamiliar third-party APIs (#517)

  Adds reviewer-context pre-loading to the `orchestrate` skill. Before each reviewer dispatch — Phase 4 core, all aspect reviewers, Phase 4a simplifier, Phase 4b holistic, plus every re-review — a tested bash helper assembles a context block from two independent sources: a coder-emitted sidecar artifact for branch-specific API gotchas, and a static lookup table for known-confusing packages (seeded with `@hyperjump/json-schema`). When non-empty, the block is inlined as `## Reviewer context` in the reviewer's prompt. Reviewers stop burning their `max_turns` budget re-investigating the same third-party API surface the coder just explored.

- Have reviewers write findings incrementally for interruption resilience (#523)

  Reviewer subagents now write their findings incrementally as they discover them, leaving a partial artifact on disk if a dispatch is interrupted by max-turns exhaustion or a harness pause. The orchestrator detects the partial artifact at the canonical path, treats the dispatch as failed-with-context for flow control, and retains the partial findings list for continuation dispatches and the run summary — replacing the previous all-or-nothing failure mode where an interrupted reviewer produced no artifact at all and forced a redispatch with inferred partial context.

### 🐛 Bug fixes

- Restore platform-specific skill handling and prompts.yml generation (#144)

  Adds a `content/skills/_platforms/{platformId}/` directory convention for platform-specific skills, modifies `installSkills()` to filter underscore-prefixed directories and separately install platform-specific skills, and adds `generatePromptsYml()` to produce Rovo Dev's skill discovery file. Migrates three skills from configs.macos: `review-permissions` (Claude-only), `brainstorming` and `systematic-debugging` with 9 supporting files (Rovo-only).

- Fix wrap-up skill action menu and summary narrative (#146)

  Fixed two UX flaws in the `wrap-up` skill: eliminated the hidden dependency between insight recording and devlog saving by routing each insight to the action it depends on, and replaced the vague session summary placeholder with session-type-specific guidance that steers the agent toward describing the code change outcome.

- Fix inconsistent artifact logging (#154)

  Fixes four regressions in the MCP `init-run` tool introduced by PR #133: aligns the local run directory path with the global export structure, removes the redundant project slug from run IDs, adds `sanitizeTicketId()` to strip leading `#` characters, and updates skill documentation for bare numeric branch handling.

- Fix silent logging failure when MCP is unavailable to orchestrate engine (#158)

  Adds an MCP availability guard to the orchestrate engine that detects when MCP tools are unavailable at `init_run` time and applies a preference-controlled policy (`required`/`prompt`/`optional`) to determine whether to abort, ask the developer, or continue without MCP tracking. Includes fallback local context generation, a unified MCP call policy for skipping all tracking calls when unavailable, and mid-run disconnection handling. Also fixes a kebab-case variable mismatch in the fallback context generation path.

- Resolve artifact base directory from preferences instead of hardcoding project path (#168)

  Replaced the hardcoded `join(projectRoot, '.ai', ...)` in the MCP `init_run` tool with a preference cascade resolver that defaults to `~/.ai`. Added a new `resolve-base-dir.ts` utility, an optional `baseDir` parameter to the MCP schema, 15 new tests for the resolver, and updated existing tests for hermeticity. Updated orchestrate skill and artifact conventions documentation.

  Model: claude-opus-4-6
  Workspaces: agents, mcp

- Guard against zero parsed steps in high-trust plan conversion (#278)

  Adds a zero-steps guard to the "High-trust plan conversion" section of the orchestrate skill. When the resolved plan (from either a JSON companion or markdown parsing) has an empty `steps` array, the guard emits a corrective `phase_decision` event, downgrades `{planTrust}` to `"medium"`, and aborts the conversion so Phase 2 runs the planner in adoption mode.

- Improve adherence to commit conventions (#283)

  Replaces the non-user-invocable `git-commit-conventions` skill with a new `commit` skill that is user-invocable and includes body formatting rules. Adds body formatting conventions to `_data/commit-format.md` as the single source of truth, and updates all cross-references across subagents and skills.

- Remove ticket ID from condense-branch commit format

  The commit format template included `{TICKET}` in the title, contradicting
  the `commit` skill rule that ticket IDs belong only at merge time.

  Also strengthened the `summarize-change` caveat to explicitly reference
  the `commit` skill rule.

- Clean up PR and review output conventions (#285)

  Adds explicit output rules to four agent skills: no automated checks in test plans (`summarize-change`, `prepare-pr`), descriptive labels instead of raw finding IDs in PR comments (`review-criteria`), and a common-mistakes entry for finding IDs used out of context. Also strengthens the no-hard-line-breaks rule in `commit` and `common-mistakes` with inline emphasis and a concrete wrong/right example.

- Replace 24-hour active-run heuristic (#314)

  Replaces the 24-hour wall-clock heuristic for detecting active runs with structural signals from `run-index.json`. In `review-change`, an active run is now identified by matching `context.branch` to the current branch and verifying `completedAt` is absent. In `orchestrate`, the time-based "unknown (recent)" / "unknown (stale)" freshness sub-categories are collapsed into a single "unknown" category mapped to the **medium** trust tier.

- Install _data support files and filter dotfiles (#347)

  The install command now deploys the `skills/_data/` support directory alongside skill directories, and filters dotfiles (`.DS_Store`, etc.) from both the install and build pipelines. Previously, all underscore-prefixed directories were skipped during installation, which prevented 20+ skills from accessing their referenced data files.

- Replace symlinks before writing generated files

  When `prompts.yml` or subagent files exist as symlinks (e.g., from an older dotfiles-managed setup), writeFile follows the symlink and writes into the dotfiles repo, making its working tree dirty.

  Add `unlinkIfSymlink` helper and call it before writing `prompts.yml` and merged subagent files so they become real files at the target path.

- Fix broken _data/ relative paths in skill files (#352)

  Fixes broken `_data/` relative paths in 15 skill files so shared reference documents (artifact conventions, naming conventions, next-steps rules) are correctly resolved at runtime. Also normalizes 3 backtick-only references to markdown link syntax for consistent auto-resolution, deletes the redundant `case-conventions.md`, and consolidates `~/.claude/CLAUDE.md` content into `~/.agents/AGENTS.md`.

- Fix next-steps-after-plan over-recommending refinement (#354)

  Restructures the recommendation rules in `next-steps-after-plan.md` so orchestration is the default and refinement is a special case with concrete, self-filtering criteria. Updates all three consuming skills (`design-and-plan`, `save-plan`, `refine-plan`) to provide accurate recommendation context and use dynamic recommendation placeholders instead of hardcoded markers.

- Replace plugin code-simplifier with standalone reviewer (#361)

  Replaces the external `pr-review-toolkit:code-simplifier` plugin dependency in the orchestrate pipeline with a standalone `code-simplification-reviewer` subagent defined in `content/subagents/`. Updates all references across the orchestrate skill, sibling entry-point skills, and shared artifact conventions. Also tightens the `next-steps-after-plan` recommendation heuristic to prevent recommending direct implementation for cross-cutting renames.

- Rewrite relative Markdown paths to absolute during skill install (#368)

  Adds a path-rewriting transform to the agents CLI install pipeline that converts relative Markdown link targets to absolute `~`-prefixed paths during copy-mode skill installation. A new `path-rewriter.ts` module provides a pure content-transform function and a recursive directory walker, integrated into `installSkillEntry` after `copyItem` for directory entries in copy mode only.

- Add bin wrappers to eliminate pnpm install warnings (#394)

  Point `bin` entries at committed wrapper scripts in `bin/` instead of directly into `dist/esm/`. pnpm creates bin symlinks during install, before lifecycle scripts run, so the `dist/` target doesn't exist in a fresh worktree and `pnpm install` emits confusing "Failed to create bin" warnings.

  Each wrapper dynamically imports the build output at runtime. If the build output is missing, the wrapper detects `ERR_MODULE_NOT_FOUND` and tells the user to run `pnpm run build`.

  Adds `packages/run-core/README.md` documenting the package's exports, CLI, and the wrapper pattern convention.

- Resolve script paths at install time via template variable (#395)

  Replaces `{skills_root}/../scripts/` with `{platform_home_dir}/scripts/` in skill source files. The installer rewrites `{platform_home_dir}` to the absolute platform path (e.g., `~/.claude`) during install, so agents never see the template variable or navigate relative paths.

  Skills are now always copied and rewritten during install, even in `--link` mode. This mirrors the existing subagent behavior (frontmatter merging requires copy). `--link` continues to symlink guidance files and scripts.

- Escalate test gaps for pipeline-authored code to F-level (#396)

  Replace the AC-dependent test-gap classification from #379/#380 with authorship-aware rules. The prior approach hedged with "do not infer a test requirement where none was stated," which gave reviewers an escape hatch to classify untested pipeline-authored behavior as T (deferred at medium effort).

  The new approach is binary: if we wrote the code (`orchestrate-dev`), untested branch-authored behavior is F; if we didn't (`orchestrate-review` / standalone), it's T.

- List at-risk files in symlink safety error message (#397)

  `checkSymlinkSafety` now lists the contents of the symlinked directory (up to 5 entries, with an overflow count) in its error message, so users can see exactly what files are at risk before removing the symlink. Falls back gracefully if the directory can't be read.

- Filter stale entries from manifest on partial uninstall (#399)

  Fix both the shared guidance and platform uninstall paths to filter out successfully removed entries from the manifest when some entries are skipped due to user modifications. Previously, both paths returned the original manifest unchanged, causing `codeassembly-agents status` to report deleted files as `missing`.

- Replace hardcoded artifact paths with placeholder in examples (#401)

  Renames the default `artifact_base_dir` from `~/.ai` to `~/ai-artifacts` across all skill documentation. Replaces the hardcoded `/Users/william/.ai` path in 11 of 12 worked examples in `get-session-context` with the placeholder `"{artifact_base_dir}"`, and updates the relative-path example to use `ai-artifacts` instead of `.ai`.

- Add documentation coverage convention to plan-producing skills (#405)

  Adds a documentation coverage convention to all plan-producing skills and the plan reviewer, parallel to the existing test coverage convention. Plan steps that add, remove, or rename user-facing surface now require corresponding documentation updates in their acceptance criteria.

- Eliminate relative Markdown links in installed guidance (#439)

  Fixes an issue where agents following `~/.agents/AGENTS.md` could not locate the `artifact-conventions.md` file its "Plan files" section referenced. The link was a bare-relative target that standard Markdown resolution looked for under `~/.agents/` — where it does not exist. Shared guidance now references skills by name instead of by path, so no convention is required for an agent to reach the canonical source. Platform guidance additionally gains install-time path rewriting, preventing the same failure class from reappearing as new links are added.

- Prevent backtick over-escape in agent-authored GitHub bodies (#445)

  Fixes an issue where agents creating GitHub issues, pull requests, or comments via skill guidance could backslash-escape backticks inside the body, causing GitHub to render `` \`foo\` `` and ``\`\`\`ts`` literally. Every affected skill now writes the body to a scratch file and invokes `gh` with `--body-file`, removing the bash context in which the over-escape habit took hold.

- Have orchestrated-coder write change-summary incrementally (#453)

  Fixes a failure mode where orchestrated-coder interrupted mid-dispatch — most commonly on `max_turns` exhaustion for a multi-task plan — produced no change-summary artifact, forcing the orchestrator to reconstruct state by inspecting the working tree. Partial summaries are strictly more useful than missing ones; the orchestrator now always has a structurally-complete artifact to read, regardless of whether the coder ran to completion. The same guarantee extends to the coder's review-response mode.

- Make subagent guidance refs apply on Rovo Dev (#472)

  Fixes subagent definitions that referenced `CLAUDE.md` directly. The same definitions install into both `~/.claude/agents/` and `~/.rovodev/subagents/`, but Rovo Dev does not load `CLAUDE.md`, so the "read project guidelines" step pointed Rovo Dev subagents at a file that did not apply.

  Subagents now reference `~/.agents/AGENTS.md` and `.agents/PROJECT.md` — files that work on both platforms. Subagents do not have these files injected automatically; pointing to them explicitly is what gives a subagent any awareness of project rules, persona, and conventions.

- Default merge-pr to remote-only branch deletion via tristate flag (#504)

  Replaces the binary `--delete-branch yes/no` flag on the `merge-pr` skill with a tristate `--delete {both|remote|none}` and changes the default to `remote`. The new default deletes only the remote branch (via a direct GitHub refs API call) and leaves the local branch and worktree alone, so PR merges now succeed in worktree-based workflows where `main` is held by another worktree. The legacy `both` behavior remains available as an explicit opt-in. When the post-merge remote deletion fails (branch protection, transient network, race), the skill prints a warning, exits zero, and records the failure in the merge artifact rather than masking the successful merge.

- Extract Jira-style ticket IDs from author-prefixed branches (#528)

  Fixes an issue where `get-ticket-id` failed to extract Jira-style ticket IDs from branches with an author prefix (e.g., `wt/COMPPLAN-795`) or with the ticket embedded inside a longer slug (e.g., `feat/COMPPLAN-795-add-foo`). Both shapes now resolve correctly. Also fixes latent bugs in the `ticket_ref_prefix` lookup so commented-out preference lines are skipped and absent or comment-only values resolve to empty rather than returning comment text.

### 🏗️ Internal features

- Migrate work-types to a JSON SSOT with schema validation (#516)

  Replaces the work-types markdown table with a structured JSON SSOT validated by a JSON Schema, expands the vocabulary from 11 types in PRIMARY/SECONDARY/TERTIARY tiers to 15 types in public/internal/process tiers, and introduces a per-type `breakingPolicy` field (`forbidden | optional | required`) that decouples the breaking-marker rule from tier. The taxonomy now includes `drop`, `deprecate`, `sec`, and `perf` as first-class public-tier types alongside the existing `feat` and `fix`, aligning with conventional-changelog ecosystems and unblocking downstream tooling that needs to derive constants from this list.

### ♻️ Refactoring

- Deduplicate finding scheme from reviewer agents into shared skill (#134)

  Enhanced the `review-criteria` skill to include the full F/W/T/R/S/L finding scheme (category table, criteria definitions, criticality mapping, escalation rule) and updated all 4 reviewer agents to reference the skill instead of inlining the scheme. Net reduction of ~80 lines across 5 files, eliminating ~240 lines of duplicated content.

- Rename get-branch-context to get-session-context, centralize artifact resolution (#322)

  Renames the `get-branch-context` skill to `get-session-context` and extends the manifest schema with `artifact_base_dir` (resolved absolute path) and `artifact_paths` (relative category suffixes). Removes `get-project-slug` and `get-default-branch` as standalone skills, subsuming their functionality into the manifest. Updates all 18 consuming skills, 4 subagents, and reference documentation to use the manifest instead of inlining the 3-step preference cascade.

- Remove stale get-session-context references from reviewers (#327)

  Removes three stale references left behind by the get-branch-context to get-session-context rename (#319): a `get-ticket-id` reference in artifact-conventions.md, unused `get-session-context` skill dependencies in three aspect reviewer subagents, and a dead fallback path in orchestrated-reviewer for computing merge-base-sha.

- Rename parse/resolve_prefix to title_format names (#481)

  Aligns the internal helper names in `describe-change.sh` with the `title_format` YAML schema they parse, removing a vocabulary mismatch carried over from the schema rename in #466.

### 🧪 Tests

- Add tests for describe-change.sh and installScripts (#398)

  Add comprehensive test coverage for two components introduced in #383: the `describe-change.sh` prefix-resolution script (34 ShellSpec examples) and the `installScripts` function in `install.ts` (7 Vitest cases). Also add shell formatting scripts and fix a directory-handling gap in `installScripts`.

### ⚙️ Tooling

- Migrate to nmr script runner (#378)

  Replace hand-rolled `scripts/run-workspace-script.ts` and custom utility scripts with `@williamthorsen/nmr`. Root `package.json` scripts reduced from 35 to 4 (lifecycle hooks + repo-specific). Workspace packages no longer define a `ws` script — nmr serves as the workspace script runner directly.

  Replace hand-rolled consistency tests (`nodejs-version.app.test.ts`, `pnpm-version.app.test.ts`, and their helpers) with `runConsistencyChecks()` from `@williamthorsen/nmr/tests`.

  Remove orphaned root devDependencies: `@williamthorsen/toolbelt.objects`, `js-yaml`, `@types/js-yaml`.

- Automate replacement of dashed separator comments with headings or region folds (#451)

  Removes the noisy boxed and rulered comment separators that had accumulated across the codebase and replaces every occurrence with simpler forms or folding-region markers. Introduces a reusable sweep script to automate this process. Documents the convention in the `code-patterns` skill so future agent-generated TypeScript follows the same rule.

### 📚 Documentation

- Document optional fields in artifact-conventions

  Add `tokens?`,` toolUses?`, `durationMs?` to the event types table for `phase_completed`, `reviewer_completed`, `coder_fix_completed`, and `re_review_completed`. These optional fields are populated by the orchestrator when capturing Task result metrics; older runs omit them.

## 0.1.0 — 2026-03-17

### 🎉 Features

- Add agents workspace with CLI for skill and subagent installation (#66)

  Create packages/agents — a self-contained workspace that ships 37 skills, 8 subagent definitions, and a TypeScript CLI (codeassembly-agents) for installing them into ~/.claude/ and ~/.rovodev/ platform directories.

  Core capabilities:
  - Per-item copy-based installation with manifest tracking (SHA-256 content hashing)
  - Platform-specific subagent frontmatter merging (TypeScript port of sync-agent-files.sh)
  - Drift detection: install skips user-modified files unless --force is set
  - Development mode: --link creates symlinks for instant feedback during authoring
  - Symlink safety: refuses to install if target directory is a symlink

  CLI commands: install [--platform --link --force --dry-run], uninstall [--force], status

  Package structure: content/ (skills + subagents), src/lib/ (types, platform, frontmatter-merger, manifest, installer, content-resolver), src/commands/ (install, uninstall, status), src/cli.ts (entry point)

  68 tests across 9 test files covering frontmatter merging, manifest operations, file installation, platform detection, and full command pipelines.

<!-- Generated by release-kit. Do not edit this file. Use .meta/changelog-overrides.json to override entries. -->
