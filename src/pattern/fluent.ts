import type { ControlPattern, PatFn, Pattern, Patternable, PatternOf, Source } from "../types.js";
import * as time from "../combinators/time.js";
import * as rhythm from "../combinators/structure.js";
import * as condition from "../combinators/conditional.js";
import * as mix from "../combinators/layering.js";
import * as random from "../combinators/random.js";
import * as value from "../combinators/value.js";
import * as control from "../control/builders.js";

type Param = Patternable<number>;

/** Shared prototype for callable patterns. Free functions own all behavior. */
export class Fluent<T> {
  declare readonly query: Pattern<T>;
  declare readonly nature: "discrete" | "continuous";
  fast(n: Param): PatternOf<T> {
    return time.fast(n, this);
  }
  slow(n: Param): PatternOf<T> {
    return time.slow(n, this);
  }
  density(n: Param): PatternOf<T> {
    return time.density(n, this);
  }
  sparsity(n: Param): PatternOf<T> {
    return time.sparsity(n, this);
  }
  iter(n: Param): PatternOf<T> {
    return time.iter(n, this);
  }
  iterBack(n: Param): PatternOf<T> {
    return time.iterBack(n, this);
  }
  ply(n: Param): PatternOf<T> {
    return time.ply(n, this);
  }
  segment(n: Param): PatternOf<T> {
    return time.segment(n, this);
  }
  rev(): PatternOf<T> {
    return time.rev(this);
  }
  palindrome(): PatternOf<T> {
    return time.palindrome(this);
  }
  struct(binary: Patternable<boolean>): PatternOf<T> {
    return rhythm.struct(binary, this);
  }
  mask(binary: Patternable<boolean>): PatternOf<T> {
    return rhythm.mask(binary, this);
  }
  euclid(k: Param, n: Param): PatternOf<T> {
    return rhythm.euclid(k, n, this);
  }
  euclidRot(k: Param, n: Param, rotation: Param): PatternOf<T> {
    return rhythm.euclidRot(k, n, rotation, this);
  }
  euclidLegato(k: Param, n: Param, rotation?: Param): PatternOf<T> {
    return rhythm.euclidLegato(k, n, rotation, this);
  }
  every(n: Param, fn: PatFn<T>): PatternOf<T> {
    return condition.every(n, fn, this);
  }
  firstOf(n: number, fn: PatFn<T>): PatternOf<T> {
    return condition.firstOf(n, fn, this);
  }
  lastOf(n: number, fn: PatFn<T>): PatternOf<T> {
    return condition.lastOf(n, fn, this);
  }
  chunk(n: number, fn: PatFn<T>): PatternOf<T> {
    return condition.chunk(n, fn, this);
  }
  chunkBack(n: number, fn: PatFn<T>): PatternOf<T> {
    return condition.chunkBack(n, fn, this);
  }
  when(binary: Patternable<boolean>, fn: PatFn<T>): PatternOf<T> {
    return condition.when(binary, fn, this);
  }
  stack(...others: Source<T>[]): PatternOf<T> {
    return mix.stack(this, ...others);
  }
  layer(...fns: PatFn<T>[]): PatternOf<T> {
    return mix.layer(this, ...fns);
  }
  superimpose(...fns: PatFn<T>[]): PatternOf<T> {
    return mix.superimpose(this, ...fns);
  }
  jux(fn: PatFn<T>): PatternOf<T> {
    return mix.jux(fn, this);
  }
  off(time: Param, fn: PatFn<T>): PatternOf<T> {
    return mix.off(time, fn, this);
  }
  juxBy(width: Param, fn: PatFn<T>): PatternOf<T> {
    return mix.juxBy(width, fn, this);
  }
  echo(times: number, delay: Param, feedback: Param): PatternOf<T> {
    return mix.echo(times, delay, feedback, this);
  }
  echoWith(times: number, delay: Param, fn: (p: PatternOf<T>, i: number) => PatternOf<T>): PatternOf<T> {
    return mix.echoWith(times, delay, fn, this);
  }
  degrade(): PatternOf<T> {
    return random.degrade(this);
  }
  undegrade(): PatternOf<T> {
    return random.undegrade(this);
  }
  degradeBy(amount: Param): PatternOf<T> {
    return random.degradeBy(amount, this);
  }
  undegradeBy(amount: Param): PatternOf<T> {
    return random.undegradeBy(amount, this);
  }
  sometimesBy(chance: Param, fn: PatFn<T>): PatternOf<T> {
    return random.sometimesBy(chance, fn, this);
  }
  someCyclesBy(chance: Param, fn: PatFn<T>): PatternOf<T> {
    return random.someCyclesBy(chance, fn, this);
  }
  sometimes(fn: PatFn<T>): PatternOf<T> {
    return random.sometimes(fn, this);
  }
  someCycles(fn: PatFn<T>): PatternOf<T> {
    return random.someCycles(fn, this);
  }
  often(fn: PatFn<T>): PatternOf<T> {
    return random.often(fn, this);
  }
  rarely(fn: PatFn<T>): PatternOf<T> {
    return random.rarely(fn, this);
  }
  almostAlways(fn: PatFn<T>): PatternOf<T> {
    return random.almostAlways(fn, this);
  }
  almostNever(fn: PatFn<T>): PatternOf<T> {
    return random.almostNever(fn, this);
  }
  always(fn: PatFn<T>): PatternOf<T> {
    return random.always(fn, this);
  }
  never(fn: PatFn<T>): PatternOf<T> {
    return random.never(fn, this);
  }
  add(x: Param): PatternOf<T> {
    return value.add(x, this);
  }
  sub(x: Param): PatternOf<T> {
    return value.sub(x, this);
  }
  mul(x: Param): PatternOf<T> {
    return value.mul(x, this);
  }
  div(x: Param): PatternOf<T> {
    return value.div(x, this);
  }
  range(min: Param, max: Param): PatternOf<number> {
    return value.range(min, max, this);
  }
  range2(min: Param, max: Param): PatternOf<number> {
    return value.range2(min, max, this);
  }
  rangex(min: Param, max: Param): PatternOf<number> {
    return value.rangex(min, max, this);
  }
  note(): ControlPattern {
    return control.note(this);
  }
  n(): ControlPattern {
    return control.n(this);
  }
  gain(x: Param): ControlPattern {
    return control.gain(x, this);
  }
  pan(x: Param): ControlPattern {
    return control.pan(x, this);
  }
  speed(x: Param): ControlPattern {
    return control.speed(x, this);
  }
  room(x: Param): ControlPattern {
    return control.room(x, this);
  }
  scale(name: Patternable<string>): ControlPattern {
    return control.scale(name, this);
  }
  sound(x?: Patternable<string>): ControlPattern {
    return x === undefined ? control.sound(this) : control.sound(x, this);
  }
  s(x?: Patternable<string>): ControlPattern {
    return this.sound(x);
  }
}
