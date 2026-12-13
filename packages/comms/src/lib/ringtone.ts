/** Generated tones, so no audio files are needed. Returns a stop function. */
export function playTone(kind: "incoming" | "ringback") {
  let context: AudioContext;
  try {
    context = new AudioContext();
  } catch {
    return () => {};
  }
  // Browsers keep audio silent until the page has been clicked once.
  void context.resume().catch(() => {});

  const beep = (frequency: number, at: number, length: number) => {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const start = context.currentTime + at;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(kind === "incoming" ? 0.15 : 0.05, start + 0.03);
    gain.gain.setValueAtTime(kind === "incoming" ? 0.15 : 0.05, start + length - 0.05);
    gain.gain.linearRampToValueAtTime(0, start + length);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + length);
  };
  const ring = () => {
    if (context.state !== "running") return;
    if (kind === "ringback") beep(425, 0, 1);
    else [659, 784, 988, 784].forEach((f, i) => beep(f, i * 0.2, 0.18));
  };

  const first = setTimeout(ring, 100);
  const timer = setInterval(ring, kind === "incoming" ? 2000 : 4000);
  return () => {
    clearTimeout(first);
    clearInterval(timer);
    void context.close().catch(() => {});
  };
}
