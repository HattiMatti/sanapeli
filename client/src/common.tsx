import { useState } from "react";
import type { NightStatus, PlayerSummary, RoundAwards, RoundResults } from "../../shared/protocol.ts";
import { rankingOrder } from "../../shared/reveal.ts";
import {
  BOARD_SIZES,
  MIN_LENGTH_OPTIONS,
  NIGHT_ROUNDS_OPTIONS,
  PARTY_EXTRAS,
  ROUND_SECONDS_OPTIONS,
  STYLES,
  type GameSettings,
  readiness,
  type PartyExtra,
} from "../../shared/rules.ts";
import { GOLDEN_MULTIPLIER, LETTER_BONUS, RUSH_MULTIPLIER, SECRET_BONUS, type Twist } from "../../shared/twists.ts";

export function minutesLabel(seconds: number): string {
  return `${seconds / 60} min`;
}

export function nightRoundsLabel(rounds: number): string {
  return rounds === 0 ? "Vapaa" : `${rounds} kierrosta`;
}

export function styleLabel({ style, nightRounds }: GameSettings): string {
  if (style === "classic") return "Klassinen";
  return nightRounds > 0 ? `Juhla · peli-ilta ${nightRounds} kierrosta` : "Juhla";
}

export function modeLabel(settings: GameSettings): string {
  const { size, minLength, seconds } = settings;
  return `${styleLabel(settings)} · ${size}×${size} · lyhin sana ${minLength} kirjainta · ${minutesLabel(seconds)}`;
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
  word?: string;
  foundBy: { name: string } | null;
  compact?: boolean;
}

/** During play only the secret word's length is known; afterwards `word` reveals it. */
export function SecretBadge({ length, word, foundBy, compact = false }: SecretBadgeProps) {
  let detail = compact ? `${length} kirjainta · +${SECRET_BONUS} p` : `${length} kirjainta – ensimmäinen löytäjä saa +${SECRET_BONUS}`;
  if (word) detail = foundBy ? `${word.toUpperCase()} – löysi ${foundBy.name} (+${SECRET_BONUS})` : `${word.toUpperCase()} – kukaan ei löytänyt`;
  else if (foundBy) detail = compact ? `Löytyi: ${foundBy.name}` : `Löytyi! ${foundBy.name} sai +${SECRET_BONUS}`;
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

export function PlayerChips({ players, youId }: { players: PlayerSummary[]; youId?: string }) {
  if (players.length === 0) return <p className="muted">Ei vielä pelaajia.</p>;
  return (
    <ul className="chips">
      {players.map((player) => (
        <li key={player.id} className={`chip ${player.connected ? "" : "offline"} ${player.id === youId ? "you" : ""}`}>
          {player.emoji && <span>{player.emoji}</span>}
          {player.name}
          {player.ready && <span className="chip-ready">✓</span>}
          {player.total > 0 && <span className="chip-score">{player.total}</span>}
        </li>
      ))}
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
      {secret && <SecretBadge length={secret.word.length} word={secret.word} foundBy={secret.foundBy} />}
      {results.awards && <Awards awards={results.awards} youId={youId} />}
      <ol className="ranking">
        {rankingOrder(results).map((player, index) => {
          const open = big || player.id === openId;
          return (
            <li key={player.id} className={player.id === youId ? "you" : ""}>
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
      Sanalista: Nykysuomen sanalista 2024, Kotimaisten kielten keskus,{" "}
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
  parts.push("Tulokset paljastetaan isolla ruudulla, ja halutessa pelataan peli-ilta voittajineen.");
  return parts.join(" ");
}

export function ModePicker({ settings, onChange }: { settings: GameSettings; onChange: (settings: GameSettings) => void }) {
  return (
    <div className="mode-picker">
      <ModeRow
        label="Pelityyli"
        options={STYLES}
        value={settings.style}
        format={(style) => (style === "classic" ? "Klassinen" : "Juhla ✨")}
        onChange={(style) => onChange({ ...settings, style })}
      />
      {settings.style === "party" && (
        <>
          <ExtrasRow extras={settings.extras} onChange={(extras) => onChange({ ...settings, extras })} />
          <ModeRow
            label="Peli-ilta"
            options={NIGHT_ROUNDS_OPTIONS}
            value={settings.nightRounds}
            format={nightRoundsLabel}
            onChange={(nightRounds) => onChange({ ...settings, nightRounds })}
          />
        </>
      )}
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
      <p className="mode-hint">
        {settings.style === "classic" ? "Pelkkä sananetsintä ilman erikoisuuksia." : partyHint(settings.extras)}
      </p>
    </div>
  );
}
