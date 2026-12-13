"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Maximize, Mic, MicOff, Minimize, Phone, PhoneOff, SwitchCamera, Video, VideoOff } from "lucide-react";
import { Avatar, cn, formatDuration, pauseVoicePlayback } from "@fixnear/ui";
import { useLocale, type TranslationKey } from "@fixnear/ui/i18n";
import { useCallState } from "../hooks/use-call-state";
import type { CallManager, CallPhase, CallState } from "../lib/call-manager";
import { playTone } from "../lib/ringtone";

const PHASE_LABEL: Partial<Record<CallPhase, TranslationKey>> = {
  calling: "call.calling", ringing: "call.ringing", connecting: "call.connecting", connected: "call.connected", reconnecting: "call.reconnecting",
};

/** Incoming-call card and the call screen. Sits under toasts (z-60) and over dialogs (z-50). */
export function CallOverlay({ calls }: { calls: CallManager }) {
  const call = useCallState(calls);
  const tone = call.phase === "incoming" && !call.accepting ? "incoming" : call.phase === "ringing" ? "ringback" : null;
  useEffect(() => (tone ? playTone(tone) : undefined), [tone]);
  const active = call.phase !== "idle";
  useEffect(() => {
    if (active) pauseVoicePlayback();
  }, [active]);

  if (call.phase === "idle") return null;
  if (call.phase === "incoming") return <IncomingCall call={call} calls={calls} />;
  return <CallScreen call={call} calls={calls} />;
}

function IncomingCall({ call, calls }: { call: CallState; calls: CallManager }) {
  const { t } = useLocale();
  const accept = useRef<HTMLButtonElement>(null);
  useEffect(() => accept.current?.focus(), []);
  return (
    <div className="fixed inset-0 z-[55] flex items-start justify-center bg-brand-deep/40 p-4 sm:items-center">
      <div role="alertdialog" aria-modal="true" aria-labelledby="incoming-name" aria-describedby="incoming-kind" className="w-full max-w-sm rounded-2xl bg-surface p-6 text-center shadow-float">
        <span className="relative mx-auto flex w-fit">
          <span aria-hidden className="absolute inset-0 animate-ping rounded-full bg-mint motion-reduce:hidden" />
          <Avatar name={call.peer.name} src={call.peer.avatarUrl} size="xl" />
        </span>
        <p id="incoming-name" className="mt-4 truncate text-lg font-semibold">{call.peer.name}</p>
        <p id="incoming-kind" className="text-sm text-ink-muted">{t(call.type === "video" ? "call.incomingVideo" : "call.incomingVoice")}</p>
        {call.notice && <p role="alert" className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger">{call.notice}</p>}
        <div className="mt-6 flex justify-center gap-10">
          <RoundButton label={t("call.decline")} tone="danger" onClick={calls.hangup} caption><PhoneOff /></RoundButton>
          <RoundButton ref={accept} label={call.accepting ? t("call.connecting") : t("call.accept")} tone="accept" onClick={() => void calls.accept()} disabled={call.accepting} caption>
            {call.type === "video" ? <Video /> : <Phone />}
          </RoundButton>
        </div>
      </div>
    </div>
  );
}

function CallScreen({ call, calls }: { call: CallState; calls: CallManager }) {
  const { t } = useLocale();
  const screen = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const ended = call.phase === "ended";
  const video = call.type === "video";
  const live = call.phase === "connected" || call.phase === "reconnecting";
  const showRemote = video && live && call.peerMedia.camera;

  useEffect(() => {
    screen.current?.focus();
    const update = () => setFullscreen(document.fullscreenElement === screen.current);
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);

  const toggleFullscreen = () => void (fullscreen ? document.exitFullscreen() : screen.current?.requestFullscreen())?.catch(() => {});
  // iPhone Safari has no element fullscreen; the call screen already fills the page there.
  const canFullscreen = video && document.fullscreenEnabled;

  return (
    <div ref={screen} tabIndex={-1} role="dialog" aria-modal="true" aria-label={`${t(video ? "call.video" : "call.voice")}: ${call.peer.name}`} className="fixed inset-0 z-[55] flex flex-col overflow-hidden bg-brand-deep text-white outline-none">
      <RemoteAudio stream={call.remoteStream} />
      {showRemote && <StreamVideo stream={call.remoteStream} className="absolute inset-0 size-full object-contain" />}

      <div className={cn("relative z-10 px-4 text-center", showRemote ? "bg-gradient-to-b from-black/60 to-transparent pb-8 pt-[max(1rem,env(safe-area-inset-top))]" : "flex flex-1 flex-col items-center justify-center")}>
        {!showRemote && <Avatar name={call.peer.name} src={call.peer.avatarUrl} size="xl" className="mb-5 self-center" />}
        <p className="max-w-full truncate text-xl font-semibold">{call.peer.name}</p>
        <p role="status" className="mt-1 text-sm text-white/80">{t(ended ? call.outcome! : PHASE_LABEL[call.phase]!)}</p>
        {call.connectedAt !== null && <CallTimer since={call.connectedAt} stopped={ended} />}
        {live && !call.peerMedia.mic && <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-black/30 px-3 py-1 text-xs"><MicOff className="size-3.5" aria-hidden /> {t("call.peerMuted")}</p>}
      </div>
      {showRemote && <div className="flex-1" />}

      {video && call.cameraOn && call.localStream && (
        <StreamVideo
          // A new key re-attaches the preview after a camera switch.
          key={call.localStream.getVideoTracks()[0]?.id}
          stream={call.localStream}
          className={cn("absolute right-4 top-[max(1rem,env(safe-area-inset-top))] z-20 h-40 w-28 rounded-xl border border-white/30 bg-black object-cover shadow-float sm:h-36 sm:w-56", call.mirrored && "-scale-x-100")}
        />
      )}

      <div className={cn("relative z-10 px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-6", showRemote && "bg-gradient-to-t from-black/60 to-transparent")}>
        {call.notice && !ended && <p role="alert" className="mx-auto mb-4 w-fit max-w-full rounded-lg bg-black/50 px-3 py-2 text-center text-xs">{call.notice}</p>}
        {!ended && (
          <div className="flex items-center justify-center gap-3 sm:gap-5">
            <RoundButton label={t(call.micOn ? "call.mute" : "call.unmute")} pressed={!call.micOn} onClick={calls.toggleMic}>{call.micOn ? <Mic /> : <MicOff />}</RoundButton>
            {video && <RoundButton label={t(call.cameraOn ? "call.cameraOff" : "call.cameraOn")} pressed={!call.cameraOn} disabled={call.cameraBusy} onClick={() => void calls.toggleCamera()}>{call.cameraOn ? <Video /> : <VideoOff />}</RoundButton>}
            {video && call.canSwitchCamera && <RoundButton label={t("call.switchCamera")} disabled={call.cameraBusy || !call.cameraOn} onClick={() => void calls.switchCamera()}><SwitchCamera /></RoundButton>}
            {canFullscreen && <RoundButton label={t(fullscreen ? "call.exitFullscreen" : "call.fullscreen")} onClick={toggleFullscreen}>{fullscreen ? <Minimize /> : <Maximize />}</RoundButton>}
            <RoundButton label={t("call.hangup")} tone="danger" onClick={calls.hangup}><PhoneOff /></RoundButton>
          </div>
        )}
      </div>
    </div>
  );
}

function CallTimer({ since, stopped }: { since: number; stopped: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (stopped) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [stopped]);
  return <p role="timer" className="mt-1 text-sm font-medium tabular">{formatDuration(Math.floor((now - since) / 1000) * 1000)}</p>;
}

/** Sound always plays here, so it doesn't depend on whether video is showing. */
function RemoteAudio({ stream }: { stream: MediaStream | null }) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    if (!ref.current || ref.current.srcObject === stream) return;
    ref.current.srcObject = stream;
    if (stream) void ref.current.play().catch(() => {});
  }, [stream]);
  return <audio ref={ref} autoPlay />;
}

function StreamVideo({ stream, className }: { stream: MediaStream | null; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
  }, [stream]);
  return <video ref={ref} autoPlay playsInline muted className={className} />;
}

type RoundButtonProps = { label: string; onClick: () => void; children: ReactNode; tone?: "default" | "danger" | "accept"; pressed?: boolean; disabled?: boolean; caption?: boolean; ref?: React.Ref<HTMLButtonElement> };

function RoundButton({ label, onClick, children, tone = "default", pressed, disabled, caption, ref }: RoundButtonProps) {
  const color = tone === "danger" ? "bg-danger text-white hover:bg-danger/90" : tone === "accept" ? "bg-brand text-white hover:bg-brand-hover" : pressed ? "bg-white text-brand-deep" : "bg-white/15 text-white hover:bg-white/25";
  return (
    <span className="flex flex-col items-center gap-1.5">
      <button ref={ref} type="button" onClick={onClick} disabled={disabled} aria-label={label} title={label} className={cn("flex size-12 items-center justify-center rounded-full outline-offset-2 transition-colors disabled:opacity-50 sm:size-14 [&_svg]:size-5 sm:[&_svg]:size-6", color)}>
        {children}
      </button>
      {caption && <span aria-hidden className="text-xs text-ink-muted">{label}</span>}
    </span>
  );
}
