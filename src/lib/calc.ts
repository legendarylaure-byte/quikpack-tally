// Safe arithmetic for the unit-price calculator: no eval, no new deps.
export function evaluateExpression(input: string): number | null {
  const source = input
    .replace(/\s+/g, "")
    .replace(/×/g, "*")
    .replace(/[÷]/g, "/")
    .replace(/[−–—]/g, "-");
  if (!source || !/^[\d.+\-*/()]+$/.test(source)) {
    return null;
  }

  let index = 0;
  const peek = () => source[index];

  function number(): number | null {
    const start = index;
    let dot = false;
    while (index < source.length && /[\d.]/.test(source[index])) {
      if (source[index] === "." && dot) {
        return null;
      }
      dot = dot || source[index] === ".";
      index += 1;
    }
    if (start === index) {
      return null;
    }
    const value = Number(source.slice(start, index));
    return Number.isFinite(value) ? value : null;
  }

  function factor(): number | null {
    if (peek() === "+") {
      index += 1;
      return factor();
    }
    if (peek() === "-") {
      index += 1;
      const value = factor();
      return value === null ? null : -value;
    }
    if (peek() === "(") {
      index += 1;
      const value = expr();
      if (value === null || peek() !== ")") {
        return null;
      }
      index += 1;
      return value;
    }
    return number();
  }

  function term(): number | null {
    let value = factor();
    if (value === null) {
      return null;
    }
    while (peek() === "*" || peek() === "/") {
      const op = source[index];
      index += 1;
      const rhs = factor();
      if (rhs === null || (op === "/" && rhs === 0)) {
        return null;
      }
      value = op === "*" ? value * rhs : value / rhs;
    }
    return value;
  }

  function expr(): number | null {
    let value = term();
    if (value === null) {
      return null;
    }
    while (peek() === "+" || peek() === "-") {
      const op = source[index];
      index += 1;
      const rhs = term();
      if (rhs === null) {
        return null;
      }
      value = op === "+" ? value + rhs : value - rhs;
    }
    return value;
  }

  const result = expr();
  return result !== null && index === source.length && Number.isFinite(result)
    ? result
    : null;
}

export function calcResultText(value: number): string {
  return String(Number(value.toFixed(2)));
}
