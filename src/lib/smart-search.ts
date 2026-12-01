function textValue(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  if (typeof value === "object") {
    return JSON.stringify(value);
  }
  return String(value);
}

function normalize(value: unknown): string {
  return textValue(value)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function compact(value: unknown): string {
  return normalize(value).replace(/[^a-z0-9]/g, "");
}

function queryTerms(query: string): string[] {
  return normalize(query).split(/\s+/).filter(Boolean);
}

function includesTerm(text: string, term: string): boolean {
  return text.includes(term) || compact(text).includes(compact(term));
}

export function matchesSmartSearch(value: unknown, query: string): boolean {
  const terms = queryTerms(query);
  if (terms.length === 0) {
    return true;
  }
  const text = normalize(value);
  return terms.every((term) => includesTerm(text, term));
}

export function filterSmartSearch<T>(
  rows: T[],
  query: string,
  toSearchValue: (row: T) => unknown = (row) => row,
): T[] {
  if (queryTerms(query).length === 0) {
    return rows;
  }
  return rows.filter((row) => matchesSmartSearch(toSearchValue(row), query));
}

export interface HighlightSegment {
  text: string;
  match: boolean;
}

interface Range {
  start: number;
  end: number;
}

function mergeRanges(ranges: Range[]): Range[] {
  if (ranges.length === 0) {
    return [];
  }
  const sorted = ranges.slice().sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: Range[] = [{ ...sorted[0] }];
  for (const range of sorted.slice(1)) {
    const last = merged[merged.length - 1];
    if (range.start <= last.end) {
      last.end = Math.max(last.end, range.end);
    } else {
      merged.push({ ...range });
    }
  }
  return merged;
}

function addLiteralRanges(text: string, needle: string, ranges: Range[]): void {
  if (!needle) {
    return;
  }
  let from = 0;
  while (from < text.length) {
    const index = text.indexOf(needle, from);
    if (index < 0) {
      break;
    }
    ranges.push({ start: index, end: index + needle.length });
    from = index + needle.length;
  }
}

export function highlightSegments(value: unknown, query: string): HighlightSegment[] {
  const text = String(value ?? "");
  const lowerText = normalize(text);
  const normalizedQuery = normalize(query);
  const terms = queryTerms(query);
  if (terms.length === 0 || !normalizedQuery) {
    return text ? [{ text, match: false }] : [];
  }

  const ranges: Range[] = [];
  for (const term of terms) {
    const before = ranges.length;
    addLiteralRanges(lowerText, term, ranges);
    if (ranges.length === before && compact(term).length >= 2 && compact(lowerText).includes(compact(term))) {
      ranges.push({ start: 0, end: text.length });
    }
  }
  if (ranges.length === 0) {
    return [{ text, match: false }];
  }

  const segments: HighlightSegment[] = [];
  let cursor = 0;
  for (const range of mergeRanges(ranges)) {
    if (range.start > cursor) {
      segments.push({ text: text.slice(cursor, range.start), match: false });
    }
    segments.push({ text: text.slice(range.start, range.end), match: true });
    cursor = range.end;
  }
  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor), match: false });
  }
  return segments;
}
