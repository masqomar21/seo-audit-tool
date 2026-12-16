/**
 * Text analysis helpers: tokenization, word counting, keyword density,
 * TF-IDF baseline, and generic anchor-text detection.
 * Pure functions — fully unit-testable.
 */

export interface KeywordOptions {
  minWordLength?: number;
  stopWords?: string[];
  maxNgram?: number; // 1..3
  topN?: number;
}

export interface KeywordResult {
  keyword: string;
  count: number;
  density: number; // percent of total words (phrases weighted by n-gram length)
  ngram: number;
  tfidf: number;
}

const CJK_RE = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]/;
const WORD_RE = /[\p{L}\p{N}][\p{L}\p{N}'’\-]*/gu;

/** Normalize a token: lowercase, strip diacritics, trim punctuation. */
export function normalizeToken(token: string): string {
  return token
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^['’\-]+|['’\-]+$/g, '');
}

/**
 * Count words. Latin-like scripts are whitespace-delimited; CJK characters
 * are counted individually (matching how search engines estimate length).
 */
export function countWords(text: string): number {
  if (!text) return 0;
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 0;

  let cjkChars = 0;
  const withoutCjk = cleaned.replace(
    /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]+/g,
    (m) => {
      cjkChars += m.length;
      return ' ';
    },
  );

  const latinTokens = withoutCjk
    .split(/\s+/)
    .map((t) => t.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter((t) => t.length > 0 && /[\p{L}\p{N}]/u.test(t));

  return latinTokens.length + cjkChars;
}

/** Split text into normalized word tokens (lowercased, diacritics stripped). */
export function tokenize(text: string): string[] {
  if (!text) return [];
  const tokens: string[] = [];
  // Expand CJK into individual characters so they can be counted as terms.
  const segments = text.split(/([\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]+)/g);
  for (const seg of segments) {
    if (!seg) continue;
    if (CJK_RE.test(seg)) {
      for (const ch of seg) tokens.push(ch);
      continue;
    }
    const matches = seg.match(WORD_RE);
    if (!matches) continue;
    for (const m of matches) {
      const norm = normalizeToken(m);
      if (norm.length > 0) tokens.push(norm);
    }
  }
  return tokens;
}

function isStopWord(word: string, stopSet: Set<string>): boolean {
  return stopSet.has(word);
}

/**
 * Extract 1–3 word keyphrases with count, density and a single-document
 * TF-IDF score. TF-IDF treats each sentence/segment as a mini-document so the
 * score reflects how distinctive a term is within the page (not invented
 * search-volume data).
 */
export function extractKeywords(text: string, options: KeywordOptions = {}): KeywordResult[] {
  const {
    minWordLength = 3,
    stopWords = [],
    maxNgram = 3,
    topN = 15,
  } = options;

  const stopSet = new Set(stopWords.map((w) => normalizeToken(w)));
  const totalWords = countWords(text);
  if (totalWords === 0) return [];

  // Build "documents" from sentence-ish segments for IDF.
  const segments = text
    .split(/[\n\r.!?;:]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  const docs = segments.length > 0 ? segments : [text];
  const docTokens = docs.map((d) => tokenize(d));

  // Document frequency of unigrams.
  const df = new Map<string, number>();
  for (const tokens of docTokens) {
    const seen = new Set(tokens);
    for (const t of seen) df.set(t, (df.get(t) ?? 0) + 1);
  }
  const N = docTokens.length;

  const tokens = tokenize(text);
  const totalTokenCount = tokens.length;

  // Raw n-gram counts (n = 1..maxNgram).
  const counts = new Map<string, { count: number; ngram: number }>();
  for (let n = 1; n <= Math.min(Math.max(maxNgram, 1), 3); n++) {
    for (let i = 0; i + n <= tokens.length; i++) {
      const slice = tokens.slice(i, i + n);
      if (slice.some((t) => isStopWord(t, stopSet))) continue;
      if (slice.some((t) => t.length < minWordLength)) continue;
      if (n > 1 && new Set(slice).size !== slice.length) continue; // skip repeated tokens
      const phrase = slice.join(' ');
      const existing = counts.get(phrase);
      if (existing) existing.count += 1;
      else counts.set(phrase, { count: 1, ngram: n });
    }
  }

  const results: KeywordResult[] = [];
  for (const [keyword, { count, ngram }] of counts) {
    // Density: occurrences * words-in-phrase / total words.
    const density = totalTokenCount > 0 ? (count * ngram * 100) / totalTokenCount : 0;
    // TF-IDF: for unigrams use real document frequency; for n-grams use the
    // minimum document frequency of the component terms as a conservative proxy.
    let dfValue: number;
    if (ngram === 1) {
      dfValue = df.get(keyword) ?? 1;
    } else {
      const parts = keyword.split(' ');
      dfValue = Math.min(...parts.map((p) => df.get(p) ?? 1));
    }
    const tf = totalTokenCount > 0 ? count / totalTokenCount : 0;
    const idf = Math.log((N + 1) / (dfValue + 1)) + 1;
    const tfidf = Number((tf * idf).toFixed(6));
    results.push({ keyword, count, density: Number(density.toFixed(3)), ngram, tfidf });
  }

  // Prefer terms that occur more than once, then rank by tfidf * count.
  results.sort((a, b) => {
    const aScore = a.tfidf * Math.log2(a.count + 1);
    const bScore = b.tfidf * Math.log2(b.count + 1);
    if (bScore !== aScore) return bScore - aScore;
    if (b.count !== a.count) return b.count - a.count;
    return a.keyword.localeCompare(b.keyword);
  });

  return results.slice(0, topN);
}

/** Simple keyword consistency list (1–3 word phrases) for the SEO module. */
export function keywordConsistency(
  text: string,
  options: KeywordOptions & { minOccurrences?: number } = {},
): KeywordResult[] {
  const minOccurrences = options.minOccurrences ?? 2;
  const all = extractKeywords(text, { ...options, topN: Math.max(options.topN ?? 40, 40) });
  const filtered = all.filter((k) => k.count >= minOccurrences);
  return filtered.slice(0, options.topN ?? 10);
}

/** Extract the most frequent meaningful unigrams (used for keyword coverage). */
export function topTerms(text: string, limit = 12, stopWords: string[] = [], minLength = 3): string[] {
  const stopSet = new Set(stopWords.map((w) => normalizeToken(w)));
  const tokens = tokenize(text).filter((t) => t.length >= minLength && !stopSet.has(t) && !/^\d+$/.test(t));
  const freq = new Map<string, number>();
  for (const t of tokens) freq.set(t, (freq.get(t) ?? 0) + 1);
  return [...freq.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([w]) => w);
}

/* ────────────────────────── Generic anchor detection ────────────────────────── */

const NORMALIZE_ANCHOR_RE = /[^\p{L}\p{N}\s]/gu;

export function normalizeAnchor(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(NORMALIZE_ANCHOR_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Returns true when anchor text is non-descriptive ("click here", "read more",
 * "selengkapnya", a bare URL, or an empty string).
 */
export function isGenericAnchorText(text: string, patterns: string[]): boolean {
  const raw = text.trim();
  if (!raw) return true;
  // Bare URL / domain as anchor text is non-descriptive.
  if (/^(https?:\/\/)?(www\.)?[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(raw)) return true;

  const normalized = normalizeAnchor(raw);
  if (!normalized) return true;

  const normalizedPatterns = new Set(patterns.map((p) => normalizeAnchor(p)));
  if (normalizedPatterns.has(normalized)) return true;

  // Allow trailing/leading filler like "click here now" / "read more about it".
  const words = normalized.split(' ');
  if (words.length <= 4) {
    for (const pattern of normalizedPatterns) {
      if (!pattern) continue;
      if (normalized.startsWith(`${pattern} `) || normalized.endsWith(` ${pattern}`)) return true;
    }
  }
  return false;
}

/** Percentage of words that are unique. */
export function lexicalDiversity(text: string): number {
  const tokens = tokenize(text);
  if (tokens.length === 0) return 0;
  return new Set(tokens).size / tokens.length;
}
