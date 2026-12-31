#!/bin/sh
# Builds here, then sends the result to the server, so the server never needs memory for a build.
#   scripts/deploy.sh user@server /home/user/apps/fitness
set -eu
[ $# -eq 2 ] || { echo "Usage: $0 <ssh host> <folder on the server>" >&2; exit 1; }
host=$1; dir=$2
cd "$(dirname "$0")/.."
npm run check
npm test
npm run build
ssh "$host" "mkdir -p '$dir'"
rsync -az --delete build migrations scripts "$host:$dir/"
rsync -az package.json package-lock.json .npmrc deploy/ecosystem.config.cjs "$host:$dir/"
# Installs only what runs in production. The native packages come ready built.
ssh "$host" "cd '$dir' && npm ci --omit=dev --ignore-scripts=false && pm2 startOrReload ecosystem.config.cjs --update-env && pm2 save"
