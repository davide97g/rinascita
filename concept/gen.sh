#!/usr/bin/env bash
# Concept art con Codex image_gen. Uso: ./gen.sh <nome> "<prompt>"
set -uo pipefail
cd "$(dirname "$0")"
NAME="$1"; P="$2"
STYLE="Style reference: the attached image, for its RENDERING ONLY (grainy oil-pastel / crayon texture with visible speckled stipple grain, soft chunky shapes, warm cozy lamp light against deep dark blues, saturated but gentle colours, dreamy and tender mood). Do NOT copy anything else from it: no duck, no office, no existing character. It must read as a simple, clean low-poly 3D game scene (rounded simple shapes, readable silhouettes) painted over with that pastel grain. Fully original, no logos, no text in the image. 16:9 landscape, 1920x1080."
codex exec -s workspace-write --skip-git-repo-check \
  "Use your image generation tool to create ONE image and save it as $NAME.png in the current directory. $P $STYLE Do not write code, only generate and save the image." -i ref/stile.jpg < /dev/null > "log-$NAME.txt" 2>&1
echo "done $NAME"
