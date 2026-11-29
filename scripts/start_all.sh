#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SDK_DIR="${ANDROID_SDK_ROOT:-${REPO_ROOT}/.android-sdk}"
AVD_HOME="${ANDROID_AVD_HOME:-${REPO_ROOT}/.android-avd}"
LOGS_DIR="${REPO_ROOT}/logs"

export ANDROID_SDK_ROOT="${SDK_DIR}"
export ANDROID_HOME="${SDK_DIR}"
export ANDROID_AVD_HOME="${AVD_HOME}"
export DISPLAY=":99"
export PATH="${SDK_DIR}/cmdline-tools/latest/bin:${SDK_DIR}/platform-tools:${SDK_DIR}/emulator:${PATH}"

mkdir -p "${LOGS_DIR}"

if ! command -v tmux >/dev/null 2>&1; then
  echo "FEHLER: 'tmux' ist nicht installiert. Bitte '.devcontainer/setup.sh' ausführen." >&2
  exit 1
fi

# Token-Hinweis prüfen (entweder Env-Var oder .env)
if [ -z "${DISCORD_TOKEN:-}" ] && [ ! -f "${REPO_ROOT}/.env" ]; then
  echo "WARNUNG: Weder DISCORD_TOKEN noch .env gefunden!"
  echo "Hinterlege DISCORD_TOKEN in GitHub Codespaces Secrets oder kopiere .env.example nach .env."
fi

# 1. tmux-Session 'emulator' starten (falls nicht bereits aktiv)
if tmux has-session -t emulator 2>/dev/null; then
  echo "==> tmux-Session 'emulator' läuft bereits."
else
  echo "==> Starte tmux-Session 'emulator'..."
  tmux new-session -d -s emulator -c "${REPO_ROOT}" \
    "bash '${REPO_ROOT}/scripts/start_emulator.sh' --foreground 2>&1 | tee -a '${LOGS_DIR}/emulator.log'"
fi

# 2. Warten bis Emulator über ADB bereit ist (max. 180s)
echo "==> Warte bis Emulator bereit ist..."
WAIT_SEC=0
MAX_WAIT=180
until [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ]; do
  if ! tmux has-session -t emulator 2>/dev/null; then
    echo "FEHLER: tmux-Session 'emulator' wurde unerwartet beendet. Prüfe logs/emulator.log!" >&2
    exit 1
  fi
  if [ "${WAIT_SEC}" -ge "${MAX_WAIT}" ]; then
    echo "FEHLER: Timeout beim Warten auf den Emulator (${MAX_WAIT}s)." >&2
    exit 1
  fi
  sleep 2
  WAIT_SEC=$((WAIT_SEC + 2))
done
echo "==> Emulator ist hochgefahren und über ADB erreichbar."

# 3. tmux-Session 'bot' starten (falls nicht bereits aktiv)
PYTHON_BIN="python3"
if [ -x "${REPO_ROOT}/.venv/bin/python" ]; then
  PYTHON_BIN="${REPO_ROOT}/.venv/bin/python"
fi

if tmux has-session -t bot 2>/dev/null; then
  echo "==> tmux-Session 'bot' läuft bereits."
else
  echo "==> Starte tmux-Session 'bot'..."
  tmux new-session -d -s bot -c "${REPO_ROOT}" \
    "${PYTHON_BIN} -u '${REPO_ROOT}/bot.py' 2>&1 | tee -a '${LOGS_DIR}/bot.log'"
fi

echo ""
echo "========================================================================"
echo "Alles läuft im Hintergrund (tmux) und überlebt Browser-/Terminal-Disconnects!"
echo ""
echo "Nützliche Befehle:"
echo "  Bot-Logs ansehen:       tmux attach -t bot        (Trennen: Ctrl+B, dann D)"
echo "  Emulator-Logs ansehen:  tmux attach -t emulator   (Trennen: Ctrl+B, dann D)"
echo "  Laufende Sessions:      tmux ls"
echo "  Log-Dateien:            tail -f logs/bot.log logs/emulator.log"
echo "  noVNC Oberfläche:       Port 6080 im VS-Code / Codespaces Ports-Tab öffnen"
echo "========================================================================"
