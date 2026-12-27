import type {
  ClashIssue,
  DimAnchorMode,
  DimensionLine,
  FloorPlan,
  FurnitureItem,
  MepRun,
  Opening,
  RoomZone,
  Vec2,
  Wall,
} from '../types/plan';
import { detectPlanClashes } from '../utils/clashDetection';
import {
  clamp,
  dist,
  getRoomPolygon,
  moveWallAndCoupledRooms,
  projectPointToSegment,
  wallAngle,
  wallLength,
} from '../utils/geometry';

export interface ConstraintSolveResult {
  plan: FloorPlan;
  applied: boolean;
  reason?: string;
  deltaMeters: number;
  movedWallIds: string[];
  movedOpeningIds: string[];
  movedFurnitureIds: string[];
  movedMepIds: string[];
  clashes: ClashIssue[];
  warnings: string[];
}

export interface WallHostProjection {
  hostWallId: string;
  /** Signed longitudinal distance (m) from wall start (x1, y1) */
  hostOffset: number;
  /** Normalized position 0..1 along wall centerline */
  t: number;
  /** Signed perpendicular distance (m) from wall centerline (+ left normal, - right normal) */
  perpOffset: number;
  /** Signed distance (m) from the nearest wall face (negative if inside wall thickness) */
  faceOffset: number;
  normal: Vec2;
}

const ENDPOINT_MATCH_TOL = 0.14;
const MIN_WALL_LENGTH = 0.25;
const MIN_DIM_LENGTH = 0.2;

function roundMm(val: number): number {
  return Math.round(val * 1000) / 1000;
}

function wallFrame(wall: Wall): { len: number; ux: number; uy: number; nx: number; ny: number } {
  const len = Math.max(1e-6, wallLength(wall));
  const ux = (wall.x2 - wall.x1) / len;
  const uy = (wall.y2 - wall.y1) / len;
  return { len, ux, uy, nx: -uy, ny: ux };
}

/** True when a dimension is editable and drives linked geometry. */
export function isDrivingDimension(dim: DimensionLine): boolean {
  return Boolean(dim.isDriving);
}

/** Returns anchor mode for a driving dimension (defaults to 'keepA'). */
export function getDimensionAnchorMode(dim: DimensionLine): DimAnchorMode {
  return dim.anchorMode ?? 'keepA';
}

/** Returns a copy of a DimensionLine configured as measuring or driving. */
export function setDimensionDriving(
  dim: DimensionLine,
  isDriving: boolean,
  anchorMode?: DimAnchorMode
): DimensionLine {
  return {
    ...dim,
    isDriving,
    anchorMode: anchorMode ?? dim.anchorMode ?? 'keepA',
  };
}

/** Computes parametric longitudinal offset & face-relative normal distance on a host wall. */
export function projectPointOntoWallFrame(pt: Vec2, wall: Wall): WallHostProjection {
  const { len, ux, uy, nx, ny } = wallFrame(wall);
  const dx = pt.x - wall.x1;
  const dy = pt.y - wall.y1;
  const rawAlong = dx * ux + dy * uy;
  const perpOffset = dx * nx + dy * ny;
  const halfT = wall.thickness / 2;
  const sign = perpOffset >= 0 ? 1 : -1;
  const faceOffset = perpOffset - sign * halfT;
  return {
    hostWallId: wall.id,
    hostOffset: roundMm(clamp(rawAlong, 0, len)),
    t: clamp(rawAlong / len, 0, 1),
    perpOffset: roundMm(perpOffset),
    faceOffset: roundMm(faceOffset),
    normal: { x: nx * sign, y: ny * sign },
  };
}

/** Returns a furniture item bound to a host wall with explicit hostOffset (meters from wall start). */
export function bindFurnitureToWall(item: FurnitureItem, wall: Wall): FurnitureItem {
  const proj = projectPointOntoWallFrame({ x: item.x, y: item.y }, wall);
  return {
    ...item,
    hostWallId: wall.id,
    hostOffset: proj.hostOffset,
    lockMode: item.lockMode ?? 'relative',
  };
}

/** Returns an opening synchronized with hostWallId & longitudinal hostOffset in meters. */
export function bindOpeningToWall(opening: Opening, wall: Wall): Opening {
  const len = wallLength(wall);
  return {
    ...opening,
    wallId: wall.id,
    hostWallId: wall.id,
    hostOffset: roundMm(clamp(opening.t * len, 0, len)),
    lockMode: opening.lockMode ?? 'relative',
  };
}

/** Returns an MEP run bound to a host wall with midpoint longitudinal offset. */
export function bindMepRunToWall(run: MepRun, wall: Wall): MepRun {
  if (run.points.length === 0) return { ...run, hostWallId: wall.id, hostOffset: 0 };
  const mid = run.points[Math.floor(run.points.length / 2)];
  const proj = projectPointOntoWallFrame({ x: mid.x, y: mid.y }, wall);
  return {
    ...run,
    hostWallId: wall.id,
    hostOffset: proj.hostOffset,
    lockMode: run.lockMode ?? 'relative',
  };
}

function getOpeningHostId(op: Opening): string {
  return op.hostWallId || op.wallId;
}

/**
 * Updates Openings, FurnitureItems, and MepRuns hosted on a wall that changed
 * position, length, rotation, or thickness.
 * Preserves `hostOffset` (clamped inside the wall), perpendicular face clearance,
 * and relative rotation.
 */
export function syncWallHostedItems(
  prevWall: Wall,
  nextWall: Wall,
  openings: Opening[],
  furniture: FurnitureItem[],
  mepRuns: MepRun[]
): {
  openings: Opening[];
  furniture: FurnitureItem[];
  mepRuns: MepRun[];
  movedOpeningIds: string[];
  movedFurnitureIds: string[];
  movedMepIds: string[];
} {
  const prevFrame = wallFrame(prevWall);
  const nextFrame = wallFrame(nextWall);
  const deltaRotDeg = ((wallAngle(nextWall) - wallAngle(prevWall)) * 180) / Math.PI;
  const halfThickDelta = (nextWall.thickness - prevWall.thickness) / 2;

  const movedOpeningIds: string[] = [];
  const movedFurnitureIds: string[] = [];
  const movedMepIds: string[] = [];

  const nextOpenings = openings.map((op) => {
    if (getOpeningHostId(op) !== prevWall.id) return op;
    if (op.lockMode === 'locked') return op;

    const minMargin = Math.min(op.width / 2 + 0.05, nextFrame.len * 0.45);
    const desiredOffset =
      op.hostOffset !== undefined ? op.hostOffset : op.t * prevFrame.len;
    const clampedOffset = clamp(desiredOffset, minMargin, Math.max(minMargin, nextFrame.len - minMargin));
    const nextT = clamp(clampedOffset / nextFrame.len, 0.02, 0.98);
    const changed =
      Math.abs(nextT - op.t) > 1e-4 ||
      op.hostOffset === undefined ||
      Math.abs(clampedOffset - op.hostOffset) > 1e-4;

    if (changed || nextWall.x1 !== prevWall.x1 || nextWall.y1 !== prevWall.y1 || nextWall.x2 !== prevWall.x2 || nextWall.y2 !== prevWall.y2) {
      movedOpeningIds.push(op.id);
    }

    return {
      ...op,
      t: roundMm(nextT),
      hostWallId: op.hostWallId ?? prevWall.id,
      hostOffset: roundMm(clampedOffset),
    };
  });

  const nextFurniture = furniture.map((item) => {
    if (item.hostWallId !== prevWall.id) return item;
    if (item.lockMode === 'locked') return item;

    const relX = item.x - prevWall.x1;
    const relY = item.y - prevWall.y1;
    const prevAlong = relX * prevFrame.ux + relY * prevFrame.uy;
    const prevPerp = relX * prevFrame.nx + relY * prevFrame.ny;

    const sideSign = prevPerp >= 0 ? 1 : -1;
    const along = item.hostOffset !== undefined ? item.hostOffset : prevAlong;
    const nextAlong = clamp(along, 0, nextFrame.len);
    // Shift wall-mounted item outward/inward if wall thickness changed so it stays flush with its face
    const nextPerp = prevPerp + sideSign * halfThickDelta;

    const nextX = roundMm(nextWall.x1 + nextFrame.ux * nextAlong + nextFrame.nx * nextPerp);
    const nextY = roundMm(nextWall.y1 + nextFrame.uy * nextAlong + nextFrame.ny * nextPerp);
    const nextRot = roundMm((item.rotation + deltaRotDeg + 360) % 360);

    if (dist(item.x, item.y, nextX, nextY) > 1e-4 || Math.abs(deltaRotDeg) > 1e-3) {
      movedFurnitureIds.push(item.id);
    }

    return {
      ...item,
      x: nextX,
      y: nextY,
      rotation: nextRot,
      hostOffset: roundMm(nextAlong),
    };
  });

  const nextMepRuns = mepRuns.map((run) => {
    if (run.hostWallId !== prevWall.id) return run;
    if (run.lockMode === 'locked') return run;

    let anyChanged = false;
    const points = run.points.map((p) => {
      const relX = p.x - prevWall.x1;
      const relY = p.y - prevWall.y1;
      const prevAlong = relX * prevFrame.ux + relY * prevFrame.uy;
      const prevPerp = relX * prevFrame.nx + relY * prevFrame.ny;
      const sideSign = prevPerp >= 0 ? 1 : -1;
      const nextAlong = clamp(prevAlong, 0, nextFrame.len);
      const nextPerp = prevPerp + sideSign * halfThickDelta;
      const nx = roundMm(nextWall.x1 + nextFrame.ux * nextAlong + nextFrame.nx * nextPerp);
      const ny = roundMm(nextWall.y1 + nextFrame.uy * nextAlong + nextFrame.ny * nextPerp);
      if (dist(p.x, p.y, nx, ny) > 1e-4) anyChanged = true;
      return { ...p, x: nx, y: ny };
    });

    if (anyChanged) movedMepIds.push(run.id);
    return anyChanged ? { ...run, points } : run;
  });

  return {
    openings: nextOpenings,
    furniture: nextFurniture,
    mepRuns: nextMepRuns,
    movedOpeningIds,
    movedFurnitureIds,
    movedMepIds,
  };
}

/** Propagate endpoint displacements to polygon-based RoomZones (merged L/U rooms). */
function syncPolygonRoomsForMovedPoints(
  rooms: RoomZone[],
  level: number,
  moves: Array<{ from: Vec2; dx: number; dy: number }>
): RoomZone[] {
  if (moves.length === 0) return rooms;
  return rooms.map((r) => {
    if ((r.level ?? 0) !== level || !r.polygon || r.polygon.length < 3) return r;
    const poly = getRoomPolygon(r);
    let changed = false;
    const nextPoly = poly.map((v) => {
      for (const m of moves) {
        if (dist(v.x, v.y, m.from.x, m.from.y) < ENDPOINT_MATCH_TOL) {
          changed = true;
          return { x: roundMm(v.x + m.dx), y: roundMm(v.y + m.dy) };
        }
      }
      return v;
    });
    if (!changed) return r;
    const xs = nextPoly.map((p) => p.x);
    const ys = nextPoly.map((p) => p.y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const maxX = Math.max(...xs);
    const maxY = Math.max(...ys);
    return {
      ...r,
      x: roundMm(minX),
      y: roundMm(minY),
      width: roundMm(Math.max(0.4, maxX - minX)),
      depth: roundMm(Math.max(0.4, maxY - minY)),
      polygon: nextPoly,
    };
  });
}

function wallsTouchPoint(wall: Wall, pt: Vec2, tol = 0.28): boolean {
  const proj = projectPointToSegment(pt.x, pt.y, wall.x1, wall.y1, wall.x2, wall.y2);
  return proj.distance <= tol;
}

function findWallsAtEndpoint(walls: Wall[], pt: Vec2, level: number): Wall[] {
  return walls.filter((w) => (w.level ?? 0) === level && wallsTouchPoint(w, pt, 0.28));
}

function applyWallMovesAndSync(
  plan: FloorPlan,
  origWalls: Wall[],
  nextWalls: Wall[],
  nextRooms: RoomZone[],
  deltaMeters: number,
  warnings: string[]
): ConstraintSolveResult {
  let openings = plan.openings;
  let furniture = plan.furniture;
  let mepRuns = plan.mepRuns ? [...plan.mepRuns] : [];

  const movedWallIds: string[] = [];
  const movedOpeningSet = new Set<string>();
  const movedFurnitureSet = new Set<string>();
  const movedMepSet = new Set<string>();

  for (let i = 0; i < origWalls.length; i++) {
    const prev = origWalls[i];
    const next = nextWalls[i];
    if (!next) continue;
    const changed =
      Math.abs(next.x1 - prev.x1) > 1e-4 ||
      Math.abs(next.y1 - prev.y1) > 1e-4 ||
      Math.abs(next.x2 - prev.x2) > 1e-4 ||
      Math.abs(next.y2 - prev.y2) > 1e-4 ||
      Math.abs(next.thickness - prev.thickness) > 1e-4;

    if (!changed) continue;
    movedWallIds.push(next.id);

    const synced = syncWallHostedItems(prev, next, openings, furniture, mepRuns);
    openings = synced.openings;
    furniture = synced.furniture;
    mepRuns = synced.mepRuns;
    synced.movedOpeningIds.forEach((id) => movedOpeningSet.add(id));
    synced.movedFurnitureIds.forEach((id) => movedFurnitureSet.add(id));
    synced.movedMepIds.forEach((id) => movedMepSet.add(id));
  }

  const nextPlan: FloorPlan = {
    ...plan,
    walls: nextWalls,
    rooms: nextRooms,
    openings,
    furniture,
    mepRuns: plan.mepRuns ? mepRuns : undefined,
    updatedAt: Date.now(),
  };

  return {
    plan: nextPlan,
    applied: movedWallIds.length > 0,
    deltaMeters: roundMm(deltaMeters),
    movedWallIds,
    movedOpeningIds: Array.from(movedOpeningSet),
    movedFurnitureIds: Array.from(movedFurnitureSet),
    movedMepIds: Array.from(movedMepSet),
    clashes: detectPlanClashes(nextPlan),
    warnings,
  };
}

/**
 * Translates a wall and stretches connected corner walls + RoomZones,
 * then synchronizes all hosted Openings, FurnitureItems, and MepRuns.
 */
export function solveWallTranslation(
  plan: FloorPlan,
  wallId: string,
  dx: number,
  dy: number,
  options?: { gridSnap?: number; constrainPerp?: boolean }
): ConstraintSolveResult {
  const target = plan.walls.find((w) => w.id === wallId);
  if (!target) {
    return {
      plan,
      applied: false,
      reason: 'Không tìm thấy tường.',
      deltaMeters: 0,
      movedWallIds: [],
      movedOpeningIds: [],
      movedFurnitureIds: [],
      movedMepIds: [],
      clashes: detectPlanClashes(plan),
      warnings: [],
    };
  }
  if (target.lockMode === 'locked') {
    return {
      plan,
      applied: false,
      reason: 'Tường đang bị khóa (lockMode: locked).',
      deltaMeters: 0,
      movedWallIds: [],
      movedOpeningIds: [],
      movedFurnitureIds: [],
      movedMepIds: [],
      clashes: detectPlanClashes(plan),
      warnings: ['Không thể dời tường đã khóa.'],
    };
  }

  const coupled = moveWallAndCoupledRooms(
    plan.walls,
    plan.rooms,
    target,
    dx,
    dy,
    options?.gridSnap ?? 0,
    options?.constrainPerp ?? false
  );

  const movedTarget = coupled.walls.find((w) => w.id === wallId) ?? target;
  const actualDx = movedTarget.x1 - target.x1;
  const actualDy = movedTarget.y1 - target.y1;
  const roomsWithPolys = syncPolygonRoomsForMovedPoints(coupled.rooms, target.level ?? 0, [
    { from: { x: target.x1, y: target.y1 }, dx: actualDx, dy: actualDy },
    { from: { x: target.x2, y: target.y2 }, dx: actualDx, dy: actualDy },
  ]);

  return applyWallMovesAndSync(
    plan,
    plan.walls,
    coupled.walls,
    roomsWithPolys,
    Math.hypot(actualDx, actualDy),
    []
  );
}

/**
 * Edits the length of a single wall directly while respecting anchor mode:
 *  - keepA : (x1, y1) stays fixed, (x2, y2) moves
 *  - keepB : (x2, y2) stays fixed, (x1, y1) moves
 *  - center: midpoint stays fixed, both ends move equally
 */
export function solveWallLengthConstraint(
  plan: FloorPlan,
  wallId: string,
  targetLengthMeters: number,
  anchorMode: DimAnchorMode = 'keepA'
): ConstraintSolveResult {
  const wall = plan.walls.find((w) => w.id === wallId);
  if (!wall) {
    return {
      plan,
      applied: false,
      reason: 'Không tìm thấy tường.',
      deltaMeters: 0,
      movedWallIds: [],
      movedOpeningIds: [],
      movedFurnitureIds: [],
      movedMepIds: [],
      clashes: detectPlanClashes(plan),
      warnings: [],
    };
  }
  if (wall.lockMode === 'locked') {
    return {
      plan,
      applied: false,
      reason: 'Tường đang bị khóa (lockMode: locked).',
      deltaMeters: 0,
      movedWallIds: [],
      movedOpeningIds: [],
      movedFurnitureIds: [],
      movedMepIds: [],
      clashes: detectPlanClashes(plan),
      warnings: ['Tường đang bị khóa nên không thể đổi chiều dài.'],
    };
  }

  const nextLen = Math.max(MIN_WALL_LENGTH, targetLengthMeters);
  const { len, ux, uy } = wallFrame(wall);
  const delta = nextLen - len;
  if (Math.abs(delta) < 1e-4) {
    return {
      plan,
      applied: false,
      reason: 'Chiều dài không thay đổi.',
      deltaMeters: 0,
      movedWallIds: [],
      movedOpeningIds: [],
      movedFurnitureIds: [],
      movedMepIds: [],
      clashes: detectPlanClashes(plan),
      warnings: [],
    };
  }

  const shiftA = anchorMode === 'keepA' ? 0 : anchorMode === 'keepB' ? -delta : -delta / 2;
  const shiftB = anchorMode === 'keepA' ? delta : anchorMode === 'keepB' ? 0 : delta / 2;

  const dAx = ux * shiftA;
  const dAy = uy * shiftA;
  const dBx = ux * shiftB;
  const dBy = uy * shiftB;

  const lvl = wall.level ?? 0;
  const origA = { x: wall.x1, y: wall.y1 };
  const origB = { x: wall.x2, y: wall.y2 };

  const nextWalls = plan.walls.map((w) => {
    if ((w.level ?? 0) !== lvl) return w;
    if (w.id === wall.id) {
      return {
        ...w,
        x1: roundMm(w.x1 + dAx),
        y1: roundMm(w.y1 + dAy),
        x2: roundMm(w.x2 + dBx),
        y2: roundMm(w.y2 + dBy),
      };
    }
    if (w.lockMode === 'locked') return w;
    let { x1, y1, x2, y2 } = w;
    let changed = false;
    if (Math.abs(shiftA) > 1e-4) {
      if (dist(w.x1, w.y1, origA.x, origA.y) < ENDPOINT_MATCH_TOL) {
        x1 = roundMm(w.x1 + dAx);
        y1 = roundMm(w.y1 + dAy);
        changed = true;
      }
      if (dist(w.x2, w.y2, origA.x, origA.y) < ENDPOINT_MATCH_TOL) {
        x2 = roundMm(w.x2 + dAx);
        y2 = roundMm(w.y2 + dAy);
        changed = true;
      }
    }
    if (Math.abs(shiftB) > 1e-4) {
      if (dist(w.x1, w.y1, origB.x, origB.y) < ENDPOINT_MATCH_TOL) {
        x1 = roundMm(w.x1 + dBx);
        y1 = roundMm(w.y1 + dBy);
        changed = true;
      }
      if (dist(w.x2, w.y2, origB.x, origB.y) < ENDPOINT_MATCH_TOL) {
        x2 = roundMm(w.x2 + dBx);
        y2 = roundMm(w.y2 + dBy);
        changed = true;
      }
    }
    return changed ? { ...w, x1, y1, x2, y2 } : w;
  });

  const pointMoves: Array<{ from: Vec2; dx: number; dy: number }> = [];
  if (Math.abs(shiftA) > 1e-4) pointMoves.push({ from: origA, dx: dAx, dy: dAy });
  if (Math.abs(shiftB) > 1e-4) pointMoves.push({ from: origB, dx: dBx, dy: dBy });

  const nextRooms = syncPolygonRoomsForMovedPoints(plan.rooms, lvl, pointMoves);
  return applyWallMovesAndSync(plan, plan.walls, nextWalls, nextRooms, delta, []);
}

/**
 * Changes wall thickness and automatically pushes wall-hosted FurnitureItems
 * & MepRuns by Δthickness / 2 along the wall face normal so nothing sinks or floats.
 */
export function solveWallThicknessChange(
  plan: FloorPlan,
  wallId: string,
  nextThickness: number
): ConstraintSolveResult {
  const prev = plan.walls.find((w) => w.id === wallId);
  if (!prev) {
    return {
      plan,
      applied: false,
      reason: 'Không tìm thấy tường.',
      deltaMeters: 0,
      movedWallIds: [],
      movedOpeningIds: [],
      movedFurnitureIds: [],
      movedMepIds: [],
      clashes: detectPlanClashes(plan),
      warnings: [],
    };
  }
  const clamped = roundMm(clamp(nextThickness, 0.05, 0.6));
  const nextWalls = plan.walls.map((w) =>
    w.id === wallId ? { ...w, thickness: clamped } : w
  );
  return applyWallMovesAndSync(
    plan,
    plan.walls,
    nextWalls,
    plan.rooms,
    clamped - prev.thickness,
    []
  );
}

/**
 * Solves a driving DimensionLine edit (`isDriving: true`).
 * Supports `keepA`, `keepB`, and `center` anchor modes:
 *  - Moves touching walls perpendicular/along the dimension axis
 *  - Updates coupled RoomZone rectangles & polygons
 *  - Synchronizes hosted Openings, FurnitureItems, and MepRuns (`hostWallId` / `hostOffset`)
 *  - Updates the DimensionLine endpoints to reflect the solved length
 *  - Re-runs clash detection and returns issues + warnings
 */
export function solveDimensionConstraint(
  plan: FloorPlan,
  dimId: string,
  targetLengthMeters: number,
  options?: {
    anchorMode?: DimAnchorMode;
    forceDriving?: boolean;
  }
): ConstraintSolveResult {
  const dim = plan.dimensions.find((d) => d.id === dimId);
  if (!dim) {
    return {
      plan,
      applied: false,
      reason: 'Không tìm thấy đường Dim.',
      deltaMeters: 0,
      movedWallIds: [],
      movedOpeningIds: [],
      movedFurnitureIds: [],
      movedMepIds: [],
      clashes: detectPlanClashes(plan),
      warnings: [],
    };
  }

  if (!isDrivingDimension(dim) && !options?.forceDriving) {
    return {
      plan,
      applied: false,
      reason: 'Đường Dim đang ở chế độ đo (isDriving: false). Bật chế độ điều khiển trước khi sửa số.',
      deltaMeters: 0,
      movedWallIds: [],
      movedOpeningIds: [],
      movedFurnitureIds: [],
      movedMepIds: [],
      clashes: detectPlanClashes(plan),
      warnings: [],
    };
  }

  const rawDx = dim.x2 - dim.x1;
  const rawDy = dim.y2 - dim.y1;
  const currentLen = Math.hypot(rawDx, rawDy);
  if (currentLen < 1e-4) {
    return {
      plan,
      applied: false,
      reason: 'Chiều dài Dim bằng 0.',
      deltaMeters: 0,
      movedWallIds: [],
      movedOpeningIds: [],
      movedFurnitureIds: [],
      movedMepIds: [],
      clashes: detectPlanClashes(plan),
      warnings: [],
    };
  }

  const desiredLen = Math.max(MIN_DIM_LENGTH, targetLengthMeters);
  const delta = desiredLen - currentLen;
  if (Math.abs(delta) < 1e-4) {
    return {
      plan,
      applied: false,
      reason: 'Giá trị không thay đổi.',
      deltaMeters: 0,
      movedWallIds: [],
      movedOpeningIds: [],
      movedFurnitureIds: [],
      movedMepIds: [],
      clashes: detectPlanClashes(plan),
      warnings: [],
    };
  }

  const ux = rawDx / currentLen;
  const uy = rawDy / currentLen;
  const lvl = dim.level ?? 0;
  let anchorMode: DimAnchorMode = options?.anchorMode ?? getDimensionAnchorMode(dim);
  const warnings: string[] = [];

  const ptA = { x: dim.x1, y: dim.y1 };
  const ptB = { x: dim.x2, y: dim.y2 };

  // Find candidate walls perpendicular to the dimension axis (to push/pull)
  const isPerpToAxis = (w: Wall): boolean => {
    const wl = wallLength(w);
    if (wl < 0.08) return false;
    const wx = (w.x2 - w.x1) / wl;
    const wy = (w.y2 - w.y1) / wl;
    return Math.abs(wx * ux + wy * uy) < 0.45;
  };

  const wallsAtA = findWallsAtEndpoint(plan.walls, ptA, lvl).filter(isPerpToAxis);
  const wallsAtB = findWallsAtEndpoint(plan.walls, ptB, lvl).filter(isPerpToAxis);
  const aLocked = wallsAtA.some((w) => w.lockMode === 'locked');
  const bLocked = wallsAtB.some((w) => w.lockMode === 'locked');

  if (aLocked && bLocked) {
    return {
      plan,
      applied: false,
      reason: 'Cả hai tường neo ở đầu A và B đều đang bị khóa.',
      deltaMeters: 0,
      movedWallIds: [],
      movedOpeningIds: [],
      movedFurnitureIds: [],
      movedMepIds: [],
      clashes: detectPlanClashes(plan),
      warnings: ['Không thể thay đổi Dim vì cả 2 đầu đều khóa.'],
    };
  }

  if (anchorMode === 'keepA' && bLocked) {
    anchorMode = 'keepB';
    warnings.push('Đầu B đang khóa — tự động giữ đầu B và dời đầu A.');
  } else if (anchorMode === 'keepB' && aLocked) {
    anchorMode = 'keepA';
    warnings.push('Đầu A đang khóa — tự động giữ đầu A và dời đầu B.');
  } else if (anchorMode === 'center' && (aLocked || bLocked)) {
    anchorMode = aLocked ? 'keepA' : 'keepB';
    warnings.push('Một đầu đang khóa — chuyển sang neo cố định đầu bị khóa.');
  }

  const shiftA = anchorMode === 'keepA' ? 0 : anchorMode === 'keepB' ? -delta : -delta / 2;
  const shiftB = anchorMode === 'keepA' ? delta : anchorMode === 'keepB' ? 0 : delta / 2;

  let workingWalls = plan.walls;
  let workingRooms = plan.rooms;

  const shiftSide = (sideWalls: Wall[], shift: number) => {
    if (Math.abs(shift) < 1e-4) return;
    const dx = ux * shift;
    const dy = uy * shift;
    for (const ref of sideWalls) {
      const current = workingWalls.find((w) => w.id === ref.id);
      if (!current || current.lockMode === 'locked') continue;
      const coupled = moveWallAndCoupledRooms(workingWalls, workingRooms, current, dx, dy, 0, true);
      const moved = coupled.walls.find((w) => w.id === ref.id);
      const mdx = moved ? moved.x1 - current.x1 : dx;
      const mdy = moved ? moved.y1 - current.y1 : dy;
      workingWalls = coupled.walls;
      workingRooms = syncPolygonRoomsForMovedPoints(coupled.rooms, lvl, [
        { from: { x: current.x1, y: current.y1 }, dx: mdx, dy: mdy },
        { from: { x: current.x2, y: current.y2 }, dx: mdx, dy: mdy },
      ]);
    }
  };

  shiftSide(wallsAtA, shiftA);
  shiftSide(wallsAtB, shiftB);

  const solved = applyWallMovesAndSync(plan, plan.walls, workingWalls, workingRooms, delta, warnings);

  // Update the edited dimension line coordinates so readout matches the new span
  const nextDim: DimensionLine = {
    ...dim,
    x1: roundMm(dim.x1 + ux * shiftA),
    y1: roundMm(dim.y1 + uy * shiftA),
    x2: roundMm(dim.x2 + ux * shiftB),
    y2: roundMm(dim.y2 + uy * shiftB),
    isDriving: options?.forceDriving ?? dim.isDriving ?? true,
    anchorMode,
  };

  return {
    ...solved,
    applied: true,
    plan: {
      ...solved.plan,
      dimensions: solved.plan.dimensions.map((d) => (d.id === dim.id ? nextDim : d)),
    },
  };
}
