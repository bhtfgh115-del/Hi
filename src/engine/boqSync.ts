import type { FloorPlan } from '../types/plan';
import { getPlanLevels } from '../types/plan';
import { computePlanStats } from '../utils/geometry';
import { detectPlanClashes } from '../utils/clashDetection';
import { computeEngineeringTakeoff, MEP_SYSTEM_DEFS } from '../three/architecturalSystems';
import { computeStairSpec, isColumnKind, isStairKind } from './bimEngine';

export interface SyncedBoqLine {
  category: string;
  item: string;
  quantity: string;
  unit: string;
  note?: string;
}

export interface SyncedBoqReport {
  totalFloorAreaM2: number;
  roomCount: number;
  totalWallLengthM: number;
  netWallAreaM2: number;
  doorCount: number;
  windowCount: number;
  columnCount: number;
  stairCount: number;
  stairSummary: string;
  foundationCount: number;
  excavationM3: number;
  concreteM3: number;
  roofAreaM2: number;
  drivingDimCount: number;
  measuringDimCount: number;
  clashCount: number;
  mepTotals: Array<{ system: string; label: string; lengthM: number; count: number }>;
  lines: SyncedBoqLine[];
}

/**
 * Unified, pure BOQ & document sync report consumed by both InspectorPanel
 * (Dự toán / CSV export) and svgBlueprint.ts (title block & Dim sync).
 */
export function computeSyncedBoq(plan: FloorPlan): SyncedBoqReport {
  const stats = computePlanStats(plan);
  const takeoff = computeEngineeringTakeoff(plan);
  const clashes = detectPlanClashes(plan);
  const levels = getPlanLevels(plan);
  const levelHeightMap = new Map(levels.map((l) => [l.index, l.height]));
  const defaultH = plan.settings.defaultWallHeight ?? 3.0;

  const columns = plan.furniture.filter((f) => isColumnKind(f.kind));
  const stairs = plan.furniture.filter((f) => isStairKind(f.kind));
  const drivingDimCount = plan.dimensions.filter((d) => Boolean(d.isDriving)).length;
  const measuringDimCount = plan.dimensions.length - drivingDimCount;

  const stairSummary =
    stairs.length > 0
      ? stairs
          .map((s) => {
            const lh = levelHeightMap.get(s.level ?? 0) ?? defaultH;
            const spec = computeStairSpec(lh, s.kind);
            return `${s.name}: ${spec.risers} bậc (${Math.round(spec.riserHeightM * 1000)}×${Math.round(spec.treadDepthM * 1000)}mm)`;
          })
          .join('; ')
      : 'Chưa có';

  const mepTotals = Object.entries(takeoff.mepBySystem).map(([sys, val]) => ({
    system: sys,
    label: MEP_SYSTEM_DEFS[sys as keyof typeof MEP_SYSTEM_DEFS]?.name || sys,
    lengthM: Math.round(val.meters * 100) / 100,
    count: val.elbows,
  }));

  const lines: SyncedBoqLine[] = [
    { category: 'Kiến trúc', item: 'Tổng diện tích sàn', quantity: stats.totalFloorArea.toFixed(2), unit: 'm²', note: `${stats.roomCount} khu vực` },
    { category: 'Kiến trúc', item: 'Chiều dài tường', quantity: stats.totalWallLength.toFixed(2), unit: 'm' },
    { category: 'Kiến trúc', item: 'Diện tích tường xây (ròng)', quantity: stats.netWallArea.toFixed(2), unit: 'm²' },
    { category: 'Kiến trúc', item: 'Cửa đi', quantity: String(stats.doorCount), unit: 'bộ' },
    { category: 'Kiến trúc', item: 'Cửa sổ', quantity: String(stats.windowCount), unit: 'bộ' },
    { category: 'Kết cấu', item: 'Cột BTCT / trụ', quantity: String(columns.length), unit: 'cột' },
    { category: 'Kết cấu', item: 'Cầu thang', quantity: String(stairs.length), unit: 'cụm', note: stairSummary },
    { category: 'Kết cấu', item: 'Cấu kiện móng', quantity: String(plan.foundations?.length || 0), unit: 'cấu kiện' },
    { category: 'Kết cấu', item: 'Đào đất móng', quantity: takeoff.excavationM3.toFixed(2), unit: 'm³' },
    { category: 'Kết cấu', item: 'Bê tông móng', quantity: takeoff.concreteM3.toFixed(2), unit: 'm³' },
    { category: 'Mái', item: 'Diện tích mái', quantity: takeoff.roofAreaM2.toFixed(2), unit: 'm²' },
    { category: 'Hồ sơ Dim', item: 'Dim điều khiển (Driving)', quantity: String(drivingDimCount), unit: 'đường', note: `Dim đo: ${measuringDimCount}` },
    { category: 'Kiểm soát lỗi', item: 'Cảnh báo va chạm', quantity: String(clashes.length), unit: 'lỗi' },
  ];

  for (const m of mepTotals) {
    lines.push({
      category: 'MEP',
      item: m.label,
      quantity: m.lengthM.toFixed(2),
      unit: 'm',
      note: `${m.count} tuyến`,
    });
  }

  return {
    totalFloorAreaM2: stats.totalFloorArea,
    roomCount: stats.roomCount,
    totalWallLengthM: stats.totalWallLength,
    netWallAreaM2: stats.netWallArea,
    doorCount: stats.doorCount,
    windowCount: stats.windowCount,
    columnCount: columns.length,
    stairCount: stairs.length,
    stairSummary,
    foundationCount: plan.foundations?.length || 0,
    excavationM3: takeoff.excavationM3,
    concreteM3: takeoff.concreteM3,
    roofAreaM2: takeoff.roofAreaM2,
    drivingDimCount,
    measuringDimCount,
    clashCount: clashes.length,
    mepTotals,
    lines,
  };
}

function csvEscape(val: string): string {
  if (/[",\n]/.test(val)) return `"${val.replace(/"/g, '""')}"`;
  return val;
}

/** Generates a UTF-8 BOM CSV spreadsheet of the synced BOQ report. */
export function exportBoqCsv(planName: string, boq: SyncedBoqReport): string {
  const header = ['Hạng mục', 'Nội dung', 'Khối lượng', 'Đơn vị', 'Ghi chú'];
  const rows = boq.lines.map((l) => [l.category, l.item, l.quantity, l.unit, l.note || '']);
  const meta = [`Bản vẽ: ${planName}`, '', '', '', ''];
  return '\uFEFF' + [meta, header, ...rows].map((r) => r.map(csvEscape).join(',')).join('\n');
}
