import { validatePattern } from "../../project/project";
import { Engine, renderWav } from "../../audio/index";
import {
  parseProject,
  presets,
  score,
  stringifyProject,
  type Song,
  type Track,
  variation,
  voices,
} from "../../project/index";
import { dials } from "./dials";
import { hourlight, hours } from "./hours";
import { icon, type Icon } from "./icons";
import { instrument } from "./instruments";
import { mixAtHour, moods, riverSounds } from "./mood";
import { punch } from "./roll";

function get<T extends HTMLElement = HTMLButtonElement>(id: string) {
  return document.getElementById(id) as T;
}
function find<T extends HTMLElement = HTMLButtonElement>(el: HTMLElement, selector: string) {
  const result = el.querySelector<T>(selector);
  if (!result) throw new Error(`Missing control ${selector}`);
  return result;
}
for (const el of document.querySelectorAll<HTMLElement>("[data-icon]")) {
  el.innerHTML = icon(el.dataset.icon as Icon);
}
const engine = new Engine();
const sheet = get<HTMLDialogElement>("sheet");
const content = get<HTMLDivElement>("content");
const tracks = get<HTMLElement>("tracks");
const play = get("play");
const tempo = get<HTMLInputElement>("bpm");
const volume = get<HTMLInputElement>("volume");
const cache = "patternloom.song.v1";
let song = structuredClone(presets[0]);
try {
  const last = localStorage.getItem(cache);
  if (last) song = parseProject(last);
} catch {
  /* Opening the file without storage access still works. */
}
let preset = Math.max(
  0,
  presets.findIndex((s) => s.name === song.name),
);
let playing = false;
let frame = 0;
let cycle = 0;
let previousVolume = 0.75;
let timeout: ReturnType<typeof setTimeout>;
const history: Song[] = [];
const playable = new WeakMap<Track, Pick<Track, "pattern" | "voice">>();
let committed = structuredClone(song);
let edit = "";
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
let hour = 0;
let linked = true;
let ambience = false;

function mix(source: Song) {
  return linked ? mixAtHour(source, hour) : source;
}

function sound(source: Song) {
  return ambience ? riverSounds(source, hour) : undefined;
}

// A broken edit stays in its input. Keep the last playable state in the
// scheduler and in local storage until the row becomes valid again.
function refreshMix() {
  const source = tracks.querySelector("[aria-invalid=true]")
    ? {
        ...song,
        tracks: song.tracks.map((t) => ({ ...t, ...(playable.get(t) ?? { pattern: "~" }) })),
      }
    : song;
  engine.update(mix(source), sound(source));
}

function notify(message: unknown) {
  const notice = get("notice");
  clearTimeout(timeout);
  notice.hidden = false;
  notice.textContent = message instanceof Error ? message.message : String(message);
  timeout = setTimeout(() => {
    notice.hidden = true;
  }, 4300);
}

function show(title: string, html: string) {
  get("heading").textContent = title;
  content.innerHTML = html;
  sheet.showModal();
}
get("close").onclick = () => sheet.close();

sheet.addEventListener("pointerdown", (e) => {
  if (e.target !== sheet) return;
  const { left, right, top, bottom } = sheet.getBoundingClientRect();
  if (e.clientX < left || e.clientX > right || e.clientY < top || e.clientY > bottom) sheet.close();
});
get("help").onclick = get("learn").onclick = () => show("Notation guide", get("guide").innerHTML);

function describeSky() {
  const name = hours[hour].name;
  get("now").textContent = name;
  get("mood").setAttribute("aria-label", `${name} sky and sound`);
  if (!sheet.open || !content.querySelector("#description")) return;
  get("heading").textContent = `${name} sound`;
  get("description").textContent = moods[hour].description;
  get("river").textContent = moods[hour].sound;
}

const followClock = hourlight(get("world"), get<HTMLInputElement>("hour"), (i) => {
  hour = i;
  describeSky();
  refreshMix();
});

get("mood").onclick = () => {
  show(
    "Sky and sound",
    `
    <p id="description"></p>
    <label class="preference"><input type="checkbox" id="linked">Let the sky shape the mix</label>
    <label class="preference"><input type="checkbox" id="ambience"><span id="river"></span></label>
    <p class="detail">The sky changes the effects while your notes, tempo and dial settings stay the same. Ambient sounds join on the next cycle.</p>
    <button type="button" id="clock" class="line wide">Follow local time</button>`,
  );
  describeSky();
  const link = get<HTMLInputElement>("linked");
  const sounds = get<HTMLInputElement>("ambience");
  link.checked = linked;
  sounds.checked = ambience;
  link.onchange = () => {
    linked = link.checked;
    refreshMix();
  };
  sounds.onchange = () => {
    ambience = sounds.checked;
    refreshMix();
  };
  get("clock").onclick = () => {
    followClock();
    sheet.close();
  };
};

function settings(index: number) {
  const track = song.tracks[index];
  show(
    `${track.voice} settings`,
    `
    <label class="pan">Pan <output id="balance"></output>
      <input type="range" min="0" max="100" id="pan" aria-label="Pan">
    </label>
    <button type="button" class="line wide" id="copy">Duplicate track</button>
    <button type="button" class="line wide" id="remove">Remove track</button>`,
  );
  const pan = get<HTMLInputElement>("pan");
  pan.value = String(track.pan * 100);
  function balance() {
    const delta = pan.valueAsNumber - 50;
    get("balance").textContent =
      delta === 0 ? "Center" : `${Math.abs(delta * 2)}% ${delta > 0 ? "right" : "left"}`;
  }
  balance();
  pan.oninput = () => {
    track.pan = pan.valueAsNumber / 100;
    balance();
    commit(`pan${index}`);
  };
  get("copy").disabled = song.tracks.length >= 6;
  get("copy").onclick = () => {
    song.tracks.splice(index + 1, 0, { ...track });
    sheet.close();
    replace(song);
  };
  get("remove").disabled = song.tracks.length === 1;
  get("remove").onclick = () => {
    song.tracks.splice(index, 1);
    sheet.close();
    replace(song);
  };
}

function presetAt(i: number) {
  preset = (i + presets.length) % presets.length;
  replace(structuredClone(presets[preset]));
}
get("prev").onclick = () => presetAt(preset - 1);
get("next").onclick = () => presetAt(preset + 1);
get("choose").onclick = () => {
  show(
    "Patterns",
    presets
      .map(
        (p, i) =>
          `<button type="button" class="option" data-preset="${i}">${p.name}<small>${p.bpm} BPM</small></button>`,
      )
      .join("") +
      '<button type="button" id="new" class="line wide">New pattern</button><button type="button" id="load" class="line wide">Open project</button>',
  );
  for (const b of content.querySelectorAll<HTMLButtonElement>("[data-preset]")) {
    b.onclick = () => {
      sheet.close();
      presetAt(Number(b.dataset.preset));
    };
  }
  get("new").onclick = () => {
    sheet.close();
    replace({ name: "Untitled", bpm: 100, fx: { ...presets[0].fx }, tracks: [fresh("")] });
    find<HTMLInputElement>(tracks, ".notation").focus();
  };
  get("load").onclick = () => {
    sheet.close();
    open.click();
  };
};

function setMix() {
  const solo = song.tracks.some((t) => t.solo);
  song.tracks.forEach((t, i) => {
    const row = tracks.children[i] as HTMLElement;
    row.classList.toggle("silent", t.muted || (solo && !t.solo));
    find(row, ".mute").setAttribute("aria-pressed", String(t.muted));
    find(row, ".solo").setAttribute("aria-pressed", String(t.solo));
  });
  volume.value = String(song.fx.volume * 100);
  get("speaker").innerHTML = icon(song.fx.volume === 0 ? "muted" : "speaker");
  get("speaker").setAttribute("aria-label", song.fx.volume === 0 ? "Unmute output" : "Mute output");
}

function commit(group = "") {
  refreshMix();
  if (tracks.querySelector("[aria-invalid=true]")) {
    get("undo").disabled = false;
    return;
  }
  const next = JSON.stringify({ version: 1, song });
  if (group === "" || group !== edit) {
    history.push(committed);
    if (history.length > 40) history.shift();
  }
  edit = group;
  committed = structuredClone(song);
  get("undo").disabled = !history.length;
  try {
    localStorage.setItem(cache, next);
  } catch {
    /* Storage may be unavailable. */
  }
}

function check(row: HTMLElement, track: Track) {
  const roll = find(row, ".roll");
  const field = find<HTMLInputElement>(row, ".notation");
  const problem = find(row, ".problem");
  try {
    const previous = playable.get(track);
    const changed = previous?.pattern !== track.pattern || previous.voice !== track.voice;
    const first = changed ? validatePattern(track) : undefined;
    const current = first && cycle === 0 ? first : score(track, cycle);
    if (changed) playable.set(track, { pattern: track.pattern, voice: track.voice });
    punch(roll, current, cycle);
    field.removeAttribute("aria-invalid");
    problem.textContent = "";
  } catch (error) {
    roll.replaceChildren();
    field.setAttribute("aria-invalid", "true");
    problem.textContent = error instanceof Error ? error.message : String(error);
  }
}

function renderTracks() {
  tracks.replaceChildren();
  song.tracks.forEach((track, i) => {
    const row = document.createElement("div");
    row.className = "lane track";
    row.innerHTML = `
      <label class="source">
        <span class="drawing">${instrument(track.voice)}</span>
        <select aria-label="Instrument ${i + 1}">${voices.map((v) => `<option>${v}</option>`).join("")}</select>
        ${icon("down")}
      </label>
      <input class="notation" type="text" spellcheck="false" autocapitalize="off" autocomplete="off"
        autocorrect="off" maxlength="512" aria-label="Pattern ${i + 1}" aria-describedby="problem${i}" placeholder="c4 [e4 g4] ~ a4">
      <div class="roll" aria-hidden="true"></div>
      <div class="mix">
        <button type="button" class="mute" title="Mute" aria-label="Mute track ${i + 1}">M</button>
        <button type="button" class="solo" title="Solo" aria-label="Solo track ${i + 1}">S</button>
        <input type="range" aria-label="Track ${i + 1} volume" min="0" max="100">
        <button type="button" class="more" aria-label="Track ${i + 1} settings" title="Pan, duplicate or remove">${icon("more")}</button>
      </div>
      <p class="problem" id="problem${i}" role="alert"></p>`;
    const menu = find<HTMLSelectElement>(row, "select");
    menu.value = track.voice;
    const field = find<HTMLInputElement>(row, ".notation");
    field.value = track.pattern;
    menu.onchange = () => {
      const voice = voices[menu.selectedIndex];
      if ((voice === "Drums") !== (track.voice === "Drums")) {
        track.pattern = voice === "Drums" ? "bd ~ sd [~ hh]" : "d4 [f#4 a4] ~ a4";
        field.value = track.pattern;
      }
      track.voice = voice;
      find(row, ".drawing").innerHTML = instrument(voice);
      check(row, track);
      commit();
    };
    field.oninput = () => {
      track.pattern = field.value;
      check(row, track);
      commit(`pattern${i}`);
    };
    field.onblur = () => {
      edit = "";
    };
    field.onkeydown = (e) => {
      if (e.key === "Enter") field.blur();
    };
    const gain = find<HTMLInputElement>(row, 'input[type="range"]');
    gain.value = String(track.gain * 100);
    gain.oninput = () => {
      track.gain = gain.valueAsNumber / 100;
      commit(`gain${i}`);
    };
    for (const [selector, key] of [
      [".mute", "muted"],
      [".solo", "solo"],
    ] as const) {
      find(row, selector).onclick = () => {
        track[key] = !track[key];
        setMix();
        commit();
      };
    }
    find(row, ".more").onclick = () => settings(i);
    tracks.append(row);
    check(row, track);
  });
  setMix();
  get("add").disabled = song.tracks.length >= 6;
}

function render() {
  get("name").textContent = song.name;
  tempo.value = String(song.bpm);
  renderTracks();
  dials(get("effects"), song.fx, (key, value) => {
    song.fx[key] = value;
    commit(key);
  });
}

function replace(next: Song) {
  song = next;
  render();
  commit();
}

function fresh(pattern: string): Track {
  return { pattern, voice: "Keys", pan: 0.5, gain: 0.6, muted: false, solo: false };
}
get("add").onclick = () => {
  song.tracks.push(fresh("~"));
  replace(song);
  const input = find<HTMLInputElement>(tracks, ".track:last-child .notation");
  input.focus();
  input.select();
};
get("vary").onclick = () => {
  if (tracks.querySelector("[aria-invalid=true]"))
    return notify("Finish editing the highlighted pattern first.");
  const next = variation(song);
  if (next.tracks.every((t, i) => t.pattern === song.tracks[i].pattern))
    return notify("Write a few notes first.");
  replace(next);
};
get("undo").onclick = () => {
  const prev = tracks.querySelector("[aria-invalid=true]") ? committed : history.pop();
  if (!prev) return;
  song = structuredClone(prev);
  committed = prev;
  edit = "";
  const i = presets.findIndex((p) => p.name === song.name);
  if (i !== -1) preset = i;
  render();
  refreshMix();
  get("undo").disabled = !history.length;
  try {
    localStorage.setItem(cache, JSON.stringify({ version: 1, song }));
  } catch {}
};

function setBpm(value: number) {
  song.bpm = Math.max(40, Math.min(220, Math.round(value) || song.bpm));
  tempo.value = String(song.bpm);
  commit("bpm");
}
get("slower").onclick = () => setBpm(song.bpm - 1);
get("faster").onclick = () => setBpm(song.bpm + 1);
tempo.onchange = () => setBpm(tempo.valueAsNumber);
volume.oninput = () => {
  song.fx.volume = volume.valueAsNumber / 100;
  setMix();
  commit("volume");
};
get("speaker").onclick = () => {
  if (song.fx.volume) previousVolume = song.fx.volume;
  song.fx.volume = song.fx.volume ? 0 : previousVolume;
  setMix();
  commit();
};

function paint() {
  const position = engine.position();
  const current = Math.floor(position);
  if (current !== cycle) {
    cycle = current;
    song.tracks.forEach((track, i) => {
      check(tracks.children[i] as HTMLElement, track);
    });
  }
  const phase = position - current;
  const beat = Math.floor(phase * 4);
  tracks.style.setProperty("--position", `${reduced.matches ? beat * 25 : phase * 100}%`);
  document.querySelectorAll(".cycle i").forEach((dot, i) => {
    dot.classList.toggle("hit", playing && beat === i);
  });
  const counter = get("cycle");
  const label = `Cycle ${cycle + 1}`;
  if (counter.textContent !== label) counter.textContent = label;
  if (playing) frame = requestAnimationFrame(paint);
}
function transport(state: boolean) {
  playing = state;
  play.innerHTML = icon(playing ? "stop" : "play");
  const label = playing ? "Stop" : "Play";
  play.setAttribute("aria-label", label);
  play.title = `${label} (Space)`;
  tracks.classList.toggle("playing", playing);
  cancelAnimationFrame(frame);
  paint();
}
function stop() {
  engine.stop();
  transport(false);
}
engine.onError = (message) => {
  stop();
  notify(message);
};
play.onclick = async () => {
  if (playing) return stop();
  const error = tracks.querySelector<HTMLInputElement>("[aria-invalid=true]");
  if (error) {
    error.focus();
    return;
  }
  try {
    transport(true);
    await engine.play(mix(song), sound(song));
  } catch (error) {
    stop();
    notify(error);
  }
};
document.addEventListener("keydown", (e) => {
  if (sheet.open || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
  if (
    e.code === "Space" &&
    !/INPUT|BUTTON|SELECT|TEXTAREA/.test(document.activeElement?.tagName ?? "")
  ) {
    e.preventDefault();
    play.click();
  }
});
window.addEventListener("pagehide", stop);

const open = get<HTMLInputElement>("open");
open.onchange = async () => {
  try {
    const file = open.files?.[0];
    if (!file) return;
    if (file.size > 1_048_576) throw new Error("Choose a project file smaller than 1 MB.");
    const next = parseProject(await file.text());
    stop();
    replace(next);
  } catch (error) {
    notify(error);
  } finally {
    open.value = "";
  }
};
function download(data: Blob, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(data);
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}
get("export").onclick = () => {
  show(
    "Export",
    `
    <label class="stacked">Project name<input id="filename" type="text" maxlength="64"></label>
    <label class="stacked">Length<select id="length"><option value="1">1 cycle</option><option value="2">2 cycles</option><option value="4" selected>4 cycles</option><option value="8">8 cycles</option><option value="16">16 cycles</option></select></label>
    <button type="button" id="wav" class="line wide filled">Download WAV</button>
    <button type="button" id="json" class="line wide">Save project JSON</button>
    <p class="detail">WAV captures the current sound. JSON keeps your original dial settings, independent of the sky.</p>
    <button type="button" id="restore" class="wide">Open a project</button>
    <div id="message" role="alert"></div>`,
  );
  get("restore").onclick = () => {
    sheet.close();
    open.click();
  };
  const field = get<HTMLInputElement>("filename");
  field.value = song.name;
  const wav = get("wav");
  const message = get("message");
  async function save(audio: boolean) {
    try {
      if (!field.value.trim()) throw new Error("Enter a name for the project.");
      const name = field.value.trim();
      const json = stringifyProject({ ...song, name });
      if (name !== song.name) {
        song.name = name;
        get("name").textContent = name;
        commit();
      }
      const filename = name.replace(/[^a-z0-9 _-]/gi, "_");
      if (audio) {
        wav.disabled = true;
        wav.textContent = "Rendering…";
        const file = await renderWav(
          mix(structuredClone(song)),
          Number(get<HTMLSelectElement>("length").value),
          sound(song),
        );
        download(file, `${filename}.wav`);
      } else download(new Blob([json], { type: "application/json" }), `${filename}.json`);
      if (content.contains(message)) sheet.close();
    } catch (error) {
      message.textContent = error instanceof Error ? error.message : String(error);
    } finally {
      wav.disabled = false;
      wav.textContent = "Download WAV";
    }
  }
  wav.onclick = () => save(true);
  get("json").onclick = () => save(false);
};
render();
