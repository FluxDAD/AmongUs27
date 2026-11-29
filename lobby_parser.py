"""Reine Logik für Lobby-Code-Validierung, OCR-Auswertung (DE/EN) und Cooldown."""

from __future__ import annotations

from dataclasses import dataclass
from enum import Enum
import re
import time
from typing import Optional


class LobbyStatus(str, Enum):
    OPEN = "OPEN"
    ALREADY_STARTED = "ALREADY_STARTED"
    FULL = "FULL"
    NOT_FOUND = "NOT_FOUND"
    RATE_LIMITED = "RATE_LIMITED"
    MENU = "MENU"
    UNKNOWN = "UNKNOWN"


@dataclass(frozen=True)
class LobbyCheckResult:
    status: LobbyStatus
    discord_label: str
    detail: str
    player_count: Optional[str] = None


_CODE_REGEX = re.compile(r"^[A-Z]{6}$")
_PLAYER_COUNT_REGEX = re.compile(r"\b([1-9]|1[0-5])\s*/\s*(4|5|6|7|8|9|10|15)\b")

_RATE_LIMIT_PATTERNS = (
    "too many",
    "zu viele",
    "rate limit",
    "wait before",
    "bitte warte",
)

_ALREADY_STARTED_PATTERNS = (
    "already started",
    "has already started",
    "game you tried to join already started",
    "bereits begonnen",
    "bereits gestartet",
    "spiel hat bereits",
    "schon begonnen",
    "schon gestartet",
    "laufenden spiel",
)

_FULL_PATTERNS = (
    "is full",
    "lobby is full",
    "game is full",
    "ist voll",
    "lobby ist voll",
    "spiel ist voll",
    "maximal",
)

_NOT_FOUND_PATTERNS = (
    "could not find",
    "couldn't find",
    "not found",
    "no game",
    "nicht gefunden",
    "konnte nicht gefunden",
    "keine lobby",
    "kein spiel",
    "existiert nicht",
    "wurde geschlossen",
    "invalid code",
    "ungültiger code",
    "ungultiger code",
    "disconnected from the server",
)

_OPEN_LOBBY_KEYWORDS = (
    "private",
    "public",
    "privat",
    "öffentlich",
    "offentlich",
    "oeffentlich",
    "customize",
    "anpassen",
    "impostor",
    "verräter",
    "verrater",
    "confirm ejects",
    "auswürfe bestätigen",
    "discussion time",
    "diskussionszeit",
    "voting time",
    "abstimmungszeit",
)

_MENU_KEYWORDS = (
    "enter code",
    "code eingeben",
    "find game",
    "spiel finden",
    "create game",
    "spiel erstellen",
    "host",
)


def validate_lobby_code(raw_code: str) -> Optional[str]:
    """Normalisiert und prüft, ob ein Lobby-Code aus exakt 6 Buchstaben (A-Z) besteht."""
    if not isinstance(raw_code, str):
        return None
    cleaned = raw_code.strip().upper()
    if _CODE_REGEX.fullmatch(cleaned):
        return cleaned
    return None


def extract_player_count(text: str) -> Optional[str]:
    """Extrahiert eine sichtbare Spielerzahl wie '7/15' aus dem OCR-Text."""
    if not text:
        return None
    match = _PLAYER_COUNT_REGEX.search(text)
    if not match:
        return None
    current = int(match.group(1))
    maximum = int(match.group(2))
    if current > maximum:
        return None
    return f"{current}/{maximum}"


def classify_ocr_text(raw_text: str) -> LobbyCheckResult:
    """Klassifiziert OCR-Text (Englisch & Deutsch) in einen eindeutigen Lobby-Status."""
    normalized = re.sub(r"\s+", " ", (raw_text or "").strip()).lower()
    if not normalized:
        return LobbyCheckResult(
            status=LobbyStatus.UNKNOWN,
            discord_label="⚪ Unklar (Timeout)",
            detail="Kein Text per OCR erkannt.",
        )

    if any(pattern in normalized for pattern in _RATE_LIMIT_PATTERNS):
        return LobbyCheckResult(
            status=LobbyStatus.RATE_LIMITED,
            discord_label="⚠️ Rate-Limit (Zu viele Anfragen)",
            detail="Innersloth meldet 'Too many lobby requests'. Cooldown erhöhen oder kurz warten.",
        )

    if any(pattern in normalized for pattern in _ALREADY_STARTED_PATTERNS):
        return LobbyCheckResult(
            status=LobbyStatus.ALREADY_STARTED,
            discord_label="🔴 Spiel läuft bereits (Zu)",
            detail="Das Match in dieser Lobby hat bereits begonnen.",
        )

    if any(pattern in normalized for pattern in _FULL_PATTERNS):
        return LobbyCheckResult(
            status=LobbyStatus.FULL,
            discord_label="🟡 Lobby ist voll",
            detail="Die Lobby hat das Spielerlimit erreicht.",
        )

    if any(pattern in normalized for pattern in _NOT_FOUND_PATTERNS):
        return LobbyCheckResult(
            status=LobbyStatus.NOT_FOUND,
            discord_label="⚫ Lobby nicht gefunden / geschlossen",
            detail="Unter diesem Code existiert keine aktive Lobby.",
        )

    player_count = extract_player_count(normalized)
    has_lobby_keyword = any(kw in normalized for kw in _OPEN_LOBBY_KEYWORDS)
    # Typische Warteraum-Erkennung: PRIVATE/PUBLIC/Customize/Anpassen oder Spielerzahl x/15
    if player_count is not None or has_lobby_keyword:
        # Schutz vor Verwechslung mit dem Hauptmenü ("Enter Code" / "Public" Button-Text)
        is_menu_only = any(kw in normalized for kw in _MENU_KEYWORDS) and player_count is None and (
            "customize" not in normalized and "anpassen" not in normalized
        )
        if not is_menu_only:
            count_suffix = f" ({player_count} Spieler)" if player_count else ""
            return LobbyCheckResult(
                status=LobbyStatus.OPEN,
                discord_label=f"🟢 Lobby offen{count_suffix}",
                detail="Warteraum erkannt und sofort wieder verlassen.",
                player_count=player_count,
            )

    if any(kw in normalized for kw in _MENU_KEYWORDS):
        return LobbyCheckResult(
            status=LobbyStatus.MENU,
            discord_label="⏳ Noch im Eingabe-Menü",
            detail="Noch keine Lobby-Antwort sichtbar.",
        )

    return LobbyCheckResult(
        status=LobbyStatus.UNKNOWN,
        discord_label="⚪ Unklar (Timeout)",
        detail="Erkannter Text konnte keinem bekannten Status zugeordnet werden.",
    )


class CooldownTracker:
    """Verwaltet den globalen Check-Cooldown gegen Innersloth-Rate-Limits."""

    def __init__(self, cooldown_sec: float = 20.0) -> None:
        self.cooldown_sec = max(0.0, float(cooldown_sec))
        self._last_check_ts: Optional[float] = None

    def remaining(self, now: Optional[float] = None) -> float:
        if self._last_check_ts is None or self.cooldown_sec <= 0:
            return 0.0
        current = time.monotonic() if now is None else now
        elapsed = current - self._last_check_ts
        return max(0.0, self.cooldown_sec - elapsed)

    def mark_used(self, now: Optional[float] = None) -> None:
        self._last_check_ts = time.monotonic() if now is None else now
