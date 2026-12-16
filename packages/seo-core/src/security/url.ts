/**
 * URL normalization and SSRF protection.
 *
 * `normalizeInputUrl` turns bare domains ("example.com") into
 * "https://example.com/". `validateTargetUrl` rejects localhost, private
 * networks, link-local/metadata endpoints, non-standard ports, and
 * non-http(s) schemes unless ALLOW_INTERNAL_TARGETS=true.
 */

export interface NormalizeResult {
  ok: boolean;
  url: string | null;
  error?: string;
}

const URL_LIKE_RE = /^[a-z][a-z0-9+.-]*:\/\//i;

export function normalizeInputUrl(input: string): NormalizeResult {
  const raw = (input ?? '').trim();
  if (!raw) return { ok: false, url: null, error: 'URL is required' };
  if (raw.length > 2048) return { ok: false, url: null, error: 'URL is too long (max 2048 chars)' };

  let candidate = raw;
  if (!URL_LIKE_RE.test(candidate)) {
    // Bare domain or "example.com/path" — default to https
    if (candidate.startsWith('//')) candidate = `https:${candidate}`;
    else candidate = `https://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, url: null, error: 'Invalid URL format' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, url: null, error: `Unsupported protocol "${parsed.protocol.replace(':', '')}" — only http and https are allowed` };
  }

  if (!parsed.hostname) return { ok: false, url: null, error: 'Missing hostname' };
  // Reject whitespace or control chars inside hostname
  if (/[\s\u0000-\u001f]/.test(parsed.hostname)) return { ok: false, url: null, error: 'Invalid hostname' };

  // Normalize: lowercase host, drop default port, strip hash
  parsed.hostname = parsed.hostname.toLowerCase();
  if ((parsed.protocol === 'https:' && parsed.port === '443') || (parsed.protocol === 'http:' && parsed.port === '80')) {
    parsed.port = '';
  }
  parsed.hash = '';

  return { ok: true, url: parsed.toString() };
}

/* ────────────────────────── IP classification ────────────────────────── */

export type IpFamily = 4 | 6;

export function parseIpv4(ip: string): number[] | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const n = Number(p);
    if (n < 0 || n > 255) return null;
    nums.push(n);
  }
  return nums;
}

export function ipv4ToInt(ip: string): number | null {
  const parts = parseIpv4(ip);
  if (!parts) return null;
  return ((parts[0]! << 24) | (parts[1]! << 16) | (parts[2]! << 8) | parts[3]!) >>> 0;
}

/** Expand an IPv6 address into 8 16-bit groups; handles "::" and IPv4-mapped forms. */
export function parseIpv6(ip: string): number[] | null {
  let addr = ip.toLowerCase().trim();
  if (addr.startsWith('[') && addr.endsWith(']')) addr = addr.slice(1, -1);
  // Strip zone id
  addr = addr.split('%')[0]!;

  // Handle embedded IPv4 tail (e.g. ::ffff:127.0.0.1)
  const v4Match = addr.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (v4Match) {
    const v4 = parseIpv4(v4Match[1]!);
    if (!v4) return null;
    const hi = ((v4[0]! << 8) | v4[1]!) & 0xffff;
    const lo = ((v4[2]! << 8) | v4[3]!) & 0xffff;
    addr = addr.slice(0, -v4Match[1]!.length) + `${hi.toString(16)}:${lo.toString(16)}`;
  }

  const doubleColon = addr.split('::');
  if (doubleColon.length > 2) return null;

  const parseGroups = (part: string): number[] | null => {
    if (!part) return [];
    const groups: number[] = [];
    for (const g of part.split(':')) {
      if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
      groups.push(parseInt(g, 16));
    }
    return groups;
  };

  if (doubleColon.length === 2) {
    const left = parseGroups(doubleColon[0]!);
    const right = parseGroups(doubleColon[1]!);
    if (!left || !right) return null;
    const missing = 8 - left.length - right.length;
    if (missing < 0) return null;
    return [...left, ...new Array<number>(missing).fill(0), ...right];
  }
  const groups = parseGroups(addr);
  if (!groups || groups.length !== 8) return null;
  return groups;
}

function ipv4InCidr(ipInt: number, cidr: string): boolean {
  const [base, bitsRaw] = cidr.split('/');
  const bits = Number(bitsRaw);
  const baseInt = ipv4ToInt(base!);
  if (baseInt === null || Number.isNaN(bits) || bits < 0 || bits > 32) return false;
  if (bits === 0) return true;
  const mask = (0xffffffff << (32 - bits)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

function ipv6InCidr(ipGroups: number[], cidr: string): boolean {
  const [base, bitsRaw] = cidr.split('/');
  const bits = Number(bitsRaw);
  const baseGroups = parseIpv6(base!);
  if (!baseGroups || Number.isNaN(bits) || bits < 0 || bits > 128) return false;
  let remaining = bits;
  for (let i = 0; i < 8 && remaining > 0; i++) {
    const take = Math.min(16, remaining);
    const mask = take === 16 ? 0xffff : ((0xffff << (16 - take)) & 0xffff);
    if ((ipGroups[i]! & mask) !== (baseGroups[i]! & mask)) return false;
    remaining -= take;
  }
  return true;
}

export function isPrivateIp(ip: string, blockedCidrs: string[]): boolean {
  const v4 = parseIpv4(ip);
  if (v4) {
    const ipInt = ipv4ToInt(ip)!;
    for (const cidr of blockedCidrs) {
      if (!cidr.includes(':')) {
        if (ipv4InCidr(ipInt, cidr)) return true;
      }
    }
    // Explicit private ranges even if config omitted them
    const [a, b] = v4;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 172 && b! >= 16 && b! <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
    return false;
  }

  const v6 = parseIpv6(ip);
  if (v6) {
    for (const cidr of blockedCidrs) {
      if (cidr.includes(':')) {
        if (ipv6InCidr(v6, cidr)) return true;
      }
    }
    // IPv4-mapped ::ffff:a.b.c.d
    if (v6[0] === 0 && v6[1] === 0 && v6[2] === 0 && v6[3] === 0 && v6[4] === 0 && v6[5] === 0xffff) {
      const mapped = `${v6[6]! >> 8}.${v6[6]! & 0xff}.${v6[7]! >> 8}.${v6[7]! & 0xff}`;
      return isPrivateIp(mapped, blockedCidrs);
    }
    if (v6.every((g) => g === 0)) return true; // ::
    if (v6[0] === 0 && v6[1] === 0 && v6[2] === 0 && v6[3] === 0 && v6[4] === 0 && v6[5] === 0 && v6[6] === 0 && v6[7] === 1) return true; // ::1
    if ((v6[0]! & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
    if ((v6[0]! & 0xffc0) === 0xfe80) return true; // fe80::/10 link local
    if ((v6[0]! & 0xff00) === 0xff00) return true; // multicast
    return false;
  }
  return false;
}

export interface SsrfCheckResult {
  allowed: boolean;
  reason?: string;
  isInternal: boolean;
  hostname: string;
  resolvedIps?: string[];
}

export interface SsrfOptions {
  allowInternalTargets: boolean;
  blockedHostnames: string[];
  blockedHostnameSuffixes: string[];
  blockedCidrs: string[];
  blockedPorts: number[];
}

/** Normalize IPv4 shorthand/obfuscated forms like 0x7f000001 or 2130706433. */
export function normalizeIpLiteral(hostname: string): string | null {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (parseIpv4(h)) return h;
  if (h.includes(':')) {
    return parseIpv6(h) ? h : null;
  }
  // Single integer (decimal) form: 2130706433 -> 127.0.0.1
  if (/^\d+$/.test(h)) {
    const n = Number(h);
    if (Number.isSafeInteger(n) && n >= 0 && n <= 0xffffffff) {
      return `${(n >>> 24) & 0xff}.${(n >>> 16) & 0xff}.${(n >>> 8) & 0xff}.${n & 0xff}`;
    }
    return null;
  }
  // Hex form: 0x7f000001
  if (/^0x[0-9a-f]+$/i.test(h)) {
    const n = parseInt(h, 16);
    if (n >= 0 && n <= 0xffffffff) {
      return `${(n >>> 24) & 0xff}.${(n >>> 16) & 0xff}.${(n >>> 8) & 0xff}.${n & 0xff}`;
    }
    return null;
  }
  // Dotted forms with octal/hex/partial (e.g. 127.1, 0x7f.0.0.1)
  const parts = h.split('.');
  if (parts.length >= 2 && parts.length <= 4 && parts.every((p) => /^(0x[0-9a-f]+|\d+)$/i.test(p))) {
    const nums = parts.map((p) => (p.toLowerCase().startsWith('0x') ? parseInt(p, 16) : parseInt(p, 10)));
    if (nums.some((n) => Number.isNaN(n))) return null;
    if (parts.length === 2) {
      if (nums[0]! > 255 || nums[1]! > 0xffffff) return null;
      return `${nums[0]}.${(nums[1]! >>> 16) & 0xff}.${(nums[1]! >>> 8) & 0xff}.${nums[1]! & 0xff}`;
    }
    if (parts.length === 3) {
      if (nums[0]! > 255 || nums[1]! > 255 || nums[2]! > 0xffff) return null;
      return `${nums[0]}.${nums[1]}.${(nums[2]! >>> 8) & 0xff}.${nums[2]! & 0xff}`;
    }
    if (nums.some((n) => n > 255)) return null;
    return nums.join('.');
  }
  return null;
}

/**
 * Synchronous hostname-level validation. DNS resolution checks happen in the
 * fetcher (resolveAndValidateTarget) because they require async I/O.
 */
export function validateTargetUrl(urlString: string, options: SsrfOptions): SsrfCheckResult {
  let parsed: URL;
  try {
    parsed = new URL(urlString);
  } catch {
    return { allowed: false, reason: 'Invalid URL', isInternal: false, hostname: '' };
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { allowed: false, reason: `Protocol ${parsed.protocol} is not allowed`, isInternal: false, hostname };
  }

  // Port check
  if (parsed.port) {
    const port = Number(parsed.port);
    if (options.blockedPorts.includes(port)) {
      return { allowed: false, reason: `Port ${port} is blocked`, isInternal: false, hostname };
    }
  }

  // Literal IP check (covers obfuscated forms)
  const ipLiteral = normalizeIpLiteral(hostname);
  if (ipLiteral) {
    if (options.allowInternalTargets) {
      return { allowed: true, isInternal: true, hostname, resolvedIps: [ipLiteral] };
    }
    if (isPrivateIp(ipLiteral, options.blockedCidrs)) {
      return { allowed: false, reason: `IP address ${ipLiteral} is private/internal and blocked`, isInternal: true, hostname, resolvedIps: [ipLiteral] };
    }
    return { allowed: true, isInternal: false, hostname, resolvedIps: [ipLiteral] };
  }

  // Hostname checks
  const isBlockedHostname = options.blockedHostnames.some((b) => hostname === b || hostname.endsWith(`.${b}`));
  const isBlockedSuffix = options.blockedHostnameSuffixes.some((s) => hostname.endsWith(s));
  const isLocalhost = hostname === 'localhost' || hostname.endsWith('.localhost');

  if (isBlockedHostname || isBlockedSuffix || isLocalhost) {
    if (options.allowInternalTargets) {
      return { allowed: true, isInternal: true, hostname };
    }
    return { allowed: false, reason: `Hostname "${hostname}" resolves to a private/internal target and is blocked`, isInternal: true, hostname };
  }

  // Single-label hostnames (e.g. "intranet") are internal by definition.
  if (!hostname.includes('.') && !options.allowInternalTargets) {
    return { allowed: false, reason: `Hostname "${hostname}" is not a public domain`, isInternal: true, hostname };
  }

  return { allowed: true, isInternal: false, hostname };
}

export function buildSsrfOptionsFromRules(rules: {
  security: { allowInternalTargetsEnv: string; blockedHostnames: string[]; blockedHostnameSuffixes: string[]; blockedCidrs: string[]; blockedPorts: number[] };
}, env: Record<string, string | undefined> = process.env): SsrfOptions {
  const allowEnv = env[rules.security.allowInternalTargetsEnv] ?? env.ALLOW_INTERNAL_TARGETS;
  return {
    allowInternalTargets: allowEnv === 'true' || allowEnv === '1',
    blockedHostnames: rules.security.blockedHostnames,
    blockedHostnameSuffixes: rules.security.blockedHostnameSuffixes,
    blockedCidrs: rules.security.blockedCidrs,
    blockedPorts: rules.security.blockedPorts,
  };
}
