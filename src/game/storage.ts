import { MISSION_ORDER } from './config';
import { GameSettings, MissionId, MissionRank, MissionRecord, PlayerProfile } from './types';

const PROFILE_KEY = 'iron_sector_profile_v1';
const SETTINGS_KEY = 'iron_sector_settings_v1';

const RANK_PRIORITY: Record<MissionRank, number> = {
  S: 4,
  A: 3,
  B: 2,
  C: 1,
};

export const DEFAULT_SETTINGS: GameSettings = {
  masterVolume: 0.75,
  sfxVolume: 0.85,
  muted: false,
  screenShake: true,
  showDamageNumbers: true,
  reducedParticles: false,
  showMiniMapByDefault: true,
  cameraLookAhead: 'standard',
  autoReload: true,
  crosshairColor: 'amber',
};

function createEmptyProfile(): PlayerProfile {
  return {
    unlockedMissions: ['depot_breach'],
    records: {
      depot_breach: { completed: false, bestScore: 0, bestRank: null, bestTimeSec: null },
      radar_blackout: { completed: false, bestScore: 0, bestRank: null, bestTimeSec: null },
      iron_extraction: { completed: false, bestScore: 0, bestRank: null, bestTimeSec: null },
      convoy_bastion: { completed: false, bestScore: 0, bestRank: null, bestTimeSec: null },
      endless_survival: {
        completed: false,
        bestScore: 0,
        bestRank: null,
        bestTimeSec: null,
        bestWave: 0,
      },
    },
  };
}

export function loadProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return createEmptyProfile();
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    const base = createEmptyProfile();
    const unlocked: MissionId[] = Array.isArray(parsed.unlockedMissions)
      ? parsed.unlockedMissions.filter((id): id is MissionId =>
          MISSION_ORDER.includes(id as MissionId)
        )
      : ['depot_breach'];
    if (!unlocked.includes('depot_breach')) unlocked.unshift('depot_breach');

    const records = { ...base.records };
    if (parsed.records) {
      for (const id of MISSION_ORDER) {
        if (parsed.records[id]) {
          records[id] = { ...base.records[id], ...parsed.records[id] };
        }
      }
    }
    return { unlockedMissions: unlocked, records };
  } catch {
    return createEmptyProfile();
  }
}

export function saveProfile(profile: PlayerProfile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function recordMissionResult(
  profile: PlayerProfile,
  params: {
    missionId: MissionId;
    victory: boolean;
    score: number;
    rank: MissionRank;
    elapsedSec: number;
    waveReached: number;
  }
): { updated: PlayerProfile; isNewBest: boolean; unlockedNextMission: MissionId | null } {
  const { missionId, victory, score, rank, elapsedSec, waveReached } = params;
  const prev: MissionRecord = profile.records[missionId] ?? {
    completed: false,
    bestScore: 0,
    bestRank: null,
    bestTimeSec: null,
  };

  const isNewBest = score > prev.bestScore;
  const bestScore = Math.max(prev.bestScore, score);
  const bestWave = Math.max(prev.bestWave ?? 0, waveReached);

  let bestRank = prev.bestRank;
  if (victory) {
    if (!bestRank || RANK_PRIORITY[rank] > RANK_PRIORITY[bestRank]) {
      bestRank = rank;
    }
  }

  let bestTimeSec = prev.bestTimeSec;
  if (victory) {
    bestTimeSec = bestTimeSec === null ? elapsedSec : Math.min(bestTimeSec, elapsedSec);
  }

  const unlockedSet = new Set<MissionId>(profile.unlockedMissions);
  let unlockedNextMission: MissionId | null = null;

  if (victory) {
    const idx = MISSION_ORDER.indexOf(missionId);
    if (idx >= 0 && idx + 1 < MISSION_ORDER.length) {
      const nextId = MISSION_ORDER[idx + 1];
      if (!unlockedSet.has(nextId)) {
        unlockedSet.add(nextId);
        unlockedNextMission = nextId;
      }
    }
  }

  const updated: PlayerProfile = {
    unlockedMissions: Array.from(unlockedSet),
    records: {
      ...profile.records,
      [missionId]: {
        completed: prev.completed || victory,
        bestScore,
        bestRank,
        bestTimeSec,
        bestWave,
      },
    },
  };

  saveProfile(updated);
  return { updated, isNewBest, unlockedNextMission };
}

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      masterVolume:
        typeof parsed.masterVolume === 'number'
          ? parsed.masterVolume
          : DEFAULT_SETTINGS.masterVolume,
      sfxVolume:
        typeof parsed.sfxVolume === 'number'
          ? parsed.sfxVolume
          : DEFAULT_SETTINGS.sfxVolume,
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : DEFAULT_SETTINGS.muted,
      screenShake:
        typeof parsed.screenShake === 'boolean'
          ? parsed.screenShake
          : DEFAULT_SETTINGS.screenShake,
      showDamageNumbers:
        typeof parsed.showDamageNumbers === 'boolean'
          ? parsed.showDamageNumbers
          : DEFAULT_SETTINGS.showDamageNumbers,
      reducedParticles:
        typeof parsed.reducedParticles === 'boolean'
          ? parsed.reducedParticles
          : DEFAULT_SETTINGS.reducedParticles,
      showMiniMapByDefault:
        typeof parsed.showMiniMapByDefault === 'boolean'
          ? parsed.showMiniMapByDefault
          : DEFAULT_SETTINGS.showMiniMapByDefault,
      cameraLookAhead:
        parsed.cameraLookAhead === 'compact' ? 'compact' : DEFAULT_SETTINGS.cameraLookAhead,
      autoReload:
        typeof parsed.autoReload === 'boolean'
          ? parsed.autoReload
          : DEFAULT_SETTINGS.autoReload,
      crosshairColor:
        parsed.crosshairColor === 'emerald' || parsed.crosshairColor === 'white'
          ? parsed.crosshairColor
          : DEFAULT_SETTINGS.crosshairColor,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors cleanly
  }
}

export function resetProfileProgress(): PlayerProfile {
  const empty = createEmptyProfile();
  saveProfile(empty);
  return empty;
}
