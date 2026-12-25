import * as THREE from "three";
import type { BodyKind, Customization, RimStyle } from "../data/vehicles";
import type { VehicleType } from "../data/environments";
import { TRAFFIC_SIZE } from "../sim/trafficManager";
import { Builder, blobShadow, canvasTexture, paint } from "./geo";

/* ------------------------------------------------------------------ */
/* Lofted car bodies. u runs 0 (nose) → 1 (tail); forward is -z.       */
/* ------------------------------------------------------------------ */

interface Shape {
  L: number; W: number; r: number; base: number;
  front: number; rear: number; // wheel u positions
  belt: [number, number][]; // [u, height] of the bonnet / shoulder line
  plan: [number, number][]; // [u, width factor]
  cabin: [number, number, number, number]; // glass base, roof front, roof rear, rear glass base
  roof: number;
}

export const SHAPES: Record<BodyKind, Shape> = {
  hatch: { L: 3.9, W: 1.76, r: 0.32, base: 0.24, front: 0.19, rear: 0.83, roof: 1.52, cabin: [0.26, 0.45, 0.88, 0.98],
    belt: [[0, 0.62], [0.05, 0.76], [0.27, 0.93], [0.9, 0.99], [1, 0.86]], plan: [[0, 0.82], [0.1, 0.97], [0.9, 1], [1, 0.9]] },
  sedan: { L: 4.5, W: 1.8, r: 0.33, base: 0.23, front: 0.18, rear: 0.8, roof: 1.44, cabin: [0.29, 0.44, 0.68, 0.82],
    belt: [[0, 0.62], [0.05, 0.75], [0.3, 0.91], [0.82, 0.97], [0.97, 0.93], [1, 0.8]], plan: [[0, 0.8], [0.12, 0.97], [0.88, 1], [1, 0.87]] },
  suv: { L: 4.55, W: 1.92, r: 0.4, base: 0.34, front: 0.18, rear: 0.81, roof: 1.86, cabin: [0.28, 0.4, 0.94, 0.99],
    belt: [[0, 0.88], [0.04, 1.02], [0.29, 1.13], [0.95, 1.14], [1, 1.04]], plan: [[0, 0.88], [0.08, 0.98], [0.94, 1], [1, 0.95]] },
  sports: { L: 4.4, W: 1.92, r: 0.34, base: 0.18, front: 0.18, rear: 0.81, roof: 1.22, cabin: [0.34, 0.52, 0.66, 0.86],
    belt: [[0, 0.42], [0.08, 0.6], [0.34, 0.78], [0.7, 0.86], [0.93, 0.87], [1, 0.74]], plan: [[0, 0.74], [0.14, 0.97], [0.45, 0.93], [0.78, 1], [1, 0.9]] },
  super: { L: 4.55, W: 2.02, r: 0.35, base: 0.16, front: 0.19, rear: 0.8, roof: 1.14, cabin: [0.26, 0.47, 0.6, 0.84],
    belt: [[0, 0.34], [0.1, 0.55], [0.28, 0.69], [0.55, 0.78], [0.72, 0.9], [0.95, 0.86], [1, 0.7]], plan: [[0, 0.72], [0.16, 0.98], [0.48, 0.88], [0.75, 1], [1, 0.93]] },
};

const interp = (pts: [number, number][], u: number) => {
  if (u <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++)
    if (u <= pts[i][0]) {
      const [a, va] = pts[i - 1], [b, vb] = pts[i];
      return va + ((vb - va) * (u - a)) / (b - a);
    }
  return pts[pts.length - 1][1];
};

type Pt = [number, number];
/** Loft half cross-sections into a closed body. Each profile edge gets its own strip so creases stay crisp. */
function loft(us: number[], z: (u: number) => number, section: (u: number) => Pt[], caps = true) {
  const sections = us.map((u) => {
    const half = section(u);
    const left = half.slice().reverse().map(([x, y]) => [-x, y] as Pt);
    return [...half, ...left.slice(1)];
  });
  const n = sections[0].length;
  const pos: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  const strips: THREE.BufferGeometry[] = [];
  for (let k = 0; k < n - 1; k++) {
    const verts: number[] = [], idx: number[] = [];
    us.forEach((u, i) => {
      verts.push(sections[i][k][0], sections[i][k][1], z(u), sections[i][k + 1][0], sections[i][k + 1][1], z(u));
      if (i) {
        const b = i * 2, a = b - 2;
        idx.push(a, a + 1, b + 1, a, b + 1, b);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const ni = g.toNonIndexed();
    g.dispose();
    strips.push(ni);
  }
  if (caps) {
    for (const [i, flip] of [[0, false], [us.length - 1, true]] as const) {
      const s = sections[i], zz = z(us[i]);
      for (let k = 0; k < Math.floor(n / 2); k++) {
        const a = [s[k][0], s[k][1], zz], b = [s[k + 1][0], s[k + 1][1], zz];
        const c = [s[n - 2 - k][0], s[n - 2 - k][1], zz], d = [s[n - 1 - k][0], s[n - 1 - k][1], zz];
        if (flip) quad(a, b, c, d);
        else quad(d, c, b, a);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    strips.push(g);
  }
  return strips;
}

const samples = (a: number, b: number, n: number, extra: number[] = []) =>
  [...new Set([...Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n), ...extra.filter((u) => u > a && u < b)])].sort((x, y) => x - y);

function carGeometry(kind: BodyKind, stripes: boolean) {
  const S = SHAPES[kind];
  const z = (u: number) => (u - 0.5) * S.L;
  const hw = (u: number) => (S.W / 2) * interp(S.plan, u);
  const arch = S.r * 1.17;
  const bottom = (u: number) => {
    let y = S.base + (u < 0.06 ? (0.06 - u) * 1.6 : 0) + (u > 0.94 ? (u - 0.94) * 2 : 0);
    for (const w of [S.front, S.rear]) {
      const d = z(u) - z(w);
      if (Math.abs(d) < arch) y = Math.max(y, S.r + Math.sqrt(arch * arch - d * d));
    }
    return Math.min(y, interp(S.belt, u) - 0.1);
  };

  const body = new Builder();
  const strips = loft(samples(0, 1, 70, [...S.belt.map((p) => p[0]), ...S.plan.map((p) => p[0])]), z, (u) => {
    const w = hw(u), t = interp(S.belt, u), b = bottom(u);
    const mid = b + (t - b) * 0.62;
    return [[0, b], [w * 0.9, b], [w * 0.99, b + 0.06], [w, mid], [w * 0.95, t - 0.06], [w * 0.86, t], [0, t + 0.035]];
  });
  strips.forEach((g) => body.add(g, "#ffffff"));

  // greenhouse
  const [a, b, c, d] = S.cabin;
  const top = (u: number) => {
    const belt = interp(S.belt, u);
    if (u <= b) return belt + (S.roof - belt) * Math.pow((u - a) / (b - a), 0.85);
    if (u <= c) return S.roof + Math.sin(((u - b) / (c - b)) * Math.PI) * 0.035;
    return S.roof + (interp(S.belt, d) - S.roof) * Math.pow((u - c) / (d - c), 1.15);
  };
  const gw = (u: number) => {
    const t = top(u), belt = interp(S.belt, u);
    const k = Math.min(1, Math.max(0, (t - belt) / (S.roof - belt)));
    return { wb: hw(u) * 0.87, wt: hw(u) * (0.87 - 0.16 * k), t: Math.max(belt + 0.005, t), belt };
  };
  const glass = new Builder();
  loft(samples(a, d, 26, [b, c]), z, (u) => {
    const g = gw(u);
    return [[g.wb, g.belt], [g.wt, g.t - 0.03], [g.wt * 0.9, g.t], [0, g.t + 0.012]];
  }, false).forEach((g) => glass.add(g, "#ffffff"));

  // painted roof cap and pillars
  loft(samples(b - 0.01, c + 0.01, 8), z, (u) => {
    const g = gw(Math.min(c, Math.max(b, u)));
    return [[g.wt + 0.015, g.t - 0.035], [g.wt * 0.9, g.t + 0.022], [0, g.t + 0.038]];
  }).forEach((g) => body.add(g, "#ffffff"));
  for (const side of [-1, 1]) {
    const pillar = (u0: number, u1: number, r: number) => {
      const p = gw(u0), q = gw(u1);
      body.beam([side * (p.wb + 0.005), p.belt, z(u0)], [side * (q.wt + 0.005), q.t - 0.02, z(u1)], r, "#ffffff", 5);
    };
    pillar(a, b, 0.028);
    pillar(d, c, kind === "suv" || kind === "hatch" ? 0.045 : 0.035);
    const m = (b + c) / 2 + 0.01;
    pillar(m, m, 0.024);
  }
  if (kind === "hatch" || kind === "suv") {
    // painted tailgate below a shorter rear window
    loft(samples(d - (d - c) * 0.34, d, 5), z, (u) => {
      const g = gw(u);
      return [[g.wb + 0.012, g.belt], [g.wt + 0.014, g.t - 0.02], [g.wt * 0.9, g.t + 0.012], [0, g.t + 0.026]];
    }, false).forEach((g) => body.add(g, "#ffffff"));
  }
  // mirrors
  for (const side of [-1, 1]) {
    const u = a + 0.05;
    body.round(0.22, 0.13, 0.14, 0.04, "#ffffff", side * (hw(u) + 0.09), interp(S.belt, u) + 0.1, z(u));
  }

  const trim = new Builder();
  const head = new Builder();
  const tail = new Builder();
  const nose = interp(S.belt, 0.04), rearT = interp(S.belt, 0.98);
  for (const side of [-1, 1]) {
    head.round(0.34, 0.09, 0.08, 0.03, "#fff6d8", side * hw(0.02) * 0.62, nose - 0.1, z(0) + 0.015);
    tail.round(kind === "suv" ? 0.18 : 0.42, kind === "suv" ? 0.36 : 0.09, 0.08, 0.03, "#ff2a1f", side * hw(0.99) * 0.68, rearT - (kind === "suv" ? 0.22 : 0.07), z(1) - 0.012);
    // side skirt & door seam
    trim.box(0.06, 0.09, (S.rear - S.front) * S.L - arch * 2, "#17181a", side * hw(0.5) * 0.985, S.base + 0.05, z((S.front + S.rear) / 2));
    trim.box(0.012, 0.035, 0.17, "#111111", side * (hw(0.55) + 0.004), interp(S.belt, 0.55) - 0.14, z(0.57));
    trim.cyl(0.07, 0.07, 0.18, 10, "#2a2b2e", side * 0.45, S.base + 0.16, z(1) - 0.02, Math.PI / 2);
    // wheel wells
    for (const w of [S.front, S.rear]) trim.box(0.05, S.r * 1.5, S.r * 2.1, "#08090a", side * (S.W / 2 - 0.38), S.r + 0.1, z(w));
  }
  trim.round(S.W * 0.55, 0.16, 0.08, 0.03, "#15161a", 0, S.base + 0.22, z(0) + 0.02);
  trim.round(S.W * 0.85, 0.11, 0.14, 0.03, "#15161a", 0, S.base + 0.07, z(0) + 0.06);
  trim.round(S.W * 0.88, 0.16, 0.14, 0.03, "#15161a", 0, S.base + 0.13, z(1) - 0.05);
  if (kind === "super" || kind === "sports")
    for (const side of [-1, 1]) trim.box(0.04, 0.2, 0.55, "#0c0d0f", side * (hw(0.62) + 0.002), S.base + 0.3, z(0.63));

  if (stripes) {
    for (const x of [-0.2, 0.2]) {
      const seg = (u0: number, u1: number, y0: number, y1: number) => {
        const len = Math.hypot(z(u1) - z(u0), y1 - y0);
        trim.box(0.16, 0.012, len, "#f2ecdd", x, (y0 + y1) / 2 + 0.05, (z(u0) + z(u1)) / 2, -Math.atan2(y1 - y0, z(u1) - z(u0)));
      };
      const hoodUs = [0.04, ...S.belt.map((p) => p[0]).filter((u) => u > 0.04 && u < a), a];
      for (let i = 1; i < hoodUs.length; i++) seg(hoodUs[i - 1], hoodUs[i], interp(S.belt, hoodUs[i - 1]), interp(S.belt, hoodUs[i]));
      seg(b, c, S.roof, S.roof);
    }
  }
  return { body: body.build(), glass: glass.build(), trim: trim.build(), head: head.build(), tail: tail.build() };
}

/* ------------------------------------------------------------------ */
/* Wheels                                                              */
/* ------------------------------------------------------------------ */

function wheelGeometry(r: number, style: RimStyle, rimColor: string) {
  const b = new Builder();
  const profile = [[r * 0.64, -0.12], [r * 0.93, -0.135], [r, -0.09], [r, 0.09], [r * 0.93, 0.135], [r * 0.64, 0.12]].map(([x, y]) => new THREE.Vector2(x, y));
  b.add(new THREE.LatheGeometry(profile, 24), "#141416", 0, 0, 0, 0, 0, Math.PI / 2);
  b.cyl(r * 0.64, r * 0.64, 0.14, 24, "#2a2b2f", 0, 0, 0, 0, 0, Math.PI / 2);
  for (const face of [-1, 1]) {
    const x = face * 0.095;
    b.add(new THREE.TorusGeometry(r * 0.62, 0.022, 6, 24), rimColor, x, 0, 0, 0, Math.PI / 2);
    b.cyl(r * 0.17, r * 0.17, 0.05, 12, rimColor, x, 0, 0, 0, 0, Math.PI / 2);
    if (style === "steel") {
      b.cyl(r * 0.5, r * 0.55, 0.03, 20, rimColor, x * 0.85, 0, 0, 0, 0, Math.PI / 2);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        b.cyl(r * 0.07, r * 0.07, 0.04, 8, "#111111", x, Math.cos(a) * r * 0.36, Math.sin(a) * r * 0.36, 0, 0, Math.PI / 2);
      }
    } else {
      const n = style === "five" ? 5 : 11;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const g = new THREE.BoxGeometry(0.035, r * 0.55, style === "five" ? r * 0.17 : r * 0.06);
        g.translate(0, r * 0.34, 0);
        g.rotateX(a);
        b.add(g, rimColor, x, 0, 0);
      }
    }
  }
  return b.build();
}

/* ------------------------------------------------------------------ */
/* Player car                                                          */
/* ------------------------------------------------------------------ */

export interface CarModel {
  root: THREE.Group;
  chassis: THREE.Group; // pitches and rolls on the suspension
  upper: THREE.Object3D[]; // hidden in cockpit view
  wheels: { steer: THREE.Group; spin: THREE.Mesh; front: boolean }[];
  tailMat: THREE.MeshBasicMaterial;
  flames: THREE.Mesh[];
  eye: THREE.Vector3;
  radius: number;
  belt: number;
  dispose(): void;
}

let plateTex: THREE.Texture | null = null;
const plate = () =>
  (plateTex ??= canvasTexture(256, 80, (c) => {
    c.fillStyle = "#b32d25";
    c.fillRect(0, 0, 256, 80);
    c.strokeStyle = "#fff";
    c.lineWidth = 5;
    c.strokeRect(5, 5, 246, 70);
    c.fillStyle = "#fff";
    c.font = "bold 40px 'Noto Sans Devanagari', sans-serif";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText("बा २१ च ५०२५", 128, 42);
  }));

export function buildCar(kind: BodyKind, cust: Customization): CarModel {
  const S = SHAPES[kind];
  const g = carGeometry(kind, cust.stripes);
  const paintMat = new THREE.MeshStandardMaterial({ color: cust.paint, metalness: 0.45, roughness: 0.32, side: THREE.DoubleSide });
  const glassMat = new THREE.MeshStandardMaterial({ color: cust.tint ? "#07090c" : "#26404f", metalness: 0.85, roughness: 0.08, side: THREE.DoubleSide });
  const trimMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
  const headMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const tailMat = new THREE.MeshBasicMaterial({ vertexColors: true, color: "#8a8a8a" });

  const root = new THREE.Group();
  const chassis = new THREE.Group();
  root.add(chassis, blobShadow(S.W, S.L));
  const body = new THREE.Mesh(g.body, paintMat);
  const glass = new THREE.Mesh(g.glass, glassMat);
  const trim = new THREE.Mesh(g.trim, trimMat);
  body.castShadow = glass.castShadow = true;
  chassis.add(body, glass, trim, new THREE.Mesh(g.head, headMat), new THREE.Mesh(g.tail, tailMat));

  const z = (u: number) => (u - 0.5) * S.L;
  const plateGeo = new THREE.PlaneGeometry(0.52, 0.16);
  const plateMat = new THREE.MeshBasicMaterial({ map: plate() });
  const rear = new THREE.Mesh(plateGeo, plateMat);
  rear.position.set(0, interp(S.belt, 0.98) - 0.24, z(1) + 0.012);
  chassis.add(rear);

  // accessories (rebuilt with the model)
  const acc = new Builder();
  const paintAcc = new Builder();
  const deck = interp(S.belt, 0.96);
  const hatchLike = kind === "hatch" || kind === "suv";
  const spoilerY = hatchLike ? S.roof : deck;
  const spoilerZ = hatchLike ? z(S.cabin[2] + 0.02) : z(0.95);
  if (cust.spoiler === "lip") paintAcc.box(S.W * 0.78, 0.05, 0.18, "#fff", 0, spoilerY + 0.04, spoilerZ, -0.25);
  if (cust.spoiler === "wing") {
    paintAcc.round(S.W * 0.86, 0.05, 0.3, 0.02, "#fff", 0, spoilerY + 0.2, spoilerZ);
    for (const x of [-0.55, 0.55]) acc.box(0.05, 0.22, 0.12, "#111", x, spoilerY + 0.09, spoilerZ);
  }
  if (cust.spoiler === "gt") {
    acc.round(S.W * 0.98, 0.04, 0.34, 0.015, "#141518", 0, spoilerY + 0.36, spoilerZ + 0.05);
    for (const x of [-0.62, 0.62]) acc.box(0.04, 0.4, 0.1, "#141518", x, spoilerY + 0.17, spoilerZ);
    for (const x of [-S.W * 0.5, S.W * 0.5]) paintAcc.box(0.03, 0.2, 0.42, "#fff", x, spoilerY + 0.34, spoilerZ + 0.05);
  }
  if (cust.roofRack) {
    const u0 = S.cabin[1] + 0.02, u1 = S.cabin[2] - 0.02, y = S.roof + 0.11;
    for (const x of [-0.56, 0.56]) acc.beam([x, y, z(u0)], [x, y, z(u1)], 0.025, "#222");
    for (const u of [u0, (u0 + u1) / 2, u1]) acc.beam([-0.56, y, z(u)], [0.56, y, z(u)], 0.025, "#222");
    for (const x of [-0.56, 0.56]) for (const u of [u0, u1]) acc.beam([x, y, z(u)], [x, S.roof, z(u)], 0.02, "#222");
    acc.round(0.75, 0.2, Math.min(0.8, (u1 - u0) * S.L * 0.7), 0.07, "#6d5a3c", 0, y + 0.12, z((u0 + u1) / 2));
  }
  const accMesh = new THREE.Mesh(acc.parts.length ? acc.build() : new THREE.BufferGeometry(), trimMat);
  const accPaint = new THREE.Mesh(paintAcc.parts.length ? paintAcc.build() : new THREE.BufferGeometry(), paintMat);
  chassis.add(accMesh, accPaint);

  const wg = wheelGeometry(S.r, cust.rim, cust.rimColor);
  const wheelMat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.35, roughness: 0.5 });
  const wheels: CarModel["wheels"] = [];
  for (const front of [true, false])
    for (const side of [-1, 1]) {
      const steer = new THREE.Group();
      const spin = new THREE.Mesh(wg, wheelMat);
      spin.castShadow = true;
      steer.position.set(side * (S.W / 2 - 0.12), S.r, z(front ? S.front : S.rear));
      steer.add(spin);
      root.add(steer);
      wheels.push({ steer, spin, front });
    }

  const flameMat = new THREE.MeshBasicMaterial({ color: "#7fc4ff", transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  const flameGeo = new THREE.ConeGeometry(0.075, 0.8, 8, 1, true);
  flameGeo.rotateX(Math.PI / 2);
  flameGeo.translate(0, 0, 0.4);
  const flames = [-0.45, 0.45].map((x) => {
    const f = new THREE.Mesh(flameGeo, flameMat);
    f.position.set(x, S.base + 0.16, z(1) + 0.05);
    f.visible = false;
    chassis.add(f);
    return f;
  });

  return {
    root, chassis, wheels, tailMat, flames,
    upper: [body, glass, accMesh, accPaint, rear, trim],
    // Nepal drives on the left, so the driver sits on the right
    eye: new THREE.Vector3(0.36, S.roof - 0.2, z(S.cabin[1]) + 0.22),
    radius: S.r,
    belt: interp(S.belt, S.cabin[0]),
    dispose() {
      root.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          (o.material as THREE.Material).dispose();
        }
      });
    },
  };
}

/** Bonnet shown from the cockpit (the exterior shell is hidden so it can't block the view). */
export function buildBonnet(kind: BodyKind, color: string) {
  const S = SHAPES[kind];
  const z = (u: number) => (u - 0.5) * S.L;
  const us = samples(0.01, S.cabin[0], 10, S.belt.map((p) => p[0]));
  const strips = loft(us, z, (u) => {
    const w = (S.W / 2) * interp(S.plan, u), t = interp(S.belt, u);
    return [[w, t - 0.3], [w * 0.97, t - 0.04], [w * 0.82, t + 0.01], [w * 0.4, t + 0.015], [0, t + 0.045]];
  }, false);
  const b = new Builder();
  strips.forEach((g) => b.add(g, "#fff"));
  return new THREE.Mesh(b.build(), new THREE.MeshStandardMaterial({ color, metalness: 0.45, roughness: 0.32, side: THREE.DoubleSide }));
}

/* ------------------------------------------------------------------ */
/* Traffic                                                             */
/* ------------------------------------------------------------------ */

const PALETTE: Record<VehicleType, string[]> = {
  car: ["#b9bcc0", "#8e2f2a", "#27455f", "#e6e2d8", "#33363b", "#4a6b55", "#a8793a"],
  taxi: ["#e3b23c"],
  suv: ["#e6e2d8", "#2f3236", "#6b2b2b", "#455a47", "#8a8f94"],
  micro: ["#e9e6dc", "#c9d4da", "#d9cfa8"],
  bus: ["#2f6f9f", "#b84a32", "#2e7d5b", "#c98a2b", "#7a3f74"],
  truck: ["#c2452d", "#2d5c9c", "#d78b28", "#3d7a4a"],
  bike: ["#1f2023", "#9c2f27", "#2a4d8f"],
};

interface TrafficGeo { paint: THREE.BufferGeometry; detail: THREE.BufferGeometry; glow: THREE.BufferGeometry; }
const cache = new Map<VehicleType, TrafficGeo>();

function wheels(b: Builder, wid: number, r: number, zs: number[]) {
  for (const z of zs)
    for (const s of [-1, 1]) {
      b.cyl(r, r, 0.26, 14, "#131315", s * (wid / 2 - 0.13), r, z, 0, 0, Math.PI / 2);
      b.cyl(r * 0.55, r * 0.55, 0.28, 8, "#b8b9b4", s * (wid / 2 - 0.13), r, z, 0, 0, Math.PI / 2);
    }
}

function trafficGeo(type: VehicleType): TrafficGeo {
  const hit = cache.get(type);
  if (hit) return hit;
  const { len: L, wid: W } = TRAFFIC_SIZE[type];
  const p = new Builder(), d = new Builder(), g = new Builder();
  const lamps = (y: number, wid = W) => {
    for (const s of [-1, 1]) {
      g.box(0.24, 0.12, 0.05, "#fff1c4", s * wid * 0.32, y, -L / 2 - 0.02);
      g.box(0.22, 0.14, 0.05, "#e0231a", s * wid * 0.36, y + 0.05, L / 2 + 0.02);
    }
  };
  const glassCol = "#1c2c38";

  if (type === "car" || type === "taxi" || type === "suv") {
    const kind: BodyKind = type === "suv" ? "suv" : type === "taxi" ? "hatch" : "sedan";
    const S = SHAPES[kind];
    const cg = carGeometry(kind, false);
    const sx = W / S.W, sz = L / S.L;
    for (const geo of [cg.body, cg.glass, cg.trim, cg.head, cg.tail]) geo.scale(sx, 1, sz);
    p.parts.push(cg.body);
    d.parts.push(paint(cg.glass, glassCol), cg.trim);
    g.parts.push(cg.head, cg.tail);
    wheels(d, W, S.r, [(S.front - 0.5) * L, (S.rear - 0.5) * L]);
    if (type === "taxi") {
      g.box(0.5, 0.16, 0.22, "#fff3b0", 0, S.roof + 0.12, 0.2);
      d.box(W * 1.01, 0.09, L * 0.5, "#1d1d1f", 0, 0.7, 0);
    }
  } else if (type === "micro") {
    p.round(W, 1.55, L * 0.86, 0.22, "#fff", 0, 1.32, L * 0.07);
    p.round(W * 0.98, 0.8, L * 0.2, 0.2, "#fff", 0, 0.92, -L * 0.4);
    d.box(W * 1.01, 0.55, L * 0.72, glassCol, 0, 1.65, L * 0.08);
    d.box(W * 0.88, 0.7, 0.06, glassCol, 0, 1.6, -L * 0.365);
    d.box(W * 0.85, 0.55, 0.05, glassCol, 0, 1.65, L / 2 + 0.005);
    d.box(W * 1.015, 0.1, L * 0.86, "#2f6f9f", 0, 1.22, L * 0.07);
    for (const z of [-0.2, 0.05, 0.28]) p.box(W * 1.02, 0.56, 0.08, "#fff", 0, 1.65, z * L);
    d.box(W * 0.7, 0.08, L * 0.5, "#333", 0, 2.16, L * 0.1);
    d.round(W * 0.6, 0.3, 1, 0.1, "#73624a", 0, 2.33, L * 0.12);
    wheels(d, W, 0.34, [-L * 0.32, L * 0.32]);
    lamps(0.82);
  } else if (type === "bus") {
    p.round(W, 2.3, L, 0.24, "#fff", 0, 1.75, 0);
    d.box(W * 1.01, 0.85, L * 0.9, glassCol, 0, 2.12, 0.1);
    for (let z = -L * 0.45; z <= L * 0.46; z += L * 0.15) p.box(W * 1.02, 0.86, 0.12, "#fff", 0, 2.12, z);
    d.box(W * 0.9, 1.1, 0.06, glassCol, 0, 2.05, -L / 2 - 0.005);
    d.box(W * 0.85, 0.75, 0.06, glassCol, 0, 2.2, L / 2 + 0.005);
    d.box(W * 1.015, 0.16, L * 0.98, "#f1e7cc", 0, 1.45, 0);
    d.box(W * 1.016, 0.08, L * 0.98, "#d9822b", 0, 1.28, 0);
    // roof rack with luggage, a highway staple
    for (const x of [-0.95, 0.95]) d.box(0.06, 0.25, L * 0.8, "#333", x, 3.0, 0.3);
    d.round(1.1, 0.4, 1.3, 0.12, "#8a6b45", -0.2, 3.08, -1);
    d.round(1.3, 0.3, 1.6, 0.1, "#3d6a8a", 0.15, 3.04, 1);
    d.round(0.7, 0.45, 0.8, 0.12, "#a8453a", 0.1, 3.1, 2.6);
    wheels(d, W, 0.5, [-L * 0.34, L * 0.3]);
    lamps(0.9);
  } else if (type === "truck") {
    p.round(W, 2.0, 2.2, 0.22, "#fff", 0, 1.65, -L / 2 + 1.1);
    d.box(W * 0.9, 0.8, 0.06, glassCol, 0, 2.05, -L / 2 - 0.005);
    d.box(W * 1.01, 0.7, 1.1, glassCol, 0, 2.08, -L / 2 + 0.9);
    d.box(W * 1.02, 0.28, 0.5, "#f1d25a", 0, 2.75, -L / 2 + 0.3);
    d.box(W * 0.6, 0.3, L * 0.8, "#1a1b1d", 0, 0.8, 0.3);
    // painted cargo bed with tarpaulin
    p.box(W, 0.9, L - 2.5, "#fff", 0, 1.45, 1.2);
    d.box(W * 1.02, 0.12, L - 2.5, "#f1d25a", 0, 1.75, 1.2);
    d.box(W * 1.015, 0.1, L - 2.5, "#2b6e54", 0, 1.2, 1.2);
    d.round(W * 0.96, 1.0, L - 2.7, 0.3, "#3f6b56", 0, 2.35, 1.2);
    for (let z = -0.8; z < 3; z += 0.9) d.box(W * 0.98, 1.0, 0.05, "#2d4f3f", 0, 2.34, z);
    d.box(W * 0.8, 0.35, 0.04, "#f1e7cc", 0, 1.45, L / 2 + 0.01); // "horn please" board
    d.box(W * 0.55, 0.08, 0.05, "#b32d25", 0, 1.45, L / 2 + 0.035);
    wheels(d, W, 0.52, [-L / 2 + 1, L * 0.18, L * 0.36]);
    lamps(0.95);
  } else {
    // motorcycle and rider
    for (const z of [-0.7, 0.7]) {
      d.add(new THREE.TorusGeometry(0.28, 0.07, 8, 16), "#111", 0, 0.34, z, 0, Math.PI / 2);
      d.cyl(0.08, 0.08, 0.1, 8, "#999", 0, 0.34, z, 0, 0, Math.PI / 2);
    }
    p.round(0.32, 0.32, 0.8, 0.12, "#fff", 0, 0.72, -0.15);
    d.box(0.28, 0.12, 0.6, "#151515", 0, 0.82, 0.38);
    d.beam([0, 0.34, -0.7], [0, 1.05, -0.45], 0.05, "#888");
    d.beam([-0.33, 1.05, -0.45], [0.33, 1.05, -0.45], 0.03, "#222");
    d.round(0.42, 0.6, 0.28, 0.12, "#4a5560", 0, 1.22, 0.12);
    for (const s of [-1, 1]) {
      d.beam([s * 0.22, 1.42, 0.1], [s * 0.28, 1.07, -0.42], 0.06, "#4a5560");
      d.beam([s * 0.14, 0.95, 0.2], [s * 0.2, 0.75, -0.25], 0.09, "#2b3038");
      d.beam([s * 0.2, 0.75, -0.25], [s * 0.2, 0.35, -0.2], 0.07, "#2b3038");
    }
    p.ball(0.2, "#fff", 0, 1.74, 0.05, 2);
    d.box(0.26, 0.1, 0.1, glassCol, 0, 1.76, -0.13);
    g.box(0.16, 0.14, 0.06, "#fff1c4", 0, 0.9, -0.62);
    g.box(0.12, 0.08, 0.05, "#e0231a", 0, 0.82, 0.72);
  }
  const out = { paint: p.build(), detail: d.build(), glow: g.build() };
  cache.set(type, out);
  return out;
}

export interface TrafficModel { root: THREE.Group; paintMat: THREE.MeshStandardMaterial; blinkers: [THREE.Object3D, THREE.Object3D]; type: VehicleType; }

const detailMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true });
const blinkMat = new THREE.MeshBasicMaterial({ color: "#ffb11f" });
const blinkGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);

export function buildTraffic(type: VehicleType): TrafficModel {
  const g = trafficGeo(type);
  const { len, wid } = TRAFFIC_SIZE[type];
  const root = new THREE.Group();
  const paintMat = new THREE.MeshStandardMaterial({ metalness: 0.25, roughness: 0.45, side: THREE.DoubleSide });
  const body = new THREE.Mesh(g.paint, paintMat);
  body.castShadow = true;
  root.add(body, new THREE.Mesh(g.detail, detailMat), new THREE.Mesh(g.glow, glowMat), blobShadow(wid, len));
  const blinkers = [-1, 1].map((s) => {
    const group = new THREE.Group();
    for (const z of [-len / 2, len / 2]) {
      const m = new THREE.Mesh(blinkGeo, blinkMat);
      m.position.set((s * wid) / 2, type === "bike" ? 0.85 : 0.95, z * 0.97);
      group.add(m);
    }
    group.visible = false;
    root.add(group);
    return group;
  }) as unknown as [THREE.Object3D, THREE.Object3D];
  return { root, paintMat, blinkers, type };
}

export const trafficColor = (type: VehicleType, n: number) => PALETTE[type][n % PALETTE[type].length];
