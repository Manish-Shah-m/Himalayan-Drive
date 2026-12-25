import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { MODES, modeById } from "../game/data/modes";
import {
  COSMETIC_PRICES, defaultCustom, MAX_UPGRADE, NO_UPGRADES, upgradeCost, VEHICLES, vehicleById,
  type Customization, type UpgradeKey, type Upgrades,
} from "../game/data/vehicles";
import type { EngineSettings } from "../game/render/engine";
import type { RunResult } from "../game/sim/types";

export interface Settings extends EngineSettings {
  music: number;
  sfx: number;
  muted: boolean;
  touch: "auto" | "on" | "off";
}

export interface ModeRecord { score: number; distance: number; time: number | null; completed: number; runs: number; }

export interface Totals { runs: number; distance: number; overtakes: number; nearMisses: number; collisions: number; topSpeed: number; drift: number; coinsEarned: number; }

interface Data {
  coins: number;
  xp: number;
  owned: string[];
  selected: string;
  custom: Record<string, Customization>;
  cosmetics: Record<string, string[]>;
  upgrades: Record<string, Upgrades>;
  records: Record<string, ModeRecord>;
  totals: Totals;
  achievements: string[];
  settings: Settings;
}

export const levelForXp = (xp: number) => Math.floor((1 + Math.sqrt(1 + (4 * xp) / 150)) / 2);
export const xpForLevel = (l: number) => 150 * (l - 1) * l;

export const ACHIEVEMENTS: { id: string; name: string; desc: string; coins: number; test: (d: Data, r: RunResult) => boolean }[] = [
  { id: "first", name: "First Gear", desc: "Finish your first run", coins: 100, test: () => true },
  { id: "5k", name: "Long Haul", desc: "Drive 5 km in a single run", coins: 300, test: (_, r) => r.distance >= 5000 },
  { id: "15k", name: "Valley to Valley", desc: "Drive 15 km in a single run", coins: 1000, test: (_, r) => r.distance >= 15000 },
  { id: "150", name: "Quick Hands", desc: "Reach 150 km/h", coins: 250, test: (_, r) => r.maxSpeed >= 150 },
  { id: "220", name: "Thin Air", desc: "Reach 220 km/h", coins: 800, test: (_, r) => r.maxSpeed >= 220 },
  { id: "near10", name: "Paint Swapper (Almost)", desc: "10 near misses in one run", coins: 500, test: (_, r) => r.nearMisses >= 10 },
  { id: "over50", name: "Highway Regular", desc: "Overtake 50 vehicles in one run", coins: 600, test: (_, r) => r.overtakes >= 50 },
  { id: "drift", name: "Ghumti Master", desc: "Drift 100 m in one run", coins: 400, test: (_, r) => r.drift >= 100 },
  { id: "clean", name: "Not A Scratch", desc: "Drive 3 km without a collision", coins: 400, test: (_, r) => r.distance >= 3000 && r.collisions === 0 },
  { id: "score", name: "Twenty Thousand", desc: "Score 20,000 in one run", coins: 700, test: (_, r) => r.score >= 20000 },
  { id: "missions", name: "Licensed", desc: "Complete all driving missions", coins: 2000, test: (d) => MODES.filter((m) => m.kind === "mission").every((m) => d.records[m.id]?.completed) },
  { id: "garage", name: "Full Garage", desc: "Own every vehicle", coins: 3000, test: (d) => d.owned.length >= VEHICLES.length },
];

export interface RunSummary {
  result: RunResult;
  coins: number;
  xp: number;
  completionBonus: number;
  newBest: boolean;
  levelUp: number | null;
  achievements: string[];
}

const fresh = (): Data => ({
  coins: 0, xp: 0, owned: [VEHICLES[0].id], selected: VEHICLES[0].id, custom: {}, cosmetics: {}, upgrades: {}, records: {},
  totals: { runs: 0, distance: 0, overtakes: 0, nearMisses: 0, collisions: 0, topSpeed: 0, drift: 0, coinsEarned: 0 },
  achievements: [],
  settings: {
    quality: "auto", time: "auto", weather: "auto", camDistance: 6.4, autoThrottle: false,
    reducedMotion: typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches,
    music: 0.5, sfx: 0.7, muted: false, touch: "auto",
  },
});

interface Actions {
  select(id: string): void;
  buyVehicle(id: string): boolean;
  buyUpgrade(id: string, key: UpgradeKey): boolean;
  /** applies a cosmetic change, charging once for items not yet owned */
  customise(id: string, patch: Partial<Customization>): boolean;
  setSettings(s: Partial<Settings>): void;
  applyRun(r: RunResult): RunSummary;
  reset(): void;
}

export const cosmeticKey = <K extends keyof Customization>(k: K, v: Customization[K]) =>
  k === "rim" || k === "spoiler" ? `${k}:${v}` : k;

export const useProfile = create<Data & Actions>()(
  persist(
    (set, get) => ({
      ...fresh(),
      select: (id) => get().owned.includes(id) && set({ selected: id }),
      buyVehicle: (id) => {
        const s = get(), v = vehicleById(id);
        if (s.owned.includes(id) || s.coins < v.price || levelForXp(s.xp) < v.level) return false;
        set({ coins: s.coins - v.price, owned: [...s.owned, id], selected: id });
        return true;
      },
      buyUpgrade: (id, key) => {
        const s = get(), u = s.upgrades[id] ?? NO_UPGRADES;
        const cost = upgradeCost(vehicleById(id), u[key]);
        if (!s.owned.includes(id) || u[key] >= MAX_UPGRADE || s.coins < cost) return false;
        set({ coins: s.coins - cost, upgrades: { ...s.upgrades, [id]: { ...u, [key]: u[key] + 1 } } });
        return true;
      },
      customise: (id, patch) => {
        const s = get();
        if (!s.owned.includes(id)) return false;
        const owned = [...(s.cosmetics[id] ?? [])];
        let cost = 0;
        for (const [k, v] of Object.entries(patch)) {
          const key = cosmeticKey(k as keyof Customization, v as never);
          if (COSMETIC_PRICES[key] && v !== false && !owned.includes(key)) {
            cost += COSMETIC_PRICES[key];
            owned.push(key);
          }
        }
        if (cost > s.coins) return false;
        set({
          coins: s.coins - cost,
          cosmetics: { ...s.cosmetics, [id]: owned },
          custom: { ...s.custom, [id]: { ...(s.custom[id] ?? defaultCustom(vehicleById(id))), ...patch } },
        });
        return true;
      },
      setSettings: (p) => set({ settings: { ...get().settings, ...p } }),
      applyRun: (r) => {
        const s = get(), mode = modeById(r.modeId);
        const prev = s.records[r.modeId];
        const first = r.success && !prev?.completed;
        const completionBonus = r.success && mode.kind !== "endless" ? Math.round(first ? mode.reward : mode.reward * 0.25) : 0;
        const xp = r.xp + (r.success && mode.kind !== "endless" ? Math.round(first ? mode.xp : mode.xp * 0.25) : 0);
        const scored = mode.kind === "endless" || r.success;
        const newBest = scored && r.score > (prev?.score ?? 0);
        const record: ModeRecord = {
          runs: (prev?.runs ?? 0) + 1,
          completed: (prev?.completed ?? 0) + (r.success ? 1 : 0),
          score: scored ? Math.max(prev?.score ?? 0, r.score) : (prev?.score ?? 0),
          distance: Math.max(prev?.distance ?? 0, r.distance),
          time: r.success ? Math.min(prev?.time ?? Infinity, r.time) : (prev?.time ?? null),
        };
        const t = s.totals;
        const next: Data = {
          ...s,
          records: { ...s.records, [r.modeId]: record },
          totals: {
            runs: t.runs + 1, distance: t.distance + r.distance, overtakes: t.overtakes + r.overtakes,
            nearMisses: t.nearMisses + r.nearMisses, collisions: t.collisions + r.collisions,
            topSpeed: Math.max(t.topSpeed, r.maxSpeed), drift: t.drift + r.drift, coinsEarned: t.coinsEarned + r.coins + completionBonus,
          },
        };
        const unlocked = ACHIEVEMENTS.filter((a) => !s.achievements.includes(a.id) && a.test(next, r));
        const coins = r.coins + completionBonus;
        const before = levelForXp(s.xp), after = levelForXp(s.xp + xp);
        set({
          records: next.records,
          totals: next.totals,
          achievements: [...s.achievements, ...unlocked.map((a) => a.id)],
          coins: s.coins + coins + unlocked.reduce((n, a) => n + a.coins, 0),
          xp: s.xp + xp,
        });
        return { result: r, coins, xp, completionBonus, newBest, levelUp: after > before ? after : null, achievements: unlocked.map((a) => a.id) };
      },
      reset: () => set({ ...fresh(), settings: get().settings }),
    }),
    {
      name: "himalayan-drive",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      merge: (saved, current) => {
        const p = (saved ?? {}) as Partial<Data>;
        return { ...current, ...p, settings: { ...current.settings, ...p.settings }, totals: { ...current.totals, ...p.totals } };
      },
    },
  ),
);
