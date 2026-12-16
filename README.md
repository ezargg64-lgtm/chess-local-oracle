# Chess Assist Mobile

A fully local, offline chess analysis app built from Chess Assist v28.5. No account, no server.

## What this is

The original Chess Assist is a Chrome extension that overlays a Stockfish-based
analyzer on Lichess/Chess.com. This project extracts its engine, drops the
proprietary extension logic and the cloud backend, and rebuilds a clean
standalone app around it.

```
chess-local-oracle/
├── web/                      # The app (runs in any browser / WebView)
│   ├── index.html
│   ├── app.js                # UI, engine wiring, history
│   ├── chess.js              # Move rules, FEN, SAN, perft-verified
│   ├── styles.css
│   ├── engine-worker.js      # Runs the engine off the main thread
│   ├── stockfish-engine.js   # Stockfish.js 11 (wasm2js) - upload separately
│   └── server.js             # Local static server for testing
├── engine/test-node.js       # CLI smoke test for the engine
├── app/                      # Android WebView wrapper (the APK)
└── .github/workflows/        # CI: builds the APK on push
```

## Features

- **Move analysis** with 1-5 engine lines (MultiPV), eval score and best move.
- **Arrows** drawn on the board for each line.
- **Hint** and **Play best move** buttons.
- **Full move history** with click-to-jump navigation.
- **Strength limiter** (Skill Level 0-20) and adjustable search time.
- **Board editing** through FEN, and **PGN import/export**.
- **Optional speech** of the best move.
- **Self-test** that verifies move generation against known perft values.
- **100% offline**: the engine is embedded, nothing is fetched.

## Running the web app

```sh
cd web
node server.js      # serves on http://127.0.0.1:8099
```

Then open that address in a browser.

## Building the Android app

This repo root IS the Android project (`settings.gradle` at the root).

**On GitHub**: push to `main` and the workflow in `.github/workflows/build-apk.yml`
builds the APK automatically (Actions > Build APK). Download `app-debug-apk`
from the run Artifacts.

**Locally** (needs Android SDK + Gradle):
```sh
gradle assembleDebug
```

> `web/` is the single source of truth. The Gradle task `syncWebAssets`
> copies it into the APK assets during the build, so nothing is duplicated
> in the repository.

## Engine details

- **Stockfish.js 11** by nmrugg, compiled to JavaScript with wasm2js
  (no separate `.wasm` file, so it runs anywhere including a WebView).
- Measured roughly 10k nodes/s on a mid-range phone, which is enough for
  practical analysis at depth 12-16 in a couple of seconds.
- The engine is GPL-licensed; see the license in the original package.

## Legal

The engine is Stockfish (GPL v3). Chess Assist's own code is proprietary and
was not redistributed here: only the GPL engine was extracted, and the rest of
this project is new code written for it.
