export type ChessSoundType =
  | "move"
  | "capture"
  | "check"
  | "castle"
  | "promote"
  | "start"
  | "end"
  | "illegal";

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!audioCtx) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;
    audioCtx = new AudioCtx();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  freq: number,
  endFreq: number,
  duration: number,
  type: OscillatorType = "triangle",
  gainVal = 0.16,
  delay = 0
) {
  const ctx = getCtx();
  if (!ctx) return;

  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(gainVal, now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.01);
}

export function playChessSound(type: ChessSoundType, enabled = true) {
  if (!enabled || typeof window === "undefined") return;

  switch (type) {
    case "move":
      playTone(180, 90, 0.065, "triangle", 0.22);
      break;
    case "capture":
      playTone(280, 75, 0.085, "sawtooth", 0.18);
      playTone(140, 60, 0.07, "triangle", 0.16, 0.015);
      break;
    case "castle":
      playTone(190, 100, 0.055, "triangle", 0.18, 0);
      playTone(220, 110, 0.06, "triangle", 0.2, 0.07);
      break;
    case "check":
      playTone(540, 380, 0.11, "sine", 0.2);
      playTone(810, 560, 0.09, "triangle", 0.1, 0.02);
      break;
    case "promote":
      playTone(330, 660, 0.12, "sine", 0.18);
      playTone(550, 880, 0.12, "triangle", 0.14, 0.07);
      break;
    case "start":
      playTone(392, 523, 0.12, "sine", 0.15, 0);
      playTone(523, 659, 0.15, "sine", 0.16, 0.1);
      break;
    case "end":
      playTone(523, 392, 0.14, "sine", 0.16, 0);
      playTone(392, 261, 0.22, "triangle", 0.16, 0.12);
      break;
    case "illegal":
      playTone(150, 110, 0.09, "square", 0.1);
      break;
  }
}
