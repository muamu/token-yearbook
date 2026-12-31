#!/bin/bash
cd "$(dirname "$0")"
PORT=4188 /opt/homebrew/bin/node tools/serve.mjs &
SERVER_PID=$!
sleep 1
open "http://127.0.0.1:4188/"
wait $SERVER_PID
