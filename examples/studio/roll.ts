import type { Step } from "../../project/score";
const kit = ["bd", "sd", "rim", "cp", "hh", "oh"];

// Fit the register of this phrase into the lane. Always show at least an
// octave so a semitone doesn't look like a leap. Drums have fixed lanes.
export function punch(roll: HTMLElement, steps: Step[], cycle: number) {
  const fragment = document.createDocumentFragment();
  const pitches = steps.map((s) => (s.drum ? 0 : 12 * Math.log2(s.hz / 440)));
  const low = Math.min(...pitches);
  const high = Math.max(...pitches);
  const range = Math.max(12, high - low);
  steps.forEach(({ begin, length, drum }, i) => {
    const t = begin - cycle;
    const k = drum ? kit.indexOf(drum) / 5 : 0.5 + (pitches[i] - (low + high) / 2) / range;
    const bar = document.createElement("i");
    bar.style.left = `${100 * t}%`;
    bar.style.top = `${87 - 74 * k}%`;
    bar.style.width = `max(3px,calc(${100 * Math.min(1 - t, drum ? Math.min(length, 0.06) : length)}% - 4px))`;
    fragment.append(bar);
  });
  roll.replaceChildren(fragment);
}
