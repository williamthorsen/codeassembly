// Shapes that several modules of this package provide or consume. A type with a single provider is declared in that
// provider's module.

/** A knowledge-base root: the directory containing a `.kb/`, and that `.kb/` itself. */
export interface KbRoot {
  /** Absolute path to the directory containing the `.kb/` folder. */
  path: string;
  /** Absolute path to the `.kb/` directory itself. */
  kbDir: string;
}

/** A single knowledge base declared in a `kb.yaml` registry, normalized in memory. */
export interface KbRegistryEntry {
  /** The KB's name, taken from the `kbs` map key. */
  name: string;
  /** Absolute path to the KB's root directory (tilde expanded, relative resolved). */
  path: string;
  description?: string;
  /** Whether retrieval searches the KB without being asked to search every registered KB. */
  inDefaultScope?: boolean;
  readonly?: boolean;
  /** The GitHub repository from which the KB is cloned, as `owner/name`. */
  repo?: string;
  /** Which registry the entry came from. */
  source: 'user' | 'user-local' | 'project';
}

/** The merged, normalized KB registry. */
export interface KbRegistry {
  /** All KB entries: user-global entries merged with user-local and then project overrides. */
  entries: KbRegistryEntry[];
  /** The entry named by `default_kb`, resolved against `entries`; absent when `default_kb` is unset. */
  defaultKb?: KbRegistryEntry;
  /** The entry named by `feedback_kb`, resolved against `entries`; absent when `feedback_kb` is unset. */
  feedbackKb?: KbRegistryEntry;
  /** Absolute paths of the registry files that contributed entries. */
  sources: {
    user?: string;
    userLocal?: string;
    project?: string;
  };
}

/** Strongly-typed frontmatter for a note. */
export interface Frontmatter {
  title: string;
  /** The stored record-type discriminant (e.g. `assertion`, `event`). */
  recordType: string;
  /** Second-precision UTC timestamp (`YYYY-MM-DDTHH:MM:SSZ`); bare legacy `YYYY-MM-DD` dates remain valid. */
  created: string;
  /** Second-precision UTC timestamp (`YYYY-MM-DDTHH:MM:SSZ`); bare legacy `YYYY-MM-DD` dates remain valid. */
  updated: string;
  tags: string[];
  /** Optional and unknown fields, preserved through round-trip in insertion order. */
  extra: Record<string, unknown>;
}

/** The raw frontmatter slice plus parse diagnostics, kept so that rules can report at source line numbers. */
export interface FrontmatterRaw {
  /** The YAML text between the opening and closing `---` fences. */
  text: string;
  /** 1-based line of the opening `---` fence. */
  startLine: number;
  /** 1-based line of the closing `---` fence. */
  endLine: number;
  /** YAML parse error message, if the block could not be parsed. */
  parseError?: string;
}

/** A note parsed into frontmatter and body. */
export interface ParsedNote {
  /** Path or label from which the note was parsed. */
  path: string;
  /** The full original note content. */
  content: string;
  /** Typed frontmatter, or `null` when the note does not contain a frontmatter block or the block failed to parse. */
  frontmatter: Frontmatter | null;
  /** Raw frontmatter slice and diagnostics, or `null` when the note does not contain a `---` block. */
  frontmatterRaw: FrontmatterRaw | null;
  /** The note body (everything after the closing `---`). */
  body: string;
  /** 1-based line where the body begins. */
  bodyStartLine: number;
}

export type FindingSeverity = 'error' | 'warning';

/** A single validation finding produced by a rule. */
export interface Finding {
  /** Path or label to which the finding applies: a note, or the store file that declares the rule's subject. */
  path: string;
  /**
   * What the finding describes, defaulting to `note` when absent. A note-scoped finding is dropped when a run's
   * selection excludes its note; a vault-scoped one describes the store itself, so it survives every selection,
   * including one that does not match any notes at all.
   */
  scope?: 'note' | 'vault';
  /** 1-based source line number, when known. */
  line?: number;
  /** Rule code, e.g. `wikilinks.basename`. */
  rule: string;
  severity: FindingSeverity;
  message: string;
}

/** A lowercase-keyed map from tag alias to its canonical form. */
export type AliasMap = ReadonlyMap<string, string>;
