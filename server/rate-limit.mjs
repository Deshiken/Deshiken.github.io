// Per-visitor rate limiting, kept in memory. Each server instance counts on its
// own, so with several instances running a visitor can get somewhat more through.
import { isIPv6 } from 'node:net';

const PLATFORM_HOPS = 4; // see clientIp
const MAX_VISITORS = 10_000;

/**
 * The visitor's IP address. On Amplify it is the fourth entry from the end of
 * X-Forwarded-For: the last three are platform proxies, and any before it come
 * from the client and can be faked (see @aws-amplifygen3/adapter-nodejs README).
 * Locally there are fewer entries, so the socket's address is used.
 */
export function clientIp(request) {
  const forwarded = (request.headers['x-forwarded-for'] ?? '').split(',').map(ip => ip.trim());
  return forwarded.at(-PLATFORM_HOPS) || request.socket.remoteAddress || 'unknown';
}

/** One home or phone usually has a whole IPv6 /64, so count it as one visitor. */
function visitorKey(ip) {
  if (!isIPv6(ip) || ip.includes('.')) return ip; // IPv4, or IPv4 written as ::ffff:1.2.3.4
  const [head, tail] = ip.split('::');
  const start = head ? head.split(':') : [];
  const end = tail ? tail.split(':') : [];
  const groups = tail === undefined ? start : [...start, ...Array(8 - start.length - end.length).fill('0'), ...end];
  return groups.slice(0, 4).map(group => Number.parseInt(group, 16).toString(16)).join(':');
}

/**
 * Allows `burst` requests at once per visitor, refilled at `perSecond`.
 * The returned function counts a request and gives the seconds to wait: 0 when allowed.
 */
export function createRateLimiter({ burst, perSecond, now = Date.now }) {
  const visitors = new Map(); // key -> { tokens, time }, least recently seen first
  return ip => {
    const key = visitorKey(ip);
    const time = now();
    const last = visitors.get(key);
    let tokens = last ? Math.min(burst, last.tokens + ((time - last.time) / 1000) * perSecond) : burst;
    const allowed = tokens >= 1;
    if (allowed) tokens -= 1;
    visitors.delete(key);
    visitors.set(key, { tokens, time });
    if (visitors.size > MAX_VISITORS) visitors.delete(visitors.keys().next().value);
    return allowed ? 0 : Math.ceil((1 - tokens) / perSecond);
  };
}
