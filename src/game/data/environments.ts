export type EnvId = "kathmandu" | "prithvi" | "himalaya" | "terai";

export type VehicleType = "car" | "taxi" | "suv" | "bus" | "micro" | "truck" | "bike";

export interface EnvDef {
  id: EnvId;
  name: string;
  nepali: string;
  blurb: string;
  lanes: number;
  /** rightmost N lanes carry oncoming traffic (Nepal drives on the left) */
  oncoming: number;
  laneWidth: number;
  shoulder: number;
  curveAmp: number;
  hillAmp: number;
  /** vehicles per 100 m of road at base difficulty */
  density: number;
  /** same-direction traffic speed range, m/s */
  speed: [number, number];
  mix: Partial<Record<VehicleType, number>>;
  sky: { top: string; horizon: string };
  fog: [number, number];
  ground: string;
  defaultWeather: "clear" | "rain" | "fog" | "snow";
}

export const ENVS: Record<EnvId, EnvDef> = {
  kathmandu: {
    id: "kathmandu", name: "Kathmandu Valley", nepali: "काठमाडौं उपत्यका",
    blurb: "Four busy lanes through brick neighbourhoods, temples and microbus swarms.",
    lanes: 4, oncoming: 0, laneWidth: 3.5, shoulder: 1.2, curveAmp: 9, hillAmp: 1.5,
    density: 3.2, speed: [9, 19],
    mix: { car: 26, taxi: 20, bike: 26, micro: 16, bus: 9, truck: 3 },
    sky: { top: "#5f8fc0", horizon: "#e6d8c3" }, fog: [90, 520], ground: "#8d8477", defaultWeather: "clear",
  },
  prithvi: {
    id: "prithvi", name: "Prithvi Highway", nepali: "पृथ्वी राजमार्ग",
    blurb: "Cliff-side bends above the Trishuli, with trucks, bridges and tunnels. Oncoming lane on the right.",
    lanes: 3, oncoming: 1, laneWidth: 3.6, shoulder: 1.4, curveAmp: 24, hillAmp: 7,
    density: 2.1, speed: [11, 21],
    mix: { car: 24, suv: 16, truck: 26, bus: 18, micro: 8, bike: 8 },
    sky: { top: "#4f86bd", horizon: "#cfdde0" }, fog: [110, 640], ground: "#5c7a3e", defaultWeather: "clear",
  },
  himalaya: {
    id: "himalaya", name: "Himalayan Pass", nepali: "हिमाली मार्ग",
    blurb: "Snow, pine and rock on a steep mountain pass. Grip is precious.",
    lanes: 3, oncoming: 1, laneWidth: 3.7, shoulder: 1.3, curveAmp: 22, hillAmp: 11,
    density: 1.6, speed: [10, 19],
    mix: { suv: 40, car: 18, truck: 24, bus: 10, bike: 8 },
    sky: { top: "#3f6c9e", horizon: "#d6e0e8" }, fog: [80, 560], ground: "#dfe4e8", defaultWeather: "snow",
  },
  terai: {
    id: "terai", name: "Terai Expressway", nepali: "तराई द्रुतमार्ग",
    blurb: "Wide, flat and fast between paddy, mustard fields and village ponds.",
    lanes: 4, oncoming: 0, laneWidth: 3.9, shoulder: 2.4, curveAmp: 7, hillAmp: 0.6,
    density: 2.0, speed: [17, 31],
    mix: { car: 30, suv: 18, bus: 16, truck: 22, bike: 14 },
    sky: { top: "#6c9bc9", horizon: "#efe2bd" }, fog: [160, 720], ground: "#8a9a48", defaultWeather: "clear",
  },
};

export const ENV_LIST = Object.values(ENVS);
