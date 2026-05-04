const BASE = "/watch-party/";
const PATH = window.location.pathname;
const ROOM_MATCH = PATH.match(/^\/watch-party\/r\/([A-Za-z0-9_-]+)\/?$/);
const ROOM_ID = ROOM_MATCH ? ROOM_MATCH[1] : null;

const lobbyEl = document.getElementById("lobby");
const roomEl = document.getElementById("room");
const adminDashEl = document.getElementById("admin-dashboard");
const passwordModalEl = document.getElementById("password-modal");
const lobbyError = document.getElementById("lobby-error");

function safeGet(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function safeSet(key, value) {
  try { localStorage.setItem(key, value); } catch { /* ignore */ }
}
function sessGet(key) {
  try { return sessionStorage.getItem(key); } catch { return null; }
}
function sessSet(key, value) {
  try { sessionStorage.setItem(key, value); } catch { /* ignore */ }
}
function sessDel(key) {
  try { sessionStorage.removeItem(key); } catch { /* ignore */ }
}

function showLobbyError(msg) {
  if (lobbyError) { lobbyError.textContent = msg; lobbyError.hidden = false; }
}
function clearLobbyError() {
  if (lobbyError) { lobbyError.textContent = ""; lobbyError.hidden = true; }
}
function persistName(name) {
  if (name && name.trim()) safeSet("wp-name", name.trim().slice(0, 40));
}
function getClientId() {
  let cid = safeGet("wp-client-id");
  if (!cid) {
    cid = crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36);
    safeSet("wp-client-id", cid);
  }
  return cid;
}
function extractRoomId(raw) {
  const m = raw.match(/\/r\/([A-Za-z0-9_-]+)/);
  if (m) return m[1];
  if (/^[A-Za-z0-9_-]+$/.test(raw)) return raw;
  return null;
}

function resizeImage(file, maxSz, cb) {
  const reader = new FileReader();
  reader.onload = (ev) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      let w = img.width, h = img.height;
      if (w > maxSz || h > maxSz) {
        if (w > h) { h = Math.round(h * maxSz / w); w = maxSz; }
        else { w = Math.round(w * maxSz / h); h = maxSz; }
      }
      c.width = w; c.height = h;
      c.getContext("2d").drawImage(img, 0, 0, w, h);
      cb(c.toDataURL("image/png"));
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

const EMOJI_CATS = [
  { name: "Smileys", icon: "\u{1F60A}", items: ["\u{1F600}","\u{1F603}","\u{1F604}","\u{1F601}","\u{1F602}","\u{1F923}","\u{1F605}","\u{1F606}","\u{1F60D}","\u{1F970}","\u{1F618}","\u{1F60E}","\u{1F929}","\u{1F607}","\u{1F917}","\u{1F914}","\u{1F60F}","\u{1F612}","\u{1F622}","\u{1F62D}","\u{1F624}","\u{1F92C}","\u{1F92F}","\u{1F631}","\u{1F973}","\u{1F634}","\u{1F92E}","\u{1F911}","\u{1F608}","\u{1F480}"] },
  { name: "Gestures", icon: "\u{1F44B}", items: ["\u{1F44D}","\u{1F44E}","\u{1F44F}","\u{1F64C}","\u{1F91D}","\u270C\uFE0F","\u{1F91E}","\u{1F91F}","\u{1F918}","\u{1F44A}","\u270A","\u{1F4AA}","\u{1F64F}","\u{1F44B}","\u{1FAF6}"] },
  { name: "Hearts", icon: "\u2764\uFE0F", items: ["\u2764\uFE0F","\u{1F9E1}","\u{1F49B}","\u{1F49A}","\u{1F499}","\u{1F49C}","\u{1F5A4}","\u{1F90D}","\u{1F494}","\u2764\uFE0F\u200D\u{1F525}","\u{1F495}","\u{1F49E}","\u{1F493}","\u{1F497}","\u{1F496}","\u{1F498}"] },
  { name: "Animals", icon: "\u{1F431}", items: ["\u{1F436}","\u{1F431}","\u{1F42D}","\u{1F439}","\u{1F430}","\u{1F98A}","\u{1F43B}","\u{1F43C}","\u{1F428}","\u{1F42F}","\u{1F981}","\u{1F42E}","\u{1F437}","\u{1F438}","\u{1F435}","\u{1F414}","\u{1F984}","\u{1F41D}","\u{1F98B}","\u{1F419}"] },
  { name: "Food", icon: "\u{1F355}", items: ["\u{1F355}","\u{1F354}","\u{1F35F}","\u{1F32E}","\u{1F37F}","\u{1F9C1}","\u{1F370}","\u{1F369}","\u{1F36B}","\u2615","\u{1F37A}","\u{1F964}","\u{1F377}","\u{1F942}","\u{1F35C}","\u{1F363}"] },
  { name: "Fun", icon: "\u{1F3AE}", items: ["\u26BD","\u{1F3C0}","\u{1F3AE}","\u{1F3AC}","\u{1F3B5}","\u{1F3A4}","\u{1F3B8}","\u{1F3AF}","\u{1F3B2}","\u{1F3C6}","\u{1F3AA}","\u{1F3AD}","\u{1F3A8}","\u{1F3BB}","\u{1F3B9}","\u{1F3B7}"] },
  { name: "Things", icon: "\u{1F4A1}", items: ["\u{1F4A1}","\u{1F525}","\u2B50","\u2728","\u{1F4AB}","\u{1F308}","\u2600\uFE0F","\u{1F319}","\u{1F48E}","\u{1F381}","\u{1F389}","\u{1F38A}","\u{1F697}","\u2708\uFE0F","\u{1F680}","\u{1F4AF}"] },
];

const STICKER_BASE = "/watch-party/stickers/";
const BUILTIN_STICKERS = [
  { id: "lol", label: "LOL" },
  { id: "fire", label: "Fire" },
  { id: "love", label: "Love" },
  { id: "thumbsup", label: "Thumbs Up" },
  { id: "clap", label: "Clap" },
  { id: "cry", label: "Cry" },
  { id: "mind-blown", label: "Mind Blown" },
  { id: "party", label: "Party" },
  { id: "cool", label: "Cool" },
  { id: "angry", label: "Angry" },
  { id: "scared", label: "Scared" },
  { id: "thinking", label: "Thinking" },
  { id: "heart-eyes", label: "Heart Eyes" },
  { id: "skull", label: "Dead" },
  { id: "rocket", label: "Rocket" },
  { id: "hundred", label: "100" },
  { id: "wave", label: "Wave" },
  { id: "pray", label: "Pray" },
  { id: "star-eyes", label: "Star Eyes" },
  { id: "muscle", label: "Strong" },
];

function getCustomStickers() {
  const raw = safeGet("wp-stickers");
  try { return raw ? JSON.parse(raw) : []; } catch { return []; }
}
function saveCustomStickers(arr) {
  safeSet("wp-stickers", JSON.stringify(arr));
}

const TOAST_ICONS = {
  info: "\u2139\uFE0F",
  success: "\u2705",
  warning: "\u26A0\uFE0F",
  error: "\u274C",
};

function showToast(message, type = "info", duration = 4000) {
  const container = document.getElementById("toast-container");
  if (!container) return;

  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;

  const icon = document.createElement("span");
  icon.className = "toast-icon";
  icon.textContent = TOAST_ICONS[type] || TOAST_ICONS.info;
  toast.appendChild(icon);

  const body = document.createElement("span");
  body.className = "toast-body";
  body.textContent = message;
  toast.appendChild(body);

  const close = document.createElement("button");
  close.className = "toast-close";
  close.textContent = "\u00D7";
  close.addEventListener("click", () => dismissToast(toast));
  toast.appendChild(close);

  const progress = document.createElement("div");
  progress.className = "toast-progress";
  progress.style.animationDuration = `${duration}ms`;
  toast.appendChild(progress);

  container.appendChild(toast);

  const timer = setTimeout(() => dismissToast(toast), duration);
  toast._timer = timer;

  const maxToasts = 5;
  const overflow = container.children.length - maxToasts;
  for (let i = 0; i < overflow; i++) {
    const old = container.children[0];
    if (old && old._timer) clearTimeout(old._timer);
    if (old && old.parentNode) old.parentNode.removeChild(old);
  }
}

function dismissToast(toast) {
  if (!toast || !toast.parentNode) return;
  if (toast._timer) clearTimeout(toast._timer);
  toast.classList.add("toast-out");
  toast.addEventListener("animationend", () => {
    if (toast.parentNode) toast.parentNode.removeChild(toast);
  }, { once: true });
}

let isSuperAdmin = false;
const myName = safeGet("wp-name") || "Guest";

const socket = io({ path: `${BASE}socket.io` });

function showView(name) {
  lobbyEl.hidden = name !== "lobby";
  roomEl.hidden = name !== "room";
  adminDashEl.hidden = name !== "admin-dashboard";
}

function enterRoom(roomId) {
  window.location.href = `${BASE}r/${roomId}`;
}

function getRoleName(role) {
  switch (role) {
    case "superadmin": return "Super Admin";
    case "host": return "Host";
    case "admin": return "Admin";
    case "muted": return "Muted";
    default: return "Member";
  }
}

function getRoleIcon(role) {
  switch (role) {
    case "superadmin": return "\u2B50";
    case "host": return "\u{1F451}";
    case "admin": return "\u{1F6E1}\uFE0F";
    case "muted": return "\u{1F507}";
    default: return "";
  }
}

socket.on("admin-login-result", ({ success, token }) => {
  if (success) {
    isSuperAdmin = true;
    if (token) sessSet("wp-admin-token", token);
    if (!ROOM_ID) {
      showView("admin-dashboard");
      startAdminDashboard();
    }
  } else {
    if (!ROOM_ID) {
      const adminError = document.getElementById("admin-error");
      if (adminError) {
        adminError.textContent = "Invalid credentials.";
        adminError.hidden = false;
      }
    }
  }
});

socket.on("admin-session-revoked", ({ reason }) => {
  isSuperAdmin = false;
  sessDel("wp-admin-token");
  showToast(reason || "Super Admin session ended — logged in from another session", "warning");
  if (document.getElementById("admin-dashboard") && !document.getElementById("admin-dashboard").hidden) {
    showView("lobby");
  }
  renderUserList();
});

socket.on("kicked", ({ reason }) => {
  alert(reason);
  window.location.href = BASE;
});

socket.on("connect", () => {
  const adminToken = sessGet("wp-admin-token");
  if (adminToken) {
    socket.emit("admin-token-login", { token: adminToken });
  }
});

if (!ROOM_ID) {
  showView("lobby");
  initLobby();
} else {
  showView("room");
  initRoom(ROOM_ID);
}

function initLobby() {
  const nameInput = document.getElementById("lobby-name");
  nameInput.value = safeGet("wp-name") || "";
  const createBtn = document.getElementById("create-room-btn");

  createBtn.addEventListener("click", async () => {
    clearLobbyError();
    persistName(nameInput.value);
    createBtn.disabled = true;
    createBtn.textContent = "Creating\u2026";
    try {
      const pw = document.getElementById("create-room-password").value.trim();
      const res = await fetch(`${BASE}api/rooms`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pw ? { password: pw } : {}),
      });
      if (!res.ok) {
        showLobbyError("Could not create room. Please try again.");
        return;
      }
      const { id, token } = await res.json();
      if (token) sessSet("wp-room-token-" + id, token);
      enterRoom(id);
    } catch (err) {
      console.error("create-room failed", err);
      showLobbyError("Network error \u2014 could not create room.");
    } finally {
      createBtn.disabled = false;
      createBtn.textContent = "Create new room";
    }
  });

  document.getElementById("join-form").addEventListener("submit", (e) => {
    e.preventDefault();
    clearLobbyError();
    persistName(nameInput.value);
    const raw = document.getElementById("join-room-id").value.trim();
    if (!raw) return;
    const id = extractRoomId(raw);
    if (!id) {
      showLobbyError("That doesn't look like a valid room ID or URL.");
      return;
    }
    enterRoom(id);
  });

  const adminLoginBtn = document.getElementById("admin-login-btn");
  const adminError = document.getElementById("admin-error");
  adminLoginBtn.addEventListener("click", () => {
    const username = document.getElementById("admin-username").value.trim();
    const password = document.getElementById("admin-password").value;
    if (!username || !password) {
      adminError.textContent = "Enter both username and password.";
      adminError.hidden = false;
      return;
    }
    adminError.hidden = true;
    socket.emit("admin-login", { username, password });
  });
}

let adminRefreshInterval = null;

socket.on("admin-rooms", ({ rooms }) => {
  renderAdminRooms(rooms);
});

function startAdminDashboard() {
  socket.emit("admin-list-rooms");
  if (adminRefreshInterval) clearInterval(adminRefreshInterval);
  adminRefreshInterval = setInterval(() => {
    if (!adminDashEl.hidden) socket.emit("admin-list-rooms");
  }, 5000);

  document.getElementById("admin-refresh-btn").onclick = () => {
    socket.emit("admin-list-rooms");
  };
  document.getElementById("admin-logout-btn").onclick = () => {
    sessDel("wp-admin-token");
    isSuperAdmin = false;
    if (adminRefreshInterval) clearInterval(adminRefreshInterval);
    showView("lobby");
  };
}

function renderAdminRooms(roomsList) {
  const container = document.getElementById("admin-room-list");
  container.innerHTML = "";
  if (!roomsList || roomsList.length === 0) {
    container.innerHTML = '<p class="hint">No active rooms.</p>';
    return;
  }
  roomsList.forEach((room) => {
    const card = document.createElement("div");
    card.className = "admin-room-card";

    const info = document.createElement("div");
    info.className = "admin-room-info";
    const idDiv = document.createElement("div");
    idDiv.className = "admin-room-id";
    idDiv.textContent = room.id;
    const metaDiv = document.createElement("div");
    metaDiv.className = "admin-room-meta";
    let meta = `${room.participantCount} user${room.participantCount !== 1 ? "s" : ""}`;
    if (room.hasPassword) meta += " \u2022 \u{1F512}";
    if (room.hostName) meta += ` \u2022 Host: ${room.hostName}`;
    metaDiv.textContent = meta;
    info.appendChild(idDiv);
    info.appendChild(metaDiv);
    card.appendChild(info);

    const actions = document.createElement("div");
    actions.className = "admin-room-actions";
    const joinBtn = document.createElement("button");
    joinBtn.className = "btn btn-primary btn-sm";
    joinBtn.textContent = "Join";
    joinBtn.addEventListener("click", () => enterRoom(room.id));
    const delBtn = document.createElement("button");
    delBtn.className = "btn btn-danger btn-sm";
    delBtn.textContent = "Delete";
    delBtn.addEventListener("click", () => {
      socket.emit("admin-delete-room", { roomId: room.id });
      setTimeout(() => socket.emit("admin-list-rooms"), 300);
    });
    actions.appendChild(joinBtn);
    actions.appendChild(delBtn);
    card.appendChild(actions);
    container.appendChild(card);
  });
}

function initRoom(roomId) {
  document.getElementById("room-id-display").textContent = roomId;

  let myId = null;
  let myRole = "member";
  let roomHostId = null;
  let hostSocketId = null;
  let hostStreamKind = null;
  let participantList = [];
  let voteList = [];
  let lastPassword = null;

  let playerKind = null;
  const mp4El = document.getElementById("mp4-player");
  const rtcEl = document.getElementById("rtc-player");
  let ytPlayer = null;
  let ytSeekPollId = null;
  let suppress = false;
  const SEEK_THRESHOLD = 1.5;

  let localStream = null;
  let isHosting = false;
  let hostKind = null;
  let fileStreamVideo = null;
  let fileStreamUrl = null;
  const peers = new Map();
  const ICE_SERVERS = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }];

  window.onYouTubeIframeAPIReady = () => {};

  function flashStatus(text, type = "info") {
    showToast(text, type);
  }

  const connDot = document.getElementById("conn-dot");
  function updateConnStatus(connected) {
    if (connDot) {
      connDot.classList.toggle("disconnected", !connected);
      connDot.setAttribute("aria-label", connected ? "Connected" : "Disconnected");
    }
  }
  socket.on("connect", () => updateConnStatus(true));
  socket.on("disconnect", () => updateConnStatus(false));
  updateConnStatus(socket.connected);

  function canIControl() {
    return myRole === "host" || myRole === "admin" || myRole === "superadmin";
  }
  function canIModerate() {
    return canIControl();
  }

  function updatePlayerControls() {
    const ctrl = canIControl();
    const mp4 = document.getElementById("mp4-player");
    mp4.controls = ctrl;
    mp4.style.pointerEvents = ctrl ? "" : "none";
    const overlay = document.getElementById("player-overlay");
    if (overlay) overlay.hidden = ctrl;
    const ytContainer = document.getElementById("yt-player");
    if (ytContainer) {
      const iframe = ytContainer.tagName === "IFRAME" ? ytContainer : ytContainer.querySelector("iframe");
      if (iframe) iframe.style.pointerEvents = ctrl ? "" : "none";
    }
  }

  function updateRoleUI() {
    const badgeEl = document.getElementById("my-role-badge");
    const icon = getRoleIcon(myRole);
    badgeEl.className = `role-badge role-${myRole}`;
    badgeEl.textContent = icon ? `${icon} ${getRoleName(myRole)}` : getRoleName(myRole);

    const sourceBar = document.getElementById("source-bar");
    const viewerBar = document.getElementById("viewer-bar");
    sourceBar.hidden = !canIControl();
    viewerBar.hidden = canIControl();

    const chatForm = document.getElementById("chat-form");
    const mutedNotice = document.getElementById("muted-notice");
    const suggestForm = document.getElementById("suggest-form");
    const suggestMuted = document.getElementById("suggest-muted");
    if (myRole === "muted") {
      chatForm.hidden = true;
      mutedNotice.hidden = false;
      suggestForm.hidden = true;
      suggestMuted.hidden = false;
    } else {
      chatForm.hidden = false;
      mutedNotice.hidden = true;
      suggestForm.hidden = false;
      suggestMuted.hidden = true;
    }

    updatePlayerControls();
  }

  function renderUserList() {
    const container = document.getElementById("user-list");
    container.innerHTML = "";
    document.getElementById("user-count").textContent = String(participantList.length);

    participantList.forEach((p) => {
      const item = document.createElement("div");
      item.className = "user-item";

      const nameSpan = document.createElement("span");
      nameSpan.className = "user-name" + (p.id === myId ? " user-you" : "");
      nameSpan.textContent = p.name + (p.id === myId ? " (you)" : "");
      item.appendChild(nameSpan);

      const badge = document.createElement("span");
      badge.className = `role-badge role-${p.role}`;
      const icon = getRoleIcon(p.role);
      badge.textContent = icon ? `${icon} ${getRoleName(p.role)}` : getRoleName(p.role);
      item.appendChild(badge);

      if (p.id !== myId) {
        const actions = document.createElement("div");
        actions.className = "user-actions";
        let hasActions = false;

        const canModTarget = canIModerate() && p.role !== "superadmin" &&
          !(p.role === "host" && !isSuperAdmin) &&
          !(p.role === "admin" && !isSuperAdmin && myRole !== "host");

        if (canModTarget) {
          if (p.role === "muted") {
            const btn = document.createElement("button");
            btn.className = "btn btn-sm";
            btn.textContent = "Unmute";
            btn.addEventListener("click", () => socket.emit("unmute-user", { targetId: p.id }));
            actions.appendChild(btn);
          } else {
            const btn = document.createElement("button");
            btn.className = "btn btn-sm";
            btn.textContent = "Mute";
            btn.addEventListener("click", () => socket.emit("mute-user", { targetId: p.id }));
            actions.appendChild(btn);
          }
          const kickBtn = document.createElement("button");
          kickBtn.className = "btn btn-sm btn-danger";
          kickBtn.textContent = "Kick";
          kickBtn.addEventListener("click", () => socket.emit("kick-user", { targetId: p.id }));
          actions.appendChild(kickBtn);
          const banBtn = document.createElement("button");
          banBtn.className = "btn btn-sm btn-danger";
          banBtn.textContent = "Ban";
          banBtn.addEventListener("click", () => socket.emit("ban-user", { targetId: p.id }));
          actions.appendChild(banBtn);
          hasActions = true;
        }

        if ((myRole === "host" || isSuperAdmin) && p.role !== "superadmin" && p.role !== "host") {
          if (p.role === "admin") {
            const btn = document.createElement("button");
            btn.className = "btn btn-sm";
            btn.textContent = "Remove Admin";
            btn.addEventListener("click", () => socket.emit("remove-admin", { targetId: p.id }));
            actions.appendChild(btn);
          } else if (p.role !== "muted") {
            const btn = document.createElement("button");
            btn.className = "btn btn-sm btn-primary";
            btn.textContent = "Make Admin";
            btn.addEventListener("click", () => socket.emit("assign-admin", { targetId: p.id }));
            actions.appendChild(btn);
          }
          hasActions = true;
        }

        if (isSuperAdmin && p.role === "host") {
          const removeHostBtn = document.createElement("button");
          removeHostBtn.className = "btn btn-sm btn-danger";
          removeHostBtn.textContent = "Remove Host";
          removeHostBtn.addEventListener("click", () => {
            if (confirm(`Remove ${p.name} as Host? They will become a normal member.`)) {
              socket.emit("remove-host", { targetId: p.id });
            }
          });
          actions.appendChild(removeHostBtn);
          hasActions = true;
        }

        if ((myRole === "host" || isSuperAdmin) && p.role !== "superadmin") {
          const transferBtn = document.createElement("button");
          transferBtn.className = "btn btn-sm btn-transfer";
          transferBtn.textContent = "Transfer Host";
          transferBtn.addEventListener("click", () => {
            if (confirm(`Transfer Host role to ${p.name}? You will become an Admin.`)) {
              socket.emit("transfer-host", { targetId: p.id });
            }
          });
          actions.appendChild(transferBtn);
          hasActions = true;
        }

        if (hasActions) item.appendChild(actions);
      }

      container.appendChild(item);
    });
  }

  function renderVoteList() {
    const container = document.getElementById("vote-list");
    container.innerHTML = "";
    document.getElementById("vote-count").textContent = String(voteList.length);

    if (voteList.length === 0) {
      container.innerHTML = '<div class="vote-empty">No suggestions yet. Suggest a video below.</div>';
      return;
    }

    voteList.forEach((v) => {
      const card = document.createElement("div");
      card.className = "vote-card";

      const urlDiv = document.createElement("div");
      urlDiv.className = "vote-url";
      urlDiv.textContent = v.url;
      card.appendChild(urlDiv);

      const metaDiv = document.createElement("div");
      metaDiv.className = "vote-meta";
      metaDiv.textContent = `Suggested by ${v.suggestedByName}`;
      card.appendChild(metaDiv);

      const actionsDiv = document.createElement("div");
      actionsDiv.className = "vote-actions";

      const countSpan = document.createElement("span");
      countSpan.className = "vote-count";
      countSpan.textContent = `${v.voteCount} vote${v.voteCount !== 1 ? "s" : ""}`;
      actionsDiv.appendChild(countSpan);

      const hasVoted = v.voters && v.voters.includes(myId);
      const voteBtn = document.createElement("button");
      voteBtn.className = `btn btn-sm${hasVoted ? " btn-primary" : ""}`;
      voteBtn.textContent = hasVoted ? "Voted" : "Vote";
      voteBtn.addEventListener("click", () => socket.emit("vote-video", { voteId: v.id }));
      actionsDiv.appendChild(voteBtn);

      if (canIControl()) {
        const approveBtn = document.createElement("button");
        approveBtn.className = "btn btn-sm btn-primary";
        approveBtn.textContent = "Approve";
        approveBtn.addEventListener("click", () => socket.emit("approve-video", { voteId: v.id }));
        actionsDiv.appendChild(approveBtn);

        const rejectBtn = document.createElement("button");
        rejectBtn.className = "btn btn-sm btn-danger";
        rejectBtn.textContent = "Reject";
        rejectBtn.addEventListener("click", () => socket.emit("reject-video", { voteId: v.id }));
        actionsDiv.appendChild(rejectBtn);
      }

      card.appendChild(actionsDiv);
      container.appendChild(card);
    });
  }

  const panelTabs = document.querySelectorAll(".panel-tab");
  const tabContents = {
    chat: document.getElementById("tab-chat"),
    users: document.getElementById("tab-users"),
    votes: document.getElementById("tab-votes"),
  };
  panelTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      const target = tab.dataset.tab;
      panelTabs.forEach((t) => t.classList.toggle("active", t.dataset.tab === target));
      Object.entries(tabContents).forEach(([key, el]) => {
        el.classList.toggle("active-tab", key === target);
        el.hidden = key !== target;
      });
    });
  });

  const toggleChatBtn = document.getElementById("toggle-chat-btn");
  const closeChatBtn = document.getElementById("close-chat-btn");
  toggleChatBtn.addEventListener("click", () => {
    document.body.classList.toggle("chat-open");
    if (document.body.classList.contains("chat-open")) {
      clearChatBadge();
      document.getElementById("chat-input").focus();
    }
  });
  closeChatBtn.addEventListener("click", () => {
    document.body.classList.remove("chat-open");
  });

  document.getElementById("copy-link-btn").addEventListener("click", async () => {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      flashStatus("Room link copied.", "success");
    } catch {
      flashStatus(`Copy failed. Share this URL: ${url}`, "warning");
    }
  });

  document.getElementById("back-lobby-btn").addEventListener("click", () => {
    window.location.href = BASE;
  });

  socket.on("connect", () => {
    const roomToken = sessGet("wp-room-token-" + roomId);
    const storedHostKey = sessGet("wp-host-key-" + roomId);
    socket.emit("join", {
      roomId,
      name: myName,
      token: roomToken || undefined,
      password: lastPassword || undefined,
      hostKey: storedHostKey || undefined,
      clientId: getClientId(),
    });
  });

  socket.on("state", (state) => {
    passwordModalEl.hidden = true;
    myId = state.youId;
    hostSocketId = state.hostSocketId;
    hostStreamKind = state.hostStreamKind;
    roomHostId = state.roomHostId;
    participantList = state.participants || [];
    voteList = state.votes || [];

    if (state.hostKey) sessSet("wp-host-key-" + roomId, state.hostKey);

    if (state.isSuperAdmin) isSuperAdmin = true;
    myRole = state.myRole || "member";
    if (isSuperAdmin && myRole === "member") myRole = "superadmin";

    updateRoleUI();
    renderUserList();
    renderVoteList();

    if (hostSocketId && hostSocketId !== myId) {
      showToast(`Connecting to host's ${hostStreamKind} share\u2026`, "info");
      mountRtc();
      requestStreamFromHost(hostSocketId);
    } else if (state.source) {
      loadSource(state.source, state.sourceType, state.currentTime, state.isPlaying);
    }
  });

  socket.on("join-error", ({ reason }) => {
    if (reason === "password-required") {
      passwordModalEl.hidden = false;
      const pwError = document.getElementById("password-error");
      if (lastPassword) {
        pwError.textContent = "Wrong password. Try again.";
        pwError.hidden = false;
      }
    } else if (reason === "banned") {
      alert("You are banned from this room.");
      window.location.href = BASE;
    }
  });

  document.getElementById("password-submit").addEventListener("click", () => {
    const pw = document.getElementById("password-input").value;
    if (!pw) return;
    lastPassword = pw;
    const storedHostKey = sessGet("wp-host-key-" + roomId);
    socket.emit("join", { roomId, name: myName, password: pw, hostKey: storedHostKey || undefined, clientId: getClientId() });
  });
  document.getElementById("password-cancel").addEventListener("click", () => {
    passwordModalEl.hidden = true;
    window.location.href = BASE;
  });
  document.getElementById("password-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      document.getElementById("password-submit").click();
    }
  });

  socket.on("room-update", ({ roomHostId: newHostId, participants, votes }) => {
    roomHostId = newHostId;
    participantList = participants || [];
    voteList = votes || [];

    const me = participantList.find((p) => p.id === myId);
    if (me) {
      myRole = me.role;
      if (isSuperAdmin) myRole = "superadmin";
    }

    updateRoleUI();
    renderUserList();
    renderVoteList();
  });

  socket.on("votes-updated", ({ votes }) => {
    voteList = votes || [];
    renderVoteList();
  });

  socket.on("source-changed", ({ source, sourceType }) => {
    loadSource(source, sourceType, 0, false);
  });

  socket.on("play", ({ time }) => {
    if (hostSocketId) return;
    suppress = true;
    applySeek(time);
    applyPlay();
    setTimeout(() => (suppress = false), 250);
  });
  socket.on("pause", ({ time }) => {
    if (hostSocketId) return;
    suppress = true;
    applySeek(time);
    applyPause();
    setTimeout(() => (suppress = false), 250);
  });
  socket.on("seek", ({ time }) => {
    if (hostSocketId) return;
    suppress = true;
    applySeek(time);
    setTimeout(() => (suppress = false), 250);
  });

  const chatMessagesEl = document.getElementById("chat-messages");
  document.getElementById("chat-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const input = document.getElementById("chat-input");
    const text = input.value;
    if (!text.trim()) return;
    socket.emit("chat", { text });
    input.value = "";
  });

  socket.on("chat", (msg) => {
    appendMessage(msg, msg.from === myId);
    if (msg.from !== myId && !document.body.classList.contains("chat-open") && window.innerWidth <= 720) {
      bumpChatBadge();
    }
  });

  socket.on("chat-blocked", () => {
    flashStatus("You are muted and cannot send messages.", "error");
  });

  socket.on("system-message", ({ text }) => {
    appendSystemMessage(text);
  });

  socket.on("user-joined", ({ name }) => appendSystemMessage(`${name} joined`));
  socket.on("user-left", () => appendSystemMessage("Someone left"));

  const emojiPickerEl = document.getElementById("emoji-picker");
  const emojiTabsEl = document.getElementById("emoji-tabs");
  const emojiGridEl = document.getElementById("emoji-grid");
  const emojiBtnEl = document.getElementById("emoji-btn");
  const stickerPickerEl = document.getElementById("sticker-picker");
  const stickerTabsEl = document.getElementById("sticker-tabs");
  const stickerGridEl = document.getElementById("sticker-grid");
  const stickerBtnEl = document.getElementById("sticker-btn");

  let activeEmojiCat = 0;
  EMOJI_CATS.forEach((cat, i) => {
    const tab = document.createElement("button");
    tab.type = "button";
    tab.className = "picker-tab" + (i === 0 ? " active" : "");
    tab.textContent = cat.icon;
    tab.title = cat.name;
    tab.addEventListener("click", () => {
      activeEmojiCat = i;
      emojiTabsEl.querySelectorAll(".picker-tab").forEach((t, j) => t.classList.toggle("active", j === i));
      renderEmojiGrid(i);
    });
    emojiTabsEl.appendChild(tab);
  });

  function renderEmojiGrid(catIdx) {
    emojiGridEl.innerHTML = "";
    EMOJI_CATS[catIdx].items.forEach((em) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "emoji-cell";
      btn.textContent = em;
      btn.addEventListener("click", () => {
        const inp = document.getElementById("chat-input");
        const s = inp.selectionStart || inp.value.length;
        const e = inp.selectionEnd || inp.value.length;
        inp.value = inp.value.slice(0, s) + em + inp.value.slice(e);
        inp.focus();
        inp.selectionStart = inp.selectionEnd = s + em.length;
      });
      emojiGridEl.appendChild(btn);
    });
  }
  renderEmojiGrid(0);

  emojiBtnEl.addEventListener("click", (ev) => {
    ev.stopPropagation();
    const showing = !emojiPickerEl.hidden;
    emojiPickerEl.hidden = true;
    stickerPickerEl.hidden = true;
    if (!showing) emojiPickerEl.hidden = false;
  });

  let activeStickerTab = "builtin";
  function buildStickerTabs() {
    stickerTabsEl.innerHTML = "";
    ["builtin", "custom"].forEach((key) => {
      const tab = document.createElement("button");
      tab.type = "button";
      tab.className = "picker-tab picker-tab-text" + (key === activeStickerTab ? " active" : "");
      tab.textContent = key === "builtin" ? "Stickers" : "My Stickers";
      tab.addEventListener("click", () => {
        activeStickerTab = key;
        stickerTabsEl.querySelectorAll(".picker-tab").forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        renderStickerGrid();
      });
      stickerTabsEl.appendChild(tab);
    });
  }
  buildStickerTabs();

  function renderStickerGrid() {
    stickerGridEl.innerHTML = "";
    if (activeStickerTab === "builtin") {
      BUILTIN_STICKERS.forEach((s) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "sticker-cell";
        const img = document.createElement("img");
        img.src = STICKER_BASE + s.id + ".svg";
        img.alt = s.label;
        btn.appendChild(img);
        btn.title = s.label;
        btn.addEventListener("click", () => {
          socket.emit("chat", { type: "sticker", stickerUrl: STICKER_BASE + s.id + ".svg" });
          stickerPickerEl.hidden = true;
        });
        stickerGridEl.appendChild(btn);
      });
    } else {
      const customs = getCustomStickers();
      customs.forEach((dataUrl, idx) => {
        const cell = document.createElement("div");
        cell.className = "sticker-cell sticker-cell-custom";
        const img = document.createElement("img");
        img.src = dataUrl;
        img.alt = "Custom sticker";
        cell.appendChild(img);
        const del = document.createElement("button");
        del.type = "button";
        del.className = "sticker-delete";
        del.textContent = "\u00D7";
        del.addEventListener("click", (ev) => {
          ev.stopPropagation();
          const arr = getCustomStickers();
          arr.splice(idx, 1);
          saveCustomStickers(arr);
          renderStickerGrid();
        });
        cell.appendChild(del);
        cell.addEventListener("click", () => {
          socket.emit("chat", { type: "sticker", stickerUrl: dataUrl });
          stickerPickerEl.hidden = true;
        });
        stickerGridEl.appendChild(cell);
      });
      const uploadCell = document.createElement("label");
      uploadCell.className = "sticker-upload-cell";
      uploadCell.textContent = "+";
      const fi = document.createElement("input");
      fi.type = "file";
      fi.accept = "image/*";
      fi.style.cssText = "position:absolute;inset:0;opacity:0;cursor:pointer;";
      fi.addEventListener("change", (ev) => {
        const f = ev.target.files && ev.target.files[0];
        if (!f) return;
        resizeImage(f, 128, (du) => {
          const arr = getCustomStickers();
          if (arr.length >= 50) { flashStatus("Maximum 50 custom stickers.", "warning"); return; }
          arr.push(du);
          saveCustomStickers(arr);
          renderStickerGrid();
        });
        fi.value = "";
      });
      uploadCell.appendChild(fi);
      stickerGridEl.appendChild(uploadCell);
    }
  }
  renderStickerGrid();

  stickerBtnEl.addEventListener("click", (ev) => {
    ev.stopPropagation();
    const showing = !stickerPickerEl.hidden;
    emojiPickerEl.hidden = true;
    stickerPickerEl.hidden = true;
    if (!showing) stickerPickerEl.hidden = false;
  });

  document.addEventListener("click", (ev) => {
    if (!emojiPickerEl.hidden && !emojiPickerEl.contains(ev.target) && ev.target !== emojiBtnEl) {
      emojiPickerEl.hidden = true;
    }
    if (!stickerPickerEl.hidden && !stickerPickerEl.contains(ev.target) && ev.target !== stickerBtnEl) {
      stickerPickerEl.hidden = true;
    }
  });

  document.getElementById("suggest-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const input = document.getElementById("suggest-url");
    const url = input.value.trim();
    if (!url) return;
    socket.emit("suggest-video", { url });
    input.value = "";
  });

  socket.on("webrtc-host-available", ({ hostId, kind }) => {
    hostSocketId = hostId;
    hostStreamKind = kind;
    showToast(`Host is sharing ${kind}. Connecting\u2026`, "info");
    mountRtc();
    requestStreamFromHost(hostId);
  });
  socket.on("webrtc-host-busy", ({ kind }) => {
    flashStatus(`Someone else is already sharing ${kind}. Ask them to stop first.`, "warning");
    stopHostingStream(true);
  });
  socket.on("webrtc-host-stopped", () => {
    hostSocketId = null;
    hostStreamKind = null;
    teardownPeers();
    rtcEl.srcObject = null;
    rtcEl.hidden = true;
    document.getElementById("host-self-overlay").hidden = true;
    showToast("Host stopped sharing.", "info");
  });
  socket.on("webrtc-offer", async ({ from, sdp }) => {
    if (!isHosting || !localStream) return;
    try {
      const pc = createPeer(from, true);
      await pc.setRemoteDescription(sdp);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      socket.emit("webrtc-answer", { to: from, sdp: pc.localDescription });
    } catch (err) {
      console.warn("webrtc-offer handling failed", err);
    }
  });
  socket.on("webrtc-answer", async ({ from, sdp }) => {
    const pc = peers.get(from);
    if (!pc) return;
    try { await pc.setRemoteDescription(sdp); }
    catch (err) { console.warn("webrtc-answer handling failed", err); }
  });
  socket.on("webrtc-ice", async ({ from, candidate }) => {
    const pc = peers.get(from);
    if (!pc || !candidate) return;
    try { await pc.addIceCandidate(candidate); } catch { /* ignore */ }
  });

  const micBtn = document.getElementById("mic-btn");
  let voipActive = false;
  let voipStream = null;
  const voipPeers = new Map();
  const voipAudios = new Map();

  micBtn.addEventListener("click", () => {
    if (voipActive) stopVoip();
    else startVoip();
  });

  async function startVoip() {
    try {
      voipStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      voipActive = true;
      micBtn.classList.add("active");
      micBtn.textContent = "\u{1F3A4} On";
      socket.emit("voip-join");
    } catch (err) {
      flashStatus("Could not access microphone: " + (err.message || err), "error");
    }
  }

  function stopVoip() {
    if (voipStream) {
      voipStream.getTracks().forEach((t) => t.stop());
      voipStream = null;
    }
    voipActive = false;
    micBtn.classList.remove("active");
    micBtn.textContent = "\u{1F3A4} Mic";
    for (const pc of voipPeers.values()) { try { pc.close(); } catch {} }
    voipPeers.clear();
    for (const a of voipAudios.values()) { try { a.pause(); a.srcObject = null; } catch {} }
    voipAudios.clear();
    socket.emit("voip-leave");
  }

  socket.on("voip-peers", ({ peers: peerIds }) => {
    for (const pid of peerIds) createVoipOffer(pid);
  });
  socket.on("voip-peer-joined", () => {
    flashStatus("A user joined voice chat.", "info");
  });
  socket.on("voip-peer-left", ({ id }) => {
    const pc = voipPeers.get(id);
    if (pc) { try { pc.close(); } catch {} }
    voipPeers.delete(id);
    const a = voipAudios.get(id);
    if (a) { try { a.pause(); a.srcObject = null; } catch {} }
    voipAudios.delete(id);
  });
  socket.on("voip-offer", async ({ from, sdp }) => {
    if (!voipActive || !voipStream) return;
    try {
      const pc = createVoipPeer(from);
      await pc.setRemoteDescription(sdp);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      socket.emit("voip-answer", { to: from, sdp: pc.localDescription });
    } catch (err) {
      console.warn("voip-offer handling failed", err);
    }
  });
  socket.on("voip-answer", async ({ from, sdp }) => {
    const pc = voipPeers.get(from);
    if (!pc) return;
    try { await pc.setRemoteDescription(sdp); }
    catch (err) { console.warn("voip-answer handling failed", err); }
  });
  socket.on("voip-ice", async ({ from, candidate }) => {
    const pc = voipPeers.get(from);
    if (!pc || !candidate) return;
    try { await pc.addIceCandidate(candidate); } catch {}
  });

  function createVoipPeer(peerId) {
    let pc = voipPeers.get(peerId);
    if (pc) return pc;
    pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    voipPeers.set(peerId, pc);
    pc.onicecandidate = (e) => {
      if (e.candidate) socket.emit("voip-ice", { to: peerId, candidate: e.candidate });
    };
    pc.onconnectionstatechange = () => {
      if (["failed", "closed", "disconnected"].includes(pc.connectionState)) {
        try { pc.close(); } catch {}
        voipPeers.delete(peerId);
      }
    };
    if (voipStream) {
      voipStream.getTracks().forEach((track) => pc.addTrack(track, voipStream));
    }
    pc.ontrack = (e) => {
      let audio = voipAudios.get(peerId);
      if (!audio) {
        audio = new Audio();
        audio.autoplay = true;
        voipAudios.set(peerId, audio);
      }
      audio.srcObject = e.streams[0];
      audio.play().catch(() => {});
    };
    return pc;
  }

  async function createVoipOffer(peerId) {
    if (!voipActive || !voipStream) return;
    try {
      const pc = createVoipPeer(peerId);
      const offer = await pc.createOffer({ offerToReceiveAudio: true });
      await pc.setLocalDescription(offer);
      socket.emit("voip-offer", { to: peerId, sdp: pc.localDescription });
    } catch (err) {
      console.warn("createVoipOffer failed", err);
    }
  }

  socket.on("disconnect", () => {
    if (voipActive) {
      if (voipStream) {
        voipStream.getTracks().forEach((t) => t.stop());
        voipStream = null;
      }
      voipActive = false;
      micBtn.classList.remove("active");
      micBtn.textContent = "\u{1F3A4} Mic";
      for (const pc of voipPeers.values()) { try { pc.close(); } catch {} }
      voipPeers.clear();
      for (const a of voipAudios.values()) { try { a.pause(); a.srcObject = null; } catch {} }
      voipAudios.clear();
    }
  });

  document.getElementById("source-form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (hostSocketId) {
      flashStatus("Stop the active screen/file share before loading a URL.", "warning");
      return;
    }
    const url = document.getElementById("source-url").value.trim();
    if (!url) return;
    const yt = parseYouTube(url);
    if (yt) {
      socket.emit("set-source", { source: yt, sourceType: "youtube" });
    } else if (/\.(mp4|webm|ogg|mov|m4v)(\?|#|$)/i.test(url) || /^https?:\/\//i.test(url)) {
      socket.emit("set-source", { source: url, sourceType: "mp4" });
    } else {
      flashStatus("Please paste a YouTube URL or a direct video URL.", "warning");
    }
  });

  document.getElementById("share-screen-btn").addEventListener("click", async () => {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      startHostingStream(stream, "screen");
    } catch (err) {
      flashStatus(`Could not start screen share: ${err.message || err}`, "error");
    }
  });
  document.getElementById("local-file-input").addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    startHostingFile(file);
    e.target.value = "";
  });
  document.getElementById("stop-share-btn").addEventListener("click", () => stopHostingStream());

  function startHostingStream(stream, kind) {
    stopHostingStream(true);
    localStream = stream;
    isHosting = true;
    hostKind = kind;
    hostSocketId = myId;
    hostStreamKind = kind;
    mountRtc();
    rtcEl.muted = true;
    rtcEl.srcObject = stream;
    rtcEl.play().catch(() => {});
    document.getElementById("host-self-overlay").hidden = false;
    document.getElementById("stop-share-btn").hidden = false;
    socket.emit("webrtc-host-start", { kind });
    stream.getTracks().forEach((t) => t.addEventListener("ended", () => stopHostingStream()));
  }

  function startHostingFile(file) {
    if (fileStreamVideo) cleanupFileStream();
    const fileVideo = document.createElement("video");
    fileStreamUrl = URL.createObjectURL(file);
    fileVideo.src = fileStreamUrl;
    fileVideo.controls = false;
    fileVideo.muted = true;
    fileVideo.loop = false;
    fileVideo.playsInline = true;
    fileStreamVideo = fileVideo;
    fileVideo.addEventListener("loadedmetadata", () => {
      fileVideo.play().catch(() => {});
      const stream = fileVideo.captureStream
        ? fileVideo.captureStream()
        : (fileVideo.mozCaptureStream && fileVideo.mozCaptureStream());
      if (!stream) {
        flashStatus("Your browser does not support local file streaming.", "error");
        cleanupFileStream();
        return;
      }
      startHostingStream(stream, "file");
    });
    fileVideo.addEventListener("error", () => {
      flashStatus("Could not load that file.", "error");
      cleanupFileStream();
    });
  }

  function cleanupFileStream() {
    if (fileStreamVideo) {
      try { fileStreamVideo.pause(); } catch { /* ignore */ }
      fileStreamVideo.removeAttribute("src");
      try { fileStreamVideo.load(); } catch { /* ignore */ }
      fileStreamVideo = null;
    }
    if (fileStreamUrl) {
      try { URL.revokeObjectURL(fileStreamUrl); } catch { /* ignore */ }
      fileStreamUrl = null;
    }
  }

  function stopHostingStream(silent) {
    if (!isHosting && !localStream) return;
    if (localStream) localStream.getTracks().forEach((t) => t.stop());
    localStream = null;
    isHosting = false;
    hostKind = null;
    teardownPeers();
    rtcEl.srcObject = null;
    rtcEl.hidden = true;
    rtcEl.muted = false;
    document.getElementById("host-self-overlay").hidden = true;
    document.getElementById("stop-share-btn").hidden = true;
    cleanupFileStream();
    if (!silent) socket.emit("webrtc-host-stop");
    hostSocketId = null;
    hostStreamKind = null;
  }

  function createPeer(peerId, isHostSide) {
    let pc = peers.get(peerId);
    if (pc) return pc;
    pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    peers.set(peerId, pc);
    pc.onicecandidate = (e) => {
      if (e.candidate) socket.emit("webrtc-ice", { to: peerId, candidate: e.candidate });
    };
    pc.onconnectionstatechange = () => {
      if (["failed", "closed", "disconnected"].includes(pc.connectionState)) {
        try { pc.close(); } catch { /* ignore */ }
        peers.delete(peerId);
      }
    };
    if (isHostSide && localStream) {
      localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));
    } else {
      pc.ontrack = (e) => {
        rtcEl.srcObject = e.streams[0];
        rtcEl.play().catch(() => {});
      };
    }
    return pc;
  }

  async function requestStreamFromHost(hostId) {
    if (hostId === myId) return;
    try {
      const pc = createPeer(hostId, false);
      const offer = await pc.createOffer({ offerToReceiveVideo: true, offerToReceiveAudio: true });
      await pc.setLocalDescription(offer);
      socket.emit("webrtc-offer", { to: hostId, sdp: pc.localDescription });
    } catch (err) {
      console.warn("requestStreamFromHost failed", err);
      flashStatus("Could not connect to host's stream.", "error");
    }
  }

  function teardownPeers() {
    for (const pc of peers.values()) {
      try { pc.close(); } catch { /* ignore */ }
    }
    peers.clear();
  }

  function loadSource(source, type, time, isPlaying) {
    hideAllPlayers();
    document.getElementById("player-empty").hidden = true;
    if (type === "youtube") mountYouTube(source, time, isPlaying);
    else mountMp4(source, time, isPlaying);
  }

  function hideAllPlayers() {
    mp4El.hidden = true;
    rtcEl.hidden = true;
    document.getElementById("yt-player").hidden = true;
  }

  function mountRtc() {
    hideAllPlayers();
    document.getElementById("player-empty").hidden = true;
    rtcEl.hidden = false;
    playerKind = "rtc";
  }

  function mountMp4(src, time, isPlaying) {
    if (ytSeekPollId) { clearInterval(ytSeekPollId); ytSeekPollId = null; }
    if (ytPlayer) {
      try { ytPlayer.destroy(); } catch { /* ignore */ }
      ytPlayer = null;
    }
    mp4El.hidden = false;
    playerKind = "mp4";
    if (mp4El.src !== src) mp4El.src = src;
    mp4El.currentTime = Math.max(0, time);
    if (isPlaying) mp4El.play().catch(() => promptAutoplay());
    else mp4El.pause();

    mp4El.onplay = () => {
      if (suppress || hostSocketId || !canIControl()) return;
      socket.emit("play", { time: mp4El.currentTime });
    };
    mp4El.onpause = () => {
      if (suppress || hostSocketId || !canIControl()) return;
      if (mp4El.ended) return;
      socket.emit("pause", { time: mp4El.currentTime });
    };
    mp4El.onseeked = () => {
      if (suppress || hostSocketId || !canIControl()) return;
      socket.emit("seek", { time: mp4El.currentTime });
    };
    updatePlayerControls();
  }

  function mountYouTube(videoId, time, isPlaying) {
    document.getElementById("yt-player").hidden = false;
    playerKind = "youtube";
    if (ytSeekPollId) { clearInterval(ytSeekPollId); ytSeekPollId = null; }
    let lastObservedTime = time;
    let lastObservedAt = Date.now();
    const create = () => {
      ytPlayer = new YT.Player("yt-player", {
        videoId,
        playerVars: { autoplay: isPlaying ? 1 : 0, modestbranding: 1, rel: 0, playsinline: 1 },
        events: {
          onReady: (e) => {
            if (time > 0) e.target.seekTo(time, true);
            if (isPlaying) e.target.playVideo();
            else e.target.pauseVideo();
            lastObservedTime = time;
            lastObservedAt = Date.now();
          },
          onStateChange: (e) => {
            if (suppress || hostSocketId || !canIControl()) return;
            const t = e.target.getCurrentTime();
            if (e.data === YT.PlayerState.PLAYING) {
              socket.emit("play", { time: t });
              lastObservedTime = t;
              lastObservedAt = Date.now();
            } else if (e.data === YT.PlayerState.PAUSED) {
              const drift = Math.abs(t - lastObservedTime);
              if (drift > SEEK_THRESHOLD) socket.emit("seek", { time: t });
              else socket.emit("pause", { time: t });
              lastObservedTime = t;
              lastObservedAt = Date.now();
            }
          },
        },
      });
      ytSeekPollId = setInterval(() => {
        if (suppress || hostSocketId || !canIControl()) return;
        if (!ytPlayer || !ytPlayer.getCurrentTime || !ytPlayer.getPlayerState) return;
        const state = ytPlayer.getPlayerState();
        if (state !== YT.PlayerState.PLAYING && state !== YT.PlayerState.PAUSED) return;
        const t = ytPlayer.getCurrentTime();
        const now = Date.now();
        const expected = lastObservedTime + (state === YT.PlayerState.PLAYING ? (now - lastObservedAt) / 1000 : 0);
        if (Math.abs(t - expected) > SEEK_THRESHOLD) socket.emit("seek", { time: t });
        lastObservedTime = t;
        lastObservedAt = now;
      }, 750);
    };
    if (window.YT && window.YT.Player) {
      if (ytPlayer) { try { ytPlayer.destroy(); } catch { /* ignore */ } ytPlayer = null; }
      create();
    } else {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { if (typeof prev === "function") prev(); create(); };
    }
    updatePlayerControls();
  }

  function applyPlay() {
    if (playerKind === "mp4") mp4El.play().catch(() => promptAutoplay());
    else if (playerKind === "youtube" && ytPlayer && ytPlayer.playVideo) ytPlayer.playVideo();
  }
  function promptAutoplay() {
    flashStatus("Tap the player to start playback (browser blocked autoplay).", "warning");
  }
  function applyPause() {
    if (playerKind === "mp4") mp4El.pause();
    else if (playerKind === "youtube" && ytPlayer && ytPlayer.pauseVideo) ytPlayer.pauseVideo();
  }
  function applySeek(time) {
    if (playerKind === "mp4") {
      if (Math.abs(mp4El.currentTime - time) > SEEK_THRESHOLD) mp4El.currentTime = time;
    } else if (playerKind === "youtube" && ytPlayer && ytPlayer.seekTo) {
      const cur = ytPlayer.getCurrentTime ? ytPlayer.getCurrentTime() : 0;
      if (Math.abs(cur - time) > SEEK_THRESHOLD) ytPlayer.seekTo(time, true);
    }
  }

  function parseYouTube(url) {
    try {
      const u = new URL(url);
      if (u.hostname === "youtu.be") return u.pathname.slice(1) || null;
      if (u.hostname.endsWith("youtube.com")) {
        if (u.pathname === "/watch") return u.searchParams.get("v");
        const m = u.pathname.match(/^\/(embed|shorts|live)\/([A-Za-z0-9_-]+)/);
        if (m) return m[2];
      }
    } catch { /* ignore */ }
    return null;
  }

  function appendMessage(msg, mine) {
    const el = document.createElement("div");
    if (msg.type === "sticker") {
      el.className = "msg msg-sticker" + (mine ? " msg-mine" : "");
      const nm = document.createElement("div");
      nm.className = "msg-name";
      nm.textContent = msg.name;
      el.appendChild(nm);
      if (msg.stickerUrl) {
        const im = document.createElement("img");
        im.className = "msg-sticker-img";
        im.src = msg.stickerUrl;
        im.alt = "Sticker";
        el.appendChild(im);
      }
    } else {
      el.className = "msg" + (mine ? " msg-mine" : "");
      const nm = document.createElement("div");
      nm.className = "msg-name";
      nm.textContent = msg.name;
      const body = document.createElement("div");
      body.className = "msg-text";
      body.textContent = msg.text;
      el.appendChild(nm);
      el.appendChild(body);
    }
    chatMessagesEl.appendChild(el);
    chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
  }

  function appendSystemMessage(text) {
    const el = document.createElement("div");
    el.className = "msg msg-system";
    el.textContent = text;
    chatMessagesEl.appendChild(el);
    chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
  }

  let badgeCount = 0;
  const badgeEl = document.getElementById("chat-badge");
  function bumpChatBadge() {
    badgeCount += 1;
    badgeEl.textContent = String(badgeCount);
    badgeEl.hidden = false;
  }
  function clearChatBadge() {
    badgeCount = 0;
    badgeEl.hidden = true;
  }
}
