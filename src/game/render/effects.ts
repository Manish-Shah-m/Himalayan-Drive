import * as THREE from "three";

const MAX = 420;

/** Pooled point-sprite particles: tyre smoke, dust, sparks. */
export class Particles {
  points: THREE.Points;
  private pos = new Float32Array(MAX * 3);
  private col = new Float32Array(MAX * 3);
  private size = new Float32Array(MAX);
  private alpha = new Float32Array(MAX);
  private vel = new Float32Array(MAX * 3);
  private life = new Float32Array(MAX);
  private total = new Float32Array(MAX);
  private grow = new Float32Array(MAX);
  private peak = new Float32Array(MAX);
  private grav = new Float32Array(MAX);
  private next = 0;
  private c = new THREE.Color();
  private geo = new THREE.BufferGeometry();

  constructor() {
    this.geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute("color", new THREE.BufferAttribute(this.col, 3));
    this.geo.setAttribute("size", new THREE.BufferAttribute(this.size, 1));
    this.geo.setAttribute("alpha", new THREE.BufferAttribute(this.alpha, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { scale: { value: 500 } },
      vertexShader: `attribute float size; attribute float alpha; attribute vec3 color; uniform float scale;
        varying float vA; varying vec3 vC;
        void main(){ vA=alpha; vC=color; vec4 mv = modelViewMatrix*vec4(position,1.0);
          gl_PointSize = size*scale/max(0.5,-mv.z); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `varying float vA; varying vec3 vC;
        void main(){ float d = length(gl_PointCoord-0.5)*2.0; if(d>1.0) discard;
          gl_FragColor = vec4(vC, vA*(1.0-d*d));
          #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(this.geo, mat);
    this.points.frustumCulled = false;
  }

  set pointScale(v: number) { (this.points.material as THREE.ShaderMaterial).uniforms.scale.value = v; }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, color: string, size: number, life: number, grow = 1.5, alpha = 0.5, gravity = 0) {
    const i = this.next;
    this.next = (this.next + 1) % MAX;
    this.pos.set([x, y, z], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    this.c.set(color);
    this.col.set([this.c.r, this.c.g, this.c.b], i * 3);
    this.size[i] = size;
    this.life[i] = this.total[i] = life;
    this.grow[i] = grow;
    this.peak[i] = alpha;
    this.grav[i] = gravity;
  }

  /** dz: how far the player advanced, so particles stay planted in the world */
  update(dt: number, dz: number) {
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt;
      this.vel[i * 3 + 1] -= this.grav[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt + dz;
      this.size[i] += this.grow[i] * dt;
      this.alpha[i] = this.peak[i] * Math.max(0, this.life[i] / this.total[i]);
    }
    for (const n of ["position", "color", "size", "alpha"]) this.geo.getAttribute(n).needsUpdate = true;
  }
  clear() { this.life.fill(0); }
}

/** Rain streaks or snowflakes in a box that follows the camera. */
export class Precipitation {
  rain: THREE.LineSegments;
  snow: THREE.Points;
  private drops: Float32Array;
  private lines: Float32Array;
  private flakes: Float32Array;
  private kind: "rain" | "snow" | null = null;

  constructor(private count = 1100) {
    this.drops = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) this.drops.set([(Math.random() - 0.5) * 44, Math.random() * 18, (Math.random() - 0.5) * 60], i * 3);
    this.lines = new Float32Array(count * 6);
    this.flakes = new Float32Array(count * 3);
    const rg = new THREE.BufferGeometry();
    rg.setAttribute("position", new THREE.BufferAttribute(this.lines, 3));
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: "#c3d6e6", transparent: true, opacity: 0.35 }));
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.BufferAttribute(this.flakes, 3));
    this.snow = new THREE.Points(sg, new THREE.PointsMaterial({ color: "#ffffff", size: 0.09, transparent: true, opacity: 0.85 }));
    this.rain.frustumCulled = this.snow.frustumCulled = false;
    this.set(null);
  }

  set(kind: "rain" | "snow" | null) {
    this.kind = kind;
    this.rain.visible = kind === "rain";
    this.snow.visible = kind === "snow";
  }

  update(dt: number, speed: number, cam: THREE.Vector3) {
    if (!this.kind) return;
    const fall = this.kind === "rain" ? 22 : 2.4;
    const d = this.drops;
    const t = performance.now() / 700;
    for (let i = 0; i < this.count; i++) {
      const k = i * 3;
      d[k + 1] -= fall * dt;
      d[k + 2] += speed * dt * 0.7;
      if (d[k + 1] < 0) d[k + 1] += 18;
      if (d[k + 2] > 30) d[k + 2] -= 60;
      const x = cam.x + d[k], y = cam.y - 6 + d[k + 1], z = cam.z + d[k + 2];
      if (this.kind === "rain") this.lines.set([x, y, z, x, y + 0.55, z - speed * 0.012], i * 6);
      else this.flakes.set([x + Math.sin(t + i) * 0.3, y, z], k);
    }
    (this.kind === "rain" ? this.rain : this.snow).geometry.getAttribute("position").needsUpdate = true;
  }
}
