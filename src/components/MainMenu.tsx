import { useState } from 'react';
import { Map as MapIcon, Play, Power, Settings as SettingsIcon } from 'lucide-react';
import { WEAPON_SLOTS } from '../game/config';
import { MissionConfig } from '../game/types';
import { WeaponGlyph } from './WeaponVisuals';

interface MainMenuProps {
  activeMission: MissionConfig;
  onPlay: () => void;
  onOpenMissions: () => void;
  onOpenSettings: () => void;
  onExit: () => void;
}

export function MainMenu({
  activeMission,
  onPlay,
  onOpenMissions,
  onOpenSettings,
  onExit,
}: MainMenuProps) {
  const [backdropFailed, setBackdropFailed] = useState(false);
  const [portraitFailed, setPortraitFailed] = useState(false);

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[#0f1419] text-slate-100 flex items-center">
      {/* Full-bleed Atmospheric Battlefield Backdrop */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {!backdropFailed ? (
          <img
            src="/src/assets/images/iron_sector_backdrop_1795877383131.jpg"
            alt="Iron Sector fortified industrial combat yard"
            referrerPolicy="no-referrer"
            onError={() => setBackdropFailed(true)}
            className="w-full h-full object-cover opacity-45 scale-[1.02]"
          />
        ) : (
          <div
            className="w-full h-full opacity-40"
            style={{
              backgroundImage:
                'radial-gradient(circle at 70% 35%, rgba(245,158,11,0.16), transparent 55%), linear-gradient(to right, rgba(148,163,184,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.06) 1px, transparent 1px)',
              backgroundSize: '100% 100%, 48px 48px, 48px 48px',
            }}
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-r from-[#0f1419] via-[#0f1419]/85 to-[#0f1419]/45" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0f1419] via-transparent to-[#0f1419]/70" />
      </div>

      {/* Main Focal Split */}
      <main className="relative z-10 w-full max-w-5xl mx-auto px-6 py-12 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        {/* Left: Clean Hierarchy & 4 Essential Actions */}
        <section className="lg:col-span-7 flex flex-col gap-8">
          <div className="flex flex-col gap-3">
            <p className="text-xs font-medium tracking-[0.22em] uppercase text-amber-400">
              Top-Down Tactical Warfare
            </p>
            <h1 className="font-display text-6xl sm:text-7xl font-bold tracking-tight text-slate-50 leading-none">
              Iron Sector
            </h1>
            <p className="text-sm text-slate-300 font-medium">
              Active Deployment ·{' '}
              <span className="text-slate-100">
                {activeMission.code} — {activeMission.title}
              </span>
            </p>
          </div>

          <nav
            aria-label="Main Menu"
            className="flex flex-col gap-3 w-full max-w-xs"
          >
            <button
              type="button"
              onClick={onPlay}
              className="w-full py-4 px-6 rounded-md bg-amber-500 text-slate-950 font-display text-2xl font-bold tracking-wide uppercase hover:bg-amber-400 active:scale-[0.99] transition-all flex items-center justify-between cursor-pointer shadow-lg shadow-amber-950/30"
            >
              <span>Play</span>
              <Play className="w-5 h-5 fill-current" />
            </button>

            <button
              type="button"
              onClick={onOpenMissions}
              className="w-full py-3 px-5 rounded-md bg-[#161f29]/90 border border-slate-700/80 text-slate-100 font-medium text-sm hover:border-amber-500/70 hover:text-amber-300 transition-colors flex items-center justify-between cursor-pointer"
            >
              <span>Missions</span>
              <MapIcon className="w-4 h-4 text-slate-400" />
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              className="w-full py-3 px-5 rounded-md bg-[#161f29]/90 border border-slate-700/80 text-slate-100 font-medium text-sm hover:border-amber-500/70 hover:text-amber-300 transition-colors flex items-center justify-between cursor-pointer"
            >
              <span>Settings</span>
              <SettingsIcon className="w-4 h-4 text-slate-400" />
            </button>

            <button
              type="button"
              onClick={onExit}
              className="w-full py-3 px-5 rounded-md bg-transparent border border-slate-800 text-slate-400 font-medium text-sm hover:border-red-500/60 hover:text-red-300 transition-colors flex items-center justify-between cursor-pointer mt-1"
            >
              <span>Exit</span>
              <Power className="w-4 h-4" />
            </button>
          </nav>
        </section>

        {/* Right: Tactical Operative & Arsenal Preview */}
        <aside className="hidden lg:flex lg:col-span-5 flex-col items-end">
          <div className="w-full max-w-[340px] bg-[#141b23]/90 border border-slate-700/80 rounded-lg overflow-hidden shadow-2xl">
            <div className="relative aspect-square w-full bg-[#0d1217] overflow-hidden border-b border-slate-800">
              {!portraitFailed ? (
                <img
                  src="/src/assets/images/operative_loadout_preview_1795878671443.jpg"
                  alt="Iron Sector tactical field operative"
                  referrerPolicy="no-referrer"
                  onError={() => setPortraitFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div
                  className="w-full h-full flex flex-col items-center justify-center gap-2 text-slate-500"
                  style={{
                    backgroundImage:
                      'radial-gradient(circle at 50% 45%, rgba(245,158,11,0.16), transparent 65%)',
                  }}
                >
                  <span className="font-display text-3xl font-bold tracking-widest uppercase text-amber-400/80">
                    Vanguard
                  </span>
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#141b23] via-transparent to-transparent opacity-70" />
            </div>

            <div className="px-4 py-3.5 flex items-center justify-between gap-2 text-slate-400">
              {WEAPON_SLOTS.map((id) => (
                <WeaponGlyph
                  key={id}
                  kind={id}
                  className="w-11 h-4 text-slate-300 hover:text-amber-400 transition-colors"
                />
              ))}
              <WeaponGlyph
                kind="grenade"
                className="w-5 h-4 text-orange-400/90"
              />
              <WeaponGlyph
                kind="flare"
                className="w-5 h-4 text-rose-400/90"
              />
            </div>
          </div>
        </aside>
      </main>
    </div>
  );
}
