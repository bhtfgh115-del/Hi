import React, { useMemo, useState } from 'react';
import { FloorPlan } from '../types/plan';
import {
  DEFAULT_SVG_LAYERS,
  generateLayeredBlueprintSvg,
  SVG_THEMES,
  SvgLayerConfig,
  SvgTheme,
} from '../utils/svgBlueprint';
import { ArrowDown, ArrowUp, Download, Eye, EyeOff, FileImage, Layers, Palette, Type } from 'lucide-react';

interface SvgLayerStudioProps {
  plan: FloorPlan;
}

export const SvgLayerStudio: React.FC<SvgLayerStudioProps> = ({ plan }) => {
  const [themeId, setThemeId] = useState<string>(SVG_THEMES[0].id);
  const [customWallStroke, setCustomWallStroke] = useState<string | null>(null);
  const [customDimColor, setCustomDimColor] = useState<string | null>(null);
  const [layers, setLayers] = useState<SvgLayerConfig[]>(DEFAULT_SVG_LAYERS);
  const [title, setTitle] = useState(`Mặt bằng ${plan.name}`);
  const [subtitle, setSubtitle] = useState(plan.description || 'Bản vẽ kỹ thuật cải tạo nhà xuất từ HomePlan 3D');
  const [scaleLabel, setScaleLabel] = useState('Tỷ lệ 1:100 · Đơn vị mét (m)');
  const [roomNames, setRoomNames] = useState<Record<string, string>>({});

  const activeTheme: SvgTheme = useMemo(() => {
    const base = SVG_THEMES.find((t) => t.id === themeId) || SVG_THEMES[0];
    return {
      ...base,
      wallStroke: customWallStroke || base.wallStroke,
      dimColor: customDimColor || base.dimColor,
    };
  }, [themeId, customWallStroke, customDimColor]);

  const sanitizedSvg = useMemo(
    () =>
      generateLayeredBlueprintSvg(plan, activeTheme, layers, {
        title,
        subtitle,
        scaleLabel,
        roomNames,
      }),
    [plan, activeTheme, layers, title, subtitle, scaleLabel, roomNames]
  );

  const toggleLayer = (id: string) => {
    setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, visible: !l.visible } : l)));
  };

  const moveLayer = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= layers.length) return;
    setLayers((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  };

  const downloadSvg = () => {
    const blob = new Blob([sanitizedSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${plan.name.replace(/\s+/g, '_')}_blueprint.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadPng = () => {
    const img = new Image();
    const blob = new Blob([sanitizedSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width * 2;
      canvas.height = img.height * 2;
      const ctx = canvas.getContext('2d')!;
      ctx.scale(2, 2);
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      const pngUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = pngUrl;
      a.download = `${plan.name.replace(/\s+/g, '_')}_blueprint.png`;
      a.click();
    };
    img.src = url;
  };

  return (
    <div className="flex h-full w-full overflow-hidden bg-[#ECEFF3]">
      {/* Main SVG Preview Canvas */}
      <div className="flex-1 overflow-auto p-6 flex items-center justify-center">
        <div
          className="w-full max-w-5xl rounded-lg border border-[#D4DAE3] bg-white shadow-sm overflow-hidden [&_svg]:w-full [&_svg]:h-auto [&_svg]:block"
          dangerouslySetInnerHTML={{ __html: sanitizedSvg }}
        />
      </div>

      {/* Right Editable Layers & Styling Sidebar */}
      <aside className="w-[310px] shrink-0 border-l border-[#E2E6EC] bg-white flex flex-col overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E2E6EC]">
          <h2 className="text-sm font-semibold text-[#171E29]">Bản vẽ SVG nhiều lớp</h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Bật/tắt lớp, đổi thứ tự xếp chồng, sửa chữ và xuất file vector sắc nét.
          </p>
        </div>

        <div className="flex-1 overflow-y-auto studio-scroll p-4 space-y-5">
          {/* Theme selector */}
          <section>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#334155] mb-2">
              <Palette className="w-3.5 h-3.5" />
              <span>Phong cách màu bản vẽ</span>
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {SVG_THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setThemeId(t.id);
                    setCustomWallStroke(null);
                    setCustomDimColor(null);
                  }}
                  className={`flex items-center justify-between px-2.5 py-2 rounded-lg border text-xs transition-colors ${
                    themeId === t.id
                      ? 'border-[#1E5EFF] bg-[#1E5EFF]/6 text-[#171E29] font-semibold'
                      : 'border-[#E2E6EC] text-[#475569] hover:bg-[#F7F8FA]'
                  }`}
                >
                  <span>{t.name}</span>
                  <span className="flex items-center gap-1">
                    <span className="w-3.5 h-3.5 rounded-sm border border-black/15" style={{ background: t.bg }} />
                    <span className="w-3.5 h-3.5 rounded-sm border border-black/15" style={{ background: t.wallStroke }} />
                    <span className="w-3.5 h-3.5 rounded-sm border border-black/15" style={{ background: t.dimColor }} />
                  </span>
                </button>
              ))}
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <label className="flex items-center justify-between gap-2 text-[11px] text-[#475569] border border-[#E2E6EC] rounded-md px-2 py-1.5">
                <span>Nét tường</span>
                <input
                  type="color"
                  value={activeTheme.wallStroke}
                  onChange={(e) => setCustomWallStroke(e.target.value)}
                  className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent p-0"
                />
              </label>
              <label className="flex items-center justify-between gap-2 text-[11px] text-[#475569] border border-[#E2E6EC] rounded-md px-2 py-1.5">
                <span>Màu Dim</span>
                <input
                  type="color"
                  value={activeTheme.dimColor}
                  onChange={(e) => setCustomDimColor(e.target.value)}
                  className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent p-0"
                />
              </label>
            </div>
          </section>

          {/* Layers stack */}
          <section>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#334155] mb-2">
              <Layers className="w-3.5 h-3.5" />
              <span>Quản lý lớp (&lt;g&gt;)</span>
            </div>
            <div className="space-y-1">
              {layers.map((layer, idx) => (
                <div
                  key={layer.id}
                  className={`flex items-center justify-between gap-1 px-2 py-1.5 rounded-md border text-xs ${
                    layer.visible ? 'border-[#E2E6EC] bg-white text-[#171E29]' : 'border-[#E2E6EC]/60 bg-[#F8F9FB] text-[#94A3B8]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleLayer(layer.id)}
                    className="flex items-center gap-2 flex-1 text-left min-w-0"
                  >
                    {layer.visible ? (
                      <Eye className="w-3.5 h-3.5 text-[#1E5EFF] shrink-0" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5 text-[#94A3B8] shrink-0" />
                    )}
                    <span className="truncate">{layer.name}</span>
                  </button>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => moveLayer(idx, -1)}
                      disabled={idx === 0}
                      className="p-1 rounded hover:bg-[#F1F3F6] disabled:opacity-30"
                      title="Đưa xuống dưới"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveLayer(idx, 1)}
                      disabled={idx === layers.length - 1}
                      className="p-1 rounded hover:bg-[#F1F3F6] disabled:opacity-30"
                      title="Đưa lên trên"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Live text editing */}
          <section>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#334155] mb-2">
              <Type className="w-3.5 h-3.5" />
              <span>Chỉnh sửa chữ trực tiếp</span>
            </div>
            <div className="space-y-2">
              <label className="block">
                <span className="text-[11px] text-[#64748B]">Tiêu đề bản vẽ</span>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="mt-0.5 w-full rounded-md border border-[#DCE1E8] px-2.5 py-1.5 text-xs focus:border-[#1E5EFF] focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="text-[11px] text-[#64748B]">Ghi chú phụ</span>
                <input
                  type="text"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  className="mt-0.5 w-full rounded-md border border-[#DCE1E8] px-2.5 py-1.5 text-xs focus:border-[#1E5EFF] focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="text-[11px] text-[#64748B]">Tỷ lệ & đơn vị</span>
                <input
                  type="text"
                  value={scaleLabel}
                  onChange={(e) => setScaleLabel(e.target.value)}
                  className="mt-0.5 w-full rounded-md border border-[#DCE1E8] px-2.5 py-1.5 text-xs focus:border-[#1E5EFF] focus:outline-none"
                />
              </label>

              {plan.rooms.length > 0 && (
                <div className="pt-2 border-t border-[#E2E6EC]">
                  <span className="text-[11px] font-medium text-[#64748B]">Nhãn tên các phòng</span>
                  <div className="mt-1.5 space-y-1.5">
                    {plan.rooms.map((r) => (
                      <input
                        key={r.id}
                        type="text"
                        value={roomNames[r.id] ?? r.name}
                        onChange={(e) => setRoomNames((prev) => ({ ...prev, [r.id]: e.target.value }))}
                        className="w-full rounded-md border border-[#DCE1E8] px-2.5 py-1 text-xs focus:border-[#1E5EFF] focus:outline-none"
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Export buttons */}
        <div className="p-3 border-t border-[#E2E6EC] grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={downloadPng}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-[#DCE1E8] bg-white px-3 py-2 text-xs font-medium text-[#171E29] hover:bg-[#F5F7FA] transition-colors"
          >
            <FileImage className="w-3.5 h-3.5" />
            Tải PNG
          </button>
          <button
            type="button"
            onClick={downloadSvg}
            className="flex items-center justify-center gap-1.5 rounded-lg bg-[#171E29] px-3 py-2 text-xs font-medium text-white hover:bg-[#263142] transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            Xuất .SVG
          </button>
        </div>
      </aside>
    </div>
  );
};
