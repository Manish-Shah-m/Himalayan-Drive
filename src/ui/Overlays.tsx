import { animate, motion } from "motion/react";
import { useEffect, useState } from "react";
import { modeById } from "../game/data/modes";
import { ACHIEVEMENTS, type RunSummary } from "../store/profile";
import { Button, Coin, fmt, Wallet } from "./common";
import { SettingsPanel } from "./Panels";

export function PauseMenu({ onResume, onRestart, onQuit, brief }: { onResume: () => void; onRestart: () => void; onQuit: () => void; brief: string }) {
  const [settings, setSettings] = useState(false);
  return (
    <div className="absolute inset-0 flex overflow-y-auto bg-ink/80 p-4">
      <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} className="m-auto w-full max-w-md bg-ink p-5 short:max-w-lg short:p-3">
        <h2 className="font-display mb-1 text-4xl font-bold uppercase short:text-2xl">{settings ? "Settings" : "Paused"}</h2>
        {settings ? (
          <>
            <SettingsPanel />
            <Button className="mt-3 w-full" onClick={() => setSettings(false)}>Done</Button>
          </>
        ) : (
          <div className="flex flex-col gap-2">
            <p className="mb-2 text-sm text-ivory/65">{brief}</p>
            <Button variant="primary" onClick={onResume} data-testid="resume">Resume</Button>
            <Button onClick={onRestart}>Restart</Button>
            <Button onClick={() => setSettings(true)}>Settings</Button>
            <Button variant="ghost" onClick={onQuit} data-testid="quit">Main menu</Button>
          </div>
        )}
      </motion.div>
    </div>
  );
}

function CountUp({ to }: { to: number }) {
  const [v, set] = useState(0);
  useEffect(() => {
    const c = animate(0, to, { duration: 1, ease: "easeOut", onUpdate: set });
    return () => c.stop();
  }, [to]);
  return <>{fmt(v)}</>;
}

export function Results({ summary, onRetry, onGarage, onMenu, onModes }: { summary: RunSummary; onRetry: () => void; onGarage: () => void; onMenu: () => void; onModes: () => void }) {
  const r = summary.result;
  const mode = modeById(r.modeId);
  const rows: [string, string][] = [
    ["Distance", `${(r.distance / 1000).toFixed(2)} km`], ["Max speed", `${fmt(r.maxSpeed)} km/h`],
    ["Near misses", fmt(r.nearMisses)], ["Overtaken", fmt(r.overtakes)],
    ["Collisions", fmt(r.collisions)], ["Time", `${r.time.toFixed(1)} s`],
  ];
  const title = mode.kind === "endless" ? "Run over" : r.success ? "Completed" : "Failed";
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="absolute inset-0 flex overflow-y-auto bg-ink/85 p-3" data-testid="results">
      <motion.div initial={{ y: 20 }} animate={{ y: 0 }} className="m-auto w-full max-w-lg bg-ink p-5 short:max-w-2xl short:p-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="font-display text-sm font-semibold tracking-[0.25em] text-marigold uppercase">{mode.name}</div>
            <h2 className="font-display text-5xl leading-none font-bold uppercase short:text-3xl">{title}</h2>
            <p className="text-sm text-ivory/65">{r.reason}</p>
          </div>
          <div className="max-sm:hidden"><Wallet /></div>
        </div>
        <div className="my-3 flex items-end justify-between border-y border-ivory/15 py-3 short:my-2 short:py-1">
          <div>
            <div className="text-xs text-ivory/55">Final score{r.timeBonus ? ` (incl. ${fmt(r.timeBonus)} bonus)` : ""}</div>
            <div className="font-display text-6xl leading-none font-bold short:text-4xl" data-testid="final-score"><CountUp to={r.score} /></div>
          </div>
          {summary.newBest && (
            <motion.span initial={{ scale: 1.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.9 }} className="font-display -rotate-6 border-2 border-marigold px-2 py-1 font-bold text-marigold uppercase">
              New best
            </motion.span>
          )}
        </div>
        <div className="grid grid-cols-3 gap-x-3 gap-y-2 short:grid-cols-6">
          {rows.map(([k, v]) => (
            <div key={k}><div className="text-xs text-ivory/50">{k}</div><div className="font-display text-xl font-semibold">{v}</div></div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 bg-slate1 px-3 py-2 short:mt-1">
          <span><Coin /> +<CountUp to={summary.coins} /> coins</span>
          <span>+<CountUp to={summary.xp} /> XP</span>
          {summary.completionBonus > 0 && <span className="text-marigold">includes {fmt(summary.completionBonus)} completion reward</span>}
          {summary.levelUp && <span className="font-semibold text-[#9bd088]">Level {summary.levelUp} reached!</span>}
        </div>
        {summary.achievements.map((id) => {
          const a = ACHIEVEMENTS.find((x) => x.id === id)!;
          return <div key={id} className="mt-1 border-l-4 border-marigold bg-slate1 px-3 py-1 text-sm">Achievement: <b>{a.name}</b> · <Coin className="size-3" /> {a.coins}</div>;
        })}
        <div className="mt-4 grid grid-cols-2 gap-2 short:mt-2 short:grid-cols-4">
          <Button variant="primary" className="col-span-2 short:col-span-1" onClick={onRetry} data-testid="retry">Retry</Button>
          <Button onClick={onGarage}>Garage</Button>
          <Button onClick={onModes}>Modes</Button>
          <Button variant="ghost" className="col-span-2 short:col-span-1" onClick={onMenu}>Main menu</Button>
        </div>
      </motion.div>
    </motion.div>
  );
}
