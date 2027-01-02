import { describeError } from '@williamthorsen/toolbelt.errors';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { ConversionClient, ConversionOutcome } from '../../client/create-conversion-client.ts';
import type { EndedConversionState } from '../../conversion-protocol/conversion-schemas.ts';
import { dropLastExtension } from '../../documents/stored-base.ts';
import type { Charge } from '../../journal/charge.ts';
import { useRecordJournalEvent } from '../../journal/DocumentJournalContext.ts';
import type { JournalConnection } from '../../journal/journal-events.ts';
import type { ConversionRecord } from '../../schema/agent-logic-schema.ts';
import type { LoadFailure } from '../hooks/document-types.ts';
import type { PromptDocument } from '../prompt-kind/prompt-kind.ts';
import { readStateRecord } from './conversion-record.ts';
import type { ConversionReport } from './conversion-report.ts';
import type { ConversionMemory } from './create-conversion-memory.ts';
import { type ConversionFinish, finishConversion, type FinishedRun, recordEndReport } from './finish-conversion.ts';

/**
 * Writes a converted chart as the document's visualization, keeping the record of its conversion, and opens it, or
 * returns why it did not.
 *
 * @stage proposed
 * @experimental
 */
export type ChartWriter = (text: string, record?: ConversionRecord) => Promise<LoadFailure | undefined>;

/**
 * The conversion of one prompt, with the actions that change it.
 *
 * @stage proposed
 * @experimental
 */
export interface PromptConversion {
  state: PromptConversionState;
  /** Starts converting the prompt under the document's name. */
  convert: () => void;
  cancel: () => void;
  /** Writes an unsaved chart again (Save again). */
  retry: () => void;
}

/**
 * A conversion client that may also report what a conversion cost, which the hook adds to the report and the journal.
 *
 * @stage proposed
 * @experimental
 */
export interface PromptConversionClient extends ConversionClient {
  readCharge?: ((id: string) => Charge | undefined) | undefined;
}

/**
 * What `usePromptConversion` needs from the page.
 *
 * @stage proposed
 * @experimental
 */
export interface PromptConversionOptions {
  /** The memory of the running conversions on the hook's client. */
  memory: ConversionMemory;
  onLoaded: ChartWriter;
  announce: (text: string) => void;
  /** Returns the announcement of a conversion that ended without a chart, named by the document's name. */
  describeReport: (base: string, report: ConversionReport) => string;
  /** Returns the connection on which a conversion that starts now runs, which its journal entry names; `dev-server`. */
  connection?: (() => JournalConnection) | undefined;
  /**
   * Returns whether a conversion that ended without a chart stopped because the page was updated, which the journal
   * then records as `page-updated` without a duration.
   */
  isPageUpdate?: ((report: ConversionReport) => boolean) | undefined;
  /**
   * Whether the client simulates conversions, which the journal entries and the conversion record of each written chart
   * mark.
   */
  simulated?: boolean | undefined;
}

/**
 * Where the prompt's conversion stands: `checking` while a remembered conversion is read, `running` from the protocol's
 * `startedAt`, in ISO 8601, and `unsaved` once a conversion loaded but its chart was not written, with the record of
 * the conversion that the chart keeps.
 *
 * @stage proposed
 * @experimental
 */
export type PromptConversionState =
  | { status: 'idle'; report?: ConversionReport | undefined }
  | { status: 'checking' }
  | { status: 'starting' }
  | { status: 'running'; base: string; startedAt: string }
  | { status: 'unsaved'; text: string; failure: LoadFailure; record?: ConversionRecord | undefined };

/**
 * Owns the conversion of one prompt: starts, follows, and cancels it through `client`, remembers a running one in
 * `memory` so that a later page resumes it, passes the text of one that loads to `onLoaded`, and records its start, its
 * end, and each Save again in the document journal.
 *
 * @stage proposed
 * @experimental
 */
export function usePromptConversion(
  document: PromptDocument,
  client: PromptConversionClient,
  {
    memory,
    onLoaded,
    announce,
    describeReport,
    connection = readDevServerConnection,
    isPageUpdate,
    simulated = false,
  }: PromptConversionOptions,
): PromptConversion {
  const { fileName, name: promptName, text: promptText } = document;
  const [state, setState] = useState<PromptConversionState>(() =>
    memory.read(fileName) === undefined ? { status: 'idle' } : { status: 'checking' },
  );
  const record = useRecordJournalEvent();
  const callbacksRef = useRef({ onLoaded, announce, describeReport, connection, isPageUpdate, record });
  useEffect(() => {
    callbacksRef.current = { onLoaded, announce, describeReport, connection, isPageUpdate, record };
  });
  const sessionRef = useRef<Session | undefined>(undefined);
  const isMountedRef = useRef(false);

  /** Returns what the journal records of a conversion's end needs from the page. */
  const readJournalOptions = useCallback(() => {
    const { isPageUpdate, record } = callbacksRef.current;
    return { isPageUpdate, record, simulated };
  }, [simulated]);

  const finish = useCallback(
    async (run: FinishedRun, base: string | undefined) => {
      const { onLoaded, announce, describeReport } = callbacksRef.current;
      const finished = await finishConversion(run, {
        ...readJournalOptions(),
        memory,
        promptFileName: fileName,
        name: promptName,
        base,
        writeChart: onLoaded,
        announce,
        describeReport,
      });
      setState(buildFinishedState(finished));
    },
    [fileName, memory, promptName, readJournalOptions],
  );

  const end = useCallback(
    (current: Session, outcome: SettledOutcome) => {
      if (sessionRef.current !== current) return;
      sessionRef.current = undefined;
      current.controller.abort();
      const base = current.base ?? promptName;
      if (!outcome.ok) {
        if (outcome.reason === 'not-found') {
          memory.forget(fileName);
          setState({ status: 'idle' });
          return;
        }
        // Keep the id: the server may still hold the conversion.
        memory.reportStatus(fileName, 'unreadable');
        const failed: ConversionReport = { kind: 'failed', problems: outcome.problems };
        callbacksRef.current.announce(`Creating the visualization of ${base} failed.`);
        setState({ status: 'idle', report: failed });
        recordEndReport(readJournalOptions(), base, current.id, failed, 'failed');
        return;
      }
      const { conversion } = outcome;
      if (conversion.status === 'done' && conversion.result.ok && memory.readStatus(fileName) === 'ended') {
        // A hook finished it in this page and the store refused its chart: write it again, as Save again.
        const run: FinishedRun = {
          kind: 'save-again',
          text: conversion.result.text,
          record: readStateRecord(conversion),
        };
        void finish(run, base);
        return;
      }
      const charge = client.readCharge?.(current.id);
      void finish({ kind: 'ended', id: current.id, conversion, charge }, base);
    },
    [client, fileName, finish, memory, promptName, readJournalOptions],
  );

  const follow = useCallback(
    async (id: string, base: string | undefined) => {
      sessionRef.current?.controller.abort();
      const current: Session = { id, base, controller: new AbortController() };
      sessionRef.current = current;
      const outcomes = client.watch(id, { signal: current.controller.signal });
      try {
        for await (const outcome of outcomes) {
          if (sessionRef.current !== current) return;
          const settled = findSettled(outcome);
          if (settled !== undefined) {
            end(current, settled);
            return;
          }
          if (!outcome.ok || outcome.conversion.status !== 'running') continue;

          memory.reportStatus(fileName, 'running');
          current.base = dropLastExtension(outcome.conversion.name);
          setState({ status: 'running', base: current.base, startedAt: outcome.conversion.startedAt });
        }
      } catch (error) {
        end(current, buildFailedOutcome(error));
      }
    },
    [client, end, fileName, memory],
  );

  // Resume the conversion that an earlier page started, and stop following on unmount; the conversion keeps running.
  useEffect(() => {
    isMountedRef.current = true;
    // Report this prompt's conversion from here, so that `useUnwatchedConversions` does not read or finish it.
    memory.markWatched(fileName, true);
    function resume(): void {
      const id = memory.read(fileName);
      if (id === undefined) setState((current) => (current.status === 'checking' ? { status: 'idle' } : current));
      else void follow(id, undefined);
    }
    // Wait for a finish that another hook started, then follow what it left remembered.
    let unsubscribe: (() => void) | undefined;
    if (memory.isFinishing(fileName)) {
      unsubscribe = memory.subscribe(() => {
        if (memory.isFinishing(fileName)) return;
        unsubscribe?.();
        unsubscribe = undefined;
        resume();
      });
    } else {
      resume();
    }
    return () => {
      unsubscribe?.();
      isMountedRef.current = false;
      memory.markWatched(fileName, false);
      sessionRef.current?.controller.abort();
      sessionRef.current = undefined;
    };
  }, [client, fileName, follow, memory]);

  const convert = useCallback(() => {
    const base = promptName;
    sessionRef.current?.controller.abort();
    sessionRef.current = undefined;
    setState({ status: 'starting' });
    memory.markStarting(fileName);
    void (async () => {
      let outcome: ConversionOutcome;
      try {
        outcome = await client.start({ prompt: promptText, name: `${base}.md` });
      } catch (error) {
        outcome = buildFailedOutcome(error);
      }
      if (!outcome.ok) {
        memory.clearStarting(fileName);
        const failed: ConversionReport = { kind: 'failed', problems: outcome.problems };
        recordEndReport(readJournalOptions(), base, undefined, failed, 'not-started');
        if (!isMountedRef.current) return;
        callbacksRef.current.announce(`Creating the visualization of ${base} failed.`);
        setState({ status: 'idle', report: failed });
        return;
      }
      memory.remember(fileName, outcome.conversion.id);
      memory.clearStarting(fileName);
      callbacksRef.current.record({
        type: 'conversion-started',
        subjects: [base],
        data: {
          name: base,
          conversionId: outcome.conversion.id,
          connection: callbacksRef.current.connection(),
          simulated,
        },
      });
      // Leave a conversion that started after unmount to the page that next opens the prompt.
      if (!isMountedRef.current) return;
      callbacksRef.current.announce(`Creating a visualization of ${base}.`);
      const { conversion } = outcome;
      if (conversion.status === 'running') setState({ status: 'running', base, startedAt: conversion.startedAt });
      await follow(conversion.id, base);
    })();
  }, [client, fileName, follow, memory, promptName, promptText, readJournalOptions, simulated]);

  const cancel = useCallback(() => {
    const current = sessionRef.current;
    if (current === undefined) return;
    void (async () => {
      let outcome: ConversionOutcome;
      try {
        outcome = await client.cancel(current.id);
      } catch (error) {
        outcome = buildFailedOutcome(error);
      }
      if (!outcome.ok && outcome.reason === 'failed') {
        // Keep following: the conversion still runs.
        const messages = outcome.problems.map(({ message }) => message).join(' ');
        callbacksRef.current.announce(
          `Creating the visualization of ${current.base ?? promptName} was not cancelled. ${messages}`,
        );
        return;
      }
      const settled = findSettled(outcome);
      if (settled !== undefined) end(current, settled);
    })();
  }, [client, end, promptName]);

  const retry = useCallback(() => {
    if (state.status !== 'unsaved') return;
    void finish({ kind: 'save-again', text: state.text, record: state.record }, undefined);
  }, [finish, state]);

  return { state, convert, cancel, retry };
}

// region | Helpers
/** The conversion that the hook follows, and the base that names it once known. */
interface Session {
  id: string;
  base: string | undefined;
  controller: AbortController;
}

/** An outcome that ends the watch: a conversion that ended, or a failure to read it. */
type SettledOutcome = Exclude<ConversionOutcome, { ok: true }> | { ok: true; conversion: EndedConversionState };

/** Returns the state that shows a finished conversion. */
function buildFinishedState(finished: ConversionFinish): PromptConversionState {
  switch (finished.kind) {
    case 'reported':
      return { status: 'idle', report: finished.report };
    case 'unsaved':
      return { status: 'unsaved', text: finished.text, failure: finished.failure, record: finished.record };
    case 'written':
      return { status: 'idle' };
  }
}

/** Returns the outcome of a client call that threw, as a failure that names the error. */
function buildFailedOutcome(error: unknown): Extract<ConversionOutcome, { ok: false }> {
  return { ok: false, reason: 'failed', problems: [{ path: '', message: describeError(error) }] };
}

/** Returns the outcome when it ends the watch, or `undefined` while the conversion runs. */
function findSettled(outcome: ConversionOutcome): SettledOutcome | undefined {
  if (!outcome.ok) return outcome;
  const { conversion } = outcome;
  return conversion.status === 'running' ? undefined : { ok: true, conversion };
}

/** Returns the connection of a page without a choice of connection: the dev server's agent. */
function readDevServerConnection(): JournalConnection {
  return 'dev-server';
}
// endregion | Helpers
