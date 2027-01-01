import { numeric, toPattern } from "../compile/coerce.js";
import { fail } from "../parser/errors.js";
import { mapValues } from "../pattern/core.js";
import type { ControlPattern, Patternable, Source } from "../types.js";
import { align } from "./merge.js";
import { midi } from "./note.js";

const intervals: Record<string, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
};

function resolve(name: string, value: unknown): number {
  const match = typeof name === "string" && /^([^:]+):([a-zA-Z]+)$/.exec(name);
  const steps = match && intervals[match[2].toLowerCase()];
  if (!match || !Array.isArray(steps)) {
    fail("E_UNKNOWN_SCALE", `Unknown scale '${name}'. Use root:major, root:minor or root:chromatic.`);
  }
  const root = midi(match[1], "E_UNKNOWN_SCALE");
  // Floor also quantizes continuously modulated degrees to the scale.
  const degree = Math.floor(numeric(value));
  const octaves = Math.floor(degree / steps.length);
  const note = root + 12 * octaves + steps[degree - octaves * steps.length];
  if (!Number.isSafeInteger(note)) fail("E_UNSAFE_NUMBER", "Scale degree is too large.");
  return note;
}

function scaleNames(input: Patternable<string>): Source<string> {
  if (typeof input !== "string") return input;
  // Only scale arguments admit root:type. Protect each such atom while the
  // ordinary grammar handles subdivisions, alternatives, rests and postfixes.
  const names: string[] = [];
  if (/:\d/.test(input)) fail("E_UNKNOWN_SCALE", "Expected a scale name, not a sample index.");
  const source = input.replace(
    /\b[a-z][a-z0-9#]*(?:-\d+)?:[a-z][a-z0-9#]*/gi,
    (name) => `scale:${names.push(name) - 1}`,
  );
  return mapValues(toPattern<unknown>(source), (value) => {
    if (typeof value === "object" && value && "index" in value && typeof value.index === "number") {
      return names[value.index];
    }
    fail("E_UNKNOWN_SCALE", "Expected a root and scale name such as C:major.");
  });
}

export function scale(name: Patternable<string>, receiver: Source<unknown>): ControlPattern {
  return align(receiver, scaleNames(name), ({ n, ...controls }, label) => ({
    ...controls,
    note: resolve(label, n),
  }));
}
