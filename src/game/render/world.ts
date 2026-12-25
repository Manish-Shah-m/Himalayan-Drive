import * as THREE from "three";
import { ENVS, type EnvId } from "../data/environments";
import { featureAt, Road, type Feature } from "../sim/road";
import { canvasTexture } from "./geo";
import { proto, roadSign } from "./scenery";

export const CHUNK = 100;
const ROW = 5;
const OFFS = [0, 1.6, 5, 11, 22, 40, 70, 130];

const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const vnoise = (x: number) => {
  const i = Math.floor(x), f = x - i, t = f * f * (3 - 2 * f);
  return hash(i) * (1 - t) + hash(i + 1) * t;
};

/** terrain height relative to the road surface, `side` -1 = left, +1 = right */
function terrain(env: EnvId, side: number, i: number, s: number, f: Feature) {
  const d = OFFS[i];
  const n = i < 2 ? 0 : vnoise(s * 0.035 + side * 17 + i * 9.3) - 0.5;
  if (f === "bridge") return i === 0 ? -0.6 : [-9, -12.5, -13, -13.5, -13, -13, -3, 24][i] + n * 3;
  if (f === "tunnel") return [8.4, 11, 15, 20, 27, 34, 42, 50][i] + n * 5;
  switch (env) {
    case "prithvi":
      return side < 0
        ? [-0.03, -0.1, 4.5, 10, 17, 28, 42, 52][i] + n * (d < 20 ? 5 : 14)
        : [-0.03, -0.5, -4, -10, -14, -14, -2, 36][i] + n * (d < 20 ? 2.5 : 9);
    case "himalaya":
      return side < 0
        ? [-0.03, -0.1, 3.5, 9, 14, 30, 48, 66][i] + n * (d < 20 ? 6 : 18)
        : [-0.03, -0.4, -2.5, -6, -8, 2, 24, 55][i] + n * (d < 20 ? 3 : 16);
    case "kathmandu":
      return [-0.03, -0.05, -0.05, -0.05, -0.1, 0, 8, 30][i] + (d > 45 ? n * 14 : 0);
    case "terai":
      return [-0.03, -0.4, -0.6, -0.6, -0.6, -0.6, -0.5, 3][i] + (d > 60 ? n * 4 : 0);
  }
}

function groundColor(env: EnvId, h: number, i: number, k: number, f: Feature, out: THREE.Color) {
  const j = hash(k);
  if (i === 0) return out.set(env === "kathmandu" ? "#9a9388" : env === "himalaya" ? "#aab0b4" : "#9a8466");
  if (env === "himalaya") out.set(h > 30 || j > 0.45 ? "#e4eaef" : h > 3 ? "#6b6d72" : "#cdd5da");
  else if (env === "prithvi") {
    if (h < -12) out.set("#b7a882");
    else if (i === 2 && h > 3) out.set(j > 0.5 ? "#8a6f52" : "#6f7a40");
    else out.set(["#56753a", "#64853f", "#4a6b36", "#77903f"][Math.floor(j * 4)]);
  } else if (env === "terai") out.set(["#8a9a48", "#7d9444", "#99a152", "#a8a04e"][Math.floor(j * 4)]);
  else out.set(h > 5 ? (j > 0.5 ? "#5b7a46" : "#4c6b3f") : i < 4 ? "#8d877c" : j > 0.5 ? "#8a8a62" : "#948a78");
  if (f === "tunnel") out.set(env === "himalaya" ? (h > 20 ? "#e4eaef" : "#63666c") : h > 14 ? "#4d6a37" : "#77705f");
  return out;
}

function roadTexture(env: EnvId) {
  const e = ENVS[env];
  const W = 512, H = 512;
  const wm = e.lanes * e.laneWidth;
  const px = (m: number) => (m / wm) * W;
  const tex = canvasTexture(W, H, (c) => {
    c.fillStyle = env === "himalaya" ? "#4a4e54" : "#3f4043";
    c.fillRect(0, 0, W, H);
    for (let i = 0; i < 9000; i++) {
      const v = 45 + Math.random() * 45;
      c.fillStyle = `rgba(${v},${v},${v + 3},0.45)`;
      c.fillRect(Math.random() * W, Math.random() * H, 2, 2);
    }
    // worn wheel tracks
    for (let l = 0; l < e.lanes; l++)
      for (const o of [0.27, 0.73]) {
        c.fillStyle = "rgba(20,20,22,0.18)";
        c.fillRect(px((l + o) * e.laneWidth) - 16, 0, 32, H);
      }
    if (env === "himalaya") {
      for (let i = 0; i < 700; i++) {
        const edge = Math.random() < 0.5 ? Math.random() * 30 : W - Math.random() * 30;
        c.fillStyle = "rgba(235,240,245,0.55)";
        c.fillRect(edge, Math.random() * H, 3 + Math.random() * 9, 3 + Math.random() * 9);
      }
    }
    const line = (x: number, color: string, dashed: boolean) => {
      c.fillStyle = color;
      if (dashed) c.fillRect(x - 3, 0, 6, H * 0.42);
      else c.fillRect(x - 3, 0, 6, H);
    };
    line(8, "#e9e4d2", false);
    line(W - 8, "#e9e4d2", false);
    for (let l = 1; l < e.lanes; l++) {
      const x = px(l * e.laneWidth);
      if (e.oncoming && l === e.lanes - e.oncoming) {
        line(x - 5, "#e3ac2c", false);
        line(x + 5, "#e3ac2c", false);
      } else line(x, "#e9e4d2", true);
    }
  });
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

interface Item { p: string; x: number; y: number; s: number; rot: number; scale: number; }

interface Chunk { index: number; group: THREE.Group; disposables: THREE.BufferGeometry[]; }

export class World {
  group = new THREE.Group();
  road: Road;
  private chunks = new Map<number, Chunk>();
  private roadMat: THREE.MeshStandardMaterial;
  private groundMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  private solidMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  readonly glowMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  private waterMat = new THREE.MeshStandardMaterial({ color: "#3f8796", roughness: 0.25, metalness: 0.4, side: THREE.DoubleSide });
  private vtxMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });

  constructor(public env: EnvId, private ahead: number, private density: number, shadows: boolean) {
    this.road = new Road(ENVS[env]);
    this.roadMat = new THREE.MeshStandardMaterial({ map: roadTexture(env), roughness: 0.92, side: THREE.DoubleSide });
    this.shadows = shadows;
  }
  private shadows: boolean;

  setWet(wet: boolean) {
    this.roadMat.roughness = wet ? 0.35 : 0.92;
    this.roadMat.metalness = wet ? 0.25 : 0;
  }

  /** Re-positions chunks around the player, building new ones and recycling old. */
  update(ps: number) {
    const first = Math.floor((ps - 40) / CHUNK);
    const last = Math.floor((ps + this.ahead) / CHUNK);
    for (const [i, c] of this.chunks)
      if (i < first || i > last) {
        this.drop(c);
        this.chunks.delete(i);
      }
    let budget = this.chunks.size ? 1 : 99; // at most one new chunk per frame
    for (let i = first; i <= last && budget > 0; i++)
      if (!this.chunks.has(i)) {
        this.chunks.set(i, this.buildChunk(i));
        budget--;
      }
    const bx = this.road.x(ps), by = this.road.y(ps);
    for (const c of this.chunks.values()) {
      const s0 = c.index * CHUNK;
      c.group.position.set(this.road.x(s0) - bx, this.road.y(s0) - by, -(s0 - ps));
    }
  }

  private drop(c: Chunk) {
    this.group.remove(c.group);
    c.disposables.forEach((g) => g.dispose());
    c.group.traverse((o) => o instanceof THREE.InstancedMesh && o.dispose());
  }

  dispose() {
    for (const c of this.chunks.values()) this.drop(c);
    this.chunks.clear();
    this.roadMat.map?.dispose();
    [this.roadMat, this.groundMat, this.solidMat, this.glowMat, this.waterMat, this.vtxMat].forEach((m) => m.dispose());
  }

  private buildChunk(index: number): Chunk {
    const env = this.env, road = this.road, e = road.env;
    const s0 = index * CHUNK;
    const group = new THREE.Group();
    const disposables: THREE.BufferGeometry[] = [];
    const rows = CHUNK / ROW;
    const feats: Feature[] = Array.from({ length: rows }, (_, r) => featureAt(env, s0 + r * ROW + ROW / 2));
    const local = (s: number, x: number, y: number): [number, number, number] => [road.x(s) - road.x(s0) + x, road.y(s) - road.y(s0) + y, -(s - s0)];
    const half = road.halfWidth, edge = half + e.shoulder;

    const addMesh = (pos: number[], mat: THREE.Material, colors?: number[], uv?: number[]) => {
      if (!pos.length) return null;
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      if (colors) g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
      if (uv) g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      g.computeVertexNormals();
      disposables.push(g);
      const m = new THREE.Mesh(g, mat);
      group.add(m);
      return m;
    };
    const quad = (arr: number[], a: number[], b: number[], c: number[], d: number[]) => arr.push(...a, ...b, ...c, ...a, ...c, ...d);
    const col = new THREE.Color();
    const tint = (colors: number[], c: THREE.Color) => {
      for (let i = 0; i < 6; i++) colors.push(c.r, c.g, c.b);
    };

    // road surface
    const rp: number[] = [], ruv: number[] = [];
    for (let r = 0; r < rows; r++) {
      const a = s0 + r * ROW, b = a + ROW;
      quad(rp, local(a, -half, 0), local(a, half, 0), local(b, half, 0), local(b, -half, 0));
      const va = a / 12, vb = b / 12;
      ruv.push(0, va, 1, va, 1, vb, 0, va, 1, vb, 0, vb);
    }
    const roadMesh = addMesh(rp, this.roadMat, undefined, ruv)!;
    roadMesh.receiveShadow = this.shadows;

    const gp: number[] = [], gc: number[] = [];
    const wp: number[] = [];
    const sp: number[] = [], sc: number[] = []; // structures: rails, walls, tunnel
    const box = (s: number, len: number, x0: number, x1: number, y0: number, y1: number, color: string) => {
      col.set(color);
      const a = s, b = s + len;
      const p = (s: number, x: number, y: number) => local(s, x, y);
      for (const [q1, q2, q3, q4] of [
        [p(a, x0, y1), p(a, x1, y1), p(b, x1, y1), p(b, x0, y1)],
        [p(a, x0, y0), p(a, x0, y1), p(b, x0, y1), p(b, x0, y0)],
        [p(a, x1, y0), p(a, x1, y1), p(b, x1, y1), p(b, x1, y0)],
        [p(a, x0, y0), p(a, x1, y0), p(a, x1, y1), p(a, x0, y1)],
      ]) {
        quad(sp, q1, q2, q3, q4);
        tint(sc, col);
      }
    };

    for (let r = 0; r < rows; r++) {
      const a = s0 + r * ROW, b = a + ROW, f = feats[r];
      for (const side of [-1, 1]) {
        for (let i = 0; i < OFFS.length; i++) {
          // strip between road edge/offset i-1 and offset i
          const x0 = i === 0 ? side * half : side * (edge + OFFS[i - 1]);
          const x1 = side * (edge + OFFS[i]);
          const h0a = i === 0 ? 0 : terrain(env, side, i - 1, a, f), h0b = i === 0 ? 0 : terrain(env, side, i - 1, b, f);
          let h1a = terrain(env, side, i, a, f), h1b = terrain(env, side, i, b, f);
          if (i === 0) {
            h1a = h1b = -0.02;
          }
          if (f === "tunnel" && i === 1) continue;
          if (f === "bridge" && i === 0) h1a = h1b = -0.02;
          groundColor(env, (h0a + h1a) / 2, i, index * 997 + r * 31 + i * 7 + side, f === "tunnel" && i === 0 ? "road" : f, col);
          quad(gp, local(a, x0, h0a), local(a, x1, h1a), local(b, x1, h1b), local(b, x0, h0b));
          tint(gc, col);
        }
      }

      if (f === "tunnel") {
        // arched lining and the rock cap above it
        const arc: [number, number][] = [[-edge - 0.4, 0], [-edge - 0.4, 4.2], [-edge * 0.7, 6.4], [0, 7.3], [edge * 0.7, 6.4], [edge + 0.4, 4.2], [edge + 0.4, 0]];
        for (let k = 0; k < arc.length - 1; k++) {
          quad(sp, local(a, ...arc[k]), local(a, ...arc[k + 1]), local(b, ...arc[k + 1]), local(b, ...arc[k]));
          tint(sc, col.set(r % 2 ? "#5d5a55" : "#67635d"));
        }
        quad(gp, local(a, -edge, 8.4), local(a, edge, 8.4), local(b, edge, 8.4), local(b, -edge, 8.4));
        tint(gc, groundColor(env, 15, 2, r, f, col));
        // portals
        const portal = (s: number) => {
          const stone = "#8d857a";
          box(s, 1, -edge - 3, -edge - 0.3, -1, 10, stone);
          box(s, 1, edge + 0.3, edge + 3, -1, 10, stone);
          box(s, 1, -edge - 0.3, edge + 0.3, 7.2, 10, stone);
          box(s - 0.05, 1.1, -3.5, 3.5, 8, 9.3, "#8f3b2a");
          box(s - 0.1, 1.2, -edge - 3.2, edge + 3.2, 10, 10.6, "#b9b0a0");
        };
        if (featureAt(env, a - 1) !== "tunnel") portal(a);
        if (featureAt(env, b + 1) !== "tunnel") portal(b - 1);
      } else {
        // barriers sit exactly where the physics stops the car
        for (const side of [-1, 1]) {
          const x0 = side * edge, x1 = side * (edge + 0.3);
          if (f === "bridge") {
            box(a, ROW, x0, x1, -0.4, 0.45, "#c9c2b2");
            box(a, ROW, x0, side * (edge + 0.12), 1.05, 1.2, "#b3402f");
            box(a, 0.2, x0, side * (edge + 0.15), 0.4, 1.1, "#d8d2c4");
          } else if (env === "prithvi") {
            box(a, 2.6, x0, x1, -0.2, 0.55, "#e8e3d6");
            box(a + 2.6, 1.1, x0, x1, -0.2, 0.55, "#2a2b2d");
          } else if (env === "kathmandu") {
            box(a, ROW - 0.15, x0, x1, -0.1, 0.35, r % 2 ? "#d8d3c6" : "#d9a12f");
          } else if (env === "himalaya") {
            box(a, 0.25, x0, side * (edge + 0.2), 0, 0.9, "#c53a2e");
            box(a, 0.25, x0, side * (edge + 0.2), 0.9, 1.15, "#f4f1ea");
            box(a, ROW, x0, side * (edge + 0.06), 0.55, 0.72, "#9aa2aa");
          } else {
            box(a, ROW, x0, side * (edge + 0.06), 0.55, 0.82, "#b9bec2");
            box(a, 0.15, x0, side * (edge + 0.14), 0, 0.7, "#6d7276");
          }
        }
      }
      if (f === "bridge") {
        box(a, ROW, -edge - 0.2, edge + 0.2, -1.4, -0.12, "#8b857a");
        if (r % 4 === 0) box(a, 2, -edge * 0.55, edge * 0.55, -15, -1.3, "#9b9488");
        // steel truss on the highway bridges
        if (env === "prithvi" || env === "himalaya") {
          for (const side of [-1, 1]) {
            const x = side * (edge + 0.45);
            box(a, ROW, x - 0.14, x + 0.14, 5.2, 5.5, "#9c3d2c");
            box(a, 0.3, x - 0.12, x + 0.12, 0, 5.3, "#9c3d2c");
            const q = (s: number, y: number) => local(s, x, y);
            quad(sp, q(a, 0.4), q(a, 0.75), q(b, 5.3), q(b, 4.95));
            tint(sc, col.set("#b14a35"));
          }
          if (r % 2 === 0) box(a, 0.3, -edge - 0.4, edge + 0.4, 5.25, 5.45, "#9c3d2c");
        }
      }
      // water
      const riverDeck = f === "bridge";
      if (riverDeck || (env === "prithvi" && f === "road")) {
        const x0 = riverDeck ? -edge - 75 : edge + 14, x1 = edge + 68;
        const y = -12.2;
        quad(wp, local(a, x0, y), local(a, x1, y), local(b, x1, y), local(b, x0, y));
      }
    }
    addMesh(gp, this.groundMat, gc);
    addMesh(sp, this.vtxMat, sc);
    addMesh(wp, this.waterMat);

    this.scatter(index, feats, local, group);
    this.group.add(group);
    return { index, group, disposables };
  }

  private scatter(index: number, feats: Feature[], local: (s: number, x: number, y: number) => [number, number, number], group: THREE.Group) {
    const env = this.env;
    const edge = this.road.halfWidth + this.road.env.shoulder;
    const s0 = index * CHUNK;
    let k = index * 1009 + 13;
    const rnd = () => hash(k++);
    const items: Item[] = [];
    const featAt = (s: number) => feats[Math.max(0, Math.min(feats.length - 1, Math.floor((s - s0) / ROW)))];

    /** place a prototype at distance d beyond the verge, snapped to the terrain */
    const put = (p: string, side: number, d: number, s: number, scale = 1, rot?: number, yOff = 0) => {
      const f = featAt(s);
      if (f !== "road") return;
      let i = 1;
      while (i < OFFS.length - 1 && OFFS[i] < d) i++;
      const t = (d - OFFS[i - 1]) / (OFFS[i] - OFFS[i - 1]);
      const y = terrain(env, side, i - 1, s, f) * (1 - t) + terrain(env, side, i, s, f) * t;
      items.push({ p, x: side * (edge + d), y: y + yOff - 0.15, s, rot: rot ?? (side < 0 ? 0 : Math.PI), scale });
    };
    const many = (n: number, p: string, dMin: number, dMax: number, sides: number[], sMin = 0.8, sMax = 1.3) => {
      const count = Math.round(n * this.density);
      for (let i = 0; i < count; i++) {
        const side = sides[Math.floor(rnd() * sides.length)];
        put(p, side, dMin + rnd() * (dMax - dMin), s0 + rnd() * CHUNK, sMin + rnd() * (sMax - sMin), rnd() * 6.28);
      }
    };

    if (env === "kathmandu") {
      for (const side of [-1, 1]) {
        for (let s = s0 + 5; s < s0 + CHUNK; s += 8.5) {
          const pick = rnd();
          put(pick < 0.45 ? "newari" : pick < 0.72 ? "townhouse" : pick < 0.9 ? "modern" : "tree", side, 6 + rnd() * 1.5, s, 0.9 + rnd() * 0.2);
          if (this.density > 0.5) put(rnd() > 0.5 ? "townhouse" : "modern", side, 18 + rnd() * 8, s, 0.8 + rnd() * 0.5);
        }
        for (let s = s0 + 12; s < s0 + CHUNK; s += 25) put("pole", side, 1.4, s, 1, 0);
      }
      for (let s = s0 + 20; s < s0 + CHUNK; s += 33) put("streetlight", -1, 0.8, s, 1, 0);
      for (let s = s0 + 36; s < s0 + CHUNK; s += 33) put("streetlight", 1, 0.8, s, 1, Math.PI);
      if (index % 6 === 2) put("pagoda", index % 12 === 2 ? -1 : 1, 34, s0 + 50, 1.3);
      if (index % 14 === 6) put("stupa", 1, 45, s0 + 50, 1.3);
      many(10, "tree", 30, 80, [-1, 1], 0.9, 1.6);
    } else if (env === "prithvi") {
      many(30, "tree", 6, 55, [-1], 0.7, 1.4);
      many(10, "pine", 14, 70, [-1], 0.8, 1.6);
      many(12, "tree", 4, 9, [1], 0.5, 0.9);
      many(16, "tree", 70, 120, [1], 1.2, 2.2);
      many(14, "bush", 0.8, 3, [-1, 1]);
      many(5, "rock", 1.5, 5, [-1]);
      many(4, "rock", 18, 30, [1], 1, 2.4);
      many(2, "banana", 2, 6, [1]);
      many(3, "rhododendron", 3, 12, [-1]);
      if (index % 4 === 1) for (let i = 0; i < 3; i++) put(i === 1 ? "teahouse" : "hut", 1, 4.2, s0 + 25 + i * 13, 0.8, Math.PI);
      if (index % 5 === 3) put("flags", -1, 1.4, s0 + 40, 1, 0);
    } else if (env === "himalaya") {
      many(34, "snowpine", 5, 45, [-1, 1], 0.7, 1.5);
      many(8, "pine", 3, 14, [1], 0.6, 1);
      many(10, "snowrock", 1.4, 9, [-1, 1], 0.6, 1.8);
      many(6, "snowrock", 20, 60, [-1, 1], 2, 4.5);
      if (index % 3 === 0) put("flags", index % 6 === 0 ? 1 : -1, 1.3, s0 + 50, 1.1, 0);
      if (index % 5 === 2) put("chorten", 1, 2.4, s0 + 30, 1.2);
      if (index % 6 === 4) for (let i = 0; i < 3; i++) put("stonehouse", 1, 4.5, s0 + 20 + i * 15, 0.9, Math.PI);
    } else {
      for (let s = s0 + 7; s < s0 + CHUNK; s += 13)
        for (const side of [-1, 1])
          for (let d = 11; d < 40; d += 13) {
            const field = hash(Math.floor(s / 90) * 7 + Math.floor(d / 20) + side * 3);
            if (field < 0.75 && this.density > 0.4) put(field < 0.4 ? "paddy" : "mustard", side, d, s, 1.15, 0);
          }
      many(8, "sal", 3, 8, [-1, 1]);
      many(26, "sal", 48, 110, [-1, 1], 0.9, 1.6);
      many(5, "banana", 3, 9, [-1, 1]);
      many(8, "bush", 0.8, 3, [-1, 1]);
      if (index % 4 === 2) for (let i = 0; i < 4; i++) put("hut", index % 8 === 2 ? 1 : -1, 9 + (i % 2) * 8, s0 + 15 + i * 18);
      if (index % 5 === 1) put("pond", index % 10 === 1 ? -1 : 1, 16, s0 + 50);
      for (let s = s0 + 25; s < s0 + CHUNK; s += 50) put("pole", -1, 4, s, 1, 0);
    }
    // tunnel lamps
    for (let r = 0; r < feats.length; r += 2)
      if (feats[r] === "tunnel")
        for (const x of [-edge * 0.55, edge * 0.55]) items.push({ p: "tunnellamp", x, y: 6.3, s: s0 + r * ROW + 2, rot: 0, scale: 1 });

    const byProto = new Map<string, Item[]>();
    for (const it of items) (byProto.get(it.p) ?? byProto.set(it.p, []).get(it.p)!).push(it);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    for (const [name, list] of byProto) {
      const p = proto(name);
      for (const [geo, mat] of [[p.solid, this.solidMat], [p.glow, this.glowMat]] as const) {
        if (!geo || !geo.getAttribute("position")) continue;
        const mesh = new THREE.InstancedMesh(geo, mat, list.length);
        list.forEach((it, i) => {
          m.compose(new THREE.Vector3(...local(it.s, it.x, it.y)), q.setFromAxisAngle(up, it.rot), new THREE.Vector3(it.scale, it.scale, it.scale));
          mesh.setMatrixAt(i, m);
        });
        mesh.computeBoundingSphere();
        group.add(mesh);
      }
    }

    // road signs
    if (index % 5 === 0 && feats[2] === "road") {
      const signs: Record<EnvId, [string, string][]> = {
        kathmandu: [["थानकोट", "Thankot 6 km"], ["बौद्ध", "Boudha 3 km"], ["गति ५०", "Speed Limit 50"]],
        prithvi: [["पोखरा", "Pokhara 142 km"], ["मुग्लिङ", "Mugling 28 km"], ["घुम्ती", "Sharp Bends Ahead"]],
        himalaya: [["मुस्ताङ", "Mustang 64 km"], ["सावधान", "Snow & Ice"], ["ला पास", "La Pass 4,010 m"]],
        terai: [["बुटवल", "Butwal 38 km"], ["चितवन", "Chitwan Park"], ["विस्तारै", "Village Ahead"]],
      };
      const [ne, en] = signs[env][Math.abs(index / 5) % 3];
      const sign = roadSign(ne, en);
      sign.position.set(...local(s0 + 10, -(edge + 1.7), 0));
      group.add(sign);
    }
  }
}
