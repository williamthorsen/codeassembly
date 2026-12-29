import { posix } from 'node:path';

import { buildVaultIndex, type VaultIndex } from '../vault-integrity/build-vault-index.ts';
import { lookupKey, maskFencedCode, maskInlineCode, scanWikilinks } from '../vault-integrity/wikilink-parse.ts';
import type { AssignedRecord, PathAssignment } from './assign-paths.ts';
import type { StoreInventory } from './inventory.ts';
import type { ConversionRefusal } from './types.ts';

/** What a link rewrite resolves against: the store's files, its records' identities, and every file's new path. */
export interface LinkContext {
  /** Every store-relative path of the legacy store. */
  files: ReadonlySet<string>;
  /** The Markdown files under `content/`, by basename, as `kb check` resolves a wikilink. */
  index: VaultIndex;
  assignment: PathAssignment;
  /** The text of each record's headings, by the anchor that a Markdown renderer gives it, by legacy record path. */
  headings: ReadonlyMap<string, ReadonlyMap<string, string>>;
}

/** Builds the context against which the links of a store's bodies resolve. */
export function buildLinkContext(inventory: StoreInventory, assignment: PathAssignment): LinkContext {
  const notes = [...inventory.records.map((record) => record.path), ...inventory.notes.map((note) => note.path)];
  return {
    files: new Set(inventory.files),
    index: buildVaultIndex(notes.map((path) => ({ path }))),
    assignment,
    headings: new Map(inventory.records.map((record) => [record.path, indexHeadings(record.tail)])),
  };
}

/**
 * Rewrites the links in the body of the record at the legacy path `from`. A wikilink or a relative Markdown link to a
 * record becomes `[[<stem>|<label>]]`, or `[[<stem>#<heading>|<label>]]` for a heading link, keeping the link's own
 * label or else taking the target's title. A Markdown link's anchor becomes the text of the target's heading that has
 * that anchor. A link to another file becomes a relative Markdown link from the record's new folder. An embed of a
 * file that is not a record stays as written. A link that names another store, that resolves to more than one file or
 * to none, or whose anchor does not match any heading of its record, is refused.
 */
export function rewriteRecordBody(
  body: string,
  from: string,
  context: LinkContext,
): { body: string; refusals: ConversionRefusal[] } {
  const refusals: ConversionRefusal[] = [];
  const replacements: Replacement[] = [];
  const fromFolder = posix.dirname(context.assignment.newPaths.get(from) ?? from);

  for (const link of scanWikilinks(body)) {
    const parsed = parseWikilink(link.inner);
    const isEmbed = link.match.startsWith('!');
    if (link.store !== undefined) {
      refusals.push({ path: from, reason: `the link ${link.match} names the store ${link.store}` });
      continue;
    }
    const resolved = resolveWikilink(link.target, context, from, link.match);
    if ('reason' in resolved) {
      refusals.push(resolved);
      continue;
    }
    const target = context.assignment.records.get(resolved.path);
    if (target !== undefined) {
      replacements.push({ start: link.offset, match: link.match, text: formatRecordLink(target, parsed, isEmbed) });
    } else if (!isEmbed) {
      const relative = buildRelativeLink(fromFolder, context.assignment.newPaths.get(resolved.path) ?? resolved.path);
      const anchor = parsed.heading === undefined ? '' : `#${deriveAnchor(parsed.heading)}`;
      const text = `[${parsed.label ?? formatDefaultLabel(parsed)}](${relative}${anchor})`;
      replacements.push({ start: link.offset, match: link.match, text });
    }
  }

  for (const link of scanMarkdownLinks(body)) {
    const resolved = resolveMarkdownLink(link, from, context);
    if (resolved.kind === 'external') continue;
    if (resolved.kind === 'missing') {
      refusals.push({ path: from, reason: `the link ${link.match} does not resolve to a file of the store` });
      continue;
    }
    const target = context.assignment.records.get(resolved.path);
    if (target !== undefined) {
      const heading = resolveFragment(link, resolved.path, context);
      if (heading === null) {
        const reason = `the link ${link.match} names an anchor that does not match any heading of its record`;
        refusals.push({ path: from, reason });
        continue;
      }
      const text = formatRecordLink(target, { label: link.text || undefined, heading }, false);
      replacements.push({ start: link.offset, match: link.match, text });
      continue;
    }
    const targetPath = context.assignment.newPaths.get(resolved.path) ?? resolved.path;
    if (posix.normalize(posix.join(fromFolder, safeDecode(link.destination))) === targetPath) continue;
    const relative = buildRelativeLink(fromFolder, targetPath);
    const fragment = link.fragment === undefined ? '' : `#${link.fragment}`;
    replacements.push({ start: link.offset, match: link.match, text: `[${link.text}](${relative}${fragment})` });
  }

  return { body: applyReplacements(body, replacements), refusals };
}

/**
 * Rewrites the links to records in the body of the sidecar at the legacy path `from`, as {@link rewriteRecordBody}
 * does, keeping as written an anchor that does not match any heading. Every other link stays as written, because
 * memex does not read a sidecar's links.
 */
export function rewriteSidecarBody(body: string, from: string, context: LinkContext): string {
  const replacements: Replacement[] = [];
  for (const link of scanWikilinks(body)) {
    if (link.store !== undefined) continue;
    const resolved = resolveWikilink(link.target, context, from, link.match);
    const target = 'reason' in resolved ? undefined : context.assignment.records.get(resolved.path);
    if (target === undefined) continue;
    const text = formatRecordLink(target, parseWikilink(link.inner), link.match.startsWith('!'));
    replacements.push({ start: link.offset, match: link.match, text });
  }
  for (const link of scanMarkdownLinks(body)) {
    const resolved = resolveMarkdownLink(link, from, context);
    if (resolved.kind !== 'file') continue;
    const target = context.assignment.records.get(resolved.path);
    if (target === undefined) continue;
    const heading = resolveFragment(link, resolved.path, context) ?? link.fragment;
    const text = formatRecordLink(target, { label: link.text || undefined, heading }, false);
    replacements.push({ start: link.offset, match: link.match, text });
  }
  return applyReplacements(body, replacements);
}

// region | Helpers

/** A relative Markdown link found in a body. */
interface MarkdownLink {
  /** The whole link, `[text](destination)`. */
  match: string;
  offset: number;
  text: string;
  /** The destination as written, without its fragment or the angle brackets around it. */
  destination: string;
  /** The decoded fragment after `#`, when the destination has one. */
  fragment?: string;
}

/** The parts of a wikilink's inner text. */
interface ParsedWikilink {
  /** The text before the label: the target and its heading, as written. */
  destination: string;
  heading?: string | undefined;
  label?: string | undefined;
}

/** What a relative Markdown link names: a file of the store, a file that the store lacks, or a target outside it. */
type ResolvedMarkdownLink = { kind: 'external' } | { kind: 'file'; path: string } | { kind: 'missing' };

/** A span of a body to replace. */
interface Replacement {
  start: number;
  match: string;
  text: string;
}

/** Matches an ATX heading line and captures its text, without the closing sequence of `#`. */
const ATX_HEADING = /^ {0,3}#{1,6}[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/gm;

/**
 * Matches an inline Markdown link that is not an image: its text, and a destination in angle brackets or without
 * whitespace, optionally followed by a quoted title.
 */
const MARKDOWN_LINK = /(?<![!\\])\[([^\]\n]*)\]\(\s*(<[^>\n]+>|[^)\s]+)(?:\s+"[^"\n]*")?\s*\)/g;

/** Matches a destination that names a scheme, such as `https:` or `mailto:`. */
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/** Replaces each span of `body`, from the last to the first, so that earlier offsets stay valid. */
function applyReplacements(body: string, replacements: readonly Replacement[]): string {
  const lastFirst = replacements.toSorted((a, b) => b.start - a.start);
  let result = body;
  for (const { start, match, text } of lastFirst) {
    result = `${result.slice(0, start)}${text}${result.slice(start + match.length)}`;
  }
  return result;
}

/** Returns the relative Markdown destination of `target` from `folder`, each segment percent-encoded. */
function buildRelativeLink(folder: string, target: string): string {
  return posix.relative(folder, target).split('/').map(encodeURIComponent).join('/');
}

/** Derives the anchor that a Markdown renderer gives a heading: lowercase, punctuation removed, spaces as hyphens. */
function deriveAnchor(heading: string): string {
  return heading
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replaceAll(/\s/g, '-');
}

/** Returns the label of a wikilink without one: its target, followed by ` > <heading>` for a heading link. */
function formatDefaultLabel(link: ParsedWikilink): string {
  if (link.heading === undefined) return link.destination;
  return `${link.destination.slice(0, link.destination.indexOf('#')).trim()} > ${link.heading}`;
}

/**
 * Formats a link to a record. The label is the link's own, or else the target's title, followed by ` > <heading>` for
 * a heading link.
 */
function formatRecordLink(target: AssignedRecord, link: Omit<ParsedWikilink, 'destination'>, isEmbed: boolean): string {
  const heading = link.heading === undefined ? '' : `#${link.heading}`;
  const label = link.label ?? (link.heading === undefined ? target.title : `${target.title} > ${link.heading}`);
  return `${isEmbed ? '!' : ''}[[${target.stem}${heading}|${label}]]`;
}

/** Maps the anchor of each heading of a body outside fenced code to the heading's text, keeping the first one. */
function indexHeadings(body: string): Map<string, string> {
  const headings = new Map<string, string>();
  for (const [, text = ''] of maskFencedCode(body).matchAll(ATX_HEADING)) {
    const anchor = deriveAnchor(text);
    if (!headings.has(anchor)) headings.set(anchor, text);
  }
  return headings;
}

/** Splits a wikilink's inner text into its destination, heading, and label. */
function parseWikilink(inner: string): ParsedWikilink {
  const separator = inner.indexOf('|');
  const destination = separator === -1 ? inner : inner.slice(0, separator);
  const label = separator === -1 ? undefined : inner.slice(separator + 1);
  const hash = destination.indexOf('#');
  const heading = hash === -1 ? undefined : destination.slice(hash + 1).trim();
  return { destination, heading: heading === '' ? undefined : heading, label };
}

/**
 * Returns the text of the heading of the record at the legacy path `path` whose anchor is the link's fragment,
 * `undefined` for a link without a fragment, or `null` when the fragment does not match any of its headings.
 */
function resolveFragment(link: MarkdownLink, path: string, context: LinkContext): string | null | undefined {
  if (link.fragment === undefined) return undefined;
  return context.headings.get(path)?.get(link.fragment.toLowerCase()) ?? null;
}

/**
 * Resolves a relative Markdown link from the file at the legacy path `from` to a store-relative path. A link with a
 * scheme, a fragment alone, or an absolute path is external.
 */
function resolveMarkdownLink(link: MarkdownLink, from: string, context: LinkContext): ResolvedMarkdownLink {
  if (link.destination === '' || SCHEME.test(link.destination) || link.destination.startsWith('/')) {
    return { kind: 'external' };
  }
  const path = posix.normalize(posix.join(posix.dirname(from), safeDecode(link.destination)));
  return context.files.has(path) ? { kind: 'file', path } : { kind: 'missing' };
}

/** Resolves a wikilink target by basename, or refuses one that resolves to more than one file or to none. */
function resolveWikilink(
  target: string,
  context: LinkContext,
  from: string,
  match: string,
): ConversionRefusal | { path: string } {
  const paths = [...(context.index.get(lookupKey(target)) ?? [])];
  const [path] = paths;
  if (paths.length === 1 && path !== undefined) return { path };
  const reason = paths.length === 0 ? 'does not resolve to a file' : `resolves to ${paths.length} files`;
  return { path: from, reason: `the link ${match} ${reason}` };
}

/** Decodes a percent-encoded destination, or returns it as written when it is not valid percent-encoding. */
function safeDecode(destination: string): string {
  try {
    return decodeURIComponent(destination);
  } catch {
    return destination;
  }
}

/** Yields every relative Markdown link of a body outside code, with offsets into the body as passed in. */
function* scanMarkdownLinks(body: string): Generator<MarkdownLink> {
  const masked = maskInlineCode(maskFencedCode(body));
  for (const match of masked.matchAll(MARKDOWN_LINK)) {
    const [whole, text = '', written = ''] = match;
    const unwrapped = written.startsWith('<') ? written.slice(1, -1) : written;
    const hash = unwrapped.indexOf('#');
    const destination = hash === -1 ? unwrapped : unwrapped.slice(0, hash);
    const fragment = hash === -1 ? undefined : safeDecode(unwrapped.slice(hash + 1));
    yield {
      match: whole,
      offset: match.index,
      text,
      destination,
      ...(fragment !== undefined && fragment !== '' && { fragment }),
    };
  }
}

// endregion | Helpers
