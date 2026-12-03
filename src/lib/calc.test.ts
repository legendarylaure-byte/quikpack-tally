import assert from "node:assert/strict";
import test from "node:test";
import { calcResultText, evaluateExpression } from "./calc";

test("calculator respects precedence and decimals", () => {
  assert.equal(evaluateExpression("2+3*4"), 14);
  assert.equal(evaluateExpression("(2+3)*4"), 20);
  assert.equal(evaluateExpression("120/10"), 12);
  assert.equal(evaluateExpression("1.5×2"), 3);
  assert.equal(evaluateExpression("100÷4−5"), 20);
});

test("calculator rejects bad input instead of guessing", () => {
  assert.equal(evaluateExpression(""), null);
  assert.equal(evaluateExpression("1/0"), null);
  assert.equal(evaluateExpression("2+"), null);
  assert.equal(evaluateExpression("abc"), null);
  assert.equal(evaluateExpression("1..2"), null);
});

test("calculator result is rounded for money inputs", () => {
  assert.equal(calcResultText(10 / 3), "3.33");
  assert.equal(calcResultText(12), "12");
});
