# Chess.com Clone — Serverless Full NNUE & Android APK

A 100% client-side Chess.com-style application with **Stockfish 19 Full NNUE** bundled inside the app/APK, **Firebase Auth & Cloud Firestore** for accounts, stats, leaderboards, tournaments, and real-time online multiplayer—requiring **zero backend server**.

---

## Key Features

- **100% Client-Side Stockfish 19 Full NNUE (`public/stockfish/stockfish-19-single.*`):**
  - **Game Review & Live Analysis (`/analysis`):** Full CAPS2 accuracy %, Game Rating estimates, ECO Opening detection, phase accuracy (Opening / Middlegame / Endgame), interactive evaluation bar/chart, move classifications (`Brilliant`, `Great`, `Best`, `Excellent`, `Good`, `Book`, `Inaccuracy`, `Mistake`, `Blunder`, `Miss`), and `Play / Pause` / `Explain` / `Best` / `Next` playback—all computed locally on the user's phone or browser.
  - **Play Bots & Coach (`/play/computer`, `/play/coach`):** Personality bots and Elo-calibrated Engine / Coach levels running locally via Web Workers (`StockfishWasmClient`). Works completely offline inside the Android APK.
- **Online Multiplayer (`/play/online`):** Real-time Cloud Firestore room synchronization (`onSnapshot`), Quick Match pairing, private room codes, Chess960 / Standard, clocks with increment, draw offers, resignations, rematches, and chat—zero custom WebSocket server needed.
- **Free Stats, Tournaments & Community (`/play/stats`, `/play/online/tournaments`, `/leaderboard`, `/social`, `/profile`, `/games/archive`):** Permanent cloud persistence via Cloud Firestore plus `localStorage` offline support for guest games.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend & Static Export | Next.js 16.5 (`output: "export"`), React 19, Tailwind CSS v4 |
| Mobile Packaging | Capacitor Android (`android/`, `capacitor.config.ts`) |
| Chess Engine | Stockfish 19 Full NNUE single-threaded WASM (`99.2 MB` bundled locally) |
| Chess Logic | `chess.js` |
| Auth, Database & Realtime | Firebase Auth + Cloud Firestore + `firestore.rules` |

---

## Prerequisites

- **Node.js 22+** & **npm 10+**
- *(For Android APK builds)* **Java JDK 21+** and **Android SDK** (`android/local.properties`)

---

## Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env.local` and fill in your Firebase Web App keys:
   ```bash
   cp .env.example .env.local
   ```

3. **Run in Development:**
   ```bash
   npm run dev
   ```

4. **Build Static Web Export (`out/`) & Sync Android Project:**
   ```bash
   npm run cap:sync
   ```

5. **Build Android Debug APK:**
   ```bash
   npm run apk:debug
   ```
   Output APK: `android/app/build/outputs/apk/debug/app-debug.apk`

---

## Firebase Console Setup (One-Time)

1. **Authentication → Sign-in method:** Enable **Email/Password** (powers Username sign-up/login in web & APK) and **Google** (web/PWA).
2. **Cloud Firestore:** Create a database (`Standard Edition`).
3. **Security Rules:** Deploy [firestore.rules](file:///c:/Users/Indup/Downloads/Chess.com%20clone/firestore.rules):
   ```bash
   npx firebase-tools login
   npx firebase-tools deploy --only firestore:rules --project your_project_id
   ```
   *(Or copy the contents of `firestore.rules` into **Firebase Console → Firestore → Rules → Publish**.)*
