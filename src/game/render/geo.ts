import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

const tmpColor = new THREE.Color();

/** Normalise any geometry to non-indexed position/normal/color so parts can be merged. */
export function paint(g: THREE.BufferGeometry, color: THREE.ColorRepresentation) {
  const out = g.index ? g.toNonIndexed() : g;
  if (out !== g) g.dispose();
  out.deleteAttribute("uv");
  if (!out.getAttribute("normal")) out.computeVertexNormals();
  tmpColor.set(color);
  const n = out.getAttribute("position").count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.set([tmpColor.r, tmpColor.g, tmpColor.b], i * 3);
  out.setAttribute("color", new THREE.BufferAttribute(c, 3));
  return out;
}

/** Accumulates coloured primitives and bakes them into one geometry (one draw call). */
export class Builder {
  parts: THREE.BufferGeometry[] = [];

  add(g: THREE.BufferGeometry, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const p = paint(g, color);
    if (rx) p.rotateX(rx);
    if (ry) p.rotateY(ry);
    if (rz) p.rotateZ(rz);
    p.translate(x, y, z);
    this.parts.push(p);
    return this;
  }
  box(w: number, h: number, d: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    return this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz);
  }
  round(w: number, h: number, d: number, r: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0) {
    return this.add(new RoundedBoxGeometry(w, h, d, 2, r), color, x, y, z);
  }
  cyl(rt: number, rb: number, h: number, seg: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    return this.add(new THREE.CylinderGeometry(rt, rb, h, seg), color, x, y, z, rx, ry, rz);
  }
  cone(r: number, h: number, seg: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0, ry = 0) {
    return this.add(new THREE.ConeGeometry(r, h, seg), color, x, y, z, 0, ry, 0);
  }
  ball(r: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0, detail = 0, sy = 1) {
    const g = new THREE.IcosahedronGeometry(r, detail);
    g.scale(1, sy, 1);
    return this.add(g, color, x, y, z);
  }
  /** cylinder stretched between two points */
  beam(a: [number, number, number], b: [number, number, number], r: number, color: THREE.ColorRepresentation, seg = 6) {
    const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
    const d = vb.clone().sub(va);
    const g = new THREE.CylinderGeometry(r, r, d.length(), seg);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    const m = va.add(vb).multiplyScalar(0.5);
    return this.add(g, color, m.x, m.y, m.z);
  }
  build(): THREE.BufferGeometry {
    if (!this.parts.length) return new THREE.BufferGeometry();
    const g = mergeGeometries(this.parts, false)!;
    this.parts.forEach((p) => p.dispose());
    this.parts = [];
    return g;
  }
}

export function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  draw(cv.getContext("2d")!);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

let blobTex: THREE.Texture | null = null;
export function blobShadow(w: number, l: number) {
  blobTex ??= canvasTexture(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 8, 32, 32, 32);
    g.addColorStop(0, "rgba(0,0,0,0.6)");
    g.addColorStop(0.65, "rgba(0,0,0,0.35)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
  });
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w * 1.5, l * 1.25),
    new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.04;
  m.renderOrder = 1;
  return m;
}
