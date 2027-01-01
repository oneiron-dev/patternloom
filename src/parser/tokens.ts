export interface Token {
  kind: "word" | "number" | "symbol" | "invalid" | "eof";
  raw: string;
  start: number;
  end: number;
}
