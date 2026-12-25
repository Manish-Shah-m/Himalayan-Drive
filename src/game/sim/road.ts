import type { EnvDef, EnvId } from "../data/environments";

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Road centre line: lateral offset and elevation as smooth functions of distance s. */
export class Road {
  constructor(public env: EnvDef) {}

  x(s: number) {
    const ramp = smooth(40, 400, s);
    return this.env.curveAmp * ramp * (Math.sin(s * 0.0042) + 1.6 * Math.sin(s * 0.0017 + 1.3) + 0.25 * Math.sin(s * 0.0091 + 0.7));
  }
  y(s: number) {
    const ramp = smooth(60, 500, s);
    return this.env.hillAmp * ramp * (Math.sin(s * 0.0031) + 0.6 * Math.sin(s * 0.0073 + 2.1));
  }
  dx(s: number) { return (this.x(s + 1) - this.x(s - 1)) / 2; }
  slope(s: number) { return (this.y(s + 1) - this.y(s - 1)) / 2; }
  curvature(s: number) { return (this.x(s + 3) - 2 * this.x(s) + this.x(s - 3)) / 9; }

  get halfWidth() { return (this.env.lanes * this.env.laneWidth) / 2; }
  laneX(i: number) { return (i - (this.env.lanes - 1) / 2) * this.env.laneWidth; }
  get sameLanes() { return this.env.lanes - this.env.oncoming; }
}

export type Feature = "road" | "bridge" | "tunnel";

const FEATURES: Record<EnvId, { period: number; spans: [number, number, Feature][] }> = {
  kathmandu: { period: 1800, spans: [[900, 990, "bridge"]] },
  prithvi: { period: 1500, spans: [[520, 690, "bridge"], [1100, 1260, "tunnel"]] },
  himalaya: { period: 1600, spans: [[620, 850, "tunnel"], [1300, 1410, "bridge"]] },
  terai: { period: 2200, spans: [[1200, 1320, "bridge"]] },
};

export function featureAt(env: EnvId, s: number): Feature {
  if (s < 0) return "road";
  const f = FEATURES[env];
  const m = s % f.period;
  for (const [a, b, kind] of f.spans) if (m >= a && m < b) return kind;
  return "road";
}
