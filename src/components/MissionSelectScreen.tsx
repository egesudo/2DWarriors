import { useState } from 'react';
import { ArrowLeft, CheckCircle2, Lock, Play, Shield } from 'lucide-react';
import { MISSION_ORDER, MISSIONS } from '../game/config';
import { MissionDifficulty, MissionId, PlayerProfile } from '../game/types';

interface MissionSelectScreenProps {
  profile: PlayerProfile;
  selectedMission: MissionId;
  onSelectMission: (id: MissionId) => void;
  onDeployMission: (id: MissionId) => void;
  onBack: () => void;
}

function formatDuration(sec: number | null): string {
  if (sec === null) return '—';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function difficultyColor(diff: MissionDifficulty): string {
  switch (diff) {
    case 'Standard':
      return 'text-emerald-400';
    case 'Elevated':
      return 'text-sky-400';
    case 'High':
      return 'text-amber-400';
    case 'Intense':
      return 'text-orange-400';
    case 'Escalating':
      return 'text-red-400';
  }
}

export function MissionSelectScreen({
  profile,
  selectedMission,
  onSelectMission,
  onDeployMission,
  onBack,
}: MissionSelectScreenProps) {
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  return (
    <div className="min-h-screen w-full bg-[#0f1419] text-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="w-full max-w-6xl mx-auto px-6 py-5 flex items-center justify-between gap-6 border-b border-slate-800/80">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-2 px-3.5 py-2 rounded-md bg-slate-800/90 border border-slate-700 text-sm font-medium text-slate-200 hover:border-amber-500/80 hover:text-amber-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-wide text-slate-50 uppercase leading-none">
              Missions
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-400 font-mono-tabular whitespace-nowrap shrink-0">
          <Shield className="w-4 h-4 text-emerald-400" />
          <span>
            {profile.unlockedMissions.length} / {MISSION_ORDER.length} Sectors Unlocked
          </span>
        </div>
      </header>

      {/* Mission Card Grid */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-6 py-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {MISSION_ORDER.map((id) => {
            const cfg = MISSIONS[id];
            const unlocked = profile.unlockedMissions.includes(id);
            const rec = profile.records[id];
            const isSelected = selectedMission === id;
            const imgFailed = Boolean(failedImages[id]);

            return (
              <div
                key={id}
                onClick={() => {
                  if (unlocked) onSelectMission(id);
                }}
                className={`group rounded-lg border overflow-hidden flex flex-col justify-between transition-colors ${
                  !unlocked
                    ? 'bg-[#12171e] border-slate-800/70 opacity-75'
                    : isSelected
                    ? 'bg-[#18212b] border-amber-500/90 shadow-lg shadow-black/30 cursor-pointer'
                    : 'bg-[#151c24] border-slate-800 hover:border-slate-600 cursor-pointer'
                }`}
              >
                <div>
                  {/* 4:3 Sector Preview Image */}
                  <div className="relative aspect-4/3 w-full bg-[#0d1217] overflow-hidden border-b border-slate-800/80">
                    {!imgFailed ? (
                      <img
                        src={cfg.previewImage}
                        alt={`${cfg.title} — ${cfg.subtitle}`}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImages((prev) => ({ ...prev, [id]: true }))
                        }
                        className={`w-full h-full object-cover transition-transform duration-300 ${
                          unlocked ? 'group-hover:scale-[1.03]' : 'grayscale opacity-50'
                        }`}
                      />
                    ) : (
                      <div
                        className="w-full h-full flex items-center justify-center text-slate-600 font-display text-xl uppercase tracking-widest"
                        style={{
                          backgroundImage:
                            'linear-gradient(to right, rgba(148,163,184,0.07) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.07) 1px, transparent 1px)',
                          backgroundSize: '28px 28px',
                        }}
                      >
                        {cfg.code}
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-[#151c24] via-transparent to-transparent opacity-80" />

                    {!unlocked && (
                      <div className="absolute inset-0 bg-slate-950/55 flex items-center justify-center">
                        <div className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-slate-900/90 border border-slate-700 text-slate-300 text-xs font-medium">
                          <Lock className="w-3.5 h-3.5 text-slate-400" />
                          <span>Locked</span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Card Body */}
                  <div className="p-5 flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-400 font-medium">
                        {cfg.code} ·{' '}
                        <span className={difficultyColor(cfg.difficulty)}>
                          {cfg.difficulty}
                        </span>
                      </span>

                      {!unlocked ? (
                        <span className="text-slate-500">Locked</span>
                      ) : rec.completed ? (
                        <span className="flex items-center gap-1 text-emerald-400 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>
                            Completed{rec.bestRank ? ` · Rank ${rec.bestRank}` : ''}
                          </span>
                        </span>
                      ) : (
                        <span className="text-amber-400 font-medium">
                          {cfg.isEndless ? 'Endless' : 'Available'}
                        </span>
                      )}
                    </div>

                    <div>
                      <h2 className="font-display text-2xl font-bold text-slate-50 tracking-wide leading-tight">
                        {cfg.title}
                      </h2>
                      <p className="text-sm text-slate-300 mt-1 leading-snug">
                        {cfg.objectiveSummary}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Card Footer: Record & Deploy CTA */}
                <div className="px-5 pb-5 pt-2 flex flex-col gap-3">
                  <div className="flex items-center justify-between text-xs text-slate-400 font-mono-tabular pt-2.5 border-t border-slate-800/80">
                    <span>Best: {rec.bestScore.toLocaleString()}</span>
                    <span>
                      {cfg.isEndless
                        ? `Wave ${rec.bestWave ?? 0}`
                        : `Best Time: ${formatDuration(rec.bestTimeSec)}`}
                    </span>
                  </div>

                  {unlocked ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeployMission(id);
                      }}
                      className={`w-full py-2.5 px-4 rounded-md text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                        isSelected
                          ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                          : 'bg-slate-800 border border-slate-700 text-slate-100 hover:bg-amber-500 hover:text-slate-950 hover:border-amber-500'
                      }`}
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>Deploy Mission</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="w-full py-2.5 px-4 rounded-md text-xs font-medium bg-slate-900 border border-slate-800 text-slate-500 flex items-center justify-center gap-1.5 cursor-not-allowed whitespace-nowrap"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Complete Prior Sector</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
