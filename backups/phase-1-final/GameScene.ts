import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';

type Result = 'hit' | 'miss';
type DragMode = 'body' | 'aim' | null;

export class GameScene extends Phaser.Scene {
  private characterBody!: Phaser.GameObjects.Container;
  private controlGraphics!: Phaser.GameObjects.Graphics;
  private streamGraphics!: Phaser.GameObjects.Graphics;

  private bodyAngle = 0;
  private aimAngle = GAME_CONFIG.initialAngle;
  private power = GAME_CONFIG.initialPower;

  private dragMode: DragMode = null;
  private firing = false;
  private shotEvent?: Phaser.Time.TimerEvent;

  private readonly pivotX = GAME_CONFIG.startX;
  private readonly pivotY = GAME_CONFIG.startY - 25;

  private readonly aimOriginX = GAME_CONFIG.startX + 35;
  private readonly aimOriginY = GAME_CONFIG.startY - 55;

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
    this.createCharacter();

    this.controlGraphics = this.add.graphics();
    this.streamGraphics = this.add.graphics();

    this.drawTarget();
    this.drawControls();

    this.input.on('pointerdown', this.handlePointerDown, this);
    this.input.on('pointermove', this.handlePointerMove, this);
    this.input.on('pointerup', this.handlePointerUp, this);
    this.input.on('pointerupoutside', this.handlePointerUp, this);

    this.onAimChange(this.aimAngle, this.power);
  }

  private drawEnvironment() {
    const g = this.add.graphics();

    g.fillStyle(0xe8e9ed);
    g.fillRect(0, 0, 960, 470);

    g.fillStyle(0xb9bdc5);
    g.fillRect(0, 470, 960, 130);

    g.lineStyle(2, 0xa3a8b1, 0.6);
    for (let x = 0; x <= 960; x += 80) {
      g.lineBetween(x, 470, x, 600);
    }
    g.lineBetween(0, 535, 960, 535);

    g.lineStyle(1, 0xd3d6dc, 0.8);
    for (let x = 0; x <= 960; x += 120) {
      g.lineBetween(x, 0, x, 470);
    }
    g.lineBetween(0, 235, 960, 235);

    g.fillStyle(0xffffff, 0.8);
    g.fillRoundedRect(40, 35, 170, 75, 8);
    g.fillStyle(0x9ca3af);
    g.fillRect(55, 50, 140, 4);

    this.add.text(55, 67, 'THE GREAT AIM', {
      fontSize: '16px',
      color: '#333944',
      fontStyle: 'bold',
    });

    this.add.text(35, 565, 'BLUE = BODY POSITION     GREEN = AIM', {
      fontSize: '12px',
      color: '#555b66',
    });
  }

  private createCharacter() {
    const x = this.pivotX;
    const y = GAME_CONFIG.startY;

    // Fixed lower body
    this.add.rectangle(x - 18, y + 28, 17, 48, 0x303947);
    this.add.rectangle(x + 18, y + 28, 17, 48, 0x303947);

    // Upper body rotates independently around the hips
    this.characterBody = this.add.container(this.pivotX, this.pivotY);

    const torso = this.add.rectangle(0, -28, 66, 82, 0x426d9e);
    const head = this.add.circle(0, -88, 27, 0xf1c7a5);
    const hair = this.add.ellipse(0, -94, 48, 18, 0x343b48);

    const leftArm = this.add.rectangle(-39, -32, 17, 62, 0xf1c7a5);
    const rightArm = this.add.rectangle(39, -32, 17, 62, 0xf1c7a5);

    this.characterBody.add([
      torso,
      leftArm,
      rightArm,
      head,
      hair,
    ]);

    this.add.text(x - 55, y + 85, 'PLAYER', {
      fontSize: '11px',
      color: '#343b48',
      fontStyle: 'bold',
    });
  }

  private drawTarget() {
    const g = this.add.graphics();

    g.fillStyle(0xffffff);
    g.fillRoundedRect(790, 350, 65, 85, 10);
    g.fillRoundedRect(735, 410, 125, 65, 28);

    g.fillStyle(0x6c879d);
    g.fillEllipse(797, 420, 85, 22);

    g.fillStyle(0xffffff);
    g.fillRoundedRect(775, 455, 45, 48, 10);

    g.lineStyle(2, 0x16a36a, 0.9);
    g.strokeCircle(797, 420, 34);

    this.add.text(765, 510, 'TARGET', {
      fontSize: '13px',
      color: '#343b48',
      fontStyle: 'bold',
    });
  }

  private getBodyHandle() {
    return {
      x: this.pivotX + Math.cos(this.bodyAngle) * 85,
      y: this.pivotY - 70 + Math.sin(this.bodyAngle) * 85,
    };
  }

  private getAimHandle() {
    const length = 90 + this.power * 100;

    return {
      x: this.aimOriginX + Math.cos(this.aimAngle) * length,
      y: this.aimOriginY + Math.sin(this.aimAngle) * length,
    };
  }

  private drawControls() {
    const g = this.controlGraphics;
    g.clear();

    if (this.firing) return;

    // Blue body-position control
    const bodyHandle = this.getBodyHandle();

    g.lineStyle(3, 0x2878d0, 0.65);
    g.lineBetween(this.pivotX, this.pivotY - 5, bodyHandle.x, bodyHandle.y);

    g.fillStyle(0x2878d0, 0.18);
    g.fillCircle(bodyHandle.x, bodyHandle.y, 20);
    g.fillStyle(0x2878d0, 1);
    g.fillCircle(bodyHandle.x, bodyHandle.y, 10);

    // Green aiming control
    const aimHandle = this.getAimHandle();

    g.lineStyle(5, 0x16a36a, 1);
    g.lineBetween(
      this.aimOriginX,
      this.aimOriginY,
      aimHandle.x,
      aimHandle.y
    );

    g.fillStyle(0x16a36a, 0.18);
    g.fillCircle(aimHandle.x, aimHandle.y, 22);
    g.fillStyle(0x16a36a, 1);
    g.fillCircle(aimHandle.x, aimHandle.y, 11);

    // Predicted trajectory
    const speed = 260 + this.power * 200;

    g.lineStyle(2, 0x16a36a, 0.3);

    for (let t = 0.1; t <= 1.4; t += 0.13) {
      const px =
        this.aimOriginX + Math.cos(this.aimAngle) * speed * t;

      const py =
        this.aimOriginY +
        Math.sin(this.aimAngle) * speed * t +
        0.5 * GAME_CONFIG.gravity * t * t;

      if (py > 470 || px > 930) break;

      g.fillStyle(0x16a36a, 0.5);
      g.fillCircle(px, py, 3);
    }

    this.addControlLabels();
  }

  private addControlLabels() {
    // Labels are redrawn as part of the control layer.
    // Kept separate from the character artwork.
    this.children.list
      .filter((child) =>
        child instanceof Phaser.GameObjects.Text &&
        (child.name === 'body-label' || child.name === 'aim-label')
      )
      .forEach((child) => child.destroy());

    const body = this.getBodyHandle();
    const aim = this.getAimHandle();

    const bodyLabel = this.add.text(body.x + 16, body.y - 12, 'BODY', {
      fontSize: '11px',
      color: '#155ca8',
      fontStyle: 'bold',
    });
    bodyLabel.setName('body-label');

    const aimLabel = this.add.text(aim.x + 14, aim.y - 12, 'AIM', {
      fontSize: '11px',
      color: '#087c4d',
      fontStyle: 'bold',
    });
    aimLabel.setName('aim-label');
  }

  private handlePointerDown(pointer: Phaser.Input.Pointer) {
    if (this.firing) return;

    const body = this.getBodyHandle();
    const aim = this.getAimHandle();

    const bodyDistance = Phaser.Math.Distance.Between(
      pointer.x, pointer.y, body.x, body.y
    );

    const aimDistance = Phaser.Math.Distance.Between(
      pointer.x, pointer.y, aim.x, aim.y
    );

    if (bodyDistance < 35) {
      this.dragMode = 'body';
    } else if (aimDistance < 40) {
      this.dragMode = 'aim';
    }
  }

  private handlePointerMove(pointer: Phaser.Input.Pointer) {
    if (!this.dragMode || this.firing) return;

    if (this.dragMode === 'body') {
      const dx = pointer.x - this.pivotX;
      const dy = pointer.y - (this.pivotY - 70);

      this.bodyAngle = Phaser.Math.Clamp(
        Math.atan2(dy, dx),
        -0.85,
        0.85
      );

      this.characterBody.setRotation(this.bodyAngle);
    }

    if (this.dragMode === 'aim') {
      const dx = pointer.x - this.aimOriginX;
      const dy = pointer.y - this.aimOriginY;

      if (dx < 10) return;

      this.aimAngle = Phaser.Math.Clamp(
        Math.atan2(dy, dx),
        -1.3,
        0.9
      );

      this.power = Phaser.Math.Clamp(
        Math.sqrt(dx * dx + dy * dy) / 200,
        0.3,
        1.1
      );

      this.onAimChange(this.aimAngle, this.power);
    }

    this.drawControls();
  }

  private handlePointerUp() {
    this.dragMode = null;
  }

  public fire() {
    if (this.firing) return;

    this.firing = true;
    this.controlGraphics.clear();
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
          this.aimOriginX +
          Math.cos(this.aimAngle) * speed * elapsed;

        const y =
          this.aimOriginY +
          Math.sin(this.aimAngle) * speed * elapsed +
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
    this.dragMode = null;
    this.streamGraphics.clear();
    this.drawControls();
  }

  shutdown() {
    this.shotEvent?.remove();
    this.input.removeAllListeners();
  }
}
