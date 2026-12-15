# ChessClone — Serverless Chess Web App, Desktop & Android APK

A Chess.com-style chess platform built with **Next.js 16**, **React 19**, **Tailwind CSS v4**, **Stockfish 19 Full NNUE (WebAssembly)**, **Firebase Auth & Cloud Firestore**, **Electron** (Windows / Linux / macOS), and **Capacitor Android**. The chess engine runs **100% client-side** with zero backend server required.

---


Play live at https://chess-b4386.web.app
## Downloads (Windows, macOS, Linux & Android)

Prebuilt installers and executables are automatically compiled by GitHub Actions on every push to `main`:

| Platform | Download |
| --- | --- |
| **Windows (64-bit Portable)** | [**ChessClone.exe**](https://github.com/AnirudhRao-24/Chess-GUI/releases/latest/download/ChessClone.exe) |
| **macOS (Apple Silicon M1/M2/M3/M4)** | [**ChessClone-mac-arm64.dmg**](https://github.com/AnirudhRao-24/Chess-GUI/releases/latest/download/ChessClone-mac-arm64.dmg) |
| **macOS (Intel)** | [**ChessClone-mac-x64.dmg**](https://github.com/AnirudhRao-24/Chess-GUI/releases/latest/download/ChessClone-mac-x64.dmg) |
| **Linux (x64 AppImage)** | [**ChessClone-linux-x64.AppImage**](https://github.com/AnirudhRao-24/Chess-GUI/releases/latest/download/ChessClone-linux-x64.AppImage) |
| **Android** | [**ChessClone.apk**](https://github.com/AnirudhRao-24/Chess-GUI/releases/latest/download/ChessClone.apk) |
| **iPhone / iPad / Web (PWA)** | [**https://chess-b4386.web.app**](https://chess-b4386.web.app) |

Browse all builds on the [Releases page](https://github.com/AnirudhRao-24/Chess-GUI/releases).

### Running Prebuilt Apps
- **iPhone / iPad (PWA):** Open [**https://chess-b4386.web.app**](https://chess-b4386.web.app) in **Safari**, tap **Share → Add to Home Screen** to install with the app icon in full screen.
- **Windows:** Download `ChessClone.exe` and double-click to launch (click **More info → Run anyway** if SmartScreen prompts for unsigned binaries).
- **macOS:** Open the `.dmg` matching your chip (`arm64` for Apple Silicon, `x64` for Intel) and drag **ChessClone** into **Applications** (on first launch, right-click → **Open** or allow under **System Settings → Privacy & Security** if Gatekeeper prompts).
- **Linux:** Make the AppImage executable and run it:
  ```bash
  chmod +x ChessClone-linux-x64.AppImage
  ./ChessClone-linux-x64.AppImage
  ```
- **Android:** Download `ChessClone.apk`, tap to install, and enable **Install unknown apps** if prompted.

Stockfish 19 Full NNUE is bundled directly inside every build, so Bots, Coach, Pass & Play, and Game Review work offline out of the box.

---

## Features

### Game Analysis & Review (`/analysis`)
- **Stockfish 19 Full NNUE (`public/stockfish/stockfish-19-single.wasm`):** Runs locally in WebAssembly inside the browser or Android WebView.
- **Accuracy & Game Rating:** Per-player accuracy percentage, estimated Game Rating, ECO opening detection, and Opening / Middlegame / Endgame phase breakdowns.
- **Move-by-Move Breakdown:** Move classifications (`Brilliant !!`, `Great !`, `Best ★`, `Excellent`, `Good`, `Book`, `Inaccuracy ?!`, `Mistake ?`, `Miss`, `Blunder ??`), interactive eval bar, advantage graph, `Explain`, `Best` arrow preview, `Next`, `Retry`, and `Play / Pause` auto-playback.
- **Flexible Input:** Load any PGN, load any FEN, build a custom board setup, or review finished games from your archive.

### Play Modes
- **Play vs Bots (`/play/computer`):** Multiple bot personalities and Elo-calibrated Stockfish engine levels running locally via Web Workers.
- **Play vs Coach (`/play/coach`):** Guided games against Coach David with real-time hints, eval bar, move feedback, and takebacks.
- **Play Online (`/play/online`):** Real-time multiplayer powered by Cloud Firestore (`onSnapshot`), supporting Quick Match, private room codes, Standard & Chess960, timed clocks with increments, draw offers, resignations, rematches, and chat.
- **Pass & Play (`/play`):** Local two-player mode on one screen.

### Stats, Tournaments & Profiles
- **Player Stats (`/play/stats`):** Free mode-by-mode statistics (Rapid, Blitz, Bullet, Daily) and rating tracking.
- **Tournaments (`/play/online/tournaments`):** Join active tournaments or create custom tournaments.
- **Game Archive & Leaderboard (`/games/archive`, `/leaderboard`):** Search past games, open 1-click Game Reviews, and view global rankings.
- **Accounts & Customization (`/auth`, `/profile`, `/social`):** Username/Password and Google authentication, country flags, board & piece themes, sound settings, and mobile touch drag-and-drop.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Framework | Next.js 16.5 (`output: "export"`), React 19, TypeScript 5 |
| Styling | Tailwind CSS v4 |
| Chess Logic | `chess.js` |
| Chess Engine | Stockfish 19 Full NNUE single-threaded WASM (`public/stockfish/`) |
| Backend & Realtime | Firebase Authentication + Cloud Firestore + `firestore.rules` |
| Desktop Packaging | Electron (`electron/main.js`) + `electron-builder` (`.exe`, `.AppImage`, `.dmg`) |
| Android Packaging | Capacitor 9 (`com.chessclone.app` -> `ChessClone.apk`) |

---

## Getting Started (Local Development)

### Prerequisites
- **Node.js 22+** and **npm 10+** ([nodejs.org](https://nodejs.org/))
- *(Optional — for Android builds)* **Java JDK 21+** and **Android SDK**

### 1. Clone & Install
```bash
git clone https://github.com/AnirudhRao-24/Chess-GUI.git
cd Chess-GUI
npm install
```
*(Windows PowerShell: if script execution policy blocks `npm`, use `npm.cmd install` and `npx.cmd`.)*

### 2. Choose Offline vs. Cloud Mode

- **Offline Mode (No configuration needed):**  
  You can start the app immediately without creating `.env.local`. **Play vs Bots**, **Play vs Coach**, **Pass & Play**, and **Game Review & Analysis** run completely locally, with guest game history stored in browser `localStorage`.

- **Cloud Mode (Accounts, Online Multiplayer, Stats, Tournaments):**  
  Create `.env.local` in the project root using `.env.example` as a template and add your Firebase Web App credentials:
  ```bash
  cp .env.example .env.local
  ```
  ```env
  NEXT_PUBLIC_FIREBASE_API_KEY=your_firebase_web_api_key
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=your_project_id.firebaseapp.com
  NEXT_PUBLIC_FIREBASE_PROJECT_ID=your_project_id
  NEXT_PUBLIC_FIREBASE_APP_ID=your_firebase_app_id
  ```
  Then complete the [Firebase Setup](#firebase-setup) steps below.

### 3. Run the Application
Start the local development server:
```bash
npm run dev
```
*(Windows PowerShell: `npm.cmd run dev`)*

Open **[http://localhost:3000](http://localhost:3000)** in your browser.

### 4. Production Static Preview (Optional)
Build the static export into `out/` and serve it locally:
```bash
npm run build
npx serve out
```

---

## Firebase Setup

To enable user accounts, Google Sign-In, cloud stats, leaderboards, tournaments, and online multiplayer:

1. Create a project in the [Firebase Console](https://console.firebase.google.com/) and register a **Web App** to get your SDK config values for `.env.local`.
2. **Authentication → Sign-in method:**
   - Enable **Email/Password** (used for username sign-up and login).
   - Enable **Google** (make sure `localhost` and your production domain are added under **Authentication → Settings → Authorized domains**).
3. **Cloud Firestore:** Create a **Cloud Firestore** database (`Standard Edition`).
4. **Deploy Security Rules:**
   ```bash
   npx firebase-tools login
   npx firebase-tools deploy --only firestore:rules --project your_project_id
   ```
   Alternatively, paste the contents of `firestore.rules` into **Firebase Console → Firestore Database → Rules** and click **Publish**.

---

## Building the Android APK (`ChessClone.apk`)

1. Point `android/local.properties` to your local Android SDK installation:
   ```properties
   sdk.dir=C:\\Users\\YourName\\AppData\\Local\\Android\\Sdk
   ```
2. Build the Next.js static export and sync assets into the Android project:
   ```bash
   npm run lint
   npm run cap:sync
   ```
3. Build the debug APK with Gradle:
   ```bash
   cd android
   ./gradlew assembleDebug --no-daemon
   ```
   *(Windows PowerShell: `Push-Location android; .\gradlew.bat assembleDebug --no-daemon; Pop-Location`)*
4. The generated APK is written to:
   ```text
   android/app/build/outputs/apk/debug/ChessClone.apk
   ```

---

## Project Structure

```text
├── src/
│   ├── app/                  # App Router pages (/, /play/*, /analysis, /auth, /profile, /leaderboard, etc.)
│   ├── components/           # Board, PlayerBar, AppShell, PlayWorkspace, CoachWorkspace, Settings modal
│   ├── lib/                  # Firebase Auth/Firestore & Rooms, Stockfish WASM client, bots, stats, security
│   ├── workers/              # Client chess engine Web Worker fallback
│   └── types/                # Shared TypeScript interfaces
├── public/stockfish/         # Stockfish 19 Full NNUE JS & WASM (~99.2 MB)
├── android/                  # Capacitor Android project & Gradle build configuration
├── capacitor.config.ts       # Capacitor settings (appId: com.chessclone.app, webDir: out)
├── firebase.json             # Firebase CLI configuration
├── firestore.rules           # Cloud Firestore security rules
└── package.json              # Scripts and dependencies
```

---

## Available Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Start the local Next.js development server on `http://localhost:3000` |
| `npm run build` | Generate the static production build in `out/` |
| `npm run lint` | Run ESLint across `src/` |
| `npm run cap:sync` | Build `out/` and sync web assets into `android/` |
| `npm run apk:debug` | Compile the debug Android APK (`ChessClone.apk`) |
| `npm run exe:win` | Build static export and package portable `ChessClone.exe` |
| `npm run exe:linux` | Build static export and package `ChessClone-linux-x64.AppImage` |
| `npm run exe:mac` | Build static export and package macOS `.dmg` |
