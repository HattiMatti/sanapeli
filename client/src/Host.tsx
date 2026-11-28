import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { useGame, useServerNow } from "./connection.ts";
import { Grid } from "./Grid.tsx";
import { Attribution, ConnectionBanner, Countdown, PlayerChips, Results, Timer } from "./common.tsx";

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

export function Host() {
  const { state, connected, clockOffset, send } = useGame({ type: "watch" });
  const playing = state?.phase === "playing";
  const now = useServerNow(clockOffset, playing);

  if (!state) {
    return (
      <main className="screen center host">
        <h1 className="logo">Sanapeli</h1>
        <p className="muted">Yhdistetään…</p>
      </main>
    );
  }

  const start = () => send({ type: "start" });

  if (state.phase === "lobby") {
    return (
      <main className="screen center host">
        <ConnectionBanner connected={connected} />
        <h1 className="logo huge">Sanapeli</h1>
        <p className="lead">Liity puhelimella samasta Wi-Fi-verkosta</p>
        <JoinCode url={state.joinUrl} />
        <PlayerChips players={state.players} />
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
            {state.board && <Grid board={state.board} disabled />}
            <JoinCode url={state.joinUrl} small />
          </aside>
        </div>
      </main>
    );
  }

  const beforeStart = now < state.startsAt;
  const players = [...state.players].sort((a, b) => b.wordCount - a.wordCount);

  return (
    <main className="screen host host-play">
      <ConnectionBanner connected={connected} />
      <div className={`board-area ${beforeStart ? "waiting" : ""}`}>
        <Grid board={state.board!} disabled />
        {beforeStart && <Countdown remainingMs={state.startsAt - now} />}
        {!beforeStart && now >= state.endsAt && <div className="overlay-text">Aika loppui!</div>}
      </div>
      <aside className="host-side">
        <Timer remainingMs={beforeStart ? state.endsAt - state.startsAt : state.endsAt - now} />
        <p className="muted">Kierros {state.round}</p>
        <ol className="live-scores">
          {players.map((player) => (
            <li key={player.id} className={player.connected ? "" : "offline"}>
              <span>{player.name}</span>
              <span>{player.wordCount} sanaa</span>
            </li>
          ))}
        </ol>
      </aside>
    </main>
  );
}
