#!/bin/zsh
# Double-click to launch the local Token Yearbook 2026 server and open the film.
cd "$(dirname "$0")" || exit 1
PORT="${1:-4188}"
# Pick the first free port from PORT upward, so another local app on 4188 can never be mistaken for this film.
while nc -z 127.0.0.1 "$PORT" >/dev/null 2>&1; do
  PORT=$((PORT + 1))
done
if command -v node >/dev/null 2>&1; then
  NODE_BIN="$(command -v node)"
elif [ -x "/opt/homebrew/bin/node" ]; then
  NODE_BIN="/opt/homebrew/bin/node"
else
  echo "Node.js was not found. Install Node.js 18+ or run: python3 -m http.server ${PORT}"
  read -r "?Press Enter to close..."
  exit 1
fi
"$NODE_BIN" tools/serve.mjs "$PORT" &
SERVER_PID=$!
sleep 0.6
if command -v open >/dev/null 2>&1; then
  open "http://localhost:${PORT}/"
fi
wait "$SERVER_PID"
