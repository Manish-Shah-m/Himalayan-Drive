import { ENVS } from "../data/environments";
import type { ModeDef } from "../data/modes";
import type { DriveStats } from "../data/vehicles";
import { Road } from "./road";
import { TrafficManager } from "./trafficManager";
import type { DriveInput, Gate, Player, RunResult, RunStats, SimEvent, Traffic, Zone } from "./types";
import { newPlayer, PLAYER_LEN, PLAYER_WID, stepPlayer } from "./vehicleController";

const STEP = 1 / 120;

function mulberry(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One run of any mode. Pure logic: no DOM, no three.js. */
export class Simulation {
  road: Road;
  player: Player;
  traffic: TrafficManager;
  events: SimEvent[] = [];
  stats: RunStats = { time: 0, distance: 0, score: 0, coins: 0, maxSpeed: 0, nearMisses: 0, overtakes: 0, collisions: 0, drift: 0 };
  gates: Gate[] = [];
  zones: Zone[] = [];
  /** checkpoint positions for time attack and the finish line for distance goals */
  checkpoints: number[] = [];
  finishS = 0;
  result: RunResult | null = null;
  timeLeft: number | null = null;
  combo = 1;
  gripMul = 1;
  private comboT = 0;
  private acc = 0;
  private cpIndex = 0;
  private progress = 0;
  private grace = 0;
  private stopT = 0;
  private cleanMark = 0;
  private scoreF = 0;
  private bonusCoins = 0;

  constructor(public mode: ModeDef, public car: DriveStats, seed = Date.now()) {
    const rand = mulberry(seed);
    this.road = new Road(ENVS[mode.env]);
    this.player = newPlayer(this.road.laneX(Math.min(1, this.road.sameLanes - 1)));
    this.traffic = new TrafficManager(this.road, rand, mode.traffic);
    const o = mode.objective;
    if (o.type === "checkpoints") {
      for (let i = 1; i <= o.count; i++) this.checkpoints.push(i * o.spacing);
      this.finishS = o.count * o.spacing;
      this.timeLeft = o.startTime;
    }
    if (mode.timeLimit) this.timeLeft = mode.timeLimit;
    if (o.type === "distance" || o.type === "minSpeed") this.finishS = o.meters;
    if (o.type === "braking")
      for (let i = 1; i <= o.zones; i++) this.zones.push({ s0: i * o.spacing, s1: i * o.spacing + o.length, state: 0 });
    if (o.type === "gates") {
      let lane = Math.min(1, this.road.sameLanes - 1);
      for (let i = 0; i < o.count; i++) {
        let x: number;
        if (o.style === "lanes") {
          const next = lane + (rand() < 0.5 ? -1 : 1);
          lane = next < 0 || next >= this.road.sameLanes ? lane * 2 - next : next;
          x = this.road.laneX(lane);
        } else {
          const span = this.road.halfWidth - o.width / 2;
          x = (i % 2 ? 1 : -1) * span * (0.2 + rand() * 0.45);
        }
        this.gates.push({ s: 140 + i * o.spacing, x, width: o.width, state: 0 });
      }
    }
    if (o.type === "minSpeed") this.grace = o.grace;
  }

  get difficulty() {
    const d = Math.min(1, this.player.s / 7000);
    return this.mode.kind === "endless" ? d : d * 0.5 + (this.mode.difficulty - 1) * 0.15;
  }

  update(dt: number, input: DriveInput) {
    this.acc += Math.min(dt, 0.1);
    while (this.acc >= STEP && !this.result) {
      this.step(STEP, input);
      this.acc -= STEP;
    }
  }

  private step(dt: number, input: DriveInput) {
    const p = this.player;
    const st = this.stats;
    stepPlayer(p, input, this.car, this.road, this.gripMul, dt, this.events);
    this.traffic.update(dt, p, this.difficulty, this.events);
    this.interact(dt);

    st.time += dt;
    st.distance = p.s;
    const kmh = p.v * 3.6;
    st.maxSpeed = Math.max(st.maxSpeed, kmh);
    this.comboT -= dt;
    if (this.comboT <= 0) this.combo = 1;
    const speedMult = 1 + Math.max(0, kmh - 80) / 100;
    this.scoreF += p.v * dt * speedMult * (0.75 + this.combo * 0.25);
    if (p.drifting) { st.drift += p.v * dt; this.scoreF += p.v * dt * 2; p.nitro = Math.min(1, p.nitro + dt * 0.08); }
    if (p.s - this.cleanMark >= 1000) { this.cleanMark += 1000; this.scoreF += 500; this.events.push({ type: "message", text: "Clean kilometre +500", tone: "good" }); }
    st.score = Math.floor(this.scoreF);
    st.coins = Math.floor(st.distance / 12) + st.nearMisses * 12 + st.overtakes * 4 + this.bonusCoins;

    this.objective(dt);
    if (!this.result && p.health <= 0) this.finish(false, "Your vehicle is wrecked");
    if (!this.result && this.timeLeft !== null) {
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) { this.timeLeft = 0; this.finish(false, "Time ran out"); }
    }
  }

  private interact(dt: number) {
    const p = this.player;
    for (const t of this.traffic.pool) {
      if (!t.active) continue;
      const rel = t.s - p.s;
      const lat = Math.abs(t.x - p.x) - (t.wid + PLAYER_WID) / 2;
      const lon = Math.abs(rel) - (t.len + PLAYER_LEN) / 2;
      if (lat < -0.08 && lon < 0) { this.collide(t, rel); continue; }
      if (lon < 1.5) t.minGap = Math.min(t.minGap, lat);
      // passed this vehicle
      if (!t.scored && rel < 0 && t.rel >= 0) {
        t.scored = true;
        const closing = p.v - t.v * t.dir;
        const gap = Math.min(t.minGap, lat);
        if (t.dir === 1) {
          this.stats.overtakes++;
          this.scoreF += 60 * this.combo;
          p.nitro = Math.min(1, p.nitro + 0.035);
          this.events.push({ type: "overtake" });
        }
        if (gap < 1.15 && gap > -0.1 && closing > 7 && p.v > 14 && t.hit <= 0) {
          this.stats.nearMisses++;
          this.combo = Math.min(5, this.combo + 1);
          this.comboT = 6;
          this.scoreF += 150 * this.combo;
          p.nitro = Math.min(1, p.nitro + 0.14);
          this.events.push({ type: "nearMiss", side: Math.sign(t.x - p.x) });
        }
      }
      t.rel = rel;
    }
    void dt;
  }

  private collide(t: Traffic, rel: number) {
    const p = this.player;
    const side = Math.sign(p.x - t.x) || 1;
    const closing = Math.abs(p.v - t.v * t.dir);
    const latOverlap = (t.wid + PLAYER_WID) / 2 - Math.abs(p.x - t.x);
    const sideswipe = latOverlap < 0.55;
    // separate the bodies
    if (sideswipe) { p.x += side * (latOverlap - 0.07); }
    else if (rel > 0) { p.s = t.s - (t.len + PLAYER_LEN) / 2 - 0.05; }
    else if (t.dir === 1) { t.s = p.s - (t.len + PLAYER_LEN) / 2 - 0.05; }

    if (p.invuln <= 0) {
      const force = sideswipe ? 4 + Math.abs(p.vx) : Math.min(40, closing);
      const heavy = t.type === "bus" || t.type === "truck" ? 1.3 : t.type === "bike" ? 0.6 : 1;
      p.health = Math.max(0, p.health - ((5 + force * 0.95) * heavy) / this.car.durability);
      p.invuln = 1.1;
      t.hit = 2.5;
      t.scored = true;
      this.stats.collisions++;
      this.combo = 1;
      this.cleanMark = p.s;
      this.scoreF = Math.max(0, this.scoreF - 250);
      this.events.push({ type: "collision", force, s: (p.s + t.s) / 2, x: (p.x + t.x) / 2 });
    }
    if (sideswipe) { p.vx = side * 3.5; p.v *= 0.985; t.push = -side * 1.5; }
    else {
      if (rel > 0) p.v = t.dir === -1 ? p.v * 0.25 : Math.min(p.v, Math.max(0, t.v * 0.85));
      p.vx = side * 3;
      t.push = -side * 3;
      if (t.dir === -1) { t.push = -side * 7; t.v *= 0.6; }
    }
    if (this.mode.objective.type === "distance" && this.mode.objective.noCrash) this.finish(false, "You hit another vehicle");
  }

  private objective(dt: number) {
    const o = this.mode.objective;
    const p = this.player;
    switch (o.type) {
      case "checkpoints":
        if (p.s >= this.checkpoints[this.cpIndex]) {
          this.cpIndex++;
          if (this.cpIndex >= o.count) { this.finish(true, "All checkpoints reached"); break; }
          const bonus = Math.max(14, o.bonus - this.cpIndex * 0.45);
          this.timeLeft! += bonus;
          this.scoreF += 300;
          this.bonusCoins += 20;
          this.events.push({ type: "checkpoint", bonus: Math.round(bonus) });
        }
        break;
      case "overtake":
        if (this.stats.overtakes >= o.count) this.finish(true, "Target overtakes complete");
        break;
      case "nearMiss":
        if (this.stats.nearMisses >= o.count) this.finish(true, "Near misses complete");
        break;
      case "distance":
        if (p.s >= o.meters) {
          if (o.minHealth && p.health < o.minHealth) this.finish(false, "The cargo arrived too damaged");
          else this.finish(true, "Route completed");
        }
        break;
      case "minSpeed":
        // grace only starts counting once the car has had a chance to get up to speed
        if (p.s > 250) {
          this.grace = p.v * 3.6 < o.kmh ? this.grace - dt : o.grace;
          if (this.grace <= 0) this.finish(false, `Speed fell below ${o.kmh} km/h`);
        }
        if (p.s >= o.meters) this.finish(true, "Pace maintained");
        break;
      case "survive":
        if (p.v > 6) this.progress += dt;
        if (this.progress >= o.seconds) this.finish(true, "You kept it clean enough");
        break;
      case "speedBand": {
        const kmh = p.v * 3.6;
        if (kmh >= o.min && kmh <= o.max) this.progress += dt;
        if (this.progress >= o.seconds) this.finish(true, "Smooth and disciplined");
        break;
      }
      case "braking": {
        const z = this.zones.find((z) => z.state === 0);
        if (!z) break;
        const nose = p.s + PLAYER_LEN / 2;
        const tail = p.s - PLAYER_LEN / 2;
        if (tail >= z.s0 - 0.5 && nose <= z.s1 + 0.5 && p.v < 0.4) {
          this.stopT += dt;
          if (this.stopT > 0.6) {
            z.state = 1; this.stopT = 0; this.scoreF += 600;
            this.events.push({ type: "gate", ok: true });
            if (this.zones.every((z) => z.state === 1)) this.finish(true, "Every stop was on the mark");
          }
        } else this.stopT = 0;
        if (tail > z.s1) { z.state = 2; this.finish(false, "You overshot a stopping box"); }
        break;
      }
      case "gates": {
        for (const g of this.gates) {
          if (g.state || p.s < g.s) continue;
          const ok = Math.abs(p.x - g.x) <= g.width / 2 - PLAYER_WID * 0.3;
          g.state = ok ? 1 : 2;
          if (ok) this.scoreF += 250;
          this.events.push({ type: "gate", ok });
        }
        const missed = this.gates.filter((g) => g.state === 2).length;
        if (missed > o.maxMiss) this.finish(false, "Too many gates missed");
        else if (this.gates.every((g) => g.state)) this.finish(true, "Course completed");
        break;
      }
    }
  }

  /** Short HUD text describing live progress. */
  objectiveText(): string {
    const o = this.mode.objective;
    const p = this.player;
    const km = (m: number) => (m / 1000).toFixed(2);
    switch (o.type) {
      case "endless": return this.combo > 1 ? `Combo ×${this.combo}` : "Overtake close for bonus points";
      case "checkpoints": return `Checkpoint ${this.cpIndex + 1}/${o.count} · ${Math.max(0, Math.round(this.checkpoints[Math.min(this.cpIndex, o.count - 1)] - p.s))} m`;
      case "overtake": return `Overtaken ${this.stats.overtakes}/${o.count}`;
      case "nearMiss": return `Near misses ${this.stats.nearMisses}/${o.count}`;
      case "distance": return `${km(p.s)} / ${km(o.meters)} km${o.minHealth ? ` · keep ≥${o.minHealth}%` : o.noCrash ? " · no contact" : ""}`;
      case "minSpeed": return `${km(p.s)} / ${km(o.meters)} km · ${p.s > 250 && p.v * 3.6 < o.kmh ? `SPEED UP ${Math.max(0, this.grace).toFixed(1)}s` : `min ${o.kmh} km/h`}`;
      case "survive": return `Survive ${Math.ceil(o.seconds - this.progress)}s`;
      case "speedBand": return `Hold ${o.min}–${o.max} km/h · ${this.progress.toFixed(0)}/${o.seconds}s`;
      case "braking": {
        const z = this.zones.find((z) => z.state === 0);
        const done = this.zones.filter((z) => z.state === 1).length;
        if (!z) return "Done";
        const d = Math.round(z.s0 - p.s);
        return `Box ${done + 1}/${o.zones} · ${d > 3 ? `${d} m ahead` : "STOP INSIDE"}`;
      }
      case "gates": {
        const hit = this.gates.filter((g) => g.state === 1).length;
        const miss = this.gates.filter((g) => g.state === 2).length;
        return `Gates ${hit}/${o.count} · missed ${miss}/${o.maxMiss}`;
      }
    }
  }

  finish(success: boolean, reason: string) {
    if (this.result) return;
    const st = this.stats;
    let timeBonus = 0;
    if (success && this.timeLeft !== null) timeBonus = Math.round(this.timeLeft * 50);
    if (success && st.collisions === 0 && this.mode.kind !== "endless") timeBonus += 750;
    st.score = Math.floor(this.scoreF) + timeBonus;
    const xp = Math.round(st.score / 45 + st.distance / 25);
    this.result = { ...st, modeId: this.mode.id, success, reason, xp, timeBonus };
    this.events.push({ type: "finish", success });
  }
}
