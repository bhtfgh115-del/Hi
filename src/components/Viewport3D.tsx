import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  CinematicPreset,
  ConstructionPhase,
  DimensionLine,
  DrainageStream,
  DrainageStreamKind,
  DrawContinuity,
  EnvironmentOptions,
  FloorMaterialId,
  FloorPlan,
  FoundationItem,
  FoundationKind,
  FurnitureItem,
  FurnitureKind,
  getLevelElevation,
  GizmoMode,
  LightingPreset,
  MepHostSurface,
  MepPoint,
  MepRun,
  MepSystem,
  Opening,
  OpeningKind,
  RenderStyle,
  SelectionTarget,
  ToolMode,
  Vec2,
  WalkMode,
  Wall,
  WallCutMode,
  WallMaterialId,
} from '../types/plan';
import { attachAssetLoaderRenderer, loadCustomModelIntoGroup } from '../three/customModels';
import {
  applyQualityTierToRenderer,
  detectDefaultQualityTier,
  optimizeSubtreeForTier,
  RENDER_QUALITY_PROFILES,
  RenderQualityTier,
} from '../engine/renderQuality';
import { finalizePlacedItem, PlacementResult, resolvePlacement } from '../engine/placementEngine';
import { getCatalogHostType, getHostTypeLabel } from '../engine/catalogMeta';
import { FLOOR_MATERIALS, getCatalogItem, OPENING_DEFS, WALL_MATERIALS } from '../data/catalog';
import {
  clamp,
  computePlanBounds,
  dist,
  findBestSnapPoint,
  formatLength,
  getLevelFloorBounds,
  getRoomCentroid,
  getRoomPolygon,
  getWalkFloorY,
  isPointInRoom,
  projectPointToSegment,
  resolveWalkCollision,
  uid,
  wallAngle,
  wallLength,
} from '../utils/geometry';
import {
  buildDrainageStreamMesh,
  buildExcavationPit,
  buildFoundationMesh,
  buildMepRunMesh,
  buildRoofMesh,
  DRAINAGE_STREAM_DEFS,
  FOUNDATION_DEFS,
  MEP_HOST_DEFS,
  MEP_SYSTEM_DEFS,
} from '../three/architecturalSystems';
import { TextureLibrary } from '../three/textures';
import { buildFurnitureModel } from '../three/furnitureModels';
import { buildSurroundings, SurroundingsHandle } from '../three/surroundings';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Building2,
  Camera,
  Car,
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
  Footprints,
  Home,
  Layers,
  Lock,
  Maximize2,
  Moon,
  Mountain,
  Move,
  Pause,
  Play,
  RotateCw,
  Square,
  Sun,
  Sunset,
  Trees,
  Unlock,
  Video,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

export interface PaintConfig {
  wallMat: WallMaterialId;
  floorMat: FloorMaterialId;
  color: string;
}

interface Viewport3DProps {
  plan: FloorPlan;
  mode: '3d' | 'walk';
  tool: ToolMode;
  gizmoMode: GizmoMode;
  activeLevel: number;
  showAllLevels: boolean;
  renderStyle: RenderStyle;
  activeOpeningKind: OpeningKind;
  paintConfig: PaintConfig;
  phase: ConstructionPhase;
  selection: SelectionTarget;
  lighting: LightingPreset;
  wallCut: WallCutMode;
  envOptions: EnvironmentOptions;
  onLightingChange: (preset: LightingPreset) => void;
  onWallCutChange: (cut: WallCutMode) => void;
  onRenderStyleChange: (style: RenderStyle) => void;
  onEnvOptionsChange: (next: EnvironmentOptions) => void;
  onGizmoModeChange: (mode: GizmoMode) => void;
  onSelect: (target: SelectionTarget) => void;
  onCommitPlan: (updater: (prev: FloorPlan) => FloorPlan) => void;
  onPreviewPlan: (updater: (prev: FloorPlan) => FloorPlan) => void;
  onAddFurnitureAt: (kind: FurnitureKind, x: number, y: number) => void;
  activeMepSystem?: MepSystem;
  activeMepHost?: MepHostSurface;
  activeMepElevation?: number;
  activeStreamKind?: DrainageStreamKind;
  activeFoundationKind?: FoundationKind;
  drawContinuity?: DrawContinuity;
  mepConnectFromId?: string | null;
  onMepDeviceClick?: (itemId: string) => void;
  onHeadingChange?: (deg: number) => void;
  pendingPlaceKind?: FurnitureKind | null;
  onPlaceFurnitureItem?: (item: FurnitureItem) => void;
  onClearPendingPlace?: () => void;
}

interface ProjectedDimLabel {
  id: string;
  x: number;
  y: number;
  text: string;
  selected: boolean;
}

// Pre-allocated math helpers (zero GC inside animation loops)
const _vFwd = new THREE.Vector3();
const _vRight = new THREE.Vector3();
const _vUp = new THREE.Vector3(0, 1, 0);
const _vMove = new THREE.Vector3();
const _ndc = new THREE.Vector2();
const _floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _hitPt = new THREE.Vector3();
const _box3 = new THREE.Box3();
const _projV = new THREE.Vector3();

const LIGHTING_CONFIG: Record<
  LightingPreset,
  {
    bg: string;
    fog: string;
    hemiSky: string;
    hemiGround: string;
    hemiInt: number;
    sunColor: string;
    sunInt: number;
    sunPos: [number, number, number];
    exposure: number;
  }
> = {
  day: {
    bg: '#D4E3F0',
    fog: '#D4E3F0',
    hemiSky: '#F0F6FC',
    hemiGround: '#A9A092',
    hemiInt: 1.0,
    sunColor: '#FFF5E1',
    sunInt: 1.78,
    sunPos: [16, 24, 14],
    exposure: 1.05,
  },
  sunset: {
    bg: '#E8C0A2',
    fog: '#E4BA9C',
    hemiSky: '#FAD8B8',
    hemiGround: '#6B5A50',
    hemiInt: 0.78,
    sunColor: '#FFAC6E',
    sunInt: 1.95,
    sunPos: [-22, 10, 12],
    exposure: 1.03,
  },
  night: {
    bg: '#131A26',
    fog: '#131A26',
    hemiSky: '#4B5E7A',
    hemiGround: '#1B2029',
    hemiInt: 0.46,
    sunColor: '#90B0E0',
    sunInt: 0.42,
    sunPos: [12, 20, -14],
    exposure: 1.15,
  },
};

const CINEMATIC_PRESETS: Array<{ id: CinematicPreset; label: string }> = [
  { id: 'none', label: 'Thủ công' },
  { id: 'orbit360', label: 'Xoay 360°' },
  { id: 'drone', label: 'Bay lướt cao' },
  { id: 'facade', label: 'Mặt tiền' },
  { id: 'sunset_pan', label: 'Cảnh quan sông núi' },
];

function disposeObject(obj: THREE.Object3D) {
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh || child instanceof THREE.Line || child instanceof THREE.LineSegments) {
      child.geometry.dispose();
      if (Array.isArray(child.material)) {
        child.material.forEach((m) => m.dispose());
      } else {
        child.material.dispose();
      }
    }
  });
}

function buildWallWithOpenings(
  wall: Wall,
  openings: Opening[],
  texLib: TextureLibrary,
  cutMode: WallCutMode,
  phase: ConstructionPhase,
  isSelected: boolean
): THREE.Group {
  const group = new THREE.Group();
  const len = wallLength(wall);
  if (len < 0.05) return group;

  const h =
    cutMode === 'low'
      ? Math.min(wall.height, 0.38)
      : cutMode === 'cutaway'
      ? Math.min(wall.height, wall.isFence ? 1.15 : 1.32)
      : wall.height;
  const t = wall.thickness;
  const ang = wallAngle(wall);

  group.position.set(wall.x1, 0, wall.y1);
  group.rotation.y = -ang;

  const wallMatDef = WALL_MATERIALS.find((m) => m.id === wall.material);
  const effectiveMatId = phase === 'structure' && !wall.isFence ? 'concrete' : wall.material;
  const effectiveColor = phase === 'structure' && !wall.isFence ? '#C5C7CA' : wall.color;
  const wTex = texLib.getWallTexture(
    effectiveMatId,
    effectiveColor,
    Math.max(1, len / 2.4),
    Math.max(1, h / 2.4)
  );
  const isMepGhost = phase === 'mep';
  const mat = new THREE.MeshStandardMaterial({
    map: wTex,
    roughness: wallMatDef?.roughness ?? 0.9,
    metalness: wallMatDef?.metalness ?? 0,
    transparent: isMepGhost || wall.material === 'glass_wall',
    opacity: isMepGhost ? 0.22 : wall.material === 'glass_wall' ? 0.42 : 1,
    depthWrite: !isMepGhost && wall.material !== 'glass_wall',
    emissive: isSelected ? new THREE.Color('#1E5EFF') : new THREE.Color('#000000'),
    emissiveIntensity: isSelected ? 0.14 : 0,
  });

  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(len, 0);
  shape.lineTo(len, h);
  shape.lineTo(0, h);
  shape.closePath();

  const validOpenings: Array<{ op: Opening; xStart: number; xEnd: number; yBot: number; yTop: number }> = [];

  for (const op of openings) {
    if (op.wallId !== wall.id) continue;
    const center = op.t * len;
    const half = op.width / 2;
    const xStart = Math.max(0.04, center - half);
    const xEnd = Math.min(len - 0.04, center + half);
    const yBot = Math.max(0, op.sillHeight);
    const yTop = Math.min(h - 0.05, op.sillHeight + op.height);
    if (xEnd - xStart < 0.15 || yTop - yBot < 0.15) continue;

    const hole = new THREE.Path();
    hole.moveTo(xStart, yBot);
    hole.lineTo(xEnd, yBot);
    hole.lineTo(xEnd, yTop);
    hole.lineTo(xStart, yTop);
    hole.closePath();
    shape.holes.push(hole);
    validOpenings.push({ op, xStart, xEnd, yBot, yTop });
  }

  const extrudeGeo = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false });
  extrudeGeo.translate(0, 0, -t / 2);
  const posAttr = extrudeGeo.attributes.position;
  const uvAttr = extrudeGeo.attributes.uv;
  for (let i = 0; i < posAttr.count; i++) {
    uvAttr.setXY(i, posAttr.getX(i) * 0.4, posAttr.getY(i) * 0.4);
  }
  uvAttr.needsUpdate = true;

  const wallMesh = new THREE.Mesh(extrudeGeo, mat);
  wallMesh.castShadow = !isMepGhost;
  wallMesh.receiveShadow = !isMepGhost;
  wallMesh.userData = { targetType: 'wall', id: wall.id };
  group.add(wallMesh);

  if (isSelected) {
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(extrudeGeo),
      new THREE.LineBasicMaterial({ color: '#1E5EFF' })
    );
    group.add(edges);
  }

  if (wall.isFence && !isMepGhost) {
    const capMat = new THREE.MeshStandardMaterial({ color: '#6E7278', roughness: 0.72 });
    const cap = new THREE.Mesh(new THREE.BoxGeometry(len + 0.06, 0.06, t + 0.06), capMat);
    cap.position.set(len / 2, h + 0.03, 0);
    cap.castShadow = true;
    cap.userData = { targetType: 'wall', id: wall.id };
    group.add(cap);
  }

  if ((cutMode === 'cutaway' || cutMode === 'low') && !wall.isFence && !isMepGhost) {
    const capMat = new THREE.MeshStandardMaterial({ color: '#262E3A', roughness: 0.72 });
    const cap = new THREE.Mesh(new THREE.BoxGeometry(len + 0.02, 0.025, t + 0.02), capMat);
    cap.position.set(len / 2, h + 0.012, 0);
    group.add(cap);
  }

  if (cutMode !== 'cutaway' && cutMode !== 'low' && validOpenings.length === 0 && !wall.isFence && !isMepGhost && phase !== 'structure') {
    const baseMat = new THREE.MeshStandardMaterial({ color: '#E2DDD5', roughness: 0.6 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(len, 0.09, t + 0.02), baseMat);
    base.position.set(len / 2, 0.045, 0);
    base.receiveShadow = true;
    group.add(base);
  }

  if (phase === 'structure') return group;

  for (const { op, xStart, xEnd, yBot, yTop } of validOpenings) {
    const ow = xEnd - xStart;
    const oh = yTop - yBot;
    const ocx = (xStart + xEnd) / 2;
    const frameDepth = t + 0.03;
    const fT = 0.055;
    const frameMat = new THREE.MeshStandardMaterial({
      color: op.frameColor || '#2E3540',
      roughness: 0.45,
      metalness: 0.25,
      transparent: isMepGhost,
      opacity: isMepGhost ? 0.28 : 1,
    });
    const leafMat = new THREE.MeshStandardMaterial({
      color: op.leafColor || '#B88D63',
      roughness: 0.52,
      metalness: 0.06,
      transparent: isMepGhost,
      opacity: isMepGhost ? 0.28 : 1,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: '#BFE2F5',
      roughness: 0.08,
      metalness: 0.12,
      transparent: true,
      opacity: isMepGhost ? 0.12 : 0.36,
      depthWrite: false,
    });
    const chrome = new THREE.MeshStandardMaterial({ color: '#CFD5DC', roughness: 0.2, metalness: 0.9 });

    const opGroup = new THREE.Group();
    opGroup.position.set(ocx, yBot, 0);
    opGroup.userData = { targetType: 'opening', id: op.id };

    const leftJ = new THREE.Mesh(new THREE.BoxGeometry(fT, oh, frameDepth), frameMat);
    leftJ.position.set(-ow / 2 + fT / 2, oh / 2, 0);
    const rightJ = leftJ.clone();
    rightJ.position.x = ow / 2 - fT / 2;
    const topJ = new THREE.Mesh(new THREE.BoxGeometry(ow, fT, frameDepth), frameMat);
    topJ.position.set(0, oh - fT / 2, 0);
    opGroup.add(leftJ, rightJ, topJ);

    const isWin = op.kind.startsWith('window');
    if (op.kind === 'window_louver') {
      // Angled ventilation louver slats inside frame
      const slats = Math.max(4, Math.floor((oh - fT * 2) / 0.1));
      const slatMat = new THREE.MeshStandardMaterial({ color: op.leafColor || '#6B7280', roughness: 0.45, metalness: 0.45 });
      for (let i = 0; i < slats; i++) {
        const sy = fT + 0.05 + (i / Math.max(1, slats - 1)) * (oh - fT * 2 - 0.1);
        const slat = new THREE.Mesh(new THREE.BoxGeometry(ow - fT * 2, 0.02, 0.095), slatMat);
        slat.position.set(0, sy, 0);
        slat.rotation.x = 0.55;
        opGroup.add(slat);
      }
    } else if (isWin) {
      const sill = new THREE.Mesh(new THREE.BoxGeometry(ow + 0.06, 0.05, frameDepth + 0.06), frameMat);
      sill.position.set(0, 0.025, 0);
      opGroup.add(sill);
      if (ow > 1.1 || op.kind === 'window_fixed') {
        const cols = op.kind === 'window_wide' ? 2 : 1;
        for (let i = 1; i <= cols; i++) {
          const mx = -ow / 2 + (ow * i) / (cols + 1);
          const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.04, oh - fT, 0.05), frameMat);
          mullion.position.set(mx, oh / 2, 0);
          opGroup.add(mullion);
        }
      }
      if (op.kind === 'window_fixed') {
        const transom = new THREE.Mesh(new THREE.BoxGeometry(ow - fT * 2, 0.04, 0.05), frameMat);
        transom.position.set(0, oh * 0.5, 0);
        opGroup.add(transom);
      }
      const pane = new THREE.Mesh(new THREE.BoxGeometry(ow - fT * 2, oh - fT * 2, 0.02), glassMat);
      pane.position.set(0, oh / 2, 0);
      opGroup.add(pane);
    } else if (op.kind === 'door_sliding' || op.kind === 'door_sliding_4') {
      const panels = op.kind === 'door_sliding_4' ? 4 : 2;
      const panelW = ow / panels + 0.02;
      const slideShift = op.openRatio * (panelW * 0.72);
      for (let i = 0; i < panels; i++) {
        const baseX = -ow / 2 + (i + 0.5) * (ow / panels);
        const dir = i < panels / 2 ? -1 : 1;
        const moving = i === 1 || i === panels - 2;
        const pMesh = new THREE.Mesh(new THREE.BoxGeometry(panelW, oh - fT, 0.032), glassMat);
        pMesh.position.set(baseX + (moving ? dir * slideShift * 0.5 : 0), (oh - fT) / 2, i % 2 === 0 ? 0.022 : -0.022);
        const border = new THREE.LineSegments(
          new THREE.EdgesGeometry(pMesh.geometry),
          new THREE.LineBasicMaterial({ color: op.frameColor || '#2B313A' })
        );
        pMesh.add(border);
        opGroup.add(pMesh);
      }
    } else if (op.kind === 'door_glass_pivot') {
      // Frameless tempered glass double pivot doors + tall chrome pull bars
      const leafW = (ow - 0.04) / 2 - 0.01;
      const leafH = oh - 0.04;
      const angle = op.openRatio * (Math.PI / 2) * (op.flipSwing ? -1 : 1);
      [-1, 1].forEach((side) => {
        const pivot = new THREE.Group();
        pivot.position.set(side * (ow / 2 - 0.02), 0, 0);
        pivot.rotation.y = side * -angle;
        const gLeaf = new THREE.Mesh(new THREE.BoxGeometry(leafW, leafH, 0.018), glassMat);
        gLeaf.position.set(-side * (leafW / 2), leafH / 2, 0);
        const pull = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.75, 10), chrome);
        pull.position.set(-side * (leafW - 0.14), 1.05, 0.05);
        pivot.add(gLeaf, pull);
        opGroup.add(pivot);
      });
    } else if (op.kind === 'door_double' || op.kind === 'door_steel_double') {
      const isSteel = op.kind === 'door_steel_double';
      const leafW = (ow - fT * 2) / 2 - 0.01;
      const leafH = oh - fT;
      const angle = op.openRatio * (Math.PI / 2) * (op.flipSwing ? -1 : 1);
      const effLeafMat = isSteel
        ? new THREE.MeshStandardMaterial({ color: op.leafColor || '#7A4C32', roughness: 0.36, metalness: 0.55 })
        : leafMat;

      [-1, 1].forEach((side) => {
        const pivot = new THREE.Group();
        pivot.position.set(side * (ow / 2 - fT), 0, 0);
        pivot.rotation.y = side * -angle;
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(leafW, leafH, 0.048), effLeafMat);
        mesh.position.set(-side * (leafW / 2), leafH / 2, 0);
        mesh.castShadow = !isMepGhost;
        if (isSteel) {
          for (let r = 0; r < 3; r++) {
            const rib = new THREE.Mesh(new THREE.BoxGeometry(leafW * 0.78, 0.025, 0.056), frameMat);
            rib.position.set(-side * (leafW / 2), 0.45 + r * 0.55, 0);
            pivot.add(rib);
          }
        }
        const handle = new THREE.Mesh(new THREE.BoxGeometry(0.024, isSteel ? 0.24 : 0.14, 0.1), chrome);
        handle.position.set(-side * (leafW - 0.08), 0.98, 0);
        pivot.add(mesh, handle);
        opGroup.add(pivot);
      });
    } else if (
      op.kind === 'door_single' ||
      op.kind === 'door_steel_single' ||
      op.kind === 'door_alu_glass' ||
      op.kind === 'door_wc_alu'
    ) {
      const leafW = ow - fT * 2 - 0.01;
      const leafH = oh - fT;
      const swingDir = (op.flipSwing ? -1 : 1) * (op.flipHinge ? -1 : 1);
      const isSteel = op.kind === 'door_steel_single';
      const isAlu = op.kind === 'door_alu_glass' || op.kind === 'door_wc_alu';
      const pivot = new THREE.Group();
      pivot.position.set(op.flipHinge ? ow / 2 - fT : -ow / 2 + fT, 0, 0);
      pivot.rotation.y = op.openRatio * (Math.PI / 2) * swingDir;
      const lx = op.flipHinge ? -leafW / 2 : leafW / 2;

      if (isAlu) {
        // Slim aluminum perimeter rails + frosted or clear glass infill
        const railT = 0.07;
        const paneMat = op.kind === 'door_wc_alu'
          ? new THREE.MeshStandardMaterial({ color: '#DCE8F0', roughness: 0.65, metalness: 0.05, transparent: true, opacity: 0.85 })
          : glassMat;
        const pane = new THREE.Mesh(new THREE.BoxGeometry(leafW - railT * 2, leafH - railT * 2, 0.02), paneMat);
        pane.position.set(lx, leafH / 2, 0);
        const topR = new THREE.Mesh(new THREE.BoxGeometry(leafW, railT, 0.042), frameMat);
        topR.position.set(lx, leafH - railT / 2, 0);
        const botR = new THREE.Mesh(new THREE.BoxGeometry(leafW, railT * 1.4, 0.042), frameMat);
        botR.position.set(lx, railT * 0.7, 0);
        const sL = new THREE.Mesh(new THREE.BoxGeometry(railT, leafH, 0.042), frameMat);
        sL.position.set(lx - leafW / 2 + railT / 2, leafH / 2, 0);
        const sR = sL.clone();
        sR.position.x = lx + leafW / 2 - railT / 2;
        pivot.add(pane, topR, botR, sL, sR);
      } else {
        const effMat = isSteel
          ? new THREE.MeshStandardMaterial({ color: op.leafColor || '#4B5563', roughness: 0.34, metalness: 0.65 })
          : leafMat;
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(leafW, leafH, 0.046), effMat);
        mesh.position.set(lx, leafH / 2, 0);
        mesh.castShadow = !isMepGhost;
        pivot.add(mesh);
        if (isSteel) {
          const panicBar = new THREE.Mesh(new THREE.BoxGeometry(leafW * 0.68, 0.045, 0.09), chrome);
          panicBar.position.set(lx, 0.98, 0.03);
          pivot.add(panicBar);
        }
      }
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.024, 0.11), chrome);
      handle.position.set(op.flipHinge ? -leafW + 0.1 : leafW - 0.1, 0.98, 0);
      pivot.add(handle);
      opGroup.add(pivot);
    }

    opGroup.traverse((c) => {
      c.userData = { targetType: 'opening', id: op.id };
    });
    group.add(opGroup);
  }

  return group;
}

function shouldShowItemInPhase(
  kind: FurnitureKind,
  itemPhase: ConstructionPhase | undefined,
  activePhase: ConstructionPhase
): boolean {
  if (activePhase === 'all' || activePhase === 'furnishing') return true;
  if (activePhase === 'foundation') return kind === 'column' || kind === 'column_round';
  if (activePhase === 'roof') return kind === 'roof_slab' || kind === 'water_tank' || kind === 'solar_heater' || kind === 'solar_panel';
  const p = itemPhase || getCatalogItem(kind)?.phase || 'furnishing';
  if (activePhase === 'structure') return p === 'structure';
  if (activePhase === 'finishing') return p === 'structure' || p === 'finishing';
  if (activePhase === 'mep') return p === 'mep';
  return true;
}

export const Viewport3D: React.FC<Viewport3DProps> = ({
  plan,
  mode,
  tool,
  gizmoMode,
  activeLevel,
  showAllLevels,
  renderStyle,
  activeOpeningKind,
  paintConfig,
  phase,
  selection,
  lighting,
  wallCut,
  envOptions,
  onLightingChange,
  onWallCutChange,
  onRenderStyleChange,
  onEnvOptionsChange,
  onGizmoModeChange,
  onSelect,
  onCommitPlan,
  onPreviewPlan,
  onAddFurnitureAt,
  activeMepSystem = 'water_cold',
  activeMepHost = 'wall',
  activeMepElevation = 0.45,
  activeStreamKind = 'stream',
  activeFoundationKind = 'isolated_pad',
  drawContinuity = 'single',
  mepConnectFromId = null,
  onMepDeviceClick,
  onHeadingChange,
  pendingPlaceKind = null,
  onPlaceFurnitureItem,
  onClearPendingPlace,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [dockOpen, setDockOpen] = useState(() => (typeof window !== 'undefined' ? window.innerWidth >= 1024 : true));
  const [camPadOpen, setCamPadOpen] = useState(() => (typeof window !== 'undefined' ? window.innerWidth >= 1024 : false));
  const [manualCamLock, setManualCamLock] = useState(false);
  // Camera stays FREE by default; OrbitControls only pauses DURING an active draw/drag gesture!
  const effectiveCamLock = mode === '3d' && manualCamLock;
  const [eyeHeight, setEyeHeight] = useState(1.62);
  const [isCrouching, setIsCrouching] = useState(false);
  const [walkMode, setWalkMode] = useState<WalkMode>('realistic');
  const [walkElevation, setWalkElevation] = useState(0);
  const [walkRoomName, setWalkRoomName] = useState('Phòng khách');
  const [walkDoorPrompt, setWalkDoorPrompt] = useState<string | null>(null);
  const [minimapPos, setMinimapPos] = useState({ x: 2.3, y: 5.4, yaw: 0 });
  const [pointerLocked, setPointerLocked] = useState(false);

  // Live 3D tool readout & dimension labels
  const [snapBadge, setSnapBadge] = useState<{ label: string; distText?: string } | null>(null);
  const [dimLabels, setDimLabels] = useState<ProjectedDimLabel[]>([]);

  // Cinematic 3D Tour & Video Recording state
  const [cinematicPreset, setCinematicPreset] = useState<CinematicPreset>('none');
  const [cinematicPlaying, setCinematicPlaying] = useState(true);
  const [cinematicSpeed, setCinematicSpeed] = useState(1.0);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [recordNotice, setRecordNotice] = useState<string | null>(null);
  const [qualityTier, setQualityTier] = useState<RenderQualityTier>(() => detectDefaultQualityTier());
  const qualityTierRef = useRef<RenderQualityTier>(qualityTier);
  qualityTierRef.current = qualityTier;
  const applyQualityRef = useRef<((tier: RenderQualityTier) => void) | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);

  // Synced refs so Three.js loop stays decoupled from React renders
  const planRef = useRef(plan);
  planRef.current = plan;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const toolRef = useRef(tool);
  toolRef.current = tool;
  const gizmoModeRef = useRef(gizmoMode);
  gizmoModeRef.current = gizmoMode;
  const activeLevelRef = useRef(activeLevel);
  activeLevelRef.current = activeLevel;
  const showAllLevelsRef = useRef(showAllLevels);
  showAllLevelsRef.current = showAllLevels;
  const renderStyleRef = useRef(renderStyle);
  renderStyleRef.current = renderStyle;
  const activeOpeningKindRef = useRef(activeOpeningKind);
  activeOpeningKindRef.current = activeOpeningKind;
  const paintConfigRef = useRef(paintConfig);
  paintConfigRef.current = paintConfig;
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const eyeHeightRef = useRef(eyeHeight);
  eyeHeightRef.current = eyeHeight;
  const walkModeRef = useRef<WalkMode>(walkMode);
  walkModeRef.current = walkMode;
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const lightingRef = useRef(lighting);
  lightingRef.current = lighting;
  const wallCutRef = useRef(wallCut);
  wallCutRef.current = wallCut;
  const envOptionsRef = useRef(envOptions);
  envOptionsRef.current = envOptions;
  const cinematicRef = useRef({ preset: cinematicPreset, playing: cinematicPlaying, speed: cinematicSpeed });
  cinematicRef.current = { preset: cinematicPreset, playing: cinematicPlaying, speed: cinematicSpeed };
  const isRecordingRef = useRef(isRecording);
  isRecordingRef.current = isRecording;

  const callbacksRef = useRef({
    onSelect,
    onCommitPlan,
    onPreviewPlan,
    onMepDeviceClick,
    onHeadingChange,
    onPlaceFurnitureItem,
    onClearPendingPlace,
  });
  callbacksRef.current = {
    onSelect,
    onCommitPlan,
    onPreviewPlan,
    onMepDeviceClick,
    onHeadingChange,
    onPlaceFurnitureItem,
    onClearPendingPlace,
  };
  const pendingPlaceKindRef = useRef<FurnitureKind | null>(pendingPlaceKind);
  pendingPlaceKindRef.current = pendingPlaceKind;
  const mepConfigRef = useRef({ system: activeMepSystem, host: activeMepHost, elev: activeMepElevation, connectFromId: mepConnectFromId });
  mepConfigRef.current = { system: activeMepSystem, host: activeMepHost, elev: activeMepElevation, connectFromId: mepConnectFromId };
  const streamKindRef = useRef<DrainageStreamKind>(activeStreamKind);
  streamKindRef.current = activeStreamKind;
  const fdKindRef = useRef<FoundationKind>(activeFoundationKind);
  fdKindRef.current = activeFoundationKind;
  const drawContinuityRef = useRef<DrawContinuity>(drawContinuity);
  drawContinuityRef.current = drawContinuity;
  const effectiveCamLockRef = useRef<boolean>(effectiveCamLock);
  effectiveCamLockRef.current = effectiveCamLock;

  const sceneApiRef = useRef<{
    rebuildScene: () => void;
    rebuildSurroundings: () => void;
    updateLighting: () => void;
    syncGizmo: () => void;
    syncCamLock: () => void;
    nudgeCamera: (dAzimuth: number, dPolar: number, zoomFactor: number) => void;
    cancelDrawChain: () => void;
    applyCameraPreset: (preset: 'overview' | 'front' | 'top' | 'living') => void;
    exportPng: () => void;
    raycastDropWorld: (clientX: number, clientY: number) => { x: number; y: number } | null;
    previewPlacementAt: (kind: FurnitureKind | null, clientX?: number, clientY?: number, altKey?: boolean) => PlacementResult | null;
    hidePlacementGhost: () => void;
    enterWalk: () => void;
    enterOrbit: () => void;
    setWalkHold: (fwd: number, strafe: number, turn: number, vert?: number) => void;
    triggerWalkJump: () => void;
    toggleWalkCrouch: () => void;
    requestRender: () => void;
    ensureLoop: () => void;
    getCanvas: () => HTMLCanvasElement | null;
  } | null>(null);

  // Initialize Three.js WebGL Engine once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || 800, container.clientHeight || 600);
    container.appendChild(renderer.domElement);
    attachAssetLoaderRenderer(renderer);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#D4E3F0');
    scene.fog = new THREE.Fog('#D4E3F0', 48, 150);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const texLib = new TextureLibrary(renderer.capabilities.getMaxAnisotropy());

    const orbitCam = new THREE.PerspectiveCamera(46, (container.clientWidth || 800) / (container.clientHeight || 600), 0.1, 260);
    const walkCam = new THREE.PerspectiveCamera(68, (container.clientWidth || 800) / (container.clientHeight || 600), 0.08, 220);
    walkCam.rotation.order = 'YXZ';

    const controls = new OrbitControls(orbitCam, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI / 2 - 0.01;
    controls.minDistance = 1.6;
    controls.maxDistance = 76;

    // Unity-style TransformControls gizmo (Three.js r188 uses getHelper())
    const tControls = new TransformControls(orbitCam, renderer.domElement);
    tControls.setSize(0.82);
    tControls.setSpace('world');
    const tHelper = tControls.getHelper();
    scene.add(tHelper);

    // 3-point warm/cool architectural lighting rig
    const hemiLight = new THREE.HemisphereLight('#F0F6FC', '#A9A092', 1.0);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight('#FFF5E1', 1.78);
    sunLight.position.set(16, 24, 14);
    sunLight.castShadow = !isSoftwareGl;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.left = -28;
    sunLight.shadow.camera.right = 28;
    sunLight.shadow.camera.top = 28;
    sunLight.shadow.camera.bottom = -28;
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 90;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.02;
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight('#C8DBF2', 0.45);
    rimLight.position.set(-16, 14, -16);
    scene.add(rimLight);

    applyQualityTierToRenderer(renderer, scene, sunLight, qualityTierRef.current, isSoftwareGl);
    applyQualityRef.current = (nextTier: RenderQualityTier) => {
      applyQualityTierToRenderer(renderer, scene, sunLight, nextTier, isSoftwareGl);
      renderer.setSize(container.clientWidth || 800, container.clientHeight || 600);
      if (!loopRunning) requestRender();
    };

    // Broad terrain plane fading into horizon fog
    const grassTex = texLib.getGrassTexture(36);
    const groundMat = new THREE.MeshStandardMaterial({
      map: grassTex,
      roughness: 0.94,
      metalness: 0,
    });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.055;
    ground.receiveShadow = true;
    scene.add(ground);

    const surroundingsRoot = new THREE.Group();
    const planRoot = new THREE.Group();
    const furnitureGroup = new THREE.Group();
    const lightsGroup = new THREE.Group();
    const dims3DGroup = new THREE.Group();
    const selHelperGroup = new THREE.Group();
    const toolPreviewGroup = new THREE.Group();
    scene.add(surroundingsRoot, planRoot, furnitureGroup, lightsGroup, dims3DGroup, selHelperGroup, toolPreviewGroup);

    // Persistent 3D snap cursor ring
    const snapRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.18, 0.032, 10, 24),
      new THREE.MeshBasicMaterial({ color: '#1E5EFF', depthTest: false })
    );
    snapRing.rotation.x = Math.PI / 2;
    snapRing.renderOrder = 10;
    snapRing.visible = false;
    toolPreviewGroup.add(snapRing);

    const ghostWallMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1, 2.8, 0.2),
      new THREE.MeshBasicMaterial({ color: '#1E5EFF', transparent: true, opacity: 0.42, depthWrite: false })
    );
    ghostWallMesh.visible = false;
    toolPreviewGroup.add(ghostWallMesh);

    // 3D precision placement ghost preview (bottom-center pivot y = 0, green/red by clashDetection)
    const placementGhostGroup = new THREE.Group();
    const pgBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    pgBoxGeo.translate(0, 0.5, 0);
    const pgFillMat = new THREE.MeshBasicMaterial({
      color: '#10B981',
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    const pgFillMesh = new THREE.Mesh(pgBoxGeo, pgFillMat);
    const pgEdgeMat = new THREE.LineBasicMaterial({ color: '#10B981' });
    const pgEdgeMesh = new THREE.LineSegments(new THREE.EdgesGeometry(pgBoxGeo), pgEdgeMat);
    placementGhostGroup.add(pgFillMesh, pgEdgeMesh);
    placementGhostGroup.visible = false;
    placementGhostGroup.renderOrder = 11;
    toolPreviewGroup.add(placementGhostGroup);
    const _levelPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    const furnitureMap = new Map<string, THREE.Group>();
    let surroundingsHandle: SurroundingsHandle | null = null;
    let drawStart3D: Vec2 | null = null;
    let dimStart3D: Vec2 | null = null;
    let gizmoDragging = false;
    let gizmoOrig: { id: string; w: number; d: number; h: number } | null = null;
    let gizmoOrigPlan: FloorPlan | null = null;
    let gizmoChanged = false;

    // Complete first-person physics state
    const walkState = {
      x: 2.3,
      z: 5.5,
      floorY: 0,
      yOff: 0,
      vy: 0,
      grounded: true,
      crouching: false,
      yaw: -Math.PI * 0.25,
      pitch: -0.05,
      bobPhase: 0,
      vx: 0,
      vz: 0,
      keys: new Set<string>(),
      holdMove: { fwd: 0, strafe: 0, turn: 0, vert: 0 },
      draggingLook: false,
      lastLX: 0,
      lastLY: 0,
      targetDoorId: null as string | null,
    };

    const camGoal = {
      active: false,
      pos: new THREE.Vector3(),
      target: new THREE.Vector3(),
    };

    // SEPARATE animation handles so walk & orbit loops NEVER collide or stall!
    let orbitFrameId = 0;
    let walkFrameId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;
    let loopRunning = false;
    let lastWalkTime = performance.now();
    let lastOrbitTime = performance.now();
    let lastHudSync = 0;
    let lastDimSync = 0;
    let cinematicPhase = 0;

    function cancelAllFrames() {
      cancelAnimationFrame(orbitFrameId);
      clearTimeout(orbitFrameId);
      orbitFrameId = 0;
      cancelAnimationFrame(walkFrameId);
      clearTimeout(walkFrameId);
      walkFrameId = 0;
      renderBusy = false;
      renderDirty = false;
      loopRunning = false;
    }

    function activeCam() {
      return modeRef.current === 'walk' ? walkCam : orbitCam;
    }

    function afterDraw(target: 'orbit' | 'walk', cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const setTimer = (id: number) => {
        if (target === 'orbit') orbitFrameId = id;
        else walkFrameId = id;
      };
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          setTimer(window.setTimeout(poll, 5));
        } else {
          if (sync) gl.deleteSync(sync);
          setTimer(window.setTimeout(cb, 70));
        }
      };
      setTimer(window.setTimeout(poll, 5));
    }

    function needsContinuousLoop() {
      if (modeRef.current === 'walk') return false;
      const c = cinematicRef.current;
      if (c.preset !== 'none' && c.playing) return true;
      if (isRecordingRef.current) return true;
      const env = envOptionsRef.current;
      if (env.showSurroundings && (env.showTraffic || env.showRiverAndMountains) && !isSoftwareGl) return true;
      return false;
    }

    function syncProjectedDimLabels(force = false) {
      if (modeRef.current === 'walk') {
        setDimLabels([]);
        return;
      }
      const now = performance.now();
      if (!force && now - lastDimSync < 90) return;
      lastDimSync = now;
      const p = planRef.current;
      if (p.dimensions.length === 0) {
        setDimLabels([]);
        return;
      }
      const w = container?.clientWidth || 800;
      const h = container?.clientHeight || 600;
      const next: ProjectedDimLabel[] = [];
      for (const d of p.dimensions) {
        const ang = Math.atan2(d.y2 - d.y1, d.x2 - d.x1);
        const nx = -Math.sin(ang);
        const ny = Math.cos(ang);
        const mx = (d.x1 + d.x2) / 2 + nx * d.offset;
        const my = (d.y1 + d.y2) / 2 + ny * d.offset;
        _projV.set(mx, 0.22, my).project(orbitCam);
        if (_projV.z > 1 || _projV.z < -1) continue;
        const sx = (_projV.x * 0.5 + 0.5) * w;
        const sy = (-_projV.y * 0.5 + 0.5) * h;
        if (sx < -40 || sx > w + 40 || sy < -30 || sy > h + 30) continue;
        next.push({
          id: d.id,
          x: sx,
          y: sy,
          text: d.label || formatLength(dist(d.x1, d.y1, d.x2, d.y2), p.settings.unit),
          selected: selectionRef.current?.type === 'dimension' && selectionRef.current.id === d.id,
        });
      }
      setDimLabels(next);
    }

    function updateCinematicCamera(dt: number) {
      const c = cinematicRef.current;
      if (c.preset === 'none' || !c.playing) return;
      cinematicPhase += dt * 0.24 * c.speed;
      const b = computePlanBounds(planRef.current);
      const maxDim = Math.max(b.width, b.height, 8);
      const t = cinematicPhase;

      if (c.preset === 'orbit360') {
        const radius = maxDim * 1.48;
        orbitCam.position.set(
          b.cx + Math.cos(t) * radius,
          maxDim * 0.72 + Math.sin(t * 1.5) * 1.4,
          b.cy + Math.sin(t) * radius
        );
        controls.target.set(b.cx, 1.0, b.cy);
      } else if (c.preset === 'drone') {
        const radius = maxDim * 2.1;
        orbitCam.position.set(
          b.cx + Math.cos(t * 0.75) * radius,
          maxDim * 1.15 + Math.sin(t * 1.2) * 3.5,
          b.cy + Math.sin(t * 0.75) * (radius * 0.92)
        );
        controls.target.set(b.cx, 0.8, b.cy);
      } else if (c.preset === 'facade') {
        const swing = Math.sin(t * 1.05);
        orbitCam.position.set(
          b.cx + swing * (maxDim * 1.05),
          2.6 + Math.abs(swing) * 2.2,
          b.maxY + maxDim * 1.15
        );
        controls.target.set(b.cx, 1.35, b.cy);
      } else if (c.preset === 'sunset_pan') {
        const radius = maxDim * 2.6;
        orbitCam.position.set(
          b.cx + Math.sin(t * 0.65) * radius,
          8.5 + Math.sin(t * 0.9) * 2.5,
          b.maxY + 14 + Math.cos(t * 0.5) * 8
        );
        controls.target.set(b.cx, 1.8, b.minY - 6);
      }
      controls.update();
    }

    function requestRender() {
      if (disposed || modeRef.current === 'walk' || loopRunning) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      orbitFrameId = requestAnimationFrame(() => {
        if (disposed || modeRef.current === 'walk') {
          renderBusy = false;
          return;
        }
        renderDirty = false;
        const now = performance.now();
        const dt = clamp((now - lastOrbitTime) / 1000, 0.001, 0.05);
        lastOrbitTime = now;
        if (camGoal.active) {
          orbitCam.position.x = THREE.MathUtils.damp(orbitCam.position.x, camGoal.pos.x, 6, dt);
          orbitCam.position.y = THREE.MathUtils.damp(orbitCam.position.y, camGoal.pos.y, 6, dt);
          orbitCam.position.z = THREE.MathUtils.damp(orbitCam.position.z, camGoal.pos.z, 6, dt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, camGoal.target.x, 6, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, camGoal.target.y, 6, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, camGoal.target.z, 6, dt);
          if (orbitCam.position.distanceTo(camGoal.pos) < 0.04 && controls.target.distanceTo(camGoal.target) < 0.04) {
            camGoal.active = false;
          } else {
            renderDirty = true;
          }
        }
        controls.update();
        surroundingsHandle?.update(now * 0.001, dt);
        renderer.render(scene, orbitCam);
        syncProjectedDimLabels(false);
        const done = () => {
          renderBusy = false;
          if (renderDirty) requestRender();
        };
        if (isSoftwareGl) afterDraw('orbit', done);
        else done();
      });
    }

    function orbitLoop() {
      if (disposed || modeRef.current === 'walk') {
        loopRunning = false;
        return;
      }
      if (!needsContinuousLoop()) {
        loopRunning = false;
        requestRender();
        return;
      }
      loopRunning = true;
      const now = performance.now();
      const dt = clamp((now - lastOrbitTime) / 1000, 0.001, 0.05);
      lastOrbitTime = now;

      updateCinematicCamera(dt);
      if (camGoal.active) {
        orbitCam.position.x = THREE.MathUtils.damp(orbitCam.position.x, camGoal.pos.x, 6, dt);
        orbitCam.position.y = THREE.MathUtils.damp(orbitCam.position.y, camGoal.pos.y, 6, dt);
        orbitCam.position.z = THREE.MathUtils.damp(orbitCam.position.z, camGoal.pos.z, 6, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, camGoal.target.x, 6, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, camGoal.target.y, 6, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, camGoal.target.z, 6, dt);
        if (orbitCam.position.distanceTo(camGoal.pos) < 0.04 && controls.target.distanceTo(camGoal.target) < 0.04) {
          camGoal.active = false;
        }
      }
      controls.update();
      surroundingsHandle?.update(now * 0.001, dt);
      renderer.render(scene, orbitCam);
      syncProjectedDimLabels(false);

      if (isSoftwareGl) afterDraw('orbit', orbitLoop);
      else orbitFrameId = requestAnimationFrame(orbitLoop);
    }

    function ensureLoop() {
      if (disposed || modeRef.current === 'walk') return;
      if (needsContinuousLoop() && !loopRunning) {
        lastOrbitTime = performance.now();
        orbitLoop();
      } else if (!needsContinuousLoop()) {
        requestRender();
      }
    }

    let lastHeadingEmit = 0;
    controls.addEventListener('change', () => {
      if (modeRef.current === '3d' && !loopRunning) requestRender();
      const now = performance.now();
      if (now - lastHeadingEmit > 120 && callbacksRef.current.onHeadingChange) {
        lastHeadingEmit = now;
        const dx = orbitCam.position.x - controls.target.x;
        const dz = orbitCam.position.z - controls.target.z;
        const deg = (Math.atan2(dx, dz) * 180) / Math.PI;
        callbacksRef.current.onHeadingChange(deg);
      }
    });
    controls.addEventListener('start', () => {
      camGoal.active = false;
      if (cinematicRef.current.preset !== 'none') {
        cinematicRef.current.playing = false;
        setCinematicPlaying(false);
      }
    });

    // Unity TransformControls event wiring
    tControls.addEventListener('dragging-changed', (ev) => {
      const isDragging = Boolean(ev.value);
      gizmoDragging = isDragging;
      controls.enabled = !isDragging && !effectiveCamLockRef.current && modeRef.current !== 'walk';
      if (isDragging && selectionRef.current?.type === 'furniture') {
        const curPlan = planRef.current;
        const f = curPlan.furniture.find((i) => i.id === selectionRef.current?.id);
        if (f) {
          gizmoOrig = { id: f.id, w: f.width, d: f.depth, h: f.height };
          gizmoOrigPlan = {
            ...curPlan,
            furniture: curPlan.furniture.map((item) => ({ ...item })),
          };
          gizmoChanged = false;
        }
      } else if (!isDragging && gizmoOrig) {
        const preDrag = gizmoOrigPlan;
        const didChange = gizmoChanged;
        gizmoOrig = null;
        gizmoOrigPlan = null;
        gizmoChanged = false;
        if (didChange && preDrag) {
          const finalPlan = planRef.current;
          // Restore pre-drag snapshot synchronously so onCommitPlan stores the true pre-drag Undo entry
          callbacksRef.current.onPreviewPlan(() => preDrag);
          callbacksRef.current.onCommitPlan(() => finalPlan);
        }
      }
    });

    tControls.addEventListener('objectChange', () => {
      if (!gizmoDragging || !tControls.object) return;
      const sel = selectionRef.current;
      if (!sel || sel.type !== 'furniture') return;
      const targetId = sel.id;
      const obj = tControls.object;
      const gm = gizmoModeRef.current;
      const snap = planRef.current.settings.snapToGrid;

      if (gm === 'translate') {
        const nx = snap ? Math.round(obj.position.x * 20) / 20 : obj.position.x;
        const ny = clamp(snap ? Math.round(obj.position.y * 20) / 20 : obj.position.y, 0, 5);
        const nz = snap ? Math.round(obj.position.z * 20) / 20 : obj.position.z;
        obj.position.set(nx, ny, nz);
        gizmoChanged = true;
        callbacksRef.current.onPreviewPlan((prev) => ({
          ...prev,
          furniture: prev.furniture.map((f) =>
            f.id === targetId ? { ...f, x: nx, y: nz, elevation: ny } : f
          ),
        }));
      } else if (gm === 'rotate') {
        const deg = (((-obj.rotation.y * 180) / Math.PI) % 360 + 360) % 360;
        const snappedDeg = snap ? Math.round(deg / 5) * 5 : Math.round(deg);
        gizmoChanged = true;
        callbacksRef.current.onPreviewPlan((prev) => ({
          ...prev,
          furniture: prev.furniture.map((f) =>
            f.id === targetId ? { ...f, rotation: snappedDeg % 360 } : f
          ),
        }));
      } else if (gm === 'scale' && gizmoOrig && gizmoOrig.id === targetId) {
        const nw = clamp(Math.round(gizmoOrig.w * Math.abs(obj.scale.x) * 20) / 20, 0.15, 14);
        const nh = clamp(Math.round(gizmoOrig.h * Math.abs(obj.scale.y) * 20) / 20, 0.05, 8);
        const nd = clamp(Math.round(gizmoOrig.d * Math.abs(obj.scale.z) * 20) / 20, 0.15, 14);
        gizmoChanged = true;
        callbacksRef.current.onPreviewPlan((prev) => ({
          ...prev,
          furniture: prev.furniture.map((f) =>
            f.id === targetId ? { ...f, width: nw, depth: nd, height: nh } : f
          ),
        }));
      }
      if (!loopRunning) requestRender();
    });

    function syncGizmo() {
      const sel = selectionRef.current;
      const canAttach =
        modeRef.current === '3d' &&
        toolRef.current === 'select' &&
        sel?.type === 'furniture';
      if (!canAttach || !sel) {
        tControls.detach();
        tHelper.visible = false;
        return;
      }
      const item = planRef.current.furniture.find((i) => i.id === sel.id);
      const grp = furnitureMap.get(sel.id);
      if (!item || item.locked || !grp) {
        tControls.detach();
        tHelper.visible = false;
        return;
      }
      tControls.setMode(gizmoModeRef.current);
      if (tControls.object !== grp) {
        tControls.attach(grp);
      }
      tHelper.visible = true;
    }

    function syncCamLock() {
      if (modeRef.current === 'walk') {
        controls.enabled = false;
        return;
      }
      controls.enabled = !effectiveCamLockRef.current && !gizmoDragging;
    }

    function nudgeCamera(dAzimuth: number, dPolar: number, zoomFactor: number) {
      camGoal.active = false;
      cinematicRef.current.preset = 'none';
      setCinematicPreset('none');
      const offset = new THREE.Vector3().subVectors(orbitCam.position, controls.target);
      const sph = new THREE.Spherical().setFromVector3(offset);
      sph.theta += dAzimuth;
      sph.phi = clamp(sph.phi + dPolar, 0.08, Math.PI / 2 - 0.02);
      sph.radius = clamp(sph.radius * zoomFactor, controls.minDistance, controls.maxDistance);
      offset.setFromSpherical(sph);
      orbitCam.position.copy(controls.target).add(offset);
      orbitCam.lookAt(controls.target);
      requestRender();
    }

    function cancelDrawChain() {
      drawStart3D = null;
      dimStart3D = null;
      ghostWallMesh.visible = false;
      placementGhostGroup.visible = false;
      snapRing.visible = false;
      setSnapBadge(null);
      if (!loopRunning) requestRender();
    }

    function updateLighting() {
      const style = renderStyleRef.current;
      const cfg = LIGHTING_CONFIG[lightingRef.current];
      if (style === 'hidden_line') {
        scene.background = new THREE.Color('#F8FAFC');
        scene.fog = null;
        surroundingsRoot.visible = false;
        groundMat.color.set('#F1F5F9');
        hemiLight.color.set('#FFFFFF');
        hemiLight.groundColor.set('#E2E8F0');
        hemiLight.intensity = 1.25;
        sunLight.intensity = 0.25;
        renderer.toneMappingExposure = 1.0;
      } else {
        scene.background = new THREE.Color(cfg.bg);
        scene.fog = new THREE.Fog(cfg.fog, 48, 150);
        surroundingsRoot.visible = true;
        hemiLight.color.set(cfg.hemiSky);
        hemiLight.groundColor.set(cfg.hemiGround);
        hemiLight.intensity = cfg.hemiInt;
        sunLight.color.set(cfg.sunColor);
        sunLight.intensity = cfg.sunInt;
        sunLight.position.set(...cfg.sunPos);
        renderer.toneMappingExposure = cfg.exposure;
        groundMat.color.set(
          lightingRef.current === 'night'
            ? '#303C4B'
            : lightingRef.current === 'sunset'
            ? '#DBC2AC'
            : '#FFFFFF'
        );
      }
      requestRender();
    }

    function rebuildSurroundings() {
      while (surroundingsRoot.children.length > 0) {
        const ch = surroundingsRoot.children[0];
        surroundingsRoot.remove(ch);
        disposeObject(ch);
      }
      surroundingsHandle = null;

      if (envOptionsRef.current.showSurroundings) {
        surroundingsHandle = buildSurroundings(
          planRef.current,
          texLib,
          lightingRef.current,
          envOptionsRef.current
        );
        surroundingsRoot.add(surroundingsHandle.group);
      }
      ensureLoop();
    }

    function rebuildDims3D() {
      while (dims3DGroup.children.length > 0) {
        const ch = dims3DGroup.children[0];
        dims3DGroup.remove(ch);
        disposeObject(ch);
      }
      if (modeRef.current === 'walk') return;
      for (const d of planRef.current.dimensions) {
        const isSel = selectionRef.current?.type === 'dimension' && selectionRef.current.id === d.id;
        const ang = Math.atan2(d.y2 - d.y1, d.x2 - d.x1);
        const nx = -Math.sin(ang);
        const ny = Math.cos(ang);
        const ox1 = d.x1 + nx * d.offset;
        const oy1 = d.y1 + ny * d.offset;
        const ox2 = d.x2 + nx * d.offset;
        const oy2 = d.y2 + ny * d.offset;
        const col = isSel ? '#1E5EFF' : '#334155';
        const lineMat = new THREE.LineBasicMaterial({ color: col });
        const pts = [
          new THREE.Vector3(d.x1, 0.08, d.y1),
          new THREE.Vector3(ox1, 0.08, oy1),
          new THREE.Vector3(ox2, 0.08, oy2),
          new THREE.Vector3(d.x2, 0.08, d.y2),
        ];
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        const line = new THREE.Line(geo, lineMat);
        line.userData = { targetType: 'dimension', id: d.id };
        dims3DGroup.add(line);
      }
      syncProjectedDimLabels(true);
    }

    function updateSelectionHelper() {
      while (selHelperGroup.children.length > 0) {
        const ch = selHelperGroup.children[0];
        selHelperGroup.remove(ch);
        disposeObject(ch);
      }
      const sel = selectionRef.current;
      if (!sel || sel.type !== 'furniture' || modeRef.current === 'walk') return;
      const g = furnitureMap.get(sel.id);
      if (!g) return;
      _box3.setFromObject(g);
      const boxHelper = new THREE.Box3Helper(_box3, new THREE.Color('#1E5EFF'));
      selHelperGroup.add(boxHelper);
    }

    function rebuildScene() {
      if (gizmoDragging) return; // Don't destroy active dragged mesh
      tControls.detach();
      [planRoot, furnitureGroup, lightsGroup].forEach((grp) => {
        while (grp.children.length > 0) {
          const ch = grp.children[0];
          grp.remove(ch);
          disposeObject(ch);
        }
      });
      furnitureMap.clear();

      const p = planRef.current;
      const activePhase = phaseRef.current;
      const style = renderStyleRef.current;
      const isNight = lightingRef.current === 'night';
      const isWalk = modeRef.current === 'walk';
      const cutMode = isWalk ? 'roof' : wallCutRef.current;
      const actLvl = activeLevelRef.current;
      const showAll = isWalk ? true : showAllLevelsRef.current;
      const shouldIncludeLevel = (lvl?: number) => showAll || (lvl ?? 0) === actLvl;

      const activeToolNow = toolRef.current;
      const isFoundationView = !isWalk && (actLvl === -1 || activePhase === 'foundation');
      const isExcavating =
        !isWalk &&
        (isFoundationView || activeToolNow === 'foundation' || Boolean(p.settings.showExcavation));
      // Hide road, houses, trees, cars, river & ground plane in Foundation cutaway view!
      ground.visible = !isExcavating;
      surroundingsRoot.visible = !isFoundationView;

      // Foundation concrete slab under rooms (stays visible semi-transparently in MEP phase or when no foundations exist yet!)
      const hasFoundations = (p.foundations?.length || 0) > 0;
      const b = computePlanBounds(p);
      if ((p.rooms.length > 0 || p.walls.length > 0) && !(isExcavating && hasFoundations)) {
        const isRefSlab = activePhase === 'mep' || (isExcavating && !hasFoundations);
        const slab = new THREE.Mesh(
          new THREE.BoxGeometry(b.width + 0.5, 0.08, b.height + 0.5),
          new THREE.MeshStandardMaterial({
            color: '#D4D0C8',
            roughness: 0.85,
            transparent: isRefSlab,
            opacity: isRefSlab ? 0.32 : 1,
            depthWrite: !isRefSlab,
            polygonOffset: true,
            polygonOffsetFactor: 1,
            polygonOffsetUnits: 1,
          })
        );
        slab.position.set(b.cx, -0.04, b.cy);
        slab.receiveShadow = !isRefSlab;
        planRoot.add(slab);
      }

      // Excavation pit & foundation structural elements (below y = 0)
      if (isExcavating && hasFoundations) {
        const pit = buildExcavationPit(p);
        if (pit) planRoot.add(pit);
        for (const fd of p.foundations || []) {
          const isSelFd = selectionRef.current?.type === 'foundation' && selectionRef.current.id === fd.id;
          const fdMesh = buildFoundationMesh(fd, isSelFd, style === 'clay');
          fdMesh.traverse((ch) => {
            ch.userData = { targetType: 'foundation', id: fd.id };
          });
          planRoot.add(fdMesh);
        }
      }

      // Ghost Tầng 1 walls when isolating dedicated Móng level (-1) in 3D!
      if (!showAll && actLvl === -1) {
        const ghostMat = new THREE.MeshBasicMaterial({
          color: '#64748B',
          transparent: true,
          opacity: 0.14,
          depthWrite: false,
        });
        for (const w of p.walls.filter((x) => (x.level ?? 0) === 0 && !x.isFence)) {
          const wl = wallLength(w);
          if (wl < 0.1) continue;
          const gw = new THREE.Mesh(new THREE.BoxGeometry(wl, w.height, w.thickness), ghostMat);
          gw.position.set((w.x1 + w.x2) / 2, w.height / 2, (w.y1 + w.y2) / 2);
          gw.rotation.y = -wallAngle(w);
          planRoot.add(gw);
        }
      }

      // Ghost lower floor context when isolating an upper level in 3D
      if (!showAll && actLvl > 0) {
        const lowerBase = getLevelElevation(p, actLvl - 1);
        const ghostMat = new THREE.MeshBasicMaterial({
          color: '#94A3B8',
          transparent: true,
          opacity: 0.16,
          depthWrite: false,
        });
        for (const w of p.walls.filter((x) => (x.level ?? 0) === actLvl - 1 && !x.isFence)) {
          const wl = wallLength(w);
          if (wl < 0.1) continue;
          const gw = new THREE.Mesh(new THREE.BoxGeometry(wl, w.height, w.thickness), ghostMat);
          gw.position.set((w.x1 + w.x2) / 2, lowerBase + w.height / 2, (w.y1 + w.y2) / 2);
          gw.rotation.y = -wallAngle(w);
          planRoot.add(gw);
        }
      }

      // Auto floor slab deck for any upper floor that has NO rooms yet (prevents floating walls!)
      const allLevels = p.levels && p.levels.length > 0 ? p.levels : [];
      for (const lv of allLevels) {
        if (lv.index <= 0 || !shouldIncludeLevel(lv.index)) continue;
        const lvHasRooms = p.rooms.some((r) => (r.level ?? 0) === lv.index);
        if (lvHasRooms || activePhase === 'mep') continue;
        const fb = getLevelFloorBounds(p, lv.index);
        if (!fb) continue;
        const fw = fb.maxX - fb.minX;
        const fd = fb.maxY - fb.minY;
        const autoSlab = new THREE.Mesh(
          new THREE.BoxGeometry(fw, 0.14, fd),
          new THREE.MeshStandardMaterial({
            color: '#E2E8F0',
            roughness: 0.88,
            transparent: true,
            opacity: isWalk ? 1 : 0.86,
          })
        );
        autoSlab.position.set((fb.minX + fb.maxX) / 2, lv.elevation - 0.07, (fb.minY + fb.maxY) / 2);
        autoSlab.receiveShadow = true;
        autoSlab.castShadow = true;
        planRoot.add(autoSlab);
        // Crisp perimeter border line on empty upper slab
        const border = new THREE.LineSegments(
          new THREE.EdgesGeometry(new THREE.BoxGeometry(fw, 0.15, fd)),
          new THREE.LineBasicMaterial({ color: '#64748B' })
        );
        border.position.copy(autoSlab.position);
        planRoot.add(border);
      }

      // Rooms (supports unified polygon rooms + rectangular rooms)
      for (const r of p.rooms) {
        if (!shouldIncludeLevel(r.level)) continue;
        const baseY = getLevelElevation(p, r.level ?? 0);
        const matDef = FLOOR_MATERIALS.find((m) => m.id === r.floorMaterial);
        const hasPoly = Boolean(r.polygon && r.polygon.length >= 3);
        const fTex = texLib.getFloorTexture(
          activePhase === 'structure' ? 'concrete_polish' : r.floorMaterial,
          activePhase === 'structure' ? '#BFC2C6' : r.floorColor || matDef?.color || '#E6DFD3',
          Math.max(1, r.width / 1.8),
          Math.max(1, r.depth / 1.8)
        );
        const isMepGhost = activePhase === 'mep';
        const isSelRoom = selectionRef.current?.type === 'room' && selectionRef.current.id === r.id;

        const buildPolyShape = () => {
          const pts = getRoomPolygon(r);
          const sh = new THREE.Shape();
          pts.forEach((pt, idx) => {
            if (idx === 0) sh.moveTo(pt.x, -pt.y);
            else sh.lineTo(pt.x, -pt.y);
          });
          sh.closePath();
          return sh;
        };

        let fGeo: THREE.BufferGeometry;
        if (hasPoly) {
          fGeo = new THREE.ShapeGeometry(buildPolyShape());
          const pos = fGeo.attributes.position;
          const uv = fGeo.attributes.uv;
          for (let i = 0; i < pos.count; i++) {
            uv.setXY(i, (pos.getX(i) - r.x) / Math.max(1, r.width), (pos.getY(i) + r.y + r.depth) / Math.max(1, r.depth));
          }
          uv.needsUpdate = true;
        } else {
          fGeo = new THREE.PlaneGeometry(r.width, r.depth);
        }

        const fMesh = new THREE.Mesh(
          fGeo,
          new THREE.MeshStandardMaterial({
            map: fTex,
            roughness: matDef?.roughness ?? 0.5,
            metalness: matDef?.metalness ?? 0,
            transparent: isMepGhost,
            opacity: isMepGhost ? 0.35 : 1,
            emissive: isSelRoom ? new THREE.Color('#1E5EFF') : new THREE.Color('#000000'),
            emissiveIntensity: isSelRoom ? 0.1 : 0,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -1,
          })
        );
        fMesh.rotation.x = -Math.PI / 2;
        if (hasPoly) {
          fMesh.position.set(0, baseY + 0.005, 0);
        } else {
          fMesh.position.set(r.x + r.width / 2, baseY + 0.005, r.y + r.depth / 2);
        }
        fMesh.receiveShadow = true;
        fMesh.userData = { targetType: 'room', id: r.id };
        planRoot.add(fMesh);

        // Inter-floor slab thickness for upper levels
        if ((r.level ?? 0) > 0 && activePhase !== 'mep') {
          const slabGeo = hasPoly
            ? new THREE.ExtrudeGeometry(buildPolyShape(), { depth: 0.14, bevelEnabled: false })
            : new THREE.BoxGeometry(r.width, 0.14, r.depth);
          const upperSlab = new THREE.Mesh(
            slabGeo,
            new THREE.MeshStandardMaterial({ color: '#DCD8D0', roughness: 0.88 })
          );
          if (hasPoly) {
            upperSlab.rotation.x = -Math.PI / 2;
            upperSlab.position.set(0, baseY - 0.14, 0);
          } else {
            upperSlab.position.set(r.x + r.width / 2, baseY - 0.07, r.y + r.depth / 2);
          }
          upperSlab.castShadow = true;
          upperSlab.receiveShadow = true;
          planRoot.add(upperSlab);
        }

        if ((cutMode === 'roof' || r.showCeiling) && activePhase !== 'mep') {
          const ceilGeo = hasPoly
            ? new THREE.ShapeGeometry(buildPolyShape())
            : new THREE.PlaneGeometry(r.width, r.depth);
          const ceil = new THREE.Mesh(
            ceilGeo,
            new THREE.MeshStandardMaterial({ color: '#F5F4F0', roughness: 0.96, side: THREE.DoubleSide })
          );
          ceil.rotation.x = hasPoly ? -Math.PI / 2 : Math.PI / 2;
          if (hasPoly) {
            ceil.position.set(0, baseY + p.settings.defaultWallHeight, 0);
          } else {
            ceil.position.set(r.x + r.width / 2, baseY + p.settings.defaultWallHeight, r.y + r.depth / 2);
          }
          planRoot.add(ceil);
        }

        // Keep rooms warmly illuminated during night OR first-person walkthrough so indoor spaces are never pitch black!
        if ((isNight || isWalk) && lightsGroup.children.length < 4 && activePhase !== 'structure' && style === 'realistic') {
          const cent = getRoomCentroid(r);
          const pl = new THREE.PointLight(
            isNight ? '#FFCF8B' : '#FFF7E8',
            isNight ? 8.0 : 3.2,
            13,
            1.7
          );
          pl.position.set(
            cent.x,
            baseY + Math.min(2.65, p.settings.defaultWallHeight - 0.3),
            cent.y
          );
          lightsGroup.add(pl);
        }
      }

      // Walls (including outdoor fence walls) stacked by level elevation
      const hiddenWallSet = new Set(p.settings.hiddenWallIds || []);
      for (const w of p.walls) {
        if (hiddenWallSet.has(w.id)) continue;
        if (!shouldIncludeLevel(w.level)) continue;
        const baseY = getLevelElevation(p, w.level ?? 0);
        const isSelW = selectionRef.current?.type === 'wall' && selectionRef.current.id === w.id;
        const wGroup = buildWallWithOpenings(w, p.openings, texLib, cutMode, activePhase, isSelW);
        wGroup.position.y += baseY;
        planRoot.add(wGroup);
      }

      // Composite procedural 3D components + imported GitHub/local GLTF models
      for (const item of p.furniture) {
        const isUndergroundItem =
          item.kind === 'septic_tank' ||
          item.kind === 'mep_drain_pit' ||
          item.kind === 'mep_floor_drain';
        const showInFoundation = isFoundationView && isUndergroundItem;
        if (!showInFoundation) {
          if (!shouldIncludeLevel(item.level)) continue;
          if (!shouldShowItemInPhase(item.kind, item.phase, activePhase)) continue;
        }
        const baseY = getLevelElevation(p, item.level ?? 0);
        const fg = buildFurnitureModel(item, isNight);
        fg.position.set(item.x, baseY + (item.elevation || 0), item.y);
        fg.rotation.y = (-item.rotation * Math.PI) / 180;
        fg.traverse((ch) => {
          ch.userData = { targetType: 'furniture', id: item.id };
        });

        // Lazily load built-in /models/*.glb or IndexedDB asset via sharedAssetLoader (placeholder -> model)
        if (item.kind === 'custom_glb' && (item.modelUrl || item.modelAssetId)) {
          loadCustomModelIntoGroup(item, fg, {
            isDisposed: () => disposed,
            onLoaded: () => {
              optimizeSubtreeForTier(fg, qualityTierRef.current);
              requestRender();
            },
          });
        }

        furnitureGroup.add(fg);
        furnitureMap.set(item.id, fg);
      }

      // Roofs (flat concrete, tile gable/hip, corrugated metal shed/gable)
      const showRoofsNow =
        (p.settings.showRoofs ?? true) &&
        (activePhase === 'roof' || activePhase === 'all' || isWalk) &&
        cutMode !== 'cutaway' &&
        cutMode !== 'low';
      if (showRoofsNow) {
        for (const rf of p.roofs || []) {
          const isSelRf = selectionRef.current?.type === 'roof' && selectionRef.current.id === rf.id;
          const rfMesh = buildRoofMesh(rf, texLib, isSelRf, style === 'clay');
          rfMesh.traverse((ch) => {
            ch.userData = { targetType: 'roof', id: rf.id };
          });
          planRoot.add(rfMesh);
        }
      }

      // Drainage Streams / Trenches / Box Culverts
      for (const st of p.drainageStreams || []) {
        if (!isFoundationView && !shouldIncludeLevel(st.level)) continue;
        const isSelStr = selectionRef.current?.type === 'stream' && selectionRef.current.id === st.id;
        const stMesh = buildDrainageStreamMesh(st, isSelStr, style === 'clay');
        stMesh.traverse((ch) => {
          ch.userData = { targetType: 'stream', id: st.id };
        });
        planRoot.add(stMesh);
      }

      // MEP Pipe & Conduit Network Runs (always shows underground/drain pipes inside Foundation cutaway view too!)
      const showAllMep = activePhase === 'mep' || Boolean(p.settings.showMep);
      for (const run of p.mepRuns || []) {
        const isDrainOrUnderground =
          run.hostSurface === 'underground' ||
          run.system === 'drain_waste' ||
          run.system === 'drain_rain' ||
          (run.level ?? 0) === -1;
        if (!showAllMep && !(isFoundationView && isDrainOrUnderground)) continue;
        if (!isFoundationView && !shouldIncludeLevel(run.level)) continue;
        const rBase = getLevelElevation(p, run.level ?? 0);
        const isSelMep = selectionRef.current?.type === 'mep' && selectionRef.current.id === run.id;
        const mepMesh = buildMepRunMesh(run, rBase, isSelMep);
        mepMesh.traverse((ch) => {
          ch.userData = { targetType: 'mep', id: run.id };
        });
        planRoot.add(mepMesh);
      }

      // Apply Technical Hidden-Line or White Clay Render Style override
      if (style === 'hidden_line' || style === 'clay') {
        const edgeMat = new THREE.LineBasicMaterial({ color: '#1E293B' });
        const overrideMat =
          style === 'hidden_line'
            ? new THREE.MeshBasicMaterial({
                color: '#FFFFFF',
                polygonOffset: true,
                polygonOffsetFactor: 1,
                polygonOffsetUnits: 1,
              })
            : new THREE.MeshStandardMaterial({
                color: '#EAE7E1',
                roughness: 0.9,
                metalness: 0.0,
              });
        [planRoot, furnitureGroup].forEach((root) => {
          const meshes: THREE.Mesh[] = [];
          root.traverse((obj) => {
            if (obj instanceof THREE.Mesh) meshes.push(obj);
          });
          for (const m of meshes) {
            m.material = overrideMat;
            if (style === 'hidden_line' && m.geometry) {
              const edges = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 26), edgeMat);
              edges.userData = { ...m.userData };
              m.add(edges);
            }
          }
        });
      }

      rebuildDims3D();
      updateSelectionHelper();
      syncGizmo();
      requestRender();
    }

    function applyCameraPreset(preset: 'overview' | 'front' | 'top' | 'living') {
      cinematicRef.current.preset = 'none';
      setCinematicPreset('none');
      const b = computePlanBounds(planRef.current);
      const maxDim = Math.max(b.width, b.height, 7);
      camGoal.active = true;
      camGoal.target.set(b.cx, 0.7, b.cy);
      if (preset === 'overview') {
        camGoal.pos.set(b.cx + maxDim * 1.15, maxDim * 0.92, b.cy + maxDim * 1.32);
      } else if (preset === 'front') {
        camGoal.pos.set(b.cx, 2.8, b.maxY + maxDim * 1.05);
        camGoal.target.set(b.cx, 1.3, b.cy);
      } else if (preset === 'top') {
        camGoal.pos.set(b.cx, maxDim * 1.75, b.cy + 0.01);
        camGoal.target.set(b.cx, 0, b.cy);
      } else {
        const liv = planRef.current.rooms.find((r) => r.name.toLowerCase().includes('khách')) || planRef.current.rooms[0];
        if (liv) {
          camGoal.pos.set(liv.x + liv.width * 0.85, 2.35, liv.y + liv.depth * 0.95);
          camGoal.target.set(liv.x + liv.width * 0.3, 0.9, liv.y + liv.depth * 0.35);
        } else {
          camGoal.pos.set(b.cx + 4, 3, b.cy + 5);
        }
      }
      requestRender();
    }

    function raycastDropWorld(clientX: number, clientY: number): { x: number; y: number } | null {
      const rect = renderer.domElement.getBoundingClientRect();
      _ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_ndc, orbitCam);
      const lvlY = getLevelElevation(planRef.current, Math.max(0, activeLevelRef.current));
      _levelPlane.constant = -lvlY;
      if (raycaster.ray.intersectPlane(_levelPlane, _hitPt) || raycaster.ray.intersectPlane(_floorPlane, _hitPt)) {
        const snap = findBestSnapPoint({ x: _hitPt.x, y: _hitPt.z }, planRef.current, 0.35);
        return { x: snap.pt.x, y: snap.pt.y };
      }
      return null;
    }

    function hidePlacementGhost() {
      placementGhostGroup.visible = false;
      if (!loopRunning) requestRender();
    }

    function previewPlacementAt(
      kind: FurnitureKind | null,
      clientX?: number,
      clientY?: number,
      altKey = false
    ): PlacementResult | null {
      if (!kind || clientX === undefined || clientY === undefined) {
        placementGhostGroup.visible = false;
        return null;
      }
      const p = planRef.current;
      const actLvl = Math.max(0, activeLevelRef.current);
      const levelElev = getLevelElevation(p, actLvl);
      const rect = renderer.domElement.getBoundingClientRect();
      _ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_ndc, orbitCam);

      const hostType = getCatalogHostType(kind);
      let overrideWallId: string | undefined;
      let overrideElevation: number | undefined;
      let worldPt: Vec2 | null = null;

      // For wall-hosted items, raycast real wall meshes inside planRoot (skipping helpers/placeholders)
      if (hostType === 'wall') {
        const wallTargets: THREE.Object3D[] = [];
        planRoot.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh && obj.userData?.targetType === 'wall' && obj.visible) {
            wallTargets.push(obj);
          }
        });
        const wallHits = raycaster.intersectObjects(wallTargets, false);
        if (wallHits.length > 0) {
          const hit = wallHits[0];
          worldPt = { x: hit.point.x, y: hit.point.z };
          overrideWallId = hit.object.userData?.id;
          overrideElevation = Math.max(0.1, hit.point.y - levelElev);
        }
      }

      if (!worldPt) {
        _levelPlane.constant = -levelElev;
        if (raycaster.ray.intersectPlane(_levelPlane, _hitPt) || raycaster.ray.intersectPlane(_floorPlane, _hitPt)) {
          worldPt = { x: _hitPt.x, y: _hitPt.z };
        }
      }

      if (!worldPt) {
        placementGhostGroup.visible = false;
        return null;
      }

      const res = resolvePlacement(p, kind, worldPt, {
        activeLevel: actLvl,
        altKey,
        overrideWallId,
        overrideElevation,
      });
      if (!res) {
        placementGhostGroup.visible = false;
        return null;
      }

      const it = res.previewItem;
      const col = res.hasClash ? '#EF4444' : '#10B981';
      pgFillMat.color.set(col);
      pgEdgeMat.color.set(col);
      placementGhostGroup.scale.set(
        Math.max(0.08, it.width),
        Math.max(0.08, it.height),
        Math.max(0.08, it.depth)
      );
      placementGhostGroup.position.set(it.x, levelElev + (it.elevation || 0), it.y);
      placementGhostGroup.rotation.y = (-it.rotation * Math.PI) / 180;
      placementGhostGroup.visible = true;
      setSnapBadge({
        label: res.hasClash
          ? `⚠ Va chạm (${res.clashCount}) · ${getHostTypeLabel(res.hostType)}`
          : `${it.name} · ${getHostTypeLabel(res.hostType)}${res.alignedToWall ? ' · Bám tường' : ''}`,
      });
      if (!loopRunning) requestRender();
      return res;
    }

    function enterWalk() {
      cancelAllFrames();
      cancelDrawChain();
      tControls.detach();
      tHelper.visible = false;
      const p = planRef.current;
      const liv = p.rooms.find((r) => r.name.toLowerCase().includes('khách')) || p.rooms[0];
      if (liv) {
        walkState.x = liv.x + liv.width * 0.55;
        walkState.z = liv.y + liv.depth * 0.65;
      } else {
        const b = computePlanBounds(p);
        walkState.x = b.cx;
        walkState.z = b.cy;
      }
      // Make sure spawn isn't embedded in furniture
      walkState.floorY = 0;
      const safe = resolveWalkCollision(walkState.x, walkState.z, 0.28, p.walls, p.openings, p.furniture, walkState.floorY, p);
      walkState.x = safe.x;
      walkState.z = safe.y;
      walkState.yOff = 0;
      walkState.vy = 0;
      walkState.grounded = true;
      walkState.crouching = false;
      setIsCrouching(false);
      walkState.yaw = 0.65;
      walkState.pitch = -0.04;
      walkState.vx = 0;
      walkState.vz = 0;
      controls.enabled = false;
      rebuildScene();
      lastWalkTime = performance.now();
      walkTick();
    }

    function enterOrbit() {
      cancelAllFrames();
      walkState.keys.clear();
      walkState.targetDoorId = null;
      setWalkDoorPrompt(null);
      if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock?.();
      }
      controls.enabled = !effectiveCamLockRef.current;
      lastOrbitTime = performance.now();
      rebuildScene();
      ensureLoop();
    }

    function setWalkHold(fwd: number, strafe: number, turn: number, vert = 0) {
      walkState.holdMove.fwd = fwd;
      walkState.holdMove.strafe = strafe;
      walkState.holdMove.turn = turn;
      walkState.holdMove.vert = vert;
    }

    function triggerWalkJump() {
      if (walkState.grounded) {
        walkState.vy = 4.35;
        walkState.grounded = false;
      }
    }

    function toggleWalkCrouch() {
      walkState.crouching = !walkState.crouching;
      setIsCrouching(walkState.crouching);
    }

    function toggleDoorById(opId: string) {
      const op = planRef.current.openings.find((o) => o.id === opId);
      if (!op || op.kind.startsWith('window') || op.kind === 'archway') return;
      const nextOpen = op.openRatio > 0.2 ? 0 : 0.92;
      callbacksRef.current.onCommitPlan((prev) => ({
        ...prev,
        openings: prev.openings.map((o) => (o.id === op.id ? { ...o, openRatio: nextOpen } : o)),
      }));
    }

    function walkTick() {
      if (disposed || modeRef.current !== 'walk') return;
      const now = performance.now();
      const dt = clamp((now - lastWalkTime) / 1000, 0.001, 0.05);
      lastWalkTime = now;

      const isNoclip = walkModeRef.current === 'noclip';
      const sprint = walkState.keys.has('ShiftLeft') || walkState.keys.has('ShiftRight');
      const crouchHeld = !isNoclip && (walkState.crouching || walkState.keys.has('KeyC'));
      const speed = isNoclip ? (sprint ? 7.2 : 4.2) : crouchHeld ? 1.55 : sprint ? 4.8 : 2.9;
      const turnSpeed = 2.0;

      if (!isNoclip) {
        if (walkState.keys.has('KeyQ')) walkState.yaw += turnSpeed * dt;
        if (walkState.keys.has('KeyE')) walkState.yaw -= turnSpeed * dt;
      }
      if (walkState.holdMove.turn !== 0) walkState.yaw += walkState.holdMove.turn * turnSpeed * 0.85 * dt;

      let fInput = walkState.holdMove.fwd;
      let sInput = walkState.holdMove.strafe;
      if (walkState.keys.has('KeyW') || walkState.keys.has('ArrowUp')) fInput += 1;
      if (walkState.keys.has('KeyS') || walkState.keys.has('ArrowDown')) fInput -= 1;
      if (walkState.keys.has('KeyD') || walkState.keys.has('ArrowRight')) sInput += 1;
      if (walkState.keys.has('KeyA') || walkState.keys.has('ArrowLeft')) sInput -= 1;

      _vFwd.set(-Math.sin(walkState.yaw), 0, -Math.cos(walkState.yaw));
      _vRight.crossVectors(_vFwd, _vUp).normalize();
      _vMove.set(0, 0, 0);
      if (fInput !== 0 || sInput !== 0) {
        _vMove.addScaledVector(_vFwd, fInput).addScaledVector(_vRight, sInput).normalize().multiplyScalar(speed);
      }

      const damping = 1 - Math.exp(-12 * dt);
      walkState.vx += (_vMove.x - walkState.vx) * damping;
      walkState.vz += (_vMove.z - walkState.vz) * damping;

      let blockedDoorId: string | undefined;
      if (isNoclip) {
        // Free ghost fly mode: pass right through walls, doors, ceilings & ascend/descend!
        walkState.x += walkState.vx * dt;
        walkState.z += walkState.vz * dt;
        let vInput = walkState.holdMove.vert;
        if (walkState.keys.has('Space') || walkState.keys.has('KeyE')) vInput += 1;
        if (walkState.keys.has('KeyC') || walkState.keys.has('KeyQ')) vInput -= 1;
        if (vInput !== 0) {
          walkState.floorY = clamp(walkState.floorY + vInput * speed * 0.72 * dt, -3.0, 22.0);
        }
        walkState.yOff = 0;
        walkState.vy = 0;
        walkState.grounded = true;
      } else {
        // Realistic physics mode: level-filtered wall/door/furniture collisions + 6-stair climbing!
        if (Math.hypot(walkState.vx, walkState.vz) > 0.01) {
          const res = resolveWalkCollision(
            walkState.x + walkState.vx * dt,
            walkState.z + walkState.vz * dt,
            0.27,
            planRef.current.walls,
            planRef.current.openings,
            planRef.current.furniture,
            walkState.floorY + walkState.yOff,
            planRef.current
          );
          walkState.x = res.x;
          walkState.z = res.y;
          blockedDoorId = res.blockedByDoorId;
          walkState.bobPhase += dt * (sprint ? 13 : crouchHeld ? 6 : 9);
        }

        // Sample exact floor height from ground, ALL 6 stair types, and upper slabs (respecting floor_void!)
        const sample = getWalkFloorY(walkState.x, walkState.z, walkState.floorY + walkState.yOff, planRef.current);
        const targetGroundY = sample.groundY;

        if (walkState.grounded && Math.abs(targetGroundY - walkState.floorY) < 0.72) {
          // Smooth climb up/down stairs & slabs
          walkState.floorY += (targetGroundY - walkState.floorY) * Math.min(1, dt * 16);
        } else {
          // Gravity / falling off edge or down a floor_void opening
          const absY = walkState.floorY + walkState.yOff;
          if (absY > targetGroundY + 0.04 || walkState.vy > 0) {
            walkState.grounded = false;
            walkState.vy -= 12.2 * dt;
            const nextAbsY = absY + walkState.vy * dt;
            if (nextAbsY <= targetGroundY) {
              walkState.floorY = targetGroundY;
              walkState.yOff = 0;
              walkState.vy = 0;
              walkState.grounded = true;
            } else {
              walkState.yOff = nextAbsY - walkState.floorY;
            }
          } else {
            walkState.floorY = targetGroundY;
            walkState.yOff = 0;
            walkState.vy = 0;
            walkState.grounded = true;
          }
        }
      }

      const targetBaseEye = crouchHeld ? Math.max(0.95, eyeHeightRef.current - 0.55) : eyeHeightRef.current;
      const bob = !isNoclip && walkState.grounded && Math.hypot(walkState.vx, walkState.vz) > 0.25 ? Math.sin(walkState.bobPhase) * 0.024 : 0;
      walkCam.position.set(walkState.x, walkState.floorY + targetBaseEye + walkState.yOff + bob, walkState.z);
      walkCam.rotation.set(walkState.pitch, walkState.yaw, 0);

      surroundingsHandle?.update(now * 0.001, dt);
      renderer.render(scene, walkCam);

      if (now - lastHudSync > 120) {
        lastHudSync = now;
        const room = planRef.current.rooms.find(
          (r) =>
            isPointInRoom(walkState.x, walkState.z, r) &&
            Math.abs(((r.level ?? 0) * 3.0) - walkState.floorY) < 1.8
        );
        setWalkRoomName(room ? room.name : walkState.floorY > 1.2 ? 'Tầng trên / Thang' : 'Ngoài nhà');
        setWalkElevation(Math.round(walkState.floorY * 100) / 100);
        setMinimapPos({ x: walkState.x, y: walkState.z, yaw: walkState.yaw });

        // Center crosshair door raycast prompt OR realistic blocked-door hint
        _ndc.set(0, 0);
        raycaster.setFromCamera(_ndc, walkCam);
        const hits = raycaster.intersectObjects(planRoot.children, true);
        let doorHint: string | null = null;
        let foundDoor: string | null = blockedDoorId || null;
        if (hits.length > 0 && hits[0].distance < 3.4) {
          const ud = hits[0].object.userData;
          if (ud?.targetType === 'opening' && ud.id) {
            const op = planRef.current.openings.find((o) => o.id === ud.id);
            if (op && !op.kind.startsWith('window') && op.kind !== 'archway') {
              foundDoor = op.id;
              doorHint = op.openRatio > 0.2 ? 'Click hoặc nhấn F để đóng cửa' : 'Click hoặc nhấn F để mở cửa';
            }
          }
        }
        if (!doorHint && blockedDoorId) {
          doorHint = 'Cửa đang đóng — Nhấn F hoặc click để mở!';
        }
        walkState.targetDoorId = foundDoor;
        setWalkDoorPrompt(doorHint);
      }

      if (isSoftwareGl) afterDraw('walk', walkTick);
      else walkFrameId = requestAnimationFrame(walkTick);
    }

    function exportPng() {
      renderer.render(scene, activeCam());
      const url = renderer.domElement.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `${planRef.current.name.replace(/\s+/g, '_')}_3D.png`;
      a.click();
    }

    // Raycasting for 3D Unity-style editing (draw walls, foundations, grade beams, doors, dim lines, paint, delete, select)
    const raycaster = new THREE.Raycaster();
    let pointerDownPos = { x: 0, y: 0 };
    const activePointers = new Set<number>();
    let drawGestureActive = false;
    let drawGestureStart: Vec2 | null = null;

    const isDragDrawTool = (t: ToolMode) =>
      t === 'wall' ||
      t === 'partition' ||
      t === 'fence' ||
      t === 'dimension' ||
      (t === 'foundation' && FOUNDATION_DEFS[fdKindRef.current].isLinear);

    const setMouseNDC = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      _ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const commitLinearSegment = (activeTool: ToolMode, a: Vec2, b: Vec2) => {
      if (activeTool === 'foundation') {
        const fk = fdKindRef.current;
        const def = FOUNDATION_DEFS[fk];
        const fd: FoundationItem = {
          id: uid('fd'),
          name: def.name,
          kind: fk,
          x: a.x,
          y: a.y,
          x2: b.x,
          y2: b.y,
          width: def.width,
          depth: def.depth,
          height: def.height,
          excavationDepth: def.excavationDepth,
          rotation: 0,
          concreteColor: '#9CA3AF',
        };
        callbacksRef.current.onCommitPlan((prev) => ({
          ...prev,
          foundations: [...(prev.foundations || []), fd],
          settings: { ...prev.settings, showExcavation: true },
        }));
        callbacksRef.current.onSelect({ type: 'foundation', id: fd.id });
        drawStart3D = drawContinuityRef.current === 'continuous' ? b : null;
        if (!drawStart3D) {
          ghostWallMesh.visible = false;
          setSnapBadge({ label: `Đã vẽ 1 đoạn ${def.short}` });
        }
        return;
      }

      if (activeTool === 'dimension') {
        const dim: DimensionLine = {
          id: uid('dim'),
          x1: a.x,
          y1: a.y,
          x2: b.x,
          y2: b.y,
          offset: -0.55,
        };
        callbacksRef.current.onCommitPlan((prev) => ({ ...prev, dimensions: [...prev.dimensions, dim] }));
        callbacksRef.current.onSelect({ type: 'dimension', id: dim.id });
        cancelDrawChain();
        return;
      }

      const isPart = activeTool === 'partition';
      const isFence = activeTool === 'fence';
      const newWall: Wall = {
        id: uid('w'),
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
        thickness: isFence ? 0.16 : isPart ? planRef.current.settings.defaultPartitionThickness : planRef.current.settings.defaultWallThickness,
        height: isFence ? 1.9 : planRef.current.settings.defaultWallHeight,
        material: isFence ? 'stone_split' : isPart ? 'plaster_cream' : 'plaster_white',
        color: isFence ? '#9C968C' : isPart ? '#ECE5D6' : '#F3F2EE',
        isPartition: isPart,
        isFence,
        level: Math.max(0, activeLevelRef.current),
      };
      callbacksRef.current.onCommitPlan((prev) => ({ ...prev, walls: [...prev.walls, newWall] }));
      callbacksRef.current.onSelect({ type: 'wall', id: newWall.id });
      drawStart3D = drawContinuityRef.current === 'continuous' ? b : null;
      if (!drawStart3D) {
        ghostWallMesh.visible = false;
        setSnapBadge({ label: 'Đã vẽ 1 đoạn (chế độ Vẽ đơn)' });
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      activePointers.add(e.pointerId);
      pointerDownPos = { x: e.clientX, y: e.clientY };

      if (modeRef.current === 'walk') {
        walkState.draggingLook = true;
        walkState.lastLX = e.clientX;
        walkState.lastLY = e.clientY;
        return;
      }
      if (e.button === 2 && (drawStart3D || dimStart3D)) {
        cancelDrawChain();
        return;
      }

      // Two-finger touch pinch/pan always regains camera control!
      if (activePointers.size >= 2) {
        if (drawGestureActive) {
          drawGestureActive = false;
          drawGestureStart = null;
          ghostWallMesh.visible = false;
        }
        controls.enabled = !effectiveCamLockRef.current && !gizmoDragging;
        return;
      }

      // Single-finger / left-drag during a draw tool temporarily pauses OrbitControls
      // ONLY for this stroke so dragging creates the object without spinning the camera!
      const activeTool = toolRef.current;
      if (e.button === 0 && !gizmoDragging && isDragDrawTool(activeTool)) {
        setMouseNDC(e);
        raycaster.setFromCamera(_ndc, orbitCam);
        if (raycaster.ray.intersectPlane(_floorPlane, _hitPt)) {
          const anchor = activeTool === 'dimension' ? dimStart3D : drawStart3D;
          const snap = findBestSnapPoint({ x: _hitPt.x, y: _hitPt.z }, planRef.current, 0.42, anchor);
          drawGestureActive = true;
          drawGestureStart = snap.pt;
          controls.enabled = false;
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (modeRef.current === 'walk') {
        if (document.pointerLockElement === renderer.domElement) {
          walkState.yaw -= e.movementX * 0.0024;
          walkState.pitch = THREE.MathUtils.clamp(walkState.pitch - e.movementY * 0.0022, -0.82, 0.82);
        } else if (walkState.draggingLook) {
          const dx = e.clientX - walkState.lastLX;
          const dy = e.clientY - walkState.lastLY;
          walkState.lastLX = e.clientX;
          walkState.lastLY = e.clientY;
          walkState.yaw -= dx * 0.0052;
          walkState.pitch = THREE.MathUtils.clamp(walkState.pitch - dy * 0.0042, -0.82, 0.82);
        }
        return;
      }

      const pendingKind = pendingPlaceKindRef.current;
      if (pendingKind) {
        snapRing.visible = false;
        ghostWallMesh.visible = false;
        previewPlacementAt(pendingKind, e.clientX, e.clientY, e.altKey);
        return;
      }

      const activeTool = toolRef.current;
      if (
        activeTool === 'wall' ||
        activeTool === 'partition' ||
        activeTool === 'fence' ||
        activeTool === 'dimension' ||
        activeTool === 'drain_stream' ||
        activeTool === 'foundation'
      ) {
        placementGhostGroup.visible = false;
        setMouseNDC(e);
        raycaster.setFromCamera(_ndc, orbitCam);
        if (raycaster.ray.intersectPlane(_floorPlane, _hitPt)) {
          const anchor = drawGestureActive && drawGestureStart ? drawGestureStart : activeTool === 'dimension' ? dimStart3D : drawStart3D;
          const snap = findBestSnapPoint({ x: _hitPt.x, y: _hitPt.z }, planRef.current, 0.42, anchor);
          snapRing.position.set(snap.pt.x, 0.05, snap.pt.y);
          snapRing.visible = true;

          if (anchor && (activeTool !== 'foundation' || FOUNDATION_DEFS[fdKindRef.current].isLinear)) {
            const len = dist(anchor.x, anchor.y, snap.pt.x, snap.pt.y);
            const ang = Math.atan2(snap.pt.y - anchor.y, snap.pt.x - anchor.x);
            const isFd = activeTool === 'foundation';
            const fdDef = FOUNDATION_DEFS[fdKindRef.current];
            const h = isFd ? fdDef.height : activeTool === 'fence' ? 1.9 : activeTool === 'dimension' ? 0.08 : planRef.current.settings.defaultWallHeight;
            const th = isFd ? fdDef.width : activeTool === 'partition' ? 0.1 : activeTool === 'fence' ? 0.16 : activeTool === 'dimension' ? 0.06 : planRef.current.settings.defaultWallThickness;
            ghostWallMesh.scale.set(Math.max(0.05, len), h, th);
            ghostWallMesh.position.set((anchor.x + snap.pt.x) / 2, isFd ? -h / 2 : h / 2, (anchor.y + snap.pt.y) / 2);
            ghostWallMesh.rotation.y = -ang;
            ghostWallMesh.visible = true;
            setSnapBadge({
              label: snap.label || (isFd ? fdDef.short : 'Điểm bắt'),
              distText: formatLength(len, planRef.current.settings.unit),
            });
          } else {
            ghostWallMesh.visible = false;
            setSnapBadge(snap.label ? { label: snap.label } : activeTool === 'foundation' ? { label: `Chạm để đặt ${FOUNDATION_DEFS[fdKindRef.current].short}` } : null);
          }
          if (!loopRunning) requestRender();
        }
      } else {
        snapRing.visible = false;
        ghostWallMesh.visible = false;
        placementGhostGroup.visible = false;
        if (snapBadge) setSnapBadge(null);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      activePointers.delete(e.pointerId);
      if (modeRef.current === 'walk') {
        walkState.draggingLook = false;
        const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
        if (moved < 6 && walkState.targetDoorId) {
          toggleDoorById(walkState.targetDoorId);
        }
        return;
      }

      const activeTool = toolRef.current;
      const wasDrawGesture = drawGestureActive;
      const gestureStart = drawGestureStart;
      drawGestureActive = false;
      drawGestureStart = null;
      // Restore orbit controls immediately after the draw gesture finishes!
      controls.enabled = !effectiveCamLockRef.current && !gizmoDragging;

      if (gizmoDragging || e.button !== 0) return;

      const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      setMouseNDC(e);
      raycaster.setFromCamera(_ndc, orbitCam);

      // Drag-to-draw completion (creates wall/fence/grade_beam/strip_footing/dimension in ONE smooth drag without rotating!)
      if (wasDrawGesture && gestureStart && moved > 10 && isDragDrawTool(activeTool)) {
        if (raycaster.ray.intersectPlane(_floorPlane, _hitPt)) {
          const snap = findBestSnapPoint({ x: _hitPt.x, y: _hitPt.z }, planRef.current, 0.42, gestureStart);
          if (dist(gestureStart.x, gestureStart.y, snap.pt.x, snap.pt.y) >= 0.22) {
            commitLinearSegment(activeTool, gestureStart, snap.pt);
            ghostWallMesh.visible = false;
            return;
          }
        }
        return;
      }

      if (moved > 8) return;

      // 0. Precision click-to-place from Catalog (supports wall/floor/ceiling host & clash tint)
      const pendingKind = pendingPlaceKindRef.current;
      if (pendingKind) {
        const res = previewPlacementAt(pendingKind, e.clientX, e.clientY, e.altKey);
        if (res) {
          if (callbacksRef.current.onPlaceFurnitureItem) {
            callbacksRef.current.onPlaceFurnitureItem(finalizePlacedItem(res));
          } else {
            onAddFurnitureAt(pendingKind, res.x, res.y);
            callbacksRef.current.onClearPendingPlace?.();
          }
          hidePlacementGhost();
          setSnapBadge(null);
        }
        return;
      }

      // 1a. 3D Foundation / Grade Beam placement (point = 1 tap, linear = 2 tap or drag!)
      if (activeTool === 'foundation') {
        if (raycaster.ray.intersectPlane(_floorPlane, _hitPt)) {
          const fk = fdKindRef.current;
          const def = FOUNDATION_DEFS[fk];
          const snap = findBestSnapPoint({ x: _hitPt.x, y: _hitPt.z }, planRef.current, 0.42, drawStart3D);
          if (def.isLinear) {
            if (!drawStart3D) {
              drawStart3D = snap.pt;
              setSnapBadge({ label: `Chọn điểm cuối ${def.short} (hoặc kéo trực tiếp)` });
            } else if (dist(drawStart3D.x, drawStart3D.y, snap.pt.x, snap.pt.y) >= 0.22) {
              commitLinearSegment('foundation', drawStart3D, snap.pt);
            }
          } else {
            const fd: FoundationItem = {
              id: uid('fd'),
              name: def.name,
              kind: fk,
              x: snap.pt.x,
              y: snap.pt.y,
              width: def.width,
              depth: def.depth,
              height: def.height,
              excavationDepth: def.excavationDepth,
              rotation: 0,
              concreteColor: '#8E96A0',
            };
            callbacksRef.current.onCommitPlan((prev) => ({
              ...prev,
              foundations: [...(prev.foundations || []), fd],
              settings: { ...prev.settings, showExcavation: true },
            }));
            callbacksRef.current.onSelect({ type: 'foundation', id: fd.id });
            setSnapBadge({ label: `Đã đặt ${def.short}` });
          }
        }
        return;
      }

      // 1. 3D Wall / Partition / Fence drawing (2-tap fallback)
      if (activeTool === 'wall' || activeTool === 'partition' || activeTool === 'fence') {
        if (raycaster.ray.intersectPlane(_floorPlane, _hitPt)) {
          const snap = findBestSnapPoint({ x: _hitPt.x, y: _hitPt.z }, planRef.current, 0.42, drawStart3D);
          if (!drawStart3D) {
            drawStart3D = snap.pt;
            setSnapBadge({ label: 'Chọn điểm cuối hoặc kéo trực tiếp (Esc để dừng)' });
          } else if (dist(drawStart3D.x, drawStart3D.y, snap.pt.x, snap.pt.y) >= 0.2) {
            commitLinearSegment(activeTool, drawStart3D, snap.pt);
          }
        }
        return;
      }

      // 1b. 3D Floor Void placement
      if (activeTool === 'void') {
        if (raycaster.ray.intersectPlane(_floorPlane, _hitPt)) {
          const snap = findBestSnapPoint({ x: _hitPt.x, y: _hitPt.z }, planRef.current, 0.35);
          onAddFurnitureAt('floor_void', snap.pt.x, snap.pt.y);
        }
        return;
      }

      // 1b2. 3D Drainage Stream / Trench / Culvert placement
      if (activeTool === 'drain_stream') {
        if (raycaster.ray.intersectPlane(_floorPlane, _hitPt)) {
          const snap = findBestSnapPoint({ x: _hitPt.x, y: _hitPt.z }, planRef.current, 0.35);
          const selId = selectionRef.current?.type === 'stream' ? selectionRef.current.id : null;
          const curStr = selId ? (planRef.current.drainageStreams || []).find((s) => s.id === selId) : undefined;
          const sk = streamKindRef.current;
          if (curStr) {
            callbacksRef.current.onCommitPlan((prev) => ({
              ...prev,
              drainageStreams: (prev.drainageStreams || []).map((s) =>
                s.id === curStr.id ? { ...s, points: [...s.points, snap.pt] } : s
              ),
            }));
            setSnapBadge({ label: `Đã thêm điểm #${curStr.points.length + 1} (${DRAINAGE_STREAM_DEFS[sk].short})` });
          } else {
            const def = DRAINAGE_STREAM_DEFS[sk];
            const st: DrainageStream = {
              id: uid('str'),
              name: def.name,
              kind: sk,
              points: [snap.pt],
              width: def.width,
              depth: def.depth,
              flowDir: 'forward',
              level: Math.max(0, activeLevelRef.current),
            };
            callbacksRef.current.onCommitPlan((prev) => ({ ...prev, drainageStreams: [...(prev.drainageStreams || []), st] }));
            callbacksRef.current.onSelect({ type: 'stream', id: st.id });
            setSnapBadge({ label: `Đã đặt điểm đầu ${def.short} — click tiếp để nối` });
          }
        }
        return;
      }

      // 1c. 3D MEP Network Routing directly on walls / floor / ceiling / underground / roof
      if (activeTool === 'mep_run') {
        const cfg = mepConfigRef.current;
        const baseElev = getLevelElevation(planRef.current, activeLevelRef.current);
        const wallH = planRef.current.settings.defaultWallHeight || 3.0;
        const safeElev = Number.isFinite(cfg.elev) ? cfg.elev : MEP_HOST_DEFS[cfg.host].defaultElev(wallH, cfg.system);
        let px = 0;
        let py = 0;
        let pelev = safeElev;
        let ok = false;

        if (cfg.host === 'wall') {
          const wHits = raycaster.intersectObjects(planRoot.children, true);
          const wallHit = wHits.find((h) => h.object.userData?.targetType === 'wall' && h.object.userData.id);
          if (wallHit) {
            px = Math.round(wallHit.point.x * 20) / 20;
            py = Math.round(wallHit.point.z * 20) / 20;
            pelev = Math.round((wallHit.point.y - baseElev) * 20) / 20;
            ok = true;
          }
        }
        if (!ok) {
          const targetPlaneY = baseElev + safeElev;
          const mepPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -targetPlaneY);
          if (raycaster.ray.intersectPlane(mepPlane, _hitPt)) {
            const snap = findBestSnapPoint({ x: _hitPt.x, y: _hitPt.z }, planRef.current, 0.35);
            px = snap.pt.x;
            py = snap.pt.y;
            pelev = safeElev;
            ok = true;
          } else if (raycaster.ray.intersectPlane(_floorPlane, _hitPt)) {
            const snap = findBestSnapPoint({ x: _hitPt.x, y: _hitPt.z }, planRef.current, 0.35);
            px = snap.pt.x;
            py = snap.pt.y;
            pelev = safeElev;
            ok = true;
          }
        }
        if (ok) {
          const selId = selectionRef.current?.type === 'mep' ? selectionRef.current.id : null;
          const curMep = selId ? (planRef.current.mepRuns || []).find((m) => m.id === selId && m.system === cfg.system) : undefined;
          const newPt: MepPoint = { x: px, y: py, elevation: pelev };
          if (curMep) {
            callbacksRef.current.onCommitPlan((prev) => ({
              ...prev,
              mepRuns: (prev.mepRuns || []).map((m) => (m.id === curMep.id ? { ...m, points: [...m.points, newPt] } : m)),
            }));
            setSnapBadge({ label: `Đã thêm điểm 3D #${curMep.points.length + 1} (${MEP_HOST_DEFS[cfg.host].short} ${pelev.toFixed(2)}m)` });
          } else {
            const def = MEP_SYSTEM_DEFS[cfg.system];
            const run: MepRun = {
              id: uid('mep'),
              name: `${def.short} (${MEP_HOST_DEFS[cfg.host].short})`,
              system: cfg.system,
              hostSurface: cfg.host,
              points: [newPt],
              diameterMm: def.defaultDiameterMm,
              level: activeLevelRef.current,
            };
            callbacksRef.current.onCommitPlan((prev) => ({ ...prev, mepRuns: [...(prev.mepRuns || []), run] }));
            callbacksRef.current.onSelect({ type: 'mep', id: run.id });
            setSnapBadge({ label: `Điểm đầu 3D đã đặt — click tiếp để nối ống/dây` });
          }
        }
        return;
      }

      // 2. 3D Dimension tape-measure tool
      if (activeTool === 'dimension') {
        if (raycaster.ray.intersectPlane(_floorPlane, _hitPt)) {
          const snap = findBestSnapPoint({ x: _hitPt.x, y: _hitPt.z }, planRef.current, 0.45, dimStart3D);
          if (!dimStart3D) {
            dimStart3D = snap.pt;
            setSnapBadge({ label: 'Chọn điểm cuối đo Dim' });
          } else if (dist(dimStart3D.x, dimStart3D.y, snap.pt.x, snap.pt.y) >= 0.2) {
            const dim: DimensionLine = {
              id: uid('dim'),
              x1: dimStart3D.x,
              y1: dimStart3D.y,
              x2: snap.pt.x,
              y2: snap.pt.y,
              offset: -0.55,
            };
            callbacksRef.current.onCommitPlan((prev) => ({ ...prev, dimensions: [...prev.dimensions, dim] }));
            callbacksRef.current.onSelect({ type: 'dimension', id: dim.id });
            cancelDrawChain();
          }
        }
        return;
      }

      // 3. 3D Door / Window placement on wall faces
      if (activeTool === 'door' || activeTool === 'window') {
        const wHits = raycaster.intersectObjects(planRoot.children, true);
        const wallHit = wHits.find((h) => h.object.userData?.targetType === 'wall' && h.object.userData.id);
        if (wallHit) {
          const wid = wallHit.object.userData.id as string;
          const wall = planRef.current.walls.find((w) => w.id === wid);
          if (wall) {
            const wLen = wallLength(wall);
            const proj = projectPointToSegment(wallHit.point.x, wallHit.point.z, wall.x1, wall.y1, wall.x2, wall.y2);
            const opKind = activeOpeningKindRef.current;
            const def = OPENING_DEFS[opKind];
            const safeW = Math.min(def.width, Math.max(0.5, wLen - 0.16));
            const halfT = safeW / (2 * wLen);
            const t = clamp(proj.t, halfT, 1 - halfT);
            const op: Opening = {
              id: uid('op'),
              wallId: wall.id,
              kind: opKind,
              t,
              width: safeW,
              height: def.height,
              sillHeight: def.sillHeight,
              flipSwing: false,
              flipHinge: false,
              openRatio: def.isWindow ? 0 : 0.25,
              frameColor: def.frameColor,
              leafColor: def.leafColor,
            };
            callbacksRef.current.onCommitPlan((prev) => ({ ...prev, openings: [...prev.openings, op] }));
            callbacksRef.current.onSelect({ type: 'opening', id: op.id });
          }
        }
        return;
      }

      // 4. Hit test scene objects for Paint / Delete / Select
      const hits = raycaster.intersectObjects([...furnitureGroup.children, ...planRoot.children], true);
      if (activeTool === 'paint') {
        const hit = hits.find((h) => h.object.userData?.targetType && h.object.userData.id);
        if (hit) {
          const ud = hit.object.userData;
          const pc = paintConfigRef.current;
          if (ud.targetType === 'wall') {
            callbacksRef.current.onCommitPlan((prev) => ({
              ...prev,
              walls: prev.walls.map((w) => (w.id === ud.id ? { ...w, material: pc.wallMat, color: pc.color } : w)),
            }));
          } else if (ud.targetType === 'room') {
            callbacksRef.current.onCommitPlan((prev) => ({
              ...prev,
              rooms: prev.rooms.map((r) => (r.id === ud.id ? { ...r, floorMaterial: pc.floorMat, floorColor: pc.color } : r)),
            }));
          } else if (ud.targetType === 'furniture') {
            callbacksRef.current.onCommitPlan((prev) => ({
              ...prev,
              furniture: prev.furniture.map((f) => (f.id === ud.id ? { ...f, primaryColor: pc.color } : f)),
            }));
          } else if (ud.targetType === 'opening') {
            callbacksRef.current.onCommitPlan((prev) => ({
              ...prev,
              openings: prev.openings.map((o) => (o.id === ud.id ? { ...o, leafColor: pc.color } : o)),
            }));
          }
        }
        return;
      }

      if (activeTool === 'delete') {
        const hit = hits.find((h) => h.object.userData?.targetType && h.object.userData.id);
        if (hit) {
          const ud = hit.object.userData;
          if (ud.targetType === 'furniture') {
            callbacksRef.current.onCommitPlan((prev) => ({ ...prev, furniture: prev.furniture.filter((x) => x.id !== ud.id) }));
          } else if (ud.targetType === 'opening') {
            callbacksRef.current.onCommitPlan((prev) => ({ ...prev, openings: prev.openings.filter((x) => x.id !== ud.id) }));
          } else if (ud.targetType === 'wall') {
            callbacksRef.current.onCommitPlan((prev) => ({
              ...prev,
              walls: prev.walls.filter((x) => x.id !== ud.id),
              openings: prev.openings.filter((o) => o.wallId !== ud.id),
            }));
          } else if (ud.targetType === 'room') {
            callbacksRef.current.onCommitPlan((prev) => ({ ...prev, rooms: prev.rooms.filter((x) => x.id !== ud.id) }));
          } else if (ud.targetType === 'roof') {
            callbacksRef.current.onCommitPlan((prev) => ({ ...prev, roofs: (prev.roofs || []).filter((x) => x.id !== ud.id) }));
          } else if (ud.targetType === 'foundation') {
            callbacksRef.current.onCommitPlan((prev) => ({ ...prev, foundations: (prev.foundations || []).filter((x) => x.id !== ud.id) }));
          } else if (ud.targetType === 'mep') {
            callbacksRef.current.onCommitPlan((prev) => ({ ...prev, mepRuns: (prev.mepRuns || []).filter((x) => x.id !== ud.id) }));
          } else if (ud.targetType === 'stream') {
            callbacksRef.current.onCommitPlan((prev) => ({ ...prev, drainageStreams: (prev.drainageStreams || []).filter((x) => x.id !== ud.id) }));
          }
          callbacksRef.current.onSelect(null);
        }
        return;
      }

      // Default SELECT in 3D (plus Source -> Terminal MEP auto-connect!)
      if (hits.length > 0) {
        const ud = hits[0].object.userData;
        if (ud?.targetType === 'furniture' && ud.id && mepConfigRef.current.connectFromId && callbacksRef.current.onMepDeviceClick) {
          callbacksRef.current.onMepDeviceClick(ud.id);
          return;
        }
        if (ud?.targetType === 'opening' && ud.id) {
          toggleDoorById(ud.id);
          callbacksRef.current.onSelect({ type: 'opening', id: ud.id });
        } else if (ud?.targetType && ud.id) {
          callbacksRef.current.onSelect({ type: ud.targetType, id: ud.id });
        }
      } else {
        callbacksRef.current.onSelect(null);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === 'Escape' && modeRef.current === '3d') {
        if (pendingPlaceKindRef.current && callbacksRef.current.onClearPendingPlace) {
          callbacksRef.current.onClearPendingPlace();
          hidePlacementGhost();
          setSnapBadge(null);
          return;
        }
        cancelDrawChain();
      }
      if (modeRef.current === 'walk') {
        walkState.keys.add(e.code);
        if (e.code === 'Space') {
          e.preventDefault();
          if (walkModeRef.current !== 'noclip') triggerWalkJump();
        } else if (e.code === 'KeyF' && walkState.targetDoorId) {
          toggleDoorById(walkState.targetDoorId);
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      walkState.keys.delete(e.code);
    };
    const onLockChange = () => {
      setPointerLocked(document.pointerLockElement === renderer.domElement);
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    document.addEventListener('pointerlockchange', onLockChange);

    const onResize = () => {
      if (disposed) return;
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 600;
      orbitCam.aspect = w / h;
      orbitCam.updateProjectionMatrix();
      walkCam.aspect = w / h;
      walkCam.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (!loopRunning) requestRender();
    };
    const obs = new ResizeObserver(onResize);
    obs.observe(container);

    const onContextLost = (e: Event) => e.preventDefault();
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    sceneApiRef.current = {
      rebuildScene,
      rebuildSurroundings,
      updateLighting,
      syncGizmo,
      syncCamLock,
      nudgeCamera,
      cancelDrawChain,
      applyCameraPreset,
      exportPng,
      raycastDropWorld,
      previewPlacementAt,
      hidePlacementGhost,
      enterWalk,
      enterOrbit,
      setWalkHold,
      triggerWalkJump,
      toggleWalkCrouch,
      requestRender,
      ensureLoop,
      getCanvas: () => renderer.domElement,
    };

    updateLighting();
    rebuildSurroundings();
    rebuildScene();
    const b = computePlanBounds(planRef.current);
    const maxDim = Math.max(b.width, b.height, 7);
    orbitCam.position.set(b.cx + maxDim * 1.15, maxDim * 0.92, b.cy + maxDim * 1.32);
    controls.target.set(b.cx, 0.7, b.cy);
    controls.update();
    if (!isSoftwareGl) renderer.compile(scene, orbitCam);
    if (modeRef.current === 'walk') enterWalk();
    else ensureLoop();

    return () => {
      disposed = true;
      cancelAllFrames();
      obs.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      document.removeEventListener('pointerlockchange', onLockChange);
      tControls.dispose();
      controls.dispose();
      texLib.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneApiRef.current = null;
    };
  }, []);

  // Reactive scene updates
  useEffect(() => {
    sceneApiRef.current?.updateLighting();
    sceneApiRef.current?.rebuildScene();
  }, [plan, selection, wallCut, lighting, phase, activeLevel, showAllLevels, renderStyle, tool]);

  // Auto-frame elevated overview whenever entering Móng (-1) or Foundation phase so user never stares into a wall!
  useEffect(() => {
    if (mode === '3d' && (activeLevel === -1 || phase === 'foundation')) {
      sceneApiRef.current?.applyCameraPreset('overview');
    }
  }, [activeLevel, phase, mode]);

  useEffect(() => {
    sceneApiRef.current?.syncGizmo();
    sceneApiRef.current?.syncCamLock();
    if (tool !== 'wall' && tool !== 'partition' && tool !== 'fence' && tool !== 'dimension' && tool !== 'drain_stream' && tool !== 'foundation' && !pendingPlaceKind) {
      sceneApiRef.current?.cancelDrawChain();
    }
    if (!pendingPlaceKind) {
      sceneApiRef.current?.hidePlacementGhost();
    }
  }, [tool, gizmoMode, selection, effectiveCamLock, pendingPlaceKind]);

  useEffect(() => {
    sceneApiRef.current?.updateLighting();
  }, [lighting]);

  useEffect(() => {
    sceneApiRef.current?.rebuildSurroundings();
  }, [envOptions, lighting, plan.id]);

  useEffect(() => {
    sceneApiRef.current?.ensureLoop();
  }, [cinematicPreset, cinematicPlaying, cinematicSpeed, isRecording]);

  useEffect(() => {
    if (mode === 'walk') sceneApiRef.current?.enterWalk();
    else sceneApiRef.current?.enterOrbit();
  }, [mode]);

  useEffect(() => {
    return () => {
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const stopRecording = useCallback(() => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') rec.stop();
    setIsRecording(false);
    isRecordingRef.current = false;
  }, []);

  const toggleRecording = useCallback(() => {
    if (isRecording) {
      stopRecording();
      return;
    }
    setRecordNotice(null);
    const canvas = sceneApiRef.current?.getCanvas();
    if (!canvas || typeof MediaRecorder === 'undefined' || !canvas.captureStream) {
      setRecordNotice('Trình duyệt này chưa hỗ trợ quay video WebM trực tiếp.');
      return;
    }
    try {
      const stream = canvas.captureStream(30);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : MediaRecorder.isTypeSupported('video/webm')
        ? 'video/webm'
        : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recordedChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(recordedChunksRef.current, { type: mimeType || 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${planRef.current.name.replace(/\s+/g, '_')}_video.webm`;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      };
      recorder.start(250);
      mediaRecorderRef.current = recorder;
      setRecordSeconds(0);
      setIsRecording(true);
      isRecordingRef.current = true;
      sceneApiRef.current?.ensureLoop();
      recordTimerRef.current = window.setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    } catch {
      setRecordNotice('Không thể khởi tạo quay video trên thiết bị này.');
    }
  }, [isRecording, stopRecording]);

  const handleDragOver3D = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    const draggedKind = pendingPlaceKindRef.current;
    if (draggedKind) {
      sceneApiRef.current?.previewPlacementAt(draggedKind, e.clientX, e.clientY, e.altKey);
    }
  };

  const handleDrop3D = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const kind = e.dataTransfer.getData('text/furniture-kind') as FurnitureKind;
    sceneApiRef.current?.hidePlacementGhost();
    setSnapBadge(null);
    if (!kind) return;
    const res = sceneApiRef.current?.previewPlacementAt(kind, e.clientX, e.clientY, e.altKey);
    sceneApiRef.current?.hidePlacementGhost();
    if (res && onPlaceFurnitureItem) {
      onPlaceFurnitureItem(finalizePlacedItem(res));
      return;
    }
    const hit = sceneApiRef.current?.raycastDropWorld(e.clientX, e.clientY);
    if (hit) onAddFurnitureAt(kind, hit.x, hit.y);
    else {
      const b = computePlanBounds(plan);
      onAddFurnitureAt(kind, b.cx, b.cy);
    }
  };

  const requestLock = useCallback(() => {
    const canvas = mountRef.current?.querySelector('canvas');
    if (canvas && canvas.requestPointerLock) {
      try {
        canvas.requestPointerLock();
      } catch {
        // fallback drag-look remains active
      }
    }
  }, []);

  const fmtTime = (sec: number) =>
    `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

  return (
    <div
      className="relative w-full h-full overflow-hidden bg-[#D4E3F0]"
      onDragOver={handleDragOver3D}
      onDragLeave={() => sceneApiRef.current?.hidePlacementGhost()}
      onDrop={handleDrop3D}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Isolated WebGL mount container */}
      <div ref={mountRef} className="w-full h-full touch-none" />

      {/* Virtual 3D Camera Pad & Auto-Lock Control (Phím ảo 3D) */}
      {mode === '3d' && (
        <div className="pointer-events-auto absolute top-3 right-3 z-10 flex flex-col items-end gap-1.5">
          <div className="flex items-center gap-1 rounded-lg border border-[#D8DDE5] bg-white/95 p-1 shadow-sm">
            <button
              type="button"
              onClick={() => setManualCamLock((v) => !v)}
              title={
                manualCamLock
                  ? 'Đang khóa góc nhìn cố định — bấm để mở khóa xoay'
                  : 'Khi kéo vẽ, khung hình tự giữ yên để vẽ chính xác; bấm để khóa hoàn toàn'
              }
              className={`flex items-center gap-1 rounded-md px-2 py-1 text-[10.5px] font-semibold transition-colors ${
                manualCamLock
                  ? 'bg-amber-500 text-white'
                  : 'text-[#334155] hover:bg-[#F1F3F6]'
              }`}
            >
              {manualCamLock ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
              <span className="hidden sm:inline">
                {manualCamLock ? 'Đang khóa' : 'Xoay tự do'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setCamPadOpen((v) => !v)}
              className={`rounded-md px-2 py-1 text-[10.5px] font-semibold transition-colors ${
                camPadOpen ? 'bg-[#1E5EFF] text-white' : 'text-[#334155] hover:bg-[#F1F3F6]'
              }`}
            >
              Phím ảo 3D
            </button>
          </div>
          {camPadOpen && (
            <div className="rounded-xl border border-[#D8DDE5] bg-white/95 p-2 shadow-md">
              <div className="grid grid-cols-3 gap-1 w-[112px]">
                <button
                  type="button"
                  title="Phóng to"
                  onClick={() => sceneApiRef.current?.nudgeCamera(0, 0, 0.84)}
                  className="flex items-center justify-center rounded-md border border-[#E2E6EC] bg-[#F8FAFC] p-1.5 text-[#171E29] hover:bg-[#E2E8F0] active:bg-[#CBD5E1]"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Nghiêng lên"
                  onClick={() => sceneApiRef.current?.nudgeCamera(0, -0.18, 1)}
                  className="flex items-center justify-center rounded-md border border-[#E2E6EC] bg-[#F8FAFC] p-1.5 text-[#171E29] hover:bg-[#E2E8F0] active:bg-[#CBD5E1]"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Thu nhỏ"
                  onClick={() => sceneApiRef.current?.nudgeCamera(0, 0, 1.18)}
                  className="flex items-center justify-center rounded-md border border-[#E2E6EC] bg-[#F8FAFC] p-1.5 text-[#171E29] hover:bg-[#E2E8F0] active:bg-[#CBD5E1]"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Xoay trái"
                  onClick={() => sceneApiRef.current?.nudgeCamera(0.28, 0, 1)}
                  className="flex items-center justify-center rounded-md border border-[#E2E6EC] bg-[#F8FAFC] p-1.5 text-[#171E29] hover:bg-[#E2E8F0] active:bg-[#CBD5E1]"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Về góc tổng thể"
                  onClick={() => sceneApiRef.current?.applyCameraPreset('overview')}
                  className="flex items-center justify-center rounded-md border border-[#1E5EFF]/30 bg-[#1E5EFF]/10 p-1.5 text-[#1E5EFF] hover:bg-[#1E5EFF]/20"
                >
                  <Compass className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Xoay phải"
                  onClick={() => sceneApiRef.current?.nudgeCamera(-0.28, 0, 1)}
                  className="flex items-center justify-center rounded-md border border-[#E2E6EC] bg-[#F8FAFC] p-1.5 text-[#171E29] hover:bg-[#E2E8F0] active:bg-[#CBD5E1]"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Nhìn từ trên cao"
                  onClick={() => sceneApiRef.current?.applyCameraPreset('top')}
                  className="flex items-center justify-center rounded-md border border-[#E2E6EC] bg-[#F8FAFC] px-1 py-1 text-[9.5px] font-semibold text-[#334155] hover:bg-[#E2E8F0]"
                >
                  Top
                </button>
                <button
                  type="button"
                  title="Nghiêng xuống"
                  onClick={() => sceneApiRef.current?.nudgeCamera(0, 0.18, 1)}
                  className="flex items-center justify-center rounded-md border border-[#E2E6EC] bg-[#F8FAFC] p-1.5 text-[#171E29] hover:bg-[#E2E8F0] active:bg-[#CBD5E1]"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Nhìn mặt tiền"
                  onClick={() => sceneApiRef.current?.applyCameraPreset('front')}
                  className="flex items-center justify-center rounded-md border border-[#E2E6EC] bg-[#F8FAFC] px-1 py-1 text-[9.5px] font-semibold text-[#334155] hover:bg-[#E2E8F0]"
                >
                  Trước
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Projected 3D Dimension Labels */}
      {mode === '3d' &&
        dimLabels.map((dl) => (
          <button
            key={dl.id}
            type="button"
            onClick={() => onSelect({ type: 'dimension', id: dl.id })}
            style={{ left: dl.x, top: dl.y }}
            className={`absolute -translate-x-1/2 -translate-y-1/2 rounded px-1.5 py-0.5 text-[10px] font-mono-num font-semibold shadow-sm border ${
              dl.selected
                ? 'bg-[#1E5EFF] text-white border-[#1E5EFF]'
                : 'bg-white/95 text-[#171E29] border-[#CBD5E1] hover:border-[#1E5EFF]'
            }`}
          >
            {dl.text}
          </button>
        ))}

      {/* Live 3D tool snap & distance badge */}
      {mode === '3d' && snapBadge && (
        <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 flex items-center gap-2 rounded-lg bg-[#171E29]/95 px-3 py-1.5 text-[11px] font-medium text-white shadow-md">
          <span>{snapBadge.label}</span>
          {snapBadge.distText && (
            <span className="font-mono-num text-[#93C5FD]">{snapBadge.distText}</span>
          )}
        </div>
      )}

      {/* Unity 3D Transform Gizmo Switcher (when selecting in 3D) */}
      {mode === '3d' && tool === 'select' && selection?.type === 'furniture' && (
        <div className="pointer-events-auto absolute top-3 left-3 flex items-center gap-0.5 rounded-lg border border-[#D8DDE5] bg-white/96 p-1 shadow-sm">
          {(
            [
              { id: 'translate', label: 'Di chuyển', key: 'W', icon: Move },
              { id: 'rotate', label: 'Xoay', key: 'E', icon: RotateCw },
              { id: 'scale', label: 'Cỡ', key: 'R', icon: Maximize2 },
            ] as const
          ).map((g) => {
            const Icon = g.icon;
            const active = gizmoMode === g.id;
            return (
              <button
                key={g.id}
                type="button"
                title={`${g.label} (${g.key})`}
                onClick={() => onGizmoModeChange(g.id)}
                className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                  active ? 'bg-[#1E5EFF] text-white' : 'text-[#475569] hover:bg-[#F1F3F6]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{g.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Recording indicator chip */}
      {isRecording && (
        <div className="pointer-events-auto absolute top-3 right-3 flex items-center gap-2 rounded-lg bg-[#991B1B] px-3 py-1.5 text-xs font-semibold text-white shadow-lg">
          <span className="w-2 h-2 rounded-full bg-white" />
          <span className="font-mono-num">Đang quay {fmtTime(recordSeconds)}</span>
          <button
            type="button"
            onClick={stopRecording}
            className="ml-1 flex items-center gap-1 rounded bg-white/20 px-2 py-0.5 text-[11px] hover:bg-white/30"
          >
            <Square className="w-3 h-3 fill-current" /> Dừng & tải
          </button>
        </div>
      )}

      {recordNotice && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs text-amber-900 shadow">
          {recordNotice}
          <button type="button" onClick={() => setRecordNotice(null)} className="ml-2 underline font-medium">
            Đóng
          </button>
        </div>
      )}

      {/* First-Person Walkthrough HUD */}
      {mode === 'walk' && (
        <>
          {/* Center crosshair & door prompt */}
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2">
            <div className={`w-2 h-2 rounded-full ring-1 ring-black/50 ${walkDoorPrompt ? 'bg-[#38BDF8]' : 'bg-white/90'}`} />
            {walkDoorPrompt && (
              <span className="rounded bg-[#171E29]/90 px-2.5 py-1 text-[11px] font-medium text-white shadow">
                {walkDoorPrompt}
              </span>
            )}
          </div>

          {/* Minimap + Mode Switch */}
          <div className="pointer-events-auto absolute top-3 left-3 rounded-lg border border-black/15 bg-[#171E29]/92 p-2 text-white shadow-md">
            <div className="flex items-center justify-between gap-2 mb-1.5 text-[11px]">
              <span className="font-semibold truncate max-w-[115px]">{walkRoomName}</span>
              <span className="font-mono-num text-emerald-300">+{walkElevation.toFixed(2)}m</span>
            </div>
            <Minimap plan={plan} px={minimapPos.x} py={minimapPos.y} yaw={minimapPos.yaw} />
            <div className="mt-1.5 grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => setWalkMode('realistic')}
                className={`py-1 rounded text-[10px] font-semibold transition-colors ${
                  walkMode === 'realistic' ? 'bg-[#1E5EFF] text-white' : 'bg-white/10 text-white/75 hover:bg-white/20'
                }`}
              >
                Thực tế
              </button>
              <button
                type="button"
                onClick={() => setWalkMode('noclip')}
                className={`py-1 rounded text-[10px] font-semibold transition-colors ${
                  walkMode === 'noclip' ? 'bg-amber-500 text-[#171E29]' : 'bg-white/10 text-white/75 hover:bg-white/20'
                }`}
              >
                Đi xuyên / Bay
              </button>
            </div>
            <div className="mt-1 flex items-center justify-between gap-2 text-[9.5px] text-white/75">
              <span>{walkMode === 'noclip' ? 'E/Space Lên · Q/C Xuống' : 'WASD · F cửa · Leo thang'}</span>
              <button type="button" onClick={requestLock} className="underline hover:text-white shrink-0">
                {pointerLocked ? 'ESC' : 'Khóa chuột'}
              </button>
            </div>
          </div>

          {/* Mobile + Desktop Walk Controls */}
          <div className="pointer-events-auto absolute bottom-3 left-1/2 -translate-x-1/2 flex flex-wrap items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#171E29]/94 px-3 py-2 text-white shadow-lg max-w-[96vw]">
            <div className="flex items-center gap-1">
              {(
                [
                  { label: '↺', fwd: 0, strafe: 0, turn: 1, cls: 'px-2.5 bg-white/12 hover:bg-white/22 active:bg-white/30' },
                  { label: 'Trái', fwd: 0, strafe: -1, turn: 0, cls: 'px-2.5 bg-white/12 hover:bg-white/22 active:bg-white/30' },
                  { label: 'Tiến', fwd: 1, strafe: 0, turn: 0, cls: 'px-3.5 bg-[#1E5EFF] hover:bg-[#174CD6] active:bg-[#143EB0] font-medium' },
                  { label: 'Lùi', fwd: -1, strafe: 0, turn: 0, cls: 'px-3.5 bg-white/12 hover:bg-white/22 active:bg-white/30 font-medium' },
                  { label: 'Phải', fwd: 0, strafe: 1, turn: 0, cls: 'px-2.5 bg-white/12 hover:bg-white/22 active:bg-white/30' },
                  { label: '↻', fwd: 0, strafe: 0, turn: -1, cls: 'px-2.5 bg-white/12 hover:bg-white/22 active:bg-white/30' },
                ] as const
              ).map((b) => (
                <button
                  key={b.label}
                  type="button"
                  onPointerDown={() => sceneApiRef.current?.setWalkHold(b.fwd, b.strafe, b.turn, 0)}
                  onPointerUp={() => sceneApiRef.current?.setWalkHold(0, 0, 0, 0)}
                  onPointerLeave={() => sceneApiRef.current?.setWalkHold(0, 0, 0, 0)}
                  onPointerCancel={() => sceneApiRef.current?.setWalkHold(0, 0, 0, 0)}
                  className={`py-1.5 text-xs rounded select-none touch-none ${b.cls}`}
                >
                  {b.label}
                </button>
              ))}
            </div>
            <div className="w-px h-5 bg-white/15 hidden sm:block" />
            <div className="flex items-center gap-1">
              {walkMode === 'noclip' ? (
                <>
                  <button
                    type="button"
                    onPointerDown={() => sceneApiRef.current?.setWalkHold(0, 0, 0, 1)}
                    onPointerUp={() => sceneApiRef.current?.setWalkHold(0, 0, 0, 0)}
                    onPointerLeave={() => sceneApiRef.current?.setWalkHold(0, 0, 0, 0)}
                    className="px-2.5 py-1.5 rounded bg-amber-500 text-[#171E29] text-xs font-semibold select-none touch-none"
                  >
                    ▲ Lên
                  </button>
                  <button
                    type="button"
                    onPointerDown={() => sceneApiRef.current?.setWalkHold(0, 0, 0, -1)}
                    onPointerUp={() => sceneApiRef.current?.setWalkHold(0, 0, 0, 0)}
                    onPointerLeave={() => sceneApiRef.current?.setWalkHold(0, 0, 0, 0)}
                    className="px-2.5 py-1.5 rounded bg-white/15 hover:bg-white/25 text-xs font-semibold select-none touch-none"
                  >
                    ▼ Xuống
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => sceneApiRef.current?.triggerWalkJump()}
                    className="px-2.5 py-1.5 rounded bg-white/15 hover:bg-white/25 text-xs font-medium"
                  >
                    Nhảy
                  </button>
                  <button
                    type="button"
                    onClick={() => sceneApiRef.current?.toggleWalkCrouch()}
                    className={`px-2.5 py-1.5 rounded text-xs font-medium ${isCrouching ? 'bg-[#1E5EFF] text-white' : 'bg-white/15 hover:bg-white/25'}`}
                  >
                    Ngồi
                  </button>
                </>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-xs">
              <Footprints className="w-3.5 h-3.5 text-white/75" />
              <input
                type="range"
                min={1.1}
                max={1.95}
                step={0.05}
                value={eyeHeight}
                onChange={(e) => setEyeHeight(parseFloat(e.target.value))}
                className="w-16 accent-white"
              />
            </div>
            <button
              type="button"
              onClick={toggleRecording}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-medium ${isRecording ? 'bg-red-600 text-white' : 'bg-white/15 hover:bg-white/25'}`}
            >
              {isRecording ? <Square className="w-3 h-3 fill-current" /> : <Video className="w-3.5 h-3.5" />}
              {isRecording ? 'Dừng' : 'Quay'}
            </button>
            <button
              type="button"
              onClick={() => sceneApiRef.current?.exportPng()}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded bg-white/15 hover:bg-white/25 text-xs font-medium"
            >
              <Camera className="w-3.5 h-3.5" /> Ảnh
            </button>
          </div>
        </>
      )}

      {/* 3D Orbit Collapsible Bottom Control Dock */}
      {mode === '3d' && (
        <div className="pointer-events-none absolute bottom-2.5 left-1/2 -translate-x-1/2 flex flex-col items-center w-[96vw] max-w-[980px]">
          <button
            type="button"
            onClick={() => setDockOpen((v) => !v)}
            className="pointer-events-auto mb-0.5 flex items-center gap-1 rounded-t-lg border border-b-0 border-[#D8DDE5] bg-[#FFFFFF]/96 px-3 py-1 text-[11px] font-medium text-[#334155] hover:text-[#171E29] shadow-sm"
          >
            {dockOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            <span>{dockOpen ? 'Thu gọn điều khiển 3D' : 'Mở điều khiển 3D, quay phim & cảnh quan'}</span>
          </button>

          {dockOpen && (
            <div className="pointer-events-auto w-full rounded-xl border border-[#D8DDE5] bg-[#FFFFFF]/96 px-2.5 py-2 shadow-md space-y-1.5">
              {/* Row 1: Camera Presets + Wall Cut + Lighting + Capture */}
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <div className="flex items-center gap-0.5 overflow-x-auto">
                  <button type="button" onClick={() => sceneApiRef.current?.applyCameraPreset('overview')} className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-[#334155] hover:bg-[#F1F3F6] whitespace-nowrap">
                    <Compass className="w-3.5 h-3.5" /> Tổng thể
                  </button>
                  <button type="button" onClick={() => sceneApiRef.current?.applyCameraPreset('front')} className="px-2 py-1 rounded-lg text-[11px] font-medium text-[#334155] hover:bg-[#F1F3F6] whitespace-nowrap">
                    Mặt trước
                  </button>
                  <button type="button" onClick={() => sceneApiRef.current?.applyCameraPreset('top')} className="px-2 py-1 rounded-lg text-[11px] font-medium text-[#334155] hover:bg-[#F1F3F6] whitespace-nowrap">
                    Trên cao
                  </button>
                  <button type="button" onClick={() => sceneApiRef.current?.applyCameraPreset('living')} className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-[#334155] hover:bg-[#F1F3F6] whitespace-nowrap">
                    <Home className="w-3.5 h-3.5" /> Nội thất
                  </button>
                </div>

                <div className="w-px h-4 bg-[#E2E6EC] hidden sm:block" />

                <div className="flex items-center gap-0.5 rounded-lg bg-[#F1F3F6] p-0.5">
                  {(
                    [
                      { id: 'full', label: 'Đủ tường', icon: Layers },
                      { id: 'cutaway', label: 'Cắt 1.3m', icon: Eye },
                      { id: 'low', label: 'Thấp 0.4m', icon: Eye },
                      { id: 'roof', label: 'Hiện trần', icon: Layers },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onWallCutChange(item.id)}
                      className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                        wallCut === item.id ? 'bg-white text-[#171E29] shadow-sm' : 'text-[#556274] hover:text-[#171E29]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                {/* Technical Hidden-Line / Clay / Realistic Render Mode */}
                <div className="flex items-center gap-0.5 rounded-lg bg-[#F1F3F6] p-0.5">
                  {(
                    [
                      { id: 'realistic', label: 'Tả thực' },
                      { id: 'hidden_line', label: 'Nét ẩn' },
                      { id: 'clay', label: 'Trắng' },
                    ] as const
                  ).map((rs) => (
                    <button
                      key={rs.id}
                      type="button"
                      onClick={() => onRenderStyleChange(rs.id)}
                      className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                        renderStyle === rs.id ? 'bg-[#171E29] text-white shadow-sm' : 'text-[#556274] hover:text-[#171E29]'
                      }`}
                    >
                      {rs.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-0.5 rounded-lg bg-[#F1F3F6] p-0.5">
                  <button type="button" onClick={() => onLightingChange('day')} title="Ban ngày" className={`p-1.5 rounded-md ${lighting === 'day' ? 'bg-white text-[#171E29] shadow-sm' : 'text-[#556274]'}`}>
                    <Sun className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" onClick={() => onLightingChange('sunset')} title="Hoàng hôn" className={`p-1.5 rounded-md ${lighting === 'sunset' ? 'bg-white text-[#D97706] shadow-sm' : 'text-[#556274]'}`}>
                    <Sunset className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" onClick={() => onLightingChange('night')} title="Ban đêm" className={`p-1.5 rounded-md ${lighting === 'night' ? 'bg-white text-[#1E5EFF] shadow-sm' : 'text-[#556274]'}`}>
                    <Moon className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Quality / Mobile LOD budget selector */}
                <div className="flex items-center gap-0.5 rounded-lg bg-[#F1F3F6] p-0.5" title="Chất lượng đồ họa & ngân sách GPU/Mobile">
                  {(['high', 'balanced', 'mobile'] as RenderQualityTier[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        setQualityTier(t);
                        qualityTierRef.current = t;
                        applyQualityRef.current?.(t);
                      }}
                      className={`px-1.5 py-1 rounded-md text-[10.5px] font-medium transition-colors whitespace-nowrap ${
                        qualityTier === t ? 'bg-[#171E29] text-white shadow-sm' : 'text-[#556274] hover:text-[#171E29]'
                      }`}
                    >
                      {RENDER_QUALITY_PROFILES[t].label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => sceneApiRef.current?.exportPng()}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#171E29] text-white text-[11px] font-medium hover:bg-[#273244] whitespace-nowrap"
                  >
                    <Camera className="w-3.5 h-3.5" /> Chụp ảnh
                  </button>
                  <button
                    type="button"
                    onClick={toggleRecording}
                    className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap ${
                      isRecording
                        ? 'bg-[#B91C1C] text-white hover:bg-[#991B1B]'
                        : 'bg-[#1E5EFF] text-white hover:bg-[#174CD6]'
                    }`}
                  >
                    {isRecording ? <Square className="w-3 h-3 fill-current" /> : <Video className="w-3.5 h-3.5" />}
                    {isRecording ? `Dừng ${fmtTime(recordSeconds)}` : 'Quay phim'}
                  </button>
                </div>
              </div>

              {/* Row 2: Cinematic Auto-Tour & Surroundings toggles */}
              <div className="pt-1.5 border-t border-[#EEF1F5] flex flex-wrap items-center justify-center gap-2 text-[11px]">
                <div className="flex items-center gap-1">
                  <span className="text-[#64748B] font-medium hidden sm:inline">Góc quay:</span>
                  <select
                    value={cinematicPreset}
                    onChange={(e) => {
                      const val = e.target.value as CinematicPreset;
                      setCinematicPreset(val);
                      if (val !== 'none') setCinematicPlaying(true);
                    }}
                    className="rounded-md border border-[#DCE1E8] bg-[#F8F9FB] px-2 py-1 text-[11px] text-[#171E29] focus:border-[#1E5EFF] focus:outline-none"
                  >
                    {CINEMATIC_PRESETS.map((cp) => (
                      <option key={cp.id} value={cp.id}>{cp.label}</option>
                    ))}
                  </select>
                  {cinematicPreset !== 'none' && (
                    <>
                      <button
                        type="button"
                        onClick={() => setCinematicPlaying((v) => !v)}
                        title={cinematicPlaying ? 'Tạm dừng' : 'Tiếp tục quay'}
                        className="p-1 rounded-md border border-[#DCE1E8] text-[#171E29] hover:bg-[#F1F3F6]"
                      >
                        {cinematicPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      </button>
                      <select
                        value={cinematicSpeed}
                        onChange={(e) => setCinematicSpeed(parseFloat(e.target.value))}
                        className="font-mono-num rounded-md border border-[#DCE1E8] bg-[#F8F9FB] px-1.5 py-1 text-[11px] text-[#171E29]"
                      >
                        <option value={0.5}>0.5x</option>
                        <option value={1}>1x</option>
                        <option value={1.8}>1.8x</option>
                      </select>
                    </>
                  )}
                </div>

                <div className="w-px h-4 bg-[#E2E6EC] hidden sm:block" />

                <div className="flex flex-wrap items-center justify-center gap-1">
                  <button
                    type="button"
                    onClick={() => onEnvOptionsChange({ ...envOptions, showSurroundings: !envOptions.showSurroundings })}
                    className={`flex items-center gap-1 px-2 py-1 rounded-md border text-[10.5px] font-medium transition-colors ${
                      envOptions.showSurroundings ? 'border-[#1E5EFF]/40 bg-[#1E5EFF]/8 text-[#171E29]' : 'border-[#E2E6EC] text-[#64748B]'
                    }`}
                  >
                    <Trees className="w-3 h-3" /> Bối cảnh
                  </button>
                  <button
                    type="button"
                    onClick={() => onEnvOptionsChange({ ...envOptions, showHouses: !envOptions.showHouses })}
                    className={`flex items-center gap-1 px-2 py-1 rounded-md border text-[10.5px] font-medium transition-colors ${
                      envOptions.showSurroundings && envOptions.showHouses ? 'border-[#1E5EFF]/40 bg-[#1E5EFF]/8 text-[#171E29]' : 'border-[#E2E6EC] text-[#64748B]'
                    }`}
                  >
                    <Building2 className="w-3 h-3" /> Nhà xung quanh
                  </button>
                  <button
                    type="button"
                    onClick={() => onEnvOptionsChange({ ...envOptions, showRiverAndMountains: !envOptions.showRiverAndMountains })}
                    className={`flex items-center gap-1 px-2 py-1 rounded-md border text-[10.5px] font-medium transition-colors ${
                      envOptions.showSurroundings && envOptions.showRiverAndMountains ? 'border-[#1E5EFF]/40 bg-[#1E5EFF]/8 text-[#171E29]' : 'border-[#E2E6EC] text-[#64748B]'
                    }`}
                  >
                    <Mountain className="w-3 h-3" /> Sông núi
                  </button>
                  <button
                    type="button"
                    onClick={() => onEnvOptionsChange({ ...envOptions, showTraffic: !envOptions.showTraffic })}
                    className={`flex items-center gap-1 px-2 py-1 rounded-md border text-[10.5px] font-medium transition-colors ${
                      envOptions.showSurroundings && envOptions.showTraffic ? 'border-[#1E5EFF]/40 bg-[#1E5EFF]/8 text-[#171E29]' : 'border-[#E2E6EC] text-[#64748B]'
                    }`}
                  >
                    <Car className="w-3 h-3" /> Xe chạy
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const Minimap: React.FC<{ plan: FloorPlan; px: number; py: number; yaw: number }> = ({ plan, px, py, yaw }) => {
  const b = computePlanBounds(plan);
  const w = 136;
  const h = 92;
  const pad = 1.2;
  const scale = Math.min(w / Math.max(4, b.width + pad * 2), h / Math.max(4, b.height + pad * 2));
  const mapX = (wx: number) => w / 2 + (wx - b.cx) * scale;
  const mapY = (wy: number) => h / 2 + (wy - b.cy) * scale;

  const mx = mapX(px);
  const my = mapY(py);
  const fx = -Math.sin(yaw);
  const fy = -Math.cos(yaw);
  const coneLen = 18;
  const coneHalf = 0.52;
  const c1x = mx + (fx * Math.cos(coneHalf) - fy * Math.sin(coneHalf)) * coneLen;
  const c1y = my + (fx * Math.sin(coneHalf) + fy * Math.cos(coneHalf)) * coneLen;
  const c2x = mx + (fx * Math.cos(-coneHalf) - fy * Math.sin(-coneHalf)) * coneLen;
  const c2y = my + (fx * Math.sin(-coneHalf) + fy * Math.cos(-coneHalf)) * coneLen;

  return (
    <svg width={w} height={h} className="rounded bg-[#0F141C] border border-white/10">
      {plan.rooms.map((r) =>
        r.polygon && r.polygon.length >= 3 ? (
          <polygon
            key={r.id}
            points={r.polygon.map((pt) => `${mapX(pt.x)},${mapY(pt.y)}`).join(' ')}
            fill="rgba(255,255,255,0.1)"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth={0.5}
          />
        ) : (
          <rect
            key={r.id}
            x={mapX(r.x)}
            y={mapY(r.y)}
            width={r.width * scale}
            height={r.depth * scale}
            fill="rgba(255,255,255,0.1)"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth={0.5}
          />
        )
      )}
      {plan.walls.map((wl) => (
        <line
          key={wl.id}
          x1={mapX(wl.x1)}
          y1={mapY(wl.y1)}
          x2={mapX(wl.x2)}
          y2={mapY(wl.y2)}
          stroke={wl.isFence ? '#94A3B8' : '#E2E8F0'}
          strokeWidth={Math.max(1.5, wl.thickness * scale)}
          strokeLinecap="square"
        />
      ))}
      <polygon points={`${mx},${my} ${c1x},${c1y} ${c2x},${c2y}`} fill="rgba(56, 189, 248, 0.35)" />
      <circle cx={mx} cy={my} r={3.2} fill="#38BDF8" stroke="#FFFFFF" strokeWidth={1} />
    </svg>
  );
};
