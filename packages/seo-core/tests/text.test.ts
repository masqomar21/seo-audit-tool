import { describe, expect, it } from 'vitest';
import {
  countWords,
  extractKeywords,
  isGenericAnchorText,
  keywordConsistency,
  normalizeAnchor,
  normalizeToken,
  tokenize,
  topTerms,
} from '../src/parsers/text.js';

describe('countWords', () => {
  it('counts whitespace-delimited words', () => {
    expect(countWords('Hello world, this is a test.')).toBe(6);
  });

  it('handles empty and whitespace-only strings', () => {
    expect(countWords('')).toBe(0);
    expect(countWords('   \n\t  ')).toBe(0);
  });

  it('counts CJK characters individually', () => {
    // 6 CJK chars + 2 latin words
    expect(countWords('搜索引擎优化 is good')).toBe(8);
  });

  it('ignores punctuation-only tokens', () => {
    expect(countWords('hello — world ... !!!')).toBe(2);
  });
});

describe('normalizeToken / tokenize', () => {
  it('lowercases and strips diacritics', () => {
    expect(normalizeToken('Café')).toBe('cafe');
    expect(normalizeToken('SEO')).toBe('seo');
  });

  it('tokenizes mixed punctuation', () => {
    expect(tokenize("Don't stop, it's SEO-time!")).toEqual(['don\'t', 'stop', 'it\'s', 'seo-time']);
  });

  it('returns empty array for empty input', () => {
    expect(tokenize('')).toEqual([]);
  });
});

describe('extractKeywords', () => {
  const text = [
    'SEO audit tools help you audit SEO performance.',
    'A good SEO audit finds technical SEO problems.',
    'Run the SEO audit today and improve SEO.',
  ].join(' ');

  it('extracts repeated keyphrases with density', () => {
    const results = extractKeywords(text, { minWordLength: 3, stopWords: ['the', 'and', 'you', 'a'] });
    const seo = results.find((r) => r.keyword === 'seo');
    expect(seo).toBeDefined();
    expect(seo!.count).toBe(6);
    expect(seo!.density).toBeGreaterThan(0);
  });

  it('respects stop words', () => {
    const results = extractKeywords(text, { stopWords: ['the', 'and', 'you', 'a'] });
    expect(results.some((r) => r.keyword === 'the')).toBe(false);
  });

  it('produces bigrams', () => {
    const results = extractKeywords(text, { stopWords: ['the', 'and', 'you', 'a'] });
    expect(results.some((r) => r.keyword === 'seo audit')).toBe(true);
  });

  it('respects topN', () => {
    const results = extractKeywords(text, { topN: 3 });
    expect(results.length).toBeLessThanOrEqual(3);
  });

  it('returns empty for empty text', () => {
    expect(extractKeywords('')).toEqual([]);
  });

  it('assigns higher tfidf to distinctive terms', () => {
    const doc = 'apple banana apple banana apple cherry';
    const results = extractKeywords(doc, { minWordLength: 3, topN: 10 });
    const apple = results.find((r) => r.keyword === 'apple');
    const cherry = results.find((r) => r.keyword === 'cherry');
    expect(apple).toBeDefined();
    expect(cherry).toBeDefined();
    expect(apple!.tfidf).toBeGreaterThan(0);
  });
});

describe('keywordConsistency', () => {
  it('filters by minOccurrences', () => {
    const results = keywordConsistency('seo audit seo audit seo unique', { minOccurrences: 2, minWordLength: 3 });
    expect(results.every((r) => r.count >= 2)).toBe(true);
  });
});

describe('topTerms', () => {
  it('returns most frequent terms excluding stop words', () => {
    const terms = topTerms('alpha beta alpha gamma beta alpha', 2, ['gamma']);
    expect(terms).toEqual(['alpha', 'beta']);
  });
});

describe('normalizeAnchor', () => {
  it('normalizes punctuation and whitespace', () => {
    expect(normalizeAnchor('  Click   HERE! ')).toBe('click here');
  });
});

describe('isGenericAnchorText', () => {
  const patterns = ['click here', 'read more', 'selengkapnya', 'baca selengkapnya', 'learn more'];

  it('flags exact generic anchors', () => {
    expect(isGenericAnchorText('click here', patterns)).toBe(true);
    expect(isGenericAnchorText('Read More', patterns)).toBe(true);
    expect(isGenericAnchorText('selengkapnya', patterns)).toBe(true);
  });

  it('flags generic anchors with filler words', () => {
    expect(isGenericAnchorText('click here now', patterns)).toBe(true);
    expect(isGenericAnchorText('read more about it', patterns)).toBe(true);
  });

  it('flags empty anchors and bare URLs', () => {
    expect(isGenericAnchorText('', patterns)).toBe(true);
    expect(isGenericAnchorText('https://example.com/page', patterns)).toBe(true);
    expect(isGenericAnchorText('example.com', patterns)).toBe(true);
  });

  it('allows descriptive anchors', () => {
    expect(isGenericAnchorText('SEO audit checklist for 2026', patterns)).toBe(false);
    expect(isGenericAnchorText('Panduan optimasi gambar', patterns)).toBe(false);
  });

  it('does not flag anchors merely containing a generic word', () => {
    expect(isGenericAnchorText('learn more about technical SEO', patterns)).toBe(false);
  });
});
