import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { RejectReason } from "../../shared/protocol.ts";
import { AVATAR_EMOJIS, teamName, wordFromPath } from "../../shared/rules.ts";
import { isRushOn } from "../../shared/twists.ts";
import { useBefore, useGame, useServerNow } from "./connection.ts";
import { Grid } from "./Grid.tsx";
import { Attribution, ConnectionBanner, Countdown, GameMenu, PlayerChips, ReadyStatus, Results, SecretBadge, Timer, TitleMark, TwistBadge, nextRoundLabel } from "./common.tsx";
import { SKINS, canEquip, dismissUnlock, equipSkin, progressLabel, recordFind, recordRound, skinById, useSkins, type SkinId, type SkinState } from "./skins.ts";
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
          {initialName && !removed ? "Tallenna" : "Liity peliin"}
        </button>
      </form>
      <Attribution />
    </main>
  );
}

function SkinPicker({ skins }: { skins: SkinState }) {
  const [open, setOpen] = useState(false);
  const equipped = skins.equipped ? skinById(skins.equipped).name : "Perus";
  return (
    <section className="skin-picker">
      <button type="button" className="secondary skin-summary" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        Ulkoasut · {equipped}
      </button>
      {open && (
        <div className="skin-options">
          <button type="button" className={`skin-option ${skins.equipped === null ? "active" : ""}`} aria-pressed={skins.equipped === null} onClick={() => equipSkin(null)}>
            <span className="skin-name">Perus</span>
            <small>Nykyinen ilme</small>
          </button>
          {SKINS.map((skin) => {
            const unlocked = canEquip(skins.progress, skin.id);
            return (
              <button
                key={skin.id}
                type="button"
                className={`skin-option skin-${skin.id} ${skins.equipped === skin.id ? "active" : ""}`}
                aria-pressed={skins.equipped === skin.id}
                disabled={!unlocked}
                title={unlocked ? skin.name : skin.hint}
                onClick={() => equipSkin(skin.id)}
              >
                <span className="skin-name">{skin.name}</span>
                <small>{unlocked ? skin.rank : progressLabel(skins.progress, skin.id)}</small>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

function UnlockNote({ id }: { id: SkinId }) {
  const skin = skinById(id);
  return (
    <p className="skin-unlock">
      Avasit ulkoasun {skin.name}.
      <button type="button" className="secondary" onClick={() => equipSkin(id)}>
        Ota käyttöön
      </button>
      <button type="button" className="secondary" onClick={dismissUnlock}>
        Sulje
      </button>
    </p>
  );
}

function Nominate({ players, youId, onNominate }: { players: { id: string; name: string; emoji: string }[]; youId: string; onNominate: (playerId: string) => void }) {
  const [chosenId, setChosenId] = useState<string | null>(null);
  const others = players.filter((player) => player.id !== youId);
  const chosen = others.find((player) => player.id === chosenId);
  if (others.length === 0) return null;
  return (
    <div className="nominate">
      <p className="muted">Anna isännyys</p>
      <div className="nominate-list">
        {others.map((player) => (
          <button key={player.id} className="secondary" onClick={() => setChosenId(player.id)}>
            {player.emoji} {player.name}
          </button>
        ))}
      </div>
      {chosen && (
        <div className="modal-backdrop" onClick={() => setChosenId(null)}>
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="host-modal-title" onClick={(event) => event.stopPropagation()}>
            <h2 id="host-modal-title">Vaihdetaanko isäntä?</h2>
            <p>
              Tehdäänkö {chosen.emoji} {chosen.name} isännäksi?
            </p>
            <div className="modal-actions">
              <button className="secondary" onClick={() => setChosenId(null)}>
                Ei
              </button>
              <button
                className="primary"
                onClick={() => {
                  onNominate(chosen.id);
                  setChosenId(null);
                }}
              >
                Kyllä
              </button>
            </div>
          </div>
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
  const skins = useSkins();
  const playRef = useRef({ party: false, words: [] as { word: string; points: number }[] });
  const comboRef = useRef(0);
  const roundRef = useRef<number | null>(null);
  const notedFind = useRef<number | null>(null);
  const countedResult = useRef<NonNullable<typeof state>["results"]>(null);
  if (state?.phase === "playing") {
    playRef.current = { party: state.settings.style === "party", words: state.you?.words ?? [] };
    if (roundRef.current !== state.round) {
      roundRef.current = state.round;
      comboRef.current = 0;
    }
  } else {
    roundRef.current = null;
  }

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
    if (notedFind.current !== feedback.id) {
      notedFind.current = feedback.id;
      if (result.ok) {
        comboRef.current += 1;
        const { party, words } = playRef.current;
        const listed = words.some((word) => word.word === result.word);
        const score = words.reduce((sum, word) => sum + word.points, 0) + (listed ? 0 : result.points);
        recordFind({ length: result.word.length, score, combo: comboRef.current, party });
      } else {
        comboRef.current = 0;
      }
    }
    if (result.ok && result.secret) sounds.fanfare();
    else if (result.ok) sounds.found(result.word.length);
    else if (result.reason === "already-found") sounds.duplicate();
    else sounds.rejected();
    navigator.vibrate?.(result.ok ? 25 : [15, 40, 15]);
    const timer = setTimeout(() => setShowFeedback(false), FEEDBACK_MS);
    return () => clearTimeout(timer);
  }, [feedback]);

  useEffect(() => {
    if (!state || state.phase !== "results" || !state.results || countedResult.current === state.results) return;
    countedResult.current = state.results;
    const me = state.results.players.find((player) => player.id === id);
    if (!me) return;
    const top = Math.max(0, ...state.results.players.map((player) => player.score));
    recordRound({ players: state.results.players.length, won: me.score > 0 && me.score === top, score: me.score });
  }, [state, id]);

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
  const isHost = you?.id === state.hostId;
  const host = state.players.find((player) => player.id === state.hostId);

  if (state.phase === "lobby") {
    const chips = (
      <PlayerChips players={state.players} youId={id} hostId={state.hostId} onYou={() => setEditingName(true)} />
    );
    return (
      <main className="screen phone-lobby">
        <ConnectionBanner connected={connected} />
        {isHost ? (
          <>
            <GameMenu
              compact
              top={chips}
              settings={state.settings}
              onChange={(settings) => connected && send({ type: "settings", settings })}
              ready={
                state.players.some((player) => player.id !== id) &&
                state.players.every((player) => player.id === id || player.ready || !player.connected)
              }
              canStart={connected && state.players.length > 0}
              onStart={() => send({ type: "start" })}
            />
            <Nominate players={state.players} youId={id} onNominate={(playerId) => send({ type: "host", playerId })} />
          </>
        ) : (
          <>
            <TitleMark compact />
            {chips}
            <p className="waiting">{host ? `Odotetaan isäntää ${host.name}` : "Odotetaan isäntää"}</p>
            <p className="muted">Isäntä valitsee pelin ja aloittaa kierroksen.</p>
            <button
              className={`ready-button ${you?.ready ? "active" : ""}`}
              onClick={() => send({ type: "ready", ready: !you?.ready })}
              disabled={!connected}
            >
              {you?.ready ? "✓ Olet valmis" : "Olen valmis"}
            </button>
          </>
        )}
        {skins.justUnlocked && <UnlockNote id={skins.justUnlocked} />}
        <SkinPicker skins={skins} />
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
        <div className="results-controls">
          <header className="bar">
            <h2>Kierros {state.results.round}</h2>
          </header>
          {isHost && !night?.final && (
            <button className="secondary" onClick={() => send({ type: "reset-scores" })}>
              Valikkoon
            </button>
          )}
          {isHost && <Nominate players={state.players} youId={id} onNominate={(playerId) => send({ type: "host", playerId })} />}
          {night?.final && <p className="muted">Peli-ilta ohi – peli palaa pian valikkoon.</p>}
        </div>
        <Results key={state.results.round} results={state.results} youId={id} />
        {!night?.final && (
          <div className="results-controls">
            <ReadyStatus players={state.players} youId={id} />
            <button
              className={`ready-button ${you?.ready ? "active" : ""}`}
              onClick={() => send({ type: "ready", ready: !you?.ready })}
              disabled={!connected}
            >
              {you?.ready ? "✓ Olet valmis seuraavaan" : "Olen valmis seuraavaan"}
            </button>
            {isHost ? (
              <button className="primary big" onClick={() => send({ type: "start" })} disabled={!connected || !next.allReady}>
                {next.label}
              </button>
            ) : (
              <p className="waiting">Odotetaan, että isäntä aloittaa seuraavan kierroksen.</p>
            )}
          </div>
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

  const skin = skins.equipped;

  return (
    <main className={`screen play${skin ? ` skin-${skin}` : ""}`}>
      <ConnectionBanner connected={connected} />
      {skins.justUnlocked && <UnlockNote id={skins.justUnlocked} />}
      <header className="play-hud">
        {skin && <p className="skin-kicker">{skinById(skin).kicker}</p>}
        {you?.team && <p className={`team-kicker team-${you.team}`}>{teamName(you.team)}</p>}
        <div className="bar">
          <span className="stat">{you?.name ?? name}</span>
          <Timer remainingMs={beforeStart ? state.endsAt - state.startsAt : state.endsAt - now} />
          <span className="stat">
            {score} p · {words.length} sanaa
          </span>
        </div>
      </header>
      {(twist || state.secret) && (
        <div className="play-extras">
          {twist && <TwistBadge twist={twist} active={rushOn} compact />}
          {state.secret && <SecretBadge length={state.secret.length} foundBy={state.secret.foundBy} compact />}
        </div>
      )}
      <div className={`word-display ${path.length > 0 || (showFeedback && result) ? "filled" : ""}`}>{display}</div>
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
