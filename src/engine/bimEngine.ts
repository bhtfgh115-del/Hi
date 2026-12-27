import {
  ClashIssue,
  FloorPlan,
  FurnitureItem,
  FurnitureKind,
  getPlanLevels,
  Vec2,
} from '../types/plan';
import { detectPlanClashes } from '../utils/clashDetection';
import {
  dist,
  segmentIntersection,
  snapColumnFlushToWall,
  wallAngle,
} from '../utils/geometry';

export type AlignMode = 'left' | 'right' | 'centerX' | 'top' | 'bottom' | 'centerY';
export type DistributeAxis = 'x' | 'y';

export interface BimOpResult {
  plan: FloorPlan;
  changed: boolean;
  movedIds: string[];
  warnings: string[];
  clashes: ClashIssue[];
}

export interface StairSpec {
  floorHeightM: number;
  risers: number;
  riserHeightM: number;
  treadDepthM: number;
  runLengthM: number;
  slopeDeg: number;
  blondelMm: number;
  recommendedRailingH: number;
  comfortLabel: string;
}

const STAIR_KINDS = new Set<FurnitureKind>([
  'stairs',
  'stairs_l',
  'stairs_u',
  'stairs_spiral',
  'stairs_concrete',
  'stairs_cantilever',
]);

export function isStairKind(kind: FurnitureKind): boolean {
  return STAIR_KINDS.has(kind);
}

export function isColumnKind(kind: FurnitureKind): boolean {
  return kind === 'column' || kind === 'column_round';
}

function roundMm(v: number): number {
  return Math.round(v * 1000) / 1000;
}

/** Axis-aligned half-extents of a rotated furniture item in world meters. */
export function getFurnitureHalfExtents(item: FurnitureItem): { hw: number; hd: number } {
  const rad = ((item.rotation || 0) * Math.PI) / 180;
  const c = Math.abs(Math.cos(rad));
  const s = Math.abs(Math.sin(rad));
  return {
    hw: (item.width * c + item.depth * s) * 0.5,
    hd: (item.width * s + item.depth * c) * 0.5,
  };
}

/**
 * Aligns 2+ selected furniture items (unlocked only) in a single pure operation.
 * Computes live clash diagnostics after alignment.
 */
export function alignFurnitureItems(
  plan: FloorPlan,
  ids: string[],
  mode: AlignMode
): BimOpResult {
  const idSet = new Set(ids);
  const targets = plan.furniture.filter((f) => idSet.has(f.id) && !f.locked);
  const skipped = plan.furniture.filter((f) => idSet.has(f.id) && f.locked).length;
  const warnings: string[] = [];
  if (skipped > 0) warnings.push(`Bỏ qua ${skipped} đối tượng đang bị khóa.`);

  if (targets.length < 2) {
    return {
      plan,
      changed: false,
      movedIds: [],
      warnings,
      clashes: detectPlanClashes(plan),
    };
  }

  const boxes = targets.map((item) => {
    const { hw, hd } = getFurnitureHalfExtents(item);
    return { item, hw, hd, minX: item.x - hw, maxX: item.x + hw, minY: item.y - hd, maxY: item.y + hd };
  });

  const minX = Math.min(...boxes.map((b) => b.minX));
  const maxX = Math.max(...boxes.map((b) => b.maxX));
  const minY = Math.min(...boxes.map((b) => b.minY));
  const maxY = Math.max(...boxes.map((b) => b.maxY));
  const avgX = boxes.reduce((s, b) => s + b.item.x, 0) / boxes.length;
  const avgY = boxes.reduce((s, b) => s + b.item.y, 0) / boxes.length;

  const updates = new Map<string, Vec2>();
  const movedIds: string[] = [];

  for (const b of boxes) {
    let nx = b.item.x;
    let ny = b.item.y;
    if (mode === 'left') nx = minX + b.hw;
    else if (mode === 'right') nx = maxX - b.hw;
    else if (mode === 'centerX') nx = avgX;
    else if (mode === 'top') ny = minY + b.hd;
    else if (mode === 'bottom') ny = maxY - b.hd;
    else if (mode === 'centerY') ny = avgY;

    nx = roundMm(nx);
    ny = roundMm(ny);
    if (Math.abs(nx - b.item.x) > 1e-4 || Math.abs(ny - b.item.y) > 1e-4) {
      updates.set(b.item.id, { x: nx, y: ny });
      movedIds.push(b.item.id);
    }
  }

  if (movedIds.length === 0) {
    return { plan, changed: false, movedIds: [], warnings, clashes: detectPlanClashes(plan) };
  }

  const nextPlan: FloorPlan = {
    ...plan,
    furniture: plan.furniture.map((f) => {
      const pos = updates.get(f.id);
      return pos ? { ...f, x: pos.x, y: pos.y } : f;
    }),
  };

  return {
    plan: nextPlan,
    changed: true,
    movedIds,
    warnings,
    clashes: detectPlanClashes(nextPlan),
  };
}

/**
 * Evenly distributes 3+ unlocked furniture items center-to-center along X or Y,
 * keeping the two outermost items fixed in place.
 */
export function distributeFurnitureItems(
  plan: FloorPlan,
  ids: string[],
  axis: DistributeAxis
): BimOpResult {
  const idSet = new Set(ids);
  const targets = plan.furniture.filter((f) => idSet.has(f.id) && !f.locked);
  const skipped = plan.furniture.filter((f) => idSet.has(f.id) && f.locked).length;
  const warnings: string[] = [];
  if (skipped > 0) warnings.push(`Bỏ qua ${skipped} đối tượng đang bị khóa.`);

  if (targets.length < 3) {
    warnings.push('Cần tối thiểu 3 đối tượng mở khóa để phân bố đều.');
    return { plan, changed: false, movedIds: [], warnings, clashes: detectPlanClashes(plan) };
  }

  const sorted = [...targets].sort((a, b) => (axis === 'x' ? a.x - b.x : a.y - b.y));
  const first = axis === 'x' ? sorted[0].x : sorted[0].y;
  const last = axis === 'x' ? sorted[sorted.length - 1].x : sorted[sorted.length - 1].y;
  const step = (last - first) / (sorted.length - 1);

  const updates = new Map<string, Vec2>();
  const movedIds: string[] = [];

  for (let i = 1; i < sorted.length - 1; i++) {
    const item = sorted[i];
    const targetVal = roundMm(first + step * i);
    const nx = axis === 'x' ? targetVal : item.x;
    const ny = axis === 'y' ? targetVal : item.y;
    if (Math.abs(nx - item.x) > 1e-4 || Math.abs(ny - item.y) > 1e-4) {
      updates.set(item.id, { x: nx, y: ny });
      movedIds.push(item.id);
    }
  }

  if (movedIds.length === 0) {
    return { plan, changed: false, movedIds: [], warnings, clashes: detectPlanClashes(plan) };
  }

  const nextPlan: FloorPlan = {
    ...plan,
    furniture: plan.furniture.map((f) => {
      const pos = updates.get(f.id);
      return pos ? { ...f, x: pos.x, y: pos.y } : f;
    }),
  };

  return {
    plan: nextPlan,
    changed: true,
    movedIds,
    warnings,
    clashes: detectPlanClashes(nextPlan),
  };
}

/**
 * Nudges selected unlocked furniture items by (dx, dy) in meters.
 */
export function nudgeFurnitureItems(
  plan: FloorPlan,
  ids: string[],
  dx: number,
  dy: number
): BimOpResult {
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) {
    return { plan, changed: false, movedIds: [], warnings: [], clashes: detectPlanClashes(plan) };
  }
  const idSet = new Set(ids);
  const movedIds: string[] = [];
  const nextFurniture = plan.furniture.map((f) => {
    if (!idSet.has(f.id) || f.locked) return f;
    movedIds.push(f.id);
    return { ...f, x: roundMm(f.x + dx), y: roundMm(f.y + dy) };
  });

  if (movedIds.length === 0) {
    return {
      plan,
      changed: false,
      movedIds: [],
      warnings: ['Không có đối tượng nào mở khóa để di chuyển.'],
      clashes: detectPlanClashes(plan),
    };
  }

  const nextPlan: FloorPlan = { ...plan, furniture: nextFurniture };
  return {
    plan: nextPlan,
    changed: true,
    movedIds,
    warnings: [],
    clashes: detectPlanClashes(nextPlan),
  };
}

/**
 * Finds the nearest wall L/T/X intersection or shared corner on the column's level,
 * snaps the column center flush onto that junction, updates linkedWallIds + hostWallId,
 * and matches column height to the active level height.
 */
export function snapColumnToWallIntersection(
  plan: FloorPlan,
  colId: string,
  tolerance = 1.6
): BimOpResult {
  const col = plan.furniture.find((f) => f.id === colId && isColumnKind(f.kind));
  if (!col) {
    return {
      plan,
      changed: false,
      movedIds: [],
      warnings: ['Không tìm thấy cột.'],
      clashes: detectPlanClashes(plan),
    };
  }

  const lvl = col.level ?? 0;
  const lvWalls = plan.walls.filter((w) => (w.level ?? 0) === lvl && !w.isFence);
  const lvHeight =
    getPlanLevels(plan).find((l) => l.index === lvl)?.height ??
    plan.settings.defaultWallHeight ??
    3.0;

  if (lvWalls.length === 0) {
    return {
      plan,
      changed: false,
      movedIds: [],
      warnings: ['Tầng hiện tại chưa có tường để bám giao điểm.'],
      clashes: detectPlanClashes(plan),
    };
  }

  // Collect candidate intersections (T/X crossings + endpoints where 2+ walls meet)
  const candidates: Array<{ x: number; y: number; wallIds: string[]; score: number; refAngle: number }> = [];

  for (let i = 0; i < lvWalls.length; i++) {
    const a = lvWalls[i];
    for (let j = i + 1; j < lvWalls.length; j++) {
      const b = lvWalls[j];
      const ip = segmentIntersection(a.x1, a.y1, a.x2, a.y2, b.x1, b.y1, b.x2, b.y2);
      if (ip) {
        const d = dist(col.x, col.y, ip.x, ip.y);
        if (d <= tolerance) {
          candidates.push({ x: ip.x, y: ip.y, wallIds: [a.id, b.id], score: d - 0.15, refAngle: wallAngle(a) });
        }
      }
    }
    // Wall endpoints (favor shared L corners)
    for (const pt of [
      { x: a.x1, y: a.y1 },
      { x: a.x2, y: a.y2 },
    ]) {
      const d = dist(col.x, col.y, pt.x, pt.y);
      if (d <= tolerance) {
        const linked = lvWalls
          .filter((o) => dist(o.x1, o.y1, pt.x, pt.y) < 0.18 || dist(o.x2, o.y2, pt.x, pt.y) < 0.18)
          .map((o) => o.id);
        const cornerBonus = linked.length >= 2 ? 0.12 : 0;
        candidates.push({ x: pt.x, y: pt.y, wallIds: linked, score: d - cornerBonus, refAngle: wallAngle(a) });
      }
    }
  }

  let snappedCol: FurnitureItem;
  if (candidates.length > 0) {
    candidates.sort((a, b) => a.score - b.score);
    const best = candidates[0];
    snappedCol = {
      ...col,
      x: roundMm(best.x),
      y: roundMm(best.y),
      height: roundMm(lvHeight),
      rotation: Math.round((((best.refAngle * 180) / Math.PI) % 180 + 180) % 180),
      wallAlign: 'auto_corner',
      hostWallId: best.wallIds[0],
      linkedWallIds: best.wallIds,
    };
  } else {
    const fallback = snapColumnFlushToWall(col, lvWalls, 'auto_corner');
    snappedCol = {
      ...fallback,
      height: roundMm(lvHeight),
      hostWallId: fallback.linkedWallIds?.[0],
    };
  }

  const changed =
    dist(col.x, col.y, snappedCol.x, snappedCol.y) > 1e-4 ||
    Math.abs(col.height - snappedCol.height) > 1e-4 ||
    col.wallAlign !== snappedCol.wallAlign ||
    col.hostWallId !== snappedCol.hostWallId;

  if (!changed) {
    return { plan, changed: false, movedIds: [], warnings: [], clashes: detectPlanClashes(plan) };
  }

  const nextPlan: FloorPlan = {
    ...plan,
    furniture: plan.furniture.map((f) => (f.id === col.id ? snappedCol : f)),
  };

  return {
    plan: nextPlan,
    changed: true,
    movedIds: [col.id],
    warnings: [],
    clashes: detectPlanClashes(nextPlan),
  };
}

/**
 * Calculates ergonomic stair geometry according to floor-to-floor height
 * and the Blondel comfort formula (2R + T ≈ 600–640 mm).
 */
export function computeStairSpec(floorHeightM: number, kind: FurnitureKind = 'stairs'): StairSpec {
  const safeH = Math.max(1.8, Math.min(6.0, floorHeightM));
  // Target riser height ~ 0.172m (172 mm) for residential comfort
  const idealRiser = kind === 'stairs_spiral' ? 0.185 : 0.172;
  const risers = Math.max(10, Math.round(safeH / idealRiser));
  const riserHeightM = safeH / risers;
  const targetBlondel = 0.625;
  const treadDepthM = Math.max(
    kind === 'stairs_spiral' ? 0.22 : 0.25,
    Math.min(0.31, targetBlondel - 2 * riserHeightM)
  );
  const runFactor = kind === 'stairs_u' ? 0.52 : kind === 'stairs_l' ? 0.65 : 1.0;
  const runLengthM = (risers - 1) * treadDepthM * runFactor;
  const slopeDeg = (Math.atan2(riserHeightM, treadDepthM) * 180) / Math.PI;
  const blondelMm = Math.round((2 * riserHeightM + treadDepthM) * 1000);
  const recommendedRailingH = safeH >= 2.8 ? 0.95 : 0.9;

  const comfortLabel =
    blondelMm >= 600 && blondelMm <= 645
      ? 'Chuẩn êm (Blondel)'
      : blondelMm < 600
      ? 'Hơi dốc / bước ngắn'
      : 'Bước dài';

  return {
    floorHeightM: roundMm(safeH),
    risers,
    riserHeightM: roundMm(riserHeightM),
    treadDepthM: roundMm(treadDepthM),
    runLengthM: roundMm(runLengthM),
    slopeDeg: Math.round(slopeDeg * 10) / 10,
    blondelMm,
    recommendedRailingH,
    comfortLabel,
  };
}

/**
 * Synchronizes stair heights (and optionally a single stairId) to their level's
 * real floor-to-floor height in one atomic operation.
 */
export function syncStairsToLevelHeight(
  plan: FloorPlan,
  options?: { stairId?: string; levelIndex?: number }
): BimOpResult {
  const levels = getPlanLevels(plan);
  const levelMap = new Map(levels.map((l) => [l.index, l.height]));
  const defaultH = plan.settings.defaultWallHeight ?? 3.0;

  const movedIds: string[] = [];
  const nextFurniture = plan.furniture.map((f) => {
    if (!isStairKind(f.kind)) return f;
    if (options?.stairId && f.id !== options.stairId) return f;
    const lvl = f.level ?? 0;
    if (options?.levelIndex !== undefined && lvl !== options.levelIndex) return f;
    const targetH = roundMm(levelMap.get(lvl) ?? defaultH);
    if (Math.abs(f.height - targetH) <= 1e-4) return f;
    movedIds.push(f.id);
    return { ...f, height: targetH };
  });

  if (movedIds.length === 0) {
    return { plan, changed: false, movedIds: [], warnings: [], clashes: detectPlanClashes(plan) };
  }

  const nextPlan: FloorPlan = { ...plan, furniture: nextFurniture };
  return {
    plan: nextPlan,
    changed: true,
    movedIds,
    warnings: [],
    clashes: detectPlanClashes(nextPlan),
  };
}

/** Returns live clash issues involving a specific entity ID (furniture, wall, opening, room). */
export function getClashesForId(plan: FloorPlan, id: string): ClashIssue[] {
  return detectPlanClashes(plan).filter((c) => c.relatedIds.includes(id));
}
