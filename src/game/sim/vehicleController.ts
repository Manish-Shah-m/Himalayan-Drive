import type { DriveStats } from "../data/vehicles";
import type { Road } from "./road";
import type { DriveInput, Player, SimEvent } from "./types";

export const PLAYER_WID = 1.85;
export const PLAYER_LEN = 4.3;

export const newPlayer = (x: number): Player => ({
  s: 0, x, v: 0, vx: 0, heading: 0, steer: 0, nitro: 1, health: 100, invuln: 0,
  drifting: false, offroad: false, boosting: false, braking: false, scraping: false, throttle: false,
});

/** Highway-tuned driving model: engine curve, inertia, grip-limited lateral motion, drift. */
export function stepPlayer(p: Player, input: DriveInput, st: DriveStats, road: Road, gripMul: number, dt: number, events: SimEvent[]) {
  const condition = 0.8 + 0.2 * (p.health / 100);
  p.invuln = Math.max(0, p.invuln - dt);
  p.throttle = input.throttle;
  p.braking = input.brake && p.v > 0.3;

  p.boosting = input.nitro && p.nitro > 0.001 && p.v > 4 && !input.brake;
  if (p.boosting) p.nitro = Math.max(0, p.nitro - dt / st.nitroSec);
  else if (!input.nitro) p.nitro = Math.min(1, p.nitro + dt * 0.022);

  const vmax = st.vmax * condition * (p.boosting ? 1.18 : 1) * (p.offroad ? 0.5 : 1);
  let a = 0;
  if (input.throttle && p.v < vmax) a += st.accel * condition * (1 - Math.pow(p.v / vmax, 2.2));
  if (p.boosting && p.v < vmax) a += st.accel * 0.75 * (1 - Math.pow(p.v / vmax, 4));
  if (input.brake) a -= st.brake * (gripMul * 0.5 + 0.5);
  if (!input.throttle && !p.boosting) a -= 0.6 + 0.0005 * p.v * p.v;
  if (p.v > vmax) a -= (p.v - vmax) * 0.9;
  if (p.v > 2) a -= 9.8 * road.slope(p.s) * 0.3;
  if (p.drifting) a -= 2;
  p.v = Math.max(0, p.v + a * dt);

  // steering rack response: returns to centre faster than it turns in
  const rate = Math.abs(input.steer) > 0.01 ? 4.5 + st.handling * 6 : 9 + st.handling * 5;
  p.steer += (input.steer - p.steer) * Math.min(1, rate * dt);

  p.drifting = p.v > 18 && Math.abs(p.steer) > 0.45 && (input.handbrake || (input.brake && Math.abs(p.steer) > 0.7));

  const speedFrac = Math.min(1, p.v / st.vmax);
  const latMax = Math.min(p.v * 0.42, 4.8 + st.handling * 6.2) * (1 - 0.22 * speedFrac);
  const target = p.steer * latMax * (p.drifting ? 1.35 : 1);
  const grip = (p.drifting ? 2.1 : 3.2 + st.handling * 6.5) * gripMul * (p.offroad ? 0.6 : 1);
  p.vx += (target - p.vx) * Math.min(1, grip * dt);
  // centrifugal push from road curvature — must be steered against
  p.vx -= road.curvature(p.s) * p.v * p.v * (2.6 - st.handling * 1.4) * dt / Math.max(0.6, gripMul);
  if (p.v < 0.5) p.vx *= 0.8;
  p.x += p.vx * dt;
  p.heading = Math.atan2(p.vx, Math.max(p.v, 9)) + (p.drifting ? p.steer * 0.3 : 0);
  p.s += p.v * dt;

  const limit = road.halfWidth + road.env.shoulder - PLAYER_WID / 2;
  p.scraping = false;
  if (Math.abs(p.x) > limit) {
    const side = Math.sign(p.x);
    const impact = Math.max(0, p.vx * side);
    p.x = side * limit;
    if (impact > 0) p.vx = -side * impact * 0.35;
    p.scraping = p.v > 3;
    p.v = Math.max(0, p.v - p.v * 0.25 * dt);
    if (impact > 3.5 && p.invuln <= 0) {
      p.health = Math.max(0, p.health - (impact * 1.8) / st.durability);
      p.v *= 0.85;
      p.invuln = 0.6;
      events.push({ type: "collision", force: impact * 2, s: p.s, x: p.x + side });
    }
  }
  p.offroad = Math.abs(p.x) + PLAYER_WID / 2 > road.halfWidth + 0.25;
}
