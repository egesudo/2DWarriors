import { Award, Crosshair, Flame, Pause, ShieldCheck } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { CombatNotification, HudSnapshot, WeaponSlot } from '../game/types';
import { MiniMap } from './MiniMap';
import { WeaponGlyph } from './WeaponVisuals';

interface GameHUDProps {
  hud: HudSnapshot;
  bannerMessage: string | null;
  notifications: CombatNotification[];
  showMiniMap: boolean;
  onToggleMiniMap: () => void;
  onPauseClick: () => void;
  onSelectWeaponSlot: (slot: WeaponSlot) => void;
}

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

function NotificationIcon({ kind }: { kind: CombatNotification['kind'] }) {
  switch (kind) {
    case 'multikill':
      return <Flame className="w-4 h-4 text-amber-400 shrink-0" />;
    case 'wave':
      return <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />;
    case 'mission':
      return <Award className="w-4 h-4 text-emerald-300 shrink-0" />;
    default:
      return <Crosshair className="w-4 h-4 text-red-400 shrink-0" />;
  }
}

export function GameHUD({
  hud,
  bannerMessage,
  notifications,
  showMiniMap,
  onToggleMiniMap,
  onPauseClick,
  onSelectWeaponSlot,
}: GameHUDProps) {
  const hpPct = Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100));
  const armorPct = Math.max(0, Math.min(100, (hud.armor / hud.maxArmor) * 100));
  const staminaPct = Math.max(0, Math.min(100, (hud.stamina / hud.maxStamina) * 100));

  const hpStatusLabel =
    hud.hp <= 25 ? 'CRITICAL' : hud.hp <= 55 ? 'CAUTION' : 'STABLE';
  const hpBarColor =
    hud.hp <= 25 ? 'bg-red-500' : hud.hp <= 55 ? 'bg-amber-500' : 'bg-emerald-500';
  const hpTextColor =
    hud.hp <= 25 ? 'text-red-400' : hud.hp <= 55 ? 'text-amber-400' : 'text-emerald-400';

  const protectPct = hud.protectTarget
    ? Math.max(0, Math.min(100, (hud.protectTarget.hp / hud.protectTarget.maxHp) * 100))
    : 0;
  const bossPct = hud.bossInfo
    ? Math.max(0, Math.min(100, (hud.bossInfo.hp / hud.bossInfo.maxHp) * 100))
    : 0;

  const activeWeapon =
    hud.weapons.find((w) => w.slot === hud.activeSlot) ?? hud.weapons[0];

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 md:p-5 select-none">
      {/* Low Health Perimeter Vignette */}
      {hud.hp <= 30 && (
        <div
          className="fixed inset-0 pointer-events-none transition-opacity duration-300"
          style={{
            boxShadow: 'inset 0 0 90px rgba(239, 68, 68, 0.28)',
          }}
        />
      )}

      {/* Top Perimeter Bar */}
      <div className="relative flex items-start justify-between gap-4">
        {/* Top-Left: Mission Objective & Optional Protect Target HP */}
        <div className="flex flex-col gap-2 max-w-xs sm:max-w-sm shrink-0">
          <div className="bg-[#141a21]/85 border border-slate-700/75 rounded-lg px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-xs text-slate-400 font-medium">
              <span className="text-amber-400 uppercase tracking-wider">
                {hud.missionTitle}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular text-slate-300">
                {hud.isEndless ? `Wave ${hud.wave}` : `Hostiles: ${hud.remainingEnemies}`}
              </span>
            </div>
            <p className="font-display text-xl font-bold text-slate-50 leading-tight mt-0.5">
              {hud.objectiveTitle}
            </p>
            <p className="text-xs text-slate-300 mt-0.5">{hud.objectiveDetail}</p>
          </div>

          {hud.protectTarget && (
            <div className="bg-[#141a21]/85 border border-slate-700/75 rounded-lg px-3.5 py-2">
              <div className="flex items-center justify-between text-xs font-mono-tabular mb-1">
                <span className="text-slate-200 font-semibold truncate">
                  {hud.protectTarget.label}
                </span>
                <span
                  className={
                    protectPct <= 25
                      ? 'text-red-400 font-bold'
                      : protectPct <= 55
                      ? 'text-amber-400'
                      : 'text-emerald-400'
                  }
                >
                  {hud.protectTarget.hp} / {hud.protectTarget.maxHp}
                </span>
              </div>
              <div className="w-full h-2 bg-slate-800 rounded-xs overflow-hidden">
                <div
                  className={`h-full transition-all duration-100 ${
                    protectPct <= 25
                      ? 'bg-red-500'
                      : protectPct <= 55
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                  }`}
                  style={{ width: `${protectPct}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Top-Center: Boss Health Bar & Critical Objective Banner */}
        <div className="flex-1 flex flex-col items-center gap-2 pt-0.5 max-w-md mx-auto">
          {hud.bossInfo && (
            <div className="w-full bg-[#141a21]/92 border border-amber-500/80 rounded-lg px-4 py-2 shadow-lg">
              <div className="flex items-center justify-between text-xs font-mono-tabular mb-1">
                <span className="font-display text-base font-bold tracking-wide text-amber-400 uppercase">
                  {hud.bossInfo.label}
                </span>
                <span className="text-slate-200">
                  {hud.bossInfo.hp} / {hud.bossInfo.maxHp}
                </span>
              </div>
              <div className="w-full h-2.5 bg-slate-800 rounded-xs overflow-hidden">
                <div
                  className="h-full bg-amber-500 transition-all duration-100"
                  style={{ width: `${bossPct}%` }}
                />
              </div>
            </div>
          )}

          <AnimatePresence>
            {bannerMessage && (
              <motion.div
                key={bannerMessage}
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16, ease: 'easeOut' }}
                className="bg-[#141a21]/92 border border-amber-500/70 rounded-md px-4 py-1.5 text-center shadow-lg"
              >
                <p className="font-display text-base sm:text-lg font-bold tracking-wide text-amber-300 uppercase">
                  {bannerMessage}
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Top-Right Cluster: Notifications beside compact Score/Pause + Radar */}
        <div className="flex items-start gap-2.5 shrink-0">
          {/* Upper-Right Combat & Survival Notification Stack */}
          <div className="flex flex-col items-end gap-1.5 pt-0.5 w-44 sm:w-52">
            <AnimatePresence initial={false}>
              {notifications.map((note) => (
                <motion.div
                  key={note.id}
                  layout
                  initial={{ opacity: 0, x: 14, scale: 0.96 }}
                  animate={{ opacity: 1, x: 0, scale: 1 }}
                  exit={{ opacity: 0, x: 10, scale: 0.96 }}
                  transition={{ duration: 0.16, ease: 'easeOut' }}
                  className={`w-full rounded-md border px-3 py-1.5 shadow-lg flex items-center gap-2 ${
                    note.kind === 'multikill'
                      ? 'bg-[#1a1812]/92 border-amber-500/80'
                      : note.kind === 'wave' || note.kind === 'mission'
                      ? 'bg-[#101e19]/92 border-emerald-500/80'
                      : 'bg-[#141a21]/92 border-slate-700/85'
                  }`}
                >
                  <NotificationIcon kind={note.kind} />
                  <div className="min-w-0 flex-1">
                    <p
                      className={`font-display text-sm sm:text-base font-bold leading-tight tracking-wide uppercase truncate ${
                        note.kind === 'multikill'
                          ? 'text-amber-300'
                          : note.kind === 'wave' || note.kind === 'mission'
                          ? 'text-emerald-300'
                          : 'text-slate-100'
                      }`}
                    >
                      {note.title}
                    </p>
                    {note.subtitle && (
                      <p className="text-[11px] font-mono-tabular text-slate-400 truncate">
                        {note.subtitle}
                      </p>
                    )}
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>

          <div className="flex flex-col items-end gap-2 w-[202px]">
            <div className="w-full bg-[#141a21]/85 border border-slate-700/75 rounded-lg px-2.5 py-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-mono-tabular text-lg font-bold text-slate-50 leading-none">
                      {hud.score.toLocaleString()}
                    </span>
                    {hud.combo > 1 && (
                      <span className="font-mono-tabular text-xs font-bold text-amber-400">
                        {hud.combo.toFixed(1)}x
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-mono-tabular mt-0.5 whitespace-nowrap">
                    <span>{hud.kills} K</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatTimer(hud.elapsedSec)}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onPauseClick}
                  className="pointer-events-auto h-8 px-2.5 rounded-md bg-slate-800/80 border border-slate-700/80 text-slate-200 hover:border-amber-500 hover:text-amber-300 transition-colors flex items-center gap-1 text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0"
                  title="Pause (ESC)"
                >
                  <Pause className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">ESC</span>
                </button>
              </div>
              {hud.combo > 1 && (
                <div className="w-full h-1 bg-slate-800 rounded-xs overflow-hidden mt-1.5">
                  <div
                    className="h-full bg-amber-400 transition-none"
                    style={{ width: `${Math.round(hud.comboTimerRatio * 100)}%` }}
                  />
                </div>
              )}
            </div>

            <MiniMap
              data={hud.miniMap}
              missionId={hud.missionId}
              visible={showMiniMap}
              onToggle={onToggleMiniMap}
            />
          </div>
        </div>
      </div>

      {/* Center Interaction Prompt Only (Battlefield stays clear) */}
      <div className="flex flex-col items-center justify-center">
        <AnimatePresence>
          {hud.interactPrompt && (
            <motion.div
              key={hud.interactPrompt}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              transition={{ duration: 0.12 }}
              className="bg-[#141a21]/95 border border-amber-500 rounded-md px-4 py-1.5 text-sm font-semibold text-amber-300 shadow-md"
            >
              {hud.interactPrompt}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Bottom Perimeter Bar */}
      <div className="flex items-end justify-between gap-4">
        {/* Bottom-Left: Health, Armor & Stamina */}
        <div
          className={`bg-[#141a21]/85 border rounded-lg px-4 py-3 w-64 sm:w-72 flex flex-col gap-2 transition-colors ${
            hud.hp <= 25 ? 'border-red-500/75' : 'border-slate-700/75'
          }`}
        >
          <div>
            <div className="flex items-center justify-between text-xs font-mono-tabular mb-1">
              <span className={`font-bold ${hpTextColor}`}>
                HP {hud.hp} / {hud.maxHp} · {hpStatusLabel}
              </span>
              {hud.ads && (
                <span className="text-emerald-400 font-semibold">ADS</span>
              )}
            </div>
            <div className="w-full h-2.5 bg-slate-800 rounded-xs overflow-hidden">
              <div
                className={`h-full ${hpBarColor} transition-all duration-100`}
                style={{ width: `${hpPct}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between text-[11px] font-mono-tabular text-sky-300 mb-1">
                <span>ARMOR</span>
                <span>{hud.armor}</span>
              </div>
              <div className="w-full h-1.5 bg-slate-800 rounded-xs overflow-hidden">
                <div
                  className="h-full bg-sky-400 transition-all duration-100"
                  style={{ width: `${armorPct}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px] font-mono-tabular text-slate-300 mb-1">
                <span>{hud.sprinting ? 'SPRINT' : 'STAMINA'}</span>
                <span>{hud.stamina}%</span>
              </div>
              <div className="w-full h-1.5 bg-slate-800 rounded-xs overflow-hidden">
                <div
                  className="h-full bg-amber-400 transition-none"
                  style={{ width: `${staminaPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Bottom-Right: Active Weapon, Ammo, Grenades & Compact 1-4 Slot Strip */}
        <div className="bg-[#141a21]/85 border border-slate-700/75 rounded-lg px-3.5 py-2.5 flex flex-col gap-2 min-w-[260px] sm:min-w-[296px]">
          <div className="w-full flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <WeaponGlyph
                kind={activeWeapon?.id ?? 'rifle'}
                className="w-11 h-4.5 text-amber-400 shrink-0"
              />
              <div className="flex flex-col">
                <span className="text-xs font-medium text-slate-200 leading-tight">
                  {hud.activeWeaponName}
                </span>
                <div className="flex items-center gap-3 mt-0.5">
                  <span className="flex items-center gap-1 text-[11px] font-mono-tabular text-orange-300">
                    <WeaponGlyph kind="grenade" className="w-3 h-3 text-orange-400" />
                    <span>
                      Frag [G] {hud.grenades}/{hud.maxGrenades}
                    </span>
                  </span>
                  <span className="flex items-center gap-1 text-[11px] font-mono-tabular text-rose-300">
                    <WeaponGlyph kind="flare" className="w-3 h-3 text-rose-400" />
                    <span>
                      Flare [F] {hud.flares}/{hud.maxFlares}
                    </span>
                  </span>
                </div>
              </div>
            </div>

            <div className="text-right font-mono-tabular shrink-0">
              {hud.reloading ? (
                <div className="flex flex-col items-end gap-1">
                  <span className="text-xs font-bold text-amber-400">
                    RELOAD {Math.round(hud.reloadProgress * 100)}%
                  </span>
                  <div className="w-20 h-1.5 bg-slate-800 rounded-xs overflow-hidden">
                    <div
                      className="h-full bg-amber-400 transition-none"
                      style={{ width: `${Math.round(hud.reloadProgress * 100)}%` }}
                    />
                  </div>
                </div>
              ) : (
                <div className="flex items-baseline justify-end gap-1">
                  <span
                    className={`text-2xl sm:text-3xl font-bold leading-none ${
                      hud.mag === 0
                        ? 'text-red-400'
                        : hud.mag <= Math.ceil(hud.magSize * 0.25)
                        ? 'text-amber-400'
                        : 'text-slate-50'
                    }`}
                  >
                    {hud.mag}
                  </span>
                  <span className="text-xs sm:text-sm text-slate-400">/ {hud.reserve}</span>
                </div>
              )}
            </div>
          </div>

          <div className="w-full grid grid-cols-4 gap-1 pt-1.5 border-t border-slate-800/90">
            {hud.weapons.map((w) => {
              const active = w.slot === hud.activeSlot;
              return (
                <button
                  key={w.id}
                  type="button"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={() => onSelectWeaponSlot(w.slot)}
                  className={`pointer-events-auto px-1.5 py-1 rounded text-[11px] font-mono-tabular flex items-center justify-between gap-1 whitespace-nowrap cursor-pointer transition-colors ${
                    active
                      ? 'bg-amber-500/20 border border-amber-500/80 text-amber-300'
                      : 'bg-slate-800/60 border border-slate-800 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                  }`}
                  title={`Switch to ${w.shortName} [${w.slot}]`}
                >
                  <span>
                    {w.slot} {w.shortName}
                  </span>
                  <span>{w.mag}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
