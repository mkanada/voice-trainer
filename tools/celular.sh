#!/usr/bin/env bash
# Abre o app no Android ligado por USB (com a depuração USB ativada).
set -euo pipefail
cd "$(dirname "$0")/.."
PORT="${PORT:-5199}"
ADB="$(command -v adb || echo "$HOME/Android/Sdk/platform-tools/adb")"
if ! "$ADB" get-state >/dev/null 2>&1; then
  echo "Nenhum celular pronto. Ligue o cabo USB, ative a Depuração USB e aceite o aviso na tela do celular."
  "$ADB" devices
  exit 1
fi
"$ADB" reverse "tcp:$PORT" "tcp:$PORT"
"$ADB" shell am start -a android.intent.action.VIEW -d "http://localhost:$PORT" >/dev/null
echo "Aberto no celular. Deixe esta janela aberta enquanto testa (Ctrl+C encerra)."
if curl -fs "http://localhost:$PORT/manifest.webmanifest" >/dev/null 2>&1; then
  echo "O servidor já estava rodando."
else
  PORT="$PORT" exec node tools/server.mjs
fi
