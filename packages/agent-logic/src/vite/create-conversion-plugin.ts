import type { AgentProfile } from '@williamthorsen/toolbelt.acp/proposed';
import type { Plugin } from 'vite';

import {
  CONVERSION_AGENT_META_NAME,
  DEFAULT_CONVERSION_TIMEOUT_MS,
  DEFAULT_CONVERSIONS_PATH,
} from '../conversion-protocol/conversion-agent.ts';
import type { ConversionStore } from '../server/conversion-store.ts';
import { createConversionHandler } from '../server/create-conversion-handler.ts';
import { createMemoryConversionStore } from '../server/create-memory-conversion-store.ts';
import { isLocalRequest } from '../server/local-request.ts';
import { mountLocalHandler } from './mount-local-handler.ts';

/** The agent on which the dev server converts, and the name under which the page shows it. */
export interface ConversionAgent {
  readonly profile: AgentProfile;
  readonly name: string;
}

/** What `createConversionPlugin` lets the app set. */
export interface ConversionPluginOptions {
  /** The agent on which every conversion runs; without one, the plugin does not serve conversions. */
  readonly agent?: ConversionAgent | undefined;
  /** The path of the conversions resource; `DEFAULT_CONVERSIONS_PATH` by default. */
  readonly basePath?: string | undefined;
  /** How long a conversion may run before it fails; `DEFAULT_CONVERSION_TIMEOUT_MS` by default. */
  readonly timeoutMs?: number | undefined;
  /** Where the conversions are kept; by default, a `createMemoryConversionStore` for the server's life. */
  readonly store?: ConversionStore | undefined;
}

/**
 * Creates a Vite plugin that serves conversions on the dev server alone. With an agent, it mounts
 * `createConversionHandler` at `basePath`, answers only requests from this machine (a loopback socket, a loopback
 * `Host`, and an `Origin` that is absent or the request's own), and names the agent in the page's
 * `CONVERSION_AGENT_META_NAME` meta element, which `readConversionAgent` reads. Without an agent, it mounts nothing and
 * leaves the page unchanged, so that the page can tell that conversion is unavailable.
 *
 * @stage proposed
 * @experimental
 */
export function createConversionPlugin({
  agent,
  basePath = DEFAULT_CONVERSIONS_PATH,
  timeoutMs = DEFAULT_CONVERSION_TIMEOUT_MS,
  store,
}: ConversionPluginOptions = {}): Plugin {
  return {
    name: 'codeassembly-agent-logic:conversions',
    apply: 'serve',
    transformIndexHtml() {
      if (agent === undefined) return [];
      return [{ tag: 'meta', attrs: { name: CONVERSION_AGENT_META_NAME, content: agent.name }, injectTo: 'head' }];
    },
    configureServer(server) {
      if (agent === undefined) return;
      mountLocalHandler(server, {
        basePath,
        handle: createConversionHandler({
          agent: agent.profile,
          store: store ?? createMemoryConversionStore(),
          authorize: isLocalRequest,
          timeoutMs,
          basePath,
        }),
        refusal: 'Visualizations are created only on this machine.',
      });
    },
  };
}
