import type { KbLefthook, LefthookAnswer } from '../lefthook/lefthook.ts';

/** A fake lefthook adapter, with the `cwd` of each `install` that it received. */
export interface FakeLefthook extends KbLefthook {
  calls: string[];
}

/**
 * Builds a lefthook adapter that records each `install` and returns `answer`. Without an `answer`, an `install`
 * throws, for a test that asserts that lefthook is never run.
 */
export function makeFakeLefthook(answer?: LefthookAnswer): FakeLefthook {
  const calls: string[] = [];
  return {
    calls,
    install: ({ cwd }) => {
      calls.push(cwd);
      if (answer === undefined) throw new Error(`unexpected lefthook install in ${cwd}`);
      return answer;
    },
  };
}
