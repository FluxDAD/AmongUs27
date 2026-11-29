#!/usr/bin/env python3
"""Discord-Bot zum Prüfen von Among-Us-Lobbys via Headless Android Emulator + ADB + OCR."""

from __future__ import annotations

import asyncio
from datetime import datetime
import io
import json
import logging
import os
from pathlib import Path
import sys
import time
from typing import Any, Dict, Optional, Tuple

import discord
from discord import app_commands
from dotenv import load_dotenv
from PIL import Image
import pytesseract

from lobby_parser import (
    CooldownTracker,
    LobbyCheckResult,
    LobbyStatus,
    classify_ocr_text,
    validate_lobby_code,
)

BASE_DIR = Path(__file__).resolve().parent
CONFIG_PATH = BASE_DIR / "config.json"

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
logger = logging.getLogger("amongus-checker")


def load_config() -> Dict[str, Any]:
    if not CONFIG_PATH.exists():
        raise FileNotFoundError(f"Konfigurationsdatei nicht gefunden: {CONFIG_PATH}")
    return json.loads(CONFIG_PATH.read_text(encoding="utf-8"))


CONFIG = load_config()
PACKAGE_NAME: str = CONFIG.get("package_name", "com.innersloth.spacemafia")
ADB_SERIAL: Optional[str] = os.getenv("ADB_SERIAL") or CONFIG.get("adb_serial")
COOLDOWN_SEC: float = float(os.getenv("COOLDOWN_SEC") or CONFIG.get("cooldown_sec", 20))
OCR_LANGUAGES: str = CONFIG.get("ocr_languages", "eng+deu")
DEBUG_DIR: Path = BASE_DIR / CONFIG.get("debug_screenshots_dir", "debug_screenshots")
TIMEOUTS: Dict[str, float] = CONFIG.get("timeouts", {})
COORDS: Dict[str, Dict[str, Any]] = CONFIG.get("coordinates", {})


async def run_adb(*args: str, binary: bool = False, timeout: float = 15.0) -> Tuple[int, bytes, str]:
    """Führt einen ADB-Befehl asynchron aus."""
    cmd = ["adb"]
    if ADB_SERIAL:
        cmd.extend(["-s", ADB_SERIAL])
    cmd.extend(args)

    proc = await asyncio.create_subprocess_exec(
        *cmd,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    try:
        stdout, stderr = await asyncio.wait_for(proc.communicate(), timeout=timeout)
    except asyncio.TimeoutError:
        proc.kill()
        await proc.communicate()
        return 124, b"", f"ADB Timeout nach {timeout}s: {' '.join(cmd)}"

    err_text = stderr.decode("utf-8", errors="replace").strip()
    if binary:
        return proc.returncode or 0, stdout, err_text
    return proc.returncode or 0, stdout, err_text


async def adb_shell(*args: str, timeout: float = 15.0) -> Tuple[int, str, str]:
    rc, out, err = await run_adb("shell", *args, binary=False, timeout=timeout)
    return rc, out.decode("utf-8", errors="replace").strip(), err


async def adb_tap(coord_key: str) -> None:
    point = COORDS.get(coord_key)
    if not point:
        raise KeyError(f"Koordinate '{coord_key}' fehlt in config.json")
    x = int(point["x"])
    y = int(point["y"])
    await adb_shell("input", "tap", str(x), str(y))


async def capture_screenshot() -> Image.Image:
    rc, raw_png, err = await run_adb("exec-out", "screencap", "-p", binary=True, timeout=10.0)
    if rc != 0 or not raw_png:
        raise RuntimeError(f"Screenshot via ADB fehlgeschlagen: {err or f'Exit {rc}'}")
    return Image.open(io.BytesIO(raw_png))


def run_ocr(image: Image.Image) -> str:
    """Führt Tesseract OCR (Englisch + Deutsch) auf dem Screenshot aus."""
    gray = image.convert("L")
    return pytesseract.image_to_string(gray, lang=OCR_LANGUAGES)


def save_debug_screenshot(image: Image.Image, code: str, reason: str) -> Path:
    DEBUG_DIR.mkdir(parents=True, exist_ok=True)
    ts = datetime.now().strftime("%Y%m%d_%H%M%S")
    filename = f"debug_{code}_{reason}_{ts}.png"
    target = DEBUG_DIR / filename
    image.save(target)
    return target


async def get_emulator_health() -> Dict[str, Any]:
    """Prüft ADB-Verbindung, Boot-Status und Among-Us-Status."""
    rc, out, err = await run_adb("get-state", timeout=5.0)
    adb_connected = rc == 0 and out.decode("utf-8", errors="replace").strip() == "device"
    if not adb_connected:
        return {
            "adb_connected": False,
            "boot_completed": False,
            "app_installed": False,
            "app_running": False,
            "app_foreground": False,
            "detail": err or out.decode("utf-8", errors="replace").strip() or "Kein Gerät",
        }

    _, boot_out, _ = await adb_shell("getprop", "sys.boot_completed")
    boot_completed = boot_out.strip() == "1"

    _, pkg_out, _ = await adb_shell("pm", "path", PACKAGE_NAME)
    app_installed = PACKAGE_NAME in pkg_out

    _, pid_out, _ = await adb_shell("pidof", PACKAGE_NAME)
    app_running = bool(pid_out.strip())

    _, focus_out, _ = await adb_shell("dumpsys", "window")
    app_foreground = PACKAGE_NAME in focus_out and (
        "mCurrentFocus" in focus_out or "mFocusedApp" in focus_out
    )

    return {
        "adb_connected": True,
        "boot_completed": boot_completed,
        "app_installed": app_installed,
        "app_running": app_running,
        "app_foreground": app_foreground,
        "detail": "OK",
    }


async def ensure_among_us_foreground() -> None:
    """Stellt sicher, dass Among Us läuft und im Vordergrund sichtbar ist."""
    health = await get_emulator_health()
    if not health["adb_connected"] or not health["boot_completed"]:
        raise RuntimeError("Emulator ist nicht bereit oder ADB nicht verbunden.")
    if not health["app_installed"]:
        raise RuntimeError(
            f"Among Us ({PACKAGE_NAME}) ist im Emulator nicht installiert."
        )

    # Bildschirm entsperren / wachhalten
    await adb_shell("wm", "dismiss-keyguard")

    # Prüfen ob Vordergrundfenster bereits zu Among Us gehört
    _, focus_line, _ = await adb_shell("dumpsys", "activity", "activities")
    in_fg = False
    for line in focus_line.splitlines():
        if ("mResumedActivity" in line or "topResumedActivity" in line) and PACKAGE_NAME in line:
            in_fg = True
            break

    if not in_fg:
        logger.info("Bringe %s in den Vordergrund...", PACKAGE_NAME)
        await adb_shell(
            "monkey", "-p", PACKAGE_NAME, "-c", "android.intent.category.LAUNCHER", "1"
        )
        await asyncio.sleep(float(TIMEOUTS.get("app_launch_wait_sec", 5.0)))


async def leave_open_lobby() -> None:
    """Verlässt eine erkannte offene Lobby unverzüglich."""
    tap_delay = float(TIMEOUTS.get("tap_delay_sec", 0.45))
    try:
        await adb_tap("leave_lobby_btn")
        await asyncio.sleep(tap_delay)
        await adb_tap("leave_confirm_btn")
        await asyncio.sleep(tap_delay)
    except Exception:
        pass
    # Zusätzlicher Back-Fallback falls das Zahnrad-Menü noch offen ist
    await adb_shell("input", "keyevent", "KEYCODE_BACK")
    await asyncio.sleep(0.3)


async def dismiss_error_dialog() -> None:
    """Klickt Fehlermeldungs-Dialoge weg."""
    tap_delay = float(TIMEOUTS.get("tap_delay_sec", 0.45))
    await adb_tap("error_ok_btn")
    await asyncio.sleep(tap_delay)


async def clear_and_enter_code(code: str) -> None:
    """Tippt das Code-Eingabefeld an, löscht alten Text und gibt den 6-stelligen Code ein."""
    tap_delay = float(TIMEOUTS.get("tap_delay_sec", 0.45))
    await adb_tap("enter_code_box")
    await asyncio.sleep(tap_delay)

    # Vorhandenen Text im Feld sicher löschen
    await adb_shell("input", "keyevent", "KEYCODE_MOVE_END")
    for _ in range(8):
        await adb_shell("input", "keyevent", "KEYCODE_DEL")
    await asyncio.sleep(0.2)

    await adb_shell("input", "text", code)
    await asyncio.sleep(tap_delay)
    await adb_tap("join_btn")


async def perform_lobby_check(code: str) -> Tuple[LobbyCheckResult, Optional[Path]]:
    """Führt den kompletten ADB + OCR Lobby-Check durch."""
    await ensure_among_us_foreground()

    # Vorab prüfen, ob wir im Hauptmenü sind oder schon auf dem Online-/Code-Screen
    try:
        pre_img = await asyncio.wait_for(
            asyncio.to_thread(lambda: None), timeout=0.1
        )
    except Exception:
        pre_img = None
    _ = pre_img

    pre_screen = await capture_screenshot()
    pre_text = await asyncio.to_thread(run_ocr, pre_screen)
    pre_lower = pre_text.lower()

    if "enter code" not in pre_lower and "code eingeben" not in pre_lower:
        # Falls wir im Hauptmenü sind, Online-Button antippen
        if "online" in pre_lower or "play" in pre_lower or "spielen" in pre_lower:
            await adb_tap("online_btn")
            await asyncio.sleep(float(TIMEOUTS.get("tap_delay_sec", 0.45)) + 0.6)

    await clear_and_enter_code(code)

    max_wait = float(TIMEOUTS.get("check_timeout_sec", 10.0))
    poll_interval = float(TIMEOUTS.get("poll_interval_sec", 1.0))
    deadline = time.monotonic() + max_wait

    last_image: Optional[Image.Image] = None
    last_ocr_text: str = ""

    while time.monotonic() < deadline:
        await asyncio.sleep(poll_interval)
        img = await capture_screenshot()
        last_image = img
        ocr_text = await asyncio.to_thread(run_ocr, img)
        last_ocr_text = ocr_text
        result = classify_ocr_text(ocr_text)

        if result.status == LobbyStatus.OPEN:
            logger.info("[%s] Lobby offen erkannt -> verlasse sofort.", code)
            await leave_open_lobby()
            return result, None

        if result.status in (
            LobbyStatus.ALREADY_STARTED,
            LobbyStatus.FULL,
            LobbyStatus.NOT_FOUND,
            LobbyStatus.RATE_LIMITED,
        ):
            logger.info("[%s] Ergebnis: %s", code, result.status.value)
            await dismiss_error_dialog()
            return result, None

    # Timeout erreicht -> Debug-Screenshot speichern
    debug_path: Optional[Path] = None
    if last_image is not None:
        debug_path = save_debug_screenshot(last_image, code, "timeout")
        logger.warning(
            "[%s] Unklarer Timeout. Debug-Screenshot: %s | OCR: %r",
            code,
            debug_path,
            last_ocr_text[:200],
        )

    return (
        LobbyCheckResult(
            status=LobbyStatus.UNKNOWN,
            discord_label="⚪ Unklar (Timeout)",
            detail="Innerhalb des Timeouts wurde kein eindeutiger Status erkannt.",
        ),
        debug_path,
    )


class AmongUsBot(discord.Client):
    def __init__(self) -> None:
        intents = discord.Intents.default()
        super().__init__(intents=intents)
        self.tree = app_commands.CommandTree(self)
        self.check_lock = asyncio.Lock()
        self.cooldown = CooldownTracker(cooldown_sec=COOLDOWN_SEC)

    async def setup_hook(self) -> None:
        await self.tree.sync()
        logger.info("Slash-Commands (/check, /status) synchronisiert.")


bot = AmongUsBot()


@bot.event
async def on_ready() -> None:
    logger.info("Bot eingeloggt als %s (ID: %s)", bot.user, bot.user.id if bot.user else "?")


@bot.tree.command(name="status", description="Prüft ADB, Android Emulator und Among Us.")
async def status_command(interaction: discord.Interaction) -> None:
    await interaction.response.defer(ephemeral=True, thinking=True)
    health = await get_emulator_health()
    remaining = bot.cooldown.remaining()

    lines = [
        f"**ADB verbunden:** {'✅ Ja' if health['adb_connected'] else '❌ Nein'}",
        f"**Emulator gebootet:** {'✅ Ja' if health['boot_completed'] else '❌ Nein'}",
        f"**Among Us installiert:** {'✅ Ja' if health['app_installed'] else '❌ Nein'}",
        f"**Among Us läuft:** {'✅ Ja' if health['app_running'] else '⚠️ Nein'}",
        f"**Im Vordergrund:** {'✅ Ja' if health['app_foreground'] else '⚠️ Nein'}",
        f"**Check aktiv (Lock):** {'🔒 Ja' if bot.check_lock.locked() else '🔓 Frei'}",
        f"**Cooldown verbleibend:** {remaining:.1f}s (Standard: {COOLDOWN_SEC:.0f}s)",
    ]
    if not health["adb_connected"]:
        lines.append(f"\n*Hinweis:* {health['detail']}")

    await interaction.followup.send("\n".join(lines), ephemeral=True)


@bot.tree.command(
    name="check",
    description="Prüft über den Emulator, ob eine Among-Us-Lobby offen, voll oder gestartet ist.",
)
@app_commands.describe(code="6-stelliger Among-Us-Lobbycode (nur Buchstaben A-Z)")
async def check_command(interaction: discord.Interaction, code: str) -> None:
    normalized_code = validate_lobby_code(code)
    if not normalized_code:
        await interaction.response.send_message(
            "❌ Ungültiger Lobby-Code. Bitte exakt **6 Buchstaben (A–Z)** angeben, z. B. `/check ABCDEF`.",
            ephemeral=True,
        )
        return

    if bot.check_lock.locked():
        await interaction.response.send_message(
            "⏳ Es läuft gerade bereits eine Lobby-Prüfung im Emulator. "
            "Deine Anfrage wird in die Warteschlange eingereiht...",
            ephemeral=False,
        )
    else:
        await interaction.response.defer(thinking=True)

    async with bot.check_lock:
        remaining = bot.cooldown.remaining()
        if remaining > 0:
            msg = (
                f"⏳ **Cooldown aktiv:** Bitte noch **{remaining:.1f}s** warten, "
                "um Innersloths *Too many lobby requests*-Sperre zu vermeiden."
            )
            if interaction.response.is_done():
                await interaction.followup.send(msg)
            else:
                await interaction.response.send_message(msg)
            return

        bot.cooldown.mark_used()
        try:
            result, debug_path = await perform_lobby_check(normalized_code)
            response_text = (
                f"**Lobby `{normalized_code}`:** {result.discord_label}\n"
                f"_{result.detail}_"
            )
            if debug_path is not None:
                response_text += f"\n(Debug-Screenshot lokal gespeichert: `{debug_path.name}`)"
        except Exception as exc:
            logger.exception("Fehler beim Prüfen von %s", normalized_code)
            response_text = f"❌ **Fehler bei Lobby `{normalized_code}`:** {exc}"

        if interaction.response.is_done():
            await interaction.followup.send(response_text)
        else:
            await interaction.response.send_message(response_text)


def main() -> int:
    load_dotenv(BASE_DIR / ".env")
    token = os.getenv("DISCORD_TOKEN", "").strip()
    if not token or token == "DEIN_DISCORD_BOT_TOKEN_HIER":
        logger.error(
            "DISCORD_TOKEN fehlt! Hinterlege DISCORD_TOKEN als GitHub Codespaces Secret oder in .env."
        )
        return 1

    bot.run(token, log_handler=None)
    return 0


if __name__ == "__main__":
    sys.exit(main())
