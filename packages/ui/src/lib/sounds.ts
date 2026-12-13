/**
 * Small UI sounds, synthesized with Web Audio: no files to download.
 * Call from a tap/press handler the first time, so the browser lets audio play.
 */
export type UiSound = "record-start" | "voice-sent" | "record-cancel" | "message-received";

let ctx: AudioContext | null = null;
let lastReceived = 0;

function context() {
  if (typeof window === "undefined") return null;
  const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  ctx ??= new AudioCtx();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

// Browsers keep audio muted until the page is touched once. Wake it on the first
// tap or key press, so a message arriving later can still be heard.
if (typeof window !== "undefined") {
  const unlock = () => {
    context();
    window.removeEventListener("pointerdown", unlock, true);
    window.removeEventListener("keydown", unlock, true);
  };
  window.addEventListener("pointerdown", unlock, true);
  window.addEventListener("keydown", unlock, true);
}

/** One tone with a click-free envelope, gliding from `from` to `to` Hz. */
function tone(c: AudioContext, { from, to = from, at = 0, dur, type = "sine", gain = 0.18 }: { from: number; to?: number; at?: number; dur: number; type?: OscillatorType; gain?: number }) {
  const t = c.currentTime + at;
  const osc = c.createOscillator();
  const amp = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + dur);
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.exponentialRampToValueAtTime(gain, t + 0.008);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(amp).connect(c.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

export function playUiSound(sound: UiSound) {
  try {
    const c = context();
    if (!c) return;
    switch (sound) {
      case "record-start": // two quick rising blips
        tone(c, { from: 660, to: 760, dur: 0.07, gain: 0.14 });
        tone(c, { from: 880, to: 1040, at: 0.08, dur: 0.09, gain: 0.14 });
        break;
      case "voice-sent": // an upward swoosh with a soft pop on top
        tone(c, { from: 380, to: 1250, dur: 0.16, type: "triangle", gain: 0.12 });
        tone(c, { from: 1400, to: 1800, at: 0.13, dur: 0.08, gain: 0.08 });
        break;
      case "message-received": { // a soft two-note chime; a burst of messages chimes once
        const now = performance.now();
        if (now - lastReceived < 1500) return;
        lastReceived = now;
        tone(c, { from: 988, dur: 0.12, gain: 0.12 });
        tone(c, { from: 1319, at: 0.11, dur: 0.22, gain: 0.1 });
        break;
      }
      case "record-cancel": // a short falling tone
        tone(c, { from: 520, to: 240, dur: 0.14, type: "triangle", gain: 0.12 });
        break;
    }
  } catch {
    // Sounds are decoration: never let them break the UI.
  }
}
