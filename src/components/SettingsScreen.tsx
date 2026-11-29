import { useState } from 'react';
import {
  ArrowLeft,
  Gamepad2,
  Keyboard,
  Monitor,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { WEAPON_SLOTS, WEAPONS } from '../game/config';
import { CrosshairColor, GameSettings } from '../game/types';
import { WeaponGlyph } from './WeaponVisuals';

type SettingsTab = 'audio' | 'graphics' | 'controls' | 'gameplay';

interface SettingsScreenProps {
  settings: GameSettings;
  onChange: (updated: GameSettings) => void;
  onResetDefaults: () => void;
  onResetProgress: () => void;
  returnTarget: 'MAIN_MENU' | 'PAUSED';
  onBack: () => void;
  onContinue?: () => void;
}

const CONTROL_ROWS: [string, string][] = [
  ['W / A / S / D', 'Move operative (8-directional)'],
  ['Mouse Move', 'Aim weapon & camera look-ahead'],
  ['Left Click', 'Fire active weapon'],
  ['Right Click', 'Aim Down Sights (ADS zoom & accuracy)'],
  ['Shift', 'Tactical sprint (uses stamina)'],
  ['R', 'Reload active weapon'],
  ['1 / 2 / 3 / 4', 'Select Rifle / Shotgun / Pistol / SMG (or Mouse Wheel)'],
  ['E', 'Hack terminal, plant charge, repair core, collect'],
  ['Hold / Release G', 'Aim grenade arc & throw frag (Right Click cancels)'],
  ['F', 'Fire tactical flare toward cursor (illuminates dark zones)'],
  ['M', 'Toggle tactical mini-map'],
  ['ESC', 'Pause / resume mission'],
];

const RETICLE_OPTIONS: { id: CrosshairColor; label: string; swatch: string }[] = [
  { id: 'amber', label: 'Amber', swatch: 'bg-amber-400' },
  { id: 'emerald', label: 'Emerald', swatch: 'bg-emerald-400' },
  { id: 'white', label: 'White', swatch: 'bg-slate-100' },
];

export function SettingsScreen({
  settings,
  onChange,
  onResetDefaults,
  onResetProgress,
  returnTarget,
  onBack,
  onContinue,
}: SettingsScreenProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('audio');
  const [confirmProgressReset, setConfirmProgressReset] = useState(false);

  const tabs: { id: SettingsTab; label: string; icon: typeof Volume2 }[] = [
    { id: 'audio', label: 'Audio', icon: Volume2 },
    { id: 'graphics', label: 'Graphics', icon: Monitor },
    { id: 'controls', label: 'Controls', icon: Keyboard },
    { id: 'gameplay', label: 'Gameplay', icon: Gamepad2 },
  ];

  return (
    <div className="min-h-screen w-full bg-[#0f1419] text-slate-100 flex flex-col">
      {/* Header Bar */}
      <header className="w-full max-w-4xl mx-auto px-6 py-5 flex items-center justify-between gap-4 border-b border-slate-800/80">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-2 px-3.5 py-2 rounded-md bg-slate-800/90 border border-slate-700 text-sm font-medium text-slate-200 hover:border-amber-500/80 hover:text-amber-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-wide text-slate-50 uppercase leading-none">
            Settings
          </h1>
        </div>

        {returnTarget === 'PAUSED' && onContinue && (
          <button
            type="button"
            onClick={onContinue}
            className="flex items-center gap-2 px-4 py-2 rounded-md bg-amber-500 text-slate-950 font-semibold text-sm hover:bg-amber-400 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Continue</span>
          </button>
        )}
      </header>

      {/* Main Container */}
      <main className="flex-1 w-full max-w-4xl mx-auto px-6 py-8 flex flex-col gap-6">
        {/* Category Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-[#141a21] border border-slate-800 rounded-lg p-1.5">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`py-2.5 px-3 rounded-md text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                  selected
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-slate-50 hover:bg-slate-800/70'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Category Panel */}
        <section className="bg-[#151c24] border border-slate-800 rounded-lg p-6 flex flex-col gap-6">
          {activeTab === 'audio' && (
            <div className="flex flex-col gap-5">
              <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
                <div>
                  <h2 className="text-base font-semibold text-slate-100">Audio Output</h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Enable or mute all tactical weapon and impact sound effects.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onChange({ ...settings, muted: !settings.muted })}
                  className={`px-3.5 py-2 rounded-md border text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    settings.muted
                      ? 'bg-red-950/60 border-red-700 text-red-300'
                      : 'bg-emerald-950/50 border-emerald-700/80 text-emerald-300'
                  }`}
                >
                  {settings.muted ? (
                    <VolumeX className="w-4 h-4" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                  <span>{settings.muted ? 'Muted' : 'Enabled'}</span>
                </button>
              </div>

              <label className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-slate-200">Master Volume</span>
                  <span className="font-mono-tabular text-amber-400 font-semibold">
                    {Math.round(settings.masterVolume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(settings.masterVolume * 100)}
                  onChange={(e) =>
                    onChange({ ...settings, masterVolume: Number(e.target.value) / 100 })
                  }
                  className="w-full accent-amber-500 cursor-pointer"
                />
              </label>

              <label className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-slate-200">Combat SFX Volume</span>
                  <span className="font-mono-tabular text-amber-400 font-semibold">
                    {Math.round(settings.sfxVolume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(settings.sfxVolume * 100)}
                  onChange={(e) =>
                    onChange({ ...settings, sfxVolume: Number(e.target.value) / 100 })
                  }
                  className="w-full accent-amber-500 cursor-pointer"
                />
              </label>
            </div>
          )}

          {activeTab === 'graphics' && (
            <div className="flex flex-col gap-5">
              <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
                <div>
                  <h2 className="text-base font-semibold text-slate-100">
                    Camera Recoil &amp; Blast Shake
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Subtle camera kick when firing heavy weapons or triggering explosions.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onChange({ ...settings, screenShake: !settings.screenShake })
                  }
                  className={`px-4 py-2 rounded-md border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    settings.screenShake
                      ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                      : 'bg-slate-800 border-slate-700 text-slate-400'
                  }`}
                >
                  {settings.screenShake ? 'On' : 'Off'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
                <div>
                  <h2 className="text-base font-semibold text-slate-100">
                    Floating Damage Numbers
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Display hit damage values above enemies during combat.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      ...settings,
                      showDamageNumbers: !settings.showDamageNumbers,
                    })
                  }
                  className={`px-4 py-2 rounded-md border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    settings.showDamageNumbers
                      ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                      : 'bg-slate-800 border-slate-700 text-slate-400'
                  }`}
                >
                  {settings.showDamageNumbers ? 'On' : 'Off'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
                <div>
                  <h2 className="text-base font-semibold text-slate-100">
                    Reduced Particle Effects
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Lower spark and smoke density for maximum frame stability in late waves.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      ...settings,
                      reducedParticles: !settings.reducedParticles,
                    })
                  }
                  className={`px-4 py-2 rounded-md border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    settings.reducedParticles
                      ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                      : 'bg-slate-800 border-slate-700 text-slate-400'
                  }`}
                >
                  {settings.reducedParticles ? 'On' : 'Off'}
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-100">
                    Aiming Reticle Color
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Choose high-contrast crosshair tint for top-down combat visibility.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {RETICLE_OPTIONS.map((opt) => {
                    const active = settings.crosshairColor === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          onChange({ ...settings, crosshairColor: opt.id })
                        }
                        className={`px-3 py-2 rounded-md border text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-amber-500/15 border-amber-500 text-slate-100'
                            : 'bg-slate-800 border-slate-700 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        <span className={`w-2.5 h-2.5 rounded-xs ${opt.swatch}`} />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'controls' && (
            <div className="flex flex-col gap-6">
              <div className="divide-y divide-slate-800/80 text-sm">
                {CONTROL_ROWS.map(([keyLabel, action]) => (
                  <div
                    key={keyLabel}
                    className="py-2.5 flex items-center justify-between gap-4"
                  >
                    <span className="font-mono-tabular text-xs font-semibold text-amber-400 bg-slate-900 border border-slate-700 px-2.5 py-1 rounded whitespace-nowrap">
                      {keyLabel}
                    </span>
                    <span className="text-slate-300 text-right">{action}</span>
                  </div>
                ))}
              </div>

              <div className="pt-4 border-t border-slate-800/80">
                <p className="text-xs uppercase tracking-wider text-slate-400 font-medium mb-3">
                  Standard Arsenal Loadout
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
                  {WEAPON_SLOTS.map((id) => {
                    const w = WEAPONS[id];
                    return (
                      <div
                        key={id}
                        className="bg-slate-900/80 border border-slate-800 rounded-md p-3 flex flex-col items-center gap-1.5 text-center"
                      >
                        <WeaponGlyph kind={id} className="w-16 h-6 text-amber-400" />
                        <span className="text-xs font-medium text-slate-200">
                          {w.slot}. {w.shortName}
                        </span>
                      </div>
                    );
                  })}
                  <div className="bg-slate-900/80 border border-slate-800 rounded-md p-3 flex flex-col items-center gap-1.5 text-center">
                    <WeaponGlyph kind="grenade" className="w-8 h-6 text-orange-400" />
                    <span className="text-xs font-medium text-slate-200">G. Frag</span>
                  </div>
                  <div className="bg-slate-900/80 border border-slate-800 rounded-md p-3 flex flex-col items-center gap-1.5 text-center">
                    <WeaponGlyph kind="flare" className="w-8 h-6 text-rose-400" />
                    <span className="text-xs font-medium text-slate-200">F. Flare</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'gameplay' && (
            <div className="flex flex-col gap-5">
              <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
                <div>
                  <h2 className="text-base font-semibold text-slate-100">
                    Show Mini-Map by Default
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Display the sector radar at mission start (can always toggle with M).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      ...settings,
                      showMiniMapByDefault: !settings.showMiniMapByDefault,
                    })
                  }
                  className={`px-4 py-2 rounded-md border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    settings.showMiniMapByDefault
                      ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                      : 'bg-slate-800 border-slate-700 text-slate-400'
                  }`}
                >
                  {settings.showMiniMapByDefault ? 'On' : 'Off'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
                <div>
                  <h2 className="text-base font-semibold text-slate-100">
                    Auto-Reload on Empty
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Automatically begin reloading when firing the final round in a magazine.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onChange({ ...settings, autoReload: !settings.autoReload })
                  }
                  className={`px-4 py-2 rounded-md border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    settings.autoReload
                      ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                      : 'bg-slate-800 border-slate-700 text-slate-400'
                  }`}
                >
                  {settings.autoReload ? 'On' : 'Off'}
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
                <div>
                  <h2 className="text-base font-semibold text-slate-100">
                    Camera Look-Ahead
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Controls how far the tactical camera pans toward your aiming cursor.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {(['standard', 'compact'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => onChange({ ...settings, cameraLookAhead: mode })}
                      className={`px-3.5 py-2 rounded-md border text-xs font-medium capitalize transition-colors cursor-pointer whitespace-nowrap ${
                        settings.cameraLookAhead === mode
                          ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                          : 'bg-slate-800 border-slate-700 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-100">
                    Campaign Progress
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Clear unlocked sectors, best ranks, and saved high scores.
                  </p>
                </div>

                {!confirmProgressReset ? (
                  <button
                    type="button"
                    onClick={() => setConfirmProgressReset(true)}
                    className="px-3.5 py-2 rounded-md border border-slate-700 bg-slate-800 text-xs font-medium text-slate-300 hover:border-red-500/70 hover:text-red-300 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Reset Campaign Progress
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-red-400 font-medium">
                      Clear all scores?
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onResetProgress();
                        setConfirmProgressReset(false);
                      }}
                      className="px-3 py-1.5 rounded-md bg-red-600 text-white text-xs font-semibold hover:bg-red-500 transition-colors cursor-pointer"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmProgressReset(false)}
                      className="px-3 py-1.5 rounded-md bg-slate-700 text-slate-200 text-xs font-medium hover:bg-slate-600 transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Bottom Actions */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
          <button
            type="button"
            onClick={onResetDefaults}
            className="flex items-center gap-2 px-4 py-2.5 rounded-md bg-slate-800/90 border border-slate-700 text-sm font-medium text-slate-300 hover:border-amber-500/80 hover:text-amber-300 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Reset to Default</span>
          </button>

          <button
            type="button"
            onClick={onBack}
            className="px-6 py-2.5 rounded-md bg-amber-500 text-slate-950 font-semibold text-sm hover:bg-amber-400 transition-colors cursor-pointer whitespace-nowrap"
          >
            {returnTarget === 'PAUSED' ? 'Back to Pause Menu' : 'Done'}
          </button>
        </div>
      </main>
    </div>
  );
}
