import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';

type Result = 'hit' | 'miss' | 'bladder_timeout';
type DragMode = 'body' | 'pressure' | null;

interface EmissionAttempt {
  id: number;
  emittedDroplets: number;
  enteredDroplets: number;
  closed: boolean;
  evaluated: boolean;
  cleanupStarted: boolean;
  cleanupDelayRemainingMs: number;
  cleanupElapsedMs: number;
  cleanupDone: boolean;
}

// Replacement character sprite metrics (1208x1302 PNG, visible alpha bounds y=1..1237)
const CHARACTER_IMAGE_WIDTH = 1208;
const CHARACTER_IMAGE_HEIGHT = 1302;
const CHARACTER_VISIBLE_TOP = 1;
const CHARACTER_VISIBLE_BOTTOM = 1237;
const CHARACTER_VISIBLE_HEIGHT = CHARACTER_VISIBLE_BOTTOM - CHARACTER_VISIBLE_TOP;

// Original placeholder character height: head top (y - 127) to feet bottom (y + 52) = 179px
const ORIGINAL_CHARACTER_HEIGHT = 179;
const CHARACTER_SCALE = ORIGINAL_CHARACTER_HEIGHT / CHARACTER_VISIBLE_HEIGHT;

// Anatomical landmarks in character01.png coordinates
const CHARACTER_WAIST_Y = 780;
const CHARACTER_BEND_TOP_Y = 660;
const CHARACTER_BEND_BOTTOM_Y = 805;
const CHARACTER_PELVIS_X = 685;
const CHARACTER_PELVIS_Y = 810;

type LocationKey =
  | 'location1'
  | 'location2'
  | 'location3'
  | 'location4'
  | 'location5'
  | 'location6'
  | 'location7'
  | 'location8'
  | 'location9'
  | 'location10'
  | 'location11'
  | 'location12'
  | 'location13'
  | 'location14'
  | 'location15'
  | 'location16'
  | 'location17'
  | 'location18';

interface SpawnRegion {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

interface SolidCollider {
  left: number;
  right: number;
  top: number;
  bottom: number;
  radius: number;
}

interface LevelLayout {
  backgroundKey: LocationKey;
  targetType: 'toilet' | 'bush' | 'target';
  allowAngledEntry?: boolean;
  characterX: number;
  characterGroundY: number;
  spawnRegions?: SpawnRegion[];
  colliders?: SolidCollider[];
  target: {
    x: number;
    y: number;
    radiusX: number;
    radiusY: number;
  };
  groundY: number;
  targetLabelX: number;
  targetLabelY: number;
  targetLabelColor?: string;
}

const BASE_TOILET_OPENING_X = GAME_CONFIG.toiletOpening.x;
const RANDOM_MIN_TARGET_DISTANCE = 305;
const RANDOM_MAX_TARGET_DISTANCE = 485;
const RANDOM_MIN_CONSECUTIVE_DELTA = 42;

const LEVEL_LAYOUTS: Record<number, LevelLayout> = {
  // Location 1 (Levels 1-2): Toilet target (inner hole: 18x6)
  1: {
    backgroundKey: 'location1',
    targetType: 'toilet',
    characterX: 340,
    characterGroundY: 470,
    target: {
      x: 635,
      y: GAME_CONFIG.toiletOpening.y,
      radiusX: 18,
      radiusY: 6,
    },
    groundY: 470,
    targetLabelX: 618,
    targetLabelY: 510,
  },
  2: {
    backgroundKey: 'location1',
    targetType: 'toilet',
    characterX: 225,
    characterGroundY: 470,
    target: {
      x: 760,
      y: GAME_CONFIG.toiletOpening.y,
      radiusX: 18,
      radiusY: 6,
    },
    groundY: 470,
    targetLabelX: 743,
    targetLabelY: 510,
  },
  // Location 2 (Levels 3-4): Meadow grass bush target (~20% more forgiving: 55x31)
  3: {
    backgroundKey: 'location2',
    targetType: 'bush',
    characterX: 390,
    characterGroundY: 475,
    target: {
      x: 768,
      y: 426,
      radiusX: 55,
      radiusY: 31,
    },
    groundY: 490,
    targetLabelX: 748,
    targetLabelY: 474,
  },
  4: {
    backgroundKey: 'location2',
    targetType: 'bush',
    characterX: 240,
    characterGroundY: 475,
    target: {
      x: 768,
      y: 426,
      radiusX: 55,
      radiusY: 31,
    },
    groundY: 490,
    targetLabelX: 748,
    targetLabelY: 474,
  },
  // Location 3 (Levels 5-6): Elevated hill + lower-right grass bush target (~20% more forgiving: 46x26)
  5: {
    backgroundKey: 'location3',
    targetType: 'bush',
    characterX: 295,
    characterGroundY: 252,
    target: {
      x: 818,
      y: 518,
      radiusX: 46,
      radiusY: 26,
    },
    groundY: 540,
    targetLabelX: 798,
    targetLabelY: 552,
    targetLabelColor: '#f3f4f6',
  },
  6: {
    backgroundKey: 'location3',
    targetType: 'bush',
    characterX: 185,
    characterGroundY: 245,
    target: {
      x: 818,
      y: 518,
      radiusX: 46,
      radiusY: 26,
    },
    groundY: 540,
    targetLabelX: 798,
    targetLabelY: 552,
    targetLabelColor: '#f3f4f6',
  },
  // Location 4 (Level 7): Rainy Alley
  7: {
    backgroundKey: 'location4',
    targetType: 'target',
    allowAngledEntry: true,
    characterX: 335,
    characterGroundY: 494,
    spawnRegions: [{ minX: 260, maxX: 405, minY: 461, maxY: 527 }],
    colliders: [
      { left: 696, right: 708, top: 306, bottom: 338, radius: 4 },
      { left: 760, right: 774, top: 288, bottom: 328, radius: 5 },
      { left: 702, right: 774, top: 342, bottom: 378, radius: 12 },
      { left: 714, right: 782, top: 376, bottom: 420, radius: 12 },
      { left: 726, right: 790, top: 416, bottom: 462, radius: 12 },
    ],
    target: { x: 734, y: 316, radiusX: 22, radiusY: 18 },
    groundY: 483,
    targetLabelX: 714,
    targetLabelY: 480,
    targetLabelColor: '#f3f4f6',
  },
  // Location 5 (Level 8): Haunted Graveyard
  8: {
    backgroundKey: 'location5',
    targetType: 'target',
    characterX: 355,
    characterGroundY: 495,
    spawnRegions: [{ minX: 280, maxX: 435, minY: 470, maxY: 520 }],
    colliders: [
      { left: 794, right: 838, top: 312, bottom: 382, radius: 6 },
      { left: 702, right: 738, top: 370, bottom: 392, radius: 5 },
      { left: 786, right: 804, top: 370, bottom: 392, radius: 5 },
      { left: 706, right: 816, top: 386, bottom: 496, radius: 14 },
    ],
    target: { x: 762, y: 376, radiusX: 24, radiusY: 6 },
    groundY: 505,
    targetLabelX: 742,
    targetLabelY: 515,
    targetLabelColor: '#f3f4f6',
  },
  // Location 6 (Level 9): Space Station
  9: {
    backgroundKey: 'location6',
    targetType: 'target',
    allowAngledEntry: true,
    characterX: 330,
    characterGroundY: 494,
    spawnRegions: [{ minX: 255, maxX: 410, minY: 444, maxY: 538 }],
    colliders: [
      { left: 726, right: 786, top: 300, bottom: 328, radius: 8 },
      { left: 690, right: 712, top: 328, bottom: 391, radius: 8 },
      { left: 758, right: 796, top: 340, bottom: 422, radius: 12 },
      { left: 678, right: 806, top: 378, bottom: 471, radius: 12 },
    ],
    target: { x: 736, y: 355, radiusX: 20, radiusY: 20 },
    groundY: 483,
    targetLabelX: 716,
    targetLabelY: 477,
    targetLabelColor: '#f3f4f6',
  },
  // Location 7 (Level 10): Dinosaur Park
  10: {
    backgroundKey: 'location7',
    targetType: 'target',
    characterX: 375,
    characterGroundY: 495,
    spawnRegions: [{ minX: 325, maxX: 430, minY: 475, maxY: 525 }],
    colliders: [
      { left: 761, right: 784, top: 356, bottom: 410, radius: 4 },
      { left: 710, right: 735, top: 370, bottom: 412, radius: 4 },
      { left: 714, right: 782, top: 408, bottom: 446, radius: 12 },
      { left: 696, right: 794, top: 444, bottom: 504, radius: 10 },
    ],
    target: { x: 748, y: 403, radiusX: 13, radiusY: 4 },
    groundY: 495,
    targetLabelX: 728,
    targetLabelY: 502,
    targetLabelColor: '#2b313c',
  },
  // Location 8 (Level 11): Haunted Subway
  11: {
    backgroundKey: 'location8',
    targetType: 'target',
    characterX: 320,
    characterGroundY: 505,
    spawnRegions: [{ minX: 250, maxX: 385, minY: 461, maxY: 549 }],
    colliders: [
      { left: 660, right: 684, top: 375, bottom: 393, radius: 4 },
      { left: 716, right: 740, top: 375, bottom: 393, radius: 4 },
      { left: 662, right: 738, top: 389, bottom: 480, radius: 8 },
    ],
    target: { x: 700, y: 382, radiusX: 16, radiusY: 6 },
    groundY: 477,
    targetLabelX: 680,
    targetLabelY: 491,
    targetLabelColor: '#f3f4f6',
  },
  // Location 9 (Level 12): Ichiraku Ramen
  12: {
    backgroundKey: 'location9',
    targetType: 'target',
    characterX: 330,
    characterGroundY: 552,
    spawnRegions: [{ minX: 265, maxX: 405, minY: 535, maxY: 572 }],
    colliders: [
      { left: 718, right: 728, top: 364, bottom: 378, radius: 3 },
      { left: 762, right: 772, top: 364, bottom: 378, radius: 3 },
      { left: 722, right: 768, top: 376, bottom: 400, radius: 8 },
      { left: 645, right: 865, top: 396, bottom: 495, radius: 6 },
    ],
    target: { x: 745, y: 370, radiusX: 17, radiusY: 5 },
    groundY: 500,
    targetLabelX: 725,
    targetLabelY: 420,
    targetLabelColor: '#f3f4f6',
  },
  // Location 10 (Level 13): Hot Spring Sky Deck
  13: {
    backgroundKey: 'location10',
    targetType: 'target',
    characterX: 330,
    characterGroundY: 485,
    spawnRegions: [{ minX: 245, maxX: 415, minY: 435, maxY: 535 }],
    colliders: [
      { left: 664, right: 682, top: 396, bottom: 416, radius: 5 },
      { left: 766, right: 794, top: 366, bottom: 416, radius: 6 },
      { left: 668, right: 786, top: 415, bottom: 466, radius: 10 },
    ],
    target: { x: 724, y: 406, radiusX: 42, radiusY: 8 },
    groundY: 465,
    targetLabelX: 704,
    targetLabelY: 485,
    targetLabelColor: '#2b313c',
  },
  // Location 11 (Level 14): Underwater Ocean
  14: {
    backgroundKey: 'location11',
    targetType: 'target',
    characterX: 335,
    characterGroundY: 485,
    spawnRegions: [{ minX: 250, maxX: 415, minY: 440, maxY: 535 }],
    colliders: [
      { left: 696, right: 710, top: 310, bottom: 332, radius: 5 },
      { left: 758, right: 772, top: 310, bottom: 332, radius: 5 },
      { left: 678, right: 792, top: 328, bottom: 452, radius: 22 },
    ],
    target: { x: 734, y: 318, radiusX: 24, radiusY: 8 },
    groundY: 475,
    targetLabelX: 714,
    targetLabelY: 492,
    targetLabelColor: '#2b313c',
  },
  // Location 12 (Level 15): Arctic Aurora
  15: {
    backgroundKey: 'location12',
    targetType: 'target',
    characterX: 320,
    characterGroundY: 480,
    spawnRegions: [{ minX: 235, maxX: 405, minY: 425, maxY: 535 }],
    colliders: [
      { left: 648, right: 688, top: 374, bottom: 398, radius: 6 },
      { left: 748, right: 788, top: 374, bottom: 398, radius: 6 },
      { left: 650, right: 786, top: 395, bottom: 456, radius: 12 },
    ],
    target: { x: 718, y: 386, radiusX: 30, radiusY: 8 },
    groundY: 475,
    targetLabelX: 698,
    targetLabelY: 495,
    targetLabelColor: '#2b313c',
  },
  // Location 13 (Level 16): Hokage Cliff Ramen Counter
  16: {
    backgroundKey: 'location13',
    targetType: 'target',
    characterX: 360,
    characterGroundY: 558,
    spawnRegions: [{ minX: 275, maxX: 445, minY: 540, maxY: 575 }],
    colliders: [
      { left: 722, right: 733, top: 350, bottom: 368, radius: 4 },
      { left: 779, right: 790, top: 350, bottom: 368, radius: 4 },
      { left: 726, right: 786, top: 366, bottom: 396, radius: 10 },
      { left: 576, right: 920, top: 394, bottom: 565, radius: 6 },
    ],
    target: { x: 756, y: 358, radiusX: 23, radiusY: 7 },
    groundY: 560,
    targetLabelX: 736,
    targetLabelY: 410,
    targetLabelColor: '#f3f4f6',
  },
  // Location 14 (Level 17): One Piece Sunny Beach
  17: {
    backgroundKey: 'location14',
    targetType: 'target',
    characterX: 315,
    characterGroundY: 445,
    spawnRegions: [
      { minX: 230, maxX: 395, minY: 425, maxY: 455 },
      { minX: 230, maxX: 395, minY: 500, maxY: 545 },
    ],
    colliders: [
      { left: 676, right: 689, top: 325, bottom: 342, radius: 4 },
      { left: 727, right: 740, top: 325, bottom: 342, radius: 4 },
      { left: 672, right: 744, top: 340, bottom: 438, radius: 12 },
      { left: 744, right: 764, top: 374, bottom: 436, radius: 6 },
    ],
    target: { x: 708, y: 332, radiusX: 19, radiusY: 7 },
    groundY: 450,
    targetLabelX: 688,
    targetLabelY: 445,
    targetLabelColor: '#2b313c',
  },
  // Location 15 (Level 18): Burger & Fries Wafer Land
  18: {
    backgroundKey: 'location15',
    targetType: 'target',
    characterX: 310,
    characterGroundY: 405,
    spawnRegions: [
      { minX: 225, maxX: 395, minY: 367, maxY: 422 },
      { minX: 225, maxX: 395, minY: 538, maxY: 583 },
    ],
    colliders: [
      { left: 644, right: 665, top: 316, bottom: 340, radius: 5 },
      { left: 745, right: 766, top: 316, bottom: 340, radius: 5 },
      { left: 648, right: 762, top: 338, bottom: 409, radius: 18 },
      { left: 605, right: 860, top: 406, bottom: 444, radius: 4 },
    ],
    target: { x: 705, y: 327, radiusX: 40, radiusY: 10 },
    groundY: 433,
    targetLabelX: 685,
    targetLabelY: 439,
    targetLabelColor: '#2b313c',
  },
  // Location 16 (Level 19): Torii Gate Night Shrine
  19: {
    backgroundKey: 'location16',
    targetType: 'target',
    characterX: 325,
    characterGroundY: 505,
    spawnRegions: [{ minX: 240, maxX: 405, minY: 450, maxY: 566 }],
    colliders: [
      { left: 678, right: 696, top: 373, bottom: 391, radius: 4 },
      { left: 740, right: 758, top: 373, bottom: 391, radius: 4 },
      { left: 672, right: 764, top: 389, bottom: 471, radius: 16 },
    ],
    target: { x: 718, y: 380, radiusX: 22, radiusY: 7 },
    groundY: 483,
    targetLabelX: 698,
    targetLabelY: 491,
    targetLabelColor: '#f3f4f6',
  },
  // Location 17 (Level 20): Castle Courtyard
  20: {
    backgroundKey: 'location17',
    targetType: 'target',
    characterX: 320,
    characterGroundY: 475,
    spawnRegions: [{ minX: 235, maxX: 405, minY: 435, maxY: 515 }],
    colliders: [
      { left: 744, right: 800, top: 300, bottom: 382, radius: 16 },
      { left: 676, right: 693, top: 376, bottom: 394, radius: 4 },
      { left: 739, right: 756, top: 376, bottom: 394, radius: 4 },
      { left: 678, right: 768, top: 392, bottom: 472, radius: 18 },
    ],
    target: { x: 716, y: 384, radiusX: 23, radiusY: 7 },
    groundY: 475,
    targetLabelX: 696,
    targetLabelY: 492,
    targetLabelColor: '#2b313c',
  },
  // Location 18 (Level 21): Sunset Luxury Rooftop
  21: {
    backgroundKey: 'location18',
    targetType: 'target',
    characterX: 325,
    characterGroundY: 505,
    spawnRegions: [{ minX: 240, maxX: 405, minY: 450, maxY: 566 }],
    colliders: [
      { left: 738, right: 766, top: 320, bottom: 415, radius: 10 },
      { left: 678, right: 696, top: 404, bottom: 422, radius: 4 },
      { left: 732, right: 746, top: 404, bottom: 422, radius: 4 },
      { left: 682, right: 760, top: 420, bottom: 493, radius: 14 },
    ],
    target: { x: 714, y: 411, radiusX: 18, radiusY: 7 },
    groundY: 488,
    targetLabelX: 694,
    targetLabelY: 516,
    targetLabelColor: '#2b313c',
  },
};

// Replacement toilet sprite metrics (3000x3000 PNG, visible alpha bounds x=538..2486, y=185..2870)
const TOILET_IMAGE_WIDTH = 3000;
const TOILET_IMAGE_HEIGHT = 3000;
const TOILET_VISIBLE_TOP = 185;
const TOILET_VISIBLE_BOTTOM = 2870;
const TOILET_VISIBLE_HEIGHT = TOILET_VISIBLE_BOTTOM - TOILET_VISIBLE_TOP;
const TOILET_DISPLAY_HEIGHT = 155;
const TOILET_SCALE = TOILET_DISPLAY_HEIGHT / TOILET_VISIBLE_HEIGHT;
const TOILET_BASE_GROUND_Y = 500;
const TOILET_OPENING_IMAGE_X = 1195;

const TOILET_WORLD_X =
  GAME_CONFIG.toiletOpening.x + (TOILET_IMAGE_WIDTH / 2 - TOILET_OPENING_IMAGE_X) * TOILET_SCALE;
const TOILET_WORLD_Y =
  TOILET_BASE_GROUND_Y - (TOILET_VISIBLE_BOTTOM - TOILET_IMAGE_HEIGHT / 2) * TOILET_SCALE;

// Solid collision segments calibrated to toilet01.png, leaving the pink bowl opening accessible.
const TOILET_PORCELAIN_RECTS = [
  // Open vertical lid
  { left: 828, right: 834, top: 345, bottom: 414, radius: 3 },
  // Rear tank
  { left: 834, right: 871, top: 355, bottom: 420, radius: 6 },
  // Front-left pink rim
  { left: 759, right: 768, top: 414, bottom: 422, radius: 4 },
  // Back-right pink rim
  { left: 826, right: 834, top: 414, bottom: 422, radius: 4 },
  // Main bowl outer body below the opening
  { left: 763, right: 858, top: 423, bottom: 447, radius: 12 },
  // Lower bowl taper
  { left: 777, right: 858, top: 441, bottom: 451, radius: 8 },
  // Narrow pedestal neck
  { left: 797, right: 858, top: 450, bottom: 466, radius: 6 },
  // Flared lower pedestal base
  { left: 774, right: 860, top: 466, bottom: 500, radius: 14 },
];

export class GameScene extends Phaser.Scene {
  private envGraphics!: Phaser.GameObjects.Graphics;
  private locationBgs = new Map<LocationKey, Phaser.GameObjects.Image>();
  private toiletSprite!: Phaser.GameObjects.Image;
  private targetLabel!: Phaser.GameObjects.Text;
  private aimGraphics!: Phaser.GameObjects.Graphics;
  private streamGraphics!: Phaser.GameObjects.Graphics;
  private characterMesh!: Phaser.GameObjects.Mesh;
  private characterBaseVertices: Array<{ x: number; y: number }> = [];

  private currentLevel = 1;
  private layout: LevelLayout = LEVEL_LAYOUTS[1];
  private activeCharacterX = LEVEL_LAYOUTS[1].characterX;
  private activeCharacterGroundY = LEVEL_LAYOUTS[1].characterGroundY;
  private lastRandomSpawn: { x: number; y: number } | null = null;

  private bodyAngle = 0;
  private pressure = GAME_CONFIG.initialPower;
  private gameplayActive = false;
  private emitting = false;
  private dragMode: DragMode = null;
  private activePointerId: number | null = null;
  private bodyDragOffset = 0;
  private droplets: Array<{
    attemptId: number;
    sprite: Phaser.GameObjects.Ellipse;
    vx: number;
    vy: number;
    age: number;
    enteringToilet: boolean;
    entryElapsedMs: number;
    landed: boolean;
    cleanedUp: boolean;
    bounces: number;
  }> = [];

  private emissionAccumulator = 0;
  private readonly maxDroplets = 64;
  // Tighter emission interval for a cohesive, continuous-looking water stream.
  private readonly emissionInterval = 48;
  private attempts: EmissionAttempt[] = [];
  private activeAttemptId: number | null = null;
  private nextAttemptId = 0;
  private levelAttemptCount = 0;

  private readonly bladderDurationMs = 50000;
  private bladderRemainingMs = 50000;
  private bladderStarted = false;
  private bladderActive = false;
  private bladderTimedOut = false;
  private levelWon = false;
  private victoryPending = false;
  private victoryDelayRemainingMs = 0;
  private victoryAccuracy = 0;
  private victoryFirstAttempt = false;
  private timeoutReported = false;

  private onResult: (result: Result, accuracy?: number, isFirstAttempt?: boolean) => void;
  private onAimChange: (angle: number, pressure: number) => void;
  private onEmittingChange?: (emitting: boolean) => void;
  private onBladderChange?: (ratio: number) => void;
  private onAimInstruction?: (message: string) => void;

  constructor(
    onResult: (result: Result, accuracy?: number, isFirstAttempt?: boolean) => void,
    onAimChange: (angle: number, pressure: number) => void,
    onEmittingChange?: (emitting: boolean) => void,
    onBladderChange?: (ratio: number) => void,
    onAimInstruction?: (message: string) => void
  ) {
    super('GameScene');
    this.onResult = onResult;
    this.onAimChange = onAimChange;
    this.onEmittingChange = onEmittingChange;
    this.onBladderChange = onBladderChange;
    this.onAimInstruction = onAimInstruction;
  }

  private get pivotX() { return this.activeCharacterX; }
  private get pivotY() {
    // Anchor the waist pivot so the visible bottom of the feet sits on characterGroundY.
    return (
      this.activeCharacterGroundY -
      (CHARACTER_VISIBLE_BOTTOM - CHARACTER_WAIST_Y) * CHARACTER_SCALE
    );
  }

  private get currentOpening() {
    return this.layout.target;
  }

  // The stream direction follows the upper-body rotation.
  private get streamAngle() {
    return this.bodyAngle - 0.15;
  }

  // Stream origin sits at the character's pelvic region and rotates with the upper body.
  private get streamOrigin() {
    const localX = (CHARACTER_PELVIS_X - CHARACTER_IMAGE_WIDTH / 2) * CHARACTER_SCALE;
    const localY = (CHARACTER_PELVIS_Y - CHARACTER_WAIST_Y) * CHARACTER_SCALE;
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

  private getLaunchSpeed() {
    return (390 + this.pressure * 220) * 0.35;
  }

  private getPressureHandle() {
    const origin = this.streamOrigin;
    const distance = 70 + this.pressure * 135;

    return {
      x: origin.x + Math.cos(this.streamAngle) * distance,
      y: origin.y + Math.sin(this.streamAngle) * distance,
    };
  }

  preload() {
    this.load.image('character01', '/characters/character01-hq.png');
    this.load.image('toilet01', '/toilets/toilet01.png');
    for (let i = 2; i <= 18; i++) {
      this.load.image(`location${i}`, `/locations/location${i}.png`);
    }
  }

  create() {
    this.cameras.main.setZoom(2);
    this.cameras.main.centerOn(GAME_CONFIG.width / 2, GAME_CONFIG.height / 2);

    this.createSmoothTexture('character01', 'character01-smooth', 1024);
    this.createSmoothTexture('toilet01', 'toilet01-smooth', 1024);

    this.drawEnvironment();

    this.aimGraphics = this.add.graphics();
    this.streamGraphics = this.add.graphics();

    this.drawCharacter();
    this.drawTarget();
    this.applyLevelLayout(this.currentLevel);
    this.drawControls();

    this.input.on('pointerdown', this.handlePointerDown, this);
    this.input.on('pointermove', this.handlePointerMove, this);
    this.input.on('pointerup', this.handlePointerUp, this);
    this.input.on('pointerupoutside', this.handlePointerUp, this);

    this.onAimChange(this.streamAngle, this.pressure);
  }

  private drawEnvironment() {
    const g = this.add.graphics();
    this.envGraphics = g;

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

    this.locationBgs.clear();
    for (let i = 2; i <= 18; i++) {
      const key = `location${i}` as LocationKey;
      const bg = this.add.image(480, 300, key);
      bg.setDisplaySize(960, 600);
      bg.setVisible(false);
      this.locationBgs.set(key, bg);
    }
  }


  private drawCharacter() {
    const columns = 20;
    const rows = 28;

    const vertices: number[] = [];
    const uvs: number[] = [];
    const triangles: number[] = [];

    this.characterBaseVertices = [];

    const point = (row: number, column: number) => {
      const sourceX = (column / columns) * CHARACTER_IMAGE_WIDTH;
      const sourceY = (row / rows) * CHARACTER_IMAGE_HEIGHT;

      // Phaser Mesh projects +Y upward (vy = -y), and WebGL textures have v=0 at the top.
      return {
        x: sourceX - CHARACTER_IMAGE_WIDTH / 2,
        y: CHARACTER_WAIST_Y - sourceY,
        u: sourceX / CHARACTER_IMAGE_WIDTH,
        v: sourceY / CHARACTER_IMAGE_HEIGHT,
      };
    };

    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const topLeft = point(row, column);
        const topRight = point(row, column + 1);
        const bottomLeft = point(row + 1, column);
        const bottomRight = point(row + 1, column + 1);

        triangles.push(
          topLeft.x, topLeft.y, topLeft.u, topLeft.v,
          bottomLeft.x, bottomLeft.y, bottomLeft.u, bottomLeft.v,
          topRight.x, topRight.y, topRight.u, topRight.v,

          topRight.x, topRight.y, topRight.u, topRight.v,
          bottomLeft.x, bottomLeft.y, bottomLeft.u, bottomLeft.v,
          bottomRight.x, bottomRight.y, bottomRight.u, bottomRight.v,
        );
      }
    }

    for (let i = 0; i < triangles.length; i += 4) {
      vertices.push(triangles[i], triangles[i + 1]);
      uvs.push(triangles[i + 2], triangles[i + 3]);

      this.characterBaseVertices.push({
        x: triangles[i],
        y: triangles[i + 1],
      });
    }

    this.characterMesh = this.add.mesh(
      this.pivotX,
      this.pivotY,
      'character01-smooth'
    );

    // No indices: each generated vertex maps directly to its base position.
    this.characterMesh.addVertices(vertices, uvs, [], false);
    this.characterMesh.setOrtho(this.characterMesh.width, this.characterMesh.height);
    this.characterMesh.hideCCW = false;
    this.characterMesh.setScale(CHARACTER_SCALE);
    this.characterMesh.ignoreDirtyCache = true;

    this.updateCharacterMesh();
  }

  private updateCharacterMesh() {
    if (!this.characterMesh) return;

    const vertexCount = Math.min(
      this.characterBaseVertices.length,
      this.characterMesh.vertices.length
    );

    const bendRange = CHARACTER_BEND_BOTTOM_Y - CHARACTER_BEND_TOP_Y;

    for (let i = 0; i < vertexCount; i++) {
      const base = this.characterBaseVertices[i];
      const sourceY = CHARACTER_WAIST_Y - base.y;

      // Legs and feet below CHARACTER_BEND_BOTTOM_Y stay completely stationary.
      // Above CHARACTER_BEND_TOP_Y, the torso, shoulders, arms, and head rotate together.
      const normalized = Phaser.Math.Clamp(
        (CHARACTER_BEND_BOTTOM_Y - sourceY) / bendRange,
        0,
        1
      );

      const weight = normalized * normalized * (3 - 2 * normalized);
      const angle = this.bodyAngle * weight;

      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const vertex = this.characterMesh.vertices[i];

      // Mesh +Y points upward (opposite screen +Y), so clockwise screen bend is:
      vertex.x = base.x * cos + base.y * sin;
      vertex.y = -base.x * sin + base.y * cos;
    }
  }

  /**
   * Progressively downsamples high-resolution source artwork onto a power-of-two
   * canvas so WebGL trilinear mipmap filtering stays sharp without aliasing or blur.
   */
  private createSmoothTexture(sourceKey: string, targetKey: string, size: number) {
    if (this.textures.exists(targetKey)) return;

    const sourceImage = this.textures.get(sourceKey).getSourceImage() as HTMLImageElement;
    let currentWidth = sourceImage.naturalWidth || sourceImage.width;
    let currentHeight = sourceImage.naturalHeight || sourceImage.height;
    let currentSource: CanvasImageSource = sourceImage;

    // Step down by at most 2x per pass to avoid Canvas2D single-pass aliasing.
    while (currentWidth / 2 > size && currentHeight / 2 > size) {
      const nextWidth = Math.max(size, Math.round(currentWidth / 2));
      const nextHeight = Math.max(size, Math.round(currentHeight / 2));
      const stepCanvas = document.createElement('canvas');
      stepCanvas.width = nextWidth;
      stepCanvas.height = nextHeight;

      const stepCtx = stepCanvas.getContext('2d');
      if (!stepCtx) break;
      stepCtx.imageSmoothingEnabled = true;
      stepCtx.imageSmoothingQuality = 'high';
      stepCtx.drawImage(currentSource, 0, 0, nextWidth, nextHeight);

      currentSource = stepCanvas;
      currentWidth = nextWidth;
      currentHeight = nextHeight;
    }

    const canvasTexture = this.textures.createCanvas(targetKey, size, size);
    if (!canvasTexture) return;

    const ctx = canvasTexture.getContext();
    ctx.clearRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(currentSource, 0, 0, size, size);
    canvasTexture.refresh();
  }

  private drawTarget() {
    this.toiletSprite = this.add.image(
      TOILET_WORLD_X,
      TOILET_WORLD_Y,
      'toilet01-smooth'
    );
    this.toiletSprite.setDisplaySize(
      TOILET_IMAGE_WIDTH * TOILET_SCALE,
      TOILET_IMAGE_HEIGHT * TOILET_SCALE
    );

    this.targetLabel = this.add.text(780, 510, 'TARGET', {
      fontFamily: '"Patrick Hand", cursive, sans-serif',
      fontSize: '15px',
      color: '#2b313c',
      fontStyle: 'bold',
      letterSpacing: 0.6,
      resolution: 4,
    });

    document.fonts?.ready.then(() => {
      if (this.targetLabel.scene) {
        this.targetLabel.updateText();
      }
    });
  }

  public setGameplayActive(active: boolean) {
    this.gameplayActive = active;
    if (!active) {
      this.dragMode = null;
      this.activePointerId = null;
      this.emitting = false;
    }
  }

  public setLevel(level: number) {
    const clampedLevel = Phaser.Math.Clamp(level, 1, 21);
    this.currentLevel = clampedLevel;
    if (this.scene.isActive()) {
      this.applyLevelLayout(clampedLevel);
    }
  }

  public restartLevel() {
    this.resetShot(true);
    if (this.scene.isActive()) {
      this.applyLevelLayout(this.currentLevel);
    }
  }

  private selectCharacterPosition(layout: LevelLayout, level: number) {
    if (level < 7 || !layout.spawnRegions || layout.spawnRegions.length === 0) {
      return { x: layout.characterX, y: layout.characterGroundY };
    }

    const regions = layout.spawnRegions;
    let bestFallback: { x: number; y: number } | null = null;

    for (let attempt = 0; attempt < 40; attempt++) {
      const region = regions[Math.floor(Math.random() * regions.length)];
      const x = Math.round(Phaser.Math.FloatBetween(region.minX, region.maxX));
      const y = Math.round(Phaser.Math.FloatBetween(region.minY, region.maxY));

      const horizontalDistance = layout.target.x - x;
      if (
        horizontalDistance < RANDOM_MIN_TARGET_DISTANCE ||
        horizontalDistance > RANDOM_MAX_TARGET_DISTANCE
      ) {
        continue;
      }

      if (Math.hypot(x - layout.target.x, y - layout.target.y) < 150) {
        continue;
      }

      bestFallback = { x, y };

      if (
        this.lastRandomSpawn &&
        Math.hypot(x - this.lastRandomSpawn.x, y - this.lastRandomSpawn.y) <
          RANDOM_MIN_CONSECUTIVE_DELTA
      ) {
        continue;
      }

      this.lastRandomSpawn = { x, y };
      return { x, y };
    }

    const chosen = bestFallback ?? { x: layout.characterX, y: layout.characterGroundY };
    this.lastRandomSpawn = chosen;
    return chosen;
  }

  private applyLevelLayout(level: number) {
    this.layout = LEVEL_LAYOUTS[level] ?? LEVEL_LAYOUTS[1];

    const isToiletLevel = this.layout.targetType === 'toilet';
    this.envGraphics.setVisible(this.layout.backgroundKey === 'location1');
    for (const [key, bg] of this.locationBgs.entries()) {
      bg.setVisible(this.layout.backgroundKey === key);
    }
    this.toiletSprite.setVisible(isToiletLevel);

    if (isToiletLevel) {
      const dx = this.layout.target.x - BASE_TOILET_OPENING_X;
      this.toiletSprite.setPosition(TOILET_WORLD_X + dx, TOILET_WORLD_Y);
    }

    const spawn = this.selectCharacterPosition(this.layout, level);
    this.activeCharacterX = spawn.x;
    this.activeCharacterGroundY = spawn.y;

    this.targetLabel.setPosition(
      this.layout.targetLabelX,
      this.layout.targetLabelY
    );
    this.targetLabel.setColor(this.layout.targetLabelColor ?? '#2b313c');

    this.bodyAngle = 0;
    this.pressure = GAME_CONFIG.initialPower;
    this.characterMesh.setPosition(this.pivotX, this.pivotY);
    this.updateCharacterMesh();
    this.refreshControls();
  }

  private drawControls() {
    const g = this.aimGraphics;
    g.clear();

    if (this.emitting) return;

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

  private startBladderTimerIfNeeded() {
    if (this.bladderStarted || this.bladderTimedOut || this.levelWon) return;
    this.bladderStarted = true;
    this.bladderActive = true;
    this.bladderRemainingMs = this.bladderDurationMs;
    this.onBladderChange?.(1);

    const instruction =
      this.layout.targetType === 'toilet'
        ? 'AIM FOR THE CENTRE OF THE HOLE!'
        : this.layout.targetType === 'bush'
          ? 'AIM FOR THE CENTRE OF THE BUSH!'
          : 'AIM FOR THE CENTRE OF THE TARGET!';
    this.onAimInstruction?.(instruction);
  }

  private handlePointerDown(pointer: Phaser.Input.Pointer) {
    if (
      !this.gameplayActive ||
      this.emitting ||
      this.bladderTimedOut ||
      this.levelWon ||
      this.activePointerId !== null
    ) {
      return;
    }

    const world = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    const pressure = this.getPressureHandle();
    const pressureDistance = Phaser.Math.Distance.Between(
      world.x, world.y, pressure.x, pressure.y
    );
    const pressureGrabRadius = pointer.wasTouch ? 42 : 30;

    // The pressure arrow controls pressure only.
    if (pressureDistance < pressureGrabRadius) {
      this.startBladderTimerIfNeeded();
      this.dragMode = 'pressure';
      this.activePointerId = pointer.id;
      this.updatePressure(world.x, world.y);
      return;
    }

    // A generous grab area covers the visible upper character.
    // The pressure arrow is checked first, so the two controls stay separate.
    // Only the upper-body region controls bending; legs remain stationary.
    const onCharacter =
      world.x >= this.pivotX - 75 &&
      world.x <= this.pivotX + 75 &&
      world.y >= this.pivotY - 130 &&
      world.y <= this.pivotY + 15;

    if (onCharacter) {
      this.startBladderTimerIfNeeded();
      this.dragMode = 'body';
      this.activePointerId = pointer.id;

      const pointerAngle = Math.atan2(
        world.y - this.pivotY,
        world.x - this.pivotX
      );

      this.bodyDragOffset = pointerAngle - this.bodyAngle;
    }
  }

  private handlePointerMove(pointer: Phaser.Input.Pointer) {
    if (
      !this.gameplayActive ||
      !this.dragMode ||
      this.activePointerId !== pointer.id ||
      this.emitting ||
      this.levelWon ||
      this.bladderTimedOut
    ) {
      return;
    }

    const world = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    if (this.dragMode === 'body') {
      this.updateBody(world.x, world.y);
    } else {
      this.updatePressure(world.x, world.y);
    }
  }

  private handlePointerUp(pointer: Phaser.Input.Pointer) {
    if (this.activePointerId !== null && pointer.id !== this.activePointerId) {
      return;
    }
    this.dragMode = null;
    this.activePointerId = null;
  }

  private updateBody(pointerX: number, pointerY: number) {
    const dx = pointerX - this.pivotX;
    const dy = pointerY - this.pivotY;

    const pointerAngle = Math.atan2(dy, dx);

    const targetAngle = Phaser.Math.Clamp(
      pointerAngle - this.bodyDragOffset,
      -0.85,
      0.85
    );

    // Smooth the rotation while keeping direct drag responsiveness.
    const smoothing = 0.7;
    this.bodyAngle += (targetAngle - this.bodyAngle) * smoothing;

    this.updateCharacterMesh();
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
      (projectedDistance - 70) / 135,
      0.3,
      1.1
    );

    this.refreshControls();
  }

  private refreshControls() {
    this.drawControls();
    this.onAimChange(this.streamAngle, this.pressure);
  }

  public toggleFire(): boolean {
    if (!this.gameplayActive) {
      return false;
    }

    if (this.emitting) {
      const currentAttempt = this.attempts.find((a) => a.id === this.activeAttemptId);
      if (currentAttempt) {
        currentAttempt.closed = true;
      }
      this.activeAttemptId = null;
      this.emitting = false;
      this.dragMode = null;
      this.drawControls();
      this.onEmittingChange?.(false);
      return false;
    }

    if (this.bladderTimedOut || this.levelWon) {
      return false;
    }

    const attempt: EmissionAttempt = {
      id: ++this.nextAttemptId,
      emittedDroplets: 0,
      enteredDroplets: 0,
      closed: false,
      evaluated: false,
      cleanupStarted: false,
      cleanupDelayRemainingMs: 2000,
      cleanupElapsedMs: 0,
      cleanupDone: false,
    };
    this.attempts.push(attempt);
    this.activeAttemptId = attempt.id;
    this.levelAttemptCount += 1;
    this.emissionAccumulator = 0;

    this.emitting = true;
    this.dragMode = null;
    this.aimGraphics.clear();
    this.onEmittingChange?.(true);
    return true;
  }

  public fire() {
    if (!this.emitting) {
      this.toggleFire();
    }
  }

  // Phaser updates every droplet independently.
  update(_time: number, delta: number) {
    const hasPendingDroplets = this.droplets.length > 0;
    const hasPendingAttempt = this.attempts.some((a) => !a.cleanupDone);
    if (
      !this.emitting &&
      !hasPendingDroplets &&
      !this.bladderActive &&
      !hasPendingAttempt &&
      !this.victoryPending &&
      !(this.bladderTimedOut && !this.timeoutReported)
    ) {
      return;
    }

    const dt = Math.min(delta / 1000, 0.05);

    if (this.victoryPending) {
      this.victoryDelayRemainingMs = Math.max(0, this.victoryDelayRemainingMs - delta);
      if (this.victoryDelayRemainingMs <= 0) {
        this.victoryPending = false;
        this.onResult('hit', this.victoryAccuracy, this.victoryFirstAttempt);
      }
    }

    // 1. Timer system: drains continuously over 50s until won or expired.
    if (this.bladderActive && !this.levelWon) {
      this.bladderRemainingMs = Math.max(0, this.bladderRemainingMs - delta);
      this.onBladderChange?.(this.bladderRemainingMs / this.bladderDurationMs);

      if (this.bladderRemainingMs <= 0) {
        this.bladderActive = false;
        this.bladderTimedOut = true;
        this.emitting = false;
        const currentAttempt = this.attempts.find((a) => a.id === this.activeAttemptId);
        if (currentAttempt) {
          currentAttempt.closed = true;
        }
        this.activeAttemptId = null;
        this.dragMode = null;
        this.onEmittingChange?.(false);
        this.drawControls();
      }
    }

    // 2. Emission system: creates a fresh droplet batch while GO is active.
    if (this.emitting && !this.bladderTimedOut && !this.levelWon) {
      const currentAttempt = this.attempts.find((a) => a.id === this.activeAttemptId);
      if (currentAttempt && !currentAttempt.closed) {
        this.emissionAccumulator += delta;

        while (
          this.emissionAccumulator >= this.emissionInterval &&
          currentAttempt.emittedDroplets < this.maxDroplets
        ) {
          this.emissionAccumulator -= this.emissionInterval;
          this.emitDroplet(currentAttempt);
        }

        if (currentAttempt.emittedDroplets >= this.maxDroplets) {
          currentAttempt.closed = true;
          this.activeAttemptId = null;
          this.emitting = false;
          this.drawControls();
          this.onEmittingChange?.(false);
        }
      }
    }

    const opening = this.currentOpening;
    const groundY = this.layout.groundY;

    for (const droplet of this.droplets) {
      // Landed droplets remain stationary until their batch's cleanup fade runs.
      if (droplet.landed) continue;

      if (droplet.enteringToilet) {
        const entryDurationMs = this.layout.targetType === 'target' ? 110 : 180;
        droplet.entryElapsedMs += delta;
        droplet.sprite.x += droplet.vx * dt;
        droplet.sprite.y += droplet.vy * dt;

        const progress = Math.min(1, droplet.entryElapsedMs / entryDurationMs);
        droplet.sprite.setAlpha(0.95 * (1 - progress));
        droplet.sprite.setScale(1 - 0.45 * progress);

        if (droplet.entryElapsedMs >= entryDurationMs) {
          droplet.sprite.destroy();
          droplet.landed = true;
          droplet.cleanedUp = true;
        }
        continue;
      }

      droplet.age += dt;
      const previousVy = droplet.vy;
      const nextVy = previousVy + GAME_CONFIG.gravity * dt;
      droplet.vy = nextVy;

      const previousX = droplet.sprite.x;
      const previousY = droplet.sprite.y;

      const x = previousX + droplet.vx * dt;
      const y = previousY + 0.5 * (previousVy + nextVy) * dt;

      // Check the complete movement segment so fast droplets cannot
      // skip over the toilet opening or porcelain surfaces between frames.
      const distance = Phaser.Math.Distance.Between(
        previousX, previousY, x, y
      );
      const samples = Math.max(1, Math.ceil(distance / 2));
      let enteredToilet = false;
      let entryX = x;
      let entryY = y;
      let nextX = x;
      let nextY = y;

      // For Location 1 toilet and Locations 4-18 targets, droplets must enter from above the opening.
      // For Location 2 & 3 bush targets, any droplet reaching the bush counts.
      const canEnterTarget =
        this.layout.targetType === 'bush' ||
        (this.layout.allowAngledEntry
          ? droplet.vy >= -25 && previousY < opening.y + opening.radiusY
          : droplet.vy > 0 &&
            previousY < opening.y + opening.radiusY &&
            y >= previousY);

      for (let sample = 1; sample <= samples; sample++) {
        const t = sample / samples;
        const sampleX = Phaser.Math.Linear(previousX, x, t);
        const sampleY = Phaser.Math.Linear(previousY, y, t);

        const hit = this.findPorcelainCollision(sampleX, sampleY);
        if (hit) {
          nextX = sampleX - hit.dist * hit.nx + hit.nx * 0.5;
          nextY = sampleY - hit.dist * hit.ny + hit.ny * 0.5;

          const vn = droplet.vx * hit.nx + droplet.vy * hit.ny;
          if (vn < 0) {
            droplet.bounces++;

            const vtX = droplet.vx - vn * hit.nx;
            const vtY = droplet.vy - vn * hit.ny;
            const restitution = 0.32 * Math.pow(0.85, Math.min(droplet.bounces - 1, 5));
            const tangentDamping = 0.55;

            droplet.vx =
              vtX * tangentDamping -
              vn * restitution * hit.nx +
              Phaser.Math.FloatBetween(-10, 10);
            droplet.vy = vtY * tangentDamping - vn * restitution * hit.ny;

            if (
              droplet.bounces >= 6 &&
              hit.ny < -0.5 &&
              Math.hypot(droplet.vx, droplet.vy) < 18
            ) {
              droplet.landed = true;
              droplet.vx = 0;
              droplet.vy = 0;
            }
          }
          break;
        }

        if (canEnterTarget) {
          const bowlX = (sampleX - opening.x) / opening.radiusX;
          const bowlY = (sampleY - opening.y) / opening.radiusY;

          if (
            bowlY >= -1 &&
            bowlY <= 1 &&
            bowlX * bowlX + bowlY * bowlY <= 1
          ) {
            enteredToilet = true;
            entryX = sampleX;
            entryY = sampleY;
            break;
          }
        }
      }

      if (enteredToilet) {
        // Sink visibly into the target opening before disappearing.
        droplet.enteringToilet = true;
        droplet.entryElapsedMs = 0;
        droplet.sprite.setPosition(entryX, entryY);
        droplet.vx *= 0.2;
        droplet.vy =
          this.layout.targetType === 'target'
            ? 12
            : Math.max(droplet.vy * 0.45, 35);
        const attempt = this.attempts.find((a) => a.id === droplet.attemptId);
        if (attempt) {
          attempt.enteredDroplets++;
        }
        continue;
      }

      droplet.sprite.setPosition(nextX, nextY);
      droplet.sprite.setRotation(Math.atan2(droplet.vy, droplet.vx));

      // Screen edges stop the droplet.
      if (nextX < 0 || nextX > 960) {
        droplet.landed = true;
        droplet.vx = 0;
        droplet.vy = 0;
        droplet.sprite.setPosition(
          Phaser.Math.Clamp(nextX, 0, 960),
          Phaser.Math.Clamp(nextY, 0, groundY)
        );
        continue;
      }

      // Ground impact: each droplet gets its own bounce and scatter.
      if (nextY >= groundY) {
        droplet.sprite.setPosition(nextX, groundY);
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
    // 4. Result system: evaluate each closed attempt independently once all its droplets resolve.
    for (const attempt of this.attempts) {
      if (!attempt.closed || attempt.evaluated) continue;

      const batchResolved = this.droplets.every(
        (droplet) => droplet.attemptId !== attempt.id || droplet.landed
      );
      if (!batchResolved) continue;

      attempt.evaluated = true;
      attempt.cleanupStarted = true;
      attempt.cleanupDelayRemainingMs = 2000;
      attempt.cleanupElapsedMs = 0;

      if (this.levelWon || this.bladderTimedOut || attempt.emittedDroplets === 0) {
        continue;
      }

      const successRate = attempt.enteredDroplets / attempt.emittedDroplets;
      const missedDroplets = attempt.emittedDroplets - attempt.enteredDroplets;
      const passed =
        attempt.emittedDroplets >= 10 &&
        (missedDroplets === 0 ||
          (missedDroplets === 1 && attempt.emittedDroplets === this.maxDroplets));

      if (passed) {
        this.levelWon = true;
        this.bladderActive = false;
        this.emitting = false;
        this.dragMode = null;
        this.activeAttemptId = null;
        this.onEmittingChange?.(false);
        this.victoryPending = true;
        this.victoryDelayRemainingMs = 1500;
        this.victoryAccuracy = missedDroplets === 0 ? 1 : successRate;
        this.victoryFirstAttempt = this.levelAttemptCount === 1;
        break;
      } else {
        this.onResult('miss', successRate);
      }
    }

    if (
      this.bladderTimedOut &&
      !this.levelWon &&
      !this.timeoutReported &&
      !this.droplets.some((droplet) => !droplet.landed)
    ) {
      this.timeoutReported = true;
      this.onResult('bladder_timeout');
    }

    // 5. Batch-based cleanup: wait 2s after the entire batch lands, then fade in groups of 5.
    const groupSize = 5;
    const groupStaggerMs = 175;
    const fadeDurationMs = 350;

    for (const attempt of this.attempts) {
      if (!attempt.cleanupStarted || attempt.cleanupDone) continue;

      if (attempt.cleanupDelayRemainingMs > 0) {
        attempt.cleanupDelayRemainingMs = Math.max(
          0,
          attempt.cleanupDelayRemainingMs - delta
        );
        continue;
      }

      attempt.cleanupElapsedMs += delta;
      const batchDroplets = this.droplets.filter(
        (droplet) => droplet.attemptId === attempt.id && !droplet.cleanedUp
      );

      if (batchDroplets.length === 0) {
        attempt.cleanupDone = true;
        continue;
      }

      let allFaded = true;
      for (let i = 0; i < batchDroplets.length; i++) {
        const droplet = batchDroplets[i];
        const groupIndex = Math.floor(i / groupSize);
        const groupStart = groupIndex * groupStaggerMs;
        const localTime = attempt.cleanupElapsedMs - groupStart;

        if (localTime <= 0) {
          allFaded = false;
          continue;
        }

        if (localTime < fadeDurationMs) {
          allFaded = false;
          droplet.sprite.setAlpha(0.95 * (1 - localTime / fadeDurationMs));
        } else {
          droplet.sprite.setAlpha(0);
        }
      }

      if (allFaded) {
        for (const droplet of batchDroplets) {
          droplet.sprite.destroy();
          droplet.cleanedUp = true;
        }
        attempt.cleanupDone = true;
      }
    }

    if (this.droplets.some((droplet) => droplet.cleanedUp)) {
      this.droplets = this.droplets.filter((droplet) => !droplet.cleanedUp);
    }

    if (this.attempts.some((attempt) => attempt.evaluated && attempt.cleanupDone)) {
      this.attempts = this.attempts.filter(
        (attempt) => !(attempt.evaluated && attempt.cleanupDone)
      );
    }
  }

  /**
   * Checks whether a point intersects any solid target surface (toilet porcelain
   * or location-specific solid object/slab colliders) and returns penetration + normal.
   */
  private findPorcelainCollision(px: number, py: number) {
    let rects: SolidCollider[] | undefined;
    let offsetX = 0;

    if (this.layout.targetType === 'toilet') {
      rects = TOILET_PORCELAIN_RECTS;
      offsetX = this.layout.target.x - BASE_TOILET_OPENING_X;
    } else if (this.layout.colliders && this.layout.colliders.length > 0) {
      rects = this.layout.colliders;
    }

    if (!rects) return null;

    for (const rect of rects) {
      const cx = (rect.left + rect.right) / 2 + offsetX;
      const cy = (rect.top + rect.bottom) / 2;
      const hx = (rect.right - rect.left) / 2 - rect.radius;
      const hy = (rect.bottom - rect.top) / 2 - rect.radius;

      const dx = px - cx;
      const dy = py - cy;
      const qx = Math.abs(dx) - hx;
      const qy = Math.abs(dy) - hy;

      const ox = Math.max(qx, 0);
      const oy = Math.max(qy, 0);
      const dist = Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - rect.radius;

      if (dist <= 0) {
        let nx = 0;
        let ny = 0;

        if (qx > 0 || qy > 0) {
          const len = Math.hypot(ox, oy) || 1;
          nx = (dx >= 0 ? 1 : -1) * (ox / len);
          ny = (dy >= 0 ? 1 : -1) * (oy / len);
        } else if (qx > qy) {
          nx = dx >= 0 ? 1 : -1;
        } else {
          ny = dy >= 0 ? 1 : -1;
        }

        return { dist, nx, ny };
      }
    }

    return null;
  }

  private emitDroplet(attempt: EmissionAttempt) {
    const origin = this.streamOrigin;
    const angle = this.streamAngle;

    // Pressure determines speed; gravity curves each droplet downward.
    // Calibrated launch speed: pressure now has a meaningful effect.
    const baseSpeed = this.getLaunchSpeed();

    // Tight, consistent stream variation so droplets follow the preview accurately.
    const speed = baseSpeed * Phaser.Math.FloatBetween(0.993, 1.007);
    const dropAngle = angle + Phaser.Math.FloatBetween(-0.005, 0.005);

    // Rounded water droplet: mostly circular with subtle organic variation.
    const baseSize = Phaser.Math.FloatBetween(6.5, 9.2);
    const isOrganic = Math.random() < 0.3;
    const width = isOrganic
      ? baseSize * Phaser.Math.FloatBetween(0.92, 1.12)
      : baseSize;
    const height = isOrganic
      ? baseSize * Phaser.Math.FloatBetween(0.92, 1.12)
      : baseSize;

    const sprite = this.add.ellipse(
      origin.x + Phaser.Math.FloatBetween(-1.0, 1.0),
      origin.y + Phaser.Math.FloatBetween(-0.8, 0.8),
      width,
      height,
      0xe6b52e,
      0.95
    );
    sprite.setRotation(dropAngle);

    this.droplets.push({
      attemptId: attempt.id,
      sprite,
      vx: Math.cos(dropAngle) * speed,
      vy: Math.sin(dropAngle) * speed,
      age: 0,
      enteringToilet: false,
      entryElapsedMs: 0,
      landed: false,
      cleanedUp: false,
      bounces: 0,
    });

    attempt.emittedDroplets++;
  }

  public resetShot(clearDroplets = false) {
    this.emitting = false;
    this.dragMode = null;
    this.activePointerId = null;

    if (clearDroplets) {
      this.droplets.forEach((droplet) => droplet.sprite.destroy());
      this.droplets = [];
    }

    this.emissionAccumulator = 0;
    this.attempts = [];
    this.activeAttemptId = null;
    this.levelAttemptCount = 0;
    this.bladderRemainingMs = this.bladderDurationMs;
    this.bladderStarted = false;
    this.bladderActive = false;
    this.bladderTimedOut = false;
    this.levelWon = false;
    this.victoryPending = false;
    this.victoryDelayRemainingMs = 0;
    this.victoryAccuracy = 0;
    this.victoryFirstAttempt = false;
    this.timeoutReported = false;

    this.streamGraphics.clear();
    this.drawControls();
    this.onEmittingChange?.(false);
    this.onBladderChange?.(1);
  }

  shutdown() {
    this.droplets.forEach((droplet) => droplet.sprite.destroy());
    this.droplets = [];
    this.input.removeAllListeners();
  }
}
