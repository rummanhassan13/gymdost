#!/usr/bin/env bash
# Makes gymdost-server.tar.gz: everything an ordinary Node 22 server needs. No npm install on the server.
set -euo pipefail
cd "$(dirname "$0")/.."
BUILD_STANDALONE=1 npx next build
cp -r .next/static .next/standalone/.next/static
if [ -d public ]; then cp -r public .next/standalone/public; fi
find .next/standalone -maxdepth 1 -name '.env*' -delete   # never ship local settings
tar -czf gymdost-server.tar.gz -C .next/standalone .
echo "gymdost-server.tar.gz is ready. On the server: unpack it, set the settings from .env.example, then run: node server.js"
