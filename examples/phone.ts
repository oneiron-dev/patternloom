// In an installed app, import from "patternloom/events".
import { createTransport, type Transport } from "../src/events.js";

interface Host {
  now(): number; // Monotonic native clock in seconds for both queues.
  cue(action: "jump" | "land", at: number): void;
  haptic?(at: number): void;
  cancelFrom(at: number): void; // Cancel pending cues and haptics at or after this time.
}

// Call resume() on play or foreground, frame() each tick, pause() before backgrounding.
export function makePhoneLoop(host: Host) {
  const bpm = 120;
  const cycleSeconds = 240 / bpm;
  let elapsed = 0;
  let started = 0;
  let transport: Transport | undefined;

  function frame(now = host.now()) {
    if (!transport) return;
    // Queue the next 100 ms. Skip missed cues after a slow frame.
    for (const { time, value } of transport.advanceTo(now - started + 0.1)) {
      const at = started + time;
      if (at < now || (value !== "jump" && value !== "land")) continue;
      host.cue(value, at);
      if (value === "land") host.haptic?.(at);
    }
  }

  return {
    frame: () => frame(),
    pause() {
      if (!transport) return;
      const now = host.now();
      elapsed += now - started;
      transport = undefined;
      host.cancelFrom(now);
    },
    resume() {
      if (transport) return;
      transport = createTransport("jump ~ land ~", { bpm, begin: elapsed / cycleSeconds });
      started = host.now();
      frame(started);
    },
  };
}
