import React, { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface SetupStep {
  id: string;
  title: string;
  description: string;
  command?: string;
}

const STEPS: SetupStep[] = [
  {
    id: 'idle-timeout',
    title: '01. GitHub Idle-Timeout auf 240 Minuten setzen',
    description:
      'Öffne vor dem Erstellen des Codespaces auf GitHub Settings → Codespaces → Default idle timeout und stelle 240 Minuten (4 Stunden) ein.',
  },
  {
    id: 'secret-and-vm',
    title: '02. Codespace mit 4 Cores / 16 GB RAM & DISCORD_TOKEN erstellen',
    description:
      'Lege DISCORD_TOKEN als GitHub Codespaces Secret an und starte einen Codespace mit mindestens 4 Cores / 16 GB RAM für KVM-Hardwarebeschleunigung.',
  },
  {
    id: 'novnc-login',
    title: '03. Emulator starten & einmalig via Port 6080 (noVNC) einloggen',
    description:
      'Starte den Emulator, öffne Port 6080 im Ports-Tab und melde dich im Play Store & Among Us mit einem Zweit-/Test-Account an. Das AVD in .android-avd/ bleibt persistent.',
    command: './scripts/start_emulator.sh',
  },
  {
    id: 'calibrate',
    title: '04. Button-Koordinaten prüfen & in config.json eintragen',
    description:
      'Erstelle im Menü von Among Us ein beschriftetes 100px-Rasterbild und überprüfe oder korrigiere die Touch-Koordinaten.',
    command: '.venv/bin/python calibrate.py',
  },
  {
    id: 'start-tmux',
    title: '05. Emulator & Bot dauerhaft in tmux starten',
    description:
      'Startet beide Dienste in getrennten tmux-Sessions (emulator und bot), sodass Handy-Browser-Disconnects keinen Abbruch auslösen.',
    command: './scripts/start_all.sh',
  },
  {
    id: 'logs-and-stop',
    title: '06. Logs ansehen & nach dem Spielen nur STOPPEN',
    description:
      'Beende den Codespace nach der Session ausschließlich über „Stop codespace“ (niemals löschen), damit der Google-Login erhalten bleibt. Behalte monatliche Gratis-Stunden & Storage im Blick.',
    command: 'tmux attach -t bot',
  },
];

const STORAGE_KEY = 'amongus_codespace_checklist_v1';

export const SetupChecklistPanel: React.FC = () => {
  const [completed, setCompleted] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(completed));
    } catch {
      // Ignore storage errors
    }
  }, [completed]);

  const doneCount = STEPS.filter((s) => Boolean(completed[s.id])).length;

  const toggleStep = (id: string) => {
    setCompleted((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const copyCommand = async (id: string, cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-slate-200 pb-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            GitHub Codespaces Setup-Checkliste
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Alle Schritte von der VM-Erstellung über den einmaligen noVNC-Login bis zum dauerhaften{' '}
            <code className="font-mono text-xs text-slate-800">tmux</code>-Betrieb.
          </p>
        </div>
        <div className="text-sm font-mono tabular-nums text-slate-700" data-testid="checklist-progress">
          {doneCount} / {STEPS.length} erledigt
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
        {STEPS.map((step) => {
          const isChecked = Boolean(completed[step.id]);
          return (
            <div key={step.id} className="p-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <label className="flex items-start gap-3.5 cursor-pointer flex-1">
                <input
                  type="checkbox"
                  checked={isChecked}
                  onChange={() => toggleStep(step.id)}
                  className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus-visible:outline-2 focus-visible:outline-blue-600"
                />
                <div className="space-y-1">
                  <div
                    className={`text-sm font-semibold ${
                      isChecked ? 'line-through text-slate-400' : 'text-slate-900'
                    }`}
                  >
                    {step.title}
                  </div>
                  <p className="text-sm text-slate-600 leading-relaxed max-w-2xl">{step.description}</p>
                </div>
              </label>

              {step.command && (
                <div className="flex items-center gap-2 shrink-0 pl-7 sm:pl-0">
                  <code className="px-3 py-1.5 text-xs font-mono bg-slate-100 text-slate-800 rounded-md border border-slate-200">
                    {step.command}
                  </code>
                  <button
                    type="button"
                    aria-label={`Befehl für ${step.title} kopieren`}
                    onClick={() => copyCommand(step.id, step.command!)}
                    className="inline-flex items-center justify-center p-2 text-slate-600 hover:text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    {copiedId === step.id ? (
                      <Check className="w-4 h-4 text-emerald-600" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-2">
          <div className="text-sm font-semibold text-slate-900">Devcontainer &amp; Skripte</div>
          <p className="text-xs text-slate-600 leading-relaxed">
            <code className="font-mono text-slate-800">.devcontainer/devcontainer.json</code> ·{' '}
            <code className="font-mono text-slate-800">.devcontainer/setup.sh</code> ·{' '}
            <code className="font-mono text-slate-800">scripts/start_emulator.sh</code> ·{' '}
            <code className="font-mono text-slate-800">scripts/install_apk.sh</code> ·{' '}
            <code className="font-mono text-slate-800">scripts/start_all.sh</code>
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-2">
          <div className="text-sm font-semibold text-slate-900">Bot &amp; Kalibrierung</div>
          <p className="text-xs text-slate-600 leading-relaxed">
            <code className="font-mono text-slate-800">bot.py</code> ·{' '}
            <code className="font-mono text-slate-800">lobby_parser.py</code> ·{' '}
            <code className="font-mono text-slate-800">calibrate.py</code> ·{' '}
            <code className="font-mono text-slate-800">config.json</code> ·{' '}
            <code className="font-mono text-slate-800">tests/test_lobby_parser.py</code>
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-2">
          <div className="text-sm font-semibold text-slate-900">Persistenz &amp; Sicherheit</div>
          <p className="text-xs text-slate-600 leading-relaxed">
            <code className="font-mono text-slate-800">.gitignore</code> schützt{' '}
            <code className="font-mono text-slate-800">.env</code>,{' '}
            <code className="font-mono text-slate-800">.android-sdk/</code>,{' '}
            <code className="font-mono text-slate-800">.android-avd/</code>,{' '}
            <code className="font-mono text-slate-800">*.apk/*.xapk</code> und Debug-Screenshots.
          </p>
        </div>
      </div>
    </div>
  );
};
