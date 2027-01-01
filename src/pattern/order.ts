import type { Hap, TimeSpan } from "../span";

// Structural order survives clipping even when a shorter fragment sorts first.
// Keep metadata off public haps. A fresh span prevents aliasing if two layers
// reuse the same pattern or share a gate's whole.
const layers = new WeakMap<TimeSpan, string>();

export function layerPath(h: Hap<unknown>): string {
  return h.whole ? (layers.get(h.whole) ?? "") : "";
}

function tag<T>(h: Hap<T>, path: string): Hap<T> {
  if (!h.whole || !path) return h;
  const whole = { ...h.whole };
  layers.set(whole, path);
  return { ...h, whole };
}

export function withLayer<T>(h: Hap<T>, index: number): Hap<T> {
  return tag(h, `${index}.${layerPath(h)}`);
}

export function inheritOrder<T>(source: Hap<unknown>, mapped: Hap<T>): Hap<T> {
  return tag(mapped, layerPath(source));
}
