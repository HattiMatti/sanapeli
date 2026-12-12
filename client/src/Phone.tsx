import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { ClientMessage, RejectReason } from "../../shared/protocol.ts";
import { AVATAR_EMOJIS, wordFromPath, type GameSettings } from "../../shared/rules.ts";
import { isRushOn } from "../../shared/twists.ts";
import { useBefore, useGame, useServerNow } from "./connection.ts";
import { Grid } from "./Grid.tsx";
import { Attribution, ConnectionBanner, Countdown, ModePicker, PlayerChips, ReadyStatus, Results, SecretBadge, Timer, TwistBadge, modeLabel, nextRoundLabel } from "./common.tsx";
import { sounds, useSoundControls } from "./sounds.ts";

const ID_KEY = "sanapeli-id";
const NAME_KEY = "sanapeli-name";
const EMOJI_KEY = "sanapeli-emoji";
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

interface NameFormProps {
  initialName: string;
  initialEmoji: string;
  removed: boolean;
  onSubmit: (name: string, emoji: string) => void;
}

function NameForm({ initialName, initialEmoji, removed, onSubmit }: NameFormProps) {
  const [name, setName] = useState(initialName);
  const [emoji, setEmoji] = useState(initialEmoji);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (name.trim()) onSubmit(name.trim(), emoji);
  }
  return (
    <main className="screen center">
      <h1 className="logo">Sanapeli</h1>
      {removed && <p className="removed-notice">Sinut poistettiin pelistä. Voit liittyä uudelleen.</p>}
      <form className="name-form" onSubmit={submit}>
        <label htmlFor="name">Nimesi</label>
        <input id="name" value={name} maxLength={16} autoFocus autoComplete="nickname" onChange={(event) => setName(event.target.value)} />
        <span className="emoji-label">Hahmosi</span>
        <div className="emoji-picker" role="radiogroup" aria-label="Hahmosi">
          {AVATAR_EMOJIS.map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={emoji === option}
              className={emoji === option ? "active" : ""}
              onClick={() => setEmoji(emoji === option ? "" : option)}
            >
              {option}
            </button>
          ))}
        </div>
        <button className="primary" disabled={!name.trim()}>
          Liity peliin
        </button>
      </form>
      <Attribution />
    </main>
  );
}

interface OptionsProps {
  settings: GameSettings;
  prefix?: string;
  connected: boolean;
  send: (message: ClientMessage) => void;
}

function Options({ settings, prefix = "", connected, send }: OptionsProps) {
  const [open, setOpen] = useState(false);
  return (
    <div className="phone-options">
      <button className="mode-badge options-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        {prefix}
        {modeLabel(settings)} <span className="options-icon">{open ? "✕" : "⚙️ Asetukset"}</span>
      </button>
      {open && (
        <div className="options-panel">
          <ModePicker settings={settings} onChange={(changed) => connected && send({ type: "settings", settings: changed })} />
        </div>
      )}
    </div>
  );
}

export function Phone() {
  const [name, setName] = useState(() => storageGet(NAME_KEY) ?? "");
  const [emoji, setEmoji] = useState(() => storageGet(EMOJI_KEY) ?? "");
  const [editingName, setEditingName] = useState(!name);
  const [removed, setRemoved] = useState(false);
  const id = useMemo(playerId, []);
  const hello = name && !editingName ? ({ type: "join", playerId: id, name, emoji } as const) : null;
  const { state, connected, feedback, clockOffset, kicked, send } = useGame(hello);
  // Without a hello the socket closes, so a removed phone doesn't sneak back in on reconnect.
  useEffect(() => {
    if (kicked === 0) return;
    setRemoved(true);
    setEditingName(true);
  }, [kicked]);
  const [path, setPath] = useState<number[]>([]);

  const playing = state?.phase === "playing";
  const now = useServerNow(clockOffset, playing);
  const revealing = useBefore(state?.phase === "results" ? (state.results?.reveal?.endsAt ?? null) : null, clockOffset);
  useWakeLock(playing);
  const soundControls = useSoundControls();

  const twist = state?.phase === "playing" ? state.twist : null;
  const rushOn = state?.phase === "playing" && isRushOn(twist, now, state.endsAt);
  useEffect(() => {
    if (!rushOn) return;
    sounds.rush();
    navigator.vibrate?.([60, 40, 60]);
  }, [rushOn]);

  const [showFeedback, setShowFeedback] = useState(false);
  useEffect(() => {
    if (!feedback) return;
    setShowFeedback(true);
    const { result } = feedback;
    if (result.ok && result.secret) sounds.fanfare();
    else if (result.ok) sounds.found(result.word.length);
    else if (result.reason === "already-found") sounds.duplicate();
    else sounds.rejected();
    navigator.vibrate?.(result.ok ? 25 : [15, 40, 15]);
    const timer = setTimeout(() => setShowFeedback(false), FEEDBACK_MS);
    return () => clearTimeout(timer);
  }, [feedback]);

  if (editingName || !name) {
    return (
      <NameForm
        initialName={name}
        initialEmoji={emoji}
        removed={removed}
        onSubmit={(newName, newEmoji) => {
          storageSet(NAME_KEY, newName);
          storageSet(EMOJI_KEY, newEmoji);
          setName(newName);
          setEmoji(newEmoji);
          setEditingName(false);
          setRemoved(false);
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
          Hei, {emoji} <strong>{name}</strong>!{" "}
          <button className="link" onClick={() => setEditingName(true)}>
            Vaihda nimi
          </button>
        </p>
        <PlayerChips players={state.players} youId={id} />
        <Options settings={state.settings} connected={connected} send={send} />
        <button
          className={`ready-button ${you?.ready ? "active" : ""}`}
          onClick={() => send({ type: "ready", ready: !you?.ready })}
          disabled={!connected}
        >
          {you?.ready ? "✓ Olet valmis" : "Olen valmis"}
        </button>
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

  if (state.phase === "results" && state.results && revealing) {
    const { startsAt, endsAt } = state.results.reveal!;
    return (
      <main className="screen center">
        <ConnectionBanner connected={connected} />
        <h2>Aika loppui!</h2>
        <p className="lead">Katso isoa ruutua – tulokset paljastetaan siellä.</p>
        <div className="reveal-wait" aria-hidden>
          <div style={{ animationDuration: `${endsAt - startsAt}ms`, animationDelay: `${startsAt - (Date.now() + clockOffset)}ms` }} />
        </div>
      </main>
    );
  }

  if (state.phase === "results" && state.results) {
    const night = state.results.night;
    const next = nextRoundLabel(state.players);
    return (
      <main className="screen">
        <ConnectionBanner connected={connected} />
        <header className="bar">
          <h2>Kierros {state.results.round}</h2>
        </header>
        {!night && <Options settings={state.settings} prefix="Seuraava kierros: " connected={connected} send={send} />}
        {night?.final && <p className="muted">Peli-ilta ohi – pisteet näkyvät isolla ruudulla, ja peli palaa valikkoon.</p>}
        <Results key={state.results.round} results={state.results} youId={id} />
        {!night?.final && (
          <>
            <ReadyStatus players={state.players} youId={id} />
            <button
              className={`ready-button ${you?.ready ? "active" : ""}`}
              onClick={() => send({ type: "ready", ready: !you?.ready })}
              disabled={!connected}
            >
              {you?.ready ? "✓ Olet valmis seuraavaan" : "Olen valmis seuraavaan"}
            </button>
            <button className="primary big" onClick={() => send({ type: "start" })} disabled={!connected || !next.allReady}>
              {next.label}
            </button>
          </>
        )}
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
      <span className={result.secret ? "good secret" : "good"}>
        {result.secret && "🤫 SALAINEN SANA! "}
        {result.word.toUpperCase()} +{result.points}
        {result.boosted && " ★"}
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
      {(twist || state.secret) && (
        <div className="play-extras">
          {twist && <TwistBadge twist={twist} active={rushOn} compact />}
          {state.secret && <SecretBadge length={state.secret.length} foundBy={state.secret.foundBy} compact />}
        </div>
      )}
      <div className="word-display">{display}</div>
      <div className={`board-area ${beforeStart ? "waiting" : ""}`}>
        <Grid
          board={board}
          disabled={beforeStart || timeUp}
          flash={flash}
          flashKey={feedback?.id}
          onPathChange={setPath}
          onSubmit={(submitted) => send({ type: "submit", path: submitted })}
          golden={twist?.type === "golden" && !beforeStart ? twist.cell : undefined}
        />
        {beforeStart && <Countdown remainingMs={state.startsAt - now} />}
        {timeUp && <div className="overlay-text">Aika loppui!</div>}
      </div>
      <ul className="found">
        {[...words].reverse().map((word) => (
          <li key={word.word} className={word.secret ? "secret" : word.boosted ? "boosted" : ""}>
            {word.secret && "🤫 "}
            {word.word}
            <small>{word.points}</small>
          </li>
        ))}
      </ul>
    </main>
  );
}
