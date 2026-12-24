import type { ReportLine } from '../../../lib/report-line.ts';

/** Joins the text of every line produced by one renderer as the terminal would show it, with each glyph named. */
export function joinLineText(lines: ReadonlyArray<ReportLine>): string {
  return lines
    .map((line) => ' '.repeat(line.indent ?? 0) + (line.glyph === undefined ? '' : `[${line.glyph}] `) + line.text)
    .join('\n');
}
