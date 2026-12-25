import * as THREE from "three";
import { Builder, canvasTexture } from "./geo";

/** A scenery prototype: lit geometry plus optional self-illuminated parts (windows, lamps). */
export interface Proto { solid: THREE.BufferGeometry; glow?: THREE.BufferGeometry; }

const cache = new Map<string, Proto>();

function make(fn: (b: Builder, g: Builder) => void): Proto {
  const b = new Builder(), g = new Builder();
  fn(b, g);
  return { solid: b.build(), glow: g.parts.length ? g.build() : undefined };
}

const FLAG_COLORS = ["#2f66b0", "#f2efe4", "#c53a2e", "#2f8a53", "#e5b72f"];

/** hipped roof: a 4-sided pyramid stretched to a rectangle */
function hipRoof(b: Builder, w: number, d: number, h: number, color: string, y: number) {
  const g = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4);
  g.rotateY(Math.PI / 4);
  g.scale(w, h, d);
  b.add(g, color, 0, y + h / 2, 0);
}

const defs: Record<string, (b: Builder, g: Builder) => void> = {
  // Newari house: brick, carved dark windows, tiled roof. Faces +x.
  newari: (b, g) => {
    b.box(6, 8.4, 7, "#9d5038", 0, 4.2, 0);
    for (const y of [2.9, 5.6]) b.box(6.3, 0.22, 7.3, "#4b2e22", 0, y, 0);
    for (const y of [4.2, 6.9])
      for (const z of [-2.2, 0, 2.2]) {
        b.box(0.18, 1.45, 1.45, "#3b2418", 3.03, y, z);
        g.box(0.1, 0.85, 0.85, "#c9a96a", 3.12, y, z);
        b.box(0.06, 0.9, 0.08, "#3b2418", 3.18, y, z);
      }
    b.box(0.15, 2.2, 1.6, "#3b2418", 3.05, 1.1, -1.9);
    g.box(0.1, 1.8, 2.6, "#e8c98a", 3.06, 1, 1.3);
    b.box(1.1, 0.12, 3.4, "#2e7d6b", 3.4, 2.35, 1.3, 0, 0, -0.3);
    hipRoof(b, 8.2, 9.4, 2.1, "#7a3526", 8.4);
    b.box(6.4, 0.25, 7.5, "#4b2e22", 0, 8.45, 0);
  },
  modern: (b, g) => {
    b.box(7, 13, 8, "#c9c2b4", 0, 6.5, 0);
    for (let y = 2.2; y < 13; y += 2.6) {
      g.box(0.08, 1.3, 6.8, "#7fa3b5", 3.53, y, 0);
      b.box(1, 0.18, 8.2, "#8b8479", 3.6, y - 0.95, 0);
      for (const z of [-2.3, 0, 2.3]) b.box(0.12, 1.3, 0.14, "#e7e1d3", 3.58, y, z);
    }
    b.cyl(0.8, 0.8, 1.4, 12, "#2a2b2e", -1, 14, 2);
    b.box(7.4, 0.5, 8.4, "#8b8479", 0, 13.2, 0);
  },
  // concrete block in cheerful paint, the valley staple
  townhouse: (b, g) => {
    b.box(5.5, 9, 6, "#d2a44b", 0, 4.5, 0);
    b.box(5.7, 0.3, 6.2, "#8c4a3a", 0, 3, 0);
    b.box(5.7, 0.3, 6.2, "#8c4a3a", 0, 6, 0);
    for (const y of [4.5, 7.4]) for (const z of [-1.5, 1.5]) g.box(0.1, 1.3, 1.5, "#8fb0bd", 2.8, y, z);
    g.box(0.1, 1.9, 4.2, "#f0d59a", 2.8, 1.1, 0);
    b.box(0.3, 0.8, 5, "#2f4b63", 2.9, 2.45, 0);
    for (const z of [-2.8, 2.8]) b.cyl(0.08, 0.08, 1.4, 6, "#555", 2, 9.7, z);
    b.cyl(0.6, 0.6, 1, 10, "#2a2b2e", -1, 9.6, 0);
  },
  pagoda: (b, g) => {
    for (let i = 0; i < 3; i++) b.box(12 - i * 1.6, 0.6, 12 - i * 1.6, "#a89c8a", 0, 0.3 + i * 0.6, 0);
    const tier = (w: number, y: number, h: number) => {
      b.box(w * 0.55, h, w * 0.55, "#8f4330", 0, y + h / 2, 0);
      g.box(0.1, h * 0.5, w * 0.2, "#e0b25a", w * 0.28, y + h / 2, 0);
      g.box(w * 0.2, h * 0.5, 0.1, "#e0b25a", 0, y + h / 2, w * 0.28);
      b.box(w * 1.02, 0.18, w * 1.02, "#4b2e22", 0, y + h, 0);
      hipRoof(b, w, w, w * 0.22, "#5e2c22", y + h);
    };
    tier(10.5, 1.8, 3.2);
    tier(7.6, 6.6, 2.2);
    tier(5, 10, 1.8);
    b.cone(0.5, 2.2, 8, "#d9a93a", 0, 13.6, 0);
    b.ball(0.45, "#d9a93a", 0, 14.8, 0, 1);
  },
  stupa: (b) => {
    for (let i = 0; i < 3; i++) b.box(20 - i * 3, 1.1, 20 - i * 3, "#e9e4d8", 0, 0.55 + i * 1.1, 0);
    const dome = new THREE.SphereGeometry(6.4, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2);
    b.add(dome, "#f3efe4", 0, 3.3, 0);
    b.box(3, 2.4, 3, "#d9a93a", 0, 10.8, 0);
    for (const s of [-1, 1]) {
      // the Buddha eyes
      b.box(0.05, 0.3, 0.85, "#2b3f7a", 1.53 * s, 11.1, -0.65);
      b.box(0.05, 0.3, 0.85, "#2b3f7a", 1.53 * s, 11.1, 0.65);
      b.box(0.85, 0.3, 0.05, "#2b3f7a", -0.65, 11.1, 1.53 * s);
      b.box(0.85, 0.3, 0.05, "#2b3f7a", 0.65, 11.1, 1.53 * s);
    }
    for (let i = 0; i < 9; i++) b.box(2.6 - i * 0.24, 0.34, 2.6 - i * 0.24, "#d9a93a", 0, 12.3 + i * 0.4, 0);
    b.cone(0.6, 1.8, 8, "#d9a93a", 0, 16.6, 0);
  },
  streetlight: (b, g) => {
    b.cyl(0.09, 0.14, 7, 6, "#4a4d50", 0, 3.5, 0);
    b.box(1.6, 0.1, 0.1, "#4a4d50", 0.75, 7, 0);
    g.box(0.55, 0.14, 0.3, "#ffe2a0", 1.5, 6.92, 0);
  },
  pole: (b) => {
    b.cyl(0.12, 0.16, 8, 6, "#6d655b", 0, 4, 0);
    b.box(1.5, 0.1, 0.1, "#333", 0, 7.6, 0);
    for (const x of [-0.6, 0, 0.6]) b.box(0.02, 0.02, 25, "#222", x, 7.7, 0);
    b.box(0.4, 0.6, 0.35, "#333", 0.2, 6.4, 0);
  },
  pine: (b) => {
    b.cyl(0.18, 0.28, 2, 6, "#5a4330", 0, 1, 0);
    b.cone(2, 3, 8, "#2f5940", 0, 2.8, 0);
    b.cone(1.6, 2.6, 8, "#366448", 0, 4.3, 0);
    b.cone(1.1, 2.3, 8, "#3d6e50", 0, 5.8, 0);
  },
  snowpine: (b) => {
    b.cyl(0.18, 0.28, 2, 6, "#4a3a2c", 0, 1, 0);
    for (const [r, h, y] of [[2, 3, 2.8], [1.55, 2.5, 4.3], [1.05, 2.2, 5.8]]) {
      b.cone(r, h, 8, "#2a4a3c", 0, y, 0);
      b.cone(r * 0.62, h * 0.55, 8, "#eef3f6", 0, y + h * 0.25, 0);
    }
  },
  tree: (b) => {
    b.cyl(0.2, 0.34, 3, 6, "#6b4c33", 0, 1.5, 0);
    b.ball(1.9, "#4f7a35", 0, 4.1, 0, 1, 0.9);
    b.ball(1.3, "#5d8a3c", 1.1, 3.4, 0.5, 1);
    b.ball(1.2, "#456f30", -1, 3.6, -0.4, 1);
  },
  sal: (b) => {
    b.cyl(0.18, 0.3, 6, 6, "#77604a", 0, 3, 0);
    b.ball(1.7, "#476f2f", 0, 6.8, 0, 1, 1.3);
    b.ball(1.1, "#58823a", 0.8, 5.6, 0.3, 1);
  },
  rhododendron: (b) => {
    b.cyl(0.14, 0.22, 1.6, 5, "#6b4c33", 0, 0.8, 0);
    b.ball(1.3, "#3f6b35", 0, 2.1, 0, 1, 0.85);
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4, y = -0.4 + (i % 5) * 0.28;
      b.ball(0.24, "#c8283a", Math.cos(a) * 1.15, 2.2 + y, Math.sin(a) * 1.15);
    }
  },
  banana: (b) => {
    b.cyl(0.12, 0.18, 2.4, 6, "#7d8a48", 0, 1.2, 0);
    for (let i = 0; i < 7; i++) {
      const leaf = new THREE.ConeGeometry(0.45, 2.2, 4);
      leaf.scale(1, 1, 0.12);
      leaf.translate(0, 1.1, 0);
      leaf.rotateZ(0.8 + (i % 3) * 0.2);
      leaf.rotateY((i / 7) * Math.PI * 2);
      b.add(leaf, i % 2 ? "#5f9138" : "#73a545", 0, 2.3, 0);
    }
  },
  bush: (b) => {
    b.ball(0.7, "#557a36", 0, 0.35, 0, 0, 0.75);
    b.ball(0.45, "#668a3f", 0.6, 0.25, 0.3, 0, 0.8);
  },
  rock: (b) => {
    b.ball(1.3, "#7d7770", 0, 0.45, 0, 0, 0.7);
    b.ball(0.7, "#6d675f", 1, 0.2, 0.5, 0, 0.8);
  },
  snowrock: (b) => {
    b.ball(1.5, "#6f737a", 0, 0.5, 0, 0, 0.8);
    b.ball(1.05, "#eef2f5", 0, 1.15, 0, 0, 0.5);
  },
  teahouse: (b, g) => {
    b.box(5, 3, 7, "#d8cbb0", 0, 1.5, 0);
    b.box(5.1, 0.8, 7.1, "#8c4a3a", 0, 0.4, 0);
    hipRoof(b, 6.4, 8.4, 1.6, "#3d6a8a", 3);
    g.box(0.1, 1.3, 2.4, "#f3cf85", 2.52, 1.4, 1.4);
    b.box(0.1, 2, 1.2, "#4b2e22", 2.53, 1.4, -1.6);
    b.box(1.6, 0.1, 7, "#c53a2e", 3.3, 2.6, 0, 0, 0, -0.2);
    for (const z of [-3.2, 3.2]) b.cyl(0.06, 0.06, 2.4, 6, "#4b2e22", 3.9, 1.2, z);
    b.box(0.8, 0.5, 2.5, "#7a5a3a", 3.4, 0.55, 0);
  },
  stonehouse: (b, g) => {
    b.box(4.6, 3.2, 6, "#8a8278", 0, 1.6, 0);
    hipRoof(b, 5.8, 7.4, 1.5, "#3f4c5c", 3.2);
    hipRoof(b, 4.4, 5.6, 1.1, "#eef2f5", 3.65);
    for (const z of [-1.6, 1.6]) g.box(0.1, 0.8, 0.9, "#f3cf85", 2.33, 1.8, z);
    b.box(0.1, 1.9, 1, "#4b2e22", 2.33, 0.95, 0);
  },
  hut: (b, g) => {
    b.box(4.5, 2.6, 6, "#c79a6a", 0, 1.3, 0);
    b.box(4.6, 0.7, 6.1, "#a5523a", 0, 0.35, 0);
    hipRoof(b, 6.4, 8, 2.2, "#c2a14e", 2.6);
    g.box(0.1, 0.8, 0.9, "#f3cf85", 2.28, 1.5, 1.6);
    b.box(0.1, 1.8, 1, "#4b2e22", 2.28, 0.9, -0.6);
  },
  chorten: (b) => {
    b.box(2.4, 0.5, 2.4, "#e9e4d8", 0, 0.25, 0);
    b.box(1.8, 0.5, 1.8, "#e9e4d8", 0, 0.75, 0);
    b.add(new THREE.SphereGeometry(0.85, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), "#f3efe4", 0, 1, 0);
    b.box(0.6, 0.45, 0.6, "#d9a93a", 0, 2.05, 0);
    b.cone(0.32, 0.9, 8, "#d9a93a", 0, 2.7, 0);
  },
  // prayer flags strung along the verge
  flags: (b) => {
    for (const z of [-6, 6]) b.cyl(0.07, 0.09, 4.6, 6, "#7a5a3a", 0, 2.3, z);
    for (let i = 0; i < 17; i++) {
      const z = -5.6 + i * 0.7;
      const sag = 4.45 - 0.9 * (1 - (z / 6) ** 2);
      b.box(0.03, 0.42, 0.48, FLAG_COLORS[i % 5], 0, sag - 0.2, z);
    }
  },
  paddy: (b) => {
    for (let x = -5; x <= 5; x += 1.65)
      for (let z = -5; z <= 5; z += 1.65) b.cone(0.22, 0.6, 4, (x + z) % 2.5 ? "#8db843" : "#a3c653", x, 0.28, z);
  },
  mustard: (b) => {
    for (let x = -5; x <= 5; x += 1.25)
      for (let z = -5; z <= 5; z += 1.25) {
        b.cone(0.25, 0.5, 4, "#6f8f36", x, 0.22, z);
        b.ball(0.28, "#e8c52f", x, 0.58, z, 0, 0.55);
      }
  },
  pond: (b) => {
    b.cyl(6, 6, 0.1, 18, "#4f8aa0", 0, 0.06, 0);
    b.add(new THREE.TorusGeometry(6.1, 0.35, 5, 18), "#8a7350", 0, 0.1, 0, Math.PI / 2);
  },
  // tunnel light strip segment
  tunnellamp: (_b, g) => {
    g.box(0.3, 0.12, 2.2, "#ffd08a", 0, 0, 0);
  },
  cone: (b, g) => {
    b.box(0.5, 0.06, 0.5, "#222", 0, 0.03, 0);
    b.cone(0.2, 0.75, 10, "#e2691f", 0, 0.42, 0);
    g.cyl(0.11, 0.135, 0.13, 10, "#f4efe2", 0, 0.42, 0);
  },
};

export function proto(name: string): Proto {
  let p = cache.get(name);
  if (!p) cache.set(name, (p = make(defs[name])));
  return p;
}

const signCache = new Map<string, THREE.Mesh>();
/** Blue highway sign with Nepali and English text. */
export function roadSign(nepali: string, english: string) {
  const key = nepali + english;
  let m = signCache.get(key);
  if (!m) {
    const tex = canvasTexture(512, 256, (c) => {
      c.fillStyle = "#1d5a96";
      c.fillRect(0, 0, 512, 256);
      c.strokeStyle = "#f4efe2";
      c.lineWidth = 10;
      c.strokeRect(14, 14, 484, 228);
      c.fillStyle = "#f4efe2";
      c.textAlign = "center";
      c.font = "bold 74px 'Noto Sans Devanagari', sans-serif";
      c.fillText(nepali, 256, 112, 460);
      c.font = "600 46px Barlow, sans-serif";
      c.fillText(english, 256, 195, 460);
    });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 2.2), new THREE.MeshLambertMaterial({ map: tex, emissive: "#ffffff", emissiveMap: tex, emissiveIntensity: 0.25 }));
    face.position.y = 4;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 3, 0.16), new THREE.MeshLambertMaterial({ color: "#6a6e72" }));
    post.position.set(0, 1.5, -0.06);
    m = new THREE.Mesh();
    m.add(face, post);
    signCache.set(key, m);
  }
  return m.clone();
}
