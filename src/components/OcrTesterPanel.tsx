import React, { useState } from 'react';
import { classifyOcrText, validateLobbyCode } from '../utils/lobbyLogic';

const PRESET_SAMPLES: Array<{ label: string; text: string }> = [
  { label: 'Offene Lobby (DE)', text: 'PRIVAT\nCode: ABCDEF\nAnpassen\n6/15\nVerräter: 2' },
  { label: 'Bereits gestartet (EN)', text: 'The game you tried to join already started.' },
  { label: 'Lobby voll (DE)', text: 'Die Lobby ist voll. Maximal 15 Spieler.' },
  { label: 'Nicht gefunden (EN)', text: 'Could not find the game you are looking for.' },
  { label: 'Rate-Limit (EN)', text: 'Too many lobby requests. Please wait a moment.' },
];

export const OcrTesterPanel: React.FC = () => {
  const [codeInput, setCodeInput] = useState('ABCDEF');
  const [ocrInput, setOcrInput] = useState(PRESET_SAMPLES[0].text);

  const validCode = validateLobbyCode(codeInput);
  const result = classifyOcrText(ocrInput);

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          OCR- &amp; Code-Validator (lobby_parser.py)
        </h1>
        <p className="mt-1 text-sm text-slate-600 max-w-2xl">
          Teste, wie <code className="font-mono text-xs text-slate-800">bot.py</code> deutsche und englische
          Tesseract-Ergebnisse auswertet und welche ADB-Aktion direkt ausgelöst wird.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <label className="block">
              <span className="block text-sm font-medium text-slate-900 mb-1.5">
                Slash-Command Eingabe: <code className="font-mono text-xs text-slate-600">/check &lt;code&gt;</code>
              </span>
              <input
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                placeholder="z. B. ABCDEF"
                className="w-full px-3.5 py-2 text-sm font-mono uppercase bg-white border border-slate-300 rounded-lg focus-visible:outline-2 focus-visible:outline-blue-600"
              />
            </label>
            <div className="text-sm text-slate-700" data-testid="code-validation-result">
              {validCode ? (
                <span>
                  Gültig · Normalisierter Code:{' '}
                  <strong className="font-mono text-emerald-700">{validCode}</strong>
                </span>
              ) : (
                <span className="text-red-700">
                  Ungültig · Erwartet exakt 6 Buchstaben (A–Z) ohne Ziffern oder Sonderzeichen.
                </span>
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="ocr-sample-input" className="text-sm font-medium text-slate-900">
                Simulierter Tesseract-OCR-Text (eng+deu)
              </label>
              <span className="text-xs text-slate-500">Beispiele laden</span>
            </div>

            <div className="flex flex-wrap gap-2">
              {PRESET_SAMPLES.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  onClick={() => setOcrInput(sample.text)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {sample.label}
                </button>
              ))}
            </div>

            <textarea
              id="ocr-sample-input"
              rows={5}
              value={ocrInput}
              onChange={(e) => setOcrInput(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm font-mono bg-slate-50 border border-slate-300 rounded-lg focus-visible:outline-2 focus-visible:outline-blue-600"
            />
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5" data-testid="ocr-result-card">
            <div>
              <div className="text-xs font-medium text-slate-500">Discord-Antwort</div>
              <div className="mt-1.5 text-xl font-semibold text-slate-900">{result.discordLabel}</div>
            </div>

            <div className="border-t border-slate-200 pt-4 space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Status-Enum</span>
                <span className="font-mono text-xs font-medium text-slate-900">{result.status}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Erkannte Spielerzahl</span>
                <span className="font-mono text-xs font-medium tabular-nums text-slate-900">
                  {result.playerCount ?? '—'}
                </span>
              </div>
              <div className="pt-2 border-t border-slate-100">
                <div className="text-xs font-medium text-slate-500 mb-1">Erklärung</div>
                <p className="text-slate-700">{result.detail}</p>
              </div>
              <div className="pt-2 border-t border-slate-100">
                <div className="text-xs font-medium text-slate-500 mb-1">ADB-Reaktion des Bots</div>
                <p className="text-slate-800 font-medium">{result.botAction}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
