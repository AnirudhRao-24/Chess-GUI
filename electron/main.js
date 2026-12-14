const { app, BrowserWindow, Menu, shell } = require("electron");
const http = require("http");
const fs = require("fs");
const path = require("path");

const OUT_DIR = path.join(__dirname, "..", "out");
const PREFERRED_PORT = 43917;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
};

let server = null;
let mainWindow = null;

function resolveOutFile(urlPath) {
  const cleanPath = decodeURIComponent((urlPath || "/").split("?")[0]);
  const normalized = path.posix.normalize(cleanPath);
  const rel = normalized.replace(/^\/+/, "");
  const candidates = [];

  if (!rel) {
    candidates.push(path.join(OUT_DIR, "index.html"));
  } else {
    const direct = path.resolve(OUT_DIR, rel);
    candidates.push(direct);
    candidates.push(path.join(direct, "index.html"));
    candidates.push(`${direct}.html`);
  }

  for (const candidate of candidates) {
    if (!candidate.startsWith(OUT_DIR)) continue;
    try {
      const stat = fs.statSync(candidate);
      if (stat.isFile()) return candidate;
    } catch {
      // try next candidate
    }
  }

  const notFound = path.join(OUT_DIR, "404.html");
  if (fs.existsSync(notFound)) return notFound;
  return path.join(OUT_DIR, "index.html");
}

function startStaticServer() {
  return new Promise((resolve, reject) => {
    const srv = http.createServer((req, res) => {
      const filePath = resolveOutFile(req.url);
      if (!filePath || !fs.existsSync(filePath)) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Not Found");
        return;
      }

      const ext = path.extname(filePath).toLowerCase();
      const mime = MIME_TYPES[ext] || "application/octet-stream";
      res.writeHead(200, {
        "Content-Type": mime,
        "Cache-Control": ext === ".wasm" ? "public, max-age=31536000, immutable" : "no-cache",
      });
      fs.createReadStream(filePath).pipe(res);
    });

    srv.on("error", (err) => {
      if (err && err.code === "EADDRINUSE") {
        srv.listen(0, "127.0.0.1", () => resolve(srv));
      } else {
        reject(err);
      }
    });

    srv.listen(PREFERRED_PORT, "127.0.0.1", () => resolve(srv));
  });
}

function isAuthPopupUrl(targetUrl) {
  try {
    const u = new URL(targetUrl);
    return (
      u.hostname === "accounts.google.com" ||
      u.hostname.endsWith(".firebaseapp.com") ||
      u.hostname.endsWith(".google.com") ||
      u.hostname === "127.0.0.1" ||
      u.hostname === "localhost"
    );
  } catch {
    return false;
  }
}

async function createWindow() {
  server = await startStaticServer();
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : PREFERRED_PORT;
  const appUrl = `http://localhost:${port}`;

  if (process.platform !== "darwin") {
    Menu.setApplicationMenu(null);
  }

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    title: "ChessClone",
    backgroundColor: "#302e2b",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAuthPopupUrl(url)) {
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          width: 520,
          height: 680,
          autoHideMenuBar: true,
          backgroundColor: "#ffffff",
        },
      };
    }
    if (url.startsWith("http://") || url.startsWith("https://")) {
      void shell.openExternal(url);
    }
    return { action: "deny" };
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  await mainWindow.loadURL(appUrl);
}

app.whenReady().then(() => {
  void createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (server) {
    server.close();
    server = null;
  }
  if (process.platform !== "darwin") {
    app.quit();
  }
});
