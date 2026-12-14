# Chess.com Clone

Full-stack Chess platform built with Next.js 16 (App Router + Turbopack), custom Node.js WebSockets (`ws`), SQLite (`node:sqlite`), Firebase Google Authentication, and server-side Stockfish 19 Full NNUE Game Review.

## Features
- **Online Multiplayer:** Real-time WebSocket matchmaking, friend invites, live clocks, premoves, rematches, and chat (`server.mjs`).
- **Bots & Coach:** Play against personality bots and Coach levels powered by Elo-calibrated Stockfish 19 Full NNUE.
- **Game Review & Analysis:** Server-side Stockfish 19 NNUE multi-PV analysis, CAPS2 accuracy %, Game Rating, opening detection, eval graph, and full move classification breakdown.
- **Stats, Tournaments, Leaderboards & Profiles:** Per-mode player stats, rating history, tournaments, game archive, and Firebase Google sign-in.

## Prerequisites
- **Node.js 22+** (required for built-in `node:sqlite`)

## Setup
1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and fill in your Firebase Web App config and `AUTH_SECRET`:
   ```bash
   cp .env.example .env.local
   ```
3. Run development or production build:
   ```bash
   # Development
   npm run dev

   # Production
   npm run build
   npm start
   ```

## Docker
```bash
docker build -t chess-clone .
docker run -p 3000:3000 -v chess_data:/app/data --env-file .env.local chess-clone
```
