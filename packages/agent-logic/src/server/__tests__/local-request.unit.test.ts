// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { isLocalRequest, isLoopbackAddress } from '../local-request.ts';

describe(isLoopbackAddress, () => {
  it('accepts IPv4, IPv6, and IPv4-mapped loopback addresses', () => {
    for (const address of ['127.0.0.1', '127.1.2.3', '::1', '::ffff:127.0.0.1']) {
      expect(isLoopbackAddress(address)).toBe(true);
    }
  });

  it('refuses other addresses and a missing one', () => {
    for (const address of ['192.168.1.20', '::ffff:10.0.0.5', 'fe80::1', '128.0.0.1', undefined]) {
      expect(isLoopbackAddress(address)).toBe(false);
    }
  });
});

describe(isLocalRequest, () => {
  it('accepts a loopback host without an origin', () => {
    for (const host of ['localhost:5176', '127.0.0.1:5176', '[::1]:5176', 'app.localhost:5176', 'localhost']) {
      expect(isLocalRequest(buildRequest(host))).toBe(true);
    }
  });

  it('accepts an origin that is the request’s own', () => {
    expect(isLocalRequest(buildRequest('localhost:5176', 'http://localhost:5176'))).toBe(true);
  });

  it('refuses a foreign origin', () => {
    expect(isLocalRequest(buildRequest('localhost:5176', 'http://localhost:3000'))).toBe(false);
    expect(isLocalRequest(buildRequest('localhost:5176', 'https://example.com'))).toBe(false);
  });

  it('refuses a non-loopback host even when the origin matches it, as under DNS rebinding', () => {
    expect(isLocalRequest(buildRequest('attacker.example:5176', 'http://attacker.example:5176'))).toBe(false);
    expect(isLocalRequest(buildRequest('192.168.1.20:5176'))).toBe(false);
  });
});

// region | Helpers
/** Builds a request whose URL derives from the host, as the Node adapter builds one. */
function buildRequest(host: string, origin?: string): Request {
  const headers = new Headers({ host });
  if (origin !== undefined) headers.set('origin', origin);
  return new Request(`http://${host}/api/conversions`, { headers });
}
// endregion | Helpers
