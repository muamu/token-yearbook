#!/bin/bash
cd "$(dirname "$0")" || exit 1

# Finder may start Terminal without the user's full shell PATH.
NODE_BIN=$(PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin" command -v node)
if [ -z "$NODE_BIN" ]; then
  echo "Node.js not found. Install Node.js or add it to your PATH." >&2
  exit 1
fi

PORT=4188 "$NODE_BIN" tools/serve.mjs &
SERVER_PID=$!
sleep 1
open "http://127.0.0.1:4188/"
wait "$SERVER_PID"
