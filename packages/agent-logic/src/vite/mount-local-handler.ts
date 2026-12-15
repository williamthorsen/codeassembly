import type { IncomingMessage, ServerResponse } from 'node:http';

import { NodeRequest, sendNodeResponse } from 'srvx/node';
import type { ViteDevServer } from 'vite';

import { isLoopbackAddress } from '../server/local-request.ts';

/** What `mountLocalHandler` serves, and how it refuses a request from another machine. */
export interface LocalHandlerMount {
  /** The path of the resource; the handler serves it and every path under it. */
  readonly basePath: string;
  readonly handle: (request: Request) => Promise<Response>;
  /** The message of the `403` that answers a request whose socket peer is not a loopback address. */
  readonly refusal: string;
}

/**
 * Mounts a Fetch handler on the dev server at a base path, answering a request from a socket peer that is not a
 * loopback address with `403` and a `{ problems }` body before the handler sees it.
 */
export function mountLocalHandler(server: ViteDevServer, { basePath, handle, refusal }: LocalHandlerMount): void {
  // Mount without a path: Connect strips a mount path from `req.url`, and the handler matches its full path.
  server.middlewares.use(async (request, response, next) => {
    if (!isUnderPath(request.url, basePath)) {
      next();
      return;
    }
    if (!isLoopbackAddress(request.socket.remoteAddress)) {
      response.writeHead(403, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ problems: [{ path: '', message: refusal }] }));
      return;
    }
    try {
      await serveRequest(handle, request, response);
    } catch (error) {
      next(error instanceof Error ? error : new Error(String(error)));
    }
  });
}

// region | Helpers
/** Reports whether the request URL's path is the base path or a path under it. */
function isUnderPath(url: string | undefined, basePath: string): boolean {
  const path = url?.split('?', 1)[0] ?? '';
  return path === basePath || path.startsWith(`${basePath}/`);
}

/** Answers the Node request with the Fetch handler's response. */
async function serveRequest(
  handle: (request: Request) => Promise<Response>,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  await sendNodeResponse(response, await handle(new NodeRequest({ req: request, res: response })));
}
// endregion | Helpers
