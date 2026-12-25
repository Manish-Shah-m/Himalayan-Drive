import { motion } from "motion/react";
import { useState } from "react";
import { ENVS, ENV_LIST, type EnvId } from "../game/data/environments";
import { MODES, type ModeKind } from "../game/data/modes";
import { useProfile } from "../store/profile";
import { cn } from "../utils/cn";
import { Button, Coin, fmt, Logo, Page, Wallet } from "./common";
import { Preview } from "./Preview";

export type Screen = "menu" | "modes" | "garage" | "records" | "settings";

export function MainMenu({ go, play, region, setRegion }: { go: (s: Screen) => void; play: () => void; region: EnvId; setRegion: (e: EnvId) => void }) {
  const items: [Screen, string][] = [["garage", "Garage"], ["modes", "Game modes"], ["records", "Records"], ["settings", "Settings"]];
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col justify-between">
      <div className="absolute inset-y-0 left-0 hidden w-[38%] max-w-[34rem] bg-ink/85 landscape:block" style={{ clipPath: "polygon(0 0, 100% 0, 84% 100%, 0 100%)" }} />
      <motion.div className="safe relative flex h-full flex-col justify-between overflow-y-auto p-4 sm:p-8" initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }}>
        <div className="flex flex-col items-start gap-3 portrait:bg-ink/80 portrait:p-3 short:gap-1">
          <div className="short:hidden"><Logo /></div>
          <div className="hidden short:block"><Logo small /></div>
          <p className="font-display text-base font-semibold tracking-[0.18em] text-ivory/75 uppercase sm:text-lg short:hidden">Own the road. Conquer the mountains.</p>
        </div>
        <div className="pointer-events-auto flex w-full max-w-72 flex-col gap-2 portrait:max-w-none portrait:bg-ink/85 portrait:p-3">
          <label className="font-display flex items-center justify-between gap-3 text-sm tracking-widest text-ivory/60 uppercase">
            Route
            <select value={region} onChange={(e) => setRegion(e.target.value as EnvId)} className="cursor-pointer rounded-[3px] bg-slate2 px-2 py-1 text-base text-ivory">
              {ENV_LIST.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
          </label>
          <Button variant="primary" className="py-3.5 text-3xl short:py-2 short:text-2xl" onClick={play} data-testid="play">▶ Play</Button>
          <div className="grid grid-cols-2 gap-2 landscape:grid-cols-1 short:grid-cols-2!">
            {items.map(([s, label]) => (
              <Button key={s} variant="ghost" className="text-left short:py-1.5" onClick={() => go(s)}>{label}</Button>
            ))}
          </div>
        </div>
      </motion.div>
      <div className="absolute top-4 right-4 sm:top-8 sm:right-8 portrait:top-auto portrait:right-3 portrait:bottom-[16.5rem]"><Wallet /></div>
    </div>
  );
}

const TABS: [ModeKind, string, string][] = [
  ["endless", "Endless Highway", "Go as far as you can"],
  ["timeattack", "Time Attack", "Beat the clock"],
  ["challenge", "Traffic Challenge", "One clear objective"],
  ["mission", "Driving Missions", "Test your technique"],
];

export function ModeSelect({ onBack, onStart }: { onBack: () => void; onStart: (id: string) => void }) {
  const [tab, setTab] = useState<ModeKind>("endless");
  const records = useProfile((s) => s.records);
  return (
    <Page title="Choose your drive" kicker="Game modes" onBack={onBack} wide>
      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-ivory/15">
        {TABS.map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} className={cn("font-display cursor-pointer border-b-2 px-4 py-2 text-lg font-semibold whitespace-nowrap uppercase", tab === k ? "border-marigold text-ivory" : "border-transparent text-ivory/50")}>
            {label}
          </button>
        ))}
      </div>
      <p className="mb-4 text-ivory/60">{TABS.find((t) => t[0] === tab)![2]}.</p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {MODES.filter((m) => m.kind === tab).map((m, i) => {
          const rec = records[m.id];
          return (
            <motion.div key={m.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }} className="flex flex-col overflow-hidden rounded-[4px] bg-slate1">
              <div className="relative">
                <Preview env={m.env} className="h-32 w-full" />
                <span className="font-display absolute top-0 left-0 bg-ink/85 px-2 py-1 text-xs font-semibold tracking-widest uppercase">{ENVS[m.env].name}</span>
                {!!rec?.completed && m.kind !== "endless" && <span className="font-display absolute top-0 right-0 bg-pine px-2 py-1 text-xs font-bold uppercase">✓ Done</span>}
              </div>
              <div className="flex flex-1 flex-col gap-2 p-4">
                <h3 className="font-display text-2xl leading-none font-bold uppercase">{m.kind === "endless" ? ENVS[m.env].name : m.name}</h3>
                <p className="text-sm text-ivory/70">{m.brief}</p>
                <div className="mt-auto flex items-center justify-between pt-2 text-sm">
                  <span className="text-marigold" aria-label={`difficulty ${m.difficulty} of 3`}>
                    {"▲".repeat(m.difficulty)}<span className="text-ivory/20">{"▲".repeat(3 - m.difficulty)}</span>
                  </span>
                  <span className="flex items-center gap-1 text-ivory/80">
                    {m.kind === "endless" ? (rec ? `Best ${fmt(rec.score)}` : "Coins per km") : <><Coin />{fmt(rec?.completed ? m.reward * 0.25 : m.reward)} · {m.xp} XP</>}
                  </span>
                </div>
                <Button variant="primary" className="mt-1 py-1.5" onClick={() => onStart(m.id)} data-testid={`start-${m.id}`}>Drive</Button>
              </div>
            </motion.div>
          );
        })}
      </div>
    </Page>
  );
}
