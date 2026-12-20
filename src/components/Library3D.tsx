import {
  Component,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ErrorInfo,
  type MutableRefObject,
  type ReactNode,
} from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Armchair,
  BookOpen,
  Clock3,
  DoorOpen,
  EyeOff,
  Gamepad2,
  Globe,
  Laptop,
  LogOut as LeaveIcon,
  Maximize2,
  Minimize2,
  MonitorOff,
  Pause,
  Play,
  RotateCcw,
  Square,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Users,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { useStudyStore } from '../stores/useStudyStore';
import { useTimer } from '../hooks/useTimer';
import { useAuthStore } from '../stores/useAuthStore';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  DEMO_OCCUPANTS,
  LibraryPresenceClient,
  computeOccupantDuration,
  type LibraryOccupant,
  type RemoteAvatarState,
  type StandAvatarSnapshot,
} from '../services/libraryPresence';
import type { StudyMode } from '../types';
import {
  CHAIR_Z_OFFSET,
  ENTRANCE_DOOR_HALF_WIDTH,
  ENTRANCE_PORCH_HALF_WIDTH,
  ENTRANCE_PORCH_MIN_Z,
  ENTRANCE_STAIRS_MIN_Z,
  LIBRARY_CAMPUS_ENTRY_POS,
  LIBRARY_COLUMNS,
  MAX_LIBRARY_DESKS,
  computeRoomSeatCount,
  createDeskPositions,
  findNearestReachableDesk,
  findSafeStandPosition,
  getLibraryEntranceElevation,
  getRoomBounds,
  getLibraryCameraBounds,
  getLibraryCameraObstacles,
  getSideBookshelfZPositions,
  isBlockedPlayerPosition,
  isPointNearEntranceDoor,
  resolveUnblockedPlayerPosition,
  shouldExitLibraryViaGate,
  type RoomBounds,
} from '../utils/libraryLayout';
import {
  SharedThirdPersonCamera,
  computeCameraRelativeMovement,
  loadCameraSensitivity,
  saveCameraSensitivity,
  useThirdPersonCameraControls,
  type CameraViewState,
} from '../utils/thirdPersonCamera';
import { formatTimerClock, calculateLiveElapsed } from '../utils/timer';
import { formatSessionLabel, getTodayLocalKey, toLocalDateKey } from '../utils/dates';
import StudentInsights from './StudentInsights';
import { FacadeSignboard } from './FacadeSignboard';
import { StudyHubFocusWall, DEFAULT_FOCUS_BOARD_CONFIG } from './LibraryFocusWall';
import {
  FoodMesh,
  evaluateDrinkingPose,
  evaluateEatingState,
  resolveFoodConfig,
} from '../campus/foods';
import { SLEEP_JOINT_ANGLES } from '../campus/sleepPose';
import {
  RELAX_TRANSITION_DURATION_SECONDS,
  SEATED_RELAX_POSE,
  easeRelaxTransition,
  blendRelaxEuler,
  blendRelaxScalar,
  shoulderHeight,
  shoulderLocalY,
  shouldBlendRelaxTransition,
  stepRelaxTransition,
  type EulerTriple,
  type RelaxTransitionContext,
} from '../campus/relaxPose';
import VirtualJoystick, { type JoystickState } from './VirtualJoystick';
import CharacterCustomizer from './CharacterCustomizer';
import {
  DEFAULT_CHARACTER_APPEARANCE,
  getMoodMeta,
  MOOD_EXPRESSIONS,
  sanitizeCharacterAppearance,
  type CharacterAppearance,
  type MoodExpression,
} from '../utils/characterAppearance';
import {
  combineMovementInputs,
  detectDeviceProfile,
  shortestAngleDelta,
  type DeviceProfileInfo,
  type TouchControlPreference,
} from '../utils/mobileControls';

type MoveDirection = 'up' | 'down' | 'left' | 'right';
type MovementInput = {
  keys: Set<string>;
  touch: Set<MoveDirection>;
  joystick: { x: number; y: number; magnitude: number };
  sprint: boolean;
  intensity: number;
};

export function resolveDeskStudyMode(occupant?: Pick<LibraryOccupant, 'studyMode'>): StudyMode {
  return occupant ? occupant.studyMode : 'book';
}

interface SharedLibraryAssets {
  deskTopGeo: THREE.BoxGeometry;
  deskLegGeo: THREE.BoxGeometry;
  chairSeatGeo: THREE.BoxGeometry;
  chairCushionGeo: THREE.BoxGeometry;
  chairBackGeo: THREE.BoxGeometry;
  chairStileGeo: THREE.BoxGeometry;
  chairLegGeo: THREE.BoxGeometry;
  chairRailXGeo: THREE.BoxGeometry;
  chairRailZGeo: THREE.BoxGeometry;
  bookCoverGeo: THREE.BoxGeometry;
  bookPageGeo: THREE.BoxGeometry;
  bookSpineGeo: THREE.BoxGeometry;
  penGeo: THREE.CylinderGeometry;
  laptopBaseGeo: THREE.BoxGeometry;
  laptopKeyboardGeo: THREE.PlaneGeometry;
  laptopTrackpadGeo: THREE.BoxGeometry;
  laptopLidGeo: THREE.BoxGeometry;
  laptopScreenGeo: THREE.BoxGeometry;
  laptopLedGeo: THREE.SphereGeometry;
  torsoGeo: THREE.CapsuleGeometry;
  neckGeo: THREE.CylinderGeometry;
  headGeo: THREE.SphereGeometry;
  hairCapGeo: THREE.SphereGeometry;
  hairFringeGeo: THREE.SphereGeometry;
  ponytailGeo: THREE.CapsuleGeometry;
  bunGeo: THREE.SphereGeometry;
  spikeConeGeo: THREE.ConeGeometry;
  bobBackGeo: THREE.CylinderGeometry;
  earGeo: THREE.SphereGeometry;
  eyeWhiteGeo: THREE.SphereGeometry;
  eyePupilGeo: THREE.SphereGeometry;
  browGeo: THREE.BoxGeometry;
  noseGeo: THREE.SphereGeometry;
  mouthGeo: THREE.BoxGeometry;
  smileCornerGeo: THREE.BoxGeometry;
  cheekBlushGeo: THREE.SphereGeometry;
  glassesRingGeo: THREE.TorusGeometry;
  glassesHBarGeo: THREE.BoxGeometry;
  glassesVBarGeo: THREE.BoxGeometry;
  glassesBridgeGeo: THREE.BoxGeometry;
  glassesTempleGeo: THREE.BoxGeometry;
  beardJawGeo: THREE.SphereGeometry;
  chinBeardGeo: THREE.BoxGeometry;
  headphonesBandGeo: THREE.TorusGeometry;
  headphonesCupGeo: THREE.CylinderGeometry;
  headbandGeo: THREE.CylinderGeometry;
  capCrownGeo: THREE.SphereGeometry;
  capVisorGeo: THREE.CylinderGeometry;
  upperArmGeo: THREE.CapsuleGeometry;
  forearmGeo: THREE.CapsuleGeometry;
  palmGeo: THREE.BoxGeometry;
  fingerGeo: THREE.CapsuleGeometry;
  thumbGeo: THREE.CapsuleGeometry;
  thighGeo: THREE.CapsuleGeometry;
  shinStandingGeo: THREE.CapsuleGeometry;
  shinSeatedGeo: THREE.CapsuleGeometry;
  shoeGeo: THREE.BoxGeometry;
  shelfBookGeo: THREE.BoxGeometry;
  windowFrameGeo: THREE.BoxGeometry;
  windowGlassGeo: THREE.BoxGeometry;
  windowMuntinVGeo: THREE.BoxGeometry;
  windowMuntinHGeo: THREE.BoxGeometry;
  lampCordGeo: THREE.CylinderGeometry;
  lampShadeGeo: THREE.CylinderGeometry;
  lampBulbGeo: THREE.SphereGeometry;

  deskTopMat: THREE.MeshStandardMaterial;
  deskTopOccupiedMat: THREE.MeshStandardMaterial;
  woodDarkMat: THREE.MeshStandardMaterial;
  woodMidMat: THREE.MeshStandardMaterial;
  chairWoodMat: THREE.MeshStandardMaterial;
  cushionMat: THREE.MeshStandardMaterial;
  skinMat: THREE.MeshStandardMaterial;
  trouserMat: THREE.MeshStandardMaterial;
  shoeMat: THREE.MeshStandardMaterial;
  hairMat: THREE.MeshStandardMaterial;
  eyeWhiteMat: THREE.MeshStandardMaterial;
  eyePupilMat: THREE.MeshStandardMaterial;
  noseMat: THREE.MeshStandardMaterial;
  mouthMat: THREE.MeshStandardMaterial;
  excitedMouthMat: THREE.MeshStandardMaterial;
  cheekBlushMat: THREE.MeshStandardMaterial;
  glassesFrameMat: THREE.MeshStandardMaterial;
  glassesLensMat: THREE.MeshStandardMaterial;
  headphoneMat: THREE.MeshStandardMaterial;
  headphonePadMat: THREE.MeshStandardMaterial;
  headbandMat: THREE.MeshStandardMaterial;
  capMat: THREE.MeshStandardMaterial;
  bookCoverMat: THREE.MeshStandardMaterial;
  paperMat: THREE.MeshStandardMaterial;
  penMat: THREE.MeshStandardMaterial;
  laptopBodyMat: THREE.MeshStandardMaterial;
  laptopKeyboardMat: THREE.MeshStandardMaterial;
  laptopLidMat: THREE.MeshStandardMaterial;
  laptopScreenMat: THREE.MeshStandardMaterial;
  laptopLedMat: THREE.MeshStandardMaterial;
  windowFrameMat: THREE.MeshStandardMaterial;
  windowGlassMat: THREE.MeshStandardMaterial;
  windowMuntinMat: THREE.MeshStandardMaterial;
  lampCordMat: THREE.MeshStandardMaterial;
  lampShadeMat: THREE.MeshStandardMaterial;
  lampBulbMat: THREE.MeshStandardMaterial;
  floorWoodMat: THREE.MeshStandardMaterial;
  rugMat: THREE.MeshStandardMaterial;
  wallMat: THREE.MeshStandardMaterial;
  wainscotMat: THREE.MeshStandardMaterial;
  bookMaterials: THREE.MeshStandardMaterial[];
  keyboardTexture: THREE.CanvasTexture;
  floorTexture: THREE.CanvasTexture;
  wallTexture: THREE.CanvasTexture;
  deskWoodTexture: THREE.CanvasTexture;
  rugTexture: THREE.CanvasTexture;
  cushionTexture: THREE.CanvasTexture;
  dispose: () => void;
}

function configureProceduralTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, anisotropy);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

function createKeyboardTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#1E2C3A';
    ctx.fillRect(0, 0, 512, 256);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, 492, 236);

    const rows = 4;
    const cols = 11;
    const padX = 22;
    const padY = 22;
    const cellW = (512 - padX * 2) / cols;
    const cellH = (256 - padY * 2) / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        // Wide spacebar in center of bottom row
        if (r === rows - 1 && c >= 3 && c <= 7) {
          if (c > 3) continue;
          const x = padX + c * cellW + 4;
          const y = padY + r * cellH + 4;
          const w = cellW * 5 - 8;
          const h = cellH - 10;
          ctx.fillStyle = '#314252';
          ctx.fillRect(x, y, w, h);
          ctx.fillStyle = '#DCE4EA';
          ctx.fillRect(x + 2, y + 2, w - 4, h - 6);
          continue;
        }
        const x = padX + c * cellW + 4;
        const y = padY + r * cellH + 4;
        const w = cellW - 8;
        const h = cellH - 10;
        ctx.fillStyle = '#314252';
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#DDE5EC';
        ctx.fillRect(x + 2, y + 2, w - 4, h - 6);
      }
    }
  }
  return configureProceduralTexture(canvas, anisotropy);
}

function createWoodFloorTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#BA8A5A';
    ctx.fillRect(0, 0, 512, 512);
    const plankCount = 8;
    const plankH = 512 / plankCount;
    const plankColors = ['#C49464', '#B58454', '#CC9D6D', '#BD8D5D'];
    for (let idx = 0; idx < plankCount; idx++) {
      const y = idx * plankH;
      ctx.fillStyle = plankColors[idx % plankColors.length];
      ctx.fillRect(0, y, 512, plankH - 3);

      // Subtle organic wood grain lines along each plank
      for (let g = 0; g < 7; g++) {
        const gy = y + 6 + g * ((plankH - 12) / 7);
        ctx.fillStyle = g % 2 === 0 ? 'rgba(92, 54, 26, 0.08)' : 'rgba(255, 238, 212, 0.09)';
        ctx.fillRect(0, gy, 512, g % 3 === 0 ? 3 : 2);
      }

      // Highlight bevel + crisp plank seam
      ctx.fillStyle = 'rgba(255, 236, 208, 0.14)';
      ctx.fillRect(0, y, 512, 2);
      ctx.fillStyle = 'rgba(72, 42, 20, 0.34)';
      ctx.fillRect(0, y + plankH - 3, 512, 3);
      const seamX = ((idx * 173 + 84) % 460) + 26;
      ctx.fillRect(seamX, y, 3, plankH);
    }
  }
  return configureProceduralTexture(canvas, anisotropy, 6, 8);
}

function createDeskWoodTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 512, 512);
    grad.addColorStop(0, '#E9D3B4');
    grad.addColorStop(0.5, '#DFC49F');
    grad.addColorStop(1, '#E6CEAC');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // Fine oak grain fibers
    for (let i = 0; i < 64; i++) {
      const y = i * 8;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(120, 74, 34, 0.085)' : 'rgba(255, 244, 224, 0.09)';
      ctx.fillRect(0, y, 512, (i % 4) + 1);
    }
    ctx.strokeStyle = 'rgba(116, 70, 32, 0.16)';
    ctx.lineWidth = 4;
    for (let w = 0; w < 6; w++) {
      ctx.beginPath();
      const baseY = 44 + w * 84;
      ctx.moveTo(0, baseY);
      ctx.bezierCurveTo(160, baseY - 12, 340, baseY + 12, 512, baseY - 4);
      ctx.stroke();
    }
  }
  return configureProceduralTexture(canvas, anisotropy, 1, 1);
}

function createRugTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#E3D6BC';
    ctx.fillRect(0, 0, 512, 512);
    // Warm woven textile cross-hatch so the large rug plane has rich fabric texture
    for (let y = 0; y < 512; y += 8) {
      ctx.fillStyle = (y / 8) % 2 === 0 ? 'rgba(166, 144, 112, 0.12)' : 'rgba(255, 250, 240, 0.14)';
      ctx.fillRect(0, y, 512, 4);
    }
    for (let x = 0; x < 512; x += 8) {
      ctx.fillStyle = (x / 8) % 2 === 0 ? 'rgba(150, 128, 96, 0.10)' : 'rgba(255, 250, 238, 0.10)';
      ctx.fillRect(x, 0, 4, 512);
    }
  }
  return configureProceduralTexture(canvas, anisotropy, 9, 11);
}

function createCushionTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#437363';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 256; i += 6) {
      ctx.fillStyle = i % 12 === 0 ? 'rgba(255, 255, 255, 0.08)' : 'rgba(14, 34, 28, 0.12)';
      ctx.fillRect(0, i, 256, 2);
      ctx.fillRect(i, 0, 2, 256);
    }
  }
  return configureProceduralTexture(canvas, anisotropy, 2, 2);
}

function createWallTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#F7ECD9');
    grad.addColorStop(1, '#EEDFCA');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
    // Subtle plaster texture & warm architectural panel seams
    for (let i = 0; i < 900; i++) {
      const x = (i * 137) % 512;
      const y = (i * 251) % 512;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(196, 172, 136, 0.08)' : 'rgba(255, 252, 244, 0.10)';
      ctx.fillRect(x, y, 6, 4);
    }
    ctx.fillStyle = 'rgba(194, 170, 134, 0.18)';
    for (let x = 0; x < 512; x += 64) {
      ctx.fillRect(x, 0, 3, 512);
    }
  }
  return configureProceduralTexture(canvas, anisotropy, 4, 2);
}

const BOOK_COLORS = [
  '#8B4513', '#A0522D', '#654321', '#D2691E', '#B77945', '#355C7D',
  '#6C4A73', '#2F6B59', '#9B3F45', '#C18B35', '#536878', '#73513D',
];

export function createSharedAssets(anisotropy = 4): SharedLibraryAssets {
  const keyboardTexture = createKeyboardTexture(anisotropy);
  const floorTexture = createWoodFloorTexture(anisotropy);
  const wallTexture = createWallTexture(anisotropy);
  const deskWoodTexture = createDeskWoodTexture(anisotropy);
  const rugTexture = createRugTexture(anisotropy);
  const cushionTexture = createCushionTexture(anisotropy);

  const geos = {
    deskTopGeo: new THREE.BoxGeometry(1.2, 0.055, 0.72),
    deskLegGeo: new THREE.BoxGeometry(0.058, 0.75, 0.058),
    chairSeatGeo: new THREE.BoxGeometry(0.52, 0.052, 0.50),
    chairCushionGeo: new THREE.BoxGeometry(0.44, 0.036, 0.42),
    chairBackGeo: new THREE.BoxGeometry(0.48, 0.36, 0.048),
    chairStileGeo: new THREE.BoxGeometry(0.045, 0.56, 0.045),
    chairLegGeo: new THREE.BoxGeometry(0.048, 0.45, 0.048),
    chairRailXGeo: new THREE.BoxGeometry(0.42, 0.034, 0.032),
    chairRailZGeo: new THREE.BoxGeometry(0.032, 0.034, 0.40),
    bookCoverGeo: new THREE.BoxGeometry(0.46, 0.03, 0.31),
    bookPageGeo: new THREE.BoxGeometry(0.215, 0.012, 0.275),
    bookSpineGeo: new THREE.BoxGeometry(0.018, 0.012, 0.29),
    penGeo: new THREE.CylinderGeometry(0.011, 0.011, 0.28, 8),
    laptopBaseGeo: new THREE.BoxGeometry(0.5, 0.038, 0.34),
    laptopKeyboardGeo: new THREE.PlaneGeometry(0.42, 0.18),
    laptopTrackpadGeo: new THREE.BoxGeometry(0.12, 0.005, 0.075),
    laptopLidGeo: new THREE.BoxGeometry(0.5, 0.34, 0.028),
    laptopScreenGeo: new THREE.BoxGeometry(0.45, 0.29, 0.006),
    laptopLedGeo: new THREE.SphereGeometry(0.007, 8, 8),
    torsoGeo: new THREE.CapsuleGeometry(0.175, 0.4, 6, 12),
    neckGeo: new THREE.CylinderGeometry(0.07, 0.08, 0.22, 12),
    headGeo: new THREE.SphereGeometry(0.16, 18, 16),
    hairCapGeo: new THREE.SphereGeometry(0.16, 16, 12),
    hairFringeGeo: new THREE.SphereGeometry(0.12, 12, 8),
    ponytailGeo: new THREE.CapsuleGeometry(0.044, 0.16, 5, 10),
    bunGeo: new THREE.SphereGeometry(0.068, 12, 10),
    spikeConeGeo: new THREE.ConeGeometry(0.036, 0.092, 6),
    bobBackGeo: new THREE.CylinderGeometry(0.166, 0.172, 0.21, 14, 1, false, Math.PI * 0.65, Math.PI * 0.7),
    earGeo: new THREE.SphereGeometry(0.032, 10, 8),
    eyeWhiteGeo: new THREE.SphereGeometry(0.018, 8, 8),
    eyePupilGeo: new THREE.SphereGeometry(0.009, 8, 8),
    browGeo: new THREE.BoxGeometry(0.05, 0.01, 0.012),
    noseGeo: new THREE.SphereGeometry(0.017, 8, 6),
    mouthGeo: new THREE.BoxGeometry(0.045, 0.009, 0.01),
    smileCornerGeo: new THREE.BoxGeometry(0.018, 0.0085, 0.009),
    cheekBlushGeo: new THREE.SphereGeometry(0.022, 8, 8),
    glassesRingGeo: new THREE.TorusGeometry(0.033, 0.0045, 8, 18),
    glassesHBarGeo: new THREE.BoxGeometry(0.064, 0.006, 0.008),
    glassesVBarGeo: new THREE.BoxGeometry(0.006, 0.044, 0.008),
    glassesBridgeGeo: new THREE.BoxGeometry(0.034, 0.007, 0.008),
    glassesTempleGeo: new THREE.BoxGeometry(0.006, 0.006, 0.13),
    beardJawGeo: new THREE.SphereGeometry(0.148, 16, 10, -Math.PI * 0.2, Math.PI * 1.4, Math.PI * 0.56, Math.PI * 0.36),
    chinBeardGeo: new THREE.BoxGeometry(0.062, 0.045, 0.032),
    headphonesBandGeo: new THREE.TorusGeometry(0.172, 0.015, 8, 22, Math.PI),
    headphonesCupGeo: new THREE.CylinderGeometry(0.052, 0.052, 0.034, 12),
    headbandGeo: new THREE.CylinderGeometry(0.164, 0.164, 0.038, 20, 1, true),
    capCrownGeo: new THREE.SphereGeometry(0.165, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
    capVisorGeo: new THREE.CylinderGeometry(0.14, 0.168, 0.018, 16, 1, false, -Math.PI * 0.36, Math.PI * 0.72),
    upperArmGeo: new THREE.CapsuleGeometry(0.056, 0.2, 4, 8),
    forearmGeo: new THREE.CapsuleGeometry(0.046, 0.19, 4, 8),
    palmGeo: new THREE.BoxGeometry(0.082, 0.024, 0.074),
    fingerGeo: new THREE.CapsuleGeometry(0.0075, 0.024, 3, 5),
    thumbGeo: new THREE.CapsuleGeometry(0.009, 0.024, 3, 5),
    thighGeo: new THREE.CapsuleGeometry(0.066, 0.24, 4, 8),
    shinStandingGeo: new THREE.CapsuleGeometry(0.056, 0.21, 4, 8),
    shinSeatedGeo: new THREE.CapsuleGeometry(0.056, 0.37, 4, 8),
    shoeGeo: new THREE.BoxGeometry(0.14, 0.09, 0.23),
    shelfBookGeo: new THREE.BoxGeometry(1, 1, 1),
    windowFrameGeo: new THREE.BoxGeometry(1.58, 1.28, 0.14),
    windowGlassGeo: new THREE.BoxGeometry(1.34, 1.04, 0.025),
    windowMuntinVGeo: new THREE.BoxGeometry(0.055, 1.08, 0.035),
    windowMuntinHGeo: new THREE.BoxGeometry(1.38, 0.055, 0.035),
    lampCordGeo: new THREE.CylinderGeometry(0.015, 0.015, 0.28, 8),
    lampShadeGeo: new THREE.CylinderGeometry(0.16, 0.32, 0.2, 14, 1, true),
    lampBulbGeo: new THREE.SphereGeometry(0.065, 10, 8),
  };

  const mats = {
    deskTopMat: new THREE.MeshStandardMaterial({ map: deskWoodTexture, color: '#D2A66E', roughness: 0.56 }),
    deskTopOccupiedMat: new THREE.MeshStandardMaterial({ map: deskWoodTexture, color: '#B7894C', roughness: 0.56 }),
    woodDarkMat: new THREE.MeshStandardMaterial({ color: '#5E3D22', roughness: 0.72 }),
    woodMidMat: new THREE.MeshStandardMaterial({ map: deskWoodTexture, color: '#9D6D44', roughness: 0.7 }),
    chairWoodMat: new THREE.MeshStandardMaterial({ map: deskWoodTexture, color: '#93623D', roughness: 0.68 }),
    cushionMat: new THREE.MeshStandardMaterial({ map: cushionTexture, color: '#FFFFFF', roughness: 0.86 }),
    skinMat: new THREE.MeshStandardMaterial({ color: '#DDA982', roughness: 0.85 }),
    trouserMat: new THREE.MeshStandardMaterial({ color: '#344456', roughness: 0.82 }),
    shoeMat: new THREE.MeshStandardMaterial({ color: '#252A32', roughness: 0.8 }),
    hairMat: new THREE.MeshStandardMaterial({ color: '#30251F', roughness: 0.9 }),
    eyeWhiteMat: new THREE.MeshStandardMaterial({ color: '#FFF8EB', roughness: 0.35 }),
    eyePupilMat: new THREE.MeshStandardMaterial({ color: '#292522' }),
    noseMat: new THREE.MeshStandardMaterial({ color: '#C98F70' }),
    mouthMat: new THREE.MeshStandardMaterial({ color: '#874D43' }),
    excitedMouthMat: new THREE.MeshStandardMaterial({ color: '#6E2623' }),
    cheekBlushMat: new THREE.MeshStandardMaterial({ color: '#F08080', transparent: true, opacity: 0.45, roughness: 0.9 }),
    glassesFrameMat: new THREE.MeshStandardMaterial({ color: '#1E293B', metalness: 0.55, roughness: 0.32 }),
    glassesLensMat: new THREE.MeshStandardMaterial({ color: '#BAE6FD', transparent: true, opacity: 0.22, roughness: 0.15 }),
    headphoneMat: new THREE.MeshStandardMaterial({ color: '#1E293B', metalness: 0.35, roughness: 0.4 }),
    headphonePadMat: new THREE.MeshStandardMaterial({ color: '#059669', roughness: 0.75 }),
    headbandMat: new THREE.MeshStandardMaterial({ color: '#059669', roughness: 0.8 }),
    capMat: new THREE.MeshStandardMaterial({ color: '#2563EB', roughness: 0.75 }),
    bookCoverMat: new THREE.MeshStandardMaterial({ color: '#28465F', roughness: 0.82 }),
    paperMat: new THREE.MeshStandardMaterial({ color: '#F7EFE0', roughness: 0.96 }),
    penMat: new THREE.MeshStandardMaterial({ color: '#D2A34C' }),
    laptopBodyMat: new THREE.MeshStandardMaterial({ color: '#7C8D9B', metalness: 0.45, roughness: 0.38 }),
    laptopKeyboardMat: new THREE.MeshStandardMaterial({ map: keyboardTexture, roughness: 0.65 }),
    laptopLidMat: new THREE.MeshStandardMaterial({ color: '#243544', metalness: 0.42, roughness: 0.36 }),
    laptopScreenMat: new THREE.MeshStandardMaterial({ color: '#133B5C', emissive: '#145C8A', emissiveIntensity: 0.62, roughness: 0.28 }),
    laptopLedMat: new THREE.MeshStandardMaterial({ color: '#6BD6A7', emissive: '#1C8D62', emissiveIntensity: 0.85 }),
    windowFrameMat: new THREE.MeshStandardMaterial({ color: '#553522', roughness: 0.78 }),
    windowGlassMat: new THREE.MeshStandardMaterial({ color: '#9BD3E8', emissive: '#5D9DB8', emissiveIntensity: 0.28, roughness: 0.2 }),
    windowMuntinMat: new THREE.MeshStandardMaterial({ color: '#EFE2CE', roughness: 0.76 }),
    lampCordMat: new THREE.MeshStandardMaterial({ color: '#6B4B32' }),
    lampShadeMat: new THREE.MeshStandardMaterial({ color: '#DFBE86', side: THREE.DoubleSide, roughness: 0.6 }),
    lampBulbMat: new THREE.MeshStandardMaterial({ color: '#FFF9E8', emissive: '#FFE8B0', emissiveIntensity: 1.0 }),
    floorWoodMat: new THREE.MeshStandardMaterial({ map: floorTexture, roughness: 0.74 }),
    rugMat: new THREE.MeshStandardMaterial({ map: rugTexture, color: '#FFFDF8', roughness: 0.94 }),
    wallMat: new THREE.MeshStandardMaterial({ map: wallTexture, roughness: 0.88 }),
    wainscotMat: new THREE.MeshStandardMaterial({ map: deskWoodTexture, color: '#B07B4E', roughness: 0.74 }),
    bookMaterials: BOOK_COLORS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.75 })),
  };

  return {
    ...geos,
    ...mats,
    keyboardTexture,
    floorTexture,
    wallTexture,
    deskWoodTexture,
    rugTexture,
    cushionTexture,
    dispose: () => {
      Object.values(geos).forEach((g) => g.dispose());
      Object.values(mats).forEach((m) => {
        if (Array.isArray(m)) m.forEach((item) => item.dispose());
        else m.dispose();
      });
      keyboardTexture.dispose();
      floorTexture.dispose();
      wallTexture.dispose();
      deskWoodTexture.dispose();
      rugTexture.dispose();
      cushionTexture.dispose();
    },
  };
}

/**
 * Crisp 2x-resolution sprite label with subtle pill badge background and proper
 * depth testing (`depthTest = true`) so labels occlude naturally behind walls,
 * desks, and wall-mounted objects instead of rendering through them.
 */
export function SpriteLabel({
  text,
  position,
  width = 1.15,
  height = 0.28,
  color = '#172033',
  fontSize = 34,
  badgeFill = 'rgba(255, 252, 245, 0.93)',
  badgeBorder = 'rgba(120, 96, 68, 0.34)',
}: {
  text: string;
  position: [number, number, number];
  width?: number;
  height?: number;
  color?: string;
  fontSize?: number;
  badgeFill?: string;
  badgeBorder?: string;
}) {
  const canvas = useMemo(() => {
    const el = document.createElement('canvas');
    el.width = 512;
    el.height = 160;
    return el;
  }, []);

  const texture = useMemo(() => {
    const result = new THREE.CanvasTexture(canvas);
    result.colorSpace = THREE.SRGBColorSpace;
    result.minFilter = THREE.LinearFilter;
    result.magFilter = THREE.LinearFilter;
    return result;
  }, [canvas]);

  useMemo(() => {
    const context = canvas.getContext('2d');
    if (context) {
      context.clearRect(0, 0, canvas.width, canvas.height);

      const lines = text.split('\n').slice(0, 3);
      context.font = `700 ${fontSize}px system-ui, -apple-system, Segoe UI, Arial, sans-serif`;
      const maxTextW = Math.min(
        480,
        Math.max(140, ...lines.map((line) => context.measureText(line.slice(0, 44)).width + 44))
      );
      const lineHeight = Math.min(44, 128 / Math.max(1, lines.length));
      const boxH = Math.min(148, lines.length * lineHeight + 28);
      const boxX = (canvas.width - maxTextW) / 2;
      const boxY = (canvas.height - boxH) / 2;

      context.fillStyle = badgeFill;
      context.strokeStyle = badgeBorder;
      context.lineWidth = 3;
      context.beginPath();
      context.roundRect(boxX, boxY, maxTextW, boxH, 18);
      context.fill();
      context.stroke();

      context.textAlign = 'center';
      context.textBaseline = 'middle';
      const firstY = canvas.height / 2 - ((lines.length - 1) * lineHeight) / 2;
      lines.forEach((line, index) => {
        const y = firstY + index * lineHeight;
        context.fillStyle = color;
        context.fillText(line.slice(0, 44), canvas.width / 2, y, maxTextW - 28);
      });
    }
    texture.needsUpdate = true;
  }, [canvas, texture, text, color, fontSize, badgeFill, badgeBorder]);

  useEffect(() => {
    texture.needsUpdate = true;
    return () => texture.dispose();
  }, [texture]);

  return (
    <sprite position={position} scale={[width, height, 1]}>
      <spriteMaterial map={texture} transparent alphaTest={0.05} depthTest depthWrite={false} toneMapped={false} />
    </sprite>
  );
}

class LibrarySceneErrorBoundary extends Component<
  {
    children: ReactNode;
    onError: (error: Error) => void;
    fallback?: ReactNode;
  },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error, _info: ErrorInfo) {
    this.props.onError(error);
  }

  render() {
    if (this.state.hasError) return this.props.fallback ?? null;
    return this.props.children;
  }
}

/**
 * Synchronizes WebGL drawing buffer size and perspective camera aspect ratio
 * immediately whenever the container resizes or native/CSS fullscreen toggles.
 */
function CameraResizeSync({
  stageRef,
  isFullscreen,
  isActive,
  fov,
}: {
  stageRef: MutableRefObject<HTMLDivElement | null>;
  isFullscreen: boolean;
  isActive: boolean;
  fov: number;
}) {
  const { camera, gl } = useThree();

  const syncViewport = useCallback(() => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    // Skip resizing when the tab container is hidden (display: none -> 0x0).
    if (rect.width < 2 || rect.height < 2) return;
    const width = Math.round(rect.width);
    const height = Math.round(rect.height);
    gl.setSize(width, height, false);
    if (camera instanceof THREE.PerspectiveCamera) {
      const nextAspect = width / height;
      let changed = false;
      if (Math.abs(camera.aspect - nextAspect) > 0.0001) {
        camera.aspect = nextAspect;
        changed = true;
      }
      if (Math.abs(camera.fov - fov) > 0.01) {
        camera.fov = fov;
        changed = true;
      }
      if (changed) camera.updateProjectionMatrix();
    }
  }, [camera, gl, stageRef, fov]);

  useEffect(() => {
    if (!isActive) return;
    syncViewport();
    const rafId = window.requestAnimationFrame(() => syncViewport());
    const el = stageRef.current;
    if (!el) return () => window.cancelAnimationFrame(rafId);
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => syncViewport()) : null;
    observer?.observe(el);

    let settleTimer: number | null = null;
    const syncWithSettle = () => {
      syncViewport();
      if (settleTimer !== null) window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(syncViewport, 120);
    };

    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', syncWithSettle);
    window.visualViewport?.addEventListener('resize', syncViewport);
    return () => {
      window.cancelAnimationFrame(rafId);
      observer?.disconnect();
      if (settleTimer !== null) window.clearTimeout(settleTimer);
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncWithSettle);
      window.visualViewport?.removeEventListener('resize', syncViewport);
    };
  }, [syncViewport, stageRef, isFullscreen, isActive]);

  return null;
}

/**
 * Complete reusable 3D wooden library chair with 4 floor-aligned legs,
 * support stretchers, wood seat, cushion, and dual-stile backrest.
 */
function LibraryChair({ assets }: { assets: SharedLibraryAssets }) {
  return (
    <group position={[0, 0, CHAIR_Z_OFFSET]}>
      {/* Four wooden legs resting squarely on the floor y = 0 up to y = 0.45 */}
      {[
        [-0.21, 0.225, -0.20],
        [0.21, 0.225, -0.20],
        [-0.21, 0.225, 0.20],
        [0.21, 0.225, 0.20],
      ].map((pos, i) => (
        <mesh
          key={`leg-${i}`}
          geometry={assets.chairLegGeo}
          material={assets.chairWoodMat}
          position={pos as [number, number, number]}
          castShadow
          receiveShadow
        />
      ))}

      {/* Support stretchers connecting all 4 legs */}
      <mesh geometry={assets.chairRailXGeo} material={assets.chairWoodMat} position={[0, 0.16, -0.20]} />
      <mesh geometry={assets.chairRailXGeo} material={assets.chairWoodMat} position={[0, 0.36, 0.20]} />
      <mesh geometry={assets.chairRailZGeo} material={assets.chairWoodMat} position={[-0.21, 0.16, 0]} />
      <mesh geometry={assets.chairRailZGeo} material={assets.chairWoodMat} position={[0.21, 0.16, 0]} />

      {/* Seat frame + upholstered cushion */}
      <mesh geometry={assets.chairSeatGeo} material={assets.chairWoodMat} position={[0, 0.46, 0]} castShadow receiveShadow />
      <mesh geometry={assets.chairCushionGeo} material={assets.cushionMat} position={[0, 0.504, 0.01]} receiveShadow />

      {/* Backrest vertical stiles & upper back support */}
      <mesh geometry={assets.chairStileGeo} material={assets.chairWoodMat} position={[-0.21, 0.74, -0.21]} castShadow />
      <mesh geometry={assets.chairStileGeo} material={assets.chairWoodMat} position={[0.21, 0.74, -0.21]} castShadow />
      <mesh geometry={assets.chairBackGeo} material={assets.woodMidMat} position={[0, 0.84, -0.21]} castShadow />
    </group>
  );
}

function Bookshelf({
  position,
  rotation = 0,
  width = 2.05,
  assets,
}: {
  position: [number, number, number];
  rotation?: number;
  width?: number;
  assets: SharedLibraryAssets;
}) {
  const rows = [-0.79, -0.12, 0.55];
  const shelfWidth = width - 0.16;
  const bookCount = Math.max(6, Math.floor(shelfWidth / 0.24));

  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh position={[0, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[width, 2.5, 0.42]} />
        <meshStandardMaterial color="#644027" roughness={0.82} />
      </mesh>
      <mesh position={[0, 0, 0.225]}>
        <boxGeometry args={[width - 0.12, 2.36, 0.035]} />
        <meshStandardMaterial color="#7A4B2C" />
      </mesh>
      {[-1.12, -0.44, 0.23, 0.91].map((y, i) => (
        <mesh key={i} position={[0, y, 0.27]} castShadow>
          <boxGeometry args={[width, 0.065, 0.55]} />
          <meshStandardMaterial color="#94633E" roughness={0.8} />
        </mesh>
      ))}
      {rows.map((shelfY, rowIndex) => (
        <group key={rowIndex}>
          {Array.from({ length: bookCount }).map((_, bookIndex) => {
            const bookWidth = 0.105 + ((bookIndex + rowIndex) % 3) * 0.018;
            const bookHeight = 0.29 + ((bookIndex * 3 + rowIndex) % 5) * 0.038;
            const x = -shelfWidth / 2 + 0.12 + (bookIndex * (shelfWidth - 0.18)) / bookCount;
            const mat = assets.bookMaterials[(rowIndex * 7 + bookIndex) % assets.bookMaterials.length];
            return (
              <mesh
                key={bookIndex}
                geometry={assets.shelfBookGeo}
                material={mat}
                position={[x, shelfY + bookHeight / 2 + 0.04, 0.31]}
                scale={[bookWidth, bookHeight, 0.24]}
              />
            );
          })}
        </group>
      ))}
    </group>
  );
}

export const SEATED_STUDY_POSE = {
  offsetZ: 0.08,
  leanX: 0.18,
  hipY: 0.56,
  shoulderY: 1.13,
  shoulderZ: 0.02,
  shoulderXOffset: 0.205,
  book: { shoulderX: -0.71, armZ: 0.21, forearmX: -0.57, forearmY: 0.02, handX: 1.1 },
  lecture: { shoulderX: -0.715, armZ: 0.25, forearmX: -0.55, forearmY: 0.02, handX: 1.12 },
} as const;

export function StudentCharacter({
  activity,
  food,
  foodAt,
  color,
  appearance,
  seated = false,
  walking = false,
  isStudying = false,
  movementRef,
  remoteMovingRef,
  studyMode = 'book',
  assets,
}: {
  color: string;
  appearance?: CharacterAppearance;
  seated?: boolean;
  walking?: boolean;
  isStudying?: boolean;
  movementRef?: MutableRefObject<MovementInput>;
  activity?: string;
  food?: string;
  foodAt?: number;
  remoteMovingRef?: MutableRefObject<boolean>;
  studyMode?: StudyMode;
  assets: SharedLibraryAssets;
}) {
  const charAppearance = appearance ?? DEFAULT_CHARACTER_APPEARANCE;
  const {
    expression,
    skinTone,
    hairStyle,
    hairColor,
    eyeStyle,
    glasses,
    headwear,
    facialHair,
    trouserColor,
  } = charAppearance;

  const bodyRef = useRef<THREE.Mesh>(null);
  const torsoRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const leftForearmRef = useRef<THREE.Group>(null);
  const rightForearmRef = useRef<THREE.Group>(null);
  const leftHandRef = useRef<THREE.Group>(null);
  const rightHandRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const leftKneeRef = useRef<THREE.Group>(null);
  const rightKneeRef = useRef<THREE.Group>(null);
  const leftEyeRef = useRef<THREE.Group>(null);
  const rightEyeRef = useRef<THREE.Group>(null);
  const mouthMeshRef = useRef<THREE.Mesh>(null);
  const heldFoodRef = useRef<THREE.Group>(null);
  const heldUtensilRef = useRef<THREE.Group>(null);
  const lastRelaxPoseRef = useRef<{
    torso: EulerTriple;
    head: EulerTriple;
    leftShoulderWorldY: number;
    rightShoulderWorldY: number;
    leftArm: EulerTriple;
    leftForearm: EulerTriple;
    leftHand: EulerTriple;
    rightArm: EulerTriple;
    rightForearm: EulerTriple;
    rightHand: EulerTriple;
  } | null>(null);
  const relaxTransitionRef = useRef<{
    progress: number;
    from: typeof lastRelaxPoseRef.current;
    to: typeof lastRelaxPoseRef.current;
  }>({ progress: 1, from: null, to: null });
  const relaxContextRef = useRef<RelaxTransitionContext | null>(null);

  const shirtMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color, roughness: 0.76 }),
    [color]
  );
  useEffect(() => () => shirtMaterial.dispose(), [shirtMaterial]);

  const skinMaterial = useMemo(
    () =>
      skinTone === DEFAULT_CHARACTER_APPEARANCE.skinTone
        ? assets.skinMat
        : new THREE.MeshStandardMaterial({ color: skinTone, roughness: 0.85 }),
    [skinTone, assets.skinMat]
  );
  useEffect(() => {
    if (skinMaterial !== assets.skinMat) return () => skinMaterial.dispose();
    return undefined;
  }, [skinMaterial, assets.skinMat]);

  const stubbleMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: hairColor,
        roughness: 0.92,
        transparent: true,
        opacity: 0.32,
      }),
    [hairColor]
  );
  useEffect(() => () => stubbleMaterial.dispose(), [stubbleMaterial]);

  const hairMaterial = useMemo(
    () =>
      hairColor === DEFAULT_CHARACTER_APPEARANCE.hairColor
        ? assets.hairMat
        : new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.88 }),
    [hairColor, assets.hairMat]
  );
  useEffect(() => {
    if (hairMaterial !== assets.hairMat) return () => hairMaterial.dispose();
    return undefined;
  }, [hairMaterial, assets.hairMat]);

  const trouserMaterial = useMemo(
    () =>
      trouserColor === DEFAULT_CHARACTER_APPEARANCE.trouserColor
        ? assets.trouserMat
        : new THREE.MeshStandardMaterial({ color: trouserColor, roughness: 0.82 }),
    [trouserColor, assets.trouserMat]
  );
  useEffect(() => {
    if (trouserMaterial !== assets.trouserMat) return () => trouserMaterial.dispose();
    return undefined;
  }, [trouserMaterial, assets.trouserMat]);

  const isSeatedWatchPose = seated && activity === 'watch';
  const bodyY = seated ? 0.92 : 1.01;
  const neckY = seated ? 1.25 : 1.35;
  const headY = seated ? 1.44 : 1.54;
  const shoulderY = seated
    ? activity === 'rest'
      ? 1.06
      : isSeatedWatchPose
      ? 0.99
      : SEATED_STUDY_POSE.shoulderY
    : 1.26;
  const shoulderZ = SEATED_STUDY_POSE.shoulderZ;
  const hipY = seated ? SEATED_STUDY_POSE.hipY : 0.72;
  const seatedOffsetY = seated ? hipY : 0;
  const seatedOffsetZ = seated ? SEATED_STUDY_POSE.offsetZ : 0;
  const seatedLeanX = seated
    ? activity === 'read'
      ? 0.05
      : activity === 'rest'
      ? -0.04
      : SEATED_STUDY_POSE.leanX
    : 0;
  const localBodyY = bodyY - seatedOffsetY;
  const localNeckY = neckY - seatedOffsetY;
  const localHeadY = headY - seatedOffsetY;
  const localShoulderY = shoulderY - seatedOffsetY;
  function capturePose() {
    const torso = torsoRef.current;
    const head = headRef.current;
    const leftArm = leftArmRef.current, rightArm = rightArmRef.current;
    const leftForearm = leftForearmRef.current, rightForearm = rightForearmRef.current;
    const leftHand = leftHandRef.current, rightHand = rightHandRef.current;
    if (!torso || !head || !leftArm || !rightArm || !leftForearm || !rightForearm || !leftHand || !rightHand) return null;
    const rotation = (g: THREE.Group): EulerTriple => [g.rotation.x, g.rotation.y, g.rotation.z];
    const height = (arm: THREE.Group) =>
      shoulderHeight(seatedOffsetY, torso.rotation.x, arm.position.y, arm.position.z);
    return {
      torso: rotation(torso), head: rotation(head),
      leftShoulderWorldY: height(leftArm), rightShoulderWorldY: height(rightArm),
      leftArm: rotation(leftArm), rightArm: rotation(rightArm),
      leftForearm: rotation(leftForearm), rightForearm: rotation(rightForearm),
      leftHand: rotation(leftHand), rightHand: rotation(rightHand),
    };
  }

  useFrame(({ clock }, delta) => {
    const nextRelaxContext: RelaxTransitionContext = { activity, seated };
    const previousRelaxContext = relaxContextRef.current;
    const relaxTransition = relaxTransitionRef.current;
    if (
      !previousRelaxContext ||
      previousRelaxContext.activity !== nextRelaxContext.activity ||
      previousRelaxContext.seated !== nextRelaxContext.seated
    ) {
      if (
        previousRelaxContext &&
        shouldBlendRelaxTransition(previousRelaxContext, nextRelaxContext) &&
        lastRelaxPoseRef.current
      ) {
        relaxTransition.progress = 0;
        // Each captured pose owns its arrays and survives subsequent JSX and frame updates.
        relaxTransition.from = lastRelaxPoseRef.current;
      } else {
        relaxTransition.progress = 1;
        relaxTransition.from = null;
      }
      relaxTransition.to = null;
      relaxContextRef.current = nextRelaxContext;
    }
    if (relaxTransition.from && relaxTransition.progress < 1) {
      relaxTransition.progress = stepRelaxTransition(relaxTransition.progress, delta);
      if (relaxTransition.progress >= 1) relaxTransition.from = null;
    }

    const t = clock.elapsedTime;
    // Sample the head animation at the blend endpoint so live motion resumes in phase.
    const headTime = relaxTransition.from
      ? t + (1 - relaxTransition.progress) * RELAX_TRANSITION_DURATION_SECONDS
      : t;
    const moveIntensity = walking
      ? movementRef
        ? movementRef.current.intensity
        : remoteMovingRef?.current
        ? 1
        : 0
      : 0;
    const isMoving = moveIntensity > 0.04;
    const isSprinting = Boolean(movementRef?.current.sprint && isMoving);
    const step = t * (isSprinting ? 10.8 : 8.5);
    const walkAmount = Math.min(1.22, moveIntensity * (isSprinting ? 1.15 : 1));
    const armSwing = Math.sin(step) * 0.48 * walkAmount;
    const walkingElbow = isMoving ? -0.25 : -0.06;
    const activeStudy = seated && isStudying ? 1 : 0.35;

    if (bodyRef.current) {
      bodyRef.current.position.y =
        localBodyY + Math.sin(t * 2.1) * (seated ? 0.002 : isMoving ? 0.024 : 0.01);
    }

    if (headRef.current) {
      headRef.current.rotation.y = 0;
      headRef.current.rotation.z = Math.sin(headTime * 0.7) * (seated ? 0.015 : 0.022);
      headRef.current.rotation.x = seated
        ? !activity || activity === 'study'
          ? (studyMode === 'lecture' ? 0.06 : 0.2) + Math.sin(t * 0.45) * 0.025
          : 0.04 + Math.sin(t * 0.5) * 0.02
        : Math.sin(headTime * 0.6) * 0.02;
    }

    const isDeskStudyPose = seated && (!activity || activity === 'study');
    if (isDeskStudyPose) {
      const isLecture = studyMode === 'lecture';
      const pose = isLecture ? SEATED_STUDY_POSE.lecture : SEATED_STUDY_POSE.book;
      const baseShoulderX = pose.shoulderX;
      const baseArmZ = pose.armZ;
      const baseForearmX = pose.forearmX;
      const baseHandX = pose.handX;

      if (leftArmRef.current) {
        leftArmRef.current.rotation.set(baseShoulderX, 0, baseArmZ);
      }
      if (rightArmRef.current) {
        rightArmRef.current.rotation.set(baseShoulderX, 0, -baseArmZ);
      }
      if (leftForearmRef.current) {
        leftForearmRef.current.rotation.set(
          baseForearmX +
            (isLecture
              ? Math.sin(t * 7.2) * 0.016 * activeStudy
              : Math.sin(t * 1.1) * 0.008 * activeStudy),
          0.02,
          0
        );
      }
      if (rightForearmRef.current) {
        const pageScan =
          !isLecture && isStudying ? Math.sin(t * 0.85) * 0.022 : 0;
        rightForearmRef.current.rotation.set(
          baseForearmX +
            (isLecture
              ? Math.sin(t * 7.2 + 1.4) * 0.016 * activeStudy
              : Math.sin(t * 1.1 + 1.0) * 0.008 * activeStudy),
          -0.02 + pageScan,
          0
        );
      }
      if (leftHandRef.current) {
        leftHandRef.current.rotation.set(
          baseHandX + (isLecture ? Math.max(0, Math.sin(t * 7.2)) * 0.08 * activeStudy : 0),
          0,
          isLecture ? Math.sin(t * 7.2) * 0.025 * activeStudy : 0
        );
      }
      if (rightHandRef.current) {
        rightHandRef.current.rotation.set(
          baseHandX +
            (isLecture
              ? Math.max(0, Math.sin(t * 7.2 + 1.4)) * 0.08 * activeStudy
              : Math.max(0, Math.sin(t * 0.9)) * 0.02 * activeStudy),
          0,
          isLecture
            ? Math.sin(t * 7.2 + 1.2) * 0.025 * activeStudy
            : Math.sin(t * 0.9) * 0.02 * activeStudy
        );
      }
    } else if (seated) {
      if (activity === 'sit') {
        // Seated at a dining/patio table: extend forearms forward cleanly onto tabletop surface (y ~ 0.92m)
        if (leftArmRef.current) leftArmRef.current.rotation.set(-0.68, 0.08, 0.16);
        if (rightArmRef.current) rightArmRef.current.rotation.set(-0.68, -0.08, -0.16);
        if (leftForearmRef.current) leftForearmRef.current.rotation.set(-1.16, -0.04, 0);
        if (rightForearmRef.current) rightForearmRef.current.rotation.set(-1.16, 0.04, 0);
        if (leftHandRef.current) leftHandRef.current.rotation.set(1.62, 0, 0);
        if (rightHandRef.current) rightHandRef.current.rotation.set(1.62, 0, 0);
      } else if (activity === 'rest') {
        // Shared bench/sofa Relax pose: both palms rest flat on their matching thighs with shoulders kept upright.
        if (leftArmRef.current) leftArmRef.current.rotation.set(...SEATED_RELAX_POSE.leftArmRot);
        if (rightArmRef.current) rightArmRef.current.rotation.set(...SEATED_RELAX_POSE.rightArmRot);
        if (leftForearmRef.current) leftForearmRef.current.rotation.set(...SEATED_RELAX_POSE.leftForearmRot);
        if (rightForearmRef.current) {
          rightForearmRef.current.rotation.set(...SEATED_RELAX_POSE.rightForearmRot);
        }
        if (leftHandRef.current) leftHandRef.current.rotation.set(...SEATED_RELAX_POSE.leftHandRot);
        if (rightHandRef.current) rightHandRef.current.rotation.set(...SEATED_RELAX_POSE.rightHandRot);
      } else {
        // Existing generic seated fallback (watch / non-active arm of phone/play) preserved unchanged.
        if (leftArmRef.current) leftArmRef.current.rotation.set(0.06, 0, -0.25);
        if (rightArmRef.current) rightArmRef.current.rotation.set(0.06, 0, 0.25);
        if (leftForearmRef.current) leftForearmRef.current.rotation.set(-0.16, 0, 0.21);
        if (rightForearmRef.current) rightForearmRef.current.rotation.set(-0.16, 0, -0.21);
        if (leftHandRef.current) leftHandRef.current.rotation.set(0.36, 0, 0);
        if (rightHandRef.current) rightHandRef.current.rotation.set(0.36, 0, 0);
      }
    } else {
      // The standing pose is fixed. Layer the live gait over it after a Relax blend.
      const swing = relaxTransition.from ? 0 : armSwing;
      const elbow = relaxTransition.from ? -0.06 : walkingElbow;
      leftArmRef.current?.rotation.set(0.03 + swing, 0, 0.05);
      rightArmRef.current?.rotation.set(0.03 - swing, 0, -0.05);
      leftForearmRef.current?.rotation.set(elbow, 0, 0);
      rightForearmRef.current?.rotation.set(elbow, 0, 0);
      if (leftHandRef.current) {
        leftHandRef.current.rotation.set(0, 0, 0);
      }
      if (rightHandRef.current) {
        rightHandRef.current.rotation.set(0, 0, 0);
      }
    }

    const smoothstep = (v: number) => {
      const c = THREE.MathUtils.clamp(v, 0, 1);
      return c * c * (3 - 2 * c);
    };

    if (leftEyeRef.current && rightEyeRef.current) {
      const targetEyeY =
        activity === 'sleep'
          ? Math.max(0.08, baseEyeScaleY * 0.1)
          : baseEyeScaleY * moodEyeScaleY;
      leftEyeRef.current.scale.set(baseEyeScaleX, targetEyeY, 1);
      rightEyeRef.current.scale.set(baseEyeScaleX, targetEyeY, 1);
    }

    const baseMouthScaleY =
      expression === 'excited'
        ? 2.3
        : expression === 'tough'
        ? 1.2
        : expression === 'tired'
        ? 1.0
        : 1.05;
    const baseMouthScaleX =
      expression === 'excited'
        ? 1.28
        : expression === 'tough'
        ? 1.18
        : expression === 'tired'
        ? 0.74
        : 1.02;

    if (mouthMeshRef.current) {
      mouthMeshRef.current.scale.set(baseMouthScaleX, baseMouthScaleY, 1.05);
    }

    if (torsoRef.current) {
      torsoRef.current.rotation.set(seatedLeanX, 0, 0);
      torsoRef.current.scale.set(1, 1, 1);
    }

    if (activity === 'sleep') {
      const breath = 0.5 - 0.5 * Math.cos(t * 1.35);
      if (torsoRef.current) {
        torsoRef.current.rotation.set(...SLEEP_JOINT_ANGLES.torsoRot);
        torsoRef.current.scale.set(1 + breath * 0.024, 1, 1 + breath * 0.045);
      }
      if (leftArmRef.current) {
        leftArmRef.current.rotation.set(
          SLEEP_JOINT_ANGLES.leftArmRot[0] - breath * 0.022,
          SLEEP_JOINT_ANGLES.leftArmRot[1],
          SLEEP_JOINT_ANGLES.leftArmRot[2] + breath * 0.014
        );
      }
      if (rightArmRef.current) {
        rightArmRef.current.rotation.set(...SLEEP_JOINT_ANGLES.rightArmRot);
      }
      if (leftForearmRef.current) {
        leftForearmRef.current.rotation.set(...SLEEP_JOINT_ANGLES.leftForearmRot);
      }
      if (rightForearmRef.current) {
        rightForearmRef.current.rotation.set(...SLEEP_JOINT_ANGLES.rightForearmRot);
      }
      if (leftHandRef.current) leftHandRef.current.rotation.set(...SLEEP_JOINT_ANGLES.leftHandRot);
      if (rightHandRef.current) rightHandRef.current.rotation.set(...SLEEP_JOINT_ANGLES.rightHandRot);
      if (mouthMeshRef.current) {
        mouthMeshRef.current.scale.set(0.86, 0.78, 1.02);
      }
      if (headRef.current) {
        headRef.current.rotation.set(
          SLEEP_JOINT_ANGLES.headRot[0] + breath * 0.014,
          SLEEP_JOINT_ANGLES.headRot[1],
          SLEEP_JOINT_ANGLES.headRot[2]
        );
      }
      if (bodyRef.current) {
        bodyRef.current.position.y = localBodyY;
      }
    } else if (activity === 'eat') {
      const cfg = resolveFoodConfig(food);
      const elapsedMs = foodAt ? Math.max(0, Date.now() - foodAt) : t * 1000;
      const state = evaluateEatingState(food, elapsedMs);
      const p = state.cycleProgress;

      if (state.finished) {
        if (leftArmRef.current) leftArmRef.current.rotation.set(-0.36, 0, 0.14);
        if (leftForearmRef.current) leftForearmRef.current.rotation.set(-0.42, 0, 0);
        if (rightArmRef.current) rightArmRef.current.rotation.set(-0.36, 0, -0.14);
        if (rightForearmRef.current) rightForearmRef.current.rotation.set(-0.42, 0, 0);
        if (rightHandRef.current) rightHandRef.current.rotation.set(0.2, 0, 0);
        if (heldFoodRef.current) heldFoodRef.current.visible = false;
        if (heldUtensilRef.current) heldUtensilRef.current.visible = false;
        if (headRef.current) {
          headRef.current.rotation.x = 0.06 + Math.sin(t * 1.5) * 0.03;
          headRef.current.rotation.z = 0;
        }
      } else if (cfg.eatingStyle === 'sip') {
        const drink = evaluateDrinkingPose(p);
        if (torsoRef.current) {
          torsoRef.current.rotation.x = seatedLeanX + drink.forwardLean * 0.2;
        }
        if (leftArmRef.current) {
          leftArmRef.current.rotation.set(-0.42 - drink.forwardLean * 0.08, 0, 0.14);
        }
        if (leftForearmRef.current) {
          leftForearmRef.current.rotation.set(-0.36, 0, 0);
        }
        if (rightArmRef.current) {
          rightArmRef.current.rotation.set(drink.shoulderX, drink.shoulderY, drink.shoulderZ);
        }
        if (rightForearmRef.current) {
          rightForearmRef.current.rotation.set(drink.elbowX, 0, drink.elbowZ);
        }
        if (rightHandRef.current) {
          rightHandRef.current.rotation.set(drink.wristX, 0, 0.06 * drink.bringToMouth);
        }
        if (heldUtensilRef.current) heldUtensilRef.current.visible = false;
        if (heldFoodRef.current) {
          heldFoodRef.current.visible = state.hasFoodInHand;
          heldFoodRef.current.scale.setScalar(1);
        }
        if (mouthMeshRef.current) {
          mouthMeshRef.current.scale.set(
            baseMouthScaleX * (1 + drink.sipTilt * 0.08),
            Math.max(0.65, baseMouthScaleY + drink.sipTilt * 0.45 - drink.swallow * 0.2),
            1.12
          );
        }
        if (headRef.current) {
          headRef.current.rotation.x = drink.headX;
          headRef.current.rotation.z = Math.sin(t * 1.1) * 0.018;
        }
      } else {
        // Compute forward torso lean toward plate vs seated upright, plus arm travel & chew kinematics.
        let forwardLean = 0;
        let bringToMouth = 0;
        let jawOpen = 0;
        let chew = 0;
        let swallow = 0;

        if (state.phase === 'reach') {
          const u = smoothstep(p / 0.16);
          forwardLean = u;
          bringToMouth = 0;
        } else if (state.phase === 'pickup') {
          const u = smoothstep((p - 0.16) / 0.08);
          forwardLean = 1 - u * 0.45;
          bringToMouth = u * 0.15;
        } else if (state.phase === 'bring') {
          const u = smoothstep((p - 0.24) / 0.2);
          forwardLean = 0.55 * (1 - u);
          bringToMouth = 0.15 + u * 0.85;
          jawOpen = u > 0.65 ? smoothstep((u - 0.65) / 0.35) : 0;
        } else if (state.phase === 'bite') {
          const u = smoothstep((p - 0.44) / 0.12);
          forwardLean = 0;
          bringToMouth = 1 - u * 0.12;
          jawOpen = 1 - u * 0.65;
        } else if (state.phase === 'lower') {
          const u = smoothstep((p - 0.56) / 0.12);
          forwardLean = u * 0.35;
          bringToMouth = 0.88 * (1 - u);
          chew = u * 0.5;
        } else if (state.phase === 'chew') {
          const u = (p - 0.68) / 0.2;
          forwardLean = 0.15;
          bringToMouth = 0;
          chew = Math.abs(Math.sin(u * Math.PI * 4));
        } else {
          // swallow phase (0.88..1.00)
          const u = (p - 0.88) / 0.12;
          forwardLean = u * 0.35;
          bringToMouth = 0;
          swallow = Math.sin(u * Math.PI);
        }

        if (torsoRef.current) {
          torsoRef.current.rotation.x = seatedLeanX + forwardLean * 0.26;
        }
        if (leftArmRef.current) {
          leftArmRef.current.rotation.set(-0.42 - forwardLean * 0.1, 0, 0.14);
        }
        if (leftForearmRef.current) {
          leftForearmRef.current.rotation.set(-0.36, 0, 0);
        }

        // Reach stretches forward & down to the dish; lift bends elbow & sweeps hand inward right to the mouth.
        if (rightArmRef.current) {
          const shoulderX = THREE.MathUtils.lerp(-0.56, -1.3, bringToMouth) - forwardLean * 0.22 * (1 - bringToMouth);
          const shoulderY = THREE.MathUtils.lerp(-0.18, -0.32, bringToMouth);
          const shoulderZ = THREE.MathUtils.lerp(-0.12, -0.4, bringToMouth);
          rightArmRef.current.rotation.set(shoulderX, shoulderY, shoulderZ);
        }
        if (rightForearmRef.current) {
          const elbowX = THREE.MathUtils.lerp(-0.28, -1.72, bringToMouth) + forwardLean * 0.06 * (1 - bringToMouth);
          const elbowZ = THREE.MathUtils.lerp(-0.04, -0.2, bringToMouth);
          rightForearmRef.current.rotation.set(elbowX, 0, elbowZ);
        }
        if (rightHandRef.current) {
          const targetWristX = cfg.eatingStyle === 'utensil' ? 0.68 : 0.78;
          const wristX = THREE.MathUtils.lerp(0.18, targetWristX, bringToMouth);
          rightHandRef.current.rotation.set(wristX, 0, bringToMouth * 0.1);
        }
        if (heldUtensilRef.current) {
          heldUtensilRef.current.visible =
            cfg.eatingStyle === 'utensil' &&
            (state.phase === 'pickup' ||
              state.phase === 'bring' ||
              state.phase === 'bite' ||
              state.phase === 'lower');
        }
        if (heldFoodRef.current) {
          const showFood = state.hasFoodInHand && state.handPortionScale > 0.01;
          heldFoodRef.current.visible = showFood;
          heldFoodRef.current.scale.setScalar(showFood ? state.handPortionScale : 0.001);
        }
        if (mouthMeshRef.current) {
          const openAmt = jawOpen * 1.65 + chew * 1.25 - swallow * 0.2;
          mouthMeshRef.current.scale.set(
            baseMouthScaleX * (1 + jawOpen * 0.22 + chew * 0.18),
            Math.max(0.65, baseMouthScaleY + openAmt),
            1.15
          );
        }
        if (headRef.current) {
          headRef.current.rotation.x =
            0.08 +
            forwardLean * 0.24 -
            bringToMouth * 0.04 +
            jawOpen * 0.06 +
            chew * 0.055 +
            swallow * 0.09;
          headRef.current.rotation.z = Math.sin(t * 1.4) * 0.025;
        }
      }
    } else if (activity === 'phone' || activity === 'play') {
      if (rightArmRef.current) rightArmRef.current.rotation.set(-0.84, 0.24, -0.32);
      if (rightForearmRef.current) rightForearmRef.current.rotation.set(-1.42, 0, 0);
      if (rightHandRef.current) rightHandRef.current.rotation.set(1.05, 0, 0);
      if (headRef.current) headRef.current.rotation.x = 0.24;
    } else if (activity === 'read') {
      if (leftArmRef.current) leftArmRef.current.rotation.set(-0.46, 0.16, 0.14);
      if (rightArmRef.current) rightArmRef.current.rotation.set(-0.46, -0.16, -0.14);
      if (leftForearmRef.current) leftForearmRef.current.rotation.set(-0.78, -0.1, 0);
      if (rightForearmRef.current) rightForearmRef.current.rotation.set(-0.78, 0.1, 0);
      if (leftHandRef.current) leftHandRef.current.rotation.set(0.4, 0, -0.2);
      if (rightHandRef.current) rightHandRef.current.rotation.set(0.4, 0, 0.2);
      if (headRef.current) headRef.current.rotation.x = 0.2 + Math.sin(headTime * 0.7) * 0.025;
    }
    if (activity === 'rest' && headRef.current) headRef.current.rotation.x = -0.08 + 0.03 * Math.sin(headTime);

    if (leftArmRef.current) leftArmRef.current.position.y = localShoulderY;
    if (rightArmRef.current) rightArmRef.current.position.y = localShoulderY;

    if (relaxTransition.from) {
      // Snapshot all destination channels after the normal pose writers and before
      // applying any interpolation. Interruptions start from the last displayed pose.
      const to = relaxTransition.to ??= capturePose();
      const { from, progress } = relaxTransition;
      if (to) {
        const blendGroup = (group: THREE.Group | null, start: EulerTriple, end: EulerTriple) => {
          group?.rotation.set(...blendRelaxEuler(start, end, progress));
        };
        blendGroup(torsoRef.current, from.torso, to.torso);
        const tilt = torsoRef.current?.rotation.x ?? seatedLeanX;
        const setHeight = (arm: THREE.Group | null, start: number, end: number) => {
          if (arm) {
            const height = blendRelaxScalar(start, end, progress);
            arm.position.y = shoulderLocalY(height, seatedOffsetY, tilt, shoulderZ);
          }
        };
        setHeight(leftArmRef.current, from.leftShoulderWorldY, to.leftShoulderWorldY);
        setHeight(rightArmRef.current, from.rightShoulderWorldY, to.rightShoulderWorldY);
        blendGroup(headRef.current, from.head, to.head);
        blendGroup(leftArmRef.current, from.leftArm, to.leftArm);
        blendGroup(rightArmRef.current, from.rightArm, to.rightArm);
        blendGroup(leftForearmRef.current, from.leftForearm, to.leftForearm);
        blendGroup(rightForearmRef.current, from.rightForearm, to.rightForearm);
        blendGroup(leftHandRef.current, from.leftHand, to.leftHand);
        blendGroup(rightHandRef.current, from.rightHand, to.rightHand);
        if (!seated && !activity) {
          const weight = easeRelaxTransition(progress);
          const swing = armSwing * weight;
          if (leftArmRef.current) leftArmRef.current.rotation.x += swing;
          if (rightArmRef.current) rightArmRef.current.rotation.x -= swing;
          const elbowOffset = (walkingElbow - (-0.06)) * weight;
          if (leftForearmRef.current) leftForearmRef.current.rotation.x += elbowOffset;
          if (rightForearmRef.current) rightForearmRef.current.rotation.x += elbowOffset;
        }
      }
    }
    if (activity === 'read' || activity === 'rest' || (!activity && !seated)) {
      lastRelaxPoseRef.current = capturePose();
    }

    if (activity === 'sleep') {
      if (leftLegRef.current) leftLegRef.current.rotation.set(...SLEEP_JOINT_ANGLES.leftLegRot);
      if (rightLegRef.current) rightLegRef.current.rotation.set(...SLEEP_JOINT_ANGLES.rightLegRot);
      if (leftKneeRef.current) leftKneeRef.current.rotation.set(...SLEEP_JOINT_ANGLES.leftKneeRot);
      if (rightKneeRef.current) rightKneeRef.current.rotation.set(...SLEEP_JOINT_ANGLES.rightKneeRot);
    } else {
      if (leftLegRef.current) {
        leftLegRef.current.rotation.set(seated ? -Math.PI / 2 : Math.sin(step) * 0.52 * walkAmount, 0, 0);
      }
      if (rightLegRef.current) {
        rightLegRef.current.rotation.set(seated ? -Math.PI / 2 : -Math.sin(step) * 0.52 * walkAmount, 0, 0);
      }
      if (leftKneeRef.current) {
        leftKneeRef.current.rotation.set(seated ? Math.PI / 2 : 0, 0, 0);
      }
      if (rightKneeRef.current) {
        rightKneeRef.current.rotation.set(seated ? Math.PI / 2 : 0, 0, 0);
      }
    }
  });

  const renderArm = (side: 'left' | 'right') => {
    const isLeft = side === 'left';
    const armRef = isLeft ? leftArmRef : rightArmRef;
    const forearmRef = isLeft ? leftForearmRef : rightForearmRef;
    const handRef = isLeft ? leftHandRef : rightHandRef;
    return (
      <group ref={armRef} position={[isLeft ? -0.205 : 0.205, localShoulderY, shoulderZ]}>
        <mesh geometry={assets.upperArmGeo} material={shirtMaterial} position={[0, -0.125, 0]} castShadow />
        <group ref={forearmRef} position={[0, -0.24, 0]}>
          <mesh geometry={assets.forearmGeo} material={shirtMaterial} position={[0, -0.115, 0]} castShadow />
          <group ref={handRef} position={[0, -0.23, 0.01]}>
            {!isLeft && (activity === 'phone' || activity === 'play') && (
              <mesh position={[0,0,.08]}><boxGeometry args={[.13,.21,.025]}/><meshStandardMaterial color="#293950" emissive="#193e53"/></mesh>
            )}
            {!isLeft && activity === 'read' && (
              <group position={[-0.085, 0.045, 0.075]} rotation={[-0.36, 0, 0]}>
                {/* Cloth hardcover binding */}
                <mesh castShadow>
                  <boxGeometry args={[0.31, 0.018, 0.21]} />
                  <meshStandardMaterial color="#0f766e" roughness={0.62} />
                </mesh>
                {/* Left arched page block */}
                <mesh position={[-0.075, 0.016, 0]} rotation={[0, 0, 0.14]} castShadow>
                  <boxGeometry args={[0.14, 0.018, 0.19]} />
                  <meshStandardMaterial color="#fffbeb" roughness={0.86} />
                </mesh>
                {/* Right arched page block */}
                <mesh position={[0.075, 0.016, 0]} rotation={[0, 0, -0.14]} castShadow>
                  <boxGeometry args={[0.14, 0.018, 0.19]} />
                  <meshStandardMaterial color="#fef9c3" roughness={0.86} />
                </mesh>
                {/* Printed text ink lines */}
                {[-0.05, 0, 0.05].map((lz) => (
                  <group key={lz}>
                    <mesh position={[-0.075, 0.027, lz]} rotation={[0, 0, 0.14]}>
                      <boxGeometry args={[0.095, 0.003, 0.012]} />
                      <meshStandardMaterial color="#475569" roughness={0.9} />
                    </mesh>
                    <mesh position={[0.075, 0.027, lz]} rotation={[0, 0, -0.14]}>
                      <boxGeometry args={[0.095, 0.003, 0.012]} />
                      <meshStandardMaterial color="#475569" roughness={0.9} />
                    </mesh>
                  </group>
                ))}
              </group>
            )}
            {!isLeft && activity === 'eat' && (() => {
              const eatStyle = resolveFoodConfig(food).eatingStyle;
              if (eatStyle === 'utensil') {
                return (
                  <group ref={heldUtensilRef} position={[0, 0.012, 0.082]}>
                    <mesh position={[0, 0.01, -0.02]} rotation={[1.3, 0, 0]}>
                      <cylinderGeometry args={[0.005, 0.005, 0.13, 6]} />
                      <meshStandardMaterial color="#cbd5e1" metalness={0.5} roughness={0.3} />
                    </mesh>
                    <group ref={heldFoodRef} position={[0, 0.026, 0.036]}>
                      <FoodMesh food={food} scale={0.62} partMode="bite" />
                    </group>
                  </group>
                );
              }
              if (eatStyle === 'sip') {
                return (
                  <group ref={heldFoodRef} position={[0, 0.065, 0.03]} rotation={[Math.PI / 2, 0, 0]}>
                    <FoodMesh food={food} scale={1.15} foodAt={foodAt} animateLiquid />
                  </group>
                );
              }
              return (
                <group ref={heldFoodRef} position={[0, 0.012, 0.082]}>
                  <FoodMesh food={food} scale={1.08} partMode="bite" />
                </group>
              );
            })()}
            <mesh geometry={assets.palmGeo} material={skinMaterial} position={[0, 0, 0.03]} castShadow />
            {[-0.027, -0.009, 0.009, 0.027].map((x, index) => (
              <mesh
                key={index}
                geometry={assets.fingerGeo}
                material={skinMaterial}
                position={[x, -0.002, 0.072]}
                rotation={[Math.PI / 2, 0, (index - 1.5) * 0.03]}
              />
            ))}
            <mesh
              geometry={assets.thumbGeo}
              material={skinMaterial}
              position={[isLeft ? 0.048 : -0.048, 0, 0.025]}
              rotation={[0, 0, isLeft ? 1.15 : -1.15]}
            />
          </group>
        </group>
      </group>
    );
  };

  const renderLeg = (side: 'left' | 'right') => (
    <group
      ref={side === 'left' ? leftLegRef : rightLegRef}
      position={[side === 'left' ? -0.105 : 0.105, hipY, seatedOffsetZ]}
    >
      <mesh geometry={assets.thighGeo} material={trouserMaterial} position={[0, -0.17, 0]} castShadow />
      <group
        ref={side === 'left' ? leftKneeRef : rightKneeRef}
        position={[0, -0.35, 0]}
        rotation={seated ? [Math.PI / 2, 0, 0] : [0, 0, 0]}
      >
        <mesh
          geometry={seated ? assets.shinSeatedGeo : assets.shinStandingGeo}
          material={trouserMaterial}
          position={[0, seated ? -0.25 : -0.16, 0]}
          castShadow
        />
        <mesh
          geometry={assets.shoeGeo}
          material={assets.shoeMat}
          position={[0, seated ? -0.515 : -0.325, 0.09]}
          castShadow
        />
      </group>
    </group>
  );

  // Mood-driven facial geometry configuration (default 'happy' has bright open eyes & warm upturned smile)
  const baseEyeScaleX = eyeStyle === 'almond' ? 1.12 : eyeStyle === 'wide' ? 1.15 : 1;
  const baseEyeScaleY = eyeStyle === 'almond' ? 0.85 : eyeStyle === 'wide' ? 1.15 : 1;
  const moodEyeScaleY =
    expression === 'tired'
      ? 0.44
      : expression === 'tough'
      ? 0.72
      : expression === 'calm'
      ? 0.68
      : expression === 'focused'
      ? 0.86
      : expression === 'excited'
      ? 1.18
      : 1.02;

  const browY =
    expression === 'tough'
      ? 0.044
      : expression === 'focused'
      ? 0.048
      : expression === 'excited'
      ? 0.068
      : expression === 'tired'
      ? 0.052
      : 0.058;
  // Positive leftZ lifts outer brow (cheerful/tired drop is negative/positive); negative leftZ slopes downward inward (tough/focused)
  const leftBrowRotZ =
    expression === 'tough'
      ? -0.38
      : expression === 'focused'
      ? -0.15
      : expression === 'tired'
      ? 0.28
      : expression === 'excited'
      ? 0.16
      : expression === 'happy'
      ? 0.09
      : 0.04;

  const cornerRiseY =
    expression === 'happy' || expression === 'excited'
      ? 0.0065
      : expression === 'calm'
      ? 0.004
      : expression === 'tough' || expression === 'tired'
      ? -0.0045
      : 0;
  const cornerTiltZ =
    expression === 'happy' || expression === 'excited'
      ? 0.45
      : expression === 'calm'
      ? 0.3
      : expression === 'tough' || expression === 'tired'
      ? -0.35
      : 0;

  return (
    <group>
      <group ref={torsoRef} position={[0, seatedOffsetY, seatedOffsetZ]} rotation={[seatedLeanX, 0, 0]}>
        <mesh ref={bodyRef} geometry={assets.torsoGeo} material={shirtMaterial} position={[0, localBodyY, 0]} castShadow />
        <mesh geometry={assets.neckGeo} material={skinMaterial} position={[0, localNeckY, 0]} castShadow />

        <group ref={headRef} position={[0, localHeadY, 0]}>
          <mesh geometry={assets.headGeo} material={skinMaterial} castShadow />

          {/* Hairstyle */}
          <mesh
            geometry={assets.hairCapGeo}
            material={hairMaterial}
            position={[0, 0.092, -0.026]}
            scale={
              hairStyle === 'curly'
                ? [1.12, 0.68, 1.12]
                : hairStyle === 'spiky'
                ? [1.04, 0.62, 1.05]
                : [1.035, 0.58, 1.04]
            }
            castShadow
          />
          {hairStyle === 'parted' ? (
            <mesh
              geometry={assets.hairFringeGeo}
              material={hairMaterial}
              position={[-0.032, 0.068, 0.105]}
              rotation={[0, 0, 0.22]}
              scale={[0.92, 0.34, 0.42]}
            />
          ) : (
            <mesh
              geometry={assets.hairFringeGeo}
              material={hairMaterial}
              position={[0, 0.068, 0.102]}
              scale={hairStyle === 'bun' ? [0.65, 0.28, 0.36] : [0.76, 0.32, 0.38]}
            />
          )}
          {hairStyle === 'spiky' && (
            <group>
              {[
                [-0.055, 0.195, 0.02, 0.2, 0.25],
                [0, 0.21, 0.03, 0.25, 0],
                [0.055, 0.195, 0.02, 0.2, -0.25],
                [-0.035, 0.185, -0.04, -0.22, 0.18],
                [0.035, 0.185, -0.04, -0.22, -0.18],
              ].map(([x, y, z, rx, rz], idx) => (
                <mesh
                  key={`spike-${idx}`}
                  geometry={assets.spikeConeGeo}
                  material={hairMaterial}
                  position={[x, y, z]}
                  rotation={[rx, 0, rz]}
                />
              ))}
            </group>
          )}
          {hairStyle === 'ponytail' && (
            <mesh
              geometry={assets.ponytailGeo}
              material={hairMaterial}
              position={[0, 0.015, -0.175]}
              rotation={[0.38, 0, 0]}
              castShadow
            />
          )}
          {hairStyle === 'bun' && (
            <mesh geometry={assets.bunGeo} material={hairMaterial} position={[0, 0.18, -0.045]} castShadow />
          )}
          {hairStyle === 'bob' && (
            <mesh geometry={assets.bobBackGeo} material={hairMaterial} position={[0, -0.01, -0.02]} castShadow />
          )}
          {hairStyle === 'curly' && (
            <group>
              {[
                [-0.08, 0.145, 0.04],
                [0.08, 0.145, 0.04],
                [-0.04, 0.175, -0.02],
                [0.04, 0.175, -0.02],
                [0, 0.165, 0.06],
              ].map((p, idx) => (
                <mesh
                  key={`curl-${idx}`}
                  geometry={assets.bunGeo}
                  material={hairMaterial}
                  position={p as [number, number, number]}
                  scale={0.78}
                />
              ))}
            </group>
          )}

          {/* Ears */}
          <mesh geometry={assets.earGeo} material={skinMaterial} position={[-0.155, -0.01, 0]} />
          <mesh geometry={assets.earGeo} material={skinMaterial} position={[0.155, -0.01, 0]} />

          {/* Eyes */}
          {[-0.052, 0.052].map((x, idx) => (
            <group
              key={x}
              ref={idx === 0 ? leftEyeRef : rightEyeRef}
              position={[x, 0.012, 0.146]}
              scale={[baseEyeScaleX, baseEyeScaleY * moodEyeScaleY, 1]}
            >
              <mesh geometry={assets.eyeWhiteGeo} material={assets.eyeWhiteMat} />
              <mesh geometry={assets.eyePupilGeo} material={assets.eyePupilMat} position={[0, 0, 0.014]} />
            </group>
          ))}

          {/* Expressive Eyebrows */}
          <mesh
            geometry={assets.browGeo}
            material={hairMaterial}
            position={[-0.052, browY, 0.151]}
            rotation={[0, 0, leftBrowRotZ]}
            scale={expression === 'tough' ? [1.14, 1.38, 1.1] : [0.95, 0.88, 1]}
          />
          <mesh
            geometry={assets.browGeo}
            material={hairMaterial}
            position={[0.052, browY, 0.151]}
            rotation={[0, 0, -leftBrowRotZ]}
            scale={expression === 'tough' ? [1.14, 1.38, 1.1] : [0.95, 0.88, 1]}
          />
          {expression === 'tough' && (
            <mesh
              geometry={assets.mouthGeo}
              material={assets.noseMat}
              position={[0, 0.036, 0.156]}
              scale={[0.38, 0.6, 0.6]}
            />
          )}

          {/* Subtle warm cheek glow for happy & excited */}
          {(expression === 'happy' || expression === 'excited') && (
            <>
              <mesh
                geometry={assets.cheekBlushGeo}
                material={assets.cheekBlushMat}
                position={[-0.095, -0.025, 0.122]}
              />
              <mesh
                geometry={assets.cheekBlushGeo}
                material={assets.cheekBlushMat}
                position={[0.095, -0.025, 0.122]}
              />
            </>
          )}

          {/* Nose */}
          <mesh geometry={assets.noseGeo} material={assets.noseMat} position={[0, -0.022, 0.158]} />

          {/* Expressive Mouth */}
          <group position={[0, -0.064, 0.146]}>
            <mesh
              ref={mouthMeshRef}
              geometry={assets.mouthGeo}
              material={expression === 'excited' ? assets.excitedMouthMat : assets.mouthMat}
              scale={
                expression === 'excited'
                  ? [1.28, 2.3, 1.1]
                  : expression === 'tough'
                  ? [1.18, 1.2, 1.1]
                  : expression === 'tired'
                  ? [0.74, 1.0, 1]
                  : [1.02, 1.05, 1]
              }
            />
            {cornerTiltZ !== 0 && (
              <>
                <mesh
                  geometry={assets.smileCornerGeo}
                  material={expression === 'excited' ? assets.excitedMouthMat : assets.mouthMat}
                  position={[-0.024, cornerRiseY, -0.003]}
                  rotation={[0, 0, -cornerTiltZ]}
                />
                <mesh
                  geometry={assets.smileCornerGeo}
                  material={expression === 'excited' ? assets.excitedMouthMat : assets.mouthMat}
                  position={[0.024, cornerRiseY, -0.003]}
                  rotation={[0, 0, cornerTiltZ]}
                />
              </>
            )}
          </group>

          {/* Facial Hair */}
          {facialHair === 'goatee' && (
            <mesh
              geometry={assets.chinBeardGeo}
              material={hairMaterial}
              position={[0, -0.105, 0.125]}
            />
          )}
          {(facialHair === 'beard' || facialHair === 'stubble') && (
            <mesh
              geometry={assets.beardJawGeo}
              material={facialHair === 'stubble' ? stubbleMaterial : hairMaterial}
              position={[0, -0.02, 0.012]}
              scale={facialHair === 'stubble' ? [0.995, 0.995, 0.995] : [1.03, 1.03, 1.04]}
            />
          )}

          {/* Glasses */}
          {glasses !== 'none' && (
            <group position={[0, 0.014, 0.158]}>
              <mesh geometry={assets.glassesBridgeGeo} material={assets.glassesFrameMat} position={[0, 0.002, 0]} />
              <mesh geometry={assets.glassesTempleGeo} material={assets.glassesFrameMat} position={[-0.095, 0.002, -0.072]} />
              <mesh geometry={assets.glassesTempleGeo} material={assets.glassesFrameMat} position={[0.095, 0.002, -0.072]} />
              {[-0.052, 0.052].map((x) =>
                glasses === 'round' ? (
                  <group key={`gl-${x}`} position={[x, 0, 0]}>
                    <mesh geometry={assets.glassesRingGeo} material={assets.glassesFrameMat} />
                    <mesh geometry={assets.glassesRingGeo} material={assets.glassesLensMat} scale={[0.92, 0.92, 0.3]} />
                  </group>
                ) : (
                  <group key={`gl-${x}`} position={[x, 0, 0]}>
                    <mesh geometry={assets.glassesHBarGeo} material={assets.glassesFrameMat} position={[0, 0.022, 0]} />
                    <mesh geometry={assets.glassesHBarGeo} material={assets.glassesFrameMat} position={[0, -0.022, 0]} />
                    <mesh geometry={assets.glassesVBarGeo} material={assets.glassesFrameMat} position={[-0.032, 0, 0]} />
                    <mesh geometry={assets.glassesVBarGeo} material={assets.glassesFrameMat} position={[0.032, 0, 0]} />
                  </group>
                )
              )}
            </group>
          )}

          {/* Headwear & Study Headphones */}
          {headwear === 'headphones' && (
            <group>
              <mesh geometry={assets.headphonesBandGeo} material={assets.headphoneMat} position={[0, 0.025, 0]} />
              <mesh
                geometry={assets.headphonesCupGeo}
                material={assets.headphonePadMat}
                position={[-0.172, 0.005, 0]}
                rotation={[0, 0, Math.PI / 2]}
              />
              <mesh
                geometry={assets.headphonesCupGeo}
                material={assets.headphonePadMat}
                position={[0.172, 0.005, 0]}
                rotation={[0, 0, Math.PI / 2]}
              />
            </group>
          )}
          {headwear === 'headband' && (
            <mesh geometry={assets.headbandGeo} material={assets.headbandMat} position={[0, 0.072, 0]} />
          )}
          {headwear === 'cap' && (
            <group position={[0, 0.035, 0]}>
              <mesh geometry={assets.capCrownGeo} material={assets.capMat} castShadow />
              <mesh geometry={assets.capVisorGeo} material={assets.capMat} position={[0, -0.005, 0.065]} />
            </group>
          )}
        </group>

        {renderArm('left')}
        {renderArm('right')}
      </group>

      {renderLeg('left')}
      {renderLeg('right')}
    </group>
  );
}

function DeskBook({ assets }: { assets: SharedLibraryAssets }) {
  return (
    <group position={[0, 0.79, -0.06]} rotation={[0, -0.05, 0]}>
      <mesh geometry={assets.bookCoverGeo} material={assets.bookCoverMat} castShadow />
      <mesh geometry={assets.bookPageGeo} material={assets.paperMat} position={[-0.112, 0.02, 0.005]} />
      <mesh geometry={assets.bookPageGeo} material={assets.paperMat} position={[0.112, 0.02, 0.005]} />
      <mesh geometry={assets.bookSpineGeo} material={assets.cushionMat} position={[0, 0.022, 0]} />
      <mesh
        geometry={assets.penGeo}
        material={assets.penMat}
        position={[0.29, 0.024, 0.08]}
        rotation={[Math.PI / 2, 0, -0.14]}
      />
    </group>
  );
}

function DeskComputer({ assets }: { assets: SharedLibraryAssets }) {
  return (
    <group position={[0, 0.78, -0.05]} rotation={[0, Math.PI, 0]} scale={0.76}>
      <mesh geometry={assets.laptopBaseGeo} material={assets.laptopBodyMat} position={[0, 0.022, 0.04]} castShadow />
      <mesh
        geometry={assets.laptopKeyboardGeo}
        material={assets.laptopKeyboardMat}
        position={[0, 0.043, 0.035]}
        rotation={[-Math.PI / 2, 0, 0]}
      />
      <mesh geometry={assets.laptopTrackpadGeo} material={assets.paperMat} position={[0, 0.043, 0.155]} />
      <group position={[0, 0.048, -0.125]} rotation={[-0.18, 0, 0]}>
        <mesh geometry={assets.laptopLidGeo} material={assets.laptopLidMat} position={[0, 0.17, 0]} castShadow />
        <mesh geometry={assets.laptopScreenGeo} material={assets.laptopScreenMat} position={[0, 0.17, 0.016]} />
        <mesh geometry={assets.laptopLedGeo} material={assets.laptopLedMat} position={[0, 0.006, 0.018]} />
      </group>
    </group>
  );
}

interface DeskProps {
  deskIndex: number;
  posX: number;
  posZ: number;
  occupied: boolean;
  occupantName?: string;
  occupantColor?: string;
  occupantAppearance?: CharacterAppearance;
  studyMode: StudyMode;
  subject: string;
  topic: string;
  durationText?: string;
  isSelf: boolean;
  isDemo: boolean;
  isStudying: boolean;
  isPaused: boolean;
  shareLiveStatus: boolean;
  shareStudyTimer: boolean;
  showFreeLabel: boolean;
  onSelectDesk: (idx: number) => void;
  onInspectDesk: (idx: number) => void;
  assets: SharedLibraryAssets;
}

/**
 * Memoized individual desk. Never reads a shared global desk mode:
 * unoccupied desks always render 'book', and occupied desks render only their occupant's studyMode.
 */
const Desk = memo(function Desk({
  deskIndex,
  posX,
  posZ,
  occupied,
  occupantName = '',
  occupantColor = '#4A90D9',
  occupantAppearance,
  studyMode,
  subject,
  topic,
  durationText,
  isSelf,
  isDemo,
  isStudying,
  isPaused,
  shareLiveStatus,
  shareStudyTimer,
  showFreeLabel,
  onSelectDesk,
  onInspectDesk,
  assets,
}: DeskProps) {
  const activeMode: StudyMode = occupied ? studyMode : 'book';
  const label = subject || topic ? formatSessionLabel(subject, topic) : '';
  // The current user can always see their own study details. Other students'
  // status, timer, and subject remain controlled by their individual sharing settings.
  const canShowLiveStatus = isSelf || shareLiveStatus;
  const canShowStudyTimer = isSelf || shareStudyTimer;
  const statusText = canShowLiveStatus
    ? isPaused
      ? 'Paused'
      : isStudying
        ? 'Studying'
        : 'At desk'
    : '';
  const timerText = canShowStudyTimer && durationText ? `Timer ${durationText}` : '';
  const activityLine = [statusText, timerText].filter(Boolean).join(' • ');
  const studyLine = label || (activeMode === 'lecture' ? 'Lecture mode' : 'Book mode');
  const nameLine = isSelf ? `${occupantName || 'Student'} (You)` : occupantName || 'Student';

  return (
    <group
      position={[posX, 0, posZ]}
      onClick={(e) => {
        e.stopPropagation();
        if (occupied && !isSelf && !isDemo) {
          onInspectDesk(deskIndex);
        } else if (!occupied) {
          onSelectDesk(deskIndex);
        }
      }}
    >
      <mesh
        geometry={assets.deskTopGeo}
        material={occupied ? assets.deskTopOccupiedMat : assets.deskTopMat}
        position={[0, 0.75, 0]}
        castShadow
        receiveShadow
      />
      {[
        [-0.51, 0.375, -0.27],
        [0.51, 0.375, -0.27],
        [-0.51, 0.375, 0.27],
        [0.51, 0.375, 0.27],
      ].map((pos, i) => (
        <mesh
          key={i}
          geometry={assets.deskLegGeo}
          material={assets.woodDarkMat}
          position={pos as [number, number, number]}
          castShadow
        />
      ))}

      <LibraryChair assets={assets} />

      {activeMode === 'lecture' ? <DeskComputer assets={assets} /> : <DeskBook assets={assets} />}

      {!occupied && showFreeLabel && (
        <SpriteLabel
          position={[0, 1.12, 0]}
          text={`Desk ${deskIndex + 1} • Free`}
          width={0.72}
          height={0.17}
          color="#065F46"
          fontSize={34}
        />
      )}

      {occupied && (
        <group position={[0, 0, CHAIR_Z_OFFSET]}>
          <StudentCharacter
            color={occupantColor}
            appearance={occupantAppearance}
            seated
            isStudying={isStudying}
            studyMode={activeMode}
            assets={assets}
          />
          <SpriteLabel
            position={[0, 2.02, 0]}
            text={[nameLine, studyLine, activityLine].filter(Boolean).join('\n')}
            width={1.28}
            height={0.38}
            color="#172033"
            fontSize={27}
          />
        </group>
      )}
    </group>
  );
});

function Floor({ roomBounds, assets }: { roomBounds: RoomBounds; assets: SharedLibraryAssets }) {
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, roomBounds.centerZ]} material={assets.floorWoodMat} receiveShadow>
        <planeGeometry args={[roomBounds.halfWidth * 2, roomBounds.depth]} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, roomBounds.centerZ]} material={assets.rugMat} receiveShadow>
        <planeGeometry args={[9.4, Math.max(7.2, roomBounds.depth - 1.4)]} />
      </mesh>
      {[-4.75, 4.75].map((x) => (
        <mesh key={x} position={[x, 0.012, roomBounds.centerZ]} material={assets.wainscotMat} receiveShadow>
          <boxGeometry args={[0.08, 0.02, roomBounds.depth - 0.5]} />
        </mesh>
      ))}
    </group>
  );
}

function Walls({ roomBounds, assets }: { roomBounds: RoomBounds; assets: SharedLibraryAssets }) {
  const fullWidth = roomBounds.halfWidth * 2;
  const sideSectionWidth = roomBounds.halfWidth - ENTRANCE_DOOR_HALF_WIDTH;
  const sideSectionCenterX = ENTRANCE_DOOR_HALF_WIDTH + sideSectionWidth / 2;

  return (
    <group>
      {/* Back wall split cleanly around the 2.1m-wide central doorway opening (y = 0..2.75) */}
      <mesh position={[-sideSectionCenterX, 2.5, roomBounds.minZ]} material={assets.wallMat} receiveShadow>
        <boxGeometry args={[sideSectionWidth, 5, 0.2]} />
      </mesh>
      <mesh position={[sideSectionCenterX, 2.5, roomBounds.minZ]} material={assets.wallMat} receiveShadow>
        <boxGeometry args={[sideSectionWidth, 5, 0.2]} />
      </mesh>
      <mesh position={[0, 3.875, roomBounds.minZ]} material={assets.wallMat} receiveShadow>
        <boxGeometry args={[ENTRANCE_DOOR_HALF_WIDTH * 2, 2.25, 0.2]} />
      </mesh>

      {/* Wainscot trim along back wall */}
      <mesh position={[-sideSectionCenterX, 0.45, roomBounds.minZ + 0.11]} material={assets.wainscotMat}>
        <boxGeometry args={[sideSectionWidth, 0.9, 0.03]} />
      </mesh>
      <mesh position={[sideSectionCenterX, 0.45, roomBounds.minZ + 0.11]} material={assets.wainscotMat}>
        <boxGeometry args={[sideSectionWidth, 0.9, 0.03]} />
      </mesh>

      {/* Front wall & side walls */}
      <mesh position={[0, 2.5, roomBounds.maxZ]} material={assets.wallMat} receiveShadow>
        <boxGeometry args={[fullWidth, 5, 0.2]} />
      </mesh>
      <mesh position={[-roomBounds.halfWidth, 2.5, roomBounds.centerZ]} rotation={[0, Math.PI / 2, 0]} material={assets.wallMat} receiveShadow>
        <boxGeometry args={[roomBounds.depth, 5, 0.2]} />
      </mesh>
      <mesh position={[roomBounds.halfWidth, 2.5, roomBounds.centerZ]} rotation={[0, Math.PI / 2, 0]} material={assets.wallMat} receiveShadow>
        <boxGeometry args={[roomBounds.depth, 5, 0.2]} />
      </mesh>
      <mesh position={[0, 4.9, roomBounds.centerZ]}>
        <boxGeometry args={[fullWidth, 0.2, roomBounds.depth]} />
        <meshStandardMaterial color="#E7D8BE" roughness={0.92} />
      </mesh>
    </group>
  );
}

/**
 * Library entrance foyer, doorway frame, threshold, sign, porch light, and
 * auto-opening double oak-and-glass doors.
 */
function LibraryEntrance({
  playerPositionRef,
  isLocalSeatedRef,
  isDoorOpen,
  remoteStandingAvatarsRef,
  remoteVisualPositionsRef,
  roomBounds,
  assets,
}: {
  playerPositionRef: MutableRefObject<THREE.Vector3>;
  isLocalSeatedRef: MutableRefObject<boolean>;
  isDoorOpen: boolean;
  remoteStandingAvatarsRef: MutableRefObject<RemoteAvatarState[]>;
  remoteVisualPositionsRef: MutableRefObject<Map<string, { x: number; z: number }>>;
  roomBounds: RoomBounds;
  assets: SharedLibraryAssets;
}) {
  const leftDoorRef = useRef<THREE.Group>(null);
  const rightDoorRef = useRef<THREE.Group>(null);
  const openAmountRef = useRef(isDoorOpen ? 1 : 0);
  const isDoorOpenRef = useRef(isDoorOpen);
  isDoorOpenRef.current = isDoorOpen;

  useFrame((_, delta) => {
    const px = playerPositionRef.current.x;
    const pz = playerPositionRef.current.z;
    const crossingPorch = (x: number, z: number) =>
      Math.abs(x) <= ENTRANCE_DOOR_HALF_WIDTH + 0.35 && z < roomBounds.minZ;

    let shouldOpen =
      isDoorOpenRef.current || (!isLocalSeatedRef.current && crossingPorch(px, pz));

    if (!shouldOpen) {
      const avatars = remoteStandingAvatarsRef.current;
      for (let i = 0; i < avatars.length; i++) {
        const av = avatars[i];
        if (av.doorOpen || crossingPorch(av.x, av.z)) {
          shouldOpen = true;
          break;
        }
      }
    }

    if (!shouldOpen) {
      for (const pos of remoteVisualPositionsRef.current.values()) {
        if (crossingPorch(pos.x, pos.z)) {
          shouldOpen = true;
          break;
        }
      }
    }

    const targetOpen = shouldOpen ? 1 : 0;
    const rate = targetOpen > openAmountRef.current ? 10 : 7;
    const alpha = 1 - Math.exp(-rate * Math.min(delta, 0.05));
    openAmountRef.current += (targetOpen - openAmountRef.current) * alpha;
    const angle = openAmountRef.current * (Math.PI * 0.44);
    if (leftDoorRef.current) leftDoorRef.current.rotation.y = angle;
    if (rightDoorRef.current) rightDoorRef.current.rotation.y = -angle;
  });

  const doorZ = roomBounds.minZ;
  const porchDepth = Math.abs(doorZ - ENTRANCE_PORCH_MIN_Z);
  const porchCenterZ = (doorZ + ENTRANCE_PORCH_MIN_Z) / 2;
  const exteriorSteps = [
    { z: -6.93, y: -0.22 },
    { z: -7.4, y: -0.44 },
    { z: -7.87, y: -0.66 },
  ];

  return (
    <group>
      {/* Exterior entrance platform / threshold porch */}
      <mesh position={[0, -0.01, porchCenterZ]} material={assets.floorWoodMat} receiveShadow>
        <boxGeometry args={[ENTRANCE_PORCH_HALF_WIDTH * 2, 0.06, porchDepth]} />
      </mesh>
      {/* 3-step limestone staircase descending outside onto Central Plaza */}
      {exteriorSteps.map((step, i) => (
        <mesh key={i} position={[0, step.y - 0.11, step.z]} receiveShadow castShadow>
          <boxGeometry args={[ENTRANCE_PORCH_HALF_WIDTH * 2 - 0.08, 0.22, 0.5]} />
          <meshStandardMaterial color={i % 2 === 0 ? '#dfd6c7' : '#d2c8b6'} roughness={0.86} />
        </mesh>
      ))}
      {/* Staircase flanking cheek curbs & railings */}
      {[-ENTRANCE_PORCH_HALF_WIDTH + 0.08, ENTRANCE_PORCH_HALF_WIDTH - 0.08].map((rx) => (
        <group key={rx}>
          <mesh position={[rx, 0.14, -7.35]} rotation={[0.42, 0, 0]} material={assets.woodDarkMat} castShadow>
            <boxGeometry args={[0.1, 0.08, 1.56]} />
          </mesh>
          <mesh position={[rx, -0.35, -8.02]} material={assets.woodDarkMat} castShadow>
            <boxGeometry args={[0.12, 0.72, 0.12]} />
          </mesh>
        </group>
      ))}
      {/* Sunlit exterior Central Plaza courtyard apron visible through the open double doors */}
      <group position={[0, -0.68, -11.4]}>
        {/* Courtyard lawn base */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
          <planeGeometry args={[26, 11]} />
          <meshStandardMaterial color="#8ec654" roughness={0.94} />
        </mesh>
        {/* Flagstone plaza walkway connecting straight down from the exterior stairs */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]} receiveShadow>
          <planeGeometry args={[4.4, 9.6]} />
          <meshStandardMaterial color="#dfd4c3" roughness={0.88} />
        </mesh>
        {/* Decorative hedges & lamps flanking the walkway outside */}
        {[-3.1, 3.1].map((lx) => (
          <group key={lx} position={[lx, 0, 1.4]}>
            <mesh position={[0, 0.28, 0]} castShadow>
              <boxGeometry args={[1.4, 0.56, 0.9]} />
              <meshStandardMaterial color="#4e8a3e" roughness={0.92} />
            </mesh>
            <mesh position={[0, 1.3, -1.6]} material={assets.woodDarkMat} castShadow>
              <cylinderGeometry args={[0.07, 0.1, 2.6, 8]} />
            </mesh>
            <mesh position={[0, 2.68, -1.6]} material={assets.lampBulbMat}>
              <sphereGeometry args={[0.2, 10, 8]} />
            </mesh>
          </group>
        ))}
        {/* Outdoor campus wooden bench along the sunlit courtyard */}
        <group position={[0, 0, -2.9]}>
          <mesh position={[0, 0.42, 0]} material={assets.woodMidMat} castShadow>
            <boxGeometry args={[2.1, 0.08, 0.52]} />
          </mesh>
          <mesh position={[0, 0.72, -0.22]} material={assets.woodMidMat} castShadow>
            <boxGeometry args={[2.1, 0.42, 0.07]} />
          </mesh>
          {[-0.82, 0.82].map((bx) => (
            <mesh key={bx} position={[bx, 0.21, 0]} material={assets.woodDarkMat}>
              <boxGeometry args={[0.12, 0.42, 0.44]} />
            </mesh>
          ))}
        </group>
        {/* Bright daytime sky backdrop outside the open entrance */}
        <mesh position={[0, 3.6, -5.2]}>
          <planeGeometry args={[26, 9]} />
          <meshBasicMaterial color="#cde7fb" />
        </mesh>
      </group>
      {/* Welcome mat across threshold */}
      <mesh position={[0, 0.025, doorZ + 0.35]} receiveShadow>
        <boxGeometry args={[1.65, 0.015, 0.65]} />
        <meshStandardMaterial color="#375A4E" roughness={0.95} />
      </mesh>
      {/* Brass threshold plate */}
      <mesh position={[0, 0.02, doorZ]}>
        <boxGeometry args={[2.06, 0.02, 0.24]} />
        <meshStandardMaterial color="#C89D4C" metalness={0.5} roughness={0.35} />
      </mesh>

      {/* Porch pillars & canopy */}
      {[-ENTRANCE_PORCH_HALF_WIDTH + 0.15, ENTRANCE_PORCH_HALF_WIDTH - 0.15].map((x) => (
        <mesh key={x} position={[x, 1.5, ENTRANCE_PORCH_MIN_Z + 0.2]} material={assets.woodDarkMat} castShadow>
          <boxGeometry args={[0.16, 3.0, 0.16]} />
        </mesh>
      ))}
      <mesh position={[0, 3.02, porchCenterZ]} material={assets.woodMidMat} castShadow>
        <boxGeometry args={[ENTRANCE_PORCH_HALF_WIDTH * 2 + 0.2, 0.14, porchDepth + 0.15]} />
      </mesh>
      {/* Porch warm lantern */}
      <mesh position={[0, 2.86, doorZ - 0.45]} material={assets.lampBulbMat}>
        <sphereGeometry args={[0.1, 10, 8]} />
      </mesh>

      {/* Oak Door Frame: left jamb, right jamb, and header */}
      <mesh position={[-ENTRANCE_DOOR_HALF_WIDTH, 1.38, doorZ]} material={assets.woodDarkMat} castShadow>
        <boxGeometry args={[0.12, 2.76, 0.26]} />
      </mesh>
      <mesh position={[ENTRANCE_DOOR_HALF_WIDTH, 1.38, doorZ]} material={assets.woodDarkMat} castShadow>
        <boxGeometry args={[0.12, 2.76, 0.26]} />
      </mesh>
      <mesh position={[0, 2.78, doorZ]} material={assets.woodDarkMat} castShadow>
        <boxGeometry args={[ENTRANCE_DOOR_HALF_WIDTH * 2 + 0.16, 0.14, 0.28]} />
      </mesh>

      {/* Left hinged door leaf */}
      <group ref={leftDoorRef} position={[-ENTRANCE_DOOR_HALF_WIDTH + 0.06, 0, doorZ]}>
        <mesh position={[0.48, 1.35, 0]} material={assets.woodMidMat} castShadow>
          <boxGeometry args={[0.96, 2.66, 0.075]} />
        </mesh>
        <mesh position={[0.48, 1.68, 0]} material={assets.windowGlassMat}>
          <boxGeometry args={[0.56, 1.05, 0.085]} />
        </mesh>
        <mesh position={[0.84, 1.18, 0.06]}>
          <boxGeometry args={[0.04, 0.22, 0.06]} />
          <meshStandardMaterial color="#D4A84E" metalness={0.65} roughness={0.28} />
        </mesh>
        <mesh position={[0.84, 1.18, -0.06]}>
          <boxGeometry args={[0.04, 0.22, 0.06]} />
          <meshStandardMaterial color="#D4A84E" metalness={0.65} roughness={0.28} />
        </mesh>
      </group>

      {/* Right hinged door leaf */}
      <group ref={rightDoorRef} position={[ENTRANCE_DOOR_HALF_WIDTH - 0.06, 0, doorZ]}>
        <mesh position={[-0.48, 1.35, 0]} material={assets.woodMidMat} castShadow>
          <boxGeometry args={[0.96, 2.66, 0.075]} />
        </mesh>
        <mesh position={[-0.48, 1.68, 0]} material={assets.windowGlassMat}>
          <boxGeometry args={[0.56, 1.05, 0.085]} />
        </mesh>
        <mesh position={[-0.84, 1.18, 0.06]}>
          <boxGeometry args={[0.04, 0.22, 0.06]} />
          <meshStandardMaterial color="#D4A84E" metalness={0.65} roughness={0.28} />
        </mesh>
        <mesh position={[-0.84, 1.18, -0.06]}>
          <boxGeometry args={[0.04, 0.22, 0.06]} />
          <meshStandardMaterial color="#D4A84E" metalness={0.65} roughness={0.28} />
        </mesh>
      </group>

      {/* Fixed 3D wall-mounted entrance plaques so rotating the camera never cuts the text */}
      <FacadeSignboard
        position={[0, 3.22, doorZ + 0.19]}
        text="STUDYHUB • QUIET READING ROOM"
        width={2.95}
        height={0.36}
        background="#FFFBF2"
        border="#C49A62"
        color="#5C3D24"
        fontSize={54}
      />
      <FacadeSignboard
        position={[0, 3.32, ENTRANCE_PORCH_MIN_Z + 0.2]}
        text="LIBRARY ENTRANCE"
        width={2.25}
        height={0.34}
        background="#ECFDF5"
        border="#059669"
        color="#065F46"
        doubleSided
        fontSize={60}
      />
    </group>
  );
}

function LibraryWindow({
  position,
  rotation = 0,
  assets,
}: {
  position: [number, number, number];
  rotation?: number;
  assets: SharedLibraryAssets;
}) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh geometry={assets.windowFrameGeo} material={assets.windowFrameMat} castShadow receiveShadow />
      <mesh geometry={assets.windowGlassGeo} material={assets.windowGlassMat} position={[0, 0, 0.078]} />
      <mesh geometry={assets.windowMuntinVGeo} material={assets.windowMuntinMat} position={[0, 0, 0.098]} />
      <mesh geometry={assets.windowMuntinHGeo} material={assets.windowMuntinMat} position={[0, 0, 0.098]} />
    </group>
  );
}

function PottedPlant({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.22, 0]} castShadow>
        <cylinderGeometry args={[0.22, 0.16, 0.42, 12]} />
        <meshStandardMaterial color="#A95F45" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.44, 0]}>
        <cylinderGeometry args={[0.18, 0.18, 0.035, 12]} />
        <meshStandardMaterial color="#4B3625" />
      </mesh>
      {[
        [0, 0.82, 0],
        [0.18, 0.72, 0.04],
        [-0.17, 0.74, 0.02],
        [0.08, 0.94, -0.08],
        [-0.1, 0.91, -0.06],
      ].map((p, i) => (
        <mesh key={i} position={p as [number, number, number]} rotation={[0.15 * (i - 2), 0, i % 2 ? 0.35 : -0.35]}>
          <sphereGeometry args={[0.17, 10, 8]} />
          <meshStandardMaterial color={i % 2 ? '#477B4D' : '#5B8A55'} roughness={0.9} />
        </mesh>
      ))}
    </group>
  );
}

function BookTrolley({ position, assets }: { position: [number, number, number]; assets: SharedLibraryAssets }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.7, 0]} castShadow>
        <boxGeometry args={[0.92, 0.055, 0.52]} />
        <meshStandardMaterial color="#765033" />
      </mesh>
      <mesh position={[0, 0.25, 0]} castShadow>
        <boxGeometry args={[0.92, 0.055, 0.52]} />
        <meshStandardMaterial color="#765033" />
      </mesh>
      {[-0.4, 0.4].map((x) =>
        [-0.2, 0.2].map((z) => (
          <group key={`${x}-${z}`}>
            <mesh position={[x, 0.47, z]}>
              <boxGeometry args={[0.045, 0.92, 0.045]} />
              <meshStandardMaterial color="#49372A" />
            </mesh>
            <mesh position={[x, 0.08, z]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.07, 0.07, 0.055, 10]} />
              <meshStandardMaterial color="#343B42" />
            </mesh>
          </group>
        ))
      )}
      {[0, 1, 2, 3].map((i) => (
        <mesh
          key={i}
          geometry={assets.shelfBookGeo}
          material={assets.bookMaterials[(i + 4) % assets.bookMaterials.length]}
          position={[-0.29 + i * 0.18, 0.84, 0.015]}
          scale={[0.14, 0.23 + (i % 2) * 0.07, 0.2]}
        />
      ))}
    </group>
  );
}

function WallClock() {
  const handRef = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (handRef.current) handRef.current.rotation.z = -(clock.getElapsedTime() / 18) % (Math.PI * 2);
  });
  return (
    <group position={[0, 4.18, -4.82]}>
      <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[0.42, 0.42, 0.1, 24]} />
        <meshStandardMaterial color="#F5EBD9" />
      </mesh>
      <mesh position={[0, 0, 0.055]}>
        <ringGeometry args={[0.38, 0.42, 24]} />
        <meshStandardMaterial color="#765033" />
      </mesh>
      <mesh position={[0, 0.07, 0.09]}>
        <boxGeometry args={[0.025, 0.21, 0.025]} />
        <meshStandardMaterial color="#60442F" />
      </mesh>
      <group ref={handRef}>
        <mesh position={[0, 0.1, 0.095]}>
          <boxGeometry args={[0.018, 0.19, 0.02]} />
          <meshStandardMaterial color="#60442F" />
        </mesh>
      </group>
      <mesh position={[0, 0, 0.11]}>
        <sphereGeometry args={[0.035, 8, 8]} />
        <meshStandardMaterial color="#A34E3B" />
      </mesh>
    </group>
  );
}

function CeilingLamp({ position, assets }: { position: [number, number, number]; assets: SharedLibraryAssets }) {
  return (
    <group position={position}>
      <mesh geometry={assets.lampCordGeo} material={assets.lampCordMat} position={[0, 0.14, 0]} />
      <mesh geometry={assets.lampShadeGeo} material={assets.lampShadeMat} position={[0, -0.03, 0]} />
      <mesh geometry={assets.lampBulbGeo} material={assets.lampBulbMat} position={[0, -0.07, 0]} />
    </group>
  );
}

function ThirdPersonCamera({
  playerPositionRef,
  cameraYawRef,
  cameraTargetRef,
  maxZoomOut,
  selectedDesk,
  deskPositions,
  roomBounds,
  onCameraStateChange,
}: {
  playerPositionRef: MutableRefObject<THREE.Vector3>;
  cameraYawRef: MutableRefObject<number>;
  cameraTargetRef: MutableRefObject<CameraViewState>;
  maxZoomOut: number;
  selectedDesk: number | null;
  deskPositions: Array<[number, number, number]>;
  roomBounds: RoomBounds;
  onCameraStateChange?: (state: CameraViewState) => void;
}) {
  const obstacles = useMemo(() => getLibraryCameraObstacles(roomBounds), [roomBounds]);
  const resolveBounds = useCallback(
    (focus: { x: number; y: number; z: number }) => getLibraryCameraBounds(focus, roomBounds),
    [roomBounds]
  );
  const focusPoint = useCallback(() => {
    const seatedDesk = selectedDesk === null ? null : deskPositions[selectedDesk];
    const px = playerPositionRef.current.x;
    const pz = playerPositionRef.current.z;
    const stairElev = getLibraryEntranceElevation(px, pz);
    return seatedDesk
      ? { x: seatedDesk[0], y: 1.14, z: seatedDesk[2] + CHAIR_Z_OFFSET + 0.34 }
      : { x: px, y: 1.24 + stairElev, z: pz };
  }, [deskPositions, playerPositionRef, selectedDesk]);

  return (
    <SharedThirdPersonCamera
      focusPoint={focusPoint}
      targetRef={cameraTargetRef}
      currentYawRef={cameraYawRef}
      bounds={resolveBounds}
      obstacles={obstacles}
      minPitch={0.04}
      maxPitch={1.15}
      minDistance={0.65}
      maxDistance={maxZoomOut}
      obstaclePadding={0.22}
      steps={12}
      onCameraStateChange={onCameraStateChange}
    />
  );
}

function PlayerCharacter({
  movementRef,
  playerPositionRef,
  playerRotationRef,
  cameraYawRef,
  occupiedDeskIndices,
  isDoorOpen,
  remoteDoorOpen,
  onNearbyDesk,
  onNearEntranceChange,
  onAutoOpenDoor,
  onPlayerMove,
  deskPositions,
  roomBounds,
  avatarColor,
  avatarAppearance,
  displayName,
  durationText,
  assets,
}: {
  movementRef: MutableRefObject<MovementInput>;
  playerPositionRef: MutableRefObject<THREE.Vector3>;
  playerRotationRef: MutableRefObject<number>;
  cameraYawRef: MutableRefObject<number>;
  occupiedDeskIndices: ReadonlySet<number>;
  isDoorOpen: boolean;
  remoteDoorOpen: boolean;
  onNearbyDesk: (deskIndex: number | null) => void;
  onNearEntranceChange?: (near: boolean) => void;
  onAutoOpenDoor?: () => void;
  onPlayerMove?: (x: number, z: number, rotationY: number, isMoving: boolean) => void;
  deskPositions: Array<[number, number, number]>;
  roomBounds: RoomBounds;
  avatarColor: string;
  avatarAppearance?: CharacterAppearance;
  displayName: string;
  durationText?: string;
  assets: SharedLibraryAssets;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const velocityRef = useRef({ x: 0, z: 0 });
  const lastNearbyRef = useRef<number | null>(null);
  const lastNearEntranceRef = useRef(false);
  const autoOpenedDoorZoneRef = useRef(false);
  const wasMovingRef = useRef(false);
  const occupiedRef = useRef(occupiedDeskIndices);
  const callbackRef = useRef(onNearbyDesk);
  const entranceCallbackRef = useRef(onNearEntranceChange);
  const autoOpenCallbackRef = useRef(onAutoOpenDoor);
  const moveCallbackRef = useRef(onPlayerMove);
  const isDoorOpenRef = useRef(isDoorOpen);
  const remoteDoorOpenRef = useRef(remoteDoorOpen);
  occupiedRef.current = occupiedDeskIndices;
  callbackRef.current = onNearbyDesk;
  entranceCallbackRef.current = onNearEntranceChange;
  autoOpenCallbackRef.current = onAutoOpenDoor;
  moveCallbackRef.current = onPlayerMove;
  isDoorOpenRef.current = isDoorOpen;
  remoteDoorOpenRef.current = remoteDoorOpen;

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const input = movementRef.current;
    const combined = combineMovementInputs({
      joystickX: input.joystick.x,
      joystickY: input.joystick.y,
      keys: input.keys,
      touchDirections: input.touch,
    });

    const isSprinting =
      input.sprint || input.keys.has('ShiftLeft') || input.keys.has('ShiftRight');
    const maxSpeed = isSprinting ? 4.15 : 2.65;

    let targetVx = 0;
    let targetVz = 0;
    if (combined.intensity > 0) {
      const { worldX, worldZ, characterYaw } = computeCameraRelativeMovement({
        strafe: combined.strafe,
        forward: combined.forward,
        cameraYaw: cameraYawRef.current,
      });
      targetVx = worldX * maxSpeed;
      targetVz = worldZ * maxSpeed;

      const diff = shortestAngleDelta(playerRotationRef.current, characterYaw);
      playerRotationRef.current += diff * Math.min(1, dt * 15);
    }

    const blendRate = combined.intensity > 0 ? 13 : 16;
    const velAlpha = 1 - Math.exp(-blendRate * dt);
    velocityRef.current.x += (targetVx - velocityRef.current.x) * velAlpha;
    velocityRef.current.z += (targetVz - velocityRef.current.z) * velAlpha;

    const currentSpeed = Math.hypot(velocityRef.current.x, velocityRef.current.z);
    if (combined.intensity === 0 && currentSpeed < 0.03) {
      velocityRef.current.x = 0;
      velocityRef.current.z = 0;
    }

    const activeSpeed = Math.hypot(velocityRef.current.x, velocityRef.current.z);
    const isMoving = activeSpeed > 0.04;
    input.intensity = Math.min(1.2, activeSpeed / 2.65);

    const doorAllowExit = isDoorOpenRef.current || remoteDoorOpenRef.current;
    if (
      isBlockedPlayerPosition(
        playerPositionRef.current.x,
        playerPositionRef.current.z,
        deskPositions,
        roomBounds,
        doorAllowExit
      )
    ) {
      const [safeX, safeZ] = resolveUnblockedPlayerPosition(
        playerPositionRef.current.x,
        playerPositionRef.current.z,
        deskPositions,
        roomBounds,
        doorAllowExit
      );
      playerPositionRef.current.x = safeX;
      playerPositionRef.current.z = safeZ;
    }

    if (isMoving) {
      const nextX = THREE.MathUtils.clamp(
        playerPositionRef.current.x + velocityRef.current.x * dt,
        -roomBounds.halfWidth + 0.85,
        roomBounds.halfWidth - 0.85
      );
      const nextZ = THREE.MathUtils.clamp(
        playerPositionRef.current.z + velocityRef.current.z * dt,
        ENTRANCE_STAIRS_MIN_Z + 0.35,
        roomBounds.walkMaxZ
      );

      const enteringDoorZone =
        Math.abs(nextX) <= ENTRANCE_DOOR_HALF_WIDTH + 0.35 &&
        velocityRef.current.z < -0.05 &&
        (nextZ <= roomBounds.minZ + 0.85 || (!isDoorOpenRef.current && nextZ <= roomBounds.minZ + 0.55));
      if (
        enteringDoorZone &&
        (!autoOpenedDoorZoneRef.current || (!isDoorOpenRef.current && nextZ <= roomBounds.minZ + 0.55))
      ) {
        autoOpenedDoorZoneRef.current = true;
        if (!isDoorOpenRef.current) {
          isDoorOpenRef.current = true;
          autoOpenCallbackRef.current?.();
        }
      } else if (nextZ > roomBounds.minZ + 1.35) {
        autoOpenedDoorZoneRef.current = false;
      }

      const effectiveDoorAllowExit = isDoorOpenRef.current || remoteDoorOpenRef.current;

      if (
        !isBlockedPlayerPosition(
          nextX,
          playerPositionRef.current.z,
          deskPositions,
          roomBounds,
          effectiveDoorAllowExit
        )
      ) {
        playerPositionRef.current.x = nextX;
      } else {
        velocityRef.current.x = 0;
      }
      if (
        !isBlockedPlayerPosition(
          playerPositionRef.current.x,
          nextZ,
          deskPositions,
          roomBounds,
          effectiveDoorAllowExit
        )
      ) {
        playerPositionRef.current.z = nextZ;
      } else {
        velocityRef.current.z = 0;
      }
    }

    const targetElevation = getLibraryEntranceElevation(
      playerPositionRef.current.x,
      playerPositionRef.current.z
    );
    const nextY =
      playerPositionRef.current.y +
      (targetElevation - playerPositionRef.current.y) * Math.min(1, dt * 18);
    playerPositionRef.current.y =
      Math.abs(targetElevation - nextY) < 0.004 ? targetElevation : nextY;

    if (groupRef.current) {
      groupRef.current.position.copy(playerPositionRef.current);
      groupRef.current.rotation.y = playerRotationRef.current;
    }

    if (isMoving || wasMovingRef.current) {
      moveCallbackRef.current?.(
        playerPositionRef.current.x,
        playerPositionRef.current.z,
        playerRotationRef.current,
        isMoving
      );
    }
    wasMovingRef.current = isMoving;

    const nearDoor = isPointNearEntranceDoor(
      playerPositionRef.current.x,
      playerPositionRef.current.z,
      roomBounds
    );
    if (lastNearEntranceRef.current !== nearDoor) {
      lastNearEntranceRef.current = nearDoor;
      entranceCallbackRef.current?.(nearDoor);
    }

    // Detect nearest available desk from ANY side (front, back, left, or right)
    const nearestDesk = findNearestReachableDesk(
      playerPositionRef.current.x,
      playerPositionRef.current.z,
      deskPositions,
      occupiedRef.current,
      roomBounds,
      0.82
    );

    if (lastNearbyRef.current !== nearestDesk) {
      lastNearbyRef.current = nearestDesk;
      callbackRef.current(nearestDesk);
    }
  });

  return (
    <group ref={groupRef} rotation={[0, 0, 0]}>
      <StudentCharacter
        color={avatarColor}
        appearance={avatarAppearance}
        walking
        movementRef={movementRef}
        assets={assets}
      />
      <SpriteLabel
        position={[0, durationText ? 1.92 : 1.84, 0]}
        text={durationText ? `${displayName} (You)\nTimer ${durationText}` : `${displayName} (You)`}
        width={durationText ? 0.96 : 0.78}
        height={durationText ? 0.28 : 0.18}
        color="#173B32"
        fontSize={durationText ? 29 : 32}
      />
    </group>
  );
}

function RemotePlayerCharacter({
  avatar,
  assets,
  visualPositionsRef,
  deskPositions,
  roomBounds,
}: {
  avatar: RemoteAvatarState;
  assets: SharedLibraryAssets;
  visualPositionsRef: MutableRefObject<Map<string, { x: number; z: number }>>;
  deskPositions: Array<[number, number, number]>;
  roomBounds: RoomBounds;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const remoteMovingRef = useRef(avatar.isMoving);
  const initialTransform = useMemo(() => {
    const [safeX, safeZ] = resolveUnblockedPlayerPosition(
      avatar.x,
      avatar.z,
      deskPositions,
      roomBounds,
      true
    );
    return {
      position: [safeX, getLibraryEntranceElevation(safeX, safeZ), safeZ] as [
        number,
        number,
        number,
      ],
      rotation: [0, avatar.rotationY, 0] as [number, number, number],
    };
    // Only seed the mount-time group transform so subsequent R3F renders never
    // overwrite smooth per-frame interpolation with React props.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const targetRef = useRef({
    x: avatar.x,
    z: avatar.z,
    rotY: avatar.rotationY,
    isMoving: avatar.isMoving,
  });
  const [safeTargetX, safeTargetZ] = resolveUnblockedPlayerPosition(
    avatar.x,
    avatar.z,
    deskPositions,
    roomBounds,
    true
  );
  targetRef.current = {
    x: safeTargetX,
    z: safeTargetZ,
    rotY: avatar.rotationY,
    isMoving: avatar.isMoving,
  };

  useLayoutEffect(() => {
    if (!groupRef.current) return;
    groupRef.current.position.set(
      initialTransform.position[0],
      initialTransform.position[1],
      initialTransform.position[2]
    );
    groupRef.current.rotation.y = initialTransform.rotation[1];
  }, [initialTransform]);

  useEffect(() => {
    const map = visualPositionsRef.current;
    map.set(avatar.userId, {
      x: initialTransform.position[0],
      z: initialTransform.position[2],
    });
    return () => {
      map.delete(avatar.userId);
    };
  }, [avatar.userId, initialTransform, visualPositionsRef]);

  useFrame((_, delta) => {
    if (!groupRef.current) return;
    const alpha = 1 - Math.exp(-16 * Math.min(delta, 0.25));
    const cur = groupRef.current.position;
    const dx = targetRef.current.x - cur.x;
    const dz = targetRef.current.z - cur.z;
    const dist = Math.hypot(dx, dz);

    if (dist > 4) {
      cur.x = targetRef.current.x;
      cur.z = targetRef.current.z;
    } else {
      cur.x += dx * alpha;
      cur.z += dz * alpha;
    }
    const targetY = getLibraryEntranceElevation(cur.x, cur.z);
    cur.y += (targetY - cur.y) * Math.min(1, delta * 18);

    const tracked = visualPositionsRef.current.get(avatar.userId);
    if (tracked) {
      tracked.x = cur.x;
      tracked.z = cur.z;
    } else {
      visualPositionsRef.current.set(avatar.userId, { x: cur.x, z: cur.z });
    }

    const rotDiff = Math.atan2(
      Math.sin(targetRef.current.rotY - groupRef.current.rotation.y),
      Math.cos(targetRef.current.rotY - groupRef.current.rotation.y)
    );
    groupRef.current.rotation.y += rotDiff * alpha;
    remoteMovingRef.current = targetRef.current.isMoving || dist > 0.025;
  });

  return (
    <group ref={groupRef} position={initialTransform.position} rotation={initialTransform.rotation}>
      <StudentCharacter
        color={avatar.avatarColor}
        appearance={avatar.avatarAppearance}
        walking
        remoteMovingRef={remoteMovingRef}
        assets={assets}
      />
      <SpriteLabel
        position={[0, 1.84, 0]}
        text={`${avatar.displayName} • Walking`}
        width={0.82}
        height={0.18}
        color="#172033"
        fontSize={30}
      />
    </group>
  );
}

/**
 * Lightweight procedural warm indoor environment map so metallic frames, brass,
 * laptop lids, eyes, and satin wood surfaces have natural highlights instead of
 * flat dark reflections, using zero external asset fetches.
 */
function WarmLibraryEnvironment() {
  const { gl, scene } = useThree();

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    pmrem.compileEquirectangularShader();
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color('#E6D5B8');

    const ceiling = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 18),
      new THREE.MeshBasicMaterial({ color: '#FFF7E6', side: THREE.DoubleSide })
    );
    ceiling.position.set(0, 6, 0);
    ceiling.rotation.x = Math.PI / 2;
    envScene.add(ceiling);

    const floorBounce = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 18),
      new THREE.MeshBasicMaterial({ color: '#A5794E', side: THREE.DoubleSide })
    );
    floorBounce.position.set(0, -4, 0);
    floorBounce.rotation.x = Math.PI / 2;
    envScene.add(floorBounce);

    const warmWindow = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 6),
      new THREE.MeshBasicMaterial({ color: '#FFFDF7', side: THREE.DoubleSide })
    );
    warmWindow.position.set(6, 3, -3);
    warmWindow.lookAt(0, 1, 0);
    envScene.add(warmWindow);

    const coolSkyFill = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 6),
      new THREE.MeshBasicMaterial({ color: '#DCEEFF', side: THREE.DoubleSide })
    );
    coolSkyFill.position.set(-6, 3, 4);
    coolSkyFill.lookAt(0, 1, 0);
    envScene.add(coolSkyFill);

    const envRT = pmrem.fromScene(envScene, 0.045);
    const previousEnv = scene.environment;
    scene.environment = envRT.texture;

    return () => {
      if (scene.environment === envRT.texture) {
        scene.environment = previousEnv;
      }
      envRT.dispose();
      pmrem.dispose();
      [ceiling, floorBounce, warmWindow, coolSkyFill].forEach((mesh) => {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      });
    };
  }, [gl, scene]);

  return null;
}

const LibraryScene = memo(function LibraryScene({
  occupantsByDesk,
  remoteStandingAvatars,
  nowMs,
  reducedGraphics,
  isTouchDevice,
  cameraFov,
  isActive,
  onSelectDesk,
  onInspectDesk,
  movementRef,
  playerPositionRef,
  playerRotationRef,
  cameraYawRef,
  cameraTargetRef,
  maxZoomOut,
  onCameraStateChange,
  selectedDesk,
  isDoorOpen,
  onNearbyDesk,
  onNearEntranceChange,
  onAutoOpenDoor,
  onPlayerMove,
  showPlayer,
  deskPositions,
  roomBounds,
  playerColor,
  playerAppearance,
  playerName,
  playerDurationText,
  stageRef,
  isFullscreen,
  communityActiveCount,
  communityStudyHours,
}: {
  occupantsByDesk: Map<number, LibraryOccupant>;
  remoteStandingAvatars: RemoteAvatarState[];
  nowMs: number;
  reducedGraphics: boolean;
  isTouchDevice: boolean;
  cameraFov: number;
  isActive: boolean;
  onSelectDesk: (idx: number) => void;
  onInspectDesk: (idx: number) => void;
  movementRef: MutableRefObject<MovementInput>;
  playerPositionRef: MutableRefObject<THREE.Vector3>;
  playerRotationRef: MutableRefObject<number>;
  cameraYawRef: MutableRefObject<number>;
  cameraTargetRef: MutableRefObject<CameraViewState>;
  maxZoomOut: number;
  onCameraStateChange?: (state: CameraViewState) => void;
  selectedDesk: number | null;
  isDoorOpen: boolean;
  onNearbyDesk: (deskIndex: number | null) => void;
  onNearEntranceChange?: (near: boolean) => void;
  onAutoOpenDoor?: () => void;
  onPlayerMove: (x: number, z: number, rotationY: number, isMoving: boolean) => void;
  showPlayer: boolean;
  deskPositions: Array<[number, number, number]>;
  roomBounds: RoomBounds;
  playerColor: string;
  playerAppearance?: CharacterAppearance;
  playerName: string;
  playerDurationText?: string;
  stageRef: MutableRefObject<HTMLDivElement | null>;
  isFullscreen: boolean;
  communityActiveCount: number;
  communityStudyHours: number;
}) {
  const { gl } = useThree();
  const anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy?.() ?? 4);
  const assets = useMemo(() => createSharedAssets(anisotropy), [anisotropy]);
  useEffect(() => () => assets.dispose(), [assets]);

  const sideShelfZs = useMemo(() => getSideBookshelfZPositions(roomBounds), [roomBounds]);
  const occupiedIndices = useMemo(
    () => new Set<number>(occupantsByDesk.keys()),
    [occupantsByDesk]
  );
  const isLocalSeatedRef = useRef(selectedDesk !== null);
  isLocalSeatedRef.current = selectedDesk !== null;
  const remoteStandingAvatarsRef = useRef<RemoteAvatarState[]>(remoteStandingAvatars);
  remoteStandingAvatarsRef.current = remoteStandingAvatars;
  const remoteVisualPositionsRef = useRef(new Map<string, { x: number; z: number }>());
  const remoteDoorOpen = remoteStandingAvatars.some((avatar) => Boolean(avatar.doorOpen));

  const shadowMapSize = isTouchDevice ? 1024 : 2048;

  return (
    <>
      <CameraResizeSync
        stageRef={stageRef}
        isFullscreen={isFullscreen}
        isActive={isActive}
        fov={cameraFov}
      />
      <WarmLibraryEnvironment />
      <color attach="background" args={['#E7D5B9']} />
      <fog
        attach="fog"
        args={[
          '#E7D5B9',
          Math.max(42, roomBounds.depth * 0.9),
          Math.max(95, roomBounds.depth * 1.5),
        ]}
      />
      <ambientLight intensity={0.48} color="#FFF9F0" />
      <hemisphereLight args={['#FFFDF8', '#8D6A46', 0.56]} />
      <directionalLight
        position={[5.5, 10.5, -2.5]}
        intensity={1.08}
        color="#FFF4DF"
        castShadow={!reducedGraphics}
        shadow-mapSize-width={shadowMapSize}
        shadow-mapSize-height={shadowMapSize}
        shadow-camera-left={-8}
        shadow-camera-right={8}
        shadow-camera-top={12}
        shadow-camera-bottom={-8}
        shadow-camera-near={0.5}
        shadow-camera-far={34}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
      />
      <directionalLight position={[-4.5, 6.5, 4.5]} intensity={0.46} color="#FFEBD2" />

      <Floor roomBounds={roomBounds} assets={assets} />
      <Walls roomBounds={roomBounds} assets={assets} />
      <LibraryEntrance
        playerPositionRef={playerPositionRef}
        isLocalSeatedRef={isLocalSeatedRef}
        isDoorOpen={isDoorOpen}
        remoteStandingAvatarsRef={remoteStandingAvatarsRef}
        remoteVisualPositionsRef={remoteVisualPositionsRef}
        roomBounds={roomBounds}
        assets={assets}
      />
      <StudyHubFocusWall
        roomBounds={roomBounds}
        activeStudentsCount={communityActiveCount}
        communityHoursTotal={communityStudyHours}
        boardConfig={DEFAULT_FOCUS_BOARD_CONFIG}
      />

      <LibraryWindow position={[-2.35, 2.65, roomBounds.minZ + 0.16]} assets={assets} />
      <LibraryWindow position={[2.35, 2.65, roomBounds.minZ + 0.16]} assets={assets} />
      {Array.from({ length: Math.max(0, Math.floor(roomBounds.depth / 9) - 1) }, (_, index) => {
        const z = roomBounds.minZ + 5.8 + index * 9;
        return (
          <group key={`side-windows-${index}`}>
            <LibraryWindow position={[-roomBounds.halfWidth + 0.16, 2.65, z]} rotation={Math.PI / 2} assets={assets} />
            <LibraryWindow position={[roomBounds.halfWidth - 0.16, 2.65, z]} rotation={-Math.PI / 2} assets={assets} />
          </group>
        );
      })}
      <WallClock />

      <Bookshelf position={[-4.2, 1.25, -4.68]} width={2.05} assets={assets} />
      <Bookshelf position={[4.2, 1.25, -4.68]} width={2.05} assets={assets} />
      {sideShelfZs.map((z) => (
        <group key={`side-shelves-${z}`}>
          <Bookshelf position={[-roomBounds.halfWidth + 0.42, 1.25, z]} rotation={Math.PI / 2} width={2.2} assets={assets} />
          <Bookshelf position={[roomBounds.halfWidth - 0.42, 1.25, z]} rotation={-Math.PI / 2} width={2.2} assets={assets} />
        </group>
      ))}
      <BookTrolley position={[4.2, 0, roomBounds.maxZ - 1.0]} assets={assets} />
      <PottedPlant position={[-4.65, 0, roomBounds.maxZ - 1.1]} />
      <PottedPlant position={[4.65, 0, -3.55]} />
      <PottedPlant position={[-4.65, 0, -3.55]} />

      {Array.from(
        { length: Math.max(1, Math.ceil(deskPositions.length / LIBRARY_COLUMNS / 2)) },
        (_, lampRow) => (
          <group key={`lamp-row-${lampRow}`}>
            {[-2.5, 0, 2.5].map((x) => (
              <CeilingLamp key={`${lampRow}-${x}`} position={[x, 4.55, -1.0 + lampRow * 6.4]} assets={assets} />
            ))}
          </group>
        )
      )}

      {deskPositions.map((pos, idx) => {
        const occ = occupantsByDesk.get(idx);
        const durText =
          occ && (occ.isSelf || occ.shareStudyTimer)
            ? formatTimerClock(computeOccupantDuration(occ, nowMs))
            : undefined;
        const showFreeLabel = deskPositions.length <= 24 || idx < 24;
        return (
          <Desk
            key={idx}
            deskIndex={idx}
            posX={pos[0]}
            posZ={pos[2]}
            occupied={Boolean(occ)}
            occupantName={occ?.displayName}
            occupantColor={occ?.avatarColor}
            occupantAppearance={occ?.avatarAppearance}
            studyMode={resolveDeskStudyMode(occ)}
            subject={occ?.subject || ''}
            topic={occ?.topic || ''}
            durationText={durText}
            isSelf={Boolean(occ?.isSelf)}
            isDemo={Boolean(occ?.isDemo)}
            isStudying={Boolean(occ?.isStudying)}
            isPaused={Boolean(occ?.isPaused)}
            shareLiveStatus={Boolean(occ?.shareLiveStatus)}
            shareStudyTimer={Boolean(occ?.shareStudyTimer)}
            showFreeLabel={showFreeLabel}
            onSelectDesk={onSelectDesk}
            onInspectDesk={onInspectDesk}
            assets={assets}
          />
        );
      })}

      {remoteStandingAvatars.map((avatar) => (
        <RemotePlayerCharacter
          key={avatar.userId}
          avatar={avatar}
          assets={assets}
          visualPositionsRef={remoteVisualPositionsRef}
          deskPositions={deskPositions}
          roomBounds={roomBounds}
        />
      ))}

      {showPlayer && (
        <PlayerCharacter
          movementRef={movementRef}
          playerPositionRef={playerPositionRef}
          playerRotationRef={playerRotationRef}
          cameraYawRef={cameraYawRef}
          occupiedDeskIndices={occupiedIndices}
          isDoorOpen={isDoorOpen}
          remoteDoorOpen={remoteDoorOpen}
          onNearbyDesk={onNearbyDesk}
          onNearEntranceChange={onNearEntranceChange}
          onAutoOpenDoor={onAutoOpenDoor}
          onPlayerMove={onPlayerMove}
          deskPositions={deskPositions}
          roomBounds={roomBounds}
          avatarColor={playerColor}
          avatarAppearance={playerAppearance}
          displayName={playerName}
          durationText={playerDurationText}
          assets={assets}
        />
      )}

      <ThirdPersonCamera
        playerPositionRef={playerPositionRef}
        cameraYawRef={cameraYawRef}
        cameraTargetRef={cameraTargetRef}
        maxZoomOut={maxZoomOut}
        selectedDesk={selectedDesk}
        deskPositions={deskPositions}
        roomBounds={roomBounds}
        onCameraStateChange={onCameraStateChange}
      />
    </>
  );
});

export default function Library3D({
  onExitToApp,
  onCampus,
  isActive = true,
  initialCameraState,
  onCameraStateChange,
}: {
  onCampus?: () => void;
  onExitToApp?: () => void;
  isActive?: boolean;
  initialCameraState?: CameraViewState;
  onCameraStateChange?: (state: CameraViewState) => void;
}) {
  const {
    currentSession,
    sessions,
    userId,
    isOnline,
    syncStatus,
    isMutating: isStudyMutating,
    startSession,
    pauseSession,
    resumeSession,
    finishSession,
  } = useStudyStore();
  const { elapsed: studyElapsed, isActive: isStudyActive, isPaused: isStudyPaused, hasSession, formatTime } = useTimer();
  const { user, profile, updateProfile } = useAuthStore();

  const [hasWebGLError, setHasWebGLError] = useState(false);
  const [isContextLost, setIsContextLost] = useState(false);
  const [sceneError, setSceneError] = useState<string | null>(null);
  const [canvasKey, setCanvasKey] = useState(0);
  const [isPageVisible, setIsPageVisible] = useState(() =>
    typeof document === 'undefined' ? true : document.visibilityState !== 'hidden'
  );
  const [deviceProfile, setDeviceProfile] = useState<DeviceProfileInfo>(() => {
    if (typeof window === 'undefined') {
      return {
        isTouchDevice: false,
        isPortrait: false,
        isSmallScreen: false,
        isLowPower: false,
        recommendedControlMode: 'dpad',
      };
    }
    const nav = navigator as Navigator & {
      deviceMemory?: number;
      connection?: { saveData?: boolean };
    };
    return detectDeviceProfile({
      width: window.innerWidth,
      height: window.innerHeight,
      maxTouchPoints: navigator.maxTouchPoints ?? 0,
      coarsePointer: window.matchMedia?.('(pointer: coarse)').matches ?? false,
      deviceMemory: nav.deviceMemory,
      hardwareConcurrency: nav.hardwareConcurrency,
      prefersReducedMotion: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
      saveData: nav.connection?.saveData,
    });
  });
  const [viewportSize, setViewportSize] = useState(() =>
    typeof window === 'undefined'
      ? { width: 1280, height: 800 }
      : { width: window.innerWidth, height: window.innerHeight }
  );
  const [realtimeStatus, setRealtimeStatus] = useState<'connected' | 'disconnected' | 'error'>(
    'disconnected'
  );
  const [remoteOccupants, setRemoteOccupants] = useState<LibraryOccupant[]>([]);
  const [remoteAvatars, setRemoteAvatars] = useState<RemoteAvatarState[]>([]);
  const [studentToInspect, setStudentToInspect] = useState<LibraryOccupant | null>(null);
  const [selectedDesk, setSelectedDesk] = useState<number | null>(null);
  const [deskStudyMode, setDeskStudyMode] = useState<StudyMode>('book');
  const [nearbyDesk, setNearbyDesk] = useState<number | null>(null);
  const [isDoorOpen, setIsDoorOpen] = useState(() => Boolean(onCampus));
  const [nearEntranceDoor, setNearEntranceDoor] = useState(false);
  const entryDoorAutoCloseRef = useRef(Boolean(onCampus));
  const [isSprinting, setIsSprinting] = useState(false);
  const [showDemoPreview, setShowDemoPreview] = useState(false);
  const [demoStartedAt, setDemoStartedAt] = useState<number | null>(null);
  const [isReservingDesk, setIsReservingDesk] = useState(false);
  const [deskError, setDeskError] = useState<string | null>(null);
  const [fullscreenError, setFullscreenError] = useState<string | null>(null);
  const [dismissedRotateHint, setDismissedRotateHint] = useState(false);

  const [isFullscreen, setIsFullscreen] = useState(true);
  const [isCssFullscreen, setIsCssFullscreen] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [showCameraSettings, setShowCameraSettings] = useState(false);
  const [showAvatarStudio, setShowAvatarStudio] = useState(false);
  const [controlPreference, setControlPreference] = useState<TouchControlPreference>(() => {
    const saved = localStorage.getItem('studyhub_touch_controls');
    return saved === 'joystick' || saved === 'dpad' || saved === 'hidden' || saved === 'auto'
      ? saved
      : 'auto';
  });
  const [showHudOverlay, setShowHudOverlay] = useState(() => {
    return localStorage.getItem('studyhub_hud_visible') !== 'false';
  });
  const [cameraSensitivity, setCameraSensitivity] = useState(() => loadCameraSensitivity());
  const [maxZoomOut, setMaxZoomOut] = useState(() => {
    const saved = Number(localStorage.getItem('studyhub_cam_maxzoom'));
    return Number.isFinite(saved) && saved >= 4.5 && saved <= 10.0 ? saved : 8.0;
  });

  const libraryRootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const presenceRef = useRef<LibraryPresenceClient | null>(null);
  const pendingReservationDeskRef = useRef<number | null>(null);
  const leavingDeskRef = useRef<number | null>(null);
  const seatIntentSeqRef = useRef(0);
  const onCampusRef = useRef(onCampus);
  onCampusRef.current = onCampus;
  const enteredAtRef = useRef(Date.now());
  const suppressInitialCampusSeatRef = useRef(Boolean(onCampus));
  const selectedDeskRef = useRef<number | null>(selectedDesk);
  selectedDeskRef.current = selectedDesk;
  const deskStudyModeRef = useRef<StudyMode>(deskStudyMode);
  deskStudyModeRef.current = deskStudyMode;
  const movementRef = useRef<MovementInput>({
    keys: new Set(),
    touch: new Set(),
    joystick: { x: 0, y: 0, magnitude: 0 },
    sprint: false,
    intensity: 0,
  });
  const playerPositionRef = useRef(
    new THREE.Vector3(...(onCampus ? LIBRARY_CAMPUS_ENTRY_POS : ([0, 0, 0.2] as const)))
  );
  const playerRotationRef = useRef(0);
  const cameraYawRef = useRef(initialCameraState?.yaw ?? Math.PI);
  const cameraTargetRef = useRef<CameraViewState>({
    yaw: initialCameraState?.yaw ?? Math.PI,
    pitch: initialCameraState ? THREE.MathUtils.clamp(initialCameraState.pitch, 0.04, 1.15) : 0.24,
    distance: initialCameraState
      ? THREE.MathUtils.clamp(initialCameraState.distance, 0.65, maxZoomOut)
      : 3.1,
  });
  const cameraControls = useThirdPersonCameraControls({
    stageRef,
    targetRef: cameraTargetRef,
    sensitivity: cameraSensitivity,
    minPitch: 0.04,
    maxPitch: 1.15,
    minDistance: 0.65,
    maxDistance: maxZoomOut,
    enabled: isActive && !hasWebGLError && !profile?.disable3D,
  });
  const contextCleanupRef = useRef<(() => void) | null>(null);
  const contextLostTimerRef = useRef<number | null>(null);
  const doorExitTimerRef = useRef<number | null>(null);
  const contextRecoveryAttemptsRef = useRef(0);
  const wasActiveTabRef = useRef(isActive);
  const prevAuthUserIdRef = useRef<string | null | undefined>(undefined);

  // Keep the realtime client mounted during short network interruptions. A temporary
  // offline state must not tear down the presence client or release the user's seat.
  const isRealtimeEligible = Boolean(
    isSupabaseConfigured && user && (profile?.leaderboardOptIn ?? true)
  );

  useEffect(() => {
    if (!isDoorOpen) {
      entryDoorAutoCloseRef.current = false;
      return;
    }
    const delayMs = entryDoorAutoCloseRef.current ? 2_400 : 18_000;
    const id = window.setTimeout(() => {
      entryDoorAutoCloseRef.current = false;
      setIsDoorOpen(false);
    }, delayMs);
    return () => window.clearTimeout(id);
  }, [isDoorOpen]);

  useEffect(() => {
    movementRef.current.sprint = isSprinting;
  }, [isSprinting]);

  useEffect(() => {
    localStorage.setItem('studyhub_touch_controls', controlPreference);
  }, [controlPreference]);

  useEffect(() => {
    localStorage.setItem('studyhub_hud_visible', String(showHudOverlay));
  }, [showHudOverlay]);

  useEffect(() => {
    saveCameraSensitivity(cameraSensitivity);
  }, [cameraSensitivity]);

  useEffect(() => {
    localStorage.setItem('studyhub_cam_maxzoom', String(maxZoomOut));
    cameraTargetRef.current.distance = THREE.MathUtils.clamp(
      cameraTargetRef.current.distance,
      0.65,
      maxZoomOut
    );
  }, [maxZoomOut]);

  useEffect(() => {
    // Refresh both local and remote avatar head timers every second.
    // Elapsed time is calculated from timestamps, not accumulated interval ticks.
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const clearMovementInputs = () => {
      // A browser can miss keyup/pointerup while another tab is active. Clear every
      // movement flag so the avatar never starts walking or sprinting on its own.
      movementRef.current.keys.clear();
      movementRef.current.touch.clear();
      movementRef.current.joystick = { x: 0, y: 0, magnitude: 0 };
      movementRef.current.sprint = false;
      movementRef.current.intensity = 0;
      cameraControls.clearPointers();
      setIsSprinting(false);
    };

    const handleVisibility = () => {
      const visible = document.visibilityState !== 'hidden';
      setIsPageVisible(visible);
      clearMovementInputs();
      if (visible) setNowMs(Date.now());
      // Renew once as the tab is backgrounded and again when it returns. Background
      // timers can be throttled by browsers, so the lease must also tolerate a pause.
      void presenceRef.current?.refreshAfterResume();
    };
    const handleOnline = () => {
      clearMovementInputs();
      setNowMs(Date.now());
      void presenceRef.current?.refreshAfterResume();
    };
    const handleFocus = () => {
      clearMovementInputs();
      setIsPageVisible(document.visibilityState !== 'hidden');
      setNowMs(Date.now());
      void presenceRef.current?.refreshAfterResume();
    };
    const handlePageShow = () => {
      clearMovementInputs();
      setIsPageVisible(document.visibilityState !== 'hidden');
      setNowMs(Date.now());
      void presenceRef.current?.refreshAfterResume();
    };
    const handleResume = () => {
      clearMovementInputs();
      setIsPageVisible(document.visibilityState !== 'hidden');
      setNowMs(Date.now());
      void presenceRef.current?.refreshAfterResume();
    };

    document.addEventListener('visibilitychange', handleVisibility);
    document.addEventListener('resume', handleResume);
    window.addEventListener('online', handleOnline);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('pageshow', handlePageShow);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      document.removeEventListener('resume', handleResume);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, []);

  useEffect(() => {
    const syncFullscreenState = () => {
      const fsEl =
        document.fullscreenElement ??
        (document as Document & { webkitFullscreenElement?: Element | null }).webkitFullscreenElement;
      const active = fsEl === libraryRootRef.current;
      setIsFullscreen(active);
      if (!active) setIsCssFullscreen(false);
    };
    const onFullscreenError = () => {
      setIsCssFullscreen(true);
      setIsFullscreen(true);
      setFullscreenError(null);
    };
    document.addEventListener('fullscreenchange', syncFullscreenState);
    document.addEventListener('webkitfullscreenchange', syncFullscreenState);
    document.addEventListener('fullscreenerror', onFullscreenError);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreenState);
      document.removeEventListener('webkitfullscreenchange', syncFullscreenState);
      document.removeEventListener('fullscreenerror', onFullscreenError);
    };
  }, []);

  useEffect(() => {
    if (!isActive || (!isCssFullscreen && !isFullscreen)) return;
    const previousBodyOverflow = document.body.style.overflow;
    const previousHtmlOverflow = document.documentElement.style.overflow;
    const previousBodyOverscroll = document.body.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'none';
    return () => {
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflow = previousHtmlOverflow;
      document.body.style.overscrollBehavior = previousBodyOverscroll;
    };
  }, [isActive, isCssFullscreen, isFullscreen]);

  useEffect(() => {
    if (!isActive) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (studentToInspect) {
        setStudentToInspect(null);
        return;
      }
      if (showAvatarStudio) {
        setShowAvatarStudio(false);
        return;
      }
      if (showCameraSettings) {
        setShowCameraSettings(false);
        return;
      }
      const fsEl =
        document.fullscreenElement ??
        (document as Document & { webkitFullscreenElement?: Element | null }).webkitFullscreenElement;
      if (isCssFullscreen && !fsEl) {
        setIsCssFullscreen(false);
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, [isActive, isCssFullscreen, studentToInspect, showCameraSettings, showAvatarStudio]);

  const toggleLibraryFullscreen = useCallback(async () => {
    const root = libraryRootRef.current as
      | (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> | void })
      | null;
    if (!root) return;
    setFullscreenError(null);

    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const activeFs = document.fullscreenElement ?? doc.webkitFullscreenElement;

    if (activeFs === root) {
      try {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
      } catch {
        setFullscreenError('Press Escape or tap Exit Fullscreen to leave browser fullscreen.');
      }
      return;
    }
    if (isCssFullscreen) {
      setIsCssFullscreen(false);
      setIsFullscreen(false);
      return;
    }
    try {
      if (root.requestFullscreen && document.fullscreenEnabled) {
        await root.requestFullscreen({ navigationUI: 'hide' });
      } else if (root.webkitRequestFullscreen) {
        await root.webkitRequestFullscreen();
      } else {
        setIsCssFullscreen(true);
        setIsFullscreen(true);
      }
    } catch {
      setIsCssFullscreen(true);
      setIsFullscreen(true);
    }
  }, [isCssFullscreen]);

  const prevSelectedDeskCameraRef = useRef<number | null>(selectedDesk);
  useEffect(() => {
    const prev = prevSelectedDeskCameraRef.current;
    prevSelectedDeskCameraRef.current = selectedDesk;
    if (prev === selectedDesk) return;
    // Preserve the user's current viewing angle; bring far zoom closer when sitting at a desk.
    if (selectedDesk !== null && cameraTargetRef.current.distance > 3.4) {
      cameraTargetRef.current.distance = 2.65;
    }
  }, [selectedDesk]);

  useEffect(() => {
    const clearInputs = () => {
      movementRef.current.keys.clear();
      movementRef.current.touch.clear();
      movementRef.current.joystick = { x: 0, y: 0, magnitude: 0 };
      movementRef.current.sprint = false;
      movementRef.current.intensity = 0;
      cameraControls.clearPointers();
      setIsSprinting(false);
    };

    if (!isActive) {
      clearInputs();
      wasActiveTabRef.current = false;
      return;
    }

    if (!wasActiveTabRef.current) {
      wasActiveTabRef.current = true;
      setNowMs(Date.now());
      void presenceRef.current?.refreshAfterResume();
    }

    const isTypingTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target)) return;
      if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') {
        movementRef.current.keys.add(event.code);
        return;
      }
      const movementKeys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
      if (!movementKeys.includes(event.code)) return;
      event.preventDefault();
      movementRef.current.keys.add(event.code);
    };
    const onKeyUp = (event: KeyboardEvent) => movementRef.current.keys.delete(event.code);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearInputs);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearInputs);
    };
  }, [isActive]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onTouchMovePreventScroll = (event: TouchEvent) => {
      if (event.cancelable) event.preventDefault();
    };
    el.addEventListener('touchmove', onTouchMovePreventScroll, { passive: false });
    return () => {
      el.removeEventListener('touchmove', onTouchMovePreventScroll);
    };
  }, [hasWebGLError, profile?.disable3D]);

  const setMoveDirection = useCallback((direction: MoveDirection, pressed: boolean) => {
    if (pressed) movementRef.current.touch.add(direction);
    else movementRef.current.touch.delete(direction);
  }, []);

  const handleJoystickChange = useCallback((state: JoystickState) => {
    movementRef.current.joystick = {
      x: state.x,
      y: state.y,
      magnitude: state.magnitude,
    };
  }, []);

  const resetCameraView = useCallback(() => {
    cameraTargetRef.current = {
      yaw: Math.PI,
      distance: selectedDesk === null ? 3.1 : 2.35,
      pitch: selectedDesk === null ? 0.24 : 0.16,
    };
  }, [selectedDesk]);

  useEffect(() => {
    const updateProfile = () => {
      const nav = navigator as Navigator & {
        deviceMemory?: number;
        connection?: { saveData?: boolean };
      };
      setViewportSize({ width: window.innerWidth, height: window.innerHeight });
      setDeviceProfile(
        detectDeviceProfile({
          width: window.innerWidth,
          height: window.innerHeight,
          maxTouchPoints: navigator.maxTouchPoints ?? 0,
          coarsePointer: window.matchMedia?.('(pointer: coarse)').matches ?? false,
          deviceMemory: nav.deviceMemory,
          hardwareConcurrency: nav.hardwareConcurrency,
          prefersReducedMotion: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
          saveData: nav.connection?.saveData,
        })
      );
    };
    updateProfile();
    if (!('WebGLRenderingContext' in window)) setHasWebGLError(true);
    window.addEventListener('resize', updateProfile);
    window.addEventListener('orientationchange', updateProfile);
    return () => {
      window.removeEventListener('resize', updateProfile);
      window.removeEventListener('orientationchange', updateProfile);
    };
  }, []);

  useEffect(() => {
    return () => {
      contextCleanupRef.current?.();
      if (contextLostTimerRef.current !== null) {
        window.clearTimeout(contextLostTimerRef.current);
        contextLostTimerRef.current = null;
      }
      if (doorExitTimerRef.current !== null) {
        window.clearTimeout(doorExitTimerRef.current);
        doorExitTimerRef.current = null;
      }
    };
  }, []);

  const handleSceneError = useCallback((error: Error) => {
    console.error('StudyHub library scene failed; switching to 2D fallback.', error);
    setIsContextLost(false);
    setSceneError(error.message || '3D renderer failed to initialize');
    setHasWebGLError(true);
  }, []);

  const retry3D = useCallback(() => {
    if (contextLostTimerRef.current !== null) {
      window.clearTimeout(contextLostTimerRef.current);
      contextLostTimerRef.current = null;
    }
    contextRecoveryAttemptsRef.current = 0;
    setIsContextLost(false);
    setSceneError(null);
    setHasWebGLError(false);
    setCanvasKey((k) => k + 1);
  }, []);

  useEffect(() => {
    if (!isContextLost || !isPageVisible || !isActive || hasWebGLError) return;
    if (contextLostTimerRef.current !== null) {
      window.clearTimeout(contextLostTimerRef.current);
    }
    contextLostTimerRef.current = window.setTimeout(() => {
      contextLostTimerRef.current = null;
      contextRecoveryAttemptsRef.current += 1;
      if (contextRecoveryAttemptsRef.current <= 2) {
        setIsContextLost(false);
        setCanvasKey((k) => k + 1);
      } else {
        handleSceneError(new Error('WebGL context could not be restored.'));
      }
    }, 900);
    return () => {
      if (contextLostTimerRef.current !== null) {
        window.clearTimeout(contextLostTimerRef.current);
        contextLostTimerRef.current = null;
      }
    };
  }, [isContextLost, isPageVisible, isActive, hasWebGLError, handleSceneError]);

  const localAppearance = useMemo(
    () => sanitizeCharacterAppearance(profile?.avatarAppearance),
    [profile?.avatarAppearance]
  );
  const publicAppearance = useMemo(
    () =>
      (profile?.shareDisplayName ?? true)
        ? localAppearance
        : DEFAULT_CHARACTER_APPEARANCE,
    [profile?.shareDisplayName, localAppearance]
  );
  const moodMeta = getMoodMeta(localAppearance.expression);

  const publicDisplayName =
    (profile?.shareDisplayName ?? true)
      ? profile?.displayName || 'Student'
      : 'Anonymous Student';
  const publicAvatarColor =
    (profile?.shareDisplayName ?? true)
      ? profile?.avatarColor || '#10b981'
      : '#64748b';

  // Supabase can replace the auth user object when refreshing an access token.
  // The identity stays the same, so keep the Realtime presence client mounted across
  // token refreshes instead of running its cleanup (which intentionally releases a seat).
  const authUserId = user?.id ?? null;

  useEffect(() => {
    if (prevAuthUserIdRef.current !== undefined && prevAuthUserIdRef.current !== authUserId) {
      pendingReservationDeskRef.current = null;
      leavingDeskRef.current = null;
      seatIntentSeqRef.current += 1;
      enteredAtRef.current = Date.now();
      suppressInitialCampusSeatRef.current = Boolean(onCampusRef.current);
      setSelectedDesk(null);
      setIsDoorOpen(false);
      setDeskStudyMode('book');
      playerPositionRef.current.set(
        ...(onCampusRef.current ? LIBRARY_CAMPUS_ENTRY_POS : ([0, 0, 0.2] as const))
      );
      playerRotationRef.current = 0;
    }
    prevAuthUserIdRef.current = authUserId;
  }, [authUserId]);

  useEffect(() => {
    if (!isRealtimeEligible || !authUserId) {
      setRemoteOccupants([]);
      setRemoteAvatars([]);
      setRealtimeStatus('disconnected');
      // Do not stand the local avatar up just because the browser briefly reports
      // offline. The Supabase lease is reconciled when the connection returns.
      if (profile?.leaderboardOptIn === false) setSelectedDesk(null);
      return;
    }

    const client = new LibraryPresenceClient();
    presenceRef.current = client;
    const disconnect = client.connect(
      authUserId,
      (occupants) => {
        setRemoteOccupants(occupants);
        const ownDesk = occupants.find((occupant) => occupant.isSelf);

        // Don't let an older Realtime fetch overwrite an optimistic seat change.
        const pendingDesk = pendingReservationDeskRef.current;
        if (pendingDesk !== null) {
          if (ownDesk?.deskIndex === pendingDesk) pendingReservationDeskRef.current = null;
          return;
        }

        // Entering the Study Library through the Campus front door always begins standing:
        // ignore and release any leftover DB seat row instead of snapping onto a desk.
        if (suppressInitialCampusSeatRef.current && selectedDeskRef.current === null) {
          suppressInitialCampusSeatRef.current = false;
          if (ownDesk) {
            leavingDeskRef.current = ownDesk.deskIndex;
            void client.leaveDesk(ownDesk.deskIndex);
            return;
          }
        }

        // While releasing, ignore stale snapshots that still contain the old seat.
        const leavingDesk = leavingDeskRef.current;
        if (leavingDesk !== null) {
          if (ownDesk?.deskIndex === leavingDesk) return;
          leavingDeskRef.current = null;
        }

        // Never stand the character up from an intermediate snapshot while a reservation
        // is held locally (e.g. during tab-resume lease renewal or network hiccup).
        // Real lease loss is handled exclusively via onLeaseLost below.
        if (!ownDesk && client.hasActiveReservation()) {
          return;
        }
        // Similarly, if the user clicked Stand Up locally and has not initiated a new
        // reservation, never let an un-cleared DB row automatically sit them back down.
        if (ownDesk && selectedDeskRef.current === null && !client.hasActiveReservation()) {
          return;
        }

        if (ownDesk && selectedDeskRef.current === null) {
          setDeskStudyMode(ownDesk.studyMode);
        }
        setSelectedDesk(ownDesk ? ownDesk.deskIndex : null);
      },
      setRealtimeStatus,
      () => {
        // Ignore stale snapshots that still contain the seat after the lease is
        // genuinely lost; otherwise the old row can make the avatar sit again.
        const lostDesk = selectedDeskRef.current;
        if (lostDesk !== null) leavingDeskRef.current = lostDesk;
        setSelectedDesk(null);
        setDeskError('Your desk reservation expired or was taken while disconnected. Please choose another free desk.');
      },
      setRemoteAvatars
    );

    return () => {
      disconnect();
      presenceRef.current = null;
    };
  }, [isRealtimeEligible, authUserId, profile?.leaderboardOptIn]);

  const buildDeskPayload = (deskIndex: number, modeOverride?: StudyMode) => {
    const shareTopic = profile?.shareSubjectTopic ?? false;
    const shareLive = profile?.shareLiveStatus ?? false;
    const shareTimer = profile?.shareStudyTimer ?? true;
    const shareWeekly = profile?.shareWeeklyStats ?? false;
    const shareMonthly = profile?.shareMonthlyStats ?? false;
    const shareAnyStats = shareWeekly || shareMonthly;
    const lastResume = currentSession?.resumeTimestamps.length
      ? currentSession.resumeTimestamps[currentSession.resumeTimestamps.length - 1]
      : currentSession?.startTime ?? null;
    return {
      userId,
      displayName: publicDisplayName,
      avatarColor: publicAvatarColor,
      avatarAppearance: publicAppearance,
      deskIndex,
      studyMode: modeOverride ?? deskStudyMode,
      className: profile?.shareProfileDetails ? profile?.className || '' : '',
      academicYear: profile?.shareProfileDetails ? profile?.academicYear || '' : '',
      institutionName: profile?.shareProfileDetails ? profile?.institutionName || '' : '',
      courseName: profile?.shareProfileDetails ? profile?.courseName || '' : '',
      profileBio: profile?.shareProfileDetails ? profile?.profileBio || '' : '',
      shareDisplayName: profile?.shareDisplayName ?? true,
      shareProfileDetails: Boolean(profile?.shareProfileDetails),
      shareLiveStatus: shareLive,
      shareStudyTimer: shareTimer,
      shareStudyStats: shareAnyStats,
      shareWeeklyStats: shareWeekly,
      shareMonthlyStats: shareMonthly,
      shareSubjectBreakdown: Boolean(profile?.shareSubjectBreakdown && shareAnyStats),
      shareTopicBreakdown: Boolean(profile?.shareTopicBreakdown && shareAnyStats),
      subject: shareTopic && currentSession ? currentSession.subject : '',
      topic: shareTopic && currentSession ? currentSession.topic : '',
      isStudying: shareLive && currentSession?.status === 'active',
      isPaused: shareLive && currentSession?.status === 'paused',
      accumulatedMs: shareTimer ? currentSession?.totalActiveDuration || 0 : 0,
      lastResumeAt: shareTimer && currentSession?.status === 'active' ? lastResume : null,
      joinedAt: Date.now(),
      lastHeartbeat: Date.now(),
    };
  };

  const publishAvatar = useCallback(
    (x: number, z: number, rotationY: number, isMoving: boolean, force = false) => {
      if (!isRealtimeEligible || !user || !presenceRef.current) return;
      const shareLive = Boolean(profile?.shareLiveStatus);
      presenceRef.current.publishAvatarState(
        {
          userId: user.id,
          displayName: publicDisplayName,
          avatarColor: publicAvatarColor,
          avatarAppearance: publicAppearance,
          x,
          z,
          rotationY,
          isMoving,
          deskIndex: selectedDesk,
          studyMode: deskStudyMode,
          isStudying: shareLive && currentSession?.status === 'active',
          isPaused: shareLive && currentSession?.status === 'paused',
          doorOpen: isDoorOpen,
        },
        force
      );
    },
    [
      isRealtimeEligible,
      user,
      publicDisplayName,
      publicAvatarColor,
      publicAppearance,
      selectedDesk,
      deskStudyMode,
      isDoorOpen,
      profile?.shareLiveStatus,
      currentSession?.status,
    ]
  );

  const roomBoundsRef = useRef<RoomBounds>(getRoomBounds(8));

  const handlePlayerMove = useCallback(
    (x: number, z: number, rotY: number, moving: boolean) => {
      if (onCampus && shouldExitLibraryViaGate(x, z, roomBoundsRef.current)) {
        onCampus();
        return;
      }
      if (isDoorOpen && z > -0.8) {
        setIsDoorOpen(false);
      }
      publishAvatar(x, z, rotY, moving, false);
    },
    [publishAvatar, onCampus, isDoorOpen]
  );

  useEffect(() => {
    if (!isRealtimeEligible || !user) return;
    publishAvatar(
      playerPositionRef.current.x,
      playerPositionRef.current.z,
      playerRotationRef.current,
      false,
      true
    );
  }, [isRealtimeEligible, user, publishAvatar]);

  const currentSessionLastResume = currentSession?.resumeTimestamps?.length
    ? currentSession.resumeTimestamps[currentSession.resumeTimestamps.length - 1]
    : currentSession?.startTime ?? null;

  useEffect(() => {
    if (!isRealtimeEligible || selectedDesk === null || !presenceRef.current) return;
    // Do not overwrite an existing seated server timer with 00:00 while initial cloud
    // study sessions are still being pulled onto this browser/device.
    if (!currentSession && syncStatus === 'syncing' && pendingReservationDeskRef.current === null) {
      return;
    }
    const payload = buildDeskPayload(selectedDesk);
    void presenceRef.current.syncCurrentSessionState({
      displayName: payload.displayName,
      avatarColor: payload.avatarColor,
      avatarAppearance: payload.avatarAppearance,
      studyMode: payload.studyMode,
      subject: payload.subject,
      topic: payload.topic,
      className: payload.className,
      academicYear: payload.academicYear,
      institutionName: payload.institutionName,
      courseName: payload.courseName,
      profileBio: payload.profileBio,
      shareDisplayName: payload.shareDisplayName,
      shareProfileDetails: payload.shareProfileDetails,
      shareLiveStatus: payload.shareLiveStatus,
      shareStudyTimer: payload.shareStudyTimer,
      shareStudyStats: payload.shareStudyStats,
      shareWeeklyStats: payload.shareWeeklyStats,
      shareMonthlyStats: payload.shareMonthlyStats,
      shareSubjectBreakdown: payload.shareSubjectBreakdown,
      shareTopicBreakdown: payload.shareTopicBreakdown,
      isStudying: payload.isStudying,
      isPaused: payload.isPaused,
      accumulatedMs: payload.accumulatedMs,
      lastResumeAt: payload.lastResumeAt,
    });
  }, [
    isRealtimeEligible,
    selectedDesk,
    deskStudyMode,
    syncStatus,
    profile?.displayName,
    profile?.avatarColor,
    profile?.avatarAppearance,
    profile?.shareDisplayName,
    profile?.shareSubjectTopic,
    profile?.shareLiveStatus,
    profile?.shareStudyTimer,
    profile?.shareProfileDetails,
    profile?.shareWeeklyStats,
    profile?.shareMonthlyStats,
    profile?.shareSubjectBreakdown,
    profile?.shareTopicBreakdown,
    profile?.className,
    profile?.academicYear,
    profile?.institutionName,
    profile?.courseName,
    profile?.profileBio,
    profile?.syncStatus,
    currentSession?.id,
    currentSession?.status,
    currentSession?.subject,
    currentSession?.topic,
    currentSession?.totalActiveDuration,
    currentSession?.startTime,
    currentSessionLastResume,
  ]);

  const occupantsByDesk = useMemo(() => {
    const map = new Map<number, LibraryOccupant>();
    if (isRealtimeEligible) {
      for (const occ of remoteOccupants) {
        // The local seated avatar is driven by selectedDesk. Ignore stale self
        // rows while standing or while an optimistic move is in progress; otherwise
        // the room briefly renders both the seated and standing versions of us.
        if (occ.isSelf && (selectedDesk === null || occ.deskIndex !== selectedDesk)) {
          continue;
        }
        if (occ.isSelf) {
          const keepRemoteTimerWhilePulling = !currentSession && syncStatus === 'syncing';
          const lastResume =
            currentSession?.resumeTimestamps?.[currentSession.resumeTimestamps.length - 1] ??
            currentSession?.startTime ??
            null;
          const shareLive = Boolean(profile?.shareLiveStatus);
          const shareTimer = profile?.shareStudyTimer ?? true;
          const shareAnyStats = Boolean(profile?.shareWeeklyStats || profile?.shareMonthlyStats);
          map.set(occ.deskIndex, {
            ...occ,
            displayName: publicDisplayName,
            avatarColor: publicAvatarColor,
            avatarAppearance: localAppearance,
            studyMode: deskStudyMode,
            subject: currentSession?.subject || '',
            topic: currentSession?.topic || '',
            className: profile?.shareProfileDetails ? profile?.className || '' : '',
            academicYear: profile?.shareProfileDetails ? profile?.academicYear || '' : '',
            institutionName: profile?.shareProfileDetails ? profile?.institutionName || '' : '',
            courseName: profile?.shareProfileDetails ? profile?.courseName || '' : '',
            profileBio: profile?.shareProfileDetails ? profile?.profileBio || '' : '',
            shareDisplayName: profile?.shareDisplayName ?? true,
            shareProfileDetails: Boolean(profile?.shareProfileDetails),
            shareLiveStatus: shareLive,
            shareStudyTimer: shareTimer,
            shareStudyStats: shareAnyStats,
            shareWeeklyStats: Boolean(profile?.shareWeeklyStats),
            shareMonthlyStats: Boolean(profile?.shareMonthlyStats),
            shareSubjectBreakdown: Boolean(profile?.shareSubjectBreakdown && shareAnyStats),
            shareTopicBreakdown: Boolean(profile?.shareTopicBreakdown && shareAnyStats),
            isStudying: keepRemoteTimerWhilePulling ? occ.isStudying : currentSession?.status === 'active',
            isPaused: keepRemoteTimerWhilePulling ? occ.isPaused : currentSession?.status === 'paused',
            accumulatedMs: keepRemoteTimerWhilePulling ? occ.accumulatedMs : currentSession?.totalActiveDuration || 0,
            lastResumeAt: keepRemoteTimerWhilePulling
              ? occ.lastResumeAt
              : currentSession?.status === 'active'
              ? lastResume
              : null,
          });
        } else {
          map.set(occ.deskIndex, occ);
        }
      }
    } else if (showDemoPreview) {
      for (const demo of DEMO_OCCUPANTS) {
        if (demo.deskIndex !== selectedDesk) {
          map.set(
            demo.deskIndex,
            demo.isStudying && !demo.isPaused && demo.lastResumeAt === null && demoStartedAt !== null
              ? { ...demo, lastResumeAt: demoStartedAt }
              : demo
          );
        }
      }
    }

    if (selectedDesk !== null && (profile?.leaderboardOptIn ?? true) && !map.has(selectedDesk)) {
      const lastResume =
        currentSession && currentSession.resumeTimestamps.length > 0
          ? currentSession.resumeTimestamps[currentSession.resumeTimestamps.length - 1]
          : currentSession?.startTime ?? null;
      const shareLive = Boolean(profile?.shareLiveStatus);
      const shareTimer = profile?.shareStudyTimer ?? true;
      const shareAnyStats = Boolean(profile?.shareWeeklyStats || profile?.shareMonthlyStats);
      map.set(selectedDesk, {
        userId,
        displayName: publicDisplayName,
        avatarColor: publicAvatarColor,
        avatarAppearance: localAppearance,
        deskIndex: selectedDesk,
        studyMode: deskStudyMode,
        subject: currentSession?.subject || '',
        topic: currentSession?.topic || '',
        className: profile?.shareProfileDetails ? profile?.className || '' : '',
        academicYear: profile?.shareProfileDetails ? profile?.academicYear || '' : '',
        institutionName: profile?.shareProfileDetails ? profile?.institutionName || '' : '',
        courseName: profile?.shareProfileDetails ? profile?.courseName || '' : '',
        profileBio: profile?.shareProfileDetails ? profile?.profileBio || '' : '',
        shareDisplayName: profile?.shareDisplayName ?? true,
        shareProfileDetails: Boolean(profile?.shareProfileDetails),
        shareLiveStatus: shareLive,
        shareStudyTimer: shareTimer,
        shareStudyStats: shareAnyStats,
        shareWeeklyStats: Boolean(profile?.shareWeeklyStats),
        shareMonthlyStats: Boolean(profile?.shareMonthlyStats),
        shareSubjectBreakdown: Boolean(profile?.shareSubjectBreakdown && shareAnyStats),
        shareTopicBreakdown: Boolean(profile?.shareTopicBreakdown && shareAnyStats),
        isStudying: currentSession?.status === 'active',
        isPaused: currentSession?.status === 'paused',
        accumulatedMs: currentSession?.totalActiveDuration || 0,
        lastResumeAt: currentSession?.status === 'active' ? lastResume : null,
        joinedAt: Date.now(),
        lastHeartbeat: Date.now(),
        isSelf: true,
        isDemo: false,
      });
    }
    return map;
  }, [
    isRealtimeEligible,
    remoteOccupants,
    showDemoPreview,
    demoStartedAt,
    selectedDesk,
    deskStudyMode,
    profile,
    publicDisplayName,
    publicAvatarColor,
    localAppearance,
    currentSession,
    syncStatus,
    userId,
  ]);

  const remoteStandingAvatars = useMemo(() => {
    if (!isRealtimeEligible) return [];
    const seatedUserIds = new Set(Array.from(occupantsByDesk.values()).map((o) => o.userId));
    return remoteAvatars.filter(
      (avatar) => avatar.deskIndex === null && !seatedUserIds.has(avatar.userId)
    );
  }, [isRealtimeEligible, remoteAvatars, occupantsByDesk]);

  useEffect(() => {
    if (!studentToInspect) return;
    const latest = Array.from(occupantsByDesk.values()).find(
      (occupant) => occupant.userId === studentToInspect.userId
    );
    if (!latest) {
      setStudentToInspect(null);
      return;
    }
    if (latest !== studentToInspect) setStudentToInspect(latest);
  }, [occupantsByDesk, studentToInspect?.userId]);

  const occupiedCount = occupantsByDesk.size;
  const highestOccupiedIndex = occupantsByDesk.size
    ? Math.max(...Array.from(occupantsByDesk.keys()))
    : -1;
  const roomSeatCount = computeRoomSeatCount(occupiedCount, highestOccupiedIndex);
  const roomDeskPositions = useMemo(() => createDeskPositions(roomSeatCount), [roomSeatCount]);
  const roomBounds = useMemo(() => getRoomBounds(roomSeatCount), [roomSeatCount]);
  roomBoundsRef.current = roomBounds;
  const freeCount = Math.max(0, roomSeatCount - occupiedCount);

  // Privacy-safe anonymous aggregate counts for the front Focus Wall:
  // - Never reveals individual students, private timers, subjects, or session IDs.
  // - Includes only consented shared occupant timers + current user's own local today study time.
  const communityActiveCount = useMemo(() => {
    const seatedRealCount = Array.from(occupantsByDesk.values()).filter((o) => !o.isDemo).length;
    const standingRealCount = remoteStandingAvatars.length + (selectedDesk === null ? 1 : 0);
    return Math.max(1, seatedRealCount + standingRealCount);
  }, [occupantsByDesk, remoteStandingAvatars.length, selectedDesk]);

  const communityStudyHours = useMemo(() => {
    const todayKey = getTodayLocalKey(new Date(nowMs));
    let totalMs = 0;
    for (const s of sessions) {
      if (currentSession && s.id === currentSession.id) continue;
      if (toLocalDateKey(s.startTime) === todayKey) {
        totalMs += s.totalActiveDuration || 0;
      }
    }
    if (currentSession && toLocalDateKey(currentSession.startTime) === todayKey) {
      totalMs += calculateLiveElapsed(currentSession, nowMs);
    }
    for (const occ of occupantsByDesk.values()) {
      if (!occ.isSelf && !occ.isDemo && occ.shareStudyTimer) {
        totalMs += computeOccupantDuration(occ, nowMs);
      }
    }
    return Math.round((totalMs / 3_600_000) * 10) / 10;
  }, [sessions, currentSession, occupantsByDesk, nowMs]);
  const use2DFallback = hasWebGLError || Boolean(profile?.disable3D);
  const explicitReducedGraphics = Boolean(profile?.reducedGraphics);
  const reducedGraphics = explicitReducedGraphics || roomSeatCount > 64;
  const useReducedCanvasQuality = reducedGraphics;
  const cameraFov = deviceProfile.isPortrait && deviceProfile.isSmallScreen ? 62 : 56;
  const effectivePadMode =
    controlPreference === 'auto' ? deviceProfile.recommendedControlMode : controlPreference;
  const isCompactViewport = deviceProfile.isSmallScreen || deviceProfile.isTouchDevice;
  const isCompactLandscape =
    !deviceProfile.isPortrait && viewportSize.height <= 500;
  const joystickSize = deviceProfile.isPortrait && viewportSize.width < 430 ? 104 : 122;

  const occupantsRef = useRef(occupantsByDesk);
  occupantsRef.current = occupantsByDesk;

  const buildDeskPayloadRef = useRef(buildDeskPayload);
  buildDeskPayloadRef.current = buildDeskPayload;

  const handleSelectDesk = useCallback(
    async (deskIdx: number, fromCanvas = false) => {
      if (fromCanvas && cameraControls.didDragRef.current) {
        cameraControls.didDragRef.current = false;
        return;
      }
      if (onCampusRef.current && Date.now() - enteredAtRef.current < 450) {
        return;
      }
      suppressInitialCampusSeatRef.current = false;
      if (isReservingDesk) return;
      if (!Number.isInteger(deskIdx) || deskIdx < 0 || deskIdx >= roomSeatCount) {
        setDeskError('That seat is outside the current library capacity. Please refresh the seat list.');
        return;
      }
      setDeskError(null);
      if (selectedDesk === deskIdx) return;
      const occupant =
        remoteOccupants.find((entry) => entry.deskIndex === deskIdx) ??
        (showDemoPreview ? DEMO_OCCUPANTS.find((entry) => entry.deskIndex === deskIdx) : undefined);
      if (occupant && !occupant.isSelf) {
        setDeskError(`Desk ${deskIdx + 1} is currently occupied.`);
        return;
      }

      if (isRealtimeEligible) {
        const client = presenceRef.current;
        if (!client) {
          setDeskError('The shared library is still connecting. Please try again.');
          return;
        }

        // Optimistically move the local character into the seated pose. If Supabase
        // rejects the reservation (for example, another student won the race), roll
        // back to the previously selected desk.
        const previousDesk = selectedDesk;
        const previousStudyMode = deskStudyMode;
        const seatSeq = ++seatIntentSeqRef.current;
        leavingDeskRef.current = null;
        pendingReservationDeskRef.current = deskIdx;
        setSelectedDesk(deskIdx);
        setDeskStudyMode('book');
        setNearbyDesk(null);
        setIsSprinting(false);
        movementRef.current.keys.clear();
        movementRef.current.touch.clear();
        movementRef.current.joystick = { x: 0, y: 0, magnitude: 0 };
        movementRef.current.sprint = false;
        movementRef.current.intensity = 0;
        setIsReservingDesk(true);

        try {
          const initialPayload = buildDeskPayloadRef.current(deskIdx, 'book');
          const result = await client.occupyDesk(initialPayload);
          if (seatIntentSeqRef.current !== seatSeq) {
            // The player stood up or switched seats while reserve_library_desk was in flight.
            return;
          }
          pendingReservationDeskRef.current = null;
          if (result.acquired) {
            setSelectedDesk(deskIdx);
            const latestPayload = buildDeskPayloadRef.current(deskIdx, deskStudyModeRef.current);
            const changedWhileReserving =
              latestPayload.studyMode !== initialPayload.studyMode ||
              latestPayload.subject !== initialPayload.subject ||
              latestPayload.topic !== initialPayload.topic ||
              latestPayload.isStudying !== initialPayload.isStudying ||
              latestPayload.isPaused !== initialPayload.isPaused ||
              latestPayload.accumulatedMs !== initialPayload.accumulatedMs ||
              latestPayload.lastResumeAt !== initialPayload.lastResumeAt ||
              latestPayload.shareStudyTimer !== initialPayload.shareStudyTimer;
            if (changedWhileReserving) {
              void client.syncCurrentSessionState({
                displayName: latestPayload.displayName,
                avatarColor: latestPayload.avatarColor,
                avatarAppearance: latestPayload.avatarAppearance,
                studyMode: latestPayload.studyMode,
                subject: latestPayload.subject,
                topic: latestPayload.topic,
                className: latestPayload.className,
                academicYear: latestPayload.academicYear,
                institutionName: latestPayload.institutionName,
                courseName: latestPayload.courseName,
                profileBio: latestPayload.profileBio,
                shareDisplayName: latestPayload.shareDisplayName,
                shareProfileDetails: latestPayload.shareProfileDetails,
                shareLiveStatus: latestPayload.shareLiveStatus,
                shareStudyTimer: latestPayload.shareStudyTimer,
                shareStudyStats: latestPayload.shareStudyStats,
                shareWeeklyStats: latestPayload.shareWeeklyStats,
                shareMonthlyStats: latestPayload.shareMonthlyStats,
                shareSubjectBreakdown: latestPayload.shareSubjectBreakdown,
                shareTopicBreakdown: latestPayload.shareTopicBreakdown,
                isStudying: latestPayload.isStudying,
                isPaused: latestPayload.isPaused,
                accumulatedMs: latestPayload.accumulatedMs,
                lastResumeAt: latestPayload.lastResumeAt,
              });
            }
          } else {
            setSelectedDesk(previousDesk);
            setDeskStudyMode(previousStudyMode);
            setDeskError(result.error || 'This desk could not be reserved.');
          }
        } catch (error) {
          if (seatIntentSeqRef.current !== seatSeq) return;
          pendingReservationDeskRef.current = null;
          setSelectedDesk(previousDesk);
          setDeskStudyMode(previousStudyMode);
          setDeskError(error instanceof Error ? error.message : 'Desk reservation failed.');
        } finally {
          if (seatIntentSeqRef.current === seatSeq) {
            setIsReservingDesk(false);
          }
        }
        return;
      }

      if (profile?.leaderboardOptIn === false) {
        setDeskError('Enable shared library visibility in Account Settings to take a desk.');
        return;
      }
      seatIntentSeqRef.current += 1;
      leavingDeskRef.current = null;
      setSelectedDesk(deskIdx);
      setIsDoorOpen(false);
      setDeskStudyMode('book');
      setNearbyDesk(null);
      setIsSprinting(false);
      movementRef.current.keys.clear();
      movementRef.current.touch.clear();
      movementRef.current.joystick = { x: 0, y: 0, magnitude: 0 };
      movementRef.current.sprint = false;
      movementRef.current.intensity = 0;
    },
    [isReservingDesk, roomSeatCount, selectedDesk, deskStudyMode, remoteOccupants, showDemoPreview, isRealtimeEligible, profile?.leaderboardOptIn]
  );

  const handleSelectDeskFromCanvas = useCallback(
    (idx: number) => {
      void handleSelectDesk(idx, true);
    },
    [handleSelectDesk]
  );

  const handleInspectDeskFromCanvas = useCallback((idx: number) => {
    if (cameraControls.didDragRef.current) {
      cameraControls.didDragRef.current = false;
      return;
    }
    const occ = occupantsRef.current.get(idx);
    if (occ && !occ.isSelf && !occ.isDemo) {
      setStudentToInspect(occ);
    }
  }, []);

  const leaveDeskRef = useRef<() => void>(() => {});

  // Keyboard 'E' key interaction (sit/open door) and 'R' key (stand up from desk)
  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
      ) {
        return;
      }
      if (event.code === 'KeyE') {
        if (onCampusRef.current && Date.now() - enteredAtRef.current < 450) {
          return;
        }
        if (selectedDesk === null && nearbyDesk !== null) {
          event.preventDefault();
          void handleSelectDesk(nearbyDesk, false);
        } else if (selectedDesk === null && nearEntranceDoor) {
          event.preventDefault();
          setIsDoorOpen((prev) => !prev);
        }
      } else if (event.code === 'KeyR' && selectedDesk !== null && !showAvatarStudio && !showCameraSettings) {
        event.preventDefault();
        leaveDeskRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isActive, selectedDesk, nearbyDesk, nearEntranceDoor, showAvatarStudio, showCameraSettings, handleSelectDesk]);

  const handleAutoOpenDoor = useCallback(() => {
    setIsDoorOpen(true);
  }, []);

  const handleExitViaDoor = useCallback(() => {
    if (!onCampus) return;
    if (!isDoorOpen) {
      setIsDoorOpen(true);
      if (doorExitTimerRef.current !== null) window.clearTimeout(doorExitTimerRef.current);
      doorExitTimerRef.current = window.setTimeout(() => {
        doorExitTimerRef.current = null;
        onCampus();
      }, 220);
      return;
    }
    onCampus();
  }, [isDoorOpen, onCampus]);

  const handleLeaveDesk = async () => {
    const leavingDesk = selectedDesk;
    const leaveSeq = ++seatIntentSeqRef.current;
    setDeskError(null);
    if (leavingDesk !== null) leavingDeskRef.current = leavingDesk;
    setSelectedDesk(null);
    setDeskStudyMode('book');
    setNearbyDesk(null);
    setIsSprinting(false);
    movementRef.current.keys.clear();
    movementRef.current.touch.clear();
    movementRef.current.joystick = { x: 0, y: 0, magnitude: 0 };
    movementRef.current.sprint = false;
    movementRef.current.intensity = 0;
    if (leavingDesk !== null) {
      const desk = roomDeskPositions[leavingDesk];
      if (desk) {
        const [sx, sy, sz] = findSafeStandPosition(desk, roomDeskPositions, roomBounds);
        playerPositionRef.current.set(sx, sy, sz);
      }
    }

    const shareLive = Boolean(profile?.shareLiveStatus);
    const standSnapshot: StandAvatarSnapshot = {
      displayName: publicDisplayName,
      avatarColor: publicAvatarColor,
      avatarAppearance: publicAppearance,
      x: playerPositionRef.current.x,
      z: playerPositionRef.current.z,
      rotationY: playerRotationRef.current,
      studyMode: 'book',
      isStudying: shareLive && currentSession?.status === 'active',
      isPaused: shareLive && currentSession?.status === 'paused',
    };

    if (presenceRef.current && user && isRealtimeEligible) {
      presenceRef.current.publishAvatarState(
        {
          userId: user.id,
          ...standSnapshot,
          isMoving: false,
          deskIndex: null,
        },
        true
      );
    }

    pendingReservationDeskRef.current = null;
    setIsReservingDesk(false);
    if (presenceRef.current && leavingDesk !== null) {
      const released = await presenceRef.current.leaveDesk(leavingDesk, standSnapshot);
      if (!released && seatIntentSeqRef.current === leaveSeq) {
        // Keep the player standing and walking locally instead of trapping them back in the desk.
        setDeskError('Desk release is syncing — retrying automatically.');
        const clientRef = presenceRef.current;
        if (typeof navigator === 'undefined' || navigator.onLine) {
          window.setTimeout(() => {
            if (
              seatIntentSeqRef.current === leaveSeq &&
              leavingDeskRef.current === leavingDesk &&
              presenceRef.current === clientRef
            ) {
              void clientRef.leaveDesk(leavingDesk, standSnapshot);
            }
          }, 2500);
        }
      } else if (released && seatIntentSeqRef.current === leaveSeq) {
        setDeskError(null);
      }
    }
  };
  leaveDeskRef.current = () => {
    void handleLeaveDesk();
  };

  const sitAtNearbyDesk = () => {
    if (nearbyDesk !== null) void handleSelectDesk(nearbyDesk, false);
  };

  const handleTakeFreeDesk = () => {
    const freeDesks = Array.from({ length: roomSeatCount }, (_, i) => i).filter(
      (i) => !occupantsByDesk.has(i)
    );
    if (!freeDesks.length) return;
    const closest = freeDesks.reduce((best, current) => {
      const currentPos = roomDeskPositions[current];
      const bestPos = roomDeskPositions[best];
      const currentDistance = Math.hypot(
        playerPositionRef.current.x - currentPos[0],
        playerPositionRef.current.z - currentPos[2]
      );
      const bestDistance = Math.hypot(
        playerPositionRef.current.x - bestPos[0],
        playerPositionRef.current.z - bestPos[2]
      );
      return currentDistance < bestDistance ? current : best;
    }, freeDesks[0]);
    const pos = roomDeskPositions[closest];
    const [sx, sy, sz] = findSafeStandPosition(pos, roomDeskPositions, roomBounds);
    playerPositionRef.current.set(sx, sy, sz);
    void handleSelectDesk(closest, false);
  };

  const dpadButton = (direction: MoveDirection, Icon: LucideIcon, label: string, layout: string) => (
    <button
      key={direction}
      type="button"
      aria-label={label}
      className={`library-dpad-button ${layout}`}
      onPointerDown={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setMoveDirection(direction, true);
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerUp={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setMoveDirection(direction, false);
      }}
      onPointerCancel={() => setMoveDirection(direction, false)}
      onLostPointerCapture={() => setMoveDirection(direction, false)}
      onContextMenu={(event) => event.preventDefault()}
    >
      <Icon size={21} strokeWidth={2.5} />
    </button>
  );

  const presentStudents = Array.from(occupantsByDesk.values()).filter((occupant) => !occupant.isDemo);

  return (
    <div
      ref={libraryRootRef}
      className={`library-fullscreen-shell flex flex-col h-full max-w-5xl mx-auto px-4 py-4 gap-3 ${
        isFullscreen ? 'is-fullscreen' : ''
      } ${isCssFullscreen ? 'is-css-fullscreen' : ''}`}
    >
      <div
        className={`bg-white dark:bg-gray-800 rounded-xl border border-gray-100 dark:border-gray-700 shadow-sm flex flex-wrap items-center justify-between gap-2 relative shrink-0 ${
          isCompactLandscape ? 'px-2.5 py-1.5' : 'p-2.5 sm:p-3'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {!isCompactLandscape && (
            <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <BookOpen size={19} />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs sm:text-sm font-semibold text-gray-800 dark:text-gray-100">
                Shared 3D Study Library
              </span>
              {isRealtimeEligible && realtimeStatus === 'connected' ? (
                <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 font-medium">
                  <Globe size={11} /> Global • {occupiedCount}/{roomSeatCount} seated
                  {remoteStandingAvatars.length > 0 ? ` • ${remoteStandingAvatars.length} walking` : ''}
                </span>
              ) : (
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 font-medium">
                  {!isSupabaseConfigured || !user
                    ? 'Local Preview'
                    : realtimeStatus === 'error'
                    ? 'Connection Error'
                    : !isOnline
                    ? 'Offline Preview'
                    : 'Connecting...'}{' '}
                  • {freeCount} free
                </span>
              )}
            </div>
            {!isCompactLandscape && (
              <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5 truncate">
                {roomSeatCount} seats ({Math.ceil(roomSeatCount / LIBRARY_COLUMNS)} rows, max{' '}
                {MAX_LIBRARY_DESKS}) •{' '}
                {selectedDesk === null
                  ? deviceProfile.isTouchDevice
                    ? 'Joystick left • Swipe right to look'
                    : 'Walk near any side of a free desk to sit'
                  : `Seated at Desk ${selectedDesk + 1}`}
              </p>
            )}
            {profile?.leaderboardOptIn === false && (
              <p className="text-[11px] text-amber-600 dark:text-amber-400 flex items-center gap-1 mt-0.5">
                <EyeOff size={11} /> Library presence is turned off in Account Settings
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => {
              setShowAvatarStudio((prev) => !prev);
              setShowCameraSettings(false);
            }}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border inline-flex items-center gap-1.5 transition ${
              showAvatarStudio
                ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300'
                : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700'
            }`}
            aria-expanded={showAvatarStudio}
            aria-label="Mood expression and character customization"
            title="Change facial mood (Happy, Tough, Focused...) and character look"
          >
            <span>{moodMeta.badge}</span>
            <span className="hidden sm:inline">{moodMeta.shortLabel}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setShowCameraSettings((prev) => !prev);
              setShowAvatarStudio(false);
            }}
            className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 inline-flex items-center gap-1.5"
            aria-expanded={showCameraSettings}
            aria-label="Controls and camera settings"
            title="Touch controls, HUD visibility, and camera settings"
          >
            <SlidersHorizontal size={13} />
            <span className="hidden sm:inline">Controls</span>
          </button>
          <button
            type="button"
            onClick={resetCameraView}
            className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 inline-flex items-center gap-1.5"
            aria-label="Reset camera view"
            title="Reset camera view"
          >
            <RotateCcw size={13} />
            <span className="hidden sm:inline">Reset View</span>
          </button>
          <button
            type="button"
            onClick={() => void toggleLibraryFullscreen()}
            className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 inline-flex items-center gap-1.5"
            aria-label={isFullscreen ? 'Exit library fullscreen' : 'Enter library fullscreen'}
            title={isFullscreen ? 'Exit fullscreen (Esc)' : 'Open library fullscreen'}
          >
            {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            <span className={isCompactViewport ? 'sr-only sm:not-sr-only' : ''}>
              {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            </span>
          </button>
          {onCampus && selectedDesk === null && !isReservingDesk && (
            <button type="button" onClick={onCampus}
              className="px-3 py-2 rounded-lg text-xs font-bold bg-emerald-700 text-white">
              Campus
            </button>
          )}
          {onExitToApp && !isFullscreen && (
            <button
              type="button"
              onClick={onExitToApp}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700"
            >
              Timer
            </button>
          )}
          {!isRealtimeEligible && !isCompactLandscape && (
            <button
              type="button"
              onClick={() =>
                setShowDemoPreview((prev) => {
                  const next = !prev;
                  setDemoStartedAt(next ? Date.now() : null);
                  return next;
                })
              }
              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition inline-flex items-center gap-1 ${
                showDemoPreview
                  ? 'border-amber-400 bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300'
                  : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300'
              }`}
            >
              <Sparkles size={13} />
              <span className="hidden sm:inline">{showDemoPreview ? 'Hide Demo' : 'Demo Preview'}</span>
            </button>
          )}
          {selectedDesk !== null ? (
            <button
              key="leave-desk-btn"
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                void handleLeaveDesk();
              }}
              disabled={isReservingDesk}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 hover:bg-red-100 inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <LeaveIcon size={13} /> {isCompactLandscape ? `Stand (${selectedDesk + 1})` : `Leave Desk ${selectedDesk + 1} (R)`}
            </button>
          ) : (
            <button
              key="take-free-desk-btn"
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                handleTakeFreeDesk();
              }}
              disabled={freeCount === 0 || isReservingDesk}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-500 hover:bg-emerald-600 text-white disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              <Armchair size={13} /> {isReservingDesk ? 'Reserving...' : isCompactLandscape ? 'Free Desk' : 'Take a Free Desk'}
            </button>
          )}
        </div>

        {showCameraSettings && (
          <div className="absolute right-3 top-full mt-2 z-30 w-72 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-3.5 shadow-xl space-y-3 text-xs">
            <div className="flex items-center justify-between font-semibold text-gray-800 dark:text-gray-100">
              <span className="inline-flex items-center gap-1.5">
                <Gamepad2 size={14} className="text-emerald-600" /> Controls & Camera
              </span>
              <button
                type="button"
                onClick={() => setShowCameraSettings(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                Done
              </button>
            </div>

            <div className="space-y-1.5">
              <span className="block text-gray-600 dark:text-gray-300 font-medium">
                On-screen movement pad
              </span>
              <div className="grid grid-cols-4 gap-1">
                {(['auto', 'joystick', 'dpad', 'hidden'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={controlPreference === mode}
                    onClick={() => setControlPreference(mode)}
                    className={`py-1.5 rounded-lg text-[11px] font-semibold capitalize border transition ${
                      controlPreference === mode
                        ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300'
                        : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300'
                    }`}
                  >
                    {mode === 'dpad' ? 'D-Pad' : mode === 'hidden' ? 'Off' : mode}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-gray-600 dark:text-gray-300 font-medium">
                Show action overlay buttons
              </span>
              <button
                type="button"
                aria-pressed={showHudOverlay}
                onClick={() => setShowHudOverlay((prev) => !prev)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                  showHudOverlay
                    ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300'
                    : 'border-gray-200 dark:border-gray-700 text-gray-500'
                }`}
              >
                {showHudOverlay ? 'Visible' : 'Hidden'}
              </button>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-gray-600 dark:text-gray-300 font-medium">
                Share my study timer
              </span>
              <button
                type="button"
                aria-pressed={profile?.shareStudyTimer ?? true}
                onClick={() =>
                  void updateProfile({ shareStudyTimer: !(profile?.shareStudyTimer ?? true) })
                }
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                  (profile?.shareStudyTimer ?? true)
                    ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300'
                    : 'border-gray-200 dark:border-gray-700 text-gray-500'
                }`}
              >
                {(profile?.shareStudyTimer ?? true) ? 'Public' : 'Hidden'}
              </button>
            </div>

            <label className="block space-y-1 text-gray-600 dark:text-gray-300">
              <div className="flex justify-between">
                <span>Orbit & zoom sensitivity</span>
                <span className="font-mono">{cameraSensitivity.toFixed(1)}×</span>
              </div>
              <input
                type="range"
                min={0.4}
                max={2.0}
                step={0.1}
                value={cameraSensitivity}
                onChange={(e) => setCameraSensitivity(Number(e.target.value))}
                className="w-full accent-emerald-500"
              />
            </label>
            <label className="block space-y-1 text-gray-600 dark:text-gray-300">
              <div className="flex justify-between">
                <span>Max zoom distance</span>
                <span className="font-mono">{maxZoomOut.toFixed(1)}m</span>
              </div>
              <input
                type="range"
                min={4.5}
                max={10.0}
                step={0.5}
                value={maxZoomOut}
                onChange={(e) => setMaxZoomOut(Number(e.target.value))}
                className="w-full accent-emerald-500"
              />
            </label>
            <div className="text-[11px] text-gray-500 dark:text-gray-400 border-t border-gray-100 dark:border-gray-800 pt-2">
              Quality profile: {explicitReducedGraphics ? 'Battery Saver' : roomSeatCount > 64 ? 'High-Capacity Adaptive' : 'High Quality (HD)'}
            </div>
          </div>
        )}

        {showAvatarStudio && (
          <div
            data-testid="avatar-studio-popover"
            className="absolute right-3 top-full mt-2 z-40 w-[min(92vw,360px)] max-h-[75vh] overflow-y-auto rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-3.5 shadow-2xl space-y-3 text-xs"
          >
            <div className="flex items-center justify-between font-semibold text-gray-800 dark:text-gray-100">
              <span>Mood & Character Studio</span>
              <button
                type="button"
                onClick={() => setShowAvatarStudio(false)}
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
              >
                Done
              </button>
            </div>
            <div className="flex flex-wrap gap-1" role="group" aria-label="Quick mood switch">
              {MOOD_EXPRESSIONS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={localAppearance.expression === m.id}
                  onClick={() =>
                    void updateProfile({
                      avatarAppearance: { ...localAppearance, expression: m.id as MoodExpression },
                    })
                  }
                  className={`px-2 py-1 rounded-full text-[11px] font-semibold border transition inline-flex items-center gap-1 ${
                    localAppearance.expression === m.id
                      ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300'
                      : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300'
                  }`}
                >
                  <span>{m.badge}</span>
                  <span>{m.shortLabel}</span>
                </button>
              ))}
            </div>
            <CharacterCustomizer
              compact
              appearance={localAppearance}
              avatarColor={profile?.avatarColor || '#10b981'}
              onChangeAppearance={(nextAppearance) =>
                void updateProfile({ avatarAppearance: nextAppearance })
              }
              onChangeAvatarColor={(color) => void updateProfile({ avatarColor: color })}
            />
          </div>
        )}
      </div>

      {!isRealtimeEligible && !isCompactLandscape && (
        <div
          role="status"
          className="px-3 py-1.5 rounded-lg bg-sky-50 dark:bg-sky-900/20 border border-sky-200 dark:border-sky-800 text-xs text-sky-800 dark:text-sky-200 shrink-0"
        >
          {!isSupabaseConfigured
            ? 'Local preview mode only (Supabase not configured). Configure VITE_SUPABASE_URL & VITE_SUPABASE_PUBLISHABLE_KEY (or the legacy VITE_SUPABASE_ANON_KEY) on a public HTTPS deployment for global multiplayer.'
            : !user
            ? 'Local preview mode (Guest). Sign in with a cloud account to join students worldwide in the shared library.'
            : !isOnline
            ? 'Offline local preview. Reconnect to join global multiplayer and sync your desk.'
            : 'Library visibility is disabled in your Privacy Settings. Enable "Show my presence" to join global multiplayer.'}
        </div>
      )}

      {isRealtimeEligible && realtimeStatus === 'error' && (
        <div
          role="status"
          className="px-3 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 shrink-0"
        >
          Shared-room Realtime connection interrupted. Reconnecting automatically…
        </div>
      )}

      {roomSeatCount >= MAX_LIBRARY_DESKS && freeCount === 0 && (
        <div
          role="status"
          className="px-3 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 shrink-0"
        >
          This room has reached its {MAX_LIBRARY_DESKS}-seat limit.
        </div>
      )}

      {deskError && (
        <div
          role="alert"
          className="px-3 py-1.5 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300 shrink-0"
        >
          {deskError}
        </div>
      )}

      {fullscreenError && (
        <div
          role="status"
          className="px-3 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 shrink-0"
        >
          {fullscreenError}
        </div>
      )}

      {!isRealtimeEligible && showDemoPreview && (
        <div className="px-3 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 shrink-0">
          <strong>Local Demo Preview:</strong> Showing simulated students locally. These are not real remote users.
        </div>
      )}

      {use2DFallback ? (
        <div className="flex-1 bg-white dark:bg-gray-800 rounded-xl border border-gray-100 dark:border-gray-700 p-4 overflow-y-auto">
          <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400 mb-4 flex-wrap">
            <MonitorOff size={14} />
            <span>
              {sceneError
                ? `The 3D scene stopped safely (${sceneError}). Showing the lightweight 2D desk grid.`
                : hasWebGLError
                ? 'WebGL is unavailable on this device — showing lightweight 2D desk grid.'
                : '2D library mode enabled in preferences.'}
            </span>
            {(sceneError || hasWebGLError) && !profile?.disable3D && (
              <button
                type="button"
                onClick={retry3D}
                className="ml-auto rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-900/30 dark:text-amber-200"
              >
                Retry 3D
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {Array.from({ length: roomSeatCount }, (_, idx) => {
              const occ = occupantsByDesk.get(idx);
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    if (occ && !occ.isSelf && !occ.isDemo) setStudentToInspect(occ);
                    else if (!occ) void handleSelectDesk(idx);
                  }}
                  className={`p-3 rounded-xl border text-left transition ${
                    occ
                      ? occ.isSelf
                        ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-900/20'
                        : 'border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900/40 hover:border-emerald-300'
                      : 'border-dashed border-gray-300 dark:border-gray-600 hover:border-emerald-400'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-medium text-gray-500">Desk {idx + 1}</span>
                    {occ ? (
                      <span className="w-3 h-3 rounded-full" style={{ backgroundColor: occ.avatarColor }} />
                    ) : (
                      <span className="text-[11px] text-emerald-600">Free</span>
                    )}
                  </div>
                  {occ ? (
                    <>
                      <p className="text-sm font-semibold text-gray-800 dark:text-gray-100 truncate">
                        {occ.isSelf ? `${occ.displayName} (You)` : occ.displayName}
                      </p>
                      <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate">
                        {occ.studyMode === 'lecture' ? 'Laptop (Lecture)' : 'Book'}
                        {occ.subject || occ.topic ? ` • ${formatSessionLabel(occ.subject, occ.topic)}` : ''}
                      </p>
                      {occ.shareStudyTimer ? (
                        <p className="text-xs font-mono text-emerald-600 dark:text-emerald-400 mt-1">
                          {formatTimerClock(computeOccupantDuration(occ, nowMs))}
                        </p>
                      ) : occ.shareLiveStatus ? (
                        <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-1">
                          {occ.isStudying ? 'Studying' : occ.isPaused ? 'Paused' : 'In library'}
                        </p>
                      ) : (
                        <p className="text-xs text-gray-400 mt-1">Status private</p>
                      )}
                    </>
                  ) : (
                    <p className="text-xs text-gray-400 mt-2">Tap to occupy</p>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div
          ref={stageRef}
          className="library-scene-stage flex-1 min-h-[220px] sm:min-h-[300px] rounded-xl overflow-hidden border border-amber-100 dark:border-gray-700 relative bg-[#E7D5B9] shadow-inner"
          style={{ touchAction: 'none', cursor: 'grab' }}
          onPointerDown={cameraControls.onPointerDown}
          onPointerMove={cameraControls.onPointerMove}
          onPointerUp={cameraControls.onPointerUp}
          onPointerCancel={cameraControls.onPointerUp}
          onLostPointerCapture={cameraControls.onPointerUp}
          onContextMenu={cameraControls.onContextMenu}
        >
          {showHudOverlay && !isCompactViewport && (
            <div className="absolute top-3 left-3 z-10 bg-white/90 dark:bg-gray-800/90 backdrop-blur-sm rounded-lg px-3 py-1.5 text-xs text-gray-700 dark:text-gray-200 shadow-sm pointer-events-none">
              Right/left-drag to orbit 360° • WASD / Arrows to walk • Shift sprint • E sit/door • R stand up • Scroll / pinch to zoom
            </div>
          )}

          {showHudOverlay && deviceProfile.isTouchDevice && deviceProfile.isPortrait && !dismissedRotateHint && (
            <div
              role="status"
              data-testid="rotate-landscape-suggestion"
              className="absolute top-2.5 left-1/2 -translate-x-1/2 z-20 inline-flex items-center gap-2 rounded-full border border-amber-200/80 bg-white/92 dark:bg-gray-900/90 dark:border-gray-700 px-3 py-1 text-[11px] font-medium text-gray-700 dark:text-gray-200 shadow-sm backdrop-blur-xs whitespace-nowrap max-w-[92%]"
            >
              <Smartphone size={13} className="text-emerald-600 rotate-90 shrink-0" />
              <span className="truncate">Best in landscape • Rotate for wider view</span>
              <button
                type="button"
                aria-label="Dismiss rotate suggestion"
                onClick={() => setDismissedRotateHint(true)}
                className="text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 p-0.5"
              >
                <X size={12} />
              </button>
            </div>
          )}

          {!showHudOverlay && (
            <button
              type="button"
              onClick={() => setShowHudOverlay(true)}
              className="library-action-pill absolute bottom-3 right-3 z-20 text-[11px]"
              aria-label="Show library controls"
            >
              <Gamepad2 size={14} /> Show Controls
            </button>
          )}
          {isContextLost && (
            <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-[#E7D5B9]/85 backdrop-blur-xs text-sm font-medium text-amber-950">
              Restoring 3D Library…
            </div>
          )}
          <LibrarySceneErrorBoundary
            onError={handleSceneError}
            fallback={
              <div className="flex h-full min-h-[300px] items-center justify-center rounded-xl bg-amber-50 px-5 text-center text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-100">
                The 3D room could not start. Switching to the lightweight seat view…
              </div>
            }
          >
            <Canvas
              key={canvasKey}
              frameloop={isPageVisible && isActive && !isContextLost ? 'always' : 'never'}
              style={{ width: '100%', height: '100%', display: 'block' }}
              camera={{ position: [0, 2.01, 3.45], fov: cameraFov, near: 0.1, far: 220 }}
              dpr={useReducedCanvasQuality ? [1, 1.35] : [1, 2]}
              performance={{ min: 0.6, max: 1, debounce: 250 }}
              shadows={!useReducedCanvasQuality}
              gl={{
                antialias: !explicitReducedGraphics,
                powerPreference: explicitReducedGraphics ? 'low-power' : 'default',
                toneMapping: THREE.ACESFilmicToneMapping,
                toneMappingExposure: 1.08,
                failIfMajorPerformanceCaveat: false,
                preserveDrawingBuffer: false,
              }}
              onCreated={({ gl }) => {
                contextCleanupRef.current?.();
                const canvasEl = gl.domElement;
                const onContextLost = (event: Event) => {
                  event.preventDefault();
                  setIsContextLost(true);
                };
                const onContextRestored = () => {
                  if (contextLostTimerRef.current !== null) {
                    window.clearTimeout(contextLostTimerRef.current);
                    contextLostTimerRef.current = null;
                  }
                  contextRecoveryAttemptsRef.current = 0;
                  setIsContextLost(false);
                  setSceneError(null);
                  setHasWebGLError(false);
                };
                canvasEl.addEventListener('webglcontextlost', onContextLost);
                canvasEl.addEventListener('webglcontextrestored', onContextRestored);
                contextCleanupRef.current = () => {
                  canvasEl.removeEventListener('webglcontextlost', onContextLost);
                  canvasEl.removeEventListener('webglcontextrestored', onContextRestored);
                };
              }}
              fallback={
                <div className="flex items-center justify-center h-full px-4 text-center text-sm text-gray-500">
                  3D rendering is unavailable. Use the lightweight 2D seat view.
                </div>
              }
            >
              <LibrarySceneErrorBoundary onError={handleSceneError} fallback={null}>
                <LibraryScene
                  occupantsByDesk={occupantsByDesk}
                  remoteStandingAvatars={remoteStandingAvatars}
                  nowMs={nowMs}
                  reducedGraphics={useReducedCanvasQuality}
                  isTouchDevice={deviceProfile.isTouchDevice}
                  cameraFov={cameraFov}
                  isActive={isActive}
                  onSelectDesk={handleSelectDeskFromCanvas}
                  onInspectDesk={handleInspectDeskFromCanvas}
                  movementRef={movementRef}
                  playerPositionRef={playerPositionRef}
                  playerRotationRef={playerRotationRef}
                  cameraYawRef={cameraYawRef}
                  cameraTargetRef={cameraTargetRef}
                  maxZoomOut={maxZoomOut}
                  onCameraStateChange={onCameraStateChange}
                  selectedDesk={selectedDesk}
                  isDoorOpen={isDoorOpen}
                  onNearbyDesk={setNearbyDesk}
                  onNearEntranceChange={setNearEntranceDoor}
                  onAutoOpenDoor={handleAutoOpenDoor}
                  onPlayerMove={handlePlayerMove}
                  showPlayer={selectedDesk === null}
                  deskPositions={roomDeskPositions}
                  roomBounds={roomBounds}
                  playerColor={profile?.avatarColor || '#10b981'}
                  playerAppearance={localAppearance}
                  playerName={publicDisplayName}
                  playerDurationText={
                    hasSession && currentSession
                      ? formatTimerClock(calculateLiveElapsed(currentSession, nowMs))
                      : undefined
                  }
                  stageRef={stageRef}
                  isFullscreen={isFullscreen || isCssFullscreen}
                  communityActiveCount={communityActiveCount}
                  communityStudyHours={communityStudyHours}
                />
              </LibrarySceneErrorBoundary>
            </Canvas>
          </LibrarySceneErrorBoundary>

          {selectedDesk !== null && (
            <div
              className={`absolute z-30 pointer-events-auto ${
                deviceProfile.isPortrait && isCompactViewport
                  ? 'bottom-[6.25rem] left-2.5 right-2.5'
                  : 'bottom-3 left-3 w-[min(390px,calc(100%-1.5rem))]'
              }`}
              data-testid="library-study-timer"
              aria-label="Study timer while seated"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/70 bg-white/95 px-3 py-2.5 shadow-xl backdrop-blur-sm dark:border-gray-700 dark:bg-gray-900/95">
                <div className="flex min-w-0 items-center gap-2">
                  <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${isStudyActive ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' : 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'}`}>
                    <Clock3 size={18} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">Study timer</p>
                    <div className="flex items-baseline gap-2">
                      <span className="font-mono text-xl font-bold leading-tight tracking-tight text-gray-900 dark:text-gray-100">
                        {formatTime(hasSession ? studyElapsed : 0)}
                      </span>
                      <span className={`text-[10px] font-semibold ${isStudyActive ? 'text-emerald-600 dark:text-emerald-400' : isStudyPaused ? 'text-amber-600 dark:text-amber-400' : 'text-gray-500 dark:text-gray-400'}`}>
                        {isStudyActive ? 'Studying' : isStudyPaused ? 'Paused' : hasSession ? 'Session ready' : 'Not started'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="ml-auto flex shrink-0 items-center gap-1.5">
                  {!hasSession ? (
                    <button
                      type="button"
                      onClick={() => void startSession('', '')}
                      disabled={isStudyMutating}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
                      aria-label="Start study timer"
                    >
                      <Play size={13} fill="currentColor" /> Start
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => void (isStudyActive ? pauseSession() : resumeSession())}
                        disabled={isStudyMutating}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold shadow-sm transition disabled:cursor-not-allowed disabled:opacity-60 ${isStudyActive ? 'bg-amber-500 text-white hover:bg-amber-600' : 'bg-emerald-600 text-white hover:bg-emerald-700'}`}
                        aria-label={isStudyActive ? 'Pause study timer' : 'Resume study timer'}
                      >
                        {isStudyActive ? <Pause size={13} /> : <Play size={13} fill="currentColor" />}
                        {isStudyActive ? 'Pause' : 'Resume'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void finishSession()}
                        disabled={isStudyMutating}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2.5 py-2 text-xs font-semibold text-gray-700 shadow-sm transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
                        aria-label="Finish study session"
                        title="Finish and save this study session"
                      >
                        <Square size={12} fill="currentColor" /> Finish
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {showHudOverlay && selectedDesk === null && effectivePadMode !== 'hidden' && (
            <div className="library-hud-bottom-left">
              {effectivePadMode === 'joystick' ? (
                <VirtualJoystick
                  size={joystickSize}
                  isSprinting={isSprinting}
                  onChange={handleJoystickChange}
                />
              ) : (
                <div className="library-dpad !static" aria-label="Library movement controls">
                  {dpadButton('up', ArrowUp, 'Walk forward', 'library-dpad-up')}
                  {dpadButton('left', ArrowLeft, 'Walk left', 'library-dpad-left')}
                  <div className="library-dpad-center" aria-hidden="true">
                    MOVE
                  </div>
                  {dpadButton('right', ArrowRight, 'Walk right', 'library-dpad-right')}
                  {dpadButton('down', ArrowDown, 'Walk backward', 'library-dpad-down')}
                </div>
              )}
            </div>
          )}

          {showHudOverlay && (
            <div className="library-hud-bottom-right">
              {selectedDesk === null ? (
                <>
                  {nearbyDesk !== null ? (
                    <button
                      key="sit-nearby-btn"
                      type="button"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        sitAtNearbyDesk();
                      }}
                      disabled={isReservingDesk}
                      className="library-sit-button"
                      aria-label={`Sit at Desk ${nearbyDesk + 1}`}
                    >
                      <Armchair size={16} />
                      {isReservingDesk ? 'Reserving...' : `Sit at Desk ${nearbyDesk + 1} (E)`}
                    </button>
                  ) : nearEntranceDoor ? (
                    <div className="flex items-center gap-1.5 flex-wrap justify-end">
                      <button
                        type="button"
                        onClick={() => setIsDoorOpen((prev) => !prev)}
                        className="library-sit-button"
                        aria-label={isDoorOpen ? 'Close entrance doors' : 'Open entrance doors'}
                      >
                        <DoorOpen size={16} />
                        {isDoorOpen ? 'Close Door (E)' : 'Open Door (E)'}
                      </button>
                      {onCampus && (
                        <button
                          type="button"
                          onClick={handleExitViaDoor}
                          className="library-action-pill"
                        >
                          <LeaveIcon size={14} />
                          <span>Go to Campus</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    !isCompactViewport && (
                      <div className="library-walk-hint">
                        Walk near any side of a free desk or the front doors
                      </div>
                    )
                  )}

                  <div className="flex items-center gap-1.5 flex-wrap justify-end">
                    <button
                      type="button"
                      aria-pressed={isSprinting}
                      aria-label={isSprinting ? 'Switch to walk speed' : 'Switch to sprint speed'}
                      onClick={() => setIsSprinting((prev) => !prev)}
                      className={`library-action-pill ${isSprinting ? 'is-sprint' : ''}`}
                    >
                      <Zap size={14} />
                      <span>{isSprinting ? 'Sprint' : 'Walk'}</span>
                    </button>
                    {isCompactViewport && (
                      <button
                        type="button"
                        onClick={resetCameraView}
                        aria-label="Reset camera"
                        className="library-action-pill"
                      >
                        <RotateCcw size={14} />
                        <span>Reset</span>
                      </button>
                    )}
                  </div>
                </>
              ) : (
                isCompactViewport && (
                  <>
                    <div className="flex items-center gap-1.5 flex-wrap justify-end" role="group" aria-label="Choose your desk study setup">
                      <button
                        type="button"
                        aria-pressed={deskStudyMode === 'book'}
                        onClick={() => setDeskStudyMode('book')}
                        className={`library-action-pill ${deskStudyMode === 'book' ? 'is-active' : ''}`}
                      >
                        <BookOpen size={14} /> Book
                      </button>
                      <button
                        type="button"
                        aria-pressed={deskStudyMode === 'lecture'}
                        onClick={() => setDeskStudyMode('lecture')}
                        className={`library-action-pill ${deskStudyMode === 'lecture' ? 'is-active' : ''}`}
                      >
                        <Laptop size={14} /> Lecture
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap justify-end">
                      <button
                        type="button"
                        onClick={resetCameraView}
                        aria-label="Reset camera"
                        className="library-action-pill"
                      >
                        <RotateCcw size={14} /> Reset
                      </button>
                      <button
                        key="stand-up-btn"
                        type="button"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          void handleLeaveDesk();
                        }}
                        disabled={isReservingDesk}
                        className="library-action-pill is-danger"
                      >
                        <LeaveIcon size={14} /> Stand Up (R)
                      </button>
                    </div>
                  </>
                )
              )}
            </div>
          )}
        </div>
      )}

      {selectedDesk !== null && !isCompactViewport && (
        <div className="library-study-mode shrink-0" role="group" aria-label="Choose your desk study setup">
          <div className="library-study-mode-copy">
            <span className="library-study-mode-title">Your desk setup (Desk {selectedDesk + 1})</span>
            <span className="library-study-mode-caption">
              {deskStudyMode === 'book'
                ? 'Open textbook pose on your desk.'
                : 'Laptop lecture & typing pose on your desk.'}
            </span>
          </div>
          <div className="library-study-mode-actions">
            <button
              type="button"
              aria-pressed={deskStudyMode === 'book'}
              onClick={() => setDeskStudyMode('book')}
              className={`library-study-mode-button ${deskStudyMode === 'book' ? 'is-active' : ''}`}
            >
              <BookOpen size={16} /> Book
            </button>
            <button
              type="button"
              aria-pressed={deskStudyMode === 'lecture'}
              onClick={() => setDeskStudyMode('lecture')}
              className={`library-study-mode-button ${deskStudyMode === 'lecture' ? 'is-active' : ''}`}
            >
              <Laptop size={16} /> Lecture
            </button>
          </div>
        </div>
      )}

      <div className="library-seat-overview grid grid-cols-4 sm:grid-cols-8 gap-1.5">
        {Array.from({ length: roomSeatCount }, (_, idx) => {
          const occ = occupantsByDesk.get(idx);
          return (
            <button
              key={idx}
              type="button"
              onClick={() => {
                if (occ && !occ.isSelf && !occ.isDemo) setStudentToInspect(occ);
                else if (!occ) void handleSelectDesk(idx);
              }}
              className={`px-2 py-1.5 rounded-lg text-[11px] font-medium truncate border transition ${
                occ?.isSelf
                  ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300'
                  : occ
                  ? 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:border-emerald-300'
                  : 'border-dashed border-gray-300 dark:border-gray-700 text-gray-400 hover:border-emerald-400 hover:text-emerald-600'
              }`}
              title={
                occ
                  ? `${occ.displayName}: ${formatSessionLabel(occ.subject, occ.topic)}`
                  : `Occupy Desk ${idx + 1}`
              }
            >
              {occ ? occ.displayName : `Desk ${idx + 1} • Free`}
            </button>
          );
        })}
      </div>

      {presentStudents.length > 0 && (
        <section className="library-student-roster rounded-xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-900 p-3 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-gray-800 dark:text-gray-100">
              <Users size={16} className="text-emerald-600" /> Students in this library
            </div>
            <span className="text-xs text-gray-400">{presentStudents.length} present</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {presentStudents
              .slice()
              .sort((a, b) => a.deskIndex - b.deskIndex)
              .map((occupant) => (
                <article
                  key={occupant.userId}
                  className="min-w-0 rounded-xl border border-gray-100 dark:border-gray-800 p-3 flex items-center gap-2.5"
                >
                  <span
                    className="h-9 w-9 shrink-0 rounded-full text-white flex items-center justify-center text-xs font-bold"
                    style={{ backgroundColor: occupant.avatarColor }}
                  >
                    {occupant.displayName.slice(0, 1).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-gray-800 dark:text-gray-100 truncate">
                      {occupant.displayName}
                      {occupant.isSelf ? ' (You)' : ''}
                    </p>
                    <p className="text-[10px] text-gray-500 dark:text-gray-400 truncate">
                      {occupant.shareProfileDetails
                        ? [occupant.className, occupant.academicYear, occupant.institutionName]
                            .filter(Boolean)
                            .join(' · ') || 'Student'
                        : 'Student profile private'}
                    </p>
                    <p className="text-[10px] text-emerald-700 dark:text-emerald-300 truncate">
                      {occupant.shareLiveStatus || occupant.shareStudyTimer
                        ? `${
                            occupant.shareLiveStatus
                              ? occupant.isStudying
                                ? 'Studying'
                                : occupant.isPaused
                                ? 'Paused'
                                : 'In library'
                              : 'Active'
                          }${
                            occupant.shareStudyTimer
                              ? ` · ${formatTimerClock(computeOccupantDuration(occupant, nowMs))}`
                              : ''
                          }`
                        : 'Live status private'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStudentToInspect(occupant)}
                    className="shrink-0 px-2 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-900/20"
                  >
                    Profile
                  </button>
                </article>
              ))}
          </div>
        </section>
      )}
      <StudentInsights occupant={studentToInspect} onClose={() => setStudentToInspect(null)} />
    </div>
  );
}
