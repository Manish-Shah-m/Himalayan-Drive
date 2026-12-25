import * as THREE from "three";
import { audio } from "../audio/audio";
import { ENVS, type EnvId } from "../data/environments";
import type { ModeDef } from "../data/modes";
import { effectiveStats, vehicleById, type Customization, type Upgrades } from "../data/vehicles";
import { input } from "../input";
import { featureAt } from "../sim/road";
import { Simulation } from "../sim/simulation";
import type { RunResult, SimEvent } from "../sim/types";
import { buildCockpit, type Cockpit } from "./cockpit";
import { Particles, Precipitation } from "./effects";
import { Builder } from "./geo";
import { proto } from "./scenery";
import { Sky, type TimeOfDay, type Weather } from "./sky";
import { buildBonnet, buildCar, buildTraffic, trafficColor, type CarModel, type TrafficModel } from "./vehicles";
import { World } from "./world";

export type Quality = "auto" | "low" | "medium" | "high";

export interface EngineSettings {
  quality: Quality;
  time: TimeOfDay;
  weather: Weather;
  camDistance: number;
  autoThrottle: boolean;
  reducedMotion: boolean;
}

export interface Loadout { vehicle: string; custom: Customization; upgrades: Upgrades; }

export interface HudData {
  kmh: number; distance: number; score: number; coins: number; nitro: number; health: number;
  objective: string; time: number | null; combo: number; boosting: boolean; offroad: boolean;
}

export interface EngineCallbacks {
  hud(d: HudData): void;
  message(text: string, tone: "good" | "bad" | "info"): void;
  finish(r: RunResult): void;
  autoPause(): void;
}

const PRESETS = {
  low: { dpr: 0.85, ahead: 300, density: 0.45, shadows: false },
  medium: { dpr: 1.25, ahead: 450, density: 0.75, shadows: false },
  high: { dpr: 2, ahead: 600, density: 1, shadows: true },
};

export class Engine {
  private renderer: THREE.WebGLRenderer;
  private camera = new THREE.PerspectiveCamera(62, 1, 0.08, 2000);
  private scene = new THREE.Scene();
  private garageScene = new THREE.Scene();
  private sky = new Sky();
  private world: World | null = null;
  private particles = new Particles();
  private precip = new Precipitation();
  private car: CarModel | null = null;
  private cockpit: Cockpit | null = null;
  private bonnet: THREE.Mesh | null = null;
  private loadout!: Loadout;
  private mode: "menu" | "garage" | "drive" = "menu";
  private sim: Simulation | null = null;
  private paused = false;
  private cockpitView = false;
  private raf = 0;
  private last = 0;
  private elapsed = 0;
  private hudT = 0;
  private menuS = 420;
  private weather: Exclude<Weather, "auto"> = "clear";
  private trafficVisuals: (TrafficModel | null)[] = [];
  private spare = new Map<string, TrafficModel[]>();
  private markers = new THREE.Group();
  private markerItems: { obj: THREE.Object3D; s: number; x: number; kind: string; index: number }[] = [];
  private headlight = new THREE.SpotLight("#fff0cc", 0, 70, 0.55, 0.6, 1.2);
  private camPos = new THREE.Vector3(0, 3, 8);
  private shake = 0;
  private roll = 0;
  private pitch = 0;
  private prevV = 0;
  private prevS = 0;
  private endTimer = 0;
  private orbit = { yaw: 0.7, pitch: 0.22, dist: 7, drag: false, x: 0, y: 0, idle: 0 };
  private autoScale = 1;
  private fpsT = 0;
  private fpsN = 0;
  private dirty = true;
  private cleanup: (() => void)[] = [];
  private envBuilt = "";

  settings: EngineSettings;

  constructor(private canvas: HTMLCanvasElement, settings: EngineSettings, private cb: EngineCallbacks) {
    this.settings = settings;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: settings.quality !== "low", powerPreference: "high-performance" });
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene.fog = this.sky.fog;
    this.headlight.position.set(0, 1, -1.8);
    this.headlight.target.position.set(0, 0, -20);
    this.scene.add(this.sky.group, this.sky.sun, this.sky.sun.target, this.sky.hemi, this.particles.points, this.precip.rain, this.precip.snow, this.markers, this.headlight, this.headlight.target);
    this.buildGarage();

    const resize = () => this.resize();
    window.addEventListener("resize", resize);
    const vis = () => {
      if (document.hidden) {
        input.clear();
        if (this.mode === "drive" && !this.paused) this.cb.autoPause();
        audio.suspend();
      } else audio.resume();
    };
    document.addEventListener("visibilitychange", vis);
    const blur = () => input.clear();
    window.addEventListener("blur", blur);

    const down = (e: PointerEvent) => {
      if (this.mode !== "garage") return;
      Object.assign(this.orbit, { drag: true, x: e.clientX, y: e.clientY });
      canvas.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      const o = this.orbit;
      if (!o.drag) return;
      o.yaw -= (e.clientX - o.x) * 0.008;
      o.pitch = Math.max(0.04, Math.min(0.9, o.pitch + (e.clientY - o.y) * 0.004));
      o.x = e.clientX;
      o.y = e.clientY;
      o.idle = 0;
    };
    const up = () => (this.orbit.drag = false);
    const wheel = (e: WheelEvent) => {
      if (this.mode === "garage") this.orbit.dist = Math.max(4.8, Math.min(11, this.orbit.dist + e.deltaY * 0.005));
    };
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("wheel", wheel, { passive: true });
    this.cleanup.push(() => {
      window.removeEventListener("resize", resize);
      window.removeEventListener("blur", blur);
      document.removeEventListener("visibilitychange", vis);
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      canvas.removeEventListener("wheel", wheel);
    });
    this.resize();
  }

  private get preset() {
    const q = this.settings.quality;
    if (q !== "auto") return PRESETS[q];
    const mobile = matchMedia("(pointer: coarse)").matches;
    return PRESETS[mobile ? "medium" : "high"];
  }

  private resize() {
    const w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, this.preset.dpr) * (this.settings.quality === "auto" ? this.autoScale : 1);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.particles.pointScale = (h * dpr) / 1.3;
    this.dirty = true;
  }

  applySettings(s: EngineSettings) {
    const rebuild = s.quality !== this.settings.quality;
    this.settings = s;
    if (rebuild) {
      this.autoScale = 1;
      this.envBuilt = "";
      if (this.world) {
        this.buildWorld(this.world.env);
        this.world!.setWet(this.mode === "drive" && this.weather === "rain");
      }
      this.resize();
    }
    this.dirty = true;
  }

  private buildWorld(env: EnvId) {
    const p = this.preset;
    const key = `${env}|${p.ahead}|${p.density}`;
    if (key !== this.envBuilt) {
      if (this.world) {
        this.scene.remove(this.world.group);
        this.world.dispose();
      }
      this.world = new World(env, p.ahead, p.density, p.shadows);
      this.scene.add(this.world.group);
      this.sky.setEnv(env);
      this.envBuilt = key;
    }
    this.renderer.shadowMap.enabled = p.shadows;
    this.sky.sun.castShadow = p.shadows;
  }

  setLoadout(l: Loadout) {
    this.loadout = l;
    if (this.car) {
      this.car.root.removeFromParent();
      this.car.dispose();
    }
    this.cockpit?.group.removeFromParent();
    this.cockpit?.dispose();
    this.bonnet?.removeFromParent();
    const def = vehicleById(l.vehicle);
    this.car = buildCar(def.body, l.custom);
    this.cockpit = buildCockpit(this.car);
    this.bonnet = buildBonnet(def.body, l.custom.paint);
    this.car.chassis.add(this.cockpit.group, this.bonnet);
    this.applyView();
    (this.mode === "garage" ? this.garageScene : this.scene).add(this.car.root);
    if (this.mode === "garage") this.car.root.position.set(0, 0.12, 0); // stand on the dais
    this.dirty = true;
  }

  private applyView() {
    if (!this.car || !this.cockpit || !this.bonnet) return;
    const inside = this.cockpitView && this.mode === "drive";
    this.car.upper.forEach((o) => (o.visible = !inside));
    this.cockpit.group.visible = inside;
    this.bonnet.visible = inside;
  }

  toggleCamera() {
    this.cockpitView = !this.cockpitView;
    this.applyView();
    this.camPos.set(0, 0, 0);
    this.dirty = true;
  }

  /* ---------------------------- screens ---------------------------- */

  showMenu() {
    this.clearRun();
    this.mode = "menu";
    this.paused = false;
    this.buildWorld("prithvi");
    this.weather = "clear";
    this.precip.set(null);
    this.world!.setWet(false);
    if (this.car) this.scene.add(this.car.root);
    this.applyView();
    this.camera.clearViewOffset();
  }

  showGarage() {
    this.clearRun();
    this.mode = "garage";
    this.paused = false;
    if (this.car) {
      this.garageScene.add(this.car.root);
      this.car.root.position.set(0, 0.12, 0);
      this.car.root.rotation.set(0, 0, 0);
      this.car.chassis.rotation.set(0, 0, 0);
    }
    this.applyView();
    this.orbit.idle = 0;
  }

  startRun(mode: ModeDef) {
    this.clearRun();
    this.mode = "drive";
    this.paused = false;
    const def = vehicleById(this.loadout.vehicle);
    this.sim = new Simulation(mode, effectiveStats(def, this.loadout.upgrades));
    this.buildWorld(mode.env);
    const chosen = this.settings.weather;
    this.weather = chosen === "auto" ? ENVS[mode.env].defaultWeather : chosen;
    this.sim.gripMul = this.weather === "rain" ? 0.74 : this.weather === "snow" ? 0.78 : 1;
    this.world!.setWet(this.weather === "rain");
    this.precip.set(this.weather === "rain" || this.weather === "snow" ? this.weather : null);
    this.scene.add(this.car!.root);
    this.applyView();
    this.buildMarkers(mode);
    this.camPos.set(0, 0, 0);
    this.prevS = this.prevV = 0;
    this.endTimer = 0;
    this.hudT = 0;
    input.clear();
    this.camera.clearViewOffset();
  }

  setPaused(p: boolean) {
    this.paused = p;
    input.clear();
    this.dirty = true;
    if (p) this.silence();
  }

  private silence() {
    audio.drive({ kmh: 0, vmaxKmh: 1, throttle: false, braking: false, drifting: false, boosting: false, scraping: false, active: false });
  }

  private clearRun() {
    this.sim = null;
    this.silence();
    this.particles.clear();
    this.trafficVisuals.forEach((v, i) => v && this.releaseTraffic(i));
    this.markers.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      if (!o.userData.shared) o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
    this.markers.clear();
    this.markerItems = [];
    this.shake = 0;
  }

  private releaseTraffic(i: number) {
    const v = this.trafficVisuals[i]!;
    this.scene.remove(v.root);
    (this.spare.get(v.type) ?? this.spare.set(v.type, []).get(v.type)!).push(v);
    this.trafficVisuals[i] = null;
  }

  /* --------------------------- mode props --------------------------- */

  private buildMarkers(mode: ModeDef) {
    const sim = this.sim!;
    const half = sim.road.halfWidth;
    const add = (obj: THREE.Object3D, s: number, x: number, kind: string, index: number) => {
      this.markers.add(obj);
      this.markerItems.push({ obj, s, x, kind, index });
    };
    const arch = (w: number, color: string, flags = true) => {
      const b = new Builder();
      for (const s of [-1, 1]) b.cyl(0.18, 0.22, 6, 8, color, (s * w) / 2, 3, 0);
      b.box(w + 0.4, 1, 0.25, color, 0, 6, 0);
      if (flags) for (let i = 0, x = -w / 2 + 0.6; x < w / 2; x += 0.8, i++)
        b.box(0.5, 0.55, 0.05, ["#2f66b0", "#f2efe4", "#c53a2e", "#2f8a53", "#e5b72f"][i % 5], x, 5.15, 0);
      return new THREE.Mesh(b.build(), new THREE.MeshBasicMaterial({ vertexColors: true }));
    };
    sim.checkpoints.forEach((s, i) => add(arch(half * 2 + 1, i === sim.checkpoints.length - 1 ? "#e3ac2c" : "#d9822b"), s, 0, "cp", i));
    if (sim.finishS && !sim.checkpoints.length) add(arch(half * 2 + 1, "#e3ac2c"), sim.finishS, 0, "finish", 0);
    const flat = (w: number, l: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), new THREE.MeshBasicMaterial({ color: "#e3ac2c", transparent: true, opacity: 0.45, depthWrite: false }));
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.06;
      const g = new THREE.Group();
      g.add(m);
      return g;
    };
    sim.zones.forEach((z, i) => {
      const lane = sim.road.laneX(Math.min(1, sim.road.sameLanes - 1));
      const g = flat(sim.road.env.laneWidth, z.s1 - z.s0);
      const p = proto("cone");
      for (const dx of [-1, 1]) for (const dz of [-1, 0, 1]) {
        const c = new THREE.Mesh(p.solid, new THREE.MeshLambertMaterial({ vertexColors: true }));
        c.userData.shared = true;
        c.position.set((dx * sim.road.env.laneWidth) / 2, 0, (dz * (z.s1 - z.s0)) / 2);
        g.add(c);
      }
      add(g, (z.s0 + z.s1) / 2, lane, "zone", i);
    });
    const style = mode.objective.type === "gates" ? mode.objective.style : null;
    sim.gates.forEach((gate, i) => {
      const g = flat(gate.width, 1.2);
      if (style === "cones") {
        const p = proto("cone");
        for (const s of [-1, 1]) {
          const c = new THREE.Mesh(p.solid, new THREE.MeshLambertMaterial({ vertexColors: true }));
          c.userData.shared = true;
          c.scale.setScalar(1.5);
          c.position.x = (s * gate.width) / 2;
          g.add(c);
        }
      } else g.add(arch(gate.width, "#2e8f7a", false));
      add(g, gate.s, gate.x, "gate", i);
    });
  }

  private updateMarkers() {
    const sim = this.sim!, road = sim.road, ps = sim.player.s;
    for (const m of this.markerItems) {
      const rel = m.s - ps;
      m.obj.visible = rel > -25 && rel < 500;
      if (!m.obj.visible) continue;
      m.obj.position.set(road.x(m.s) - road.x(ps) + m.x, road.y(m.s) - road.y(ps), -rel);
      m.obj.rotation.y = -Math.atan(road.dx(m.s));
      const state = m.kind === "gate" ? sim.gates[m.index].state : m.kind === "zone" ? sim.zones[m.index].state : 0;
      if (m.kind === "gate" || m.kind === "zone") {
        const plane = m.obj.children[0] as THREE.Mesh;
        (plane.material as THREE.MeshBasicMaterial).color.set(state === 1 ? "#62b56b" : state === 2 ? "#c9493a" : "#e3ac2c");
      }
    }
  }

  /* ----------------------------- loop ------------------------------ */

  start() {
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (now - (this.last || now)) / 1000);
      this.last = now;
      if (this.paused) {
        // nothing moves while paused, so only redraw when something changed
        if (this.dirty) { this.render(0); this.dirty = false; }
        return;
      }
      this.elapsed += dt;
      this.adapt(dt);
      this.render(dt);
    };
    this.raf = requestAnimationFrame(loop);
  }

  private adapt(dt: number) {
    if (this.settings.quality !== "auto" || this.mode !== "drive") return;
    this.fpsT += dt;
    this.fpsN++;
    if (this.fpsT < 3) return;
    const fps = this.fpsN / this.fpsT;
    this.fpsT = this.fpsN = 0;
    const next = fps < 38 ? Math.max(0.55, this.autoScale - 0.15) : fps > 56 ? Math.min(1, this.autoScale + 0.08) : this.autoScale;
    if (next !== this.autoScale) {
      this.autoScale = next;
      if (next <= 0.7 && this.renderer.shadowMap.enabled) this.sky.sun.castShadow = false;
      this.resize();
    }
  }

  private render(dt: number) {
    if (this.mode === "garage") this.renderGarage(dt);
    else this.renderRoad(dt);
  }

  private renderRoad(dt: number) {
    const car = this.car, world = this.world;
    if (!car || !world) return;
    const sim = this.mode === "drive" ? this.sim : null;
    const road = world.road;
    let ps: number, px: number, v: number, heading = 0, steer = 0;

    if (sim) {
      if (dt > 0) {
        // after the finish the car coasts to a halt before results appear
        if (!sim.result) sim.update(dt, input.read(this.settings.autoThrottle));
        else {
          const p = sim.player;
          p.v = Math.max(0, p.v - 18 * dt);
          p.s += p.v * dt;
          p.boosting = p.drifting = p.throttle = false;
          this.endTimer += dt;
          if (this.endTimer > 1.6) {
            const r = sim.result;
            this.endTimer = -1e9;
            this.silence();
            this.cb.finish(r);
          }
        }
        this.handleEvents(sim.events);
        sim.events.length = 0;
      }
      ({ s: ps, x: px, v, heading, steer } = sim.player);
    } else {
      this.menuS += dt * 14;
      ps = this.menuS;
      px = road.laneX(Math.min(1, road.sameLanes - 1));
      v = 14;
    }

    world.update(ps);
    const tangent = Math.atan(road.dx(ps));
    const slope = Math.atan(road.slope(ps));
    const dz = ps - this.prevS;
    this.prevS = ps;

    // vehicle pose, suspension and wheels
    car.root.position.set(px, 0, 0);
    car.root.rotation.set(slope, -(tangent + heading), 0, "YXZ");
    const accel = dt > 0 ? (v - this.prevV) / dt : 0;
    this.prevV = v;
    if (dt > 0) {
      const k = Math.min(1, dt * 7);
      this.pitch += (Math.max(-0.035, Math.min(0.035, accel * 0.0022)) - this.pitch) * k;
      this.roll += (Math.max(-0.05, Math.min(0.05, steer * Math.min(1, v / 25) * 0.045)) - this.roll) * k;
    }
    const rough = sim?.player.offroad ? 0.035 : 0.004;
    car.chassis.rotation.set(this.pitch, 0, this.roll);
    car.chassis.position.y = dt > 0 ? Math.sin(this.elapsed * 31) * rough * Math.min(1, v / 20) : 0;
    for (const w of car.wheels) {
      w.spin.rotation.x -= (v * dt) / car.radius;
      if (w.front) w.steer.rotation.y = -steer * 0.38;
    }
    const braking = !!sim?.player.braking;
    car.tailMat.color.setScalar(braking ? 2.4 : 0.55 + this.sky.night * 0.5);
    car.flames.forEach((f) => {
      f.visible = !!sim?.player.boosting;
      f.scale.set(1, 1, 0.7 + Math.random() * 0.6);
    });
    if (this.cockpit) {
      this.cockpit.wheel.rotation.z = -steer * 1.9;
      if (sim && this.cockpitView) this.cockpit.draw(v * 3.6, sim.player.nitro, sim.player.health, sim.car.vmax * 3.6 * 1.2);
    }

    if (sim) {
      this.updateTraffic(sim);
      this.updateMarkers();
      this.emitEffects(sim, dt, px, v);
    }

    // lighting and weather
    const tunnel = featureAt(world.env, ps) === "tunnel" ? 1 : 0;
    this.sky.update(sim ? this.settings.time : "day", ps, this.weather, tunnel, this.preset.ahead * 1.02);
    this.headlight.intensity = Math.max(this.sky.night > 0.3 ? this.sky.night : 0, tunnel) * 170;
    this.headlight.position.x = px;
    this.headlight.target.position.x = px - Math.sin(tangent + heading) * -20;
    world.glowMat.color.setScalar(0.75 + Math.max(this.sky.night, tunnel) * 0.85);

    this.updateCamera(dt, px, v, tangent + heading, slope, sim);
    this.sky.group.position.set(this.camera.position.x, this.camera.position.y - 6, this.camera.position.z);
    this.sky.sun.position.add(car.root.position);
    this.sky.sun.target.position.copy(car.root.position);
    this.particles.update(dt, dz > 0 && dz < 10 ? dz : 0);
    this.precip.rain.visible = !tunnel && this.weather === "rain";
    this.precip.snow.visible = !tunnel && this.weather === "snow";
    this.precip.update(dt, v, this.camera.position);
    this.renderer.render(this.scene, this.camera);

    if (sim) {
      const p = sim.player;
      audio.drive({ kmh: p.v * 3.6, vmaxKmh: sim.car.vmax * 3.6, throttle: p.throttle, braking: p.braking, drifting: p.drifting, boosting: p.boosting, scraping: p.scraping, active: !sim.result && !this.paused });
      this.hudT -= dt;
      if (this.hudT <= 0) {
        this.hudT = 0.08;
        this.cb.hud({
          kmh: p.v * 3.6, distance: p.s, score: sim.stats.score, coins: sim.stats.coins, nitro: p.nitro, health: p.health,
          objective: sim.objectiveText(), time: sim.timeLeft, combo: sim.combo, boosting: p.boosting, offroad: p.offroad,
        });
      }
    }
  }

  private updateTraffic(sim: Simulation) {
    const road = sim.road, ps = sim.player.s;
    const blink = Math.floor(this.elapsed * 3.5) % 2 === 0;
    sim.traffic.pool.forEach((t, i) => {
      let v = this.trafficVisuals[i];
      if (v && (!t.active || v.type !== t.type)) {
        this.releaseTraffic(i);
        v = null;
      }
      if (!t.active) return;
      if (!v) {
        v = this.spare.get(t.type)?.pop() ?? buildTraffic(t.type);
        this.trafficVisuals[i] = v;
        this.scene.add(v.root);
      }
      v.paintMat.color.set(trafficColor(t.type, t.color));
      const rel = t.s - ps;
      v.root.visible = rel < this.preset.ahead - 40;
      v.root.position.set(road.x(t.s) - road.x(ps) + t.x, road.y(t.s) - road.y(ps), -rel);
      const lateral = t.lane !== t.target ? Math.sign(road.laneX(t.target) - t.x) * 1.7 : t.push;
      const yaw = Math.atan(road.dx(t.s)) + Math.atan2(lateral, Math.max(6, t.v)) * t.dir;
      v.root.rotation.set(Math.atan(road.slope(t.s)) * t.dir, -yaw + (t.dir === -1 ? Math.PI : 0), 0, "YXZ");
      v.blinkers[0].visible = blink && t.signal < 0;
      v.blinkers[1].visible = blink && t.signal > 0;
    });
  }

  private emitEffects(sim: Simulation, dt: number, px: number, v: number) {
    if (dt <= 0) return;
    const p = sim.player;
    const rnd = () => Math.random() - 0.5;
    if ((p.drifting || (p.braking && v > 30)) && !sim.result)
      for (const side of [-0.8, 0.8])
        this.particles.emit(px + side + rnd() * 0.3, 0.25, 1.5, rnd() * 1.5, 0.6 + Math.random(), 1 + Math.random() * 2, "#d8d4cc", 0.5, 0.8, 2.6, p.drifting ? 0.5 : 0.22);
    if (p.offroad && v > 5)
      this.particles.emit(px + rnd() * 1.8, 0.2, 1.8, rnd() * 3, 1 + Math.random(), 2 + Math.random() * 3, sim.mode.env === "himalaya" ? "#eef2f6" : "#a48a66", 0.6, 1, 3, 0.55);
    if (this.weather === "rain" && v > 12)
      this.particles.emit(px + rnd() * 1.7, 0.2, 2.2, rnd(), 0.8, 2, "#c3d2de", 0.4, 0.45, 2, 0.22);
    if (p.scraping)
      for (let i = 0; i < 3; i++)
        this.particles.emit(px + Math.sign(px) * 0.95, 0.5, rnd() * 2, rnd() * 3, Math.random() * 3, 3 + Math.random() * 5, "#ffb347", 0.12, 0.4, 0, 1, 9);
  }

  private handleEvents(events: SimEvent[]) {
    for (const e of events) {
      switch (e.type) {
        case "nearMiss":
          audio.nearMiss();
          this.cb.message(`Near miss! +${150 * (this.sim?.combo ?? 1)}`, "good");
          break;
        case "overtake": audio.overtake(); break;
        case "horn": audio.horn(); break;
        case "scrape": break;
        case "checkpoint":
          audio.checkpoint();
          this.cb.message(`Checkpoint +${e.bonus}s`, "good");
          break;
        case "gate":
          audio.gate(e.ok);
          this.cb.message(e.ok ? "Clean!" : "Missed", e.ok ? "good" : "bad");
          break;
        case "message": this.cb.message(e.text, e.tone); break;
        case "finish": audio.finish(e.success); break;
        case "collision": {
          audio.crash(e.force);
          this.shake = Math.min(1, 0.25 + e.force / 30);
          const x = e.x, z = -(e.s - (this.sim?.player.s ?? e.s));
          for (let i = 0; i < 26; i++)
            this.particles.emit(x, 0.7, z, (Math.random() - 0.5) * 9, Math.random() * 6, (Math.random() - 0.5) * 9, i % 3 ? "#ffb347" : "#77736c", i % 3 ? 0.14 : 0.6, 0.7, i % 3 ? 0 : 2, i % 3 ? 1 : 0.5, i % 3 ? 12 : 0);
          this.cb.message("Collision!", "bad");
          break;
        }
      }
    }
  }

  private updateCamera(dt: number, px: number, v: number, yaw: number, slope: number, sim: Simulation | null) {
    const cam = this.camera;
    const car = this.car!;
    const speed = Math.min(1, v / 70);
    const motion = this.settings.reducedMotion ? 0.25 : 1;
    this.shake = Math.max(0, this.shake - dt * 2.2);
    const jitter = (this.shake * 0.3 + (sim?.player.boosting ? 0.025 : 0) + (sim?.player.offroad ? 0.035 * speed : 0)) * motion;
    const jx = (Math.random() - 0.5) * jitter, jy = (Math.random() - 0.5) * jitter;
    const portrait = cam.aspect < 1;
    let fov: number;

    if (!sim) {
      const t = this.elapsed * 0.07;
      const a = Math.sin(t) * 0.9 + 0.55;
      const d = portrait ? 11 : 7.6;
      cam.position.set(px + Math.sin(a) * d, 2 + Math.sin(t * 1.7) * 0.5, Math.cos(a) * d);
      cam.lookAt(px, 1, -1);
      fov = portrait ? 62 : 48;
      // keep the car to the right of the menu column on wide screens
      const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
      if (!portrait) cam.setViewOffset(w, h, -w * 0.18, 0, w, h);
      else cam.setViewOffset(w, h, 0, h * 0.14, w, h);
    } else if (this.cockpitView) {
      car.root.updateMatrixWorld(true);
      const eye = car.chassis.localToWorld(car.eye.clone());
      cam.position.copy(eye);
      cam.position.x += jx * 0.3;
      cam.position.y += jy * 0.3;
      cam.lookAt(eye.x + Math.sin(yaw) * 10, eye.y - 1.55 + slope * 10, eye.z - Math.cos(yaw) * 10);
      fov = (portrait ? 86 : 68) + speed * 10 * motion;
    } else {
      const dist = (this.settings.camDistance + (portrait ? 2.2 : 0)) + speed * 0.7 * motion;
      const follow = yaw * 0.55;
      const goal = new THREE.Vector3(px * 0.92 - Math.sin(follow) * dist, 1.3 + dist * 0.27 - slope * dist, Math.cos(follow) * dist);
      if (this.camPos.lengthSq() === 0) this.camPos.copy(goal);
      this.camPos.lerp(goal, Math.min(1, dt * 7));
      cam.position.set(this.camPos.x + jx, this.camPos.y + jy, this.camPos.z);
      cam.lookAt(px * 0.95 + Math.sin(yaw) * 9, 1.05 + slope * 9, -9);
      fov = (portrait ? 74 : 58) + speed * 14 * motion + (sim.player.boosting ? 7 * motion : 0);
    }
    cam.fov += (fov - cam.fov) * (dt > 0 ? Math.min(1, dt * 4) : 1);
    cam.updateProjectionMatrix();
  }

  /* ---------------------------- garage ----------------------------- */

  private buildGarage() {
    const s = this.garageScene;
    s.background = new THREE.Color("#1c1d1f");
    s.fog = new THREE.Fog("#1c1d1f", 18, 42);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 48), new THREE.MeshStandardMaterial({ color: "#232427", roughness: 0.55, metalness: 0.2 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    const dais = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.5, 0.12, 64), new THREE.MeshStandardMaterial({ color: "#35363a", roughness: 0.4, metalness: 0.35 }));
    dais.position.y = 0.06;
    dais.receiveShadow = true;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(3.38, 0.025, 8, 96), new THREE.MeshBasicMaterial({ color: "#d9822b" }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.12;
    // workshop backdrop with a mountain mural
    const b = new Builder();
    for (let i = 0; i < 34; i++) {
      const a = (i / 34) * Math.PI * 2, r = 25 + (i % 3);
      const h = 1.6 + Math.abs(Math.sin(i * 2.7)) * 2.6;
      b.cone(4.2, h, 5, i % 2 ? "#34434f" : "#2c3843", Math.cos(a) * r, h / 2, Math.sin(a) * r, i);
      b.cone(4.2 * 0.3, h * 0.3, 5, "#a9adb0", Math.cos(a) * r, h * 0.855, Math.sin(a) * r, i);
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3;
      b.box(0.3, 8, 0.3, "#4a4b4f", Math.cos(a) * 15, 4, Math.sin(a) * 15);
      b.box(0.1, 5, 0.1, "#e8dcc0", Math.cos(a) * 14.7, 3.5, Math.sin(a) * 14.7);
    }
    s.add(floor, dais, ring, new THREE.Mesh(b.build(), new THREE.MeshLambertMaterial({ vertexColors: true })));
    s.add(new THREE.HemisphereLight("#e9e4d8", "#3a332b", 1.6));
    const key = new THREE.DirectionalLight("#fff1da", 2.6);
    key.position.set(5, 8, 4);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    const rim = new THREE.DirectionalLight("#8fb4e0", 2);
    rim.position.set(-6, 4, -5);
    const front = new THREE.PointLight("#ffd9a8", 18, 14);
    front.position.set(-3, 2.5, 5);
    s.add(key, rim, front);
  }

  private renderGarage(dt: number) {
    const cam = this.camera, o = this.orbit;
    o.idle += dt;
    if (!o.drag && o.idle > 2) o.yaw += dt * 0.18;
    const portrait = cam.aspect < 1;
    const d = o.dist * (portrait ? 1.35 : 1);
    cam.position.set(Math.sin(o.yaw) * Math.cos(o.pitch) * d, 0.8 + Math.sin(o.pitch) * d, Math.cos(o.yaw) * Math.cos(o.pitch) * d);
    cam.lookAt(0, 0.7, 0);
    cam.fov = portrait ? 52 : 40;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    // leave room for the garage panel
    if (!portrait) cam.setViewOffset(w, h, w * 0.19, 0, w, h);
    else cam.setViewOffset(w, h, 0, h * 0.24, w, h);
    cam.updateProjectionMatrix();
    this.renderer.shadowMap.enabled = this.preset.shadows;
    this.renderer.render(this.garageScene, cam);
  }

  /** read-only snapshot, handy for debugging and automated tests */
  debug() {
    const s = this.sim;
    return s && { s: s.player.s, x: s.player.x, v: s.player.v, health: s.player.health, score: s.stats.score, traffic: s.traffic.pool.filter((t) => t.active).length, cockpit: this.cockpitView, calls: this.renderer.info.render.calls, tris: this.renderer.info.render.triangles };
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.cleanup.forEach((f) => f());
    this.world?.dispose();
    this.car?.dispose();
    this.cockpit?.dispose();
    this.renderer.dispose();
  }
}
