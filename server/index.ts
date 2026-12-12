import { spawn } from "node:child_process";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { statSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { networkInterfaces } from "node:os";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import QRCode from "qrcode";
import { WebSocketServer, type WebSocket } from "ws";
import type { ClientMessage, ServerMessage } from "../shared/protocol.ts";
import { loadDictionary } from "./dictionary.ts";
import { Game } from "./game.ts";

const PORT = Number(process.env.PORT ?? 3000);
const PRODUCTION = process.argv.includes("--prod");
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const DIST = join(ROOT, "dist");
const HEARTBEAT_MS = 10_000;

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
};

/** Wi-Fi/Ethernet addresses first; Docker and VM bridges last. */
function lanAddresses(): string[] {
  const virtual = /^(docker|br-|veth|virbr|vmnet|vboxnet|lo)/;
  return Object.entries(networkInterfaces())
    .flatMap(([name, infos]) =>
      (infos ?? [])
        .filter((info) => info.family === "IPv4" && !info.internal)
        .map((info) => ({ address: info.address, virtual: virtual.test(name) })),
    )
    .sort((a, b) => Number(a.virtual) - Number(b.virtual))
    .map((entry) => entry.address);
}

const addresses = lanAddresses();
const joinUrl = `http://${addresses[0] ?? "localhost"}:${PORT}`;

const dictionary = loadDictionary();
console.log(`Sanakirjassa ${dictionary.size} sanaa.`);

interface Client {
  playerId: string | null;
  alive: boolean;
}
const clients = new Map<WebSocket, Client>();

function send(socket: WebSocket, message: ServerMessage): void {
  if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message));
}

function buildId(): string {
  if (!PRODUCTION) return "dev";
  try {
    return String(statSync(join(DIST, "index.html")).mtimeMs);
  } catch {
    return "none";
  }
}

function sendState(socket: WebSocket, client: Client): void {
  send(socket, { type: "state", state: game.stateFor(client.playerId, joinUrl), serverNow: Date.now(), buildId: buildId() });
}

function broadcast(): void {
  for (const [socket, client] of clients) sendState(socket, client);
}

const game = new Game(dictionary, broadcast);

function handleMessage(socket: WebSocket, client: Client, message: ClientMessage): void {
  switch (message.type) {
    case "join":
      if (typeof message.playerId !== "string" || !message.playerId || message.playerId.length > 64) return;
      client.playerId = message.playerId;
      game.join(message.playerId, message.name, message.emoji);
      sendState(socket, client);
      return;
    case "watch":
      sendState(socket, client);
      return;
    case "ready":
      if (client.playerId) game.setReady(client.playerId, message.ready);
      return;
    case "skip-reveal":
      game.skipReveal();
      return;
    case "kick":
      if (client.playerId !== null && !game.controls(client.playerId)) return;
      for (const [playerSocket, playerClient] of clients) {
        if (playerClient.playerId !== message.playerId) continue;
        playerClient.playerId = null;
        send(playerSocket, { type: "kicked" });
      }
      game.kick(message.playerId);
      return;
    case "host":
      if (client.playerId) game.nominate(client.playerId, message.playerId);
      return;
    case "start":
      if (game.controls(client.playerId)) game.requestStart();
      return;
    case "settings":
      game.changeSettings(message.settings, client.playerId ?? "");
      return;
    case "reset-scores":
      if (client.playerId === null || game.controls(client.playerId)) game.resetScores();
      return;
    case "submit":
      if (!client.playerId) return;
      send(socket, { type: "submitted", result: game.submit(client.playerId, message.path) });
      return;
  }
}

function playerStillConnected(playerId: string): boolean {
  for (const client of clients.values()) {
    if (client.playerId === playerId) return true;
  }
  return false;
}

const wss = new WebSocketServer({ noServer: true });

wss.on("connection", (socket) => {
  const client: Client = { playerId: null, alive: true };
  clients.set(socket, client);
  socket.on("pong", () => (client.alive = true));
  socket.on("message", (data) => {
    let message: ClientMessage;
    try {
      message = JSON.parse(String(data));
    } catch {
      return;
    }
    if (message && typeof message === "object") handleMessage(socket, client, message);
  });
  socket.on("close", () => {
    clients.delete(socket);
    if (client.playerId && !playerStillConnected(client.playerId)) game.setConnected(client.playerId, false);
  });
});

setInterval(() => {
  for (const [socket, client] of clients) {
    if (!client.alive) {
      socket.terminate();
      continue;
    }
    client.alive = false;
    socket.ping();
  }
}, HEARTBEAT_MS);

async function serveStatic(req: IncomingMessage, res: ServerResponse): Promise<void> {
  let pathname = "/";
  try {
    pathname = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
  } catch {}
  let file = normalize(join(DIST, pathname));
  if (!file.startsWith(DIST + sep)) file = join(DIST, "index.html");
  try {
    if (!(await stat(file)).isFile()) throw new Error("not a file");
  } catch {
    file = join(DIST, "index.html");
  }
  try {
    const body = await readFile(file);
    const cache = file.includes(`${sep}assets${sep}`) ? "public, max-age=31536000, immutable" : "no-cache";
    res.writeHead(200, { "Content-Type": CONTENT_TYPES[extname(file)] ?? "application/octet-stream", "Cache-Control": cache });
    res.end(body);
  } catch {
    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Client is not built. Run: npm run party");
  }
}

const httpServer = createServer();

httpServer.on("upgrade", (req, socket, head) => {
  if (new URL(req.url ?? "/", "http://x").pathname !== "/ws") return;
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
});

if (PRODUCTION) {
  httpServer.on("request", (req, res) => void serveStatic(req, res));
} else {
  const { createServer: createViteServer } = await import("vite");
  const vite = await createViteServer({
    configFile: join(ROOT, "vite.config.ts"),
    server: { middlewareMode: true, hmr: { server: httpServer } },
    appType: "spa",
  });
  httpServer.on("request", (req, res) => vite.middlewares(req, res));
}

/** Opens the big screen in the default browser. A missing browser must not stop the server. */
function openHostWindow(url: string): void {
  const child =
    process.platform === "win32"
      ? spawn("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore", windowsHide: true })
      : spawn(process.platform === "darwin" ? "open" : "xdg-open", [url], { detached: true, stdio: "ignore" });
  child.on("error", () => console.log(`Selainta ei saatu auki. Avaa itse: ${url}`));
  child.unref();
}

httpServer.listen(PORT, "0.0.0.0", async () => {
  console.log(await QRCode.toString(joinUrl, { type: "terminal", small: true }));
  console.log(`Puhelimet: avaa ${joinUrl} (samassa Wi-Fi-verkossa)`);
  console.log(`Isolle näytölle: ${joinUrl}/host`);
  if (addresses.length > 1) console.log(`Muut osoitteet: ${addresses.slice(1).join(", ")}`);
  if (!PRODUCTION) console.log("Kehitystila: muutokset päivittyvät automaattisesti.");
  else openHostWindow(`http://127.0.0.1:${PORT}/host`);
});
