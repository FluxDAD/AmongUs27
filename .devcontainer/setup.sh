#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SDK_DIR="${REPO_ROOT}/.android-sdk"
AVD_DIR="${REPO_ROOT}/.android-avd"
CMDLINE_DIR="${SDK_DIR}/cmdline-tools"

echo "==> [1/6] Systempakete installieren (Xvfb, x11vnc, noVNC, tmux, Tesseract OCR)..."
sudo apt-get update -y
sudo apt-get install -y --no-install-recommends \
  xvfb \
  x11vnc \
  novnc \
  websockify \
  tmux \
  tesseract-ocr \
  tesseract-ocr-eng \
  tesseract-ocr-deu \
  unzip \
  curl \
  wget \
  ca-certificates \
  cpu-checker \
  libgl1 \
  libpulse0 \
  libnss3 \
  libxcomposite1 \
  libxcursor1 \
  libxi6 \
  libxtst6 \
  python3-venv \
  python3-pip

# Ubuntu 24.04 nutzt libasound2t64, Ubuntu 22.04 nutzt libasound2
if apt-cache show libasound2t64 >/dev/null 2>&1; then
  sudo apt-get install -y --no-install-recommends libasound2t64
elif apt-cache show libasound2 >/dev/null 2>&1; then
  sudo apt-get install -y --no-install-recommends libasound2
fi

echo "==> [2/6] KVM-Status und Berechtigungen prüfen..."
if [ -e /dev/kvm ]; then
  sudo usermod -aG kvm "${USER}" || true
  if [ ! -r /dev/kvm ] || [ ! -w /dev/kvm ]; then
    sudo chmod 666 /dev/kvm || true
  fi
  if command -v kvm-ok >/dev/null 2>&1; then
    kvm-ok || echo "HINWEIS: kvm-ok meldete eine Warnung. Prüfe ggf. den Codespace-Maschinentyp."
  fi
else
  echo "========================================================================"
  echo "WARNUNG: /dev/kvm ist in dieser Codespace-VM NICHT verfügbar!"
  echo "Ohne KVM ist der x86_64 Android Emulator extrem langsam oder startet nicht."
  echo "Empfohlene Lösung:"
  echo "  1. Erstelle den Codespace mit mindestens 4 Cores / 16 GB RAM."
  echo "  2. Falls KVM vom Host blockiert bleibt, kannst du im Fallback-Notfall"
  echo "     in scripts/start_emulator.sh '-no-accel' ergänzen (nur für Tests)."
  echo "========================================================================"
fi

echo "==> [3/6] Android SDK Commandline-Tools installieren..."
mkdir -p "${CMDLINE_DIR}" "${AVD_DIR}"

if [ ! -x "${CMDLINE_DIR}/latest/bin/sdkmanager" ]; then
  TMP_ZIP="$(mktemp /tmp/cmdline-tools-XXXXXX.zip)"
  CMDLINE_URL="https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip"
  echo "Lade Android Commandline-Tools herunter..."
  curl -fSL "${CMDLINE_URL}" -o "${TMP_ZIP}"
  TMP_UNPACK="$(mktemp -d /tmp/cmdline-unpack-XXXXXX)"
  unzip -q "${TMP_ZIP}" -d "${TMP_UNPACK}"
  rm -rf "${CMDLINE_DIR}/latest"
  mv "${TMP_UNPACK}/cmdline-tools" "${CMDLINE_DIR}/latest"
  rm -rf "${TMP_ZIP}" "${TMP_UNPACK}"
else
  echo "Android Commandline-Tools sind bereits installiert."
fi

export ANDROID_SDK_ROOT="${SDK_DIR}"
export ANDROID_HOME="${SDK_DIR}"
export ANDROID_AVD_HOME="${AVD_DIR}"
export PATH="${CMDLINE_DIR}/latest/bin:${SDK_DIR}/platform-tools:${SDK_DIR}/emulator:${PATH}"

echo "==> [4/6] Android Platform-Tools, Emulator & x86_64 Play-Store Image installieren..."
yes | sdkmanager --licenses >/dev/null || true
sdkmanager --install \
  "platform-tools" \
  "emulator" \
  "platforms;android-34" \
  "system-images;android-34;google_apis_playstore;x86_64"

echo "==> [5/6] Python Virtual Environment & Abhängigkeiten einrichten..."
if [ ! -d "${REPO_ROOT}/.venv" ]; then
  python3 -m venv "${REPO_ROOT}/.venv"
fi
"${REPO_ROOT}/.venv/bin/pip" install --upgrade pip
"${REPO_ROOT}/.venv/bin/pip" install -r "${REPO_ROOT}/requirements.txt"

echo "==> [6/6] Umgebungsvariablen in ~/.bashrc eintragen & Skripte ausführbar machen..."
chmod +x "${REPO_ROOT}/scripts/"*.sh

if ! grep -q "ANDROID_AVD_HOME=" "${HOME}/.bashrc" 2>/dev/null; then
  cat >> "${HOME}/.bashrc" <<EOF

# Among Us Lobby Checker (Android SDK & AVD)
export ANDROID_SDK_ROOT="${SDK_DIR}"
export ANDROID_HOME="${SDK_DIR}"
export ANDROID_AVD_HOME="${AVD_DIR}"
export DISPLAY=":99"
export PATH="${CMDLINE_DIR}/latest/bin:${SDK_DIR}/platform-tools:${SDK_DIR}/emulator:\${PATH}"
EOF
fi

echo "Setup abgeschlossen! Starte Emulator & Bot mit: ./scripts/start_all.sh"
