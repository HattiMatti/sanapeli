import { useState } from "react";
import type { PlayerSummary, RoundAwards, RoundResults } from "../../shared/protocol.ts";
import type { GameSettings } from "../../shared/rules.ts";

export function minutesLabel(seconds: number): string {
  return `${seconds / 60} min`;
}

export function modeLabel({ size, minLength, seconds }: GameSettings): string {
  return `${size}×${size} · lyhin sana ${minLength} kirjainta · ${minutesLabel(seconds)}`;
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
          {player.name}
          {player.total > 0 && <span className="chip-score">{player.total}</span>}
        </li>
      ))}
    </ul>
  );
}

function Awards({ awards, youId }: { awards: RoundAwards; youId?: string }) {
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

export function Results({ results, youId, big = false }: { results: RoundResults; youId?: string; big?: boolean }) {
  const [openId, setOpenId] = useState<string | null>(youId ?? results.players[0]?.id ?? null);
  return (
    <div className={`results ${big ? "big" : ""}`}>
      {results.awards && <Awards awards={results.awards} youId={youId} />}
      <ol className="ranking">
        {results.players.map((player, index) => {
          const open = big || player.id === openId;
          return (
            <li key={player.id} className={player.id === youId ? "you" : ""}>
              <button className="ranking-row" onClick={() => setOpenId(open ? null : player.id)} disabled={big}>
                <span className="place">{index + 1}.</span>
                <span className="name">{player.name}</span>
                <span className="round-score">+{player.score}</span>
                <span className="total">{player.total} p</span>
              </button>
              {open && (
                <ul className="word-list">
                  {player.words.length === 0 && <li className="muted">Ei sanoja</li>}
                  {player.words.map((word) => (
                    <li key={word.word} className={word.shared ? "shared" : ""} title={word.shared ? "Joku muukin löysi" : undefined}>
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
