import type { Fraction } from "./fraction.js";
import type { TimeSpan } from "./span.js";

type KeyPart = string | number | bigint | Fraction | TimeSpan;

function encodePart(part: KeyPart): string {
  if (typeof part === "object" && "begin" in part) return `${part.begin}|${part.end}`;
  return String(part);
}

const mask64 = (1n << 64n) - 1n;

function fnv1a64(key: string): bigint {
  let h = 0xcbf29ce484222325n;
  for (let i = 0; i < key.length; i++) {
    h = ((h ^ BigInt(key.charCodeAt(i))) * 0x100000001b3n) & mask64;
  }
  return h;
}

function splitmix64(x: bigint): bigint {
  let z = (x + 0x9e3779b97f4a7c15n) & mask64;
  z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & mask64;
  z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & mask64;
  return z ^ (z >> 31n);
}

/** A stateless [0,1) draw. Event keys use the whole span across all query slices. */
export function rand01(...parts: KeyPart[]): number {
  const key = `minicycle-v1|${parts.map(encodePart).join("|")}`;
  return Number(splitmix64(fnv1a64(key)) >> 11n) / 2 ** 53;
}
