import type { Token } from "./tokens.js";

const symbols = "[]<>{}(),|*/!@?_%:~.-";
const digit = /[0-9]/;

/** Leave gaps between tokens for whitespace-sensitive operators. All offsets
 * are UTF-16 code units, including the exclusive end of invalid tokens. */
export function scan(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const start = i;
    const ch = input.charAt(i++);
    let kind: Token["kind"];
    if (/[ \t\r\n]/.test(ch)) continue;

    if (/[a-zA-Z]/.test(ch)) {
      kind = "word";
      while (/[a-zA-Z0-9#]/.test(input.charAt(i))) i++;
    } else if (digit.test(ch) || ((ch === "-" || ch === ".") && digit.test(input.charAt(i)))) {
      kind = "number";
      while (digit.test(input.charAt(i))) i++;
      if (ch !== "." && input.charAt(i) === "." && digit.test(input.charAt(i + 1))) {
        i++;
        while (digit.test(input.charAt(i))) i++;
      }
    } else if (symbols.includes(ch)) {
      kind = "symbol";
    } else {
      kind = "invalid";
      if ((input.codePointAt(start) ?? 0) > 0xffff) i++;
    }
    tokens.push({ kind, raw: input.slice(start, i), start, end: i });
  }
  tokens.push({ kind: "eof", raw: "", start: i, end: i });
  return tokens;
}
