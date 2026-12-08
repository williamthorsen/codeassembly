import type { EntryRenderers } from '@williamthorsen/readout-journal';

import { describeCharge } from './charge.ts';
import type { ConversionEndOutcome, DocumentJournalEvents, JournalConnection } from './journal-events.ts';

/** The severity that marks an entry: `undefined` for a success, which a list leaves unmarked. */
export type EntrySeverity = 'danger' | 'information' | 'warning' | undefined;

/** An entry's sentence and the severity of its outcome. */
export interface EntrySentence {
  text: string;
  severity: EntrySeverity;
}

/** The sentence of each type of entry, which an app renders through `renderEntry` and marks by its severity. */
export const DOCUMENT_JOURNAL_SENTENCES: EntryRenderers<DocumentJournalEvents, EntrySentence> = {
  'conversion-ended': ({ data }) => {
    const sentence = describeEnd(data.name, data.outcome, data.durationMs);
    const charge = data.charge === undefined ? '' : ` ${describeCharge(data.charge)}`;
    return { text: `${sentence}${charge}${simulationSuffix(data.simulated)}`, severity: END_SEVERITIES[data.outcome] };
  },
  'conversion-started': ({ data }) => ({
    text: `Started creating a visualization of ${data.name} ${CONNECTION_PHRASES[data.connection]}${simulationSuffix(data.simulated)}`,
    severity: undefined,
  }),
  'document-deleted': ({ data }) => {
    if (data.outcome === 'failed') {
      return { text: withDetail(`Did not delete ${data.name}`, data.detail), severity: 'danger' };
    }
    if (data.filesKept === undefined || data.filesKept.length === 0) {
      return { text: `Deleted ${data.name}`, severity: undefined };
    }
    const kept = new Intl.ListFormat('en', { type: 'conjunction' }).format(data.filesKept);
    return { text: `Deleted ${data.name}, but the store kept ${kept}`, severity: 'warning' };
  },
  'document-exported': ({ data }) => ({ text: `Downloaded ${data.fileName}`, severity: undefined }),
  'document-imported': ({ data }) => {
    if (data.outcome === 'failed') {
      return { text: withDetail(`Did not import ${data.name}`, data.detail), severity: 'danger' };
    }
    const kind = data.kind === 'prompt' ? 'prompt' : 'prompt-logic file';
    const replaced = data.replaced ? ', replacing the stored document' : '';
    return { text: `Imported ${kind} ${data.name}${replaced}`, severity: undefined };
  },
  'document-renamed': ({ data }) =>
    data.outcome === 'renamed'
      ? { text: `Renamed ${data.from} to ${data.to}`, severity: undefined }
      : { text: withDetail(`Did not rename ${data.from}`, data.detail), severity: 'danger' },
  'visualization-saved': ({ data }) =>
    data.outcome === 'stored'
      ? { text: `Saved the visualization of ${data.name}`, severity: undefined }
      : { text: `Did not save the visualization of ${data.name}`, severity: 'danger' },
};

// region | Helpers
const CONNECTION_PHRASES: Record<JournalConnection, string> = {
  'dev-server': 'on the dev server',
  'free-service': 'on the free service',
  'own-account': 'on your own account',
};

const END_SEVERITIES: Record<ConversionEndOutcome, EntrySeverity> = {
  cancelled: 'information',
  converted: undefined,
  failed: 'danger',
  'not-loaded': 'danger',
  'not-saved': 'danger',
  'not-started': 'danger',
  'out-of-scope': 'warning',
  'page-updated': 'warning',
};

/** The text of a zero duration, which `Intl.DurationFormat` formats as an empty string. */
const ZERO_DURATION = '0 sec';

/** Returns the sentence that states how a conversion ended and, when known, how long it ran. */
function describeEnd(name: string, outcome: ConversionEndOutcome, durationMs: number | undefined): string {
  switch (outcome) {
    case 'cancelled':
      return `Creating the visualization of ${name} was cancelled${describeRun('after', durationMs)}.`;
    case 'converted':
      return `Created a visualization of ${name}${describeRun('in', durationMs)}.`;
    case 'failed':
      return `Creating the visualization of ${name} failed${describeRun('after', durationMs)}.`;
    case 'not-loaded':
      return `Created a visualization of ${name}, but the chart did not load.`;
    case 'not-saved':
      return `Created a visualization of ${name}, but it was not saved.`;
    case 'not-started':
      return `Creating the visualization of ${name} did not start.`;
    case 'out-of-scope':
      return `Creating the visualization of ${name} was refused as out of scope${describeRun('after', durationMs)}.`;
    case 'page-updated':
      return `Creating the visualization of ${name} stopped when the page was updated.`;
  }
}

/** Returns the phrase that states how long a conversion ran, or nothing when it did not record that. */
function describeRun(preposition: string, durationMs: number | undefined): string {
  return durationMs === undefined ? '' : ` ${preposition} ${formatDuration(durationMs)}`;
}

/**
 * Returns a duration in words, such as `1 min, 23 sec`, floored to whole seconds, with zero units omitted; a duration
 * under one second, or a negative one, reads as `0 sec`. The formatter is created here rather than at module load, so
 * that a runtime without `Intl.DurationFormat` fails only when it states a duration.
 */
function formatDuration(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(durationMs / 1000));
  if (totalSeconds === 0) return ZERO_DURATION;
  return new Intl.DurationFormat('en', { style: 'short' }).format({
    hours: Math.floor(totalSeconds / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
  });
}

/** Returns the suffix that marks a simulated conversion's entry. */
function simulationSuffix(simulated: boolean): string {
  return simulated ? ' (simulation)' : '';
}

/** Returns a failure's sentence followed by the page's announcement of it, when one was recorded. */
function withDetail(sentence: string, detail: string | undefined): string {
  return detail === undefined ? sentence : `${sentence}: ${detail}`;
}
// endregion | Helpers
