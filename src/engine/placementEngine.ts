import type {
  FloorPlan,
  FurnitureItem,
  FurnitureKind,
  Vec2,
} from '../types/plan';
import { getPlanLevels } from '../types/plan';
import { getCatalogItem } from '../data/catalog';
import { detectPlanClashes } from '../utils/clashDetection';
import { findNearestWall, uid, wallAngle } from '../utils/geometry';
import { defaultSnapController, SnapEngineResult } from './snapEngine';
import { projectPointOntoWallFrame } from './constraintSolver';
import { CatalogHostType, getCatalogHostType } from './catalogMeta';

export interface PlacementResult {
  x: number;
  y: number;
  elevation: number;
  rotation: number;
  hostType: CatalogHostType;
  hostWallId?: string;
  hostOffset?: number;
  alignedToWall: boolean;
  snap: SnapEngineResult;
  hasClash: boolean;
  clashCount: number;
  previewItem: FurnitureItem;
}

const RECENT_STORAGE_KEY = 'homeplan3d_recent_catalog_v1';
const MAX_RECENT_ITEMS = 12;

function roundMm(v: number): number {
  return Math.round(v * 1000) / 1000;
}

/**
 * Resolves exact placement coordinates, host binding (`floor` | `wall` | `ceiling` | `ground` | `free`),
 * perpendicular wall rotation, elevation, and live clash status for both 2D & 3D placement.
 */
export function resolvePlacement(
  plan: FloorPlan,
  kind: FurnitureKind,
  worldPt: Vec2,
  options: {
    activeLevel: number;
    altKey?: boolean;
    threshold?: number;
    overrideWallId?: string;
    overrideElevation?: number;
  }
): PlacementResult | null {
  const def = getCatalogItem(kind);
  if (!def) return null;

  const activeLevel = options.activeLevel;
  const lvHeight =
    getPlanLevels(plan).find((l) => l.index === activeLevel)?.height ??
    plan.settings.defaultWallHeight ??
    3.0;
  const hostType = getCatalogHostType(kind);

  const snap = defaultSnapController.snap(worldPt, plan, {
    activeLevel,
    radius: options.threshold ?? 0.28,
    altKey: options.altKey,
  });

  let x = roundMm(snap.point.x);
  let y = roundMm(snap.point.y);
  let rotation = 0;
  let elevation = options.overrideElevation !== undefined ? roundMm(options.overrideElevation) : def.elevation;
  let hostWallId: string | undefined;
  let hostOffset: number | undefined;
  let alignedToWall = false;

  if (hostType === 'ceiling') {
    elevation = options.overrideElevation !== undefined
      ? roundMm(options.overrideElevation)
      : roundMm(Math.max(1.8, lvHeight - def.height));
  } else if (hostType === 'floor') {
    elevation = options.overrideElevation !== undefined ? roundMm(options.overrideElevation) : Math.max(0, def.elevation);
  }

  // Wall-hosted items snap flush against the nearest wall face & rotate perpendicular/parallel
  if (hostType === 'wall') {
    const lvWalls = plan.walls.filter((w) => (w.level ?? 0) === activeLevel);
    const chosenWall = options.overrideWallId
      ? lvWalls.find((w) => w.id === options.overrideWallId) || null
      : null;
    const hit = chosenWall
      ? { wall: chosenWall, proj: projectPointOntoWallFrame(worldPt, chosenWall) }
      : (() => {
          const nw = findNearestWall(worldPt.x, worldPt.y, lvWalls, 0.85);
          if (!nw) return null;
          return { wall: nw.wall, proj: projectPointOntoWallFrame(worldPt, nw.wall) };
        })();

    if (hit) {
      const w = hit.wall;
      const proj = hit.proj;
      const ang = wallAngle(w);
      const ux = Math.cos(ang);
      const uy = Math.sin(ang);
      const sideSign = proj.perpOffset >= 0 ? 1 : -1;
      const nx = -uy * sideSign;
      const ny = ux * sideSign;
      const faceClear = w.thickness / 2 + def.depth / 2 + 0.005;

      x = roundMm(w.x1 + ux * proj.hostOffset + nx * faceClear);
      y = roundMm(w.y1 + uy * proj.hostOffset + ny * faceClear);
      rotation = Math.round((((ang * 180) / Math.PI) + (sideSign < 0 ? 180 : 0) + 360) % 360);
      hostWallId = w.id;
      hostOffset = proj.hostOffset;
      alignedToWall = true;
    }
  }

  const previewItem: FurnitureItem = {
    id: '__placement_preview__',
    kind: def.kind,
    name: def.name,
    x,
    y,
    elevation,
    width: def.width,
    depth: def.depth,
    height: def.height,
    rotation,
    primaryColor: def.primaryColor,
    secondaryColor: def.secondaryColor,
    phase: def.phase,
    level: activeLevel,
    hostWallId,
    hostOffset,
    lockMode: hostWallId ? 'relative' : 'free',
  };

  // Run clashDetection against virtual plan containing the preview item
  const virtualPlan: FloorPlan = {
    ...plan,
    furniture: [...plan.furniture, previewItem],
  };
  const clashes = detectPlanClashes(virtualPlan).filter((c) =>
    c.relatedIds.includes('__placement_preview__')
  );

  return {
    x,
    y,
    elevation,
    rotation,
    hostType,
    hostWallId,
    hostOffset,
    alignedToWall,
    snap,
    hasClash: clashes.length > 0,
    clashCount: clashes.length,
    previewItem,
  };
}

/** Materializes a permanent FurnitureItem from a resolved PlacementResult. */
export function finalizePlacedItem(result: PlacementResult): FurnitureItem {
  return {
    ...result.previewItem,
    id: uid('f'),
  };
}

/** Loads recently placed catalog item kinds from localStorage (safe in Node/SSR). */
export function loadRecentCatalogKinds(): FurnitureKind[] {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as FurnitureKind[]).slice(0, MAX_RECENT_ITEMS) : [];
  } catch {
    return [];
  }
}

/** Records a catalog item kind into the LRU recent history list. */
export function recordRecentCatalogKind(kind: FurnitureKind): FurnitureKind[] {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return [kind];
  const prev = loadRecentCatalogKinds().filter((k) => k !== kind);
  const next = [kind, ...prev].slice(0, MAX_RECENT_ITEMS);
  try {
    localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
  return next;
}
