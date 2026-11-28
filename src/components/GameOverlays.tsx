import { Award, Play, RotateCcw, Settings as SettingsIcon } from 'lucide-react';
import { MissionId, MissionSummary } from '../game/types';

interface PauseModalProps {
  missionTitle: string;
  onContinue: () => void;
  onRestart: () => void;
  onOpenSettings: () => void;
  onReturnToMenu: () => void;
}

export function PauseModal({
  missionTitle,
  onContinue,
  onRestart,
  onOpenSettings,
  onReturnToMenu,
}: PauseModalProps) {
  return (
    <div className="fixed inset-0 z-40 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-[#161e27] border border-slate-700 rounded-lg p-6 flex flex-col gap-5 shadow-2xl">
        <div className="border-b border-slate-800 pb-3">
          <p className="text-xs uppercase tracking-wider text-amber-400 font-medium">
            {missionTitle}
          </p>
          <h2 className="font-display text-3xl font-bold text-slate-50 mt-0.5">
            Mission Paused
          </h2>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onContinue}
            className="w-full py-2.5 px-4 rounded-md bg-amber-500 text-slate-950 font-semibold text-sm hover:bg-amber-400 transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Continue</span>
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="w-full py-2.5 px-4 rounded-md bg-slate-800 border border-slate-700 text-slate-100 font-medium text-sm hover:bg-slate-700 transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Restart Sector</span>
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="w-full py-2.5 px-4 rounded-md bg-slate-800 border border-slate-700 text-slate-100 font-medium text-sm hover:bg-slate-700 transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <SettingsIcon className="w-4 h-4" />
            <span>Settings</span>
          </button>
          <button
            type="button"
            onClick={onReturnToMenu}
            className="w-full py-2.5 px-4 rounded-md bg-transparent border border-slate-700 text-slate-300 font-medium text-sm hover:border-red-500/70 hover:text-red-300 transition-colors cursor-pointer whitespace-nowrap mt-1"
          >
            Return to Menu
          </button>
        </div>
      </div>
    </div>
  );
}

interface MissionEndModalProps {
  summary: MissionSummary;
  onNextMission: (nextId: MissionId) => void;
  onRestart: () => void;
  onReturnToMenu: () => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function MissionEndModal({
  summary,
  onNextMission,
  onRestart,
  onReturnToMenu,
}: MissionEndModalProps) {
  const isVictory = summary.victory;

  return (
    <div className="fixed inset-0 z-40 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#161e27] border border-slate-700 rounded-lg p-6 flex flex-col gap-5 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <p
              className={`text-xs font-semibold uppercase tracking-wider ${
                isVictory ? 'text-emerald-400' : 'text-red-400'
              }`}
            >
              {isVictory ? 'Sector Secured' : 'Operative Down'}
            </p>
            <h2 className="font-display text-4xl font-bold text-slate-50 mt-0.5">
              {isVictory ? 'Mission Complete' : 'Mission Failed'}
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              {!isVictory && summary.failReason ? summary.failReason : summary.missionTitle}
              {summary.isNewBest ? ' · New High Score' : ''}
            </p>
          </div>

          <div className="text-center px-3.5 py-2 rounded-md bg-slate-800/90 border border-slate-700">
            <span className="block text-[10px] uppercase tracking-wider text-slate-400">
              Rank
            </span>
            <span
              className={`font-display text-3xl font-bold ${
                summary.rank === 'S'
                  ? 'text-amber-400'
                  : summary.rank === 'A'
                  ? 'text-emerald-400'
                  : 'text-slate-200'
              }`}
            >
              {summary.rank}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 text-sm">
          <div className="bg-slate-900/70 border border-slate-800 rounded-md p-3">
            <span className="text-xs text-slate-400 block">Final Score</span>
            <span className="font-mono-tabular text-xl font-bold text-amber-400">
              {summary.score.toLocaleString()}
            </span>
          </div>
          <div className="bg-slate-900/70 border border-slate-800 rounded-md p-3">
            <span className="text-xs text-slate-400 block">Hostiles Eliminated</span>
            <span className="font-mono-tabular text-xl font-bold text-slate-100">
              {summary.kills}
            </span>
          </div>
          <div className="bg-slate-900/70 border border-slate-800 rounded-md p-3">
            <span className="text-xs text-slate-400 block">Shot Accuracy</span>
            <span className="font-mono-tabular text-xl font-bold text-slate-100">
              {summary.accuracy}%
            </span>
          </div>
          <div className="bg-slate-900/70 border border-slate-800 rounded-md p-3">
            <span className="text-xs text-slate-400 block">
              {summary.missionId === 'endless_survival' ? 'Wave Reached' : 'Mission Time'}
            </span>
            <span className="font-mono-tabular text-xl font-bold text-slate-100">
              {summary.missionId === 'endless_survival'
                ? `Wave ${summary.waveReached}`
                : formatDuration(summary.elapsedSec)}
            </span>
          </div>
        </div>

        {summary.unlockedNextMission && (
          <div className="flex items-center gap-2 text-xs text-emerald-300 bg-emerald-950/50 border border-emerald-800/70 rounded-md px-3 py-2">
            <Award className="w-4 h-4 shrink-0" />
            <span>Next sector unlocked and ready for deployment.</span>
          </div>
        )}

        <div className="flex flex-col gap-2.5 pt-1">
          {isVictory && summary.unlockedNextMission && (
            <button
              type="button"
              onClick={() => onNextMission(summary.unlockedNextMission!)}
              className="w-full py-2.5 px-4 rounded-md bg-amber-500 text-slate-950 font-semibold text-sm hover:bg-amber-400 transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Deploy Next Mission</span>
            </button>
          )}
          <button
            type="button"
            onClick={onRestart}
            className={`w-full py-2.5 px-4 rounded-md font-semibold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap ${
              isVictory && summary.unlockedNextMission
                ? 'bg-slate-800 border border-slate-700 text-slate-100 hover:bg-slate-700'
                : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
            }`}
          >
            <RotateCcw className="w-4 h-4" />
            <span>Play Again</span>
          </button>
          <button
            type="button"
            onClick={onReturnToMenu}
            className="w-full py-2.5 px-4 rounded-md bg-slate-800 border border-slate-700 text-slate-200 font-medium text-sm hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
          >
            Return to Menu
          </button>
        </div>
      </div>
    </div>
  );
}

interface ExitStandbyScreenProps {
  onReturnToMenu: () => void;
}

export function ExitStandbyScreen({ onReturnToMenu }: ExitStandbyScreenProps) {
  return (
    <div
      className="min-h-screen w-full bg-[#0f1419] text-slate-100 flex items-center justify-center p-6"
      style={{
        backgroundImage:
          'radial-gradient(circle at 50% 45%, rgba(245,158,11,0.08), transparent 55%), linear-gradient(to right, rgba(148,163,184,0.04) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.04) 1px, transparent 1px)',
        backgroundSize: '100% 100%, 48px 48px, 48px 48px',
      }}
    >
      <div className="w-full max-w-md bg-[#151c24] border border-slate-800 rounded-lg p-8 text-center flex flex-col items-center gap-5 shadow-2xl">
        <div className="flex flex-col gap-1.5">
          <p className="text-xs uppercase tracking-[0.2em] text-amber-400 font-medium">
            Iron Sector
          </p>
          <h1 className="font-display text-3xl font-bold text-slate-50 uppercase tracking-wide">
            Session Standing By
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Your progress and sector records are saved locally. Close this browser tab when
            finished, or return to deployment command.
          </p>
        </div>

        <button
          type="button"
          onClick={onReturnToMenu}
          className="w-full py-3 px-5 rounded-md bg-amber-500 text-slate-950 font-semibold text-sm hover:bg-amber-400 transition-colors cursor-pointer whitespace-nowrap"
        >
          Return to Main Menu
        </button>
      </div>
    </div>
  );
}
