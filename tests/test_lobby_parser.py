"""Unit-Tests für die reine Lobby-Code- und OCR-Auswertungslogik."""

import unittest

from lobby_parser import (
    CooldownTracker,
    LobbyStatus,
    classify_ocr_text,
    extract_player_count,
    validate_lobby_code,
)


class TestLobbyCodeValidation(unittest.TestCase):
    def test_valid_codes(self) -> None:
        self.assertEqual(validate_lobby_code("abcdef"), "ABCDEF")
        self.assertEqual(validate_lobby_code("  XyZwQr \n"), "XYZWQR")

    def test_invalid_codes(self) -> None:
        self.assertIsNone(validate_lobby_code("ABCDE"))
        self.assertIsNone(validate_lobby_code("ABCDEFG"))
        self.assertIsNone(validate_lobby_code("ABC123"))
        self.assertIsNone(validate_lobby_code("AB-DEF"))
        self.assertIsNone(validate_lobby_code(""))


class TestPlayerCountExtraction(unittest.TestCase):
    def test_valid_counts(self) -> None:
        self.assertEqual(extract_player_count("Players 7/15"), "7/15")
        self.assertEqual(extract_player_count("12 / 15 Anpassen"), "12/15")
        self.assertEqual(extract_player_count("4/10"), "4/10")

    def test_invalid_counts(self) -> None:
        self.assertIsNone(extract_player_count("16/15"))
        self.assertIsNone(extract_player_count("no count here"))


class TestOcrClassification(unittest.TestCase):
    def test_open_lobby_english_and_german(self) -> None:
        res_en = classify_ocr_text("PRIVATE\nABCDEF\nCustomize\n8/15")
        self.assertEqual(res_en.status, LobbyStatus.OPEN)
        self.assertEqual(res_en.player_count, "8/15")
        self.assertIn("🟢", res_en.discord_label)

        res_de = classify_ocr_text("ÖFFENTLICH\nAnpassen\n3/15")
        self.assertEqual(res_de.status, LobbyStatus.OPEN)
        self.assertEqual(res_de.player_count, "3/15")

    def test_already_started(self) -> None:
        res_en = classify_ocr_text("The game you tried to join already started.")
        self.assertEqual(res_en.status, LobbyStatus.ALREADY_STARTED)
        self.assertIn("🔴", res_en.discord_label)

        res_de = classify_ocr_text("Das Spiel hat bereits begonnen.")
        self.assertEqual(res_de.status, LobbyStatus.ALREADY_STARTED)

    def test_full_lobby(self) -> None:
        res_en = classify_ocr_text("The game you tried to join is full.")
        self.assertEqual(res_en.status, LobbyStatus.FULL)
        self.assertIn("🟡", res_en.discord_label)

        res_de = classify_ocr_text("Die Lobby ist voll.")
        self.assertEqual(res_de.status, LobbyStatus.FULL)

    def test_not_found(self) -> None:
        res_en = classify_ocr_text("Could not find the game you are looking for.")
        self.assertEqual(res_en.status, LobbyStatus.NOT_FOUND)
        self.assertIn("⚫", res_en.discord_label)

        res_de = classify_ocr_text("Das gesuchte Spiel konnte nicht gefunden werden.")
        self.assertEqual(res_de.status, LobbyStatus.NOT_FOUND)

    def test_rate_limited(self) -> None:
        res = classify_ocr_text("Too many lobby requests! Please wait.")
        self.assertEqual(res.status, LobbyStatus.RATE_LIMITED)
        self.assertIn("⚠️", res.discord_label)

    def test_menu_not_confused_with_open_lobby(self) -> None:
        res = classify_ocr_text("ONLINE\nEnter Code\nPublic\nFind Game")
        self.assertEqual(res.status, LobbyStatus.MENU)

    def test_unknown_text(self) -> None:
        res = classify_ocr_text("Lorem ipsum blurry artifact")
        self.assertEqual(res.status, LobbyStatus.UNKNOWN)
        self.assertIn("⚪", res.discord_label)


class TestCooldownTracker(unittest.TestCase):
    def test_cooldown_lifecycle(self) -> None:
        tracker = CooldownTracker(cooldown_sec=20.0)
        self.assertEqual(tracker.remaining(now=100.0), 0.0)
        tracker.mark_used(now=100.0)
        self.assertAlmostEqual(tracker.remaining(now=105.0), 15.0)
        self.assertEqual(tracker.remaining(now=125.0), 0.0)


if __name__ == "__main__":
    unittest.main()
