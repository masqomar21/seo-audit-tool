/**
 * robots.txt parser following RFC 9309 grouping semantics:
 * consecutive User-agent lines form one group; rules below apply to that group
 * until the next User-agent line that starts a new group.
 */

import type { RobotsGroup } from '../types.js';

export type { RobotsGroup };

export interface ParsedRobots {
  groups: RobotsGroup[];
  sitemaps: string[];
  host: string | null;
  rawLength: number;
  lineCount: number;
}

export function parseRobotsTxt(content: string): ParsedRobots {
  const lines = content.split(/\r?\n/);
  const groups: RobotsGroup[] = [];
  const sitemaps: string[] = [];
  let host: string | null = null;

  let current: RobotsGroup | null = null;
  let expectingUserAgent = false;

  for (const rawLine of lines) {
    // Strip comments (#) and whitespace
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const colon = line.indexOf(':');
    if (colon === -1) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (field === 'sitemap') {
      if (value) sitemaps.push(value);
      continue;
    }
    if (field === 'host') {
      host = value || null;
      continue;
    }

    if (field === 'user-agent') {
      if (!value) continue;
      // Start a new group when the previous group already has rules or when
      // this is the first agent.
      if (current && (current.allow.length > 0 || current.disallow.length > 0 || current.crawlDelay !== null)) {
        current = null;
      }
      if (!current) {
        current = { userAgents: [], allow: [], disallow: [], crawlDelay: null };
        groups.push(current);
      }
      current.userAgents.push(value);
      expectingUserAgent = true;
      continue;
    }

    if (!current) continue;
    if (field === 'allow') {
      if (value) current.allow.push(value);
      expectingUserAgent = false;
    } else if (field === 'disallow') {
      if (value) current.disallow.push(value);
      expectingUserAgent = false;
    } else if (field === 'crawl-delay' || field === 'crawl_delay') {
      current.crawlDelay = value || null;
      expectingUserAgent = false;
    }
    void expectingUserAgent;
  }

  // Merge duplicate groups for the same agent? Keep raw groups; lookup handles it.
  return {
    groups,
    sitemaps: [...new Set(sitemaps)],
    host,
    rawLength: content.length,
    lineCount: lines.length,
  };
}

export interface BotRuleSummary {
  bot: string;
  present: boolean;
  disallowAll: boolean;
  allowAll: boolean;
  disallowCount: number;
  allowCount: number;
}

/** Case-insensitive lookup of all rules for a user-agent token (e.g. "Googlebot"). */
export function getRulesForBot(parsed: ParsedRobots, bot: string): BotRuleSummary {
  const target = bot.toLowerCase();
  const matched = parsed.groups.filter((g) => g.userAgents.some((ua) => ua.toLowerCase() === target));
  if (matched.length === 0) {
    return { bot, present: false, disallowAll: false, allowAll: false, disallowCount: 0, allowCount: 0 };
  }
  const disallow = matched.flatMap((g) => g.disallow);
  const allow = matched.flatMap((g) => g.allow);
  return {
    bot,
    present: true,
    disallowAll: disallow.includes('/'),
    allowAll: allow.length > 0 && disallow.length === 0,
    disallowCount: disallow.length,
    allowCount: allow.length,
  };
}

/**
 * Evaluate whether a path is allowed for a bot. Longest-match wins; on ties,
 * Allow wins (RFC 9309). Falls back to `*` group when the bot has no group.
 */
export function isPathAllowed(parsed: ParsedRobots, bot: string, path: string): boolean {
  const target = bot.toLowerCase();
  let groups = parsed.groups.filter((g) => g.userAgents.some((ua) => ua.toLowerCase() === target));
  if (groups.length === 0) {
    groups = parsed.groups.filter((g) => g.userAgents.includes('*'));
  }
  if (groups.length === 0) return true;

  const rules: Array<{ type: 'allow' | 'disallow'; pattern: string; length: number }> = [];
  for (const g of groups) {
    for (const p of g.allow) rules.push({ type: 'allow', pattern: p, length: matchLength(p, path) });
    for (const p of g.disallow) rules.push({ type: 'disallow', pattern: p, length: matchLength(p, path) });
  }
  // Empty disallow means "allow everything"; ignore non-matching rules.
  const matching = rules.filter((r) => r.length >= 0);
  if (matching.length === 0) return true;
  matching.sort((a, b) => b.length - a.length || (a.type === 'allow' ? -1 : 1));
  return matching[0]!.type === 'allow';
}

/** Returns matched prefix length, or -1 if the pattern does not match. */
function matchLength(pattern: string, path: string): number {
  if (pattern === '') return -1;
  // Convert robots wildcard syntax (* and $) to a regex.
  const escaped = pattern
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\\\$$/, '$');
  const regex = new RegExp(`^${escaped}`);
  if (regex.test(path)) {
    // Score by literal prefix length before any wildcard.
    return pattern.split('*')[0]!.length;
  }
  return -1;
}

export function getSitemapsFromRobots(parsed: ParsedRobots, baseUrl: string): string[] {
  return parsed.sitemaps.map((s) => {
    try {
      return new URL(s, baseUrl).toString();
    } catch {
      return s;
    }
  });
}
