/** @noformat -- @generated. Do not edit. Compiled by rdy. */
/* eslint-disable */
export const __readyupVersion = "0.47.3";


// .readyup/kits/default.ts
import { dirname, join, relative } from "node:path";
import { defineRdyKit } from "readyup";
import { fileExists, readFile } from "readyup/check-utils";

// .readyup/lib/guidance-constraints.ts
var HARNESS_PATH_REGEX = /(?:~\/)?\.(?:claude|rovo)\//;
var RULEBOOK_MARKER_REGEX = /<!--\s*\/?\s*rulebook:/;
function describeViolations(violations) {
  return violations.map((violation) => `line ${violation.lineNumber}: ${violation.text.trim()}`).join("; ");
}
function findHarnessScopedPaths(content) {
  return findMatchingLines(content, HARNESS_PATH_REGEX);
}
function findRulebookMarkers(content) {
  return findMatchingLines(content, RULEBOOK_MARKER_REGEX);
}
function findMatchingLines(content, pattern) {
  const violations = [];
  const numberedLines = content.split("\n").entries();
  for (const [index, text] of numberedLines) {
    if (pattern.test(text)) {
      violations.push({ lineNumber: index + 1, text });
    }
  }
  return violations;
}

// .readyup/lib/guidance-import.ts
import { homedir } from "node:os";
import { isAbsolute, resolve } from "node:path";
var CODE_SPAN_PATTERN = /(`+)[^\n]*?\1/g;
var FENCE_CLOSER_PATTERN = /^ {0,3}(`{3,}|~{3,})[ \t]*$/;
var FENCE_OPENER_PATTERN = /^ {0,3}(`{3,}|~{3,})/;
var IMPORT_PATTERN = /(?<=^|\s)@\S+/g;
function resolveGuidanceImports(documentText, importingDirPath, guidancePath) {
  const resolvedPaths = maskCodeSpans(maskFencedBlocks(documentText)).matchAll(IMPORT_PATTERN).map((match) => resolveImportPath(match[0].slice(1), importingDirPath)).toArray();
  return {
    doesReachGuidance: resolvedPaths.includes(resolve(guidancePath)),
    resolvedPaths
  };
}
function maskCodeSpans(documentText) {
  return documentText.replaceAll(CODE_SPAN_PATTERN, (span) => " ".repeat(span.length));
}
function maskFencedBlocks(documentText) {
  const lines = documentText.split("\n");
  let openDelimiter;
  for (const [index, line] of lines.entries()) {
    if (openDelimiter === void 0) {
      const opener = FENCE_OPENER_PATTERN.exec(line)?.[1];
      if (opener !== void 0) {
        openDelimiter = opener;
        lines[index] = "";
      }
      continue;
    }
    const closer = FENCE_CLOSER_PATTERN.exec(line)?.[1];
    if (closer?.startsWith(openDelimiter) === true) {
      openDelimiter = void 0;
    }
    lines[index] = "";
  }
  return lines.join("\n");
}
function resolveImportPath(importPath, importingDirPath) {
  if (importPath === "~" || importPath.startsWith("~/")) {
    return resolve(homedir(), importPath.slice(2));
  }
  if (isAbsolute(importPath)) {
    return resolve(importPath);
  }
  return resolve(importingDirPath, importPath);
}

// .readyup/lib/guidance-size.ts
function countGuidanceLines(content) {
  if (content === "") {
    return 0;
  }
  const withoutFinalNewline = content.endsWith("\n") ? content.slice(0, -1) : content;
  return withoutFinalNewline.split("\n").length;
}

// .readyup/lib/guidance-staleness.ts
import { runGit } from "readyup/check-utils";
var COMMIT_MARKER = "COMMIT";
var INCIDENTAL_FILE_PATTERN = /(^|\/)(package\.json|package-lock\.json|pnpm-lock\.yaml|yarn\.lock)$/;
async function readGuidanceStaleness(repoPath, guidancePath) {
  let stamp;
  try {
    stamp = await runGit(repoPath, "log", "-1", "--format=%H %ct", "--", guidancePath);
  } catch {
    return void 0;
  }
  const separatorIndex = stamp.indexOf(" ");
  if (separatorIndex === -1) {
    return void 0;
  }
  const commitSha = stamp.slice(0, separatorIndex);
  const lastModifiedEpochSec = Number(stamp.slice(separatorIndex + 1));
  if (!Number.isFinite(lastModifiedEpochSec)) {
    return void 0;
  }
  const log = await runGit(repoPath, "log", `--pretty=format:${COMMIT_MARKER}`, "--name-only", `${commitSha}..HEAD`);
  return { lastModifiedEpochSec, meaningfulCommitCount: countMeaningfulCommits(log) };
}
function countMeaningfulCommits(log) {
  let count = 0;
  let hasMeaningfulFile = false;
  for (const line of log.split("\n")) {
    if (line === COMMIT_MARKER) {
      if (hasMeaningfulFile) {
        count += 1;
      }
      hasMeaningfulFile = false;
      continue;
    }
    if (line !== "" && !INCIDENTAL_FILE_PATTERN.test(line)) {
      hasMeaningfulFile = true;
    }
  }
  return hasMeaningfulFile ? count + 1 : count;
}
function formatUtcDate(epochSec) {
  return new Date(epochSec * 1e3).toISOString().slice(0, 10);
}

// .readyup/kits/default.ts
var GUIDANCE_PATH = "AGENTS.md";
var CLAUDE_MEMORY_PATH = ".claude/CLAUDE.md";
var PREFERENCES_PATH = ".agents/preferences.yaml";
var STALE_COMMIT_THRESHOLD = 20;
var AMBIENT_LINE_BUDGET = 200;
var REFRESH_FIX = `Run \`/update-project-guidance\` to refresh ${GUIDANCE_PATH}`;
var default_default = defineRdyKit({
  description: "Project-guidance wiring, freshness, and size",
  checklists: [
    {
      name: "guidance",
      checks: [
        {
          name: `${GUIDANCE_PATH} is non-empty`,
          check: () => {
            const content = readFile(GUIDANCE_PATH);
            return content !== void 0 && content.trim().length > 0;
          },
          fix: `Run \`/update-project-guidance\` to author ${GUIDANCE_PATH} with the context that agents need`
        },
        {
          name: `${CLAUDE_MEMORY_PATH} imports ${GUIDANCE_PATH}`,
          check: () => {
            const content = readFile(CLAUDE_MEMORY_PATH);
            if (content === void 0) {
              return { ok: false, detail: `${CLAUDE_MEMORY_PATH} is absent` };
            }
            const outcome = resolveGuidanceImports(
              content,
              join(process.cwd(), dirname(CLAUDE_MEMORY_PATH)),
              join(process.cwd(), GUIDANCE_PATH)
            );
            if (outcome.doesReachGuidance) {
              return true;
            }
            return { ok: false, detail: describeImportTargets(outcome.resolvedPaths) };
          },
          fix: `Put \`@${relative(dirname(CLAUDE_MEMORY_PATH), GUIDANCE_PATH)}\` on a line of its own in ${CLAUDE_MEMORY_PATH}; Claude Code resolves the path against that file's own directory, not the repository root`
        },
        {
          name: `${PREFERENCES_PATH} is present`,
          check: () => fileExists(PREFERENCES_PATH),
          fix: `Create ${PREFERENCES_PATH} declaring \`project.slug\` and \`project.ticket_ref_prefix\`, the keys that the agent skills read to place their artifacts and render ticket references; in a knowledge base, run \`kb scaffold\``
        },
        {
          name: `${GUIDANCE_PATH} is current`,
          severity: "recommend",
          skip: () => fileExists(GUIDANCE_PATH) ? false : `${GUIDANCE_PATH} is absent`,
          check: async () => {
            const staleness = await readGuidanceStaleness(process.cwd(), GUIDANCE_PATH);
            if (staleness === void 0) {
              return { ok: true, detail: "no commit history to measure against" };
            }
            const { lastModifiedEpochSec, meaningfulCommitCount } = staleness;
            return {
              ok: meaningfulCommitCount < STALE_COMMIT_THRESHOLD,
              detail: `last updated ${formatUtcDate(lastModifiedEpochSec)}, ${describeCommitCount(meaningfulCommitCount)} since`
            };
          },
          fix: REFRESH_FIX
        },
        {
          name: `${GUIDANCE_PATH} is harness-neutral`,
          severity: "recommend",
          skip: () => fileExists(GUIDANCE_PATH) ? false : `${GUIDANCE_PATH} is absent`,
          check: () => {
            const content = readFile(GUIDANCE_PATH);
            if (content === void 0) {
              return { ok: false, detail: `${GUIDANCE_PATH} is unreadable` };
            }
            const violations = findHarnessScopedPaths(content);
            if (violations.length === 0) {
              return true;
            }
            return { ok: false, detail: describeViolations(violations) };
          },
          fix: `State the fact without the harness path, or record it in that harness's own guidance file; one body of text serves every harness, so wiring owned by one of them misleads the rest`
        },
        {
          name: `${GUIDANCE_PATH} doesn't host any rulebook region`,
          severity: "recommend",
          skip: () => fileExists(GUIDANCE_PATH) ? false : `${GUIDANCE_PATH} is absent`,
          check: () => {
            const content = readFile(GUIDANCE_PATH);
            if (content === void 0) {
              return { ok: false, detail: `${GUIDANCE_PATH} is unreadable` };
            }
            const violations = findRulebookMarkers(content);
            if (violations.length === 0) {
              return true;
            }
            return { ok: false, detail: describeViolations(violations) };
          },
          fix: `Delete the marked region and its markers; \`sync\` strips a complete pair from ${GUIDANCE_PATH} on its next run, but does not remove an unpaired marker`
        },
        {
          name: `${GUIDANCE_PATH} is within the ambient budget`,
          severity: "recommend",
          skip: () => fileExists(GUIDANCE_PATH) ? false : `${GUIDANCE_PATH} is absent`,
          check: () => {
            const content = readFile(GUIDANCE_PATH);
            if (content === void 0) {
              return { ok: false, detail: `${GUIDANCE_PATH} is unreadable` };
            }
            const lineCount = countGuidanceLines(content);
            return {
              ok: lineCount <= AMBIENT_LINE_BUDGET,
              detail: `${describeLineCount(lineCount)}, budget ${AMBIENT_LINE_BUDGET}`
            };
          },
          fix: REFRESH_FIX
        }
      ]
    }
  ]
});
function describeCommitCount(count) {
  return count === 1 ? "1 commit" : `${count} commits`;
}
function describeImportTargets(resolvedPaths) {
  if (resolvedPaths.length === 0) {
    return "didn't find any `@` import";
  }
  return `imports resolve to ${resolvedPaths.map((path) => relative(process.cwd(), path)).join(", ")}`;
}
function describeLineCount(count) {
  return count === 1 ? "1 line" : `${count} lines`;
}
export {
  default_default as default
};
