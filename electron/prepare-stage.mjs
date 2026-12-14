import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const stageDir = path.join(root, ".electron-app");
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));

let electronVersion = "45.7.0";
const installedElectronPkg = path.join(root, "node_modules", "electron", "package.json");
if (fs.existsSync(installedElectronPkg)) {
  electronVersion = JSON.parse(fs.readFileSync(installedElectronPkg, "utf8")).version || electronVersion;
} else if (pkg.devDependencies?.electron) {
  electronVersion = pkg.devDependencies.electron.replace(/^[^\d]*/, "");
}

fs.rmSync(stageDir, { recursive: true, force: true });
fs.mkdirSync(stageDir, { recursive: true });
fs.mkdirSync(path.join(stageDir, "electron"), { recursive: true });

// Zero dependencies so electron-builder never packs root node_modules (510 MB)
const appPkg = {
  name: pkg.name || "chess-com-clone",
  version: pkg.version || "0.1.0",
  description: "ChessClone Desktop App",
  author: "Anirudh",
  main: "electron/main.js",
  build: {
    appId: "com.chessclone.app",
    productName: "ChessClone",
    electronVersion,
    asar: false,
    publish: null,
    directories: {
      output: "../dist-electron",
    },
    files: ["electron/**/*", "out/**/*", "package.json"],
    win: {
      target: [{ target: "nsis", arch: ["x64"] }],
      icon: "electron/icon.ico",
      signExecutable: false,
    },
    nsis: {
      oneClick: true,
      perMachine: false,
      allowToChangeInstallationDirectory: false,
      createDesktopShortcut: true,
      createStartMenuShortcut: true,
      runAfterFinish: true,
      installerIcon: "electron/icon.ico",
      uninstallerIcon: "electron/icon.ico",
      artifactName: "ChessClone.exe",
    },
    linux: {
      target: [{ target: "AppImage", arch: ["x64"] }],
      icon: "electron/icon.png",
      category: "Game",
      artifactName: "ChessClone-linux-x64.AppImage",
    },
    mac: {
      target: [{ target: "dmg", arch: ["arm64", "x64"] }],
      icon: "electron/icon.png",
      category: "public.app-category.board-games",
      identity: null,
      artifactName: "ChessClone-mac-${arch}.${ext}",
    },
  },
};

fs.writeFileSync(path.join(stageDir, "package.json"), JSON.stringify(appPkg, null, 2));

for (const file of ["main.js", "icon.png", "icon.ico"]) {
  const src = path.join(root, "electron", file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(stageDir, "electron", file));
  }
}

fs.cpSync(path.join(root, "out"), path.join(stageDir, "out"), { recursive: true });
console.log("Prepared isolated Electron project:", stageDir, "electronVersion:", electronVersion);
