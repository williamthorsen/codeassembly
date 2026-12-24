import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { declareFixtureSource } from '../commands/test-utils/declare-fixture-source.ts';
import { writeArtifact } from '../lib/test-utils/resolver-fixtures.ts';
import { isRecord } from '../lib/type-guards.ts';

const execFileAsync = promisify(execFile);

const CLI_PATH = new URL('../cli.ts', import.meta.url).pathname;

interface ExecError {
  readonly stdout: string;
  readonly stderr: string;
  readonly code: number;
}

/** Reports whether `error` is a `child_process` exec error. */
function isExecError(error: unknown): error is ExecError {
  return (
    isRecord(error) &&
    typeof error['stdout'] === 'string' &&
    typeof error['stderr'] === 'string' &&
    typeof error['code'] === 'number'
  );
}

interface CliResult {
  readonly stdout: string;
  readonly stderr: string;
  readonly exitCode: number;
}

/** Runs the CLI under the running Node in an optional working directory, capturing stdout, stderr, and exit code. */
async function runCliIn(cwd: string | undefined, ...args: Array<string>): Promise<CliResult> {
  return runCliWithEnv(cwd, {}, ...args);
}

/** Runs the CLI as `runCliIn` does, with `env` layered over the inherited environment. */
async function runCliWithEnv(
  cwd: string | undefined,
  env: Readonly<Record<string, string>>,
  ...args: Array<string>
): Promise<CliResult> {
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [CLI_PATH, ...args], {
      env: { ...process.env, ...env },
      ...(cwd !== undefined && { cwd }),
    });
    return { stdout, stderr, exitCode: 0 };
  } catch (error: unknown) {
    if (isExecError(error)) {
      return { stdout: error.stdout, stderr: error.stderr, exitCode: error.code };
    }
    throw error;
  }
}

/** Runs the CLI under the running Node in the default working directory. */
async function runCli(...args: Array<string>): Promise<CliResult> {
  return runCliIn(undefined, ...args);
}

describe('CLI generate routing', () => {
  it('exits 2 and prints its help to stderr when invoked without a target', async () => {
    const result = await runCli('generate');

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('Usage: codeassembly generate');
    expect(result.stdout).toBe('');
  });

  it('exits 2 and prints error for unknown generate target', async () => {
    const result = await runCli('generate', 'nonexistent');

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('Unknown generate target "nonexistent"');
  });
});

describe('CLI usage errors', () => {
  let projectRoot: string;

  beforeEach(async () => {
    projectRoot = path.join(tmpdir(), `agents-test-cli-usage-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    await mkdir(projectRoot, { recursive: true });
  });

  afterEach(async () => {
    await rm(projectRoot, { recursive: true, force: true });
  });

  it('exits 2 and prints the global usage to stderr when the command is missing', async () => {
    const result = await runCli();

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('Usage: codeassembly <command>');
  });

  it('exits 2 when --check accompanies a command that does not read it', async () => {
    const result = await runCli('status', '--check');

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('--check applies to `sync` and `bundle-helpers` only.');
  });

  it('exits 2 when --check accompanies --global', async () => {
    const result = await runCli('sync', '--check', '--global');

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('it does not apply with --global');
  });

  it('exits 2 when validate does not have any content root', async () => {
    const result = await runCliIn(projectRoot, 'validate');

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('No content root to validate');
  });

  it('exits 2 and suggests the closest collection when show-collection names an unknown slug', async () => {
    const contentDir = path.join(projectRoot, 'content');
    await writeArtifact(contentDir, 'collection', 'recommended');
    await declareFixtureSource(projectRoot, contentDir);

    const result = await runCliIn(projectRoot, 'library', 'show-collection', 'recomended');

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('Did you mean "recommended"?');
    expect(result.stdout).toBe('');
  });
});

describe('CLI rulebook routing', () => {
  let projectRoot: string;

  beforeEach(async () => {
    projectRoot = path.join(tmpdir(), `agents-test-cli-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    await mkdir(projectRoot, { recursive: true });
  });

  afterEach(async () => {
    await rm(projectRoot, { recursive: true, force: true });
  });

  it('lists the init and sync commands in --help', async () => {
    const result = await runCli('--help');

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('init');
    expect(result.stdout).toContain('sync');
  });

  it("prints validate's own help for validate --help", async () => {
    const result = await runCli('validate', '--help');

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('Usage: codeassembly validate');
  });

  it("prints sync's own help for sync -h", async () => {
    const result = await runCli('sync', '-h');

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('Usage: codeassembly sync');
  });

  it("prints install's own help for install --help", async () => {
    const result = await runCli('install', '--help');

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('Usage: codeassembly install');
  });

  it("prints library's own help for library -h", async () => {
    const result = await runCli('library', '-h');

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('Usage: codeassembly library');
  });

  it('prints the command help for --help despite an unknown option', async () => {
    const result = await runCli('install', '--bogus', '--help');

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('Usage: codeassembly install');
  });

  it('prints the command help for --help despite an invalid option value', async () => {
    const result = await runCli('status', '--harness', 'nope', '--output-style', 'loud', '--help');

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('Usage: codeassembly status');
  });

  it('prints library help to stderr and exits 2 when show-collection lacks a slug', async () => {
    const result = await runCli('library', 'show-collection');

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('library show-collection needs the slug of a collection');
    expect(result.stderr).toContain('Usage: codeassembly library');
    expect(result.stdout).toBe('');
  });

  it('prints library help to stderr and exits 2 after an unknown subcommand', async () => {
    const result = await runCli('library', 'frob');

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('Usage: codeassembly library');
    expect(result.stdout).toBe('');
  });

  it('prints the global usage to stderr and exits 2 after an unknown command', async () => {
    const result = await runCli('frob');

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('Usage: codeassembly <command>');
    expect(result.stdout).toBe('');
  });

  it('lists only the global options in --help, and points to per-command help', async () => {
    const result = await runCli('--help');

    expect(result.stdout).not.toContain('--link');
    expect(result.stdout).toContain('codeassembly <command> --help');
  });

  it('prints the global usage for --help after a name that is not a command', async () => {
    const result = await runCli('bogus', '--help');

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('Usage: codeassembly <command>');
  });

  it('dispatches sync, reporting a no-op when the project does not contain codeassembly.yaml', async () => {
    const result = await runCliIn(projectRoot, 'sync');

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('Nothing to sync');
  });

  it('dispatches init, scaffolding codeassembly.yaml in the project', async () => {
    const result = await runCliIn(projectRoot, 'init');

    expect(result.exitCode).toBe(0);
    expect(existsSync(path.join(projectRoot, '.agents', 'codeassembly.yaml'))).toBe(true);
  });
});

describe('CLI harness flag', () => {
  it('rejects an invalid --harness value', async () => {
    const result = await runCli('install', '--harness', 'bogus');

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('Invalid harness "bogus"');
  });

  it('rejects the removed --platform flag as an unknown option', async () => {
    const result = await runCli('install', '--platform', 'claude');

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('Unknown option "--platform"');
  });

  it('documents --harness (not --platform) in install --help', async () => {
    const result = await runCli('install', '--help');

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('--harness');
    expect(result.stdout).not.toContain('--platform');
  });
});

describe('CLI sync --warn-only', () => {
  let projectRoot: string;

  // A declaration whose source path names a file rather than a directory fails `sync` before it writes anything,
  // which makes it the cheapest way to exercise the two failure postures against the same input.
  beforeEach(async () => {
    projectRoot = path.join(tmpdir(), `agents-test-warn-only-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    await mkdir(path.join(projectRoot, '.agents'), { recursive: true });
    await writeFile(path.join(projectRoot, '.agents', 'not-a-dir'), 'not a dir\n', 'utf8');
    await writeFile(
      path.join(projectRoot, '.agents', 'codeassembly.yaml'),
      'sources:\n  - name: bad-source\n    path: ./not-a-dir\n',
      'utf8',
    );
  });

  afterEach(async () => {
    await rm(projectRoot, { recursive: true, force: true });
  });

  it('when a declared source is invalid, exits 1 and names the source', async () => {
    const result = await runCliIn(projectRoot, 'sync');

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('bad-source');
  });

  it('when --warn-only is passed, exits 0 and says the previous guidance remains in effect', async () => {
    const result = await runCliIn(projectRoot, 'sync', '--warn-only');

    expect(result.exitCode).toBe(0);
    expect(result.stderr).toContain('bad-source');
    expect(result.stderr).toContain('Nothing was written');
    expect(result.stderr).toContain('previously deployed guidance remains in effect');
  });

  it('lists --warn-only in sync --help', async () => {
    const result = await runCli('sync', '--help');

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('--warn-only');
  });
});

describe('CLI sync failure reporting', () => {
  let projectRoot: string;
  let sourceDir: string;

  beforeEach(async () => {
    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    projectRoot = path.join(tmpdir(), `agents-test-sync-report-proj-${stamp}`);
    sourceDir = path.join(tmpdir(), `agents-test-sync-report-src-${stamp}`);
    await mkdir(path.join(projectRoot, '.agents'), { recursive: true });
    await mkdir(path.join(sourceDir, 'guidance', 'rulebooks'), { recursive: true });
    // Unquoted, the schema receives `version` as a number and rejects the rulebook: two of them, so one run has
    // more than one defect to report.
    for (const slug of ['alpha', 'beta']) {
      await writeFile(
        path.join(sourceDir, 'guidance', 'rulebooks', `${slug}.md`),
        `---\nslug: ${slug}\ndelivery: ambient\nversion: 1\n---\n\n# ${slug}\n\nGuidance.\n`,
        'utf8',
      );
    }
    await writeFile(
      path.join(projectRoot, '.agents', 'codeassembly.yaml'),
      `sources:\n  - name: org\n    path: ${sourceDir}\nrulebooks:\n  use:\n    - alpha\n    - beta\n`,
      'utf8',
    );
  });

  afterEach(async () => {
    await rm(projectRoot, { recursive: true, force: true });
    await rm(sourceDir, { recursive: true, force: true });
  });

  it('reports every invalid rulebook in one run, grouped by file', async () => {
    const result = await runCliIn(projectRoot, 'sync', '--harness', 'claude');

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('sync found 2 defect(s)');
    expect(result.stderr).toContain('guidance/rulebooks/alpha.md');
    expect(result.stderr).toContain('guidance/rulebooks/beta.md');
  });

  it('renders the defect list as its own block rather than behind the `Error:` prefix', async () => {
    const result = await runCliIn(projectRoot, 'sync', '--harness', 'claude');

    expect(result.stderr).not.toMatch(/^Error:/m);
  });

  it('states that nothing was written and the previous guidance remains in effect', async () => {
    const result = await runCliIn(projectRoot, 'sync', '--harness', 'claude');

    expect(result.stderr).toContain('Nothing was written');
    expect(result.stderr).toContain('previously deployed guidance remains in effect');
    expect(existsSync(path.join(projectRoot, 'CLAUDE.local.md'))).toBe(false);
  });

  // The CLI's stderr is a pipe here, so detection alone resolves the plain style.
  it('prints the defect header in plain style to a stream that is not a terminal', async () => {
    const result = await runCliWithEnv(projectRoot, { CODEASSEMBLY_OUTPUT_STYLE: '' }, 'sync', '--harness', 'claude');

    expect(result.stderr).toContain('FAIL sync found 2 defect(s)');
    expect(result.stderr).not.toContain('❌');
  });

  it('prints the defect header in rich style when --output-style forces it', async () => {
    const result = await runCliIn(projectRoot, 'sync', '--harness', 'claude', '--output-style', 'rich');

    expect(result.stderr).toContain('❌ sync found 2 defect(s)');
  });

  it('prints the defect header in rich style when CODEASSEMBLY_OUTPUT_STYLE forces it', async () => {
    const result = await runCliWithEnv(
      projectRoot,
      { CODEASSEMBLY_OUTPUT_STYLE: 'rich' },
      'sync',
      '--harness',
      'claude',
    );

    expect(result.stderr).toContain('❌ sync found 2 defect(s)');
  });

  it('lets --output-style outrank CODEASSEMBLY_OUTPUT_STYLE', async () => {
    const result = await runCliWithEnv(
      projectRoot,
      { CODEASSEMBLY_OUTPUT_STYLE: 'rich' },
      'sync',
      '--harness',
      'claude',
      '--output-style=plain',
    );

    expect(result.stderr).toContain('FAIL sync found 2 defect(s)');
  });
});

describe('CLI output-style flag', () => {
  it('rejects a value that does not name a style, naming the accepted ones', async () => {
    const result = await runCli('status', '--output-style', 'fancy');

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('--output-style must be one of: auto, plain, rich (got "fancy")');
  });

  it('documents --output-style and CODEASSEMBLY_OUTPUT_STYLE in --help', async () => {
    const result = await runCli('--help');

    expect(result.stdout).toContain('--output-style <auto|plain|rich>');
    expect(result.stdout).toContain('CODEASSEMBLY_OUTPUT_STYLE');
  });
});

describe('CLI version flag', () => {
  it.each([['--version'], ['-V']])("prints the package's version for %s", async (flag) => {
    const manifest: unknown = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8'));

    const result = await runCli(flag);

    expect(manifest).toMatchObject({ version: result.stdout.trim() });
    expect(result).toMatchObject({ exitCode: 0, stderr: '' });
  });

  it('documents --version in --help', async () => {
    const result = await runCli('--help');

    expect(result.stdout).toContain('--version, -V');
  });
});

describe('CLI growth-ceiling controls', () => {
  let projectRoot: string;

  // A project without a declaration makes a sync that runs report `Nothing to sync`, so the absence of that line
  // shows that a rejected ceiling stopped the run before sync started.
  beforeEach(async () => {
    projectRoot = path.join(tmpdir(), `agents-test-ceiling-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    await mkdir(projectRoot, { recursive: true });
  });

  afterEach(async () => {
    await rm(projectRoot, { recursive: true, force: true });
  });

  it('accepts a positive --growth-ceiling-kib and runs the sync', async () => {
    const result = await runCliIn(projectRoot, 'sync', '--growth-ceiling-kib', '8');

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('Nothing to sync');
  });

  it('rejects an invalid CODEASSEMBLY_GROWTH_CEILING_KIB with an error naming it, before the sync runs', async () => {
    const result = await runCliWithEnv(projectRoot, { CODEASSEMBLY_GROWTH_CEILING_KIB: '8k' }, 'sync');

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('CODEASSEMBLY_GROWTH_CEILING_KIB must be a positive integer (KiB); got "8k"');
    expect(result.stdout).not.toContain('Nothing to sync');
  });

  it('reports an invalid ceiling and exits 0 under --warn-only', async () => {
    const result = await runCliWithEnv(projectRoot, { CODEASSEMBLY_GROWTH_CEILING_KIB: '0' }, 'sync', '--warn-only');

    expect(result.exitCode).toBe(0);
    expect(result.stderr).toContain('CODEASSEMBLY_GROWTH_CEILING_KIB must be a positive integer (KiB); got "0"');
    expect(result.stdout).not.toContain('Nothing to sync');
  });

  it('rejects an invalid --growth-ceiling-kib under --dry-run', async () => {
    const result = await runCliIn(projectRoot, 'sync', '--dry-run', '--growth-ceiling-kib', '1.5');

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('--growth-ceiling-kib must be a positive integer (KiB); got "1.5"');
  });

  it('rejects --growth-ceiling-kib without a value', async () => {
    const result = await runCliIn(projectRoot, 'sync', '--growth-ceiling-kib');

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('--growth-ceiling-kib requires a value');
  });

  it('documents --growth-ceiling-kib and CODEASSEMBLY_GROWTH_CEILING_KIB in sync --help', async () => {
    const result = await runCli('sync', '--help');

    expect(result.stdout).toContain('--growth-ceiling-kib <n>');
    expect(result.stdout).toContain('CODEASSEMBLY_GROWTH_CEILING_KIB');
  });
});
