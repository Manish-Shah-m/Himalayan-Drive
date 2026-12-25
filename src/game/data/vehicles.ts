export type BodyKind = "hatch" | "sedan" | "suv" | "sports" | "super";

export interface VehicleDef {
  id: string;
  name: string;
  maker: string;
  category: string;
  blurb: string;
  body: BodyKind;
  price: number;
  level: number;
  topKmh: number;
  accel: number; // m/s^2
  handling: number; // 0..1
  brake: number; // m/s^2
  nitroSec: number;
  durability: number;
  defaultPaint: string;
}

export const VEHICLES: VehicleDef[] = [
  { id: "gurans", name: "Gurans 1.2", maker: "Seti Motors", category: "Hatchback", body: "hatch", price: 0, level: 1,
    blurb: "Light and forgiving. The valley's favourite first car.", topKmh: 155, accel: 6.2, handling: 0.58, brake: 17, nitroSec: 3, durability: 0.9, defaultPaint: "#c8553d" },
  { id: "bagmati", name: "Bagmati LX", maker: "Koshi", category: "Sedan", body: "sedan", price: 2500, level: 2,
    blurb: "A composed long-distance saloon with a stronger engine.", topKmh: 180, accel: 7.2, handling: 0.64, brake: 18, nitroSec: 3.5, durability: 1.0, defaultPaint: "#2f4b63" },
  { id: "annapurna", name: "Annapurna 4x4", maker: "Karnali", category: "SUV", body: "suv", price: 6000, level: 3,
    blurb: "Heavy and tough. Shrugs off knocks, leans in corners.", topKmh: 170, accel: 6.8, handling: 0.46, brake: 16, nitroSec: 3.6, durability: 1.6, defaultPaint: "#4f6247" },
  { id: "danphe", name: "Danphe GT", maker: "Danphe", category: "Sports", body: "sports", price: 14000, level: 6,
    blurb: "Low, sharp and eager. Named for the national bird.", topKmh: 228, accel: 9.6, handling: 0.84, brake: 22, nitroSec: 4.3, durability: 0.95, defaultPaint: "#d9822b" },
  { id: "himchituwa", name: "Himchituwa R", maker: "Sagarline", category: "Premium Performance", body: "super", price: 32000, level: 9,
    blurb: "The snow leopard. Ferocious pace for drivers who have earned it.", topKmh: 268, accel: 11.4, handling: 0.92, brake: 26, nitroSec: 5, durability: 1.15, defaultPaint: "#e8e2d4" },
];

export const vehicleById = (id: string) => VEHICLES.find((v) => v.id === id) ?? VEHICLES[0];

export type UpgradeKey = "engine" | "brakes" | "handling" | "nitro";
export type Upgrades = Record<UpgradeKey, number>;
export const NO_UPGRADES: Upgrades = { engine: 0, brakes: 0, handling: 0, nitro: 0 };
export const MAX_UPGRADE = 4;

export const UPGRADE_INFO: Record<UpgradeKey, { label: string; effect: string }> = {
  engine: { label: "Engine", effect: "+9% acceleration, +3.5% top speed per stage" },
  brakes: { label: "Brakes", effect: "+10% stopping power per stage" },
  handling: { label: "Handling", effect: "Quicker steering and more grip per stage" },
  nitro: { label: "Nitro", effect: "+18% tank size per stage" },
};

export const upgradeCost = (v: VehicleDef, level: number) =>
  Math.round(((500 + v.price * 0.07) * (level + 1)) / 50) * 50;

export interface DriveStats {
  vmax: number; accel: number; handling: number; brake: number; nitroSec: number; durability: number;
}

export function effectiveStats(v: VehicleDef, u: Upgrades): DriveStats {
  return {
    vmax: (v.topKmh / 3.6) * (1 + 0.035 * u.engine),
    accel: v.accel * (1 + 0.09 * u.engine),
    handling: Math.min(1.15, v.handling + 0.06 * u.handling),
    brake: v.brake * (1 + 0.1 * u.brakes),
    nitroSec: v.nitroSec * (1 + 0.18 * u.nitro),
    durability: v.durability,
  };
}

export type RimStyle = "five" | "multi" | "steel";
export type SpoilerStyle = "none" | "lip" | "wing" | "gt";

export interface Customization {
  paint: string;
  rim: RimStyle;
  rimColor: string;
  spoiler: SpoilerStyle;
  stripes: boolean;
  roofRack: boolean;
  tint: boolean;
}

export const defaultCustom = (v: VehicleDef): Customization => ({
  paint: v.defaultPaint,
  rim: "five",
  rimColor: "#c9c9c4",
  spoiler: "none",
  stripes: false,
  roofRack: false,
  tint: false,
});

export const PAINTS = ["#c8553d", "#d9822b", "#e3b23c", "#4f6247", "#2e7d6b", "#2f4b63", "#3d6fa5", "#6d3b47", "#e8e2d4", "#9a9c9e", "#2b2d30", "#f4f4ef"];
export const RIM_COLORS = ["#c9c9c4", "#2b2d30", "#b08d57", "#e8e2d4"];

/** Cosmetic item prices (bought once per car). */
export const COSMETIC_PRICES: Record<string, number> = {
  "rim:multi": 600, "rim:steel": 250,
  "spoiler:lip": 400, "spoiler:wing": 900, "spoiler:gt": 1600,
  stripes: 500, roofRack: 450, tint: 300,
};
