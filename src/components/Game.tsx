import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Phaser from 'phaser';
import { Maximize2, Minimize2, Settings, Volume2, VolumeX, X } from 'lucide-react';
import { GameScene, getLevelAngleRange } from '../game/scenes/GameScene';
import { sfxManager } from '../game/audio/sfxManager';
import {
  CHARACTER_CATALOG,
  clearSavedGame,
  loadPreferences,
  loadSavedGame,
  PREFS_VERSION,
  SAVE_VERSION,
  saveGameState,
  savePreferences,
  type PlayerPreferences,
  type SavedGameState,
} from '../game/storage/saveSystem';

type Status = 'ready' | 'hit' | 'miss' | 'bladder_timeout' | 'completed';
type IntroStep = 'enter' | 'how_to_play' | 'ready_to_play' | 'playing';

const MAX_LEVEL = 23;

const BLADDER_FAILURE_MESSAGES = [
  'YOUR BLADDER RAN OUT OF BATTERY.',
  "YOUR BLADDER'S SUBSCRIPTION HAS EXPIRED.",
  'YOUR PISS HAD A DEADLINE. YOU MISSED IT.',
  'YOUR BLADDER CLOCKED OUT.',
  'BLADDER EMERGENCY. ZERO EXECUTION.',
];

const AIM_FAILURE_MESSAGES = [
  'WHAT THE ACTUAL PISS WAS THAT?',
  'AIM WITH YOUR EYES OPEN.',
  'YOU FAILED AT PISSING.',
  'BRO, THIS IS NOT A WATER PARK.',
  'YOU MISSED THE ONLY HOLE THAT MATTERED.',
  'YOU HAD ONE JOB.',
  'PISS POOR PERFORMANCE.',
];

const WORST_PISSER_MESSAGE = 'WORST PISSER OF THE YEAR.';

const NORMAL_VICTORY_MESSAGES = [
  'YOU PISSED LIKE A PROFESSIONAL.',
  'FLOOR IS STILL A VIRGIN.',
  'YOU CAME. YOU AIMED. YOU CONQUERED.',
];

const PERFECT_VICTORY_MESSAGE = 'NOT A DROP WASTED. WHAT A BEAST.';

const CONTROL_INSTRUCTION =
  'Move the body to adjust the angle. Adjust the arrow to control the pressure.';

const CONFETTI_PIECES = [
  { left: '10%', delay: '0s', kind: 'tp', rot: '-14deg' },
  { left: '20%', delay: '0.2s', kind: 'splash', rot: '12deg' },
  { left: '30%', delay: '0.1s', kind: 'star', rot: '-8deg' },
  { left: '42%', delay: '0.35s', kind: 'tp', rot: '18deg' },
  { left: '54%', delay: '0.15s', kind: 'star', rot: '-16deg' },
  { left: '66%', delay: '0.28s', kind: 'splash', rot: '10deg' },
  { left: '78%', delay: '0.05s', kind: 'tp', rot: '-12deg' },
  { left: '88%', delay: '0.22s', kind: 'star', rot: '15deg' },
];

const FINAL_CONFETTI_PIECES = [
  ...CONFETTI_PIECES,
  { left: '5%', delay: '0.3s', kind: 'star', rot: '22deg' },
  { left: '15%', delay: '0.7s', kind: 'splash', rot: '-20deg' },
  { left: '25%', delay: '0.45s', kind: 'star', rot: '14deg' },
  { left: '36%', delay: '0.85s', kind: 'tp', rot: '-15deg' },
  { left: '48%', delay: '0.55s', kind: 'star', rot: '24deg' },
  { left: '60%', delay: '0.95s', kind: 'splash', rot: '-18deg' },
  { left: '72%', delay: '0.4s', kind: 'star', rot: '16deg' },
  { left: '83%', delay: '0.75s', kind: 'tp', rot: '-22deg' },
  { left: '94%', delay: '0.5s', kind: 'star', rot: '12deg' },
];

function pickRandom(items: string[], exclude?: string | null) {
  const pool = exclude ? items.filter((item) => item !== exclude) : items;
  const source = pool.length > 0 ? pool : items;
  return source[Math.floor(Math.random() * source.length)];
}

function getRequestedLevelFromUrl(): number | null {
  if (typeof window === 'undefined') return null;
  const raw = new URLSearchParams(window.location.search).get('level');
  if (!raw) return null;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 1 || parsed > MAX_LEVEL) return null;
  return parsed;
}

export default function Game() {
  const requestedLevel = useMemo(() => getRequestedLevelFromUrl(), []);
  const initialSave = useMemo(
    () => (requestedLevel !== null ? null : loadSavedGame()),
    [requestedLevel]
  );
  const initialPrefs = useMemo(() => loadPreferences(), []);
  const mountRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const gameRef = useRef<Phaser.Game | null>(null);
  const consecutiveFailsRef = useRef(initialSave?.settings.consecutiveFails ?? 0);
  const levelRef = useRef(requestedLevel ?? initialSave?.currentLevel ?? 1);
  const characterIdRef = useRef(initialPrefs.characterId);
  const perfectBeastUsedRef = useRef(initialSave?.settings.perfectBeastUsed ?? false);
  const lastVictoryMessageRef = useRef<string | null>(null);
  const completedLevelsRef = useRef<number[]>(initialSave?.completedLevels ?? []);
  const unlockedLevelsRef = useRef<number[]>(initialSave?.unlockedLevels ?? [1]);
  const statusRef = useRef<Status>(initialSave?.status ?? 'ready');
  const introStepRef = useRef<IntroStep>(
    requestedLevel !== null || initialSave?.introCompleted ? 'playing' : 'enter'
  );

  const [status, setStatus] = useState<Status>(initialSave?.status ?? 'ready');
  const [introStep, setIntroStep] = useState<IntroStep>(
    requestedLevel !== null || initialSave?.introCompleted ? 'playing' : 'enter'
  );
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [prefs, setPrefs] = useState<PlayerPreferences>(initialPrefs);
  const [startingFadeOut, setStartingFadeOut] = useState(false);
  const [isPortraitMobile, setIsPortraitMobile] = useState(false);
  const [isEmitting, setIsEmitting] = useState(false);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [isPseudoFullscreen, setIsPseudoFullscreen] = useState(false);
  const isFullscreen = isNativeFullscreen || isPseudoFullscreen;
  const [angle, setAngle] = useState(-0.15);
  const [power, setPower] = useState(0.8);
  const [bladderEnergy, setBladderEnergy] = useState(() =>
    initialSave?.attemptState
      ? Math.max(0, Math.min(1, initialSave.attemptState.bladderRemainingMs / 50000))
      : 1
  );
  const [aimInstruction, setAimInstruction] = useState<string | null>(null);
  const [aimInstructionFading, setAimInstructionFading] = useState(false);
  const [hudTheme, setHudTheme] = useState({ topDark: false, bottomDark: false });
  const [failureMessage, setFailureMessage] = useState(BLADDER_FAILURE_MESSAGES[0]);
  const [victoryMessage, setVictoryMessage] = useState(NORMAL_VICTORY_MESSAGES[0]);
  const [level, setLevel] = useState(requestedLevel ?? initialSave?.currentLevel ?? 1);

  useEffect(() => {
    levelRef.current = level;
  }, [level]);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    introStepRef.current = introStep;
  }, [introStep]);

  useEffect(() => {
    characterIdRef.current = prefs.characterId;
    getScene()?.setCharacter(prefs.characterId);
  }, [prefs.characterId]);

  useEffect(() => {
    sfxManager.applyAudioSettings(prefs.masterVolume, prefs.sfxVolume, prefs.muted);
    savePreferences({ ...prefs, version: PREFS_VERSION });
  }, [prefs]);

  useEffect(() => {
    const shouldBeActive =
      introStep === 'playing' &&
      status !== 'hit' &&
      status !== 'completed' &&
      status !== 'bladder_timeout' &&
      !showResetConfirm &&
      !showSettings &&
      document.visibilityState === 'visible';
    sfxManager.setGameplayActive(shouldBeActive);
    getScene()?.setGameplayActive(shouldBeActive);
  }, [introStep, status, showResetConfirm, showSettings]);

  const persistProgress = useCallback(
    (overrides?: Partial<SavedGameState>) => {
      if (requestedLevel !== null) return;
      const scene = gameRef.current?.scene.getScene('GameScene') as
        | GameScene
        | undefined;
      const snapshot = scene?.scene.isActive() ? scene.getSaveSnapshot() : null;
      const activeLevel = overrides?.currentLevel ?? levelRef.current;

      const nextState: SavedGameState = {
        version: SAVE_VERSION,
        currentLevel: activeLevel,
        completedLevels: overrides?.completedLevels ?? completedLevelsRef.current,
        unlockedLevels: overrides?.unlockedLevels ?? unlockedLevelsRef.current,
        introCompleted:
          overrides?.introCompleted ?? introStepRef.current === 'playing',
        status: overrides?.status ?? statusRef.current,
        layoutSnapshot:
          overrides?.layoutSnapshot !== undefined
            ? overrides.layoutSnapshot
            : snapshot?.layoutSnapshot ?? null,
        attemptState:
          overrides?.attemptState !== undefined
            ? overrides.attemptState
            : snapshot?.attemptState ?? null,
        settings: overrides?.settings ?? {
          consecutiveFails: consecutiveFailsRef.current,
          perfectBeastUsed: perfectBeastUsedRef.current,
        },
        updatedAt: Date.now(),
      };

      saveGameState(nextState);
    },
    [requestedLevel]
  );

  useEffect(() => {
    if (!mountRef.current) return;

    const scene = new GameScene(
      (result, accuracy = 0, isFirstAttempt = false) => {
        if (result === 'miss') {
          consecutiveFailsRef.current += 1;
          statusRef.current = 'miss';
          setStatus('miss');
          persistProgress({ status: 'miss' });
          return;
        }

        if (result === 'bladder_timeout') {
          setAimInstruction(null);
          setAimInstructionFading(false);
          if (consecutiveFailsRef.current > 3) {
            setFailureMessage(WORST_PISSER_MESSAGE);
          } else {
            setFailureMessage(
              consecutiveFailsRef.current > 0 && Math.random() < 0.2
                ? pickRandom(AIM_FAILURE_MESSAGES)
                : pickRandom(BLADDER_FAILURE_MESSAGES)
            );
          }
          statusRef.current = 'bladder_timeout';
          setStatus('bladder_timeout');
          persistProgress({ status: 'bladder_timeout' });
          return;
        }

        if (result === 'hit') {
          setAimInstruction(null);
          setAimInstructionFading(false);
          consecutiveFailsRef.current = 0;

          const qualifiesForPerfectBeast =
            !perfectBeastUsedRef.current && isFirstAttempt && accuracy >= 1;

          let nextMessage: string;
          if (qualifiesForPerfectBeast) {
            perfectBeastUsedRef.current = true;
            nextMessage = PERFECT_VICTORY_MESSAGE;
          } else {
            nextMessage = pickRandom(
              NORMAL_VICTORY_MESSAGES,
              lastVictoryMessageRef.current
            );
          }

          lastVictoryMessageRef.current = nextMessage;
          setVictoryMessage(nextMessage);
          const nextStatus: Status =
            levelRef.current >= MAX_LEVEL ? 'completed' : 'hit';
          statusRef.current = nextStatus;
          setStatus(nextStatus);

          const completedSet = new Set(completedLevelsRef.current);
          completedSet.add(levelRef.current);
          completedLevelsRef.current = Array.from(completedSet).sort((a, b) => a - b);

          const unlockedSet = new Set(unlockedLevelsRef.current);
          unlockedSet.add(levelRef.current);
          unlockedSet.add(Math.min(MAX_LEVEL, levelRef.current + 1));
          unlockedLevelsRef.current = Array.from(unlockedSet).sort((a, b) => a - b);

          persistProgress({
            status: nextStatus,
            completedLevels: completedLevelsRef.current,
            unlockedLevels: unlockedLevelsRef.current,
          });
        }
      },
      (newAngle, newPower) => {
        setAngle(newAngle);
        setPower(newPower);
      },
      (emitting) => {
        setIsEmitting(emitting);
      },
      (ratio) => {
        setBladderEnergy(ratio);
      },
      (message) => {
        setAimInstructionFading(false);
        setAimInstruction(message);
      },
      (theme) => {
        setHudTheme(theme);
      },
      () => {
        persistProgress();
      },
      initialSave,
      () => {
        const shouldBeActive =
          introStepRef.current === 'playing' &&
          statusRef.current !== 'hit' &&
          statusRef.current !== 'completed' &&
          statusRef.current !== 'bladder_timeout';
        scene.setCharacter(characterIdRef.current);
        scene.setGameplayActive(shouldBeActive);
      },
      requestedLevel ?? undefined
    );

    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: mountRef.current,
      width: 960 * 2,
      height: 600 * 2,
      backgroundColor: '#e8e9ed',
      render: {
        antialias: true,
        roundPixels: false,
        mipmapFilter: 'LINEAR_MIPMAP_LINEAR',
      },
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
      },
      input: {
        touch: {
          capture: true,
        },
      },
      scene: [scene],
    });

    gameRef.current = game;

    const refreshScale = () => {
      window.requestAnimationFrame(() => {
        gameRef.current?.scale.refresh();
      });
    };

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            refreshScale();
          })
        : null;
    if (resizeObserver && mountRef.current) {
      resizeObserver.observe(mountRef.current);
    }
    window.visualViewport?.addEventListener('resize', refreshScale);

    return () => {
      resizeObserver?.disconnect();
      window.visualViewport?.removeEventListener('resize', refreshScale);
      game.destroy(true);
      gameRef.current = null;
    };
  }, []);

  useEffect(() => {
    const checkOrientation = () => {
      const isTouchDevice =
        window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
      const isPortrait = window.innerHeight > window.innerWidth && window.innerWidth <= 900;
      setIsPortraitMobile(isTouchDevice && isPortrait);
      window.setTimeout(() => {
        gameRef.current?.scale.refresh();
      }, 80);
    };

    checkOrientation();
    window.addEventListener('resize', checkOrientation);
    window.addEventListener('orientationchange', checkOrientation);
    return () => {
      window.removeEventListener('resize', checkOrientation);
      window.removeEventListener('orientationchange', checkOrientation);
    };
  }, []);

  useEffect(() => {
    const handleFullscreenChange = () => {
      const fsEl =
        document.fullscreenElement ||
        (document as Document & { webkitFullscreenElement?: Element | null })
          .webkitFullscreenElement;
      const active = fsEl === panelRef.current;
      setIsNativeFullscreen(active);
      if (active) {
        setIsPseudoFullscreen(false);
      }
      window.setTimeout(() => {
        gameRef.current?.scale.refresh();
      }, 60);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isPseudoFullscreen) {
        setIsPseudoFullscreen(false);
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isPseudoFullscreen]);

  useEffect(() => {
    if (!isPseudoFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.setTimeout(() => {
      gameRef.current?.scale.refresh();
    }, 60);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.setTimeout(() => {
        gameRef.current?.scale.refresh();
      }, 60);
    };
  }, [isPseudoFullscreen]);

  useEffect(() => {
    if (!aimInstruction) return;

    const fadeTimer = window.setTimeout(() => {
      setAimInstructionFading(true);
    }, 3400);

    const clearTimer = window.setTimeout(() => {
      setAimInstruction(null);
      setAimInstructionFading(false);
    }, 4000);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(clearTimer);
    };
  }, [aimInstruction]);

  const getScene = () => {
    return gameRef.current?.scene.getScene('GameScene') as
      | GameScene
      | undefined;
  };

  const handleEnter = () => {
    if (introStep !== 'enter') return;
    setIntroStep('how_to_play');
  };

  const handleContinue = () => {
    if (introStep !== 'how_to_play') return;
    setIntroStep('ready_to_play');
  };

  useEffect(() => {
    const handleSaveOnExit = () => {
      if (introStepRef.current === 'playing' || levelRef.current > 1) {
        persistProgress();
      }
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        handleSaveOnExit();
        sfxManager.setGameplayActive(false);
      } else if (
        introStepRef.current === 'playing' &&
        statusRef.current !== 'hit' &&
        statusRef.current !== 'completed' &&
        statusRef.current !== 'bladder_timeout' &&
        !showResetConfirm
      ) {
        sfxManager.setGameplayActive(true);
      }
    };
    const handleFirstGestureUnlock = () => {
      sfxManager.unlock();
    };
    window.addEventListener('pointerdown', handleFirstGestureUnlock, { passive: true });
    window.addEventListener('keydown', handleFirstGestureUnlock, { passive: true });
    window.addEventListener('beforeunload', handleSaveOnExit);
    window.addEventListener('pagehide', handleSaveOnExit);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('pointerdown', handleFirstGestureUnlock);
      window.removeEventListener('keydown', handleFirstGestureUnlock);
      window.removeEventListener('beforeunload', handleSaveOnExit);
      window.removeEventListener('pagehide', handleSaveOnExit);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [persistProgress]);

  const handleStartPeeing = () => {
    sfxManager.unlock();
    if (introStep !== 'ready_to_play' || startingFadeOut) return;
    setStartingFadeOut(true);
    window.setTimeout(() => {
      getScene()?.setGameplayActive(true);
      introStepRef.current = 'playing';
      setIntroStep('playing');
      setStartingFadeOut(false);
      persistProgress({ introCompleted: true });
    }, 180);
  };

  const handleFire = () => {
    sfxManager.unlock();
    if (
      introStep !== 'playing' ||
      status === 'hit' ||
      status === 'bladder_timeout' ||
      status === 'completed'
    ) {
      return;
    }
    const scene = getScene();
    if (!scene) return;

    if (status === 'miss') {
      setStatus('ready');
    }

    scene.toggleFire();
  };

  const handleNextLevel = () => {
    if (status !== 'hit') return;
    sfxManager.unlock();
    sfxManager.stopAll(true);
    const nextLevel = Math.min(MAX_LEVEL, level + 1);
    const scene = getScene();
    consecutiveFailsRef.current = 0;
    levelRef.current = nextLevel;
    statusRef.current = 'ready';
    const unlockedSet = new Set(unlockedLevelsRef.current);
    unlockedSet.add(nextLevel);
    unlockedLevelsRef.current = Array.from(unlockedSet).sort((a, b) => a - b);

    scene?.resetShot(true);
    scene?.setLevel(nextLevel);
    setBladderEnergy(1);
    setAimInstruction(null);
    setAimInstructionFading(false);
    setIsEmitting(false);
    setLevel(nextLevel);
    setStatus('ready');
    sfxManager.setGameplayActive(true);
    persistProgress({
      currentLevel: nextLevel,
      status: 'ready',
      unlockedLevels: unlockedLevelsRef.current,
    });
  };

  const handleBladderRestart = () => {
    if (status !== 'bladder_timeout') return;
    sfxManager.unlock();
    sfxManager.stopAll(true);
    consecutiveFailsRef.current = 0;
    statusRef.current = 'ready';
    getScene()?.restartLevel();
    setBladderEnergy(1);
    setAimInstruction(null);
    setAimInstructionFading(false);
    setIsEmitting(false);
    setStatus('ready');
    sfxManager.setGameplayActive(true);
    persistProgress({ status: 'ready' });
  };

  const handleConfirmResetProgress = () => {
    sfxManager.stopAll(true);
    clearSavedGame();
    const scene = getScene();
    consecutiveFailsRef.current = 0;
    perfectBeastUsedRef.current = false;
    lastVictoryMessageRef.current = null;
    completedLevelsRef.current = [];
    unlockedLevelsRef.current = [1];
    levelRef.current = 1;
    statusRef.current = 'ready';
    introStepRef.current = 'enter';

    scene?.setGameplayActive(false);
    scene?.resetShot(true);
    scene?.setLevel(1);
    setBladderEnergy(1);
    setAimInstruction(null);
    setAimInstructionFading(false);
    setIsEmitting(false);
    setStartingFadeOut(false);
    setLevel(1);
    setStatus('ready');
    setIntroStep('enter');
    setShowResetConfirm(false);
  };

  const handlePlayAgain = () => {
    if (status !== 'completed') return;
    sfxManager.stopAll(true);
    clearSavedGame();
    completedLevelsRef.current = [];
    unlockedLevelsRef.current = [1];
    statusRef.current = 'ready';
    introStepRef.current = 'enter';
    const scene = getScene();
    scene?.setGameplayActive(false);
    scene?.resetShot(true);
    scene?.setLevel(1);
    consecutiveFailsRef.current = 0;
    perfectBeastUsedRef.current = false;
    lastVictoryMessageRef.current = null;
    levelRef.current = 1;
    setBladderEnergy(1);
    setAimInstruction(null);
    setAimInstructionFading(false);
    setIsEmitting(false);
    setStartingFadeOut(false);
    setLevel(1);
    setStatus('ready');
    setIntroStep('enter');
  };

  const handleToggleFullscreen = async () => {
    const panel = panelRef.current as
      | (HTMLElement & {
          webkitRequestFullscreen?: () => Promise<void> | void;
        })
      | null;
    if (!panel) return;

    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };

    if (isPseudoFullscreen) {
      setIsPseudoFullscreen(false);
      return;
    }

    const activeFsEl = document.fullscreenElement || doc.webkitFullscreenElement;
    if (activeFsEl) {
      try {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        }
      } catch {
        setIsNativeFullscreen(false);
      }
      return;
    }

    try {
      if (panel.requestFullscreen) {
        await panel.requestFullscreen();
        return;
      }
      if (panel.webkitRequestFullscreen) {
        await panel.webkitRequestFullscreen();
        return;
      }
    } catch {
      // Native fullscreen unavailable or rejected (common on iOS Safari); use viewport fallback below.
    }

    setIsPseudoFullscreen(true);
  };

  const bodyAngle = angle + 0.15;
  const maxAngleRange = getLevelAngleRange(level);
  const anglePercent = Math.round(
    Math.max(0, Math.min(100, (Math.abs(bodyAngle) / maxAngleRange) * 100))
  );
  const powerPercent = Math.round(Math.max(2, (power / 1.1) * 100));
  const powerBarPercent = Math.min(100, powerPercent);

  return (
    <main className="game-page">
      <header className="topbar">
        <div>
          <div className="brand">THE GREAT AIM</div>
          <div className="subtitle">Pissing Game</div>
        </div>
      </header>

      <section
        className={`game-panel${isFullscreen ? ' is-fullscreen-active' : ''}${
          isPseudoFullscreen ? ' is-pseudo-fullscreen' : ''
        }`}
        ref={panelRef}
      >
        <div className="game-viewport">
          <div className="game-canvas" ref={mountRef} />

          {(introStep === 'ready_to_play' || introStep === 'playing') && (
            <>
              {status !== 'completed' && (
                <div
                  className={`hud-top-left${hudTheme.topDark ? ' is-dark-hud' : ''}`}
                  aria-hidden="true"
                >
                <div className="hud-indicator">
                  <span className="hud-label">ANGLE</span>
                  <div className="hud-bar-track">
                    <div className="hud-bar-fill" style={{ width: `${anglePercent}%` }} />
                  </div>
                  <span className="hud-value">{anglePercent}%</span>
                </div>

                <div className="hud-indicator">
                  <span className="hud-label">PRESSURE</span>
                  <div className="hud-bar-track">
                    <div className="hud-bar-fill" style={{ width: `${powerBarPercent}%` }} />
                  </div>
                  <span className="hud-value">{powerPercent}%</span>
                </div>
              </div>
              )}

              <div className="hud-top-right">
                {introStep === 'playing' &&
                  status !== 'hit' &&
                  status !== 'bladder_timeout' &&
                  status !== 'completed' && (
                    <button
                      className={`go-button${isEmitting ? ' is-stopping' : ''}`}
                      onClick={handleFire}
                    >
                      {isEmitting ? 'STOP' : 'GO'}
                    </button>
                  )}
              </div>

              {status !== 'completed' && (
                <div
                  className={`hud-bottom-left${hudTheme.bottomDark ? ' is-dark-hud' : ''}`}
                  aria-hidden="true"
                >
                  <span className="bladder-label">BLADDER ENERGY</span>
                  <div className="bladder-bar-track">
                    <div
                      className="bladder-bar-fill"
                      style={{ width: `${Math.max(0, Math.min(100, bladderEnergy * 100))}%` }}
                    />
                  </div>
                </div>
              )}

              <button type="button" className="settings-gear-button fullscreen-settings"
                aria-label="Open Settings" title="Settings" onClick={() => {
                  sfxManager.unlock();
                  setShowSettings(true);
                }}>
                <Settings size={18} />
              </button>
              <button
                type="button"
                className="settings-gear-button fullscreen-button"
                onClick={handleToggleFullscreen}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              >
                {isFullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
              </button>

              {isFullscreen && (
                <div
                  className={`game-instruction-inside${
                    hudTheme.bottomDark ? ' is-dark-hud' : ''
                  }${level > 1 ? ' is-level-status' : ''}`}
                >
                  {level === 1 ? CONTROL_INSTRUCTION : `LEVEL ${level} / ${MAX_LEVEL}`}
                </div>
              )}
            </>
          )}

          {aimInstruction && (
            <div
              className={`center-aim-instruction${aimInstructionFading ? ' is-fading' : ''}`}
              aria-live="polite"
            >
              {aimInstruction}
            </div>
          )}

          {introStep === 'enter' && (
            <div className="intro-overlay intro-enter-screen" role="dialog" aria-modal="true">
              <div className="intro-stage-art" aria-hidden="true">
                <img
                  src={
                    CHARACTER_CATALOG.find((character) => character.id === prefs.characterId)
                      ?.textureSrc ?? '/characters/character01-hq.png'
                  }
                  alt=""
                  className="intro-character-art"
                />
                <img
                  src="/toilets/toilet01.png"
                  alt=""
                  className="intro-toilet-art"
                />
              </div>
              <div className="intro-card">
                <div className="intro-title">THE GREAT AIM</div>
                <div className="intro-tagline">
                  PISSING GAME – AIMING IS HARDER THAN IT LOOKS.
                </div>
                <button
                  type="button"
                  className="overlay-action-button intro-primary-button"
                  onClick={handleEnter}
                >
                  ENTER
                </button>
              </div>
            </div>
          )}

          {introStep === 'how_to_play' && (
            <div className="intro-overlay intro-howto-screen" role="dialog" aria-modal="true">
              <div className="howto-heading">HOW TO PLAY</div>
              <div className="howto-cards">
                <div className="howto-card">
                  <div className="howto-visual" aria-hidden="true">
                    <img
                      src="/characters/character01-hq.png"
                      alt=""
                      className="howto-char-img"
                    />
                    <span className="howto-arc-badge">↺ ANGLE</span>
                  </div>
                  <div className="howto-card-title">1. MOVE YOUR BODY</div>
                  <div className="howto-card-desc">
                    Drag your character to adjust the aiming angle.
                  </div>
                </div>
                <div className="howto-card">
                  <div className="howto-visual" aria-hidden="true">
                    <span className="howto-arrow-line">
                      <span className="howto-arrow-shaft" />
                      <span className="howto-arrow-head" />
                      <span className="howto-arrow-grip" />
                    </span>
                    <span className="howto-arc-badge">PRESSURE</span>
                  </div>
                  <div className="howto-card-title">2. CONTROL THE PRESSURE</div>
                  <div className="howto-card-desc">
                    Drag the green arrow to adjust the pressure.
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="overlay-action-button intro-primary-button"
                onClick={handleContinue}
              >
                CONTINUE
              </button>
            </div>
          )}

          {introStep === 'ready_to_play' && (
            <div
              className={`ready-overlay${startingFadeOut ? ' is-fading-out' : ''}`}
              role="dialog"
              aria-modal="true"
            >
              <button
                type="button"
                className="start-peeing-button"
                onClick={handleStartPeeing}
              >
                START PEEING
              </button>
            </div>
          )}

          {status === 'hit' && (
            <div className="victory-overlay" role="dialog" aria-modal="true">
              <div className="victory-confetti" aria-hidden="true">
                {CONFETTI_PIECES.map((piece, idx) => (
                  <span
                    key={idx}
                    className={`confetti-piece confetti-${piece.kind}`}
                    style={{
                      left: piece.left,
                      animationDelay: piece.delay,
                      transform: `rotate(${piece.rot})`,
                    }}
                  />
                ))}
              </div>
              <div className="victory-heading">CONGRATULATIONS</div>
              <div className="victory-message">{victoryMessage}</div>
              <button
                type="button"
                className="overlay-action-button"
                onClick={handleNextLevel}
              >
                PLAY NEXT LEVEL
              </button>
            </div>
          )}

          {status === 'completed' && (
            <div className="victory-overlay is-final-completion" role="dialog" aria-modal="true">
              <div className="final-celebration-glow" aria-hidden="true" />
              <div className="victory-confetti" aria-hidden="true">
                {FINAL_CONFETTI_PIECES.map((piece, idx) => (
                  <span
                    key={idx}
                    className={`confetti-piece confetti-${piece.kind} is-final`}
                    style={{
                      left: piece.left,
                      animationDelay: piece.delay,
                      transform: `rotate(${piece.rot})`,
                    }}
                  />
                ))}
              </div>
              <div className="victory-heading is-final-heading">ALL LEVELS COMPLETED</div>
              <div className="victory-message is-final-message">
                YOU ARE ABSOLUTE PISS LEGEND
              </div>
              <button
                type="button"
                className="overlay-action-button is-final-button"
                onClick={handlePlayAgain}
              >
                PLAY AGAIN
              </button>
            </div>
          )}

          {status === 'bladder_timeout' && (
            <div className="bladder-overlay" role="dialog" aria-modal="true">
              <div className="failed-heading">FAILED</div>
              <div className="bladder-overlay-message">{failureMessage}</div>
              <button
                type="button"
                className="bladder-replay-button"
                onClick={handleBladderRestart}
              >
                RESTART
              </button>
            </div>
          )}
        </div>
      {showSettings && (
        <div
          className="settings-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="settings-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowSettings(false);
          }}
        >
          <div className="settings-card">
            <div className="settings-header">
              <h2 id="settings-modal-title" className="settings-title">
                SETTINGS
              </h2>
              <button
                type="button"
                className="settings-close-button"
                onClick={() => setShowSettings(false)}
                aria-label="Close Settings"
              >
                <X size={18} />
              </button>
            </div>

            <div className="settings-section">
              <div className="settings-section-title">AUDIO</div>

              <div className="settings-row">
                <span className="settings-label">MUTE ALL AUDIO</span>
                <button
                  type="button"
                  className={`settings-mute-toggle${prefs.muted ? ' is-muted' : ''}`}
                  onClick={() =>
                    setPrefs((prev) => ({ ...prev, muted: !prev.muted }))
                  }
                >
                  {prefs.muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                  <span>{prefs.muted ? 'MUTED' : 'SOUND ON'}</span>
                </button>
              </div>

              <label className="settings-slider-row">
                <div className="settings-slider-head">
                  <span className="settings-label">MASTER VOLUME</span>
                  <span className="settings-value">
                    {prefs.muted ? '0%' : `${Math.round(prefs.masterVolume * 100)}%`}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(prefs.masterVolume * 100)}
                  disabled={prefs.muted}
                  onChange={(e) => {
                    const val = Number(e.target.value) / 100;
                    setPrefs((prev) => ({ ...prev, masterVolume: val }));
                  }}
                  className="settings-slider"
                />
              </label>

              <label className="settings-slider-row">
                <div className="settings-slider-head">
                  <span className="settings-label">SOUND EFFECTS</span>
                  <span className="settings-value">
                    {prefs.muted ? '0%' : `${Math.round(prefs.sfxVolume * 100)}%`}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(prefs.sfxVolume * 100)}
                  disabled={prefs.muted}
                  onChange={(e) => {
                    const val = Number(e.target.value) / 100;
                    setPrefs((prev) => ({ ...prev, sfxVolume: val }));
                  }}
                  className="settings-slider"
                />
              </label>
            </div>

            <div className="settings-section">
              <div className="settings-section-title">CHARACTER</div>
              <div className="settings-character-grid">
                {CHARACTER_CATALOG.map((char) => {
                  const selected = prefs.characterId === char.id;
                  return (
                    <button
                      key={char.id}
                      type="button"
                      className={`settings-character-card${selected ? ' is-selected' : ''}`}
                      aria-label={char.name}
                      aria-pressed={selected}
                      onClick={() => {
                        setPrefs((prev) => ({ ...prev, characterId: char.id }));
                        getScene()?.setCharacter(char.id);
                      }}
                    >
                      <img
                        src={char.previewSrc}
                        alt={char.name}
                        className="settings-character-preview"
                        data-character={char.id}
                        draggable={false}
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="settings-section">
              <div className="settings-section-title">PROGRESS</div>
              <button
                type="button"
                className="settings-reset-button"
                onClick={() => {
                  setShowSettings(false);
                  setShowResetConfirm(true);
                }}
              >
                RESET SAVED PROGRESS
              </button>
            </div>
          </div>
        </div>
      )}

      {showResetConfirm && (
        <div
          className="reset-confirm-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-confirm-title"
        >
          <div className="reset-confirm-card">
            <div id="reset-confirm-title" className="reset-confirm-title">
              START A NEW GAME?
            </div>
            <p className="reset-confirm-text">
              This will permanently erase your saved progress and restart from Level 1.
            </p>
            <div className="reset-confirm-actions">
              <button
                type="button"
                className="reset-cancel-button"
                onClick={() => setShowResetConfirm(false)}
              >
                CANCEL
              </button>
              <button
                type="button"
                className="reset-confirm-button"
                onClick={handleConfirmResetProgress}
              >
                RESET PROGRESS
              </button>
            </div>
          </div>
        </div>
      )}
      </section>

      {!isFullscreen && (
        <div
          className={`game-instruction-outside${
            level > 1 ? ' is-level-status' : ''
          }`}
        >
          {level === 1 ? CONTROL_INSTRUCTION : `LEVEL ${level} / ${MAX_LEVEL}`}
        </div>
      )}

      {isPortraitMobile && (
        <div className="rotate-overlay" role="dialog" aria-modal="true">
          <div className="rotate-card">
            <svg
              className="rotate-illustration"
              viewBox="0 0 120 84"
              aria-hidden="true"
            >
              <rect
                x="14"
                y="14"
                width="30"
                height="52"
                rx="6"
                fill="#fde047"
                stroke="#2b313c"
                strokeWidth="3"
              />
              <circle cx="29" cy="59" r="2.5" fill="#2b313c" />
              <path
                d="M52 24 C66 16, 78 20, 84 30"
                fill="none"
                stroke="#16a34a"
                strokeWidth="4"
                strokeLinecap="round"
              />
              <polygon points="88,34 76,31 85,22" fill="#16a34a" />
              <rect
                x="62"
                y="42"
                width="48"
                height="28"
                rx="5"
                fill="#ffffff"
                stroke="#2b313c"
                strokeWidth="3"
              />
              <circle cx="104" cy="56" r="2.2" fill="#2b313c" />
            </svg>
            <div className="rotate-heading">ROTATE YOUR PHONE TO PLAY</div>
          </div>
        </div>
      )}
    </main>
  );
}
