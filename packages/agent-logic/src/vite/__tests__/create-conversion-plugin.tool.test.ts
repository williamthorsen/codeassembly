// @vitest-environment node
import type { AddressInfo } from 'node:net';

import { createServer, type ViteDevServer } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { CONVERSION_AGENT_META_NAME, DEFAULT_CONVERSIONS_PATH } from '../../conversion-protocol/conversion-agent.ts';
import { createConversionPlugin } from '../create-conversion-plugin.ts';

const PAGE_HTML = '<!doctype html><html><head></head><body></body></html>';

describe(createConversionPlugin, () => {
  it('applies only to the dev server', () => {
    expect(createConversionPlugin().apply).toBe('serve');
  });

  describe('with an agent', () => {
    let server: ViteDevServer;
    let origin: string;

    beforeAll(async () => {
      // The agent's command cannot start, so a test that started a conversion would fail it rather than run an agent.
      const agent = { profile: { command: '/nonexistent/agent' }, name: 'Test agent' };
      ({ server, origin } = await startServer(createConversionPlugin({ agent })));
    });

    afterAll(async () => {
      await server.close();
    });

    it('passes a request under the conversions path to the handler', async () => {
      const response = await fetch(`${origin}${DEFAULT_CONVERSIONS_PATH}/unknown`);

      expect(response.status).toBe(404);
      expect(await response.json()).toMatchObject({
        problems: [expect.objectContaining({ message: expect.any(String) })],
      });
    });

    it('refuses a request from a foreign origin', async () => {
      const response = await fetch(`${origin}${DEFAULT_CONVERSIONS_PATH}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'http://attacker.example' },
        body: JSON.stringify({ prompt: 'Greet the user.', name: 'greeter.md' }),
      });

      expect(response.status).toBe(403);
      expect(await response.json()).toHaveProperty('problems');
    });

    it('leaves a path that only shares the prefix to Vite', async () => {
      const response = await fetch(`${origin}${DEFAULT_CONVERSIONS_PATH}x`);

      expect(response.status).not.toBe(403);
      expect(response.headers.get('content-type')).not.toBe('application/json');
    });

    it('names the agent in the page', async () => {
      expect(await server.transformIndexHtml('/', PAGE_HTML)).toContain(
        `<meta name="${CONVERSION_AGENT_META_NAME}" content="Test agent">`,
      );
    });
  });

  describe('without an agent', () => {
    let server: ViteDevServer;
    let origin: string;

    beforeAll(async () => {
      ({ server, origin } = await startServer(createConversionPlugin()));
    });

    afterAll(async () => {
      await server.close();
    });

    it('leaves the conversions path to Vite', async () => {
      const response = await fetch(`${origin}${DEFAULT_CONVERSIONS_PATH}/unknown`);

      expect(response.headers.get('content-type')).not.toBe('application/json');
    });

    it('leaves the agent unnamed in the page', async () => {
      expect(await server.transformIndexHtml('/', PAGE_HTML)).not.toContain(CONVERSION_AGENT_META_NAME);
    });
  });
});

// region | Helpers
/** Starts a Vite dev server with only the plugin, on an ephemeral loopback port, and returns it with its origin. */
async function startServer(
  plugin: ReturnType<typeof createConversionPlugin>,
): Promise<{ server: ViteDevServer; origin: string }> {
  const server = await createServer({
    configFile: false,
    envDir: false,
    logLevel: 'silent',
    plugins: [plugin],
    server: { host: '127.0.0.1', port: 0, ws: false },
  });
  await server.listen();
  const address = server.httpServer?.address();
  if (address === null || address === undefined || typeof address === 'string') throw new Error('No address.');
  return { server, origin: `http://127.0.0.1:${(address satisfies AddressInfo).port}` };
}
// endregion | Helpers
