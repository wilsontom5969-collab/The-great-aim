export const SAVE_STORAGE_KEY = 'the_great_aim_save_v1';
export const PREFS_STORAGE_KEY = 'the_great_aim_prefs_v1';
export const SAVE_VERSION = 1;
export const PREFS_VERSION = 1;
export const MAX_GAME_LEVEL = 23;

export interface CharacterOption {
  id: string;
  name: string;
  previewSrc: string;
  textureSrc: string;
  waistY: number;
  bendTopY: number;
  bendBottomY: number;
  pelvisX: number;
  pelvisY: number;
}

export const CHARACTER_CATALOG: CharacterOption[] = [
  {
    id: 'character01',
    name: 'Character 1',
    previewSrc: '/characters/character01-preview.png',
    textureSrc: '/characters/character01-hq.png',
    waistY: 780,
    bendTopY: 660,
    bendBottomY: 805,
    pelvisX: 682,
    pelvisY: 794,
  },
  {
    id: 'character02',
    name: 'Character 2',
    previewSrc: '/characters/character02-preview.png',
    textureSrc: '/characters/character02-hq.png',
    waistY: 775,
    bendTopY: 655,
    bendBottomY: 805,
    pelvisX: 689,
    pelvisY: 836,
  },
  {
    id: 'character03',
    name: 'Character 3',
    previewSrc: '/characters/character03-preview.png',
    textureSrc: '/characters/character03-hq.png',
    waistY: 775,
    bendTopY: 655,
    bendBottomY: 810,
    pelvisX: 758,
    pelvisY: 876,
  },
  {
    id: 'character04',
    name: 'Character 4',
    previewSrc: '/characters/character04-preview.png',
    textureSrc: '/characters/character04-hq.png',
    waistY: 775,
    bendTopY: 655,
    bendBottomY: 810,
    pelvisX: 681,
    pelvisY: 862,
  },
  {
    id: 'character05',
    name: 'Character 5',
    previewSrc: '/characters/character05-preview.png',
    textureSrc: '/characters/character05-hq.png',
    waistY: 775,
    bendTopY: 655,
    bendBottomY: 805,
    pelvisX: 680,
    pelvisY: 737,
  },
];

export interface PlayerPreferences {
  version: number;
  masterVolume: number;
  sfxVolume: number;
  muted: boolean;
  characterId: string;
}

export const DEFAULT_PREFERENCES: PlayerPreferences = {
  version: PREFS_VERSION,
  masterVolume: 0.85,
  sfxVolume: 1,
  muted: false,
  characterId: 'character01',
};

export type SavedStatus =
  | 'ready'
  | 'hit'
  | 'miss'
  | 'bladder_timeout'
  | 'completed';

export interface SavedLayoutSnapshot {
  level: number;
  characterX: number;
  characterGroundY: number;
  targetX: number;
  targetY: number;
  flexibleCharacter: boolean;
  flipBackgroundX: boolean;
  minBodyAngle: number;
  maxBodyAngle: number;
  initialBodyAngle: number;
}

export interface SavedAttemptState {
  bodyAngle: number;
  pressure: number;
  bladderRemainingMs: number;
  bladderStarted: boolean;
  levelAttemptCount: number;
  wasEmitting: boolean;
}

export interface SavedGameSettings {
  consecutiveFails: number;
  perfectBeastUsed: boolean;
}

export interface SavedGameState {
  version: number;
  currentLevel: number;
  completedLevels: number[];
  unlockedLevels: number[];
  introCompleted: boolean;
  status: SavedStatus;
  layoutSnapshot: SavedLayoutSnapshot | null;
  attemptState: SavedAttemptState | null;
  settings: SavedGameSettings;
  updatedAt: number;
}

const VALID_STATUSES: ReadonlySet<SavedStatus> = new Set([
  'ready',
  'hit',
  'miss',
  'bladder_timeout',
  'completed',
]);

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function sanitizeLevelList(list: unknown, ensureOne: boolean): number[] {
  const result = new Set<number>();
  if (ensureOne) result.add(1);
  if (Array.isArray(list)) {
    for (const item of list) {
      if (
        typeof item === 'number' &&
        Number.isInteger(item) &&
        item >= 1 &&
        item <= MAX_GAME_LEVEL
      ) {
        result.add(item);
      }
    }
  }
  return Array.from(result).sort((a, b) => a - b);
}

function sanitizeLayoutSnapshot(
  raw: unknown,
  expectedLevel: number
): SavedLayoutSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (
    obj.level !== expectedLevel ||
    !isFiniteNumber(obj.characterX) ||
    !isFiniteNumber(obj.characterGroundY) ||
    !isFiniteNumber(obj.targetX) ||
    !isFiniteNumber(obj.targetY) ||
    !isFiniteNumber(obj.minBodyAngle) ||
    !isFiniteNumber(obj.maxBodyAngle) ||
    !isFiniteNumber(obj.initialBodyAngle)
  ) {
    return null;
  }

  return {
    level: expectedLevel,
    characterX: obj.characterX,
    characterGroundY: obj.characterGroundY,
    targetX: obj.targetX,
    targetY: obj.targetY,
    flexibleCharacter: Boolean(obj.flexibleCharacter),
    flipBackgroundX: Boolean(obj.flipBackgroundX),
    minBodyAngle: obj.minBodyAngle,
    maxBodyAngle: obj.maxBodyAngle,
    initialBodyAngle: obj.initialBodyAngle,
  };
}

function sanitizeAttemptState(raw: unknown): SavedAttemptState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (
    !isFiniteNumber(obj.bodyAngle) ||
    !isFiniteNumber(obj.pressure) ||
    !isFiniteNumber(obj.bladderRemainingMs)
  ) {
    return null;
  }

  return {
    bodyAngle: obj.bodyAngle,
    pressure: Math.max(0.1, obj.pressure),
    bladderRemainingMs: Math.max(0, Math.min(50000, obj.bladderRemainingMs)),
    bladderStarted: Boolean(obj.bladderStarted),
    levelAttemptCount:
      typeof obj.levelAttemptCount === 'number' &&
      Number.isInteger(obj.levelAttemptCount) &&
      obj.levelAttemptCount >= 0
        ? obj.levelAttemptCount
        : 0,
    wasEmitting: Boolean(obj.wasEmitting),
  };
}

/**
 * Safely loads and validates saved game progress from LocalStorage.
 * Returns null if missing, corrupted, incompatible, or LocalStorage is unavailable.
 */
export function loadSavedGame(): SavedGameState | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null;
    }

    const raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== 'object') return null;

    if (parsed.version !== SAVE_VERSION) {
      return null;
    }

    const currentLevel = parsed.currentLevel;
    if (
      typeof currentLevel !== 'number' ||
      !Number.isInteger(currentLevel) ||
      currentLevel < 1 ||
      currentLevel > MAX_GAME_LEVEL
    ) {
      return null;
    }

    const rawStatus = parsed.status;
    const status: SavedStatus =
      typeof rawStatus === 'string' && VALID_STATUSES.has(rawStatus as SavedStatus)
        ? (rawStatus as SavedStatus)
        : 'ready';

    const completedLevels = sanitizeLevelList(parsed.completedLevels, false);
    const unlockedLevels = sanitizeLevelList(parsed.unlockedLevels, true);
    if (!unlockedLevels.includes(currentLevel)) {
      unlockedLevels.push(currentLevel);
      unlockedLevels.sort((a, b) => a - b);
    }

    const rawSettings =
      parsed.settings && typeof parsed.settings === 'object'
        ? (parsed.settings as Record<string, unknown>)
        : {};

    return {
      version: SAVE_VERSION,
      currentLevel,
      completedLevels,
      unlockedLevels,
      introCompleted: Boolean(parsed.introCompleted),
      status,
      layoutSnapshot: sanitizeLayoutSnapshot(parsed.layoutSnapshot, currentLevel),
      attemptState: sanitizeAttemptState(parsed.attemptState),
      settings: {
        consecutiveFails:
          typeof rawSettings.consecutiveFails === 'number' &&
          Number.isInteger(rawSettings.consecutiveFails) &&
          rawSettings.consecutiveFails >= 0
            ? rawSettings.consecutiveFails
            : 0,
        perfectBeastUsed: Boolean(rawSettings.perfectBeastUsed),
      },
      updatedAt: isFiniteNumber(parsed.updatedAt) ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

/**
 * Safely persists game progress to LocalStorage.
 * Never throws if storage is full or disabled.
 */
export function saveGameState(state: SavedGameState): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return false;
    }
    window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

/**
 * Permanently removes saved game progress from LocalStorage.
 */
export function clearSavedGame(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return false;
    }
    window.localStorage.removeItem(SAVE_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

/**
 * Safely loads and validates player audio & character preferences.
 * Kept separate from level progress so resetting progress never erases preferences.
 */
export function loadPreferences(): PlayerPreferences {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...DEFAULT_PREFERENCES };
    }

    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };

    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== 'object' || parsed.version !== PREFS_VERSION) {
      return { ...DEFAULT_PREFERENCES };
    }

    const masterVolume = isFiniteNumber(parsed.masterVolume)
      ? Math.max(0, Math.min(1, parsed.masterVolume))
      : DEFAULT_PREFERENCES.masterVolume;

    const sfxVolume = isFiniteNumber(parsed.sfxVolume)
      ? Math.max(0, Math.min(1, parsed.sfxVolume))
      : DEFAULT_PREFERENCES.sfxVolume;

    const validCharIds = new Set(CHARACTER_CATALOG.map((c) => c.id));
    const characterId =
      typeof parsed.characterId === 'string' && validCharIds.has(parsed.characterId)
        ? parsed.characterId
        : DEFAULT_PREFERENCES.characterId;

    return {
      version: PREFS_VERSION,
      masterVolume,
      sfxVolume,
      muted: Boolean(parsed.muted),
      characterId,
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

/**
 * Safely persists player preferences to LocalStorage.
 */
export function savePreferences(prefs: PlayerPreferences): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return false;
    }
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
    return true;
  } catch {
    return false;
  }
}
