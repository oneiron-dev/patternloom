import { numbers, numeric, toPattern } from "../compile/coerce";
import { mapValues } from "../pattern/core";
import type { ControlMap, ControlPattern, Patternable, Source } from "../types";
import { align, asSound } from "./merge";
import { midi, pitchInput } from "./note";

export { scale } from "./scale";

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
