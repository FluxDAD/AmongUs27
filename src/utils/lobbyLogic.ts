export type CoordKey =
  | 'play_btn'
  | 'online_btn'
  | 'enter_code_box'
  | 'join_btn'
  | 'leave_lobby_btn'
  | 'leave_confirm_btn'
  | 'error_ok_btn';

export interface CoordPoint {
  x: number;
  y: number;
  label: string;
}

export interface CheckerConfig {
  package_name: string;
  avd_name: string;
  adb_serial: string;
  screen_width: number;
  screen_height: number;
  cooldown_sec: number;
  ocr_languages: string;
  debug_screenshots_dir: string;
  timeouts: {
    check_timeout_sec: number;
    poll_interval_sec: number;
    tap_delay_sec: number;
    app_launch_wait_sec: number;
    boot_timeout_sec: number;
  };
  coordinates: Record<CoordKey, CoordPoint>;
}

export const DEFAULT_CONFIG: CheckerConfig = {
  package_name: 'com.innersloth.spacemafia',
  avd_name: 'amongus_pixel',
  adb_serial: 'emulator-5554',
  screen_width: 1280,
  screen_height: 720,
  cooldown_sec: 20,
  ocr_languages: 'eng+deu',
  debug_screenshots_dir: 'debug_screenshots',
  timeouts: {
    check_timeout_sec: 10.0,
    poll_interval_sec: 1.0,
    tap_delay_sec: 0.45,
    app_launch_wait_sec: 5.0,
    boot_timeout_sec: 180,
  },
  coordinates: {
    play_btn: { x: 640, y: 530, label: 'Play / Spielen (Hauptmenü)' },
    online_btn: { x: 850, y: 430, label: 'Online-Modus' },
    enter_code_box: { x: 640, y: 480, label: 'Code-Eingabefeld (Private Lobby)' },
    join_btn: { x: 790, y: 480, label: 'Pfeil / Beitreten-Button' },
    leave_lobby_btn: { x: 70, y: 65, label: 'Zahnrad / Lobby verlassen' },
    leave_confirm_btn: { x: 540, y: 430, label: 'Verlassen bestätigen' },
    error_ok_btn: { x: 640, y: 440, label: 'Fehlermeldung OK / Schließen' },
  },
};

export type LobbyStatus =
  | 'OPEN'
  | 'ALREADY_STARTED'
  | 'FULL'
  | 'NOT_FOUND'
  | 'RATE_LIMITED'
  | 'MENU'
  | 'UNKNOWN';

export interface OcrClassification {
  status: LobbyStatus;
  discordLabel: string;
  detail: string;
  botAction: string;
  playerCount: string | null;
}

const CODE_REGEX = /^[A-Z]{6}$/;
const PLAYER_COUNT_REGEX = /\b([1-9]|1[0-5])\s*\/\s*(4|5|6|7|8|9|10|15)\b/;

const RATE_LIMIT_PATTERNS = ['too many', 'zu viele', 'rate limit', 'wait before', 'bitte warte'];
const ALREADY_STARTED_PATTERNS = [
  'already started',
  'has already started',
  'bereits begonnen',
  'bereits gestartet',
  'spiel hat bereits',
  'schon begonnen',
  'schon gestartet',
  'laufenden spiel',
];
const FULL_PATTERNS = ['is full', 'lobby is full', 'game is full', 'ist voll', 'lobby ist voll', 'spiel ist voll', 'maximal'];
const NOT_FOUND_PATTERNS = [
  'could not find',
  "couldn't find",
  'not found',
  'no game',
  'nicht gefunden',
  'konnte nicht gefunden',
  'keine lobby',
  'kein spiel',
  'existiert nicht',
  'wurde geschlossen',
  'invalid code',
  'ungültiger code',
  'ungultiger code',
  'disconnected from the server',
];
const OPEN_LOBBY_KEYWORDS = [
  'private',
  'public',
  'privat',
  'öffentlich',
  'offentlich',
  'oeffentlich',
  'customize',
  'anpassen',
  'impostor',
  'verräter',
  'verrater',
  'confirm ejects',
  'auswürfe bestätigen',
  'discussion time',
  'diskussionszeit',
  'voting time',
  'abstimmungszeit',
];
const MENU_KEYWORDS = ['enter code', 'code eingeben', 'find game', 'spiel finden', 'create game', 'spiel erstellen', 'host'];

export function validateLobbyCode(rawCode: string): string | null {
  const cleaned = rawCode.trim().toUpperCase();
  return CODE_REGEX.test(cleaned) ? cleaned : null;
}

export function extractPlayerCount(text: string): string | null {
  if (!text) return null;
  const match = text.match(PLAYER_COUNT_REGEX);
  if (!match) return null;
  const current = Number(match[1]);
  const maximum = Number(match[2]);
  if (current > maximum) return null;
  return `${current}/${maximum}`;
}

export function classifyOcrText(rawText: string): OcrClassification {
  const normalized = rawText.replace(/\s+/g, ' ').trim().toLowerCase();
  if (!normalized) {
    return {
      status: 'UNKNOWN',
      discordLabel: '⚪ Unklar (Timeout)',
      detail: 'Kein Text per OCR erkannt.',
      botAction: 'Debug-Screenshot in debug_screenshots/ sichern.',
      playerCount: null,
    };
  }

  if (RATE_LIMIT_PATTERNS.some((p) => normalized.includes(p))) {
    return {
      status: 'RATE_LIMITED',
      discordLabel: '⚠️ Rate-Limit (Zu viele Anfragen)',
      detail: "Innersloth meldet 'Too many lobby requests'. Cooldown erhöhen oder kurz warten.",
      botAction: 'error_ok_btn antippen und Warnung in Discord senden.',
      playerCount: null,
    };
  }

  if (ALREADY_STARTED_PATTERNS.some((p) => normalized.includes(p))) {
    return {
      status: 'ALREADY_STARTED',
      discordLabel: '🔴 Spiel läuft bereits (Zu)',
      detail: 'Das Match in dieser Lobby hat bereits begonnen.',
      botAction: 'error_ok_btn antippen und Status in Discord melden.',
      playerCount: null,
    };
  }

  if (FULL_PATTERNS.some((p) => normalized.includes(p))) {
    return {
      status: 'FULL',
      discordLabel: '🟡 Lobby ist voll',
      detail: 'Die Lobby hat das Spielerlimit erreicht.',
      botAction: 'error_ok_btn antippen und Status in Discord melden.',
      playerCount: null,
    };
  }

  if (NOT_FOUND_PATTERNS.some((p) => normalized.includes(p))) {
    return {
      status: 'NOT_FOUND',
      discordLabel: '⚫ Lobby nicht gefunden / geschlossen',
      detail: 'Unter diesem Code existiert keine aktive Lobby.',
      botAction: 'error_ok_btn antippen und Status in Discord melden.',
      playerCount: null,
    };
  }

  const playerCount = extractPlayerCount(normalized);
  const hasLobbyKeyword = OPEN_LOBBY_KEYWORDS.some((kw) => normalized.includes(kw));
  if (playerCount !== null || hasLobbyKeyword) {
    const isMenuOnly =
      MENU_KEYWORDS.some((kw) => normalized.includes(kw)) &&
      playerCount === null &&
      !normalized.includes('customize') &&
      !normalized.includes('anpassen');

    if (!isMenuOnly) {
      const suffix = playerCount ? ` (${playerCount} Spieler)` : '';
      return {
        status: 'OPEN',
        discordLabel: `🟢 Lobby offen${suffix}`,
        detail: 'Warteraum erkannt.',
        botAction: 'SOFORT leave_lobby_btn + leave_confirm_btn antippen und Lobby verlassen.',
        playerCount,
      };
    }
  }

  if (MENU_KEYWORDS.some((kw) => normalized.includes(kw))) {
    return {
      status: 'MENU',
      discordLabel: '⏳ Noch im Eingabe-Menü',
      detail: 'Noch keine Lobby-Antwort sichtbar.',
      botAction: 'Weiter pollen bis Timeout erreicht ist.',
      playerCount: null,
    };
  }

  return {
    status: 'UNKNOWN',
    discordLabel: '⚪ Unklar (Timeout)',
    detail: 'Erkannter Text konnte keinem bekannten Status zugeordnet werden.',
    botAction: 'Debug-Screenshot in debug_screenshots/ sichern.',
    playerCount: null,
  };
}

export function clampCoordinate(value: number, max: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(max, Math.round(value)));
}

export function serializeConfig(config: CheckerConfig): string {
  return JSON.stringify(config, null, 2);
}
