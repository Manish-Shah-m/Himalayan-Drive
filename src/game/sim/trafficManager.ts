import type { VehicleType } from "../data/environments";
import type { Road } from "./road";
import type { Player, SimEvent, Traffic } from "./types";
import { PLAYER_LEN, PLAYER_WID } from "./vehicleController";

export const TRAFFIC_SIZE: Record<VehicleType, { len: number; wid: number; speed: number }> = {
  car: { len: 4.1, wid: 1.75, speed: 1.05 },
  taxi: { len: 3.3, wid: 1.55, speed: 0.95 },
  suv: { len: 4.6, wid: 1.9, speed: 1.05 },
  micro: { len: 5.0, wid: 1.9, speed: 0.95 },
  bus: { len: 9.6, wid: 2.4, speed: 0.82 },
  truck: { len: 7.8, wid: 2.4, speed: 0.75 },
  bike: { len: 2.1, wid: 0.8, speed: 1.1 },
};

export const POOL = 48;
const SPAWN_AHEAD = 520;

export class TrafficManager {
  pool: Traffic[] = [];
  private nextId = 1;

  constructor(private road: Road, private rand: () => number, private mul: number) {
    for (let i = 0; i < POOL; i++)
      this.pool.push({ active: false, id: 0, type: "car", color: 0, s: 0, x: 0, v: 0, desired: 0, dir: 1, lane: 0, target: 0, signal: 0, signalT: 0, len: 4, wid: 1.8, rel: 0, scored: false, hit: 0, push: 0, minGap: 99 });
    if (mul > 0) for (let s = 55; s < SPAWN_AHEAD; s += 100 / (road.env.density * mul)) this.trySpawn(s + rand() * 12, 0);
  }

  private pickType(): VehicleType {
    const entries = Object.entries(this.road.env.mix) as [VehicleType, number][];
    let r = this.rand() * entries.reduce((a, [, w]) => a + w, 0);
    for (const [t, w] of entries) if ((r -= w) <= 0) return t;
    return "car";
  }

  /** Would occupying `lane` at s leave at least one same-direction lane open nearby? */
  private keepsGap(s: number, lane: number, self?: Traffic) {
    const used = new Set<number>([lane]);
    for (const t of this.pool) {
      if (!t.active || t === self || t.dir !== 1 || Math.abs(t.s - s) > 26) continue;
      used.add(t.lane);
      used.add(t.target);
    }
    return used.size < this.road.sameLanes;
  }

  private laneClear(s: number, lane: number, len: number, self?: Traffic, margin = 14) {
    for (const t of this.pool) {
      if (!t.active || t === self) continue;
      if ((t.lane === lane || t.target === lane) && Math.abs(t.s - s) < (t.len + len) / 2 + margin) return false;
    }
    return true;
  }

  trySpawn(s: number, difficulty: number): boolean {
    const t = this.pool.find((p) => !p.active);
    if (!t) return false;
    const env = this.road.env;
    const oncoming = env.oncoming > 0 && this.rand() < 0.3;
    const lane = oncoming ? this.road.sameLanes + Math.floor(this.rand() * env.oncoming) : Math.floor(this.rand() * this.road.sameLanes);
    const type = this.pickType();
    const size = TRAFFIC_SIZE[type];
    if (!this.laneClear(s, lane, size.len, undefined, oncoming ? 45 : 14)) return false;
    if (!oncoming && !this.keepsGap(s, lane)) return false;
    // lanes nearer the centre of the road run faster
    const laneBias = this.road.sameLanes > 1 ? lane / (this.road.sameLanes - 1) : 0.5;
    const [lo, hi] = env.speed;
    const v = (lo + (hi - lo) * (0.6 * laneBias + 0.4 * this.rand())) * size.speed * (1 + difficulty * 0.12);
    Object.assign(t, {
      active: true, id: this.nextId++, type, color: Math.floor(this.rand() * 1000),
      s, lane, target: lane, x: this.road.laneX(lane) + (type === "bike" ? (this.rand() - 0.5) * 0.8 : 0),
      v, desired: v, dir: oncoming ? -1 : 1, signal: 0, signalT: 0, len: size.len, wid: size.wid,
      rel: 1, scored: false, hit: 0, push: 0, minGap: 99,
    });
    return true;
  }

  update(dt: number, player: Player, difficulty: number, events: SimEvent[]) {
    if (this.mul <= 0) return;
    const road = this.road;
    let ahead = 0;
    for (const t of this.pool) {
      if (!t.active) continue;
      t.hit = Math.max(0, t.hit - dt);
      const rel = t.s - player.s;
      if (rel < -70 || rel > SPAWN_AHEAD + 260) { t.active = false; continue; }
      if (rel > 0) ahead++;

      if (t.dir === -1) {
        t.s -= t.v * dt;
      } else {
        // car following: match the nearest leader in either occupied lane (player included)
        let gap = 1e9, lead = t.desired;
        for (const o of this.pool) {
          if (!o.active || o === t || o.dir !== 1 || o.s <= t.s) continue;
          if (o.lane !== t.lane && o.lane !== t.target && o.target !== t.target) continue;
          const g = o.s - t.s - (o.len + t.len) / 2;
          if (g < gap) { gap = g; lead = o.v; }
        }
        if (player.s > t.s && Math.abs(player.x - t.x) < (PLAYER_WID + t.wid) / 2 + 0.3) {
          const g = player.s - t.s - (PLAYER_LEN + t.len) / 2;
          if (g < gap) {
            gap = g; lead = player.v;
            if (g < 14 && t.desired > player.v + 3 && t.hit <= 0) { events.push({ type: "horn" }); t.hit = 3; }
          }
        }
        const safe = 5 + t.v * 0.9;
        const want = gap < safe ? Math.min(t.desired, lead * Math.max(0, Math.min(1, gap / (safe * 0.55)))) : t.desired;
        t.v += Math.max(-9 * dt, Math.min(2.5 * dt, want - t.v));
        t.s += t.v * dt;

        // lane changes: indicate first, then move only if still safe
        if (t.lane === t.target && road.sameLanes > 1) {
          if (t.signal === 0) {
            const stuck = gap < safe && t.desired - lead > 2;
            if (this.rand() < dt * (stuck ? 0.5 : 0.015 + difficulty * 0.045)) {
              const dir = this.rand() < 0.5 ? -1 : 1;
              const next = t.lane + dir;
              if (next >= 0 && next < road.sameLanes) { t.signal = dir; t.signalT = 1.1; }
            }
          } else {
            t.signalT -= dt;
            if (t.signalT <= 0) {
              const next = t.lane + t.signal;
              const nearPlayer = t.s - player.s < Math.max(20, (player.v - t.v) * 3 + 8) && t.s - player.s > -20;
              if (!nearPlayer && this.laneClear(t.s, next, t.len, t, 10) && this.keepsGap(t.s, next, t)) t.target = next;
              else t.signal = 0;
            }
          }
        }
        const tx = road.laneX(t.target);
        if (t.lane !== t.target) {
          const step = Math.sign(tx - t.x) * Math.min(Math.abs(tx - t.x), 1.7 * dt);
          t.x += step;
          if (Math.abs(tx - t.x) < 0.02) { t.lane = t.target; t.signal = 0; }
        }
      }
      if (t.push !== 0) {
        const limit = road.halfWidth + road.env.shoulder * 0.5;
        t.x = Math.max(-limit, Math.min(limit, t.x + t.push * dt));
        t.push *= Math.max(0, 1 - 4 * dt);
        if (Math.abs(t.push) < 0.05) t.push = 0;
      } else if (t.lane === t.target && t.type !== "bike") {
        t.x += (road.laneX(t.lane) - t.x) * Math.min(1, dt * 0.6);
      }
    }

    const target = Math.round((road.env.density * this.mul * SPAWN_AHEAD) / 100 * (0.8 + difficulty * 0.55));
    if (ahead < target && this.rand() < dt * 14) this.trySpawn(player.s + 260 + this.rand() * (SPAWN_AHEAD - 260), difficulty);
  }
}
