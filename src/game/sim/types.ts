import type { VehicleType } from "../data/environments";

export interface DriveInput {
  throttle: boolean;
  brake: boolean;
  steer: number; // -1..1
  nitro: boolean;
  handbrake: boolean;
}

export const emptyInput = (): DriveInput => ({ throttle: false, brake: false, steer: 0, nitro: false, handbrake: false });

export interface Player {
  s: number; x: number; v: number; vx: number; heading: number; steer: number;
  nitro: number; health: number; invuln: number;
  drifting: boolean; offroad: boolean; boosting: boolean; braking: boolean; scraping: boolean; throttle: boolean;
}

export interface Traffic {
  active: boolean; id: number; type: VehicleType; color: number;
  s: number; x: number; v: number; desired: number; dir: 1 | -1;
  lane: number; target: number; signal: number; signalT: number;
  len: number; wid: number;
  /** relative position last step, for overtake detection */
  rel: number; scored: boolean; hit: number; push: number; minGap: number;
}

export type SimEvent =
  | { type: "overtake" }
  | { type: "nearMiss"; side: number }
  | { type: "collision"; force: number; s: number; x: number }
  | { type: "scrape" }
  | { type: "checkpoint"; bonus: number }
  | { type: "gate"; ok: boolean }
  | { type: "horn" }
  | { type: "message"; text: string; tone: "good" | "bad" | "info" }
  | { type: "finish"; success: boolean };

export interface Gate { s: number; x: number; width: number; state: 0 | 1 | 2; }
export interface Zone { s0: number; s1: number; state: 0 | 1 | 2; }

export interface RunStats {
  time: number; distance: number; score: number; coins: number;
  maxSpeed: number; nearMisses: number; overtakes: number; collisions: number; drift: number;
}

export interface RunResult extends RunStats {
  modeId: string; success: boolean; reason: string; xp: number; timeBonus: number;
}
