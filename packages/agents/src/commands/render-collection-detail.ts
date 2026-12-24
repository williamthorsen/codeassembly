import type { OutputStyle } from '@williamthorsen/toolbelt.terminal/candidate';

import type { ArtifactType } from '../lib/artifact-types.ts';
import type { CollectionDetail } from './library-show-collection.ts';
import { measureTypeCell, padType, TYPE_GLYPHS } from './render-library-table.ts';

/** One listed artifact of a section: its type and its slug. */
interface SectionEntry {
  readonly type: ArtifactType;
  readonly slug: string;
}

/**
 * Renders a collection's detail as text: a heading naming the collection and its source, then a `Members` section and
 * a `Deploys` section, each led by its count and listing one artifact per line, grouped by type. A computed membership
 * names its token beside the count. Pure and deterministic for a given (detail, style).
 */
export function renderCollectionDetail(detail: CollectionDetail, style: OutputStyle): string {
  const glyphs = TYPE_GLYPHS[style];
  const members: Array<SectionEntry> = [
    ...detail.members.rulebooks.map((slug) => ({ type: 'rulebook' as const, slug })),
    ...detail.members.skills.map((slug) => ({ type: 'skill' as const, slug })),
    ...detail.members.subagents.map((slug) => ({ type: 'subagent' as const, slug })),
    ...detail.members.collections.map((slug) => ({ type: 'collection' as const, slug })),
  ];
  const deploys: Array<SectionEntry> = [
    ...detail.deploys.rulebooks.map((slug) => ({ type: 'rulebook' as const, slug })),
    ...detail.deploys.skills.map((slug) => ({ type: 'skill' as const, slug })),
    ...detail.deploys.subagents.map((slug) => ({ type: 'subagent' as const, slug })),
  ];
  const typeColWidth = Math.max(
    0,
    ...[...members, ...deploys].map((entry) => measureTypeCell(glyphs[entry.type], entry.type)),
  );
  const token = detail.membership === 'explicit' ? '' : ` (${detail.membership})`;

  return [
    `${detail.slug}  (source: ${detail.source})`,
    '',
    `Members: ${members.length}${token}`,
    ...members.map((entry) => renderEntry(entry, glyphs, typeColWidth)),
    '',
    `Deploys: ${deploys.length}`,
    ...deploys.map((entry) => renderEntry(entry, glyphs, typeColWidth)),
  ].join('\n');
}

// region | Helpers

/** Builds an entry's line: an indent, its type cell padded to `typeColWidth` display cells, then its slug. */
function renderEntry(entry: SectionEntry, glyphs: (typeof TYPE_GLYPHS)[OutputStyle], typeColWidth: number): string {
  return `  ${padType(glyphs[entry.type], entry.type, typeColWidth)}  ${entry.slug}`;
}

// endregion | Helpers
