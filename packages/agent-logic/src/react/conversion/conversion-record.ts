import type { EndedConversionState } from '../../conversion-protocol/conversion-schemas.ts';
import { type ConversionRecord, conversionRecordSchema } from '../../schema/agent-logic-schema.ts';

/** Returns the milliseconds from the record's start to its end. */
export function measureRecord({ startedAt, endedAt }: ConversionRecord): number {
  return Date.parse(endedAt) - Date.parse(startedAt);
}

/**
 * Returns the record of an ended conversion's start and end, or `undefined` when either is malformed or its end
 * precedes its start.
 */
export function readStateRecord({ startedAt, endedAt }: EndedConversionState): ConversionRecord | undefined {
  const parsed = conversionRecordSchema.safeParse({ startedAt, endedAt });
  if (!parsed.success) return undefined;
  return measureRecord(parsed.data) < 0 ? undefined : parsed.data;
}
