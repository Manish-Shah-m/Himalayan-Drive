import { useState } from "react";
import { ENVS } from "../game/data/environments";
import { MODES } from "../game/data/modes";
import { ACHIEVEMENTS, useProfile, type Settings } from "../store/profile";
import { cn } from "../utils/cn";
import { Button, Coin, fmt } from "./common";

export function Records() {
  const { records, totals, achievements } = useProfile();
  const stats: [string, string][] = [
    ["Runs", fmt(totals.runs)], ["Total distance", `${(totals.distance / 1000).toFixed(1)} km`], ["Top speed", `${fmt(totals.topSpeed)} km/h`],
    ["Overtakes", fmt(totals.overtakes)], ["Near misses", fmt(totals.nearMisses)], ["Coins earned", fmt(totals.coinsEarned)],
  ];
  const played = MODES.filter((m) => records[m.id]);
  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {stats.map(([k, v]) => (
          <div key={k} className="bg-slate1 p-3">
            <div className="text-xs text-ivory/55">{k}</div>
            <div className="font-display text-3xl font-bold">{v}</div>
          </div>
        ))}
      </div>
      <section>
        <h3 className="font-display mb-2 text-2xl font-bold uppercase">Personal bests</h3>
        {!played.length && <p className="text-ivory/60">No runs yet. Your records will appear here after your first drive.</p>}
        <div className="divide-y divide-ivory/10">
          {played.map((m) => {
            const r = records[m.id];
            return (
              <div key={m.id} className="flex items-center justify-between gap-3 py-2">
                <div>
                  <div className="font-semibold">{m.kind === "endless" ? `Endless · ${ENVS[m.env].name}` : m.name}</div>
                  <div className="text-xs text-ivory/55">
                    {r.runs} run{r.runs > 1 ? "s" : ""} · furthest {(r.distance / 1000).toFixed(2)} km
                    {m.kind !== "endless" && r.time !== null && ` · fastest ${r.time.toFixed(1)} s`}
                  </div>
                </div>
                <div className="font-display text-2xl font-bold text-marigold">{r.score ? fmt(r.score) : "—"}</div>
              </div>
            );
          })}
        </div>
      </section>
      <section>
        <h3 className="font-display mb-2 text-2xl font-bold uppercase">Achievements {achievements.length}/{ACHIEVEMENTS.length}</h3>
        <div className="grid gap-2 sm:grid-cols-2">
          {ACHIEVEMENTS.map((a) => {
            const got = achievements.includes(a.id);
            return (
              <div key={a.id} className={cn("flex items-center justify-between border-l-4 bg-slate1 p-3", got ? "border-marigold" : "border-ivory/10 opacity-60")}>
                <div>
                  <div className="font-display text-lg leading-tight font-bold uppercase">{a.name}</div>
                  <div className="text-xs text-ivory/60">{a.desc}</div>
                </div>
                <div className="text-sm whitespace-nowrap">{got ? "✓" : <><Coin /> {a.coins}</>}</div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function Choice<K extends keyof Settings>({ label, k, options }: { label: string; k: K; options: [Settings[K], string][] }) {
  const value = useProfile((s) => s.settings[k]);
  const set = useProfile((s) => s.setSettings);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
      <span>{label}</span>
      <div className="flex flex-wrap gap-1">
        {options.map(([v, name]) => (
          <button key={name} onClick={() => set({ [k]: v } as Partial<Settings>)} className={cn("cursor-pointer rounded-[3px] px-3 py-1 text-sm", value === v ? "bg-marigold font-semibold text-ink" : "bg-slate2")}>
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}

function Slider({ label, k, min, max, step, show }: { label: string; k: "music" | "sfx" | "camDistance"; min: number; max: number; step: number; show: (v: number) => string }) {
  const value = useProfile((s) => s.settings[k]);
  const set = useProfile((s) => s.setSettings);
  return (
    <label className="flex items-center justify-between gap-4 py-2.5">
      <span className="w-32 shrink-0">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => set({ [k]: Number(e.target.value) })} className="w-full accent-[#d9822b]" />
      <span className="w-12 text-right text-sm text-ivory/60">{show(value)}</span>
    </label>
  );
}

export function SettingsPanel({ allowReset }: { allowReset?: boolean }) {
  const reset = useProfile((s) => s.reset);
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="divide-y divide-ivory/10">
      <Slider label="Music" k="music" min={0} max={1} step={0.05} show={(v) => `${Math.round(v * 100)}%`} />
      <Slider label="Sound effects" k="sfx" min={0} max={1} step={0.05} show={(v) => `${Math.round(v * 100)}%`} />
      <Choice label="Audio" k="muted" options={[[false, "On"], [true, "Muted"]]} />
      <Choice label="Graphics" k="quality" options={[["auto", "Auto"], ["low", "Low"], ["medium", "Medium"], ["high", "High"]]} />
      <Choice label="Time of day" k="time" options={[["auto", "Cycle"], ["dawn", "Dawn"], ["day", "Day"], ["dusk", "Dusk"], ["night", "Night"]]} />
      <Choice label="Weather (next run)" k="weather" options={[["auto", "Regional"], ["clear", "Clear"], ["rain", "Rain"], ["fog", "Fog"], ["snow", "Snow"]]} />
      <Slider label="Camera distance" k="camDistance" min={4.8} max={10} step={0.2} show={(v) => `${v.toFixed(1)} m`} />
      <Choice label="Auto accelerate" k="autoThrottle" options={[[false, "Off"], [true, "On"]]} />
      <Choice label="Touch controls" k="touch" options={[["auto", "Auto"], ["on", "Show"], ["off", "Hide"]]} />
      <Choice label="Reduced motion" k="reducedMotion" options={[[false, "Off"], [true, "On"]]} />
      <div className="py-3 text-sm text-ivory/55">W/↑ accelerate · S/↓ brake · A D/← → steer · Shift nitro · Space drift · C camera · Esc pause · R restart</div>
      {allowReset && (
        <div className="py-3">
          {confirm ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm">Erase all coins, cars, upgrades and records?</span>
              <Button variant="danger" onClick={() => { reset(); setConfirm(false); }} data-testid="confirm-reset">Yes, erase</Button>
              <Button variant="ghost" onClick={() => setConfirm(false)}>Cancel</Button>
            </div>
          ) : (
            <Button variant="ghost" onClick={() => setConfirm(true)}>Reset progress</Button>
          )}
        </div>
      )}
    </div>
  );
}
