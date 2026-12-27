import type { FloorPlan, FurnitureItem, RoomZone, SnapKind, Vec2, Wall } from '../types/plan';
import { dist, projectPointToSegment, segmentIntersection, snapValue, wallLength } from '../utils/geometry';

export type SnapType = Extract<
  SnapKind,
  'none' | 'endpoint' | 'midpoint' | 'intersection' | 'perpendicular' | 'face' | 'grid'
>;

export interface SnapGuide {
  kind: 'alignment' | 'polar' | 'perpendicular';
  from: Vec2;
  to: Vec2;
  angleDeg?: number;
  label?: string;
}

export interface SnapEngineResult {
  point: Vec2;
  type: SnapType;
  targetId: string | null;
  normal: Vec2;
  label: string;
  distance: number;
  guides: SnapGuide[];
  polarAngleDeg: number | null;
}

export interface SnapEngineOptions {
  /** Master magnet toggle (defaults to true) */
  enabled?: boolean;
  /** Hold Alt to temporarily bypass all snapping */
  altKey?: boolean;
  /** World-space snap search radius in meters */
  radius?: number;
  /** Optional anchor point when drawing segments (enables polar & perpendicular tracking) */
  anchor?: Vec2 | null;
  /** Restrict candidates to active floor (and floor below for structural alignment) */
  activeLevel?: number;
  /** Exclude entity IDs currently being dragged so they don't snap to themselves */
  excludeIds?: string[];
  /** Enable polar tracking angles (0, 45, 90, 135, 180 deg) */
  polarTracking?: boolean;
  /** Angular tolerance for polar lock in degrees */
  polarToleranceDeg?: number;
  /** Override individual snap flags (falls back to plan.settings) */
  snapToWalls?: boolean;
  snapToGrid?: boolean;
  /** Snap step override (falls back to plan.settings.gridSize) */
  gridSize?: number;
  /** Polar angles in degrees (normalized full circle internally) */
  polarAnglesDeg?: number[];
}

export const DEFAULT_POLAR_ANGLES_DEG = [0, 45, 90, 135, 180];

const DEFAULT_NORMAL: Vec2 = { x: 0, y: 1 };

function roundMm(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function normalizeUnit(dx: number, dy: number): Vec2 {
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return { ...DEFAULT_NORMAL };
  return { x: dx / len, y: dy / len };
}

function buildFullPolarAngles(angles: number[]): number[] {
  const set = new Set<number>();
  for (const a of angles) {
    const norm = ((a % 360) + 360) % 360;
    set.add(norm);
    set.add((norm + 180) % 360);
  }
  return Array.from(set).sort((a, b) => a - b);
}

function isStructuralItem(f: FurnitureItem): boolean {
  return f.kind === 'column' || f.kind === 'column_round' || f.kind === 'beam';
}

function roomCorners(r: RoomZone): Vec2[] {
  if (r.polygon && r.polygon.length >= 3) return r.polygon;
  return [
    { x: r.x, y: r.y },
    { x: r.x + r.width, y: r.y },
    { x: r.x + r.width, y: r.y + r.depth },
    { x: r.x, y: r.y + r.depth },
  ];
}

function computePolarMatch(
  raw: Vec2,
  anchor: Vec2,
  polarAnglesDeg: number[],
  toleranceDeg: number,
  snapLenStep: number | null
): { point: Vec2; angleDeg: number; guide: SnapGuide } | null {
  const dx = raw.x - anchor.x;
  const dy = raw.y - anchor.y;
  const len = Math.hypot(dx, dy);
  if (len < 0.08) return null;

  const rawDeg = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
  const candidates = buildFullPolarAngles(polarAnglesDeg);
  let bestAngle: number | null = null;
  let bestDiff = toleranceDeg;

  for (const cand of candidates) {
    const diff = Math.min(Math.abs(rawDeg - cand), 360 - Math.abs(rawDeg - cand));
    if (diff < bestDiff) {
      bestDiff = diff;
      bestAngle = cand;
    }
  }

  if (bestAngle === null) return null;

  const rad = (bestAngle * Math.PI) / 180;
  const finalLen = snapLenStep && snapLenStep > 0 ? snapValue(len, snapLenStep) : len;
  const snapped: Vec2 = {
    x: roundMm(anchor.x + Math.cos(rad) * finalLen),
    y: roundMm(anchor.y + Math.sin(rad) * finalLen),
  };
  const guideLen = Math.max(finalLen + 1.5, 4);
  const displayAngle = bestAngle > 180 ? bestAngle - 180 : bestAngle;
  return {
    point: snapped,
    angleDeg: displayAngle,
    guide: {
      kind: 'polar',
      from: { x: anchor.x, y: anchor.y },
      to: {
        x: roundMm(anchor.x + Math.cos(rad) * guideLen),
        y: roundMm(anchor.y + Math.sin(rad) * guideLen),
      },
      angleDeg: displayAngle,
      label: `${Math.round(displayAngle)}°`,
    },
  };
}

/**
 * Pure CAD Snap Engine shared by 2D Canvas and 3D Viewport.
 * Priority order:
 *  1. Intersection (wall-wall exact crossings)
 *  2. Endpoint (wall ends & room corners)
 *  3. Midpoint (wall midpoints & column/item centers)
 *  4. Perpendicular (foot of perpendicular dropped from drawing anchor onto a wall)
 *  5. Face (wall outer/inner faces ±thickness/2 & structural column edges)
 *  6. Polar tracking guides (0° / 45° / 90° / 135° / 180°) & X/Y alignment guides
 *  7. Grid fallback
 *
 * Holding `Alt` or setting `enabled: false` bypasses snapping cleanly.
 */
export function resolveSnap(
  raw: Vec2,
  plan: FloorPlan,
  options: SnapEngineOptions = {}
): SnapEngineResult {
  const {
    enabled = true,
    altKey = false,
    radius = 0.3,
    anchor = null,
    activeLevel,
    excludeIds = [],
    polarTracking = true,
    polarToleranceDeg = 5.5,
    snapToWalls = plan.settings.snapToWalls,
    snapToGrid = plan.settings.snapToGrid,
    gridSize = plan.settings.gridSize || 0.25,
    polarAnglesDeg = DEFAULT_POLAR_ANGLES_DEG,
  } = options;

  if (!enabled || altKey) {
    return {
      point: { x: roundMm(raw.x), y: roundMm(raw.y) },
      type: 'none',
      targetId: null,
      normal: { ...DEFAULT_NORMAL },
      label: '',
      distance: 0,
      guides: [],
      polarAngleDeg: null,
    };
  }

  const excluded = new Set(excludeIds);

  const walls: Wall[] = plan.walls.filter((w) => {
    if (excluded.has(w.id)) return false;
    if (activeLevel === undefined) return true;
    const wl = w.level ?? 0;
    return wl === activeLevel || wl === activeLevel - 1;
  });

  const furniture: FurnitureItem[] = plan.furniture.filter((f) => {
    if (excluded.has(f.id)) return false;
    if (activeLevel === undefined) return true;
    const fl = f.level ?? 0;
    return fl === activeLevel || (isStructuralItem(f) && fl === activeLevel - 1);
  });

  const rooms: RoomZone[] = plan.rooms.filter((r) => {
    if (excluded.has(r.id)) return false;
    if (activeLevel === undefined) return true;
    const rl = r.level ?? 0;
    return rl === activeLevel || rl === activeLevel - 1;
  });

  const best: {
    score: number;
    point: Vec2;
    type: SnapType;
    targetId: string | null;
    normal: Vec2;
    label: string;
    dist: number;
  } = {
    score: radius,
    point: { x: raw.x, y: raw.y },
    type: 'none',
    targetId: null,
    normal: { ...DEFAULT_NORMAL },
    label: '',
    dist: Infinity,
  };
  const guides: SnapGuide[] = [];

  const tryCandidate = (
    pt: Vec2,
    type: SnapType,
    targetId: string | null,
    normal: Vec2,
    label: string,
    weight = 1
  ) => {
    const d = dist(raw.x, raw.y, pt.x, pt.y);
    if (d > radius) return;
    const weighted = d * weight;
    if (weighted < best.score) {
      best.score = weighted;
      best.dist = d;
      best.point = pt;
      best.type = type;
      best.targetId = targetId;
      best.normal = normalizeUnit(normal.x, normal.y);
      best.label = label;
    }
  };

  if (snapToWalls) {
    // 1. Exact Wall-Wall intersections (highest priority)
    const activeWalls =
      activeLevel !== undefined ? walls.filter((w) => (w.level ?? 0) === activeLevel) : walls;
    const interPool = activeWalls.length >= 2 ? activeWalls : walls;

    for (let i = 0; i < interPool.length; i++) {
      for (let j = i + 1; j < interPool.length; j++) {
        const a = interPool[i];
        const b = interPool[j];
        const ip = segmentIntersection(a.x1, a.y1, a.x2, a.y2, b.x1, b.y1, b.x2, b.y2);
        if (!ip) continue;
        const la = wallLength(a);
        const normal = la > 0.05 ? { x: -(a.y2 - a.y1) / la, y: (a.x2 - a.x1) / la } : DEFAULT_NORMAL;
        tryCandidate(ip, 'intersection', a.id, normal, 'Giao điểm', 0.82);
      }
    }

    // 2. Wall endpoints, midpoints, and face offsets (±thickness/2)
    for (const w of walls) {
      const len = wallLength(w);
      if (len < 0.05) continue;
      const ux = (w.x2 - w.x1) / len;
      const uy = (w.y2 - w.y1) / len;
      const nx = -uy;
      const ny = ux;
      const ht = w.thickness / 2;

      const ends: Vec2[] = [
        { x: w.x1, y: w.y1 },
        { x: w.x2, y: w.y2 },
      ];
      for (const end of ends) {
        tryCandidate(end, 'endpoint', w.id, { x: nx, y: ny }, 'Đầu tường', 0.9);
        for (const sgn of [-1, 1]) {
          tryCandidate(
            { x: end.x + nx * ht * sgn, y: end.y + ny * ht * sgn },
            'face',
            w.id,
            { x: nx * sgn, y: ny * sgn },
            'Mí tường',
            1.04
          );
        }
      }

      // Midpoint
      tryCandidate(
        { x: (w.x1 + w.x2) / 2, y: (w.y1 + w.y2) / 2 },
        'midpoint',
        w.id,
        { x: nx, y: ny },
        'Trung điểm',
        0.96
      );

      // Perpendicular drop from anchor onto wall centerline
      if (anchor) {
        const perp = projectPointToSegment(anchor.x, anchor.y, w.x1, w.y1, w.x2, w.y2);
        if (perp.t > 0.02 && perp.t < 0.98 && perp.distance > 0.1) {
          const perpPt = { x: perp.x, y: perp.y };
          const dAnchorToPerp = dist(anchor.x, anchor.y, perpPt.x, perpPt.y);
          if (dAnchorToPerp > 0.1) {
            const dRaw = dist(raw.x, raw.y, perpPt.x, perpPt.y);
            if (dRaw < radius) {
              const normalDir = normalizeUnit(anchor.x - perpPt.x, anchor.y - perpPt.y);
              tryCandidate(perpPt, 'perpendicular', w.id, normalDir, 'Vuông góc', 0.95);
            }
          }
        }
      }

      // Face projection along the wall body (±thickness/2)
      const proj = projectPointToSegment(raw.x, raw.y, w.x1, w.y1, w.x2, w.y2);
      if (proj.distance <= radius + ht) {
        for (const sgn of [-1, 1]) {
          const facePt = { x: proj.x + nx * ht * sgn, y: proj.y + ny * ht * sgn };
          tryCandidate(facePt, 'face', w.id, { x: nx * sgn, y: ny * sgn }, 'Mặt tường', 1.08);
        }
      }
    }

    // 3. Room polygon corners
    for (const r of rooms) {
      for (const c of roomCorners(r)) {
        tryCandidate(c, 'endpoint', r.id, DEFAULT_NORMAL, 'Góc phòng', 0.94);
      }
    }

    // 4. Columns, beams & furniture centers/corners
    for (const f of furniture) {
      const struct = isStructuralItem(f);
      const rad = (f.rotation * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      tryCandidate(
        { x: f.x, y: f.y },
        'midpoint',
        f.id,
        { x: -sin, y: cos },
        struct ? 'Tim cột / dầm' : 'Tâm đối tượng',
        struct ? 0.95 : 1.18
      );
      const hw = f.width / 2;
      const hd = f.depth / 2;
      for (const [lx, ly] of [
        [-hw, -hd],
        [hw, -hd],
        [hw, hd],
        [-hw, hd],
      ]) {
        const cx = f.x + lx * cos - ly * sin;
        const cy = f.y + lx * sin + ly * cos;
        tryCandidate(
          { x: cx, y: cy },
          struct ? 'face' : 'endpoint',
          f.id,
          { x: lx >= 0 ? cos : -cos, y: lx >= 0 ? sin : -sin },
          struct ? 'Mí cột / dầm' : 'Góc đối tượng',
          struct ? 0.98 : 1.12
        );
      }
    }
  }

  // Record perpendicular guide when active
  if (best.type === 'perpendicular' && anchor) {
    guides.push({
      kind: 'perpendicular',
      from: { x: anchor.x, y: anchor.y },
      to: { x: roundMm(best.point.x), y: roundMm(best.point.y) },
      label: '90°',
    });
  }

  // 5. Temporary X/Y alignment guides against wall endpoints & columns
  let alignX: number | undefined;
  let alignY: number | undefined;
  if (snapToWalls && (best.type === 'none' || best.type === 'grid')) {
    const alignTol = radius * 0.55;
    for (const w of walls) {
      for (const pt of [
        { x: w.x1, y: w.y1 },
        { x: w.x2, y: w.y2 },
      ]) {
        if (alignX === undefined && Math.abs(raw.x - pt.x) < alignTol) {
          alignX = pt.x;
          guides.push({
            kind: 'alignment',
            from: { x: pt.x, y: pt.y },
            to: { x: pt.x, y: raw.y },
          });
        }
        if (alignY === undefined && Math.abs(raw.y - pt.y) < alignTol) {
          alignY = pt.y;
          guides.push({
            kind: 'alignment',
            from: { x: pt.x, y: pt.y },
            to: { x: raw.x, y: pt.y },
          });
        }
      }
    }
    for (const f of furniture) {
      if (!isStructuralItem(f)) continue;
      if (alignX === undefined && Math.abs(raw.x - f.x) < alignTol) {
        alignX = f.x;
        guides.push({
          kind: 'alignment',
          from: { x: f.x, y: f.y },
          to: { x: f.x, y: raw.y },
        });
      }
      if (alignY === undefined && Math.abs(raw.y - f.y) < alignTol) {
        alignY = f.y;
        guides.push({
          kind: 'alignment',
          from: { x: f.x, y: f.y },
          to: { x: raw.x, y: f.y },
        });
      }
    }
    if (best.type === 'none' && (alignX !== undefined || alignY !== undefined)) {
      best.point = { x: alignX ?? raw.x, y: alignY ?? raw.y };
    }
  }

  // 6. Polar tracking (0°, 45°, 90°, 135°, 180°) when drawing from an anchor
  let polarAngleDeg: number | null = null;
  if (polarTracking && anchor) {
    const step = snapToGrid ? Math.min(gridSize, 0.05) : null;
    const polar = computePolarMatch(best.point, anchor, polarAnglesDeg, polarToleranceDeg, step);
    if (polar) {
      polarAngleDeg = polar.angleDeg;
      guides.push(polar.guide);
      if (best.type === 'none' || best.type === 'grid') {
        best.point = polar.point;
        if (!best.label) best.label = `${Math.round(polar.angleDeg)}°`;
      }
    }
  }

  // 7. Grid fallback
  if (best.type === 'none' && snapToGrid && gridSize > 0) {
    const gx = alignX ?? snapValue(best.point.x, gridSize);
    const gy = alignY ?? snapValue(best.point.y, gridSize);
    best.point = { x: gx, y: gy };
    best.type = 'grid';
    best.targetId = null;
    best.normal = { ...DEFAULT_NORMAL };
    best.dist = dist(raw.x, raw.y, gx, gy);
    if (!best.label) best.label = 'Lưới';
  }

  const finalPoint: Vec2 = { x: roundMm(best.point.x), y: roundMm(best.point.y) };
  if (best.dist === Infinity) {
    best.dist = dist(raw.x, raw.y, finalPoint.x, finalPoint.y);
  }

  return {
    point: finalPoint,
    type: best.type,
    targetId: best.targetId,
    normal: best.normal,
    label: best.label,
    distance: roundMm(best.dist),
    guides,
    polarAngleDeg,
  };
}

/**
 * Lightweight session controller for toggling the snap magnet button
 * and querying global default snap preferences from UI toolbars.
 */
export class SnapController {
  private _enabled = true;
  private _polarTracking = true;
  private _polarAnglesDeg: number[] = [...DEFAULT_POLAR_ANGLES_DEG];

  get enabled(): boolean {
    return this._enabled;
  }

  set enabled(val: boolean) {
    this._enabled = val;
  }

  toggle(): boolean {
    this._enabled = !this._enabled;
    return this._enabled;
  }

  get polarTracking(): boolean {
    return this._polarTracking;
  }

  set polarTracking(val: boolean) {
    this._polarTracking = val;
  }

  get polarAnglesDeg(): number[] {
    return [...this._polarAnglesDeg];
  }

  set polarAnglesDeg(angles: number[]) {
    if (angles.length > 0) this._polarAnglesDeg = [...angles];
  }

  snap(raw: Vec2, plan: FloorPlan, options: SnapEngineOptions = {}): SnapEngineResult {
    return resolveSnap(raw, plan, {
      ...options,
      enabled: options.enabled ?? this._enabled,
      polarTracking: options.polarTracking ?? this._polarTracking,
      polarAnglesDeg: options.polarAnglesDeg ?? this._polarAnglesDeg,
    });
  }
}

export const defaultSnapController = new SnapController();
