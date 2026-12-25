export type HighlightSegment = {
  text: string;
  match: boolean;
};

const CHOSEONG = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
const JAMO_RE = /[ㄱ-ㅎ]/;
const SYLLABLE_RE = /[가-힣]/;

function charToChoseong(ch: string): string {
  const code = ch.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) {
    return CHOSEONG[Math.floor((code - 0xac00) / 588)]!;
  }
  return ch.toLowerCase();
}

function isChoseongToken(token: string): boolean {
  return JAMO_RE.test(token) && !SYLLABLE_RE.test(token);
}

/**
 * Splits `text` into matched/unmatched segments for `query`.
 * Supports case-insensitive substring, multi-token, whitespace-agnostic, and Korean choseong queries.
 */
export function splitHighlightSegments(text: string, query: string): HighlightSegment[] {
  const trimmed = query.trim().toLowerCase();
  if (!text || !trimmed) return text ? [{ text, match: false }] : [];

  // Build whitespace-stripped index map: compactChars[k] came from text[origIdx[k]].
  const compactChars: string[] = [];
  const compactChoseong: string[] = [];
  const origIdx: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (/\s/.test(ch)) continue;
    compactChars.push(ch.toLowerCase());
    compactChoseong.push(charToChoseong(ch));
    origIdx.push(i);
  }
  const compactText = compactChars.join("");
  const compactCho = compactChoseong.join("");

  const ranges: [number, number][] = [];
  const addCompactMatches = (haystack: string, needle: string) => {
    if (!needle) return;
    let from = 0;
    while (from <= haystack.length - needle.length) {
      const idx = haystack.indexOf(needle, from);
      if (idx < 0) break;
      const start = origIdx[idx]!;
      const end = origIdx[idx + needle.length - 1]! + 1;
      ranges.push([start, end]);
      from = idx + needle.length;
    }
  };

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  const fullCompact = tokens.join("");

  // Prefer matching the full compact query first (handles e.g. "스타벅스강남" -> "스타벅스 강남점").
  if (isChoseongToken(fullCompact)) {
    addCompactMatches(compactCho, fullCompact);
  } else {
    addCompactMatches(compactText, fullCompact);
  }

  // Also match individual tokens (handles multi-token queries like "수원 장안 정자1" or "부산 ㅎㅇㄷ").
  if (tokens.length > 1) {
    for (const token of tokens) {
      if (isChoseongToken(token)) {
        addCompactMatches(compactCho, token);
      } else {
        addCompactMatches(compactText, token);
      }
    }
  }

  if (ranges.length === 0) return [{ text, match: false }];

  // Sort and merge overlapping/adjacent ranges.
  ranges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged: [number, number][] = [ranges[0]!];
  for (let i = 1; i < ranges.length; i++) {
    const [start, end] = ranges[i]!;
    const last = merged[merged.length - 1]!;
    if (start <= last[1]) {
      if (end > last[1]) last[1] = end;
    } else {
      merged.push([start, end]);
    }
  }

  const segments: HighlightSegment[] = [];
  let cursor = 0;
  for (const [start, end] of merged) {
    if (start > cursor) segments.push({ text: text.slice(cursor, start), match: false });
    segments.push({ text: text.slice(start, end), match: true });
    cursor = end;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), match: false });
  return segments;
}
