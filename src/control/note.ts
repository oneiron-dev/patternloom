import { fail } from "../parser/errors.js";

const semitones: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

// A negative octave is meaningful only in pitch context. Elsewhere '-' can
// introduce a separate step, so keep the shared word grammar unchanged.
export function pitchInput(input: string): string {
  return input.replace(/\b[a-gA-G][#b]?-\d+\b/g, (name) => String(midi(name)));
}

export function midi(
  value: unknown,
  error: "E_NUMERIC_COERCION" | "E_UNKNOWN_SCALE" = "E_NUMERIC_COERCION",
): number {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER) {
      fail("E_UNSAFE_NUMBER", "Pitch must be a finite, safely representable number.");
    }
    return value;
  }
  const match = typeof value === "string" && /^([a-gA-G])([#b]?)(-?\d+)?$/.exec(value);
  if (!match) fail(error, "Expected a note name such as C4, eb3 or F#.");
  const [, letter, accidental, octave = "3"] = match;
  const offset = accidental === "#" ? 1 : accidental === "b" ? -1 : 0;
  const pitch = (Number(octave) + 1) * 12 + semitones[letter.toLowerCase()] + offset;
  if (!Number.isSafeInteger(pitch)) fail("E_UNSAFE_NUMBER", "Note octave is too large.");
  return pitch;
}
