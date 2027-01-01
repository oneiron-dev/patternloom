import { pitchInput } from "../src/control/note.js";
import { type AstSequence, type AstTerm, parseAst } from "../src/index.js";
import type { Song, Track } from "./model.js";

// Read musical material from primary nodes only. Rebuilding the rhythm from these
// cells avoids ever stacking another layer of postfixes on a previous variation.
function material(term: AstTerm, drums: boolean): string[] {
  if (term.kind !== "OpChain") return [];
  for (const op of term.postfixes) {
    if (op.kind === "Replicate" && op.count === 0) return [];
    if (op.kind === "Degrade" && op.probability.n === op.probability.d) return [];
    if (op.kind === "Euclid" && op.pulses.kind === "IntEuArg" && !op.pulses.value) return [];
  }
  const p = term.primary;
  if (p.kind === "Rest") return [];
  if (p.kind === "Atom") return [p.token.raw];
  const inner = cells(p.sequence, drums);
  if (!drums && p.kind === "Alternation" && inner.length > 1 && inner.length <= 4) {
    return [`<${inner.join(" ")}>`];
  }
  return inner;
}

function cells(sequence: AstSequence, drums: boolean): string[] {
  return sequence.alternatives.flatMap(({ layers }) => {
    const parts = layers.map(({ groups }) =>
      groups.flatMap(({ terms }) => terms.flatMap((term) => material(term, drums))),
    );
    // A change of accent should move a sustained chord as a unit.
    if (
      !drums &&
      parts.length > 1 &&
      parts.length <= 4 &&
      parts.every((part) => part.length === 1 && !part[0].includes("["))
    ) {
      return [`[${parts.flat().join(",")}]`];
    }
    return parts.flat();
  });
}

// Each letter is the next distinct pitch, chord or alternating phrase in the lane.
const rhythms = [
  ["a@3 ~", "~ a@3", "a ~", "a@2 ~ a"],
  ["a@2 [~ b] ~", "a ~ b [~ a]", "a [~ b] ~ b", "a@3 b"],
  ["a [~ b] c ~", "a ~ [b c] b", "[a b] ~ c [~ b]", "a@2 b [~ c]"],
  ["a [~ b] c [d b]", "[a b] c ~ d", "a ~ [b c] [~ d]", "a [b c] ~ d"],
  ["a [b c] d [~ e]", "[a b] ~ c [d e]", "a [~ b] [c d] e", "[a ~] b [c d] [~ e]"],
  ["a [b c] d [e f]", "[a b] c [d e] f", "a [b c] [~ d] [e f]", "[a b] [~ c] d [e f]"],
];

function phrases(track: Track, notes: string[]) {
  if (track.voice === "Drums") {
    const hats: string[] = notes.filter((n) => n === "hh" || n === "oh");
    const body = notes.filter((n) => !hats.includes(n));
    const kick = body.includes("bd") ? "bd" : body[0];
    const backbeat = body.filter((n) => n !== kick);
    const back = backbeat.length > 1 ? `<${backbeat.join(" ")}>` : (backbeat[0] ?? kick);
    const hat = hats.length === 2 ? "<hh oh>" : hats[0];
    const pulse = ["a [~ a] b ~", "a ~ b [~ a]", "a [~ b] a b", "a ~ [b a] ~"];
    const shimmer = ["[~ h]*4", "h(5,8,1)", "h*4", "h(3,8,2)"];
    return pulse.map((p, i) =>
      [
        kick && p.replace(/[ab]/g, (slot) => (slot === "a" ? kick : back)),
        hat && shimmer[i].replaceAll("h", hat),
      ]
        .filter(Boolean)
        .join(", "),
    );
  }
  const grooves =
    notes.length === 1 && track.voice !== "Pad"
      ? ["a(3,8)", "a ~ [~ a] ~", "a@2 ~ a", "a(3,8,2)"]
      : rhythms[notes.length - 1];
  return grooves.map((groove) => groove.replace(/[a-f]/g, (letter) => notes["abcdef".indexOf(letter)]));
}

function reshape(track: Track, random: () => number): string {
  const drums = track.voice === "Drums";
  const parsed = parseAst(drums ? track.pattern : pitchInput(track.pattern));
  if (!parsed.ok) return track.pattern;
  const notes = [...new Set(cells(parsed.value.sequence, drums))].slice(0, 6);
  if (!notes.length) return track.pattern;
  const options = phrases(track, notes).filter((p) => p !== track.pattern && p.length <= 64);
  return options[Math.floor(random() * options.length)] ?? track.pattern;
}

export function variation(song: Song, random: () => number = Math.random): Song {
  const tracks = song.tracks.map((track) => ({ ...track, pattern: reshape(track, random) }));
  return { ...song, tracks, fx: { ...song.fx } };
}
