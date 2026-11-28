import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { GameHUD } from './components/GameHUD';
import {
  ExitStandbyScreen,
  MissionEndModal,
  PauseModal,
} from './components/GameOverlays';
import { MainMenu } from './components/MainMenu';
import { MissionSelectScreen } from './components/MissionSelectScreen';
import { SettingsScreen } from './components/SettingsScreen';
import { MISSION_ORDER, MISSIONS } from './game/config';
import { GameEngine } from './game/engine';
import {
  DEFAULT_SETTINGS,
  loadProfile,
  loadSettings,
  recordMissionResult,
  resetProfileProgress,
  saveSettings,
} from './game/storage';
import {
  CombatNotification,
  GameScreenState,
  GameSettings,
  HudSnapshot,
  MissionId,
  MissionSummary,
  PlayerProfile,
} from './game/types';

function pickInitialMission(profile: PlayerProfile): MissionId {
  const nextUncompleted = MISSION_ORDER.find(
    (id) => profile.unlockedMissions.includes(id) && !profile.records[id]?.completed
  );
  if (nextUncompleted) return nextUncompleted;
  const lastUnlocked =
    profile.unlockedMissions[profile.unlockedMissions.length - 1] ?? 'depot_breach';
  return lastUnlocked;
}

export default function App() {
  const [profile, setProfile] = useState<PlayerProfile>(() => loadProfile());
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [screen, setScreen] = useState<GameScreenState>('MAIN_MENU');
  const [settingsReturnTo, setSettingsReturnTo] = useState<'MAIN_MENU' | 'PAUSED'>('MAIN_MENU');
  const [selectedMission, setSelectedMission] = useState<MissionId>(() =>
    pickInitialMission(loadProfile())
  );
  const [activeMission, setActiveMission] = useState<MissionId>(() =>
    pickInitialMission(loadProfile())
  );

  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [summary, setSummary] = useState<MissionSummary | null>(null);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<CombatNotification[]>([]);
  const [showMiniMap, setShowMiniMap] = useState<boolean>(() => settings.showMiniMapByDefault);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const screenRef = useRef<GameScreenState>(screen);
  const settingsReturnToRef = useRef<'MAIN_MENU' | 'PAUSED'>(settingsReturnTo);
  const bannerTimerRef = useRef<number | null>(null);
  const notificationTimersRef = useRef<Record<string, number>>({});

  screenRef.current = screen;
  settingsReturnToRef.current = settingsReturnTo;

  const inGame =
    screen === 'PLAYING' ||
    screen === 'PAUSED' ||
    screen === 'MISSION_COMPLETE' ||
    screen === 'GAME_OVER' ||
    (screen === 'SETTINGS' && settingsReturnTo === 'PAUSED');

  const triggerBanner = useCallback((msg: string) => {
    setBannerMessage(msg);
    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
    }
    bannerTimerRef.current = window.setTimeout(() => {
      setBannerMessage(null);
    }, 3200);
  }, []);

  const clearAllNotifications = useCallback(() => {
    for (const timerId of Object.values(notificationTimersRef.current)) {
      window.clearTimeout(timerId);
    }
    notificationTimersRef.current = {};
    setNotifications([]);
  }, []);

  const pushCombatNotification = useCallback((note: CombatNotification) => {
    setNotifications((prev) => [...prev.slice(-2), note]);
    const timeoutMs = note.kind === 'wave' || note.kind === 'mission' ? 2800 : 2100;
    const timer = window.setTimeout(() => {
      setNotifications((prev) => prev.filter((item) => item.id !== note.id));
      delete notificationTimersRef.current[note.id];
    }, timeoutMs);
    notificationTimersRef.current[note.id] = timer;
  }, []);

  // Initialize / tear down GameEngine whenever entering or leaving active gameplay
  useEffect(() => {
    if (!inGame) {
      if (engineRef.current) {
        engineRef.current.destroy();
        engineRef.current = null;
      }
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new GameEngine(canvas, settings, {
      onHudUpdate: (snapshot) => setHud(snapshot),
      onBannerEvent: (msg) => triggerBanner(msg),
      onCombatNotification: (note) => pushCombatNotification(note),
      onPauseToggle: () => {
        if (
          screenRef.current === 'SETTINGS' &&
          settingsReturnToRef.current === 'PAUSED'
        ) {
          setScreen('PAUSED');
          return;
        }
        if (screenRef.current === 'PLAYING') {
          engine.setPaused(true);
          setScreen('PAUSED');
        } else if (screenRef.current === 'PAUSED') {
          engine.setPaused(false);
          setScreen('PLAYING');
        }
      },
      onMiniMapToggle: () => {
        setShowMiniMap((prev) => !prev);
      },
      onMissionEnd: (rawSummary) => {
        setProfile((prevProfile) => {
          const { updated, isNewBest, unlockedNextMission } = recordMissionResult(
            prevProfile,
            {
              missionId: rawSummary.missionId,
              victory: rawSummary.victory,
              score: rawSummary.score,
              rank: rawSummary.rank,
              elapsedSec: rawSummary.elapsedSec,
              waveReached: rawSummary.waveReached,
            }
          );
          setSummary({
            ...rawSummary,
            isNewBest,
            unlockedNextMission,
          });
          return updated;
        });
        setScreen(rawSummary.victory ? 'MISSION_COMPLETE' : 'GAME_OVER');
      },
    });

    engineRef.current = engine;
    engine.startMission(activeMission);

    return () => {
      engine.destroy();
      engineRef.current = null;
    };
    // Only recreate engine when activeMission changes or entering/exiting active gameplay
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeMission, inGame]);

  // Keep engine settings synced cleanly
  useEffect(() => {
    saveSettings(settings);
    if (engineRef.current) {
      engineRef.current.updateSettings(settings);
    }
  }, [settings]);

  // ESC navigation for out-of-game screens
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (
        screenRef.current === 'MISSION_SELECT' ||
        screenRef.current === 'EXIT_STANDBY' ||
        (screenRef.current === 'SETTINGS' && settingsReturnToRef.current === 'MAIN_MENU')
      ) {
        setScreen('MAIN_MENU');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    return () => {
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
      for (const timerId of Object.values(notificationTimersRef.current)) {
        window.clearTimeout(timerId);
      }
    };
  }, []);

  const handleStartMission = useCallback(
    (missionId: MissionId) => {
      setSummary(null);
      setBannerMessage(null);
      clearAllNotifications();
      setShowMiniMap(settings.showMiniMapByDefault);
      setActiveMission(missionId);
      setSelectedMission(missionId);
      setScreen('PLAYING');
    },
    [clearAllNotifications, settings.showMiniMapByDefault]
  );

  const handlePlayFromMenu = useCallback(() => {
    const playable = profile.unlockedMissions.includes(selectedMission)
      ? selectedMission
      : 'depot_breach';
    handleStartMission(playable);
  }, [handleStartMission, profile.unlockedMissions, selectedMission]);

  const handleRestartMission = useCallback(() => {
    setSummary(null);
    setBannerMessage(null);
    clearAllNotifications();
    setShowMiniMap(settings.showMiniMapByDefault);
    setScreen('PLAYING');
    if (engineRef.current) {
      engineRef.current.startMission(activeMission);
    }
  }, [activeMission, clearAllNotifications, settings.showMiniMapByDefault]);

  const handleResume = useCallback(() => {
    if (engineRef.current) {
      engineRef.current.setPaused(false);
    }
    setScreen('PLAYING');
  }, []);

  const handlePauseFromHud = useCallback(() => {
    if (screen === 'PLAYING' && engineRef.current) {
      engineRef.current.setPaused(true);
      setScreen('PAUSED');
    }
  }, [screen]);

  const handleReturnToMenu = useCallback(() => {
    setSummary(null);
    setBannerMessage(null);
    clearAllNotifications();
    if (engineRef.current) {
      engineRef.current.destroy();
      engineRef.current = null;
    }
    setScreen('MAIN_MENU');
  }, [clearAllNotifications]);

  const handleResetSettings = useCallback(() => {
    setSettings({ ...DEFAULT_SETTINGS });
  }, []);

  const handleResetProgress = useCallback(() => {
    const empty = resetProfileProgress();
    setProfile(empty);
    setSelectedMission('depot_breach');
  }, []);

  const playTargetId = profile.unlockedMissions.includes(selectedMission)
    ? selectedMission
    : 'depot_breach';

  return (
    <div className="w-full min-h-screen bg-[#0f1419] text-slate-100 overflow-x-hidden">
      <AnimatePresence mode="wait">
        {screen === 'MAIN_MENU' && (
          <motion.div
            key="main-menu"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
          >
            <MainMenu
              activeMission={MISSIONS[playTargetId]}
              onPlay={handlePlayFromMenu}
              onOpenMissions={() => setScreen('MISSION_SELECT')}
              onOpenSettings={() => {
                setSettingsReturnTo('MAIN_MENU');
                setScreen('SETTINGS');
              }}
              onExit={() => setScreen('EXIT_STANDBY')}
            />
          </motion.div>
        )}

        {screen === 'MISSION_SELECT' && (
          <motion.div
            key="mission-select"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
          >
            <MissionSelectScreen
              profile={profile}
              selectedMission={selectedMission}
              onSelectMission={setSelectedMission}
              onDeployMission={handleStartMission}
              onBack={() => setScreen('MAIN_MENU')}
            />
          </motion.div>
        )}

        {screen === 'SETTINGS' && settingsReturnTo === 'MAIN_MENU' && (
          <motion.div
            key="settings-menu"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
          >
            <SettingsScreen
              settings={settings}
              onChange={setSettings}
              onResetDefaults={handleResetSettings}
              onResetProgress={handleResetProgress}
              returnTarget="MAIN_MENU"
              onBack={() => setScreen('MAIN_MENU')}
            />
          </motion.div>
        )}

        {screen === 'EXIT_STANDBY' && (
          <motion.div
            key="exit-standby"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
          >
            <ExitStandbyScreen onReturnToMenu={() => setScreen('MAIN_MENU')} />
          </motion.div>
        )}
      </AnimatePresence>

      {inGame && (
        <div className="relative w-screen h-screen overflow-hidden bg-[#0c1015] select-none">
          <canvas
            ref={canvasRef}
            className={`block w-full h-full ${screen === 'PLAYING' ? 'game-canvas-cursor' : ''}`}
          />

          {hud && (
            <GameHUD
              hud={hud}
              bannerMessage={bannerMessage}
              notifications={notifications}
              showMiniMap={showMiniMap}
              onToggleMiniMap={() => setShowMiniMap((prev) => !prev)}
              onPauseClick={handlePauseFromHud}
              onSelectWeaponSlot={(slot) => engineRef.current?.selectWeaponSlot(slot)}
            />
          )}

          {screen === 'PAUSED' && (
            <PauseModal
              missionTitle={MISSIONS[activeMission].title}
              onContinue={handleResume}
              onRestart={handleRestartMission}
              onOpenSettings={() => {
                setSettingsReturnTo('PAUSED');
                setScreen('SETTINGS');
              }}
              onReturnToMenu={handleReturnToMenu}
            />
          )}

          {screen === 'SETTINGS' && settingsReturnTo === 'PAUSED' && (
            <div className="fixed inset-0 z-50 overflow-y-auto bg-[#0f1419]/95 backdrop-blur-xs">
              <SettingsScreen
                settings={settings}
                onChange={setSettings}
                onResetDefaults={handleResetSettings}
                onResetProgress={handleResetProgress}
                returnTarget="PAUSED"
                onBack={() => setScreen('PAUSED')}
                onContinue={handleResume}
              />
            </div>
          )}

          {(screen === 'MISSION_COMPLETE' || screen === 'GAME_OVER') && summary && (
            <MissionEndModal
              summary={summary}
              onNextMission={(nextId) => handleStartMission(nextId)}
              onRestart={handleRestartMission}
              onReturnToMenu={handleReturnToMenu}
            />
          )}
        </div>
      )}
    </div>
  );
}
