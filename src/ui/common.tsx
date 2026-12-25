import { motion } from "motion/react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { audio } from "../game/audio/audio";
import { levelForXp, useProfile, xpForLevel } from "../store/profile";
import { cn } from "../utils/cn";

export const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

type Variant = "primary" | "solid" | "ghost" | "danger";
export function Button({ variant = "solid", className, onClick, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      {...p}
      onClick={(e) => {
        audio.unlock();
        audio.click();
        onClick?.(e);
      }}
      className={cn(
        "font-display cursor-pointer select-none rounded-[3px] px-5 py-2.5 text-lg font-semibold tracking-wider uppercase transition-[background-color,transform,color] duration-150 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-40",
        variant === "primary" && "bg-marigold text-ink hover:bg-[#ec9640]",
        variant === "solid" && "bg-slate2 text-ivory hover:bg-[#45474d]",
        variant === "ghost" && "border border-ivory/25 bg-ink/70 text-ivory hover:border-ivory/60",
        variant === "danger" && "bg-crimson text-ivory hover:bg-[#c9493a]",
        className,
      )}
    />
  );
}

export function Coin({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={cn("inline-block size-4", className)} aria-label="coins">
      <circle cx="10" cy="10" r="9" fill="#e3b23c" />
      <path d="M4 13.5 8.2 7l2.6 3.6 1.7-2.1 3.5 5z" fill="#7a5312" />
    </svg>
  );
}

export function Wallet() {
  const coins = useProfile((s) => s.coins);
  const xp = useProfile((s) => s.xp);
  const lvl = levelForXp(xp);
  const frac = (xp - xpForLevel(lvl)) / (xpForLevel(lvl + 1) - xpForLevel(lvl));
  return (
    <div className="pointer-events-auto flex items-center gap-4 rounded-[3px] bg-ink/85 px-4 py-2">
      <div>
        <div className="font-display text-sm font-semibold tracking-widest text-ivory/70 uppercase">Level {lvl}</div>
        <div className="mt-0.5 h-1 w-20 bg-ivory/15">
          <div className="h-full bg-marigold" style={{ width: `${frac * 100}%` }} />
        </div>
      </div>
      <div className="font-display flex items-center gap-1.5 text-xl font-bold" data-testid="coins">
        <Coin /> {fmt(coins)}
      </div>
    </div>
  );
}

export function Logo({ small }: { small?: boolean }) {
  return (
    <div className="select-none">
      <svg viewBox="0 0 120 34" className={small ? "h-5" : "h-7 sm:h-10"} aria-hidden>
        <path d="M0 33 30 6l10 11L58 0l24 26 8-8 30 15z" fill="#f2ecdd" />
        <path d="m58 0 11 12-7-2-4 5-4-6-6 3z" fill="#7fa3c4" />
        <path d="M54 33 60 16h3l9 17h-8l-2-7-2 7z" fill="#d9822b" />
      </svg>
      <h1 className={cn("font-display leading-[0.86] font-bold tracking-tight uppercase", small ? "text-2xl" : "text-5xl sm:text-7xl lg:text-8xl")}>
        Himalayan
        <br />
        <span className="text-marigold">Drive</span>
      </h1>
    </div>
  );
}

/** Full-height sheet used by the menu sub-screens. */
export function Page({ title, kicker, onBack, children, wide }: { title: string; kicker?: string; onBack: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <motion.div className="absolute inset-0 overflow-y-auto bg-ink/90" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <div className={cn("safe mx-auto px-4 pt-4 pb-10 sm:px-8", wide ? "max-w-6xl" : "max-w-3xl")}>
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <Button variant="ghost" onClick={onBack}>← Back</Button>
          <Wallet />
        </div>
        {kicker && <div className="font-display text-sm font-semibold tracking-[0.3em] text-marigold uppercase">{kicker}</div>}
        <h2 className="font-display mb-5 text-4xl font-bold uppercase sm:text-5xl">{title}</h2>
        {children}
      </div>
    </motion.div>
  );
}
