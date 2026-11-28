import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { RejectReason } from "../../shared/protocol.ts";
import { wordFromPath } from "../../shared/rules.ts";
import { useGame, useServerNow } from "./connection.ts";
import { Grid } from "./Grid.tsx";
import { Attribution, ConnectionBanner, Countdown, PlayerChips, Results, Timer, modeLabel } from "./common.tsx";
import { sounds, useSoundControls } from "./sounds.ts";

const ID_KEY = "sanapeli-id";
const NAME_KEY = "sanapeli-name";
const FEEDBACK_MS = 1_200;

function rejectText(reason: RejectReason, minLength: number): string {
  switch (reason) {
    case "not-a-word":
      return "ei sanalistassa";
    case "already-found":
      return "löysit jo";
    case "too-short":
      return `liian lyhyt, väh. ${minLength}`;
    case "invalid-path":
      return "ei käy";
    case "not-playing":
      return "aika loppui";
  }
}

function storageGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

// crypto.randomUUID needs HTTPS; getRandomValues also works over plain-HTTP LAN addresses.
function playerId(): string {
  let id = storageGet(ID_KEY);
  if (!id) {
    const bytes = crypto.getRandomValues(new Uint8Array(12));
    id = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    storageSet(ID_KEY, id);
  }
  return id;
}

function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let released = false;
    const request = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock.request("screen").then(
        (sentinel) => (released ? void sentinel.release() : (lock = sentinel)),
        () => {},
      );
    };
    request();
    document.addEventListener("visibilitychange", request);
    return () => {
      released = true;
      document.removeEventListener("visibilitychange", request);
      void lock?.release();
    };
  }, [active]);
}

function NameForm({ initial, onSubmit }: { initial: string; onSubmit: (name: string) => void }) {
  const [name, setName] = useState(initial);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (name.trim()) onSubmit(name.trim());
  }
  return (
    <main className="screen center">
      <h1 className="logo">Sanapeli</h1>
      <form className="name-form" onSubmit={submit}>
        <label htmlFor="name">Nimesi</label>
        <input id="name" value={name} maxLength={16} autoFocus autoComplete="nickname" onChange={(event) => setName(event.target.value)} />
        <button className="primary" disabled={!name.trim()}>
          Liity peliin
        </button>
      </form>
      <Attribution />
    </main>
  );
}

export function Phone() {
  const [name, setName] = useState(() => storageGet(NAME_KEY) ?? "");
  const [editingName, setEditingName] = useState(!name);
  const id = useMemo(playerId, []);
  const hello = name && !editingName ? ({ type: "join", playerId: id, name } as const) : null;
  const { state, connected, feedback, clockOffset, send } = useGame(hello);
  const [path, setPath] = useState<number[]>([]);

  const playing = state?.phase === "playing";
  const now = useServerNow(clockOffset, playing);
  useWakeLock(playing);
  const soundControls = useSoundControls();

  const [showFeedback, setShowFeedback] = useState(false);
  useEffect(() => {
    if (!feedback) return;
    setShowFeedback(true);
    const { result } = feedback;
    if (result.ok) sounds.found(result.word.length);
    else if (result.reason === "already-found") sounds.duplicate();
    else sounds.rejected();
    navigator.vibrate?.(result.ok ? 25 : [15, 40, 15]);
    const timer = setTimeout(() => setShowFeedback(false), FEEDBACK_MS);
    return () => clearTimeout(timer);
  }, [feedback]);

  if (editingName || !name) {
    return (
      <NameForm
        initial={name}
        onSubmit={(newName) => {
          storageSet(NAME_KEY, newName);
          setName(newName);
          setEditingName(false);
        }}
      />
    );
  }

  if (!state) {
    return (
      <main className="screen center">
        <h1 className="logo">Sanapeli</h1>
        <p className="muted">Yhdistetään…</p>
      </main>
    );
  }

  const you = state.players.find((player) => player.id === id);

  if (state.phase === "lobby") {
    return (
      <main className="screen center">
        <ConnectionBanner connected={connected} />
        <h1 className="logo">Sanapeli</h1>
        <p>
          Hei, <strong>{name}</strong>!{" "}
          <button className="link" onClick={() => setEditingName(true)}>
            Vaihda nimi
          </button>
        </p>
        <PlayerChips players={state.players} youId={id} />
        <p className="mode-badge">{modeLabel(state.settings)}</p>
        <button className="primary big" onClick={() => send({ type: "start" })} disabled={!connected}>
          Aloita kierros
        </button>
        <button className="secondary" onClick={soundControls.toggleMuted}>
          {soundControls.muted ? "Äänet: pois" : "Äänet: päällä"}
        </button>
        <p className="muted small">Etsi sanoja vetämällä sormella vierekkäisten kirjainten yli. Sanojen pitää olla perusmuodossa.</p>
        <Attribution />
      </main>
    );
  }

  if (state.phase === "results" && state.results) {
    return (
      <main className="screen">
        <ConnectionBanner connected={connected} />
        <header className="bar">
          <h2>Kierros {state.results.round}</h2>
          <button className="primary" onClick={() => send({ type: "start" })} disabled={!connected}>
            Uusi kierros
          </button>
        </header>
        <p className="mode-badge">Seuraava kierros: {modeLabel(state.settings)}</p>
        <Results key={state.results.round} results={state.results} youId={id} />
      </main>
    );
  }

  const board = state.board!;
  const words = state.you?.words ?? [];
  const score = words.reduce((sum, word) => sum + word.points, 0);
  const beforeStart = now < state.startsAt;
  const timeUp = now >= state.endsAt;
  const result = feedback?.result;

  let display = <span className="muted">&nbsp;</span>;
  if (path.length > 0) {
    display = <span className="current">{wordFromPath(board, path).toUpperCase()}</span>;
  } else if (showFeedback && result) {
    display = result.ok ? (
      <span className="good">
        {result.word.toUpperCase()} +{result.points}
      </span>
    ) : (
      <span className={result.reason === "already-found" ? "meh" : "bad"}>
        {result.word.toUpperCase()} {rejectText(result.reason, state.settings.minLength)}
      </span>
    );
  }

  const flash = showFeedback && result ? (result.ok ? "ok" : result.reason === "already-found" ? "dup" : "bad") : null;

  return (
    <main className="screen play">
      <ConnectionBanner connected={connected} />
      <header className="bar">
        <span className="stat">{you?.name ?? name}</span>
        <Timer remainingMs={beforeStart ? state.endsAt - state.startsAt : state.endsAt - now} />
        <span className="stat">
          {score} p · {words.length} sanaa
        </span>
      </header>
      <div className="word-display">{display}</div>
      <div className={`board-area ${beforeStart ? "waiting" : ""}`}>
        <Grid
          board={board}
          disabled={beforeStart || timeUp}
          flash={flash}
          flashKey={feedback?.id}
          onPathChange={setPath}
          onSubmit={(submitted) => send({ type: "submit", path: submitted })}
        />
        {beforeStart && <Countdown remainingMs={state.startsAt - now} />}
        {timeUp && <div className="overlay-text">Aika loppui!</div>}
      </div>
      <ul className="found">
        {[...words].reverse().map((word) => (
          <li key={word.word}>
            {word.word}
            <small>{word.points}</small>
          </li>
        ))}
      </ul>
    </main>
  );
}
