import type { ConfigDescription, ElementDescription } from '../layout/describe-config.ts';
import { listRuleTableSpans } from '../layout/describe-rule-tables.ts';
import type { Span, UnconvertedSpan } from '../schema/agent-logic-schema.ts';
import { findCommentSpans } from './find-comment-spans.ts';
import { findStructureSpans } from './find-structure-spans.ts';

/** How the chart uses a run of prompt text; `structure` is Markdown syntax, such as a heading line or a list marker. */
export type Coverage = 'ambient' | 'comment' | 'structure' | 'used' | 'unused' | 'unconverted';

/** A run of prompt text that the same element spans cover. */
export interface PromptSegment {
  start: number;
  end: number;
  text: string;
  coverage: Coverage;
  /** Paths of the elements whose spans cover the segment, narrowest span first. */
  paths: string[];
  /** The level of the Markdown heading whose line contains the segment, and whether the segment is its `#` marker. */
  heading?: { level: number; isMarker: boolean };
}

/**
 * Cuts the prompt at every span, comment, structure, and shown-span boundary into contiguous segments, each with the
 * elements that cover it.
 */
export function buildPromptSegments(
  prompt: string,
  description: ConfigDescription,
  unconverted: UnconvertedSpan[],
  shown: Span[] = [],
): PromptSegment[] {
  // The root's span is the whole prompt, so it would mark every segment.
  const elements = [...description.states.filter(({ parentId }) => parentId !== undefined), ...description.transitions];
  const elementSpans = [
    ...[...elements, ...description.ambient].map(({ path, source }) => ({
      path,
      start: source.start,
      end: source.end,
    })),
    // A gated action's passage belongs to the state or transition that takes the action.
    ...elements.flatMap((element) =>
      (element.kind === 'state' ? [...element.entry, ...element.exit] : element.actions)
        .map(({ source }) => source)
        .filter((source) => source !== undefined)
        .map(({ start, end }) => ({ path: element.path, start, end })),
    ),
    // A rule table's passages belong to the state that applies it, the root included.
    ...description.states.flatMap(({ path, ruleTables }) =>
      listRuleTableSpans(ruleTables).map(({ start, end }) => ({ path, start, end })),
    ),
  ];
  const ambientSpans = description.ambient.map(({ source }) => source);
  const commentSpans = findCommentSpans(prompt);
  const structureSpans = findStructureSpans(prompt);
  const headings = structureSpans.filter((span) => span.kind === 'heading');

  const cuts = new Set([0, prompt.length, ...headings.map(({ markerEnd }) => markerEnd)]);
  for (const { start, end } of [...elementSpans, ...unconverted, ...commentSpans, ...structureSpans, ...shown]) {
    cuts.add(start);
    cuts.add(end);
  }
  const points = [...cuts].toSorted((a, b) => a - b);

  const segments: PromptSegment[] = [];
  for (let index = 0; index < points.length - 1; index += 1) {
    const start = points[index] ?? 0;
    const end = points[index + 1] ?? prompt.length;
    const covering = elementSpans.filter((span) => span.start <= start && span.end >= end);
    // A stable sort keeps the description's order between spans of equal width.
    const paths = covering.toSorted((a, b) => a.end - a.start - (b.end - b.start)).map(({ path }) => path);
    const heading = headings.find((span) => span.start <= start && span.end >= end);
    segments.push({
      start,
      end,
      text: prompt.slice(start, end),
      coverage: findCoverage(
        start,
        end,
        { unconverted, ambient: ambientSpans, comments: commentSpans, structure: structureSpans },
        paths,
      ),
      paths,
      ...(heading !== undefined && { heading: { level: heading.level, isMarker: end <= heading.markerEnd } }),
    });
  }
  return segments;
}

/** Lists the lowercase words of an element's identifiers and prose, without common function words. */
export function listElementWords(element: ElementDescription): Set<string> {
  // An ambient instruction is its passage, so marking its words would mark every word.
  if (element.kind === 'ambient') return new Set();
  const texts =
    element.kind === 'state'
      ? [
          element.id,
          ...[...element.entry, ...element.exit].map(({ text }) => text),
          ...element.ruleTables.flatMap(({ rows }) =>
            rows.flatMap((row) => (row.kind === 'default' ? row.result : [row.condition, row.result])),
          ),
        ]
      : [element.event ?? '', element.guard ?? '', ...element.actions.map(({ text }) => text)];
  return new Set(texts.flatMap(splitWords));
}

/** Splits text into its lowercase words, dropping common function words. */
export function splitWords(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word !== '' && !STOP_WORDS.has(word));
}

// region | Helpers
/**
 * Returns a segment's coverage: unconverted before ambient, ambient before used, used before comment, and comment
 * before structure.
 */
function findCoverage(
  start: number,
  end: number,
  { unconverted, ambient, comments, structure }: Record<'ambient' | 'comments' | 'structure' | 'unconverted', Span[]>,
  paths: string[],
): Coverage {
  if (unconverted.some(covers)) return 'unconverted';
  if (ambient.some(covers)) return 'ambient';
  if (paths.length > 0) return 'used';
  if (comments.some(covers)) return 'comment';
  return structure.some(covers) ? 'structure' : 'unused';

  function covers(span: Span): boolean {
    return span.start <= start && span.end >= end;
  }
}

// Function words that every passage shares, which would make the bold meaningless.
const STOP_WORDS = new Set(
  'a an and are as at be by do does for from has have i if in into is it its no not of on once or our so that the their them then they this to us was we what when whether which with yes you your'.split(
    ' ',
  ),
);
// endregion | Helpers
