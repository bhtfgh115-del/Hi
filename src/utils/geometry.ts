import {
  DimMode,
  DimensionLine,
  FloorPlan,
  FurnitureItem,
  getLevelElevation,
  getPlanLevels,
  LengthUnit,
  Opening,
  RoomZone,
  SnapKind,
  Vec2,
  Wall,
  WallAlignMode,
} from '../types/plan';

export function uid(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function dist(x1: number, y1: number, x2: number, y2: number): number {
  return Math.hypot(x2 - x1, y2 - y1);
}

export function wallLength(wall: Wall): number {
  return dist(wall.x1, wall.y1, wall.x2, wall.y2);
}

export function wallAngle(wall: Wall): number {
  return Math.atan2(wall.y2 - wall.y1, wall.x2 - wall.x1);
}

export function formatLength(meters: number, unit: LengthUnit = 'm'): string {
  if (unit === 'cm') {
    return `${Math.round(meters * 100)} cm`;
  }
  const rounded = Math.round(meters * 100) / 100;
  return `${rounded.toFixed(rounded % 1 === 0 ? 1 : 2)} m`;
}

export function formatArea(m2: number): string {
  return `${m2.toFixed(1)} m²`;
}

export function snapValue(val: number, gridSize: number): number {
  if (gridSize <= 0) return val;
  return Math.round(val / gridSize) * gridSize;
}

export interface ProjectPointResult {
  x: number;
  y: number;
  t: number;
  distance: number;
}

export function projectPointToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): ProjectPointResult {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-8) {
    return { x: x1, y: y1, t: 0, distance: dist(px, py, x1, y1) };
  }
  const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
  const x = x1 + t * dx;
  const y = y1 + t * dy;
  return { x, y, t, distance: dist(px, py, x, y) };
}

/** Exact segment-segment intersection for CAD intersection snapping */
export function segmentIntersection(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x3: number,
  y3: number,
  x4: number,
  y4: number
): Vec2 | null {
  const denom = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
  if (Math.abs(denom) < 1e-6) return null;
  const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / denom;
  const u = -((x1 - x2) * (y1 - y3) - (y1 - y2) * (x1 - x3)) / denom;
  if (t >= -0.02 && t <= 1.02 && u >= -0.02 && u <= 1.02) {
    return {
      x: x1 + t * (x2 - x1),
      y: y1 + t * (y2 - y1),
    };
  }
  return null;
}

export function getOpeningWorldCenter(opening: Opening, wall: Wall): Vec2 {
  return {
    x: wall.x1 + (wall.x2 - wall.x1) * opening.t,
    y: wall.y1 + (wall.y2 - wall.y1) * opening.t,
  };
}

export function findNearestWall(
  px: number,
  py: number,
  walls: Wall[],
  maxDist = 0.45
): { wall: Wall; proj: ProjectPointResult } | null {
  let best: { wall: Wall; proj: ProjectPointResult } | null = null;
  for (const wall of walls) {
    const proj = projectPointToSegment(px, py, wall.x1, wall.y1, wall.x2, wall.y2);
    if (proj.distance <= maxDist && (!best || proj.distance < best.proj.distance)) {
      best = { wall, proj };
    }
  }
  return best;
}

export interface SnapResult {
  pt: Vec2;
  kind: SnapKind;
  label: string;
  guideX?: number;
  guideY?: number;
}

/**
 * Full CAD Smart-Snap Engine shared by BOTH 2D drafting & 3D editing.
 * Priority:
 *  1. Wall/Beam Intersections (giao điểm)
 *  2. Wall Endpoints & Wall Faces (±thickness/2 — sát mí trong/ngoài)
 *  3. Wall Midpoints
 *  4. Room Corners & Column/Furniture Corners/Centers
 *  5. Wall Edge Projection (edge)
 *  6. Smart X/Y Alignment Guides
 *  7. Grid fallback
 *  8. Ortho angle snap (0°, 45°, 90°, ...)
 */
export function findBestSnapPoint(
  raw: Vec2,
  plan: FloorPlan,
  snapRadius = 0.3,
  anchor?: Vec2 | null,
  activeLevel?: number
): SnapResult {
  let bestX = raw.x;
  let bestY = raw.y;
  let bestKind: SnapKind = 'none';
  let bestLabel = '';
  let bestD = snapRadius;
  let guideX: number | undefined;
  let guideY: number | undefined;

  const snapWalls =
    activeLevel !== undefined
      ? plan.walls.filter((w) => (w.level ?? 0) === activeLevel || (w.level ?? 0) === activeLevel - 1)
      : plan.walls;

  const snapFurniture =
    activeLevel !== undefined
      ? plan.furniture.filter((f) => (f.level ?? 0) === activeLevel || ((f.kind === 'column' || f.kind === 'column_round') && (f.level ?? 0) === activeLevel - 1))
      : plan.furniture;

  const snapRooms =
    activeLevel !== undefined
      ? plan.rooms.filter((r) => (r.level ?? 0) === activeLevel || (r.level ?? 0) === activeLevel - 1)
      : plan.rooms;

  if (plan.settings.snapToWalls) {
    // 1. Exact Wall-Wall intersections (giao điểm) — highest priority!
    const activeOnlyWalls =
      activeLevel !== undefined ? snapWalls.filter((w) => (w.level ?? 0) === activeLevel) : snapWalls;
    const interPool = activeOnlyWalls.length >= 2 ? activeOnlyWalls : snapWalls;
    for (let i = 0; i < interPool.length; i++) {
      for (let j = i + 1; j < interPool.length; j++) {
        const a = interPool[i];
        const b = interPool[j];
        const ip = segmentIntersection(a.x1, a.y1, a.x2, a.y2, b.x1, b.y1, b.x2, b.y2);
        if (!ip) continue;
        const di = dist(raw.x, raw.y, ip.x, ip.y);
        if (di < bestD * 0.96) {
          bestD = di;
          bestX = ip.x;
          bestY = ip.y;
          bestKind = 'intersection';
          bestLabel = 'Giao điểm tường';
        }
      }
    }

    // 2. Wall Endpoints, Face Flush offsets (sát mí ±t/2), and Midpoints
    for (const w of snapWalls) {
      const len = wallLength(w);
      if (len < 0.05) continue;
      const nx = -(w.y2 - w.y1) / len;
      const ny = (w.x2 - w.x1) / len;
      const ht = w.thickness / 2;

      for (const end of [{ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }]) {
        const dEnd = dist(raw.x, raw.y, end.x, end.y);
        if (dEnd < bestD) {
          bestD = dEnd;
          bestX = end.x;
          bestY = end.y;
          bestKind = 'endpoint';
          bestLabel = 'Tim đầu tường';
        }
        // Flush corners on outer/inner faces of wall end
        for (const sgn of [-1, 1]) {
          const fx = end.x + nx * ht * sgn;
          const fy = end.y + ny * ht * sgn;
          const df = dist(raw.x, raw.y, fx, fy);
          if (df < bestD * 0.88) {
            bestD = df;
            bestX = fx;
            bestY = fy;
            bestKind = 'face';
            bestLabel = 'Sát mí tường';
          }
        }
      }

      const mx = (w.x1 + w.x2) / 2;
      const my = (w.y1 + w.y2) / 2;
      const dm = dist(raw.x, raw.y, mx, my);
      if (dm < bestD * 0.85) {
        bestD = dm;
        bestX = mx;
        bestY = my;
        bestKind = 'midpoint';
        bestLabel = 'Trung điểm tường';
      }
    }

    // 3. Room corners
    for (const r of snapRooms) {
      const corners: Vec2[] = [
        { x: r.x, y: r.y },
        { x: r.x + r.width, y: r.y },
        { x: r.x + r.width, y: r.y + r.depth },
        { x: r.x, y: r.y + r.depth },
      ];
      for (const c of corners) {
        const dc = dist(raw.x, raw.y, c.x, c.y);
        if (dc < bestD) {
          bestD = dc;
          bestX = c.x;
          bestY = c.y;
          bestKind = 'corner';
          bestLabel = 'Góc phòng';
        }
      }
    }

    // 4. Columns, Beams & Furniture corners / centers (including sát mí cột/dầm)
    for (const f of snapFurniture) {
      const rad = (f.rotation * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const isStruct = f.kind === 'column' || f.kind === 'column_round' || f.kind === 'beam';
      const dc = dist(raw.x, raw.y, f.x, f.y);
      if (dc < bestD * (isStruct ? 0.92 : 0.72)) {
        bestD = dc;
        bestX = f.x;
        bestY = f.y;
        bestKind = 'midpoint';
        bestLabel = isStruct ? 'Tim cột / dầm' : 'Tâm đối tượng';
      }
      const hw = f.width / 2;
      const hd = f.depth / 2;
      for (const [lx, ly] of [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]) {
        const cx = f.x + lx * cos - ly * sin;
        const cy = f.y + lx * sin + ly * cos;
        const d = dist(raw.x, raw.y, cx, cy);
        if (d < bestD * (isStruct ? 0.94 : 0.85)) {
          bestD = d;
          bestX = cx;
          bestY = cy;
          bestKind = isStruct ? 'face' : 'corner';
          bestLabel = isStruct ? 'Sát mí cột / dầm' : 'Góc đối tượng';
        }
      }
    }

    // 5. Wall Face projection (sát mí trong/ngoài dọc thân tường) or Centerline edge
    if (bestKind === 'none') {
      const nearest = findNearestWall(raw.x, raw.y, snapWalls, snapRadius * 0.95);
      if (nearest) {
        const w = nearest.wall;
        const len = wallLength(w);
        if (len > 0.05) {
          const nx = -(w.y2 - w.y1) / len;
          const ny = (w.x2 - w.x1) / len;
          const ht = w.thickness / 2;
          const fx1 = nearest.proj.x + nx * ht;
          const fy1 = nearest.proj.y + ny * ht;
          const fx2 = nearest.proj.x - nx * ht;
          const fy2 = nearest.proj.y - ny * ht;
          const dFace1 = dist(raw.x, raw.y, fx1, fy1);
          const dFace2 = dist(raw.x, raw.y, fx2, fy2);
          const dCenter = nearest.proj.distance;
          if (dFace1 < dCenter && dFace1 <= dFace2 && dFace1 < snapRadius * 0.82) {
            bestX = fx1;
            bestY = fy1;
            bestKind = 'face';
            bestLabel = 'Sát mí tường';
          } else if (dFace2 < dCenter && dFace2 < snapRadius * 0.82) {
            bestX = fx2;
            bestY = fy2;
            bestKind = 'face';
            bestLabel = 'Sát mí tường';
          } else if (dCenter < snapRadius * 0.82) {
            bestX = nearest.proj.x;
            bestY = nearest.proj.y;
            bestKind = 'edge';
            bestLabel = 'Tim tường';
          }
        }
      }
    }
  }

  // 6. Smart X/Y alignment guide lines against walls & columns
  if (bestKind === 'none' && plan.settings.snapToWalls) {
    const alignTol = snapRadius * 0.55;
    for (const w of snapWalls) {
      for (const pt of [{ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }]) {
        if (guideX === undefined && Math.abs(raw.x - pt.x) < alignTol) {
          guideX = pt.x;
          bestX = pt.x;
        }
        if (guideY === undefined && Math.abs(raw.y - pt.y) < alignTol) {
          guideY = pt.y;
          bestY = pt.y;
        }
      }
    }
    for (const f of snapFurniture) {
      if (f.kind !== 'column' && f.kind !== 'column_round') continue;
      if (guideX === undefined && Math.abs(raw.x - f.x) < alignTol) {
        guideX = f.x;
        bestX = f.x;
      }
      if (guideY === undefined && Math.abs(raw.y - f.y) < alignTol) {
        guideY = f.y;
        bestY = f.y;
      }
    }
    if (guideX !== undefined || guideY !== undefined) {
      bestKind = 'ortho';
      bestLabel = 'Gióng trục';
    }
  }

  // 7. Grid snap fallback
  if (bestKind === 'none' && plan.settings.snapToGrid) {
    const g = plan.settings.gridSize || 0.25;
    bestX = snapValue(raw.x, g);
    bestY = snapValue(raw.y, g);
    bestKind = 'grid';
  }

  // 8. Ortho angle snap (0°, 45°, 90°, 135°, 180°, ...) when drawing from anchor
  if (anchor && (bestKind === 'none' || bestKind === 'grid')) {
    const dx = bestX - anchor.x;
    const dy = bestY - anchor.y;
    const len = Math.hypot(dx, dy);
    if (len > 0.15) {
      const deg = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
      const snapDeg = [0, 45, 90, 135, 180, 225, 270, 315, 360];
      for (const sd of snapDeg) {
        if (Math.abs(deg - sd) < 5.5) {
          const rad = (sd * Math.PI) / 180;
          const snappedLen = plan.settings.snapToGrid ? snapValue(len, 0.05) : len;
          bestX = anchor.x + Math.cos(rad) * snappedLen;
          bestY = anchor.y + Math.sin(rad) * snappedLen;
          bestKind = 'ortho';
          bestLabel = `${sd % 360}°`;
          break;
        }
      }
    }
  }

  return {
    pt: { x: Math.round(bestX * 100) / 100, y: Math.round(bestY * 100) / 100 },
    kind: bestKind,
    label: bestLabel,
    guideX,
    guideY,
  };
}

/**
 * Computes exact dimension endpoints & true distance according to DimMode:
 *  - center: centerline-to-centerline (tim tường)
 *  - clear : inside face-to-face (lọt lòng)
 *  - outer : outside face-to-face (phủ bì)
 */
export function computeDimensionGeometry(
  d: DimensionLine,
  plan: FloorPlan
): { x1: number; y1: number; x2: number; y2: number; length: number; tag: string; mode: DimMode } {
  const mode: DimMode = d.dimMode || 'center';
  const rawDx = d.x2 - d.x1;
  const rawDy = d.y2 - d.y1;
  const rawLen = Math.hypot(rawDx, rawDy);
  if (mode === 'center' || rawLen < 0.15) {
    return { x1: d.x1, y1: d.y1, x2: d.x2, y2: d.y2, length: rawLen, tag: '', mode: 'center' };
  }
  const ux = rawDx / rawLen;
  const uy = rawDy / rawLen;
  const lvl = d.level ?? 0;
  const walls = plan.walls.filter((w) => (w.level ?? 0) === lvl);

  const halfThickAt = (px: number, py: number): number => {
    let best = 0;
    let bestD = 0.28;
    for (const w of walls) {
      const wl = wallLength(w);
      if (wl < 0.1) continue;
      // Only offset for walls roughly perpendicular to measurement axis
      const wx = (w.x2 - w.x1) / wl;
      const wy = (w.y2 - w.y1) / wl;
      if (Math.abs(wx * ux + wy * uy) > 0.45) continue;
      const proj = projectPointToSegment(px, py, w.x1, w.y1, w.x2, w.y2);
      if (proj.distance < bestD) {
        bestD = proj.distance;
        best = w.thickness / 2;
      }
    }
    return best;
  };

  const t1 = halfThickAt(d.x1, d.y1);
  const t2 = halfThickAt(d.x2, d.y2);
  const sign = mode === 'clear' ? 1 : -1; // clear shrinks inward, outer expands outward
  const x1 = d.x1 + ux * t1 * sign;
  const y1 = d.y1 + uy * t1 * sign;
  const x2 = d.x2 - ux * t2 * sign;
  const y2 = d.y2 - uy * t2 * sign;
  return {
    x1,
    y1,
    x2,
    y2,
    length: Math.max(0.01, Math.hypot(x2 - x1, y2 - y1)),
    tag: mode === 'clear' ? 'LL' : 'PB',
    mode,
  };
}

export function computePlanBounds(plan: FloorPlan): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
} {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const expand = (x: number, y: number) => {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };

  for (const w of plan.walls) {
    expand(w.x1, w.y1);
    expand(w.x2, w.y2);
  }
  for (const r of plan.rooms) {
    if (r.polygon && r.polygon.length >= 3) {
      for (const p of r.polygon) expand(p.x, p.y);
    } else {
      expand(r.x, r.y);
      expand(r.x + r.width, r.y + r.depth);
    }
  }
  for (const st of plan.drainageStreams || []) {
    for (const p of st.points) expand(p.x, p.y);
  }
  for (const f of plan.furniture) {
    const half = Math.max(f.width, f.depth) / 2;
    expand(f.x - half, f.y - half);
    expand(f.x + half, f.y + half);
  }

  if (!Number.isFinite(minX)) {
    return { minX: -5, minY: -4, maxX: 5, maxY: 4, width: 10, height: 8, cx: 0, cy: 0 };
  }

  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
  };
}

export function getRoomPolygon(r: RoomZone): Vec2[] {
  if (r.polygon && r.polygon.length >= 3) return r.polygon;
  return [
    { x: r.x, y: r.y },
    { x: r.x + r.width, y: r.y },
    { x: r.x + r.width, y: r.y + r.depth },
    { x: r.x, y: r.y + r.depth },
  ];
}

export function getPolygonArea(pts: Vec2[]): number {
  if (pts.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) * 0.5;
}

export function getRoomArea(r: RoomZone): number {
  if (r.polygon && r.polygon.length >= 3) return getPolygonArea(r.polygon);
  return r.width * r.depth;
}

export function getPolygonBBox(pts: Vec2[]): { x: number; y: number; width: number; depth: number } {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return {
    x: Math.round(minX * 100) / 100,
    y: Math.round(minY * 100) / 100,
    width: Math.max(0.2, Math.round((maxX - minX) * 100) / 100),
    depth: Math.max(0.2, Math.round((maxY - minY) * 100) / 100),
  };
}

export function getRoomCentroid(r: RoomZone): Vec2 {
  const pts = getRoomPolygon(r);
  if (pts.length < 3) return { x: r.x + r.width / 2, y: r.y + r.depth / 2 };
  let area2 = 0, cx = 0, cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const cross = a.x * b.y - b.x * a.y;
    area2 += cross;
    cx += (a.x + b.x) * cross;
    cy += (a.y + b.y) * cross;
  }
  if (Math.abs(area2) < 1e-5) {
    return {
      x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
      y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
    };
  }
  return { x: cx / (3 * area2), y: cy / (3 * area2) };
}

export function isPointInPolygon(px: number, py: number, pts: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i].x, yi = pts[i].y;
    const xj = pts[j].x, yj = pts[j].y;
    const intersect = (yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function isPointInRoom(px: number, py: number, r: RoomZone): boolean {
  if (r.polygon && r.polygon.length >= 3) return isPointInPolygon(px, py, r.polygon);
  return px >= r.x && px <= r.x + r.width && py >= r.y && py <= r.y + r.depth;
}

export function translateRoom(r: RoomZone, dx: number, dy: number): RoomZone {
  const rx = Math.round((r.x + dx) * 100) / 100;
  const ry = Math.round((r.y + dy) * 100) / 100;
  if (r.polygon && r.polygon.length >= 3) {
    const polygon = r.polygon.map((p) => ({
      x: Math.round((p.x + dx) * 100) / 100,
      y: Math.round((p.y + dy) * 100) / 100,
    }));
    return { ...r, x: rx, y: ry, polygon };
  }
  return { ...r, x: rx, y: ry };
}

export function computePlanStats(plan: FloorPlan) {
  const totalFloorArea = plan.rooms.reduce((sum, r) => sum + getRoomArea(r), 0);
  const totalWallLength = plan.walls.reduce((sum, w) => sum + wallLength(w), 0);
  const openingArea = plan.openings.reduce((sum, o) => sum + o.width * o.height, 0);
  const grossWallArea = plan.walls.reduce((sum, w) => sum + wallLength(w) * w.height, 0);
  const netWallArea = Math.max(0, grossWallArea - openingArea);
  const doorCount = plan.openings.filter((o) => !o.kind.startsWith('window')).length;
  const windowCount = plan.openings.filter((o) => o.kind.startsWith('window')).length;

  return {
    totalFloorArea,
    totalWallLength,
    grossWallArea,
    netWallArea,
    openingArea,
    doorCount,
    windowCount,
    furnitureCount: plan.furniture.length,
    roomCount: plan.rooms.length,
  };
}

const STAIR_KINDS = new Set([
  'stairs',
  'stairs_l',
  'stairs_u',
  'stairs_spiral',
  'stairs_concrete',
  'stairs_cantilever',
]);

const NON_BLOCKING_KINDS = new Set([
  'rug', 'pendant_light', 'track_light', 'ceiling_fan', 'beam', 'roof_slab',
  'curtain', 'wall_art', 'wall_mirror', 'air_conditioner', 'cctv_cam', 'electrical_panel',
  'solar_panel', 'solar_heater', 'pergola', 'gazebo', 'pool_rect', 'koi_pond', 'entry_steps',
  'mep_outlet', 'mep_switch', 'mep_faucet', 'mep_floor_drain',
  'floor_void',
  'stairs', 'stairs_l', 'stairs_u', 'stairs_spiral', 'stairs_concrete', 'stairs_cantilever',
  'gate_double',
]);

export function isPointInFurnitureLocal(px: number, pz: number, f: FurnitureItem, margin = 0): { inside: boolean; lx: number; lz: number } {
  const dx = px - f.x;
  const dz = pz - f.y;
  const rad = (f.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  return {
    inside: Math.abs(lx) <= f.width / 2 + margin && Math.abs(lz) <= f.depth / 2 + margin,
    lx,
    lz,
  };
}

/**
 * Computes exact walkable floor Y height beneath player (x, z) given current feet height playerY.
 * Handles:
 *  - Ground plane y = 0
 *  - All 6 stair types (smooth slope climb up/down!)
 *  - Upper floor slabs (from rooms OR fallback lower-level bounds)
 *  - Floor voids (cutouts so stairwell openings let you climb through / step down!)
 */
export function getWalkFloorY(px: number, pz: number, currentY: number, plan: FloorPlan): { groundY: number; onStairs: boolean } {
  let bestY = 0;
  let onStairs = false;
  const stepTolerance = 0.65;

  // 1. Check all 6 stair geometries across levels
  for (const f of plan.furniture) {
    if (!STAIR_KINDS.has(f.kind)) continue;
    const baseElev = getLevelElevation(plan, f.level ?? 0) + (f.elevation || 0);
    const local = isPointInFurnitureLocal(px, pz, f, 0.14);
    if (!local.inside) continue;

    const hw = Math.max(0.2, f.width / 2);
    const hd = Math.max(0.2, f.depth / 2);
    let u = 0;

    if (f.kind === 'stairs_spiral') {
      const ang = (Math.atan2(local.lz, local.lx) + Math.PI * 2) % (Math.PI * 2);
      u = clamp(ang / (Math.PI * 2), 0, 1);
    } else if (f.kind === 'stairs_u') {
      // Right flight climbs toward -z (back), turns at landing, left flight climbs back toward +z
      const landingDepth = f.depth * 0.3;
      const runLen = Math.max(0.2, f.depth - landingDepth);
      if (local.lz < -hd + landingDepth) {
        u = 0.5;
      } else if (local.lx >= 0) {
        u = clamp((hd - local.lz) / runLen, 0, 1) * 0.5;
      } else {
        u = 0.5 + clamp((local.lz - (-hd + landingDepth)) / runLen, 0, 1) * 0.5;
      }
    } else if (f.kind === 'stairs_l') {
      const flightZ = clamp((hd - local.lz) / f.depth, 0, 1);
      if (flightZ < 0.62) {
        u = (flightZ / 0.62) * 0.55;
      } else {
        const turnX = clamp((hw - local.lx) / f.width, 0, 1);
        u = 0.55 + turnX * 0.45;
      }
    } else {
      // Straight, concrete, cantilever stairs run from +hd (bottom) to -hd (top)
      u = clamp((hd - local.lz) / f.depth, 0, 1);
    }

    const stairY = baseElev + u * f.height;
    if (stairY <= currentY + stepTolerance + 0.15 && stairY >= bestY - 0.05) {
      bestY = stairY;
      onStairs = true;
    }
  }

  // 2. Check upper floor slabs (respecting floor_void holes!)
  const levels = getPlanLevels(plan);
  for (const lv of levels) {
    if (lv.index <= 0) continue;
    const elev = lv.elevation;
    if (elev > currentY + stepTolerance) continue;

    // Check if player stands inside a floor_void on this level
    let inVoid = false;
    for (const f of plan.furniture) {
      if (f.kind !== 'floor_void' || (f.level ?? 0) !== lv.index) continue;
      if (isPointInFurnitureLocal(px, pz, f, -0.05).inside) {
        inVoid = true;
        break;
      }
    }
    if (inVoid) continue;

    const lvRooms = plan.rooms.filter((r) => (r.level ?? 0) === lv.index);
    let onSlab = false;
    if (lvRooms.length > 0) {
      onSlab = lvRooms.some((r) => isPointInRoom(px, pz, r));
    } else {
      // Use bounds of walls on this level or level 0 as auto-floor slab
      const refBounds = getLevelFloorBounds(plan, lv.index);
      if (refBounds) {
        onSlab = px >= refBounds.minX && px <= refBounds.maxX && pz >= refBounds.minY && pz <= refBounds.maxY;
      }
    }

    if (onSlab && elev > bestY) {
      bestY = elev;
      onStairs = false;
    }
  }

  return { groundY: bestY, onStairs };
}

/** Computes fallback floor bounds for an upper level that has no rooms yet */
export function getLevelFloorBounds(
  plan: FloorPlan,
  levelIndex: number
): { minX: number; minY: number; maxX: number; maxY: number } | null {
  const candidates = plan.rooms.filter((r) => (r.level ?? 0) === levelIndex);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const expand = (x: number, y: number) => {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };
  for (const r of candidates) {
    expand(r.x, r.y);
    expand(r.x + r.width, r.y + r.depth);
  }
  const lvWalls = plan.walls.filter((w) => (w.level ?? 0) === levelIndex && !w.isFence);
  for (const w of lvWalls) {
    expand(w.x1, w.y1);
    expand(w.x2, w.y2);
  }
  if (!Number.isFinite(minX) && levelIndex > 0) {
    // Inherit ground-floor building footprint so Tầng 2 always shows a solid floor deck!
    const lowRooms = plan.rooms.filter((r) => (r.level ?? 0) === 0);
    for (const r of lowRooms) {
      expand(r.x, r.y);
      expand(r.x + r.width, r.y + r.depth);
    }
    const lowWalls = plan.walls.filter((w) => (w.level ?? 0) === 0 && !w.isFence);
    for (const w of lowWalls) {
      expand(w.x1, w.y1);
      expand(w.x2, w.y2);
    }
  }
  if (!Number.isFinite(minX)) return null;
  return { minX, minY, maxX, maxY };
}

/**
 * Checks whether a 2D player circle collides with walls (filtered by player elevation!)
 * AND passable doors/archways AND solid furniture.
 */
export function resolveWalkCollision(
  px: number,
  py: number,
  radius: number,
  walls: Wall[],
  openings: Opening[],
  furniture: FurnitureItem[] = [],
  playerY = 0,
  plan?: FloorPlan
): { x: number; y: number; blockedByDoorId?: string } {
  let x = px;
  let y = py;
  let blockedByDoorId: string | undefined;
  const headY = playerY + 1.65;

  const getBaseY = (lvl?: number) => (plan ? getLevelElevation(plan, lvl ?? 0) : (lvl ?? 0) * 3.0);

  for (let pass = 0; pass < 3; pass++) {
    // Wall & fence collisions (filtered strictly by player vertical elevation!)
    for (const wall of walls) {
      const wBot = getBaseY(wall.level);
      const wTop = wBot + wall.height;
      if (wTop <= playerY + 0.25 || wBot >= headY - 0.1) continue;

      const len = wallLength(wall);
      if (len < 0.05) continue;

      const proj = projectPointToSegment(x, y, wall.x1, wall.y1, wall.x2, wall.y2);
      const minClear = wall.thickness / 2 + radius;
      if (proj.distance >= minClear) continue;

      // Passable doorway / archway check with generous horizontal corridor
      const distAlong = proj.t * len;
      let passable = false;
      for (const op of openings) {
        if (op.wallId !== wall.id) continue;
        if (op.kind.startsWith('window')) continue;
        const opCenter = op.t * len;
        const halfPass = Math.max(0.36, op.width / 2 - 0.03);
        if (Math.abs(distAlong - opCenter) <= halfPass) {
          if (op.kind === 'archway' || op.openRatio >= 0.12) {
            passable = true;
            break;
          } else {
            blockedByDoorId = op.id;
          }
        }
      }
      if (passable) continue;

      let nx = x - proj.x;
      let ny = y - proj.y;
      const d = Math.hypot(nx, ny);
      if (d < 1e-5) {
        const dx = (wall.x2 - wall.x1) / len;
        const dy = (wall.y2 - wall.y1) / len;
        nx = -dy;
        ny = dx;
      } else {
        nx /= d;
        ny /= d;
      }
      const push = minClear - d;
      x += nx * push;
      y += ny * push;
    }

    // Solid furniture/vehicle/column collisions (filtered by elevation!)
    for (const f of furniture) {
      if (NON_BLOCKING_KINDS.has(f.kind)) continue;
      const fBot = getBaseY(f.level) + (f.elevation || 0);
      const fTop = fBot + f.height;
      if (fTop <= playerY + 0.35 || fBot >= headY - 0.15) continue;
      if (f.height < 0.35) continue;

      const dx = x - f.x;
      const dy = y - f.y;
      const rad = (-f.rotation * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const lx = dx * cos - dy * sin;
      const ly = dx * sin + dy * cos;
      const hw = f.width / 2 + radius * 0.65;
      const hd = f.depth / 2 + radius * 0.65;
      if (Math.abs(lx) < hw && Math.abs(ly) < hd) {
        const penX = hw - Math.abs(lx);
        const penY = hd - Math.abs(ly);
        let plx = 0;
        let ply = 0;
        if (penX < penY) plx = lx >= 0 ? penX : -penX;
        else ply = ly >= 0 ? penY : -penY;
        const invCos = Math.cos(-rad);
        const invSin = Math.sin(-rad);
        x += plx * invCos - ply * invSin;
        y += plx * invSin + ply * invCos;
      }
    }
  }

  return { x, y, blockedByDoorId };
}

export type RoomEdgeSide = 'top' | 'bottom' | 'left' | 'right';

export interface RoomBoundaryMatch {
  wall: Wall;
  side: RoomEdgeSide;
}

/** Finds every wall segment running along a room's 4 perimeter edges (handles split walls too) */
export function getRoomBoundaryWalls(room: RoomZone, walls: Wall[], tol = 0.24): RoomBoundaryMatch[] {
  const rx1 = room.x;
  const ry1 = room.y;
  const rx2 = room.x + room.width;
  const ry2 = room.y + room.depth;
  const rLvl = room.level ?? 0;
  const out: RoomBoundaryMatch[] = [];

  for (const w of walls) {
    if ((w.level ?? 0) !== rLvl || w.isFence) continue;
    const isHoriz = Math.abs(w.y1 - w.y2) < 0.08;
    const isVert = Math.abs(w.x1 - w.x2) < 0.08;
    if (isHoriz) {
      const wy = (w.y1 + w.y2) / 2;
      const wMinX = Math.min(w.x1, w.x2);
      const wMaxX = Math.max(w.x1, w.x2);
      const overlap = Math.min(wMaxX, rx2) - Math.max(wMinX, rx1);
      if (overlap < 0.25) continue;
      if (Math.abs(wy - ry1) <= tol) out.push({ wall: w, side: 'top' });
      else if (Math.abs(wy - ry2) <= tol) out.push({ wall: w, side: 'bottom' });
    } else if (isVert) {
      const wx = (w.x1 + w.x2) / 2;
      const wMinY = Math.min(w.y1, w.y2);
      const wMaxY = Math.max(w.y1, w.y2);
      const overlap = Math.min(wMaxY, ry2) - Math.max(wMinY, ry1);
      if (overlap < 0.25) continue;
      if (Math.abs(wx - rx1) <= tol) out.push({ wall: w, side: 'left' });
      else if (Math.abs(wx - rx2) <= tol) out.push({ wall: w, side: 'right' });
    }
  }
  return out;
}

/** Splits a wall into 2 linked segments at point pt (creating a new draggable breakpoint / điểm gãy) */
export function splitWallAtPoint(
  wall: Wall,
  pt: Vec2,
  allOpenings: Opening[]
): { w1: Wall; w2: Wall; updatedOpenings: Opening[] } | null {
  const proj = projectPointToSegment(pt.x, pt.y, wall.x1, wall.y1, wall.x2, wall.y2);
  const len = wallLength(wall);
  if (len < 0.7) return null;
  const splitT = clamp(proj.t, 0.12, 0.88);
  const sx = Math.round((wall.x1 + (wall.x2 - wall.x1) * splitT) * 100) / 100;
  const sy = Math.round((wall.y1 + (wall.y2 - wall.y1) * splitT) * 100) / 100;

  const w1: Wall = { ...wall, x2: sx, y2: sy };
  const w2: Wall = { ...wall, id: uid('w'), x1: sx, y1: sy };

  const updatedOpenings = allOpenings.map((op) => {
    if (op.wallId !== wall.id) return op;
    if (op.t <= splitT) {
      return { ...op, t: clamp(op.t / splitT, 0.08, 0.92) };
    }
    return { ...op, wallId: w2.id, t: clamp((op.t - splitT) / (1 - splitT), 0.08, 0.92) };
  });

  return { w1, w2, updatedOpenings };
}

/**
 * Push-Pull move a wall perpendicular (or free) while keeping:
 *  - Every connected wall corner stretched smoothly along with it
 *  - Every touching RoomZone floor resized dynamically so the floor ALWAYS follows the wall!
 */
export function moveWallAndCoupledRooms(
  origWalls: Wall[],
  origRooms: RoomZone[],
  origWall: Wall,
  rawDx: number,
  rawDy: number,
  gridSnap: number,
  constrainPerp = false
): { walls: Wall[]; rooms: RoomZone[] } {
  const isHoriz = Math.abs(origWall.y1 - origWall.y2) < 0.08;
  const isVert = Math.abs(origWall.x1 - origWall.x2) < 0.08;
  const dx = constrainPerp && isHoriz ? 0 : snapValue(rawDx, gridSnap);
  const dy = constrainPerp && isVert ? 0 : snapValue(rawDy, gridSnap);
  const lvl = origWall.level ?? 0;

  // Match endpoints within 12 cm
  const near = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by) < 0.14;

  const walls = origWalls.map((w) => {
    if ((w.level ?? 0) !== lvl) return w;
    if (w.id === origWall.id) {
      return {
        ...w,
        x1: Math.round((origWall.x1 + dx) * 100) / 100,
        y1: Math.round((origWall.y1 + dy) * 100) / 100,
        x2: Math.round((origWall.x2 + dx) * 100) / 100,
        y2: Math.round((origWall.y2 + dy) * 100) / 100,
      };
    }
    let { x1, y1, x2, y2 } = w;
    let changed = false;
    if (near(w.x1, w.y1, origWall.x1, origWall.y1) || near(w.x1, w.y1, origWall.x2, origWall.y2)) {
      x1 = Math.round((w.x1 + dx) * 100) / 100;
      y1 = Math.round((w.y1 + dy) * 100) / 100;
      changed = true;
    }
    if (near(w.x2, w.y2, origWall.x1, origWall.y1) || near(w.x2, w.y2, origWall.x2, origWall.y2)) {
      x2 = Math.round((w.x2 + dx) * 100) / 100;
      y2 = Math.round((w.y2 + dy) * 100) / 100;
      changed = true;
    }
    return changed ? { ...w, x1, y1, x2, y2 } : w;
  });

  // Update every room floor edge aligned with this wall!
  const rooms = origRooms.map((r) => {
    if ((r.level ?? 0) !== lvl || origWall.isFence) return r;
    const rx1 = r.x;
    const ry1 = r.y;
    const rx2 = r.x + r.width;
    const ry2 = r.y + r.depth;
    if (isHoriz && Math.abs(dy) > 0.001) {
      const wy = (origWall.y1 + origWall.y2) / 2;
      const overlap = Math.min(Math.max(origWall.x1, origWall.x2), rx2) - Math.max(Math.min(origWall.x1, origWall.x2), rx1);
      if (overlap < 0.25) return r;
      if (Math.abs(wy - ry1) < 0.24) {
        const nextY = ry1 + dy;
        const nextDepth = Math.max(0.6, ry2 - nextY);
        return { ...r, y: Math.round((ry2 - nextDepth) * 100) / 100, depth: Math.round(nextDepth * 100) / 100 };
      }
      if (Math.abs(wy - ry2) < 0.24) {
        const nextDepth = Math.max(0.6, r.depth + dy);
        return { ...r, depth: Math.round(nextDepth * 100) / 100 };
      }
    }
    if (isVert && Math.abs(dx) > 0.001) {
      const wx = (origWall.x1 + origWall.x2) / 2;
      const overlap = Math.min(Math.max(origWall.y1, origWall.y2), ry2) - Math.max(Math.min(origWall.y1, origWall.y2), ry1);
      if (overlap < 0.25) return r;
      if (Math.abs(wx - rx1) < 0.24) {
        const nextX = rx1 + dx;
        const nextWidth = Math.max(0.6, rx2 - nextX);
        return { ...r, x: Math.round((rx2 - nextWidth) * 100) / 100, width: Math.round(nextWidth * 100) / 100 };
      }
      if (Math.abs(wx - rx2) < 0.24) {
        const nextWidth = Math.max(0.6, r.width + dx);
        return { ...r, width: Math.round(nextWidth * 100) / 100 };
      }
    }
    return r;
  });

  return { walls, rooms };
}

/**
 * Push-Pull one edge of a selected room via its blue double-arrow handle.
 * Automatically moves enclosing walls along that edge AND resizes adjacent perpendicular walls + neighbor rooms!
 */
export function resizeRoomEdgeAndCoupledWalls(
  origWalls: Wall[],
  origRooms: RoomZone[],
  origRoom: RoomZone,
  side: RoomEdgeSide,
  delta: number
): { walls: Wall[]; rooms: RoomZone[] } {
  const rx1 = origRoom.x;
  const ry1 = origRoom.y;
  const rx2 = origRoom.x + origRoom.width;
  const ry2 = origRoom.y + origRoom.depth;
  const lvl = origRoom.level ?? 0;

  let clampedDelta = delta;
  if (side === 'left') clampedDelta = Math.min(delta, origRoom.width - 0.8);
  if (side === 'right') clampedDelta = Math.max(delta, -(origRoom.width - 0.8));
  if (side === 'top') clampedDelta = Math.min(delta, origRoom.depth - 0.8);
  if (side === 'bottom') clampedDelta = Math.max(delta, -(origRoom.depth - 0.8));

  const targetCoord =
    side === 'left' ? rx1 : side === 'right' ? rx2 : side === 'top' ? ry1 : ry2;
  const isHorizEdge = side === 'top' || side === 'bottom';

  const rooms = origRooms.map((r) => {
    if ((r.level ?? 0) !== lvl) return r;
    if (r.id === origRoom.id) {
      if (side === 'left') return { ...r, x: Math.round((rx1 + clampedDelta) * 100) / 100, width: Math.round((origRoom.width - clampedDelta) * 100) / 100 };
      if (side === 'right') return { ...r, width: Math.round((origRoom.width + clampedDelta) * 100) / 100 };
      if (side === 'top') return { ...r, y: Math.round((ry1 + clampedDelta) * 100) / 100, depth: Math.round((origRoom.depth - clampedDelta) * 100) / 100 };
      return { ...r, depth: Math.round((origRoom.depth + clampedDelta) * 100) / 100 };
    }
    // Keep sharing walls synchronized with neighboring rooms too!
    if (isHorizEdge) {
      const overlap = Math.min(r.x + r.width, rx2) - Math.max(r.x, rx1);
      if (overlap < 0.2) return r;
      if (Math.abs(r.y - targetCoord) < 0.22) {
        const nextD = Math.max(0.6, r.depth - clampedDelta);
        return { ...r, y: Math.round((r.y + r.depth - nextD) * 100) / 100, depth: Math.round(nextD * 100) / 100 };
      }
      if (Math.abs(r.y + r.depth - targetCoord) < 0.22) {
        return { ...r, depth: Math.round(Math.max(0.6, r.depth + clampedDelta) * 100) / 100 };
      }
    } else {
      const overlap = Math.min(r.y + r.depth, ry2) - Math.max(r.y, ry1);
      if (overlap < 0.2) return r;
      if (Math.abs(r.x - targetCoord) < 0.22) {
        const nextW = Math.max(0.6, r.width - clampedDelta);
        return { ...r, x: Math.round((r.x + r.width - nextW) * 100) / 100, width: Math.round(nextW * 100) / 100 };
      }
      if (Math.abs(r.x + r.width - targetCoord) < 0.22) {
        return { ...r, width: Math.round(Math.max(0.6, r.width + clampedDelta) * 100) / 100 };
      }
    }
    return r;
  });

  const walls = origWalls.map((w) => {
    if ((w.level ?? 0) !== lvl || w.isFence) return w;
    let { x1, y1, x2, y2 } = w;
    let changed = false;
    if (isHorizEdge) {
      const inRangeX = (px: number) => px >= rx1 - 0.35 && px <= rx2 + 0.35;
      if (Math.abs(y1 - targetCoord) < 0.24 && inRangeX(x1)) {
        y1 = Math.round((y1 + clampedDelta) * 100) / 100;
        changed = true;
      }
      if (Math.abs(y2 - targetCoord) < 0.24 && inRangeX(x2)) {
        y2 = Math.round((y2 + clampedDelta) * 100) / 100;
        changed = true;
      }
    } else {
      const inRangeY = (py: number) => py >= ry1 - 0.35 && py <= ry2 + 0.35;
      if (Math.abs(x1 - targetCoord) < 0.24 && inRangeY(y1)) {
        x1 = Math.round((x1 + clampedDelta) * 100) / 100;
        changed = true;
      }
      if (Math.abs(x2 - targetCoord) < 0.24 && inRangeY(y2)) {
        x2 = Math.round((x2 + clampedDelta) * 100) / 100;
        changed = true;
      }
    }
    return changed ? { ...w, x1, y1, x2, y2 } : w;
  });

  return { walls, rooms };
}

/**
 * Merges 2+ rectangular or polygon rooms into ONE unified polygon RoomZone
 * using rectilinear boundary edge cancellation over the combined X/Y coordinate grid.
 */
export function mergeRoomsIntoPolygon(rooms: RoomZone[]): RoomZone | null {
  if (rooms.length < 2) return null;
  const base = rooms[0];
  const polys = rooms.map(getRoomPolygon);

  // Build unique sorted X and Y coordinates from all polygon vertices
  const round2 = (v: number) => Math.round(v * 100) / 100;
  const xs = Array.from(new Set(polys.flat().map((p) => round2(p.x)))).sort((a, b) => a - b);
  const ys = Array.from(new Set(polys.flat().map((p) => round2(p.y)))).sort((a, b) => a - b);
  if (xs.length < 2 || ys.length < 2) return null;

  // Rasterize occupied grid cells (exact coordinate cells!)
  const nx = xs.length - 1;
  const ny = ys.length - 1;
  const occ: boolean[][] = Array.from({ length: ny }, () => Array<boolean>(nx).fill(false));
  for (let iy = 0; iy < ny; iy++) {
    const cy = (ys[iy] + ys[iy + 1]) / 2;
    for (let ix = 0; ix < nx; ix++) {
      const cx = (xs[ix] + xs[ix + 1]) / 2;
      occ[iy][ix] = polys.some((poly) => isPointInPolygon(cx, cy, poly));
    }
  }

  // Collect directed outer boundary edges (CCW around occupied area)
  type DirEdge = { x1: number; y1: number; x2: number; y2: number };
  const edges: DirEdge[] = [];
  for (let iy = 0; iy < ny; iy++) {
    for (let ix = 0; ix < nx; ix++) {
      if (!occ[iy][ix]) continue;
      // Top edge
      if (iy === 0 || !occ[iy - 1][ix]) edges.push({ x1: xs[ix], y1: ys[iy], x2: xs[ix + 1], y2: ys[iy] });
      // Right edge
      if (ix === nx - 1 || !occ[iy][ix + 1]) edges.push({ x1: xs[ix + 1], y1: ys[iy], x2: xs[ix + 1], y2: ys[iy + 1] });
      // Bottom edge
      if (iy === ny - 1 || !occ[iy + 1][ix]) edges.push({ x1: xs[ix + 1], y1: ys[iy + 1], x2: xs[ix], y2: ys[iy + 1] });
      // Left edge
      if (ix === 0 || !occ[iy][ix - 1]) edges.push({ x1: xs[ix], y1: ys[iy + 1], x2: xs[ix], y2: ys[iy] });
    }
  }

  if (edges.length < 4) return null;

  // Trace largest closed loop
  const keyPt = (x: number, y: number) => `${round2(x)},${round2(y)}`;
  const startMap = new Map<string, DirEdge[]>();
  for (const e of edges) {
    const k = keyPt(e.x1, e.y1);
    const list = startMap.get(k) || [];
    list.push(e);
    startMap.set(k, list);
  }
  const used = new Set<DirEdge>();
  let bestLoop: Vec2[] = [];
  let bestArea = 0;

  for (const startEdge of edges) {
    if (used.has(startEdge)) continue;
    const loop: Vec2[] = [];
    let cur: DirEdge | undefined = startEdge;
    let safety = 0;
    while (cur && !used.has(cur) && safety++ < 2000) {
      used.add(cur);
      loop.push({ x: round2(cur.x1), y: round2(cur.y1) });
      const candidates: DirEdge[] = (startMap.get(keyPt(cur.x2, cur.y2)) || []).filter((e) => !used.has(e));
      cur = candidates[0];
      if (!cur) break;
    }
    const a = getPolygonArea(loop);
    if (loop.length >= 3 && a > bestArea) {
      bestArea = a;
      bestLoop = loop;
    }
  }

  if (bestLoop.length < 3) return null;

  // Remove collinear intermediate vertices
  const simplified: Vec2[] = [];
  for (let i = 0; i < bestLoop.length; i++) {
    const prev = bestLoop[(i - 1 + bestLoop.length) % bestLoop.length];
    const curr = bestLoop[i];
    const next = bestLoop[(i + 1) % bestLoop.length];
    const cross = (curr.x - prev.x) * (next.y - curr.y) - (curr.y - prev.y) * (next.x - curr.x);
    if (Math.abs(cross) > 1e-4) simplified.push(curr);
  }
  const finalPoly = simplified.length >= 3 ? simplified : bestLoop;
  const bbox = getPolygonBBox(finalPoly);
  return {
    ...base,
    id: uid('r'),
    name: `${base.name.replace(/\s*\([AB]\)$/, '')} (Gộp)`,
    x: bbox.x,
    y: bbox.y,
    width: bbox.width,
    depth: bbox.depth,
    polygon: finalPoly.length === 4 && Math.abs(getPolygonArea(finalPoly) - bbox.width * bbox.depth) < 0.02 ? undefined : finalPoly,
  };
}

/**
 * Splits a room cleanly into 2 polygon/rectangular rooms along line (p1 -> p2)
 * using Sutherland-Hodgman half-plane clipping on both sides.
 */
export function splitRoomByLine(room: RoomZone, p1: Vec2, p2: Vec2): [RoomZone, RoomZone] | null {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy);
  if (len < 0.2) return null;
  const nx = -dy / len;
  const ny = dx / len;
  const signedDist = (p: Vec2) => (p.x - p1.x) * nx + (p.y - p1.y) * ny;

  const clipHalf = (pts: Vec2[], keepPositive: boolean): Vec2[] => {
    const out: Vec2[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const da = keepPositive ? signedDist(a) : -signedDist(a);
      const db = keepPositive ? signedDist(b) : -signedDist(b);
      const aIn = da >= -1e-5;
      const bIn = db >= -1e-5;
      if (aIn && bIn) {
        out.push(b);
      } else if (aIn && !bIn) {
        const t = da / (da - db + 1e-12);
        out.push({ x: Math.round((a.x + (b.x - a.x) * t) * 100) / 100, y: Math.round((a.y + (b.y - a.y) * t) * 100) / 100 });
      } else if (!aIn && bIn) {
        const t = da / (da - db + 1e-12);
        out.push({ x: Math.round((a.x + (b.x - a.x) * t) * 100) / 100, y: Math.round((a.y + (b.y - a.y) * t) * 100) / 100 });
        out.push(b);
      }
    }
    return out;
  };

  const poly = getRoomPolygon(room);
  const polyA = clipHalf(poly, true);
  const polyB = clipHalf(poly, false);
  const areaA = getPolygonArea(polyA);
  const areaB = getPolygonArea(polyB);
  if (polyA.length < 3 || polyB.length < 3 || areaA < 0.4 || areaB < 0.4) return null;

  const makeRoom = (pts: Vec2[], suffix: string): RoomZone => {
    const bb = getPolygonBBox(pts);
    const isRect = pts.length === 4 && Math.abs(getPolygonArea(pts) - bb.width * bb.depth) < 0.03;
    return {
      ...room,
      id: uid('r'),
      name: `${room.name} (${suffix})`,
      x: bb.x,
      y: bb.y,
      width: bb.width,
      depth: bb.depth,
      polygon: isRect ? undefined : pts,
    };
  };

  return [makeRoom(polyA, 'A'), makeRoom(polyB, 'B')];
}

/**
 * Snaps a structural column flush to the nearest wall edge or corner
 * so columns integrate monolithically with wall faces ("ôm mí tường").
 */
export function snapColumnFlushToWall(
  col: FurnitureItem,
  walls: Wall[],
  align: WallAlignMode
): FurnitureItem {
  const lvl = col.level ?? 0;
  const lvWalls = walls.filter((w) => (w.level ?? 0) === lvl && !w.isFence);
  if (lvWalls.length === 0) return { ...col, wallAlign: align };

  const nearest = findNearestWall(col.x, col.y, lvWalls, 1.2);
  if (!nearest) return { ...col, wallAlign: align };

  const w = nearest.wall;
  const wl = wallLength(w);
  if (wl < 0.1) return { ...col, wallAlign: align };
  const ang = wallAngle(w);
  const nx = -Math.sin(ang);
  const ny = Math.cos(ang);
  const colRotDeg = Math.round(((ang * 180) / Math.PI) % 180);

  let cx = nearest.proj.x;
  let cy = nearest.proj.y;

  if (align === 'auto_corner') {
    // Snap to closest endpoint of the wall, keeping face flush inside wall thickness
    const d1 = dist(col.x, col.y, w.x1, w.y1);
    const d2 = dist(col.x, col.y, w.x2, w.y2);
    cx = d1 <= d2 ? w.x1 : w.x2;
    cy = d1 <= d2 ? w.y1 : w.y2;
  } else if (align === 'flush_inner' || align === 'flush_outer') {
    const sgn = align === 'flush_inner' ? 1 : -1;
    const shift = (col.depth - w.thickness) / 2;
    cx += nx * shift * sgn;
    cy += ny * shift * sgn;
  }

  return {
    ...col,
    x: Math.round(cx * 100) / 100,
    y: Math.round(cy * 100) / 100,
    rotation: colRotDeg,
    wallAlign: align,
    linkedWallIds: [w.id],
  };
}

/**
 * Generates structural RC columns cleanly at wall L/T/X junctions and long spans (> 4.2m),
 * sized to match wall thickness so walls and columns form one unified monolithic frame.
 */
export function generateAutoColumnsForLevel(plan: FloorPlan, levelIndex: number): FurnitureItem[] {
  const lvWalls = plan.walls.filter((w) => (w.level ?? 0) === levelIndex && !w.isFence && !w.isPartition);
  if (lvWalls.length === 0) return [];

  const existingCols = plan.furniture.filter(
    (f) => (f.level ?? 0) === levelIndex && (f.kind === 'column' || f.kind === 'column_round')
  );
  const out: FurnitureItem[] = [];
  const placed: Array<{ x: number; y: number }> = existingCols.map((c) => ({ x: c.x, y: c.y }));

  const tryPlace = (x: number, y: number, wThick: number, linkedIds: string[]) => {
    if (placed.some((p) => Math.hypot(p.x - x, p.y - y) < 0.55)) return;
    placed.push({ x, y });
    const size = Math.max(0.22, Math.min(0.32, Math.round((wThick + 0.04) * 100) / 100));
    const lvH = getPlanLevels(plan).find((l) => l.index === levelIndex)?.height ?? plan.settings.defaultWallHeight ?? 3.0;
    out.push({
      id: uid('f'),
      kind: 'column',
      name: 'Cột BTCT (tự động ôm tường)',
      x: Math.round(x * 100) / 100,
      y: Math.round(y * 100) / 100,
      elevation: 0,
      width: size,
      depth: size,
      height: lvH,
      rotation: 0,
      primaryColor: '#D6D3CD',
      secondaryColor: '#94A3B8',
      phase: 'structure',
      level: levelIndex,
      wallAlign: 'auto_corner',
      linkedWallIds: linkedIds,
    });
  };

  // 1. Every wall corner / junction endpoint
  for (const w of lvWalls) {
    const linked = lvWalls
      .filter((o) => dist(o.x1, o.y1, w.x1, w.y1) < 0.16 || dist(o.x2, o.y2, w.x1, w.y1) < 0.16)
      .map((o) => o.id);
    tryPlace(w.x1, w.y1, w.thickness, linked);

    const linked2 = lvWalls
      .filter((o) => dist(o.x1, o.y1, w.x2, w.y2) < 0.16 || dist(o.x2, o.y2, w.x2, w.y2) < 0.16)
      .map((o) => o.id);
    tryPlace(w.x2, w.y2, w.thickness, linked2);
  }

  // 2. Wall-Wall intersections (T / X junctions)
  for (let i = 0; i < lvWalls.length; i++) {
    for (let j = i + 1; j < lvWalls.length; j++) {
      const a = lvWalls[i];
      const b = lvWalls[j];
      const ip = segmentIntersection(a.x1, a.y1, a.x2, a.y2, b.x1, b.y1, b.x2, b.y2);
      if (ip) tryPlace(ip.x, ip.y, Math.max(a.thickness, b.thickness), [a.id, b.id]);
    }
  }

  // 3. Intermediate columns on spans longer than 4.4m
  for (const w of lvWalls) {
    const len = wallLength(w);
    if (len > 4.4) {
      const spans = Math.ceil(len / 4.2);
      for (let k = 1; k < spans; k++) {
        const t = k / spans;
        tryPlace(w.x1 + (w.x2 - w.x1) * t, w.y1 + (w.y2 - w.y1) * t, w.thickness, [w.id]);
      }
    }
  }

  return out;
}

