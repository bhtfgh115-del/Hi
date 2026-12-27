import React from 'react';
import {
  Box,
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
  Footprints,
  Grid2x2,
  Layers,
  Minus,
} from 'lucide-react';
import type { FloorLevel, ViewMode, WallCutMode } from '../types/plan';

interface PlannerRightRailProps {
  viewMode: ViewMode;
  wallCut: WallCutMode;
  activeLevel: number;
  levels: FloorLevel[];
  headingDeg?: number;
  canvasPpm?: number;
  onChangeViewMode: (mode: ViewMode) => void;
  onChangeWallCut: (mode: WallCutMode) => void;
  onStepLevel: (direction: 'up' | 'down') => void;
}

/**
 * Right-edge Planner 5D scene switcher rail:
 *  - Mode buttons: 2D / 3D / Visit
 *  - Wall view: Full / Cutaway / Low (to look right inside rooms)
 *  - Floor badge + Up/Down switcher
 *  - Compass indicator synced with camera heading
 *  - Metric Scale bar (2m / 5m)
 */
export const PlannerRightRail: React.FC<PlannerRightRailProps> = ({
  viewMode,
  wallCut,
  activeLevel,
  levels,
  headingDeg = 0,
  canvasPpm = 76,
  onChangeViewMode,
  onChangeWallCut,
  onStepLevel,
}) => {
  const minLvl = Math.min(...levels.map((l) => l.index));
  const maxLvl = Math.max(...levels.map((l) => l.index));
  const levelCode =
    activeLevel === -1 ? 'Móng' : activeLevel === 0 ? 'GF' : `F${activeLevel + 1}`;

  // Pick a crisp 2m or 5m metric scale bar depending on current 2D zoom (ppm)
  const scaleMeters = viewMode === '2d' && canvasPpm < 36 ? 5 : 2;
  const barWidthPx =
    viewMode === '2d'
      ? Math.max(44, Math.min(96, Math.round(scaleMeters * canvasPpm)))
      : 54;

  const cycleWallView = () => {
    const order: WallCutMode[] = ['full', 'cutaway', 'low'];
    const idx = order.indexOf(wallCut === 'roof' ? 'full' : wallCut);
    onChangeWallCut(order[(idx + 1) % order.length]);
  };

  const wallLabel =
    wallCut === 'low' ? 'Thấp' : wallCut === 'cutaway' ? 'Cắt' : 'Đủ';

  return (
    <div className="pointer-events-none absolute right-2 sm:right-3 top-1/2 -translate-y-1/2 z-10 flex flex-col items-end">
      {/* Compact vertical rail separated from bottom zoom/ruler controls */}
      <div className="pointer-events-auto flex flex-col items-center gap-1.5">
        {/* 2D / 3D / Visit quick switch */}
        <div className="flex flex-col rounded-xl bg-[#1E293B]/92 text-white shadow-lg overflow-hidden border border-white/10">
          <button
            type="button"
            onClick={() => onChangeViewMode(viewMode === '2d' ? '3d' : '2d')}
            title={viewMode === '2d' ? 'Chuyển sang phối cảnh 3D' : 'Chuyển về mặt bằng 2D'}
            className="flex flex-col items-center justify-center px-2 py-1.5 text-[9.5px] font-bold hover:bg-white/15"
          >
            {viewMode === '2d' ? (
              <>
                <Box className="w-3.5 h-3.5 mb-0.5 text-sky-300" />
                3D
              </>
            ) : (
              <>
                <Grid2x2 className="w-3.5 h-3.5 mb-0.5 text-sky-300" />
                2D
              </>
            )}
          </button>
          <div className="h-px bg-white/15" />
          <button
            type="button"
            onClick={() => onChangeViewMode('walk')}
            title="Đi bộ tham quan bên trong nhà (Visit)"
            className="flex flex-col items-center justify-center px-2 py-1.5 text-[9.5px] font-semibold hover:bg-white/15"
          >
            <Footprints className="w-3.5 h-3.5 mb-0.5 text-emerald-300" />
            Visit
          </button>
        </div>

        {/* Wall view (full / cutaway / low) */}
        {viewMode === '3d' && (
          <div className="flex flex-col rounded-xl bg-[#1E293B]/92 text-white shadow-lg overflow-hidden border border-white/10">
            <button
              type="button"
              onClick={cycleWallView}
              title="Đổi chế độ nhìn tường: Đủ → Cắt → Thấp"
              className="px-2 py-1 text-[9px] font-bold text-amber-300 border-b border-white/15 hover:bg-white/15"
            >
              {wallLabel}
            </button>
            {(
              [
                { id: 'full', title: 'Tường đầy đủ', icon: Layers },
                { id: 'cutaway', title: 'Cắt thấp (1.3m)', icon: Eye },
                { id: 'low', title: 'Chỉ chân tường (0.38m)', icon: Minus },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = wallCut === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeWallCut(opt.id)}
                  title={opt.title}
                  className={`p-1.5 flex items-center justify-center transition-colors ${
                    active ? 'bg-[#1E5EFF] text-white' : 'text-slate-300 hover:bg-white/15'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                </button>
              );
            })}
          </div>
        )}

        {/* Floor badge + Up/Down switcher */}
        <div
          className={`px-2 py-1 rounded-lg text-[10px] font-bold shadow-md ${
            activeLevel === -1 ? 'bg-amber-700 text-white' : 'bg-[#1E293B] text-white'
          }`}
          title="Tầng đang hiển thị"
        >
          {levelCode}
        </div>
        <div className="flex flex-col rounded-xl bg-[#1E293B]/92 text-white shadow-md overflow-hidden border border-white/10">
          <button
            type="button"
            disabled={activeLevel >= maxLvl}
            onClick={() => onStepLevel('up')}
            title="Lên tầng trên"
            className="p-1.5 hover:bg-white/15 disabled:opacity-30"
          >
            <ChevronUp className="w-4 h-4" />
          </button>
          <div className="h-px bg-white/15" />
          <button
            type="button"
            disabled={activeLevel <= minLvl}
            onClick={() => onStepLevel('down')}
            title="Xuống tầng dưới / Móng"
            className="p-1.5 hover:bg-white/15 disabled:opacity-30"
          >
            <ChevronDown className="w-4 h-4" />
          </button>
        </div>

        {/* Compass */}
        <div
          title={`Hướng Bắc (${Math.round(((headingDeg % 360) + 360) % 360)}°)`}
          className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/95 border border-[#CBD5E1] shadow-md flex items-center justify-center relative"
        >
          <span className="absolute top-0.5 text-[7px] font-bold text-red-600 leading-none">N</span>
          <Compass
            className="w-4 h-4 text-[#1E293B] transition-transform duration-150"
            style={{ transform: `rotate(${-headingDeg}deg)` }}
          />
        </div>
      </div>

      {/* In 3D mode show compact scale indicator tucked right below compass */}
      {viewMode === '3d' && (
        <div className="pointer-events-none mt-1.5 hidden sm:flex flex-col items-end rounded-lg bg-white/92 border border-[#DCE1E8] px-2 py-1 shadow-sm">
          <div className="flex items-center justify-between w-full text-[8.5px] font-mono-num font-bold text-[#334155]">
            <span>0</span>
            <span>{scaleMeters}m</span>
          </div>
          <div
            className="h-1.5 border-x border-b border-[#1E293B] flex overflow-hidden mt-0.5"
            style={{ width: barWidthPx }}
          >
            <div className="w-1/2 h-full bg-[#1E293B]" />
            <div className="w-1/2 h-full bg-white" />
          </div>
        </div>
      )}
    </div>
  );
};
