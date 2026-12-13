"use client";

import { useCallback, useEffect, useRef, useState, type Ref } from "react";
import { ChevronLeft, ChevronUp, Loader2, Lock, Mic, Pause, RotateCcw, SendHorizontal, Trash2 } from "lucide-react";
import { cn } from "../lib/cn";
import { playUiSound } from "../lib/sounds";
import { useLocale } from "../i18n/locale-provider";
import { IconButton } from "./icon-button";
import { VoicePlayer, formatDuration } from "./voice-player";

/** The database accepts up to 305 s, leaving room for timer drift. */
const MAX_MS = 5 * 60 * 1000;
const MIN_MS = 500;
const FORMATS = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"];

type State = "idle" | "requesting" | "recording" | "paused" | "preview";
type Recording = { blob: Blob; url: string; durationMs: number };

function describeError(e: unknown) {
  switch ((e as DOMException)?.name) {
    case "NotAllowedError": return "Allow microphone access in your browser settings, then try again.";
    case "NotFoundError": return "No microphone was found on this device.";
    case "NotReadableError": return "Your microphone is being used by another app.";
    default: return "The microphone couldn't be started.";
  }
}

export type VoiceRecorder = ReturnType<typeof useVoiceRecorder>;

/**
 * Records one clip with MediaRecorder: record → pause/resume → stop.
 * With `onRecorded`, a finished clip is handed over right away (auto send);
 * without it, the clip goes to preview so it can be sent or redone.
 */
export function useVoiceRecorder(onError: (message: string) => void, onRecorded?: (blob: Blob, durationMs: number) => void) {
  const [state, setState] = useState<State>("idle");
  const [elapsed, setElapsed] = useState(0);
  const [recording, setRecording] = useState<Recording | null>(null);
  /** The live microphone, for the recording waveform. */
  const [stream, setStream] = useState<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const url = useRef<string | null>(null);
  /** Changes on every start/cancel so late callbacks from an old attempt are ignored. */
  const attempt = useRef(0);
  const clock = useRef({ total: 0, since: 0 });
  const onErrorRef = useRef(onError);
  useEffect(() => { onErrorRef.current = onError; }, [onError]);
  const onRecordedRef = useRef(onRecorded);
  useEffect(() => { onRecordedRef.current = onRecorded; }, [onRecorded]);

  const time = () => clock.current.total + (clock.current.since ? performance.now() - clock.current.since : 0);
  const holdClock = () => { clock.current = { total: time(), since: 0 }; };

  const discard = useCallback(() => {
    attempt.current++;
    const r = recorder.current;
    recorder.current = null;
    if (r && r.state !== "inactive") r.stop();
    r?.stream.getTracks().forEach((track) => track.stop());
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = null;
  }, []);
  useEffect(() => discard, [discard]);

  const reset = useCallback(() => {
    discard();
    setRecording(null);
    setStream(null);
    setElapsed(0);
    setState("idle");
  }, [discard]);

  const start = useCallback(async () => {
    discard();
    const id = attempt.current;
    setRecording(null);
    setStream(null);
    setElapsed(0);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setState("idle");
      onErrorRef.current("Voice messages need a modern browser and a secure (https) page.");
      return;
    }
    setState("requesting");
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      if (id !== attempt.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const mimeType = FORMATS.find((f) => MediaRecorder.isTypeSupported(f));
      const r = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32_000 });
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      r.onstop = () => {
        r.stream.getTracks().forEach((track) => track.stop());
        if (id !== attempt.current) return;
        setStream(null);
        holdClock();
        const durationMs = Math.min(Math.round(clock.current.total), MAX_MS);
        if (!chunks.length || durationMs < MIN_MS) {
          setState("idle");
          onErrorRef.current("That recording was too short.");
          return;
        }
        // Storage checks the plain type, without the codecs part.
        const blob = new Blob(chunks, { type: (r.mimeType || "audio/webm").split(";")[0] });
        if (onRecordedRef.current) {
          recorder.current = null;
          setElapsed(0);
          setState("idle");
          onRecordedRef.current(blob, durationMs);
          return;
        }
        url.current = URL.createObjectURL(blob);
        setRecording({ blob, url: url.current, durationMs });
        setState("preview");
      };
      recorder.current = r;
      setStream(stream);
      r.start(1000);
      clock.current = { total: 0, since: performance.now() };
      setState("recording");
    } catch (e) {
      stream?.getTracks().forEach((track) => track.stop());
      if (id !== attempt.current) return;
      setState("idle");
      onErrorRef.current(describeError(e));
    }
  }, [discard]);

  const pause = useCallback(() => {
    if (recorder.current?.state !== "recording") return;
    recorder.current.pause();
    holdClock();
    setState("paused");
  }, []);

  const resume = useCallback(() => {
    if (recorder.current?.state !== "paused") return;
    recorder.current.resume();
    clock.current.since = performance.now();
    setState("recording");
  }, []);

  const stop = useCallback(() => {
    if (recorder.current && recorder.current.state !== "inactive") recorder.current.stop();
  }, []);

  useEffect(() => {
    if (state !== "recording") return;
    const timer = setInterval(() => {
      setElapsed(time());
      if (time() >= MAX_MS) stop();
    }, 200);
    return () => clearInterval(timer);
  }, [state, stop]);

  return { state, elapsed, recording, stream, start, pause, resume, stop, reset };
}

/**
 * Scrolling bars of the microphone level, newest on the right. Drawn per frame
 * straight to the DOM, so React doesn't re-render while you speak. Freezes while paused.
 */
export function LiveWave({ stream, active, bars = 28, className }: { stream: MediaStream | null; active: boolean; bars?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const activeRef = useRef(active);
  useEffect(() => { activeRef.current = active; }, [active]);

  useEffect(() => {
    const el = ref.current;
    const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!stream || !el || !AudioCtx) return;
    const ctx = new AudioCtx();
    void ctx.resume();
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    source.connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    const levels: number[] = Array.from({ length: bars }, () => 0.08);
    const spans = Array.from(el.children) as HTMLElement[];
    let peak = 0;
    let last = 0;
    let frame = requestAnimationFrame(function tick(now) {
      frame = requestAnimationFrame(tick);
      analyser.getByteTimeDomainData(samples);
      let sum = 0;
      for (const v of samples) sum += ((v - 128) / 128) ** 2;
      peak = Math.max(peak, Math.sqrt(sum / samples.length));
      if (now - last < 80) return;
      last = now;
      if (activeRef.current) {
        levels.shift();
        levels.push(Math.min(1, Math.max(0.08, Math.sqrt(peak) * 1.6)));
        levels.forEach((l, i) => { if (spans[i]) spans[i].style.height = `${Math.round(l * 100)}%`; });
      }
      peak = 0;
    });
    return () => {
      cancelAnimationFrame(frame);
      source.disconnect();
      void ctx.close();
    };
  }, [stream, bars]);

  return (
    <div ref={ref} aria-hidden className={cn("flex h-7 items-center justify-between gap-px", className)}>
      {Array.from({ length: bars }, (_, i) => (
        <span key={i} className="h-[8%] w-[3px] rounded-full bg-brand transition-[height] duration-100 ease-out motion-reduce:transition-none" />
      ))}
    </div>
  );
}

/** Replaces the composer while a voice message is being made. */
export function VoiceRecorderBar({ recorder: r, holding = false, gestureRef, resumeDisabled, onSend }: {
  recorder: VoiceRecorder;
  /** The mic is being held down: show the slide-to-cancel / slide-to-lock UI. */
  holding?: boolean;
  /**
   * Gets the CSS variables of the hold gesture, written outside React for smooth
   * 60 fps dragging: --x, --y (px, ≤ 0) and --cancel, --lock (progress 0–1).
   */
  gestureRef?: Ref<HTMLDivElement>;
  resumeDisabled?: boolean;
  onSend: (blob: Blob, durationMs: number) => void;
}) {
  const { t } = useLocale();
  const clip = r.recording;
  const enter = "animate-fade-in motion-reduce:animate-none";
  return (
    <div ref={gestureRef} className={cn("relative flex shrink-0 touch-none select-none items-center gap-1 border-t border-line bg-surface p-2 sm:gap-2 sm:px-4 sm:py-3", enter)}>
      {holding ? (
        <>
          <div className="flex h-10 min-w-0 flex-1 items-center gap-2 overflow-hidden pl-2 pr-14 text-sm">
            <span aria-hidden className="size-2.5 shrink-0 animate-pulse rounded-full bg-danger" />
            <span role="timer" className="w-10 shrink-0 font-medium tabular">{formatDuration(r.elapsed)}</span>
            <LiveWave stream={r.stream} active={r.state === "recording"} bars={10} className="w-14 shrink-0" />
            <span
              role="status"
              className="mx-auto flex items-center gap-1 whitespace-nowrap text-ink-muted will-change-transform"
              style={{ transform: "translateX(var(--x, 0px))", opacity: "calc(1 - var(--cancel, 0))" }}
            >
              {r.state === "requesting" ? t("voice.allow") : <><ChevronLeft className="size-4 animate-pulse" aria-hidden /> {t("voice.slideCancel")}</>}
            </span>
          </div>

          {/* Lock target: rises a little with the finger, its arrow fades as the lock gets close. */}
          <div
            aria-hidden
            className={cn("pointer-events-none absolute bottom-full right-2 z-10 mb-3 flex w-10 flex-col items-center gap-1 rounded-full border border-line bg-surface py-3 text-ink-muted shadow-float will-change-transform sm:right-4", enter)}
            style={{ transform: "translateY(calc(var(--y, 0px) * 0.35))" }}
          >
            <Lock className="size-4" style={{ color: "color-mix(in srgb, var(--color-brand) calc(var(--lock, 0) * 100%), currentColor)" }} />
            <ChevronUp className="size-4 animate-bounce motion-reduce:animate-none" style={{ opacity: "calc(1 - var(--lock, 0))" }} />
          </div>

          {/* The mic follows the finger, sitting where the mic button was. */}
          <div
            aria-hidden
            className="pointer-events-none absolute right-2 top-1/2 z-10 -mt-5 size-10 will-change-transform sm:right-4"
            style={{ transform: "translate(var(--x, 0px), var(--y, 0px))" }}
          >
            <span className="absolute -inset-3 rounded-full bg-brand/30 animate-pulse-ring motion-reduce:animate-none" />
            <span
              className="absolute -inset-3 flex items-center justify-center rounded-full bg-brand text-white shadow-float animate-pop-in motion-reduce:animate-none"
              style={{ opacity: "calc(1 - var(--cancel, 0) * 0.5)" }}
            >
              <Mic className="size-6" />
            </span>
          </div>
        </>
      ) : (
        <>
          <IconButton data-voice-cancel label={t("voice.cancel")} icon={<Trash2 />} onClick={() => { playUiSound("record-cancel"); r.reset(); }} className={cn("text-danger", enter)} />
          {r.state === "preview" && clip ? (
            <>
              <VoicePlayer key={clip.url} load={async () => clip.url} durationMs={clip.durationMs} className="min-w-0 flex-1" />
              <IconButton label={t("voice.again")} icon={<RotateCcw />} onClick={r.start} disabled={resumeDisabled} />
              <IconButton label={t("chat.send")} icon={<SendHorizontal />} variant="solid" onClick={() => { playUiSound("voice-sent"); onSend(clip.blob, clip.durationMs); r.reset(); }} />
            </>
          ) : r.state === "requesting" ? (
            <p role="status" className="flex h-10 flex-1 items-center gap-2 text-sm text-ink-muted">
              <Loader2 className="size-4 animate-spin" aria-hidden /> {t("voice.allow")}
            </p>
          ) : (
            <>
              <div className="flex h-10 min-w-0 flex-1 items-center gap-2 text-sm">
                <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full bg-danger", r.state === "recording" && "animate-pulse")} />
                <span role="status" className={cn("flex shrink-0 items-center gap-1.5 text-ink-muted", r.state === "recording" && "max-sm:sr-only")}>
                  <Lock className="size-3.5" aria-hidden /> {r.state === "paused" ? t("voice.paused") : t("voice.recording")}
                </span>
                <LiveWave stream={r.stream} active={r.state === "recording"} className={cn("min-w-0 flex-1 transition-opacity", r.state === "paused" && "opacity-40")} />
                <span role="timer" className="ml-auto shrink-0 font-medium tabular">{formatDuration(r.elapsed)} <span className="text-ink-subtle">/ {formatDuration(MAX_MS)}</span></span>
              </div>
              {r.state === "paused"
                ? <IconButton label={t("voice.resume")} icon={<Mic />} onClick={r.resume} disabled={resumeDisabled} className={enter} />
                : <IconButton label={t("voice.pause")} icon={<Pause />} onClick={r.pause} className={enter} />}
              <IconButton label={t("chat.send")} icon={<SendHorizontal />} variant="solid" onClick={r.stop} className="animate-pop-in motion-reduce:animate-none" />
            </>
          )}
        </>
      )}
    </div>
  );
}
