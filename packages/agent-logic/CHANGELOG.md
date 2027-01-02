# Changelog

All notable changes to this project will be documented in this file.

## 0.30.4 — 2027-01-02

### 🐛 Bug fixes

- Fixes the issue that `StatechartCanvas` left its window pointer listeners attached when it unmounted in the middle of a drag on a transition, which meant that a later pointer move still panned the removed chart and called `onPan`. (#2490)

### 📦 Dependencies

- Upgrades `@williamthorsen/eslint-config-typescript` to 25.0.0 and `@williamthorsen/strict-lint` to 17.1.0, replaces `eslint-plugin-react` with `@eslint-react/eslint-plugin` in `codeassembly-agent-logic`, and fixes the violations that the new rules report. (#2490)

## 0.30.3 — 2026-12-25

### ⚙️ Tooling

- Replaces `import.meta.main`, which Node provides only from 24.2, in the agent-logic corpus, schema, and instructions scripts and in the kb `truncate-millisecond-captured-at.ts` script with a check that compares `import.meta.filename` with the real path of `process.argv[1]`, which makes the scripts run on Node 24.0 and 24.1 instead of exiting without doing anything. (#2448)

### 📦 Dependencies

- Upgrades `@williamthorsen/eslint-config-typescript` from 23.3.1 to 24.1.0, `@williamthorsen/strict-lint` from 16.1.0 to 17.0.0, and `eslint-plugin-jest-dom` from 5.12.4 to 5.12.5. (#2448)
- Upgrades `@williamthorsen/toolbelt.acp` from 0.4.1 to 0.5.0, widens its peer range from `>=0.3.0 <0.5.0` to `>=0.3.0 <1.0.0`, and makes `inputTokens` and `outputTokens` optional in the `usage` of the `result` event from `convertWithAgent`, which includes each count only when the agent reports it as a number. (#2451)

## 0.30.2 — 2026-12-23

### ♻️ Refactoring

- Replaces the local package-version and package-root helpers in agent-logic and agents with `resolveSelfVersion` and `findPackageRoot` from `@williamthorsen/toolbelt.packaging`, now pinned in the workspace catalog. (#2432)

### 📦 Dependencies

- Upgrade lint packages (#2428)

  Upgrades `@williamthorsen/eslint-config-typescript` from 23.2.1 to 23.3.0 and `typescript-eslint` from 8.76.0 to 8.77.0. Replaces the inline numeric escape sequences in `agent-logic`, `agents`, and `kb` with named constants, as required by `unicorn/no-magic-escape-sequences`, which the new config version enforces.

## 0.30.1 — 2026-12-19

### ⚙️ Tooling

- Stops a guidance upgrade that changes only the CLI version in `convert-agent-prompt` from failing the agent-logic scorecard test, by hashing the skill with each `codeassembly-agent-logic@<version>` specifier replaced by a placeholder. (#2424)
- Adds the current `skillBlob` and `rulesBlob` ids to the error that `pnpm run score-corpus` reports for a result that was neither converted nor rechecked under the current sources. (#2424)

### 📦 Dependencies

- Upgrade codeassembly-guidance to 0.16.0 (#2423)

  Upgrades the root `codeassembly-guidance` pin from 0.15.0 to 0.16.0 and rechecks the agent-logic corpus against the 0.16.0 `convert-agent-prompt` skill. The new skill changes only the package version that its commands run, now 0.30.0, so every corpus verdict and gap stays as recorded.

## 0.30.0 — 2026-12-15

### 🎉 Features

- Exports `isLoopbackAddress`, which checks the socket peer, and `isLocalRequest`, which checks the `Host` and `Origin` headers and can serve as `authorize`, from `codeassembly-agent-logic/server`, which lets a host other than the Vite dev server confine conversions to local requests with the guard that the `./vite` plugin uses. (#2410)

## 0.29.0 — 2026-12-14

### 🎉 Features

- Lets the reader resize the source pane of `Workspace` by dragging its edge or by focusing the edge and pressing an arrow key, Home, or End, and collapse the pane to a rail through a toggle at its top or with Enter on the edge. (#2408)
- Adds the `sourcePaneWidthPx` and `isSourcePaneCollapsed` props to `Workspace`, which control the source pane while they are defined, and the `onSourcePaneWidthPxChange` and `onSourcePaneCollapsedChange` callbacks, which report each change, to let an app persist the pane's width and collapsed state. (#2408)
- 🚨 **Breaking:** Makes `Workspace` require the app's button as the `Button` prop, which renders the source pane's collapse toggle. (#2408)

## 0.28.0 — 2026-12-14

### 🎉 Features

- Wraps a simple state's name in `StatechartCanvas` at the shapes detail level onto as many lines as its box holds on screen, so that sibling states whose names share their first words, such as "Approve the standard change" and "Approve the reviewed change", show different text. (#2403)
- Draws a finding's kind and an element's kind in the inspector as filled tags of one size on a shared baseline, in place of two outlined styles of different heights, and colours each finding's tag by its kind: danger for a contradiction, information for a resolved ambiguity, and warning for an unhandled case or an unused input. (#2404)
- Shows the "Model's findings" panel as a warning section rather than an information section, because its findings include contradictions and unhandled cases. (#2404)
- Adds the `--agent-logic-danger` seed and the `--agent-logic-tag-{tone}-background` and `--agent-logic-tag-{tone}-text` properties for the tones `danger`, `information`, `neutral`, and `warning`, which an app sets to override the colours of the kind tags. (#2404)

### 📦 Dependencies

- Upgrade codeassembly-guidance to 0.15.0 (#2406)

  Upgrades the pinned `codeassembly-guidance` devDependency from 0.14.0 to 0.15.0 and updates the agent-logic corpus review records and scorecard to name the new `convert-agent-prompt` skill. Keeps every corpus verdict and gap, because that skill changes only the package version that its commands run.

## 0.27.1 — 2026-12-13

### 🐛 Bug fixes

- Fixes the issue that a chart opened from a stored file set `ChartDocument.name` to the file name, such as `triage.prompt-logic.json`, rather than the document name `triage` that the Visualizations rows show. (#2400)

## 0.27.0 — 2026-12-13

### 🎉 Features

- Adds the `--agent-logic-zoom-controls-background`, `--agent-logic-zoom-controls-padding`, `--agent-logic-zoom-controls-radius`, and `--agent-logic-zoom-controls-shadow` component properties, which are CSS custom properties that set the surface of the stack around the app's `ZoomControl` buttons and leave the stack without a surface when the app does not set them. (#2398)

## 0.26.0 — 2026-12-13

### 🎉 Features

- Adds a "Zoom in to read all text" notice to the corner of the `StatechartCanvas` statechart, which the canvas shows at every detail level below `all-text` and announces to screen readers as a status. (#2394)

### 📦 Dependencies

- Upgrade codeassembly-guidance to 0.14.0 (#2396)

  Upgrades `codeassembly-guidance` from 0.13.0 to 0.14.0, the guidance that `pnpm run agents:sync` deploys into this repository's harness directories. The release changes the `convert-agent-prompt` skill, so the change also records a recheck of each agent-logic corpus review record against the new skill and regenerates `corpus/scorecard.md`, with every verdict unchanged.

## 0.25.0 — 2026-12-12

### 🎉 Features

- Adds each simple state's name to its box at the `shapes` detail level of `StatechartCanvas`, drawn at a fixed 12px screen size on one line that ends in an ellipsis when cut, and drawn as a bar of the name's length when the box is too small on screen to show about four characters. (#2390)

### 📦 Dependencies

- Upgrades pnpm to 12.29.0, `@williamthorsen/nmr` to 2.6.1, `@xyflow/react` to 13.1.0, and `@types/node`, srvx, `@testing-library/user-event`, and `eslint-plugin-jest-dom` to their latest patch releases, and makes the Cmd+wheel zoom test in `StatechartCanvas.unit.test.tsx` set `metaKey` on both its key and wheel events, which `@xyflow/react` 13.1.0 needs in order to keep the zoom key held. (#2392)

## 0.24.0 — 2026-12-12

### 🎉 Features

- Adds the rule table to the `codeassembly-agent-logic` config schema under a state's or the root's `meta.ruleTables`, with a `match` policy of `first` or `all`, its rules in evaluation order, an optional default, and overrides placed before or after the rules, and states in `agent-logic rules` when a prompt's conditions form a table rather than actions or guards. (#2387)
- Makes the `convert` script record an `unhandled-case` finding on each rule table without a default and an `inferred-resolution` finding on each override whose placement the prompt does not state. (#2387)
- Shows each rule table on its state's card as a "Rules" section, with the match policy, the first two rows in evaluation order, an override tagged "Override" or "Override, placement inferred", the default as "Otherwise", and a count of the remaining rows, and lists every row in the inspector. (#2387)
- Lets any action quote the passage that it paraphrases, so that the chart records the prompt's own words beside a paraphrase that resolves an ambiguity, and makes `gate` optional in an action's `meta`. (#2387)

### 🐛 Bug fixes

- Fixes the issue that `check-coverage` read a pipe table without leading pipes, such as `Field | Meaning` over `--- | ---`, as one paragraph, which hid an uncovered body row; the command now reports each body row on its own, and the prompt pane marks the header and separator rows of such a table. (#2388)

### ♻️ Refactoring

- Moves `EdgeDragPan`, its drag threshold, and its `stopClick` helper from `StatechartCanvas.tsx` into `EdgeDragPan.tsx`, which brings `StatechartCanvas.tsx` within the `max-lines` limit. (#2383)

### 🧪 Tests

- Replaces the literal `1.6000000238418579` in `zoom-levels.unit.test.ts` with `Math.fround(1.6)`, which passes the numeric-separators lint rule and shows that the value is the float32 rounding of 1.6. (#2383)

## 0.23.0 — 2026-12-10

### 🎉 Features

- Adds an optional `ZoomControl` component prop, typed by `ZoomControlProps`, to `StatechartCanvas` and `Workspace`, which lets an app render the canvas's zoom in, zoom out, and fit view buttons in its own design system, with the canvas supplying each button's label, shortcut, disabled state at the zoom limits, and action, and falling back to React Flow's controls when the app omits it. (#2377)
- Adds the optional `simulated: true` field to the `conversion` record of a chart file, which `usePromptConversion` and `useUnwatchedConversions` set on every chart, including a re-saved one, that a client configured with `simulated` writes. (#2378)

### 🐛 Bug fixes

- Fixes the issue that `StatechartCanvas` hid the text of a fitted chart at browser zoom above 100%, by choosing the detail level from the canvas zoom multiplied by a browser zoom estimated from the device pixel ratio. (#2376)
- Fixes the issue that the canvas's zoom controls were labelled "Zoom In", "Zoom Out", and "Fit View" in title case, and labels them "Zoom in", "Zoom out", and "Fit view". (#2377)

### 📦 Dependencies

- Upgrades the `@modelcontextprotocol/client` and `@modelcontextprotocol/server` dev dependencies of `agent-logic` from 2.4.0 to 2.5.0. (#2380)

## 0.22.0 — 2026-12-08

### 🎉 Features

- Rewords the journal's sentences, the page's announcements, and the failure reasons reported by the server, the client, and the agent runner to describe creating a visualization, such as "Created a visualization of review in 1 min, 5 sec.", and renders journal entries stored by an earlier version in the same wording. (#2371)
- Labels the passages that a chart cannot express "Not charted" in place of "Not converted" and "unconverted" in the prompt key, the canvas key, the tour, and the Messages panel, and retitles the findings panel "Model’s findings" in place of "Converter’s findings". (#2371)

## 0.21.0 — 2026-12-08

### 🎉 Features

- Adds the optional `SourcePaneFrame` and `PromptFrame` props to `Workspace`, which wrap the source pane and the prompt in an app's own element, such as the anchor of a spotlight tour step. (#2366)
- Makes the visual argument of `buildSelectionTourStep` optional and rewrites the lead of `FINDINGS_TOUR_STEP` so that it no longer refers to the samples below it, so that an app can show both steps beside its live page without their illustrations. (#2366)

### ♻️ Refactoring

- Resolves the new unicorn reports by moving optional positional parameters into options objects, among them the `baseDir` parameter of run-core's exported `resolveBaseDir`, by replacing `String#match` with `RegExp#exec`, and by disabling `unicorn/prefer-options-parameter` at each `agents` signature whose trailing parameter is an injected `git` or `importEsbuild` test seam. (#2368)

## 0.20.0 — 2026-12-06

### 🎉 Features

- 🚨 **Breaking:** Replaces `useConversionStatusCheck`, which only reported a conversion's status, with `useUnwatchedConversions`, which finishes each conversion that ends while a prompt view isn't watching it by writing its chart, recording `conversion-ended` in the document journal, and announcing the result. (#2364)

## 0.19.1 — 2026-12-05

### 🐛 Bug fixes

- Fixes the issue that `usePromptConversion` journaled a conversion stopped by a page update as a failure with a duration, by adding an `isPageUpdate` option whose true return makes the hook record the report as `page-updated` without a duration. (#2362)

## 0.19.0 — 2026-12-04

### 🎉 Features

- Lets `convertWithAgent` convert on an agent profile that does not define `isToolServerCall`, such as `rovoDevProfile`, by allowing only a permission request titled `check_coverage` or `submit_draft` and refusing every other request. (#2359)
- Adds `--agent rovo-dev` to `agent-logic convert-with-agent`, together with a `--site-url` option that names the Atlassian site billing the session's Rovo Dev credits and that the command requires with `rovo-dev` and rejects with any other agent. (#2359)
- Adds the `./vite` entry of `codeassembly-agent-logic`, whose `createConversionPlugin` serves conversions on the Vite dev server only to requests from the same machine and names the agent in the page, and adds `readConversionAgent` to `./client` to read that name. (#2360)
- Adds a page's conversion flow to the `./react` entry: `usePromptConversion` starts, follows, and cancels a prompt's conversion, `createConversionMemory` remembers running conversions in `localStorage` so that they continue after a page reload, and `buildConversionReport` returns a conversion that ended without a chart as data for the app to word. (#2360)
- Adds the prompt kind to the `./react` entry, which an app passes as `PROMPT_KIND` to `useDocumentState` to open a stored prompt and as `readPromptKind` to `buildVisualizationRows` to list stored prompts. (#2360)

### 📦 Dependencies

- Upgrades `@williamthorsen/toolbelt.acp` to 0.4.0 and widens its peer range from `^0.3.0` to `>=0.3.0 <0.5.0`, which accepts 0.4.0, the first version that exports `rovoDevProfile`. (#2359)

## 0.18.0 — 2026-11-30

### 🎉 Features

- Adds the `document-deleted` event to `DocumentJournalEvents`, whose journal entry reports a failed deletion at `danger` severity and, at `warning` severity, names each file that the store kept after a deletion. (#2337)

## 0.17.0 — 2026-11-30

### 🎉 Features

- Adds `deleteDocument` to `codeassembly-agent-logic`, which removes every file of a stored document from a `FileStore`, including a visualization under the legacy `.agent-logic.json` suffix, and returns a `DocumentDeletion` that names each file that the store kept. (#2335)

## 0.16.0 — 2026-11-30

### 🎉 Features

- Exports `deriveDocumentName`, `sanitizeDocumentName`, `isDocumentNameInUse`, and `buildDocumentFileNames` from the root entry, which propose a document's name from a prompt's front matter `name`, first heading, or file name, or from a prompt-logic file's name or config `id`, and limit a typed name to the characters and the `MAX_DOCUMENT_NAME_LENGTH` of 80 that the store accepts. (#2332)
- Adds `renameDocument`, which moves a stored document's prompt and visualization to a new name in a `FileStore`, refuses a name already in use, and removes the files that it wrote when a write fails, which leaves the document under its old name. (#2332)
- Limits the name that `buildStoredUploadName` gives an upload to 80 characters before the `.prompt-logic.json` suffix, which previously kept a long file name at its full length. (#2332)
- Adds the `codeassembly-agent-logic/journal` entry, which exports the document journal's events, a sentence and severity for each entry, storage in `localStorage` under a key that the app supplies, and the `useDocumentJournal` hook, which records an event once its outcome is known and keeps every tab's entries. (#2333)

## 0.15.0 — 2026-11-25

### 🎉 Features

- Adds `startedAt` and `endedAt` to the `done`, `failed`, and `cancelled` states that `createConversionHandler` reports, with `endedAt` set to the deadline for a conversion that timed out, and makes both fields optional in `conversionStateSchema` so that states stored before this change still parse. (#2329)
- Adds an optional `conversion` record, `{ startedAt, endedAt }` in ISO 8601, to an agent-logic file's root `meta` and to the published JSON Schema, and makes `validateConfig` report a record that ends before it starts. (#2329)

### 🐛 Bug fixes

- Fixes the issue that the controls of `CanvasKey` (the ambient-instructions toggle, the Messages toggle, and the message counts) overflowed a narrow canvas over the neighboring pane, by letting the key wrap its controls below its entries. (#2328)

## 0.14.0 — 2026-11-24

### 🎉 Features

- Renames the `Inspector` step panel's labels to the words that the chart's chips and `CanvasKey` use (Actions, Actions on leaving, Exits, Any-time exits, Entrances, Condition, Flow, and Prompt text), glosses each label on hover and focus, and omits the Exits and Entrances rows when they are empty. (#2324)
- Adds a gloss to each entry of the `PromptKey` (Ambient, Not used, Not converted, and Comment), shown on hover and focus, that states what the mark means. (#2324)
- Lets a reader close a `CanvasKey` gloss with Escape without clearing the chart's selection, and keeps a gloss open while the pointer is over it. (#2324)
- 🚨 **Breaking:** Names the file a prompt-logic file, so that the app, the `convert-with-agent` command, and the saved downloads write `<name>.prompt-logic.json`, while the package still reads a file named `<name>.agent-logic.json`. (#2325)
- 🚨 **Breaking:** Replaces the root exports `AGENT_LOGIC_SUFFIX` and `isAgentLogicFileName` with `PROMPT_LOGIC_SUFFIX` and `isPromptLogicFileName`, and adds `dropPromptLogicSuffix`, which removes either the new or the legacy suffix from a name. (#2325)
- 🚨 **Breaking:** Replaces the `origin` field of `ChartDocument` (`'Example' | 'File'`) with `typeLabel` (`'Example' | 'Prompt logic'`), so that the app bar labels an opened file by its kind rather than by where it came from. (#2325)
- Titles the JSON Schema of the file "Prompt logic" in place of "Agent logic config", which an editor that validates the file shows, and titles the app's page "Prompt logic". (#2325)

### 🐛 Bug fixes

- Fixes the issue that the `PromptPane` header read as the prompt's first paragraph, because the space below it was narrower than the space between the prompt's paragraphs. (#2324)

## 0.13.0 — 2026-11-23

### 🎉 Features

- Adds the `CHART_TOUR_STEP`, `PROMPT_TOUR_STEP`, and `FINDINGS_TOUR_STEP` tour slides and the `buildSelectionTourStep` builder to the `./react` entry, typed as `ChartTourStep`, which is assignable to the `TourStep` that the `Tour` of `@williamthorsen/tour-react` takes. (#2321)
- Adds the `ChartTourSample`, `PromptTourSample`, and `FindingsTourSample` components, which draw each slide's visual in the canvas's start and end marks, the prompt's underline styles, and the messages panel's finding tags, and which the colour seeds of `styles.css` retheme like the other components. (#2321)

## 0.12.0 — 2026-11-23

### 🎉 Features

- Adds the `--agent-logic-workspace-border` component property, which sets the colour of the workspace's frame and of the dividers between its regions independently of `--agent-logic-border`, which outlines each state. (#2319)
- Adds the `--agent-logic-information-icon` and `--agent-logic-warning-icon` component properties, which set the colour of the icons in the messages panel's information and warning sections independently of the `accent` and `warning` seeds. (#2319)

## 0.11.1 — 2026-11-23

### 🐛 Bug fixes

- Fixes the issue that the `@williamthorsen/toolbelt.llm` peer range of `codeassembly-agent-logic`, `^0.2.0 || ^0.3.0`, rejected toolbelt.llm 0.4.0 and every later minor release, by widening it to `>=0.1.0 <1.0.0`. (#2317)

## 0.11.0 — 2026-11-23

### 🎉 Features

- Adds the `useStoredFiles` hook to `codeassembly-agent-logic/react`, which returns `{ files, refresh }` and lists a `FileStore` on mount, every 3 seconds while the page is visible, when the page becomes visible, and on `refresh`. (#2315)
- Adds `buildVisualizationRows` and `sortVisualizationRows` to `codeassembly-agent-logic/react`, which build and sort the Visualizations table's rows from the stored files and the examples, together with `matchesName` for a case-insensitive name search and `nameStoredFile` for the display name of a stored file. (#2315)

## 0.10.1 — 2026-11-22

### 🐛 Bug fixes

- Fixes the issue that `codeassembly-agent-logic` declared its `@williamthorsen/toolbelt.llm` peer as `^0.2.0`, a range that excludes 0.3.0 and made pnpm report an unmet peer dependency to a consumer on toolbelt.llm 0.3.0. (#2313)

## 0.10.0 — 2026-11-22

### 🎉 Features

- Adds `Workspace` to `codeassembly-agent-logic/react`, which lays the statechart canvas beside a source pane that stacks the inspector above the `PromptPane`, and which takes the app's `LinkButton` component for the inspector's links. (#2309)
- Adds `Inspector`, a panel that describes the selected state, transition, or ambient instruction and renders each state and transition that it names through the app's `LinkButton` component. (#2309)
- Adds `SourceLine`, which draws a line from the selected chart element to its passage in the prompt pane while both are in view, in the color that the new `--agent-logic-source-line` property sets. (#2309)
- Adds `CanvasKey`, which lists each kind of mark that the chart draws with its gloss, followed by a checkbox that shows and hides the ambient instructions and a toggle that opens the messages panel. (#2310)
- Adds the `Messages` panel, which lists a converted document's gaps, the converter's findings, and its unconverted passages, together with `countMessages` and `hasMessages`, which report how many messages a document has. (#2310)
- Exports `ButtonProps` and `LinkButtonProps`, the props of the app's button and in-page link, with an `isHeading` flag that gives a button titling a section the heading's text size and an `isInline` flag that keeps a link's underline at rest inside a sentence. (#2310)
- Styles the canvas key and the messages panel in `styles.css` from the existing seeds, and adds `--agent-logic-information-background` and `--agent-logic-warning-background` for overriding the backgrounds of the panel's information and warning sections. (#2310)
- Adds to `codeassembly-agent-logic/react` the `useDocumentState` hook, which opens an example or a file stored in a `FileStore` of `@williamthorsen/toolbelt.text-file-store`, keeps the open document in step with the URL and the browser's history, and opens and stores a document of a kind that the app defines through its `otherKind` option and its returned `prepareLoad` and `storeAndOpen`. (#2311)
- Adds `AGENT_LOGIC_SUFFIX` and `isAgentLogicFileName` to the root entry of `codeassembly-agent-logic`, which lets server code, such as a file-store plugin, recognize an agent-logic file name without importing the `./react` entry. (#2311)

## 0.9.0 — 2026-11-22

### 🎉 Features

- Adds `createConversionJobFromInput` to `codeassembly-agent-logic/job`, which recreates the job that `createConversionJob` created from the input that `runJob` posts, for use as the `createJob` option of `createJobHandler` at an operator's endpoint. (#2305)

### 🐛 Bug fixes

- Fixes the issue that `createConversionJob` and `convertWithAgent` accepted a prompt file name containing a newline and sent part of the name to the model as the prompt; both now throw for such a name before the conversion starts. (#2305)

## 0.8.0 — 2026-11-21

### 🎉 Features

- Changes the mouse wheel on the statechart canvas from zooming to panning, with Cmd+wheel on macOS, Ctrl+wheel elsewhere, and a trackpad pinch still zooming. (#2303)
- Names the zoom shortcut in the labels and tooltips of the canvas's Zoom In and Zoom Out buttons: `Cmd+scroll` on macOS and `Ctrl+scroll` elsewhere. (#2303)

## 0.7.0 — 2026-11-21

### 🎉 Features

- Sets each Markdown heading in `PromptPane` by its level, with its `#` marker muted even when the heading is selected, and adds a `heading` field to `PromptSegment` that records the level and whether the segment is the marker. (#2299)

### 🐛 Bug fixes

- Fixes the issue that `PromptPane` marked Markdown heading lines, list markers, and front matter as "Not used", by adding the `structure` value to the exported `Coverage` union, which `buildPromptSegments` assigns to that syntax and the pane leaves unmarked. (#2299)

### 📦 Dependencies

- Upgrades `@testing-library/jest-dom` from 7.0.1 to 8.0.0, whose only breaking change drops support for Vitest versions below 5, which the repository's Vitest 5.1.1 meets. (#2301)

## 0.6.0 — 2026-11-19

### 🎉 Features

- Adds `PromptPane` and `PromptKey` to `codeassembly-agent-logic/react`, which show the whole prompt with a key and mark ambient, unused, unconverted, and comment text, leaving the text that the chart uses unmarked. (#2297)
- Adds the custom properties `--agent-logic-passage-background`, `--agent-logic-text-subtlest`, and `--agent-logic-unconverted` to `codeassembly-agent-logic/react/styles.css` for theming the pane, and adds `--agent-logic-font-prose`, which replaces the serif face that was hard-coded for a flow's preamble. (#2297)

## 0.5.0 — 2026-11-19

### 🎉 Features

- Adds six seed colour properties to `codeassembly-agent-logic/react/styles.css` (`--agent-logic-surface`, `--agent-logic-text`, `--agent-logic-accent`, `--agent-logic-global`, `--agent-logic-waiting`, and `--agent-logic-warning`), from which each component property, such as `--agent-logic-border` or `--agent-logic-selected`, derives its default, and keeps each component property available to override one part. (#2296)
- Changes the default palette and tints the canvas ground with the accent seed, with dots coloured from the text and accent seeds, while React Flow's `--xy-background-color` and `--xy-background-pattern-color` still replace the ground and the dots. (#2296)
- Adds a dotted underline in the global colour to an ambient instruction on the canvas, the same mark that the prompt pane gives ambient text. (#2296)

### 🐛 Bug fixes

- Fixes the issue that a consumer's layered reset, such as Tailwind's preflight, removed the padding that React Flow gives the canvas attribution, by setting that padding in the package's `styles.css` outside any cascade layer. (#2295)

## 0.4.0 — 2026-11-18

### 🎉 Features

- Adds the experimental `codeassembly-agent-logic/job` entry, whose `createConversionJob` returns a job that `runJob` of `@williamthorsen/toolbelt.llm` runs in a page or a hosted function to convert a prompt with the instructions, the `check_coverage` and `submit_draft` tools, and the caps that `convertWithAgent` uses. (#2290)

### 📦 Dependencies

- Upgrades `@xyflow/react` in `codeassembly-agent-logic` from 12.12.1 to 13.0.1 and adapts the statechart canvas to the major version's separate viewport and options stores, its `NodeChangeset` and `EdgeChangeset` change handlers, and its stylesheet path `@xyflow/react/style.css`. (#2289)

## 0.3.0 — 2026-11-16

### 🎉 Features

- Adds the `codeassembly-agent-logic/agent` entry, whose `convertWithAgent` converts a prompt by directing an Agent Client Protocol (ACP) agent that can call only the `check_coverage` and `submit_draft` tools, and yields an event for each coverage check and draft submission, then a `result` event that contains the outcome of the last submission. (#2283)
- Adds the `agent-logic convert-with-agent --agent <profile> <prompt-file> [output-file]` command, which reports each coverage check and draft submission on stderr, writes the config only when it is valid, and exits 130 without writing any output file when Ctrl+C stops the conversion. (#2283)
- Adds `createConversionHandler` to `codeassembly-agent-logic/server`, a Fetch handler that starts, reads, and cancels conversions on an ACP agent under a base path, together with the `ConversionStore` interface and `createMemoryConversionStore`, which keeps conversions in process memory and drops each ended one after a retention period, one hour by default. (#2285)
- Adds the `codeassembly-agent-logic/client` entry, whose browser-safe `createConversionClient` starts, reads, cancels, and watches conversions on the routes that `createConversionHandler` serves, so that a page can resume a conversion by its id after a reload. (#2285)

### 🪦 Removed

- 🚨 **Breaking:** Removes the telefactor-backed conversion path from `codeassembly-agent-logic`: the `./contract` entry, the `createViewerServerPlugins`, `createPromptsApp`, prompt-directory, and viewer-contract exports of `./server`, and the `useAgentBridge`, `useAgentSync`, `useConversion`, `useHarnessList`, and `usePromptDirectory` hooks of `./react`, together with the `@williamthorsen/telefactor` peer dependency. (#2286)

### 🧪 Tests

- Replaces the `vi.waitFor` polls in `conversion-job-implementation.tool.test.ts` and `create-viewer-server-plugins.dev-server.tool.test.ts` with waits that end when the job ends, which only each test's own timeout limits, so that a slow fake-harness start no longer fails either test on a 1 s or 10 s limit. (#2277)

### ⚙️ Tooling

- Upgrade the lint and TypeScript config packages (#2280)

  Upgrades `@williamthorsen/eslint-config-typescript` to 22.0.0, `@williamthorsen/strict-lint` to 15.0.0, and `@williamthorsen/tsconfig` to 0.13.0, and removes the TypeScript import resolver and its `eslint-import-resolver-typescript` dev dependency from the root lint setup.

## 0.2.1 — 2026-11-12

### Notes

- Forced version bump.

## 0.2.0 — 2026-11-09

### 🎉 Features

- Exports `buildElkGraph` and its `ElkGraphOptions` type from the root entry of `codeassembly-agent-logic`, so that a consumer can build the unpositioned graph that `toFlowElements` reads without running the ELK layout engine. (#2265)

### ⚙️ Tooling

- Adds the agent-logic corpus under `packages/agent-logic/corpus/` and the `refresh-corpus` and `score-corpus` scripts, which copy each prompt from the file that Claude Code loads and regenerate `corpus/scorecard.md`, with a test that fails when the committed scorecard differs. (#2264)

## 0.1.0 — 2026-11-09

### 🎉 Features

- Adds the initial `codeassembly-agent-logic` package, whose `contract`, `react`, and `server` subpath entries are placeholders and whose `agent-logic` command prints a usage message that doesn't list any commands yet. (#2257)
- Adds the agent-logic config schema, its validation, the converter, the coverage check, the chart layout, source marking, and the bundled examples to the root entry of `codeassembly-agent-logic`, and exports the config's JSON Schema as `codeassembly-agent-logic/agent-logic.schema.json`. (#2260)
- Adds `StatechartCanvas` and the hooks of a page that presents a chart to `codeassembly-agent-logic/react`, with a `renderKey` slot through which each app draws the canvas's key, and a `react/styles.css` stylesheet that an app themes through `--agent-logic-*` custom properties. (#2260)
- Adds `createViewerServerPlugins` to `codeassembly-agent-logic/server`, which returns the Vite plugins that serve a prompts directory and run conversions through a harness hosted by telefactor, and adds the viewer contract, the conversion job contract, and the built-in harnesses to `codeassembly-agent-logic/contract`. (#2260)
- Adds the `convert`, `check-coverage`, and `rules` commands to the `agent-logic` bin, which turn a model's draft of a prompt's logic into a config, check a coverage map against the prompt, and print the extraction rules that the package ships, so that a skill can run them through `pnpm dlx` without an installed copy. (#2260)

### 🐛 Bug fixes

- Fixes the issue that `agent-logic check-coverage` did not recognize a fenced code block indented under a list item, so that it reported the block's lines as unmapped and ran the block to the end of the prompt. (#2261)
- Fixes the issue that `agent-logic` read an HTML comment as prompt text when the comment followed a lone backtick or a line that opens with an inline triple-backtick span. (#2261)

### ⚙️ Tooling

- Configures ESLint and Vitest in `packages/agent-logic` to lint and test TSX, using the shared config's React and Testing Library rules and the jest-dom matchers. (#2257)

### 📚 Documentation

- Adds the `codeassembly-agent-logic` README, which describes the entries, what an app supplies, theming, and the bin, and adds `docs/conversion-agreement.md`, which records how consistently a model converts the same prompt. (#2260)

<!-- Generated by release-kit. Do not edit this file. Use .meta/changelog-overrides.json to override entries. -->
