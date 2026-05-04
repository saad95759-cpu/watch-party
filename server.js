import express from "express";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { fileURLToPath } from "node:url";
import path from "node:path";
import crypto from "node:crypto";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const rawPort = process.env.PORT;
if (!rawPort) throw new Error("PORT environment variable is required");
const PORT = Number(rawPort);
if (!Number.isInteger(PORT) || PORT <= 0) throw new Error(`Invalid PORT: ${rawPort}`);

let BASE_PATH = process.env.BASE_PATH || "/";
if (!BASE_PATH.endsWith("/")) BASE_PATH += "/";

const ADMIN_USERNAME = "Admin1963";
const ADMIN_PASSWORD_VAL = process.env.ADMIN_PASSWORD || "";
let activeSuperAdminSocketId = null;

const app = express();
app.disable("x-powered-by");
app.use(express.json());

const httpServer = createServer(app);
const io = new Server(httpServer, {
  path: `${BASE_PATH}socket.io`,
  cors: { origin: true, credentials: true },
});

const publicDir = path.join(__dirname, "public");
app.use(BASE_PATH, express.static(publicDir, { index: false }));

function sendIndex(_req, res) {
  res.sendFile(path.join(publicDir, "index.html"));
}
app.get(BASE_PATH, sendIndex);
app.get(`${BASE_PATH}r/:roomId`, sendIndex);
app.get(`${BASE_PATH}healthz`, (_req, res) => res.json({ status: "ok" }));

app.post(`${BASE_PATH}api/rooms`, (req, res) => {
  const id = crypto.randomBytes(4).toString("hex");
  const password =
    typeof req.body?.password === "string" && req.body.password.trim()
      ? req.body.password.trim()
      : null;
  const token = crypto.randomBytes(8).toString("hex");
  const room = getOrCreateRoom(id);
  room.password = password;
  room.creatorToken = token;
  res.status(201).json({ id, token });
});

const ROOM_IDLE_TTL_MS = Number(process.env.ROOM_IDLE_TTL_MS) || 5 * 60 * 1000;
const ROOM_SWEEP_INTERVAL_MS =
  Number(process.env.ROOM_SWEEP_INTERVAL_MS) || 60 * 1000;

const rooms = new Map();
const adminTokens = new Set();

function getOrCreateRoom(id) {
  let room = rooms.get(id);
  if (!room) {
    room = {
      source: null,
      sourceType: null,
      currentTime: 0,
      isPlaying: false,
      lastUpdated: Date.now(),
      hostSocketId: null,
      hostStreamKind: null,
      participants: new Map(),
      voipParticipants: new Set(),
      emptySince: Date.now(),
      password: null,
      creatorToken: null,
      roomHostId: null,
      hostKey: null,
      admins: new Set(),
      muted: new Set(),
      banned: new Map(),
      bannedClientIds: new Set(),
      votes: [],
    };
    rooms.set(id, room);
  }
  return room;
}

function sweepIdleRooms() {
  const now = Date.now();
  for (const [id, room] of rooms) {
    for (const [socketId] of room.participants) {
      const sock = io.sockets.sockets.get(socketId);
      if (!sock || !sock.connected) {
        room.participants.delete(socketId);
        room.voipParticipants.delete(socketId);
        room.admins.delete(socketId);
        room.muted.delete(socketId);
        if (room.hostSocketId === socketId) {
          room.hostSocketId = null;
          room.hostStreamKind = null;
        }
        if (room.roomHostId === socketId) {
          room.roomHostId = null;
        }
      }
    }
    if (room.participants.size === 0) {
      if (!room.emptySince) room.emptySince = now;
      else if (now - room.emptySince >= ROOM_IDLE_TTL_MS) rooms.delete(id);
    }
  }
}

const sweepTimer = setInterval(sweepIdleRooms, ROOM_SWEEP_INTERVAL_MS);
sweepTimer.unref();

function projectedTime(room) {
  if (room.isPlaying && room.source) {
    return room.currentTime + (Date.now() - room.lastUpdated) / 1000;
  }
  return room.currentTime;
}

function getUserRole(socketId, room) {
  const sock = io.sockets.sockets.get(socketId);
  if (sock && sock.isSuperAdmin) return "superadmin";
  if (socketId === room.roomHostId) return "host";
  if (room.admins.has(socketId)) return "admin";
  if (room.muted.has(socketId)) return "muted";
  return "member";
}

function canControlPlayback(socket, room) {
  return (
    socket.isSuperAdmin ||
    socket.id === room.roomHostId ||
    room.admins.has(socket.id)
  );
}

function canModerate(socket, room) {
  return (
    socket.isSuperAdmin ||
    socket.id === room.roomHostId ||
    room.admins.has(socket.id)
  );
}

function canModerateTarget(socket, room, targetId) {
  if (!canModerate(socket, room)) return false;
  const targetSocket = io.sockets.sockets.get(targetId);
  if (targetSocket && targetSocket.isSuperAdmin) return false;
  const targetRole = getUserRole(targetId, room);
  if (targetRole === "superadmin") return false;
  if (targetRole === "host" && !socket.isSuperAdmin) return false;
  if (
    targetRole === "admin" &&
    !socket.isSuperAdmin &&
    socket.id !== room.roomHostId
  )
    return false;
  return true;
}

function buildParticipantList(room) {
  return [...room.participants.entries()].map(([id, name]) => ({
    id,
    name,
    role: getUserRole(id, room),
  }));
}

function serializeVotes(votes) {
  return votes.map((v) => ({
    id: v.id,
    url: v.url,
    suggestedBy: v.suggestedBy,
    suggestedByName: v.suggestedByName,
    voteCount: v.voters.size,
    voters: [...v.voters],
  }));
}

function broadcastRoomUpdate(roomId) {
  const room = rooms.get(roomId);
  if (!room) return;
  io.to(roomId).emit("room-update", {
    roomHostId: room.roomHostId,
    participants: buildParticipantList(room),
    votes: serializeVotes(room.votes),
  });
}

function parseYouTube(url) {
  try {
    const u = new URL(url);
    if (u.hostname === "youtu.be") return u.pathname.slice(1) || null;
    if (u.hostname.endsWith("youtube.com")) {
      if (u.pathname === "/watch") return u.searchParams.get("v");
      const m = u.pathname.match(
        /^\/(embed|shorts|live)\/([A-Za-z0-9_-]+)/,
      );
      if (m) return m[2];
    }
  } catch {
    /* ignore */
  }
  return null;
}

io.on("connection", (socket) => {
  socket.use(([, ...args], next) => {
    if (
      args.length > 0 &&
      (args[0] === null ||
        typeof args[0] !== "object" ||
        Array.isArray(args[0]))
    ) {
      return next(new Error("invalid payload"));
    }
    next();
  });

  socket.currentRoomId = null;
  socket.userName = "Guest";
  socket.isSuperAdmin = false;

  function requireMember() {
    const rid = socket.currentRoomId;
    if (!rid) return null;
    const room = rooms.get(rid);
    if (!room || !room.participants.has(socket.id)) {
      socket.currentRoomId = null;
      return null;
    }
    return { room, rid };
  }

  function forceLeaveSocket(targetSocket, roomId, room) {
    room.participants.delete(targetSocket.id);
    room.voipParticipants.delete(targetSocket.id);
    room.admins.delete(targetSocket.id);
    room.muted.delete(targetSocket.id);
    if (room.hostSocketId === targetSocket.id) {
      room.hostSocketId = null;
      room.hostStreamKind = null;
      targetSocket.to(roomId).emit("webrtc-host-stopped");
    }
    if (room.roomHostId === targetSocket.id) {
      room.roomHostId = null;
    }
    targetSocket.leave(roomId);
    targetSocket.currentRoomId = null;
  }

  function leaveCurrentRoom() {
    if (!socket.currentRoomId) return;
    const roomId = socket.currentRoomId;
    const room = rooms.get(roomId);
    if (room) {
      room.participants.delete(socket.id);
      room.admins.delete(socket.id);
      room.muted.delete(socket.id);
      if (room.voipParticipants.has(socket.id)) {
        room.voipParticipants.delete(socket.id);
        socket.to(roomId).emit("voip-peer-left", { id: socket.id });
      }
      socket.to(roomId).emit("user-left", { id: socket.id });
      if (room.hostSocketId === socket.id) {
        room.hostSocketId = null;
        room.hostStreamKind = null;
        socket.to(roomId).emit("webrtc-host-stopped");
      }
      if (room.roomHostId === socket.id) {
        room.roomHostId = null;
        io.to(roomId).emit("system-message", {
          text: "Host has left the room",
        });
      }
      socket.leave(roomId);
      if (room.participants.size === 0) room.emptySince = Date.now();
      else broadcastRoomUpdate(roomId);
    }
    socket.currentRoomId = null;
  }

  function evictPreviousSuperAdmin() {
    if (activeSuperAdminSocketId && activeSuperAdminSocketId !== socket.id) {
      const oldSocket = io.sockets.sockets.get(activeSuperAdminSocketId);
      if (oldSocket) {
        oldSocket.isSuperAdmin = false;
        oldSocket.emit("admin-session-revoked", { reason: "Super Admin logged in from another session" });
      }
    }
    activeSuperAdminSocketId = socket.id;
  }

  socket.on("admin-login", ({ username, password }) => {
    if (typeof username !== "string" || typeof password !== "string") {
      socket.emit("admin-login-result", { success: false });
      return;
    }
    if (
      username === ADMIN_USERNAME &&
      ADMIN_PASSWORD_VAL &&
      password === ADMIN_PASSWORD_VAL
    ) {
      evictPreviousSuperAdmin();
      socket.isSuperAdmin = true;
      const token = crypto.randomBytes(16).toString("hex");
      adminTokens.add(token);
      socket.emit("admin-login-result", { success: true, token });
    } else {
      socket.emit("admin-login-result", { success: false });
    }
  });

  socket.on("admin-token-login", ({ token }) => {
    if (typeof token === "string" && adminTokens.has(token)) {
      evictPreviousSuperAdmin();
      socket.isSuperAdmin = true;
      socket.emit("admin-login-result", { success: true, token });
    }
  });

  socket.on("admin-list-rooms", () => {
    if (!socket.isSuperAdmin) return;
    const roomList = [];
    for (const [id, room] of rooms) {
      roomList.push({
        id,
        participantCount: room.participants.size,
        hasPassword: !!room.password,
        hostName: room.roomHostId
          ? room.participants.get(room.roomHostId) || null
          : null,
      });
    }
    socket.emit("admin-rooms", { rooms: roomList });
  });

  socket.on("admin-delete-room", ({ roomId }) => {
    if (!socket.isSuperAdmin) return;
    if (typeof roomId !== "string") return;
    const room = rooms.get(roomId);
    if (!room) return;
    for (const [sid] of room.participants) {
      const s = io.sockets.sockets.get(sid);
      if (s) {
        s.emit("kicked", { reason: "Room deleted by admin" });
        s.leave(roomId);
        s.currentRoomId = null;
      }
    }
    rooms.delete(roomId);
    const updatedList = [];
    for (const [rid, r] of rooms) {
      updatedList.push({
        id: rid,
        participantCount: r.participants.size,
        hasPassword: !!r.password,
        hostName: r.roomHostId ? r.participants.get(r.roomHostId) || null : null,
      });
    }
    socket.emit("admin-rooms", { rooms: updatedList });
  });

  socket.on("join", ({ roomId, name, password, token, hostKey, clientId }) => {
    if (typeof roomId !== "string" || !roomId) return;
    leaveCurrentRoom();

    const room = getOrCreateRoom(roomId);
    socket.userName =
      typeof name === "string" && name.trim()
        ? name.trim().slice(0, 40)
        : "Guest";

    const cid = typeof clientId === "string" && clientId.trim() ? clientId.trim() : null;
    socket.clientId = cid;

    if (room.banned.has(socket.userName.toLowerCase()) ||
        (cid && room.bannedClientIds.has(cid))) {
      socket.emit("join-error", { reason: "banned" });
      return;
    }

    if (room.password && !socket.isSuperAdmin) {
      if (
        room.creatorToken &&
        typeof token === "string" &&
        token === room.creatorToken
      ) {
        room.creatorToken = null;
      } else if (typeof password !== "string" || password !== room.password) {
        socket.emit("join-error", { reason: "password-required" });
        return;
      }
    }

    socket.currentRoomId = roomId;
    socket.join(roomId);

    const isFirstJoiner =
      room.participants.size === 0 && !room.roomHostId;
    room.participants.set(socket.id, socket.userName);
    room.emptySince = null;

    let assignedHostKey = null;
    if (isFirstJoiner) {
      room.roomHostId = socket.id;
      room.hostKey = crypto.randomBytes(8).toString("hex");
      assignedHostKey = room.hostKey;
    } else if (
      !room.roomHostId &&
      room.hostKey &&
      typeof hostKey === "string" &&
      hostKey === room.hostKey
    ) {
      room.roomHostId = socket.id;
      assignedHostKey = room.hostKey;
      io.to(roomId).emit("system-message", {
        text: `${socket.userName} has reclaimed host`,
      });
    }

    const myRole = getUserRole(socket.id, room);

    socket.emit("state", {
      youId: socket.id,
      source: room.source,
      sourceType: room.sourceType,
      currentTime: projectedTime(room),
      isPlaying: room.isPlaying,
      hostSocketId: room.hostSocketId,
      hostStreamKind: room.hostStreamKind,
      roomHostId: room.roomHostId,
      participants: buildParticipantList(room),
      voipPeers: [...room.voipParticipants],
      votes: serializeVotes(room.votes),
      myRole,
      isSuperAdmin: socket.isSuperAdmin,
      hostKey: assignedHostKey || undefined,
    });

    socket.to(roomId).emit("user-joined", {
      id: socket.id,
      name: socket.userName,
      role: myRole,
    });
    broadcastRoomUpdate(roomId);
  });

  socket.on("leave-room", () => leaveCurrentRoom());

  socket.on("set-source", ({ source, sourceType }) => {
    const ctx = requireMember();
    if (!ctx) return;
    if (typeof source !== "string" || typeof sourceType !== "string") return;
    if (!["youtube", "mp4"].includes(sourceType)) return;
    if (!canControlPlayback(socket, ctx.room)) return;
    if (ctx.room.hostSocketId) return;
    ctx.room.source = source;
    ctx.room.sourceType = sourceType;
    ctx.room.currentTime = 0;
    ctx.room.isPlaying = false;
    ctx.room.lastUpdated = Date.now();
    io.to(ctx.rid).emit("source-changed", { source, sourceType });
  });

  socket.on("play", ({ time }) => {
    const ctx = requireMember();
    if (!ctx) return;
    if (!canControlPlayback(socket, ctx.room)) return;
    if (ctx.room.hostSocketId) return;
    ctx.room.currentTime = Number(time) || 0;
    ctx.room.isPlaying = true;
    ctx.room.lastUpdated = Date.now();
    socket.to(ctx.rid).emit("play", {
      time: ctx.room.currentTime,
      by: socket.id,
    });
  });

  socket.on("pause", ({ time }) => {
    const ctx = requireMember();
    if (!ctx) return;
    if (!canControlPlayback(socket, ctx.room)) return;
    if (ctx.room.hostSocketId) return;
    ctx.room.currentTime = Number(time) || 0;
    ctx.room.isPlaying = false;
    ctx.room.lastUpdated = Date.now();
    socket.to(ctx.rid).emit("pause", {
      time: ctx.room.currentTime,
      by: socket.id,
    });
  });

  socket.on("seek", ({ time }) => {
    const ctx = requireMember();
    if (!ctx) return;
    if (!canControlPlayback(socket, ctx.room)) return;
    if (ctx.room.hostSocketId) return;
    ctx.room.currentTime = Number(time) || 0;
    ctx.room.lastUpdated = Date.now();
    socket.to(ctx.rid).emit("seek", {
      time: ctx.room.currentTime,
      by: socket.id,
    });
  });

  socket.on("chat", (data) => {
    const ctx = requireMember();
    if (!ctx) return;
    if (ctx.room.muted.has(socket.id)) {
      socket.emit("chat-blocked", { reason: "You are muted" });
      return;
    }
    const type = data && data.type === "sticker" ? "sticker" : "text";
    if (type === "sticker") {
      if (typeof data.stickerUrl !== "string" || !data.stickerUrl) return;
      if (data.stickerUrl.length > 150000) return;
      const isBuiltin = /^\/watch-party\/stickers\/[a-z0-9-]+\.svg$/.test(
        data.stickerUrl,
      );
      const isDataUrl = /^data:image\/(png|jpeg|webp|gif);base64,/.test(
        data.stickerUrl,
      );
      if (!isBuiltin && !isDataUrl) return;
      io.to(ctx.rid).emit("chat", {
        id: crypto.randomBytes(6).toString("hex"),
        from: socket.id,
        name: socket.userName,
        type: "sticker",
        stickerUrl: data.stickerUrl,
        ts: Date.now(),
      });
    } else {
      if (typeof data.text !== "string") return;
      const trimmed = data.text.trim();
      if (!trimmed) return;
      io.to(ctx.rid).emit("chat", {
        id: crypto.randomBytes(6).toString("hex"),
        from: socket.id,
        name: socket.userName,
        type: "text",
        text: trimmed.slice(0, 1000),
        ts: Date.now(),
      });
    }
  });

  socket.on("mute-user", ({ targetId }) => {
    const ctx = requireMember();
    if (!ctx || typeof targetId !== "string") return;
    if (!ctx.room.participants.has(targetId)) return;
    if (!canModerateTarget(socket, ctx.room, targetId)) return;
    ctx.room.muted.add(targetId);
    ctx.room.admins.delete(targetId);
    const targetName = ctx.room.participants.get(targetId);
    io.to(ctx.rid).emit("system-message", {
      text: `${targetName} was muted`,
    });
    broadcastRoomUpdate(ctx.rid);
  });

  socket.on("unmute-user", ({ targetId }) => {
    const ctx = requireMember();
    if (!ctx || typeof targetId !== "string") return;
    if (!canModerate(socket, ctx.room)) return;
    ctx.room.muted.delete(targetId);
    const targetName = ctx.room.participants.get(targetId);
    if (targetName)
      io.to(ctx.rid).emit("system-message", {
        text: `${targetName} was unmuted`,
      });
    broadcastRoomUpdate(ctx.rid);
  });

  socket.on("kick-user", ({ targetId }) => {
    const ctx = requireMember();
    if (!ctx || typeof targetId !== "string") return;
    if (!ctx.room.participants.has(targetId)) return;
    if (!canModerateTarget(socket, ctx.room, targetId)) return;
    const targetName = ctx.room.participants.get(targetId);
    const targetSocket = io.sockets.sockets.get(targetId);
    if (targetSocket) {
      targetSocket.emit("kicked", {
        reason: "You were kicked from the room",
      });
      forceLeaveSocket(targetSocket, ctx.rid, ctx.room);
    } else {
      ctx.room.participants.delete(targetId);
      ctx.room.voipParticipants.delete(targetId);
      ctx.room.admins.delete(targetId);
      ctx.room.muted.delete(targetId);
    }
    io.to(ctx.rid).emit("system-message", {
      text: `${targetName} was kicked`,
    });
    io.to(ctx.rid).emit("user-left", { id: targetId });
    broadcastRoomUpdate(ctx.rid);
    if (ctx.room.participants.size === 0) ctx.room.emptySince = Date.now();
  });

  socket.on("ban-user", ({ targetId }) => {
    const ctx = requireMember();
    if (!ctx || typeof targetId !== "string") return;
    if (!ctx.room.participants.has(targetId)) return;
    if (!canModerateTarget(socket, ctx.room, targetId)) return;
    const targetName = ctx.room.participants.get(targetId);
    ctx.room.banned.set(targetName.toLowerCase(), true);
    const targetSocket = io.sockets.sockets.get(targetId);
    if (targetSocket && targetSocket.clientId) {
      ctx.room.bannedClientIds.add(targetSocket.clientId);
    }
    if (targetSocket) {
      targetSocket.emit("kicked", {
        reason: "You were banned from the room",
      });
      forceLeaveSocket(targetSocket, ctx.rid, ctx.room);
    } else {
      ctx.room.participants.delete(targetId);
      ctx.room.voipParticipants.delete(targetId);
      ctx.room.admins.delete(targetId);
      ctx.room.muted.delete(targetId);
    }
    io.to(ctx.rid).emit("system-message", {
      text: `${targetName} was banned`,
    });
    io.to(ctx.rid).emit("user-left", { id: targetId });
    broadcastRoomUpdate(ctx.rid);
    if (ctx.room.participants.size === 0) ctx.room.emptySince = Date.now();
  });

  socket.on("assign-admin", ({ targetId }) => {
    const ctx = requireMember();
    if (!ctx || typeof targetId !== "string") return;
    if (!ctx.room.participants.has(targetId)) return;
    if (socket.id !== ctx.room.roomHostId && !socket.isSuperAdmin) return;
    if (targetId === ctx.room.roomHostId) return;
    ctx.room.admins.add(targetId);
    ctx.room.muted.delete(targetId);
    const targetName = ctx.room.participants.get(targetId);
    io.to(ctx.rid).emit("system-message", {
      text: `${targetName} was promoted to Room Admin`,
    });
    broadcastRoomUpdate(ctx.rid);
  });

  socket.on("remove-admin", ({ targetId }) => {
    const ctx = requireMember();
    if (!ctx || typeof targetId !== "string") return;
    if (socket.id !== ctx.room.roomHostId && !socket.isSuperAdmin) return;
    ctx.room.admins.delete(targetId);
    const targetName = ctx.room.participants.get(targetId);
    if (targetName)
      io.to(ctx.rid).emit("system-message", {
        text: `${targetName} was removed from Room Admin`,
      });
    broadcastRoomUpdate(ctx.rid);
  });

  socket.on("transfer-host", ({ targetId }) => {
    const ctx = requireMember();
    if (!ctx || typeof targetId !== "string") return;
    if (socket.id !== ctx.room.roomHostId && !socket.isSuperAdmin) return;
    if (!ctx.room.participants.has(targetId)) return;
    if (targetId === ctx.room.roomHostId) return;
    const oldHostId = ctx.room.roomHostId;
    ctx.room.roomHostId = targetId;
    ctx.room.admins.delete(targetId);
    ctx.room.muted.delete(targetId);
    if (oldHostId && oldHostId !== targetId) {
      ctx.room.admins.add(oldHostId);
    }
    const newHostName = ctx.room.participants.get(targetId);
    const oldHostName = oldHostId ? ctx.room.participants.get(oldHostId) : null;
    io.to(ctx.rid).emit("system-message", {
      text: `${oldHostName || "Previous host"} transferred host to ${newHostName}`,
    });
    broadcastRoomUpdate(ctx.rid);
  });

  socket.on("remove-host", ({ targetId }) => {
    const ctx = requireMember();
    if (!ctx || typeof targetId !== "string") return;
    if (!socket.isSuperAdmin) return;
    if (targetId !== ctx.room.roomHostId) return;
    const targetSocket = io.sockets.sockets.get(targetId);
    if (targetSocket && targetSocket.isSuperAdmin) return;
    const hostName = ctx.room.participants.get(targetId);
    ctx.room.roomHostId = null;
    ctx.room.admins.delete(targetId);
    io.to(ctx.rid).emit("system-message", {
      text: `${hostName} was removed as Host by Super Admin`,
    });
    broadcastRoomUpdate(ctx.rid);
  });

  socket.on("suggest-video", ({ url }) => {
    const ctx = requireMember();
    if (!ctx) return;
    if (typeof url !== "string" || !url.trim()) return;
    if (ctx.room.muted.has(socket.id)) return;
    if (ctx.room.votes.length >= 20) return;
    ctx.room.votes.push({
      id: crypto.randomBytes(4).toString("hex"),
      url: url.trim().slice(0, 500),
      suggestedBy: socket.id,
      suggestedByName: socket.userName,
      voters: new Set([socket.id]),
    });
    io.to(ctx.rid).emit("votes-updated", {
      votes: serializeVotes(ctx.room.votes),
    });
  });

  socket.on("vote-video", ({ voteId }) => {
    const ctx = requireMember();
    if (!ctx || typeof voteId !== "string") return;
    const vote = ctx.room.votes.find((v) => v.id === voteId);
    if (!vote) return;
    if (vote.voters.has(socket.id)) vote.voters.delete(socket.id);
    else vote.voters.add(socket.id);
    io.to(ctx.rid).emit("votes-updated", {
      votes: serializeVotes(ctx.room.votes),
    });
  });

  socket.on("approve-video", ({ voteId }) => {
    const ctx = requireMember();
    if (!ctx || typeof voteId !== "string") return;
    if (!canControlPlayback(socket, ctx.room)) return;
    const idx = ctx.room.votes.findIndex((v) => v.id === voteId);
    if (idx === -1) return;
    const vote = ctx.room.votes[idx];
    ctx.room.votes.splice(idx, 1);
    const yt = parseYouTube(vote.url);
    if (yt) {
      ctx.room.source = yt;
      ctx.room.sourceType = "youtube";
    } else {
      ctx.room.source = vote.url;
      ctx.room.sourceType = "mp4";
    }
    ctx.room.currentTime = 0;
    ctx.room.isPlaying = false;
    ctx.room.lastUpdated = Date.now();
    io.to(ctx.rid).emit("source-changed", {
      source: ctx.room.source,
      sourceType: ctx.room.sourceType,
    });
    io.to(ctx.rid).emit("votes-updated", {
      votes: serializeVotes(ctx.room.votes),
    });
    io.to(ctx.rid).emit("system-message", {
      text: `Video suggestion by ${vote.suggestedByName} was approved`,
    });
  });

  socket.on("reject-video", ({ voteId }) => {
    const ctx = requireMember();
    if (!ctx || typeof voteId !== "string") return;
    if (!canControlPlayback(socket, ctx.room)) return;
    const idx = ctx.room.votes.findIndex((v) => v.id === voteId);
    if (idx === -1) return;
    const vote = ctx.room.votes[idx];
    ctx.room.votes.splice(idx, 1);
    io.to(ctx.rid).emit("votes-updated", {
      votes: serializeVotes(ctx.room.votes),
    });
    io.to(ctx.rid).emit("system-message", {
      text: `Video suggestion by ${vote.suggestedByName} was rejected`,
    });
  });

  socket.on("set-room-password", ({ password }) => {
    const ctx = requireMember();
    if (!ctx) return;
    if (socket.id !== ctx.room.roomHostId && !socket.isSuperAdmin) return;
    ctx.room.password =
      typeof password === "string" && password.trim()
        ? password.trim()
        : null;
    socket.emit("password-updated", { hasPassword: !!ctx.room.password });
  });

  socket.on("webrtc-host-start", ({ kind }) => {
    const ctx = requireMember();
    if (!ctx) return;
    if (!["screen", "file"].includes(kind)) return;
    if (!canControlPlayback(socket, ctx.room)) return;
    if (ctx.room.hostSocketId && ctx.room.hostSocketId !== socket.id) {
      socket.emit("webrtc-host-busy", {
        hostId: ctx.room.hostSocketId,
        kind: ctx.room.hostStreamKind,
      });
      return;
    }
    ctx.room.hostSocketId = socket.id;
    ctx.room.hostStreamKind = kind;
    socket.to(ctx.rid).emit("webrtc-host-available", {
      hostId: socket.id,
      kind,
    });
  });

  socket.on("webrtc-host-stop", () => {
    const ctx = requireMember();
    if (!ctx) return;
    if (ctx.room.hostSocketId !== socket.id) return;
    ctx.room.hostSocketId = null;
    ctx.room.hostStreamKind = null;
    socket.to(ctx.rid).emit("webrtc-host-stopped");
  });

  function sameRoom(toId) {
    if (typeof toId !== "string") return false;
    const ctx = requireMember();
    if (!ctx) return false;
    return ctx.room.participants.has(toId);
  }
  socket.on("webrtc-offer", ({ to, sdp }) => {
    if (!sameRoom(to)) return;
    io.to(to).emit("webrtc-offer", { from: socket.id, sdp });
  });
  socket.on("webrtc-answer", ({ to, sdp }) => {
    if (!sameRoom(to)) return;
    io.to(to).emit("webrtc-answer", { from: socket.id, sdp });
  });
  socket.on("webrtc-ice", ({ to, candidate }) => {
    if (!sameRoom(to)) return;
    io.to(to).emit("webrtc-ice", { from: socket.id, candidate });
  });

  socket.on("voip-join", () => {
    const ctx = requireMember();
    if (!ctx) return;
    ctx.room.voipParticipants.add(socket.id);
    socket.emit("voip-peers", {
      peers: [...ctx.room.voipParticipants].filter((id) => id !== socket.id),
    });
    socket.to(ctx.rid).emit("voip-peer-joined", { id: socket.id });
  });

  socket.on("voip-leave", () => {
    const ctx = requireMember();
    if (!ctx) return;
    ctx.room.voipParticipants.delete(socket.id);
    socket.to(ctx.rid).emit("voip-peer-left", { id: socket.id });
  });

  socket.on("voip-offer", ({ to, sdp }) => {
    if (!sameRoom(to)) return;
    io.to(to).emit("voip-offer", { from: socket.id, sdp });
  });
  socket.on("voip-answer", ({ to, sdp }) => {
    if (!sameRoom(to)) return;
    io.to(to).emit("voip-answer", { from: socket.id, sdp });
  });
  socket.on("voip-ice", ({ to, candidate }) => {
    if (!sameRoom(to)) return;
    io.to(to).emit("voip-ice", { from: socket.id, candidate });
  });

  socket.on("disconnect", () => {
    if (socket.isSuperAdmin && activeSuperAdminSocketId === socket.id) {
      activeSuperAdminSocketId = null;
    }
    leaveCurrentRoom();
  });
});

httpServer.listen(PORT, "0.0.0.0", () => {
  console.log(`Watch Party server listening on ${PORT} at ${BASE_PATH}`);
});
