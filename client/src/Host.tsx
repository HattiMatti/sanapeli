import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import type { ClientMessage, GameState, PlayerSummary } from "../../shared/protocol.ts";
import { useGame, useServerNow } from "./connection.ts";
import { Grid } from "./Grid.tsx";
import { BOARD_SIZES, MIN_LENGTH_OPTIONS, ROUND_SECONDS_OPTIONS, type GameSettings } from "../../shared/rules.ts";
import { Attribution, ConnectionBanner, Countdown, Results, formatTime, minutesLabel, modeLabel } from "./common.tsx";
import {
  BIG_FIND_LENGTH,
  newFinds,
  snapshot,
  soundCues,
  type Find,
  type SoundCue,
  type SoundSnapshot,
} from "./soundCues.ts";
import { sounds, useSoundControls } from "./sounds.ts";

function useQrCode(text: string | undefined): string | null {
  const [svg, setSvg] = useState<string | null>(null);
  useEffect(() => {
    if (!text) return;
    QRCode.toString(text, { type: "svg", margin: 1, color: { dark: "#14122b", light: "#ffffff" } }).then(setSvg, () => setSvg(null));
  }, [text]);
  return svg;
}

function JoinCode({ url, small = false }: { url: string; small?: boolean }) {
  const svg = useQrCode(url);
  return (
    <div className={`join ${small ? "small" : ""}`}>
      {svg && <div className="qr" dangerouslySetInnerHTML={{ __html: svg }} />}
      <div className="join-url">{url.replace(/^https?:\/\//, "")}</div>
    </div>
  );
}

/** Plays a sound when something changes since the previous render; never for the state found on page load. */
function useHostSounds(state: GameState | null, now: number) {
  const previousRef = useRef<SoundSnapshot | null>(null);
  useEffect(() => {
    if (!state) return;
    const current = snapshot(state, now);
    const previous = previousRef.current;
    previousRef.current = current;
    if (!previous) return;
    for (const cue of soundCues(previous, current)) {
      if (cue.startsWith("tick")) sounds.tick(Number(cue.slice(4)));
      else if (cue.startsWith("found")) sounds.found(Number(cue.slice(5)));
      else sounds[cue as Exclude<SoundCue, `tick${number}` | `found${number}`>]();
    }
  });
}

function SoundButton({ status, muted, toggleMuted }: ReturnType<typeof useSoundControls>) {
  return (
    <div className="sound-controls">
      {!muted && status === "waiting" && <span className="sound-hint">Napsauta ruutua, niin äänet kuuluvat</span>}
      {!muted && status === "blocked" && (
        <span className="sound-hint blocked">Selain estää äänet: salli automaattinen toisto tälle sivulle</span>
      )}
      <button className="secondary" onClick={toggleMuted} aria-label={muted ? "Äänet pois" : "Äänet päällä"}>
        {muted ? "Äänet: pois" : "Äänet: päällä"}
      </button>
    </div>
  );
}

export function Host() {
  const { state, connected, clockOffset, send } = useGame({ type: "watch" });
  const now = useServerNow(clockOffset, state?.phase === "playing");
  const soundControls = useSoundControls();
  useHostSounds(state, now);

  return (
    <>
      <HostScreen state={state} connected={connected} now={now} send={send} />
      <SoundButton {...soundControls} />
    </>
  );
}

interface HostScreenProps {
  state: GameState | null;
  connected: boolean;
  now: number;
  send: (message: ClientMessage) => void;
}

function HostScreen({ state, connected, now, send }: HostScreenProps) {
  if (!state) {
    return (
      <main className="screen center host">
        <h1 className="logo">Sanapeli</h1>
        <p className="muted">Yhdistetään…</p>
      </main>
    );
  }

  const start = () => send({ type: "start" });
  const picker = <ModePicker settings={state.settings} onChange={(settings) => send({ type: "settings", settings })} />;

  if (state.phase === "lobby") {
    return (
      <main className="screen center host">
        <ConnectionBanner connected={connected} />
        <h1 className="logo huge">Sanapeli</h1>
        <p className="lead">Liity puhelimella samasta Wi-Fi-verkosta</p>
        <JoinCode url={state.joinUrl} />
        {state.players.length === 0 ? (
          <p className="muted">Ei vielä pelaajia.</p>
        ) : (
          <ul className="player-cards">
            {state.players.map((player) => (
              <PlayerCard key={player.id} player={player} live={false} />
            ))}
          </ul>
        )}
        {picker}
        <button className="primary big" onClick={start} disabled={state.players.length === 0}>
          Aloita kierros
        </button>
        <Attribution />
      </main>
    );
  }

  if (state.phase === "results" && state.results) {
    return (
      <main className="screen host host-results">
        <ConnectionBanner connected={connected} />
        <header className="bar">
          <h2>Kierroksen {state.results.round} tulokset</h2>
          <div className="actions">
            <button
              className="secondary"
              onClick={() => confirm("Nollataanko kokonaispisteet?") && send({ type: "reset-scores" })}
            >
              Nollaa pisteet
            </button>
            <button className="primary" onClick={start}>
              Uusi kierros
            </button>
          </div>
        </header>
        <div className="host-columns">
          <Results key={state.results.round} results={state.results} big />
          <aside>
            <section className="next-mode">
              <h3>Seuraava kierros</h3>
              {picker}
            </section>
            {state.board && <Grid board={state.board} disabled />}
            <JoinCode url={state.joinUrl} small />
          </aside>
        </div>
      </main>
    );
  }

  const beforeStart = now < state.startsAt;
  const timeUp = now >= state.endsAt;
  const topCount = Math.max(0, ...state.players.map((player) => player.wordCount));

  return (
    <main className={`screen host host-play ${state.players.length > 6 ? "crowded" : ""}`}>
      <ConnectionBanner connected={connected} />
      <p className="round-label">
        Kierros {state.round} · {modeLabel(state.settings)}
      </p>
      <TimerRing
        remainingMs={beforeStart ? state.endsAt - state.startsAt : state.endsAt - now}
        totalMs={state.endsAt - state.startsAt}
        countdownMs={beforeStart ? state.startsAt - now : 0}
        timeUp={timeUp}
      />
      <FindAnnouncement players={state.players} />
      <ul className="player-cards">
        {state.players.map((player) => (
          <PlayerCard key={player.id} player={player} leading={topCount > 0 && player.wordCount === topCount} />
        ))}
      </ul>
    </main>
  );
}

interface ModeRowProps<T extends number> {
  label: string;
  options: readonly T[];
  value: T;
  format: (option: T) => string;
  onChange: (option: T) => void;
}

function ModeRow<T extends number>({ label, options, value, format, onChange }: ModeRowProps<T>) {
  return (
    <div className="mode-row">
      <span className="mode-label">{label}</span>
      <div className="segmented" role="radiogroup" aria-label={label}>
        {options.map((option) => (
          <button
            key={option}
            role="radio"
            aria-checked={value === option}
            className={value === option ? "active" : ""}
            onClick={() => onChange(option)}
          >
            {format(option)}
          </button>
        ))}
      </div>
    </div>
  );
}

function ModePicker({ settings, onChange }: { settings: GameSettings; onChange: (settings: GameSettings) => void }) {
  return (
    <div className="mode-picker">
      <ModeRow
        label="Ruudukko"
        options={BOARD_SIZES}
        value={settings.size}
        format={(size) => `${size}×${size}`}
        onChange={(size) => onChange({ ...settings, size })}
      />
      <ModeRow
        label="Lyhin sana"
        options={MIN_LENGTH_OPTIONS}
        value={settings.minLength}
        format={(minLength) => `${minLength} kirjainta`}
        onChange={(minLength) => onChange({ ...settings, minLength })}
      />
      <ModeRow
        label="Kierroksen pituus"
        options={ROUND_SECONDS_OPTIONS}
        value={settings.seconds}
        format={minutesLabel}
        onChange={(seconds) => onChange({ ...settings, seconds })}
      />
    </div>
  );
}

const AVATAR_COLORS = ["#ff5d73", "#3ddc97", "#4cc9f0", "#ffd166", "#b388ff", "#f4a259", "#06d6a0", "#ff8fab"];

function avatarColor(id: string): string {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function Avatar({ player }: { player: PlayerSummary }) {
  return (
    <div className="avatar" style={{ background: avatarColor(player.id) }}>
      {player.name.charAt(0).toUpperCase()}
    </div>
  );
}

function PlayerCard({ player, leading = false, live = true }: { player: PlayerSummary; leading?: boolean; live?: boolean }) {
  const previous = useRef(player.wordCount);
  const [bump, setBump] = useState(0);
  useEffect(() => {
    if (player.wordCount > previous.current) setBump((count) => count + 1);
    previous.current = player.wordCount;
  }, [player.wordCount]);

  return (
    <li className={`player-card ${player.connected ? "" : "offline"} ${leading ? "leading" : ""}`}>
      <Avatar player={player} />
      <div className="player-name">{player.name}</div>
      {live && (
        <div className="player-count" key={bump}>
          {player.wordCount}
          <span>{player.wordCount === 1 ? "sana" : "sanaa"}</span>
        </div>
      )}
      {live && bump > 0 && (
        <div className="bump" key={`bump-${bump}`} aria-label={`${player.lastWordLength} kirjainta`}>
          {Array.from({ length: player.lastWordLength }, (_, index) => (
            <i key={index} />
          ))}
        </div>
      )}
      {player.total > 0 && <div className="player-total">{player.total} p</div>}
    </li>
  );
}

const ANNOUNCEMENT_MS = 3_000;

/** Calls out long finds by length only, so nobody can copy the word. Mounted with the round, so a reload stays quiet. */
function FindAnnouncement({ players }: { players: PlayerSummary[] }) {
  const previous = useRef(players);
  const [announcement, setAnnouncement] = useState<(Find & { key: number }) | null>(null);

  useEffect(() => {
    const [best] = newFinds(previous.current, players)
      .filter((find) => find.length >= BIG_FIND_LENGTH)
      .sort((a, b) => b.length - a.length);
    previous.current = players;
    if (best) setAnnouncement((current) => ({ ...best, key: (current?.key ?? 0) + 1 }));
  }, [players]);

  useEffect(() => {
    if (!announcement) return;
    const timer = setTimeout(() => setAnnouncement(null), ANNOUNCEMENT_MS);
    return () => clearTimeout(timer);
  }, [announcement]);

  if (!announcement) return null;
  return (
    <div className="announcement" key={announcement.key} role="status">
      <Avatar player={announcement.player} />
      <span>
        <strong>{announcement.player.name}</strong> löysi {announcement.length}-kirjaimisen sanan!
      </span>
    </div>
  );
}

const RING_RADIUS = 45;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

interface TimerRingProps {
  remainingMs: number;
  totalMs: number;
  countdownMs: number;
  timeUp: boolean;
}

function TimerRing({ remainingMs, totalMs, countdownMs, timeUp }: TimerRingProps) {
  const fraction = Math.min(1, Math.max(0, remainingMs / totalMs));
  const urgent = !countdownMs && remainingMs <= 10_000;
  let label = <span className="ring-time">{formatTime(remainingMs)}</span>;
  if (countdownMs > 0) label = <Countdown remainingMs={countdownMs} />;
  else if (timeUp) label = <span className="ring-done">Aika loppui!</span>;

  return (
    <div className={`timer-ring ${urgent ? "urgent" : ""}`}>
      <svg viewBox="0 0 100 100" aria-hidden>
        <circle className="ring-track" cx="50" cy="50" r={RING_RADIUS} />
        <circle
          className="ring-progress"
          cx="50"
          cy="50"
          r={RING_RADIUS}
          strokeDasharray={RING_LENGTH}
          strokeDashoffset={RING_LENGTH * (1 - fraction)}
        />
      </svg>
      <div className="ring-label">{label}</div>
    </div>
  );
}
