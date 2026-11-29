#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SDK_DIR="${ANDROID_SDK_ROOT:-${REPO_ROOT}/.android-sdk}"
AVD_HOME="${ANDROID_AVD_HOME:-${REPO_ROOT}/.android-avd}"
AVD_NAME="${AVD_NAME:-amongus_pixel}"
SYS_IMAGE="${ANDROID_SYS_IMAGE:-system-images;android-34;google_apis_playstore;x86_64}"
EMU_MEMORY="${EMU_MEMORY:-3584}"
# Ohne KVM (z.B. GitHub Codespaces, keine Nested Virtualization) ist der Boot
# per Software-Emulation (-no-accel) deutlich langsamer -> laengeres Timeout.
if [ -e /dev/kvm ]; then
  BOOT_TIMEOUT="${BOOT_TIMEOUT:-180}"
else
  BOOT_TIMEOUT="${BOOT_TIMEOUT:-3600}"
fi
FOREGROUND=false

for arg in "$@"; do
  case "${arg}" in
    --foreground)
      FOREGROUND=true
      ;;
    *)
      echo "Unbekannte Option: ${arg}" >&2
      echo "Verwendung: $0 [--foreground]" >&2
      exit 1
      ;;
  esac
done

export ANDROID_SDK_ROOT="${SDK_DIR}"
export ANDROID_HOME="${SDK_DIR}"
export ANDROID_AVD_HOME="${AVD_HOME}"
export DISPLAY=":99"
export PATH="${SDK_DIR}/cmdline-tools/latest/bin:${SDK_DIR}/platform-tools:${SDK_DIR}/emulator:${PATH}"

mkdir -p "${AVD_HOME}" "${REPO_ROOT}/logs"

if ! command -v emulator >/dev/null 2>&1 || ! command -v adb >/dev/null 2>&1; then
  echo "FEHLER: Android SDK / Emulator nicht gefunden unter ${SDK_DIR}." >&2
  echo "Führe zuerst 'bash .devcontainer/setup.sh' aus." >&2
  exit 1
fi

# 1. KVM prüfen (Rechte automatisch korrigieren falls möglich)
KVM_ARGS=()
if [ -e /dev/kvm ]; then
  if [ ! -r /dev/kvm ] || [ ! -w /dev/kvm ]; then
    echo "==> Korrigiere Berechtigungen für /dev/kvm..."
    sudo chmod 666 /dev/kvm || true
  fi
  if [ ! -r /dev/kvm ] || [ ! -w /dev/kvm ]; then
    echo "WARNUNG: Kein Lese-/Schreibzugriff auf /dev/kvm." >&2
  fi
else
  echo "========================================================================" >&2
  echo "WARNUNG: /dev/kvm existiert nicht! KVM ist in dieser VM nicht aktiv." >&2
  echo "GitHub Codespaces bieten keine Nested Virtualization (kein KVM)." >&2
  # Standard: automatischer Fallback auf Software-Emulation (EMULATOR_NO_ACCEL=1).
  # Mit EMULATOR_NO_ACCEL=0 kann der Abbruch bei fehlendem KVM erzwungen werden.
  if [ "${EMULATOR_NO_ACCEL:-1}" = "1" ]; then
    echo "Fallback aktiv: Starte ohne Hardware-Beschleunigung (-no-accel)." >&2
    echo "HINWEIS: Der Emulator ist dadurch deutlich langsamer (Software-Emulation)." >&2
    KVM_ARGS+=("-no-accel")
  else
    echo "Abbruch: EMULATOR_NO_ACCEL=0 gesetzt und kein KVM verfügbar." >&2
    exit 1
  fi
  echo "========================================================================" >&2
fi

# 2. AVD NUR anlegen, wenn es noch NICHT existiert (niemals --force nutzen!)
AVD_PATH="${AVD_HOME}/${AVD_NAME}.avd"
if [ ! -d "${AVD_PATH}" ]; then
  echo "==> Erstelle neues persistentes AVD '${AVD_NAME}' in ${AVD_HOME}..."
  echo "no" | avdmanager create avd \
    --name "${AVD_NAME}" \
    --package "${SYS_IMAGE}" \
    --device "pixel_5"

  CONFIG_INI="${AVD_PATH}/config.ini"
  if [ -f "${CONFIG_INI}" ]; then
    {
      echo "hw.lcd.width=1280"
      echo "hw.lcd.height=720"
      echo "hw.lcd.density=240"
      echo "hw.keyboard=yes"
      echo "hw.ramSize=${EMU_MEMORY}"
      echo "disk.dataPartition.size=8192M"
    } >> "${CONFIG_INI}"
  fi
else
  echo "==> Vorhandenes AVD '${AVD_NAME}' gefunden — Login-Daten bleiben erhalten."
fi

# 3. Virtuelles Display (Xvfb) + VNC + noVNC auf Port 6080 starten
if ! pgrep -f "Xvfb :99" >/dev/null 2>&1; then
  echo "==> Starte Xvfb :99 (1280x720x24)..."
  Xvfb :99 -screen 0 1280x720x24 -ac +extension GLX +render -noreset \
    >"${REPO_ROOT}/logs/xvfb.log" 2>&1 &
  sleep 1
fi

if ! pgrep -f "x11vnc.*:99" >/dev/null 2>&1; then
  echo "==> Starte x11vnc auf Port 5900..."
  x11vnc -display :99 -forever -shared -nopw -rfbport 5900 -bg \
    -o "${REPO_ROOT}/logs/x11vnc.log"
fi

if ! pgrep -f "websockify.*6080" >/dev/null 2>&1; then
  echo "==> Starte noVNC (websockify) auf Port 6080..."
  NOVNC_WEB="/usr/share/novnc"
  if [ ! -d "${NOVNC_WEB}" ]; then
    NOVNC_WEB="/usr/share/novnc/"
  fi
  websockify --web="${NOVNC_WEB}" 6080 localhost:5900 \
    >"${REPO_ROOT}/logs/novnc.log" 2>&1 &
fi

# 4. Android Emulator starten (falls noch nicht aktiv)
EMU_PID=""
if adb devices | grep -qE '^emulator-[0-9]+[[:space:]]+device'; then
  echo "==> Android Emulator läuft bereits."
else
  # Verwaiste Lockfiles nach unerwartetem Absturz aufräumen
  rm -f "${AVD_PATH}/"*.lock

  echo "==> Starte Android Emulator '${AVD_NAME}' (${EMU_MEMORY} MB RAM, SwiftShader)..."
  emulator \
    -avd "${AVD_NAME}" \
    -gpu swiftshader_indirect \
    -no-audio \
    -no-boot-anim \
    -memory "${EMU_MEMORY}" \
    -no-snapshot-load \
    "${KVM_ARGS[@]}" &
  EMU_PID=$!

  echo "==> Warte auf ADB-Verbindung..."
  adb start-server >/dev/null 2>&1 || true
  adb wait-for-device

  echo "==> Warte auf vollständigen Android-Boot (sys.boot_completed=1, max. ${BOOT_TIMEOUT}s)..."
  ELAPSED=0
  until [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ]; do
    if [ -n "${EMU_PID}" ] && ! kill -0 "${EMU_PID}" 2>/dev/null; then
      echo "FEHLER: Emulator-Prozess wurde vorzeitig beendet!" >&2
      exit 1
    fi
    if [ "${ELAPSED}" -ge "${BOOT_TIMEOUT}" ]; then
      echo "FEHLER: Timeout nach ${BOOT_TIMEOUT}s beim Warten auf sys.boot_completed." >&2
      exit 1
    fi
    sleep 2
    ELAPSED=$((ELAPSED + 2))
  done

  # Bildschirm wachhalten (kein Sperrbildschirm während Bot-Laufzeit)
  adb shell settings put system screen_off_timeout 2147483647 >/dev/null 2>&1 || true
  adb shell wm dismiss-keyguard >/dev/null 2>&1 || true

  echo "==> Android Emulator ist bereit! noVNC erreichbar auf Port 6080."
fi

if [ "${FOREGROUND}" = true ]; then
  if [ -n "${EMU_PID}" ]; then
    wait "${EMU_PID}"
  else
    echo "==> Emulator lief bereits extern; halte Session mit Log-Tail aktiv."
    tail -f /dev/null
  fi
fi
