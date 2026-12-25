import { MotionConfig } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { audio } from "./game/audio/audio";
import type { EnvId } from "./game/data/environments";
import { modeById } from "./game/data/modes";
import { defaultCustom, NO_UPGRADES, vehicleById } from "./game/data/vehicles";
import { input } from "./game/input";
import { Engine } from "./game/render/engine";
import { clearHud, toast, useHud } from "./store/hud";
import { useProfile, type RunSummary } from "./store/profile";
import { Page } from "./ui/common";
import { Garage } from "./ui/Garage";
import { Hud } from "./ui/Hud";
import { MainMenu, ModeSelect, type Screen } from "./ui/Menu";
import { PauseMenu, Results } from "./ui/Overlays";
import { Records, SettingsPanel } from "./ui/Panels";

type View = Screen | "drive";

export default function App() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState("");
  const [view, setView] = useState<View>("menu");
  const [modeId, setModeId] = useState("endless-prithvi");
  const [paused, setPaused] = useState(false);
  const [summary, setSummary] = useState<RunSummary | null>(null);
  const [region, setRegion] = useState<EnvId>("prithvi");
  const selected = useProfile((s) => s.selected);
  const [viewing, setViewing] = useState(selected);
  const settings = useProfile((s) => s.settings);
  const coarse = useRef(typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches);

  const shown = view === "garage" ? viewing : selected;
  const custom = useProfile((s) => s.custom[shown]);
  const upgrades = useProfile((s) => s.upgrades[shown]);

  const pause = useCallback((p: boolean) => {
    setPaused(p);
    engine.current?.setPaused(p);
  }, []);

  useEffect(() => {
    let e: Engine;
    try {
      e = new Engine(canvas.current!, useProfile.getState().settings, {
        hud: (data) => useHud.setState({ data }),
        message: toast,
        finish: (r) => setSummary(useProfile.getState().applyRun(r)),
        autoPause: () => pause(true),
      });
    } catch (err) {
      console.error(err);
      setFailed("This device or browser could not start WebGL, which the 3D game needs. Try an up-to-date browser with hardware acceleration enabled.");
      return;
    }
    engine.current = e;
    (window as unknown as { __hd?: Engine }).__hd = e;
    const lost = (ev: Event) => {
      ev.preventDefault();
      setFailed("The graphics context was lost. Reload the page to continue — your progress is saved.");
    };
    const node = canvas.current!;
    node.addEventListener("webglcontextlost", lost);
    const unlock = () => audio.unlock();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    setReady(true);
    return () => {
      node.removeEventListener("webglcontextlost", lost);
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      e.dispose();
      engine.current = null;
    };
  }, [pause]);

  // loadout → 3D model
  useEffect(() => {
    if (!ready) return;
    const def = vehicleById(shown);
    engine.current!.setLoadout({ vehicle: shown, custom: custom ?? defaultCustom(def), upgrades: upgrades ?? NO_UPGRADES });
  }, [ready, shown, custom, upgrades]);

  useEffect(() => {
    if (!ready) return;
    engine.current!.applySettings(settings);
    audio.setVolumes(settings.music, settings.sfx, settings.muted);
  }, [ready, settings]);

  // screen → 3D scene
  useEffect(() => {
    if (!ready) return;
    const e = engine.current!;
    if (view === "garage") e.showGarage();
    else if (view !== "drive") e.showMenu();
  }, [ready, view]);

  useEffect(() => {
    if (ready) engine.current!.start();
  }, [ready]);

  const startRun = useCallback((id: string) => {
    audio.unlock();
    const p = useProfile.getState();
    const e = engine.current!;
    // make sure the car on the road is the selected one (the garage may be previewing a locked car)
    e.setLoadout({ vehicle: p.selected, custom: p.custom[p.selected] ?? defaultCustom(vehicleById(p.selected)), upgrades: p.upgrades[p.selected] ?? NO_UPGRADES });
    clearHud();
    setModeId(id);
    setSummary(null);
    setPaused(false);
    setView("drive");
    e.startRun(modeById(id));
    (document.activeElement as HTMLElement | null)?.blur();
  }, []);

  const goto = (s: Screen) => {
    if (s === "garage") setViewing(useProfile.getState().selected);
    setSummary(null);
    setPaused(false);
    clearHud();
    setView(s);
  };

  useEffect(() => {
    const down = (ev: KeyboardEvent) => {
      if (view !== "drive") {
        if (ev.code === "Escape" && view !== "menu") goto("menu");
        return;
      }
      if (ev.code === "Escape" || ev.code === "KeyP") {
        if (!summary) pause(!paused);
      } else if (ev.code === "KeyC" && !ev.repeat) engine.current?.toggleCamera();
      else if (ev.code === "KeyR" && !ev.repeat) startRun(modeId);
      else if (!paused && !summary && input.press(ev.code)) ev.preventDefault();
    };
    const up = (ev: KeyboardEvent) => input.release(ev.code);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [view, paused, summary, modeId, pause, startRun]);

  const mode = modeById(modeId);
  const touch = settings.touch === "on" || (settings.touch === "auto" && coarse.current);

  return (
    <MotionConfig reducedMotion={settings.reducedMotion ? "always" : "user"}>
      <main className="relative h-dvh w-screen overflow-hidden bg-ink text-ivory">
        <canvas ref={canvas} className="absolute inset-0 size-full touch-none" aria-label="Himalayan Drive 3D view" />
        <a
          href="https://madebymanish.vercel.app/"
          target="_blank"
          rel="noopener noreferrer"
          className="font-display absolute bottom-2 left-1/2 z-50 -translate-x-1/2 text-[10px] tracking-widest text-ivory/45 uppercase transition-colors hover:text-ivory"
          aria-label="Made by Manish"
        >
          madebymanish
        </a>
        {failed ? (
          <div className="absolute inset-0 flex items-center justify-center bg-ink p-8 text-center">
            <p className="max-w-md">{failed}</p>
          </div>
        ) : !ready ? (
          <div className="font-display absolute inset-0 flex items-center justify-center text-2xl tracking-widest uppercase">Warming the engine…</div>
        ) : view === "menu" ? (
          <MainMenu go={goto} region={region} setRegion={setRegion} play={() => startRun(`endless-${region}`)} />
        ) : view === "modes" ? (
          <ModeSelect onBack={() => goto("menu")} onStart={startRun} />
        ) : view === "garage" ? (
          <Garage onBack={() => goto("menu")} viewing={viewing} setViewing={setViewing} onDrive={() => startRun(modeId)} />
        ) : view === "records" ? (
          <Page title="Driving records" onBack={() => goto("menu")}><Records /></Page>
        ) : view === "settings" ? (
          <Page title="Settings" onBack={() => goto("menu")}><SettingsPanel allowReset /></Page>
        ) : (
          <>
            {!summary && <Hud mode={mode} touch={touch} onPause={() => pause(true)} onCamera={() => engine.current?.toggleCamera()} />}
            {paused && !summary && <PauseMenu brief={mode.brief} onResume={() => pause(false)} onRestart={() => startRun(modeId)} onQuit={() => goto("menu")} />}
            {summary && <Results summary={summary} onRetry={() => startRun(modeId)} onGarage={() => goto("garage")} onMenu={() => goto("menu")} onModes={() => goto("modes")} />}
          </>
        )}
      </main>
    </MotionConfig>
  );
}
