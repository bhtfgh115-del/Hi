import DOMPurify from 'dompurify';
import { FloorPlan } from '../types/plan';
import { computePlanBounds, computePlanStats, dist, formatArea, formatLength, getOpeningWorldCenter, wallAngle, wallLength } from './geometry';
import { computeSyncedBoq } from '../engine/boqSync';

export interface SvgTheme {
  id: string;
  name: string;
  bg: string;
  grid: string;
  wallStroke: string;
  wallFill: string;
  dimColor: string;
  textColor: string;
  accent: string;
  floorAlpha: number;
}

export const SVG_THEMES: SvgTheme[] = [
  {
    id: 'arch_clean',
    name: 'Kiến trúc trắng đen',
    bg: '#FFFFFF',
    grid: '#E2E6EC',
    wallStroke: '#171E29',
    wallFill: '#F3F4F6',
    dimColor: '#0F766E',
    textColor: '#171E29',
    accent: '#1E5EFF',
    floorAlpha: 0.45,
  },
  {
    id: 'blueprint',
    name: 'Bản vẽ Blueprint',
    bg: '#0E2A47',
    grid: '#1D446B',
    wallStroke: '#E6F2FF',
    wallFill: '#1B4974',
    dimColor: '#7DD3FC',
    textColor: '#F0F9FF',
    accent: '#38BDF8',
    floorAlpha: 0.16,
  },
  {
    id: 'editorial_warm',
    name: 'Giấy kem biên tập',
    bg: '#F8F5EE',
    grid: '#E3DCD0',
    wallStroke: '#2E261F',
    wallFill: '#E5DCCD',
    dimColor: '#9A4E2E',
    textColor: '#2E261F',
    accent: '#B55D37',
    floorAlpha: 0.55,
  },
];

export interface SvgLayerConfig {
  id: string;
  name: string;
  visible: boolean;
}

export const DEFAULT_SVG_LAYERS: SvgLayerConfig[] = [
  { id: 'layer-grid', name: 'Lưới tọa độ 1m', visible: true },
  { id: 'layer-floors', name: 'Mảng sàn phòng', visible: true },
  { id: 'layer-furniture', name: 'Nội thất mặt bằng', visible: true },
  { id: 'layer-walls', name: 'Tường & vách ngăn', visible: true },
  { id: 'layer-openings', name: 'Cửa đi & cửa sổ', visible: true },
  { id: 'layer-dimensions', name: 'Đường kích thước Dim', visible: true },
  { id: 'layer-labels', name: 'Nhãn phòng & diện tích', visible: true },
  { id: 'layer-title', name: 'Khung tên bản vẽ', visible: true },
];

function escXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function generateLayeredBlueprintSvg(
  plan: FloorPlan,
  theme: SvgTheme,
  layers: SvgLayerConfig[],
  customTexts: {
    title: string;
    subtitle: string;
    scaleLabel: string;
    roomNames: Record<string, string>;
  }
): string {
  const b = computePlanBounds(plan);
  const stats = computePlanStats(plan);
  const pad = 2.0;
  const viewW = Math.max(8, b.width + pad * 2);
  const viewH = Math.max(6, b.height + pad * 2 + 1.4);
  const ox = b.minX - pad;
  const oy = b.minY - pad;
  const ppm = 80;
  const svgW = Math.round(viewW * ppm);
  const svgH = Math.round(viewH * ppm);
  const px = (wx: number) => ((wx - ox) * ppm).toFixed(1);
  const py = (wy: number) => ((wy - oy) * ppm).toFixed(1);

  const layerMarkup: Record<string, string> = {};

  // 1. Grid
  const gridLines: string[] = [];
  for (let x = Math.floor(ox); x <= Math.ceil(ox + viewW); x += 1) {
    gridLines.push(`<line x1="${px(x)}" y1="0" x2="${px(x)}" y2="${svgH}" stroke="${theme.grid}" stroke-width="1"/>`);
  }
  for (let y = Math.floor(oy); y <= Math.ceil(oy + viewH); y += 1) {
    gridLines.push(`<line x1="0" y1="${py(y)}" x2="${svgW}" y2="${py(y)}" stroke="${theme.grid}" stroke-width="1"/>`);
  }
  layerMarkup['layer-grid'] = `<g id="layer-grid" data-name="Lưới tọa độ">${gridLines.join('')}</g>`;

  // 2. Floors
  const floors = plan.rooms.map((r) => {
    const fill = theme.id === 'blueprint' ? theme.accent : r.floorColor || '#E6DFD3';
    return `<rect x="${px(r.x)}" y="${py(r.y)}" width="${(r.width * ppm).toFixed(1)}" height="${(r.depth * ppm).toFixed(1)}" fill="${fill}" fill-opacity="${theme.floorAlpha}" stroke="${theme.grid}" stroke-width="1"/>`;
  });
  layerMarkup['layer-floors'] = `<g id="layer-floors" data-name="Mảng sàn phòng">${floors.join('')}</g>`;

  // 3. Furniture
  const furns = plan.furniture.map((f) => {
    const w = f.width * ppm;
    const d = f.depth * ppm;
    const cx = (f.x - ox) * ppm;
    const cy = (f.y - oy) * ppm;
    const fill = theme.id === 'blueprint' ? 'none' : f.primaryColor;
    const stroke = theme.id === 'blueprint' ? '#A5D8FF' : theme.wallStroke;
    return `<g transform="translate(${cx.toFixed(1)},${cy.toFixed(1)}) rotate(${f.rotation})">
      <rect x="${(-w / 2).toFixed(1)}" y="${(-d / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${d.toFixed(1)}" fill="${fill}" fill-opacity="${theme.id === 'blueprint' ? 1 : 0.78}" stroke="${stroke}" stroke-width="1.3"/>
      <text x="0" y="3" font-family="Plus Jakarta Sans, sans-serif" font-size="9" text-anchor="middle" fill="${theme.textColor}" fill-opacity="0.72">${escXml(f.name.slice(0, 14))}</text>
    </g>`;
  });
  layerMarkup['layer-furniture'] = `<g id="layer-furniture" data-name="Nội thất">${furns.join('')}</g>`;

  // 4. Walls
  const walls = plan.walls.map((w) => {
    const t = Math.max(4, w.thickness * ppm);
    const inner = Math.max(1.5, t - 4);
    return `<line x1="${px(w.x1)}" y1="${py(w.y1)}" x2="${px(w.x2)}" y2="${py(w.y2)}" stroke="${theme.wallStroke}" stroke-width="${t.toFixed(1)}" stroke-linecap="square"/>
    <line x1="${px(w.x1)}" y1="${py(w.y1)}" x2="${px(w.x2)}" y2="${py(w.y2)}" stroke="${theme.wallFill}" stroke-width="${inner.toFixed(1)}" stroke-linecap="square"/>`;
  });
  layerMarkup['layer-walls'] = `<g id="layer-walls" data-name="Tường &amp; vách">${walls.join('')}</g>`;

  // 5. Openings
  const ops = plan.openings
    .map((op) => {
      const w = plan.walls.find((x) => x.id === op.wallId);
      if (!w) return '';
      const c = getOpeningWorldCenter(op, w);
      const ang = (wallAngle(w) * 180) / Math.PI;
      const ow = op.width * ppm;
      const ot = Math.max(6, w.thickness * ppm);
      const cx = (c.x - ox) * ppm;
      const cy = (c.y - oy) * ppm;
      const isWin = op.kind.startsWith('window');
      if (isWin) {
        return `<g transform="translate(${cx.toFixed(1)},${cy.toFixed(1)}) rotate(${ang.toFixed(1)})">
          <rect x="${(-ow / 2).toFixed(1)}" y="${(-ot / 2).toFixed(1)}" width="${ow.toFixed(1)}" height="${ot.toFixed(1)}" fill="${theme.bg}" stroke="${theme.accent}" stroke-width="1.6"/>
          <line x1="${(-ow / 2).toFixed(1)}" y1="0" x2="${(ow / 2).toFixed(1)}" y2="0" stroke="${theme.accent}" stroke-width="1.2"/>
        </g>`;
      }
      const dir = op.flipSwing ? -1 : 1;
      return `<g transform="translate(${cx.toFixed(1)},${cy.toFixed(1)}) rotate(${ang.toFixed(1)})">
        <rect x="${(-ow / 2).toFixed(1)}" y="${(-ot / 2 - 1).toFixed(1)}" width="${ow.toFixed(1)}" height="${(ot + 2).toFixed(1)}" fill="${theme.bg}"/>
        <line x1="${(-ow / 2).toFixed(1)}" y1="0" x2="${(-ow / 2).toFixed(1)}" y2="${(dir * ow * 0.85).toFixed(1)}" stroke="${theme.wallStroke}" stroke-width="1.8"/>
        <path d="M ${(-ow / 2 + ow * 0.85).toFixed(1)} 0 A ${(ow * 0.85).toFixed(1)} ${(ow * 0.85).toFixed(1)} 0 0 ${dir > 0 ? 1 : 0} ${(-ow / 2).toFixed(1)} ${(dir * ow * 0.85).toFixed(1)}" fill="none" stroke="${theme.dimColor}" stroke-width="1" stroke-dasharray="3,3"/>
      </g>`;
    })
    .filter(Boolean);
  layerMarkup['layer-openings'] = `<g id="layer-openings" data-name="Cửa &amp; sổ">${ops.join('')}</g>`;

  // 6. Dimensions (manual + auto wall dims)
  const dims: string[] = [];
  for (const d of plan.dimensions) {
    const len = dist(d.x1, d.y1, d.x2, d.y2);
    if (len < 0.1) continue;
    const ang = Math.atan2(d.y2 - d.y1, d.x2 - d.x1);
    const nx = -Math.sin(ang);
    const ny = Math.cos(ang);
    const q1x = (d.x1 + nx * d.offset - ox) * ppm;
    const q1y = (d.y1 + ny * d.offset - oy) * ppm;
    const q2x = (d.x2 + nx * d.offset - ox) * ppm;
    const q2y = (d.y2 + ny * d.offset - oy) * ppm;
    const mx = (q1x + q2x) / 2;
    const my = (q1y + q2y) / 2;
    const label = d.label || formatLength(len, plan.settings.unit);
    const isDriving = Boolean(d.isDriving);
    const strokeCol = isDriving ? '#059669' : theme.dimColor;
    const textCol = isDriving ? '#065F46' : theme.dimColor;
    const bgCol = isDriving ? '#ECFDF5' : theme.bg;
    const dispLabel = isDriving ? `◆ ${label}` : label;
    const pillW = Math.max(48, dispLabel.length * 6.8 + 14);
    dims.push(`<g data-driving="${isDriving ? 'true' : 'false'}">
      <line x1="${px(d.x1)}" y1="${py(d.y1)}" x2="${q1x.toFixed(1)}" y2="${q1y.toFixed(1)}" stroke="${strokeCol}" stroke-width="0.9" stroke-opacity="0.55"/>
      <line x1="${px(d.x2)}" y1="${py(d.y2)}" x2="${q2x.toFixed(1)}" y2="${q2y.toFixed(1)}" stroke="${strokeCol}" stroke-width="0.9" stroke-opacity="0.55"/>
      <line x1="${q1x.toFixed(1)}" y1="${q1y.toFixed(1)}" x2="${q2x.toFixed(1)}" y2="${q2y.toFixed(1)}" stroke="${strokeCol}" stroke-width="${isDriving ? '1.8' : '1.4'}"/>
      <rect x="${(mx - pillW / 2).toFixed(1)}" y="${(my - 9).toFixed(1)}" width="${pillW.toFixed(1)}" height="18" rx="2" fill="${bgCol}" stroke="${strokeCol}" stroke-width="${isDriving ? '1.2' : '0.9'}"/>
      <text x="${mx.toFixed(1)}" y="${(my + 3.5).toFixed(1)}" font-family="JetBrains Mono, monospace" font-size="10.5" font-weight="${isDriving ? '700' : '600'}" text-anchor="middle" fill="${textCol}">${escXml(dispLabel)}</text>
    </g>`);
  }
  for (const w of plan.walls) {
    const len = wallLength(w);
    if (len < 0.8) continue;
    const mx = ((w.x1 + w.x2) / 2 - ox) * ppm;
    const my = ((w.y1 + w.y2) / 2 - oy) * ppm;
    dims.push(`<text x="${mx.toFixed(1)}" y="${(my - 8).toFixed(1)}" font-family="JetBrains Mono, monospace" font-size="9.5" text-anchor="middle" fill="${theme.dimColor}" fill-opacity="0.85">${escXml(formatLength(len, plan.settings.unit))}</text>`);
  }
  layerMarkup['layer-dimensions'] = `<g id="layer-dimensions" data-name="Kích thước Dim">${dims.join('')}</g>`;

  // 7. Room Labels
  const labels = plan.rooms.map((r) => {
    const cx = (r.x + r.width / 2 - ox) * ppm;
    const cy = (r.y + r.depth / 2 - oy) * ppm;
    const displayName = customTexts.roomNames[r.id] ?? r.name;
    return `<g>
      <text x="${cx.toFixed(1)}" y="${(cy - 6).toFixed(1)}" font-family="Plus Jakarta Sans, sans-serif" font-size="13" font-weight="700" text-anchor="middle" fill="${theme.textColor}">${escXml(displayName)}</text>
      <text x="${cx.toFixed(1)}" y="${(cy + 12).toFixed(1)}" font-family="JetBrains Mono, monospace" font-size="11" text-anchor="middle" fill="${theme.textColor}" fill-opacity="0.72">${escXml(formatArea(r.width * r.depth))}</text>
    </g>`;
  });
  layerMarkup['layer-labels'] = `<g id="layer-labels" data-name="Nhãn phòng">${labels.join('')}</g>`;

  // 8. Title Block (synced with BOQ & BIM counts)
  const boq = computeSyncedBoq(plan);
  const tbY = svgH - 86;
  layerMarkup['layer-title'] = `<g id="layer-title" data-name="Khung tên bản vẽ">
    <rect x="28" y="${tbY}" width="${svgW - 56}" height="60" fill="${theme.bg}" stroke="${theme.wallStroke}" stroke-width="1.5"/>
    <text x="48" y="${tbY + 26}" font-family="Plus Jakarta Sans, sans-serif" font-size="18" font-weight="700" fill="${theme.textColor}">${escXml(customTexts.title)}</text>
    <text x="48" y="${tbY + 46}" font-family="Plus Jakarta Sans, sans-serif" font-size="11.5" fill="${theme.textColor}" fill-opacity="0.7">${escXml(customTexts.subtitle)}</text>
    <text x="${svgW - 48}" y="${tbY + 27}" font-family="JetBrains Mono, monospace" font-size="12" font-weight="600" text-anchor="end" fill="${theme.dimColor}">Diện tích: ${formatArea(stats.totalFloorArea)} · ${stats.roomCount} khu vực</text>
    <text x="${svgW - 48}" y="${tbY + 46}" font-family="JetBrains Mono, monospace" font-size="10.5" text-anchor="end" fill="${theme.textColor}" fill-opacity="0.72">${escXml(customTexts.scaleLabel)} · ${boq.columnCount} cột · ${boq.stairCount} thang · ${boq.drivingDimCount} Dim đk · ${boq.clashCount} va chạm</text>
  </g>`;

  // Compose layers in user-defined order (only visible ones)
  const orderedGroups = layers
    .filter((l) => l.visible && layerMarkup[l.id])
    .map((l) => layerMarkup[l.id])
    .join('\n  ');

  const rawSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}">
  <rect x="0" y="0" width="${svgW}" height="${svgH}" fill="${theme.bg}"/>
  ${orderedGroups}
</svg>`;

  return DOMPurify.sanitize(rawSvg, { USE_PROFILES: { svg: true } });
}
