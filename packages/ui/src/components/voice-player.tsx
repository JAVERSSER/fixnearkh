"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Loader2, Pause, Play } from "lucide-react";
import { cn } from "../lib/cn";
import { useLocale } from "../i18n/locale-provider";
import { useToast } from "./toast";

/** Only one voice message plays at a time. */
let playing: HTMLAudioElement | null = null;

/** Stops whichever voice message is playing (e.g. when a call starts). */
export function pauseVoicePlayback() {
  playing?.pause();
}

export function formatDuration(ms: number) {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/**
 * MediaRecorder files often carry no duration, which breaks seeking.
 * Jumping far past the end makes the browser work it out.
 */
async function resolveDuration(audio: HTMLAudioElement) {
  if (audio.readyState < 1) {
    await new Promise<void>((resolve, reject) => {
      audio.addEventListener("loadedmetadata", () => resolve(), { once: true });
      audio.addEventListener("error", () => reject(new Error("unsupported")), { once: true });
    });
  }
  if (Number.isFinite(audio.duration)) return;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, 1500);
    audio.addEventListener("seeked", () => { clearTimeout(timer); resolve(); }, { once: true });
    audio.currentTime = 1e7;
  });
  audio.currentTime = 0;
}

const BARS = 32;

/** A stand-in waveform until the real one is decoded: stable for the same clip length. */
function placeholderPeaks(seed: number) {
  let x = seed | 0 || 1;
  const rand = () => {
    x = (x + 0x6d2b79f5) | 0;
    let t = Math.imul(x ^ (x >>> 15), 1 | x);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const raw = Array.from({ length: BARS }, () => 0.25 + rand() * 0.75);
  return raw.map((v, i) => (v + (raw[i - 1] ?? v) + (raw[i + 1] ?? v)) / 3);
}

/** Loudest sample in each slice of the clip, scaled so the loudest bar is full height. */
async function decodePeaks(url: string) {
  const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) throw new Error("no audio context");
  const data = await (await fetch(url)).arrayBuffer();
  const ctx = new AudioCtx();
  try {
    const samples = (await ctx.decodeAudioData(data)).getChannelData(0);
    const size = Math.max(1, Math.floor(samples.length / BARS));
    const peaks = Array.from({ length: BARS }, (_, i) => {
      let max = 0;
      for (let j = i * size, end = Math.min(samples.length, j + size); j < end; j += 16) max = Math.max(max, Math.abs(samples[j] ?? 0));
      return max;
    });
    const top = Math.max(...peaks) || 1;
    return peaks.map((p) => Math.max(0.12, p / top));
  } finally {
    void ctx.close();
  }
}

type Props = {
  /** Returns a playable URL; called on first play. */
  load: () => Promise<string>;
  durationMs: number;
  /** White-on-brand colours for the viewer's own bubbles. */
  inverted?: boolean;
  className?: string;
};

export function VoicePlayer({ load, durationMs, inverted, className }: Props) {
  const { t } = useLocale();
  const toast = useToast();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const mounted = useRef(false);
  const [state, setState] = useState<"idle" | "loading" | "playing" | "paused">("idle");
  const [position, setPosition] = useState(0);
  const [peaks, setPeaks] = useState(() => placeholderPeaks(durationMs));
  /** Holds the --p (progress %) variable; painted per frame while playing, outside React. */
  const waveRef = useRef<HTMLDivElement>(null);

  const paint = (ms: number) => {
    waveRef.current?.style.setProperty("--p", `${Math.min(100, (ms / durationMs) * 100)}%`);
  };

  // Smooth progress while playing; timeupdate alone only fires a few times a second.
  useEffect(() => {
    if (state !== "playing") return;
    let frame = requestAnimationFrame(function tick() {
      const audio = audioRef.current;
      if (audio) paint(audio.currentTime * 1000);
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, durationMs]);

  useEffect(() => {
    if (state !== "playing") paint(position);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, position, durationMs]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const audio = audioRef.current;
      audioRef.current = null;
      audio?.pause();
      if (playing === audio) playing = null;
    };
  }, []);

  async function toggle() {
    if (state === "loading") return;
    if (state === "playing") {
      audioRef.current?.pause();
      return;
    }
    try {
      let audio = audioRef.current;
      if (!audio) {
        setState("loading");
        const url = await load();
        audio = new Audio(url);
        decodePeaks(url).then((p) => { if (mounted.current) setPeaks(p); }, () => {});
        await resolveDuration(audio);
        if (!mounted.current) return;
        const a = audio;
        a.addEventListener("timeupdate", () => setPosition(a.currentTime * 1000));
        a.addEventListener("play", () => setState("playing"));
        a.addEventListener("pause", () => setState("paused"));
        a.addEventListener("ended", () => { a.currentTime = 0; setPosition(0); });
        audioRef.current = a;
      }
      if (playing !== audio) playing?.pause();
      playing = audio;
      await audio.play();
    } catch (e) {
      // Pausing straight after play rejects with AbortError; that isn't a failure.
      if (!mounted.current || (e as Error).name === "AbortError") return;
      audioRef.current = null;
      setState("idle");
      toast({ tone: "error", title: "Couldn't play this voice message", description: "Check your connection, or try another browser." });
    }
  }

  const label = state === "playing" ? t("voice.pause") : t("voice.play");
  return (
    <div role="group" aria-label={t("voice.message")} className={cn("flex items-center gap-2.5", className)}>
      <button type="button" onClick={toggle} aria-label={label} title={label} className={cn("flex size-9 shrink-0 items-center justify-center rounded-full", inverted ? "bg-white/20 text-white hover:bg-white/30" : "bg-mint-soft text-brand hover:bg-mint")}>
        {state === "loading" ? <Loader2 className="size-4 animate-spin" /> : state === "playing" ? <Pause className="size-4" /> : <Play className="size-4" />}
      </button>
      <div ref={waveRef} className="relative h-8 min-w-0 flex-1">
        <Wave peaks={peaks} playing={state === "playing"} className={inverted ? "bg-white/40" : "bg-ink-subtle/40"} />
        <Wave
          peaks={peaks}
          playing={state === "playing"}
          className={inverted ? "bg-white" : "bg-brand"}
          style={{ clipPath: "inset(0 calc(100% - var(--p, 0%)) 0 0)" }}
        />
        <input
          type="range"
          min={0}
          max={durationMs}
          step={100}
          value={Math.min(position, durationMs)}
          disabled={!audioRef.current}
          aria-label={t("voice.message")}
          aria-valuetext={formatDuration(position)}
          onChange={(e) => {
            const audio = audioRef.current;
            if (!audio) return;
            audio.currentTime = Number(e.target.value) / 1000;
            setPosition(Number(e.target.value));
          }}
          className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-default"
        />
      </div>
      <span className="w-9 shrink-0 text-right text-2xs tabular">{formatDuration(state === "playing" || position > 0 ? position : durationMs)}</span>
    </div>
  );
}

/** One layer of bars; the played layer sits on top, clipped to the progress. */
function Wave({ peaks, playing, className, style }: { peaks: number[]; playing: boolean; className: string; style?: CSSProperties }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-between gap-px" style={style}>
      {peaks.map((p, i) => (
        <span
          key={i}
          className={cn("w-[3px] rounded-full transition-[height] duration-300", className, playing && "animate-wave motion-reduce:animate-none")}
          style={{ height: `${Math.round(p * 100)}%`, animationDelay: `${-(i * 83) % 900}ms` }}
        />
      ))}
    </div>
  );
}
