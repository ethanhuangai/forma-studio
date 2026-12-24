// Helpers for the Recents search: query terms, matching, snippets and highlights.

/** Splits a query into lowercase words. Empty words and repeats are dropped. */
export function searchTerms(query: string): string[] {
  const seen = new Set<string>();
  const terms: string[] = [];
  for (const raw of query.trim().toLowerCase().split(/\s+/)) {
    if (!raw || seen.has(raw)) continue;
    seen.add(raw);
    terms.push(raw);
  }
  return terms;
}

/** Collapses runs of whitespace so message text reads as one line. */
export function flattenText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** True when every term appears in the text (case-insensitive). */
export function matchesAll(text: string, terms: string[]): boolean {
  if (terms.length === 0) return true;
  const lower = text.toLowerCase();
  return terms.every((t) => lower.includes(t));
}

/**
 * A short single-line excerpt around the first term found in the message text.
 * Returns null when the text has no match. Cuts are nudged to word edges.
 */
export function makeSnippet(text: string, terms: string[], before = 42, after = 96): string | null {
  if (terms.length === 0) return null;
  const flat = flattenText(text);
  if (!flat) return null;
  const lower = flat.toLowerCase();
  let first = -1;
  for (const t of terms) {
    const i = lower.indexOf(t);
    if (i !== -1 && (first === -1 || i < first)) first = i;
  }
  if (first === -1) return null;

  let start = Math.max(0, first - before);
  let end = Math.min(flat.length, first + after);

  if (start > 0) {
    const space = flat.indexOf(' ', start);
    if (space !== -1 && space < first && space - start < 14) start = space + 1;
  }
  if (end < flat.length) {
    const space = flat.lastIndexOf(' ', end);
    if (space > first + 10) end = space;
  }

  let out = flat.slice(start, end).trim();
  if (start > 0) out = '… ' + out;
  if (end < flat.length) out = out + ' …';
  return out;
}

/** Splits text into plain and matched parts so the caller can wrap the hits. */
export function splitByTerms(text: string, terms: string[]): Array<{ text: string; hit: boolean }> {
  if (terms.length === 0 || !text) return [{ text, hit: false }];
  const escaped = [...terms]
    .sort((a, b) => b.length - a.length)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts: Array<{ text: string; hit: boolean }> = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    const i = m.index ?? 0;
    if (i > last) parts.push({ text: text.slice(last, i), hit: false });
    if (m[0]) parts.push({ text: m[0], hit: true });
    last = i + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), hit: false });
  return parts;
}
