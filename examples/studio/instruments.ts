import type { Voice } from "../../project/model";

// Drawn on a 32-unit grid, with lighter lines for strings and resonant surfaces.
const drawings: Record<Voice, string> = {
  Keys: `
    <rect x="2.5" y="6.5" width="27" height="19" rx="2.5"/>
    <path d="M3 10h26M8 19v6m5-6v6m6-15v15m5-6v6" stroke-width="1.15"/>
    <path d="M8 10v8m5-8v8m11-8v8" stroke-width="2.8"/>`,
  Bells: `
    <g transform="rotate(-17 16 16)">
      <path d="M6 20c5-5 .5-14 10-14s5 9 10 14q1.8 1.9-1 2H7q-2.8-.1-1-2Z"/>
      <path d="M14 6c-.8-5 4.8-5 4 0m-6 16c0 5 8 5 8 0"/>
      <path d="M12 14q0-3 2-4M8 19h16" stroke-width="1.1"/>
    </g>
    <path d="M3 9l2 1m0-6 2 3m17 0 2-3m0 6 3-1"/>`,
  Harp: `
    <path d="M7 27 4 6c8-5 13 9 22-2 3 10-5 18-16 23Zm-1 1h7"/>
    <path d="M8 8 10 24M12 10l1.2 12M16 11l.8 8M20 11l.4 5M6 5c2-5 7 1 3 2" stroke-width="1.2"/>
    <path d="M9 25Q23 17 26 5q-1 13-17 20" stroke="none" fill="currentColor"/>`,
  Glass: `
    <path d="M7 5h14m1 6c1 5-2 9-7 9S6 15 7 5m8 15v6q0 2 5 2H10q5 0 5-2"/>
    <path d="M7 12c5-3 10 3 15 0m-12 2q0 2 2 3" stroke-width="1.15"/>
    <path d="M25.5 2q0 5-4 5 4 0 4 5 0-5 4-5-4 0-4-5Z" fill="currentColor" stroke-width="1"/>`,
  Pad: `
    <path d="M3 10C12-2 20 22 29 10M3 22C12 10 20 34 29 22" stroke-width="1.35"/>
    <path d="M2 16C12 3 20 29 30 16 20 31 12 6 2 16Z" stroke-width=".9" fill="currentColor"/>`,
  Bass: `
    <path d="M13 15c-2-4 1-5 1-7-7 .8-4 6-8 8-8 4 3 18 10 12 3-3 0-6 6-9-2-2-4 2-6-1Z"/>
    <path d="m12.5 15.5 11-11 5-2-2 5-11 11M7 21l3 3m0-6 4 4"/>
    <path d="m20 8-1-1m3-1-1-1m3-1-1-1" stroke-width="1.1"/>`,
  Reed: `
    <path d="M3 6h4c7-6 11 0 10 7l-1 7c-.5 4 5 3 4-1l-1-4 9-3c-3 4 1 10-5 15-5 4-14 1-12-9l2-9q0-4-6-1H3Z"/>
    <path d="m19 15 9-3M14 12h3m-4 4h3m-4 4h3m4 3q4-1 4-6" stroke-width="1.2"/>`,
  Pulse: `
    <path d="M2 20h5V7h9v18h9V12h5" stroke-width="2"/>
    <path d="M3 14h1m6 0h3m6 4h3m6 0h1" stroke-width="1.1"/>`,
  Drums: `
    <path d="M4 14v10c0 6 24 6 24 0V14"/>
    <ellipse cx="16" cy="14" rx="12" ry="4"/>
    <path d="m5 16 3.5 10L13 18l4 10 4-10 3.5 8 3-10" stroke-width="1.15"/>
    <path d="M4 3l10 11M27 3l-8 10M4 3l5 6m18-6-4 5" stroke-width="1.9"/>`,
};

export function instrument(voice: Voice): string {
  return `<svg aria-hidden="true" width="30" height="30" viewBox="0 0 32 32" fill="none"
    stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
    ${drawings[voice]}
  </svg>`;
}
