import { describeError } from '@williamthorsen/toolbelt.errors';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { ConversionClient, ConversionOutcome } from '../../client/create-conversion-client.ts';
import type { EndedConversionState } from '../../conversion-protocol/conversion-schemas.ts';
import { dropLastExtension } from '../../documents/stored-base.ts';
import type { Charge } from '../../journal/charge.ts';
import { type RecordJournalEvent, useRecordJournalEvent } from '../../journal/DocumentJournalContext.ts';
import type { ConversionEndOutcome, JournalConnection } from '../../journal/journal-events.ts';
import type { ConversionRecord } from '../../schema/agent-logic-schema.ts';
import type { LoadFailure } from '../hooks/document-types.ts';
import type { PromptDocument } from '../prompt-kind/prompt-kind.ts';
import { measureRecord, readStateRecord } from './conversion-record.ts';
import { buildConversionReport, type ConversionReport } from './conversion-report.ts';
import type { ConversionMemory } from './create-conversion-memory.ts';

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
  /** Whether the client simulates conversions, which the journal entries record. */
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
  const callbacks = useRef({ onLoaded, announce, describeReport, connection, isPageUpdate, record });
  useEffect(() => {
    callbacks.current = { onLoaded, announce, describeReport, connection, isPageUpdate, record };
  });
  const session = useRef<Session | undefined>(undefined);
  const isMounted = useRef(false);

  const recordEnd = useCallback(
    (name: string, conversionId: string | undefined, outcome: ConversionEndOutcome, measures: RunMeasures = {}) => {
      const { durationMs, charge } = measures;
      const data = { name, conversionId, outcome, durationMs, charge, simulated };
      callbacks.current.record({ type: 'conversion-ended', subjects: [name], data });
    },
    [simulated],
  );

  const recordReport = useCallback(
    (name: string, conversionId: string | undefined, ended: ConversionReport, outcome: ConversionEndOutcome) => {
      if (callbacks.current.isPageUpdate?.(ended) === true) {
        recordEnd(name, conversionId, 'page-updated', { charge: ended.charge });
        return;
      }
      recordEnd(name, conversionId, outcome, ended);
    },
    [recordEnd],
  );

  const report = useCallback((base: string, ended: ConversionReport) => {
    callbacks.current.announce(callbacks.current.describeReport(base, ended));
    setState({ status: 'idle', report: ended });
  }, []);

  const write = useCallback(
    async (text: string, ended: EndedRun | undefined, conversionRecord?: ConversionRecord) => {
      const failure = await callbacks.current.onLoaded(text, conversionRecord);
      const durationMs = conversionRecord === undefined ? undefined : measureRecord(conversionRecord);
      if (failure?.kind === 'store') {
        // Keep the id, so that a reload reads the result again and retries the write.
        memory.reportStatus(fileName, 'ended');
        setState({ status: 'unsaved', text, failure, record: conversionRecord });
        if (ended === undefined) recordSave(callbacks.current.record, promptName, 'failed');
        else recordEnd(promptName, ended.id, 'not-saved', { charge: ended.charge, durationMs });
        return;
      }
      memory.forget(fileName);
      if (failure === undefined) {
        setState({ status: 'idle' });
        if (ended === undefined) recordSave(callbacks.current.record, promptName, 'stored');
        else recordEnd(promptName, ended.id, 'converted', { charge: ended.charge, durationMs });
        return;
      }
      const notLoaded: ConversionReport = {
        kind: 'not-loaded',
        problems: failure.problems,
        charge: ended?.charge,
        durationMs,
      };
      report(promptName, notLoaded);
      recordEnd(promptName, ended?.id, 'not-loaded', notLoaded);
    },
    [fileName, memory, promptName, recordEnd, report],
  );

  const end = useCallback(
    (current: Session, outcome: SettledOutcome) => {
      if (session.current !== current) return;
      session.current = undefined;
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
        callbacks.current.announce(`The conversion of ${base} failed.`);
        setState({ status: 'idle', report: failed });
        recordReport(base, current.id, failed, 'failed');
        return;
      }
      const { conversion } = outcome;
      const charge = client.readCharge?.(current.id);
      if (conversion.status === 'done' && conversion.result.ok) {
        void write(conversion.result.text, { id: current.id, charge }, readStateRecord(conversion));
        return;
      }
      memory.forget(fileName);
      const ended = buildConversionReport(conversion, charge);
      report(base, ended);
      recordReport(base, current.id, ended, ended.kind);
    },
    [client, fileName, memory, promptName, recordReport, report, write],
  );

  const follow = useCallback(
    async (id: string, base: string | undefined) => {
      session.current?.controller.abort();
      const current: Session = { id, base, controller: new AbortController() };
      session.current = current;
      const outcomes = client.watch(id, { signal: current.controller.signal });
      try {
        for await (const outcome of outcomes) {
          if (session.current !== current) return;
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
    isMounted.current = true;
    // Report this prompt's conversion from here, so that `useConversionStatusCheck` does not read it as well.
    memory.markWatched(fileName, true);
    const id = memory.read(fileName);
    if (id !== undefined) void follow(id, undefined);
    return () => {
      isMounted.current = false;
      memory.markWatched(fileName, false);
      session.current?.controller.abort();
      session.current = undefined;
    };
  }, [client, fileName, follow, memory]);

  const convert = useCallback(() => {
    const base = promptName;
    session.current?.controller.abort();
    session.current = undefined;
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
        recordReport(base, undefined, failed, 'not-started');
        if (!isMounted.current) return;
        callbacks.current.announce(`The conversion of ${base} failed.`);
        setState({ status: 'idle', report: failed });
        return;
      }
      memory.remember(fileName, outcome.conversion.id);
      memory.clearStarting(fileName);
      callbacks.current.record({
        type: 'conversion-started',
        subjects: [base],
        data: {
          name: base,
          conversionId: outcome.conversion.id,
          connection: callbacks.current.connection(),
          simulated,
        },
      });
      // Leave a conversion that started after unmount to the page that next opens the prompt.
      if (!isMounted.current) return;
      callbacks.current.announce(`Converting ${base}.`);
      const { conversion } = outcome;
      if (conversion.status === 'running') setState({ status: 'running', base, startedAt: conversion.startedAt });
      await follow(conversion.id, base);
    })();
  }, [client, fileName, follow, memory, promptName, promptText, recordReport, simulated]);

  const cancel = useCallback(() => {
    const current = session.current;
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
        callbacks.current.announce(`The conversion of ${current.base ?? promptName} was not cancelled. ${messages}`);
        return;
      }
      const settled = findSettled(outcome);
      if (settled !== undefined) end(current, settled);
    })();
  }, [client, end, promptName]);

  const retry = useCallback(() => {
    if (state.status !== 'unsaved') return;
    void write(state.text, undefined, state.record);
  }, [state, write]);

  return { state, convert, cancel, retry };
}

// region | Helpers
/** The conversion whose result a write stores, and what it cost; absent for Save again, which writes it again. */
interface EndedRun {
  id: string;
  charge: Charge | undefined;
}

/** How long a conversion ran and what it cost, each when known. */
interface RunMeasures {
  durationMs?: number | undefined;
  charge?: Charge | undefined;
}

/** The conversion that the hook follows, and the base that names it once known. */
interface Session {
  id: string;
  base: string | undefined;
  controller: AbortController;
}

/** An outcome that ends the watch: a conversion that ended, or a failure to read it. */
type SettledOutcome = Exclude<ConversionOutcome, { ok: true }> | { ok: true; conversion: EndedConversionState };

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

/** Records Save again's write of a converted chart that the store did not receive the first time. */
function recordSave(record: RecordJournalEvent, name: string, outcome: 'failed' | 'stored'): void {
  record({ type: 'visualization-saved', subjects: [name], data: { name, outcome } });
}
// endregion | Helpers
