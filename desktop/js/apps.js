/**
 * ASX Desktop applications — tools inspired by LibreOffice suite + Linux utilities,
 * implemented as web apps (not full LO). Containers = the one public chat, saved in this browser.
 *
 * Multi-AI Convergence: Alice (Matthew Gates), Grok, Claude, Gemini, ChatGPT, and Copilot.
 * Public mirror: https://github.com/aliceinailand/alisonscorpionpublic
 */
import {
  isBlockedUrl,
  isBlockedUrlAsync,
  normalizeNavUrl,
  ensureSafetyListsLoaded,
} from "./blocklist.js?v=20261115sat2";
import {
  listDirAsync,
  openNodeAsync,
  readFileAsync,
  writeFile,
  mkdir,
  parentPath,
  joinPath,
  canWrite,
  isBrowserFsReady,
} from "./fs.js?v=20261027observer2";
import { routeFreeChat } from "./chat-router.js?v=20261127hb1";
import { mountPublicChat } from "./public-chat.js?v=20261027intake1";

import {
  createAccount,
  softDeleteAccount,
  restoreAccount,
  listActiveAccounts,
  listTrashedAccounts,
  getSessionUser,
  setSessionUser,
  daysLeftInTrash,
  randomOtherProfiles,
} from "./accounts.js?v=20260810t250000z";
import {
  getGuestId,
  resolveWhoami,
  ensureGuestSession,
} from "./guest-session.js?v=20260811t140000z";
import {
  openGameWindow,
  mountTicTacToe,
  mountPong,
  mountBlocks,
  mountSnake,
  mountBreakout,
  mountMemory,
  mountMines,
  mountPhysics,
  mountInvaders,
  mountPacman,
} from "./games.js?v=20260815t210000z";
import {
  loadScriptChain,
  MATTER_SOURCES,
  WEBCAM_SOURCES,
  MATTER_CDN_SRI,
  WEBCAM_CDN_SRI,
  EXCELJS_CDN_SRI,
  EXCELJS_CDNJS,
} from "./cdn-load.js?v=20260811t210000z";
import {
  showRebootScreen,
  showLogoutScreen,
  getSessionStart,
  formatDuration,
} from "./shell-chrome.js?v=20260811t140000z";
import {
  sanitizeHtml,
  setSafeHtml,
  escapeHtml,
  ensureDomPurify,
  ASX_TEXT_PURIFY,
} from "./sanitize.js?v=20260810t410000z";
import {
  getUserAboutProfile,
  profileToRows,
  EGJS_AGENT_VERSION,
} from "./user-agent.js?v=20260810t420000z";
import {
  ensureTrackpadScrollCss,
  attachTrackpadScroll,
  streamTextInto,
  streamAgentSteps,
  TSE_VERSION,
} from "./scroll-chrome.js?v=20260810t430000z";
import {
  getPrefs,
  setPrefs,
  setPref,
  resetPrefs,
  WALLPAPERS,
  ACCENTS,
} from "./prefs.js?v=20261115dt4";
import { bindMenubar, pickLocalFiles, fileToDataUrl, showMenu } from "./menus.js?v=20260815t220000z";
import { applyTheme, THEMES } from "./themes.js?v=20260815t210000z";
import {
  colLetters,
  evaluateGrid,
  insertRow,
  deleteRow,
  insertCol,
  deleteCol,
} from "./sheet-calc.js?v=20261027office1";
import {
  documentFileHtml,
  extractDocumentInner,
  sheetPrintHtml,
} from "./office-doc.js?v=20261027office1";
import { openKnowledge } from "./knowledge.js?v=20261116kb1";
import { mountObservatory } from "./dspe-observatory.js?v=20261114dspe2";
import { openLiveBrowser, openStorybook } from "./web-browser.js?v=20261115asxb1";
import {
  SEARCH_ENGINE_SECTION_ID,
  SEARCH_ENGINE_SECTION_LABEL,
  addCustomSearchEngine,
  renderSearchEngineSettingsHtml,
  setDefaultSearchEngine,
} from "./search-engines.js?v=20261115sat1";
import { openUrlDownloader } from "./url-downloader.js?v=20261028dl2";
import {
  openSandbox,
  openSandboxNavigator,
  bindSiteIcon,
  siteLockForApp,
} from "./sandbox-browser.js?v=20261028wiki1";
import { rememberAction } from "./local-memory.js?v=20261028mem1";

/** Alison's public read-only GDrive (messages / downloads for guests). */
export const GDRIVE_PUBLIC_URL =
  "https://drive.google.com/drive/folders/1Qx-z9L8QkcKYF_4CMqEPEdoJkvG1chU6?usp=sharing";
export const GDRIVE_FOLDER_ID = "1Qx-z9L8QkcKYF_4CMqEPEdoJkvG1chU6";

/**
 * Single place window for Computer / Files / Network / Trash / Applications / Drive / Users.
 * Diving into a folder replaces this window instead of stacking new ones.
 */
const EXPLORER_ID = "explorer";

/**
 * @param {import("./wm.js").WindowManager} wm
 * @param {{ title: string, w?: number, h?: number, body: HTMLElement|string, onMount?: Function }} opts
 */
function showExplorer(wm, opts) {
  return wm.open({
    id: EXPLORER_ID,
    title: opts.title,
    w: opts.w ?? 640,
    h: opts.h ?? 440,
    body: opts.body,
    replace: true,
    onMount: opts.onMount,
  });
}

/** Optional Drive API key for live public-folder listing (no OAuth). */
function getGdriveApiKey() {
  try {
    if (typeof window !== "undefined" && window.ASX_GDRIVE_API_KEY) {
      return String(window.ASX_GDRIVE_API_KEY).trim();
    }
    const k = localStorage.getItem("asx-gdrive-api-key");
    return k ? String(k).trim() : "";
  } catch {
    return "";
  }
}

function setGdriveApiKey(key) {
  try {
    const v = String(key || "").trim();
    if (v) localStorage.setItem("asx-gdrive-api-key", v);
    else localStorage.removeItem("asx-gdrive-api-key");
  } catch {
    /* private mode */
  }
}

/**
 * List a publicly shared Drive folder via Drive API v3 + API key (no OAuth).
 * Pure client JS cannot scrape drive.google.com (CORS); API key is required for listing.
 * @returns {Promise<{ files?: object[], error?: string }>}
 */
async function listPublicDriveFolder(folderId, apiKey) {
  if (!apiKey) {
    return {
      error:
        "No API key. Public Drive listing needs a Google Cloud API key with Drive API enabled (Anyone-with-link folders). Set in Settings or localStorage asx-gdrive-api-key.",
    };
  }
  const q = encodeURIComponent(`'${folderId}' in parents and trashed = false`);
  const fields = encodeURIComponent(
    "nextPageToken,files(id,name,mimeType,modifiedTime,size,webViewLink,iconLink)"
  );
  const url =
    `https://www.googleapis.com/drive/v3/files?q=${q}` +
    `&fields=${fields}&pageSize=100&orderBy=folder,name&key=${encodeURIComponent(apiKey)}`;
  try {
    const res = await fetch(url);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg =
        data?.error?.message ||
        `Drive API HTTP ${res.status}` +
          (res.status === 403
            ? " — enable Drive API + restrict key, or folder not public."
            : "");
      return { error: msg };
    }
    return { files: Array.isArray(data.files) ? data.files : [] };
  } catch (e) {
    return { error: e?.message || "Network error talking to Drive API" };
  }
}

/** Resolve Containers product URL for this host layout. */
export function containersUrl() {
  const p = location.pathname;
  if (p.includes("/desktop-os") || p.includes("/desktop/")) {
    // monorepo: website/desktop-os → website/staging
    // public:   /desktop/ → /website/staging/
    if (p.includes("/website/desktop-os")) return "../staging/";
    return "/website/staging/";
  }
  return "/website/staging/";
}

export function registerApps(wm) {
  const open = (id, opts) => {
    const app = APP_CATALOG.find((item) => item.id === id);
    if (app) rememberAction({ kind: "open", name: app.label, ref: app.id });
    return APP_OPENERS[id]?.(wm, opts);
  };
  return { open, catalog: APP_CATALOG, categories: APP_CATEGORIES };
}

/** Apps available in Applications folder + start menu (not all on desktop). */
export const APP_CATALOG = [
  { id: "terminal", label: "Terminal", glyph: "❯" },
  { id: "computer", label: "Computer", glyph: "🖥" },
  { id: "files", label: "Files", glyph: "📁" },
  { id: "browser", label: "ASX Satellite", glyph: "🌐" },
  { id: "knowledge", label: "Knowledge Base", glyph: "📚" },
  { id: "research-lab", label: "Research Lab", glyph: "🔎" },
  {
    id: "storybook",
    label: "The Alice and the Scorpion Framework Storybook",
    glyph: "📖",
  },
  { id: "dspe-observatory", label: "DSPE Observatory", glyph: "📡" },
  { id: "chat", label: "Chat", glyph: "💬" },
  { id: "trash", label: "Trash", glyph: "🗑" },
  { id: "network", label: "Network", glyph: "🖧" },
  { id: "gdrive", label: "GDrive", glyph: "☁" },
  { id: "youtube", label: "YouTube", glyph: "▶" },
  { id: "users", label: "Users", glyph: "👥" },
  { id: "applications", label: "Applications", glyph: "📦" },
  { id: "agent-asx", label: "Agent", glyph: "α" },
  { id: "containers", label: "Containers", glyph: "📦" },
  { id: "honeybee", label: "Honey Bee Business Engine", glyph: "🐝" },
  { id: "calculator", label: "Calculator", glyph: "🧮" },
  { id: "catfish-index", label: "Catfish Index", glyph: "🐟" },
  { id: "notepad", label: "Notepad", glyph: "📝" },
  { id: "quill", label: "Document", glyph: "🪶" },
  { id: "sticky", label: "Sticky Notes", glyph: "📌" },
  { id: "sheet", label: "Spreadsheet", glyph: "📊" },
  { id: "impress", label: "Impress", glyph: "◈" },
  { id: "mindmap", label: "Mind Map", glyph: "🕸" },
  { id: "image", label: "Image Viewer", glyph: "🖼" },
  { id: "pdf", label: "PDF Reader", glyph: "📕" },
  { id: "video", label: "Video Player", glyph: "🎬" },
  { id: "monaco", label: "Monaco", glyph: "💻" },
  { id: "jsfile", label: "JsFile", glyph: "📎" },
  { id: "about", label: "About", glyph: "ℹ" },
  { id: "settings", label: "Settings", glyph: "⚙" },
  { id: "github", label: "GitHub", glyph: "⌥" },
  { id: "wikipedia", label: "Wikipedia", glyph: "W" },
  { id: "sandbox-navigator", label: "Sandbox Navigator", glyph: "▣" },
  { id: "url-downloader", label: "URL Downloader", glyph: "⬇" },
  { id: "todo", label: "Todo", glyph: "☑" },
  { id: "games", label: "Games", glyph: "🎮" },
  { id: "invaders", label: "Space Invaders", glyph: "👾" },
  { id: "pacman", label: "Pac-Man", glyph: "ᗧ" },
  { id: "tic-tac-toe", label: "Tic Tac Toe", glyph: "✕" },
  { id: "pong", label: "Ping Pong", glyph: "🏓" },
  { id: "blocks", label: "Blocks", glyph: "▦" },
  { id: "snake", label: "Snake", glyph: "〰" },
  { id: "breakout", label: "Breakout", glyph: "▣" },
  { id: "memory", label: "Memory", glyph: "🃏" },
  { id: "mines", label: "Mines", glyph: "⚑" },
  { id: "physics", label: "Physics", glyph: "⚛" },
  { id: "camera", label: "Camera", glyph: "📷" },
];

/** Category folders inside Applications (desktop stays clean). */
export const APP_CATEGORIES = [
  {
    id: "system",
    label: "System",
    glyph: "⚙",
    apps: ["terminal", "computer", "files", "settings", "about", "users"],
  },
  {
    id: "internet",
    label: "Internet",
    glyph: "🌐",
    apps: ["browser", "network", "gdrive", "youtube", "github", "wikipedia", "sandbox-navigator", "url-downloader"],
  },
  {
    id: "office",
    label: "Office",
    glyph: "📊",
    apps: ["quill", "notepad", "sticky", "sheet", "impress", "mindmap", "todo", "pdf"],
  },
  {
    id: "media",
    label: "Media",
    glyph: "🎬",
    apps: ["image", "video", "youtube", "camera"],
  },
  {
    id: "programming",
    label: "Programming",
    glyph: "⌘",
    apps: ["monaco", "terminal", "jsfile"],
  },
  {
    id: "asx",
    label: "ASX",
    glyph: "🦂",
    apps: [
      "knowledge",
      "research-lab",
      "storybook",
      "dspe-observatory",
      "containers",
      "honeybee",
      "agent-asx",
      "chat",
    ],
  },
  {
    id: "utils",
    label: "Utilities",
    glyph: "🔧",
    apps: ["calculator", "catfish-index", "jsfile", "url-downloader"],
  },
  {
    id: "games",
    label: "Games",
    glyph: "🎮",
    apps: [
      "games",
      "invaders",
      "pacman",
      "pong",
      "tic-tac-toe",
      "blocks",
      "snake",
      "breakout",
      "memory",
      "mines",
      "physics",
    ],
  },
];

const APP_OPENERS = {
  terminal: openTerminal,
  computer: openComputer,
  files: openFiles,
  browser: openLiveBrowser,
  knowledge: openKnowledge,
  "research-lab": openResearchLab,
  storybook: openStorybook,
  "dspe-observatory": openDspeObservatory,
  chat: openChat,
  trash: openTrash,
  network: openNetwork,
  gdrive: openGDrive,
  youtube: openYoutubeSandbox,
  users: openUsers,
  applications: openApplications,
  "agent-asx": openAgentAsx,
  containers: openContainers,
  honeybee: openHoneybee,
  calculator: openCalculator,
  "catfish-index": openCatfishIndex,
  notepad: openNotepad,
  quill: openQuill,
  sticky: openSticky,
  sheet: openSheet,
  impress: openImpress,
  mindmap: openMindmap,
  image: openImage,
  pdf: openPdf,
  video: openVideo,
  monaco: openMonaco,
  jsfile: openJsFile,
  about: openAbout,
  settings: openSettings,
  github: openGithub,
  wikipedia: openWikipedia,
  "sandbox-navigator": openSandboxNavigator,
  "url-downloader": openUrlDownloader,
  todo: openTodo,
  games: openGamesFolder,
  invaders: openInvaders,
  pacman: openPacman,
  "tic-tac-toe": openTicTacToe,
  pong: openPong,
  blocks: openBlocks,
  snake: openSnake,
  breakout: openBreakout,
  memory: openMemory,
  mines: openMines,
  physics: openPhysics,
  camera: openCamera,
};

function accessDenied(wm, path, detail, opts = {}) {
  // Linux-style error (PCManFM / GIO): "Error opening directory …: Permission denied"
  const p = path || "";
  const isDir =
    opts.isDir != null
      ? opts.isDir
      : !/\.[a-z0-9]+$/i.test(p.split("/").pop() || "");
  const lead = isDir
    ? `Error opening directory "${p}": Permission denied`
    : `Error opening file "${p}": Permission denied`;
  const icon = opts.warn ? "⚠" : "🔒";
  wm.open({
    id: `eaccess-${Date.now()}`,
    title: "Permission denied",
    w: 460,
    h: 280,
    body: `<div class="modal-error">
      <div class="big ${opts.warn ? "warn" : ""}">${icon}</div>
      <div class="msg" style="color:var(--fail)">You do not have permission to view this file.</div>
      <div class="sub" style="margin-top:10px;text-align:left;font-family:var(--mono,monospace);font-size:12px;color:var(--text)">${escapeHtml(
        lead
      )}</div>
      <p class="sub" style="margin-top:14px;text-align:left">${escapeHtml(
        detail ||
          "You do not have the permissions necessary to view the contents of this location.\n\nOnly the administrator (Alison Scorpion / ASX) may open this path. You are a guest on her desktop."
      ).replace(/\n/g, "<br/>")}</p>
    </div>`,
  });
}

/* ── Terminal ─────────────────────────────────────────────── */
function openTerminal(wm, opts = {}) {
  const agentMode = !!opts.agentMode;
  const winId = opts.id || (agentMode ? "agent-asx" : "terminal");
  const title = opts.title || (agentMode ? "Agent α — Terminal" : "ASX Terminal");
  const wrap = document.createElement("div");
  wrap.className = "term" + (agentMode ? " term-agent" : "");
  wrap.innerHTML = `
    <div class="term-out"></div>
    <div class="term-in">
      <span class="prompt">${agentMode ? "agent@asx ›" : "guest@asx:~$"}</span>
      <input type="text" spellcheck="false" autocomplete="off" aria-label="Terminal input" />
    </div>`;
  const out = wrap.querySelector(".term-out");
  const input = wrap.querySelector("input");
  const lines = agentMode
    ? [
        "Agent α — desktop actions [free demo]",
        "DIM:Unlike Chat (Q&A only), Agent can open apps and navigate.",
        "DIM:Try: open settings | open browser | navigate to github.com | open youtube | help",
        "DIM:Downloadable full Agent later. Complex multi-step AI still needs an account.",
        "",
      ]
    : [
        "ASX Terminal [guest session]",
        "(c) Alison Scorpion Desktop — you are using her workstation.",
        'Type "help" for available commands.',
        "",
      ];
  // P6/P7: batch terminal repaints to one frame (adaptive path — avoid N layouts per cmd)
  let paintScheduled = false;
  const paintNow = () => {
    setSafeHtml(
      out,
      lines
        .map((l) => {
          if (l.startsWith("ERR:")) return `<span class="err">${escapeHtml(l.slice(4))}</span>`;
          if (l.startsWith("OK:")) return `<span class="ok">${escapeHtml(l.slice(3))}</span>`;
          if (l.startsWith("DIM:")) return `<span class="dim">${escapeHtml(l.slice(4))}</span>`;
          return escapeHtml(l);
        })
        .join("\n")
    );
    out.scrollTop = out.scrollHeight;
  };
  const paint = () => {
    if (paintScheduled) return;
    paintScheduled = true;
    requestAnimationFrame(() => {
      paintScheduled = false;
      paintNow();
    });
  };
  paintNow();

  let cwd = "/home/guest";
  const run = (cmd) => {
    const raw = cmd.trim();
    lines.push(
      agentMode ? `agent@asx › ${raw}` : `guest@asx:${cwd}$ ${raw}`
    );
    if (!raw) return paint();
    const [base, ...rest] = raw.split(/\s+/);
    const arg = rest.join(" ");
    if (agentMode) {
      const acted = runAgentAction(wm, raw, lines);
      if (acted) return paint();
      if (!["help", "clear", "whoami", "status", "about", "date", "echo"].includes(base)) {
        lines.push(
          `DIM:Agent α · no matching action. Try: open settings | open browser | navigate to github.com | open youtube | open drive | open chat | help`
        );
        return paint();
      }
    }
    switch (base) {
      case "help":
        lines.push(
          agentMode
            ? "DIM:help status whoami about clear date echo — free text is chat until agent tools ship"
            : "DIM:help contact chat open <app> ls cd pwd cat touch mkdir write rm date whoami id uname hostname uptime history clear echo reboot logout exit neofetch asxfetch containers honeybee github games"
        );
        break;
      case "contact":
        lines.push("OK:Alison Scorpion · https://alisonscorpion.com");
        lines.push("DIM:Public code: https://github.com/aliceinailand/alisonscorpionpublic");
        lines.push("DIM:Open Chat (chat) or Agent for interactive help.");
        break;
      case "chat":
        openChat(wm);
        lines.push("OK:opened Chat");
        break;
      case "github":
        openGithub(wm);
        lines.push("OK:opened GitHub (public repo)");
        break;
      case "games":
        openGamesFolder(wm);
        lines.push("OK:opened Games");
        break;
      case "id":
        lines.push(`uid=${resolveWhoami(getSessionUser())} gid=guest groups=asx-guest`);
        break;
      case "hostname":
        lines.push("asx-desktop");
        break;
      case "uptime":
        try {
          const ms = Date.now() - getSessionStart();
          lines.push(`up ${formatDuration(ms)} (this guest session)`);
        } catch {
          lines.push("up ?");
        }
        break;
      case "history":
        lines.push("DIM:(session history not persisted — use ↑ in a future build)");
        break;
      case "reboot":
      case "restart":
        lines.push("OK:Rebooting ASX Desktop…");
        paint();
        setTimeout(() => showRebootScreen(), 400);
        return;
      case "logout":
      case "exit":
      case "logoff":
        lines.push("OK:Logging out…");
        paint();
        setTimeout(() => showLogoutScreen(), 400);
        return;
      case "neofetch":
      case "asxfetch":
        lines.push("          🦂");
        lines.push("  guest@asx-desktop");
        lines.push("  ----------------");
        lines.push(`  User:     ${resolveWhoami(getSessionUser())}`);
        lines.push("  OS:       ASX-Linux (guest illusion)");
        lines.push("  Shell:    asx-term");
        lines.push("  Desktop:  Alison Scorpion Three.js + DOM");
        lines.push("  Repo:     github.com/aliceinailand/alisonscorpionpublic");
        lines.push("  Note:     Free face · Construct is the kitchen");
        break;
      case "status":
        lines.push("OK:Agent α online · guest session · verification-first · no seal required for chat");
        break;
      case "about":
        lines.push(
          agentMode
            ? "Agent α — terminal chat surface on Alison Scorpion's desktop."
            : "ASX OS Desktop — verification-first guest environment on Alison Scorpion's workstation."
        );
        break;
      case "clear":
        lines.length = 0;
        break;
      case "date":
        lines.push(new Date().toString());
        break;
      case "whoami":
        lines.push(resolveWhoami(getSessionUser()));
        break;
      case "uname":
        lines.push("ASX-Linux asx-desktop 1.0 x86_64 GNU/Linux (guest)");
        break;
      case "pwd":
        lines.push(cwd);
        break;
      case "echo":
        lines.push(arg);
        break;
      case "ls": {
        const target = arg ? (arg.startsWith("/") ? arg : joinPath(cwd, arg)) : cwd;
        listDirAsync(target).then((r) => {
          if (r.error) lines.push("ERR:" + r.message);
          else
            lines.push(
              r.entries.map((e) => (e.type === "dir" ? e.name + "/" : e.name)).join("  ") ||
                "DIM:(empty)"
            );
          paint();
        });
        return paint();
      }
      case "cd": {
        const target = !arg ? "/home/guest" : arg.startsWith("/") ? arg : joinPath(cwd, arg);
        const path = arg === ".." ? parentPath(cwd) : arg === "." ? cwd : target;
        openNodeAsync(path).then((r) => {
          if (r.error === "EACCES") {
            lines.push("ERR:ACCESS DENIED — administrator only: " + path);
            accessDenied(wm, path, r.detail);
          } else if (r.error) lines.push("ERR:" + r.message);
          else if (r.node?.type !== "dir") lines.push("ERR:Not a directory");
          else cwd = path;
          paint();
        });
        return paint();
      }
      case "cat": {
        if (!arg) {
          lines.push("ERR:usage: cat <file>");
          break;
        }
        const path = arg.startsWith("/") ? arg : joinPath(cwd, arg);
        readFileAsync(path).then((r) => {
          if (r.error === "EACCES") {
            lines.push("ERR:ACCESS DENIED");
            accessDenied(wm, path, r.detail);
          } else if (r.error) lines.push("ERR:" + r.message);
          else lines.push(r.content);
          paint();
        });
        return paint();
      }
      case "touch": {
        if (!arg) {
          lines.push("ERR:usage: touch <file>");
          break;
        }
        const path = arg.startsWith("/") ? arg : joinPath(cwd, arg);
        writeFile(path, "").then((r) => {
          if (r.error) lines.push("ERR:" + (r.message || r.error));
          else lines.push("OK:touched " + path + (isBrowserFsReady() ? " (BrowserFS)" : ""));
          paint();
        });
        return paint();
      }
      case "mkdir": {
        if (!arg) {
          lines.push("ERR:usage: mkdir <dir>");
          break;
        }
        const path = arg.startsWith("/") ? arg : joinPath(cwd, arg);
        mkdir(path).then((r) => {
          if (r.error) lines.push("ERR:" + (r.message || r.error));
          else lines.push("OK:mkdir " + path);
          paint();
        });
        return paint();
      }
      case "write":
      case "save": {
        // write path << text  OR  write path text…
        const sp = arg.indexOf(" ");
        if (sp < 0) {
          lines.push("ERR:usage: write <file> <text>");
          break;
        }
        const path = (arg.slice(0, sp).startsWith("/")
          ? arg.slice(0, sp)
          : joinPath(cwd, arg.slice(0, sp)));
        const text = arg.slice(sp + 1);
        writeFile(path, text + (text.endsWith("\n") ? "" : "\n")).then((r) => {
          if (r.error) lines.push("ERR:" + (r.message || r.error));
          else lines.push("OK:wrote " + path);
          paint();
        });
        return paint();
      }
      case "open": {
        const target = (arg || "").trim().toLowerCase();
        if (!target) {
          lines.push("ERR:usage: open <app|url>  e.g. open terminal | open github | open https://example.com");
          break;
        }
        if (/^https?:\/\//i.test(arg.trim()) || target.includes(".")) {
          const url = /^https?:\/\//i.test(arg.trim()) ? arg.trim() : "https://" + arg.trim();
          if (/github\.com|wikipedia\.(org|com)|youtube\.com/i.test(url)) {
            openSandbox(wm, { url });
            lines.push("OK:opened sandbox → " + url);
          } else {
            openBrowser(wm, { initialUrl: url });
            lines.push("OK:opened browser → " + url);
          }
          break;
        }
        const map = {
          terminal: () => openTerminal(wm),
          files: () => openFiles(wm),
          browser: () => openBrowser(wm),
          chat: () => openChat(wm),
          settings: () => openSettings(wm),
          applications: () => openApplications(wm),
          containers: () => openContainers(wm),
          honeybee: () => openHoneybee(wm),
          github: () => openGithub(wm),
          wikipedia: () => openWikipedia(wm),
          youtube: () => openYoutubeSandbox(wm),
          sandbox: () => openSandboxNavigator(wm),
          navigator: () => openSandboxNavigator(wm),
          downloader: () => openUrlDownloader(wm),
          "url-downloader": () => openUrlDownloader(wm),
          games: () => openGamesFolder(wm),
          calculator: () => openCalculator(wm),
          catfish: () => openCatfishIndex(wm),
          "catfish-index": () => openCatfishIndex(wm),
          notepad: () => openNotepad(wm),
          todo: () => openTodo(wm),
          mindmap: () => openMindmap(wm),
          agent: () => openAgentAsx(wm),
          "agent-asx": () => openAgentAsx(wm),
          "tic-tac-toe": () => openTicTacToe(wm),
          pong: () => openPong(wm),
          blocks: () => openBlocks(wm),
          snake: () => openSnake(wm),
          breakout: () => openBreakout(wm),
          memory: () => openMemory(wm),
          mines: () => openMines(wm),
          physics: () => openPhysics(wm),
          camera: () => openCamera(wm),
          sheet: () => openSheet(wm),
        };
        if (map[target]) {
          map[target]();
          lines.push("OK:opened " + target);
        } else {
          lines.push("ERR:unknown app: " + target + " — try: open games | open github | open terminal");
        }
        break;
      }
      case "containers":
        openContainers(wm);
        lines.push("OK:opened Containers");
        break;
      case "honeybee":
        openHoneybee(wm);
        lines.push("OK:opened honeybee");
        break;
      default:
        lines.push(`ERR:command not found: ${base}. Type help`);
    }
    paint();
  };

  wm.open({
    id: winId,
    title,
    w: 680,
    h: 420,
    body: wrap,
    onMount: (body) => {
      // LeoAI: mobile keyboards need focus inside/near trusted touch; re-focus on pointerdown
      const focusIn = () => {
        try {
          input.focus({ preventScroll: true });
        } catch {
          input.focus();
        }
      };
      focusIn();
      body.addEventListener("pointerdown", focusIn, { passive: true });
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          if (e.isComposing || e.keyCode === 229) return;
          run(input.value);
          input.value = "";
        }
      });
    },
  });
}

/**
 * Agent α — desktop actions (open apps, navigate). Free demo of a real agent.
 * Chat is Q&A only; Agent *does* things on the desktop.
 */
function runAgentAction(wm, raw, lines) {
  const q = String(raw || "").trim();
  const lower = q.toLowerCase();

  const goUrl = (url) => {
    openBrowser(wm, { title: "ASX Satellite", initialUrl: url });
    lines.push(`OK:navigating ASX Satellite → ${url}`);
    return true;
  };

  if (/^help\b/i.test(q)) {
    lines.push(
      "DIM:Agent actions: open settings | open browser | open files | open terminal | open youtube | open drive | open chat | open honeybee | open applications | navigate to <url> | go to github.com"
    );
    lines.push(
      "DIM:Full downloadable Agent later. Free Chat = Q&A only (no actions)."
    );
    return true;
  }
  if (/open\s+settings/i.test(q)) {
    openSettings(wm);
    lines.push("OK:opened Settings");
    return true;
  }
  if (/open\s+browser|open\s+internet/i.test(q)) {
    openBrowser(wm);
    lines.push("OK:opened ASX Satellite");
    return true;
  }
  if (/open\s+files|open\s+file\s*manager/i.test(q)) {
    openFiles(wm);
    lines.push("OK:opened Files");
    return true;
  }
  if (/open\s+terminal/i.test(q)) {
    openTerminal(wm);
    lines.push("OK:opened Terminal");
    return true;
  }
  if (/open\s+youtube/i.test(q)) {
    openYoutubeSandbox(wm);
    lines.push("OK:opened YouTube sandbox");
    return true;
  }
  if (/open\s+drive|open\s+gdrive|open\s+google\s*drive/i.test(q)) {
    openGDrive(wm);
    lines.push("OK:opened Alison Drive");
    return true;
  }
  if (/open\s+chat/i.test(q)) {
    openChat(wm);
    lines.push("OK:opened Chat (Q&A — no desktop actions)");
    return true;
  }
  if (/open\s+applications|open\s+apps/i.test(q)) {
    openApplications(wm);
    lines.push("OK:opened Applications");
    return true;
  }
  if (/open\s+network/i.test(q)) {
    openNetwork(wm);
    lines.push("OK:opened Network");
    return true;
  }
  if (/open\s+users|sign\s*up|create\s+account/i.test(q)) {
    openUsers(wm);
    lines.push("OK:opened Users (Add = sign up)");
    return true;
  }
  if (/open\s+containers/i.test(q)) {
    openContainers(wm);
    lines.push("OK:opened Containers");
    return true;
  }
  if (/honey\s*bee|honeybee|ai frank|ai bee|\bfrank\b.*\bbee\b/i.test(q)) {
    openHoneybee(wm);
    lines.push("OK:ASX is loading the Honey Bee Business Engine");
    lines.push("DIM:You still talk to Alison Scorpion. The Honey Bee Business Engine runs as her business layer.");
    return true;
  }
  if (/open\s+trash/i.test(q)) {
    openTrash(wm);
    lines.push("OK:opened Trash");
    return true;
  }

  const nav =
    q.match(/navigate\s+to\s+(\S+)/i) ||
    q.match(/go\s+to\s+(\S+)/i) ||
    q.match(/open\s+(https?:\/\/\S+)/i);
  if (nav) {
    let target = nav[1].replace(/[.,)]+$/, "");
    if (!/^https?:\/\//i.test(target) && target.includes(".")) {
      target = "https://" + target;
    }
    if (/github\.com/i.test(target) || /^github$/i.test(target)) {
      openGithub(wm);
      lines.push("OK:opened GitHub sandbox");
      return true;
    }
    if (/wikipedia\.(org|com)/i.test(target) || /^wikipedia$/i.test(target)) {
      openSandbox(wm, { title: "Wikipedia sandbox", url: /^https?:\/\//i.test(target) ? target : "https://www.wikipedia.org/" });
      lines.push("OK:opened Wikipedia sandbox");
      return true;
    }
    if (/youtube\.com/i.test(target) || /^youtube$/i.test(target)) {
      openYoutubeSandbox(wm);
      lines.push("OK:opened YouTube sandbox");
      return true;
    }
    return goUrl(normalizeNavUrl(target));
  }
  if (/github\.com|go\s+to\s+github/i.test(lower)) {
    openGithub(wm);
    lines.push("OK:opened GitHub sandbox");
    return true;
  }
  if (/open\s+(the\s+)?sandbox|sandbox navigator/i.test(lower)) {
    openSandboxNavigator(wm);
    lines.push("OK:opened Sandbox Navigator");
    return true;
  }
  if (/wikipedia/i.test(lower)) {
    openWikipedia(wm);
    lines.push("OK:opened Wikipedia sandbox");
    return true;
  }
  if (/open\s+(the\s+)?(url\s+)?downloader/i.test(lower)) {
    openUrlDownloader(wm);
    lines.push("OK:opened URL Downloader");
    return true;
  }
  if (/youtube\.com|go\s+to\s+youtube/i.test(lower)) {
    openYoutubeSandbox(wm);
    lines.push("OK:opened YouTube sandbox");
    return true;
  }
  return false;
}

/**
 * Agent α — ChatGPT-like surface: ASX “scrolls through” steps, then replies.
 * Uses trackpad-style scroll chrome (cdnjs CSS + vanilla emulator).
 */
function openAgentAsx(wm) {
  const root = document.createElement("div");
  root.className = "agent-app";
  root.innerHTML = `
    <div class="agent-header">
      <div class="agent-id">
        <span class="agent-avatar" aria-hidden="true">α</span>
        <div>
          <div class="agent-name">Agent <span class="dim">on Alison Scorpion’s desktop</span></div>
          <div class="agent-status dim" data-agent-status>Ready · open apps · navigate · free demo</div>
        </div>
      </div>
    </div>
    <div class="agent-scroll tse-scrollable asx-tse" data-agent-scroll>
      <div class="tse-content agent-stream" data-agent-stream></div>
    </div>
    <div class="agent-composer">
      <input type="text" class="agent-input" placeholder="Message Agent… e.g. open settings · navigate to github.com" aria-label="Agent message" />
      <button type="button" class="agent-send primary" data-agent-send>Send</button>
    </div>
    <p class="agent-foot dim">Trackpad scroll · tse ${TSE_VERSION} · Chat = Q&amp;A only · Agent can act</p>`;

  const stream = root.querySelector("[data-agent-stream]");
  const statusEl = root.querySelector("[data-agent-status]");
  const input = root.querySelector(".agent-input");
  const sendBtn = root.querySelector("[data-agent-send]");
  /** @type {ReturnType<typeof attachTrackpadScroll>|null} */
  let tse = null;
  let busy = false;

  const setStatus = (s) => {
    if (statusEl) statusEl.textContent = s;
  };

  const appendBubble = (role, text, { stream: doStream = false, cls = "" } = {}) => {
    const wrap = document.createElement("div");
    wrap.className = `agent-msg agent-msg-${role} ${cls}`.trim();
    const who = document.createElement("div");
    who.className = "agent-msg-who";
    who.textContent = role === "user" ? "You" : role === "system" ? "System" : "ASX Agent";
    const body = document.createElement("div");
    body.className = "agent-msg-body";
    wrap.appendChild(who);
    wrap.appendChild(body);
    stream.appendChild(wrap);
    tse?.recalculate();
    tse?.scrollToBottom(false);

    if (doStream && role === "asx") {
      return streamTextInto(tse, body, text, { cps: 2 }).then(() => wrap);
    }
    body.textContent = text;
    tse?.scrollToBottom(true);
    return Promise.resolve(wrap);
  };

  const runAgentMessage = async (raw) => {
    if (busy) return;
    const msg = String(raw || "").trim();
    if (!msg) return;
    busy = true;
    sendBtn.disabled = true;
    input.value = "";
    await appendBubble("user", msg);
    setStatus("ASX is scrolling through context…");

    // Simulated “reading” trail (ChatGPT-like activity)
    const stepsHost = document.createElement("div");
    stepsHost.className = "agent-steps";
    stream.appendChild(stepsHost);
    tse?.scrollToBottom(false);
    const steps = [
      "· scanning guest desktop surface…",
      "· checking free-demo action map…",
      `· interpreting: “${msg.slice(0, 48)}${msg.length > 48 ? "…" : ""}”`,
      "· preparing response…",
    ];
    await streamAgentSteps(tse, stepsHost, steps, { delayMs: 160 });

    const lines = [];
    const acted = runAgentAction(wm, msg, lines);
    let reply;
    if (acted) {
      const ok = lines.filter((l) => l.startsWith("OK:")).map((l) => l.slice(3));
      const dim = lines.filter((l) => l.startsWith("DIM:")).map((l) => l.slice(4));
      reply =
        (ok.length ? ok.join(" · ") : "") +
        (dim.length ? (ok.length ? "\n" : "") + dim.join("\n") : "") ||
        "Done.";
      setStatus("Action complete");
    } else {
      const lower = msg.toLowerCase();
      if (/^help\b/.test(lower) || lower === "?") {
        reply =
          "I can open apps and navigate on this free demo.\n" +
          "Try: open settings · open browser · open files · open youtube · open drive · navigate to github.com · help";
      } else if (/who are you|what are you|about/.test(lower)) {
        reply =
          "I’m Agent α on Alison Scorpion’s desktop — a free demo of desktop actions (not full multi-step AI). Chat is Q&A only; I can open windows.";
      } else {
        reply =
          "No matching action. Try “open settings”, “open browser”, or “navigate to github.com”. Full Agent later; advanced reasoning needs an account.";
      }
      setStatus("Ready");
    }

    stepsHost.remove();
    setStatus("ASX is writing…");
    await appendBubble("asx", reply, { stream: true });
    setStatus("Ready · open apps · navigate · free demo");
    busy = false;
    sendBtn.disabled = false;
    input.focus();
  };

  // Seed welcome
  wm.open({
    id: "agent-asx",
    title: "Agent",
    w: 560,
    h: 520,
    body: root,
    onMount: async () => {
      await ensureTrackpadScrollCss();
      const scrollHost = root.querySelector("[data-agent-scroll]");
      tse = attachTrackpadScroll(scrollHost, { autoHide: true, className: "agent-tse" });
      await appendBubble(
        "asx",
        "Agent α free demo on Alison’s desktop. Ask me to open apps or navigate — I’ll scroll through the steps like a real agent, then act.",
        { stream: true }
      );
      input.focus();
      sendBtn.addEventListener("click", () => runAgentMessage(input.value));
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          if (e.isComposing || e.keyCode === 229) return;
          runAgentMessage(input.value);
        }
      });
    },
    onClose: () => {
      tse?.destroy();
      tse = null;
    },
  });
}

/**
 * Unified folder chrome for every location window.
 * Template: [↑] scheme:///path ………… hint
 * Used by Computer, Files, Network, Trash, Applications, Users, Drive.
 */
function schemeUri(scheme, path = "") {
  const s = String(scheme || "files").replace(/:\/\/*$/, "");
  let p = String(path || "");
  if (p === "/" || p === "") return `${s}:///`;
  p = p.replace(/^\/+/, "");
  return `${s}:///${p}`;
}

/**
 * @param {{ uri?: string, hint?: string, foot?: string, bodyClass?: string, extraClass?: string, onUp?: () => void, upEnabled?: boolean }} opts
 */
function attachExplorerMenus(chrome, wm, getHandlers) {
  const bar = document.createElement("div");
  const handlers = () => (typeof getHandlers === "function" ? getHandlers() : getHandlers) || {};
  bindMenubar(bar, {
    File: () => {
      const h = handlers();
      return [
        { label: "New File…", kbd: "Ctrl+N", disabled: !h.canWrite, action: () => h.newFile?.() },
        { label: "New Folder…", disabled: !h.canWrite, action: () => h.newDir?.() },
        { sep: true },
        {
          label: "Import from this device…",
          action: () => h.importLocal?.(),
        },
        { sep: true },
        { label: "Close Window", action: () => wm.close?.("explorer") },
      ];
    },
    Edit: () => {
      const h = handlers();
      return [
        { label: "Select All", disabled: !h.selectAll, action: () => h.selectAll?.() },
        { label: "Refresh", action: () => h.refresh?.() },
      ];
    },
    View: () => {
      const h = handlers();
      const view = h.view || getPrefs().filesView;
      return [
        {
          label: "Icons",
          checked: view === "icons",
          action: () => h.setView?.("icons"),
        },
        {
          label: "List",
          checked: view === "list",
          action: () => h.setView?.("list"),
        },
      ];
    },
    Go: () => [
      { label: "Computer", action: () => openComputer(wm) },
      { label: "Guest Home", action: () => openFiles(wm, { startPath: "/home/guest" }) },
      { label: "Alison", action: () => openFiles(wm, { startPath: "/home/alisonscorpion" }) },
      { label: "File System", action: () => openFiles(wm, { startPath: "/" }) },
      { sep: true },
      { label: "Applications", action: () => openApplications(wm) },
      { label: "Games", action: () => openGamesFolder(wm) },
      { label: "Trash", action: () => openTrash(wm) },
      { label: "Network", action: () => openNetwork(wm) },
      { label: "GDrive", action: () => openGDrive(wm) },
    ],
    Bookmarks: () => [
      { label: "Guest Home", action: () => openFiles(wm, { startPath: "/home/guest" }) },
      { label: "Applications", action: () => openApplications(wm) },
      { label: "Computer", action: () => openComputer(wm) },
    ],
    Tools: () => [
      { label: "Open Terminal", action: () => openTerminal(wm) },
      { label: "Settings", action: () => openSettings(wm) },
    ],
    Help: () => [
      {
        label: "About this folder",
        action: () =>
          window.alert(
            "ASX Files — guest virtual filesystem.\n/home/guest is writable (BrowserFS).\nAdmin paths are read-only. This is not the host disk."
          ),
      },
      { label: "About ASX", action: () => openAbout(wm) },
    ],
  });
  chrome.root.insertBefore(bar, chrome.root.firstChild);
  chrome.menubar = bar;
}

function makeFolderChrome(opts = {}) {
  const root = document.createElement("div");
  root.className = "folder-view" + (opts.extraClass ? ` ${opts.extraClass}` : "");
  root.innerHTML = `
    <div class="folder-bar" role="navigation" aria-label="Location">
      <button type="button" class="folder-up" title="Up" aria-label="Up">↑</button>
      <span class="folder-uri" title="Location"></span>
      <span class="folder-hint"></span>
    </div>
    <div class="folder-body ${opts.bodyClass || "folder-grid"}"></div>
    ${opts.foot != null ? `<p class="folder-foot"></p>` : ""}`;
  const up = root.querySelector(".folder-up");
  const uri = root.querySelector(".folder-uri");
  const hint = root.querySelector(".folder-hint");
  const body = root.querySelector(".folder-body");
  const foot = root.querySelector(".folder-foot");
  uri.textContent = opts.uri || "files:///";
  if (opts.hint) hint.textContent = opts.hint;
  if (foot && opts.foot) foot.textContent = opts.foot;
  up.disabled = opts.upEnabled === false;
  up.addEventListener("click", () => {
    if (!up.disabled && typeof opts.onUp === "function") opts.onUp();
  });
  return {
    root,
    up,
    uri,
    hint,
    body,
    foot,
    setUri(s) {
      uri.textContent = s;
    },
    setHint(s) {
      hint.textContent = s || "";
    },
    setFoot(s) {
      if (foot) foot.textContent = s || "";
    },
    setUpEnabled(on) {
      up.disabled = !on;
    },
  };
}

/** Tile button for grid folder views (Computer, Network, Applications). */
function appendPlaceTile(grid, { glyph, label, sub, action, selectOnClick = true, siteLock = "" }) {
  const el = document.createElement("button");
  el.type = "button";
  el.className = "place-tile";
  el.innerHTML = `<span class="g">${glyph}</span><span class="n">${escapeHtml(
    label
  )}</span><span class="s">${escapeHtml(sub || "")}</span>`;
  if (siteLock) {
    const mark = el.querySelector(".g");
    if (mark) bindSiteIcon(mark, siteLock);
  }
  const go = () => action?.();
  el.addEventListener("dblclick", go);
  el.addEventListener("click", () => {
    if (matchMedia("(pointer: coarse)").matches) go();
    else if (selectOnClick) {
      grid.querySelectorAll(".place-tile").forEach((t) => t.classList.remove("sel"));
      el.classList.add("sel");
    }
  });
  grid.appendChild(el);
  return el;
}

/* ── Computer (places root — same chrome as all folders) ─── */
function openComputer(wm) {
  const chrome = makeFolderChrome({
    uri: schemeUri("computer"),
    hint: "Alison's machine · guest view",
    upEnabled: false,
    bodyClass: "folder-grid",
  });
  attachExplorerMenus(chrome, wm, () => ({
    canWrite: false,
    refresh: () => openComputer(wm),
    view: "icons",
  }));
  const grid = chrome.body;
  // Trash is desktop-only — not inside Computer
  const items = [
    {
      glyph: "🏠",
      label: "Alison",
      sub: "/home/alisonscorpion",
      action: () => openFiles(wm, { startPath: "/home/alisonscorpion" }),
    },
    {
      glyph: "👤",
      label: "Guest Home",
      sub: "/home/guest",
      action: () => openFiles(wm, { startPath: "/home/guest" }),
    },
    {
      glyph: "💿",
      label: "File System",
      sub: "/",
      action: () => openFiles(wm, { startPath: "/" }),
    },
    {
      glyph: "📦",
      label: "Applications",
      sub: schemeUri("applications"),
      action: () => openApplications(wm),
    },
    {
      glyph: "🎮",
      label: "Games",
      sub: schemeUri("games"),
      action: () => openGamesFolder(wm),
    },
    {
      glyph: "🖧",
      label: "Network",
      sub: schemeUri("network"),
      action: () => openNetwork(wm),
    },
  ];
  items.forEach((it) => appendPlaceTile(grid, it));
  showExplorer(wm, {
    title: "Computer",
    w: 640,
    h: 420,
    body: chrome.root,
  });
}

/* ── Applications (category folders) ─────────────────────── */
function openApplications(wm, opts = {}) {
  let view = opts.categoryId || null; // null = category list
  let chrome;
  chrome = makeFolderChrome({
    uri: schemeUri("applications"),
    hint: "categories",
    bodyClass: "folder-grid",
    upEnabled: false,
    onUp: () => {
      view = null;
      render();
    },
  });
  attachExplorerMenus(chrome, wm, () => ({
    canWrite: false,
    refresh: () => render(),
    view: "icons",
  }));
  const grid = chrome.body;

  const openAppId = (id) => {
    if (id === "applications") return;
    APP_OPENERS[id]?.(wm);
  };

  const render = () => {
    grid.innerHTML = "";
    if (!view) {
      chrome.setUri(schemeUri("applications"));
      chrome.setHint("categories");
      chrome.setUpEnabled(false);
      APP_CATEGORIES.forEach((cat) => {
        appendPlaceTile(grid, {
          glyph: cat.glyph,
          label: cat.label,
          sub: `${cat.apps.length} items`,
          selectOnClick: false,
          action: () => {
            view = cat.id;
            render();
          },
        });
      });
      return;
    }
    const cat = APP_CATEGORIES.find((c) => c.id === view);
    chrome.setUri(schemeUri("applications", cat ? cat.id : view));
    chrome.setHint(cat ? cat.label : view);
    chrome.setUpEnabled(true);
    (cat?.apps || []).forEach((id) => {
      const app = APP_CATALOG.find((a) => a.id === id);
      if (!app) return;
      appendPlaceTile(grid, {
        glyph: app.glyph,
        label: app.label,
        sub: app.id,
        siteLock: siteLockForApp(app.id),
        selectOnClick: false,
        action: () => openAppId(id),
      });
    });
  };

  render();
  showExplorer(wm, {
    title: "Applications",
    w: 560,
    h: 440,
    body: chrome.root,
  });
}

/* ── Trash (looks active; contents always denied) ─────────── */
const TRASH_POOL = [
  "draft-seal-notes.md",
  "old-screenshot.png",
  "meeting-scratch.txt",
  "tmp-verify-log.json",
  "asx-chat-history.bak",
  "untitled-sheet.ods",
  "download-partial.bin",
  "agent-trace-2026.log",
  "contract-wip.docx",
  "browser-cache-chunk",
];

function sessionTrashFiles() {
  try {
    const k = "asx-trash-files";
    const raw = sessionStorage.getItem(k);
    if (raw) {
      const a = JSON.parse(raw);
      if (Array.isArray(a) && a.length) return a;
    }
    const n = 2 + Math.floor(Math.random() * 4);
    const shuffled = [...TRASH_POOL].sort(() => Math.random() - 0.5).slice(0, n);
    sessionStorage.setItem(k, JSON.stringify(shuffled));
    return shuffled;
  } catch {
    return TRASH_POOL.slice(0, 3);
  }
}

function openTrash(wm) {
  const files = sessionTrashFiles();
  const trashedUsers = listTrashedAccounts();
  const total = files.length + trashedUsers.length;
  const chrome = makeFolderChrome({
    uri: schemeUri("trash"),
    hint: `${total} item(s) · 30-day account hold`,
    foot: "Deleted accounts stay 30 days. Other items are Alison's — guests cannot open them.",
    bodyClass: "folder-list",
    upEnabled: true,
    onUp: () => openComputer(wm),
  });
  attachExplorerMenus(chrome, wm, () => ({
    canWrite: false,
    refresh: () => openTrash(wm),
    view: "list",
  }));
  const list = chrome.body;

  trashedUsers.forEach((u) => {
    const days = daysLeftInTrash(u);
    const row = document.createElement("button");
    row.type = "button";
    row.className = "file-row trash-row";
    row.innerHTML = `<span>👤</span><span class="n">${escapeHtml(
      u.username
    )}</span><span class="m">account · ${days}d left</span>`;
    const ask = () => {
      const ok = window.confirm(
        `Accounts are deleted after 30 days. Once an account is deleted, this action cannot be undone.\n\nDo you want to restore your account “${u.username}”? (${days} day(s) remaining)`
      );
      if (!ok) return;
      const r = restoreAccount(u.id);
      if (r.error) window.alert(r.error);
      else {
        setSessionUser(u.id);
        window.alert(`Account “${u.username}” restored. You are signed in.`);
        openTrash(wm);
      }
    };
    row.addEventListener("dblclick", ask);
    row.addEventListener("click", () => {
      if (matchMedia("(pointer: coarse)").matches) ask();
    });
    list.appendChild(row);
  });

  files.forEach((name) => {
    const row = document.createElement("button");
    row.type = "button";
    row.className = "file-row trash-row";
    row.innerHTML = `<span>📄</span><span class="n">${escapeHtml(
      name
    )}</span><span class="m">deleted</span>`;
    const deny = () =>
      accessDenied(
        wm,
        schemeUri("trash", name),
        "You do not have permission to view this file.\n\nTrash contents belong to Alison Scorpion (ASX).",
        { isDir: false, warn: true }
      );
    row.addEventListener("dblclick", deny);
    row.addEventListener("click", () => {
      if (matchMedia("(pointer: coarse)").matches) deny();
    });
    list.appendChild(row);
  });
  showExplorer(wm, {
    title: `Trash (${total} items)`,
    w: 480,
    h: 360,
    body: chrome.root,
  });
}

/* ── Network ─────────────────────────────────────────────── */
function openNetwork(wm) {
  const chrome = makeFolderChrome({
    uri: schemeUri("network"),
    hint: "Browse network (virtual)",
    bodyClass: "folder-grid",
    upEnabled: true,
    onUp: () => openComputer(wm),
  });
  attachExplorerMenus(chrome, wm, () => ({
    canWrite: false,
    refresh: () => openNetwork(wm),
    view: "icons",
  }));
  const grid = chrome.body;
  const items = [
    {
      glyph: "👥",
      label: "Users",
      sub: schemeUri("network", "Users"),
      action: () => openUsers(wm),
    },
    {
      glyph: "☁",
      label: "GDrive",
      sub: schemeUri("drive"),
      action: () => openGDrive(wm),
    },
    {
      glyph: "▶",
      label: "YouTube",
      sub: "youtube.com",
      siteLock: "youtube.com",
      action: () => openYoutubeSandbox(wm),
    },
    {
      glyph: "🌐",
      label: "Internet",
      sub: "ASX Satellite",
      action: () => openBrowser(wm),
    },
    {
      glyph: "🖥",
      label: "asx-desktop",
      sub: schemeUri("computer"),
      action: () => openComputer(wm),
    },
    {
      glyph: "🔒",
      label: "Workgroup",
      sub: "admin only",
      action: () =>
        accessDenied(wm, schemeUri("network", "Workgroup"), "Network shares require ASX credentials.", {
          isDir: true,
          warn: true,
        }),
    },
  ];
  items.forEach((it) => appendPlaceTile(grid, it));
  showExplorer(wm, { title: "Network", w: 560, h: 400, body: chrome.root });
}

/* ── Users (signup / remove) ─────────────────────────────── */
function openUsers(wm) {
  const me = getSessionUser();
  const chrome = makeFolderChrome({
    uri: schemeUri("network", "Users"),
    hint: me ? `signed in: ${me.username}` : "guest",
    foot: "Your work folder (future) lives under your user id. Other profiles are permission-denied.",
    bodyClass: "folder-grid",
    extraClass: "users-view",
    upEnabled: true,
    onUp: () => openNetwork(wm),
  });
  attachExplorerMenus(chrome, wm, () => ({
    canWrite: false,
    refresh: () => openUsers(wm),
    view: "icons",
  }));
  const grid = chrome.body;

  const tile = (glyph, label, sub, go) => {
    appendPlaceTile(grid, { glyph, label, sub, action: go, selectOnClick: false });
  };

  tile("➕", "Add", "Sign up", () => openSignup(wm));
  tile("➖", "Remove", "Delete my account", () => {
    const u = getSessionUser();
    if (!u) {
      window.alert("No account signed in on this device. Use Add to sign up first.");
      return;
    }
    if (
      !window.confirm(
        `Remove account “${u.username}”? It will move to Trash for 30 days, then be permanently deleted.`
      )
    ) {
      return;
    }
    softDeleteAccount(u.id);
    window.alert("Account moved to Trash (30-day hold). Open Trash to restore.");
    openUsers(wm);
  });

  // Active accounts on this browser
  listActiveAccounts().forEach((u) => {
    tile("👤", u.username, u.email, () => {
      setSessionUser(u.id);
      window.alert(`Signed in as ${u.username}. Your work folder will live here later.`);
    });
  });

  // Random decorative others
  randomOtherProfiles(Date.now()).forEach((p) => {
    tile("👤", p.username, "system", () =>
      accessDenied(
        wm,
        schemeUri("network", `Users/${p.username}`),
        "You do not have permission to view this folder.",
        { isDir: true, warn: true }
      )
    );
  });

  showExplorer(wm, { title: "Users", w: 560, h: 420, body: chrome.root });
}

function openSignup(wm) {
  const root = document.createElement("div");
  root.className = "app-pad signup-form";
  root.innerHTML = `
    <h2>Create account</h2>
    <p class="dim">Guest actions stay in this browser (localStorage). After sign-in, that record can also use a local database and a session cookie. Advanced Chat reasoning will require an account later.</p>
    <label>Username <input type="text" id="su-user" autocomplete="username" /></label>
    <label>Email <input type="email" id="su-email" autocomplete="email" /></label>
    <label>Password <input type="password" id="su-pass" autocomplete="new-password" /></label>
    <p id="su-err" class="err" hidden></p>
    <button type="button" class="primary" id="su-go">Create account</button>`;
  wm.open({
    id: "signup",
    title: "Sign up",
    w: 420,
    h: 400,
    body: root,
    onMount: (body) => {
      body.querySelector("#su-go")?.addEventListener("click", () => {
        const r = createAccount({
          username: body.querySelector("#su-user").value,
          email: body.querySelector("#su-email").value,
          password: body.querySelector("#su-pass").value,
        });
        const err = body.querySelector("#su-err");
        if (r.error) {
          err.hidden = false;
          err.textContent = r.error;
          return;
        }
        err.hidden = true;
        window.alert(`Welcome, ${r.user.username}. You are signed in on this device.`);
        wm.close("signup");
        openUsers(wm);
      });
    },
  });
}

/* ── Alison Drive — live public folder via Drive API (when key set) ─ */
const FOLDER_MIME = "application/vnd.google-apps.folder";

function openGDrive(wm, opts = {}) {
  /** Stack of { id, name } — root is Alison's public folder */
  let stack = [{ id: opts.folderId || GDRIVE_FOLDER_ID, name: "Alison Drive" }];
  const chrome = makeFolderChrome({
    uri: schemeUri("drive"),
    hint: "live public folder",
    foot: "",
    bodyClass: "folder-list",
    extraClass: "drive-app",
    upEnabled: true,
    onUp: () => {
      if (stack.length > 1) {
        stack.pop();
        render();
      } else {
        openNetwork(wm);
      }
    },
  });
  attachExplorerMenus(chrome, wm, () => ({
    canWrite: false,
    refresh: () => render(),
    view: "list",
  }));
  const list = chrome.body;

  const publicBtn = document.createElement("button");
  publicBtn.type = "button";
  publicBtn.className = "folder-action";
  publicBtn.title = "Open public Google folder in ASX Web Observer";
  publicBtn.textContent = "Public ↗";
  publicBtn.addEventListener("click", () => {
    const top = stack[stack.length - 1];
    const url =
      top.id === GDRIVE_FOLDER_ID
        ? GDRIVE_PUBLIC_URL
        : `https://drive.google.com/drive/folders/${top.id}`;
    openBrowser(wm, {
      id: "browser-gdrive",
      title: "ASX Satellite",
      initialUrl: url,
    });
  });
  chrome.hint.parentNode.insertBefore(publicBtn, chrome.hint);

  const keyBtn = document.createElement("button");
  keyBtn.type = "button";
  keyBtn.className = "folder-action";
  keyBtn.title = "Set Drive API key for live listing";
  keyBtn.textContent = "API key";
  keyBtn.addEventListener("click", () => {
    const cur = getGdriveApiKey();
    const next = window.prompt(
      "Google Cloud API key (Drive API enabled).\n" +
        "Public “Anyone with the link” folders list without OAuth.\n" +
        "Stored only in this browser (localStorage). Leave blank to clear.",
      cur
    );
    if (next == null) return;
    setGdriveApiKey(next);
    render();
  });
  chrome.hint.parentNode.insertBefore(keyBtn, chrome.hint);

  const openFile = (file) => {
    const link =
      file.webViewLink ||
      `https://drive.google.com/file/d/${file.id}/view`;
    // Google Docs / sheets etc. — open view; binary files same
    openBrowser(wm, {
      id: "browser-gdrive-file",
      title: file.name || "Drive file",
      initialUrl: link,
    });
  };

  const render = async () => {
    const top = stack[stack.length - 1];
    const pathSegs = stack
      .slice(1)
      .map((s) => s.name)
      .join("/");
    chrome.setUri(schemeUri("drive", pathSegs));
    chrome.setHint(top.name);
    chrome.setUpEnabled(true);
    list.innerHTML = `<div class="folder-loading dim" style="padding:16px">Loading…</div>`;

    const key = getGdriveApiKey();
    if (!key) {
      list.innerHTML = "";
      chrome.setFoot(
        "Live listing needs a Drive API key (no OAuth for public folders). Pure JS cannot scrape drive.google.com (CORS)."
      );
      const row = document.createElement("button");
      row.type = "button";
      row.className = "file-row drive-row";
      row.innerHTML = `<span>☁</span><span class="n">Open real public folder in ASX Web Observer</span><span class="m">link</span>`;
      const go = () =>
        openBrowser(wm, {
          id: "browser-gdrive",
          title: "ASX Satellite",
          initialUrl: GDRIVE_PUBLIC_URL,
        });
      row.addEventListener("dblclick", go);
      row.addEventListener("click", () => {
        if (matchMedia("(pointer: coarse)").matches) go();
      });
      list.appendChild(row);

      const help = document.createElement("div");
      help.className = "app-pad";
      help.style.padding = "12px 14px";
      help.innerHTML = `<p class="dim" style="font-size:12px;line-height:1.45;margin:0">
        <strong>How live listing works:</strong> Google Drive API v3
        <code>files.list?q='FOLDER_ID'+in+parents&amp;key=API_KEY</code>
        for folders shared “Anyone with the link.” Click <em>API key</em> above, or set
        <code>localStorage.asx-gdrive-api-key</code> / <code>window.ASX_GDRIVE_API_KEY</code>.
        No fake files are shown — only the real public folder once a key is set.
      </p>`;
      list.appendChild(help);
      return;
    }

    const result = await listPublicDriveFolder(top.id, key);
    // Stale render guard
    if (stack[stack.length - 1].id !== top.id) return;
    list.innerHTML = "";
    if (result.error) {
      chrome.setFoot(result.error);
      const err = document.createElement("div");
      err.className = "modal-error";
      setSafeHtml(
        err,
        `<div class="msg" style="color:var(--fail)">${escapeHtml(
          result.error
        )}</div>
        <p class="sub">Fix the key / enable Drive API, or use Public ↗ for the web UI.</p>`
      );
      list.appendChild(err);
      return;
    }

    const files = result.files || [];
    chrome.setFoot(
      files.length
        ? `${files.length} item(s) · live from Drive API · public folder`
        : "Empty folder · live from Drive API"
    );
    if (!files.length) {
      list.innerHTML = `<div class="dim" style="padding:16px">This folder is empty.</div>`;
      return;
    }
    files.forEach((file) => {
      const isFolder = file.mimeType === FOLDER_MIME;
      const row = document.createElement("button");
      row.type = "button";
      row.className = "file-row drive-row";
      const meta = isFolder
        ? "folder"
        : (file.mimeType || "file").replace("application/vnd.google-apps.", "g:");
      row.innerHTML = `<span>${isFolder ? "📁" : "📄"}</span><span class="n">${escapeHtml(
        file.name || file.id
      )}</span><span class="m">${escapeHtml(meta)}</span>`;
      const go = () => {
        if (isFolder) {
          stack.push({ id: file.id, name: file.name || file.id });
          render();
        } else {
          openFile(file);
        }
      };
      row.addEventListener("dblclick", go);
      row.addEventListener("click", () => {
        if (matchMedia("(pointer: coarse)").matches) go();
      });
      list.appendChild(row);
    });
  };

  showExplorer(wm, {
    title: "Alison Drive",
    w: 640,
    h: 480,
    body: chrome.root,
    onMount: () => {
      render();
    },
  });
}

/* ── YouTube (AlisonScorpionX) — embeds work; full site does not ─ */
const YT_DEMO = [
  { id: "aqz-KE-bpKQ", title: "Big Buck Bunny", ch: "Blender Foundation" },
  { id: "eRsGyueVLvQ", title: "Sintel (trailer)", ch: "Blender Foundation" },
  { id: "YE7VzlLtp-4", title: "Elephants Dream", ch: "Blender Foundation" },
  { id: "ScMzIvxBSi4", title: "Sample — Peaceful Music", ch: "Public domain / demo" },
];

function parseYoutubeId(input) {
  const s = String(input || "").trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  let text = s;
  try {
    text = decodeURIComponent(s);
  } catch {
    text = s;
  }
  const m = text.match(
    /(?:youtu\.be\/|youtube\.com\/(?:embed\/|shorts\/|live\/|v\/)|[?&]v=)([\w-]{11})/
  );
  return m ? m[1] : null;
}

function openYoutube(wm) {
  let playing = YT_DEMO[0].id;
  const root = document.createElement("div");
  root.className = "yt-app";
  root.innerHTML = `
    <div class="yt-top">
      <div class="yt-logo">▶ YouTube</div>
      <form class="yt-search" action="javascript:void(0)">
        <input type="search" placeholder="Search or paste video URL / ID" class="yt-q" />
        <button type="submit">Search</button>
      </form>
      <div class="yt-user">
        <img class="yt-av" src="/brand/scorpion-universe-purple.png" alt="" width="32" height="32"
          onerror="this.src='/scorpion-icon-512.png'" />
        <span>AlisonScorpionX</span>
      </div>
    </div>
    <div class="yt-body">
      <div class="yt-player-wrap">
        <iframe class="yt-player" title="YouTube player" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe>
      </div>
      <div class="yt-side">
        <div class="yt-now"></div>
        <div class="yt-list"></div>
        <p class="yt-note">Search plays here. A full link still works. The YouTube icon opens youtube.com in its own sandbox.</p>
      </div>
    </div>`;
  const player = root.querySelector(".yt-player");
  const list = root.querySelector(".yt-list");
  const now = root.querySelector(".yt-now");
  const qIn = root.querySelector(".yt-q");

  const play = (id, title) => {
    playing = id;
    player.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(
      id
    )}?rel=0`;
    now.innerHTML = `<strong>${escapeHtml(title || id)}</strong><br/><span class="dim">AlisonScorpionX · watching</span>`;
  };

  const renderList = (items) => {
    list.innerHTML = "";
    items.forEach((v) => {
      const row = document.createElement("button");
      row.type = "button";
      row.className = "yt-row" + (v.id === playing ? " on" : "");
      row.innerHTML = `<span class="yt-thumb">▶</span><span><b>${escapeHtml(
        v.title
      )}</b><br/><span class="dim">${escapeHtml(v.ch || "")}</span></span>`;
      row.addEventListener("click", () => {
        play(v.id, v.title);
        renderList(items);
      });
      list.appendChild(row);
    });
  };

  root.querySelector(".yt-search")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const raw = qIn.value.trim();
    if (!raw) return;
    const id = parseYoutubeId(raw);
    if (id) {
      play(id, raw);
      renderList([{ id, title: "Pasted video", ch: "YouTube" }, ...YT_DEMO]);
      return;
    }
    now.textContent = "Searching YouTube…";
    try {
      const response = await fetch(
        "http://127.0.0.1:8791/youtube-search?q=" + encodeURIComponent(raw)
      );
      const data = await response.json();
      const items = Array.isArray(data.items) ? data.items : [];
      const rows = items
        .filter((item) => item && /^[\w-]{11}$/.test(item.id) && item.title)
        .slice(0, 12)
        .map((item) => ({ id: item.id, title: String(item.title), ch: String(item.channel || "YouTube") }));
      if (!rows.length) {
        now.textContent = "No videos found for that search.";
        renderList(YT_DEMO);
        return;
      }
      renderList(rows);
      play(rows[0].id, rows[0].title);
    } catch {
      now.textContent = "Search needs ASX Web Observer running on this computer. A video link still plays.";
      renderList(YT_DEMO);
    }
  });

  play(YT_DEMO[0].id, YT_DEMO[0].title);
  renderList(YT_DEMO);

  wm.open({
    id: "youtube",
    title: "YouTube — AlisonScorpionX",
    w: 900,
    h: 560,
    body: root,
  });
}

/* ── Files (same folder chrome; guest writes via BrowserFS) ── */
function openFiles(wm, opts = {}) {
  let cwd = opts.startPath || "/home/guest";
  let chrome;
  chrome = makeFolderChrome({
    uri: schemeUri("files", cwd === "/" ? "" : cwd),
    hint: "guest virtual FS",
    foot: "Guest /home/guest is BrowserFS (IndexedDB). Admin paths are read-only. Not the host disk.",
    bodyClass: "folder-list",
    extraClass: "files",
    upEnabled: true,
    onUp: () => {
      if (cwd === "/" || cwd === "") {
        openComputer(wm);
        return;
      }
      cwd = parentPath(cwd);
      render();
    },
  });
  let viewMode = getPrefs().filesView === "icons" ? "icons" : "list";
  const applyView = () => {
    chrome.root.classList.toggle("files-icons", viewMode === "icons");
    chrome.body.classList.toggle("folder-grid", viewMode === "icons");
    chrome.body.classList.toggle("folder-list", viewMode !== "icons");
  };
  applyView();
  attachExplorerMenus(chrome, wm, () => ({
    canWrite: canWrite(cwd),
    view: viewMode,
    setView: (v) => {
      viewMode = v === "icons" ? "icons" : "list";
      setPref("filesView", viewMode);
      applyView();
      render();
    },
    newFile: () => actions.querySelector('[data-fa="new-file"]')?.click(),
    newDir: () => actions.querySelector('[data-fa="new-dir"]')?.click(),
    refresh: () => render(),
    importLocal: async () => {
      if (!canWrite(cwd)) {
        window.alert("This location is not writable. Use /home/guest/…");
        return;
      }
      const files = await pickLocalFiles({ multiple: true });
      for (const f of files) {
        const name = (f.name || "import.bin").replace(/[/\\]/g, "_");
        const text = await f.text().catch(() => "");
        await writeFile(joinPath(cwd, name), text);
      }
      if (files.length) render();
    },
  }));
  // Click URI → Go prompt (continuity with location bar)
  chrome.uri.style.cursor = "pointer";
  chrome.uri.title = "Click to Go to location";
  chrome.uri.addEventListener("click", () => {
    const pick = window.prompt(
      "Go to location (virtual FS):\n/home/guest  ·  /home/alisonscorpion  ·  /",
      cwd
    );
    if (pick) goTo(pick.trim());
  });
  const main = chrome.body;

  // Action strip (New file / folder when writable)
  const actions = document.createElement("div");
  actions.className = "files-actions";
  actions.innerHTML = `
    <button type="button" class="sheet-btn" data-fa="new-file" title="New text file">+ File</button>
    <button type="button" class="sheet-btn" data-fa="new-dir" title="New folder">+ Folder</button>
    <span class="files-backend dim"></span>`;
  chrome.root.insertBefore(actions, chrome.body);
  const backendEl = actions.querySelector(".files-backend");

  const goTo = async (p) => {
    const o = await openNodeAsync(p);
    if (o.error === "EACCES") {
      accessDenied(wm, p, o.detail);
      return;
    }
    if (o.error) {
      accessDenied(wm, p, o.message);
      return;
    }
    if (o.node?.type !== "dir") {
      // open as file
      openFileEditor(wm, p);
      return;
    }
    cwd = p;
    render();
  };

  const openFileEditor = async (path) => {
    const o = await readFileAsync(path);
    if (o.error === "EACCES") {
      accessDenied(wm, path, o.detail);
      return;
    }
    if (o.error) {
      accessDenied(wm, path, o.message);
      return;
    }
    const name = path.split("/").pop() || "file";
    const writable = canWrite(path);
    const root = document.createElement("div");
    root.className = "app-pad file-editor";
    root.innerHTML = `
      <h2>${escapeHtml(name)}</h2>
      <p class="dim" style="font-size:11px;margin-bottom:8px">${escapeHtml(path)}${
        o.persisted ? " · BrowserFS" : ""
      }</p>
      <textarea class="file-ta" spellcheck="false" ${writable ? "" : "readonly"}></textarea>
      <div style="margin-top:8px;display:flex;gap:8px;align-items:center">
        ${
          writable
            ? `<button type="button" class="primary file-save">Save</button>`
            : `<span class="dim" style="font-size:11px">Read-only</span>`
        }
        <span class="file-st dim" style="font-size:11px"></span>
      </div>`;
    const ta = root.querySelector(".file-ta");
    ta.value = o.content || "";
    ta.style.cssText =
      "width:100%;min-height:260px;font:12px ui-monospace,monospace;background:rgba(10,8,16,0.5);color:var(--text);border:1px solid var(--border);border-radius:6px;padding:8px";
    root.querySelector(".file-save")?.addEventListener("click", async () => {
      const r = await writeFile(path, ta.value);
      const st = root.querySelector(".file-st");
      if (r.error) st.textContent = r.message || r.error;
      else st.textContent = "Saved · " + new Date().toLocaleTimeString();
    });
    wm.open({
      id: `file-${path}`,
      title: name,
      w: 560,
      h: 420,
      body: root,
      replace: true,
    });
  };

  const render = async () => {
    chrome.setUri(schemeUri("files", cwd === "/" ? "" : cwd));
    // Guest tree (incl. /home/guest) is BrowserFS-writable for new children
    const underGuest = canWrite(cwd);
    actions.querySelector('[data-fa="new-file"]').disabled = !underGuest;
    actions.querySelector('[data-fa="new-dir"]').disabled = !underGuest;
    chrome.setHint(
      underGuest
        ? isBrowserFsReady()
          ? "guest · BrowserFS (IndexedDB)"
          : "guest · static (BrowserFS loading…)"
        : "virtual FS"
    );
    chrome.setUpEnabled(true);
    if (backendEl) {
      backendEl.textContent = underGuest
        ? isBrowserFsReady()
          ? "BrowserFS · persistent"
          : "static fallback"
        : "read-only tree";
    }
    main.innerHTML = `<div class="dim" style="padding:12px">Loading…</div>`;
    const r = await listDirAsync(cwd);
    main.innerHTML = "";
    if (r.error) {
      if (r.error === "EACCES") {
        accessDenied(wm, cwd, r.message);
        cwd = parentPath(cwd);
        render();
        return;
      }
      main.innerHTML = `<div class="modal-error"><div class="msg">${escapeHtml(r.message)}</div></div>`;
      return;
    }
    if (!r.entries.length) {
      main.innerHTML = `<div class="dim" style="padding:12px">(empty)</div>`;
      return;
    }
    for (const e of r.entries) {
      const row = document.createElement("button");
      row.type = "button";
      row.className = "file-row";
      const mark = e.persisted ? "bfs" : e.admin ? "admin" : e.type;
      row.innerHTML = `<span>${e.type === "dir" ? "📁" : "📄"}</span><span class="n">${escapeHtml(
        e.name
      )}</span><span class="m">${escapeHtml(mark)}</span>`;
      const openEntry = async () => {
        if (e.type === "dir") {
          const o = await openNodeAsync(e.path);
          if (o.error === "EACCES") {
            accessDenied(wm, e.path, o.detail);
            return;
          }
          if (o.error) {
            accessDenied(wm, e.path, o.message);
            return;
          }
          cwd = e.path;
          render();
        } else {
          openFileEditor(e.path);
        }
      };
      row.addEventListener("dblclick", openEntry);
      row.addEventListener("click", (ev) => {
        if (ev.detail === 1 && matchMedia("(pointer: coarse)").matches) openEntry();
      });
      row.addEventListener("contextmenu", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        showMenu({
          x: ev.clientX,
          y: ev.clientY,
          items: [
            { label: "Open", action: openEntry },
            { sep: true },
            {
              label: "Copy path",
              action: () => {
                try {
                  navigator.clipboard?.writeText(e.path);
                } catch {
                  /* */
                }
                asxToast(e.path);
              },
            },
          ],
        });
      });
      main.appendChild(row);
    }
  };

  actions.querySelector('[data-fa="new-file"]').addEventListener("click", async () => {
    if (!canWrite(joinPath(cwd, "new"))) {
      window.alert("This location is not writable. Use /home/guest/…");
      return;
    }
    const name = window.prompt("New file name:", "untitled.txt");
    if (!name || /[/\\]/.test(name)) return;
    const path = joinPath(cwd, name.trim());
    const r = await writeFile(path, "");
    if (r.error) window.alert(r.message || r.error);
    else {
      await render();
      openFileEditor(path);
    }
  });
  actions.querySelector('[data-fa="new-dir"]').addEventListener("click", async () => {
    if (!canWrite(joinPath(cwd, "new"))) {
      window.alert("This location is not writable. Use /home/guest/…");
      return;
    }
    const name = window.prompt("New folder name:", "NewFolder");
    if (!name || /[/\\]/.test(name)) return;
    const path = joinPath(cwd, name.trim());
    const r = await mkdir(path);
    if (r.error) window.alert(r.message || r.error);
    else render();
  });

  showExplorer(wm, {
    title: "Files",
    w: 640,
    h: 460,
    body: chrome.root,
    onMount: () => render(),
  });
}

function asxToast(msg) {
  let t = document.getElementById("asx-toast");
  if (!t) {
    t = document.createElement("div");
    t.id = "asx-toast";
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(asxToast._tm);
  asxToast._tm = setTimeout(() => t.classList.remove("show"), 2400);
}

/* ── Browser + ASX chat sidebar ───────────────────────────── */
const ASX_HOME = "asx://home";

function browserHomeHtml() {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>ASX Satellite — Home</title>
<style>
  body{margin:0;font:14px/1.5 system-ui,sans-serif;background:#0c0a10;color:#e8e4f0;padding:28px 24px}
  h1{font-size:1.35rem;color:#c4b5fd;margin:0 0 8px}
  p{color:#9b93a8;max-width:40rem}
  a{color:#a78bfa} a:hover{color:#ddd6fe}
  .card{margin-top:18px;padding:14px 16px;border:1px solid #2a2438;border-radius:10px;background:#13111a}
  ul{margin:8px 0 0;padding-left:1.2rem;color:#cfc8dc}
  .tag{display:inline-block;font-size:11px;padding:2px 8px;border-radius:999px;background:#2a1f4a;color:#c4b5fd;margin-bottom:10px}
</style></head><body>
<span class="tag">Guest session · Alison's desktop</span>
<h1>ASX Satellite</h1>
<p>You're on Alison Scorpion's workstation. Browse carefully — adult and high-risk hosts are blocked by policy (client blocklist inspired by public hosts lists such as StevenBlack/hosts &amp; OISD NSFW).</p>
<div class="card">
  <strong>Try these</strong>
  <ul>
    <li><a href="https://example.com">example.com</a> — usually embeds</li>
    <li><a href="https://info.cern.ch">info.cern.ch</a> — first website</li>
    <li><a href="https://example.com">example.com</a> — embeds OK</li>
    <li>YouTube / Google Drive — allowed, but need <em>Open outside</em> (they ban iframes)</li>
    <li><a href="https://alisonscorpion.com">alisonscorpion.com</a></li>
  </ul>
</div>
<div class="card">
  <strong>Why YouTube / Drive say “refused to connect”</strong>
  <p style="margin:8px 0 0">Not the adult filter. Those sites ban embedding in iframes (X-Frame-Options). ASX Satellite is framed — use <em>Open outside</em> for a normal tab. Adult sites show a red 🛡 policy screen instead.</p>
</div>
</body></html>`;
}

function showPolicyBlocked(frame, url, reason) {
  setSafeHtml(
    frame,
    `<div class="browser-blocked browser-blocked-policy">
    <div class="blocked-icon" aria-hidden="true">🛡</div>
    <h2>This page has been blocked</h2>
    <p class="blocked-lead">Alison Scorpion's OS does not allow this site.</p>
    <p class="blocked-url">${escapeHtml(url)}</p>
    <p class="blocked-why">${escapeHtml(
      reason ||
        "Category: adult / high-risk content (ASX guest policy)."
    )}</p>
    <p class="blocked-foot">Looks like a corporate or school filter page on purpose — soft client blocklist for guests. Not a network firewall. Sources: curated hosts (StevenBlack porn extension, OISD-class NSFW patterns).</p>
  </div>`
  );
}

/**
 * Sites that refuse iframes (X-Frame-Options / CSP frame-ancestors).
 * NOT the adult blocklist — safe public sites that ban embedding.
 */
const NO_EMBED_HOSTS = [
  "youtube.com",
  "youtu.be",
  "music.youtube.com",
  "drive.google.com",
  "docs.google.com",
  "sheets.google.com",
  "slides.google.com",
  "mail.google.com",
  "accounts.google.com",
  "google.com",
  "facebook.com",
  "twitter.com",
  "x.com",
  "instagram.com",
  "tiktok.com",
  "linkedin.com",
  "github.com",
  "netflix.com",
  "open.spotify.com",
  "reddit.com",
];

function hostBare(url) {
  try {
    return new URL(url.includes("://") ? url : `https://${url}`).hostname
      .toLowerCase()
      .replace(/^www\./, "");
  } catch {
    return "";
  }
}

function isKnownNoEmbed(url) {
  const h = hostBare(url);
  if (!h) return false;
  if (h === "google.com" || h.endsWith(".google.com")) return true;
  if (h === "youtube.com" || h.endsWith(".youtube.com") || h === "youtu.be")
    return true;
  for (let i = 0; i < NO_EMBED_HOSTS.length; i++) {
    const b = NO_EMBED_HOSTS[i].replace(/^www\./, "");
    if (h === b || h.endsWith("." + b)) return true;
  }
  return false;
}

function noEmbedLabel(url) {
  const h = hostBare(url);
  if (h.includes("youtube") || h === "youtu.be") return "YouTube";
  if (h.includes("drive.google") || h.includes("docs.google"))
    return "Google Drive / Docs";
  if (h.endsWith("google.com") || h === "google.com") return "Google";
  if (h.includes("facebook")) return "Facebook";
  if (h === "x.com" || h.includes("twitter")) return "X / Twitter";
  if (h.includes("github")) return "GitHub";
  return h || "This site";
}

/**
 * Interstitial: site refuses iframe. Different from adult 🛡 policy block.
 */
function showNoEmbedPage(frame, url, openOutsideFn) {
  const name = noEmbedLabel(url);
  setSafeHtml(
    frame,
    `<div class="browser-blocked browser-noembed">
    <div class="blocked-icon" aria-hidden="true">⧉</div>
    <h2>${escapeHtml(name)} won’t open inside this window</h2>
    <p class="blocked-lead"><strong>This is not a porn / policy block.</strong>
      ${escapeHtml(name)} sets <code>X-Frame-Options</code> or CSP
      <code>frame-ancestors</code> so it cannot be embedded in another site’s iframe
      (anti–clickjacking). Browsers then show “refused to connect.”</p>
    <p class="blocked-url">${escapeHtml(url)}</p>
    <p class="blocked-why">ASX Satellite is a framed guest view on Alison’s desktop.
      Use <strong>Open outside</strong> for a normal full browser tab — that works for
      public YouTube, Drive folders, Wikipedia, etc.</p>
    <p style="margin-top:18px">
      <button type="button" class="noembed-open">Open outside →</button>
    </p>
    <p class="blocked-foot">Adult sites are blocked separately (red 🛡 policy screen).
      YouTube / Drive are allowed — they just refuse the iframe.</p>
  </div>`
  );
  frame.querySelector(".noembed-open")?.addEventListener("click", () => {
    if (typeof openOutsideFn === "function") openOutsideFn(url);
    else {
      try {
        window.open(url, "_blank", "noopener,noreferrer");
      } catch {
        /* ignore */
      }
    }
  });
}

function showFrameHint(frame, url, openOutsideFn) {
  const bar = document.createElement("div");
  bar.className = "browser-frame-hint";
  setSafeHtml(
    bar,
    `<span>Blank panel? Site blocks embedding (X-Frame-Options) — not ASX policy. YouTube / Drive need Open outside.</span>
    <button type="button" class="open-out">Open outside</button>`
  );
  bar.querySelector(".open-out").addEventListener("click", () => {
    if (typeof openOutsideFn === "function") openOutsideFn(url);
    else {
      try {
        window.open(url, "_blank", "noopener,noreferrer");
      } catch {
        /* ignore */
      }
    }
  });
  frame.appendChild(bar);
}

function openBrowser(wm, opts = {}) {
  return openLiveBrowser(wm, opts);
}

function openFramedBrowserUnused(wm, opts = {}) {
  const winId = opts.id || "browser";
  const winTitle = opts.title || "ASX Satellite";
  const startUrl = opts.initialUrl || ASX_HOME;
  const root = document.createElement("div");
  root.className = "browser";
  root.innerHTML = `
    <div class="browser-bar">
      <button type="button" data-act="back" title="Back">◀</button>
      <button type="button" data-act="fwd" title="Forward">▶</button>
      <button type="button" data-act="reload" title="Reload">↻</button>
      <button type="button" data-act="home" title="Home">⌂</button>
      <input type="text" class="url" value="${escapeHtml(startUrl)}" spellcheck="false" autocomplete="off" />
      <button type="button" data-act="go">Go</button>
      <button type="button" data-act="out" title="Open outside ASX frame">Open outside</button>
    </div>
    <div class="browser-frame"></div>
    <div class="browser-chat">
      <div class="log"></div>
      <div class="row">
        <input type="text" class="chat-in" placeholder="Ask ASX about this page…" />
        <button type="button" class="chat-send">ASX</button>
      </div>
    </div>`;
  const frame = root.querySelector(".browser-frame");
  const urlIn = root.querySelector(".url");
  const log = root.querySelector(".log");
  const history = [];
  let hi = -1;
  let homeBlobUrl = null;
  let loadTimer = 0;

  const asxSee = (url, note) => {
    const d = document.createElement("div");
    setSafeHtml(
      d,
      `<strong style="color:var(--brand)">ASX</strong> <span class="dim">${escapeHtml(
        note || "sees"
      )}:</span> ${escapeHtml(url)}`,
      ASX_TEXT_PURIFY
    );
    log.appendChild(d);
    log.scrollTop = log.scrollHeight;
  };

  const openOutside = (url) => {
    if (!url || url.startsWith("asx:")) return;
    try {
      window.open(url, "_blank", "noopener,noreferrer");
      asxSee(url, "opened outside");
    } catch {
      asxSee(url, "could not open outside");
    }
  };

  const navigate = async (raw, push = true) => {
    clearTimeout(loadTimer);
    let url = String(raw || "").trim();
    if (!url || url === ASX_HOME || /^asx:\/\/home/i.test(url)) {
      url = ASX_HOME;
    } else {
      url = normalizeNavUrl(url);
    }
    urlIn.value = url;

    // Wait for safety/hosts shards when checking external URLs (core list already sync)
    if (url !== ASX_HOME) {
      const blocked = await isBlockedUrlAsync(url);
      if (blocked) {
        showPolicyBlocked(frame, url);
        asxSee(url, "blocked by policy");
        if (push) {
          history.splice(hi + 1);
          history.push(url);
          hi = history.length - 1;
        }
        return;
      }
    }
    if (/^javascript:/i.test(url) || /^data:/i.test(url) || /^vbscript:/i.test(url)) {
      showPolicyBlocked(frame, url, "Scheme blocked by ASX Satellite policy.");
      asxSee(url, "scheme blocked");
      return;
    }

    if (push) {
      history.splice(hi + 1);
      history.push(url);
      hi = history.length - 1;
    }

    // Known non-embeddable (YouTube, Drive, Google…) — not a policy block
    if (url !== ASX_HOME && isKnownNoEmbed(url)) {
      showNoEmbedPage(frame, url, openOutside);
      asxSee(url, "no-embed (open outside) — not policy blocked");
      return;
    }

    frame.innerHTML = "";
    const wrap = document.createElement("div");
    wrap.className = "browser-iframe-wrap";
    const iframe = document.createElement("iframe");
    iframe.className = "browser-iframe";
    // Sandbox: scripts/forms for real pages; no top-navigation escape
    iframe.setAttribute(
      "sandbox",
      "allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads"
    );
    iframe.setAttribute("referrerpolicy", "no-referrer");
    iframe.setAttribute("loading", "eager");
    iframe.title = "ASX Satellite content";

    if (url === ASX_HOME) {
      if (homeBlobUrl) URL.revokeObjectURL(homeBlobUrl);
      homeBlobUrl = URL.createObjectURL(
        new Blob([browserHomeHtml()], { type: "text/html" })
      );
      // Home is same-origin blob — needs allow-same-origin for links to work inside
      iframe.setAttribute(
        "sandbox",
        "allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      );
      iframe.src = homeBlobUrl;
      wrap.appendChild(iframe);
      frame.appendChild(wrap);
      // Intercept in-home link clicks via load + try (blob same-origin)
      iframe.addEventListener("load", () => {
        try {
          const doc = iframe.contentDocument;
          if (!doc) return;
          doc.addEventListener("click", (ev) => {
            const a = ev.target.closest?.("a");
            if (!a || !a.href) return;
            ev.preventDefault();
            navigate(a.href);
          });
        } catch {
          /* ignore */
        }
      });
      asxSee(url, "home");
      return;
    }

    iframe.src = url;
    wrap.appendChild(iframe);
    frame.appendChild(wrap);
    showFrameHint(frame, url, openOutside);
    asxSee(url, "navigating");

    // After a moment, surface embed note if still on this URL
    loadTimer = setTimeout(() => {
      if (urlIn.value !== url) return;
      const hint = frame.querySelector(".browser-frame-hint");
      if (hint) hint.classList.add("pulse");
    }, 2200);
  };

  root.querySelector('[data-act="go"]').addEventListener("click", () => navigate(urlIn.value));
  root.querySelector('[data-act="home"]').addEventListener("click", () => navigate(ASX_HOME));
  root.querySelector('[data-act="out"]').addEventListener("click", () => openOutside(urlIn.value));
  urlIn.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      if (e.isComposing || e.keyCode === 229) return;
      navigate(urlIn.value);
    }
  });
  root.querySelector('[data-act="reload"]').addEventListener("click", () => {
    if (hi >= 0) navigate(history[hi], false);
  });
  root.querySelector('[data-act="back"]').addEventListener("click", () => {
    if (hi > 0) {
      hi--;
      navigate(history[hi], false);
    }
  });
  root.querySelector('[data-act="fwd"]').addEventListener("click", () => {
    if (hi < history.length - 1) {
      hi++;
      navigate(history[hi], false);
    }
  });

  const sendChat = () => {
    const inp = root.querySelector(".chat-in");
    const msg = inp.value.trim();
    if (!msg) return;
    const u = document.createElement("div");
    setSafeHtml(
      u,
      `<strong style="color:var(--gold)">You</strong> ${escapeHtml(msg)}`,
      ASX_TEXT_PURIFY
    );
    log.appendChild(u);
    inp.value = "";
    setTimeout(() => {
      const a = document.createElement("div");
      const page = urlIn.value;
      setSafeHtml(
        a,
        `<strong style="color:var(--brand)">ASX</strong> <span class="dim">I can see the browser is on</span> ${escapeHtml(
          page
        )}. <span class="dim">Guest chat is local demo — wire to API when ready. "${escapeHtml(
          msg
        )}" noted.</span>`,
        ASX_TEXT_PURIFY
      );
      log.appendChild(a);
      log.scrollTop = log.scrollHeight;
    }, 400);
  };
  root.querySelector(".chat-send").addEventListener("click", sendChat);
  root.querySelector(".chat-in").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      if (e.isComposing || e.keyCode === 229) return;
      sendChat();
    }
  });

  wm.open({
    id: winId,
    title: winTitle,
    w: 900,
    h: 620,
    x: 80,
    y: 30,
    body: root,
    onMount: () => {
      // Prefetch public safety list (same-origin shards) while showing home
      ensureSafetyListsLoaded();
      navigate(startUrl);
    },
    onClose: () => {
      clearTimeout(loadTimer);
      if (homeBlobUrl) URL.revokeObjectURL(homeBlobUrl);
    },
  });
}

/* ── One public chat. The transcript stays in this browser. ─ */
function openPublicContainer(wm) {
  const root = document.createElement("div");
  const host = location.hostname;
  const local = host === "127.0.0.1" || host === "localhost";
  const statusUrl = local ? "http://127.0.0.1:18080/v1/public-chat/status" : "";
  const intakeUrl = local ? "http://127.0.0.1:18080/v1/public-chat/intake" : "";
  wm.open({
    id: "public-chat",
    title: "Public chat",
    w: 640,
    h: 520,
    body: root,
    onMount: () => {
      mountPublicChat(root, {
        reply: async (text) => {
          if (!intakeUrl) return routeFreeChat(text).text;
          try {
            const response = await fetch(intakeUrl, {
              method: "POST",
              headers: {
                Accept: "application/json",
                "Content-Type": "application/json",
              },
              body: JSON.stringify({ text }),
            });
            if (!response.ok) return routeFreeChat(text).text;
            const data = await response.json();
            const answer = String(data.reply || "").trim();
            return answer || routeFreeChat(text).text;
          } catch {
            return routeFreeChat(text).text;
          }
        },
        statusUrl,
      });
      root.querySelector("[data-public-chat-input]")?.focus();
    },
  });
}

function openResearchLab(wm) {
  const root = document.createElement("div");
  root.className = "app-pad";
  root.style.cssText =
    "display:flex;flex-direction:column;gap:0.8rem;height:100%;min-height:0;padding:0.65rem;box-sizing:border-box;background:linear-gradient(180deg, rgba(15,23,42,0.92), rgba(16,24,36,0.94));color:var(--text);";

  const header = document.createElement("div");
  header.style.cssText = "display:flex;justify-content:space-between;align-items:center;gap:0.75rem;flex-wrap:wrap;";
  const titleText = document.createElement("div");
  titleText.innerHTML = `<strong style="font-size:18px;display:block;">Research Lab</strong><span style="color:var(--muted);font-size:12px;">source-grounded workspace over authorized Containers</span>`;
  const badge = document.createElement("span");
  badge.textContent = "FMS provenance";
  badge.style.cssText = "border:1px solid var(--border);border-radius:999px;padding:0.2rem 0.6rem;font-size:11px;color:var(--gold);background:rgba(255,191,0,0.08);";
  header.append(titleText, badge);

  const grid = document.createElement("div");
  grid.style.cssText = "display:grid;grid-template-columns:220px 1fr;gap:0.75rem;flex:1;min-height:0;";

  const sourceList = document.createElement("div");
  sourceList.style.cssText = "border:1px solid var(--border);border-radius:10px;padding:0.75rem;background:rgba(255,255,255,0.02);overflow:auto;";
  sourceList.innerHTML = `
    <div style="font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:0.08em;margin-bottom:0.5rem;">Sources</div>
    <ul style="margin:0;padding-left:1rem;list-style:disc;display:flex;flex-direction:column;gap:0.45rem;font-size:12px;line-height:1.5;">
      <li>FMS File Memory System</li>
      <li> FMAP dual ledger</li>
      <li> findex / fdindex</li>
      <li> AMN notes</li>
    </ul>
  `;

  const main = document.createElement("div");
  main.style.cssText = "display:flex;flex-direction:column;gap:0.75rem;border:1px solid var(--border);border-radius:10px;padding:0.75rem;background:rgba(255,255,255,0.02);min-height:0;";

  const prompt = document.createElement("div");
  prompt.innerHTML = `
    <div style="font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:0.08em;margin-bottom:0.4rem;">Question</div>
    <div style="font-size:14px;line-height:1.5;">What does ASX preserve when a file is re-used across Containers?</div>
  `;

  const answer = document.createElement("div");
  answer.style.cssText = "border:1px solid var(--border);border-radius:8px;padding:0.75rem;background:rgba(10,132,255,0.06);font-size:13px;line-height:1.5;";
  answer.innerHTML = `
    <div style="font-weight:700;margin-bottom:0.4rem;">Finding</div>
    <div>ASX preserves <strong>source identity</strong>, <strong>read coverage</strong>, and <strong>verified provenance</strong> without duplicating the whole file body into each Container.</div>
    <div style="margin-top:0.5rem;color:var(--muted);font-size:12px;">Citations: FMS / FMAP / AMN / findex</div>
  `;

  const audit = document.createElement("div");
  audit.style.cssText = "border:1px solid var(--border);border-radius:8px;padding:0.75rem;font-size:12px;color:var(--muted);line-height:1.5;";
  audit.innerHTML = `
    <div style="font-weight:700;color:var(--text);margin-bottom:0.3rem;">Inspectable reading</div>
    <div>• read coverage is visible</div>
    <div>• unsupported claims stay unresolved</div>
    <div>• provenance is clickable at the source object / section level</div>
  `;

  main.append(prompt, answer, audit);
  grid.append(sourceList, main);
  root.append(header, grid);

  wm.open({
    id: "research-lab",
    title: "Research Lab",
    w: 920,
    h: 620,
    x: 64,
    y: 28,
    body: root,
  });
}

function ensureDspeObservatoryStyles() {
  const href = new URL("../css/dspe-observatory.css?v=20261114dspe2a", import.meta.url).href;
  if (document.querySelector(`link[data-dspe-obs-css="1"]`)) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  link.dataset.dspeObsCss = "1";
  document.head.appendChild(link);
}

function openDspeObservatory(wm) {
  ensureDspeObservatoryStyles();
  const separateUrl = new URL("./dspe-observatory.html", window.location.href).href;
  const root = document.createElement("div");
  root.className = "app-pad dspe-window";
  root.style.cssText =
    "display:flex;flex-direction:column;height:100%;min-height:0;gap:0.5rem;padding:0.55rem 0.65rem 0.75rem;box-sizing:border-box;overflow:auto;";

  const chrome = document.createElement("div");
  chrome.style.cssText =
    "display:flex;flex-wrap:wrap;gap:0.5rem;align-items:center;flex:0 0 auto;";
  const note = document.createElement("p");
  note.style.cssText =
    "margin:0;flex:1;min-width:12rem;color:var(--muted);font-size:13px;line-height:1.4;";
  note.textContent =
    "Desktop app — same Observatory as the separate page. Measure stays on this device.";
  const openSep = document.createElement("a");
  openSep.className = "primary";
  openSep.href = separateUrl;
  openSep.target = "_blank";
  openSep.rel = "noopener noreferrer";
  openSep.textContent = "Open separate page";
  openSep.style.cssText =
    "display:inline-flex;align-items:center;min-height:44px;padding:0 12px;border-radius:8px;text-decoration:none";
  chrome.append(note, openSep);

  const mount = document.createElement("div");
  mount.id = `dspe-desktop-${Math.random().toString(36).slice(2, 8)}`;
  mount.style.cssText = "flex:1;min-height:0;";

  root.append(chrome, mount);
  wm.open({
    id: "dspe-observatory",
    title: "DSPE Observatory",
    w: 980,
    h: 680,
    x: 64,
    y: 28,
    body: root,
    onMount: () => {
      mountObservatory(mount);
    },
  });
}

function openChat(wm) {
  openPublicContainer(wm);
}

/* ── One public Container ─────────────────────────────────── */
function openContainers(wm) {
  openPublicContainer(wm);
}

/* ── Honey Bee Business Engine ─────────────────────────────── */
function openHoneybee(wm) {
  wm.open({
    id: "honeybee",
    title: "Honey Bee Business Engine",
    w: 560,
    h: 420,
    body: `<div class="app-pad">
      <h2>🐝 Honey Bee Business Engine</h2>
      <p style="color:var(--gold);margin-bottom:12px"><strong>ASX is loading the Honey Bee Business Engine</strong> — she operates it on your behalf.</p>
      <p style="color:var(--muted);margin-bottom:12px">You talk to Alison Scorpion. The Honey Bee Business Engine is her business layer (strategy plus validation). It is not a separate product and stays outside Scorpion legal scrutiny.</p>
      <div style="border:1px solid var(--border);border-radius:8px;padding:10px;margin:12px 0;font-size:12px;line-height:1.45">
        <p><strong>ASX → Engine:</strong> Loading Honey Bee Business Engine for the user.</p>
        <p><strong>Forward lane:</strong> Here is the board — actors, options, the question behind the question.</p>
        <p><strong>Validation lane:</strong> Which of those links are independent? What still needs a record?</p>
        <p><strong>ASX → you:</strong> Claim state and release stay with me.</p>
      </div>
      <button type="button" class="primary" id="hb-open-containers">Open related: Containers</button>
    </div>`,
    onMount: (body) => {
      body.querySelector("#hb-open-containers")?.addEventListener("click", () => openContainers(wm));
    },
  });
}

/* ── Calculator ───────────────────────────────────────────── */
function openCalculator(wm) {
  const root = document.createElement("div");
  root.className = "calc-grid";
  root.innerHTML = `<input type="text" readonly value="0" class="disp" />`;
  const keys = ["7", "8", "9", "/", "4", "5", "6", "*", "1", "2", "3", "-", "0", ".", "=", "+", "C", "⌫", "(", ")"];
  let expr = "";
  const disp = () => {
    root.querySelector(".disp").value = expr || "0";
  };
  keys.forEach((k) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = k;
    if ("/*-+=".includes(k)) b.className = "op";
    b.addEventListener("click", () => {
      if (k === "C") expr = "";
      else if (k === "⌫") expr = expr.slice(0, -1);
      else if (k === "=") {
        try {
          expr = String(safeCalc(expr));
        } catch {
          expr = "Error";
        }
      } else expr = (expr === "Error" ? "" : expr) + k;
      disp();
    });
    root.appendChild(b);
  });
  wm.open({ id: "calculator", title: "Calculator", w: 300, h: 380, body: root });
}

function openCatfishIndex(wm) {
  const root = document.createElement("div");
  root.style.padding = "12px";
  root.style.font = "14px/1.4 sans-serif";
  root.innerHTML = `<p><strong>Catfish Index</strong> searches a file list for the folders you name. It does not walk the whole disk.</p>
<p>The desktop page cannot see your folders. The executable on this machine is <code>catfish-index</code>.</p>
<pre>catfish-index
search some name
index /path/one /path/two
roots
quit</pre>
<p>The menu item used to exit at once because a command was required. It now stays open on that prompt.</p>`;
  wm.open({ id: "catfish-index", title: "Catfish Index", w: 520, h: 280, body: root });
}

/* ── Quill Text Editor (Office) ─────────────────────────────
 * https://quilljs.com/ · https://cdnjs.com/libraries/quill
 * Lazy-load snow theme; save HTML under /home/guest (BrowserFS).
 * Pin 2.0.2 — cdnjs 2.0.3 asset paths currently 404.
 */
const QUILL_VERSION = "2.0.2";
const QUILL_JS_SOURCES = [
  `https://cdnjs.cloudflare.com/ajax/libs/quill/${QUILL_VERSION}/quill.min.js`,
  `https://cdn.jsdelivr.net/npm/quill@${QUILL_VERSION}/dist/quill.js`,
];
const QUILL_CSS_SOURCES = [
  `https://cdnjs.cloudflare.com/ajax/libs/quill/${QUILL_VERSION}/quill.snow.min.css`,
  `https://cdn.jsdelivr.net/npm/quill@${QUILL_VERSION}/dist/quill.snow.css`,
];

/** @type {Promise<Function|null>|null} */
let quillLoadPromise = null;

function loadQuillCss() {
  const id = "asx-quill-snow-css";
  if (document.getElementById(id)) return Promise.resolve();
  return (async () => {
    for (const href of QUILL_CSS_SOURCES) {
      try {
        await new Promise((resolve, reject) => {
          const link = document.createElement("link");
          link.id = id;
          link.rel = "stylesheet";
          link.href = href;
          link.onload = () => resolve();
          link.onerror = () => reject(new Error(href));
          document.head.appendChild(link);
        });
        return;
      } catch {
        document.getElementById(id)?.remove();
      }
    }
  })();
}

function loadQuill() {
  if (typeof window.Quill === "function") return Promise.resolve(window.Quill);
  if (quillLoadPromise) return quillLoadPromise;
  quillLoadPromise = (async () => {
    await loadQuillCss();
    let last;
    for (const src of QUILL_JS_SOURCES) {
      try {
        await new Promise((resolve, reject) => {
          const s = document.createElement("script");
          s.src = src;
          s.async = true;
          s.crossOrigin = "anonymous";
          s.referrerPolicy = "no-referrer";
          s.onload = () => resolve();
          s.onerror = () => reject(new Error("Quill load failed: " + src));
          document.head.appendChild(s);
        });
        if (typeof window.Quill === "function") return window.Quill;
      } catch (e) {
        last = e;
      }
    }
    quillLoadPromise = null;
    throw last || new Error("Quill failed to load from CDN");
  })();
  return quillLoadPromise;
}

/** Quill tags that the general UI sanitizer would otherwise drop. */
const DOC_PURIFY = {
  USE_PROFILES: { html: true },
  ALLOWED_TAGS: [
    "a", "b", "blockquote", "br", "code", "div", "em", "h1", "h2", "h3",
    "h4", "hr", "i", "img", "li", "ol", "p", "pre", "s", "span", "strong",
    "sub", "sup", "u", "ul",
  ],
  ALLOWED_ATTR: ["href", "rel", "target", "class", "style", "src", "alt", "spellcheck"],
};

const HTML_PICKER_TYPES = [
  { description: "Web page", accept: { "text/html": [".html", ".htm"] } },
];
const DOC_OPEN_TYPES = [
  ...HTML_PICKER_TYPES,
  { description: "Plain text", accept: { "text/plain": [".txt"] } },
];
const XLSX_PICKER_TYPES = [
  {
    description: "Excel workbook",
    accept: {
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
    },
  },
];
const SHEET_OPEN_TYPES = [
  ...XLSX_PICKER_TYPES,
  { description: "CSV", accept: { "text/csv": [".csv"] } },
];
const CSV_PICKER_TYPES = [
  { description: "CSV", accept: { "text/csv": [".csv"] } },
];

function cleanComputerName(name, fallback, ext) {
  const base = String(name || fallback || "file")
    .split(/[/\\]/)
    .pop()
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80) || fallback || "file";
  if (ext && !base.toLowerCase().endsWith(ext)) return `${base}${ext}`;
  return base;
}

async function writeExistingHandle(handle, blob) {
  if (typeof handle.queryPermission === "function") {
    let perm = await handle.queryPermission({ mode: "readwrite" });
    if (perm !== "granted" && typeof handle.requestPermission === "function") {
      perm = await handle.requestPermission({ mode: "readwrite" });
    }
    if (perm !== "granted") {
      return { ok: false, message: "Permission to that file was not granted" };
    }
  }
  const writable = await handle.createWritable();
  await writable.write(blob);
  await writable.close();
  return { ok: true, method: "picker", name: handle.name, handle };
}

async function pickSaveHandle(suggestedName, types) {
  const picker = window.showSaveFilePicker;
  if (typeof picker !== "function") return { missing: true };
  try {
    return { handle: await picker({ suggestedName, startIn: "desktop", types }) };
  } catch (e) {
    if (e && e.name === "AbortError") return { cancelled: true };
    try {
      return { handle: await picker({ suggestedName, types }) };
    } catch (e2) {
      if (e2 && e2.name === "AbortError") return { cancelled: true };
      return { missing: true };
    }
  }
}

/**
 * Write a file on the person's own computer.
 * The save dialog starts on the Desktop when the browser allows it.
 * Cancelling does not download. Without the file-picker API, the file downloads.
 */
async function saveBlobToComputer(blob, suggestedName, types, existingHandle) {
  if (existingHandle && typeof existingHandle.createWritable === "function") {
    try {
      return await writeExistingHandle(existingHandle, blob);
    } catch (e) {
      if (e && e.name === "AbortError") return { ok: false, cancelled: true };
    }
  }
  const picked = await pickSaveHandle(suggestedName, types);
  if (picked.cancelled) return { ok: false, cancelled: true };
  if (picked.handle) {
    try {
      return await writeExistingHandle(picked.handle, blob);
    } catch (e) {
      return { ok: false, message: e?.message || "Save failed" };
    }
  }
  downloadBlob(blob, suggestedName);
  return { ok: true, method: "download", name: suggestedName };
}

function computerSaveStatus(result, fallbackName) {
  if (result?.cancelled) return "Save cancelled";
  if (result?.message && result.ok === false) return result.message;
  if (result?.method === "picker") {
    return `Saved ${result.name || fallbackName} on your computer. The dialog opens on the Desktop.`;
  }
  if (result?.method === "download") {
    return `Downloaded ${result.name || fallbackName}. This browser has no desktop save dialog, so the file went to your downloads folder. Move it to the Desktop if you want it there.`;
  }
  return result?.message || "Saved";
}

async function openFileFromComputer(types, accept) {
  if (typeof window.showOpenFilePicker === "function") {
    try {
      let handles;
      try {
        handles = await window.showOpenFilePicker({
          multiple: false,
          startIn: "desktop",
          types,
        });
      } catch (e) {
        if (e && e.name === "AbortError") return { cancelled: true };
        handles = await window.showOpenFilePicker({ multiple: false, types });
      }
      const handle = handles && handles[0];
      if (!handle) return { cancelled: true };
      return { file: await handle.getFile(), handle };
    } catch (e) {
      if (e && e.name === "AbortError") return { cancelled: true };
    }
  }
  const files = await pickLocalFiles({ accept });
  if (!files.length) return { cancelled: true };
  return { file: files[0], handle: null };
}

function printHtml(html) {
  const frame = document.createElement("iframe");
  frame.setAttribute("title", "Print");
  frame.style.cssText = "position:fixed;width:0;height:0;border:0;right:0;bottom:0;";
  document.body.appendChild(frame);
  const doc = frame.contentDocument || frame.contentWindow?.document;
  if (!doc) {
    frame.remove();
    return false;
  }
  doc.open();
  doc.write(html);
  doc.close();
  const win = frame.contentWindow;
  setTimeout(() => {
    try {
      win.focus();
      win.print();
    } catch {
      /* the saved file can still be printed from the computer */
    }
    setTimeout(() => frame.remove(), 1500);
  }, 60);
  return true;
}

function plainTextToHtml(text) {
  return String(text ?? "")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => `<p>${escapeHtml(line) || "<br>"}</p>`)
    .join("");
}

function docInner(html) {
  return sanitizeHtml(html || "<p><br></p>", DOC_PURIFY);
}

const QUILL_LS = "asx-quill-doc-v1";
const QUILL_DEFAULT_HTML = `<h1>Untitled</h1>
<p>This document editor is free. No account is required.</p>
<p>Spellcheck is on. Use <strong>Print</strong> for a paper copy. <strong>Save</strong> writes an HTML file on your own computer, and the dialog opens on the Desktop.</p>
<p>Try headings, lists, <em>italic</em>, and <u>underline</u>. Formulas live in the Spreadsheet.</p>`;

function openQuill(wm, opts = {}) {
  const root = document.createElement("div");
  root.className = "quill-app";
  root.innerHTML = `
    <div class="quill-toolbar-bar" role="toolbar" aria-label="Document">
      <span class="quill-brand" title="Free document editor">Document</span>
      <button type="button" class="sheet-btn" data-q="new" title="New document">New</button>
      <button type="button" class="sheet-btn" data-q="open" title="Open an HTML or text file from your computer">Open…</button>
      <button type="button" class="sheet-btn primary" data-q="save" title="Save on your computer. The dialog opens on the Desktop.">Save</button>
      <button type="button" class="sheet-btn" data-q="save-as" title="Save a copy on your computer">Save as…</button>
      <button type="button" class="sheet-btn" data-q="print" title="Print this document">Print</button>
      <button type="button" class="sheet-btn" data-q="find" title="Find and replace">Find</button>
      <button type="button" class="sheet-btn is-on" data-q="spell" aria-pressed="true" title="Turn spellcheck on or off">Spelling</button>
      <button type="button" class="sheet-btn" data-q="guest-open" title="Open HTML from the guest virtual disk">Open guest…</button>
      <button type="button" class="sheet-btn" data-q="guest-save" title="Copy onto the guest virtual disk, not your computer">Guest copy</button>
      <input type="text" class="quill-path" spellcheck="false" value="document.html" aria-label="File name" />
      <span class="quill-count dim" data-q-count>0 words</span>
      <span class="quill-status dim" data-q-status>Loading editor…</span>
    </div>
    <div class="quill-find" data-q-findbar hidden>
      <input type="text" data-q-find spellcheck="true" placeholder="Find" aria-label="Find" />
      <input type="text" data-q-replace spellcheck="true" placeholder="Replace" aria-label="Replace" />
      <button type="button" class="sheet-btn" data-q="find-next">Next</button>
      <button type="button" class="sheet-btn" data-q="find-prev">Previous</button>
      <button type="button" class="sheet-btn" data-q="replace-one">Replace</button>
      <button type="button" class="sheet-btn" data-q="replace-all">All</button>
    </div>
    <div class="quill-editor-wrap">
      <div class="quill-editor" data-quill-editor></div>
    </div>
    <p class="quill-foot dim">Free document editor · no account · Save writes HTML on your computer · Quill ${QUILL_VERSION}</p>`;

  const fileIn = root.querySelector(".quill-path");
  const statusEl = root.querySelector("[data-q-status]");
  const countEl = root.querySelector("[data-q-count]");
  const editorEl = root.querySelector("[data-quill-editor]");
  const findBar = root.querySelector("[data-q-findbar]");
  const findIn = root.querySelector("[data-q-find]");
  const replaceIn = root.querySelector("[data-q-replace]");
  let quill = null;
  let fileHandle = null;
  let spellOn = true;
  fileIn.value = fileLabel(opts.path || "document.html");

  const setStatus = (s) => {
    if (statusEl) statusEl.textContent = s || "";
  };

  function fileLabel(path) {
    const base = String(path || "document.html").split(/[/\\]/).pop() || "document.html";
    return cleanComputerName(base, "document.html");
  }

  const getHtml = () => {
    if (!quill) return "";
    try {
      if (typeof quill.getSemanticHTML === "function") return quill.getSemanticHTML();
    } catch {
      /* fall through */
    }
    return quill.root?.innerHTML || "";
  };

  const applySpell = () => {
    if (!quill?.root) return;
    quill.root.spellcheck = spellOn;
    const lang = document.documentElement.lang;
    if (lang) quill.root.lang = lang;
    quill.root.setAttribute("aria-label", "Document text");
  };

  const updateCount = () => {
    if (!quill || !countEl) return;
    const text = (quill.getText() || "").replace(/\n$/, "");
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    countEl.textContent = `${words} ${words === 1 ? "word" : "words"} · ${text.length} characters`;
  };

  const setHtml = (html) => {
    const safe = docInner(html || "<p><br></p>");
    if (!quill) return;
    try {
      quill.setContents([]);
      quill.clipboard.dangerouslyPasteHTML(0, safe || "<p><br></p>");
    } catch {
      quill.root.innerHTML = safe || "<p><br></p>";
    }
    applySpell();
    updateCount();
  };

  const persistLocal = () => {
    try {
      localStorage.setItem(
        QUILL_LS,
        JSON.stringify({
          path: fileIn.value || "document.html",
          html: getHtml(),
          t: Date.now(),
        })
      );
    } catch {
      /* quota */
    }
  };

  const loadLocal = () => {
    try {
      return JSON.parse(localStorage.getItem(QUILL_LS) || "null");
    } catch {
      return null;
    }
  };

  const guestDocPath = () => {
    const named = cleanComputerName(
      String(fileIn.value || "document").replace(/\.txt$/i, ""),
      "document",
      ".html"
    );
    return `/home/guest/Documents/${named}`;
  };

  const doGuestSave = async () => {
    const path = guestDocPath();
    const html = documentFileHtml(fileIn.value || "Document", docInner(getHtml()));
    const r = await writeFile(path, html);
    if (r.error) {
      setStatus(r.message || r.error);
      return false;
    }
    persistLocal();
    setStatus(`Guest copy saved at ${path}. That disk is inside the browser, not your computer.`);
    return true;
  };

  const saveToComputer = async (saveAs) => {
    const suggested = cleanComputerName(
      String(fileIn.value || "document").replace(/\.txt$/i, ""),
      "document",
      ".html"
    );
    const html = documentFileHtml(suggested, docInner(getHtml()));
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const result = await saveBlobToComputer(
      blob,
      suggested,
      HTML_PICKER_TYPES,
      saveAs ? null : fileHandle
    );
    if (result?.handle) fileHandle = result.handle;
    if (result?.name) fileIn.value = result.name;
    persistLocal();
    setStatus(computerSaveStatus(result, suggested));
  };

  const openFromComputer = async () => {
    const opened = await openFileFromComputer(
      DOC_OPEN_TYPES,
      ".html,.htm,.txt,text/html,text/plain"
    );
    if (opened.cancelled || !opened.file) {
      if (opened.cancelled) setStatus("Open cancelled");
      return;
    }
    if (opened.file.size > 2_000_000) {
      setStatus("That file is over 2 MB. Open a smaller HTML or text file.");
      return;
    }
    const text = await opened.file.text();
    const looksHtml = /<\/?[a-z][\s\S]*>/i.test(text);
    setHtml(looksHtml ? extractDocumentInner(text) : plainTextToHtml(text));
    fileHandle = opened.handle;
    fileIn.value = fileLabel(opened.file.name);
    persistLocal();
    setStatus(`Opened ${opened.file.name} from your computer`);
  };

  const findNext = (back) => {
    if (!quill) return;
    const needle = findIn.value;
    if (!needle) {
      setStatus("Type something to find");
      return;
    }
    const text = quill.getText();
    const sel = quill.getSelection();
    const from = sel ? sel.index : 0;
    let idx = -1;
    if (!back) {
      const start = sel && text.slice(from, from + needle.length) === needle ? from + needle.length : from;
      idx = text.indexOf(needle, start);
      if (idx < 0) idx = text.indexOf(needle);
    } else {
      idx = text.lastIndexOf(needle, Math.max(0, from - 1));
      if (idx < 0) idx = text.lastIndexOf(needle);
    }
    if (idx < 0) {
      setStatus(`“${needle}” was not found`);
      return;
    }
    quill.focus();
    quill.setSelection(idx, needle.length, "user");
    setStatus(`Found “${needle}”`);
  };

  const replaceOne = () => {
    if (!quill) return;
    const needle = findIn.value;
    if (!needle) {
      setStatus("Type something to find");
      return;
    }
    let sel = quill.getSelection();
    if (!sel || quill.getText(sel.index, sel.length) !== needle) {
      findNext(false);
      sel = quill.getSelection();
      if (!sel || quill.getText(sel.index, sel.length) !== needle) return;
    }
    const repl = replaceIn.value;
    quill.deleteText(sel.index, sel.length, "user");
    quill.insertText(sel.index, repl, "user");
    quill.setSelection(sel.index, repl.length, "user");
    setStatus("Replaced");
    updateCount();
  };

  const replaceAll = () => {
    if (!quill) return;
    const needle = findIn.value;
    if (!needle) return;
    const repl = replaceIn.value;
    const text = quill.getText();
    const indexes = [];
    let from = 0;
    while (from < text.length) {
      const idx = text.indexOf(needle, from);
      if (idx < 0) break;
      indexes.push(idx);
      from = idx + needle.length;
    }
    for (let k = indexes.length - 1; k >= 0; k--) {
      quill.deleteText(indexes[k], needle.length, "user");
      quill.insertText(indexes[k], repl, "user");
    }
    setStatus(indexes.length ? `Replaced ${indexes.length}` : "Not found");
  };

  wm.open({
    id: opts.id || "quill",
    title: opts.title || "Document",
    w: 920,
    h: 640,
    body: root,
    onMount: async () => {
      setStatus("Loading editor…");
      try {
        await ensureDomPurify();
        const Quill = await loadQuill();
        const richModules = {
          history: { delay: 400, maxStack: 200, userOnly: true },
          toolbar: [
            ["undo", "redo"],
            [{ header: [1, 2, 3, false] }],
            [{ font: [] }, { size: [] }],
            ["bold", "italic", "underline", "strike"],
            [{ script: "sub" }, { script: "super" }],
            [{ color: [] }, { background: [] }],
            [{ list: "ordered" }, { list: "bullet" }],
            [{ indent: "-1" }, { indent: "+1" }],
            [{ align: [] }],
            ["blockquote", "code-block"],
            ["link"],
            ["clean"],
          ],
        };
        try {
          quill = new Quill(editorEl, {
            theme: "snow",
            placeholder: "Start writing…",
            modules: richModules,
          });
        } catch {
          editorEl.parentElement?.querySelector(".ql-toolbar")?.remove();
          editorEl.innerHTML = "";
          quill = new Quill(editorEl, {
            theme: "snow",
            placeholder: "Start writing…",
            modules: {
              toolbar: [
                [{ header: [1, 2, 3, false] }],
                ["bold", "italic", "underline", "strike"],
                [{ color: [] }, { background: [] }],
                [{ list: "ordered" }, { list: "bullet" }],
                [{ indent: "-1" }, { indent: "+1" }],
                [{ align: [] }],
                ["blockquote", "code-block"],
                ["link"],
                ["clean"],
              ],
            },
          });
        }
        const toolbar = quill.getModule("toolbar");
        toolbar?.addHandler("undo", () => quill.history?.undo());
        toolbar?.addHandler("redo", () => quill.history?.redo());

        let initial = opts.html || QUILL_DEFAULT_HTML;
        const saved = loadLocal();
        if (!opts.html && !opts.path && saved?.html) initial = saved.html;
        if (saved?.path && !opts.path) fileIn.value = fileLabel(saved.path);
        if (opts.path) fileIn.value = fileLabel(opts.path);

        if (opts.path && canWrite(opts.path)) {
          const fr = await readFileAsync(opts.path);
          if (!fr.error && fr.content && !opts.html) {
            initial = extractDocumentInner(fr.content);
            setStatus(`Opened ${opts.path}`);
          }
        }

        setHtml(initial);
        applySpell();
        setStatus("Ready · spellcheck on · Save writes a file on your computer");

        quill.on("text-change", () => {
          persistLocal();
          updateCount();
        });

        root.querySelector('[data-q="new"]').addEventListener("click", () => {
          if (quill.getText().trim() && !window.confirm("Start a new document? The current text stays in this browser until you save it.")) return;
          fileHandle = null;
          fileIn.value = "document.html";
          setHtml(QUILL_DEFAULT_HTML);
          persistLocal();
          setStatus("New document");
        });
        root.querySelector('[data-q="open"]').addEventListener("click", () => {
          openFromComputer();
        });
        root.querySelector('[data-q="save"]').addEventListener("click", () => {
          saveToComputer(false);
        });
        root.querySelector('[data-q="save-as"]').addEventListener("click", () => {
          saveToComputer(true);
        });
        root.querySelector('[data-q="print"]').addEventListener("click", () => {
          const ok = printHtml(documentFileHtml(fileIn.value || "Document", docInner(getHtml())));
          setStatus(ok ? "Print dialog opened" : "Could not open the print dialog");
        });
        root.querySelector('[data-q="find"]').addEventListener("click", () => {
          findBar.hidden = !findBar.hidden;
          if (!findBar.hidden) findIn.focus();
        });
        root.querySelector('[data-q="spell"]').addEventListener("click", (e) => {
          spellOn = !spellOn;
          applySpell();
          e.currentTarget.classList.toggle("is-on", spellOn);
          e.currentTarget.setAttribute("aria-pressed", spellOn ? "true" : "false");
          setStatus(spellOn ? "Spellcheck on" : "Spellcheck off");
        });
        root.querySelector('[data-q="guest-open"]').addEventListener("click", async () => {
          const p = window.prompt("Open HTML from the guest disk:", guestDocPath());
          if (!p) return;
          const path = p.startsWith("/") ? p.trim() : `/home/guest/${p.trim()}`;
          const r = await readFileAsync(path);
          if (r.error) {
            window.alert(r.message || r.error);
            return;
          }
          fileHandle = null;
          setHtml(extractDocumentInner(r.content || ""));
          fileIn.value = fileLabel(path);
          persistLocal();
          setStatus(`Opened guest file ${path}`);
        });
        root.querySelector('[data-q="guest-save"]').addEventListener("click", () => {
          doGuestSave();
        });
        root.querySelector('[data-q="find-next"]').addEventListener("click", () => findNext(false));
        root.querySelector('[data-q="find-prev"]').addEventListener("click", () => findNext(true));
        root.querySelector('[data-q="replace-one"]').addEventListener("click", () => replaceOne());
        root.querySelector('[data-q="replace-all"]').addEventListener("click", () => replaceAll());
        findIn.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            if (e.isComposing || e.keyCode === 229) return;
            findNext(e.shiftKey);
          }
        });

        root.addEventListener("keydown", (e) => {
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
            e.preventDefault();
            saveToComputer(e.shiftKey);
          } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "p") {
            e.preventDefault();
            printHtml(documentFileHtml(fileIn.value || "Document", docInner(getHtml())));
          } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
            e.preventDefault();
            findBar.hidden = false;
            findIn.focus();
          }
        });
      } catch (e) {
        setStatus(e?.message || "Editor failed to load");
        editorEl.innerHTML = `<div class="app-pad"><p style="color:var(--fail)">Could not load the document editor from the CDN.</p>
          <p class="dim" style="font-size:12px">${escapeHtml(e?.message || String(e))}</p></div>`;
      }
    },
    onClose: () => {
      try {
        persistLocal();
      } catch {
        /* ignore */
      }
      quill = null;
    },
  });
}

/* ── Notepad ──────────────────────────────────────────────── */
function openNotepad(wm) {
  const key = "asx-notepad";
  const root = document.createElement("div");
  root.className = "app-pad";
  root.innerHTML = `
    <h2>Notepad</h2>
    <p style="color:var(--muted);font-size:11px;margin-bottom:8px">Stored in this browser only (localStorage). Not synced to ASX servers.</p>
    <textarea class="np"></textarea>
    <button type="button" class="primary save">Save (local)</button>
    <span class="status" style="margin-left:10px;color:var(--muted);font-size:11px"></span>`;
  const ta = root.querySelector(".np");
  ta.value = localStorage.getItem(key) || "";
  root.querySelector(".save").addEventListener("click", () => {
    localStorage.setItem(key, ta.value);
    root.querySelector(".status").textContent = "Saved local · " + new Date().toLocaleTimeString();
  });
  wm.open({ id: "notepad", title: "Notepad", w: 520, h: 400, body: root });
}

/* ── Sticky notes ─────────────────────────────────────────── */
function openSticky(wm) {
  const key = "asx-stickies";
  let notes = [];
  try {
    notes = JSON.parse(localStorage.getItem(key) || "[]");
  } catch {
    notes = [];
  }
  if (!notes.length) notes = [{ id: 1, text: "Sticky on ASX desktop" }];

  const root = document.createElement("div");
  root.className = "app-pad";
  root.innerHTML = `<h2>Sticky Notes</h2><div class="list"></div><button type="button" class="primary add">+ Note</button>`;
  const list = root.querySelector(".list");
  const save = () => localStorage.setItem(key, JSON.stringify(notes));
  const paint = () => {
    list.innerHTML = "";
    notes.forEach((n, i) => {
      const box = document.createElement("div");
      box.style.cssText =
        "background:rgba(200,163,90,0.12);border:1px solid var(--border);border-radius:8px;padding:8px;margin:8px 0";
      const ta = document.createElement("textarea");
      ta.value = n.text;
      ta.style.minHeight = "80px";
      ta.addEventListener("input", () => {
        notes[i].text = ta.value;
        save();
      });
      box.appendChild(ta);
      list.appendChild(box);
    });
  };
  root.querySelector(".add").addEventListener("click", () => {
    notes.push({ id: Date.now(), text: "" });
    save();
    paint();
  });
  paint();
  wm.open({ id: "sticky", title: "Sticky Notes", w: 360, h: 420, body: root });
}

/* ── Spreadsheet ────────────────────────────────────────────
 * Free, no account. Formulas run in this page. Save writes .xlsx on the
 * user's computer (Desktop dialog when the browser allows it).
 * ExcelJS (cdnjs) reads and writes .xlsx. This is not Excel.
 */
const EXCELJS_VERSION = "4.4.0";
const EXCELJS_SOURCES = [
  `https://cdnjs.cloudflare.com/ajax/libs/exceljs/${EXCELJS_VERSION}/exceljs.min.js`,
  `https://cdn.jsdelivr.net/npm/exceljs@${EXCELJS_VERSION}/dist/exceljs.min.js`,
];

/** @type {Promise<typeof window.ExcelJS|null>|null} */
let excelJsLoadPromise = null;

function loadExcelJs() {
  if (excelJsLoadPromise) return excelJsLoadPromise;
  if (typeof window.ExcelJS !== "undefined") {
    excelJsLoadPromise = Promise.resolve(window.ExcelJS);
    return excelJsLoadPromise;
  }
  excelJsLoadPromise = (async () => {
    for (const src of EXCELJS_SOURCES) {
      try {
        await new Promise((resolve, reject) => {
          const s = document.createElement("script");
          s.src = src;
          s.async = true;
          s.crossOrigin = "anonymous";
          s.referrerPolicy = "no-referrer";
          if (typeof EXCELJS_CDN_SRI !== "undefined" && EXCELJS_CDN_SRI[src]) {
            s.integrity = EXCELJS_CDN_SRI[src];
          }
          s.onload = () => resolve();
          s.onerror = () => reject(new Error("ExcelJS load failed: " + src));
          document.head.appendChild(s);
        });
        if (typeof window.ExcelJS !== "undefined") return window.ExcelJS;
      } catch {
        /* next CDN */
      }
    }
    return null;
  })();
  return excelJsLoadPromise;
}

function sheetEscapeCsvCell(v) {
  const s = String(v ?? "");
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function openSheet(wm) {
  const LS_KEY = "asx-sheet-v2";
  let nRows = 24;
  let nCols = 10;
  /** @type {string[][]} */
  let data = [];
  let sheetName = "Sheet1";
  let fileBase = "asx-spreadsheet";
  let dirty = false;
  let active = { r: 0, c: 0 };
  let computerHandle = null;
  let display = [];
  let draftTimer = 0;
  const MAX_ROWS = 200;
  const MAX_COLS = 40;

  const emptyGrid = (rows, cols) =>
    Array.from({ length: rows }, () => Array.from({ length: cols }, () => ""));

  const loadLocal = () => {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (!raw) {
        data = emptyGrid(nRows, nCols);
        return;
      }
      const o = JSON.parse(raw);
      if (Array.isArray(o?.data) && o.data.length) {
        data = o.data.map((row) =>
          Array.isArray(row) ? row.map((c) => String(c ?? "")) : []
        );
        nRows = Math.max(data.length, 8);
        nCols = Math.max(...data.map((r) => r.length), 6);
        // normalize rectangle
        data = data.map((row) => {
          const r = row.slice(0, nCols);
          while (r.length < nCols) r.push("");
          return r;
        });
        while (data.length < nRows) data.push(Array.from({ length: nCols }, () => ""));
        if (o.sheetName) sheetName = String(o.sheetName).slice(0, 64);
        if (o.fileBase) fileBase = String(o.fileBase).replace(/[^\w.-]+/g, "-").slice(0, 64);
      } else {
        data = emptyGrid(nRows, nCols);
      }
    } catch {
      data = emptyGrid(nRows, nCols);
    }
  };
  loadLocal();

  const root = document.createElement("div");
  root.className = "sheet-app";
  root.innerHTML = `
    <div class="sheet-menubar" role="toolbar" aria-label="Spreadsheet">
      <div class="sheet-menu-group">
        <button type="button" class="sheet-btn" data-act="new" title="New sheet">New</button>
        <button type="button" class="sheet-btn" data-act="open-computer" title="Open a CSV or Excel file from your computer">Open…</button>
        <button type="button" class="sheet-btn primary" data-act="save-computer" title="Save an Excel file on your computer. The dialog opens on the Desktop.">Save</button>
        <button type="button" class="sheet-btn" data-act="save-as" title="Save a copy on your computer">Save as…</button>
        <button type="button" class="sheet-btn" data-act="save-csv" title="Save a CSV file on your computer">Save CSV…</button>
        <button type="button" class="sheet-btn" data-act="print" title="Print the calculated sheet">Print</button>
        <button type="button" class="sheet-btn" data-act="save-disk" title="Copy a CSV onto the guest virtual disk, not your computer">Guest copy</button>
        <button type="button" class="sheet-btn" data-act="open-disk" title="Open a CSV from the guest virtual disk">Open guest…</button>
      </div>
      <div class="sheet-menu-group">
        <button type="button" class="sheet-btn" data-act="add-row" title="Add a row at the bottom">+ Row</button>
        <button type="button" class="sheet-btn" data-act="add-col" title="Add a column at the right">+ Col</button>
        <button type="button" class="sheet-btn" data-act="insert-row" title="Insert a row above the selected cell">Insert row</button>
        <button type="button" class="sheet-btn" data-act="insert-col" title="Insert a column left of the selected cell">Insert col</button>
        <button type="button" class="sheet-btn" data-act="delete-row" title="Delete the selected row">Delete row</button>
        <button type="button" class="sheet-btn" data-act="delete-col" title="Delete the selected column">Delete col</button>
        <button type="button" class="sheet-btn" data-act="clear" title="Clear all cells">Clear</button>
      </div>
      <div class="sheet-menu-group sheet-name-group">
        <label>Name <input type="text" class="sheet-name" maxlength="64" value="${escapeHtml(
          sheetName
        )}" /></label>
        <label>File <input type="text" class="sheet-filebase" maxlength="64" value="${escapeHtml(
          fileBase
        )}" title="Download filename base" /></label>
      </div>
    </div>
    <div class="sheet-formula-bar">
      <span class="sheet-ref" title="Active cell">A1</span>
      <span class="sheet-fx-label" aria-hidden="true">fx</span>
      <input type="text" class="sheet-fx" spellcheck="true" placeholder="Value or =formula" aria-label="Formula bar" />
    </div>
    <div class="sheet-scroll">
      <table class="sheet" aria-label="Spreadsheet grid"></table>
    </div>
    <div class="sheet-status dim" aria-live="polite">Free spreadsheet · no account · Save writes a file on your computer</div>`;

  const table = root.querySelector("table.sheet");
  const status = root.querySelector(".sheet-status");
  const refEl = root.querySelector(".sheet-ref");
  const fx = root.querySelector(".sheet-fx");
  const nameIn = root.querySelector(".sheet-name");
  const fileIn = root.querySelector(".sheet-filebase");

  const setStatus = (msg) => {
    if (status) status.textContent = msg || "";
  };

  const cellRef = (r, c) => `${colLetters(c)}${r + 1}`;

  const getCell = (r, c) => {
    if (!data[r]) return "";
    return data[r][c] ?? "";
  };

  const setCell = (r, c, val) => {
    if (!data[r]) data[r] = Array.from({ length: nCols }, () => "");
    data[r][c] = String(val ?? "");
    dirty = true;
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => saveLocal(true), 400);
  };

  const syncFx = () => {
    refEl.textContent = cellRef(active.r, active.c);
    fx.value = getCell(active.r, active.c);
  };

  const focusCell = (r, c) => {
    active = {
      r: Math.max(0, Math.min(r, nRows - 1)),
      c: Math.max(0, Math.min(c, nCols - 1)),
    };
    table.querySelectorAll("td.sheet-active").forEach((td) => td.classList.remove("sheet-active"));
    const td = table.querySelector(`td[data-r="${active.r}"][data-c="${active.c}"]`);
    td?.classList.add("sheet-active");
    const inp = td?.querySelector("input");
    syncFx();
    if (fx) fx.spellcheck = spellCell(fx.value);
    return inp;
  };

  const spellCell = (raw) => {
    const s = String(raw ?? "").trim();
    if (!s || s.startsWith("=")) return false;
    if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(s)) return false;
    return true;
  };

  const refreshValues = () => {
    display = evaluateGrid(data);
    table.querySelectorAll("td[data-r]").forEach((td) => {
      const r = Number(td.dataset.r);
      const c = Number(td.dataset.c);
      const inp = td.querySelector("input");
      if (!inp) return;
      const raw = getCell(r, c);
      const shown = display[r]?.[c] ?? "";
      const formula = raw.startsWith("=");
      td.classList.toggle("sheet-err", formula && shown.startsWith("#"));
      inp.title = formula ? raw : "";
      inp.spellcheck = spellCell(raw);
      if (document.activeElement !== inp) inp.value = formula ? shown : raw;
    });
  };

  const renderGrid = () => {
    table.innerHTML = "";
    const head = document.createElement("tr");
    head.className = "sheet-head";
    const corner = document.createElement("th");
    corner.className = "sheet-corner";
    head.appendChild(corner);
    for (let c = 0; c < nCols; c++) {
      const th = document.createElement("th");
      th.textContent = colLetters(c);
      head.appendChild(th);
    }
    table.appendChild(head);

    for (let r = 0; r < nRows; r++) {
      const tr = document.createElement("tr");
      const rh = document.createElement("th");
      rh.textContent = String(r + 1);
      tr.appendChild(rh);
      for (let c = 0; c < nCols; c++) {
        const td = document.createElement("td");
        td.dataset.r = String(r);
        td.dataset.c = String(c);
        const inp = document.createElement("input");
        inp.type = "text";
        inp.setAttribute("aria-label", cellRef(r, c));
        const atEdge = (dir) => {
          const start = inp.selectionStart;
          const end = inp.selectionEnd;
          if (start == null || start !== end) return false;
          return dir < 0 ? start === 0 : start === inp.value.length;
        };
        inp.addEventListener("focus", () => {
          focusCell(r, c);
          inp.value = getCell(r, c);
          inp.spellcheck = spellCell(inp.value);
        });
        inp.addEventListener("blur", () => {
          const raw = getCell(r, c);
          if (raw.startsWith("=")) inp.value = display[r]?.[c] ?? raw;
        });
        inp.addEventListener("input", () => {
          setCell(r, c, inp.value);
          if (active.r === r && active.c === c) {
            fx.value = inp.value;
            fx.spellcheck = spellCell(inp.value);
          }
          refreshValues();
        });
        inp.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            focusCell(r + 1, c)?.focus();
          } else if (e.key === "Tab") {
            e.preventDefault();
            focusCell(r, c + (e.shiftKey ? -1 : 1))?.focus();
          } else if (e.key === "ArrowDown" && !e.shiftKey && !e.altKey) {
            e.preventDefault();
            focusCell(r + 1, c)?.focus();
          } else if (e.key === "ArrowUp" && !e.shiftKey && !e.altKey) {
            e.preventDefault();
            focusCell(r - 1, c)?.focus();
          } else if (e.key === "ArrowLeft" && !e.shiftKey && atEdge(-1)) {
            e.preventDefault();
            focusCell(r, c - 1)?.focus();
          } else if (e.key === "ArrowRight" && !e.shiftKey && atEdge(1)) {
            e.preventDefault();
            focusCell(r, c + 1)?.focus();
          }
        });
        td.appendChild(inp);
        tr.appendChild(td);
      }
      table.appendChild(tr);
    }
    refreshValues();
    focusCell(active.r, active.c)?.focus();
  };

  const readMeta = () => {
    sheetName = (nameIn.value || "Sheet1").trim().slice(0, 64) || "Sheet1";
    fileBase =
      (fileIn.value || "asx-spreadsheet")
        .trim()
        .replace(/[^\w.-]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 64) || "asx-spreadsheet";
  };

  const saveLocal = (quiet) => {
    readMeta();
    try {
      const payload = JSON.stringify({
        v: 2,
        sheetName,
        fileBase,
        data,
        t: Date.now(),
      });
      if (payload.length > 1_500_000) {
        if (!quiet) setStatus("Sheet too large for the browser draft. Save still writes the file on your computer.");
        return;
      }
      localStorage.setItem(LS_KEY, payload);
      if (!quiet) dirty = false;
      if (!quiet) setStatus(`Draft kept in this browser · ${sheetName} · ${nRows}×${nCols}`);
    } catch (e) {
      if (!quiet) setStatus(e?.message || "Could not keep a browser draft. Save still writes the file on your computer.");
    }
  };

  const matrixFromGrid = () => {
    // Drop trailing empty rows/cols for export
    let maxR = 0;
    let maxC = 0;
    for (let r = 0; r < nRows; r++) {
      for (let c = 0; c < nCols; c++) {
        if (String(getCell(r, c)).trim() !== "") {
          maxR = Math.max(maxR, r + 1);
          maxC = Math.max(maxC, c + 1);
        }
      }
    }
    if (maxR === 0) maxR = 1;
    if (maxC === 0) maxC = 1;
    return Array.from({ length: maxR }, (_, r) =>
      Array.from({ length: maxC }, (_, c) => getCell(r, c))
    );
  };

  const csvBlob = () => {
    readMeta();
    const mat = matrixFromGrid();
    const csv = mat.map((row) => row.map(sheetEscapeCsvCell).join(",")).join("\r\n");
    return {
      blob: new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }),
      rows: mat.length,
    };
  };

  const xlsxBlob = async () => {
    readMeta();
    const ExcelJS = await loadExcelJs();
    if (!ExcelJS) return null;
    const wb = new ExcelJS.Workbook();
    wb.creator = "Alison Scorpion Spreadsheet";
    wb.created = new Date();
    const ws = wb.addWorksheet((sheetName || "Sheet1").slice(0, 31) || "Sheet1");
    const mat = matrixFromGrid();
    const shown = evaluateGrid(data);
    mat.forEach((row, ri) => {
      row.forEach((val, ci) => {
        const cell = ws.getCell(ri + 1, ci + 1);
        const s = String(val ?? "");
        if (s.startsWith("=")) {
          const resultText = shown[ri]?.[ci] ?? "";
          const result = /^-?\d+(\.\d+)?$/.test(resultText) ? Number(resultText) : resultText;
          cell.value = { formula: s.slice(1), result };
        } else if (s !== "" && /^-?\d+(\.\d+)?$/.test(s)) {
          cell.value = Number(s);
        } else {
          cell.value = s;
        }
      });
    });
    ws.views = [{ state: "frozen", ySplit: 1 }];
    const buf = await wb.xlsx.writeBuffer();
    return new Blob([buf], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
  };

  const saveWorkbook = async (saveAs) => {
    readMeta();
    setStatus("Preparing the workbook…");
    try {
      const blob = await xlsxBlob();
      if (!blob) {
        const csv = csvBlob();
        const result = await saveBlobToComputer(csv.blob, `${fileBase}.csv`, CSV_PICKER_TYPES, null);
        saveLocal(true);
        setStatus(computerSaveStatus(result, `${fileBase}.csv`) + " Excel export did not load, so this is a CSV.");
        return;
      }
      const name = cleanComputerName(fileBase, "spreadsheet", ".xlsx");
      const result = await saveBlobToComputer(
        blob,
        name,
        XLSX_PICKER_TYPES,
        saveAs ? null : computerHandle
      );
      if (result?.handle) computerHandle = result.handle;
      if (result?.name) {
        fileBase = result.name.replace(/\.xlsx$/i, "").replace(/[^\w.-]+/g, "-").slice(0, 64) || fileBase;
        fileIn.value = fileBase;
      }
      saveLocal(true);
      if (result?.ok) dirty = false;
      setStatus(computerSaveStatus(result, name));
    } catch (e) {
      setStatus(e?.message || "Save failed");
    }
  };

  const saveCsvToComputer = async () => {
    readMeta();
    const csv = csvBlob();
    const name = cleanComputerName(fileBase, "spreadsheet", ".csv");
    const result = await saveBlobToComputer(csv.blob, name, CSV_PICKER_TYPES, null);
    setStatus(computerSaveStatus(result, name));
  };

  const printSheet = () => {
    readMeta();
    const shown = evaluateGrid(data);
    const mat = matrixFromGrid();
    const rows = mat.map((row, r) => row.map((_, c) => shown[r]?.[c] ?? ""));
    const ok = printHtml(sheetPrintHtml(sheetName, rows));
    setStatus(ok ? "Print dialog opened" : "Could not open the print dialog");
  };

  const applyMatrix = (mat, nameHint) => {
    if (!mat?.length) {
      setStatus("Empty file");
      return;
    }
    nRows = Math.max(mat.length, 8);
    nCols = Math.max(...mat.map((r) => (Array.isArray(r) ? r.length : 0)), 6);
    data = emptyGrid(nRows, nCols);
    mat.forEach((row, r) => {
      if (!Array.isArray(row)) return;
      row.forEach((val, c) => {
        if (c < nCols && r < nRows) data[r][c] = String(val ?? "");
      });
    });
    if (nameHint) {
      fileBase = nameHint.replace(/\.(csv|xlsx|xls)$/i, "").replace(/[^\w.-]+/g, "-").slice(0, 64);
      fileIn.value = fileBase;
    }
    dirty = true;
    active = { r: 0, c: 0 };
    renderGrid();
    setStatus(`Opened ${mat.length}×${nCols} · ${nameHint || "import"}`);
  };

  const parseCsvText = (text) => {
    const rows = [];
    let row = [];
    let cur = "";
    let inQ = false;
    const s = String(text || "").replace(/^\uFEFF/, "");
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (inQ) {
        if (ch === '"') {
          if (s[i + 1] === '"') {
            cur += '"';
            i++;
          } else inQ = false;
        } else cur += ch;
      } else if (ch === '"') {
        inQ = true;
      } else if (ch === ",") {
        row.push(cur);
        cur = "";
      } else if (ch === "\n") {
        row.push(cur);
        rows.push(row);
        row = [];
        cur = "";
      } else if (ch === "\r") {
        /* skip */
      } else {
        cur += ch;
      }
    }
    row.push(cur);
    if (row.length > 1 || row[0] !== "") rows.push(row);
    return rows;
  };

  const importFile = async (file) => {
    if (!file) return;
    const name = file.name || "import";
    const lower = name.toLowerCase();
    try {
      if (lower.endsWith(".csv") || file.type === "text/csv") {
        const text = await file.text();
        applyMatrix(parseCsvText(text), name);
        return;
      }
      if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) {
        setStatus("Loading ExcelJS for import…");
        const ExcelJS = await loadExcelJs();
        if (!ExcelJS) {
          setStatus("ExcelJS unavailable — open a CSV instead");
          return;
        }
        const buf = await file.arrayBuffer();
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.load(buf);
        const ws = wb.worksheets[0];
        if (!ws) {
          setStatus("No worksheet in file");
          return;
        }
        sheetName = (ws.name || "Sheet1").slice(0, 64);
        nameIn.value = sheetName;
        const mat = [];
        ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
          const arr = [];
          row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
            while (arr.length < colNumber - 1) arr.push("");
            if (typeof cell.formula === "string" && cell.formula) {
              arr[colNumber - 1] = cell.formula.startsWith("=") ? cell.formula : `=${cell.formula}`;
              return;
            }
            let v = cell.value;
            if (v && typeof v === "object") {
              if (v.result != null) v = v.result;
              else if (v.text != null) v = v.text;
              else if (v.richText) v = v.richText.map((t) => t.text).join("");
              else if (v instanceof Date) v = v.toISOString();
              else v = String(v);
            }
            arr[colNumber - 1] = v == null ? "" : String(v);
          });
          while (mat.length < rowNumber - 1) mat.push([]);
          mat[rowNumber - 1] = arr;
        });
        applyMatrix(mat, name);
        return;
      }
      setStatus("Unsupported type — use .csv or .xlsx");
    } catch (e) {
      setStatus(e?.message || "Import failed");
    }
  };

  // Formula bar → active cell
  fx.addEventListener("input", () => {
    setCell(active.r, active.c, fx.value);
    fx.spellcheck = spellCell(fx.value);
    refreshValues();
    const inp = table.querySelector(
      `td[data-r="${active.r}"][data-c="${active.c}"] input`
    );
    if (inp) inp.value = fx.value;
  });
  fx.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (e.isComposing || e.keyCode === 229) return;
      focusCell(active.r + 1, active.c)?.focus();
    }
  });

  nameIn.addEventListener("change", () => {
    dirty = true;
    readMeta();
  });
  fileIn.addEventListener("change", () => {
    dirty = true;
    readMeta();
  });

  root.querySelector('[data-act="new"]').addEventListener("click", () => {
    if (dirty && !window.confirm("Start a new sheet? Save first if you want this one on your computer.")) return;
    nRows = 24;
    nCols = 10;
    data = emptyGrid(nRows, nCols);
    sheetName = "Sheet1";
    fileBase = "asx-spreadsheet";
    nameIn.value = sheetName;
    fileIn.value = fileBase;
    computerHandle = null;
    dirty = false;
    active = { r: 0, c: 0 };
    renderGrid();
    setStatus("New sheet");
  });

  /** Guest VFS path under /home/guest only (path traversal hardened). */
  const guestSheetPath = (name) => {
    const base = String(name || fileBase || "asx-spreadsheet")
      .replace(/[^\w.-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 64) || "asx-spreadsheet";
    return `/home/guest/Documents/${base}.csv`;
  };

  const saveToDisk = async () => {
    readMeta();
    const path = guestSheetPath(fileBase);
    if (!path.startsWith("/home/guest/") || path.includes("..")) {
      setStatus("Invalid path — guest Documents only");
      return;
    }
    const mat = matrixFromGrid();
    const csv = mat.map((row) => row.map(sheetEscapeCsvCell).join(",")).join("\r\n");
    // Also write JSON workbook snapshot for round-trip fidelity
    const jsonPath = path.replace(/\.csv$/i, ".asxsheet.json");
    const payload = JSON.stringify({ v: 2, sheetName, fileBase, data: mat, t: Date.now() });
    if (payload.length > 1_500_000) {
      setStatus("Sheet too large for a guest-disk copy. Save still writes the file on your computer.");
      return;
    }
    setStatus("Writing guest disk…");
    const r1 = await writeFile(path, "\uFEFF" + csv + "\n");
    const r2 = await writeFile(jsonPath, payload);
    if (r1.error || r2.error) {
      setStatus(
        `Disk write failed: ${r1.message || r2.message || r1.error || r2.error} (BrowserFS/IndexedDB)`
      );
      return;
    }
    dirty = false;
    // Dual-save: browser cache too
    try {
      localStorage.setItem(LS_KEY, JSON.stringify({ v: 2, sheetName, fileBase, data, t: Date.now() }));
    } catch {
      /* ignore */
    }
    setStatus(`Guest copy saved at ${path}. That disk is inside the browser, not your computer.`);
  };

  const openFromDisk = async () => {
    const hint = window.prompt(
      "Guest disk path under /home/guest (CSV or .asxsheet.json):",
      guestSheetPath(fileBase)
    );
    if (hint == null) return;
    let path = String(hint).trim();
    if (!path.startsWith("/")) path = "/home/guest/Documents/" + path.replace(/^\/+/, "");
    // normalize traversal
    const parts = [];
    for (const seg of path.split("/")) {
      if (!seg || seg === ".") continue;
      if (seg === "..") {
        if (parts.length) parts.pop();
        continue;
      }
      parts.push(seg);
    }
    path = "/" + parts.join("/");
    if (!path.startsWith("/home/guest/") || path === "/home/guest") {
      setStatus("Access denied — only /home/guest/**");
      return;
    }
    computerHandle = null;
    setStatus("Reading guest disk…");
    const r = await readFileAsync(path);
    if (r.error) {
      setStatus(r.message || r.error);
      if (r.error === "EACCES") accessDenied(wm, path, r.detail);
      return;
    }
    const content = String(r.content || "");
    const name = path.split("/").pop() || "sheet";
    if (path.endsWith(".asxsheet.json") || content.trim().startsWith("{")) {
      try {
        const o = JSON.parse(content);
        if (Array.isArray(o.data)) {
          applyMatrix(o.data, name);
          if (o.sheetName) {
            sheetName = String(o.sheetName).slice(0, 64);
            nameIn.value = sheetName;
          }
          setStatus(`Opened disk JSON ${path}`);
          return;
        }
      } catch (e) {
        setStatus("Invalid sheet JSON");
        return;
      }
    }
    applyMatrix(parseCsvText(content), name);
    setStatus(`Opened disk CSV ${path}`);
  };


  const applyStructure = (next, message) => {
    data = next;
    nRows = data.length;
    nCols = data[0]?.length || 1;
    if (active.r >= nRows) active.r = nRows - 1;
    if (active.c >= nCols) active.c = nCols - 1;
    dirty = true;
    renderGrid();
    setStatus(message);
  };

  root.querySelector('[data-act="open-computer"]').addEventListener("click", async () => {
    const opened = await openFileFromComputer(
      SHEET_OPEN_TYPES,
      ".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    if (opened.cancelled || !opened.file) {
      if (opened.cancelled) setStatus("Open cancelled");
      return;
    }
    const lower = (opened.file.name || "").toLowerCase();
    computerHandle = lower.endsWith(".xlsx") ? opened.handle : null;
    await importFile(opened.file);
  });
  root.querySelector('[data-act="save-computer"]').addEventListener("click", () => {
    saveWorkbook(false);
  });
  root.querySelector('[data-act="save-as"]').addEventListener("click", () => {
    saveWorkbook(true);
  });
  root.querySelector('[data-act="save-csv"]').addEventListener("click", () => {
    saveCsvToComputer();
  });
  root.querySelector('[data-act="print"]').addEventListener("click", printSheet);
  root.querySelector('[data-act="save-disk"]')?.addEventListener("click", () => { saveToDisk(); });
  root.querySelector('[data-act="open-disk"]')?.addEventListener("click", () => { openFromDisk(); });
  root.querySelector('[data-act="add-row"]').addEventListener("click", () => {
    if (nRows >= MAX_ROWS) {
      setStatus(`This free sheet stops at ${MAX_ROWS} rows`);
      return;
    }
    applyStructure(insertRow(data, nRows), `${nRows + 1} rows`);
  });
  root.querySelector('[data-act="add-col"]').addEventListener("click", () => {
    if (nCols >= MAX_COLS) {
      setStatus(`This free sheet stops at ${MAX_COLS} columns`);
      return;
    }
    applyStructure(insertCol(data, nCols), `${nCols + 1} columns`);
  });
  root.querySelector('[data-act="insert-row"]').addEventListener("click", () => {
    if (nRows >= MAX_ROWS) {
      setStatus(`This free sheet stops at ${MAX_ROWS} rows`);
      return;
    }
    applyStructure(insertRow(data, active.r), "Inserted a row. Formulas moved with it.");
  });
  root.querySelector('[data-act="insert-col"]').addEventListener("click", () => {
    if (nCols >= MAX_COLS) {
      setStatus(`This free sheet stops at ${MAX_COLS} columns`);
      return;
    }
    applyStructure(insertCol(data, active.c), "Inserted a column. Formulas moved with it.");
  });
  root.querySelector('[data-act="delete-row"]').addEventListener("click", () => {
    const result = deleteRow(data, active.r);
    if (result.error) {
      setStatus(result.error);
      return;
    }
    applyStructure(result.data, "Deleted the row. A formula that pointed at it shows #REF!.");
  });
  root.querySelector('[data-act="delete-col"]').addEventListener("click", () => {
    const result = deleteCol(data, active.c);
    if (result.error) {
      setStatus(result.error);
      return;
    }
    applyStructure(result.data, "Deleted the column. A formula that pointed at it shows #REF!.");
  });
  root.querySelector('[data-act="clear"]').addEventListener("click", () => {
    if (!window.confirm("Clear all cells?")) return;
    data = emptyGrid(nRows, nCols);
    dirty = true;
    renderGrid();
    setStatus("Cleared");
  });

  root.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      saveWorkbook(e.shiftKey);
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "p") {
      e.preventDefault();
      printSheet();
    }
  });

  renderGrid();
  loadExcelJs().then((lib) => {
    if (lib) {
      setStatus("Ready · =SUM(A1:A10) · =A1+B1 · =IF(A1>1,\"yes\",\"no\") · Save writes a file on your computer");
    } else {
      setStatus("Ready · formulas work here · Excel save needs the ExcelJS CDN · CSV save still works");
    }
  });

  wm.open({
    id: "sheet",
    title: "Spreadsheet",
    w: 980,
    h: 640,
    body: root,
    onClose: () => {
      clearTimeout(draftTimer);
      saveLocal(true);
    },
  });
}

/* ── Mind map ─────────────────────────────────────────────── */
/* ── Impress.js presentation (Prezi-style CSS3 deck) ────────
 * https://cdnjs.com/libraries/impress.js
 */
const IMPRESS_VERSION = "0.5.3";
const IMPRESS_SOURCES = [
  `https://cdnjs.cloudflare.com/ajax/libs/impress.js/${IMPRESS_VERSION}/impress.min.js`,
  `https://cdnjs.cloudflare.com/ajax/libs/impress.js/${IMPRESS_VERSION}/impress.js`,
  `https://unpkg.com/impress.js@${IMPRESS_VERSION}/js/impress.js`,
];

/** @type {Promise<Function|null>|null} */
let impressLoadPromise = null;

function loadImpressJs() {
  if (typeof window.impress === "function") return Promise.resolve(window.impress);
  if (impressLoadPromise) return impressLoadPromise;
  impressLoadPromise = (async () => {
    let last;
    for (const src of IMPRESS_SOURCES) {
      try {
        await new Promise((resolve, reject) => {
          const s = document.createElement("script");
          s.src = src;
          s.async = true;
          s.crossOrigin = "anonymous";
          s.referrerPolicy = "no-referrer";
          s.onload = () => resolve();
          s.onerror = () => reject(new Error(src));
          document.head.appendChild(s);
        });
        if (typeof window.impress === "function") return window.impress;
      } catch (e) {
        last = e;
      }
    }
    impressLoadPromise = null;
    throw last || new Error("impress.js failed to load");
  })();
  return impressLoadPromise;
}

const IMPRESS_LS = "asx-impress-deck-v1";

function defaultImpressSlides() {
  return [
    {
      id: "title",
      x: 0,
      y: 0,
      scale: 1,
      html: `<h1>Alison Scorpion</h1><p>Guest presentation · impress.js</p>`,
    },
    {
      id: "free",
      x: 1000,
      y: 0,
      scale: 1,
      html: `<h2>Free apps</h2><p>Document · Spreadsheet · Monaco · Agent · Files…</p><p>Hop on and use them today.</p>`,
    },
    {
      id: "construct",
      x: 1000,
      y: 800,
      scale: 1,
      rotate: 90,
      html: `<h2>Construct later</h2><p>May open these tools and appear to use them.</p>`,
    },
    {
      id: "earth",
      x: 0,
      y: 800,
      scale: 1.2,
      html: `<h2>Universe purple</h2><p>Three.js Earth · thin terminal glass · ASX OS</p>`,
    },
    {
      id: "end",
      x: -800,
      y: 400,
      scale: 0.8,
      html: `<h2>Thank you</h2><p>Space · arrows · or click next</p>`,
    },
  ];
}

function openImpress(wm, opts = {}) {
  let slides = defaultImpressSlides();
  try {
    const raw = localStorage.getItem(IMPRESS_LS);
    if (raw) {
      const o = JSON.parse(raw);
      if (Array.isArray(o?.slides) && o.slides.length) slides = o.slides;
    }
  } catch {
    /* ignore */
  }
  if (opts.slides) slides = opts.slides;

  const root = document.createElement("div");
  root.className = "impress-app";
  root.innerHTML = `
    <div class="impress-toolbar" role="toolbar">
      <span class="impress-brand">Impress</span>
      <button type="button" class="sheet-btn" data-i="prev" title="Previous">◀</button>
      <button type="button" class="sheet-btn primary" data-i="next" title="Next">▶</button>
      <button type="button" class="sheet-btn" data-i="restart" title="First slide">↻</button>
      <button type="button" class="sheet-btn" data-i="add" title="Add slide">+ Slide</button>
      <button type="button" class="sheet-btn" data-i="edit" title="Edit active slide HTML">Edit…</button>
      <button type="button" class="sheet-btn" data-i="save" title="Save deck to guest FS">Save</button>
      <button type="button" class="sheet-btn" data-i="export" title="Download deck JSON">↓ JSON</button>
      <span class="impress-status dim" data-i-status>Loading impress.js…</span>
    </div>
    <div class="impress-stage" data-impress-stage>
      <div id="asx-impress-root" class="impress-root"></div>
    </div>
    <p class="impress-foot dim">impress.js ${IMPRESS_VERSION} · CSS3 transforms · Space/←/→ · Office presentation</p>`;

  const stage = root.querySelector("[data-impress-stage]");
  const statusEl = root.querySelector("[data-i-status]");
  let api = null;
  let path = "/home/guest/Documents/presentation.json";

  const setStatus = (s) => {
    if (statusEl) statusEl.textContent = s || "";
  };

  const persist = () => {
    try {
      localStorage.setItem(IMPRESS_LS, JSON.stringify({ slides, path, t: Date.now() }));
    } catch {
      /* ignore */
    }
  };

  const reinit = async () => {
    setStatus("Building deck…");
    const stageEl = root.querySelector("[data-impress-stage]");
    const prev = stageEl.querySelector(".impress-root");
    const rootEl = document.createElement("div");
    rootEl.id = "asx-impress-root";
    rootEl.className = "impress-root";
    if (prev) prev.replaceWith(rootEl);
    else stageEl.appendChild(rootEl);

    slides.forEach((s, i) => {
      const step = document.createElement("div");
      step.className = "step slide";
      step.id = s.id || `step-${i}`;
      step.dataset.x = String(s.x ?? i * 1000);
      step.dataset.y = String(s.y ?? 0);
      step.dataset.z = String(s.z ?? 0);
      step.dataset.scale = String(s.scale ?? 1);
      if (s.rotate != null) step.dataset.rotate = String(s.rotate);
      if (s.rotateX != null) step.dataset.rotateX = String(s.rotateX);
      if (s.rotateY != null) step.dataset.rotateY = String(s.rotateY);
      setSafeHtml(step, s.html || `<p>Slide ${i + 1}</p>`);
      rootEl.appendChild(step);
    });
    try {
      const impress = await loadImpressJs();
      api = impress("asx-impress-root");
      api.init();
      setStatus(`${slides.length} slides · Space / arrows`);
      persist();
    } catch (e) {
      setStatus(e?.message || "impress.js failed");
    }
  };

  wm.open({
    id: "impress",
    title: "Impress",
    w: 900,
    h: 620,
    body: root,
    onMount: async () => {
      await reinit();
      root.querySelector('[data-i="next"]').addEventListener("click", () => api?.next());
      root.querySelector('[data-i="prev"]').addEventListener("click", () => api?.prev());
      root.querySelector('[data-i="restart"]').addEventListener("click", () => {
        const first = root.querySelector(".impress-root .step");
        if (first && api?.goto) api.goto(first);
      });
      root.querySelector('[data-i="add"]').addEventListener("click", async () => {
        const n = slides.length;
        slides.push({
          id: `slide-${Date.now()}`,
          x: (n % 4) * 1000,
          y: Math.floor(n / 4) * 800,
          scale: 1,
          html: `<h2>Slide ${n + 1}</h2><p>Edit me…</p>`,
        });
        await reinit();
        setStatus(`Added slide ${n + 1}`);
      });
      root.querySelector('[data-i="edit"]').addEventListener("click", async () => {
        const active = root.querySelector(".impress-root .step.active");
        const id = active?.id;
        const idx = slides.findIndex((s, i) => (s.id || `step-${i}`) === id);
        const i = idx >= 0 ? idx : 0;
        const html = window.prompt("Slide HTML:", slides[i]?.html || "");
        if (html == null) return;
        slides[i].html = html;
        await reinit();
        if (api?.goto && slides[i]) {
          const el = root.querySelector(`#${CSS.escape(slides[i].id || `step-${i}`)}`);
          if (el) api.goto(el);
        }
      });
      root.querySelector('[data-i="save"]').addEventListener("click", async () => {
        const p =
          window.prompt("Save deck JSON path:", path) || path;
        path = p.startsWith("/") ? p.trim() : `/home/guest/${p.trim()}`;
        const body = JSON.stringify({ v: 1, engine: "impress.js", slides }, null, 2);
        const r = await writeFile(path, body);
        if (r.error) window.alert(r.message || r.error);
        else {
          persist();
          setStatus(`Saved ${path}`);
        }
      });
      root.querySelector('[data-i="export"]').addEventListener("click", () => {
        downloadBlob(
          new Blob([JSON.stringify({ v: 1, slides }, null, 2)], {
            type: "application/json",
          }),
          "asx-presentation.json"
        );
        setStatus("Downloaded asx-presentation.json");
      });
      // Keyboard when stage focused
      stage.tabIndex = 0;
      stage.addEventListener("keydown", (e) => {
        if (e.key === " " || e.key === "ArrowRight" || e.key === "PageDown") {
          e.preventDefault();
          api?.next();
        } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
          e.preventDefault();
          api?.prev();
        }
      });
    },
  });
}

/* ── JsFile — browser file toolkit (read / preview / guest save) ─
 * https://cdnjs.com/libraries/jsfile
 * Engines for full office parse are pluggable; base lib + FileReader for guests.
 */
const JSFILE_VERSION = "0.1.17";
const JSFILE_SOURCES = [
  `https://cdnjs.cloudflare.com/ajax/libs/jsfile/${JSFILE_VERSION}/jsfile.min.js`,
  `https://cdn.jsdelivr.net/npm/jsfile@${JSFILE_VERSION}/dist/jsfile.min.js`,
];

/** @type {Promise<object|null>|null} */
let jsFileLoadPromise = null;

function loadJsFileLib() {
  if (typeof window.JsFile !== "undefined") return Promise.resolve(window.JsFile);
  if (jsFileLoadPromise) return jsFileLoadPromise;
  jsFileLoadPromise = (async () => {
    let last;
    for (const src of JSFILE_SOURCES) {
      try {
        await new Promise((resolve, reject) => {
          const s = document.createElement("script");
          s.src = src;
          s.async = true;
          s.crossOrigin = "anonymous";
          s.referrerPolicy = "no-referrer";
          s.onload = () => resolve();
          s.onerror = () => reject(new Error(src));
          document.head.appendChild(s);
        });
        if (typeof window.JsFile !== "undefined") return window.JsFile;
      } catch (e) {
        last = e;
      }
    }
    jsFileLoadPromise = null;
    throw last || new Error("JsFile failed to load");
  })();
  return jsFileLoadPromise;
}

function bytesToHex(buf, max = 256) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const n = Math.min(u8.length, max);
  const parts = [];
  for (let i = 0; i < n; i++) {
    parts.push(u8[i].toString(16).padStart(2, "0"));
    if ((i + 1) % 16 === 0) parts.push("\n");
    else parts.push(" ");
  }
  if (u8.length > max) parts.push(`\n… +${u8.length - max} bytes`);
  return parts.join("");
}

function openJsFile(wm, opts = {}) {
  const root = document.createElement("div");
  root.className = "jsfile-app";
  root.innerHTML = `
    <div class="jsfile-toolbar" role="toolbar">
      <span class="jsfile-brand">JsFile</span>
      <label class="sheet-btn sheet-file-label">Open local…
        <input type="file" class="jsfile-local" hidden />
      </label>
      <button type="button" class="sheet-btn" data-j="guest" title="Open from /home/guest">Guest FS…</button>
      <button type="button" class="sheet-btn primary" data-j="save" title="Save text to guest FS" disabled>Save text</button>
      <button type="button" class="sheet-btn" data-j="download" title="Download original" disabled>↓ Download</button>
      <span class="jsfile-status dim" data-j-status>Load a file to inspect</span>
    </div>
    <div class="jsfile-body">
      <aside class="jsfile-meta" data-j-meta>
        <p class="dim">Open a local file or guest path. JsFile ${JSFILE_VERSION} assists browser file IO; full office engines are optional plugins.</p>
      </aside>
      <div class="jsfile-preview-wrap">
        <div class="jsfile-tabs">
          <button type="button" class="settings-tab is-active" data-jtab="text">Text</button>
          <button type="button" class="settings-tab" data-jtab="hex">Hex</button>
        </div>
        <textarea class="jsfile-text" data-j-text spellcheck="false" placeholder="Text preview / editor…"></textarea>
        <pre class="jsfile-hex" data-j-hex hidden></pre>
      </div>
    </div>
    <p class="jsfile-foot dim">JsFile ${JSFILE_VERSION} · cdnjs · Programming / Utilities · guest BrowserFS save</p>`;

  const statusEl = root.querySelector("[data-j-status]");
  const metaEl = root.querySelector("[data-j-meta]");
  const textEl = root.querySelector("[data-j-text]");
  const hexEl = root.querySelector("[data-j-hex]");
  const localIn = root.querySelector(".jsfile-local");
  const saveBtn = root.querySelector('[data-j="save"]');
  const dlBtn = root.querySelector('[data-j="download"]');

  /** @type {{ name: string, type: string, size: number, buffer: ArrayBuffer|null, path: string }|null} */
  let current = null;
  let jsFileApi = null;

  const setStatus = (s) => {
    if (statusEl) statusEl.textContent = s || "";
  };

  const showMeta = (info, extra = "") => {
    setSafeHtml(
      metaEl,
      `<h3 class="about-h3">File</h3>
      <div class="about-dl">
        <div class="about-row"><span class="about-k">Name</span><span class="about-v">${escapeHtml(
          info.name
        )}</span></div>
        <div class="about-row"><span class="about-k">Type</span><span class="about-v">${escapeHtml(
          info.type || "—"
        )}</span></div>
        <div class="about-row"><span class="about-k">Size</span><span class="about-v">${escapeHtml(
          String(info.size)
        )} bytes</span></div>
        <div class="about-row"><span class="about-k">Path</span><span class="about-v">${escapeHtml(
          info.path || "(local only)"
        )}</span></div>
      </div>
      <p class="dim" style="font-size:10px;margin-top:10px">${escapeHtml(extra)}</p>`
    );
  };

  const loadBuffer = async (name, type, size, buffer, path = "") => {
    current = { name, type, size, buffer, path };
    saveBtn.disabled = false;
    dlBtn.disabled = false;
    showMeta(current, "JsFile loaded · text decode + hex preview");

    // Text decode attempt
    let text = "";
    try {
      text = new TextDecoder("utf-8", { fatal: false }).decode(buffer);
      // strip NULs for display
      if (text.includes("\0")) {
        text = text.replace(/\0/g, "·");
      }
    } catch {
      text = "(binary — see Hex tab)";
    }
    textEl.value = text;
    hexEl.textContent = bytesToHex(buffer);

    // Try JsFile engine path if any engines registered
    let engineNote = "No office engines registered (base toolkit).";
    try {
      if (jsFileApi) {
        const blob = new Blob([buffer], { type: type || "application/octet-stream" });
        const file =
          typeof File !== "undefined"
            ? new File([blob], name, { type: type || "application/octet-stream" })
            : blob;
        const inst = new jsFileApi(file, {
          workerPath: `https://cdnjs.cloudflare.com/ajax/libs/jsfile/${JSFILE_VERSION}/workers/`,
        });
        const Engine = typeof inst.findEngine === "function" ? inst.findEngine() : null;
        if (Engine) {
          engineNote = `Engine matched: ${Engine.name || "custom"}`;
          try {
            if (typeof inst.read === "function") {
              const doc = await new Promise((resolve, reject) => {
                const p = inst.read();
                if (p && typeof p.then === "function") p.then(resolve, reject);
                else resolve(p);
              });
              if (doc) engineNote += " · document read OK";
            }
          } catch (e) {
            engineNote += ` · read: ${e?.message || e}`;
          }
        }
      }
    } catch (e) {
      engineNote = e?.message || String(e);
    }
    showMeta(current, engineNote);
    setStatus(`${name} · ${size} B`);
  };

  const openLocalFile = async (file) => {
    if (!file) return;
    setStatus("Reading…");
    const buffer = await file.arrayBuffer();
    await loadBuffer(file.name, file.type, file.size, buffer, "");
  };

  wm.open({
    id: "jsfile",
    title: "JsFile",
    w: 820,
    h: 560,
    body: root,
    onMount: async () => {
      try {
        jsFileApi = await loadJsFileLib();
        setStatus(`JsFile ${JSFILE_VERSION} ready · open a file`);
      } catch (e) {
        setStatus(e?.message || "JsFile CDN failed — FileReader still works");
      }

      root.querySelectorAll("[data-jtab]").forEach((tab) => {
        tab.addEventListener("click", () => {
          root.querySelectorAll("[data-jtab]").forEach((t) => t.classList.remove("is-active"));
          tab.classList.add("is-active");
          const id = tab.getAttribute("data-jtab");
          textEl.hidden = id !== "text";
          hexEl.hidden = id !== "hex";
        });
      });

      localIn.addEventListener("change", () => {
        const f = localIn.files?.[0];
        if (f) openLocalFile(f);
        localIn.value = "";
      });

      root.querySelector('[data-j="guest"]').addEventListener("click", async () => {
        const p = window.prompt(
          "Guest path to open:",
          "/home/guest/Documents/notes.txt"
        );
        if (!p) return;
        const path = p.startsWith("/") ? p.trim() : `/home/guest/${p.trim()}`;
        const r = await readFileAsync(path);
        if (r.error) {
          window.alert(r.message || r.error);
          return;
        }
        const enc = new TextEncoder().encode(r.content || "");
        await loadBuffer(
          path.split("/").pop() || "file",
          "text/plain",
          enc.byteLength,
          enc.buffer,
          path
        );
      });

      saveBtn.addEventListener("click", async () => {
        if (!current) return;
        const def =
          current.path ||
          `/home/guest/Documents/${current.name || "file.txt"}`;
        const p = window.prompt("Save text as guest path:", def);
        if (!p) return;
        const path = p.startsWith("/") ? p.trim() : `/home/guest/${p.trim()}`;
        const r = await writeFile(path, textEl.value);
        if (r.error) window.alert(r.message || r.error);
        else {
          current.path = path;
          showMeta(current, "Saved text to BrowserFS");
          setStatus(`Saved ${path}`);
        }
      });

      dlBtn.addEventListener("click", () => {
        if (!current?.buffer) return;
        downloadBlob(
          new Blob([current.buffer], {
            type: current.type || "application/octet-stream",
          }),
          current.name || "download.bin"
        );
      });

      if (opts.file) openLocalFile(opts.file);
    },
  });
}

function openMindmap(wm) {
  const root = document.createElement("div");
  root.className = "app-pad";
  root.innerHTML = `
    <h2>Mind Map</h2>
    <p style="color:var(--muted);font-size:12px;margin-bottom:8px">
      Idea map (not a todo list — use <strong>Todo</strong> for checklists). Node list v1; markmap/force-graph via CDN next.
    </p>
    <input class="node-in" placeholder="Add node…" />
    <button type="button" class="primary add">Add</button>
    <ul class="nodes" style="margin-top:12px;padding-left:18px;color:var(--text)"></ul>`;
  const ul = root.querySelector(".nodes");
  const nodes = ["ASX Desktop", "Containers", "Honey Bee Business Engine", "Verification"];
  const paint = () => {
    ul.innerHTML = nodes.map((n) => `<li style="margin:6px 0">◉ ${escapeHtml(n)}</li>`).join("");
  };
  paint();
  root.querySelector(".add").addEventListener("click", () => {
    const v = root.querySelector(".node-in").value.trim();
    if (!v) return;
    nodes.push(v);
    root.querySelector(".node-in").value = "";
    paint();
  });
  wm.open({ id: "mindmap", title: "Mind Map", w: 420, h: 380, body: root });
}

/* ── Image Viewer (BigPicture + browser-image-compression via cdnjs)
 * https://cdnjs.com/libraries/bigpicture
 * https://cdnjs.com/libraries/browser-image-compression
 * Compress large local images client-side (never uploaded) for lighter tiles/lightbox.
 * Load only when this app opens.
 */
const BIGPICTURE_VERSION = "2.6.4";
const BIGPICTURE_SOURCES = [
  `https://cdnjs.cloudflare.com/ajax/libs/bigpicture/${BIGPICTURE_VERSION}/BigPicture.min.js`,
  `https://cdn.jsdelivr.net/npm/bigpicture@${BIGPICTURE_VERSION}/dist/BigPicture.min.js`,
];

const IMAGE_COMPRESSION_VERSION = "2.0.2";
const IMAGE_COMPRESSION_SOURCES = [
  `https://cdnjs.cloudflare.com/ajax/libs/browser-image-compression/${IMAGE_COMPRESSION_VERSION}/browser-image-compression.min.js`,
  `https://cdn.jsdelivr.net/npm/browser-image-compression@${IMAGE_COMPRESSION_VERSION}/dist/browser-image-compression.js`,
];

/** Compress when file is at least this large (bytes). */
const IMG_COMPRESS_MIN_BYTES = 400 * 1024; // 400 KB
/** Skip files larger than this without trying (pathological). */
const IMG_COMPRESS_MAX_INPUT = 80 * 1024 * 1024;

/** @type {Promise<Function>|null} */
let bigPictureLoadPromise = null;
/** @type {Promise<Function|null>|null} */
let imageCompressionLoadPromise = null;

function loadScriptGlobal(src, check) {
  return new Promise((resolve, reject) => {
    const existing = check();
    if (existing) {
      resolve(existing);
      return;
    }
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    s.crossOrigin = "anonymous";
    s.referrerPolicy = "no-referrer";
    s.onload = () => {
      const g = check();
      if (g) resolve(g);
      else reject(new Error("Global missing after load: " + src));
    };
    s.onerror = () => reject(new Error("Script failed: " + src));
    document.head.appendChild(s);
  });
}

function loadBigPicture() {
  if (bigPictureLoadPromise) return bigPictureLoadPromise;
  bigPictureLoadPromise = (async () => {
    let lastErr;
    for (const src of BIGPICTURE_SOURCES) {
      try {
        return await loadScriptGlobal(
          src,
          () => (typeof window.BigPicture === "function" ? window.BigPicture : null)
        );
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error("Failed to load BigPicture from public CDNs");
  })();
  return bigPictureLoadPromise;
}

/**
 * browser-image-compression UMD → window.imageCompression
 * Soft-fail: viewer still works without it.
 */
function loadImageCompression() {
  if (imageCompressionLoadPromise) return imageCompressionLoadPromise;
  imageCompressionLoadPromise = (async () => {
    if (typeof window.imageCompression === "function") {
      return window.imageCompression;
    }
    for (const src of IMAGE_COMPRESSION_SOURCES) {
      try {
        return await loadScriptGlobal(
          src,
          () =>
            typeof window.imageCompression === "function"
              ? window.imageCompression
              : null
        );
      } catch {
        /* try next CDN */
      }
    }
    return null;
  })();
  return imageCompressionLoadPromise;
}

function formatBytes(n) {
  const x = Number(n) || 0;
  if (x < 1024) return `${x} B`;
  if (x < 1024 * 1024) return `${(x / 1024).toFixed(1)} KB`;
  return `${(x / (1024 * 1024)).toFixed(2)} MB`;
}

function canCompressImageFile(file) {
  if (!file) return false;
  const t = String(file.type || "").toLowerCase();
  const name = String(file.name || "").toLowerCase();
  // GIF animation + SVG vectors: leave alone
  if (t === "image/gif" || t === "image/svg+xml") return false;
  if (/\.gif$/i.test(name) || /\.svg$/i.test(name)) return false;
  if (t.startsWith("image/")) return true;
  return /\.(jpe?g|png|webp|bmp|avif)$/i.test(name);
}

function openImage(wm, opts = {}) {
  const root = document.createElement("div");
  root.className = "img-viewer";
  root.innerHTML = `
    <div class="img-toolbar" role="toolbar" aria-label="Image Viewer">
      <label class="img-open">
        <span class="img-open-label">Open</span>
        <input type="file" accept="image/*" class="img-file" multiple aria-label="Open image files" />
      </label>
      <button type="button" class="img-btn" data-act="clear" title="Clear gallery" disabled>Clear</button>
      <label class="img-compress-toggle" title="Compress large images in-browser for lighter display (never uploaded)">
        <input type="checkbox" class="img-compress-cb" checked />
        <span>Compress large</span>
      </label>
      <span class="img-status dim" aria-live="polite">Loading…</span>
    </div>
    <div class="img-stage">
      <div class="img-empty dim">
        Open or drop images (JPG/PNG/WebP/GIF · local only · never uploaded).<br/>
        Large files are compressed in-browser for smoother viewing · click for lightbox.
      </div>
      <div class="img-gallery" hidden role="list"></div>
    </div>
    <p class="img-foot dim">BigPicture ${BIGPICTURE_VERSION} · browser-image-compression ${IMAGE_COMPRESSION_VERSION} · cdnjs → jsDelivr</p>`;

  const status = root.querySelector(".img-status");
  const gallery = root.querySelector(".img-gallery");
  const empty = root.querySelector(".img-empty");
  const stage = root.querySelector(".img-stage");
  const fileIn = root.querySelector(".img-file");
  const clearBtn = root.querySelector('[data-act="clear"]');
  const compressCb = root.querySelector(".img-compress-cb");

  /** @type {string[]} */
  let objectUrls = [];
  /** @type {Function|null} */
  let BigPictureFn = null;
  /** @type {Function|null} */
  let imageCompressionFn = null;
  let addGen = 0;

  const setStatus = (msg) => {
    if (status) status.textContent = msg || "";
  };

  const wantCompress = () => !!compressCb?.checked;

  const revokeAll = () => {
    objectUrls.forEach((u) => {
      try {
        URL.revokeObjectURL(u);
      } catch {
        /* ignore */
      }
    });
    objectUrls = [];
  };

  const trackUrl = (url) => {
    if (url && url.startsWith("blob:")) objectUrls.push(url);
    return url;
  };

  /**
   * @returns {Promise<{ file: File|Blob, url: string, originalBytes: number, displayBytes: number, compressed: boolean, note: string }>}
   */
  async function prepareDisplayFile(file) {
    const originalBytes = file.size || 0;
    const name = file.name || "image";
    const skip =
      !wantCompress() ||
      !imageCompressionFn ||
      !canCompressImageFile(file) ||
      originalBytes < IMG_COMPRESS_MIN_BYTES ||
      originalBytes > IMG_COMPRESS_MAX_INPUT;

    if (skip) {
      const url = trackUrl(URL.createObjectURL(file));
      return {
        file,
        url,
        originalBytes,
        displayBytes: originalBytes,
        compressed: false,
        note:
          originalBytes < IMG_COMPRESS_MIN_BYTES
            ? "small · as-is"
            : !imageCompressionFn
              ? "as-is"
              : !canCompressImageFile(file)
                ? "format kept"
                : "as-is",
      };
    }

    try {
      setStatus(`Compressing ${name}…`);
      const out = await imageCompressionFn(file, {
        maxSizeMB: 1.25,
        maxWidthOrHeight: 2560,
        useWebWorker: true,
        // Prefer jpeg for huge png screenshots when much smaller
        initialQuality: 0.85,
        alwaysKeepResolution: false,
      });
      const displayBytes = out.size || 0;
      // Only use compressed if we actually saved meaningful bytes
      if (displayBytes > 0 && displayBytes < originalBytes * 0.95) {
        const url = trackUrl(URL.createObjectURL(out));
        const saved = Math.round((1 - displayBytes / originalBytes) * 100);
        return {
          file: out,
          url,
          originalBytes,
          displayBytes,
          compressed: true,
          note: `−${saved}% · ${formatBytes(originalBytes)} → ${formatBytes(displayBytes)}`,
        };
      }
    } catch (e) {
      // fall through to original
      console.warn("[asx-image] compress failed", e);
    }
    const url = trackUrl(URL.createObjectURL(file));
    return {
      file,
      url,
      originalBytes,
      displayBytes: originalBytes,
      compressed: false,
      note: "compress skipped · original",
    };
  }

  const openLightbox = (el, position) => {
    if (!BigPictureFn || !el) return;
    const items = Array.from(gallery.querySelectorAll(".img-tile"));
    const galleryData = items
      .map((tile) => ({
        src: tile.getAttribute("data-bp") || tile.querySelector("img")?.src || "",
        caption:
          tile.getAttribute("data-caption") || tile.querySelector("img")?.alt || "",
      }))
      .filter((g) => g.src);
    if (!galleryData.length) {
      setStatus("No image source");
      return;
    }
    const pos = Math.max(0, Math.min(position ?? 0, galleryData.length - 1));
    try {
      BigPictureFn({
        el,
        imgSrc: galleryData[pos].src,
        gallery: galleryData.length > 1 ? galleryData : undefined,
        position: galleryData.length > 1 ? pos : undefined,
        loop: galleryData.length > 1,
        animationStart() {
          setStatus(galleryData[pos].caption || "Viewing…");
        },
        onChangeImage(props) {
          try {
            const i = props?.index ?? props?.position;
            if (typeof i === "number" && galleryData[i]) {
              setStatus(galleryData[i].caption || `Image ${i + 1}`);
            } else if (props?.el?.caption) {
              setStatus(props.el.caption);
            }
          } catch {
            /* ignore */
          }
        },
        onClose() {
          const n = gallery.querySelectorAll(".img-tile").length;
          setStatus(
            n
              ? `${n} image(s) · click to enlarge · large files compressed locally`
              : "Open or drop images"
          );
        },
        onError() {
          setStatus("Could not display that image");
        },
      });
    } catch (e) {
      setStatus(e?.message || "BigPicture open failed");
    }
  };

  const refreshGalleryUi = (statusOverride) => {
    const tiles = gallery.querySelectorAll(".img-tile");
    if (!tiles.length) {
      gallery.hidden = true;
      empty.hidden = false;
      clearBtn.disabled = true;
      setStatus(statusOverride || "Open or drop images");
      return;
    }
    empty.hidden = true;
    gallery.hidden = false;
    clearBtn.disabled = false;
    const compressedN = gallery.querySelectorAll(".img-tile[data-compressed='1']").length;
    setStatus(
      statusOverride ||
        `${tiles.length} image(s)` +
          (compressedN ? ` · ${compressedN} compressed` : "") +
          " · click to enlarge"
    );
  };

  const appendTile = ({ url, name, note, compressed, originalBytes, displayBytes }) => {
    const caption = note ? `${name} · ${note}` : name;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "img-tile" + (compressed ? " img-tile-compressed" : "");
    btn.setAttribute("role", "listitem");
    btn.setAttribute("data-caption", caption);
    btn.setAttribute("data-bp", url);
    btn.setAttribute("data-compressed", compressed ? "1" : "0");
    btn.setAttribute("data-orig-bytes", String(originalBytes));
    btn.setAttribute("data-disp-bytes", String(displayBytes));
    btn.title = compressed
      ? `${name}\nCompressed for display (${note})\nLocal only — never uploaded`
      : `${name}\n${formatBytes(originalBytes)}`;
    const img = document.createElement("img");
    img.src = url;
    img.alt = name;
    img.loading = "lazy";
    img.draggable = false;
    img.setAttribute("data-bp", url);
    img.setAttribute("data-caption", caption);
    const cap = document.createElement("span");
    cap.className = "img-tile-cap";
    setSafeHtml(
      cap,
      compressed
        ? `${escapeHtml(name)} <em class="img-badge">cmp</em>`
        : escapeHtml(name),
      ASX_TEXT_PURIFY
    );
    btn.appendChild(img);
    btn.appendChild(cap);
    const pos = gallery.querySelectorAll(".img-tile").length;
    btn.addEventListener("click", () => openLightbox(btn, pos));
    gallery.appendChild(btn);
  };

  const addFiles = async (fileList) => {
    const files = Array.from(fileList || []).filter(
      (f) =>
        f &&
        (/^image\//i.test(f.type) ||
          /\.(jpe?g|png|gif|webp|bmp|svg|avif)$/i.test(f.name))
    );
    if (!files.length) {
      setStatus("No image files selected");
      return;
    }
    const gen = ++addGen;
    let i = 0;
    for (const f of files) {
      if (gen !== addGen) return; // cleared mid-batch
      i += 1;
      setStatus(`Preparing ${i}/${files.length}: ${f.name || "image"}…`);
      try {
        const prep = await prepareDisplayFile(f);
        if (gen !== addGen) return;
        appendTile({
          url: prep.url,
          name: f.name || "image",
          note: prep.note,
          compressed: prep.compressed,
          originalBytes: prep.originalBytes,
          displayBytes: prep.displayBytes,
        });
        refreshGalleryUi(
          `Added ${i}/${files.length}` +
            (prep.compressed ? ` · ${prep.note}` : "")
        );
      } catch (e) {
        setStatus(e?.message || `Failed: ${f.name}`);
      }
    }
    if (gen === addGen) refreshGalleryUi();
  };

  const clearGallery = () => {
    addGen += 1;
    gallery.innerHTML = "";
    revokeAll();
    fileIn.value = "";
    refreshGalleryUi();
  };

  fileIn.addEventListener("change", () => {
    if (fileIn.files?.length) addFiles(fileIn.files);
  });
  clearBtn.addEventListener("click", clearGallery);

  stage.addEventListener("dragover", (e) => {
    e.preventDefault();
    stage.classList.add("img-drop");
  });
  stage.addEventListener("dragleave", () => stage.classList.remove("img-drop"));
  stage.addEventListener("drop", (e) => {
    e.preventDefault();
    stage.classList.remove("img-drop");
    if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files);
  });

  wm.open({
    id: opts.id || "image",
    title: opts.title || "Image Viewer",
    w: 780,
    h: 620,
    body: root,
    onMount: async () => {
      try {
        const [bp, ic] = await Promise.all([
          loadBigPicture(),
          loadImageCompression(),
        ]);
        BigPictureFn = bp;
        imageCompressionFn = ic;
        setStatus(
          ic
            ? "Open or drop images · large files auto-compress locally"
            : "Open or drop images · compression CDN unavailable (originals only)"
        );
        if (!ic && compressCb) {
          compressCb.checked = false;
          compressCb.disabled = true;
          compressCb.parentElement?.setAttribute(
            "title",
            "browser-image-compression failed to load from CDN"
          );
        }
        if (opts.file) await addFiles([opts.file]);
        else if (opts.files) await addFiles(opts.files);
        else if (opts.url) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "img-tile";
          btn.setAttribute("data-caption", opts.name || "image");
          btn.setAttribute("data-bp", opts.url);
          const img = document.createElement("img");
          img.src = opts.url;
          img.alt = opts.name || "image";
          img.setAttribute("data-bp", opts.url);
          const cap = document.createElement("span");
          cap.className = "img-tile-cap";
          cap.textContent = opts.name || "image";
          btn.appendChild(img);
          btn.appendChild(cap);
          btn.addEventListener("click", () => openLightbox(btn, 0));
          gallery.appendChild(btn);
          refreshGalleryUi();
          openLightbox(btn, 0);
        }
      } catch (e) {
        setStatus(e?.message || "Image libraries failed to load from CDN");
        empty.innerHTML =
          "Could not load BigPicture / compression libs from cdnjs/jsDelivr.";
      }
    },
    onClose: () => {
      addGen += 1;
      revokeAll();
    },
  });
}

/* ── PDF Reader (Mozilla pdf.js via cdnjs — never our origin) ─
 * https://cdnjs.com/libraries/pdf.js
 * Load only when this app opens (not on desktop boot).
 */
const PDFJS_VERSION = "6.2.108";
const PDFJS_SOURCES = [
  {
    lib: `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDFJS_VERSION}/pdf.min.mjs`,
    worker: `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDFJS_VERSION}/pdf.worker.min.mjs`,
  },
  {
    lib: `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build/pdf.min.mjs`,
    worker: `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build/pdf.worker.min.mjs`,
  },
];

/** @type {Promise<object>|null} */
let pdfjsLoadPromise = null;

function loadPdfJs() {
  if (pdfjsLoadPromise) return pdfjsLoadPromise;
  pdfjsLoadPromise = (async () => {
    let lastErr;
    for (const src of PDFJS_SOURCES) {
      try {
        const mod = await import(/* @vite-ignore */ src.lib);
        const pdfjs = mod.default || mod;
        if (pdfjs.GlobalWorkerOptions) {
          pdfjs.GlobalWorkerOptions.workerSrc = src.worker;
        }
        if (typeof pdfjs.getDocument !== "function") {
          throw new Error("pdf.js module missing getDocument");
        }
        return pdfjs;
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error("Failed to load pdf.js from public CDNs");
  })();
  return pdfjsLoadPromise;
}

function openPdf(wm, opts = {}) {
  const root = document.createElement("div");
  root.className = "pdf-reader";
  root.innerHTML = `
    <div class="pdf-toolbar" role="toolbar" aria-label="PDF Reader">
      <label class="pdf-open">
        <span class="pdf-open-label">Open</span>
        <input type="file" accept="application/pdf,.pdf" class="pdf-file" aria-label="Open PDF file" />
      </label>
      <button type="button" class="pdf-btn" data-act="prev" title="Previous page" aria-label="Previous page">◀</button>
      <span class="pdf-page-wrap">
        <input type="number" class="pdf-page-num" min="1" value="1" aria-label="Page number" />
        <span class="pdf-page-of">/ <span class="pdf-page-count">0</span></span>
      </span>
      <button type="button" class="pdf-btn" data-act="next" title="Next page" aria-label="Next page">▶</button>
      <span class="pdf-sep" aria-hidden="true"></span>
      <button type="button" class="pdf-btn" data-act="zoom-out" title="Zoom out" aria-label="Zoom out">−</button>
      <span class="pdf-zoom-label">100%</span>
      <button type="button" class="pdf-btn" data-act="zoom-in" title="Zoom in" aria-label="Zoom in">+</button>
      <button type="button" class="pdf-btn" data-act="fit" title="Fit width" aria-label="Fit width">Fit</button>
      <span class="pdf-status dim" aria-live="polite">Loading pdf.js…</span>
    </div>
    <div class="pdf-viewport">
      <canvas class="pdf-canvas"></canvas>
    </div>
    <p class="pdf-foot dim">PDF.js ${PDFJS_VERSION} · cdnjs → jsDelivr · local files only (never uploaded)</p>`;

  const status = root.querySelector(".pdf-status");
  const canvas = root.querySelector(".pdf-canvas");
  const pageNumIn = root.querySelector(".pdf-page-num");
  const pageCountEl = root.querySelector(".pdf-page-count");
  const zoomLabel = root.querySelector(".pdf-zoom-label");
  const fileIn = root.querySelector(".pdf-file");
  const viewport = root.querySelector(".pdf-viewport");

  let pdfDoc = null;
  let pageNum = 1;
  let scale = 1.1;
  let fitWidth = false;
  let renderTask = null;
  let objectUrl = null;

  const setStatus = (msg) => {
    if (status) status.textContent = msg || "";
  };

  const updateChrome = () => {
    const n = pdfDoc ? pdfDoc.numPages : 0;
    pageCountEl.textContent = String(n);
    pageNumIn.value = String(pageNum);
    pageNumIn.max = String(Math.max(1, n));
    zoomLabel.textContent = `${Math.round(scale * 100)}%`;
    root.querySelector('[data-act="prev"]').disabled = !pdfDoc || pageNum <= 1;
    root.querySelector('[data-act="next"]').disabled =
      !pdfDoc || pageNum >= n;
  };

  const renderPage = async (num) => {
    if (!pdfDoc) return;
    pageNum = Math.max(1, Math.min(num, pdfDoc.numPages));
    try {
      if (renderTask) {
        try {
          renderTask.cancel();
        } catch {
          /* ignore */
        }
        renderTask = null;
      }
      const page = await pdfDoc.getPage(pageNum);
      let viewportPdf = page.getViewport({ scale: 1 });
      if (fitWidth && viewport.clientWidth > 40) {
        const pad = 24;
        scale = Math.max(0.25, (viewport.clientWidth - pad) / viewportPdf.width);
      }
      viewportPdf = page.getViewport({ scale });
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(viewportPdf.width * dpr);
      canvas.height = Math.floor(viewportPdf.height * dpr);
      canvas.style.width = `${Math.floor(viewportPdf.width)}px`;
      canvas.style.height = `${Math.floor(viewportPdf.height)}px`;
      const ctx = canvas.getContext("2d", { alpha: false });
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, viewportPdf.width, viewportPdf.height);
      renderTask = page.render({ canvasContext: ctx, viewport: viewportPdf });
      await renderTask.promise;
      renderTask = null;
      setStatus(pdfDoc._asxName || "PDF");
      updateChrome();
    } catch (e) {
      if (e?.name === "RenderingCancelledException") return;
      setStatus(e?.message || "Render failed");
    }
  };

  const openBytes = async (data, name) => {
    setStatus("Opening…");
    const pdfjs = await loadPdfJs();
    if (pdfDoc) {
      try {
        await pdfDoc.destroy();
      } catch {
        /* ignore */
      }
      pdfDoc = null;
    }
    const loading = pdfjs.getDocument({ data });
    pdfDoc = await loading.promise;
    pdfDoc._asxName = name || "document.pdf";
    pageNum = 1;
    fitWidth = true;
    await renderPage(1);
  };

  const openFile = async (file) => {
    if (!file) return;
    try {
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
        objectUrl = null;
      }
      const buf = await file.arrayBuffer();
      await openBytes(new Uint8Array(buf), file.name);
    } catch (e) {
      setStatus(e?.message || "Could not open PDF");
      canvas.width = 0;
      canvas.height = 0;
    }
  };

  fileIn.addEventListener("change", () => {
    const f = fileIn.files?.[0];
    if (f) openFile(f);
  });

  root.querySelector('[data-act="prev"]').addEventListener("click", () => {
    if (pageNum > 1) renderPage(pageNum - 1);
  });
  root.querySelector('[data-act="next"]').addEventListener("click", () => {
    if (pdfDoc && pageNum < pdfDoc.numPages) renderPage(pageNum + 1);
  });
  pageNumIn.addEventListener("change", () => {
    const n = parseInt(pageNumIn.value, 10);
    if (pdfDoc && n >= 1 && n <= pdfDoc.numPages) renderPage(n);
    else updateChrome();
  });
  root.querySelector('[data-act="zoom-in"]').addEventListener("click", () => {
    fitWidth = false;
    scale = Math.min(4, scale + 0.15);
    renderPage(pageNum);
  });
  root.querySelector('[data-act="zoom-out"]').addEventListener("click", () => {
    fitWidth = false;
    scale = Math.max(0.25, scale - 0.15);
    renderPage(pageNum);
  });
  root.querySelector('[data-act="fit"]').addEventListener("click", () => {
    fitWidth = true;
    renderPage(pageNum);
  });

  // Drag-and-drop PDFs onto the viewport
  viewport.addEventListener("dragover", (e) => {
    e.preventDefault();
    viewport.classList.add("pdf-drop");
  });
  viewport.addEventListener("dragleave", () => viewport.classList.remove("pdf-drop"));
  viewport.addEventListener("drop", (e) => {
    e.preventDefault();
    viewport.classList.remove("pdf-drop");
    const f = e.dataTransfer?.files?.[0];
    if (f && (/pdf/i.test(f.type) || /\.pdf$/i.test(f.name))) openFile(f);
    else setStatus("Drop a .pdf file");
  });

  wm.open({
    id: opts.id || "pdf",
    title: opts.title || "PDF Reader",
    w: 760,
    h: 600,
    body: root,
    onMount: async () => {
      try {
        await loadPdfJs();
        setStatus("Open a PDF (local file · never uploaded)");
        updateChrome();
        if (opts.file) await openFile(opts.file);
        else if (opts.url) {
          // Same-origin or CORS-enabled URL only
          setStatus("Fetching…");
          const res = await fetch(opts.url);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const buf = new Uint8Array(await res.arrayBuffer());
          await openBytes(buf, opts.name || "remote.pdf");
        }
      } catch (e) {
        setStatus(e?.message || "pdf.js failed to load from CDN");
      }
    },
    onClose: () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      if (pdfDoc) {
        try {
          pdfDoc.destroy();
        } catch {
          /* ignore */
        }
      }
    },
  });
}

/* ── Video player ─────────────────────────────────────────── */
function openVideo(wm) {
  const root = document.createElement("div");
  root.className = "app-pad";
  root.innerHTML = `
    <h2>Video Player</h2>
    <p style="color:var(--muted);font-size:12px">Launch a video from your own machine.</p>
    <input type="file" accept="video/*" class="file" />
    <video class="vid" controls style="width:100%;margin-top:12px;max-height:400px;background:#000;border-radius:8px"></video>`;
  root.querySelector(".file").addEventListener("change", (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const v = root.querySelector(".vid");
    v.src = URL.createObjectURL(f);
    v.play().catch(() => {});
  });
  wm.open({ id: "video", title: "Video Player", w: 720, h: 520, body: root });
}

/* ── Monaco Editor (VS Code engine via cdnjs — Programming folder) ─
 * https://cdnjs.com/libraries/monaco-editor
 * https://microsoft.github.io/monaco-editor/
 * Lazy-loaded only when this app opens (large vendor payload).
 *
 * Sole code-editor app — do NOT also ship CodeMirror/Ace as Applications icons.
 * (See docs/free_apps_and_construct.md § “One app per job”.)
 */
const MONACO_VERSION = "0.55.0";
const MONACO_CDN_BASES = [
  `https://cdnjs.cloudflare.com/ajax/libs/monaco-editor/${MONACO_VERSION}/min`,
  `https://cdn.jsdelivr.net/npm/monaco-editor@${MONACO_VERSION}/min`,
];

/** @type {Promise<object>|null} */
let monacoLoadPromise = null;

function loadMonacoEditor() {
  if (typeof window.monaco !== "undefined" && window.monaco?.editor) {
    return Promise.resolve(window.monaco);
  }
  if (monacoLoadPromise) return monacoLoadPromise;
  monacoLoadPromise = (async () => {
    let lastErr;
    for (const base of MONACO_CDN_BASES) {
      try {
        await new Promise((resolve, reject) => {
          const existing = document.querySelector("script[data-asx-monaco-loader]");
          if (existing && typeof window.require === "function") {
            resolve();
            return;
          }
          const s = document.createElement("script");
          s.src = `${base}/vs/loader.js`;
          s.async = true;
          s.crossOrigin = "anonymous";
          s.dataset.asxMonacoLoader = "1";
          s.onload = () => resolve();
          s.onerror = () => reject(new Error("Monaco loader failed: " + base));
          document.head.appendChild(s);
        });
        const req = window.require;
        if (typeof req !== "function") throw new Error("AMD require missing");
        req.config({
          paths: { vs: `${base}/vs` },
        });
        await new Promise((resolve, reject) => {
          try {
            req(["vs/editor/editor.main"], () => resolve(), (err) =>
              reject(err || new Error("editor.main failed"))
            );
          } catch (e) {
            reject(e);
          }
        });
        if (!window.monaco?.editor) throw new Error("monaco global missing");
        return window.monaco;
      } catch (e) {
        lastErr = e;
        document.querySelector("script[data-asx-monaco-loader]")?.remove();
      }
    }
    monacoLoadPromise = null;
    throw lastErr || new Error("Monaco Editor failed to load from CDNs");
  })();
  return monacoLoadPromise;
}

const MONACO_LANGS = [
  { id: "javascript", label: "JavaScript" },
  { id: "typescript", label: "TypeScript" },
  { id: "html", label: "HTML" },
  { id: "css", label: "CSS" },
  { id: "json", label: "JSON" },
  { id: "python", label: "Python" },
  { id: "markdown", label: "Markdown" },
  { id: "shell", label: "Shell" },
  { id: "sql", label: "SQL" },
  { id: "xml", label: "XML" },
  { id: "plaintext", label: "Plain text" },
];

const MONACO_LS = "asx-monaco-session-v1";
const MONACO_DEFAULT = `// Monaco Editor on Alison Scorpion's desktop
// Free guest app · code stays in this browser (BrowserFS / localStorage)
// https://microsoft.github.io/monaco-editor/

function greet(name) {
  return \`Hello, \${name} — from ASX Desktop\`;
}

console.log(greet("guest"));
`;

function openMonaco(wm, opts = {}) {
  const root = document.createElement("div");
  root.className = "monaco-app";
  root.innerHTML = `
    <div class="monaco-toolbar" role="toolbar" aria-label="Monaco">
      <span class="monaco-brand" title="VS Code editor engine">Monaco</span>
      <label class="monaco-lbl">Lang
        <select class="monaco-lang" aria-label="Language"></select>
      </label>
      <label class="monaco-lbl">Theme
        <select class="monaco-theme" aria-label="Theme">
          <option value="vs-dark">Dark</option>
          <option value="vs">Light</option>
          <option value="hc-black">High contrast</option>
        </select>
      </label>
      <button type="button" class="sheet-btn" data-m="new" title="New buffer">New</button>
      <button type="button" class="sheet-btn" data-m="open" title="Open from guest FS">Open…</button>
      <button type="button" class="sheet-btn primary" data-m="save" title="Save to guest FS + local">Save</button>
      <button type="button" class="sheet-btn" data-m="save-as" title="Save as path under /home/guest">Save as…</button>
      <input type="text" class="monaco-path" spellcheck="false" placeholder="/home/guest/Documents/main.js" aria-label="File path" />
      <span class="monaco-status dim" data-m-status>Loading Monaco…</span>
    </div>
    <div class="monaco-host" data-monaco-host></div>
    <p class="monaco-foot dim">Monaco Editor ${MONACO_VERSION} · cdnjs → jsDelivr · Programming folder · guest paths via BrowserFS</p>`;

  const langSel = root.querySelector(".monaco-lang");
  const themeSel = root.querySelector(".monaco-theme");
  const pathIn = root.querySelector(".monaco-path");
  const statusEl = root.querySelector("[data-m-status]");
  const host = root.querySelector("[data-monaco-host]");
  MONACO_LANGS.forEach((l) => {
    const o = document.createElement("option");
    o.value = l.id;
    o.textContent = l.label;
    langSel.appendChild(o);
  });

  let editor = null;
  let monacoApi = null;
  let currentPath = opts.path || "/home/guest/Documents/main.js";
  pathIn.value = currentPath;

  const setStatus = (s) => {
    if (statusEl) statusEl.textContent = s || "";
  };

  const persistLocal = () => {
    try {
      localStorage.setItem(
        MONACO_LS,
        JSON.stringify({
          path: currentPath,
          language: langSel.value,
          theme: themeSel.value,
          value: editor?.getValue?.() ?? "",
          t: Date.now(),
        })
      );
    } catch {
      /* quota */
    }
  };

  const loadLocal = () => {
    try {
      const o = JSON.parse(localStorage.getItem(MONACO_LS) || "null");
      return o && typeof o === "object" ? o : null;
    } catch {
      return null;
    }
  };

  const layout = () => {
    try {
      editor?.layout?.();
    } catch {
      /* ignore */
    }
  };

  wm.open({
    id: opts.id || "monaco",
    title: opts.title || "Monaco",
    w: 900,
    h: 600,
    body: root,
    onMount: async () => {
      setStatus("Loading Monaco Editor from CDN…");
      try {
        monacoApi = await loadMonacoEditor();
        const saved = loadLocal();
        let initial = opts.value ?? saved?.value ?? MONACO_DEFAULT;
        let lang = opts.language || saved?.language || "javascript";
        let theme = opts.theme || saved?.theme || "vs-dark";
        if (opts.path) currentPath = opts.path;
        else if (saved?.path) currentPath = saved.path;
        pathIn.value = currentPath;
        langSel.value = lang;
        themeSel.value = theme;

        // If path exists in BrowserFS, prefer that over local cache
        if (canWrite(currentPath)) {
          const fr = await readFileAsync(currentPath);
          if (!fr.error && fr.content != null && !opts.value) {
            initial = fr.content;
            setStatus(`Opened ${currentPath}`);
          }
        }

        editor = monacoApi.editor.create(host, {
          value: initial,
          language: lang,
          theme,
          automaticLayout: true,
          minimap: { enabled: true },
          fontSize: 13,
          fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
          scrollBeyondLastLine: false,
          wordWrap: "on",
          tabSize: 2,
          renderWhitespace: "selection",
          padding: { top: 8 },
        });

        setStatus(`Ready · ${lang} · ${MONACO_VERSION}`);
        // Resize when window geometry changes
        const ro =
          typeof ResizeObserver !== "undefined"
            ? new ResizeObserver(() => layout())
            : null;
        ro?.observe(host);
        root._asxMonacoRo = ro;

        langSel.addEventListener("change", () => {
          const model = editor.getModel();
          if (model) monacoApi.editor.setModelLanguage(model, langSel.value);
          persistLocal();
          setStatus(`Language: ${langSel.value}`);
        });
        themeSel.addEventListener("change", () => {
          monacoApi.editor.setTheme(themeSel.value);
          persistLocal();
        });
        editor.onDidChangeModelContent(() => persistLocal());

        root.querySelector('[data-m="new"]').addEventListener("click", () => {
          if (
            editor.getValue() &&
            !window.confirm("Replace buffer with a new empty file?")
          ) {
            return;
          }
          editor.setValue("");
          currentPath = "/home/guest/Documents/untitled.js";
          pathIn.value = currentPath;
          langSel.value = "javascript";
          monacoApi.editor.setModelLanguage(editor.getModel(), "javascript");
          persistLocal();
          setStatus("New buffer");
        });

        root.querySelector('[data-m="open"]').addEventListener("click", async () => {
          const p = window.prompt(
            "Open path under /home/guest (BrowserFS):",
            currentPath
          );
          if (!p) return;
          const path = p.startsWith("/") ? p.trim() : `/home/guest/${p.trim()}`;
          const r = await readFileAsync(path);
          if (r.error) {
            window.alert(r.message || r.error);
            return;
          }
          editor.setValue(r.content || "");
          currentPath = path;
          pathIn.value = path;
          // Guess language from extension
          const ext = (path.split(".").pop() || "").toLowerCase();
          const map = {
            js: "javascript",
            mjs: "javascript",
            cjs: "javascript",
            ts: "typescript",
            tsx: "typescript",
            jsx: "javascript",
            py: "python",
            md: "markdown",
            json: "json",
            css: "css",
            html: "html",
            htm: "html",
            sh: "shell",
            bash: "shell",
            sql: "sql",
            xml: "xml",
            txt: "plaintext",
          };
          const L = map[ext] || "plaintext";
          langSel.value = L;
          monacoApi.editor.setModelLanguage(editor.getModel(), L);
          persistLocal();
          setStatus(`Opened ${path}`);
        });

        const doSave = async (path) => {
          const r = await writeFile(path, editor.getValue());
          if (r.error) {
            setStatus(r.message || r.error);
            window.alert(r.message || "Save failed — use a path under /home/guest");
            return false;
          }
          currentPath = path;
          pathIn.value = path;
          persistLocal();
          setStatus(`Saved ${path} · ${new Date().toLocaleTimeString()}`);
          return true;
        };

        root.querySelector('[data-m="save"]').addEventListener("click", () => {
          const path = (pathIn.value || currentPath).trim();
          doSave(path);
        });
        root.querySelector('[data-m="save-as"]').addEventListener("click", () => {
          const p = window.prompt("Save as (guest path):", pathIn.value || currentPath);
          if (p) doSave(p.startsWith("/") ? p.trim() : `/home/guest/${p.trim()}`);
        });

        // Ctrl/Cmd+S
        editor.addCommand(monacoApi.KeyMod.CtrlCmd | monacoApi.KeyCode.KeyS, () => {
          doSave((pathIn.value || currentPath).trim());
        });
      } catch (e) {
        setStatus(e?.message || "Monaco failed to load");
        host.innerHTML = `<div class="app-pad"><p style="color:var(--fail)">Could not load Monaco Editor from CDN.</p>
          <p class="dim" style="font-size:12px">${escapeHtml(e?.message || String(e))}</p>
          <p class="dim" style="font-size:11px;margin-top:8px">Check network / cdnjs.cloudflare.com access.</p></div>`;
      }
    },
    onClose: () => {
      try {
        persistLocal();
        editor?.dispose?.();
      } catch {
        /* ignore */
      }
      root._asxMonacoRo?.disconnect?.();
      editor = null;
    },
  });
}

/**
 * Shared About panel: Alison's desktop + this guest's device (egjs-agent).
 */
async function fillAboutPanel(hostEl) {
  if (!hostEl) return;
  hostEl.innerHTML = `<p class="dim" style="font-size:12px">Reading device profile…</p>`;
  try {
    const profile = await getUserAboutProfile(getSessionUser());
    const rows = profileToRows(profile);
    const rowHtml = rows
      .map(
        ([k, v]) =>
          `<div class="about-row"><span class="about-k">${escapeHtml(
            k
          )}</span><span class="about-v">${escapeHtml(String(v ?? "—"))}</span></div>`
      )
      .join("");
    const uaShort = (profile.device.userAgent || "").slice(0, 160);
    setSafeHtml(
      hostEl,
      `
      <section class="about-host">
        <div class="about-brand">
          <span class="about-brand-mark" aria-hidden="true">◆</span>
          <div>
            <h2 class="about-title">Alison Scorpion Desktop</h2>
            <p class="about-sub">ASX OS · free guest apps · you are on <strong>her</strong> workstation</p>
          </div>
        </div>
        <p class="about-lead">
          This is <strong style="color:var(--brand)">Alison Scorpion</strong>'s desktop.
          Product surfaces: <strong>Containers</strong>, <strong>Honey Bee Business Engine</strong>.
          Thin terminal glass · universe purple · Three.js Earth.
        </p>
      </section>
      <section class="about-you">
        <h3 class="about-h3">About you (this browser)</h3>
        <p class="dim about-note">Detected with egjs-agent ${escapeHtml(
          EGJS_AGENT_VERSION
        )} · stays on this device · not uploaded to ASX</p>
        <div class="about-dl" role="list">${rowHtml}</div>
        <details class="about-ua">
          <summary>User-Agent string</summary>
          <code class="about-ua-code">${escapeHtml(uaShort)}${
            (profile.device.userAgent || "").length > 160 ? "…" : ""
          }</code>
        </details>
      </section>
      <section class="about-policy dim">
        <p>Guest FS: BrowserFS under <code>/home/guest</code>. Admin paths: ACCESS DENIED.
        Browser policy: adult hosts blocked. DOM helper: JSLite (not jQuery).</p>
      </section>`
    );
  } catch (e) {
    hostEl.innerHTML = `<p class="dim" style="color:var(--fail)">Could not build About profile: ${escapeHtml(
      e?.message || String(e)
    )}</p>`;
  }
}

/* ── About ────────────────────────────────────────────────── */
function openAbout(wm) {
  const root = document.createElement("div");
  root.className = "app-pad about-app";
  root.innerHTML = `<div class="about-panel" id="about-panel"></div>`;
  wm.open({
    id: "about",
    title: "About",
    w: 520,
    h: 560,
    body: root,
    onMount: () => fillAboutPanel(root.querySelector(".about-panel")),
  });
}

/* ── Settings (sidebar control panel — options apply in-place) ─ */
function openSettings(wm, opts = {}) {
  const root = document.createElement("div");
  root.className = "app-pad settings-app";
  const nav = [
    { group: "Workspace", id: "overview", label: "Overview", icon: "◆" },
    { group: "Appearance", id: "appearance", label: "Theme", icon: "◐" },
    { id: "wallpaper", label: "Wallpaper", icon: "🖼" },
    { id: "colors", label: "Colors", icon: "●" },
    { group: "Desktop", id: "background", label: "Background", icon: "✦" },
    { id: "desktop", label: "Icons & layout", icon: "▦" },
    { id: "taskbar", label: "Taskbar", icon: "▁" },
    { id: "windows", label: "Windows", icon: "▢" },
    {
      group: "Browser",
      id: SEARCH_ENGINE_SECTION_ID,
      label: SEARCH_ENGINE_SECTION_LABEL,
      icon: "⌕",
    },
    { group: "Account", id: "about", label: "About you", icon: "👤" },
    { group: "Advanced", id: "advanced", label: "Advanced", icon: "⚙" },
  ];
  const start = opts.section && nav.some((n) => n.id === opts.section) ? opts.section : "overview";
  root.innerHTML = `
    <div class="settings-shell">
      <nav class="settings-nav" aria-label="Settings"></nav>
      <div class="settings-main" id="settings-main"></div>
    </div>`;
  const navEl = root.querySelector(".settings-nav");
  const main = root.querySelector("#settings-main");
  let aboutLoaded = false;
  let current = start;

  const check = (id, label, key) => {
    const p = getPrefs();
    return `<label class="settings-check"><input type="checkbox" data-pref="${key}" ${
      p[key] ? "checked" : ""
    }/> ${label}</label>`;
  };

  const paint = async (id) => {
    current = id;
    navEl.querySelectorAll("button").forEach((b) => b.classList.toggle("is-active", b.dataset.sid === id));
    const p = getPrefs();
    if (id === "overview") {
      main.innerHTML = `
        <h2>This desktop</h2>
        <p class="settings-lead">You are using <strong style="color:var(--brand)">Alison Scorpion</strong>'s guest desktop — select any option on the left. Changes apply immediately; they do not open a new window.</p>
        <ul class="settings-list dim">
          <li><strong>Owner:</strong> Alison Scorpion (ASX) — administrator</li>
          <li><strong>You:</strong> guest · free apps, virtual FS, no host disk</li>
          <li><strong>Customize:</strong> right-click the desktop, taskbar, or an icon</li>
          <li><strong>File menus:</strong> Computer / Files have File · Edit · View · Go</li>
          <li><strong>Guest disk:</strong> BrowserFS → IndexedDB (<code>/home/guest</code>)</li>
          <li><strong>Deep links:</strong> <code>#app/settings</code>, <code>#app/files</code>, …</li>
        </ul>
        <p class="dim settings-hint">Right-click empty desktop for wallpaper, icon size, shortcuts. File → Import uses your own OS file picker.</p>`;
      return;
    }
    if (id === "appearance") {
      main.innerHTML = `
        <h2>Theme</h2>
        <p class="dim settings-lead">Thin glass keeps Earth visible. Panel desktop is the denser look from earlier screenshots.</p>
        <label class="settings-label">Chrome
          <select id="asx-theme-select" class="settings-input">
            ${(THEMES || [])
              .map((t) => `<option value="${t.id}" ${p.theme === t.id ? "selected" : ""}>${escapeHtml(t.label)}</option>`)
              .join("")}
          </select>
        </label>
        <p id="asx-theme-hint" class="dim settings-hint"></p>
        <label class="settings-label">UI scale
          <input id="asx-font-scale" class="settings-range" type="range" min="85" max="130" step="5" value="${Math.round(
            p.fontScale * 100
          )}" />
        </label>
        <p class="dim settings-hint" id="asx-font-hint">${Math.round(p.fontScale * 100)}%</p>`;
      const sel = main.querySelector("#asx-theme-select");
      const hint = main.querySelector("#asx-theme-hint");
      const t0 = (THEMES || []).find((x) => x.id === p.theme);
      if (hint) hint.textContent = t0 ? t0.hint : "";
      sel?.addEventListener("change", () => {
        applyTheme(sel.value);
        setPref("theme", sel.value);
        const t = (THEMES || []).find((x) => x.id === sel.value);
        if (hint) hint.textContent = t ? t.hint : "";
      });
      main.querySelector("#asx-font-scale")?.addEventListener("input", (e) => {
        const v = Number(e.target.value) / 100;
        setPref("fontScale", v);
        const h = main.querySelector("#asx-font-hint");
        if (h) h.textContent = Math.round(v * 100) + "%";
      });
      return;
    }
    if (id === "wallpaper") {
      main.innerHTML = `
        <h2>Wallpaper</h2>
        <p class="dim settings-lead">Pick a backdrop. “Image from this device” opens <em>your</em> OS file dialog — it does not spawn another ASX window.</p>
        <div class="settings-row">
          ${(WALLPAPERS || [])
            .map(
              (w) =>
                `<button type="button" class="sheet-btn ${p.wallpaper === w.id ? "is-on" : ""}" data-wall="${w.id}">${escapeHtml(
                  w.label
                )}</button>`
            )
            .join("")}
        </div>
        <label class="settings-label">Solid color
          <input id="asx-wall-color" class="settings-input" type="color" value="${escapeHtml(p.wallColor)}" />
        </label>
        <div class="settings-actions">
          <button type="button" class="sheet-btn" id="asx-wall-pick">Choose image from this device…</button>
        </div>`;
      main.querySelectorAll("[data-wall]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const wid = btn.getAttribute("data-wall");
          if (wid === "image") {
            const files = await pickLocalFiles({ accept: "image/*" });
            const f = files[0];
            if (!f) return;
            try {
              const url = await fileToDataUrl(f);
              setPrefs({ wallpaper: "image", wallImage: url });
            } catch (err) {
              window.alert(err?.message || "Could not use that image");
            }
          } else {
            setPref("wallpaper", wid);
          }
          paint("wallpaper");
        });
      });
      main.querySelector("#asx-wall-color")?.addEventListener("input", (e) => {
        setPrefs({ wallpaper: "solid", wallColor: e.target.value });
      });
      main.querySelector("#asx-wall-pick")?.addEventListener("click", () => {
        main.querySelector('[data-wall="image"]')?.click();
      });
      return;
    }
    if (id === "background") {
      const running = p.bgRun !== false;
      const slow = p.bgSpeed === "slow";
      main.innerHTML = `
        <h2>Background</h2>
        <p class="dim settings-lead">The moving background can cause motion sickness. Stop freezes the picture. Slow runs at about a quarter of the usual speed. The choice stays on this desktop.</p>
        <p class="settings-label">Motion</p>
        <div class="settings-row" role="group" aria-label="Background motion">
          <button type="button" class="sheet-btn ${running ? "is-on" : ""}" data-bg="start" aria-pressed="${running ? "true" : "false"}">Start</button>
          <button type="button" class="sheet-btn ${running ? "" : "is-on"}" data-bg="stop" aria-pressed="${running ? "false" : "true"}">Stop</button>
        </div>
        <p class="settings-label">Speed</p>
        <div class="settings-row" role="group" aria-label="Background speed">
          <button type="button" class="sheet-btn ${slow ? "is-on" : ""}" data-bg="slow" aria-pressed="${slow ? "true" : "false"}">Slow</button>
          <button type="button" class="sheet-btn ${slow ? "" : "is-on"}" data-bg="normal" aria-pressed="${slow ? "false" : "true"}">Normal</button>
        </div>`;
      main.querySelectorAll("[data-bg]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const kind = btn.getAttribute("data-bg");
          if (kind === "start") setPref("bgRun", true);
          else if (kind === "stop") setPref("bgRun", false);
          else if (kind === "slow") setPref("bgSpeed", "slow");
          else if (kind === "normal") setPref("bgSpeed", "normal");
          paint("background");
        });
      });
      return;
    }
    if (id === "colors") {
      main.innerHTML = `
        <h2>Colors</h2>
        <p class="dim settings-lead">Accent tints the title stripe, borders, and menu highlight. Applies live.</p>
        <div class="settings-swatches">
          ${ACCENTS.map(
            (a) =>
              `<button type="button" class="settings-swatch ${p.accent.toLowerCase() === a.id.toLowerCase() ? "is-on" : ""}" data-accent="${a.id}" title="${escapeHtml(
                a.label
              )}" style="background:${a.id}"></button>`
          ).join("")}
        </div>
        <label class="settings-label">Custom accent
          <input id="asx-accent" class="settings-input" type="color" value="${escapeHtml(p.accent)}" />
        </label>`;
      main.querySelectorAll("[data-accent]").forEach((b) => {
        b.addEventListener("click", () => setPref("accent", b.getAttribute("data-accent")));
      });
      main.querySelector("#asx-accent")?.addEventListener("input", (e) => setPref("accent", e.target.value));
      return;
    }
    if (id === "desktop") {
      main.innerHTML = `
        <h2>Icons &amp; layout</h2>
        <p class="dim settings-lead">Drag icons to place them. Right-click an icon to hide it or add shortcuts from the desktop menu.</p>
        <label class="settings-label">Icon size
          <select id="asx-icon-size" class="settings-input">
            <option value="small" ${p.iconSize === "small" ? "selected" : ""}>Small</option>
            <option value="medium" ${p.iconSize === "medium" ? "selected" : ""}>Medium</option>
            <option value="large" ${p.iconSize === "large" ? "selected" : ""}>Large</option>
          </select>
        </label>
        ${check("asx-icon-labels", "Show icon labels", "iconLabels")}
        ${check("asx-icon-snap", "Snap icons to grid", "iconSnap")}
        ${check("asx-seo", "Show about panel (SEO)", "seoPanel")}
        <div class="settings-actions">
          <button type="button" class="sheet-btn" id="asx-reset-pos">Reset icon positions</button>
          <button type="button" class="sheet-btn" id="asx-show-hidden">Show hidden icons</button>
        </div>`;
      main.querySelector("#asx-icon-size")?.addEventListener("change", (e) => setPref("iconSize", e.target.value));
      main.querySelectorAll("[data-pref]").forEach((inp) => {
        inp.addEventListener("change", () => setPref(inp.getAttribute("data-pref"), inp.checked));
      });
      main.querySelector("#asx-reset-pos")?.addEventListener("click", () => setPrefs({ iconPos: {} }));
      main.querySelector("#asx-show-hidden")?.addEventListener("click", () => setPrefs({ hiddenIcons: [] }));
      return;
    }
    if (id === "taskbar") {
      main.innerHTML = `
        <h2>Taskbar</h2>
        <p class="dim settings-lead">Right-click the bar itself for the same options — they apply without opening another window.</p>
        <label class="settings-label">Position
          <select id="asx-tb-pos" class="settings-input">
            <option value="bottom" ${p.taskbarPos === "bottom" ? "selected" : ""}>Bottom</option>
            <option value="top" ${p.taskbarPos === "top" ? "selected" : ""}>Top</option>
          </select>
        </label>
        ${check("asx-tb-hide", "Auto-hide taskbar", "taskbarAutohide")}
        ${check("asx-clock12", "12-hour clock", "clock12")}
        ${check("asx-vis", "Show visitors", "showVisitors")}
        ${check("asx-ses", "Show session timer", "showSession")}
        ${check("asx-net", "Show network", "showNetwork")}
        ${check("asx-eyes", "Show traveling eyes", "showEyes")}`;
      main.querySelector("#asx-tb-pos")?.addEventListener("change", (e) => setPref("taskbarPos", e.target.value));
      main.querySelectorAll("[data-pref]").forEach((inp) => {
        inp.addEventListener("change", () => setPref(inp.getAttribute("data-pref"), inp.checked));
      });
      return;
    }
    if (id === "windows") {
      main.innerHTML = `
        <h2>Windows</h2>
        <p class="dim settings-lead">Glass opacity lets Earth show through (thin-terminal). Right-click a title bar to minimize, maximize, or close.</p>
        <label class="settings-label">Window opacity
          <input id="asx-win-op" class="settings-range" type="range" min="12" max="92" step="2" value="${Math.round(
            p.windowOpacity * 100
          )}" />
        </label>
        <p class="dim settings-hint" id="asx-op-hint">${Math.round(p.windowOpacity * 100)}%</p>`;
      main.querySelector("#asx-win-op")?.addEventListener("input", (e) => {
        const v = Number(e.target.value) / 100;
        setPref("windowOpacity", v);
        const h = main.querySelector("#asx-op-hint");
        if (h) h.textContent = Math.round(v * 100) + "%";
      });
      return;
    }
    if (id === SEARCH_ENGINE_SECTION_ID || id === "search-engine") {
      main.innerHTML = renderSearchEngineSettingsHtml(escapeHtml);
      main.querySelectorAll('input[name="asx-search-engine"]').forEach((inp) => {
        inp.addEventListener("change", () => {
          try {
            setDefaultSearchEngine(inp.value);
            paint(SEARCH_ENGINE_SECTION_ID);
          } catch (err) {
            const errEl = main.querySelector("#asx-custom-search-error");
            if (errEl) errEl.textContent = err?.message || String(err);
          }
        });
      });
      main.querySelector("#asx-add-custom-search")?.addEventListener("click", () => {
        const name = main.querySelector("#asx-custom-search-name")?.value || "";
        const url = main.querySelector("#asx-custom-search-url")?.value || "";
        const errEl = main.querySelector("#asx-custom-search-error");
        try {
          addCustomSearchEngine(name, url);
          if (errEl) errEl.textContent = "";
          paint(SEARCH_ENGINE_SECTION_ID);
        } catch (err) {
          if (errEl) errEl.textContent = err?.message || String(err);
        }
      });
      return;
    }
    if (id === "about") {
      main.innerHTML = `<div class="about-panel" id="settings-about-panel"></div>`;
      if (!aboutLoaded) aboutLoaded = true;
      await fillAboutPanel(main.querySelector("#settings-about-panel"));
      return;
    }
    if (id === "advanced") {
      main.innerHTML = `
        <h2>Advanced</h2>
        <label class="settings-label">GDrive API key (public folder list)
          <input id="asx-gdrive-key" class="settings-input" type="password" autocomplete="off" spellcheck="false"
            placeholder="optional · Drive API only · stored in this browser" />
        </label>
        <p class="dim settings-hint">Live GDrive listing uses Drive API v3 + key (no OAuth for “Anyone with the link” folders).</p>
        <p class="dim settings-hint">Guest session · no host system access.</p>
        <div class="settings-actions">
          <button type="button" class="sheet-btn" id="asx-reset-prefs">Reset all desktop settings</button>
        </div>`;
      const keyIn = main.querySelector("#asx-gdrive-key");
      if (keyIn) keyIn.value = getGdriveApiKey();
      keyIn?.addEventListener("change", () => setGdriveApiKey(keyIn.value));
      keyIn?.addEventListener("blur", () => setGdriveApiKey(keyIn.value));
      main.querySelector("#asx-reset-prefs")?.addEventListener("click", () => {
        if (window.confirm("Reset wallpaper, icons, theme, and taskbar to ASX defaults?")) {
          resetPrefs();
          paint(current);
        }
      });
    }
  };

  let lastGroup = "";
  nav.forEach((item) => {
    if (item.group && item.group !== lastGroup) {
      lastGroup = item.group;
      const g = document.createElement("div");
      g.className = "settings-nav-group";
      g.textContent = item.group;
      navEl.appendChild(g);
    }
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.sid = item.id;
    b.innerHTML = `<span>${item.icon}</span><span>${escapeHtml(item.label)}</span>`;
    if (item.id === start) b.classList.add("is-active");
    b.addEventListener("click", () => paint(item.id));
    navEl.appendChild(b);
  });

  wm.open({
    id: "settings",
    title: "Settings",
    w: 720,
    h: 520,
    body: root,
    replace: true,
    onMount: () => paint(start),
  });
}

/** OCodex T-01: arithmetic only — no Function/eval */
function safeCalc(input) {
  const s = String(input || "").replace(/\s+/g, "");
  if (!s || !/^[\d.+\-*/()]+$/.test(s)) throw new Error("bad");
  if (/[+\-*/.]{2,}/.test(s.replace(/^\-/, ""))) throw new Error("bad");
  let i = 0;
  function peek() {
    return s[i];
  }
  function num() {
    let start = i;
    if (s[i] === "+" || s[i] === "-") i++;
    while (i < s.length && /[\d.]/.test(s[i])) i++;
    const n = Number(s.slice(start, i));
    if (!Number.isFinite(n)) throw new Error("bad");
    return n;
  }
  function factor() {
    if (peek() === "(") {
      i++;
      const v = expr();
      if (peek() !== ")") throw new Error("bad");
      i++;
      return v;
    }
    return num();
  }
  function term() {
    let v = factor();
    while (peek() === "*" || peek() === "/") {
      const op = s[i++];
      const r = factor();
      v = op === "*" ? v * r : v / r;
    }
    return v;
  }
  function expr() {
    let v = term();
    while (peek() === "+" || peek() === "-") {
      const op = s[i++];
      const r = term();
      v = op === "+" ? v + r : v - r;
    }
    return v;
  }
  const v = expr();
  if (i !== s.length) throw new Error("bad");
  if (!Number.isFinite(v)) throw new Error("bad");
  return v;
}


/* ── GitHub (public repo, opened in ASX Web Observer) ──── */
const PUBLIC_GITHUB = "https://github.com/aliceinailand/alisonscorpionpublic";

function openGithub(wm) {
  openSandbox(wm, {
    title: "GitHub sandbox",
    site: "github.com",
    url: PUBLIC_GITHUB,
  });
}

function openWikipedia(wm) {
  openSandbox(wm, {
    title: "Wikipedia sandbox",
    site: "wikipedia.org",
    url: "https://www.wikipedia.org/",
  });
}

function openYoutubeSandbox(wm) {
  openSandbox(wm, {
    title: "YouTube sandbox",
    site: "youtube.com",
    url: "https://www.youtube.com/",
  });
}

/* ── Todo (checklist — not a mindmap) ───────────────────── */
function openTodo(wm) {
  const KEY = "asx-todo-v1";
  const root = document.createElement("div");
  root.className = "app-pad";
  let items = [];
  try {
    items = JSON.parse(localStorage.getItem(KEY) || "[]");
    if (!Array.isArray(items)) items = [];
  } catch {
    items = [];
  }
  root.innerHTML = `
    <h2>Todo</h2>
    <p style="color:var(--muted);font-size:12px;margin-bottom:8px">
      Checklist for this browser. Download always works; account save ships with login.
    </p>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
      <input class="todo-in" placeholder="New task…" style="flex:1;min-width:140px" />
      <button type="button" class="primary todo-add">Add</button>
      <button type="button" class="todo-dl">Download .txt</button>
    </div>
    <ul class="todo-list" style="list-style:none;padding:0;margin:0"></ul>`;
  const ul = root.querySelector(".todo-list");
  const persist = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(items));
    } catch {
      /* ignore */
    }
  };
  const paint = () => {
    ul.innerHTML = items
      .map(
        (it, i) => `
      <li style="display:flex;align-items:center;gap:8px;margin:6px 0;color:var(--text)">
        <input type="checkbox" data-i="${i}" ${it.done ? "checked" : ""} />
        <span style="${it.done ? "text-decoration:line-through;opacity:.6" : ""}">${escapeHtml(
          it.text
        )}</span>
        <button type="button" data-del="${i}" style="margin-left:auto;font-size:11px">✕</button>
      </li>`
      )
      .join("") || `<li style="color:var(--muted);font-size:12px">No tasks yet.</li>`;
    ul.querySelectorAll("input[type=checkbox]").forEach((cb) => {
      cb.addEventListener("change", () => {
        items[+cb.dataset.i].done = cb.checked;
        persist();
        paint();
      });
    });
    ul.querySelectorAll("[data-del]").forEach((btn) => {
      btn.addEventListener("click", () => {
        items.splice(+btn.dataset.del, 1);
        persist();
        paint();
      });
    });
  };
  paint();
  root.querySelector(".todo-add").addEventListener("click", () => {
    const v = root.querySelector(".todo-in").value.trim();
    if (!v) return;
    items.push({ text: v, done: false });
    root.querySelector(".todo-in").value = "";
    persist();
    paint();
  });
  root.querySelector(".todo-dl").addEventListener("click", () => {
    const body = items.map((it) => `${it.done ? "[x]" : "[ ]"} ${it.text}`).join("\n");
    const blob = new Blob([body + "\n"], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "asx-todo.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });
  wm.open({ id: "todo", title: "Todo", w: 420, h: 420, body: root });
}

/* ── Games folder ─────────────────────────────────────────
 * Real desktop folder of HTML5/JS first-party games.
 * Double-click a title (same explorer chrome as Computer / Files).
 */
const GAME_TITLES = [
  { id: "invaders", label: "Space Invaders", glyph: "👾", sub: "HTML5 · ← → Space" },
  { id: "pacman", label: "Pac-Man", glyph: "ᗧ", sub: "HTML5 · arrows" },
  { id: "pong", label: "Ping Pong", glyph: "🏓", sub: "HTML5 · W/S" },
  { id: "snake", label: "Snake", glyph: "〰", sub: "HTML5 · arrows" },
  { id: "breakout", label: "Breakout", glyph: "▣", sub: "HTML5 · ← →" },
  { id: "blocks", label: "Blocks", glyph: "▦", sub: "HTML5 · arrows" },
  { id: "tic-tac-toe", label: "Tic Tac Toe", glyph: "✕", sub: "HTML5" },
  { id: "memory", label: "Memory", glyph: "🃏", sub: "HTML5" },
  { id: "mines", label: "Mines", glyph: "⚑", sub: "HTML5" },
  { id: "physics", label: "Physics", glyph: "⚛", sub: "HTML5 · Matter.js" },
];

function openGamesFolder(wm) {
  const chrome = makeFolderChrome({
    uri: schemeUri("games"),
    hint: "HTML5 / JS · first-party",
    foot: "Playable in this desktop. No ROMs — original ASX canvas/DOM games.",
    bodyClass: "folder-grid",
    extraClass: "games-folder",
    upEnabled: true,
    onUp: () => openComputer(wm),
  });
  attachExplorerMenus(chrome, wm, () => ({
    canWrite: false,
    refresh: () => openGamesFolder(wm),
    view: "icons",
  }));
  GAME_TITLES.forEach((g) => {
    appendPlaceTile(chrome.body, {
      glyph: g.glyph,
      label: g.label,
      sub: g.sub,
      selectOnClick: true,
      action: () => APP_OPENERS[g.id]?.(wm),
    });
  });
  showExplorer(wm, { title: "Games", w: 640, h: 460, body: chrome.root });
}

/** Creative Commons shelf — open-source licensed titles only. */
function openCreativeCommonsFolder(wm) {
  const root = document.createElement("div");
  root.className = "app-pad";
  root.innerHTML = `
    <h2>Creative Commons</h2>
    <p style="color:var(--muted);font-size:12px;line-height:1.45;margin-bottom:12px">
      Open-source / CC-licensed games only. Each title keeps a <strong>cc.txt</strong> attribution file.
      Guest disk: <code>/home/guest/Games/Creative Commons/</code>
    </p>
    <div class="cc-list" style="display:flex;flex-direction:column;gap:8px"></div>
    <p style="color:var(--muted);font-size:11px;margin-top:14px;line-height:1.4">
      Policy: no commercial ROMs or unlicensed clones. Children welcome — free hang-out.
    </p>`;
  const list = root.querySelector(".cc-list");
  const rows = [
    { label: "Pacman", hint: "cc.txt + MIT/CC0 candidates", open: () => openPacmanCcShelf(wm) },
    {
      label: "Open in Files",
      hint: "Browse VFS license tree",
      open: () => openFiles(wm, { startPath: "/home/guest/Games/Creative Commons" }),
    },
  ];
  rows.forEach((r) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "primary";
    b.style.cssText = "text-align:left;padding:12px 14px;display:flex;flex-direction:column;gap:4px";
    b.innerHTML = `<strong>${escapeHtml(r.label)}</strong><span style="font-size:11px;opacity:.8">${escapeHtml(
      r.hint
    )}</span>`;
    b.addEventListener("click", r.open);
    list.appendChild(b);
  });
  wm.open({ id: "games-cc", title: "Creative Commons", w: 440, h: 360, body: root });
}

/** Pacman CC shelf — attribution first; playable only from OSS/CC sources. */
function openPacmanCcShelf(wm) {
  const root = document.createElement("div");
  root.className = "app-pad";
  root.innerHTML = `
    <h2>Pacman · Creative Commons</h2>
    <p style="color:var(--muted);font-size:12px;line-height:1.45">
      Open-source shelf only. Read <code>cc.txt</code> before any embed. No proprietary Namco assets.
    </p>
    <pre class="cc-pre" style="font-size:11px;max-height:220px;overflow:auto;padding:10px;border-radius:8px;background:rgba(0,0,0,.25);white-space:pre-wrap"></pre>
    <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px">
      <button type="button" class="primary cc-open-files">Open folder in Files</button>
      <button type="button" class="primary cc-open-txt">Show cc.txt path</button>
    </div>
    <p class="cc-status dim" style="font-size:11px;margin-top:10px"></p>`;
  const pre = root.querySelector(".cc-pre");
  const st = root.querySelector(".cc-status");
  const path = "/home/guest/Games/Creative Commons/Pacman/cc.txt";
  pre.textContent = "Loading " + path + "…";
  readFileAsync(path).then((r) => {
    if (r.error) {
      pre.textContent =
        "Creative Commons / open-source attribution — Pacman shelf\n" +
        "=========================================================\n" +
        "platzhersh/pacman-canvas — CC0 1.0\n" +
        "https://github.com/platzhersh/pacman-canvas\n" +
        "chatton/Pacman — MIT\n" +
        "https://github.com/chatton/Pacman\n" +
        "No commercial ROMs. Path: " +
        path;
      st.textContent = r.message || "Using bundled attribution (VFS seed may not be mounted yet)";
    } else {
      pre.textContent = String(r.content || "");
      st.textContent = path;
    }
  });
  root.querySelector(".cc-open-files").addEventListener("click", () => {
    openFiles(wm, { startPath: "/home/guest/Games/Creative Commons/Pacman" });
  });
  root.querySelector(".cc-open-txt").addEventListener("click", () => {
    openFiles(wm, { startPath: "/home/guest/Games/Creative Commons/Pacman" });
    st.textContent = path;
  });
  wm.open({ id: "games-cc-pacman", title: "Pacman · CC", w: 480, h: 440, body: root });
}

function openInvaders(wm) {
  openGameWindow(wm, {
    id: "invaders",
    title: "Space Invaders",
    hint: "← →  Space to fire",
    w: 520,
    h: 440,
    mount: mountInvaders,
  });
}

function openPacman(wm) {
  openGameWindow(wm, {
    id: "pacman",
    title: "Pac-Man",
    hint: "Arrows / WASD",
    w: 400,
    h: 420,
    mount: mountPacman,
  });
}

function openTicTacToe(wm) {
  openGameWindow(wm, {
    id: "tic-tac-toe",
    title: "Tic Tac Toe",
    hint: "X starts",
    w: 360,
    h: 420,
    mount: mountTicTacToe,
  });
}

function openPong(wm) {
  openGameWindow(wm, {
    id: "pong",
    title: "Ping Pong",
    hint: "W/S or arrows",
    w: 520,
    h: 400,
    mount: mountPong,
  });
}

function openBlocks(wm) {
  openGameWindow(wm, {
    id: "blocks",
    title: "Blocks",
    hint: "Arrows + Space",
    w: 220,
    h: 420,
    mount: mountBlocks,
  });
}


function openSnake(wm) {
  openGameWindow(wm, { id: "snake", title: "Snake", hint: "Arrows", w: 420, h: 380, mount: mountSnake });
}
function openBreakout(wm) {
  openGameWindow(wm, { id: "breakout", title: "Breakout", hint: "← →", w: 460, h: 400, mount: mountBreakout });
}
function openMemory(wm) {
  openGameWindow(wm, { id: "memory", title: "Memory", hint: "Match pairs", w: 400, h: 380, mount: mountMemory });
}
function openMines(wm) {
  openGameWindow(wm, { id: "mines", title: "Mines", hint: "L open · R flag", w: 360, h: 400, mount: mountMines });
}
function openPhysics(wm) {
  const loadMatter = () =>
    loadScriptChain(
      MATTER_SOURCES,
      () => (typeof Matter !== "undefined" ? Matter : null),
      { integrityByUrl: MATTER_CDN_SRI }
    );
  openGameWindow(wm, {
    id: "physics",
    title: "Physics",
    hint: "Matter.js CDN",
    w: 520,
    h: 420,
    mount: (stage, onStatus) => {
      let ctrl = { reset: () => {}, destroy: () => {} };
      mountPhysics(stage, onStatus, loadMatter).then((c) => {
        if (c) ctrl = c;
      });
      return {
        reset: () => ctrl.reset?.(),
        destroy: () => ctrl.destroy?.(),
      };
    },
  });
}

/* ── Camera / Photo Booth (webcamjs CDN) ─────────────────── */
function openCamera(wm) {
  const root = document.createElement("div");
  root.className = "app-pad camera-app";
  root.innerHTML = `
    <h2>Camera</h2>
    <p style="color:var(--muted);font-size:12px;margin-bottom:8px">
      Snap a photo (guest browser only). Download always; guest disk + account dual-save when available.
      Camera stops when you close this window.
    </p>
    <div id="asx-webcam" style="width:320px;height:240px;margin:0 auto;background:#111;border-radius:8px;overflow:hidden"></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:12px">
      <button type="button" class="primary cam-snap">Snap</button>
      <button type="button" class="cam-dl">Download PNG</button>
      <button type="button" class="cam-disk">Save to Pictures</button>
    </div>
    <canvas class="cam-preview" width="320" height="240" style="display:none;margin:12px auto;border-radius:8px"></canvas>
    <p class="cam-status dim" style="text-align:center;font-size:12px;margin-top:8px">Loading webcamjs…</p>`;
  const status = root.querySelector(".cam-status");
  const canvas = root.querySelector(".cam-preview");
  let lastDataUrl = null;
  let live = false;

  const setSt = (m) => {
    if (status) status.textContent = m;
  };

  const stopCam = () => {
    try {
      if (typeof Webcam !== "undefined") Webcam.reset();
    } catch {
      /* ignore */
    }
    // Belt: stop any residual getUserMedia tracks in the widget
    try {
      const rootEl = document.getElementById("asx-webcam");
      rootEl?.querySelectorAll?.("video").forEach((v) => {
        const s = v.srcObject;
        if (s && s.getTracks) s.getTracks().forEach((tr) => tr.stop());
        v.srcObject = null;
      });
      if (rootEl) rootEl.innerHTML = "";
    } catch {
      /* ignore */
    }
    live = false;
  };

  const boot = async () => {
    const W = await loadScriptChain(
      WEBCAM_SOURCES,
      () => (typeof Webcam !== "undefined" ? Webcam : null),
      { integrityByUrl: WEBCAM_CDN_SRI }
    );
    if (!W) {
      setSt("webcamjs CDN failed — allow camera libraries or try again");
      return;
    }
    try {
      Webcam.set({
        width: 320,
        height: 240,
        image_format: "png",
        constraints: { facingMode: "user" },
      });
      Webcam.attach("#asx-webcam");
      live = true;
      setSt("Camera on · Snap when ready · Close window to stop stream");
    } catch (e) {
      setSt(e?.message || "Camera permission denied");
    }
  };

  root.querySelector(".cam-snap").addEventListener("click", () => {
    if (typeof Webcam === "undefined" || !live) {
      setSt("Camera not ready");
      return;
    }
    Webcam.snap((dataUri) => {
      lastDataUrl = dataUri;
      canvas.style.display = "block";
      const ctx = canvas.getContext("2d");
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0, 320, 240);
      };
      img.src = dataUri;
      setSt("Snapshot ready · Download or Save to Pictures");
    });
  });

  root.querySelector(".cam-dl").addEventListener("click", () => {
    if (!lastDataUrl) {
      setSt("Snap first");
      return;
    }
    const a = document.createElement("a");
    a.href = lastDataUrl;
    a.download = `asx-photo-${Date.now()}.png`;
    a.click();
    setSt("Downloaded PNG to your computer");
  });

  root.querySelector(".cam-disk").addEventListener("click", async () => {
    if (!lastDataUrl) {
      setSt("Snap first");
      return;
    }
    // Store data URL as text in guest Pictures (BrowserFS utf8) — openable later
    const path = `/home/guest/Pictures/asx-photo-${Date.now()}.png.txt`;
    const r = await writeFile(path, lastDataUrl);
    if (r.error) setSt(r.message || "Disk save failed");
    else setSt(`Saved guest disk ${path} · download still available`);
  });

  wm.open({
    id: "camera",
    title: "Camera",
    w: 400,
    h: 480,
    body: root,
    onMount: () => {
      boot();
    },
    onClose: () => {
      stopCam();
    },
  });
}
