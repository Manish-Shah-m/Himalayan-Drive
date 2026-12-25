// Headless gameplay test: an autopilot plays every mode. Run with `node scripts/run-simtest.mjs`.
import { MODES } from "../src/game/data/modes";
import { effectiveStats, NO_UPGRADES, VEHICLES } from "../src/game/data/vehicles";
import { Simulation } from "../src/game/sim/simulation";
import { emptyInput } from "../src/game/sim/types";

function bot(sim: Simulation) {
  const p = sim.player;
  const road = sim.road;
  const o = sim.mode.objective;
  const input = emptyInput();
  // pick the freest lane
  let best = p.x, bestScore = -1e9, frontGap = 1e9, frontV = 0;
  const cur = Math.round(p.x / road.env.laneWidth + (road.env.lanes - 1) / 2);
  for (let i = Math.max(0, cur - 1); i <= Math.min(road.sameLanes - 1, cur + 1); i++) {
    const x = road.laneX(i);
    let gap = 200;
    for (const t of sim.traffic.pool) {
      if (!t.active) continue;
      const rel = t.s - p.s;
      const inLane = Math.abs(t.x - x) < 2.2 || t.target === i;
      if (inLane && rel > -9) gap = Math.min(gap, t.dir === 1 ? rel - 6 : rel * 0.5);
    }
    const score = gap - Math.abs(x - p.x) * 3;
    if (score > bestScore) { bestScore = score; best = x; }
  }
  for (const t of sim.traffic.pool) {
    if (!t.active) continue;
    const rel = t.s - p.s;
    if (rel > 0 && rel < frontGap && Math.abs(t.x - p.x) < 2.3) { frontGap = rel; frontV = t.v * t.dir; }
  }
  let targetV = 200;
  let tx = best;
  if (o.type === "speedBand") targetV = 60 / 3.6;
  if (o.type === "gates") {
    const g = sim.gates.find((g) => !g.state);
    if (g) tx = g.x;
    targetV = 25;
  }
  if (o.type === "braking") {
    tx = road.laneX(1);
    const z = sim.zones.find((z) => !z.state);
    if (z) {
      const d = (z.s0 + z.s1) / 2 - p.s;
      targetV = d < 0.5 ? 0 : Math.sqrt(2 * 7 * d);
    }
  }
  const safe = 10 + (p.v - frontV) * 1.8;
  if (frontGap < safe) targetV = Math.min(targetV, frontV);
  input.throttle = p.v < targetV - 0.3;
  input.brake = p.v > targetV + 1;
  if (o.type === "nearMiss") {
    const n = sim.traffic.pool.find((t) => t.active && t.dir === 1 && t.s - p.s > -3 && t.s - p.s < 30 && Math.abs(t.x - tx) > 2 && Math.abs(t.x - tx) < 4.5);
    if (n) tx = n.x - Math.sign(n.x - tx) * ((n.wid + 1.85) / 2 + 0.5);
  }
  const err = tx - p.x;
  input.steer = Math.max(-1, Math.min(1, err * 0.45 - p.vx * 0.22 + road.curvature(p.s) * p.v * p.v * 0.08));
  return input;
}

let failures = 0;
for (const mode of MODES) {
  for (const car of [VEHICLES[0]]) {
    const results: string[] = [];
    let wins = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const sim = new Simulation(mode, effectiveStats(car, NO_UPGRADES), seed);
      let t = 0;
      while (!sim.result && t < 400) { sim.update(1 / 60, bot(sim)); sim.events.length = 0; t += 1 / 60; }
      const r = sim.result;
      if (r?.success) wins++;
      results.push(r ? `${r.success ? "W" : "L"}(${r.reason.slice(0, 14)} ${Math.round(r.time)}s ${Math.round(r.distance)}m c${r.collisions} o${r.overtakes} n${r.nearMisses})` : `running(${Math.round(sim.player.s)}m hp${Math.round(sim.player.health)} c${sim.stats.collisions} o${sim.stats.overtakes})`);
      if (!Number.isFinite(sim.player.s + sim.player.x + sim.stats.score)) { console.log("NaN!", mode.id); failures++; }
    }
    console.log(mode.id.padEnd(18), `${wins}/6`, results.slice(0, 3).join(" "));
  }
}

// losing conditions: a driver who never steers and holds the throttle must crash out
{
  const sim = new Simulation(MODES[1], effectiveStats(VEHICLES[0], NO_UPGRADES), 3);
  const inp = { ...emptyInput(), throttle: true };
  let t = 0;
  while (!sim.result && t < 600) { sim.update(1 / 60, inp); sim.events.length = 0; t += 1 / 60; }
  console.log("blind driver:", sim.result?.reason ?? "still alive", "collisions", sim.stats.collisions, "after", Math.round(t), "s");
}
// frame-rate independence
for (const fps of [30, 60, 144]) {
  const sim = new Simulation({ ...MODES[0], traffic: 0 }, effectiveStats(VEHICLES[0], NO_UPGRADES), 1);
  for (let i = 0; i < fps * 10; i++) sim.update(1 / fps, { ...emptyInput(), throttle: true });
  console.log(`${fps}fps → ${sim.player.s.toFixed(1)} m, ${(sim.player.v * 3.6).toFixed(1)} km/h after 10 s`);
}
if (failures) process.exit(1);
