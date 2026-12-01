import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';

type Result = 'hit' | 'miss';

export class GameScene extends Phaser.Scene {
  private aimGraphics!: Phaser.GameObjects.Graphics;
  private streamGraphics!: Phaser.GameObjects.Graphics;

  private angle = GAME_CONFIG.initialAngle;
  private power = GAME_CONFIG.initialPower;
  private dragging = false;
  private firing = false;
  private shotEvent?: Phaser.Time.TimerEvent;

  private onResult: (result: Result) => void;
  private onAimChange: (angle: number, power: number) => void;

  constructor(
    onResult: (result: Result) => void,
    onAimChange: (angle: number, power: number) => void
  ) {
    super('GameScene');
    this.onResult = onResult;
    this.onAimChange = onAimChange;
  }

  create() {
    this.drawEnvironment();

    this.aimGraphics = this.add.graphics();
    this.streamGraphics = this.add.graphics();

    this.drawCharacter();
    this.drawTarget();
    this.drawAim();

    this.input.on('pointerdown', this.handlePointerDown, this);
    this.input.on('pointermove', this.handlePointerMove, this);
    this.input.on('pointerup', () => {
      this.dragging = false;
    });

    this.onAimChange(this.angle, this.power);
  }

  private drawEnvironment() {
    const g = this.add.graphics();

    // Bathroom walls
    g.fillStyle(0xe8e9ed);
    g.fillRect(0, 0, 960, 470);

    // Floor
    g.fillStyle(0xb9bdc5);
    g.fillRect(0, 470, 960, 130);

    // Floor tiles
    g.lineStyle(2, 0xa3a8b1, 0.6);
    for (let x = 0; x <= 960; x += 80) {
      g.lineBetween(x, 470, x, 600);
    }
    g.lineBetween(0, 535, 960, 535);

    // Wall tiles
    g.lineStyle(1, 0xd3d6dc, 0.8);
    for (let x = 0; x <= 960; x += 120) {
      g.lineBetween(x, 0, x, 470);
    }
    g.lineBetween(0, 235, 960, 235);

    // Simple wall decoration
    g.fillStyle(0xffffff, 0.8);
    g.fillRoundedRect(40, 35, 170, 75, 8);
    g.fillStyle(0x9ca3af);
    g.fillRect(55, 50, 140, 4);

    this.add.text(55, 67, 'THE GREAT AIM', {
      fontSize: '16px',
      color: '#333944',
      fontStyle: 'bold',
    });

    this.add.text(35, 565, 'DRAG THE ARROW TO AIM', {
      fontSize: '12px',
      color: '#555b66',
    });
  }

  private drawCharacter() {
    const x = GAME_CONFIG.startX;
    const y = GAME_CONFIG.startY;

    // Simple placeholder character
    this.add.circle(x, y - 100, 27, 0xf1c7a5);
    this.add.ellipse(x, y - 105, 48, 18, 0x343b48);
    this.add.rectangle(x, y - 38, 66, 100, 0x426d9e);
    this.add.rectangle(x - 18, y + 28, 17, 48, 0x303947);
    this.add.rectangle(x + 18, y + 28, 17, 48, 0x303947);
    this.add.rectangle(x - 27, y - 55, 17, 65, 0xf1c7a5);
    this.add.rectangle(x + 27, y - 55, 17, 65, 0xf1c7a5);

    this.add.text(x - 55, y + 85, 'PLAYER', {
      fontSize: '11px',
      color: '#343b48',
      fontStyle: 'bold',
    });
  }

  private drawTarget() {
    const g = this.add.graphics();

    // Toilet tank
    g.fillStyle(0xffffff);
    g.fillRoundedRect(790, 350, 65, 85, 10);

    // Toilet bowl
    g.fillStyle(0xffffff);
    g.fillRoundedRect(735, 410, 125, 65, 28);

    // Bowl opening
    g.fillStyle(0x6c879d);
    g.fillEllipse(797, 420, 85, 22);

    // Base
    g.fillStyle(0xffffff);
    g.fillRoundedRect(775, 455, 45, 48, 10);

    // Target marker
    g.lineStyle(2, 0x16a36a, 0.9);
    g.strokeCircle(797, 420, 34);

    this.add.text(765, 510, 'TARGET', {
      fontSize: '13px',
      color: '#343b48',
      fontStyle: 'bold',
    });
  }

  private drawAim() {
    const g = this.aimGraphics;
    g.clear();

    if (this.firing) return;

    const x = GAME_CONFIG.startX;
    const y = GAME_CONFIG.startY;
    const length = 90 + this.power * 100;

    const endX = x + Math.cos(this.angle) * length;
    const endY = y + Math.sin(this.angle) * length;

    g.lineStyle(5, 0x16a36a, 1);
    g.lineBetween(x, y, endX, endY);

    g.fillStyle(0x16a36a);
    g.fillCircle(endX, endY, 11);

    const head = 16;
    g.lineStyle(5, 0x16a36a, 1);
    g.lineBetween(
      endX,
      endY,
      endX - Math.cos(this.angle - 0.5) * head,
      endY - Math.sin(this.angle - 0.5) * head
    );
    g.lineBetween(
      endX,
      endY,
      endX - Math.cos(this.angle + 0.5) * head,
      endY - Math.sin(this.angle + 0.5) * head
    );

    // Predicted trajectory
    g.lineStyle(2, 0x16a36a, 0.3);

    const speed = 260 + this.power * 200;

    for (let t = 0.1; t <= 1.4; t += 0.13) {
      const px = x + Math.cos(this.angle) * speed * t;
      const py =
        y +
        Math.sin(this.angle) * speed * t +
        0.5 * GAME_CONFIG.gravity * t * t;

      if (py > 470 || px > 930) break;

      g.fillStyle(0x16a36a, 0.5);
      g.fillCircle(px, py, 3);
    }
  }

  private handlePointerDown(pointer: Phaser.Input.Pointer) {
    if (this.firing) return;

    const x = GAME_CONFIG.startX;
    const y = GAME_CONFIG.startY;
    const length = 90 + this.power * 100;

    const endX = x + Math.cos(this.angle) * length;
    const endY = y + Math.sin(this.angle) * length;

    const distance = Phaser.Math.Distance.Between(
      pointer.x,
      pointer.y,
      endX,
      endY
    );

    if (distance < 65 || (pointer.x > x && pointer.x < x + 220)) {
      this.dragging = true;
      this.updateAim(pointer.x, pointer.y);
    }
  }

  private handlePointerMove(pointer: Phaser.Input.Pointer) {
    if (!this.dragging || this.firing) return;
    this.updateAim(pointer.x, pointer.y);
  }

  private updateAim(pointerX: number, pointerY: number) {
    const dx = pointerX - GAME_CONFIG.startX;
    const dy = pointerY - GAME_CONFIG.startY;

    if (dx < 20) return;

    this.angle = Phaser.Math.Clamp(Math.atan2(dy, dx), -1.1, 0.65);

    const distance = Math.sqrt(dx * dx + dy * dy);
    this.power = Phaser.Math.Clamp(distance / 200, 0.3, 1.1);

    this.drawAim();
    this.onAimChange(this.angle, this.power);
  }

  public fire() {
    if (this.firing) return;

    this.firing = true;
    this.dragging = false;
    this.aimGraphics.clear();
    this.streamGraphics.clear();

    let elapsed = 0;
    const speed = 260 + this.power * 200;
    let finished = false;

    const finish = (result: Result) => {
      if (finished) return;
      finished = true;
      this.shotEvent?.remove();
      this.firing = false;
      this.onResult(result);
    };

    this.shotEvent = this.time.addEvent({
      delay: 16,
      loop: true,
      callback: () => {
        elapsed += 0.016;

        const x =
          GAME_CONFIG.startX +
          Math.cos(this.angle) * speed * elapsed;

        const y =
          GAME_CONFIG.startY +
          Math.sin(this.angle) * speed * elapsed +
          0.5 * GAME_CONFIG.gravity * elapsed * elapsed;

        this.streamGraphics.fillStyle(0xe6b52e, 1);
        this.streamGraphics.fillCircle(x, y, 5);

        const target = GAME_CONFIG.target;

        if (
          x >= target.left &&
          x <= target.right &&
          y >= target.top &&
          y <= target.bottom
        ) {
          finish('hit');
          return;
        }

        if (x > 960 || y > 570 || elapsed > 3) {
          finish('miss');
        }
      },
    });
  }

  public resetShot() {
    this.shotEvent?.remove();
    this.firing = false;
    this.dragging = false;
    this.streamGraphics.clear();
    this.drawAim();
  }

  shutdown() {
    this.shotEvent?.remove();
    this.input.removeAllListeners();
  }
}
