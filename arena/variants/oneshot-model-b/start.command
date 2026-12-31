#!/bin/zsh
cd "$(dirname "$0")"
exec node tools/serve.mjs
