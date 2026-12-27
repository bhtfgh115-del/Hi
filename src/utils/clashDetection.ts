import { ClashIssue, FloorPlan, FurnitureItem, Wall } from '../types/plan';
import { wallLength } from './geometry';

const IGNORE_CLASH_KINDS = new Set([
  'rug',
  'floor_void',
  'roof_slab',
  'beam',
  'pendant_light',
  'track_light',
  'ceiling_fan',
  'wall_art',
  'wall_mirror',
  'curtain',
  'air_conditioner',
  'electrical_panel',
  'cctv_cam',
  'vase_decor',
  'tea_set',
  'microwave',
  'kitchen_upper',
]);

function sameLevel(a?: number, b?: number): boolean {
  return (a ?? 0) === (b ?? 0);
}

function wallsOverlapCollinear(a: Wall, b: Wall): boolean {
  if (!sameLevel(a.level, b.level)) return false;
  const la = wallLength(a);
  const lb = wallLength(b);
  if (la < 0.2 || lb < 0.2) return false;
  const ux = (a.x2 - a.x1) / la;
  const uy = (a.y2 - a.y1) / la;
  const vx = (b.x2 - b.x1) / lb;
  const vy = (b.y2 - b.y1) / lb;
  // Nearly parallel
  const cross = Math.abs(ux * vy - uy * vx);
  if (cross > 0.08) return false;
  // Perpendicular distance between lines
  const perp = Math.abs((b.x1 - a.x1) * -uy + (b.y1 - a.y1) * ux);
  const tol = (a.thickness + b.thickness) * 0.38;
  if (perp > tol) return false;
  // Projected interval overlap along wall A axis
  const b1 = (b.x1 - a.x1) * ux + (b.y1 - a.y1) * uy;
  const b2 = (b.x2 - a.x1) * ux + (b.y2 - a.y1) * uy;
  const minB = Math.min(b1, b2);
  const maxB = Math.max(b1, b2);
  const overlap = Math.min(la, maxB) - Math.max(0, minB);
  return overlap > 0.28;
}

function aabbOverlap(a: FurnitureItem, b: FurnitureItem): boolean {
  if (!sameLevel(a.level, b.level)) return false;
  // Vertical separation check
  const aBot = a.elevation || 0;
  const aTop = aBot + a.height;
  const bBot = b.elevation || 0;
  const bTop = bBot + b.height;
  if (aTop <= bBot + 0.05 || bTop <= aBot + 0.05) return false;

  // Use slightly shrunk extents so touching edges don't false-alarm
  const shrink = 0.06;
  const axRad = (a.rotation * Math.PI) / 180;
  const bxRad = (b.rotation * Math.PI) / 180;
  const ahw = Math.max(0.05, (Math.abs(a.width * Math.cos(axRad)) + Math.abs(a.depth * Math.sin(axRad))) * 0.5 - shrink);
  const ahd = Math.max(0.05, (Math.abs(a.width * Math.sin(axRad)) + Math.abs(a.depth * Math.cos(axRad))) * 0.5 - shrink);
  const bhw = Math.max(0.05, (Math.abs(b.width * Math.cos(bxRad)) + Math.abs(b.depth * Math.sin(bxRad))) * 0.5 - shrink);
  const bhd = Math.max(0.05, (Math.abs(b.width * Math.sin(bxRad)) + Math.abs(b.depth * Math.cos(bxRad))) * 0.5 - shrink);

  return Math.abs(a.x - b.x) < ahw + bhw && Math.abs(a.y - b.y) < ahd + bhd;
}

/**
 * Pure geometric clash & material overlap detector for CAD quality checks.
 * Flags overlapping walls, overlapping doors/windows, overlapping floor slabs (Z-fighting),
 * and colliding solid furniture/equipment items.
 */
export function detectPlanClashes(plan: FloorPlan): ClashIssue[] {
  const issues: ClashIssue[] = [];

  // 1. Overlapping walls (material z-fighting / duplicate masonry)
  for (let i = 0; i < plan.walls.length; i++) {
    for (let j = i + 1; j < plan.walls.length; j++) {
      const a = plan.walls[i];
      const b = plan.walls[j];
      if (wallsOverlapCollinear(a, b)) {
        issues.push({
          id: `clash_w_${a.id}_${b.id}`,
          severity: 'error',
          kind: 'wall_overlap',
          title: '2 bức tường bị chồng lấn',
          description: `Tường ở Tầng ${(a.level ?? 0) + 1} bị vẽ trùng trục nhau gây chồng vật liệu 3D.`,
          level: a.level ?? 0,
          target: { type: 'wall', id: b.id },
          relatedIds: [a.id, b.id],
        });
      }
    }
  }

  // 2. Overlapping openings on same wall
  for (let i = 0; i < plan.openings.length; i++) {
    for (let j = i + 1; j < plan.openings.length; j++) {
      const o1 = plan.openings[i];
      const o2 = plan.openings[j];
      if (o1.wallId !== o2.wallId) continue;
      const wall = plan.walls.find((w) => w.id === o1.wallId);
      if (!wall) continue;
      const len = wallLength(wall);
      const distM = Math.abs(o1.t - o2.t) * len;
      if (distM < (o1.width + o2.width) * 0.5 - 0.03) {
        issues.push({
          id: `clash_op_${o1.id}_${o2.id}`,
          severity: 'error',
          kind: 'opening_overlap',
          title: '2 cửa đặt chồng lên nhau',
          description: `Cửa trên tường Tầng ${(wall.level ?? 0) + 1} bị giao nhau về chiều rộng.`,
          level: wall.level ?? 0,
          target: { type: 'opening', id: o2.id },
          relatedIds: [o1.id, o2.id],
        });
      }
    }
  }

  // 3. Overlapping room floors on same level (material Z-fighting warning!)
  for (let i = 0; i < plan.rooms.length; i++) {
    for (let j = i + 1; j < plan.rooms.length; j++) {
      const r1 = plan.rooms[i];
      const r2 = plan.rooms[j];
      if (!sameLevel(r1.level, r2.level)) continue;
      const ox = Math.min(r1.x + r1.width, r2.x + r2.width) - Math.max(r1.x, r2.x);
      const oy = Math.min(r1.y + r1.depth, r2.y + r2.depth) - Math.max(r1.y, r2.y);
      if (ox > 0.12 && oy > 0.12) {
        issues.push({
          id: `clash_r_${r1.id}_${r2.id}`,
          severity: 'warning',
          kind: 'room_overlap',
          title: `Chồng vật liệu sàn: ${r1.name} & ${r2.name}`,
          description: `Chồng lấn ${ox.toFixed(2)}m × ${oy.toFixed(2)}m ở Tầng ${(r1.level ?? 0) + 1} (dễ nhấp nháy gạch/gỗ).`,
          level: r1.level ?? 0,
          target: { type: 'room', id: r2.id },
          relatedIds: [r1.id, r2.id],
        });
      }
    }
  }

  // 4. Colliding solid furniture / structure items
  const solids = plan.furniture.filter((f) => !IGNORE_CLASH_KINDS.has(f.kind));
  for (let i = 0; i < solids.length; i++) {
    for (let j = i + 1; j < solids.length; j++) {
      const a = solids[i];
      const b = solids[j];
      // Allow chairs near dining/patio tables
      if (
        (a.kind === 'dining_table' && b.kind === 'dining_chair') ||
        (b.kind === 'dining_table' && a.kind === 'dining_chair')
      ) {
        continue;
      }
      if (aabbOverlap(a, b)) {
        issues.push({
          id: `clash_f_${a.id}_${b.id}`,
          severity: 'warning',
          kind: 'furniture_overlap',
          title: `Chồng chéo: ${a.name} ↔ ${b.name}`,
          description: `Hai vật thể giao nhau tại Tầng ${(a.level ?? 0) + 1}.`,
          level: a.level ?? 0,
          target: { type: 'furniture', id: b.id },
          relatedIds: [a.id, b.id],
        });
      }
    }
  }

  return issues.slice(0, 40);
}
