import React, { useRef } from 'react';
import { FloorPlan } from '../types/plan';
import { computePlanStats, formatArea } from '../utils/geometry';
import { Download, Plus, Trash2, Upload, X } from 'lucide-react';

interface ProjectsModalProps {
  open: boolean;
  projects: FloorPlan[];
  activeId: string;
  onClose: () => void;
  onOpenProject: (plan: FloorPlan) => void;
  onNewBlank: () => void;
  onDeleteProject: (id: string) => void;
  onImportJson: (plan: FloorPlan) => void;
}

export const ProjectsModal: React.FC<ProjectsModalProps> = ({
  open,
  projects,
  activeId,
  onClose,
  onOpenProject,
  onNewBlank,
  onDeleteProject,
  onImportJson,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  const handleExport = (plan: FloorPlan) => {
    const blob = new Blob([JSON.stringify(plan, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${plan.name.replace(/\s+/g, '_')}.homeplan.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as FloorPlan;
        if (Array.isArray(parsed.walls) && Array.isArray(parsed.furniture)) {
          onImportJson({ ...parsed, id: `plan_${Date.now()}`, updatedAt: Date.now() });
          onClose();
        }
      } catch {
        // invalid json
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div
        className="w-full max-w-xl rounded-xl border border-[#DCE1E8] bg-white shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E2E6EC]">
          <div>
            <h3 className="text-sm font-semibold text-[#171E29]">Quản lý bản vẽ đã lưu</h3>
            <p className="text-xs text-[#64748B]">Tự động lưu trên trình duyệt · Hỗ trợ xuất/nhập file JSON.</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-[#F1F3F6] text-[#475569]">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 max-h-[55vh] overflow-y-auto studio-scroll space-y-2">
          {projects.map((p) => {
            const st = computePlanStats(p);
            const active = p.id === activeId;
            return (
              <div
                key={p.id}
                className={`flex items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 ${
                  active ? 'border-[#1E5EFF] bg-[#1E5EFF]/5' : 'border-[#E2E6EC] hover:bg-[#F8F9FB]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onOpenProject(p);
                    onClose();
                  }}
                  className="flex-1 text-left min-w-0"
                >
                  <div className="text-xs font-semibold text-[#171E29] truncate">{p.name}</div>
                  <div className="text-[11px] text-[#64748B] mt-0.5 font-mono-num">
                    {formatArea(st.totalFloorArea)} · {p.walls.length} tường · {p.furniture.length} nội thất
                  </div>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleExport(p)}
                    title="Xuất JSON"
                    className="p-1.5 rounded hover:bg-[#E8ECF2] text-[#475569]"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                  {projects.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteProject(p.id)}
                      title="Xóa bản vẽ"
                      className="p-1.5 rounded hover:bg-red-50 text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="px-4 py-3 border-t border-[#E2E6EC] bg-[#FAFBFC] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <input ref={fileRef} type="file" accept=".json" className="hidden" onChange={handleFile} />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex items-center gap-1.5 rounded-lg border border-[#DCE1E8] bg-white px-3 py-1.5 text-xs font-medium text-[#171E29] hover:bg-[#F5F7FA]"
            >
              <Upload className="w-3.5 h-3.5" /> Nhập JSON
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              onNewBlank();
              onClose();
            }}
            className="flex items-center gap-1.5 rounded-lg bg-[#171E29] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#273244]"
          >
            <Plus className="w-3.5 h-3.5" /> Tạo bản vẽ trống
          </button>
        </div>
      </div>
    </div>
  );
};
