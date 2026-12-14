import { Handle, type NodeProps, NodeToolbar, Position, useViewportStore } from '@xyflow/react';
import { type CSSProperties, type ReactElement, type RefObject, useContext, useEffect, useRef, useState } from 'react';

import { MAX_ACTION_LINES, MAX_AMBIENT_LINES, MAX_CARD_ACTIONS, PREAMBLE_WIDTH } from '../../layout/card-limits.ts';
import type { ActionDescription } from '../../layout/describe-config.ts';
import {
  describeMatchPolicy,
  describeRuleRowTag,
  formatRuleRow,
  type RuleRowDescription,
  type RuleTableDescription,
} from '../../layout/describe-rule-tables.ts';
import { PREAMBLE_COLUMN_GAP } from '../../layout/pack-preamble.ts';
import type { StateFlowNode, StateNodeData } from '../../layout/to-flow-elements.ts';
import { AmbientSelectionContext } from './AmbientSelectionContext.ts';
import { DetailLevelContext } from './DetailLevelContext.ts';
import { FinalGlyph, InitialMark, NoExitGlyph, UnreachableGlyph, WaitGlyph } from './marks.tsx';
import {
  canFitBoxName,
  countBoxNameLines,
  type FlowNamePlacement,
  measureGlyphRoom,
  placeFlowNames,
} from './zoom-levels.ts';

/** A state on the canvas: a container named above its top edge for a compound state, a titled card for any other, each with its kind's marks. */
export function StateNode({ data, width, height }: NodeProps<StateFlowNode>): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  const isPointedAt = useIsPointedAt(ref);
  const isBox = useContext(DetailLevelContext) === 'shapes' && !data.isCompound;
  const { shift: nameShift, isShown: isNameShown } = useNamePlacement(data);
  const glyphRoom = measureGlyphRoom(
    [data.waitsForUser, data.isFinal, data.hasNoExit, data.isUnreachable].filter(Boolean).length,
  );
  const nameLines = useViewportStore((state) =>
    findBoxNameLines({ width: width ?? 0, height: height ?? 0 }, glyphRoom, state.transform[2]),
  );
  const classNames = [
    'state-node',
    data.isCompound ? 'state-node--compound' : undefined,
    data.isFinal ? 'state-node--final' : undefined,
    data.inferred ? 'state-node--inferred' : undefined,
    data.waitsForUser ? 'state-node--waiting' : undefined,
  ];

  return (
    <div ref={ref} className={classNames.filter(Boolean).join(' ')} data-path={data.path}>
      <NodeToolbar isVisible={(isBox || !isNameShown) && isPointedAt} position={Position.Top} offset={6}>
        <div className="state-node__tooltip" role="tooltip">
          {data.name}
        </div>
      </NodeToolbar>
      <Handle type="target" position={Position.Top} isConnectable={false} className="state-node__handle" />
      {data.isInitial ? <InitialMark className="state-node__initial-mark" /> : undefined}
      {isBox ? <BoxName name={data.name} glyphRoom={glyphRoom} lines={nameLines} /> : undefined}
      {data.isCompound ? (
        <FlowName name={data.name} shift={nameShift} isShown={isNameShown} />
      ) : (
        <div className="state-node__title-row">
          <div className="state-node__title">{data.name}</div>
          {data.waitsForUser || data.isFinal || data.hasNoExit || data.isUnreachable ? (
            <div className="state-node__glyphs">
              {data.waitsForUser ? <WaitGlyph /> : undefined}
              {data.isFinal ? <FinalGlyph /> : undefined}
              {data.hasNoExit ? <NoExitGlyph /> : undefined}
              {data.isUnreachable ? <UnreachableGlyph /> : undefined}
            </div>
          ) : undefined}
        </div>
      )}
      <Preamble flowName={data.name} ambient={data.ambient} layout={data.preambleLayout} />
      {data.inferred ? <div className="state-node__inferred">inferred</div> : undefined}
      <ActionList heading="Does" actions={data.entry} />
      {data.ruleTables.map((table) => (
        <RuleSection key={table.path} table={table} />
      ))}
      <ActionList heading="On exit" actions={data.exit} />
      <Handle type="source" position={Position.Bottom} isConnectable={false} className="state-node__handle" />
    </div>
  );
}

// region | Helpers
/** A headed list of a state's first actions, each clamped, and a count of the rest; absent when the state has none. */
function ActionList({ heading, actions }: { heading: string; actions: ActionDescription[] }): ReactElement | undefined {
  if (actions.length === 0) return undefined;
  return (
    <div className="state-node__actions">
      <div className="state-node__actions-heading">{heading}</div>
      <ul>
        {actions.slice(0, MAX_CARD_ACTIONS).map(({ text, gate }) => (
          <li key={text} className="state-node__action" style={{ WebkitLineClamp: MAX_ACTION_LINES }}>
            {gate ? <GateWord /> : undefined}
            {text}
          </li>
        ))}
      </ul>
      {actions.length > MAX_CARD_ACTIONS ? (
        <div className="state-node__more">{describeHiddenActions(actions.slice(MAX_CARD_ACTIONS))}</div>
      ) : undefined}
    </div>
  );
}

/**
 * A box's name at a fixed screen size beside its glyphs, wrapped onto as many lines as the box holds, or, while the box
 * is too small on screen to hold a line, a greeked bar of its length at the title's place. The node's label names the
 * state to assistive technology.
 */
function BoxName({
  name,
  glyphRoom,
  lines,
}: {
  name: string;
  glyphRoom: number;
  lines: number | undefined;
}): ReactElement {
  const isGreeked = lines === undefined;
  // `styles.css` sizes the name from the glyphs' room and clamps it to the lines.
  const style: CSSProperties & Record<`--${string}`, string> = { '--box-name-glyph-room': `${glyphRoom}px` };
  if (lines !== undefined) style['--box-name-lines'] = String(lines);
  return (
    <div
      className={isGreeked ? 'state-node__box-name state-node__box-name--greeked' : 'state-node__box-name'}
      aria-hidden="true"
      style={style}
    >
      {name}
    </div>
  );
}

/** Counts the actions that a card leaves out, naming how many of them are gates. */
function describeHiddenActions(hidden: ActionDescription[]): string {
  const gates = hidden.filter(({ gate }) => gate).length;
  if (gates === 0) return `${hidden.length} more`;
  return `${hidden.length} more, including ${gates} ${gates === 1 ? 'gate' : 'gates'}`;
}

/** Counts the rows of a rule table that a card leaves out. */
function describeHiddenRows(count: number): string {
  return `+${count} more ${count === 1 ? 'rule' : 'rules'}`;
}

/** Returns the lines of a box's name that the box holds at a zoom; absent while the box is too small to hold one. */
function findBoxNameLines(box: { width: number; height: number }, glyphRoom: number, zoom: number): number | undefined {
  return canFitBoxName(box, glyphRoom, zoom) ? countBoxNameLines(box.height, zoom) : undefined;
}

/** Returns where a flow's name sits at a zoom; absent for a leaf. */
function findNamePlacement(data: StateNodeData, zoom: number): FlowNamePlacement | undefined {
  return data.flowNameSites === undefined ? undefined : placeFlowNames(data.flowNameSites, zoom).get(data.id);
}

/** A flow's name above its top edge, moved right by a shift, or the band inside its top edge while it is not shown. */
function FlowName({ name, shift, isShown }: { name: string } & FlowNamePlacement): ReactElement {
  return (
    <div
      className={isShown ? 'state-node__flow-name' : 'state-node__flow-name state-node__flow-name--hidden'}
      // The band's tooltip is the node's, so only a shown name, which may be truncated, takes a title.
      title={isShown ? name : undefined}
      style={shift > 0 ? { translate: `${shift}px 0` } : undefined}
    >
      {name}
    </div>
  );
}

/** The word that marks a gated action or ambient instruction, followed by a space before its text. */
function GateWord(): ReactElement {
  return (
    <>
      <i className="state-node__gate">gate</i>{' '}
    </>
  );
}

/**
 * A flow's ambient instructions under its name, each a button that selects it, in the columns that the layout reserved
 * for them; absent when the flow shows none.
 */
function Preamble({
  flowName,
  ambient,
  layout,
}: {
  flowName: string;
  ambient: StateNodeData['ambient'];
  layout: StateNodeData['preambleLayout'];
}): ReactElement | undefined {
  const { selectedPath, onSelect } = useContext(AmbientSelectionContext);
  if (ambient === undefined || ambient.length === 0) return undefined;
  // `styles.css` sizes the preamble from these; without a layout's columns, it draws one column at its natural height.
  const style: CSSProperties & Record<`--${string}`, string> = {
    pointerEvents: 'auto',
    '--preamble-column-width': `${PREAMBLE_WIDTH}px`,
    '--preamble-column-gap': `${PREAMBLE_COLUMN_GAP}px`,
    '--preamble-columns': String(layout?.columns ?? 1),
    ...(layout !== undefined && { '--preamble-column-height': `${layout.columnHeight}px` }),
  };
  return (
    // The flow's body lets clicks through to the pane; its entries take them.
    <section className="state-node__preamble" aria-label={`Ambient instructions of ${flowName}`} style={style}>
      <div className="state-node__preamble-heading">Ambient</div>
      <ul>
        {ambient.map(({ path, text, gate }) => (
          <li key={path}>
            <button
              type="button"
              // Keep React Flow from dragging, panning, or taking the keys of the node around the button.
              className={`state-node__ambient nodrag nopan nokey${path === selectedPath ? ' state-node__ambient--selected' : ''}`}
              data-path={path}
              aria-pressed={path === selectedPath}
              style={{ WebkitLineClamp: MAX_AMBIENT_LINES }}
              onClick={(event) => {
                // Keep the flow's node from taking the click as its own selection.
                event.stopPropagation();
                onSelect(path);
              }}
            >
              {gate ? <GateWord /> : undefined}
              {text}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The tag that leads an override's row, followed by a space; absent for any other row. */
function RuleRowTag({ row }: { row: RuleRowDescription }): ReactElement | undefined {
  const tag = describeRuleRowTag(row);
  if (tag === undefined) return undefined;
  return (
    <>
      <span className="state-node__rule-tag">{tag}</span>{' '}
    </>
  );
}

/** A row of a rule table; an override is led by its tag. */
function RuleRow({ row }: { row: RuleRowDescription }): ReactElement {
  return (
    <li className="state-node__rule" style={{ WebkitLineClamp: MAX_ACTION_LINES }}>
      <RuleRowTag row={row} />
      {formatRuleRow(row)}
    </li>
  );
}

/** A rule table's section: its heading, its match policy, its first rows, each clamped, and a count of the rest. */
function RuleSection({ table: { match, rows } }: { table: RuleTableDescription }): ReactElement {
  return (
    <div className="state-node__actions state-node__rules">
      <div className="state-node__actions-heading">Rules</div>
      <div className="state-node__rule-policy">{describeMatchPolicy(match)}</div>
      <ul>
        {rows.slice(0, MAX_CARD_ACTIONS).map((row) => (
          <RuleRow key={row.path} row={row} />
        ))}
      </ul>
      {rows.length > MAX_CARD_ACTIONS ? (
        <div className="state-node__more">{describeHiddenRows(rows.length - MAX_CARD_ACTIONS)}</div>
      ) : undefined}
    </div>
  );
}

/** Reports whether the pointer is over, or keyboard focus is on, the canvas node that contains an element. */
function useIsPointedAt(ref: RefObject<HTMLElement | null>): boolean {
  const [isPointedAt, setIsPointedAt] = useState(false);

  // Listen on React Flow's node wrapper, which takes the focus, rather than on the node's own content.
  useEffect(() => {
    const wrapper = ref.current?.closest('.react-flow__node');
    if (wrapper === null || wrapper === undefined) return;
    function show(): void {
      setIsPointedAt(true);
    }
    function hide(): void {
      setIsPointedAt(false);
    }
    const events = [
      ['pointerenter', show],
      ['pointerleave', hide],
      ['focus', show],
      ['blur', hide],
    ] as const;
    for (const [type, listener] of events) wrapper.addEventListener(type, listener);
    return () => {
      for (const [type, listener] of events) wrapper.removeEventListener(type, listener);
    };
  }, [ref]);

  return isPointedAt;
}

/** Returns where a flow's name sits at the canvas's zoom; a leaf's name stays in place. */
function useNamePlacement(data: StateNodeData): FlowNamePlacement {
  // Each selector returns a primitive that stays put while the name has room, so that a zoom re-renders the node only
  // while its name is crowded.
  const shift = useViewportStore((state) => findNamePlacement(data, state.transform[2])?.shift ?? 0);
  const isShown = useViewportStore((state) => findNamePlacement(data, state.transform[2])?.isShown ?? true);
  return { shift, isShown };
}
// endregion | Helpers
