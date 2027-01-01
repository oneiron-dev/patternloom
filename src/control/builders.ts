import { numbers, numeric, toPattern } from "../compile/coerce.js";
import { mapValues } from "../pattern/core.js";
import type { ControlMap, ControlPattern, Patternable, Source } from "../types.js";
import { align, asSound } from "./merge.js";
import { midi, pitchInput } from "./note.js";

export { scale } from "./scale.js";

function tag<T>(
  input: Source<T>,
  label: (value: T) => ControlMap,
  receiver?: Source<unknown>,
): ControlPattern {
  if (!receiver) return mapValues(input, label);
  return align(receiver, input, (left, value) => ({ ...left, ...label(value) }));
}

type AtomInput = string | number | Source<unknown>;

export function note(input: AtomInput, receiver?: Source<unknown>): ControlPattern {
  const source = typeof input === "string" ? pitchInput(input) : input;
  return tag(toPattern<unknown>(source), (value) => ({ note: midi(value) }), receiver);
}

export function n(input: AtomInput, receiver?: Source<unknown>): ControlPattern {
  return tag(toPattern<unknown>(input), (value) => ({ n: numeric(value) }), receiver);
}

export function sound(input: string | Source<unknown>, receiver?: Source<unknown>): ControlPattern {
  return tag(toPattern<unknown>(input), asSound, receiver);
}

export const s = sound;

function numericControl(key: string) {
  return (input: Patternable<number>, receiver?: Source<unknown>): ControlPattern =>
    tag(numbers(input), (value) => ({ [key]: value }), receiver);
}

export const gain = numericControl("gain");
export const pan = numericControl("pan");
export const speed = numericControl("speed");
export const room = numericControl("room");
