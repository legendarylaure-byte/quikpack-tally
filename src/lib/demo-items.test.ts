import assert from "node:assert/strict";
import test from "node:test";
import items from "../../scripts/demo-items.json";

test("demo item names do not contain merged catalogue rows", () => {
  const tooLong = items.filter((item) => item.name.length > 100);
  assert.deepEqual(tooLong, []);
});
