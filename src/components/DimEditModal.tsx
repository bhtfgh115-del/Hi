import React, { useEffect, useState } from 'react';
import { Lock, Unlock, X } from 'lucide-react';
import type { DimAnchorMode } from '../types/plan';

export interface DimEditRequest {
  kind: 'dimension' | 'wall';
  id: string;
  label: string;
  currentMeters: number;
  isDriving: boolean;
  anchorMode: DimAnchorMode;
}

interface DimEditModalProps {
  request: DimEditRequest | null;
  onClose: () => void;
  onApply: (params: {
    kind: 'dimension' | 'wall';
    id: string;
    targetMeters: number;
    anchorMode: DimAnchorMode;
    isDriving: boolean;
  }) => string | null;
}

type InputUnit = 'mm' | 'cm' | 'm';

function formatInUnit(meters: number, unit: InputUnit): string {
  if (unit === 'mm') return String(Math.round(meters * 1000));
  if (unit === 'cm') return String(Math.round(meters * 1000) / 10);
  return String(Math.round(meters * 1000) / 1000);
}

function toMeters(value: number, unit: InputUnit): number {
  if (unit === 'mm') return value / 1000;
  if (unit === 'cm') return value / 100;
  return value;
}

/**
 * Compact numeric modal for editing Driving Dimensions (`isDriving: true`)
 * or exact Wall Lengths using `keepA` / `keepB` / `center` anchor policies.
 * Commits through a single atomic Undo step.
 */
export const DimEditModal: React.FC<DimEditModalProps> = ({ request, onClose, onApply }) => {
  const [unit, setUnit] = useState<InputUnit>('mm');
  const [valueStr, setValueStr] = useState('');
  const [anchorMode, setAnchorMode] = useState<DimAnchorMode>('keepA');
  const [isDriving, setIsDriving] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!request) return;
    setUnit('mm');
    setValueStr(formatInUnit(request.currentMeters, 'mm'));
    setAnchorMode(request.anchorMode);
    setIsDriving(request.kind === 'wall' ? true : request.isDriving);
    setError(null);
  }, [request]);

  if (!request) return null;

  const handleUnitChange = (nextUnit: InputUnit) => {
    const parsed = parseFloat(valueStr);
    const meters = Number.isFinite(parsed) && parsed > 0 ? toMeters(parsed, unit) : request.currentMeters;
    setUnit(nextUnit);
    setValueStr(formatInUnit(meters, nextUnit));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseFloat(valueStr);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError('Nhập số kích thước lớn hơn 0.');
      return;
    }
    const targetMeters = toMeters(parsed, unit);
    if (targetMeters < 0.2 || targetMeters > 100) {
      setError('Kích thước phải nằm trong khoảng 200 mm – 100.000 mm.');
      return;
    }
    const err = onApply({
      kind: request.kind,
      id: request.id,
      targetMeters,
      anchorMode,
      isDriving,
    });
    if (err) {
      setError(err);
      return;
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-3"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[340px] rounded-2xl border border-[#DCE1E8] bg-white shadow-2xl p-4 space-y-3"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[13px] font-bold text-[#171E29]">
              {request.kind === 'dimension' ? 'Sửa kích thước Dim' : 'Sửa chiều dài tường'}
            </div>
            <div className="text-[10.5px] text-[#64748B]">
              Hiện tại: <span className="font-mono-num font-semibold text-[#171E29]">{Math.round(request.currentMeters * 1000)} mm</span> · 1 bước Undo
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-[#64748B] hover:bg-[#F1F5F9]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Unit switcher + Value input */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-semibold text-[#334155]">Giá trị mới</label>
            <div className="flex rounded-lg bg-[#F1F3F6] p-0.5">
              {(['mm', 'cm', 'm'] as InputUnit[]).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => handleUnitChange(u)}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                    unit === u ? 'bg-white text-[#171E29] shadow-sm' : 'text-[#64748B]'
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center rounded-xl border border-[#CBD5E1] focus-within:border-[#1E5EFF] px-3 py-2 bg-[#F8FAFC]">
            <input
              type="number"
              step="any"
              autoFocus
              value={valueStr}
              onChange={(e) => {
                setValueStr(e.target.value);
                setError(null);
              }}
              className="flex-1 bg-transparent font-mono-num text-[15px] font-bold text-[#171E29] outline-none"
            />
            <span className="text-xs font-semibold text-[#64748B] ml-2">{unit}</span>
          </div>
        </div>

        {/* Anchor policy */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold text-[#334155]">Chế độ neo cố định</div>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'keepA', label: 'Giữ đầu A', desc: 'Dời B' },
                { id: 'keepB', label: 'Giữ đầu B', desc: 'Dời A' },
                { id: 'center', label: 'Chia đều', desc: '2 phía' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setAnchorMode(opt.id)}
                className={`rounded-xl border px-2 py-2 text-center transition-colors ${
                  anchorMode === opt.id
                    ? 'border-[#1E5EFF] bg-[#1E5EFF]/10 text-[#1E5EFF]'
                    : 'border-[#DCE1E8] bg-white text-[#334155] hover:bg-[#F8FAFC]'
                }`}
              >
                <div className="text-[10.5px] font-bold">{opt.label}</div>
                <div className="text-[9px] opacity-75">{opt.desc}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Driving toggle (only for Dimension lines) */}
        {request.kind === 'dimension' && (
          <button
            type="button"
            onClick={() => setIsDriving((v) => !v)}
            className={`w-full flex items-center justify-between rounded-xl border px-3 py-2 text-[11px] font-medium ${
              isDriving
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-[#E2E6EC] bg-[#F8FAFC] text-[#475569]'
            }`}
          >
            <span className="flex items-center gap-1.5">
              {isDriving ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
              {isDriving ? 'Dim điều khiển (dời tường liên kết)' : 'Dim đo (chỉ xem / ghi chú)'}
            </span>
            <span className="text-[9.5px] font-bold">{isDriving ? 'BẬT' : 'TẮT'}</span>
          </button>
        )}

        {error && (
          <div className="rounded-lg bg-red-50 border border-red-200 px-2.5 py-1.5 text-[10.5px] text-red-700">
            {error}
          </div>
        )}

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-xl border border-[#DCE1E8] py-2 text-xs font-medium text-[#475569] hover:bg-[#F8FAFC]"
          >
            Hủy
          </button>
          <button
            type="submit"
            className="flex-1 rounded-xl bg-[#1E5EFF] py-2 text-xs font-semibold text-white hover:bg-[#174CD6]"
          >
            Áp dụng
          </button>
        </div>
      </form>
    </div>
  );
};
