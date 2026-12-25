import { AnimatePresence, motion } from "motion/react";
import { input, type Control } from "../game/input";
import type { ModeDef } from "../game/data/modes";
import { useHud } from "../store/hud";
import { cn } from "../utils/cn";
import { Coin, fmt } from "./common";

export function Hud({ mode, touch, onPause, onCamera }: { mode: ModeDef; touch: boolean; onPause: () => void; onCamera: () => void }) {
  const d = useHud((s) => s.data);
  const toasts = useHud((s) => s.toasts);
  return (
    <div className="pointer-events-none absolute inset-0 select-none">
      <div className="safe absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-2 sm:p-4">
        <div className="hud-card min-w-28 sm:min-w-36">
          <div className="hud-label">Score</div>
          <div className="font-display text-2xl leading-none font-bold sm:text-3xl" data-testid="score">{fmt(d?.score ?? 0)}</div>
          <div className="mt-1 flex justify-between gap-3 text-xs text-ivory/80 sm:text-sm">
            <span>{((d?.distance ?? 0) / 1000).toFixed(2)} km</span>
            <span><Coin className="size-3" /> {fmt(d?.coins ?? 0)}</span>
          </div>
        </div>
        <div className="flex flex-col items-center gap-1 text-center">
          {d?.time != null && (
            <div className={cn("font-display rounded-[3px] bg-ink/80 px-4 text-3xl font-bold sm:text-4xl", d.time < 8 && "text-[#ff7a5c]")}>{d.time.toFixed(1)}</div>
          )}
          <div className="rounded-[3px] bg-ink/75 px-3 py-1 text-xs sm:text-sm" data-testid="objective">
            {mode.kind !== "endless" && <span className="font-display mr-2 font-semibold text-marigold uppercase max-sm:hidden">{mode.name}</span>}
            {d?.objective}
          </div>
        </div>
        <div className="pointer-events-auto flex gap-1.5">
          <button onClick={(e) => { e.currentTarget.blur(); onCamera(); }} aria-label="Switch camera" className="hud-btn" data-testid="camera">
            <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 7h4l2-3h6l2 3h4v12H3z" /><circle cx="12" cy="13" r="3.5" /></svg>
          </button>
          <button onClick={(e) => { e.currentTarget.blur(); onPause(); }} aria-label="Pause" className="hud-btn" data-testid="pause">
            <svg viewBox="0 0 24 24" className="size-6" fill="currentColor"><path d="M6 4h4v16H6zm8 0h4v16h-4z" /></svg>
          </button>
        </div>
      </div>

      <div className="absolute inset-x-0 top-[22%] flex flex-col items-center gap-1">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div key={t.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
              className={cn("font-display rounded-[3px] px-3 py-0.5 text-lg font-bold uppercase sm:text-2xl", t.tone === "good" ? "bg-marigold text-ink" : t.tone === "bad" ? "bg-crimson text-ivory" : "bg-ink/80")}>
              {t.text}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* speed cluster: moves under the score on touch screens so it never covers the car or the thumbs */}
      <div className={cn("absolute", touch ? "top-[6.4rem] left-2 sm:top-32 sm:left-4" : "safe-b right-4 bottom-2 sm:bottom-4")}>
        <div className={cn("hud-card", touch ? "w-32" : "w-36 sm:w-52")}>
          <div className="flex items-baseline justify-between">
            <span className={cn("font-display text-4xl leading-none font-bold tabular-nums", !touch && "sm:text-6xl", d?.boosting && "text-[#8fc8f5]")} data-testid="speed">{Math.round(d?.kmh ?? 0)}</span>
            <span className="text-xs text-ivory/60">{d?.offroad ? "OFF ROAD" : "km/h"}</span>
          </div>
          <Meter label="Nitro" value={d?.nitro ?? 1} color="#6fb4e8" />
          <Meter label="Car" value={(d?.health ?? 100) / 100} color={(d?.health ?? 100) > 35 ? "#7fae6a" : "#e0604b"} />
        </div>
      </div>

      {touch && <TouchControls />}
    </div>
  );
}

const Meter = ({ label, value, color }: { label: string; value: number; color: string }) => (
  <div className="mt-1.5 flex items-center gap-2">
    <span className="hud-label w-8">{label}</span>
    <div className="h-1.5 flex-1 bg-ivory/15">
      <div className="h-full" style={{ width: `${value * 100}%`, background: color }} />
    </div>
  </div>
);

function Pad({ c, label, className }: { c: Control; label: React.ReactNode; className?: string }) {
  const set = (down: boolean) => (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    if (down) e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.dataset.on = down ? "1" : "";
    input.setTouch(c, down);
  };
  return (
    <button data-testid={`touch-${c}`} onPointerDown={set(true)} onPointerUp={set(false)} onPointerCancel={set(false)} onLostPointerCapture={set(false)} onContextMenu={(e) => e.preventDefault()}
      className={cn("pointer-events-auto touch-none rounded-full border-2 border-ivory/40 bg-ink/55 font-display font-bold uppercase data-[on=1]:border-marigold data-[on=1]:bg-marigold/70", className)}>
      {label}
    </button>
  );
}

function TouchControls() {
  return (
    <>
      <div className="safe-b absolute bottom-4 left-3 flex gap-2.5">
        <Pad c="left" label="◀" className="size-[4.6rem] text-2xl sm:size-24" />
        <Pad c="right" label="▶" className="size-[4.6rem] text-2xl sm:size-24" />
      </div>
      <div className="safe-b absolute right-3 bottom-4 flex items-end gap-2.5">
        <div className="flex flex-col items-center gap-2.5">
          <Pad c="drift" label="Drift" className="size-12 text-xs" />
          <Pad c="brake" label="Brake" className="size-[4.2rem] text-sm sm:size-20" />
        </div>
        <div className="flex flex-col items-center gap-2.5">
          <Pad c="nitro" label="N₂O" className="size-14 text-base text-[#8fc8f5]" />
          <Pad c="gas" label="Gas" className="h-24 w-[4.6rem] text-lg sm:h-28 sm:w-20" />
        </div>
      </div>
    </>
  );
}
