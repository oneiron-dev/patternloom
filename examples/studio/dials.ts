import type { Effects } from "../../project/model";

type Effect = Exclude<keyof Effects, "volume">;
const names = ["tone", "drive", "chorus", "delay", "reverb"] as const;
const increments: Record<string, number> = {
  ArrowUp: 1,
  ArrowRight: 1,
  ArrowLeft: -1,
  ArrowDown: -1,
  PageUp: 10,
  PageDown: -10,
};
const marks = Array.from(
  { length: 11 },
  (_, i) => `<path transform="rotate(${27 * i - 135} 24 24)" d="M24 1v${i % 5 === 0 ? 3 : 1.5}"/>`,
).join("");

function dial(name: Effect, initial: number, change: (key: Effect, value: number) => void) {
  const label = name[0].toUpperCase() + name.slice(1);
  const box = document.createElement("div");
  box.className = "dial";
  const arc = "M11.27 36.73a18 18 0 1 1 25.46 0";
  box.innerHTML = `
    <svg viewBox="0 0 48 48" width="48" height="48" fill="none" stroke="currentColor"
      stroke-linecap="round" role="slider" tabindex="0" aria-label="${label}"
      aria-valuemin="0" aria-valuemax="100" style="touch-action:none;cursor:ns-resize;user-select:none">
      <title>Drag up or right to increase. Double-click to reset.</title>
      <rect width="48" height="48" fill="transparent" stroke="none"/>
      <g opacity=".6">${marks}</g>
      <path d="${arc}" stroke-width="2.5" opacity=".16"/>
      <path class="level" d="${arc}" stroke-width="2.5" pathLength="100"/>
      <circle cx="24" cy="24" r="13.5" fill="currentColor" fill-opacity=".045" stroke-opacity=".4"/>
      <path class="needle" d="M24 13.8v6.6" stroke-width="2.4"/>
    </svg>
    <div><b>${label}</b><output aria-live="off"></output></div>`;

  const slider = box.getElementsByTagName("svg")[0];
  const level = slider.getElementsByClassName("level")[0];
  const needle = slider.getElementsByClassName("needle")[0];
  const output = box.getElementsByTagName("output")[0];
  let value = Math.round(initial * 100);

  function draw() {
    slider.setAttribute("aria-valuenow", String(value));
    slider.setAttribute("aria-valuetext", `${value}%`);
    output.value = `${value}%`;
    level.setAttribute("stroke-dasharray", `${value} 100`);
    level.setAttribute("opacity", value ? "1" : "0");
    needle.setAttribute("transform", `rotate(${2.7 * value - 135} 24 24)`);
  }
  function set(next: number) {
    const rounded = Math.max(0, Math.min(100, Math.round(next)));
    if (rounded === value) return;
    value = rounded;
    draw();
    change(name, value / 100);
  }

  slider.onkeydown = (event) => {
    if (event.key === "Home") set(0);
    else if (event.key === "End") set(100);
    else if (Object.hasOwn(increments, event.key)) set(value + increments[event.key]);
    else return;
    event.preventDefault();
  };
  slider.ondblclick = () => set(initial * 100);

  let start = { x: 0, y: 0, value };
  let axis: "x" | "y" | undefined;
  slider.onpointerdown = (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    slider.focus({ preventScroll: true });
    slider.setPointerCapture(event.pointerId);
    axis = undefined;
    start = { x: event.clientX, y: event.clientY, value };
  };
  slider.onpointermove = (event) => {
    if (!event.isPrimary || !slider.hasPointerCapture(event.pointerId)) return;
    const dx = event.clientX - start.x;
    const dy = start.y - event.clientY;
    // Lock after the first few pixels so a diagonal gesture never flips direction.
    if (!axis && Math.max(Math.abs(dx), Math.abs(dy)) < 3) return;
    axis ??= Math.abs(dx) > Math.abs(dy) ? "x" : "y";
    set(start.value + (axis === "x" ? dx : dy) / 1.3);
  };

  draw();
  return box;
}

export function dials(
  host: HTMLElement,
  fx: Effects,
  change: (key: Effect, value: number) => void,
): void {
  host.replaceChildren(...names.map((name) => dial(name, fx[name], change)));
}
