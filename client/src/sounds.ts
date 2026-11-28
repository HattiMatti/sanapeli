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
  /** A rising run of notes: one for a 3-letter word, up to five for 7 letters or more. */
  found(letters: number) {
    const notes = [660, 784, 880, 1047, 1319];
    const count = Math.min(5, Math.max(1, letters - 2));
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
  /** Fast soft taps that build up while the letters flip in. */
  drumroll(seconds: number) {
    const hits = Math.floor(seconds / 0.07);
    for (let hit = 0; hit < hits; hit++) {
      tone(140 + Math.random() * 30, hit * 0.07, 0.05, { type: "square", volume: 0.03 + (0.06 * hit) / hits });
    }
  },
  rush() {
    [0, 0.18, 0.36].forEach((startIn) => tone(880, startIn, 0.12, { type: "square", volume: 0.12, slideTo: 1320 }));
  },
  /** One step of a word being traced; climbs with each letter. */
  letter(index: number) {
    tone(440 * 2 ** (Math.min(index, 14) / 12), 0, 0.12, { type: "triangle", volume: 0.18 });
  },
  groan() {
    tone(392, 0, 0.3, { type: "sawtooth", volume: 0.08, slideTo: 370 });
    tone(370, 0.32, 0.3, { type: "sawtooth", volume: 0.08, slideTo: 349 });
    tone(349, 0.64, 0.8, { type: "sawtooth", volume: 0.08, slideTo: 262 });
  },
  fanfare() {
    const notes = [523, 523, 523, 659, 784, 659, 784, 1047];
    const times = [0, 0.15, 0.3, 0.45, 0.75, 0.9, 1.05, 1.3];
    notes.forEach((frequency, index) => tone(frequency, times[index], index === notes.length - 1 ? 0.9 : 0.14, { type: "triangle", volume: 0.24 }));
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
