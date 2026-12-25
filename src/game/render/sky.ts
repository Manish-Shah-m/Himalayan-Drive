import * as THREE from "three";
import { ENVS, type EnvId } from "../data/environments";

export type TimeOfDay = "auto" | "dawn" | "day" | "dusk" | "night";
export type Weather = "auto" | "clear" | "rain" | "fog" | "snow";

interface Look { top: THREE.Color; horizon: THREE.Color; sun: THREE.Color; sunI: number; hemiI: number; night: number; sunY: number; }
const look = (top: string, horizon: string, sun: string, sunI: number, hemiI: number, night: number, sunY: number): Look => ({
  top: new THREE.Color(top), horizon: new THREE.Color(horizon), sun: new THREE.Color(sun), sunI, hemiI, night, sunY,
});

export class Sky {
  group = new THREE.Group();
  sun = new THREE.DirectionalLight("#fff2dd", 2.2);
  hemi = new THREE.HemisphereLight("#cfe0f0", "#6a5a46", 1.3);
  fog = new THREE.Fog("#cfdde0", 100, 600);
  night = 0;
  private uniforms = {
    top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, sunColor: { value: new THREE.Color() },
    sunDir: { value: new THREE.Vector3(0.4, 0.5, -0.7) }, stars: { value: 0 },
  };
  private peaks: THREE.Mesh[] = [];
  private cycle: Look[] = [];
  private current = look("#000", "#000", "#fff", 1, 1, 0, 0.5);
  private env: EnvId = "prithvi";

  constructor() {
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(900, 24, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false, uniforms: this.uniforms,
        vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `
          uniform vec3 top, horizon, sunColor, sunDir; uniform float stars; varying vec3 vDir;
          float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }
          void main(){
            float t = pow(clamp(vDir.y,0.0,1.0), 0.55);
            vec3 c = mix(horizon, top, t);
            float d = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
            c += sunColor * (pow(d, 900.0)*1.4 + pow(d, 12.0)*0.22);
            if(stars > 0.01 && vDir.y > 0.05){ c += vec3(step(0.9975, h(floor(vDir*260.0)))) * stars * vDir.y; }
            gl_FragColor = vec4(c, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    );
    dome.renderOrder = -3;
    this.group.add(dome);

    // two layers of distant ranges; the far one carries the snow peaks
    for (const [radius, height, seed, snow] of [[760, 190, 3, true], [640, 85, 11, false]] as const) {
      const seg = 120, pos: number[] = [], col: number[] = [];
      const rnd = (n: number) => { const v = Math.sin(n * 91.7 + seed * 13.1) * 43758.5453; return v - Math.floor(v); };
      // ridge line: alternating summits and saddles joined by straight flanks, with slight jitter
      const step = 5, knots = seg / step;
      const knot = (k: number) => (k % 2 ? 0.62 + rnd(k % knots) * 0.38 : 0.22 + rnd(k % knots) * 0.3);
      const h = (i: number) => {
        const k = Math.floor(i / step), t = (i % step) / step;
        return height * (knot(k) * (1 - t) + knot((k + 1) % knots) * t + (rnd(200 + (i % seg)) - 0.5) * 0.05);
      };
      const rock = new THREE.Color(snow ? "#6c84a3" : "#48655f"), white = new THREE.Color("#f4f5f7");
      const p = (j: number, y: number) => {
        const a = (j / seg) * Math.PI * 2;
        return [Math.cos(a) * radius, y, Math.sin(a) * radius];
      };
      const tri = (pts: number[][], c: THREE.Color) => pts.forEach((v) => { pos.push(...v); col.push(c.r, c.g, c.b); });
      for (let i = 0; i < seg; i++) {
        const h0 = h(i), h1 = h(i + 1);
        tri([p(i, -80), p(i + 1, -80), p(i + 1, h1)], rock);
        tri([p(i, -80), p(i + 1, h1), p(i, h0)], rock);
        if (!snow) continue;
        // snow hangs deeper on high ground with a ragged lower edge; one flank of each peak is shaded
        const line = (j: number, v: number) => Math.max(v * 0.55, v - Math.max(0, v - height * 0.45) * (0.55 + rnd(400 + (j % seg)) * 0.5));
        const face = h1 > h0 ? white : white.clone().lerp(rock, 0.32);
        const l0 = line(i, h0), l1 = line(i + 1, h1);
        const q = (j: number, y: number) => p(j, y).map((v, n) => (n === 1 ? v : v * 0.999));
        tri([q(i, l0), q(i + 1, l1), q(i + 1, h1)], face);
        tri([q(i, l0), q(i + 1, h1), q(i, h0)], face);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide, transparent: true, depthWrite: false }));
      mesh.renderOrder = snow ? -2 : -1;
      this.peaks.push(mesh);
      this.group.add(mesh);
    }
    this.sun.shadow.mapSize.set(1536, 1536);
    const c = this.sun.shadow.camera;
    c.left = c.bottom = -28;
    c.right = c.top = 28;
    c.far = 140;
    this.sun.shadow.bias = -0.001;
  }

  setEnv(env: EnvId) {
    this.env = env;
    const e = ENVS[env];
    this.cycle = [
      look(e.sky.top, e.sky.horizon, "#fff0d6", 2.3, 1.35, 0, 0.62), // day
      look("#3b4a7a", "#e59a62", "#ffad5c", 1.7, 0.95, 0.25, 0.14), // dusk
      look("#070d1f", "#1d2a45", "#9db4e4", 0.85, 0.8, 1, 0.45), // night
      look("#566a99", "#f0bfa0", "#ffc9a0", 1.6, 1.0, 0.15, 0.16), // dawn
    ];
  }

  /** `phase` 0..4 walks day → dusk → night → dawn */
  update(time: TimeOfDay, distance: number, weather: Exclude<Weather, "auto">, inTunnel: number, viewDist: number) {
    let phase: number;
    if (time === "day") phase = 0;
    else if (time === "dusk") phase = 1;
    else if (time === "night") phase = 2;
    else if (time === "dawn") phase = 3;
    else {
      // long plateaus with short transitions, one step every 2.5 km
      const t = distance / 2500, i = Math.floor(t);
      phase = i + Math.max(0, t - i - 0.7) / 0.3;
    }
    const a = this.cycle[Math.floor(phase) % 4], b = this.cycle[(Math.floor(phase) + 1) % 4], k = phase % 1;
    const c = this.current;
    c.top.copy(a.top).lerp(b.top, k);
    c.horizon.copy(a.horizon).lerp(b.horizon, k);
    c.sun.copy(a.sun).lerp(b.sun, k);
    const mix = (x: number, y: number) => x + (y - x) * k;
    let sunI = mix(a.sunI, b.sunI), hemiI = mix(a.hemiI, b.hemiI);
    this.night = mix(a.night, b.night);
    const e = ENVS[this.env];
    let near = e.fog[0], far = e.fog[1], haze = 0;
    if (weather !== "clear") {
      const grey = new THREE.Color("#9aa5ad").multiplyScalar(1 - this.night * 0.8);
      const amt = weather === "fog" ? 0.85 : weather === "rain" ? 0.7 : 0.45;
      c.top.lerp(grey, amt);
      c.horizon.lerp(grey, amt * 0.8);
      sunI *= weather === "snow" ? 0.75 : 0.45;
      if (weather === "fog") { near = 15; far = 250; haze = 0.85; }
      else if (weather === "rain") { near = 40; far = 380; haze = 0.55; }
      else { near = 40; far = 430; haze = 0.3; }
    }
    this.uniforms.top.value.copy(c.top);
    this.uniforms.horizon.value.copy(c.horizon);
    this.uniforms.sunColor.value.copy(c.sun).multiplyScalar(weather === "clear" ? 1 : 0.2);
    const sy = mix(a.sunY, b.sunY);
    this.uniforms.sunDir.value.set(0.45, sy, -0.75);
    this.uniforms.stars.value = weather === "clear" ? Math.max(0, this.night - 0.4) * 1.6 : 0;
    this.sun.color.copy(c.sun);
    this.sun.intensity = sunI * (1 - inTunnel * 0.9);
    this.sun.position.set(25, 20 + sy * 40, 18);
    this.hemi.intensity = hemiI * (1 - inTunnel * 0.3);
    this.hemi.color.copy(c.horizon).lerp(new THREE.Color("#ffffff"), 0.35);
    this.hemi.groundColor.set(this.env === "himalaya" ? "#8d97a5" : "#6a5a46");
    this.fog.color.copy(c.horizon);
    this.fog.near = near;
    this.fog.far = Math.min(far, viewDist);
    this.peaks.forEach((m, i) => {
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.opacity = 1 - haze;
      const light = 1 - this.night * 0.82;
      mat.color.setRGB(light, light, light * (1 + this.night * 0.25)).lerp(c.horizon, i === 0 ? 0.12 : 0.18);
    });
  }
}
