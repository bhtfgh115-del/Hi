import React from 'react';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  X,
} from 'lucide-react';
import type { AlignMode, DistributeAxis } from '../engine/bimEngine';

interface MultiSelectBarProps {
  count: number;
  onAlign: (mode: AlignMode) => void;
  onDistribute: (axis: DistributeAxis) => void;
  onClear: () => void;
}

/**
 * Compact floating bar shown when 2+ furniture items are Shift-selected.
 * Every action executes in a single atomic Undo step via bimEngine.
 */
export const MultiSelectBar: React.FC<MultiSelectBarProps> = ({
  count,
  onAlign,
  onDistribute,
  onClear,
}) => {
  if (count < 2) return null;

  const alignButtons: Array<{ mode: AlignMode; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { mode: 'left', label: 'Căn trái', icon: AlignStartVertical },
    { mode: 'centerX', label: 'Giữa ngang', icon: AlignCenterVertical },
    { mode: 'right', label: 'Căn phải', icon: AlignEndVertical },
    { mode: 'top', label: 'Căn trên', icon: AlignStartHorizontal },
    { mode: 'centerY', label: 'Giữa dọc', icon: AlignCenterHorizontal },
    { mode: 'bottom', label: 'Căn dưới', icon: AlignEndHorizontal },
  ];

  return (
    <div className="pointer-events-auto absolute top-14 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 rounded-xl border border-[#1E5EFF]/40 bg-white/95 px-2 py-1.5 shadow-lg max-w-[95vw] overflow-x-auto">
      <span className="shrink-0 rounded-lg bg-[#1E5EFF]/10 px-2 py-1 text-[10.5px] font-bold text-[#1E5EFF] whitespace-nowrap">
        {count} đối tượng
      </span>
      <div className="w-px h-5 bg-[#E2E6EC] shrink-0 mx-0.5" />

      {alignButtons.map((b) => {
        const Icon = b.icon;
        return (
          <button
            key={b.mode}
            type="button"
            onClick={() => onAlign(b.mode)}
            title={b.label}
            className="shrink-0 p-1.5 rounded-lg text-[#334155] hover:bg-[#1E5EFF]/10 hover:text-[#1E5EFF] transition-colors"
          >
            <Icon className="w-3.5 h-3.5" />
          </button>
        );
      })}

      <div className="w-px h-5 bg-[#E2E6EC] shrink-0 mx-0.5" />

      <button
        type="button"
        disabled={count < 3}
        onClick={() => onDistribute('x')}
        title="Phân bố đều theo trục X (tối thiểu 3 đối tượng)"
        className="shrink-0 p-1.5 rounded-lg text-[#334155] hover:bg-[#1E5EFF]/10 hover:text-[#1E5EFF] disabled:opacity-35 transition-colors"
      >
        <AlignHorizontalDistributeCenter className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        disabled={count < 3}
        onClick={() => onDistribute('y')}
        title="Phân bố đều theo trục Y (tối thiểu 3 đối tượng)"
        className="shrink-0 p-1.5 rounded-lg text-[#334155] hover:bg-[#1E5EFF]/10 hover:text-[#1E5EFF] disabled:opacity-35 transition-colors"
      >
        <AlignVerticalDistributeCenter className="w-3.5 h-3.5" />
      </button>

      <span className="hidden sm:inline shrink-0 rounded-md bg-[#F1F5F9] px-1.5 py-0.5 text-[9.5px] font-mono-num text-[#475569] ml-0.5 whitespace-nowrap">
        ←↑↓→ nudge
      </span>

      <button
        type="button"
        onClick={onClear}
        title="Bỏ chọn nhiều"
        className="shrink-0 p-1.5 rounded-lg text-[#64748B] hover:bg-red-50 hover:text-red-600 ml-0.5"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
