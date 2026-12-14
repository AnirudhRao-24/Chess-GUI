import crypto from "node:crypto";
import http from "node:http";
import path from "node:path";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import next from "next";
import { WebSocketServer } from "ws";
import { Chess } from "chess.js";

if (fs.existsSync(path.join(process.cwd(), ".env.local"))) {
  try {
    process.loadEnvFile(path.join(process.cwd(), ".env.local"));
  } catch {
    // fallback to Next.js env loader
  }
}

const dev = !process.argv.includes("--prod") && process.env.NODE_ENV !== "production";
const explicitHost = (process.env.HOSTNAME || "").trim();
const hostname = explicitHost || "localhost";
const port = Number(process.env.PORT || 3000);

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

function getServerAuthSecret() {
  const configured = (process.env.AUTH_SECRET || "").trim();
  if (configured.length >= 16) return configured;
  if (!globalThis.__chessAuthSecret) {
    globalThis.__chessAuthSecret = dev
      ? "chess-clone-dev-only-session-key"
      : crypto.randomBytes(32).toString("hex");
  }
  return globalThis.__chessAuthSecret;
}

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader || typeof cookieHeader !== "string") return out;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function verifyWsSessionUser(req) {
  try {
    const cookies = parseCookies(req.headers?.cookie);
    const token = cookies.chess_session;
    if (!token || token.length > 1024) return null;
    const parts = token.split(".");
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expectedSig = crypto
      .createHmac("sha256", getServerAuthSecret())
      .update(encoded)
      .digest("base64url");
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!Number.isInteger(parsed?.userId) || parsed.userId <= 0 || !parsed?.exp || parsed.exp < Date.now()) {
      return null;
    }
    const db = getSqliteDb();
    const row = db
      .prepare("SELECT id, display_name, rapid_rating, blitz_rating, bullet_rating FROM users WHERE id = ?")
      .get(parsed.userId);
    return row || null;
  } catch {
    return null;
  }
}

function isWsSameOrigin(req) {
  const origin = (req.headers?.origin || "").trim();
  if (!origin) return true;
  let originHost;
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return false;
  }
  const hostHeader = (req.headers["x-forwarded-host"] || req.headers.host || "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  if (!hostHeader) return false;
  return originHost === hostHeader;
}

function sanitizeWsText(val, maxLen) {
  if (typeof val !== "string") return "";
  return val.replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, maxLen);
}

const TIME_CONTROLS = {
  "1+0": { baseMs: 60_000, incMs: 0 },
  "1+1": { baseMs: 60_000, incMs: 1_000 },
  "2+1": { baseMs: 120_000, incMs: 1_000 },
  "3+0": { baseMs: 180_000, incMs: 0 },
  "3+2": { baseMs: 180_000, incMs: 2_000 },
  "5+0": { baseMs: 300_000, incMs: 0 },
  "10+0": { baseMs: 600_000, incMs: 0 },
  "10+5": { baseMs: 600_000, incMs: 5_000 },
  "15+10": { baseMs: 900_000, incMs: 10_000 },
  "30+0": { baseMs: 1_800_000, incMs: 0 },
  "45+45": { baseMs: 2_700_000, incMs: 45_000 },
  "1d": { baseMs: 86_400_000, incMs: 0 },
  "2d": { baseMs: 172_800_000, incMs: 0 },
  "3d": { baseMs: 259_200_000, incMs: 0 },
  "7d": { baseMs: 604_800_000, incMs: 0 },
  "14d": { baseMs: 1_209_600_000, incMs: 0 },
};

function generateChess960Fen() {
  const rank = new Array(8).fill("");
  const even = [0, 2, 4, 6];
  const odd = [1, 3, 5, 7];
  rank[even[Math.floor(Math.random() * even.length)]] = "B";
  rank[odd[Math.floor(Math.random() * odd.length)]] = "B";
  const emptyAfterB = rank.map((v, i) => (v === "" ? i : -1)).filter((i) => i >= 0);
  rank[emptyAfterB[Math.floor(Math.random() * emptyAfterB.length)]] = "Q";
  const emptyAfterQ = rank.map((v, i) => (v === "" ? i : -1)).filter((i) => i >= 0);
  rank[emptyAfterQ[Math.floor(Math.random() * emptyAfterQ.length)]] = "N";
  const emptyForN2 = rank.map((v, i) => (v === "" ? i : -1)).filter((i) => i >= 0);
  rank[emptyForN2[Math.floor(Math.random() * emptyForN2.length)]] = "N";
  const rem = rank.map((v, i) => (v === "" ? i : -1)).filter((i) => i >= 0);
  rank[rem[0]] = "R";
  rank[rem[1]] = "K";
  rank[rem[2]] = "R";
  const wRow = rank.join("");
  return `${wRow.toLowerCase()}/pppppppp/8/8/8/8/PPPPPPPP/${wRow} w - - 0 1`;
}

let _sqliteDb = null;

function getSqliteDb() {
  if (_sqliteDb) return _sqliteDb;
  const dataDir = path.join(process.cwd(), "data");
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  const db = new DatabaseSync(path.join(dataDir, "chess.db"));
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA synchronous = NORMAL;");
  db.exec("PRAGMA busy_timeout = 5000;");
  _sqliteDb = db;
  return _sqliteDb;
}

function ratingColumnForTc(tc) {
  if (tc.startsWith("1+") || tc.startsWith("2+")) return "bullet_rating";
  if (tc.startsWith("3+") || tc.startsWith("5+")) return "blitz_rating";
  return "rapid_rating";
}

function computeEloDelta(playerRating, oppRating, score, k = 24) {
  const expected = 1 / (1 + Math.pow(10, (oppRating - playerRating) / 400));
  return Math.round(k * (score - expected));
}

function generateRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

const rooms = new Map();
const quickQueues = new Map(); // tc -> Array<{ ws, player }>
const socketMeta = new WeakMap(); // ws -> { roomCode, color }
const socketAuth = new WeakMap(); // ws -> { id, display_name, rapid_rating, blitz_rating, bullet_rating } | null
const socketRate = new WeakMap(); // ws -> { count, resetAt }

function ratingForVerifiedUser(user, tc) {
  if (!user) return 300;
  const col = ratingColumnForTc(tc);
  return Number(user[col]) || 300;
}

function sanitizePlayer(p) {
  if (!p) return null;
  return {
    userId: p.userId ?? null,
    name: p.name,
    rating: p.rating,
    remainingMs: Math.max(0, Math.round(p.remainingMs)),
    connected: p.ws?.readyState === 1,
  };
}

function liveClocks(room) {
  let whiteMs = room.white?.remainingMs ?? room.baseMs;
  let blackMs = room.black?.remainingMs ?? room.baseMs;

  if (room.status === "active" && room.clockStarted && room.lastMoveAt) {
    const elapsed = Date.now() - room.lastMoveAt;
    if (room.chess.turn() === "w") {
      whiteMs = Math.max(0, whiteMs - elapsed);
    } else {
      blackMs = Math.max(0, blackMs - elapsed);
    }
  }
  return { whiteMs, blackMs };
}

function buildRoomPayload(room) {
  const { whiteMs, blackMs } = liveClocks(room);
  const history = room.chess.history({ verbose: true });
  const lastMove = history.length > 0 ? history[history.length - 1] : null;

  return {
    type: "room_state",
    code: room.code,
    timeControl: room.timeControl,
    status: room.status,
    fen: room.chess.fen(),
    pgn: room.chess.pgn(),
    turn: room.chess.turn(),
    inCheck: room.chess.inCheck(),
    lastMove: lastMove ? { from: lastMove.from, to: lastMove.to } : null,
    moves: history.map((m) => m.san),
    white: room.white
      ? { ...sanitizePlayer(room.white), remainingMs: Math.round(whiteMs) }
      : null,
    black: room.black
      ? { ...sanitizePlayer(room.black), remainingMs: Math.round(blackMs) }
      : null,
    drawOfferFrom: room.drawOfferFrom,
    rematchVotes: Array.from(room.rematchVotes),
    result: room.result,
    termination: room.termination,
    savedGameId: room.savedGameId ?? null,
    clockStarted: room.clockStarted,
    chat: room.chat.slice(-40),
  };
}

function sendJson(ws, payload) {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoom(room) {
  const payload = buildRoomPayload(room);
  if (room.white?.ws) sendJson(room.white.ws, payload);
  if (room.black?.ws) sendJson(room.black.ws, payload);
  for (const s of room.spectators) {
    sendJson(s, payload);
  }
}

function persistOnlineGame(room) {
  if (room.saved || !room.result) return;
  room.saved = true;

  try {
    const db = getSqliteDb();
    const wId = room.white?.userId ?? null;
    const bId = room.black?.userId ?? null;
    const wName = room.white?.name || "White";
    const bName = room.black?.name || "Black";
    const wRating = room.white?.rating || 1200;
    const bRating = room.black?.rating || 1200;

    const insertRes = db.prepare(
      `INSERT INTO games (
        white_user_id, black_user_id, white_name, black_name,
        white_rating, black_rating, mode, time_control, result, termination,
        pgn, final_fen, moves_count
      ) VALUES (?, ?, ?, ?, ?, ?, 'online', ?, ?, ?, ?, ?, ?)`
    ).run(
      wId,
      bId,
      wName,
      bName,
      wRating,
      bRating,
      room.timeControl,
      room.result,
      room.termination || "normal",
      room.chess.pgn() || "*",
      room.chess.fen(),
      room.chess.history().length
    );
    room.savedGameId = Number(insertRes.lastInsertRowid);

    const ratingCol = ratingColumnForTc(room.timeControl);
    const wScore = room.result === "1-0" ? 1 : room.result === "1/2-1/2" ? 0.5 : 0;
    const bScore = 1 - wScore;

    if (wId) {
      const delta = computeEloDelta(wRating, bRating, wScore);
      const newW = Math.max(100, wRating + delta);
      db.prepare(
        `UPDATE users SET ${ratingCol} = ?, games_played = games_played + 1,
         wins = wins + ?, losses = losses + ?, draws = draws + ? WHERE id = ?`
      ).run(newW, wScore === 1 ? 1 : 0, wScore === 0 ? 1 : 0, wScore === 0.5 ? 1 : 0, wId);
      db.prepare(`UPDATE games SET white_rating_after = ? WHERE id = ?`).run(
        newW,
        room.savedGameId
      );
    }

    if (bId && bId !== wId) {
      const delta = computeEloDelta(bRating, wRating, bScore);
      const newB = Math.max(100, bRating + delta);
      db.prepare(
        `UPDATE users SET ${ratingCol} = ?, games_played = games_played + 1,
         wins = wins + ?, losses = losses + ?, draws = draws + ? WHERE id = ?`
      ).run(newB, bScore === 1 ? 1 : 0, bScore === 0 ? 1 : 0, bScore === 0.5 ? 1 : 0, bId);
      db.prepare(`UPDATE games SET black_rating_after = ? WHERE id = ?`).run(
        newB,
        room.savedGameId
      );
    }
  } catch (err) {
    console.error("Failed to persist online game:", err);
  }
}

function finishRoom(room, result, termination) {
  if (room.status === "finished") return;
  const { whiteMs, blackMs } = liveClocks(room);
  if (room.white) room.white.remainingMs = whiteMs;
  if (room.black) room.black.remainingMs = blackMs;
  room.status = "finished";
  room.finishedAt = Date.now();
  room.result = result;
  room.termination = termination;
  room.drawOfferFrom = null;
  persistOnlineGame(room);
  broadcastRoom(room);
}

function createRoom({ timeControl, creator, preferredColor, variant }) {
  const tc = TIME_CONTROLS[timeControl] ? timeControl : "10+0";
  const { baseMs, incMs } = TIME_CONTROLS[tc];
  let code = generateRoomCode();
  while (rooms.has(code)) {
    code = generateRoomCode();
  }

  let assignWhite = true;
  if (preferredColor === "b") assignWhite = false;
  else if (preferredColor === "random") assignWhite = Math.random() < 0.5;

  const playerObj = {
    ws: creator.ws,
    userId: creator.userId ?? null,
    name: creator.name || "Guest",
    rating: creator.rating || 1200,
    remainingMs: baseMs,
  };

  const chess =
    variant === "chess960" ? new Chess(generateChess960Fen()) : new Chess();

  const room = {
    code,
    chess,
    variant: variant === "chess960" ? "chess960" : "standard",
    timeControl: tc,
    baseMs,
    incMs,
    white: assignWhite ? playerObj : null,
    black: assignWhite ? null : playerObj,
    spectators: new Set(),
    status: "waiting",
    clockStarted: false,
    lastMoveAt: null,
    drawOfferFrom: null,
    rematchVotes: new Set(),
    result: null,
    termination: null,
    saved: false,
    chat: [
      {
        id: `sys-${Date.now()}`,
        sender: "System",
        text: `Room ${code} created (${tc}${variant === "chess960" ? " Chess960" : ""}). Waiting for opponent...`,
        ts: Date.now(),
      },
    ],
  };

  rooms.set(code, room);
  const myColor = assignWhite ? "w" : "b";
  socketMeta.set(creator.ws, { roomCode: code, color: myColor });
  sendJson(creator.ws, { type: "joined", code, color: myColor });
  broadcastRoom(room);
  return room;
}

function getGamesTodayCount() {
  try {
    const db = getSqliteDb();
    const row = db
      .prepare(`SELECT COUNT(*) AS cnt FROM games WHERE date(created_at) = date('now')`)
      .get();
    return Number(row?.cnt || 0);
  } catch {
    return 0;
  }
}

function buildLobbyPayload(wss) {
  const activeRooms = [];
  for (const room of rooms.values()) {
    if (room.status === "finished") continue;
    activeRooms.push({
      code: room.code,
      status: room.status,
      timeControl: room.timeControl,
      variant: room.variant || "standard",
      whiteName: room.white?.name || "Open Seat",
      whiteRating: room.white?.rating || null,
      blackName: room.black?.name || "Open Seat",
      blackRating: room.black?.rating || null,
      movesCount: room.chess.history().length,
      fen: room.chess.fen(),
    });
  }
  let playingCount = 0;
  for (const client of wss.clients) {
    if (client.readyState === 1) playingCount++;
  }
  return {
    type: "lobby_state",
    playingCount,
    gamesToday: getGamesTodayCount(),
    activeRooms,
  };
}

function removeFromQueue(ws) {
  for (const [tc, arr] of quickQueues.entries()) {
    const filtered = arr.filter((entry) => entry.ws !== ws);
    if (filtered.length === 0) quickQueues.delete(tc);
    else quickQueues.set(tc, filtered);
  }
}

app.prepare().then(() => {
  const server = http.createServer((req, res) => {
    handle(req, res);
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });

  server.on("upgrade", (req, socket, head) => {
    if (req.url && req.url.startsWith("/ws")) {
      if (!isWsSameOrigin(req)) {
        socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
        socket.destroy();
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit("connection", ws, req);
      });
    }
    // Let Next.js handle /_next/webpack-hmr upgrades automatically
  });

  // Check active room clocks once per second
  setInterval(() => {
    for (const room of rooms.values()) {
      if (room.status !== "active" || !room.clockStarted) continue;
      const { whiteMs, blackMs } = liveClocks(room);
      if (whiteMs <= 0) {
        finishRoom(room, "0-1", "timeout");
      } else if (blackMs <= 0) {
        finishRoom(room, "1-0", "timeout");
      }
    }
  }, 500);

  setInterval(() => {
    const cutoff = Date.now() - 30 * 60 * 1000;
    for (const [code, room] of rooms.entries()) {
      if (room.status !== "finished" || !room.finishedAt || room.finishedAt > cutoff) continue;
      const wOpen = room.white?.ws?.readyState === 1;
      const bOpen = room.black?.ws?.readyState === 1;
      let specOpen = false;
      for (const s of room.spectators) {
        if (s.readyState === 1) {
          specOpen = true;
          break;
        }
      }
      if (!wOpen && !bOpen && !specOpen) {
        rooms.delete(code);
      }
    }
  }, 60_000);

  wss.on("connection", (ws, req) => {
    const authUser = verifyWsSessionUser(req);
    socketAuth.set(ws, authUser);
    socketRate.set(ws, { count: 0, resetAt: Date.now() + 10_000 });
    sendJson(ws, buildLobbyPayload(wss));

    ws.on("message", (raw) => {
      const rl = socketRate.get(ws) || { count: 0, resetAt: Date.now() + 10_000 };
      const nowMs = Date.now();
      if (rl.resetAt <= nowMs) {
        rl.count = 0;
        rl.resetAt = nowMs + 10_000;
      }
      rl.count += 1;
      socketRate.set(ws, rl);
      if (rl.count > 60) {
        sendJson(ws, { type: "error", message: "Rate limit exceeded." });
        return;
      }

      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (!msg || typeof msg !== "object") return;

      const verifiedUser = socketAuth.get(ws) ?? null;

      if (msg.type === "get_lobby") {
        sendJson(ws, buildLobbyPayload(wss));
        return;
      }

      if (msg.type === "create_room") {
        if (rooms.size >= 500) {
          sendJson(ws, { type: "error", message: "Server room limit reached. Try again later." });
          return;
        }
        removeFromQueue(ws);
        const tc = TIME_CONTROLS[msg.timeControl] ? msg.timeControl : "10+0";
        createRoom({
          timeControl: tc,
          preferredColor: msg.color || "random",
          variant: msg.variant || "standard",
          creator: {
            ws,
            userId: verifiedUser ? verifiedUser.id : null,
            name: verifiedUser
              ? verifiedUser.display_name
              : sanitizeWsText(msg.name, 30) || "Player",
            rating: ratingForVerifiedUser(verifiedUser, tc),
          },
        });
        for (const c of wss.clients) sendJson(c, buildLobbyPayload(wss));
        return;
      }

      if (msg.type === "join_room") {
        removeFromQueue(ws);
        const code = String(msg.code || "").trim().toUpperCase().slice(0, 10);
        const room = rooms.get(code);
        if (!room) {
          sendJson(ws, { type: "error", message: `Room "${code}" not found.` });
          return;
        }
        if (room.status === "finished") {
          sendJson(ws, { type: "error", message: "This game has already finished." });
          return;
        }

        const joiner = {
          ws,
          userId: verifiedUser ? verifiedUser.id : null,
          name: verifiedUser
            ? verifiedUser.display_name
            : sanitizeWsText(msg.name, 30) || "Challenger",
          rating: ratingForVerifiedUser(verifiedUser, room.timeControl),
          remainingMs: room.baseMs,
        };

        let assignedColor = "spectator";
        if (!room.white) {
          room.white = joiner;
          assignedColor = "w";
        } else if (!room.black) {
          room.black = joiner;
          assignedColor = "b";
        } else {
          room.spectators.add(ws);
        }

        socketMeta.set(ws, { roomCode: code, color: assignedColor });
        if (room.white && room.black && room.status === "waiting") {
          room.status = "active";
          room.chat.push({
            id: `sys-${Date.now()}`,
            sender: "System",
            text: `${room.white.name} vs ${room.black.name} — Game started!`,
            ts: Date.now(),
          });
        }

        sendJson(ws, { type: "joined", code, color: assignedColor });
        broadcastRoom(room);
        return;
      }

      if (msg.type === "quick_match") {
        removeFromQueue(ws);
        const tc = TIME_CONTROLS[msg.timeControl] ? msg.timeControl : "10+0";
        const variant = msg.variant === "chess960" ? "chess960" : "standard";
        const queueKey = `${tc}|${variant}`;
        const queue = quickQueues.get(queueKey) || [];
        const opponentIdx = queue.findIndex((q) => q.ws.readyState === 1 && q.ws !== ws);

        if (opponentIdx !== -1) {
          if (rooms.size >= 500) {
            sendJson(ws, { type: "error", message: "Server room limit reached. Try again later." });
            return;
          }
          const opp = queue.splice(opponentIdx, 1)[0];
          if (queue.length === 0) quickQueues.delete(queueKey);

          const room = createRoom({
            timeControl: tc,
            preferredColor: "random",
            variant,
            creator: {
              ws: opp.ws,
              userId: opp.userId,
              name: opp.name,
              rating: opp.rating,
            },
          });

          const joiner = {
            ws,
            userId: verifiedUser ? verifiedUser.id : null,
            name: verifiedUser
              ? verifiedUser.display_name
              : sanitizeWsText(msg.name, 30) || "Player",
            rating: ratingForVerifiedUser(verifiedUser, tc),
            remainingMs: room.baseMs,
          };

          const myColor = !room.white ? "w" : "b";
          if (myColor === "w") room.white = joiner;
          else room.black = joiner;

          room.status = "active";
          room.chat.push({
            id: `sys-${Date.now()}`,
            sender: "System",
            text: `Quick Match paired! ${room.white.name} vs ${room.black.name}`,
            ts: Date.now(),
          });

          socketMeta.set(ws, { roomCode: room.code, color: myColor });
          sendJson(ws, { type: "joined", code: room.code, color: myColor });
          broadcastRoom(room);
          for (const c of wss.clients) sendJson(c, buildLobbyPayload(wss));
        } else {
          queue.push({
            ws,
            userId: verifiedUser ? verifiedUser.id : null,
            name: verifiedUser
              ? verifiedUser.display_name
              : sanitizeWsText(msg.name, 30) || "Player",
            rating: ratingForVerifiedUser(verifiedUser, tc),
          });
          quickQueues.set(queueKey, queue);
          sendJson(ws, { type: "searching", timeControl: tc });
        }
        return;
      }

      if (msg.type === "cancel_match") {
        removeFromQueue(ws);
        sendJson(ws, { type: "search_cancelled" });
        return;
      }

      const meta = socketMeta.get(ws);
      if (!meta) return;
      const room = rooms.get(meta.roomCode);
      if (!room) return;

      if (msg.type === "move") {
        if (room.status !== "active") return;
        const turn = room.chess.turn();
        if (meta.color !== turn) return;

        // Deduct elapsed time for current mover
        const now = Date.now();
        if (room.clockStarted && room.lastMoveAt) {
          const elapsed = now - room.lastMoveAt;
          const mover = turn === "w" ? room.white : room.black;
          if (mover) {
            mover.remainingMs = Math.max(0, mover.remainingMs - elapsed);
            if (mover.remainingMs <= 0) {
              finishRoom(room, turn === "w" ? "0-1" : "1-0", "timeout");
              return;
            }
          }
        }

        let moveObj;
        try {
          moveObj = room.chess.move({
            from: msg.from,
            to: msg.to,
            promotion: msg.promotion || "q",
          });
        } catch {
          sendJson(ws, { type: "error", message: "Illegal move." });
          return;
        }
        if (!moveObj) return;

        // Add increment after valid move
        const mover = turn === "w" ? room.white : room.black;
        if (mover && room.clockStarted) {
          mover.remainingMs += room.incMs;
        }
        room.clockStarted = true;
        room.lastMoveAt = now;
        room.drawOfferFrom = null;

        if (room.chess.isCheckmate()) {
          finishRoom(room, turn === "w" ? "1-0" : "0-1", "checkmate");
          return;
        }
        if (room.chess.isStalemate()) {
          finishRoom(room, "1/2-1/2", "stalemate");
          return;
        }
        if (room.chess.isDraw()) {
          finishRoom(room, "1/2-1/2", "draw");
          return;
        }

        broadcastRoom(room);
        return;
      }

      if (msg.type === "resign") {
        if (room.status !== "active" || (meta.color !== "w" && meta.color !== "b")) return;
        finishRoom(room, meta.color === "w" ? "0-1" : "1-0", "resignation");
        return;
      }

      if (msg.type === "offer_draw") {
        if (room.status !== "active" || (meta.color !== "w" && meta.color !== "b")) return;
        room.drawOfferFrom = meta.color;
        broadcastRoom(room);
        return;
      }

      if (msg.type === "accept_draw") {
        if (
          room.status !== "active" ||
          !room.drawOfferFrom ||
          room.drawOfferFrom === meta.color ||
          (meta.color !== "w" && meta.color !== "b")
        ) {
          return;
        }
        finishRoom(room, "1/2-1/2", "agreement");
        return;
      }

      if (msg.type === "decline_draw") {
        if (room.drawOfferFrom && room.drawOfferFrom !== meta.color) {
          room.drawOfferFrom = null;
          broadcastRoom(room);
        }
        return;
      }

      if (msg.type === "rematch") {
        if (room.status !== "finished" || (meta.color !== "w" && meta.color !== "b")) return;
        room.rematchVotes.add(meta.color);
        if (room.rematchVotes.has("w") && room.rematchVotes.has("b")) {
          // Swap colors and restart
          const oldW = room.white;
          const oldB = room.black;
          room.white = oldB ? { ...oldB, remainingMs: room.baseMs } : null;
          room.black = oldW ? { ...oldW, remainingMs: room.baseMs } : null;
          if (room.white?.ws) {
            socketMeta.set(room.white.ws, { roomCode: room.code, color: "w" });
            sendJson(room.white.ws, { type: "joined", code: room.code, color: "w" });
          }
          if (room.black?.ws) {
            socketMeta.set(room.black.ws, { roomCode: room.code, color: "b" });
            sendJson(room.black.ws, { type: "joined", code: room.code, color: "b" });
          }
          room.chess = new Chess();
          room.status = "active";
          room.clockStarted = false;
          room.lastMoveAt = null;
          room.drawOfferFrom = null;
          room.rematchVotes.clear();
          room.result = null;
          room.termination = null;
          room.saved = false;
          room.savedGameId = null;
          room.chat.push({
            id: `sys-${Date.now()}`,
            sender: "System",
            text: "Rematch started with swapped colors!",
            ts: Date.now(),
          });
        }
        broadcastRoom(room);
        return;
      }

      if (msg.type === "chat") {
        const text = sanitizeWsText(msg.text, 200);
        if (!text) return;
        const sender =
          meta.color === "w"
            ? room.white?.name || "White"
            : meta.color === "b"
              ? room.black?.name || "Black"
              : "Spectator";
        room.chat.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          sender,
          text,
          ts: Date.now(),
        });
        broadcastRoom(room);
      }
    });

    ws.on("close", () => {
      removeFromQueue(ws);
      const meta = socketMeta.get(ws);
      if (!meta) return;
      const room = rooms.get(meta.roomCode);
      if (!room) return;
      room.spectators.delete(ws);
      broadcastRoom(room);
    });
  });

  const onListening = () => {
    console.log(
      `> ChessClone ready on http://${explicitHost && explicitHost !== "0.0.0.0" ? explicitHost : "localhost"}:${port} (${dev ? "dev" : "prod"})`
    );
  };

  if (explicitHost) {
    server.listen(port, explicitHost, onListening);
  } else {
    // Bind dual-stack (IPv4 + IPv6) so both 127.0.0.1 and ::1 localhost work in Edge/Chrome
    server.listen(port, onListening);
  }
});
