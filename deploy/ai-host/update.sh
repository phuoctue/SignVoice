#!/usr/bin/env bash
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo 'Run as root.' >&2; exit 1; }
ref=${1:?Usage: update.sh REVIEWED_PUBLISHED_REF}
[[ $ref =~ ^[A-Za-z0-9][A-Za-z0-9_./-]{0,199}$ ]] || exit 1
cd /opt/signvoice-ai/source
git diff --quiet
git diff --cached --quiet
git fetch --depth 1 origin "$ref"
git checkout --detach FETCH_HEAD
AI_IMAGE_TAG=$(git rev-parse HEAD)
export AI_IMAGE_TAG
compose=(docker compose --env-file /etc/signvoice-ai/host.env -f deploy/ai-host/compose.yaml)
"${compose[@]}" config --quiet
"${compose[@]}" build --pull ai
"${compose[@]}" up -d --wait --wait-timeout 300 --force-recreate
sed -i '/^AI_IMAGE_TAG=/d' /etc/signvoice-ai/host.env
printf 'AI_IMAGE_TAG=%s\n' "$AI_IMAGE_TAG" >> /etc/signvoice-ai/host.env
# Keep previous images for rollback. Never prune automatically.
printf 'Running revision %s; previous images retained.\n' "$AI_IMAGE_TAG"
