export const hours = [
  {
    name: "Dawn",
    start: 4,
    src: "assets/river-dawn.webp",
    ink: "#4a3a40",
    paper: "#fffbf4",
    rose: "#c98a93",
  },
  {
    name: "Noon",
    start: 9,
    src: "assets/river-noon.webp",
    ink: "#3e3430",
    paper: "#fffdf7",
    rose: "#c97b84",
  },
  {
    name: "Dusk",
    start: 16,
    src: "assets/river-dusk.webp",
    ink: "#41291f",
    paper: "#fff9ee",
    rose: "#b86a74",
  },
  {
    name: "Night",
    start: 19.5,
    src: "assets/river-night.webp",
    ink: "#f2ecea",
    paper: "#221c22",
    rose: "#e8b4b8",
  },
];

export function localHour(t: number) {
  for (let i = hours.length - 1; i >= 0; i--) {
    if (t >= hours[i].start) return i;
  }
  return hours.length - 1;
}

export function hourlight(world: HTMLElement, dial: HTMLInputElement, change: (i: number) => void) {
  const root = document.documentElement;
  const dark = matchMedia("(prefers-color-scheme:dark)");
  let mode: "system" | "clock" | "manual" = "system";
  let current = -1;
  const skies = hours.map(({ src }) => {
    const sky = new Image();
    sky.alt = "";
    sky.src = src;
    world.append(sky);
    return sky;
  });
  function set(i: number) {
    if (i === current) return;
    current = i;
    const h = hours[i];
    // Stack opaque backdrops. All underlying skies stay visible until covered.
    skies.forEach((sky, j) => {
      sky.style.opacity = j <= i ? "1" : "0";
    });
    root.dataset.sky = h.name;
    for (const token of ["ink", "paper", "rose"] as const)
      root.style.setProperty(`--${token}`, h[token]);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", h.paper);
    dial.value = String(i);
    dial.setAttribute("aria-valuetext", h.name);
    change(i);
  }
  function sync() {
    if (mode === "manual") return;
    const now = new Date();
    const t = now.getHours() + now.getMinutes() / 60;
    set(mode === "system" && dark.matches ? 3 : localHour(t));
  }
  function bookmark(hash: string) {
    if (location.protocol === "https:" || location.protocol === "http:") {
      history.replaceState(null, "", location.pathname + location.search + hash);
    }
  }
  dial.oninput = () => {
    mode = "manual";
    set(dial.valueAsNumber);
    bookmark(`#${hours[current].name.toLowerCase()}`);
  };
  // The README links straight to each painting without changing the project.
  function openSky() {
    const name = location.hash.slice(1).toLowerCase();
    const i = hours.findIndex((h) => h.name.toLowerCase() === name);
    if (i >= 0) {
      mode = "manual";
      set(i);
    } else {
      mode = "system";
      sync();
    }
  }
  window.addEventListener("hashchange", openSky);
  dark.addEventListener("change", sync);
  document.addEventListener("visibilitychange", sync);
  setInterval(sync, 60_000);
  openSky();
  return () => {
    mode = "clock";
    sync();
    bookmark("");
  };
}
