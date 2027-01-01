const shapes = {
  wave: '<path d="M3 10v4m4.5-8v12M12 3v18m4.5-14v10m4.5-7v4"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  moon: '<path d="M19 15a8 8 0 0 1-10-11 8.5 8.5 0 1 0 10 11Z"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.2 9a2.8 2.8 0 1 1 4.1 2.5Q12 12 12 14m0 3v.2"/>',
  play: '<path fill="currentColor" d="M6.5 4.7q0-1.7 1.6-.8l12 7.1q1.5 1 0 2l-12 7.1q-1.6.9-1.6-.8Z"/>',
  stop: '<rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor"/>',
  plus: '<path d="M5 12h14M12 5v14"/>',
  minus: '<path d="M5 12h14"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  left: '<path d="m15 5-7 7 7 7"/>',
  right: '<path d="m9 5 7 7-7 7"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  undo: '<path d="M9 4 4 9l5 5M4 9h10a5.5 5.5 0 1 1 0 11h-3"/>',
  dice: '<g transform="rotate(14 12 12)"><rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path stroke-width="2.7" d="M8 8h.1M16 8h.1M8 16h.1M16 16h.1M12 12h.1"/></g>',
  save: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v4q0 2 2 2h12q2 0 2-2v-4"/>',
  speaker: '<path d="M3 9h4l5-4v14l-5-4H3ZM16 8q3 4 0 8m3-11q5 7 0 14"/>',
  muted: '<path d="M3 9h4l5-4v14l-5-4H3Zm13 1 5 5m0-5-5 5"/>',
  more: '<path stroke-width="3.25" d="M5 12h.1M12 12h.1M19 12h.1"/>',
  book: '<path d="M3 5q5-2 9 1 4-3 9-1v14q-5-2-9 1-4-3-9-1Zm9 1v14"/>',
};
export type Icon = keyof typeof shapes;
export function icon(name: Icon) {
  return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes[name]}</svg>`;
}
