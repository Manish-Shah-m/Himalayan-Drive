import * as THREE from "three";
import { Builder, canvasTexture } from "./geo";
import type { CarModel } from "./vehicles";

export interface Cockpit {
  group: THREE.Group;
  wheel: THREE.Group;
  draw(kmh: number, nitro: number, health: number, maxKmh: number): void;
  dispose(): void;
}

/** Right-hand-drive interior built around the driver's eye point. */
export function buildCockpit(car: CarModel): Cockpit {
  const group = new THREE.Group();
  const e = car.eye;
  group.position.copy(e); // everything below is relative to the driver's eyes

  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: "#ffffff", emissiveIntensity: 0.012 });
  const b = new Builder();
  const cx = -e.x; // centre line of the car
  const dashY = -0.34;
  // dashboard
  b.round(1.66, 0.2, 0.42, 0.08, "#1d1e21", cx, dashY - 0.08, -0.74);
  b.round(1.66, 0.34, 0.16, 0.05, "#26272b", cx, dashY - 0.3, -0.6);
  b.box(1.6, 0.014, 0.02, "#d9822b", cx, dashY - 0.13, -0.515);
  b.round(0.46, 0.085, 0.24, 0.035, "#17181b", 0, dashY + 0.035, -0.73); // instrument hood
  b.round(0.3, 0.2, 0.05, 0.02, "#0d0e10", cx + 0.05, dashY - 0.14, -0.52); // centre screen
  b.box(0.26, 0.15, 0.01, "#2f6d74", cx + 0.05, dashY - 0.14, -0.49);
  for (const x of [cx - 0.55, cx - 0.2, cx + 0.3]) b.cyl(0.045, 0.045, 0.04, 14, "#53555a", x, dashY - 0.18, -0.51, Math.PI / 2);
  // khada scarf hung for a safe journey
  b.beam([cx - 0.012, 0.235, -0.86], [cx - 0.006, 0.13, -0.86], 0.005, "#e5b72f");
  b.beam([cx + 0.012, 0.235, -0.86], [cx + 0.006, 0.145, -0.86], 0.005, "#c53a2e");
  b.round(0.2, 0.062, 0.035, 0.018, "#111214", cx + 0.1, 0.26, -0.88); // mirror
  b.box(0.17, 0.04, 0.01, "#8da3b3", cx + 0.1, 0.26, -0.86);
  // A pillars, header rail, door tops
  for (const s of [-1, 1]) {
    const x = cx + s * 0.8;
    b.beam([x, dashY - 0.05, -0.85], [cx + s * 0.66, 0.29, -0.34], 0.042, "#141518", 8);
    b.round(0.14, 0.13, 1.5, 0.05, "#202125", x, dashY - 0.14, 0.05);
    b.box(0.08, 0.5, 1.5, "#18191c", x + s * 0.04, dashY - 0.45, 0.05);
  }
  b.box(1.5, 0.09, 0.16, "#141518", cx, 0.3, -0.33);
  const shell = new THREE.Mesh(b.build(), mat);
  group.add(shell);

  // steering wheel
  const wheel = new THREE.Group();
  const w = new Builder();
  w.add(new THREE.TorusGeometry(0.17, 0.022, 10, 36), "#121315");
  w.box(0.3, 0.035, 0.02, "#2b2d31", 0, -0.005, 0);
  w.box(0.035, 0.16, 0.02, "#2b2d31", 0, -0.085, 0);
  w.cyl(0.05, 0.05, 0.035, 16, "#26272b", 0, 0, 0, Math.PI / 2);
  w.box(0.03, 0.02, 0.02, "#d9822b", 0, 0.17, 0.02);
  // driver's hands
  for (const s of [-1, 1]) {
    w.round(0.065, 0.085, 0.06, 0.028, "#b98260", s * 0.165, 0.035, 0.008);
    w.beam([s * 0.18, 0.01, 0.02], [s * 0.3, -0.22, 0.16], 0.037, "#394b5c", 8);
  }
  wheel.add(new THREE.Mesh(w.build(), mat));
  wheel.position.set(0, dashY - 0.115, -0.52);
  group.add(wheel);

  const cv = document.createElement("canvas");
  cv.width = 384;
  cv.height = 128;
  const tex = canvasTexture(4, 4, () => {});
  tex.image = cv;
  const g = cv.getContext("2d")!;
  const cluster = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.12), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
  cluster.position.set(0, dashY + 0.078, -0.615);
  cluster.rotation.x = -0.15;
  group.add(cluster);

  let last = "";
  return {
    group, wheel,
    draw(kmh, nitro, health, maxKmh) {
      const key = `${Math.round(kmh)}|${Math.round(nitro * 20)}|${Math.round(health)}`;
      if (key === last) return;
      last = key;
      g.clearRect(0, 0, 384, 128);
      g.fillStyle = "#0b0c0e";
      g.beginPath();
      g.roundRect(0, 0, 384, 128, 26);
      g.fill();
      const dial = (x: number, frac: number, color: string) => {
        g.lineWidth = 9;
        g.strokeStyle = "#2c2e33";
        g.beginPath(); g.arc(x, 70, 44, Math.PI * 0.75, Math.PI * 2.25); g.stroke();
        g.strokeStyle = color;
        g.beginPath(); g.arc(x, 70, 44, Math.PI * 0.75, Math.PI * (0.75 + 1.5 * Math.min(1, Math.max(0.01, frac)))); g.stroke();
      };
      dial(62, kmh / maxKmh, "#d9822b");
      dial(322, health / 100, health > 35 ? "#7fae6a" : "#d0533f");
      g.fillStyle = "#f2ecdd";
      g.textAlign = "center";
      g.font = "700 62px 'Barlow Condensed', sans-serif";
      g.fillText(String(Math.round(kmh)), 192, 74);
      g.font = "600 18px Barlow, sans-serif";
      g.fillStyle = "#9b978d";
      g.fillText("km/h", 192, 96);
      g.fillText("RPM", 62, 76);
      g.fillText("CAR", 322, 76);
      g.fillStyle = "#24262a";
      g.fillRect(132, 108, 120, 7);
      g.fillStyle = "#6fb4e8";
      g.fillRect(132, 108, 120 * nitro, 7);
      tex.needsUpdate = true;
    },
    dispose() {
      group.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
      tex.dispose();
      mat.dispose();
    },
  };
}
