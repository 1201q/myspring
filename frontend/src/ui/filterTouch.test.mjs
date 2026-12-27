import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import postcss from "postcss";

test("지역 선택 호버는 정밀 포인터에 한정하고 터치 피드백을 제공한다", async () => {
  const css = postcss.parse(await readFile(new URL("./FilterCapsule.module.css", import.meta.url)));
  const active = new Set();
  css.walkRules((rule) => {
    for (const selector of rule.selectors) {
      if (selector.includes(":hover")) {
        assert.equal(rule.parent.name, "media", selector);
        assert.match(rule.parent.params, /\(hover: hover\) and \(pointer: fine\)/);
      }
      if (selector.includes(":active")) active.add(selector.split(":active")[0]);
    }
  });
  for (const selector of [".sb-seg", ".dn-region-sido button", ".dn-region-back", ".dn-region-cells button"])
    assert.ok(active.has(selector), selector);
});
