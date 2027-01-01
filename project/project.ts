import { pitchInput } from "../src/control/note.js";
import { type AstSequence, parseAst } from "../src/index.js";
import { type Song, type Track, voices } from "./model.js";
import { score } from "./score.js";

function object(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`Expected a ${field} object.`);
  }
  return value as Record<string, unknown>;
}

function number(value: unknown, field: string, min = 0, max = 1) {
  if (typeof value !== "number" || !(min <= value && value <= max)) {
    throw new Error(`${field} must be a number between ${min} and ${max}.`);
  }
  return value;
}

// Visit only sounding atoms, skipping numeric arguments such as *<2 3>.
// A first-cycle query alone can miss invalid notes in choices or alternations.
function* atoms(sequence: AstSequence): Generator<string> {
  const terms = sequence.alternatives
    .flatMap((stack) => stack.layers)
    .flatMap((layer) => layer.groups)
    .flatMap((group) => group.terms);
  for (const term of terms) {
    if (term.kind !== "OpChain") continue;
    const p = term.primary;
    if (p.kind === "Atom") yield p.token.raw;
    else if (p.kind !== "Rest") yield* atoms(p.sequence);
  }
}

/** Validate the initial score and the pitch/drum names of dormant branches. */
export function validatePattern(track: Track) {
  const first = score(track, 0);
  const text = track.voice === "Drums" ? track.pattern : pitchInput(track.pattern);
  const ast = parseAst(text);
  if (!ast.ok) throw new Error(ast.issues[0].message);
  for (const pattern of new Set(atoms(ast.value.sequence))) score({ ...track, pattern }, 0);
  return first;
}

function readTrack(input: unknown, index: number): Track {
  const field = `Track ${index + 1}`;
  const t = object(input, field);
  const voice = voices.find((v) => v === t.voice);
  if (!voice) throw new Error(`${field} has an unknown voice.`);
  if (typeof t.pattern !== "string" || t.pattern.length > 512) {
    throw new Error(`${field} needs a pattern of up to 512 characters.`);
  }
  if (typeof t.muted !== "boolean" || typeof t.solo !== "boolean") {
    throw new Error(`${field} muted and solo must be booleans.`);
  }
  const track = {
    voice,
    pattern: t.pattern,
    muted: t.muted,
    solo: t.solo,
    gain: number(t.gain, `${field} gain`),
    pan: number(t.pan, `${field} pan`),
  };
  try {
    validatePattern(track);
  } catch (error) {
    throw new Error(
      `${field} (${voice}). ${error instanceof Error ? error.message : "Invalid pattern."}`,
    );
  }
  return track;
}

function readSong(value: unknown): Song {
  const song = object(value, "song");
  if (typeof song.name !== "string" || !song.name.trim()) throw new Error("Give the song a name.");
  if (!Array.isArray(song.tracks) || song.tracks.length < 1 || song.tracks.length > 6) {
    throw new Error("A song needs 1 to 6 tracks.");
  }
  const fx = object(song.fx, "song.fx");
  return {
    name: song.name,
    bpm: number(song.bpm, "song.bpm", 40, 220),
    tracks: Array.from(song.tracks, readTrack),
    fx: {
      tone: number(fx.tone, "fx.tone"),
      drive: number(fx.drive, "fx.drive"),
      chorus: number(fx.chorus, "fx.chorus"),
      delay: number(fx.delay, "fx.delay"),
      reverb: number(fx.reverb, "fx.reverb"),
      volume: number(fx.volume, "fx.volume"),
    },
  };
}

/** Validate the v1 document, all note and drum names, and the first cycle of each track. */
export function parseProject(text: string): Song {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error("The project must be valid JSON.");
  }
  const project = object(value, "project");
  if (project.version !== 1) throw new Error("Expected Patternloom project version 1.");
  return readSong(project.song);
}

/** Write editable JSON with the same checks used when opening a project. */
export function stringifyProject(song: Song): string {
  return JSON.stringify({ version: 1, song: readSong(song) }, null, 2);
}
