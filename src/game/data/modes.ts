import type { EnvId } from "./environments";

export type Objective =
  | { type: "endless" }
  | { type: "checkpoints"; count: number; spacing: number; startTime: number; bonus: number }
  | { type: "overtake"; count: number }
  | { type: "distance"; meters: number; noCrash?: boolean; minHealth?: number }
  | { type: "minSpeed"; kmh: number; meters: number; grace: number }
  | { type: "nearMiss"; count: number }
  | { type: "survive"; seconds: number }
  | { type: "speedBand"; min: number; max: number; seconds: number }
  | { type: "braking"; zones: number; spacing: number; length: number }
  | { type: "gates"; count: number; spacing: number; width: number; maxMiss: number; style: "cones" | "lanes" };

export type ModeKind = "endless" | "timeattack" | "challenge" | "mission";

export interface ModeDef {
  id: string;
  kind: ModeKind;
  name: string;
  brief: string;
  env: EnvId;
  difficulty: 1 | 2 | 3;
  reward: number; // coins on first completion
  xp: number;
  traffic: number; // density multiplier, 0 = empty road
  timeLimit?: number;
  objective: Objective;
}

const endless = (env: EnvId, difficulty: 1 | 2 | 3, brief: string): ModeDef => ({
  id: `endless-${env}`, kind: "endless", name: "Endless Highway", brief, env, difficulty,
  reward: 0, xp: 0, traffic: 1, objective: { type: "endless" },
});

export const MODES: ModeDef[] = [
  endless("prithvi", 2, "Drive until your car gives out. Traffic thickens the further you go."),
  endless("kathmandu", 2, "Thread through the valley's rush hour."),
  endless("himalaya", 3, "Snow, steep bends and oncoming trucks."),
  endless("terai", 1, "Wide lanes and high speed."),

  { id: "ta-terai", kind: "timeattack", name: "Terai Sprint", env: "terai", difficulty: 1, reward: 600, xp: 220, traffic: 0.8,
    brief: "6 checkpoints, 700 m apart. Each one adds time.", objective: { type: "checkpoints", count: 6, spacing: 700, startTime: 32, bonus: 22 } },
  { id: "ta-prithvi", kind: "timeattack", name: "Trishuli Run", env: "prithvi", difficulty: 2, reward: 900, xp: 320, traffic: 0.9,
    brief: "8 checkpoints along the river road. The time bonus shrinks each gate.", objective: { type: "checkpoints", count: 8, spacing: 700, startTime: 36, bonus: 27 } },
  { id: "ta-himalaya", kind: "timeattack", name: "Pass Before Dark", env: "himalaya", difficulty: 3, reward: 1400, xp: 450, traffic: 1,
    brief: "10 checkpoints over the snow pass.", objective: { type: "checkpoints", count: 10, spacing: 700, startTime: 38, bonus: 31 } },

  { id: "ch-overtake", kind: "challenge", name: "Fifteen Past", env: "terai", difficulty: 1, reward: 500, xp: 180, traffic: 1.2,
    brief: "Overtake 15 vehicles within 90 seconds.", timeLimit: 90, objective: { type: "overtake", count: 15 } },
  { id: "ch-clean", kind: "challenge", name: "Clean Five", env: "prithvi", difficulty: 2, reward: 900, xp: 300, traffic: 0.9,
    brief: "Travel 5 km without a single collision.", objective: { type: "distance", meters: 5000, noCrash: true } },
  { id: "ch-pace", kind: "challenge", name: "Hold the Pace", env: "terai", difficulty: 2, reward: 700, xp: 240, traffic: 1,
    brief: "Cover 2.5 km without dropping below 80 km/h for more than 3 seconds.", objective: { type: "minSpeed", kmh: 80, meters: 2500, grace: 3 } },
  { id: "ch-route", kind: "challenge", name: "Valley Dash", env: "kathmandu", difficulty: 2, reward: 750, xp: 260, traffic: 0.9,
    brief: "Cross 3 km of city traffic within 110 seconds.", timeLimit: 110, objective: { type: "distance", meters: 3000 } },
  { id: "ch-nearmiss", kind: "challenge", name: "Five Close Shaves", env: "kathmandu", difficulty: 2, reward: 650, xp: 230, traffic: 1.1,
    brief: "Perform 5 near misses before 120 seconds run out.", timeLimit: 120, objective: { type: "nearMiss", count: 5 } },
  { id: "ch-untouched", kind: "challenge", name: "Rush Hour", env: "kathmandu", difficulty: 3, reward: 1100, xp: 380, traffic: 1.15,
    brief: "2 km of heavy traffic. One hit and it's over.", objective: { type: "distance", meters: 2000, noCrash: true } },

  { id: "ms-brake", kind: "mission", name: "Controlled Braking", env: "terai", difficulty: 1, reward: 400, xp: 150, traffic: 0,
    brief: "Come to a full stop inside all 3 painted boxes.", objective: { type: "braking", zones: 3, spacing: 320, length: 28 } },
  { id: "ms-precision", kind: "mission", name: "Precision Cones", env: "prithvi", difficulty: 2, reward: 550, xp: 200, traffic: 0,
    brief: "Pass through 14 cone gates. You may miss 2.", objective: { type: "gates", count: 14, spacing: 75, width: 4.2, maxMiss: 2, style: "cones" } },
  { id: "ms-mountain", kind: "mission", name: "Mountain Delivery", env: "himalaya", difficulty: 3, reward: 900, xp: 320, traffic: 0.7,
    brief: "Haul the cargo 3 km over the pass in 140 s, arriving with at least 60% condition.", timeLimit: 140, objective: { type: "distance", meters: 3000, minHealth: 60 } },
  { id: "ms-avoid", kind: "mission", name: "Traffic Weave", env: "kathmandu", difficulty: 2, reward: 650, xp: 240, traffic: 1.4,
    brief: "Survive 60 seconds in dense traffic. Keep moving: stopping pauses the clock.", objective: { type: "survive", seconds: 60 } },
  { id: "ms-cruise", kind: "mission", name: "Cruise Discipline", env: "prithvi", difficulty: 1, reward: 450, xp: 170, traffic: 0.6,
    brief: "Hold 50–70 km/h for a total of 45 seconds within 100 seconds.", timeLimit: 100, objective: { type: "speedBand", min: 50, max: 70, seconds: 45 } },
  { id: "ms-navigate", kind: "mission", name: "Checkpoint Navigation", env: "terai", difficulty: 2, reward: 700, xp: 250, traffic: 0.55,
    brief: "Drive through 12 flagged lane gates. You may miss 2.", objective: { type: "gates", count: 12, spacing: 190, width: 3.8, maxMiss: 2, style: "lanes" } },
];

export const modeById = (id: string) => MODES.find((m) => m.id === id) ?? MODES[0];
