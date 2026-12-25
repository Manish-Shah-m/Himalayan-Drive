import type { DriveInput } from "./sim/types";

export type Control = "left" | "right" | "gas" | "brake" | "nitro" | "drift";

const KEYS: Record<string, Control> = {
  KeyW: "gas", ArrowUp: "gas", KeyS: "brake", ArrowDown: "brake",
  KeyA: "left", ArrowLeft: "left", KeyD: "right", ArrowRight: "right",
  ShiftLeft: "nitro", ShiftRight: "nitro", Space: "drift",
};

/** Keyboard and touch feed the same control set. */
export class Input {
  private keys = new Set<string>();
  private touch = new Set<Control>();

  press(code: string) {
    if (!KEYS[code]) return false;
    this.keys.add(code);
    return true;
  }
  release(code: string) { this.keys.delete(code); }
  setTouch(c: Control, down: boolean) {
    if (down) this.touch.add(c);
    else this.touch.delete(c);
  }
  clear() { this.keys.clear(); this.touch.clear(); }

  read(autoThrottle: boolean): DriveInput {
    const on = new Set<Control>(this.touch);
    this.keys.forEach((k) => on.add(KEYS[k]));
    const brake = on.has("brake");
    return {
      throttle: (on.has("gas") || autoThrottle) && !brake,
      brake,
      steer: (on.has("right") ? 1 : 0) - (on.has("left") ? 1 : 0),
      nitro: on.has("nitro"),
      handbrake: on.has("drift"),
    };
  }
}

export const input = new Input();
