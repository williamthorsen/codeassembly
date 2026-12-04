import type { EndedConversionState } from '../../conversion-protocol/conversion-schemas.ts';
import type { Charge } from '../../journal/charge.ts';
import type { Problem } from '../../schema/validate-config.ts';
import { measureRecord, readStateRecord } from './conversion-record.ts';

/**
 * Why a conversion did not produce a chart: its problems, a chart that does not load, an out-of-scope verdict, or a
 * cancellation. It also states what the conversion cost when the client reports that, and how long it ran when its
 * state records that. A failed conversion's report has one problem, whose message is the conversion's reason.
 *
 * @stage proposed
 * @experimental
 */
export type ConversionReport = (
  | { kind: 'cancelled' }
  | { kind: 'failed'; problems: Problem[] }
  | { kind: 'not-loaded'; problems: Problem[] }
  | { kind: 'out-of-scope'; reason: string }
) & { charge?: Charge | undefined; durationMs?: number | undefined };

/**
 * Returns the report on a conversion that ended without a text, with what it cost and how long it ran.
 *
 * @stage proposed
 * @experimental
 */
export function buildConversionReport(conversion: EndedConversionState, charge?: Charge): ConversionReport {
  const record = readStateRecord(conversion);
  const durationMs = record === undefined ? undefined : measureRecord(record);
  switch (conversion.status) {
    case 'cancelled':
      return { kind: 'cancelled', charge, durationMs };
    case 'failed':
      return { kind: 'failed', problems: [{ path: '', message: conversion.reason }], charge, durationMs };
    case 'done': {
      const { result } = conversion;
      if ('outOfScope' in result) return { kind: 'out-of-scope', reason: result.outOfScope.reason, charge, durationMs };
      return { kind: 'not-loaded', problems: result.ok ? [] : result.problems, charge, durationMs };
    }
  }
}
