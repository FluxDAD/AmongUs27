#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SDK_DIR="${ANDROID_SDK_ROOT:-${REPO_ROOT}/.android-sdk}"
export PATH="${SDK_DIR}/platform-tools:${PATH}"

if [ "$#" -lt 1 ]; then
  echo "Verwendung: $0 <datei.apk | datei.xapk | datei.apks | ordner_mit_apks>" >&2
  exit 1
fi

TARGET="$1"

if [ ! -e "${TARGET}" ]; then
  echo "FEHLER: Pfad nicht gefunden: ${TARGET}" >&2
  exit 1
fi

if ! command -v adb >/dev/null 2>&1; then
  echo "FEHLER: 'adb' nicht im PATH gefunden." >&2
  exit 1
fi

if ! adb get-state >/dev/null 2>&1; then
  echo "FEHLER: Kein laufendes ADB-Gerät gefunden. Starte zuerst den Emulator!" >&2
  exit 1
fi

TMP_DIR=""
cleanup() {
  if [ -n "${TMP_DIR}" ] && [ -d "${TMP_DIR}" ]; then
    rm -rf "${TMP_DIR}"
  fi
}
trap cleanup EXIT

if [ -d "${TARGET}" ]; then
  mapfile -t APK_FILES < <(find "${TARGET}" -maxdepth 2 -type f -name '*.apk' | sort)
  if [ "${#APK_FILES[@]}" -eq 0 ]; then
    echo "FEHLER: Keine .apk-Dateien im Ordner '${TARGET}' gefunden." >&2
    exit 1
  elif [ "${#APK_FILES[@]}" -eq 1 ]; then
    echo "==> Installiere einzelne APK: ${APK_FILES[0]}"
    adb install -r "${APK_FILES[0]}"
  else
    echo "==> Installiere ${#APK_FILES[@]} Split-APKs via adb install-multiple..."
    adb install-multiple -r "${APK_FILES[@]}"
  fi
  echo "Installation erfolgreich!"
  exit 0
fi

EXT="${TARGET##*.}"
EXT_LOWER="$(echo "${EXT}" | tr '[:upper:]' '[:lower:]')"

case "${EXT_LOWER}" in
  apk)
    echo "==> Installiere APK: ${TARGET}"
    adb install -r "${TARGET}"
    ;;
  xapk|apks|zip)
    if ! command -v unzip >/dev/null 2>&1; then
      echo "FEHLER: 'unzip' wird zum Entpacken von .${EXT_LOWER} benötigt." >&2
      exit 1
    fi
    TMP_DIR="$(mktemp -d /tmp/amongus-apk-XXXXXX)"
    echo "==> Entpacke ${TARGET} nach ${TMP_DIR}..."
    unzip -q -o "${TARGET}" -d "${TMP_DIR}"

    mapfile -t APK_FILES < <(find "${TMP_DIR}" -type f -name '*.apk' | sort)
    if [ "${#APK_FILES[@]}" -eq 0 ]; then
      echo "FEHLER: Keine .apk-Dateien im Archiv '${TARGET}' gefunden." >&2
      exit 1
    elif [ "${#APK_FILES[@]}" -eq 1 ]; then
      echo "==> Installiere einzelne extrahierte APK: ${APK_FILES[0]}"
      adb install -r "${APK_FILES[0]}"
    else
      echo "==> Installiere ${#APK_FILES[@]} Split-APKs via adb install-multiple..."
      adb install-multiple -r "${APK_FILES[@]}"
    fi
    ;;
  *)
    echo "FEHLER: Nicht unterstütztes Dateiformat '.${EXT_LOWER}' (erlaubt: .apk, .xapk, .apks, Ordner)." >&2
    exit 1
    ;;
esac

echo "Installation erfolgreich abgeschlossen!"
