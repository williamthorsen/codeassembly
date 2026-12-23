/** The lefthook adapter for kb: every lefthook invocation that the package makes. */
import { spawnSync } from 'node:child_process';

/** The outcome of one lefthook command: its combined output, or the reason that it did not complete. */
export type LefthookAnswer = { ok: true; output: string } | { ok: false; message: string };

/** The lefthook commands that kb runs. */
export interface KbLefthook {
  /**
   * Runs `lefthook install` in `cwd`, which reinstalls the git hooks and refetches every remote config. Returns
   * stdout and stderr concatenated, because lefthook reports a remote that it could not sync as a warning there while
   * still exiting 0.
   */
  install(input: { cwd: string }): LefthookAnswer;
}

// Bounds a refetch over the network, so that an unresponsive remote cannot stall the calling command.
const DEFAULT_TIMEOUT_MS = 60_000;

/** Builds a lefthook adapter that runs `command` and stops it after `timeoutMs`. */
export function createLefthook(options: { command?: string; timeoutMs?: number } = {}): KbLefthook {
  const { command = 'lefthook', timeoutMs = DEFAULT_TIMEOUT_MS } = options;
  return {
    install: ({ cwd }) => runLefthook({ command, cwd, args: ['install'], timeoutMs }),
  };
}

/** The adapter that runs `lefthook` from `PATH`. */
export const realLefthook: KbLefthook = createLefthook();

// region | Helpers

/** Runs `command <args>` in `cwd`, mapping a spawn failure, a timeout, and a non-zero exit to a failed answer. */
function runLefthook(input: {
  command: string;
  cwd: string;
  args: readonly string[];
  timeoutMs: number;
}): LefthookAnswer {
  const result = spawnSync(input.command, input.args, {
    cwd: input.cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: input.timeoutMs,
  });
  const output = `${result.stdout}${result.stderr}`;

  if (result.error !== undefined) {
    if (isErrorWithCode(result.error, 'ENOENT')) return { ok: false, message: `${input.command} is not on PATH` };
    if (isErrorWithCode(result.error, 'ETIMEDOUT')) {
      return {
        ok: false,
        message: `${input.command} ${input.args.join(' ')} did not finish within ${input.timeoutMs} ms`,
      };
    }
    return { ok: false, message: result.error.message };
  }
  if (result.status !== 0) {
    const detail = output.trim() === '' ? `exit ${result.status ?? result.signal}` : output.trim();
    return { ok: false, message: `${input.command} ${input.args.join(' ')} failed: ${detail}` };
  }
  return { ok: true, output };
}

/** Reports whether `error` is a Node system error with the given `code`. */
function isErrorWithCode(error: Error, code: string): boolean {
  return 'code' in error && error.code === code;
}

// endregion | Helpers
