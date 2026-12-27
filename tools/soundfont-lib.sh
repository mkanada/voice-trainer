#!/usr/bin/env bash
# Gera app/vendor/spessasynth.js (a biblioteca que lê a soundfont). Só é preciso para trocar de versão.
set -euo pipefail
version=4.3.22
out=$(cd "$(dirname "$0")/../app/vendor" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
echo '{"private":true}' > package.json # sem isto, o npm instala numa pasta acima
npm install --silent "spessasynth_core@$version" esbuild@0.25
echo "export { SoundBankLoader, SpessaSynthProcessor } from 'spessasynth_core';" > entry.js
npx esbuild entry.js --bundle --format=esm --minify --legal-comments=inline --outfile="$out/spessasynth.js"
cp node_modules/spessasynth_core/LICENSE "$out/spessasynth.LICENSE"
