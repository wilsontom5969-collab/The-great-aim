import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';
import { sfxManager } from '../audio/sfxManager';
import {
  CHARACTER_CATALOG,
  type SavedAttemptState,
  type SavedGameState,
  type SavedLayoutSnapshot,
} from '../storage/saveSystem';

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
// Source-pixel contours of the camera-facing fingers. The aiming shaft is
// composited between this patch and the full character texture.
const FRONT_HAND: Record<string, number[][]> = {
  character01: [[621,744],[672,744],[686,785],[684,811],[672,836],[643,821],[629,795]],
  character02: [[633,787],[674,787],[688,813],[701,827],[699,839],[689,848],[677,855],[652,852],[640,829]],
  character03: [[671,810],[723,801],[747,833],[762,861],[766,891],[762,913],[708,919],[690,867]],
  character04: [[605,784],[656,791],[679,823],[687,844],[690,869],[686,886],[671,903],[624,905]],
  character05: [[612,691],[665,687],[679,708],[683,730],[680,751],[668,768],[629,774],[619,751]],
};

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
  | 'location18'
  | 'location19'
  | 'location20'
  | 'location21'
  | 'location22'
  | 'location23'
  | 'location24';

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
  restitution?: number;
  tangentDamping?: number;
  bounceJitter?: number;
}

interface HudTheme {
  topDark: boolean;
  bottomDark: boolean;
}

interface LevelLayout {
  backgroundKey: LocationKey;
  targetType: 'toilet' | 'bush' | 'target';
  allowAngledEntry?: boolean;
  gravity?: number;
  useFlatGround?: boolean;
  flipBackgroundX?: boolean;
  flipCharacterX?: boolean;
  minBodyAngle?: number;
  maxBodyAngle?: number;
  initialBodyAngle?: number;
  hudTheme?: HudTheme;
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
    hudTheme: { topDark: true, bottomDark: true },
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
    hudTheme: { topDark: true, bottomDark: true },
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
  // Location 3 (Level 5): Backward-aiming experiment — elevated hill on right, bush target behind on bottom-left
  5: {
    backgroundKey: 'location3',
    targetType: 'bush',
    flipBackgroundX: true,
    minBodyAngle: -3.35,
    maxBodyAngle: 0.85,
    hudTheme: { topDark: true, bottomDark: true },
    characterX: 665,
    characterGroundY: 252,
    target: {
      x: 142,
      y: 518,
      radiusX: 46,
      radiusY: 26,
    },
    groundY: 540,
    targetLabelX: 122,
    targetLabelY: 552,
    targetLabelColor: '#f3f4f6',
  },
  // Location 19 (Level 6): Pirate Ship Sunset Deck (elevated backward-downward flex)
  6: {
    backgroundKey: 'location19',
    targetType: 'target',
    hudTheme: { topDark: true, bottomDark: true },
    minBodyAngle: -3.35,
    maxBodyAngle: 3.35,
    initialBodyAngle: 0.2,
    characterX: 745,
    characterGroundY: 350,
    spawnRegions: [{ minX: 680, maxX: 830, minY: 342, maxY: 358 }],
    colliders: [
      { left: 68, right: 82, top: 356, bottom: 376, radius: 4 },
      { left: 233, right: 248, top: 366, bottom: 378, radius: 4 },
      { left: 64, right: 250, top: 375, bottom: 536, radius: 18 },
      { left: 575, right: 960, top: 362, bottom: 600, radius: 8 },
    ],
    target: {
      x: 157,
      y: 360,
      radiusX: 74,
      radiusY: 13,
    },
    groundY: 535,
    targetLabelX: 137,
    targetLabelY: 542,
    targetLabelColor: '#f3f4f6',
  },
  // Location 23 (Level 7): Space Asteroid Cave (inverted gravity — droplets curve UP into ceiling vent)
  7: {
    backgroundKey: 'location23',
    targetType: 'target',
    gravity: -55,
    useFlatGround: true,
    hudTheme: { topDark: true, bottomDark: true },
    minBodyAngle: -0.9,
    maxBodyAngle: 0.9,
    initialBodyAngle: 0,
    characterX: 315,
    characterGroundY: 450,
    spawnRegions: [{ minX: 270, maxX: 405, minY: 446, maxY: 454 }],
    colliders: [
      { left: 0, right: 145, top: 0, bottom: 165, radius: 16 },
      { left: 120, right: 355, top: 0, bottom: 158, radius: 14 },
      { left: 340, right: 515, top: 0, bottom: 214, radius: 16 },
      { left: 505, right: 684, top: 0, bottom: 185, radius: 12 },
      { left: 684, right: 698, top: 182, bottom: 248, radius: 6 },
      { left: 696, right: 812, top: 0, bottom: 226, radius: 6 },
      { left: 812, right: 836, top: 180, bottom: 252, radius: 6 },
      { left: 830, right: 960, top: 0, bottom: 198, radius: 14 },
      { left: 0, right: 472, top: 452, bottom: 600, radius: 8 },
    ],
    target: { x: 754, y: 250, radiusX: 50, radiusY: 19 },
    groundY: 598,
    targetLabelX: 734,
    targetLabelY: 290,
    targetLabelColor: '#f3f4f6',
  },
  // Location 4 (Level 8): Rainy Alley
  8: {
    backgroundKey: 'location4',
    targetType: 'target',
    allowAngledEntry: true,
    hudTheme: { topDark: true, bottomDark: true },
    characterX: 335,
    characterGroundY: 494,
    spawnRegions: [{ minX: 260, maxX: 405, minY: 461, maxY: 515 }],
    colliders: [
      { left: 696, right: 710, top: 332, bottom: 344, radius: 4 },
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
  // Location 5 (Level 9): Haunted Graveyard
  9: {
    backgroundKey: 'location5',
    targetType: 'target',
    hudTheme: { topDark: true, bottomDark: true },
    characterX: 355,
    characterGroundY: 495,
    spawnRegions: [{ minX: 280, maxX: 435, minY: 470, maxY: 520 }],
    colliders: [
      { left: 794, right: 838, top: 312, bottom: 382, radius: 6 },
      { left: 702, right: 734, top: 378, bottom: 392, radius: 5 },
      { left: 786, right: 804, top: 370, bottom: 392, radius: 5 },
      { left: 706, right: 816, top: 386, bottom: 496, radius: 14 },
    ],
    target: { x: 762, y: 376, radiusX: 24, radiusY: 6 },
    groundY: 505,
    targetLabelX: 742,
    targetLabelY: 515,
    targetLabelColor: '#f3f4f6',
  },
  // Location 6 (Level 10): Space Station
  10: {
    backgroundKey: 'location6',
    targetType: 'target',
    allowAngledEntry: true,
    hudTheme: { topDark: true, bottomDark: true },
    characterX: 330,
    characterGroundY: 494,
    spawnRegions: [{ minX: 255, maxX: 410, minY: 444, maxY: 538 }],
    colliders: [
      { left: 724, right: 786, top: 296, bottom: 324, radius: 8 },
      { left: 690, right: 713, top: 374, bottom: 396, radius: 6 },
      { left: 763, right: 798, top: 340, bottom: 422, radius: 10 },
      { left: 680, right: 806, top: 380, bottom: 471, radius: 12 },
    ],
    target: { x: 738, y: 353, radiusX: 23, radiusY: 18 },
    groundY: 483,
    targetLabelX: 716,
    targetLabelY: 477,
    targetLabelColor: '#f3f4f6',
  },
  // Location 7 (Level 11): Dinosaur Park (flipped behind-the-back overhead lob)
  11: {
    backgroundKey: 'location7',
    targetType: 'target',
    flipBackgroundX: true,
    hudTheme: { topDark: true, bottomDark: true },
    minBodyAngle: -3.45,
    maxBodyAngle: 3.45,
    initialBodyAngle: 0.45,
    characterX: 520,
    characterGroundY: 495,
    spawnRegions: [{ minX: 465, maxX: 565, minY: 475, maxY: 525 }],
    colliders: [
      { left: 176, right: 199, top: 356, bottom: 410, radius: 4 },
      { left: 231, right: 250, top: 401, bottom: 414, radius: 4 },
      { left: 178, right: 246, top: 408, bottom: 446, radius: 12 },
      { left: 166, right: 264, top: 444, bottom: 504, radius: 10 },
    ],
    target: { x: 212, y: 403, radiusX: 17, radiusY: 6 },
    groundY: 495,
    targetLabelX: 192,
    targetLabelY: 502,
    targetLabelColor: '#2b313c',
  },
  // Location 8 (Level 12): Haunted Subway
  12: {
    backgroundKey: 'location8',
    targetType: 'target',
    hudTheme: { topDark: true, bottomDark: true },
    characterX: 320,
    characterGroundY: 505,
    spawnRegions: [{ minX: 250, maxX: 385, minY: 461, maxY: 549 }],
    colliders: [
      { left: 660, right: 684, top: 382, bottom: 393, radius: 4 },
      { left: 716, right: 740, top: 375, bottom: 393, radius: 4 },
      { left: 662, right: 738, top: 389, bottom: 480, radius: 8 },
    ],
    target: { x: 700, y: 382, radiusX: 16, radiusY: 6 },
    groundY: 477,
    targetLabelX: 680,
    targetLabelY: 491,
    targetLabelColor: '#f3f4f6',
  },
  // Location 9 (Level 13): Ichiraku Ramen
  13: {
    backgroundKey: 'location9',
    targetType: 'target',
    hudTheme: { topDark: true, bottomDark: true },
    characterX: 330,
    characterGroundY: 552,
    spawnRegions: [{ minX: 265, maxX: 405, minY: 535, maxY: 572 }],
    colliders: [
      { left: 716, right: 724, top: 370, bottom: 386, radius: 3 },
      { left: 776, right: 784, top: 370, bottom: 386, radius: 3 },
      { left: 722, right: 778, top: 386, bottom: 408, radius: 8 },
      { left: 710, right: 865, top: 406, bottom: 565, radius: 6 },
      { left: 576, right: 710, top: 422, bottom: 565, radius: 6 },
    ],
    target: { x: 750, y: 379, radiusX: 25, radiusY: 6 },
    groundY: 555,
    targetLabelX: 730,
    targetLabelY: 420,
    targetLabelColor: '#f3f4f6',
  },
  // Location 20 (Level 14): Rooftop Science Lab (target left, character right facing target)
  14: {
    backgroundKey: 'location20',
    targetType: 'target',
    flipCharacterX: true,
    hudTheme: { topDark: true, bottomDark: true },
    minBodyAngle: -3.35,
    maxBodyAngle: 3.35,
    initialBodyAngle: 0,
    characterX: 685,
    characterGroundY: 525,
    spawnRegions: [{ minX: 600, maxX: 785, minY: 500, maxY: 545 }],
    colliders: [
      { left: 82, right: 102, top: 266, bottom: 312, radius: 6 },
      { left: 316, right: 338, top: 286, bottom: 312, radius: 6 },
      { left: 96, right: 322, top: 310, bottom: 374, radius: 14 },
      { left: 46, right: 382, top: 372, bottom: 565, radius: 8 },
    ],
    target: { x: 208, y: 286, radiusX: 76, radiusY: 14 },
    groundY: 530,
    targetLabelX: 188,
    targetLabelY: 560,
    targetLabelColor: '#f3f4f6',
  },
  // Location 11 (Level 15): Underwater Ocean
  15: {
    backgroundKey: 'location11',
    targetType: 'target',
    hudTheme: { topDark: true, bottomDark: false },
    characterX: 335,
    characterGroundY: 485,
    spawnRegions: [{ minX: 250, maxX: 415, minY: 440, maxY: 535 }],
    colliders: [
      { left: 696, right: 710, top: 318, bottom: 332, radius: 5 },
      { left: 758, right: 772, top: 310, bottom: 332, radius: 5 },
      { left: 678, right: 792, top: 328, bottom: 452, radius: 22 },
    ],
    target: { x: 734, y: 318, radiusX: 24, radiusY: 8 },
    groundY: 475,
    targetLabelX: 714,
    targetLabelY: 492,
    targetLabelColor: '#2b313c',
  },
  // Location 12 (Level 16): Arctic Aurora
  16: {
    backgroundKey: 'location12',
    targetType: 'target',
    hudTheme: { topDark: true, bottomDark: true },
    characterX: 320,
    characterGroundY: 480,
    spawnRegions: [{ minX: 235, maxX: 405, minY: 425, maxY: 535 }],
    colliders: [
      { left: 648, right: 688, top: 384, bottom: 398, radius: 6 },
      { left: 748, right: 788, top: 374, bottom: 398, radius: 6 },
      { left: 650, right: 786, top: 395, bottom: 456, radius: 12 },
    ],
    target: { x: 718, y: 386, radiusX: 30, radiusY: 8 },
    groundY: 475,
    targetLabelX: 698,
    targetLabelY: 495,
    targetLabelColor: '#2b313c',
  },
  // Location 21 (Level 17): Hokage Cliff Table-Top Backward Shot (character on table, bowl on ground)
  17: {
    backgroundKey: 'location21',
    targetType: 'target',
    hudTheme: { topDark: true, bottomDark: true },
    minBodyAngle: -3.35,
    maxBodyAngle: 3.35,
    initialBodyAngle: 0.25,
    characterX: 745,
    characterGroundY: 374,
    spawnRegions: [{ minX: 655, maxX: 830, minY: 362, maxY: 384 }],
    colliders: [
      { left: 234, right: 248, top: 468, bottom: 484, radius: 4 },
      { left: 324, right: 338, top: 474, bottom: 486, radius: 4 },
      { left: 242, right: 330, top: 482, bottom: 516, radius: 12 },
      { left: 575, right: 960, top: 394, bottom: 565, radius: 6 },
    ],
    target: { x: 286, y: 474, radiusX: 32, radiusY: 6 },
    groundY: 530,
    targetLabelX: 266,
    targetLabelY: 522,
    targetLabelColor: '#f3f4f6',
  },
  // Location 14 (Level 18): One Piece Sunny Beach
  18: {
    backgroundKey: 'location14',
    targetType: 'target',
    hudTheme: { topDark: true, bottomDark: false },
    characterX: 315,
    characterGroundY: 442,
    spawnRegions: [{ minX: 230, maxX: 395, minY: 424, maxY: 452 }],
    colliders: [
      { left: 676, right: 689, top: 332, bottom: 342, radius: 4 },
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
  // Location 15 (Level 19): Burger & Fries Wafer Land (rim stance + full 360° front & back flex)
  19: {
    backgroundKey: 'location15',
    targetType: 'target',
    useFlatGround: true,
    minBodyAngle: -3.35,
    maxBodyAngle: 3.35,
    characterX: 794,
    characterGroundY: 332,
    colliders: [
      { left: 618, right: 640, top: 316, bottom: 340, radius: 5 },
      { left: 790, right: 810, top: 336, bottom: 348, radius: 5 },
      { left: 625, right: 805, top: 338, bottom: 409, radius: 18 },
      { left: 0, right: 472, top: 404, bottom: 452, radius: 4 },
      { left: 472, right: 960, top: 406, bottom: 452, radius: 4 },
    ],
    target: { x: 712, y: 329, radiusX: 60, radiusY: 12 },
    groundY: 545,
    targetLabelX: 685,
    targetLabelY: 439,
    targetLabelColor: '#2b313c',
  },
  // Location 22 (Level 20): Torii Gate Night Shrine (elevated balcony + monolith bounce trick-shot, 30% smaller target)
  20: {
    backgroundKey: 'location22',
    targetType: 'target',
    hudTheme: { topDark: true, bottomDark: true },
    minBodyAngle: -3.35,
    maxBodyAngle: 3.35,
    characterX: 300,
    characterGroundY: 238,
    spawnRegions: [{ minX: 245, maxX: 318, minY: 232, maxY: 244 }],
    colliders: [
      { left: 45, right: 342, top: 240, bottom: 280, radius: 6 },
      { left: 85, right: 145, top: 280, bottom: 435, radius: 6 },
      { left: 158, right: 172, top: 404, bottom: 416, radius: 4 },
      { left: 234, right: 248, top: 404, bottom: 416, radius: 4 },
      { left: 164, right: 252, top: 414, bottom: 495, radius: 14 },
      {
        left: 455,
        right: 530,
        top: 155,
        bottom: 510,
        radius: 8,
        restitution: 0.92,
        tangentDamping: 0.92,
        bounceJitter: 0,
      },
    ],
    target: { x: 203, y: 400, radiusX: 25, radiusY: 9 },
    groundY: 483,
    targetLabelX: 183,
    targetLabelY: 502,
    targetLabelColor: '#f3f4f6',
  },
  // Location 17 (Level 21): Castle Courtyard
  21: {
    backgroundKey: 'location17',
    targetType: 'target',
    characterX: 320,
    characterGroundY: 475,
    spawnRegions: [{ minX: 235, maxX: 405, minY: 435, maxY: 515 }],
    colliders: [
      { left: 604, right: 626, top: 338, bottom: 356, radius: 5 },
      { left: 794, right: 816, top: 330, bottom: 356, radius: 5 },
      { left: 598, right: 822, top: 354, bottom: 466, radius: 22 },
    ],
    target: { x: 710, y: 340, radiusX: 72, radiusY: 11 },
    groundY: 475,
    targetLabelX: 690,
    targetLabelY: 518,
    targetLabelColor: '#2b313c',
  },
  // Location 24 (Level 22): Midnight Carnival Stunt Arena (trampoline bank-shot under hanging velvet banner)
  22: {
    backgroundKey: 'location24',
    targetType: 'target',
    useFlatGround: true,
    hudTheme: { topDark: true, bottomDark: true },
    minBodyAngle: -0.6,
    maxBodyAngle: 1.5,
    initialBodyAngle: 0,
    characterX: 315,
    characterGroundY: 242,
    spawnRegions: [{ minX: 300, maxX: 332, minY: 238, maxY: 246 }],
    colliders: [
      { left: 0, right: 344, top: 242, bottom: 535, radius: 6 },
      { left: 422, right: 542, top: 0, bottom: 306, radius: 10 },
      {
        left: 345,
        right: 616,
        top: 480,
        bottom: 516,
        radius: 10,
        restitution: 0.78,
        tangentDamping: 0.72,
        bounceJitter: 0,
      },
      { left: 712, right: 734, top: 328, bottom: 350, radius: 5 },
      { left: 856, right: 878, top: 328, bottom: 350, radius: 5 },
      { left: 720, right: 870, top: 346, bottom: 404, radius: 18 },
      { left: 774, right: 816, top: 400, bottom: 535, radius: 8 },
    ],
    target: { x: 795, y: 336, radiusX: 60, radiusY: 9 },
    groundY: 535,
    targetLabelX: 775,
    targetLabelY: 544,
    targetLabelColor: '#f3f4f6',
  },
  // Location 18 (Level 23): Sunset Luxury Rooftop
  23: {
    backgroundKey: 'location18',
    targetType: 'target',
    hudTheme: { topDark: true, bottomDark: false },
    characterX: 325,
    characterGroundY: 505,
    spawnRegions: [{ minX: 240, maxX: 405, minY: 450, maxY: 566 }],
    colliders: [
      { left: 742, right: 774, top: 318, bottom: 415, radius: 10 },
      { left: 676, right: 694, top: 412, bottom: 424, radius: 4 },
      { left: 734, right: 748, top: 410, bottom: 424, radius: 4 },
      { left: 682, right: 760, top: 422, bottom: 493, radius: 14 },
    ],
    target: { x: 714, y: 410, radiusX: 22, radiusY: 8 },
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

export function getLevelAngleRange(level: number): number {
  const layout = LEVEL_LAYOUTS[level] ?? LEVEL_LAYOUTS[1];
  return Math.max(
    Math.abs(layout.minBodyAngle ?? -3.35),
    Math.abs(layout.maxBodyAngle ?? 3.35)
  );
}

export class GameScene extends Phaser.Scene {
  private envGraphics!: Phaser.GameObjects.Graphics;
  private locationBgs = new Map<LocationKey, Phaser.GameObjects.Image>();
  private toiletSprite!: Phaser.GameObjects.Image;
  private targetLabel!: Phaser.GameObjects.Text;
  private aimGraphics!: Phaser.GameObjects.Graphics;
  private frontHandMesh?: Phaser.GameObjects.Mesh;
  private frontHandSprite?: Phaser.GameObjects.Image;
  private characterMesh!: Phaser.GameObjects.Mesh;
  private characterFallbackSprite?: Phaser.GameObjects.Image;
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
  private lastBodyPointerAngle = 0;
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
  private onHudThemeChange?: (theme: HudTheme) => void;
  private onStatePersist?: () => void;
  private onSceneReady?: () => void;
  private initialSave: SavedGameState | null = null;
  private activeCharacterId = 'character01';

  private handleWindowBlur = () => {
    this.dragMode = null;
    this.activePointerId = null;
    sfxManager.stopAdjust();
  };

  constructor(
    onResult: (result: Result, accuracy?: number, isFirstAttempt?: boolean) => void,
    onAimChange: (angle: number, pressure: number) => void,
    onEmittingChange?: (emitting: boolean) => void,
    onBladderChange?: (ratio: number) => void,
    onAimInstruction?: (message: string) => void,
    onHudThemeChange?: (theme: HudTheme) => void,
    onStatePersist?: () => void,
    initialSave?: SavedGameState | null,
    onSceneReady?: () => void,
    initialLevel?: number
  ) {
    super('GameScene');
    this.onResult = onResult;
    this.onAimChange = onAimChange;
    this.onEmittingChange = onEmittingChange;
    this.onBladderChange = onBladderChange;
    this.onAimInstruction = onAimInstruction;
    this.onHudThemeChange = onHudThemeChange;
    this.onStatePersist = onStatePersist;
    this.initialSave = initialSave ?? null;
    this.onSceneReady = onSceneReady;
    if (initialLevel !== undefined) {
      this.currentLevel = Phaser.Math.Clamp(initialLevel, 1, 23);
    }
  }

  private get characterSpec() {
    return (
      CHARACTER_CATALOG.find((c) => c.id === this.activeCharacterId) ??
      CHARACTER_CATALOG[0]
    );
  }

  private get pivotX() { return this.activeCharacterX; }
  private get pivotY() {
    // Anchor the waist pivot so the visible bottom of the feet sits on characterGroundY.
    return (
      this.activeCharacterGroundY -
      (CHARACTER_VISIBLE_BOTTOM - this.characterSpec.waistY) * CHARACTER_SCALE
    );
  }

  private get currentOpening() {
    return this.layout.target;
  }

  private get levelGravity() {
    return this.layout.gravity ?? GAME_CONFIG.gravity;
  }

  private get characterFacingSign() {
    return this.layout.flipCharacterX ? -1 : 1;
  }

  // The stream direction follows the upper-body rotation.
  private get streamAngle() {
    const baseAngle = this.bodyAngle - 0.15;
    return this.layout.flipCharacterX ? Math.PI - baseAngle : baseAngle;
  }

  private bendAngleAt(sourceY: number) {
    const { bendTopY, bendBottomY } = this.characterSpec;
    const t = Phaser.Math.Clamp((bendBottomY - sourceY) / (bendBottomY - bendTopY), 0, 1);
    return this.bodyAngle * t * t * (3 - 2 * t);
  }

  // Stream origin sits at the character's pelvic region and rotates with the upper body.
  private get streamOrigin() {
    const spec = this.characterSpec;
    const localX = (spec.pelvisX - CHARACTER_IMAGE_WIDTH / 2) * CHARACTER_SCALE;
    const localY = (spec.pelvisY - spec.waistY) * CHARACTER_SCALE;
    const angle = this.characterFallbackSprite ? this.bodyAngle : this.bendAngleAt(spec.pelvisY);
    const c = Math.cos(angle);
    const s = Math.sin(angle);

    return {
      x: this.pivotX + this.characterFacingSign * (localX * c - localY * s),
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
    const baseSpeed =
      this.pressure < 0.3
        ? (this.pressure / 0.3) * (390 + 0.3 * 220)
        : 390 + this.pressure * 220;
    return baseSpeed * 0.35;
  }

  private getPressureHandle() {
    const origin = this.streamOrigin;
    const distance = 26 + this.pressure * 180;

    return {
      x: origin.x + Math.cos(this.streamAngle) * distance,
      y: origin.y + Math.sin(this.streamAngle) * distance,
    };
  }

  preload() {
    for (const char of CHARACTER_CATALOG) {
      this.load.image(char.id, char.textureSrc);
    }
    this.load.image('toilet01', '/toilets/toilet01.png');
    for (let i = 2; i <= 24; i++) {
      this.load.image(`location${i}`, `/locations/location${i}.png`);
    }
  }

  create() {
    this.cameras.main.setZoom(2);
    this.cameras.main.centerOn(GAME_CONFIG.width / 2, GAME_CONFIG.height / 2);

    for (const char of CHARACTER_CATALOG) {
      this.createSmoothTexture(char.id, `${char.id}-smooth`, 1024);
    }
    this.createSmoothTexture('toilet01', 'toilet01-smooth', 1024);

    this.drawEnvironment();

    this.aimGraphics = this.add.graphics();
    // The shaft starts inside the grip and must render above the character (depth 5).
    this.aimGraphics.setDepth(6);

    this.drawCharacter();
    this.drawTarget();
    if (this.initialSave) {
      this.restoreFromSave(this.initialSave);
      this.initialSave = null;
    } else {
      this.applyLevelLayout(this.currentLevel);
    }
    this.drawControls();

    this.input.on('pointerdown', this.handlePointerDown, this);
    this.input.on('pointermove', this.handlePointerMove, this);
    this.input.on('pointerup', this.handlePointerUp, this);
    this.input.on('pointerupoutside', this.handlePointerUp, this);
    this.input.on('pointercancel', this.handlePointerUp, this);
    window.addEventListener('blur', this.handleWindowBlur);
    this.events.once('shutdown', this.shutdown, this);
    this.events.once('destroy', this.shutdown, this);

    this.onAimChange(this.streamAngle, this.pressure);
    this.onSceneReady?.();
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
    for (let i = 2; i <= 24; i++) {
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

    const waistY = this.characterSpec.waistY;
    const smoothKey = `${this.activeCharacterId}-smooth`;
    if (!this.textures.exists(smoothKey) && this.textures.exists(this.activeCharacterId)) {
      this.createSmoothTexture(this.activeCharacterId, smoothKey, 1024);
    }

    const point = (row: number, column: number) => {
      const sourceX = (column / columns) * CHARACTER_IMAGE_WIDTH;
      const sourceY = (row / rows) * CHARACTER_IMAGE_HEIGHT;

      // Phaser Mesh projects +Y upward (vy = -y), and WebGL textures have v=0 at the top.
      return {
        x: sourceX - CHARACTER_IMAGE_WIDTH / 2,
        y: waistY - sourceY,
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
      smoothKey
    );

    // No indices: each generated vertex maps directly to its base position.
    this.characterMesh.addVertices(vertices, uvs, [], false);
    this.characterMesh.setOrtho(this.characterMesh.width, this.characterMesh.height);
    this.characterMesh.hideCCW = false;
    this.characterMesh.setScale(CHARACTER_SCALE);
    this.characterMesh.setDepth(5);
    this.characterMesh.ignoreDirtyCache = true;

    if (this.game.renderer.type === Phaser.CANVAS) {
      this.characterMesh.setVisible(false);
      this.characterFallbackSprite = this.add.image(
        this.pivotX,
        this.pivotY,
        smoothKey
      );
      this.characterFallbackSprite.setOrigin(
        0.5,
        waistY / CHARACTER_IMAGE_HEIGHT
      );
      this.characterFallbackSprite.setDisplaySize(CHARACTER_IMAGE_WIDTH * CHARACTER_SCALE, CHARACTER_IMAGE_HEIGHT * CHARACTER_SCALE);
      this.characterFallbackSprite.setDepth(5);
    }

    const handKey = smoothKey + '-front-hand';
    if (!this.textures.exists(handKey)) {
      const source = this.textures.get(smoothKey).getSourceImage() as HTMLCanvasElement;
      const texture = this.textures.createCanvas(handKey, source.width, source.height);
      if (texture) {
        const ctx = texture.getContext();
        ctx.save();
        ctx.scale(source.width / CHARACTER_IMAGE_WIDTH, source.height / CHARACTER_IMAGE_HEIGHT);
        ctx.beginPath();
        FRONT_HAND[this.activeCharacterId].forEach(([x, y], index) => {
          if (index === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
        ctx.clip();
        ctx.drawImage(source, 0, 0, CHARACTER_IMAGE_WIDTH, CHARACTER_IMAGE_HEIGHT);
        ctx.restore();
        texture.refresh();
      }
    }
    if (this.characterFallbackSprite) {
      this.frontHandSprite = this.add.image(this.pivotX, this.pivotY, handKey)
        .setOrigin(0.5, waistY / CHARACTER_IMAGE_HEIGHT)
        .setDisplaySize(CHARACTER_IMAGE_WIDTH * CHARACTER_SCALE, CHARACTER_IMAGE_HEIGHT * CHARACTER_SCALE)
        .setDepth(7);
    } else {
      this.frontHandMesh = this.add.mesh(this.pivotX, this.pivotY, handKey);
      this.frontHandMesh.addVertices(vertices, uvs, [], false);
      this.frontHandMesh.setOrtho(this.characterMesh.width, this.characterMesh.height);
      this.frontHandMesh.hideCCW = false;
      this.frontHandMesh.ignoreDirtyCache = true;
      this.frontHandMesh.setDepth(7);
    }
    this.updateCharacterMesh();
  }

  private updateCharacterMesh() {
    const flipX = this.characterFacingSign;
    if (this.characterFallbackSprite) {
      this.frontHandSprite?.setPosition(this.pivotX, this.pivotY).setFlipX(flipX < 0).setRotation(flipX * this.bodyAngle);
      this.characterFallbackSprite.setFlipX(Boolean(this.layout.flipCharacterX));
      this.characterFallbackSprite.setRotation(flipX * this.bodyAngle);
      return;
    }
    this.frontHandMesh?.setPosition(this.pivotX, this.pivotY).setScale(flipX * CHARACTER_SCALE, CHARACTER_SCALE);
    this.characterMesh.setScale(flipX * CHARACTER_SCALE, CHARACTER_SCALE);

    if (!this.characterMesh) return;

    const vertexCount = Math.min(
      this.characterBaseVertices.length,
      this.characterMesh.vertices.length
    );

    const spec = this.characterSpec;

    for (let i = 0; i < vertexCount; i++) {
      const base = this.characterBaseVertices[i];
      const sourceY = spec.waistY - base.y;

      // Legs and feet below spec.bendBottomY stay completely stationary.
      // Above spec.bendTopY, the torso, shoulders, arms, and head rotate together.
      const angle = this.bendAngleAt(sourceY);

      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const vertex = this.characterMesh.vertices[i];

      // Mesh +Y points upward (opposite screen +Y), so clockwise screen bend is:
      vertex.x = base.x * cos + base.y * sin;
      vertex.y = -base.x * sin + base.y * cos;
      const finger = this.frontHandMesh?.vertices[i];
      if (finger) {
        finger.x = vertex.x;
        finger.y = vertex.y;
      }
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
    if (sourceKey === 'character04') {
      // Trace the alpha silhouette underneath the original frog artwork.
      const mask = document.createElement('canvas');
      mask.width = mask.height = size;
      const ink = mask.getContext('2d');
      if (ink) {
        ink.drawImage(canvasTexture.canvas, 0, 0);
        ink.globalCompositeOperation = 'source-in';
        ink.fillStyle = '#202019';
        ink.fillRect(0, 0, size, size);
        ctx.save();
        ctx.globalCompositeOperation = 'destination-over';
        for (let i = 0; i < 8; i++) {
          const angle = i * Math.PI / 4;
          ctx.drawImage(mask, 3 * Math.cos(angle), 3 * Math.sin(angle));
        }
        ctx.restore();
      }
    }
    if (sourceKey === 'character02') {
      // Extend the existing wrist into a closed grip in source-image coordinates.
      ctx.save();
      ctx.scale(size / CHARACTER_IMAGE_WIDTH, size / CHARACTER_IMAGE_HEIGHT);
      ctx.fillStyle = '#ffe4c4';
      ctx.strokeStyle = '#211710';
      ctx.lineWidth = 6;
      ctx.lineJoin = ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(644, 805);
      ctx.quadraticCurveTo(651, 818, 651, 834);
      ctx.bezierCurveTo(652, 849, 664, 858, 675, 852);
      ctx.quadraticCurveTo(688, 854, 693, 843);
      ctx.quadraticCurveTo(708, 837, 697, 824);
      ctx.quadraticCurveTo(690, 815, 683, 806);
      ctx.fill();
      ctx.stroke();
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(677, 850);
      ctx.quadraticCurveTo(683, 844, 678, 836);
      ctx.moveTo(690, 844);
      ctx.quadraticCurveTo(693, 837, 686, 831);
      ctx.stroke();
      ctx.restore();
    }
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
    this.toiletSprite.setDepth(1);

    this.targetLabel = this.add.text(780, 510, 'TARGET', {
      fontFamily: '"Patrick Hand", cursive, sans-serif',
      fontSize: '15px',
      color: '#2b313c',
      fontStyle: 'bold',
      letterSpacing: 0.6,
      resolution: 4,
    });
    this.targetLabel.setDepth(4);

    document.fonts?.ready.then(() => {
      if (this.targetLabel.scene) {
        this.targetLabel.updateText();
      }
    });
  }

  public setCharacter(characterId: string) {
    const valid = CHARACTER_CATALOG.some((c) => c.id === characterId);
    const nextId = valid ? characterId : 'character01';
    if (this.activeCharacterId === nextId) return;
    this.activeCharacterId = nextId;
    if (!this.scene || !this.scene.isActive() || !this.characterMesh) return;

    const smoothKey = `${nextId}-smooth`;
    if (!this.textures.exists(smoothKey) && this.textures.exists(nextId)) {
      this.createSmoothTexture(nextId, smoothKey, 1024);
    }
    if (!this.textures.exists(smoothKey) && !this.textures.exists(nextId)) {
      return;
    }

    const meshIndex = this.children.getIndex(this.characterMesh);
    this.frontHandMesh?.destroy();
    this.frontHandMesh = undefined;
    this.frontHandSprite?.destroy();
    this.frontHandSprite = undefined;
    this.characterMesh.destroy();
    this.characterFallbackSprite?.destroy();
    this.characterFallbackSprite = undefined;

    this.drawCharacter();

    if (meshIndex >= 0) {
      this.children.moveTo(this.characterMesh, meshIndex);
      if (this.characterFallbackSprite) {
        this.children.moveTo(this.characterFallbackSprite, meshIndex + 1);
      }
    }
    this.refreshControls();
  }

  public setGameplayActive(active: boolean) {
    this.gameplayActive = active;
    sfxManager.setGameplayActive(active);
    if (!active) {
      this.dragMode = null;
      this.activePointerId = null;
      this.emitting = false;
      sfxManager.stopLoops();
    }
  }

  public setLevel(level: number) {
    const clampedLevel = Phaser.Math.Clamp(level, 1, 23);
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

      const horizontalDistance = Math.abs(layout.target.x - x);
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

  public getSaveSnapshot(): {
    layoutSnapshot: SavedLayoutSnapshot;
    attemptState: SavedAttemptState;
  } {
    const minAngle = this.layout.minBodyAngle ?? -3.35;
    const maxAngle = this.layout.maxBodyAngle ?? 3.35;
    return {
      layoutSnapshot: {
        level: this.currentLevel,
        characterX: this.activeCharacterX,
        characterGroundY: this.activeCharacterGroundY,
        targetX: this.layout.target.x,
        targetY: this.layout.target.y,
        flexibleCharacter: minAngle < -1 || maxAngle > 1,
        flipBackgroundX: Boolean(this.layout.flipBackgroundX),
        minBodyAngle: minAngle,
        maxBodyAngle: maxAngle,
        initialBodyAngle: this.layout.initialBodyAngle ?? 0,
      },
      attemptState: {
        bodyAngle: this.bodyAngle,
        pressure: this.pressure,
        bladderRemainingMs: this.bladderRemainingMs,
        bladderStarted: this.bladderStarted,
        levelAttemptCount: this.levelAttemptCount,
        wasEmitting: this.emitting,
      },
    };
  }

  private restoreFromSave(save: SavedGameState) {
    const level = Phaser.Math.Clamp(save.currentLevel, 1, 23);
    this.currentLevel = level;
    const layout = LEVEL_LAYOUTS[level] ?? LEVEL_LAYOUTS[1];
    const overrideSpawn =
      layout.spawnRegions &&
      layout.spawnRegions.length > 0 &&
      save.layoutSnapshot &&
      save.layoutSnapshot.level === level
        ? {
            x: save.layoutSnapshot.characterX,
            y: save.layoutSnapshot.characterGroundY,
          }
        : null;

    this.applyLevelLayout(level, overrideSpawn);

    if (save.attemptState) {
      const minAngle = this.layout.minBodyAngle ?? -3.35;
      const maxAngle = this.layout.maxBodyAngle ?? 3.35;
      this.bodyAngle = Phaser.Math.Clamp(
        save.attemptState.bodyAngle,
        minAngle,
        maxAngle
      );
      this.pressure = Math.max(0.02, save.attemptState.pressure);
      this.bladderRemainingMs = Phaser.Math.Clamp(
        save.attemptState.bladderRemainingMs,
        0,
        this.bladderDurationMs
      );
      this.bladderStarted = save.attemptState.bladderStarted;
      this.levelAttemptCount = save.attemptState.levelAttemptCount;
    }

    this.levelWon = save.status === 'hit' || save.status === 'completed';
    this.bladderTimedOut = save.status === 'bladder_timeout';
    this.timeoutReported = this.bladderTimedOut;
    this.emitting = false;
    this.gameplayActive =
      save.introCompleted && !this.levelWon && !this.bladderTimedOut;
    this.bladderActive =
      this.gameplayActive &&
      this.bladderStarted &&
      !this.levelWon &&
      !this.bladderTimedOut;

    this.characterMesh.setPosition(this.pivotX, this.pivotY);
    this.characterFallbackSprite?.setPosition(this.pivotX, this.pivotY);
    this.updateCharacterMesh();
    this.refreshControls();
    this.onBladderChange?.(this.bladderRemainingMs / this.bladderDurationMs);
  }

  private applyLevelLayout(
    level: number,
    overrideSpawn: { x: number; y: number } | null = null
  ) {
    this.layout = LEVEL_LAYOUTS[level] ?? LEVEL_LAYOUTS[1];

    const isToiletLevel = this.layout.targetType === 'toilet';
    this.envGraphics.setVisible(this.layout.backgroundKey === 'location1');
    for (const [key, bg] of this.locationBgs.entries()) {
      const isCurrent = this.layout.backgroundKey === key;
      bg.setVisible(isCurrent);
      bg.setFlipX(isCurrent && Boolean(this.layout.flipBackgroundX));
    }
    this.toiletSprite.setVisible(isToiletLevel);

    if (isToiletLevel) {
      const dx = this.layout.target.x - BASE_TOILET_OPENING_X;
      this.toiletSprite.setPosition(TOILET_WORLD_X + dx, TOILET_WORLD_Y);
    }

    const spawn = overrideSpawn ?? this.selectCharacterPosition(this.layout, level);
    this.activeCharacterX = spawn.x;
    this.activeCharacterGroundY = spawn.y;

    this.targetLabel.setPosition(
      this.layout.targetLabelX,
      this.layout.targetLabelY
    );
    this.targetLabel.setColor(this.layout.targetLabelColor ?? '#2b313c');

    this.bodyAngle = this.layout.initialBodyAngle ?? 0;
    this.pressure = GAME_CONFIG.initialPower;
    this.characterMesh.setPosition(this.pivotX, this.pivotY);
    this.characterFallbackSprite?.setPosition(this.pivotX, this.pivotY);
    this.updateCharacterMesh();
    this.refreshControls();
    this.onHudThemeChange?.(
      this.layout.hudTheme ?? { topDark: false, bottomDark: false }
    );
    if (!overrideSpawn) {
      this.onStatePersist?.();
    }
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
    sfxManager.unlock();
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
    const pressureGrabRadius = pointer.wasTouch ? 46 : 30;

    // The pressure arrow controls pressure only.
    if (pressureDistance < pressureGrabRadius) {
      this.startBladderTimerIfNeeded();
      this.dragMode = 'pressure';
      this.activePointerId = pointer.id;
      sfxManager.startAdjust();
      this.updatePressure(world.x, world.y);
      return;
    }

    // A generous grab area covers the visible upper character.
    // The pressure arrow is checked first, so the two controls stay separate.
    // Only the upper-body region controls bending; legs remain stationary.
    const allowsBackwardBend = (this.layout.minBodyAngle ?? -3.35) < -1;
    const allowsForwardBend = (this.layout.maxBodyAngle ?? 3.35) > 1;
    const bodyPadLeft = allowsBackwardBend ? 135 : pointer.wasTouch ? 90 : 75;
    const bodyPadRight = allowsForwardBend ? 135 : pointer.wasTouch ? 90 : 75;
    const bodyTopOffset = pointer.wasTouch ? 140 : 130;
    const bodyBottomOffset =
      allowsBackwardBend || allowsForwardBend ? 115 : pointer.wasTouch ? 28 : 15;
    const onCharacter =
      world.x >= this.pivotX - bodyPadLeft &&
      world.x <= this.pivotX + bodyPadRight &&
      world.y >= this.pivotY - bodyTopOffset &&
      world.y <= this.pivotY + bodyBottomOffset;

    if (onCharacter) {
      this.startBladderTimerIfNeeded();
      this.dragMode = 'body';
      this.activePointerId = pointer.id;
      sfxManager.startAdjust();

      this.lastBodyPointerAngle = Math.atan2(
        world.y - this.pivotY,
        this.characterFacingSign * (world.x - this.pivotX)
      );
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
    const hadDrag = this.dragMode !== null;
    this.dragMode = null;
    this.activePointerId = null;
    if (hadDrag) {
      sfxManager.stopAdjust();
      this.onStatePersist?.();
    }
  }

  private updateBody(pointerX: number, pointerY: number) {
    const dx = this.characterFacingSign * (pointerX - this.pivotX);
    const dy = pointerY - this.pivotY;

    const pointerAngle = Math.atan2(dy, dx);
    const delta = Phaser.Math.Angle.Wrap(
      pointerAngle - this.lastBodyPointerAngle
    );
    this.lastBodyPointerAngle = pointerAngle;

    const minAngle = this.layout.minBodyAngle ?? -3.35;
    const maxAngle = this.layout.maxBodyAngle ?? 3.35;
    const targetAngle = Phaser.Math.Clamp(
      this.bodyAngle + delta,
      minAngle,
      maxAngle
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

    // Unbounded upper pull ("infinite pull"), with minimum pull down to 2% (0.02).
    this.pressure = Math.max(0.02, (projectedDistance - 26) / 180);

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
      sfxManager.stopAdjust();
      this.drawControls();
      this.onEmittingChange?.(false);
      this.onStatePersist?.();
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
    sfxManager.stopAdjust();
    this.aimGraphics.clear();
    this.onEmittingChange?.(true);
    this.onStatePersist?.();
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
        sfxManager.setGameplayActive(false);
        sfxManager.playFlush();
        this.onResult('hit', this.victoryAccuracy, this.victoryFirstAttempt);
      }
    }

    // 1. Timer system: drains continuously over 50s until won or expired.
    if (this.bladderActive && !this.levelWon) {
      this.bladderRemainingMs = Math.max(0, this.bladderRemainingMs - delta);
      this.onBladderChange?.(this.bladderRemainingMs / this.bladderDurationMs);

      if (this.bladderRemainingMs > 0 && this.bladderRemainingMs <= 3000) {
        sfxManager.startBombTick();
      } else {
        sfxManager.stopBombTick();
      }

      if (this.bladderRemainingMs <= 0) {
        sfxManager.stopBombTick();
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
    const gravity = this.levelGravity;
    const invertedGravity = gravity < 0;
    let hasAirborneUntouchedDroplet = false;

    for (const droplet of this.droplets) {
      // Landed droplets remain stationary until their batch's cleanup fade runs.
      if (droplet.landed) continue;

      if (droplet.enteringToilet) {
        const entryDurationMs = this.layout.targetType === 'target' ? 95 : 160;
        droplet.entryElapsedMs += delta;
        // Damp horizontal motion and sink (or rise under inverted gravity) into the opening.
        droplet.sprite.x += droplet.vx * 0.2 * dt;
        droplet.sprite.y += invertedGravity
          ? Math.min(-24, droplet.vy * 0.45) * dt
          : Math.max(24, droplet.vy * 0.45) * dt;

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
      const nextVy = previousVy + gravity * dt;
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

      // For Location 1 toilet and floor targets, droplets enter from above.
      // For inverted-gravity ceiling targets, upward droplets enter from below.
      // For bush targets, any droplet reaching the bush counts.
      const canEnterTarget =
        this.layout.targetType === 'bush' ||
        (invertedGravity
          ? droplet.vy < 0 &&
            previousY > opening.y - opening.radiusY &&
            y <= previousY
          : this.layout.allowAngledEntry
            ? droplet.vy >= -25 && previousY < opening.y + opening.radiusY
            : droplet.vy > 0 &&
              previousY < opening.y + opening.radiusY &&
              y >= previousY);

      for (let sample = 1; sample <= samples; sample++) {
        const t = sample / samples;
        const sampleX = Phaser.Math.Linear(previousX, x, t);
        const sampleY = Phaser.Math.Linear(previousY, y, t);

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

        const hit =
          this.findPorcelainCollision(sampleX, sampleY) ??
          this.findCharacterCollision(sampleX, sampleY, droplet.bounces);
        if (hit) {
          nextX = sampleX - hit.dist * hit.nx + hit.nx * 0.5;
          nextY = sampleY - hit.dist * hit.ny + hit.ny * 0.5;

          const vn = droplet.vx * hit.nx + droplet.vy * hit.ny;
          if (vn < 0) {
            droplet.bounces++;

            const vtX = droplet.vx - vn * hit.nx;
            const vtY = droplet.vy - vn * hit.ny;
            const restitution =
              hit.restitution ??
              0.32 * Math.pow(0.85, Math.min(droplet.bounces - 1, 5));
            const tangentDamping = hit.tangentDamping ?? 0.55;
            const jitter = hit.bounceJitter ?? 10;

            droplet.vx =
              vtX * tangentDamping -
              vn * restitution * hit.nx +
              (jitter > 0 ? Phaser.Math.FloatBetween(-jitter, jitter) : 0);
            droplet.vy = vtY * tangentDamping - vn * restitution * hit.ny;

            const pressingAgainstSurface = invertedGravity
              ? hit.ny > 0.5
              : hit.ny < -0.5;
            if (
              droplet.bounces >= 6 &&
              pressingAgainstSurface &&
              Math.hypot(droplet.vx, droplet.vy) < 18
            ) {
              droplet.landed = true;
              droplet.vx = 0;
              droplet.vy = 0;
            }
          }
          break;
        }
      }

      if (enteredToilet) {
        // Sink visibly into (or rise into, for ceiling vents) the target opening before disappearing.
        sfxManager.playTargetEntry();
        droplet.enteringToilet = true;
        droplet.entryElapsedMs = 0;
        droplet.sprite.setPosition(entryX, entryY);
        droplet.vx *= 0.2;
        droplet.vy = invertedGravity
          ? -12
          : this.layout.targetType === 'target'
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

      const dropletGroundY = this.getGroundYAt(nextX);

      // Screen edges stop the droplet.
      if (nextX < 0 || nextX > 960 || nextY < 0) {
        droplet.landed = true;
        droplet.vx = 0;
        droplet.vy = 0;
        droplet.sprite.setPosition(
          Phaser.Math.Clamp(nextX, 0, 960),
          Phaser.Math.Clamp(nextY, 0, dropletGroundY)
        );
        continue;
      }

      // Ground impact: each droplet gets its own bounce and scatter.
      if (nextY >= dropletGroundY) {
        droplet.sprite.setPosition(nextX, dropletGroundY);
        if (invertedGravity) {
          droplet.landed = true;
          droplet.vx = 0;
          droplet.vy = 0;
        } else {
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

      if (!droplet.landed && !droplet.enteringToilet && droplet.bounces === 0) {
        hasAirborneUntouchedDroplet = true;
      }
    }

    if (hasAirborneUntouchedDroplet) {
      sfxManager.startAirStream();
    } else {
      sfxManager.stopAirStream();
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

      if (this.levelWon || attempt.emittedDroplets === 0) {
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
      } else if (!this.bladderTimedOut) {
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
      sfxManager.setGameplayActive(false);
      sfxManager.playFart();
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

  private getGroundYAt(x: number): number {
    if (this.layout.targetType !== 'target' || this.layout.useFlatGround) {
      return this.layout.groundY;
    }
    const span = this.layout.target.x - this.activeCharacterX;
    if (span <= 0) {
      return Math.max(this.layout.groundY, this.activeCharacterGroundY);
    }
    const t = Phaser.Math.Clamp((x - this.activeCharacterX) / span, 0, 1);
    return Phaser.Math.Linear(this.activeCharacterGroundY, this.layout.groundY, t);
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

        return {
          dist,
          nx,
          ny,
          restitution: rect.restitution,
          tangentDamping: rect.tangentDamping,
          bounceJitter: rect.bounceJitter,
        };
      }
    }

    return null;
  }

  /**
   * Checks whether a droplet hits the character's rotated head/chest or planted legs,
   * skipping newly emitted droplets right at the pelvis origin so they launch cleanly.
   */
  private findCharacterCollision(
    px: number,
    py: number,
    bounces: number
  ) {
    const origin = this.streamOrigin;
    const distFromOrigin = Phaser.Math.Distance.Between(px, py, origin.x, origin.y);
    if (bounces === 0 && distFromOrigin < 22) {
      return null;
    }

    const flipX = this.characterFacingSign;
    const c = Math.cos(this.bodyAngle);
    const s = Math.sin(this.bodyAngle);
    const toWorld = (lx: number, ly: number) => ({
      x: this.pivotX + flipX * (lx * c - ly * s),
      y: this.pivotY + (lx * s + ly * c),
    });

    const head = toWorld(-4, -73);
    const chest = toWorld(0, -37);
    const circles: Array<{ x: number; y: number; r: number }> = [
      { x: head.x, y: head.y, r: 23 },
    ];

    if (bounces > 0 || distFromOrigin > 32) {
      circles.push({ x: chest.x, y: chest.y, r: 12 });
      // Stationary planted legs below waist
      circles.push({ x: this.pivotX, y: this.pivotY + 34, r: 10 });
    }

    for (const circle of circles) {
      const dx = px - circle.x;
      const dy = py - circle.y;
      const len = Math.hypot(dx, dy);
      const dist = len - circle.r;
      if (dist <= 0) {
        const safeLen = len || 1;
        return {
          dist,
          nx: dx / safeLen,
          ny: dy / safeLen,
          restitution: 0.24,
          tangentDamping: 0.45,
          bounceJitter: 14,
        };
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
    sprite.setDepth(3);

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
    sfxManager.stopLoops();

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

    this.drawControls();
    this.onEmittingChange?.(false);
    this.onBladderChange?.(1);
  }

  shutdown() {
    sfxManager.stopAll(true);
    window.removeEventListener('blur', this.handleWindowBlur);
    this.droplets.forEach((droplet) => droplet.sprite.destroy());
    this.droplets = [];
    this.input.removeAllListeners();
  }
}
