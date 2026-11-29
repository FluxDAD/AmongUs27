import React, { useRef, useState } from 'react';
import { Check, Copy, Download, RotateCcw, Upload } from 'lucide-react';
import {
  CheckerConfig,
  CoordKey,
  DEFAULT_CONFIG,
  clampCoordinate,
  serializeConfig,
} from '../utils/lobbyLogic';

interface CalibrationPanelProps {
  config: CheckerConfig;
  onChange: (next: CheckerConfig) => void;
  onReset: () => void;
}

const COORD_KEYS: CoordKey[] = [
  'play_btn',
  'online_btn',
  'enter_code_box',
  'join_btn',
  'leave_lobby_btn',
  'leave_confirm_btn',
  'error_ok_btn',
];

export const CalibrationPanel: React.FC<CalibrationPanelProps> = ({
  config,
  onChange,
  onReset,
}) => {
  const [activeKey, setActiveKey] = useState<CoordKey>('enter_code_box');
  const [backgroundUrl, setBackgroundUrl] = useState<string | null>(null);
  const [copiedJson, setCopiedJson] = useState(false);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleViewportClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = canvasRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;
    const relY = (e.clientY - rect.top) / rect.height;
    const nextX = clampCoordinate(relX * config.screen_width, config.screen_width);
    const nextY = clampCoordinate(relY * config.screen_height, config.screen_height);

    onChange({
      ...config,
      coordinates: {
        ...config.coordinates,
        [activeKey]: {
          ...config.coordinates[activeKey],
          x: nextX,
          y: nextY,
        },
      },
    });
  };

  const handleNumberChange = (key: CoordKey, axis: 'x' | 'y', raw: string) => {
    const parsed = Number(raw);
    const max = axis === 'x' ? config.screen_width : config.screen_height;
    onChange({
      ...config,
      coordinates: {
        ...config.coordinates,
        [key]: {
          ...config.coordinates[key],
          [axis]: clampCoordinate(Number.isNaN(parsed) ? 0 : parsed, max),
        },
      },
    });
  };

  const handleScreenshotUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setBackgroundUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return url;
    });
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(serializeConfig(config));
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 1800);
    } catch {
      // Fallback ignored if clipboard permission unavailable
    }
  };

  const handleDownloadJson = () => {
    const blob = new Blob([serializeConfig(config)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'config.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const xLines = Array.from({ length: Math.floor(config.screen_width / 100) }, (_, i) => i * 100);
  const yLines = Array.from({ length: Math.floor(config.screen_height / 100) }, (_, i) => i * 100);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-slate-200 pb-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Koordinaten-Kalibrierung (config.json)
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Wähle rechts einen Button aus und klicke auf das 1280×720-Raster oder lade deinen eigenen Screenshot von{' '}
            <code className="font-mono text-xs text-slate-800">calibrate.py</code> hoch.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleScreenshotUpload}
            className="hidden"
            aria-label="Screenshot hochladen"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            Screenshot laden
          </button>
          <button
            type="button"
            onClick={() => {
              if (backgroundUrl) {
                URL.revokeObjectURL(backgroundUrl);
                setBackgroundUrl(null);
              }
              onReset();
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            Standardwerte
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Linke Spalte: 1280x720 Interaktives Koordinaten-Raster */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>
              Aktives Ziel:{' '}
              <strong className="font-semibold text-slate-900">
                {config.coordinates[activeKey].label}
              </strong>
            </span>
            <span className="font-mono tabular-nums">
              {config.screen_width} × {config.screen_height} px
            </span>
          </div>

          <div
            ref={canvasRef}
            role="button"
            tabIndex={0}
            aria-label={`Koordinaten-Raster zum Setzen von ${config.coordinates[activeKey].label}`}
            onClick={handleViewportClick}
            onKeyDown={(e) => {
              const step = e.shiftKey ? 10 : 2;
              const current = config.coordinates[activeKey];
              if (e.key === 'ArrowRight') {
                e.preventDefault();
                handleNumberChange(activeKey, 'x', String(current.x + step));
              } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                handleNumberChange(activeKey, 'x', String(current.x - step));
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                handleNumberChange(activeKey, 'y', String(current.y + step));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                handleNumberChange(activeKey, 'y', String(current.y - step));
              }
            }}
            className="relative w-full aspect-video bg-slate-900 border border-slate-300 rounded-lg overflow-hidden cursor-crosshair select-none focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            {backgroundUrl ? (
              <img
                src={backgroundUrl}
                alt="Geladener Emulator-Screenshot"
                className="absolute inset-0 w-full h-full object-fill pointer-events-none"
              />
            ) : (
              <div className="absolute inset-0 pointer-events-none">
                {/* Referenz-Layout für 1280x720 Among Us Online/Code Screen */}
                <div className="absolute left-[4%] top-[5%] w-[8%] h-[10%] border border-slate-600/70 rounded flex items-end justify-start p-1 text-[10px] text-slate-400">
                  Menü
                </div>
                <div className="absolute left-[38%] top-[58%] w-[24%] h-[15%] border border-slate-600/70 rounded flex items-end justify-start p-1.5 text-[11px] text-slate-400">
                  Code-Feld
                </div>
                <div className="absolute left-[58%] top-[58%] w-[10%] h-[15%] border border-slate-600/70 rounded flex items-end justify-start p-1.5 text-[11px] text-slate-400">
                  Beitreten
                </div>
              </div>
            )}

            {/* 100px Koordinatenraster */}
            <svg
              viewBox={`0 0 ${config.screen_width} ${config.screen_height}`}
              className="absolute inset-0 w-full h-full pointer-events-none"
              preserveAspectRatio="none"
            >
              {xLines.map((x) => (
                <g key={`x-${x}`}>
                  <line
                    x1={x}
                    y1={0}
                    x2={x}
                    y2={config.screen_height}
                    stroke="rgba(56, 189, 248, 0.28)"
                    strokeWidth="1.5"
                  />
                  {x > 0 && (
                    <text
                      x={x + 4}
                      y={18}
                      fill="rgba(125, 211, 252, 0.9)"
                      fontSize="14"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {x}
                    </text>
                  )}
                </g>
              ))}
              {yLines.map((y) => (
                <g key={`y-${y}`}>
                  <line
                    x1={0}
                    y1={y}
                    x2={config.screen_width}
                    y2={y}
                    stroke="rgba(56, 189, 248, 0.28)"
                    strokeWidth="1.5"
                  />
                  {y > 0 && (
                    <text
                      x={6}
                      y={y + 16}
                      fill="rgba(253, 224, 71, 0.9)"
                      fontSize="14"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {y}
                    </text>
                  )}
                </g>
              ))}

              {/* Alle konfigurierten Punkte */}
              {COORD_KEYS.map((key) => {
                const pt = config.coordinates[key];
                const isSelected = key === activeKey;
                const stroke = isSelected ? '#3B82F6' : '#F43F5E';
                const tagText = `${key} (${pt.x},${pt.y})`;
                const tagWidth = tagText.length * 7.5 + 14;
                return (
                  <g key={key}>
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={isSelected ? 14 : 8}
                      fill={isSelected ? 'rgba(59, 130, 246, 0.25)' : 'rgba(244, 63, 94, 0.16)'}
                      stroke={stroke}
                      strokeWidth={isSelected ? 3 : 1.75}
                    />
                    <line
                      x1={pt.x - (isSelected ? 18 : 12)}
                      y1={pt.y}
                      x2={pt.x + (isSelected ? 18 : 12)}
                      y2={pt.y}
                      stroke={stroke}
                      strokeWidth={isSelected ? 2 : 1.5}
                    />
                    <line
                      x1={pt.x}
                      y1={pt.y - (isSelected ? 18 : 12)}
                      x2={pt.x}
                      y2={pt.y + (isSelected ? 18 : 12)}
                      stroke={stroke}
                      strokeWidth={isSelected ? 2 : 1.5}
                    />
                    {isSelected && (
                      <>
                        <rect
                          x={Math.min(pt.x + 16, config.screen_width - tagWidth - 8)}
                          y={Math.max(6, pt.y - 26)}
                          width={tagWidth}
                          height={22}
                          rx={4}
                          fill="rgba(15, 23, 42, 0.92)"
                          stroke="rgba(147, 197, 253, 0.5)"
                          strokeWidth="1"
                        />
                        <text
                          x={Math.min(pt.x + 23, config.screen_width - tagWidth - 1)}
                          y={Math.max(21, pt.y - 11)}
                          fill="#93C5FD"
                          fontSize="12"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {tagText}
                        </text>
                      </>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Timing & Cooldown */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
            <label className="block">
              <span className="block text-xs font-medium text-slate-700 mb-1">
                Cooldown (Sekunden)
              </span>
              <input
                type="number"
                min={0}
                max={120}
                value={config.cooldown_sec}
                onChange={(e) =>
                  onChange({ ...config, cooldown_sec: Math.max(0, Number(e.target.value) || 0) })
                }
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus-visible:outline-2 focus-visible:outline-blue-600"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-medium text-slate-700 mb-1">
                Check-Timeout (Sek.)
              </span>
              <input
                type="number"
                min={3}
                max={30}
                step={0.5}
                value={config.timeouts.check_timeout_sec}
                onChange={(e) =>
                  onChange({
                    ...config,
                    timeouts: {
                      ...config.timeouts,
                      check_timeout_sec: Math.max(3, Number(e.target.value) || 10),
                    },
                  })
                }
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus-visible:outline-2 focus-visible:outline-blue-600"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-medium text-slate-700 mb-1">
                OCR-Sprachen
              </span>
              <select
                value={config.ocr_languages}
                onChange={(e) => onChange({ ...config, ocr_languages: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus-visible:outline-2 focus-visible:outline-blue-600"
              >
                <option value="eng+deu">eng+deu (Empfohlen)</option>
                <option value="deu">deu (Nur Deutsch)</option>
                <option value="eng">eng (Nur Englisch)</option>
              </select>
            </label>
          </div>
        </div>

        {/* Rechte Spalte: Koordinaten-Liste & JSON Output */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Touch-Koordinaten</h2>
              <span className="text-xs text-slate-500">Auswählen zum Platzieren</span>
            </div>
            <div className="divide-y divide-slate-200">
              {COORD_KEYS.map((key) => {
                const pt = config.coordinates[key];
                const isSelected = key === activeKey;
                return (
                  <div
                    key={key}
                    className={`px-4 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                      isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveKey(key)}
                      className="text-left min-w-0 flex-1 cursor-pointer"
                    >
                      <div className="text-sm font-medium text-slate-900 truncate">{pt.label}</div>
                      <div className="text-xs font-mono text-slate-500 truncate">{key}</div>
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      <label className="sr-only" htmlFor={`coord-x-${key}`}>
                        {pt.label} X
                      </label>
                      <input
                        id={`coord-x-${key}`}
                        type="number"
                        min={0}
                        max={config.screen_width}
                        value={pt.x}
                        onChange={(e) => handleNumberChange(key, 'x', e.target.value)}
                        className="w-16 px-2 py-1 text-xs font-mono tabular-nums text-right bg-white border border-slate-300 rounded"
                      />
                      <span className="text-xs text-slate-400">×</span>
                      <label className="sr-only" htmlFor={`coord-y-${key}`}>
                        {pt.label} Y
                      </label>
                      <input
                        id={`coord-y-${key}`}
                        type="number"
                        min={0}
                        max={config.screen_height}
                        value={pt.y}
                        onChange={(e) => handleNumberChange(key, 'y', e.target.value)}
                        className="w-16 px-2 py-1 text-xs font-mono tabular-nums text-right bg-white border border-slate-300 rounded"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-slate-900">config.json Vorschau</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyJson}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedJson ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedJson ? 'Kopiert' : 'Kopieren'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadJson}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  config.json
                </button>
              </div>
            </div>
            <pre
              data-testid="config-json-preview"
              className="p-4 text-xs font-mono text-slate-800 bg-slate-50 overflow-x-auto max-h-64 leading-relaxed"
            >
              {serializeConfig(config)}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};

export { DEFAULT_CONFIG };
