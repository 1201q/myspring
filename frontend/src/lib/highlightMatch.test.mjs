import assert from "node:assert/strict";
import test from "node:test";
import { splitHighlightSegments } from "./highlightMatch.ts";

test("highlights case-insensitive substring matches", () => {
  assert.deepEqual(splitHighlightSegments("Starbucks 강남점", "starbucks"), [
    { text: "Starbucks", match: true },
    { text: " 강남점", match: false },
  ]);
});

test("highlights whitespace-agnostic business name matches", () => {
  assert.deepEqual(splitHighlightSegments("스타벅스 강남역점", "스타벅스강남"), [
    { text: "스타벅스 강남", match: true },
    { text: "역점", match: false },
  ]);
});

test("highlights multi-token place and subLabel matches", () => {
  assert.deepEqual(splitHighlightSegments("경기도 수원시 장안구", "수원 장안 정자1"), [
    { text: "경기도 ", match: false },
    { text: "수원", match: true },
    { text: "시 ", match: false },
    { text: "장안", match: true },
    { text: "구", match: false },
  ]);
});

test("highlights Korean choseong queries", () => {
  assert.deepEqual(splitHighlightSegments("청운효자동", "ㅊㅇㅎㅈ"), [
    { text: "청운효자", match: true },
    { text: "동", match: false },
  ]);

  assert.deepEqual(splitHighlightSegments("해운대구", "부산 ㅎㅇㄷ"), [
    { text: "해운대", match: true },
    { text: "구", match: false },
  ]);
});

test("returns single unmatched segment when query does not match or is empty", () => {
  assert.deepEqual(splitHighlightSegments("강남구", ""), [{ text: "강남구", match: false }]);
  assert.deepEqual(splitHighlightSegments("강남구", "부산"), [{ text: "강남구", match: false }]);
});
