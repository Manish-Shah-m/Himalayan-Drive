import { motion } from "motion/react";
import { useState } from "react";
import {
  COSMETIC_PRICES, defaultCustom, effectiveStats, MAX_UPGRADE, NO_UPGRADES, PAINTS, RIM_COLORS, UPGRADE_INFO, upgradeCost, VEHICLES, vehicleById,
  type Customization, type DriveStats, type UpgradeKey,
} from "../game/data/vehicles";
import { cosmeticKey, levelForXp, useProfile } from "../store/profile";
import { cn } from "../utils/cn";
import { Button, Coin, fmt, Wallet } from "./common";

const BARS: [string, (s: DriveStats) => number, (s: DriveStats) => string][] = [
  ["Top speed", (s) => (s.vmax * 3.6) / 310, (s) => `${Math.round(s.vmax * 3.6)} km/h`],
  ["Acceleration", (s) => s.accel / 16, (s) => `${s.accel.toFixed(1)} m/s²`],
  ["Handling", (s) => s.handling / 1.15, (s) => `${Math.round(s.handling * 100)}`],
  ["Braking", (s) => s.brake / 37, (s) => `${s.brake.toFixed(0)} m/s²`],
  ["Nitro", (s) => s.nitroSec / 8.6, (s) => `${s.nitroSec.toFixed(1)} s`],
  ["Durability", (s) => s.durability / 1.7, (s) => `${Math.round(s.durability * 100)}`],
];

export function Garage({ onBack, viewing, setViewing, onDrive }: { onBack: () => void; viewing: string; setViewing: (id: string) => void; onDrive: () => void }) {
  const p = useProfile();
  const [tab, setTab] = useState<"specs" | "upgrades" | "style">("specs");
  const [note, setNote] = useState("");
  const v = vehicleById(viewing);
  const owned = p.owned.includes(v.id);
  const level = levelForXp(p.xp);
  const ups = p.upgrades[v.id] ?? NO_UPGRADES;
  const cust = p.custom[v.id] ?? defaultCustom(v);
  const stats = effectiveStats(v, ups);
  const has = (key: string) => (p.cosmetics[v.id] ?? []).includes(key);

  const custom = (patch: Partial<Customization>) => setNote(p.customise(v.id, patch) ? "" : "Not enough coins for that yet.");

  const option = <K extends keyof Customization>(k: K, value: Customization[K], label: string) => {
    const key = cosmeticKey(k, value);
    const price = COSMETIC_PRICES[key];
    const on = cust[k] === value;
    const toggle = typeof value === "boolean";
    return (
      <button
        key={`${k}-${label}`}
        disabled={!owned}
        onClick={() => custom({ [k]: toggle ? !cust[k] : value } as Partial<Customization>)}
        className={cn("cursor-pointer rounded-[3px] border px-2.5 py-1.5 text-sm disabled:opacity-40", (toggle ? cust[k] : on) ? "border-marigold bg-marigold/15" : "border-ivory/20")}
      >
        {label}
        {price && !has(key) ? <span className="ml-1.5 text-ivory/60"><Coin className="size-3" /> {price}</span> : null}
      </button>
    );
  };

  return (
    <div className="pointer-events-none absolute inset-0">
      <div className="safe absolute inset-x-0 top-0 flex items-start justify-between p-3 sm:p-5">
        <Button variant="ghost" className="pointer-events-auto" onClick={onBack}>← Back</Button>
        <Wallet />
      </div>
      <motion.aside
        initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }}
        className="pointer-events-auto absolute flex flex-col bg-ink/95 portrait:inset-x-0 portrait:bottom-0 portrait:h-[52%] landscape:top-20 landscape:right-0 landscape:bottom-0 landscape:w-[min(25rem,48%)] short:top-[4.6rem]!"
      >
        <div className="flex gap-1 overflow-x-auto p-2">
          {VEHICLES.map((x) => (
            <button key={x.id} data-testid={`car-${x.id}`} onClick={() => { setViewing(x.id); p.select(x.id); setNote(""); }} className={cn("font-display shrink-0 cursor-pointer rounded-[3px] px-3 py-1.5 text-sm font-semibold uppercase", x.id === v.id ? "bg-ivory text-ink" : "bg-slate1 text-ivory/80")}>
              {!p.owned.includes(x.id) && "🔒 "}{x.name}
            </button>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
          <div className="font-display text-xs font-semibold tracking-[0.25em] text-marigold uppercase">{v.maker} · {v.category}</div>
          <h2 className="font-display text-4xl leading-none font-bold uppercase short:text-2xl">{v.name}</h2>
          <p className="mt-1 text-sm text-ivory/65 short:hidden">{v.blurb}</p>
          <div className="mt-3 flex border-b border-ivory/15">
            {(["specs", "upgrades", "style"] as const).map((t) => (
              <button key={t} onClick={() => setTab(t)} className={cn("font-display flex-1 cursor-pointer border-b-2 py-1.5 font-semibold uppercase", tab === t ? "border-marigold" : "border-transparent text-ivory/50")}>
                {t === "style" ? "Customise" : t}
              </button>
            ))}
          </div>

          {tab === "specs" && (
            <div className="mt-3 space-y-2">
              {BARS.map(([label, frac, text]) => (
                <div key={label}>
                  <div className="flex justify-between text-sm"><span className="text-ivory/70">{label}</span><span>{text(stats)}</span></div>
                  <div className="h-1.5 bg-ivory/10"><div className="h-full bg-marigold transition-all duration-300" style={{ width: `${Math.min(1, frac(stats)) * 100}%` }} /></div>
                </div>
              ))}
            </div>
          )}

          {tab === "upgrades" && (
            <div className="mt-3 space-y-2">
              {!owned && <p className="text-sm text-ivory/60">Buy this vehicle to upgrade it.</p>}
              {(Object.keys(UPGRADE_INFO) as UpgradeKey[]).map((k) => {
                const max = ups[k] >= MAX_UPGRADE, cost = upgradeCost(v, ups[k]);
                return (
                  <div key={k} className="flex items-center justify-between gap-2 bg-slate1 p-2.5">
                    <div>
                      <div className="font-display text-lg leading-none font-bold uppercase">{UPGRADE_INFO[k].label}</div>
                      <div className="text-xs text-ivory/55">{UPGRADE_INFO[k].effect}</div>
                      <div className="mt-1 flex gap-1">{Array.from({ length: MAX_UPGRADE }, (_, i) => <span key={i} className={cn("h-1.5 w-6", i < ups[k] ? "bg-marigold" : "bg-ivory/15")} />)}</div>
                    </div>
                    <Button className="shrink-0 px-3 py-1.5 text-base" data-testid={`up-${k}`} disabled={!owned || max || p.coins < cost} onClick={() => p.buyUpgrade(v.id, k)}>
                      {max ? "Max" : <><Coin /> {fmt(cost)}</>}
                    </Button>
                  </div>
                );
              })}
            </div>
          )}

          {tab === "style" && (
            <div className="mt-3 space-y-3">
              {!owned && <p className="text-sm text-ivory/60">Buy this vehicle to customise it.</p>}
              <Row label="Body paint">
                {PAINTS.map((c) => <Swatch key={c} color={c} on={cust.paint === c} disabled={!owned} onClick={() => custom({ paint: c })} />)}
              </Row>
              <Row label="Wheels">{option("rim", "five", "Five-spoke")}{option("rim", "multi", "Multi-spoke")}{option("rim", "steel", "Steel")}</Row>
              <Row label="Rim colour">
                {RIM_COLORS.map((c) => <Swatch key={c} color={c} on={cust.rimColor === c} disabled={!owned} onClick={() => custom({ rimColor: c })} />)}
              </Row>
              <Row label="Spoiler">{option("spoiler", "none", "None")}{option("spoiler", "lip", "Lip")}{option("spoiler", "wing", "Wing")}{option("spoiler", "gt", "GT")}</Row>
              <Row label="Extras">{option("stripes", true, "Racing stripes")}{option("roofRack", true, "Roof rack")}{option("tint", true, "Dark tint")}</Row>
              {note && <p className="text-sm text-crimson">{note}</p>}
            </div>
          )}
        </div>
        <div className="safe-b border-t border-ivory/10 p-3">
          {owned ? (
            <Button variant="primary" className="w-full short:py-1" onClick={onDrive}>Drive this car</Button>
          ) : level < v.level ? (
            <Button className="w-full" disabled>Reach level {v.level} · <Coin /> {fmt(v.price)}</Button>
          ) : (
            <Button variant="primary" className="w-full" disabled={p.coins < v.price} onClick={() => p.buyVehicle(v.id)}>Buy for <Coin /> {fmt(v.price)}</Button>
          )}
        </div>
      </motion.aside>
      <div className="font-display absolute bottom-3 left-4 text-xs tracking-widest text-ivory/45 uppercase portrait:bottom-[53%]">Drag to rotate · scroll to zoom</div>
    </div>
  );
}

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div>
    <div className="font-display mb-1 text-xs font-semibold tracking-widest text-ivory/55 uppercase">{label}</div>
    <div className="flex flex-wrap gap-1.5">{children}</div>
  </div>
);

const Swatch = ({ color, on, ...p }: { color: string; on: boolean; disabled: boolean; onClick: () => void }) => (
  <button {...p} aria-label={`colour ${color}`} className={cn("size-8 cursor-pointer rounded-full border-2 disabled:opacity-40", on ? "scale-110 border-marigold" : "border-ivory/20")} style={{ background: color }} />
);
