/**
 * The name of the meta element in which the dev server's conversion plugin names the agent that converts.
 *
 * @stage proposed
 * @experimental
 */
export const CONVERSION_AGENT_META_NAME = 'agent-logic-conversion-agent';

/**
 * How long a conversion on the dev server may run before it fails, unless the app sets another limit.
 *
 * @stage proposed
 * @experimental
 */
export const DEFAULT_CONVERSION_TIMEOUT_MS = 10 * 60_000;

/**
 * The path at which the dev server serves conversions, unless the app sets another.
 *
 * @stage proposed
 * @experimental
 */
export const DEFAULT_CONVERSIONS_PATH = '/api/conversions';
