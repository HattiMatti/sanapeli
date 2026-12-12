import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import QRCode from "qrcode";
import type { ClientMessage, GameState, NightStatus, PlayerResult, PlayerSummary, RoundResults } from "../../shared/protocol.ts";
import { LETTER_MS, RANK_STEP_MS, revealSteps, stepAt, type RevealStep } from "../../shared/reveal.ts";
import { COUNTDOWN_MS, TEAM_IDS, findPath, teamName, type Board } from "../../shared/rules.ts";
import { SECRET_BONUS, isRushOn, type Twist } from "../../shared/twists.ts";
import { detectAnnouncements, newMemory, type Announcement } from "./announcements.ts";
import { useBefore, useGame, useServerNow } from "./connection.ts";
import { Grid } from "./Grid.tsx";
import {
  Attribution,
  Avatar,
  Awards,
  ConnectionBanner,
  Countdown,
  ReadyStatus,
  Results,
  TeamScores,
  TitleMark,
  SecretBadge,
  TwistBadge,
  avatarColor,
  formatTime,
  minutesLabel,
  modeLabel,
  nightRoundsLabel,
} from "./common.tsx";
import { snapshot, soundCues, type SoundCue, type SoundSnapshot } from "./soundCues.ts";
import { sounds, useSoundControls } from "./sounds.ts";

/** The letters flip in during the countdown, leaving a moment to read the board before "go". */
const FLIP_IN_MS = COUNTDOWN_MS - 800;

function useQrCode(text: string | undefined): string | null {
  const [svg, setSvg] = useState<string | null>(null);
  useEffect(() => {
    if (!text) return;
    QRCode.toString(text, { type: "svg", margin: 1, color: { dark: "#14122b", light: "#ffffff" } }).then(setSvg, () => setSvg(null));
  }, [text]);
  return svg;
}

function JoinCode({ url, small = false, corner = false }: { url: string; small?: boolean; corner?: boolean }) {
  const svg = useQrCode(url);
  return (
    <div className={`join ${small ? "small" : ""} ${corner ? "corner" : ""}`}>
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
      else if (cue === "drumroll") sounds.drumroll(FLIP_IN_MS / 1000);
      else sounds[cue as Exclude<SoundCue, `tick${number}` | `found${number}` | "drumroll">]();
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
  const revealing = useBefore(state?.phase === "results" ? (state.results?.reveal?.endsAt ?? null) : null, clockOffset);
  // The results show animates letter by letter, so it needs a faster clock than the round timer.
  const now = useServerNow(clockOffset, state?.phase === "playing" || revealing, revealing ? 50 : 200);
  const soundControls = useSoundControls();
  useHostSounds(state, now);

  return (
    <>
      <HostScreen state={state} connected={connected} now={now} revealing={revealing} send={send} />
      <SoundButton {...soundControls} />
    </>
  );
}

interface HostScreenProps {
  state: GameState | null;
  connected: boolean;
  now: number;
  revealing: boolean;
  send: (message: ClientMessage) => void;
}

function roundLabel(state: GameState): string {
  const { size, minLength } = state.settings;
  const round = state.night ? `${state.night.round}/${state.night.of}` : state.round;
  return `Kierros ${round} · ${size}×${size} · lyhin sana ${minLength} kirjainta`;
}

function HostScreen({ state, connected, now, revealing, send }: HostScreenProps) {
  if (!state) {
    return (
      <main className="screen center host">
        <h1 className="logo">Sanapeli</h1>
        <p className="muted">Yhdistetään…</p>
      </main>
    );
  }

  const remove = (player: { id: string; name: string }) =>
    confirm(`Poistetaanko ${player.name} pelistä?`) && send({ type: "kick", playerId: player.id });
  if (state.phase === "lobby") {
    const allReady = state.players.length > 0 && state.players.every((player) => player.ready || !player.connected);
    return (
      <main className="screen center host lobby">
        <ConnectionBanner connected={connected} />
        <TitleMark />
        <p className="lead lobby-lead">Liity puhelimella samasta Wi-Fi-verkosta</p>
        <div className="lobby-dock">
          <JoinCode url={state.joinUrl} />
          <section className="lobby-side">
            <HostStatus players={state.players} hostId={state.hostId} settingsLabel={modeLabel(state.settings)} />
            {allReady && <p className="all-ready">Kaikki valmiina!</p>}
          </section>
        </div>
        <section className="lobby-players">
          {state.players.length === 0 ? (
            <p className="muted">Ei vielä pelaajia.</p>
          ) : (
            <PlayerStand players={state.players} hostId={state.hostId} onRemove={remove} />
          )}
        </section>
        <Attribution />
      </main>
    );
  }

  if (state.phase === "results" && state.results && state.board && revealing) {
    return <RevealShow results={state.results} board={state.board} now={now} onSkip={() => send({ type: "skip-reveal" })} />;
  }

  if (state.phase === "results" && state.results) {
    const night = state.results.night;
    const toMenu = () => send({ type: "reset-scores" });
    return (
      <main className="screen host host-results">
        <ConnectionBanner connected={connected} />
        {night?.final && <Confetti />}
        <header className="bar results-bar">
          <h2>Kierroksen {state.results.round} tulokset</h2>
          <div className="actions">
            {night?.final ? (
              <MenuButton onMenu={toMenu} />
            ) : (
              <button className="secondary" onClick={toMenu}>
                Valikkoon
              </button>
            )}
          </div>
        </header>
        {!night?.final && <ReadyStatus players={state.players} />}
        <div className="host-columns">
          <Results key={state.results.round} results={state.results} big onRemove={remove} />
        </div>
        <JoinCode url={state.joinUrl} corner />
      </main>
    );
  }

  const board = state.board!;
  const beforeStart = now < state.startsAt;
  const timeUp = now >= state.endsAt;
  const party = state.settings.style === "party";
  const rushOn = isRushOn(state.twist, now, state.endsAt);
  const topCount = Math.max(0, ...state.players.map((player) => player.wordCount));
  const ring = (
    <TimerRing
      remainingMs={beforeStart ? state.endsAt - state.startsAt : state.endsAt - now}
      totalMs={state.endsAt - state.startsAt}
      countdownMs={beforeStart ? state.startsAt - now : 0}
      timeUp={timeUp}
      rush={rushOn}
    />
  );
  const cards = (
    <PlayerStand
      players={state.players}
      live
      leading={(player) => topCount > 0 && player.wordCount === topCount}
    />
  );
  const crowded = state.players.length > 6 ? "crowded" : "";

  if (!party) {
    return (
      <main className={`screen host host-play ${crowded}`}>
        <ConnectionBanner connected={connected} />
        <p className="round-label">
          Kierros {state.round} · {modeLabel(state.settings)}
        </p>
        {ring}
        <Announcements players={state.players} party={false} twist={null} />
        {cards}
        <JoinCode url={state.joinUrl} corner />
      </main>
    );
  }

  return (
    <main className={`screen host host-play party ${crowded} ${rushOn ? "rush" : ""}`}>
      <ConnectionBanner connected={connected} />
      <p className="round-label">{roundLabel(state)}</p>
      <div className="party-stage">
        <Grid key={state.round} board={board} disabled golden={state.twist?.type === "golden" ? state.twist.cell : undefined} flipInMs={FLIP_IN_MS} />
        <div className="party-side">
          {ring}
          {state.twist && (
            <div className={beforeStart ? "twist-intro" : ""}>
              {beforeStart && <p className="twist-kicker">Tämän kierroksen erikoisuus</p>}
              <TwistBadge twist={state.twist} active={rushOn} />
            </div>
          )}
          {state.secret && <SecretBadge length={state.secret.length} foundBy={state.secret.foundBy} />}
        </div>
      </div>
      <Announcements players={state.players} party twist={state.twist} secretFinderId={state.secret?.foundBy?.id ?? null} />
      {cards}
      <JoinCode url={state.joinUrl} corner />
    </main>
  );
}

function HostStatus({ players, hostId, settingsLabel }: { players: PlayerSummary[]; hostId: string | null; settingsLabel: string }) {
  const host = players.find((player) => player.id === hostId);
  return (
    <div className="host-status-card">
      <h2 className="menu-heading">{host ? "Isäntä" : "Ei isäntää"}</h2>
      {host ? (
        <p className="lead">
          {host.emoji} {host.name}
        </p>
      ) : (
        <p className="lead">Ensimmäinen pelaaja on isäntä.</p>
      )}
      <p className="mode-hint">{settingsLabel}</p>
      <p className="muted">Isäntä valitsee pelin puhelimellaan ja aloittaa kierroksen.</p>
    </div>
  );
}

interface PlayerCardProps {
  player: PlayerSummary;
  leading?: boolean;
  live?: boolean;
  host?: boolean;
  onRemove?: () => void;
}

/** A finished game night shows its scoreboard, then returns to the lobby on its own. */
const MENU_AFTER_S = 20;

function MenuButton({ onMenu }: { onMenu: () => void }) {
  const onMenuRef = useRef(onMenu);
  onMenuRef.current = onMenu;
  const [left, setLeft] = useState(MENU_AFTER_S);
  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => {
      const remaining = Math.max(0, MENU_AFTER_S - Math.floor((Date.now() - started) / 1000));
      setLeft(remaining);
      if (remaining === 0) {
        clearInterval(timer);
        onMenuRef.current();
      }
    }, 250);
    return () => clearInterval(timer);
  }, []);
  return (
    <button className="primary" onClick={onMenu}>
      Valikkoon{left > 0 ? ` (${left})` : ""}
    </button>
  );
}

function PlayerStand({
  players,
  live = false,
  hostId = null,
  leading,
  onRemove,
}: {
  players: PlayerSummary[];
  live?: boolean;
  hostId?: string | null;
  leading?: (player: PlayerSummary) => boolean;
  onRemove?: (player: { id: string; name: string }) => void;
}) {
  const teamsOn = players.some((player) => player.team);
  const list = (members: PlayerSummary[]) => (
    <ul className="player-cards">
      {members.map((player) => (
        <PlayerCard
          key={player.id}
          player={player}
          live={live}
          leading={leading?.(player) ?? false}
          host={player.id === hostId}
          onRemove={onRemove ? () => onRemove(player) : undefined}
        />
      ))}
    </ul>
  );
  return (
    <div className={`lobby-stand ${teamsOn ? "teams" : ""}`}>
      {teamsOn ? (
        <div className="team-board">
          {TEAM_IDS.map((id) => {
            const members = players.filter((player) => player.team === id);
            const words = members.reduce((sum, player) => sum + player.wordCount, 0);
            const total = members.reduce((sum, player) => sum + player.total, 0);
            return (
              <section key={id} className={`team-side team-${id}`}>
                <h3 className="team-heading">{teamName(id)}</h3>
                {live ? (
                  <p className="team-live">
                    {words} {words === 1 ? "sana" : "sanaa"}
                    {total > 0 && <span className="muted"> · {total} p</span>}
                  </p>
                ) : (
                  total > 0 && <p className="team-live">{total} p</p>
                )}
                {list(members)}
              </section>
            );
          })}
        </div>
      ) : (
        list(players)
      )}
      <div className="lobby-shelf" aria-hidden="true" />
    </div>
  );
}

function PlayerCard({ player, leading = false, live = true, host = false, onRemove }: PlayerCardProps) {
  const previous = useRef(player.wordCount);
  const [bump, setBump] = useState(0);
  useEffect(() => {
    if (player.wordCount > previous.current) setBump((count) => count + 1);
    previous.current = player.wordCount;
  }, [player.wordCount]);

  return (
    <li className={`player-card ${player.connected ? "" : "offline"} ${leading ? "leading" : ""} ${player.team ? `team-${player.team}` : ""}`}>
      {onRemove && (
        <button className="remove-player" onClick={onRemove} aria-label={`Poista ${player.name}`} title="Poista pelaaja">
          ✕
        </button>
      )}
      <Avatar player={player} />
      <div className="player-name">{player.name}</div>
      {!live && host && <div className="host-tag">Isäntä</div>}
      {!live && player.ready && <div className="ready-tag">✓ Valmis</div>}
      {live && (
        <div className="player-count" key={bump}>
          {player.wordCount}
          <span>{player.wordCount === 1 ? "sana" : "sanaa"}</span>
        </div>
      )}
      {live && bump > 0 && (
        <div className={`bump ${player.lastWordBoosted ? "boosted" : ""}`} key={`bump-${bump}`} aria-label={`${player.lastWordLength} kirjainta`}>
          {Array.from({ length: player.lastWordLength }, (_, index) => (
            <i key={index} />
          ))}
        </div>
      )}
      {player.total > 0 && <div className="player-total">{player.total} p</div>}
    </li>
  );
}

const ANNOUNCEMENT_MS = 2_600;
/** Announcements waiting behind the one on screen; older ones are dropped so the news stays fresh. */
const MAX_WAITING = 2;

/** Calls out finds by length only, so nobody can copy the word. Mounted with the round, so a reload stays quiet. */
interface AnnouncementsProps {
  players: PlayerSummary[];
  party: boolean;
  twist: Twist | null;
  secretFinderId?: string | null;
}

function Announcements({ players, party, twist, secretFinderId = null }: AnnouncementsProps) {
  const previous = useRef(players);
  const memory = useRef(newMemory(players, secretFinderId));
  const [queue, setQueue] = useState<Announcement[]>([]);

  useEffect(() => {
    const found = detectAnnouncements(previous.current, players, memory.current, Date.now(), { party, twist, secretFinderId });
    previous.current = players;
    if (found.length === 0) return;
    setQueue((current) => {
      const all = [...current, ...found];
      return [all[0], ...all.slice(1).slice(-MAX_WAITING)];
    });
  }, [players, party, twist, secretFinderId]);

  const head = queue[0];
  useEffect(() => {
    if (!head) return;
    const timer = setTimeout(() => setQueue((current) => current.slice(1)), ANNOUNCEMENT_MS);
    return () => clearTimeout(timer);
  }, [head]);

  if (!head) return null;
  return (
    <div className="announcement" key={head.key} role="status">
      <Avatar player={head.player} />
      <span>
        <strong>{head.player.name}</strong> {head.text}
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
  rush?: boolean;
}

function TimerRing({ remainingMs, totalMs, countdownMs, timeUp, rush = false }: TimerRingProps) {
  const fraction = Math.min(1, Math.max(0, remainingMs / totalMs));
  const urgent = !countdownMs && remainingMs <= 10_000;
  let label = <span className="ring-time">{formatTime(remainingMs)}</span>;
  if (countdownMs > 0) label = <Countdown remainingMs={countdownMs} />;
  else if (timeUp) label = <span className="ring-done">Aika loppui!</span>;

  return (
    <div className={`timer-ring ${urgent ? "urgent" : ""} ${rush ? "rush" : ""}`}>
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

/** How far a step has got: letters traced so far, or ranking cards shown. */
function beats(step: RevealStep, elapsed: number): number {
  if (step.kind === "best" || step.kind === "missed" || step.kind === "secret") return Math.min(step.word.length, Math.floor(elapsed / LETTER_MS) + 1);
  if (step.kind === "ranking") return Math.min(step.players.length, Math.floor(elapsed / RANK_STEP_MS) + 1);
  return 0;
}

function useRevealSounds(current: ReturnType<typeof stepAt>) {
  const last = useRef<{ index: number; beats: number } | null>(null);
  useEffect(() => {
    if (!current) return;
    const { index, timed, elapsed } = current;
    const { step } = timed;
    const count = beats(step, elapsed);
    const previous = last.current;
    last.current = { index, beats: count };
    if (!previous) return;

    const newStep = index !== previous.index;
    if (newStep && step.kind === "award") sounds.results();
    if (newStep && step.kind === "champion") sounds.fanfare();
    const before = newStep ? 0 : previous.beats;
    if (count <= before) return;
    if (step.kind === "ranking") {
      if (count === step.players.length) sounds.results();
      else sounds.join();
    } else if (step.kind === "best" || step.kind === "missed" || step.kind === "secret") {
      sounds.letter(count - 1);
      let done = () => sounds.found(step.word.length);
      if (step.kind === "missed") done = sounds.groan;
      if (step.kind === "secret") done = sounds.fanfare;
      if (count === step.word.length) setTimeout(done, 250);
    }
  });
}

interface RevealShowProps {
  results: RoundResults;
  board: Board;
  now: number;
  onSkip: () => void;
}

/** The party results show, timed by the server so phones know when it ends and a reload picks up mid-show. */
function RevealShow({ results, board, now, onSkip }: RevealShowProps) {
  const steps = useMemo(() => revealSteps(results), [results]);
  const current = stepAt(steps, now - results.reveal!.startsAt);
  useRevealSounds(current);
  if (!current) return null;

  const { step } = current.timed;
  const count = beats(step, current.elapsed);
  let trace: number[] | undefined;
  let panel: ReactNode;
  let wide = false;

  switch (step.kind) {
    case "intro":
      panel = (
        <>
          <h2 className="reveal-title">Kierros {results.round} ohi!</h2>
          <p className="lead">Katsotaan, miten kävi…</p>
          {results.twist && <TwistBadge twist={results.twist} />}
        </>
      );
      break;
    case "best": {
      const [best] = step.player.words;
      trace = step.path.slice(0, count);
      panel = (
        <>
          <div className="reveal-player">
            <Avatar player={step.player} />
            <span>{step.player.name}</span>
          </div>
          <p className="reveal-kicker">Paras sana</p>
          <div className="reveal-word">{step.word.slice(0, count).toUpperCase()}</div>
          {count === step.word.length && (
            <div className="reveal-points">
              +{step.points} p{best.boosted && " ★"}
              {best.shared && <span className="muted"> · joku muukin löysi</span>}
            </div>
          )}
        </>
      );
      break;
    }
    case "secret": {
      trace = step.path.slice(0, count);
      const done = count === step.word.length;
      panel = (
        <>
          <p className="reveal-kicker">🤫 Salainen sana</p>
          <div className="reveal-word secret-word">{step.word.slice(0, count).toUpperCase()}</div>
          {done && step.foundBy && (
            <div className="reveal-player">
              <Avatar player={step.foundBy} />
              <span>
                {step.foundBy.name} löysi sen! <span className="reveal-points">+{SECRET_BONUS}</span>
              </span>
            </div>
          )}
        </>
      );
      break;
    }
    case "award": {
      const longest = step.award === "longestWord" ? results.awards.longestWord?.winners[0]?.word : undefined;
      trace = longest ? (findPath(board, longest) ?? undefined) : undefined;
      panel = (
        <>
          <p className="reveal-kicker">Palkinto</p>
          <Awards awards={results.awards} only={step.award} />
        </>
      );
      break;
    }
    case "missed":
      trace = step.path.slice(0, count);
      panel = (
        <>
          <p className="reveal-kicker">Kukaan ei löytänyt</p>
          <div className="reveal-word missed-word">{step.word.slice(0, count).toUpperCase()}</div>
          {count === step.word.length && <div className="reveal-points muted">{step.word.length} kirjainta – voi harmi!</div>}
        </>
      );
      break;
    case "ranking":
      wide = true;
      panel = (
        <>
          {results.teams && <TeamScores teams={results.teams} />}
          <RankingReveal players={step.players} elapsed={current.elapsed} byTotal={results.night !== null} />
        </>
      );
      break;
    case "champion":
      wide = true;
      panel = <ChampionReveal night={results.night!} />;
      break;
  }

  const golden = results.twist?.type === "golden" ? results.twist.cell : undefined;
  return (
    <main className="screen host reveal">
      <header className="bar">
        <h2>
          Kierroksen {results.round} tulokset
          {results.night && <span className="muted"> · peli-ilta {results.night.round}/{results.night.of}</span>}
        </h2>
        <button className="secondary" onClick={onSkip}>
          Ohita ⏭
        </button>
      </header>
      {wide ? (
        <div className="reveal-wide" key={current.index}>
          {panel}
        </div>
      ) : (
        <div className="reveal-stage">
          <Grid board={board} disabled trace={trace} golden={golden} />
          <div className="reveal-panel" key={current.index}>
            {panel}
          </div>
        </div>
      )}
    </main>
  );
}

const COUNT_UP_MS = 600;

function RankingReveal({ players, elapsed, byTotal }: { players: PlayerResult[]; elapsed: number; byTotal: boolean }) {
  return (
    <>
      <p className="reveal-kicker">{byTotal ? "Peli-illan tilanne" : "Kierroksen pisteet"}</p>
      <ol className="reveal-ranking">
        {players.map((player, index) => {
          // The last place is revealed first.
          const shownAt = (players.length - 1 - index) * RANK_STEP_MS;
          const shown = elapsed >= shownAt;
          const value = byTotal ? player.total : player.score;
          const progress = Math.min(1, Math.max(0, (elapsed - shownAt) / COUNT_UP_MS));
          return (
            <li key={player.id} className={`${shown ? "shown" : ""} ${index === 0 ? "first" : ""}`}>
              <span className="place">{index + 1}.</span>
              <Avatar player={player} />
              <span className="name">{player.name}</span>
              {byTotal && shown && <span className="muted">+{player.score}</span>}
              <span className="points">{Math.round(value * progress)} p</span>
            </li>
          );
        })}
      </ol>
    </>
  );
}

function TeamNightLine({ teams }: { teams: NonNullable<NightStatus["teams"]> }) {
  const best = Math.max(0, ...teams.map((team) => team.total));
  const leaders = teams.filter((team) => team.total === best);
  const line = leaders.length === 1 && best > 0 ? `${teamName(leaders[0].id)} veivät illan` : "Joukkueet tasoissa";
  return (
    <p className="team-night">
      {line}{" "}
      <span className="muted">{teams.map((team) => `${teamName(team.id)} ${team.total}`).join(" · ")}</span>
    </p>
  );
}

function ChampionReveal({ night }: { night: NightStatus }) {
  return (
    <div className="champion">
      <Confetti />
      <div className="trophy">🏆</div>
      <p className="reveal-kicker">{night.champions.length > 1 ? "Illan voittajat" : "Illan voittaja"}</p>
      {night.champions.map((champion) => (
        <div className="champion-name" key={champion.id}>
          <Avatar player={champion} />
          {champion.name}
        </div>
      ))}
      {night.champions[0] && <div className="reveal-points">{night.champions[0].total} pistettä</div>}
      {night.teams && <TeamNightLine teams={night.teams} />}
      {night.longestWord && (
        <p className="lead">
          Illan pisin sana: <strong>{night.longestWord.word.toUpperCase()}</strong> ({night.longestWord.name})
        </p>
      )}
    </div>
  );
}

const CONFETTI_PIECES = 48;

function Confetti() {
  return (
    <div className="confetti" aria-hidden>
      {Array.from({ length: CONFETTI_PIECES }, (_, index) => (
        <i
          key={index}
          style={{
            left: `${(index * 37) % 100}%`,
            background: avatarColor(String(index)),
            animationDelay: `${(index * 173) % 2400}ms`,
            animationDuration: `${2600 + ((index * 89) % 1600)}ms`,
          }}
        />
      ))}
    </div>
  );
}
