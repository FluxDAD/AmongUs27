# Among Us Lobby Checker (GitHub Codespaces + Android Emulator + Discord Bot)

Ein produktionsreifes Setup für **GitHub Codespaces**, mit dem ein Discord-Bot per Slash-Command `/check <CODE>` über einen echten **x86_64 Android Emulator (mit KVM)**, **ADB** und **Tesseract OCR (Deutsch & Englisch)** prüft, ob eine Among-Us-Lobby offen, voll, bereits gestartet oder geschlossen ist.

## Architektur-Überblick

- **Kein Nachbau von Hazel/EOS:** Statt fragile Authentifizierungs- oder Netzwerkprotokolle nachzubauen, läuft das offizielle Among Us in einem echten Android-Emulator.
- **Persistenter Google-Play-Login:** Das AVD liegt persistent in `.android-avd/` (in `.gitignore`) und wird beim Neustart niemals überschrieben. Ein einmaliger Login über noVNC genügt, da Android das Token automatisch erneuert.
- **Ausfallsicherer Hintergrundbetrieb (`tmux`):** Emulator und Bot laufen in getrennten `tmux`-Sessions (`emulator` und `bot`), sodass beim Schließen des Handy-Browsers oder App-Wechsel nichts durch `SIGHUP` beendet wird.

---

## Schritt-für-Schritt-Anleitung

### 1. Idle-Timeout vorab auf 4 Stunden erhöhen
Bevor du den Codespace erstellst, stelle in deinen GitHub-Kontoeinstellungen das Standard-Timeout hoch (dieser Wert gilt für alle neu erstellten Codespaces):

1. Öffne auf GitHub **Settings → Codespaces → Default idle timeout**.
2. Setze den Wert auf **`240` Minuten** (4 Stunden) und speichere.

### 2. Codespace erstellen & `DISCORD_TOKEN` als Secret hinterlegen
1. Hinterlege deinen Bot-Token unter **GitHub → Settings → Codespaces → Secrets** als neues Secret mit dem Namen **`DISCORD_TOKEN`** (und gib diesem Repository Zugriff darauf).
   *(Alternativ kannst du lokal im Codespace `.env.example` nach `.env` kopieren.)*
2. Erstelle einen neuen Codespace für dieses Repository und wähle möglichst **4 Cores / 16 GB RAM** (wichtig für flüssige KVM-Virtualisierung und den Android-Emulator).
3. Warte, bis `.devcontainer/setup.sh` vollständig durchgelaufen ist (installiert Android SDK, x86_64 Google-Play-Image, `xvfb`, `x11vnc`, `novnc`, `tmux`, `tesseract-ocr` DE+EN und die Python-`.venv`).

### 3. Einmalig über Port `6080` (noVNC) einloggen
1. Starte den Emulator (falls noch nicht aktiv):
   ```bash
   ./scripts/start_emulator.sh
   ```
2. Öffne im VS-Code-Panel den Tab **Ports**, suche Port **`6080` (noVNC)** und klicke auf das Weltkugel-/Browser-Symbol.
3. Logge dich im Emulator im **Google Play Store** mit einem **Zweit- bzw. Test-Account** ein und installiere **Among Us** direkt aus dem Play Store (oder installiere eine eigene `.apk`/`.xapk` mit `./scripts/install_apk.sh pfad/zur/datei.xapk`).
4. Starte Among Us einmal, akzeptiere Berechtigungen/Datenschutz und melde dich im Spiel an.

### 4. Button-Koordinaten kalibrieren (`calibrate.py` & `config.json`)
Navigiere im Emulator (via noVNC) in Among Us zum gewünschten Bildschirm (z. B. Code-Eingabe oder Lobby) und führe im Terminal aus:

```bash
.venv/bin/python calibrate.py
```

Dadurch wird `calibration_grid.png` mit einem beschrifteten 100px-Koordinatenraster sowie deinen aktuellen Punkten aus `config.json` erzeugt. Öffne das Bild direkt in VS Code, lies die exakten `(x, y)`-Werte ab und passe `config.json` bei Bedarf an (`online_btn`, `enter_code_box`, `join_btn`, `leave_lobby_btn`, `leave_confirm_btn`, `error_ok_btn`).

### 5. Emulator & Bot dauerhaft in `tmux` starten
Starte alles mit einem Befehl:

```bash
./scripts/start_all.sh
```

Danach kannst du das Terminal oder deinen Smartphone-Browser schließen – beide Prozesse laufen in `tmux` weiter.

Nützliche Befehle zur Kontrolle:
- **Live-Logs des Bots ansehen:**
  ```bash
  tmux attach -t bot
  ```
  *(Session wieder verlassen ohne den Bot zu stoppen: `Ctrl+B` drücken, loslassen, dann `D` drücken.)*
- **Emulator-Session ansehen:**
  ```bash
  tmux attach -t emulator
  ```
- **Alle laufenden Sessions anzeigen:**
  ```bash
  tmux ls
  ```
- **Logdateien prüfen:**
  ```bash
  tail -f logs/bot.log logs/emulator.log
  ```

### 6. Nach dem Spielen: Codespace nur STOPPEN (nicht löschen!)
- **Wichtig:** Wenn du fertig bist, klicke im GitHub-Menü auf **Stop codespace** (NICHT *Delete*!). So bleiben `.android-avd/` und dein Google-Play-/Among-Us-Login vollständig erhalten.
- Behalte außerdem dein monatliches kostenloses GitHub-Codespaces-Kontingent (Core-Stunden und Storage-GB) im Blick, da eine 4-Core-VM entsprechend schneller Stunden verbraucht und das Android-Systemimage ca. 8–12 GB Speicher belegt.

---

## Discord-Befehle

- `/check <CODE>` — Prüft einen 6-stelligen Code (`A–Z`). Parallele Anfragen werden per `asyncio.Lock()` sauber eingereiht; ein Cooldown (Standard: `20s` in `config.json`) schützt vor Innersloths *Too many lobby requests*-Sperre.
  - `🟢 Lobby offen` (verlässt die Lobby sofort wieder)
  - `🔴 Spiel läuft bereits (Zu)`
  - `🟡 Lobby ist voll`
  - `⚫ Lobby nicht gefunden / geschlossen`
  - `⚠️ Rate-Limit (Zu viele Anfragen)`
  - `⚪ Unklar (Timeout)` (speichert automatisch einen Debug-Screenshot in `debug_screenshots/`)
- `/status` — Zeigt ADB-Status, Emulator-Boot-Status, Among-Us-Status, Lock-Zustand und verbleibenden Cooldown.
