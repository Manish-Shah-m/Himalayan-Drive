import { create } from "zustand";
import type { HudData } from "../game/render/engine";

export interface Toast { id: number; text: string; tone: "good" | "bad" | "info"; }

/** Volatile in-run state, refreshed ~12×/s by the engine; only the HUD subscribes. */
export const useHud = create<{ data: HudData | null; toasts: Toast[] }>(() => ({ data: null, toasts: [] }));

let id = 0;
export function toast(text: string, tone: Toast["tone"]) {
  const t = { id: ++id, text, tone };
  useHud.setState((s) => ({ toasts: [...s.toasts.filter((x) => x.text !== text).slice(-2), t] }));
  setTimeout(() => useHud.setState((s) => ({ toasts: s.toasts.filter((x) => x.id !== t.id) })), 1400);
}
export const clearHud = () => useHud.setState({ data: null, toasts: [] });
