# Upload the engine (one manual step)

The engine file `web/stockfish-engine.js` is ~4.9 MB of minified JavaScript.
It is too large to send through an agent tool call, so it has to be uploaded
once by hand.

## Option A - GitHub web UI (easiest)

1. Open https://github.com/ezargg64-lgtm/chess-local-oracle
2. Go into the `web` folder.
3. Add file > Upload files.
4. Pick `web/stockfish-engine.js` from this folder on the phone.
5. Commit directly to `main`.

## Option B - git on a computer

```sh
git clone https://github.com/ezargg64-lgtm/chess-local-oracle.git
cp /path/to/stockfish-engine.js chess-local-oracle/web/
cd chess-local-oracle
git add web/stockfish-engine.js
git commit -m "Add embedded Stockfish.js engine"
git push origin main
```

## After uploading

The push triggers the Build APK workflow. When it finishes, download the
`app-debug-apk` artifact from the Actions run.

Until the engine file exists in `web/`, the APK still builds, but the
app shows "engine error" because `engine-worker.js` cannot load it.
