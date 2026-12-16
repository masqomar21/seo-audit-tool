import { describe, expect, it } from 'vitest';
import {
  buildSsrfOptionsFromRules,
  ipv4ToInt,
  isPrivateIp,
  normalizeInputUrl,
  normalizeIpLiteral,
  parseIpv4,
  parseIpv6,
  validateTargetUrl,
  type SsrfOptions,
} from '../src/security/url.js';
import { loadRules } from '../src/rules.js';

const rules = loadRules();
const strictOptions: SsrfOptions = buildSsrfOptionsFromRules(rules, {});
const allowOptions: SsrfOptions = { ...strictOptions, allowInternalTargets: true };

describe('normalizeInputUrl', () => {
  it('adds https:// to bare domains', () => {
    const r = normalizeInputUrl('example.com');
    expect(r.ok).toBe(true);
    expect(r.url).toBe('https://example.com/');
  });

  it('preserves paths and query strings', () => {
    expect(normalizeInputUrl('example.com/blog?page=2').url).toBe('https://example.com/blog?page=2');
  });

  it('keeps explicit http:// scheme', () => {
    expect(normalizeInputUrl('http://example.com').url).toBe('http://example.com/');
  });

  it('lowercases hostnames and strips default ports', () => {
    expect(normalizeInputUrl('https://EXAMPLE.com:443/Path').url).toBe('https://example.com/Path');
    expect(normalizeInputUrl('http://example.com:80').url).toBe('http://example.com/');
  });

  it('strips hash fragments', () => {
    expect(normalizeInputUrl('example.com/page#section').url).toBe('https://example.com/page');
  });

  it('rejects unsupported schemes', () => {
    const r = normalizeInputUrl('ftp://example.com');
    expect(r.ok).toBe(false);
    expect(r.error).toContain('Unsupported protocol');
  });

  it('rejects empty input and overly long URLs', () => {
    expect(normalizeInputUrl('').ok).toBe(false);
    expect(normalizeInputUrl(`https://example.com/${'a'.repeat(2100)}`).ok).toBe(false);
  });

  it('handles protocol-relative URLs', () => {
    expect(normalizeInputUrl('//example.com/x').url).toBe('https://example.com/x');
  });
});

describe('IP parsing', () => {
  it('parses IPv4 and converts to int', () => {
    expect(parseIpv4('192.168.1.1')).toEqual([192, 168, 1, 1]);
    expect(ipv4ToInt('0.0.0.0')).toBe(0);
    expect(ipv4ToInt('255.255.255.255')).toBe(4294967295);
    expect(parseIpv4('999.1.1.1')).toBeNull();
  });

  it('parses IPv6 including compressed and IPv4-mapped forms', () => {
    expect(parseIpv6('::1')).toEqual([0, 0, 0, 0, 0, 0, 0, 1]);
    expect(parseIpv6('2001:db8::1')).toEqual([0x2001, 0xdb8, 0, 0, 0, 0, 0, 1]);
    expect(parseIpv6('::ffff:127.0.0.1')).toEqual([0, 0, 0, 0, 0, 0xffff, 0x7f00, 0x1]);
    expect(parseIpv6('not-an-ip')).toBeNull();
  });
});

describe('isPrivateIp', () => {
  const cidrs = rules.security.blockedCidrs;

  it.each([
    '127.0.0.1',
    '10.0.0.1',
    '10.255.255.255',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.0.1',
    '192.168.255.255',
    '169.254.169.254',
    '0.0.0.0',
    '100.64.0.1',
  ])('blocks private IPv4 %s', (ip) => {
    expect(isPrivateIp(ip, cidrs)).toBe(true);
  });

  it.each(['8.8.8.8', '1.1.1.1', '172.32.0.1', '172.15.255.255', '192.169.0.1', '93.184.216.34'])(
    'allows public IPv4 %s',
    (ip) => {
      expect(isPrivateIp(ip, cidrs)).toBe(false);
    },
  );

  it.each(['::1', 'fc00::1', 'fd12::1', 'fe80::1', '::ffff:127.0.0.1', '::'])('blocks private IPv6 %s', (ip) => {
    expect(isPrivateIp(ip, cidrs)).toBe(true);
  });

  it('allows public IPv6', () => {
    expect(isPrivateIp('2606:4700:4700::1111', cidrs)).toBe(false);
  });
});

describe('normalizeIpLiteral', () => {
  it('normalizes obfuscated IPv4 forms', () => {
    expect(normalizeIpLiteral('2130706433')).toBe('127.0.0.1');
    expect(normalizeIpLiteral('0x7f000001')).toBe('127.0.0.1');
    expect(normalizeIpLiteral('127.1')).toBe('127.0.0.1');
    expect(normalizeIpLiteral('127.0.1')).toBe('127.0.0.1');
  });

  it('returns null for hostnames', () => {
    expect(normalizeIpLiteral('example.com')).toBeNull();
  });
});

describe('validateTargetUrl', () => {
  it.each([
    'http://127.0.0.1/',
    'http://localhost/',
    'http://localhost:3000/',
    'http://sub.localhost/',
    'http://10.0.0.5/',
    'http://172.16.0.1/',
    'http://172.31.255.255/',
    'http://192.168.1.1/',
    'http://169.254.169.254/latest/meta-data/',
    'http://[::1]/',
    'http://2130706433/',
    'http://0x7f000001/',
    'http://127.1/',
    'http://intranet/',
    'http://metadata.google.internal/',
    'http://printer.local/',
    'http://127.0.0.1:6379/',
  ])('blocks %s by default', (url) => {
    const result = validateTargetUrl(url, strictOptions);
    expect(result.allowed).toBe(false);
    expect(result.reason).toBeTruthy();
  });

  it('blocks internal ports even for public hosts', () => {
    const result = validateTargetUrl('https://example.com:6379/', strictOptions);
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain('6379');
  });

  it('allows public URLs', () => {
    expect(validateTargetUrl('https://example.com/', strictOptions).allowed).toBe(true);
    expect(validateTargetUrl('https://8.8.8.8/', strictOptions).allowed).toBe(true);
  });

  it('allows internal targets when ALLOW_INTERNAL_TARGETS=true', () => {
    expect(validateTargetUrl('http://127.0.0.1:3000/', allowOptions).allowed).toBe(true);
    expect(validateTargetUrl('http://localhost:8080/', allowOptions).allowed).toBe(true);
    expect(validateTargetUrl('http://192.168.1.10/', allowOptions).allowed).toBe(true);
  });

  it('rejects non-http protocols', () => {
    expect(validateTargetUrl('file:///etc/passwd', strictOptions).allowed).toBe(false);
    expect(validateTargetUrl('ftp://example.com', strictOptions).allowed).toBe(false);
  });

  it('reads the ALLOW_INTERNAL_TARGETS env flag', () => {
    const opts = buildSsrfOptionsFromRules(rules, { ALLOW_INTERNAL_TARGETS: 'true' });
    expect(opts.allowInternalTargets).toBe(true);
    const optsOff = buildSsrfOptionsFromRules(rules, { ALLOW_INTERNAL_TARGETS: 'false' });
    expect(optsOff.allowInternalTargets).toBe(false);
  });
});
