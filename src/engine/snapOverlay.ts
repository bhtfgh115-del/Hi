import type { Vec2 } from '../types/plan';
import type { SnapEngineResult } from './snapEngine';

/**
 * Renders CAD snap symbols & temporary tracking guides (alignment, polar, perpendicular)
 * onto a 2D HTML5 canvas context.
 *
 * Symbol conventions:
 *  - endpoint      : □ square (blue)
 *  - midpoint      : △ triangle (violet/blue)
 *  - intersection  : ✕ cross (amber)
 *  - perpendicular : ∟ right-angle corner (emerald)
 *  - face          : ◇ diamond (teal)
 *  - grid          : + crosshair dot (slate)
 */
export function drawSnapEngineOverlay(
  ctx: CanvasRenderingContext2D,
  snap: SnapEngineResult,
  w2s: (wx: number, wy: number) => Vec2,
  viewW: number,
  viewH: number
): void {
  if (snap.type === 'none' && snap.guides.length === 0) return;

  ctx.save();

  // 1. Temporary tracking guides (alignment, polar, perpendicular)
  for (const g of snap.guides) {
    const a = w2s(g.from.x, g.from.y);
    const b = w2s(g.to.x, g.to.y);

    if (g.kind === 'polar') {
      ctx.strokeStyle = '#0284C7';
      ctx.lineWidth = 1.15;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.setLineDash([]);
      if (g.label) {
        const mx = a.x + (b.x - a.x) * 0.45;
        const my = a.y + (b.y - a.y) * 0.45;
        ctx.font = '600 9.5px "Plus Jakarta Sans", sans-serif';
        const tw = ctx.measureText(g.label).width;
        ctx.fillStyle = 'rgba(2, 132, 199, 0.9)';
        ctx.fillRect(mx - tw / 2 - 4, my - 8, tw + 8, 15);
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(g.label, mx, my - 0.5);
      }
    } else if (g.kind === 'perpendicular') {
      ctx.strokeStyle = '#059669';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      // Alignment X/Y guide extended across canvas
      ctx.strokeStyle = '#0EA5E9';
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      if (Math.abs(g.from.x - g.to.x) < 1e-3) {
        ctx.moveTo(a.x, 0);
        ctx.lineTo(a.x, viewH);
      } else if (Math.abs(g.from.y - g.to.y) < 1e-3) {
        ctx.moveTo(0, a.y);
        ctx.lineTo(viewW, a.y);
      } else {
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // 2. CAD Snap Symbol at exact point
  if (snap.type !== 'none') {
    const s = w2s(snap.point.x, snap.point.y);
    const color =
      snap.type === 'intersection'
        ? '#D97706'
        : snap.type === 'perpendicular'
        ? '#059669'
        : snap.type === 'face'
        ? '#0D9488'
        : snap.type === 'midpoint'
        ? '#4F46E5'
        : snap.type === 'grid'
        ? '#64748B'
        : '#1E5EFF';

    ctx.strokeStyle = color;
    ctx.fillStyle = '#FFFFFF';
    ctx.lineWidth = 2;

    if (snap.type === 'endpoint') {
      ctx.fillRect(s.x - 5.5, s.y - 5.5, 11, 11);
      ctx.strokeRect(s.x - 5.5, s.y - 5.5, 11, 11);
    } else if (snap.type === 'midpoint') {
      ctx.beginPath();
      ctx.moveTo(s.x, s.y - 7);
      ctx.lineTo(s.x + 6.5, s.y + 5.5);
      ctx.lineTo(s.x - 6.5, s.y + 5.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (snap.type === 'intersection') {
      ctx.beginPath();
      ctx.moveTo(s.x - 6.5, s.y - 6.5);
      ctx.lineTo(s.x + 6.5, s.y + 6.5);
      ctx.moveTo(s.x + 6.5, s.y - 6.5);
      ctx.lineTo(s.x - 6.5, s.y + 6.5);
      ctx.stroke();
    } else if (snap.type === 'perpendicular') {
      // Crisp right-angle L symbol (∟)
      ctx.fillRect(s.x - 6, s.y - 6, 12, 12);
      ctx.beginPath();
      ctx.moveTo(s.x - 5, s.y - 5);
      ctx.lineTo(s.x - 5, s.y + 5);
      ctx.lineTo(s.x + 5, s.y + 5);
      ctx.moveTo(s.x - 5, s.y);
      ctx.lineTo(s.x, s.y);
      ctx.lineTo(s.x, s.y + 5);
      ctx.stroke();
    } else if (snap.type === 'face') {
      ctx.beginPath();
      ctx.moveTo(s.x, s.y - 6.5);
      ctx.lineTo(s.x + 6.5, s.y);
      ctx.lineTo(s.x, s.y + 6.5);
      ctx.lineTo(s.x - 6.5, s.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (snap.type === 'grid') {
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(s.x - 4, s.y);
      ctx.lineTo(s.x + 4, s.y);
      ctx.moveTo(s.x, s.y - 4);
      ctx.lineTo(s.x, s.y + 4);
      ctx.stroke();
    }

    // 3. Label badge (skip for plain grid unless polar angle active)
    const badge = snap.type === 'grid' && snap.polarAngleDeg === null ? '' : snap.label;
    if (badge) {
      ctx.font = '600 10px "Plus Jakarta Sans", sans-serif';
      const tw = ctx.measureText(badge).width;
      const bx = Math.min(viewW - tw - 14, s.x + 10);
      const by = Math.max(8, s.y - 20);
      ctx.fillStyle = color;
      ctx.fillRect(bx, by, tw + 8, 15);
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(badge, bx + 4, by + 7.5);
    }
  }

  ctx.restore();
}
