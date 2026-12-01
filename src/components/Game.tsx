import { useEffect, useRef, useState } from 'react';
import Phaser from 'phaser';
import { Maximize2, Minimize2, RotateCw } from 'lucide-react';
import { GameScene } from '../game/scenes/GameScene';

type Status = 'ready' | 'hit' | 'miss' | 'bladder_timeout' | 'completed';
type IntroStep = 'enter' | 'how_to_play' | 'ready_to_play' | 'playing';

const MAX_LEVEL = 21;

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
  'YOU ABSOLUTE PISS LEGEND.',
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

export default function Game() {
  const mountRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const gameRef = useRef<Phaser.Game | null>(null);
  const consecutiveFailsRef = useRef(0);
  const levelRef = useRef(1);
  const perfectBeastUsedRef = useRef(false);
  const lastVictoryMessageRef = useRef<string | null>(null);

  const [status, setStatus] = useState<Status>('ready');
  const [introStep, setIntroStep] = useState<IntroStep>('enter');
  const [startingFadeOut, setStartingFadeOut] = useState(false);
  const [isPortraitMobile, setIsPortraitMobile] = useState(false);
  const [isEmitting, setIsEmitting] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [angle, setAngle] = useState(-0.15);
  const [power, setPower] = useState(0.8);
  const [bladderEnergy, setBladderEnergy] = useState(1);
  const [aimInstruction, setAimInstruction] = useState<string | null>(null);
  const [aimInstructionFading, setAimInstructionFading] = useState(false);
  const [failureMessage, setFailureMessage] = useState(BLADDER_FAILURE_MESSAGES[0]);
  const [victoryMessage, setVictoryMessage] = useState(NORMAL_VICTORY_MESSAGES[0]);
  const [level, setLevel] = useState(1);

  useEffect(() => {
    levelRef.current = level;
  }, [level]);

  useEffect(() => {
    if (!mountRef.current) return;

    const scene = new GameScene(
      (result, accuracy = 0, isFirstAttempt = false) => {
        if (result === 'miss') {
          consecutiveFailsRef.current += 1;
          setStatus('miss');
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
          setStatus('bladder_timeout');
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
          setStatus(levelRef.current >= MAX_LEVEL ? 'completed' : 'hit');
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
      }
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

    return () => {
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
      }, 60);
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
      setIsFullscreen(document.fullscreenElement === panelRef.current);
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, []);

  useEffect(() => {
    if (!aimInstruction) return;

    const fadeTimer = window.setTimeout(() => {
      setAimInstructionFading(true);
    }, 8000);

    const clearTimer = window.setTimeout(() => {
      setAimInstruction(null);
      setAimInstructionFading(false);
    }, 8600);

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

  const handleStartPeeing = () => {
    if (introStep !== 'ready_to_play' || startingFadeOut) return;
    setStartingFadeOut(true);
    window.setTimeout(() => {
      getScene()?.setGameplayActive(true);
      setIntroStep('playing');
      setStartingFadeOut(false);
    }, 180);
  };

  const handleFire = () => {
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
    const nextLevel = Math.min(MAX_LEVEL, level + 1);
    const scene = getScene();
    scene?.resetShot(true);
    scene?.setLevel(nextLevel);
    consecutiveFailsRef.current = 0;
    levelRef.current = nextLevel;
    setBladderEnergy(1);
    setAimInstruction(null);
    setAimInstructionFading(false);
    setIsEmitting(false);
    setLevel(nextLevel);
    setStatus('ready');
  };

  const handleBladderRestart = () => {
    if (status !== 'bladder_timeout') return;
    getScene()?.restartLevel();
    consecutiveFailsRef.current = 0;
    setBladderEnergy(1);
    setAimInstruction(null);
    setAimInstructionFading(false);
    setIsEmitting(false);
    setStatus('ready');
  };

  const handlePlayAgain = () => {
    if (status !== 'completed') return;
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
    const panel = panelRef.current;
    if (!panel) return;

    try {
      if (!document.fullscreenElement) {
        await panel.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen errors if blocked by browser policy.
    }
  };

  const bodyAngle = angle + 0.15;
  const anglePercent = Math.round(
    Math.max(0, Math.min(100, (Math.abs(bodyAngle) / 0.85) * 100))
  );
  const powerPercent = Math.round(
    Math.max(0, Math.min(100, ((power - 0.3) / 0.8) * 100))
  );

  return (
    <main className="game-page">
      <header className="topbar">
        <div>
          <div className="brand">THE GREAT AIM</div>
          <div className="subtitle">Pissing Game</div>
        </div>

        <div className="game-meta">
          <span>LEVEL {level} / {MAX_LEVEL}</span>
        </div>
      </header>

      <section className="game-panel" ref={panelRef}>
        <div className="game-viewport">
          <div className="game-canvas" ref={mountRef} />

          <div className="hud-top-left" aria-hidden="true">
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
                <div className="hud-bar-fill" style={{ width: `${powerPercent}%` }} />
              </div>
              <span className="hud-value">{powerPercent}%</span>
            </div>
          </div>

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

          <div className="hud-bottom-left" aria-hidden="true">
            <span className="bladder-label">BLADDER ENERGY</span>
            <div className="bladder-bar-track">
              <div
                className="bladder-bar-fill"
                style={{ width: `${Math.max(0, Math.min(100, bladderEnergy * 100))}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            className="fullscreen-button"
            onClick={handleToggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          >
            {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>

          {isFullscreen && (
            <div className="game-instruction-inside">{CONTROL_INSTRUCTION}</div>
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
                  src="/characters/character01-hq.png"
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
      </section>

      {!isFullscreen && (
        <div className="game-instruction-outside">{CONTROL_INSTRUCTION}</div>
      )}

      {isPortraitMobile && (
        <div className="rotate-overlay" role="dialog" aria-modal="true">
          <div className="rotate-card">
            <RotateCw className="rotate-icon" size={44} strokeWidth={2.5} />
            <div className="rotate-heading">ROTATE YOUR PHONE</div>
            <div className="rotate-message">
              Please switch to landscape mode to play.
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
