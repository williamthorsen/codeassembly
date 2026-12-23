import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import process from 'node:process';

import { resolveSelfVersion } from '@williamthorsen/toolbelt.packaging';

import { buildDeclarationSchemaUrl } from '../lib/declaration-json-schema.ts';
import type { InstallOptions } from '../lib/types.ts';

export const PROJECT_DECLARATION_TEMPLATE = `# CodeAssembly project declaration. \`codeassembly sync\` deploys the artifacts declared here into
# this repository's harness directories.
# Declare the artifacts below, then run \`codeassembly sync\`.
#
# harnesses.use pins the harnesses that this project targets, by id (claude, rovo). Omit this key and sync targets
# whichever harnesses are installed for this user; an empty list targets none. Use drop to withdraw a harness
# declared by a broader tier.
# harnesses:
#   use: [claude]

# rulebooks.use lists the rulebook slugs that this project adopts. Per its delivery mode, each is injected into the
# ambient region of every targeted harness's machine-local project guidance file (CLAUDE.local.md, AGENTS.local.md)
# and/or delivered as a consult-<slug> skill.
rulebooks:
  use: []
  # drop: []  # remove a rulebook inherited from a broader-scope declaration

# skills.use lists the skill slugs that this project adopts. Each declared skill is deployed into the
# project's harness skills dirs.
# skills:
#   use: []

# subagents.use lists the subagent slugs that this project adopts. Each declared subagent is deployed
# into the project's harness subagents dirs.
# subagents:
#   use: []

# sources declares the content directories from which artifacts resolve, each a { name, path } pair or a { package }
# entry naming an installed package whose content this project picks from. sync resolves from these and from the
# packages declared under packages: alone, and stops when neither declares a usable source. From a package source, sync
# deploys only what this file names; from packages:, it deploys a package's whole catalog. A relative path resolves
# against this .agents/ directory (~ and absolute paths are also allowed); a later-declared source shadows an earlier
# one. Commit only repo-relative paths here; keep machine-specific paths in codeassembly.local.yaml. Sources resolve
# every artifact type: rulebooks, skills, subagents, and collections.
# sources:
#   - package: codeassembly-guidance
#   - name: org-guidance
#     path: ../shared-guidance

# root: true  # ignore broader-scope declarations entirely (including sources), starting fresh from this file

# collections.use lists collection slugs; each pulls in its members' transitive closure.
# collections:
#   use: []
`;

export const GLOBAL_DECLARATION_TEMPLATE = `# CodeAssembly user-global declaration. \`codeassembly sync --global\` deploys the artifacts declared here into
# this user's home harness directories (~/.claude, ~/.rovo), making them available in every project.
# A repository's own .agents/codeassembly.yaml declares what \`codeassembly sync\` deploys into that repository.
# Of the keys below, only \`harnesses\` applies also to projects.
#
# \`codeassembly init --global\` creates this file when it does not exist and never changes it afterward.
# Declare the artifacts below, then run \`codeassembly sync --global\`.
#
# harnesses.use pins the harnesses targeted by every sync for this user, by id (claude, rovo). Omit this key and sync
# targets whichever are installed here; an empty list targets none. A project may add to this set, and either
# project-tier file may withdraw from it with drop.
# harnesses:
#   use: [claude]
#
# sources declares the content directories from which artifacts resolve, each a { name, path } pair (or a { package }
# entry, resolved from the home directory's node_modules). install and sync --global resolve from these alone, and
# stop until one is declared. Clone the codeassembly-guidance repository, then uncomment the entry below and point its
# path at the clone's packages/guidance/content (~ and absolute paths are allowed; a relative path resolves against
# this .agents/ directory). A path that differs between machines belongs in codeassembly.local.yaml instead. A
# later-declared source shadows an earlier one.
# sources:
#   - name: codeassembly-guidance
#     path: ~/repos/codeassembly-guidance/packages/guidance/content
#
# collections.use lists the collections to deploy; nothing is deployed until one is declared. Each collection makes a
# claim about its members: \`recommended\` is vetted and generally applicable, and \`triage\` contains what nobody has
# examined yet. Uncomment the entry below to start from \`recommended\`, and add any other collection provided by a
# declared source.
# collections:
#   use: [recommended]
`;

/**
 * Scaffolds a project-scope `.agents/codeassembly.yaml` seeded with an empty rulebooks declaration.
 */
export async function initCommand(options: InstallOptions, projectRoot: string = process.cwd()): Promise<void> {
  await scaffoldDeclaration(
    path.join(projectRoot, '.agents', 'codeassembly.yaml'),
    PROJECT_DECLARATION_TEMPLATE,
    options,
  );
}

/**
 * Scaffolds the user-global `~/.agents/codeassembly.yaml`, which declares nothing: The user uncomments its `sources:`
 * entry, pointing it at a clone of the content, and its suggested `collections:` entry before `install` and
 * `sync --global` deploy anything.
 */
export async function initGlobalCommand(options: InstallOptions, homeDir: string = homedir()): Promise<void> {
  await scaffoldDeclaration(path.join(homeDir, '.agents', 'codeassembly.yaml'), GLOBAL_DECLARATION_TEMPLATE, options);
}

/**
 * Writes `template` to `declarationPath`, led by a modeline naming the declaration's JSON Schema, creating its parent
 * directory if absent. Refuses to overwrite an existing file. Honors `--dry-run` by reporting the intended action
 * without writing.
 */
async function scaffoldDeclaration(declarationPath: string, template: string, options: InstallOptions): Promise<void> {
  const alreadyExists = existsSync(declarationPath);

  if (options.dryRun) {
    console.info(
      alreadyExists
        ? `[dry-run] ${declarationPath} already exists; init would refuse to overwrite it.`
        : `[dry-run] init would create ${declarationPath}.`,
    );
    return;
  }

  if (alreadyExists) {
    throw new Error(`A codeassembly.yaml already exists at ${declarationPath}; refusing to overwrite it.`);
  }

  await mkdir(path.dirname(declarationPath), { recursive: true });
  const modeline = `# yaml-language-server: $schema=${buildDeclarationSchemaUrl(resolveSelfVersion(import.meta.url))}\n`;
  await writeFile(declarationPath, `${modeline}${template}`, 'utf8');
  console.info(`Created ${declarationPath}`);
}
