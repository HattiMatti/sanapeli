import { useState, type ReactNode } from "react";
import type { NightStatus, PlayerSummary, RoundAwards, RoundResults, TeamTally } from "../../shared/protocol.ts";
import { rankingOrder } from "../../shared/reveal.ts";
import {
  BOARD_SIZES,
  MIN_LENGTH_OPTIONS,
  NIGHT_ROUNDS_OPTIONS,
  PARTY_EXTRAS,
  ROUND_SECONDS_OPTIONS,
  STYLES,
  teamName,
  type GameSettings,
  readiness,
  type PartyExtra,
  type TeamId,
} from "../../shared/rules.ts";
import { GOLDEN_MULTIPLIER, LETTER_BONUS, RUSH_MULTIPLIER, SECRET_BONUS, type Twist } from "../../shared/twists.ts";

const TITLE = "SANAPELI";

/** The game's name, built from the same letter tiles as the board. */
export function TitleMark({ compact = false }: { compact?: boolean }) {
  const letters = TITLE.split("");
  const tiles = letters.map((letter, index) => (
    <span key={index} className={`title-tile ${index === 1 ? "gold" : ""}`}>
      {letter}
    </span>
  ));
  return (
    <h1 className={`title-mark ${compact ? "compact" : ""}`}>
      <span className="title-stage">
        <span className="title-float" aria-hidden="true">Ä</span>
        <span className="title-float two" aria-hidden="true">Ö</span>
        <span className="title-float three" aria-hidden="true">★</span>
        <span className="title-stack" aria-hidden="true">
          <span className="title-tiles">
            {tiles.slice(0, 4)}
            <span className="title-tile">-</span>
          </span>
          <span className="title-tiles">{tiles.slice(4)}</span>
        </span>
      </span>
      <span className="visually-hidden">Sanapeli</span>
    </h1>
  );
}

export function minutesLabel(seconds: number): string {
  return `${seconds / 60} min`;
}

export function nightRoundsLabel(rounds: number): string {
  return rounds === 0 ? "1 kierros" : `${rounds} kierrosta`;
}

export function styleLabel({ style, nightRounds }: GameSettings): string {
  if (style === "classic") return "Klassinen";
  return nightRounds > 0 ? `Juhla · peli-ilta ${nightRounds} kierrosta` : "Juhla";
}

export function modeLabel(settings: GameSettings): string {
  const { size, minLength, seconds, teams } = settings;
  const sides = teams ? " · joukkueet" : "";
  return `${styleLabel(settings)} · ${size}×${size} · lyhin sana ${minLength} kirjainta · ${minutesLabel(seconds)}${sides}`;
}

/** `short` fits a phone's play screen next to the secret word badge. */
export function twistInfo(twist: Twist): { icon: string; title: string; detail: string; short: string } {
  switch (twist.type) {
    case "golden":
      return {
        icon: "★",
        title: "Kultainen kirjain",
        detail: `Kultaisen kirjaimen kautta kulkevat sanat: ${GOLDEN_MULTIPLIER}× pisteet`,
        short: `Sen kautta ${GOLDEN_MULTIPLIER}× pisteet`,
      };
    case "rush":
      return {
        icon: "⚡",
        title: "Loppukiri",
        detail: `Viimeiset ${twist.ms / 1000} sekuntia: ${RUSH_MULTIPLIER}× pisteet`,
        short: `Viim. ${twist.ms / 1000} s: ${RUSH_MULTIPLIER}× pisteet`,
      };
    case "letter": {
      const letter = twist.letter.toUpperCase();
      return {
        icon: letter,
        title: `Alkukirjain ${letter}`,
        detail: `${letter}-kirjaimella alkavat sanat: +${LETTER_BONUS} pistettä`,
        short: `${letter}-alkuiset +${LETTER_BONUS} p`,
      };
    }
  }
}

export function TwistBadge({ twist, active = false, compact = false }: { twist: Twist; active?: boolean; compact?: boolean }) {
  const { icon, title, detail, short } = twistInfo(twist);
  return (
    <div className={`twist-badge ${active ? "active" : ""} ${compact ? "compact" : ""}`}>
      <span className="twist-icon">{icon}</span>
      <span>
        <strong>{active ? "TUPLAPISTEET NYT!" : title}</strong>
        <span className="twist-detail">{compact ? short : detail}</span>
      </span>
    </div>
  );
}

interface SecretBadgeProps {
  length: number;
  foundBy: { name: string } | null;
  compact?: boolean;
}

/** During play only the secret word's length is known. */
export function SecretBadge({ length, foundBy, compact = false }: SecretBadgeProps) {
  let detail = compact ? `${length} kirjainta · +${SECRET_BONUS} p` : `${length} kirjainta – ensimmäinen löytäjä saa +${SECRET_BONUS}`;
  if (foundBy) detail = compact ? `Löytyi: ${foundBy.name}` : `Löytyi! ${foundBy.name} sai +${SECRET_BONUS}`;
  return (
    <div className={`twist-badge secret-badge ${foundBy ? "found" : ""} ${compact ? "compact" : ""}`}>
      <span className="twist-icon">🤫</span>
      <span>
        <strong>Salainen sana</strong>
        <span className="twist-detail">{detail}</span>
      </span>
    </div>
  );
}

const AVATAR_COLORS = ["#ff5d73", "#3ddc97", "#4cc9f0", "#ffd166", "#b388ff", "#f4a259", "#06d6a0", "#ff8fab"];

export function avatarColor(id: string): string {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

export function Avatar({ player }: { player: { id: string; name: string; emoji: string } }) {
  return (
    <div className={`avatar ${player.emoji ? "emoji" : ""}`} style={{ background: avatarColor(player.id) }}>
      {player.emoji || player.name.charAt(0).toUpperCase()}
    </div>
  );
}

export function NightBanner({ night }: { night: NightStatus }) {
  const longest = night.longestWord && (
    <span className="night-longest">
      Illan pisin sana: <strong>{night.longestWord.word.toUpperCase()}</strong> ({night.longestWord.name})
    </span>
  );
  if (!night.final) {
    return (
      <div className="night-banner">
        <span>
          Peli-ilta · kierros {night.round}/{night.of}
        </span>
        {night.teams && <TeamNight teams={night.teams} />}
        {longest}
      </div>
    );
  }
  return (
    <div className="night-banner final">
      <span className="trophy">🏆</span>
      <span>
        Illan voittaja{night.champions.length > 1 ? "t" : ""}:{" "}
        <strong>{night.champions.map((champion) => champion.name).join(" & ") || "–"}</strong>
        {night.champions[0] && ` · ${night.champions[0].total} p`}
      </span>
      {night.teams && <TeamNight teams={night.teams} final />}
      {longest}
    </div>
  );
}

export function formatTime(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function Timer({ remainingMs }: { remainingMs: number }) {
  const urgent = remainingMs <= 10_000;
  return <div className={`timer ${urgent ? "urgent" : ""}`}>{formatTime(remainingMs)}</div>;
}

export function Countdown({ remainingMs }: { remainingMs: number }) {
  const seconds = Math.max(1, Math.ceil(remainingMs / 1000));
  return (
    <div className="countdown" key={seconds}>
      {seconds}
    </div>
  );
}

export function PlayerChips({
  players,
  youId,
  hostId,
  onYou,
}: {
  players: PlayerSummary[];
  youId?: string;
  hostId?: string | null;
  /** Opens the name editor when the player taps their own chip. */
  onYou?: () => void;
}) {
  if (players.length === 0) return <p className="muted">Ei vielä pelaajia.</p>;
  return (
    <ul className="chips">
      {players.map((player) => {
        const you = player.id === youId;
        const className = `chip ${player.connected ? "" : "offline"} ${you ? "you" : ""} ${player.team ? `team-${player.team}` : ""}`;
        const body = (
          <>
            {player.emoji && <span>{player.emoji}</span>}
            {player.name}
            {player.team && <span className={`team-tag team-${player.team}`}>{teamName(player.team)}</span>}
            {player.id === hostId && <span className="chip-host">Isäntä</span>}
            {player.ready && <span className="chip-ready">✓</span>}
            {player.total > 0 && <span className="chip-score">{player.total}</span>}
          </>
        );
        return (
          <li key={player.id}>
            {you && onYou ? (
              <button type="button" className={className} onClick={onYou} aria-label={`Vaihda nimi, ${player.name}`}>
                {body}
              </button>
            ) : (
              <span className={className}>{body}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** The next round can start once every connected player is ready; the label counts who is. */
export function nextRoundLabel(players: PlayerSummary[]): { label: string; allReady: boolean } {
  const { ready, waiting } = readiness(players);
  if (waiting.length === 0) return { label: "Uusi kierros", allReady: true };
  return { label: `Uusi kierros (${ready.length}/${ready.length + waiting.length} valmiina)`, allReady: false };
}

function ReadyGroup({ title, players, youId, kind }: { title: string; players: PlayerSummary[]; youId?: string; kind: string }) {
  if (players.length === 0) return null;
  return (
    <div className={`ready-group ${kind}`}>
      <h4>
        {title} <span className="ready-group-count">{players.length}</span>
      </h4>
      <ul className="chips">
        {players.map((player) => (
          <li key={player.id} className={`chip ${player.id === youId ? "you" : ""}`}>
            {player.emoji && <span>{player.emoji}</span>}
            {player.name}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Who has tapped "ready" for the next round and who the round is still waiting for. */
export function ReadyStatus({ players, youId }: { players: PlayerSummary[]; youId?: string }) {
  const { ready, waiting, offline } = readiness(players);
  const total = ready.length + waiting.length;
  return (
    <section className={`ready-status ${waiting.length === 0 ? "all" : ""}`}>
      <p className="ready-summary">
        {waiting.length === 0 ? "Kaikki valmiina!" : `Valmiina ${ready.length}/${total} · odotetaan ${waiting.length}`}
      </p>
      <div className="ready-groups">
        <ReadyGroup title="Valmiina" players={ready} youId={youId} kind="ready" />
        <ReadyGroup title="Ei vielä valmiina" players={waiting} youId={youId} kind="waiting" />
        <ReadyGroup title="Ei yhteyttä (ei estä aloitusta)" players={offline} youId={youId} kind="offline" />
      </div>
    </section>
  );
}

export function Awards({ awards, youId, only }: { awards: RoundAwards; youId?: string; only?: keyof RoundAwards }) {
  if (only) awards = { mostWords: null, longestWord: null, [only]: awards[only] };
  const items: { key: string; icon: string; title: string; winners: { id: string; name: string }[]; detail: string }[] = [];
  if (awards.mostWords) {
    const { count, winners } = awards.mostWords;
    items.push({ key: "most", icon: "★", title: "Eniten sanoja", winners, detail: `${count} ${count === 1 ? "sana" : "sanaa"}` });
  }
  if (awards.longestWord) {
    const { length, winners } = awards.longestWord;
    const words = [...new Set(winners.map((winner) => winner.word.toUpperCase()))].join(", ");
    items.push({ key: "longest", icon: "⟷", title: "Pisin sana", winners, detail: `${words} · ${length} kirjainta` });
  }
  if (items.length === 0) return null;

  return (
    <ul className="awards">
      {items.map((item, index) => {
        const youWon = item.winners.some((winner) => winner.id === youId);
        return (
          <li key={item.key} className={`award ${youWon ? "you" : ""}`} style={{ animationDelay: `${index * 150}ms` }}>
            <div className="award-medal">{item.icon}</div>
            <div className="award-text">
              <div className="award-title">{item.title}</div>
              <div className="award-winner">
                {item.winners.map((winner) => winner.name).join(" & ")}
                {youWon && <span className="award-you">Sinä!</span>}
              </div>
              <div className="award-detail">{item.detail}</div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

interface ResultsProps {
  results: RoundResults;
  youId?: string;
  big?: boolean;
  /** Shows a remove button on each player, for the host. */
  onRemove?: (player: { id: string; name: string }) => void;
}

export function Results({ results, youId, big = false, onRemove }: ResultsProps) {
  const [openId, setOpenId] = useState<string | null>(youId ?? results.players[0]?.id ?? null);
  const { secret } = results;
  return (
    <div className={`results ${big ? "big" : ""}`}>
      {results.night && <NightBanner night={results.night} />}
      {results.teams && <TeamScores teams={results.teams} />}
      {results.awards && <Awards awards={results.awards} youId={youId} />}
      <ol className="ranking">
        {rankingOrder(results).map((player, index) => {
          const open = big || player.id === openId;
          return (
            <li key={player.id} className={`${player.id === youId ? "you" : ""} ${index === 0 ? "first" : ""} ${player.team ? `team-${player.team}` : ""}`}>
              <button className="ranking-row" onClick={() => setOpenId(open ? null : player.id)} disabled={big}>
                <span className="place">{index + 1}.</span>
                <span className="name">{player.name}</span>
                <span className="round-score">+{player.score}</span>
                <span className="total">{player.total} p</span>
              </button>
              {onRemove && (
                <button className="remove-player" onClick={() => onRemove(player)} aria-label={`Poista ${player.name}`} title="Poista pelaaja">
                  ✕
                </button>
              )}
              {open && (
                <ul className="word-list">
                  {player.words.length === 0 && <li className="muted">Ei sanoja</li>}
                  {player.words.map((word) => (
                    <li
                      key={word.word}
                      className={word.secret ? "secret" : word.shared ? "shared" : word.boosted ? "boosted" : ""}
                      title={
                        word.secret
                          ? "Salainen sana"
                          : word.shared
                            ? "Joku muukin löysi"
                            : word.boosted
                              ? "Erikoisuuden bonus"
                              : undefined
                      }
                    >
                      {word.secret && "🤫 "}
                      {word.word}
                      <small>{word.points}</small>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
      {secret && (
        <p className="secret-line">
          🤫 Salainen sana: <strong>{secret.word.toUpperCase()}</strong> —{" "}
          {secret.foundBy ? `${secret.foundBy.name} +${SECRET_BONUS}` : "kukaan ei löytänyt"}
        </p>
      )}
      {results.missed.length > 0 && (
        <section className="missed">
          <h3>
            Löytämättä jäi muun muassa <span className="muted">({results.possibleCount} sanaa mahdollisia)</span>
          </h3>
          <ul className="word-list">
            {results.missed.map((word) => (
              <li key={word}>{word}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export function Attribution() {
  return (
    <footer className="attribution">
      Sanalista:{" "}
      <a href="https://kotus.fi/sanakirjat/kielitoimiston-sanakirja/nykysuomen-sana-aineistot/nykysuomen-sanalista/">
        Nykysuomen sanalista 2024
      </a>
      , Kotimaisten kielten keskus. Pelissä lista on lyhennetty laudalle sopiviin sanoihin.{" "}
      <a href="https://creativecommons.org/licenses/by/4.0/deed.fi">CC BY 4.0</a>
    </footer>
  );
}

export function ConnectionBanner({ connected }: { connected: boolean }) {
  if (connected) return null;
  return <div className="banner">Yhdistetään palvelimeen…</div>;
}

interface ModeRowProps<T extends string | number> {
  label: string;
  options: readonly T[];
  value: T;
  format: (option: T) => string;
  onChange: (option: T) => void;
}

function ModeRow<T extends string | number>({ label, options, value, format, onChange }: ModeRowProps<T>) {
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

const EXTRA_LABELS: Record<PartyExtra, string> = {
  golden: "★ Kultainen kirjain",
  rush: "⚡ Loppukiri",
  letter: "🔤 Alkukirjain",
  secret: "🤫 Salainen sana",
};

function ExtrasRow({ extras, onChange }: { extras: PartyExtra[]; onChange: (extras: PartyExtra[]) => void }) {
  const toggle = (extra: PartyExtra) =>
    onChange(PARTY_EXTRAS.filter((option) => (option === extra ? !extras.includes(option) : extras.includes(option))));
  return (
    <div className="mode-row">
      <span className="mode-label">Erikoisuudet</span>
      <div className="segmented toggles" role="group" aria-label="Erikoisuudet">
        {PARTY_EXTRAS.map((extra) => (
          <button key={extra} aria-pressed={extras.includes(extra)} className={extras.includes(extra) ? "active" : ""} onClick={() => toggle(extra)}>
            {EXTRA_LABELS[extra]}
          </button>
        ))}
      </div>
    </div>
  );
}

function partyHint(extras: PartyExtra[]): string {
  const twists = extras.filter((extra) => extra !== "secret").length;
  const parts = [];
  if (twists > 1) parts.push("Erikoisuudet vuorottelevat kierroksittain.");
  if (twists === 1) parts.push("Sama erikoisuus joka kierroksella.");
  if (extras.length === 0) parts.push("Ei erikoisuuksia.");
  parts.push("Tulokset paljastetaan isolla ruudulla.");
  return parts.join(" ");
}

function RoundSettings({ settings, onChange }: { settings: GameSettings; onChange: (settings: GameSettings) => void }) {
  return (
    <>
      <ModeRow
        label="Ruudukon koko"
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
        label="Kierroksen kesto"
        options={ROUND_SECONDS_OPTIONS}
        value={settings.seconds}
        format={minutesLabel}
        onChange={(seconds) => onChange({ ...settings, seconds })}
      />
      <div className="mode-row">
        <span className="mode-label">Joukkueet</span>
        <div className="segmented" role="radiogroup" aria-label="Joukkueet">
          {(
            [
              [false, "Ei"],
              [true, "2 joukkuetta"],
            ] as const
          ).map(([teams, label]) => (
            <button
              key={label}
              role="radio"
              aria-checked={settings.teams === teams}
              className={settings.teams === teams ? "active" : ""}
              onClick={() => onChange({ ...settings, teams })}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

export function TeamScores({ teams }: { teams: TeamTally[] }) {
  const best = Math.max(0, ...teams.map((team) => team.score));
  const leaders = teams.filter((team) => team.score === best);
  const tied = leaders.length !== 1;
  return (
    <div className="team-scores">
      {teams.map((team) => (
        <div key={team.id} className={`team-score team-${team.id} ${!tied && team.score === best ? "ahead" : ""}`}>
          <span className="team-name">{teamName(team.id)}</span>
          <strong>+{team.score}</strong>
          <span className="muted">{team.total} p{tied && best > 0 ? " · tasapeli" : ""}</span>
        </div>
      ))}
    </div>
  );
}

function TeamNight({ teams, final = false }: { teams: { id: TeamId; total: number }[]; final?: boolean }) {
  const best = Math.max(...teams.map((team) => team.total));
  const leaders = teams.filter((team) => team.total === best && best > 0);
  return (
    <span className="night-teams">
      {final && leaders.length === 1 && <span>{teamName(leaders[0].id)} veivät illan · </span>}
      {teams.map((team) => (
        <span key={team.id} className={`team-tag team-${team.id}`}>
          {teamName(team.id)} {team.total}
        </span>
      ))}
    </span>
  );
}

/** Big-screen menu. The mode choice and the settings are separate steps; leaving the lobby starts over. */
export function GameMenu({
  settings,
  onChange,
  ready,
  canStart,
  onStart,
  compact = false,
  top,
}: {
  settings: GameSettings;
  onChange: (settings: GameSettings) => void;
  ready: boolean;
  canStart: boolean;
  onStart: () => void;
  /** Smaller title screen, for the host's phone. */
  compact?: boolean;
  /** Sits under the title on the mode screen, and at the top of the settings screen. */
  top?: ReactNode;
}) {
  const [step, setStep] = useState<"modes" | "settings">("modes");
  const choose = (style: GameSettings["style"]) => {
    onChange({ ...settings, style });
    setStep("settings");
  };

  if (step === "modes") {
    return (
      <div className={`game-menu ${compact ? "compact" : ""}`}>
        <TitleMark compact={compact} />
        {top}
        <div className="mode-cards">
          <button type="button" className="mode-card" onClick={() => choose("classic")}>
            <span className="mode-card-icon" aria-hidden="true">S</span>
            <span className="mode-card-copy">
              <span className="mode-card-title">Klassinen</span>
              <span className="mode-card-detail">Sananetsintä</span>
            </span>
            <span className="mode-card-go" aria-hidden="true">▶</span>
          </button>
          <button type="button" className="mode-card party" onClick={() => choose("party")}>
            <span className="mode-card-icon" aria-hidden="true">★</span>
            <span className="mode-card-copy">
              <span className="mode-card-title">Juhla ✨</span>
              <span className="mode-card-detail">Erikoisuudet ja peli-ilta</span>
            </span>
            <span className="mode-card-go" aria-hidden="true">▶</span>
          </button>
        </div>
      </div>
    );
  }

  const party = settings.style === "party";
  return (
    <div className={`game-menu ${compact ? "compact" : ""}`}>
      {top}
      <button type="button" className="menu-back" onClick={() => setStep("modes")}>
        ← Valitse peli
      </button>
      <h2 className="menu-heading">{party ? "Juhla ✨" : "Klassinen"}</h2>
      <p className="menu-lead">{party ? "Erikoisuuksia ja halutessasi peli-ilta." : "Sananetsintä ilman erikoisuuksia."}</p>
      {party && (
        <div className="menu-party">
          <ExtrasRow extras={settings.extras} onChange={(extras) => onChange({ ...settings, extras })} />
          <ModeRow
            label="Peli-ilta"
            options={NIGHT_ROUNDS_OPTIONS}
            value={settings.nightRounds}
            format={nightRoundsLabel}
            onChange={(nightRounds) => onChange({ ...settings, nightRounds })}
          />
          <p className="mode-hint">{partyHint(settings.extras)}</p>
        </div>
      )}
      <div className="menu-settings">
        <h2 className="menu-title">Kierroksen asetukset</h2>
        <RoundSettings settings={settings} onChange={onChange} />
      </div>
      {ready && <p className="all-ready">Kaikki valmiina!</p>}
      <button className="primary big start-game" onClick={onStart} disabled={!canStart}>
        Aloita kierros
      </button>
    </div>
  );
}

export function ModePicker({ settings, onChange }: { settings: GameSettings; onChange: (settings: GameSettings) => void }) {
  const party = settings.style === "party";
  return (
    <div className="mode-picker">
      <ModeRow
        label="Pelityyli"
        options={STYLES}
        value={settings.style}
        format={(style) => (style === "classic" ? "Klassinen" : "Juhla ✨")}
        onChange={(style) => onChange({ ...settings, style })}
      />
      {party && (
        <>
          <ExtrasRow extras={settings.extras} onChange={(extras) => onChange({ ...settings, extras })} />
          <ModeRow
            label="Peli-ilta"
            options={NIGHT_ROUNDS_OPTIONS}
            value={settings.nightRounds}
            format={nightRoundsLabel}
            onChange={(nightRounds) => onChange({ ...settings, nightRounds })}
          />
          <p className="mode-hint">{partyHint(settings.extras)}</p>
        </>
      )}
      <RoundSettings settings={settings} onChange={onChange} />
      {!party && <p className="mode-hint">Pelkkä sananetsintä ilman erikoisuuksia.</p>}
    </div>
  );
}
