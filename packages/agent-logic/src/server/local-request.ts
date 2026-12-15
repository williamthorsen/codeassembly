const IPV4_LOOPBACK_PATTERN = /^127(?:\.\d{1,3}){3}$/;

/** Reports whether the request names a loopback host and, when it states an origin, comes from its own origin. */
export function isLocalRequest(request: Request): boolean {
  const host = request.headers.get('host');
  if (host === null || !isLoopbackHost(host)) return false;
  const origin = request.headers.get('origin');
  return origin === null || origin === new URL(request.url).origin;
}

/** Reports whether the socket address is a loopback address, in IPv4, IPv6, or IPv4-mapped IPv6 form. */
export function isLoopbackAddress(address: string | undefined): boolean {
  if (address === undefined) return false;
  if (address === '::1') return true;
  const ipv4 = address.startsWith('::ffff:') ? address.slice('::ffff:'.length) : address;
  return IPV4_LOOPBACK_PATTERN.test(ipv4);
}

// region | Helpers
/** Reports whether the `Host` header names `localhost`, a `*.localhost` name, or a loopback address. */
function isLoopbackHost(host: string): boolean {
  let hostname: string;
  try {
    hostname = new URL(`http://${host}`).hostname;
  } catch {
    return false;
  }
  return (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname === '[::1]' ||
    IPV4_LOOPBACK_PATTERN.test(hostname)
  );
}
// endregion | Helpers
