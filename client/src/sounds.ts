import { useEffect, useState } from "react";

const MUTED_KEY = "sanapeli-muted";

let context: AudioContext | null = null;
let master: GainNode | null = null;
let muted = readMuted();
const stateListeners = new Set<() => void>();

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTED_KEY) === "1";
  } catch {
    return false;
  }
}

/** Browsers only start audio after a user gesture, so call this from click/key handlers. */
async function unlock(): Promise<boolean> {
  if (!context) {
    context = new AudioContext();
    master = context.createGain();
    master.gain.value = 0.6;
    master.connect(context.destination);
    context.onstatechange = () => stateListeners.forEach((listener) => listener());
  }
  if (context.state === "suspended") await context.resume().catch(() => {});
  return context.state === "running";
}

interface ToneOptions {
  type?: OscillatorType;
  volume?: number;
  slideTo?: number;
}

function tone(frequency: number, startIn: number, duration: number, { type = "sine", volume = 0.2, slideTo }: ToneOptions = {}) {
  if (!context || !master || muted || context.state !== "running") return;
  const start = context.currentTime + startIn;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  if (slideTo) oscillator.frequency.exponentialRampToValueAtTime(slideTo, start + duration);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain).connect(master);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.05);
}

export const sounds = {
  join() {
    tone(520, 0, 0.12, { type: "triangle", volume: 0.25 });
    tone(780, 0.08, 0.18, { type: "triangle", volume: 0.25 });
  },
  countdown() {
    tone(660, 0, 0.15, { type: "square", volume: 0.1 });
  },
  go() {
    tone(990, 0, 0.4, { type: "square", volume: 0.1 });
    tone(1320, 0, 0.4, { type: "triangle", volume: 0.15 });
  },
  word() {
    const base = 760 + Math.random() * 240;
    tone(base, 0, 0.09, { volume: 0.12, slideTo: base * 1.5 });
  },
  tick(secondsLeft: number) {
    tone(secondsLeft <= 3 ? 880 : 520, 0, 0.08, { type: "triangle", volume: 0.18 });
  },
  timeUp() {
    tone(220, 0, 0.7, { type: "sawtooth", volume: 0.14, slideTo: 110 });
    tone(330, 0, 0.7, { type: "square", volume: 0.06, slideTo: 165 });
  },
  /** A rising run of notes: one for a 1-point word, up to five for 11 points. */
  found(points: number) {
    const notes = [660, 784, 880, 1047, 1319];
    const count = points >= 11 ? 5 : points >= 5 ? 4 : points >= 3 ? 3 : points >= 2 ? 2 : 1;
    notes.slice(0, count).forEach((frequency, index) => {
      const last = index === count - 1;
      tone(frequency, index * 0.07, last ? 0.25 : 0.1, { type: "triangle", volume: 0.22 });
    });
  },
  duplicate() {
    tone(392, 0, 0.09, { type: "triangle", volume: 0.16 });
    tone(392, 0.12, 0.09, { type: "triangle", volume: 0.16 });
  },
  rejected() {
    tone(180, 0, 0.22, { type: "sawtooth", volume: 0.08, slideTo: 120 });
  },
  results() {
    [523, 659, 784].forEach((frequency, index) => tone(frequency, index * 0.12, 0.2, { type: "triangle", volume: 0.2 }));
    tone(1047, 0.36, 0.6, { type: "triangle", volume: 0.22 });
  },
};

export type AudioStatus = "waiting" | "running" | "blocked";

export function useSoundControls() {
  const [status, setStatus] = useState<AudioStatus>("waiting");
  const [isMuted, setIsMuted] = useState(muted);

  useEffect(() => {
    let triedGesture = false;
    let confirmed = context?.state === "running";
    const update = () => {
      if (context?.state === "running") setStatus("running");
      else setStatus(triedGesture ? "blocked" : "waiting");
    };
    const onGesture = () => {
      triedGesture = true;
      void unlock().then((running) => {
        update();
        if (running && !confirmed) {
          confirmed = true;
          sounds.join();
        }
      });
    };
    stateListeners.add(update);
    // Some browsers only count click/touchend as permission to play sound.
    const events = ["pointerdown", "click", "touchend", "keydown"] as const;
    events.forEach((event) => window.addEventListener(event, onGesture));
    return () => {
      stateListeners.delete(update);
      events.forEach((event) => window.removeEventListener(event, onGesture));
    };
  }, []);

  function toggleMuted() {
    muted = !muted;
    setIsMuted(muted);
    try {
      localStorage.setItem(MUTED_KEY, muted ? "1" : "0");
    } catch {}
    if (!muted) setTimeout(() => sounds.join(), 50);
  }

  return { status, muted: isMuted, toggleMuted };
}
