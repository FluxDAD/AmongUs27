import { useState } from 'react';
import { CalibrationPanel } from './components/CalibrationPanel';
import { OcrTesterPanel } from './components/OcrTesterPanel';
import { SetupChecklistPanel } from './components/SetupChecklistPanel';
import { CheckerConfig, DEFAULT_CONFIG, serializeConfig } from './utils/lobbyLogic';

type ActiveTab = 'calibration' | 'ocr' | 'setup';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('calibration');
  const [config, setConfig] = useState<CheckerConfig>(DEFAULT_CONFIG);

  const handleDownloadConfig = () => {
    const blob = new Blob([serializeConfig(config)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'config.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 sm:gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('calibration');
            }}
            className="text-sm sm:text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            Among Us Checker
          </a>

          <nav className="flex items-center gap-3 sm:gap-6" aria-label="Hauptnavigation">
            <button
              type="button"
              onClick={() => setActiveTab('calibration')}
              className={`text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                activeTab === 'calibration'
                  ? 'border-blue-600 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Kalibrierung
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('ocr')}
              className={`text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                activeTab === 'ocr'
                  ? 'border-blue-600 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              OCR-Tester
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('setup')}
              className={`text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                activeTab === 'setup'
                  ? 'border-blue-600 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Setup-Guide
            </button>
          </nav>

          <div className="hidden sm:flex items-center shrink-0">
            <button
              type="button"
              onClick={handleDownloadConfig}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              config.json exportieren
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {activeTab === 'calibration' && (
          <CalibrationPanel
            config={config}
            onChange={setConfig}
            onReset={() => setConfig(DEFAULT_CONFIG)}
          />
        )}
        {activeTab === 'ocr' && <OcrTesterPanel />}
        {activeTab === 'setup' && <SetupChecklistPanel />}
      </main>
    </div>
  );
}
