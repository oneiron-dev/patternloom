import { hasOnset, MiniParseError, note, queryArc, s } from "../src/index.js";
import type { Track } from "./model.js";

export interface Step {
  /** Absolute onset and full duration, both in cycles. */
  begin: number;
  length: number;
  hz: number;
  drum?: string;
}

const kit = ["bd", "sd", "hh", "oh", "cp", "rim"];
const drumHelp = `Use drum codes ${kit.join(", ")}.`;

function events(track: Track, cycle: number) {
  try {
    const pattern = track.voice === "Drums" ? s(track.pattern) : note(track.pattern);
    return queryArc(pattern, cycle, cycle + 1);
  } catch (error) {
    if (!(error instanceof MiniParseError)) throw error;
    const issue = error.issues[0];
    if (issue.code === "E_STRING_COERCION") throw new Error(drumHelp);
    if (!issue.expected.length) throw error;
    const { line, column } = issue.position;
    throw new Error(`Line ${line}, column ${column}. ${issue.message}`);
  }
}

/** Convert to floating point only where the cycle clock hands off to Web Audio. */
export function score(track: Track, cycle: number): Step[] {
  const steps: Step[] = [];
  for (const h of events(track, cycle)) {
    if (!h.whole || !hasOnset(h)) continue;
    if (steps.length >= 64) throw new Error("Limit each track to 64 hits per cycle.");
    const begin = h.whole.begin.toNumber();
    const length = h.whole.end.sub(h.whole.begin).toNumber();
    if (!(length > 0 && length <= 4)) throw new Error("Use note lengths up to 4 cycles.");
    if (track.voice === "Drums") {
      const drum = h.value.s;
      if (typeof drum !== "string" || !kit.includes(drum) || "n" in h.value) throw new Error(drumHelp);
      steps.push({ begin, length, hz: 0, drum });
    } else {
      const midi = h.value.note;
      if (typeof midi !== "number" || !(midi >= 0 && midi <= 127)) {
        throw new Error("Use a note name like e4 or a MIDI pitch from 0 to 127.");
      }
      steps.push({ begin, length, hz: 440 * 2 ** ((midi - 69) / 12) });
    }
  }
  return steps;
}
