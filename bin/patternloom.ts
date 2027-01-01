#!/usr/bin/env node
import { type EventOptions, renderEvents } from "../src/events.js";
import { decimal } from "../src/fraction.js";
import { Frac, MiniParseError, parseResult } from "../src/index.js";

const help = `patternloom lint [--strict] [notation]
patternloom events [--strict] [--begin N] [--end N] [--bpm N] [--beats-per-cycle N] [notation]

Quote the entire pattern or omit it to read stdin. Use -- before a pattern
starting with two dashes. A single dash is a rest. Strict mode rejects empty groups.

Events include onsets from begin (inclusive) to end (exclusive) in cycles.
Use decimals or exact fractions like 1/3 for the cycle boundaries.
Defaults are one cycle from 0, 120 BPM and four beats per cycle.
Output is JSON. Exit 0 for success, 1 for pattern errors, 2 for usage errors.

  patternloom lint 'a@0'
  patternloom events --bpm 96 'bd [hh hh] sd'
  echo '-2 0 <3 5>' | patternloom events --end 4`;

const flags = new Map<string, keyof EventOptions>([
  ["--begin", "begin"],
  ["--end", "end"],
  ["--bpm", "bpm"],
  ["--beats-per-cycle", "beatsPerCycle"],
]);

async function readInput() {
  if (process.stdin.isTTY) throw new Error("Supply a quoted pattern or pipe notation to stdin.");
  let input = "";
  for await (const chunk of process.stdin.setEncoding("utf8")) {
    input += chunk;
    // Let the parser issue its own size diagnostic without buffering unbounded input.
    if (input.length > 1_048_576) break;
  }
  return input;
}

async function main([command, ...args]: string[]) {
  let strict = false;
  let notation: string | undefined;
  let literal = false;
  const options: EventOptions = {};
  if (command === "--help" || command === "-h") return console.log(help);
  if (command !== "events" && command !== "lint")
    throw new Error("Expected lint or events. Try --help.");
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!literal && (arg === "--help" || arg === "-h")) return console.log(help);
    if (!literal && arg === "--") {
      literal = true;
    } else if (!literal && arg === "--strict") {
      strict = true;
    } else if (!literal && arg.startsWith("--")) {
      const key = flags.get(arg);
      if (command !== "events" || !key) throw new Error(`Unknown option for ${command}: ${arg}`);
      if (key in options) throw new Error(`Duplicate option: ${arg}`);
      const raw = args[++i];
      if (!raw || raw.length > 512) throw new Error(`${arg} expects a number.`);
      if ((key === "begin" || key === "end") && /^-?\d+\/\d+$/.test(raw)) {
        const [n, d] = raw.split("/");
        options[key] = Frac(BigInt(n), BigInt(d));
      } else if (!/^-?(?:\d+|\d*\.\d+)$/.test(raw) || !Number.isFinite(Number(raw))) {
        throw new Error(`${arg} expects a decimal number.`);
      } else if (key === "begin" || key === "end") options[key] = decimal(raw);
      else options[key] = Number(raw);
    } else {
      if (notation !== undefined) throw new Error("Quote the entire pattern as a single argument.");
      notation = arg;
    }
  }

  const result = parseResult(notation ?? (await readInput()), { strict });
  if (!result.ok) throw new MiniParseError(result.issues);
  const events = command === "events" ? renderEvents(result.value, options) : undefined;
  console.log(JSON.stringify({ ok: true, issues: result.warnings, events }));
}

main(process.argv.slice(2)).catch((error: unknown) => {
  if (error instanceof MiniParseError) {
    process.exitCode = 1;
    console.log(JSON.stringify({ ok: false, issues: error.issues }));
  } else {
    process.exitCode = 2;
    console.error(
      JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }),
    );
  }
});
