import type { EndedConversionState } from '../../conversion-protocol/conversion-schemas.ts';
import type { Charge } from '../../journal/charge.ts';
import type { RecordJournalEvent } from '../../journal/DocumentJournalContext.ts';
import type { ConversionEndOutcome } from '../../journal/journal-events.ts';
import type { ConversionRecord } from '../../schema/agent-logic-schema.ts';
import type { LoadFailure } from '../hooks/document-types.ts';
import { measureRecord, readStateRecord } from './conversion-record.ts';
import { buildConversionReport, type ConversionReport } from './conversion-report.ts';
import type { ConversionMemory } from './create-conversion-memory.ts';
import type { ChartWriter } from './usePromptConversion.ts';

/** What a finish leaves for its caller to show: a written chart, an unsaved one to offer again, or a report. */
export type ConversionFinish =
  | { kind: 'reported'; report: ConversionReport }
  | { kind: 'unsaved'; text: string; failure: LoadFailure; record?: ConversionRecord | undefined }
  | { kind: 'written' };

/** What a finish needs from the hook that calls it. */
export interface ConversionFinishing {
  memory: ConversionMemory;
  promptFileName: string;
  /** The document name under which the journal records the conversion and its chart. */
  name: string;
  /**
   * The name under which a conversion that ended without a chart is announced and recorded, when it differs from
   * `name`, as for a conversion that started under the document's earlier name.
   */
  base?: string | undefined;
  writeChart: ChartWriter;
  announce: (text: string) => void;
  describeReport: (base: string, report: ConversionReport) => string;
  isPageUpdate?: ((report: ConversionReport) => boolean) | undefined;
  record: RecordJournalEvent;
  simulated: boolean;
}

/**
 * What to finish: a conversion that ended, by its id and what it cost, or, for Save again, a chart that the store
 * refused, to write again.
 */
export type FinishedRun =
  | { kind: 'ended'; id: string; conversion: EndedConversionState; charge?: Charge | undefined }
  | { kind: 'save-again'; text: string; record?: ConversionRecord | undefined };

/**
 * Finishes a conversion: writes its chart, or announces the report on a conversion that ended without one, records its
 * end in the journal, and forgets it, or keeps it as `ended` when the store refuses the chart. Marks the conversion as
 * finishing in the memory until it returns, so that no other hook finishes it meanwhile.
 */
export async function finishConversion(run: FinishedRun, finishing: ConversionFinishing): Promise<ConversionFinish> {
  const { memory, promptFileName } = finishing;
  memory.markFinishing(promptFileName, true);
  try {
    if (run.kind === 'save-again') return await writeChart(run.text, undefined, run.record, finishing);
    const { id, conversion, charge } = run;
    if (conversion.status === 'done' && conversion.result.ok) {
      return await writeChart(conversion.result.text, { id, charge }, readStateRecord(conversion), finishing);
    }
    memory.forget(promptFileName);
    const report = buildConversionReport(conversion, charge);
    const base = finishing.base ?? finishing.name;
    finishing.announce(finishing.describeReport(base, report));
    recordEndReport(finishing, base, id, report, report.kind);
    return { kind: 'reported', report };
  } finally {
    memory.markFinishing(promptFileName, false);
  }
}

/**
 * Records the end of a conversion that ended without a chart, as `page-updated` without a duration when the report
 * shows that a page update stopped it.
 */
export function recordEndReport(
  finishing: Pick<ConversionFinishing, 'isPageUpdate' | 'record' | 'simulated'>,
  name: string,
  conversionId: string | undefined,
  report: ConversionReport,
  outcome: ConversionEndOutcome,
): void {
  if (finishing.isPageUpdate?.(report) === true) {
    recordEnd(finishing, name, conversionId, 'page-updated', { charge: report.charge });
    return;
  }
  recordEnd(finishing, name, conversionId, outcome, report);
}

// region | Helpers
/** The conversion whose chart a write stores, and what it cost; absent for Save again. */
interface EndedRun {
  id: string;
  charge: Charge | undefined;
}

/** How long a conversion ran and what it cost, each when known. */
interface RunMeasures {
  durationMs?: number | undefined;
  charge?: Charge | undefined;
}

/** Returns the record marked as simulated when the conversion was, and the record unchanged otherwise. */
function markRecord(record: ConversionRecord | undefined, simulated: boolean): ConversionRecord | undefined {
  return record !== undefined && simulated ? { ...record, simulated: true } : record;
}

/** Records the end of a conversion with its outcome and measures. */
function recordEnd(
  { record, simulated }: Pick<ConversionFinishing, 'record' | 'simulated'>,
  name: string,
  conversionId: string | undefined,
  outcome: ConversionEndOutcome,
  { durationMs, charge }: RunMeasures,
): void {
  record({
    type: 'conversion-ended',
    subjects: [name],
    data: { name, conversionId, outcome, durationMs, charge, simulated },
  });
}

/** Records Save again's write of a converted chart that the store did not receive the first time. */
function recordSave(record: RecordJournalEvent, name: string, outcome: 'failed' | 'stored'): void {
  record({ type: 'visualization-saved', subjects: [name], data: { name, outcome } });
}

/** Writes a converted chart, and records and reports what became of it. */
async function writeChart(
  text: string,
  ended: EndedRun | undefined,
  unmarkedRecord: ConversionRecord | undefined,
  finishing: ConversionFinishing,
): Promise<ConversionFinish> {
  const { memory, promptFileName, name } = finishing;
  const conversionRecord = markRecord(unmarkedRecord, finishing.simulated);
  const failure = await finishing.writeChart(text, conversionRecord);
  const durationMs = conversionRecord === undefined ? undefined : measureRecord(conversionRecord);
  if (failure?.kind === 'store') {
    // Keep the id, so that a prompt view or a reload reads the result again and offers Save again.
    memory.reportStatus(promptFileName, 'ended');
    if (ended === undefined) recordSave(finishing.record, name, 'failed');
    else recordEnd(finishing, name, ended.id, 'not-saved', { charge: ended.charge, durationMs });
    return { kind: 'unsaved', text, failure, record: conversionRecord };
  }
  memory.forget(promptFileName);
  if (failure === undefined) {
    if (ended === undefined) recordSave(finishing.record, name, 'stored');
    else recordEnd(finishing, name, ended.id, 'converted', { charge: ended.charge, durationMs });
    return { kind: 'written' };
  }
  const report: ConversionReport = {
    kind: 'not-loaded',
    problems: failure.problems,
    charge: ended?.charge,
    durationMs,
  };
  finishing.announce(finishing.describeReport(name, report));
  recordEnd(finishing, name, ended?.id, 'not-loaded', report);
  return { kind: 'reported', report };
}
// endregion | Helpers
