import { useEffect, useRef, useState } from 'react';
import Phaser from 'phaser';
import { GameScene } from '../game/scenes/GameScene';

type Status = 'ready' | 'hit' | 'miss';

export default function Game() {
  const mountRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Phaser.Game | null>(null);

  const [status, setStatus] = useState<Status>('ready');
  const [angle, setAngle] = useState(-0.15);
  const [power, setPower] = useState(0.8);
  const [level, setLevel] = useState(1);
  const [lives, setLives] = useState(3);

  useEffect(() => {
    if (!mountRef.current) return;

    const scene = new GameScene(
      (result) => {
        setStatus(result);

        if (result === 'miss') {
          setLives((current) => Math.max(0, current - 1));
        }
      },
      (newAngle, newPower) => {
        setAngle(newAngle);
        setPower(newPower);
      }
    );

    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: mountRef.current,
      width: 960,
      height: 600,
      backgroundColor: '#e8e9ed',
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
      },
      scene: [scene],
    });

    gameRef.current = game;

    return () => {
      game.destroy(true);
      gameRef.current = null;
    };
  }, []);

  const getScene = () => {
    return gameRef.current?.scene.getScene('GameScene') as
      | GameScene
      | undefined;
  };

  const handleFire = () => {
    if (status !== 'ready' || lives <= 0) return;
    getScene()?.fire();
  };

  const handleRetry = () => {
    getScene()?.resetShot();
    setStatus('ready');
  };

  const handleNextLevel = () => {
    getScene()?.resetShot();
    setLevel((current) => current + 1);
    setStatus('ready');
  };

  const handleRestart = () => {
    getScene()?.resetShot();
    setLives(3);
    setLevel(1);
    setStatus('ready');
  };

  return (
    <main className="game-page">
      <header className="topbar">
        <div>
          <div className="brand">THE GREAT AIM</div>
          <div className="subtitle">The Pissing Game</div>
        </div>

        <div className="game-meta">
          <span>LEVEL {level}</span>
          <span>♥ {lives} LIVES</span>
        </div>
      </header>

      <section className="game-panel">
        <div className="game-canvas" ref={mountRef} />

        <div className="game-message">
          {status === 'ready' && 'DRAG BLUE TO MOVE BODY · GREEN TO AIM'}
          {status === 'hit' && '🎯 PERFECT AIM!'}
          {status === 'miss' && '💦 MISSED! TRY AGAIN'}
        </div>
      </section>

      <section className="controls">
        <div className="meter">
          <div className="meter-heading">
            <span>AIM ANGLE</span>
            <strong>{Math.round(Math.abs(angle) * (180 / Math.PI))}°</strong>
          </div>
          <div className="meter-track">
            <div
              className="meter-fill"
              style={{
                width: `${Math.min(100, (Math.abs(angle) / 1.1) * 100)}%`,
              }}
            />
          </div>
        </div>

        <div className="meter">
          <div className="meter-heading">
            <span>POWER</span>
            <strong>{Math.round((power / 1.1) * 100)}%</strong>
          </div>
          <div className="meter-track">
            <div
              className="meter-fill power-fill"
              style={{ width: `${Math.min(100, (power / 1.1) * 100)}%` }}
            />
          </div>
        </div>

        {status === 'ready' && lives > 0 && (
          <button className="go-button" onClick={handleFire}>
            GO!
          </button>
        )}

        {status === 'hit' && (
          <button className="go-button" onClick={handleNextLevel}>
            NEXT LEVEL →
          </button>
        )}

        {status === 'miss' && lives > 0 && (
          <button className="retry-button" onClick={handleRetry}>
            TRY AGAIN
          </button>
        )}

        {lives <= 0 && (
          <button className="retry-button" onClick={handleRestart}>
            RESTART GAME
          </button>
        )}
      </section>

      <footer className="instructions">
        Drag the blue handle to position the upper body. Drag the green handle to adjust aim and power.
      </footer>
    </main>
  );
}
