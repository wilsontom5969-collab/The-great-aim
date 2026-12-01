import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';

type Result = 'hit' | 'miss';
type DragMode = 'body' | 'pressure' | null;

export class GameScene extends Phaser.Scene {
  private aimGraphics!: Phaser.GameObjects.Graphics;
  private streamGraphics!: Phaser.GameObjects.Graphics;
  private characterBody!: Phaser.GameObjects.Container;

  private bodyAngle = 0;
  private pressure = GAME_CONFIG.initialPower;
  private firing = false;
  private dragMode: DragMode = null;
  private bodyDragOffset = 0;
  private droplets: Array<{
    sprite: Phaser.GameObjects.Ellipse;
    vx: number;
    vy: number;
    age: number;
    landed: boolean;
    bounces: number;
  }> = [];

  private emissionAccumulator = 0;
  private emittedDroplets = 0;
  private readonly maxDroplets = 64;
  private readonly emissionInterval = 90;
  private emissionDone = false;
  private enteredDroplets = 0;

  private onResult: (result: Result) => void;
  private onAimChange: (angle: number, pressure: number) => void;

  constructor(
    onResult: (result: Result) => void,
    onAimChange: (angle: number, pressure: number) => void
  ) {
    super('GameScene');
    this.onResult = onResult;
    this.onAimChange = onAimChange;
  }

  private get pivotX() { return GAME_CONFIG.startX; }
  private get pivotY() { return GAME_CONFIG.startY; }

  // The stream direction follows the upper-body rotation.
  private get streamAngle() {
    return this.bodyAngle - 0.15;
  }

  // Stream origin rotates with the upper body.
  private get streamOrigin() {
    const localX = 34;
    const localY = -55;
    const c = Math.cos(this.bodyAngle);
    const s = Math.sin(this.bodyAngle);

    return {
      x: this.pivotX + localX * c - localY * s,
      y: this.pivotY + localX * s + localY * c,
    };
  }

  private getBodyHandle() {
    return {
      x: this.pivotX + Math.cos(this.bodyAngle) * 85,
      y: this.pivotY - 70 + Math.sin(this.bodyAngle) * 85,
    };
  }

  private getPressureHandle() {
    const origin = this.streamOrigin;
    const distance = 70 + this.pressure * 110;

    return {
      x: origin.x + Math.cos(this.streamAngle) * distance,
      y: origin.y + Math.sin(this.streamAngle) * distance,
    };
  }

  create() {
    this.drawEnvironment();

    this.aimGraphics = this.add.graphics();
    this.streamGraphics = this.add.graphics();

    this.drawCharacter();
    this.drawTarget();
    this.drawControls();

    this.input.on('pointerdown', this.handlePointerDown, this);
    this.input.on('pointermove', this.handlePointerMove, this);
    this.input.on('pointerup', this.handlePointerUp, this);
    this.input.on('pointerupoutside', this.handlePointerUp, this);

    this.onAimChange(this.streamAngle, this.pressure);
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

  }

  private drawCharacter() {
    const x = this.pivotX;
    const y = this.pivotY;

    // Legs stay planted and do not rotate.
    this.add.rectangle(x - 18, y + 28, 17, 48, 0x303947);
    this.add.rectangle(x + 18, y + 28, 17, 48, 0x303947);

    // Upper body rotates around the hip pivot.
    this.characterBody = this.add.container(x, y);

    const torso = this.add.rectangle(0, -38, 66, 100, 0x426d9e);
    const leftArm = this.add.rectangle(-38, -55, 17, 65, 0xf1c7a5);
    const rightArm = this.add.rectangle(38, -55, 17, 65, 0xf1c7a5);
    const head = this.add.circle(0, -100, 27, 0xf1c7a5);
    const hair = this.add.ellipse(0, -105, 48, 18, 0x343b48);

    this.characterBody.add([torso, leftArm, rightArm, head, hair]);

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

    this.add.text(765, 510, 'TARGET', {
      fontSize: '13px',
      color: '#343b48',
      fontStyle: 'bold',
    });
  }

  private drawControls() {
    const g = this.aimGraphics;
    g.clear();

    if (this.firing) return;

    const origin = this.streamOrigin;
    const tip = this.getPressureHandle();

    // Compact pressure arrow. Its direction follows the body.
    const dx = Math.cos(this.streamAngle);
    const dy = Math.sin(this.streamAngle);
    const headLength = 17;
    const headWidth = 9;

    const baseX = tip.x - dx * headLength;
    const baseY = tip.y - dy * headLength;
    const perpX = -dy * headWidth;
    const perpY = dx * headWidth;

    g.lineStyle(4, 0x16a36a, 0.95);
    g.lineBetween(origin.x, origin.y, tip.x, tip.y);

    g.fillStyle(0x16a36a, 1);
    g.fillTriangle(
      tip.x, tip.y,
      baseX + perpX, baseY + perpY,
      baseX - perpX, baseY - perpY
    );

    // Small circular grip makes the arrow tip easy to grab.
    g.fillStyle(0xffffff, 1);
    g.fillCircle(tip.x, tip.y, 5);
    g.lineStyle(2, 0x16a36a, 1);
    g.strokeCircle(tip.x, tip.y, 5);
  }

  private handlePointerDown(pointer: Phaser.Input.Pointer) {
    if (this.firing) return;

    const pressure = this.getPressureHandle();
    const pressureDistance = Phaser.Math.Distance.Between(
      pointer.x, pointer.y, pressure.x, pressure.y
    );

    // The pressure arrow controls pressure only.
    if (pressureDistance < 30) {
      this.dragMode = 'pressure';
      this.updatePressure(pointer.x, pointer.y);
      return;
    }

    // Convert the pointer into the upper body's unrotated local space.
    const dx = pointer.x - this.pivotX;
    const dy = pointer.y - this.pivotY;
    const c = Math.cos(this.bodyAngle);
    const sn = Math.sin(this.bodyAngle);
    const localX = dx * c + dy * sn;
    const localY = -dx * sn + dy * c;

    // Hit areas match the visible torso, head and arms.
    const onTorso =
      Math.abs(localX) <= 34 &&
      localY >= -88 && localY <= 12;

    const headX = localX / 27;
    const headY = (localY + 100) / 27;
    const onHead = headX * headX + headY * headY <= 1;

    const onLeftArm =
      Math.abs(localX + 38) <= 13 &&
      localY >= -87 && localY <= -22;

    const onRightArm =
      Math.abs(localX - 38) <= 13 &&
      localY >= -87 && localY <= -22;

    if (onTorso || onHead || onLeftArm || onRightArm) {
      this.dragMode = 'body';

      // Preserve the exact point where the player grabbed the body.
      const pointerAngle = Math.atan2(
        pointer.y - (this.pivotY - 70),
        pointer.x - this.pivotX
      );

      this.bodyDragOffset = pointerAngle - this.bodyAngle;
    }
  }

  private handlePointerMove(pointer: Phaser.Input.Pointer) {
    if (!this.dragMode || this.firing) return;

    if (this.dragMode === 'body') {
      this.updateBody(pointer.x, pointer.y);
    } else {
      this.updatePressure(pointer.x, pointer.y);
    }
  }

  private handlePointerUp() {
    this.dragMode = null;
  }

  private updateBody(pointerX: number, pointerY: number) {
    const dx = pointerX - this.pivotX;
    const dy = pointerY - (this.pivotY - 70);

    const pointerAngle = Math.atan2(dy, dx);

    this.bodyAngle = Phaser.Math.Clamp(
      pointerAngle - this.bodyDragOffset,
      -0.85,
      0.85
    );

    this.characterBody.setRotation(this.bodyAngle);
    this.refreshControls();
  }

  private updatePressure(pointerX: number, pointerY: number) {
    const origin = this.streamOrigin;
    const dx = pointerX - origin.x;
    const dy = pointerY - origin.y;

    // Pressure is measured along the body's current stream direction.
    const projectedDistance =
      dx * Math.cos(this.streamAngle) +
      dy * Math.sin(this.streamAngle);

    this.pressure = Phaser.Math.Clamp(
      (projectedDistance - 70) / 110,
      0.3,
      1.1
    );

    this.refreshControls();
  }

  private refreshControls() {
    this.drawControls();
    this.onAimChange(this.streamAngle, this.pressure);
  }

  public fire() {
    if (this.firing) return;

    this.firing = true;
    this.dragMode = null;
    this.aimGraphics.clear();
    this.streamGraphics.clear();

    this.droplets.forEach((droplet) => droplet.sprite.destroy());
    this.droplets = [];

    this.emissionAccumulator = 0;
    this.emittedDroplets = 0;
    this.emissionDone = false;
    this.enteredDroplets = 0;
  }

  // Phaser updates every droplet independently.
  update(_time: number, delta: number) {
    if (!this.firing) return;

    const dt = Math.min(delta / 1000, 0.05);

    // Emit droplets one after another to create a continuous-looking stream.
    if (!this.emissionDone) {
      this.emissionAccumulator += delta;

      while (
        this.emissionAccumulator >= this.emissionInterval &&
        this.emittedDroplets < this.maxDroplets
      ) {
        this.emissionAccumulator -= this.emissionInterval;
        this.emitDroplet();
      }

      if (this.emittedDroplets >= this.maxDroplets) {
        this.emissionDone = true;
      }
    }

    const opening = GAME_CONFIG.toiletOpening;

    for (const droplet of this.droplets) {
      // Landed droplets stay exactly where they hit.
      if (droplet.landed) continue;

      droplet.age += dt;
      droplet.vy += GAME_CONFIG.gravity * dt;

      const previousX = droplet.sprite.x;
      const previousY = droplet.sprite.y;

      const x = previousX + droplet.vx * dt;
      const y = previousY + droplet.vy * dt;

      // Check the complete movement segment so fast droplets cannot
      // skip over the toilet opening between frames.
      const distance = Phaser.Math.Distance.Between(
        previousX, previousY, x, y
      );
      const samples = Math.max(1, Math.ceil(distance / 2));
      let enteredToilet = false;

      // A droplet must enter through the upper side of the bowl.
      // Passing beside it or hitting its outer body does not count.
      const descendingIntoOpening =
        droplet.vy > 0 &&
        previousY < opening.y + opening.radiusY &&
        y >= previousY;

      if (descendingIntoOpening) {
        for (let sample = 1; sample <= samples; sample++) {
          const t = sample / samples;
          const sampleX = Phaser.Math.Linear(previousX, x, t);
          const sampleY = Phaser.Math.Linear(previousY, y, t);

          const bowlX = (sampleX - opening.x) / opening.radiusX;
          const bowlY = (sampleY - opening.y) / opening.radiusY;

          if (
            bowlY >= -1 &&
            bowlY <= 1 &&
            bowlX * bowlX + bowlY * bowlY <= 1
          ) {
            enteredToilet = true;
            break;
          }
        }
      }

      if (enteredToilet) {
        // It has gone inside: remove it immediately from the visible scene.
        droplet.sprite.destroy();
        droplet.landed = true;
        this.enteredDroplets++;
        continue;
      }

      droplet.sprite.setPosition(x, y);
      droplet.sprite.setRotation(Math.atan2(droplet.vy, droplet.vx));

      // Screen edges stop the droplet.
      if (x < 0 || x > 960) {
        droplet.landed = true;
        droplet.vx = 0;
        droplet.vy = 0;
        droplet.sprite.setPosition(
          Phaser.Math.Clamp(x, 0, 960),
          Phaser.Math.Clamp(y, 0, 470)
        );
        continue;
      }

      // Ground impact: each droplet gets its own bounce and scatter.
      if (y >= 470) {
        droplet.sprite.setPosition(x, 470);
        droplet.bounces++;

        // Bounce upward, losing energy on every ground contact.
        droplet.vy = -Math.abs(droplet.vy) * 0.32;

        // Independent sideways movement begins ONLY after landing.
        droplet.vx =
          droplet.vx * 0.35 + Phaser.Math.FloatBetween(-55, 55);

        // Allow a few small bounces before the droplet settles.
        if (droplet.bounces >= 3 || Math.abs(droplet.vy) < 14) {
          droplet.landed = true;
          droplet.vx = 0;
          droplet.vy = 0;
        }
      }
    }
    // Finish only after every emitted droplet has landed or disappeared.
    if (
      this.emissionDone &&
      this.droplets.length > 0 &&
      this.droplets.every((droplet) => droplet.landed)
    ) {
      this.firing = false;
      const successRate =
        this.emittedDroplets > 0
          ? this.enteredDroplets / this.emittedDroplets
          : 0;

      this.onResult(successRate >= 0.95 ? 'hit' : 'miss');
    }
  }

  private emitDroplet() {
    const origin = this.streamOrigin;
    const angle = this.streamAngle;

    // Pressure determines speed; gravity curves each droplet downward.
    // Calibrated launch speed: pressure now has a meaningful effect.
    const baseSpeed = (390 + this.pressure * 220) * 0.35;

    // Tiny variations create a natural stream without scattering it.
    const speed = baseSpeed * Phaser.Math.FloatBetween(0.982, 1.018);
    const dropAngle = angle + Phaser.Math.FloatBetween(-0.014, 0.014);

    // Teardrop-like shape, aligned with its own flight direction.
    const sprite = this.add.ellipse(
      origin.x + Phaser.Math.FloatBetween(-2, 2),
      origin.y + Phaser.Math.FloatBetween(-1.5, 1.5),
      Phaser.Math.FloatBetween(8, 11),
      Phaser.Math.FloatBetween(4.5, 6),
      0xe6b52e,
      0.95
    );
    sprite.setRotation(dropAngle);

    this.droplets.push({
      sprite,
      vx: Math.cos(dropAngle) * speed,
      vy: Math.sin(dropAngle) * speed,
      age: 0,
      landed: false,
      bounces: 0,
    });

    this.emittedDroplets++;
  }

  public resetShot() {
    this.firing = false;
    this.dragMode = null;

    // Keep the previous attempt visible.
    // The next fire() call clears it when GO is pressed.

    this.emissionAccumulator = 0;
    this.emittedDroplets = 0;
    this.emissionDone = false;
    this.enteredDroplets = 0;

    this.streamGraphics.clear();
    this.drawControls();
  }

  shutdown() {
    this.droplets.forEach((droplet) => droplet.sprite.destroy());
    this.droplets = [];
    this.input.removeAllListeners();
  }
}
