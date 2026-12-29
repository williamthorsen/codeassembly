# Knowledge-base registry

How tooling finds a knowledge base: discovery by ancestor directory, and the `kb.yaml` registry files and how they merge. The [README](../README.md) introduces the package.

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

An entry's name is also what a [store-qualified wikilink](store-config.md#linking-into-another-store) names: `[[coding:Note title]]` resolves against the KB registered as `coding`.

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
