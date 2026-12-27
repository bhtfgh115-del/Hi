import React, { memo, useDeferredValue, useMemo, useRef, useState } from 'react';
import {
  CATEGORY_LABELS,
  FLOOR_MATERIALS,
  FURNITURE_CATALOG,
  OPENING_DEFS,
  OPENING_GROUPS,
  WALL_MATERIALS,
} from '../data/catalog';
import {
  CatalogItemDef,
  ConstructionPhase,
  CustomModelAsset,
  DrainageStreamKind,
  FloorMaterialId,
  FoundationKind,
  FurnitureCategory,
  FurnitureKind,
  MepHostSurface,
  MepSystem,
  OpeningGroup,
  OpeningKind,
  RoofKind,
  SelectionTarget,
  ToolMode,
  WallMaterialId,
} from '../types/plan';
import { PLAN_TEMPLATES } from '../data/templates';
import {
  ASSET_SIZE_WARN_MB,
  BUILTIN_GLB_MODELS,
  BuiltinGlbDef,
  isHeavyGlbSize,
  isVeryHeavyGlbSize,
  VERIFIED_GITHUB_GLB_SOURCES,
} from '../three/customModels';
import {
  DRAINAGE_STREAM_DEFS,
  FOUNDATION_DEFS,
  MEP_QUICK_DEVICES,
  MEP_SYSTEM_DEFS,
  ROOF_DEFS,
} from '../three/architecturalSystems';
import { getCatalogHostType, getHostTypeLabel } from '../engine/catalogMeta';
import {
  AlertTriangle,
  Armchair,
  Bath,
  BedDouble,
  Box,
  Briefcase,
  Cable,
  Car,
  ChevronLeft,
  ChevronRight,
  Clock,
  Columns3,
  DoorOpen,
  ExternalLink,
  Grid2x2,
  Home,
  LayoutGrid,
  LayoutTemplate,
  Palette,
  Plus,
  Scissors,
  Search,
  Shovel,
  Sofa,
  Trash2,
  Trees,
  Upload,
  UtensilsCrossed,
  Waves,
  X,
} from 'lucide-react';

export type RoomShapePreset = 'rect' | 'square' | 'l_shape' | 'u_shape' | 'corridor' | 'bath';

interface CatalogPanelProps {
  tool: ToolMode;
  activeOpeningKind: OpeningKind;
  phase: ConstructionPhase;
  selection: SelectionTarget;
  customModels: CustomModelAsset[];
  onSelectOpeningKind: (kind: OpeningKind, tool: 'door' | 'window') => void;
  onAddFurniture: (kind: FurnitureKind) => void;
  onAddRoomPreset?: (preset: RoomShapePreset) => void;
  onStartRoof?: (kind: RoofKind) => void;
  onStartFoundation?: (kind: FoundationKind) => void;
  onStartDrainStream?: (kind: DrainageStreamKind) => void;
  onAutoGenerateColumns?: () => void;
  onStartTool?: (tool: ToolMode) => void;
  onQuickMepPlace?: (kind: FurnitureKind, system: MepSystem, host: MepHostSurface) => void;
  onAddCustomModel: (asset: CustomModelAsset) => void;
  onAddBuiltinGlb?: (def: BuiltinGlbDef) => void;
  onImportGlbFile: (file: File) => Promise<void>;
  onImportGlbUrl: (url: string, name: string) => Promise<void>;
  onDeleteCustomModel: (id: string) => Promise<void>;
  onLoadTemplate: (templateId: string) => void;
  onApplyWallMaterial: (material: WallMaterialId, color: string) => void;
  onApplyFloorMaterial: (material: FloorMaterialId, color: string) => void;
  showLandBoundary?: boolean;
  onToggleLandBoundary?: () => void;
  pendingPlaceKind?: FurnitureKind | null;
  onPickPendingPlace?: (kind: FurnitureKind | null) => void;
  recentKinds?: FurnitureKind[];
  onOpenGithubModal?: () => void;
  externalNav?: { tab: CatalogMainTab; subView?: CatalogSubView; nonce: number } | null;
  onCloseMobile?: () => void;
}

export type CatalogMainTab = 'land' | 'rooms' | 'walls' | 'build' | 'interior' | 'paint';
export type CatalogSubView =
  | null
  | 'windows'
  | 'doors'
  | 'stairs'
  | 'structure'
  | 'finishing'
  | 'roofs'
  | 'foundations'
  | 'mep'
  | 'materials'
  | 'bedroom'
  | 'living'
  | 'bathroom'
  | 'kitchen'
  | 'office'
  | 'glb'
  | 'plants'
  | 'garage'
  | 'templates';

const ROOM_PRESETS: Array<{ id: RoomShapePreset; name: string; size: string }> = [
  { id: 'rect', name: 'Phòng chữ nhật', size: '5 × 4m' },
  { id: 'square', name: 'Phòng vuông', size: '4 × 4m' },
  { id: 'l_shape', name: 'Phòng chữ L', size: '6 × 5m' },
  { id: 'u_shape', name: 'Phòng chữ U', size: '7 × 5m' },
  { id: 'corridor', name: 'Hành lang / Bếp', size: '6 × 2.4m' },
  { id: 'bath', name: 'Phòng tắm / WC', size: '2.6 × 2.2m' },
];

const CATEGORY_MAP = new Map<FurnitureCategory, string>(CATEGORY_LABELS.map((c) => [c.id, c.label]));
const CATALOG_INDEX = FURNITURE_CATALOG.map((item) => ({
  item,
  searchBlob: `${item.name} ${item.summary} ${item.description} ${CATEGORY_MAP.get(item.category) ?? ''}`.toLowerCase(),
}));

const RoomShapeThumb: React.FC<{ id: RoomShapePreset }> = ({ id }) => {
  const paths: Record<RoomShapePreset, string> = {
    rect: 'M14 18 L66 18 L66 48 L14 48 Z',
    square: 'M20 14 L60 14 L60 50 L20 50 Z',
    l_shape: 'M14 14 L44 14 L44 32 L66 32 L66 50 L14 50 Z',
    u_shape: 'M12 14 L30 14 L30 34 L50 34 L50 14 L68 14 L68 50 L12 50 Z',
    corridor: 'M10 24 L70 24 L70 42 L10 42 Z',
    bath: 'M22 18 L58 18 L58 46 L22 46 Z',
  };
  return (
    <svg viewBox="0 0 80 64" className="w-16 h-12 drop-shadow-xs">
      <path d={paths[id]} fill="#EBD3B0" stroke="#94A3B8" strokeWidth="1" transform="translate(0, 6)" opacity="0.6" />
      <path d={paths[id]} fill="#F8FAFC" stroke="#475569" strokeWidth="2.5" strokeLinejoin="round" />
      <path d={paths[id]} fill="rgba(235, 211, 176, 0.45)" stroke="none" />
    </svg>
  );
};

const FurnitureSwatch = memo<{ kind: FurnitureKind; primary: string; secondary: string }>(
  ({ kind, primary, secondary }) => {
    if (kind === 'floor_void') {
      return (
        <svg viewBox="0 0 60 44" className="w-14 h-10">
          <rect x="6" y="6" width="48" height="32" fill="#FEE2E2" stroke="#DC2626" strokeWidth="2" strokeDasharray="4 2" />
          <line x1="6" y1="6" x2="54" y2="38" stroke="#DC2626" strokeWidth="1.5" strokeDasharray="3 2" />
          <line x1="54" y1="6" x2="6" y2="38" stroke="#DC2626" strokeWidth="1.5" strokeDasharray="3 2" />
        </svg>
      );
    }
    if (kind === 'stairs_spiral') {
      return (
        <svg viewBox="0 0 48 48" className="w-11 h-11">
          <circle cx="24" cy="24" r="18" fill="#F1F5F9" stroke={secondary} strokeWidth="1.5" />
          <circle cx="24" cy="24" r="4.5" fill={secondary} />
          {[0, 36, 72, 108, 144, 180, 216, 252, 288, 324].map((a) => (
            <line
              key={a}
              x1="24"
              y1="24"
              x2={24 + Math.cos((a * Math.PI) / 180) * 16}
              y2={24 + Math.sin((a * Math.PI) / 180) * 16}
              stroke={primary}
              strokeWidth="3"
            />
          ))}
        </svg>
      );
    }
    if (kind.startsWith('stairs') || kind === 'entry_steps') {
      return (
        <svg viewBox="0 0 64 46" className="w-14 h-10">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <rect
              key={i}
              x={kind === 'stairs_cantilever' ? 10 + i * 3 : 10}
              y={34 - i * 5}
              width={kind === 'stairs_l' && i > 2 ? 28 : 44}
              height="4.5"
              rx="1"
              fill={i % 2 === 0 ? primary : secondary}
              stroke="rgba(0,0,0,0.12)"
              strokeWidth="0.6"
            />
          ))}
        </svg>
      );
    }
    if (kind.includes('bed')) {
      return (
        <svg viewBox="0 0 64 46" className="w-14 h-10">
          <rect x="8" y="8" width="48" height="30" rx="3" fill={secondary} />
          <rect x="11" y="13" width="42" height="23" rx="2" fill={primary} />
          <rect x="15" y="15" width="15" height="7" rx="2" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="0.8" />
          <rect x="34" y="15" width="15" height="7" rx="2" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="0.8" />
        </svg>
      );
    }
    if (kind.includes('plant') || kind === 'outdoor_tree' || kind === 'hedge_bush') {
      return (
        <svg viewBox="0 0 56 48" className="w-12 h-11">
          <ellipse cx="28" cy="40" rx="12" ry="4" fill="rgba(15,23,42,0.12)" />
          <circle cx="28" cy="22" r="14" fill={primary} />
          <circle cx="22" cy="18" r="6" fill={secondary} opacity="0.55" />
          <circle cx="34" cy="20" r="5" fill="#15803D" opacity="0.45" />
        </svg>
      );
    }
    if (kind === 'car_sedan' || kind === 'car_suv' || kind === 'motorbike' || kind === 'bicycle') {
      return (
        <svg viewBox="0 0 68 44" className="w-15 h-10">
          <ellipse cx="34" cy="36" rx="24" ry="4" fill="rgba(15,23,42,0.12)" />
          <rect x="8" y="18" width="52" height="14" rx="5" fill={primary} stroke="rgba(0,0,0,0.15)" strokeWidth="1" />
          <path d="M18 18 L25 9 L44 9 L50 18 Z" fill={secondary} />
          <circle cx="20" cy="32" r="4.5" fill="#1E293B" />
          <circle cx="48" cy="32" r="4.5" fill="#1E293B" />
        </svg>
      );
    }
    if (kind.startsWith('mep_') || kind === 'electrical_panel') {
      return (
        <svg viewBox="0 0 56 44" className="w-12 h-10">
          <rect x="12" y="8" width="32" height="28" rx="4" fill={primary} stroke={secondary} strokeWidth="2.5" />
          <circle cx="28" cy="22" r="6" fill={secondary} />
        </svg>
      );
    }
    return (
      <div className="w-14 h-9 rounded-md border border-black/10 relative overflow-hidden shadow-xs" style={{ background: primary }}>
        <div className="absolute bottom-0 left-0 right-0 h-3 opacity-85" style={{ background: secondary }} />
      </div>
    );
  }
);
FurnitureSwatch.displayName = 'FurnitureSwatch';

const VisualCard = memo<{
  item: CatalogItemDef;
  onAdd: (kind: FurnitureKind) => void;
  active?: boolean;
}>(({ item, onAdd, active }) => {
  const hostLabel = getHostTypeLabel(getCatalogHostType(item.kind));
  return (
    <button
      type="button"
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/furniture-kind', item.kind);
        e.dataTransfer.effectAllowed = 'copy';
      }}
      onClick={() => onAdd(item.kind)}
      title={`${item.name} (${hostLabel}) — Kéo thả hoặc bấm để đặt theo con trỏ`}
      className={`group relative flex flex-col items-center rounded-xl border p-2 text-center transition-all touch-pan-y active:scale-[0.98] ${
        active
          ? 'border-[#1E5EFF] bg-[#1E5EFF]/5 ring-2 ring-[#1E5EFF]/25 shadow-sm'
          : 'border-[#E5E9F0] bg-white hover:border-[#1E5EFF] hover:shadow-sm'
      }`}
    >
      <div className="w-full h-[64px] rounded-lg bg-[#F8FAFC] flex items-center justify-center relative">
        <FurnitureSwatch kind={item.kind} primary={item.primaryColor} secondary={item.secondaryColor} />
        <span className="absolute top-1 left-1 rounded bg-white/90 border border-[#E2E6EC] px-1 py-px text-[8px] font-medium text-[#475569]">
          {hostLabel}
        </span>
        <span
          className={`absolute top-1 right-1 transition-opacity w-5 h-5 rounded-full bg-[#1E5EFF] text-white flex items-center justify-center shadow-xs ${
            active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
          }`}
        >
          <Plus className="w-3.5 h-3.5" />
        </span>
      </div>
      <div className="mt-1.5 text-[11px] font-semibold text-[#171E29] leading-tight line-clamp-1 w-full">
        {item.name}
      </div>
      <div className="font-mono-num text-[9.5px] text-[#94A3B8] mt-0.5">
        {item.width.toFixed(1)}×{item.depth.toFixed(1)}m
      </div>
    </button>
  );
});
VisualCard.displayName = 'VisualCard';

const CategoryRow: React.FC<{
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  count?: string;
  onClick: () => void;
}> = ({ icon: Icon, label, count, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left rounded-lg hover:bg-[#F3F6FA] transition-colors border-b border-[#F1F5F9] last:border-b-0"
  >
    <div className="flex items-center gap-3 min-w-0">
      <span className="w-8 h-8 rounded-lg bg-[#F1F5F9] text-[#475569] flex items-center justify-center shrink-0">
        <Icon className="w-4.5 h-4.5" />
      </span>
      <span className="text-[13px] font-medium text-[#1E293B] truncate">{label}</span>
    </div>
    <div className="flex items-center gap-1 shrink-0 text-[#94A3B8]">
      {count && <span className="text-[10.5px] font-mono-num">{count}</span>}
      <ChevronRight className="w-4 h-4" />
    </div>
  </button>
);

export const CatalogPanel: React.FC<CatalogPanelProps> = memo(
  ({
    tool,
    activeOpeningKind,
    selection,
    customModels,
    onSelectOpeningKind,
    onAddFurniture,
    onAddRoomPreset,
    onStartRoof,
    onStartFoundation,
    onStartDrainStream,
    onAutoGenerateColumns,
    onStartTool,
    onQuickMepPlace,
    onAddCustomModel,
    onAddBuiltinGlb,
    onImportGlbFile,
    onImportGlbUrl,
    onDeleteCustomModel,
    onLoadTemplate,
    onApplyWallMaterial,
    onApplyFloorMaterial,
    showLandBoundary = false,
    onToggleLandBoundary,
    pendingPlaceKind = null,
    onPickPendingPlace,
    recentKinds = [],
    onOpenGithubModal,
    externalNav,
    onCloseMobile,
  }) => {
    const [tab, setTab] = useState<CatalogMainTab>('rooms');
    const [subView, setSubView] = useState<CatalogSubView>(null);
    const [openingGroup, setOpeningGroup] = useState<OpeningGroup | 'all'>('all');
    const [matSub, setMatSub] = useState<'wall' | 'floor'>('wall');
    const [query, setQuery] = useState('');
    const [showRecent, setShowRecent] = useState(false);

    React.useEffect(() => {
      if (!externalNav) return;
      setTab(externalNav.tab);
      setSubView(externalNav.subView ?? null);
      setQuery('');
      setShowRecent(false);
    }, [externalNav]);

    // GLB importer state
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [glbUrl, setGlbUrl] = useState('');
    const [glbName, setGlbName] = useState('');
    const [glbBusy, setGlbBusy] = useState(false);
    const [glbMsg, setGlbMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

    const deferredQuery = useDeferredValue(query);

    const effectiveTab: CatalogMainTab = tool === 'door' || tool === 'window' ? 'build' : tab;
    const effectiveSubView: CatalogSubView =
      tool === 'window' ? 'windows' : tool === 'door' ? 'doors' : subView;

    const switchMainTab = (next: CatalogMainTab) => {
      setTab(next);
      setSubView(null);
      setQuery('');
    };

    const searchResults = useMemo(() => {
      const q = deferredQuery.trim().toLowerCase();
      if (!q) return [];
      return CATALOG_INDEX.filter((e) => e.searchBlob.includes(q)).map((e) => e.item);
    }, [deferredQuery]);

    const itemsByCats = (cats: FurnitureCategory[]) =>
      FURNITURE_CATALOG.filter((it) => cats.includes(it.category));

    const openingList = useMemo(() => {
      const entries = (Object.entries(OPENING_DEFS) as Array<[OpeningKind, (typeof OPENING_DEFS)[OpeningKind]]>).map(
        ([kind, def]) => ({ kind, ...def })
      );
      if (effectiveSubView === 'windows') return entries.filter((d) => d.isWindow);
      if (effectiveSubView === 'doors') {
        return openingGroup === 'all' ? entries.filter((d) => !d.isWindow) : entries.filter((d) => d.group === openingGroup);
      }
      return entries;
    }, [effectiveSubView, openingGroup]);

    const handleAdd = (kind: FurnitureKind) => {
      if (onPickPendingPlace) {
        onPickPendingPlace(pendingPlaceKind === kind ? null : kind);
      } else {
        onAddFurniture(kind);
      }
      onCloseMobile?.();
    };

    const handleGlbFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      setGlbBusy(true);
      setGlbMsg(null);
      try {
        await onImportGlbFile(file);
        setGlbMsg({ kind: 'ok', text: `Đã nhập "${file.name}" vào mô hình 3D.` });
      } catch (err) {
        setGlbMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Không thể đọc tệp .glb/.gltf.' });
      } finally {
        setGlbBusy(false);
        e.target.value = '';
      }
    };

    const handleGlbUrlSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!glbUrl.trim()) return;
      setGlbBusy(true);
      setGlbMsg(null);
      try {
        await onImportGlbUrl(glbUrl.trim(), glbName.trim() || 'Mô hình GitHub');
        setGlbMsg({ kind: 'ok', text: 'Đã tải mô hình 3D thành công.' });
        setGlbUrl('');
        setGlbName('');
      } catch (err) {
        setGlbMsg({ kind: 'err', text: err instanceof Error ? err.message : 'URL bị lỗi hoặc chặn CORS.' });
      } finally {
        setGlbBusy(false);
      }
    };

    const subViewTitles: Record<Exclude<CatalogSubView, null>, string> = {
      windows: 'Cửa sổ',
      doors: 'Cửa đi & Vách kính',
      stairs: 'Cầu thang (6 kiểu)',
      structure: 'Cột, Dầm & Lỗ trống',
      finishing: 'Hoàn thiện & Lan can',
      roofs: 'Mái nhà',
      foundations: 'Móng & Đào hố',
      mep: 'Điện & Nước (MEP)',
      materials: 'Vật liệu tường & sàn',
      bedroom: 'Giường & Phòng ngủ',
      living: 'Sofa & Phòng khách',
      bathroom: 'Phòng tắm & WC',
      kitchen: 'Phòng bếp & Ăn',
      office: 'Bàn làm việc',
      glb: 'Mô hình 3D thật (.glb)',
      plants: 'Cây cối & Cảnh quan',
      garage: 'Ga-ra & Phương tiện',
      templates: 'Mẫu nhà hoàn chỉnh',
    };

    const headerTitle = effectiveSubView
      ? subViewTitles[effectiveSubView]
      : effectiveTab === 'land'
      ? 'Đất & Ranh giới'
      : effectiveTab === 'rooms'
      ? 'Phòng & Hình dạng'
      : effectiveTab === 'walls'
      ? 'Tường & Kết cấu'
      : effectiveTab === 'build'
      ? 'Kiến trúc & MEP'
      : effectiveTab === 'interior'
      ? 'Nội thất & Đồ'
      : 'Vật liệu & Sơn';

    const groupedWallMats = useMemo(() => {
      const m = new Map<string, typeof WALL_MATERIALS>();
      for (const x of WALL_MATERIALS) {
        const list = m.get(x.group) || [];
        list.push(x);
        m.set(x.group, list);
      }
      return Array.from(m.entries());
    }, []);

    const groupedFloorMats = useMemo(() => {
      const m = new Map<string, typeof FLOOR_MATERIALS>();
      for (const x of FLOOR_MATERIALS) {
        const list = m.get(x.group) || [];
        list.push(x);
        m.set(x.group, list);
      }
      return Array.from(m.entries());
    }, []);

    return (
      <aside className="w-[min(86vw,304px)] lg:w-[288px] h-full shrink-0 border-r border-[#E2E6EC] bg-white flex flex-col overflow-hidden">
        {/* Top Back Header (Home Designer 3D style!) */}
        <div className="px-3 pt-2.5 pb-1.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              if (effectiveSubView) setSubView(null);
              if (deferredQuery) setQuery('');
            }}
            className="flex items-center gap-1 text-[14px] font-semibold text-[#171E29] min-w-0 hover:text-[#1E5EFF]"
          >
            {effectiveSubView && <ChevronLeft className="w-4 h-4 shrink-0" />}
            <span className="truncate">{headerTitle}</span>
          </button>
          {onCloseMobile && (
            <button type="button" onClick={onCloseMobile} className="lg:hidden p-1 rounded-md text-[#64748B] hover:bg-[#F1F3F6]">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* 6-step Building Rhythm Tabs (Planner 5D: Land -> Room -> Wall -> Arch -> Objects -> Paint) */}
        <div className="grid grid-cols-6 border-b border-[#E2E6EC]">
          {(
            [
              { id: 'land', icon: Trees, label: 'Đất' },
              { id: 'rooms', icon: LayoutGrid, label: 'Phòng' },
              { id: 'walls', icon: Columns3, label: 'Tường' },
              { id: 'build', icon: Home, label: 'Kiến trúc' },
              { id: 'interior', icon: Sofa, label: 'Đồ' },
              { id: 'paint', icon: Palette, label: 'Sơn' },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = effectiveTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => switchMainTab(t.id)}
                title={t.label}
                className={`flex flex-col items-center justify-center gap-0.5 py-2 border-b-[2.5px] transition-colors ${
                  active
                    ? 'border-[#1E5EFF] text-[#1E5EFF]'
                    : 'border-transparent text-[#64748B] hover:text-[#171E29]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="text-[8.5px] font-semibold truncate max-w-full px-0.5">{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Compact Quick Search + Recent history toggle */}
        <div className="px-2.5 py-2 border-b border-[#F1F5F9] space-y-1.5">
          <div className="flex items-center gap-1.5">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (showRecent) setShowRecent(false);
                }}
                placeholder="Tìm cấu kiện, cửa, thang, MEP..."
                className="w-full rounded-lg border border-[#E2E6EC] bg-[#F8FAFC] pl-8 pr-7 py-1.5 text-xs focus:bg-white focus:border-[#1E5EFF] focus:outline-none"
              />
              {query && (
                <button type="button" onClick={() => setQuery('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#171E29]">
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowRecent((v) => !v)}
              title="Lịch sử dùng gần đây"
              className={`shrink-0 p-1.5 rounded-lg border transition-colors ${
                showRecent
                  ? 'border-[#1E5EFF] bg-[#1E5EFF]/10 text-[#1E5EFF]'
                  : 'border-[#E2E6EC] bg-[#F8FAFC] text-[#64748B] hover:text-[#171E29]'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
            </button>
          </div>
          {pendingPlaceKind && (
            <div className="flex items-center justify-between gap-2 rounded-lg bg-[#1E5EFF]/10 border border-[#1E5EFF]/30 px-2 py-1 text-[10px] text-[#1E5EFF]">
              <span className="truncate font-semibold">
                Chế độ đặt theo con trỏ — Bấm lên 2D/3D (Esc hủy)
              </span>
              <button
                type="button"
                onClick={() => onPickPendingPlace?.(null)}
                className="font-bold hover:underline shrink-0"
              >
                Hủy
              </button>
            </div>
          )}
        </div>

        {/* BODY */}
        <div className="flex-1 overflow-y-auto studio-scroll">
          {/* RECENT HISTORY 2-COLUMN GRID */}
          {showRecent && !deferredQuery.trim() ? (
            <div className="p-2.5 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#334155]">
                <span>Dùng gần đây</span>
                <button type="button" onClick={() => setShowRecent(false)} className="text-[10px] text-[#1E5EFF] hover:underline">Đóng</button>
              </div>
              {recentKinds.length === 0 ? (
                <div className="text-center text-xs text-[#64748B] py-8">Chưa có vật thể nào được đặt gần đây.</div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {recentKinds.map((rk) => {
                    const it = FURNITURE_CATALOG.find((x) => x.kind === rk);
                    if (!it) return null;
                    return <VisualCard key={it.kind} item={it} onAdd={handleAdd} active={pendingPlaceKind === it.kind} />;
                  })}
                </div>
              )}
            </div>
          ) : deferredQuery.trim() ? (
            <div className="p-2.5">
              {searchResults.length === 0 ? (
                <div className="text-center text-xs text-[#64748B] py-8">Không tìm thấy cấu kiện nào.</div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {searchResults.map((it) => (
                    <VisualCard key={it.kind} item={it} onAdd={handleAdd} active={pendingPlaceKind === it.kind} />
                  ))}
                </div>
              )}
            </div>
          ) : effectiveSubView === null ? (
            <>
              {/* TAB 1: ROOMS (2-column isometric shape presets right away!) */}
              {effectiveTab === 'rooms' && (
                <div className="p-2.5 space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    {ROOM_PRESETS.map((rp) => (
                      <button
                        key={rp.id}
                        type="button"
                        onClick={() => {
                          onAddRoomPreset?.(rp.id);
                          onCloseMobile?.();
                        }}
                        className="flex flex-col items-center rounded-xl border border-[#E5E9F0] bg-white p-2.5 hover:border-[#1E5EFF] hover:shadow-sm transition-all"
                      >
                        <RoomShapeThumb id={rp.id} />
                        <span className="mt-1.5 text-[11px] font-semibold text-[#171E29]">{rp.name}</span>
                        <span className="text-[9.5px] font-mono-num text-[#94A3B8]">{rp.size}</span>
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onStartTool?.('merge_rooms');
                        onCloseMobile?.();
                      }}
                      className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-2 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 transition-colors"
                    >
                      Gộp phòng
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onStartTool?.('split_room');
                        onCloseMobile?.();
                      }}
                      className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 transition-colors"
                    >
                      Chia đôi phòng
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSubView('materials')}
                    className="w-full flex items-center justify-between rounded-xl border border-[#E2E6EC] bg-[#F8FAFC] px-3 py-2.5 hover:border-[#1E5EFF] transition-colors"
                  >
                    <span className="flex items-center gap-2 text-xs font-semibold text-[#171E29]">
                      <Palette className="w-4 h-4 text-[#1E5EFF]" /> Đổi vật liệu nền & tường
                    </span>
                    <ChevronRight className="w-4 h-4 text-[#94A3B8]" />
                  </button>
                </div>
              )}

              {/* TAB 0: LAND (Ranh đất, sân vườn, mẫu khu đất) */}
              {effectiveTab === 'land' && (
                <div className="p-2.5 space-y-2">
                  <button
                    type="button"
                    onClick={() => onToggleLandBoundary?.()}
                    className={`w-full flex items-center justify-between rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors ${
                      showLandBoundary
                        ? 'border-lime-500 bg-lime-50 text-lime-900'
                        : 'border-[#E2E6EC] bg-[#F8FAFC] text-[#171E29] hover:border-lime-400'
                    }`}
                  >
                    <span>Đường ranh đất nét đứt</span>
                    <span className="text-[10px] font-bold">{showLandBoundary ? 'HIỆN' : 'ẨN'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onStartTool?.('fence');
                      onCloseMobile?.();
                    }}
                    className="w-full rounded-xl border border-[#E2E6EC] bg-white px-3 py-2 text-left text-xs font-semibold text-[#171E29] hover:border-[#1E5EFF]"
                  >
                    Vẽ tường rào ranh đất
                  </button>
                  <CategoryRow icon={Trees} label="Cây cối & Thực vật" onClick={() => setSubView('plants')} />
                  <CategoryRow icon={Waves} label="Suối, Rãnh & Hồ bơi" onClick={() => setSubView('plants')} />
                  <CategoryRow icon={Car} label="Ga-ra & Phương tiện" onClick={() => setSubView('garage')} />
                  <CategoryRow icon={LayoutTemplate} label="Mẫu nhà hoàn chỉnh" count={`${PLAN_TEMPLATES.length}`} onClick={() => setSubView('templates')} />
                </div>
              )}

              {/* TAB 2: WALLS (Dựng tường, vách, cột, dầm) */}
              {effectiveTab === 'walls' && (
                <div className="p-2.5 space-y-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onStartTool?.('wall');
                      onCloseMobile?.();
                    }}
                    className="w-full rounded-xl border border-[#1E5EFF]/40 bg-[#1E5EFF]/8 px-3 py-2.5 text-left text-xs font-semibold text-[#1E5EFF] hover:bg-[#1E5EFF]/15"
                  >
                    + Vẽ tường chịu lực (bắt điểm & polar)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onStartTool?.('partition');
                      onCloseMobile?.();
                    }}
                    className="w-full rounded-xl border border-[#E2E6EC] bg-white px-3 py-2 text-left text-xs font-semibold text-[#171E29] hover:border-[#1E5EFF]"
                  >
                    + Vẽ vách ngăn nội bộ
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onStartTool?.('dimension');
                      onCloseMobile?.();
                    }}
                    className="w-full rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-left text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                  >
                    + Vẽ đường Dim đo / điều khiển
                  </button>
                  <CategoryRow icon={Columns3} label="Cột, Dầm & Lỗ trống" onClick={() => setSubView('structure')} />
                  {onAutoGenerateColumns && (
                    <button
                      type="button"
                      onClick={() => {
                        onAutoGenerateColumns();
                        onCloseMobile?.();
                      }}
                      className="w-full rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-900 hover:bg-indigo-100"
                    >
                      Tự sinh cột góc L / T / X
                    </button>
                  )}
                </div>
              )}

              {/* TAB 3: ARCHITECTURE (Doors, Windows, Stairs, Roof, Foundation, MEP) */}
              {effectiveTab === 'build' && (
                <div className="p-1.5">
                  <CategoryRow icon={Grid2x2} label="Cửa sổ" count="5" onClick={() => setSubView('windows')} />
                  <CategoryRow icon={DoorOpen} label="Cửa đi & Vách kính" count="10" onClick={() => setSubView('doors')} />
                  <CategoryRow icon={LayersIcon} label="Cầu thang" count="6" onClick={() => setSubView('stairs')} />
                  <CategoryRow icon={Columns3} label="Cột, Dầm & Lỗ trống" onClick={() => setSubView('structure')} />
                  <CategoryRow icon={Home} label="Mái nhà" count="5" onClick={() => setSubView('roofs')} />
                  <CategoryRow icon={Shovel} label="Móng & Đào hố" count="5" onClick={() => setSubView('foundations')} />
                  <CategoryRow icon={Cable} label="Điện & Nước (MEP)" count="8" onClick={() => setSubView('mep')} />
                  <CategoryRow icon={Scissors} label="Hoàn thiện & Lan can" onClick={() => setSubView('finishing')} />
                </div>
              )}

              {/* TAB 4: OBJECTS / INTERIOR */}
              {effectiveTab === 'interior' && (
                <div className="p-2 space-y-2">
                  {onOpenGithubModal && (
                    <button
                      type="button"
                      onClick={() => onOpenGithubModal()}
                      className="w-full rounded-xl border border-[#1E5EFF]/40 bg-[#1E5EFF]/8 px-3 py-2 text-left text-xs font-semibold text-[#1E5EFF] hover:bg-[#1E5EFF]/15 flex items-center justify-between"
                    >
                      <span>Kho mô hình 3D GitHub</span>
                      <span className="text-[10px] font-bold">+ Nạp</span>
                    </button>
                  )}
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: 'kitchen', icon: UtensilsCrossed, label: 'Bếp & Ăn' },
                        { id: 'living', icon: Armchair, label: 'Phòng khách' },
                        { id: 'bedroom', icon: BedDouble, label: 'Phòng ngủ' },
                        { id: 'bathroom', icon: Bath, label: 'WC & Tắm' },
                        { id: 'office', icon: Briefcase, label: 'Làm việc' },
                        { id: 'glb', icon: Box, label: `GLB (${BUILTIN_GLB_MODELS.length})` },
                        { id: 'plants', icon: Trees, label: 'Cây xanh' },
                        { id: 'garage', icon: Car, label: 'Ga-ra & Xe' },
                      ] as const
                    ).map((cat) => {
                      const Icon = cat.icon;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setSubView(cat.id)}
                          className="flex flex-col items-center justify-center gap-1 rounded-xl border border-[#E5E9F0] bg-[#F8FAFC] p-2.5 text-center hover:border-[#1E5EFF] hover:bg-white transition-colors"
                        >
                          <Icon className="w-4 h-4 text-[#1E5EFF]" />
                          <span className="text-[10.5px] font-semibold text-[#171E29] leading-tight">
                            {cat.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* TAB 5: PAINT / MATERIALS */}
              {effectiveTab === 'paint' && (
                <div className="p-2.5 space-y-2">
                  <button
                    type="button"
                    onClick={() => {
                      onStartTool?.('paint');
                      onCloseMobile?.();
                    }}
                    className="w-full rounded-xl bg-[#1E5EFF] px-3 py-2 text-xs font-semibold text-white hover:bg-[#174CD6]"
                  >
                    Bật bút đổ màu trực tiếp
                  </button>
                  <CategoryRow icon={Palette} label="Vật liệu tường & sàn" count={`${WALL_MATERIALS.length + FLOOR_MATERIALS.length}`} onClick={() => setSubView('materials')} />
                </div>
              )}
            </>
          ) : effectiveSubView === 'windows' || effectiveSubView === 'doors' ? (
            <div className="p-2.5 space-y-2">
              {effectiveSubView === 'doors' && (
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => setOpeningGroup('all')}
                    className={`px-2 py-0.5 rounded text-[10px] font-medium ${openingGroup === 'all' ? 'bg-[#171E29] text-white' : 'bg-[#F1F3F6] text-[#475569]'}`}
                  >
                    Tất cả
                  </button>
                  {OPENING_GROUPS.filter((g) => g !== 'Cửa sổ').map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setOpeningGroup(g)}
                      className={`px-2 py-0.5 rounded text-[10px] font-medium ${openingGroup === g ? 'bg-[#171E29] text-white' : 'bg-[#F1F3F6] text-[#475569]'}`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                {openingList.map((def) => {
                  const active = activeOpeningKind === def.kind && (tool === 'door' || tool === 'window');
                  return (
                    <button
                      key={def.kind}
                      type="button"
                      onClick={() => {
                        onSelectOpeningKind(def.kind, def.isWindow ? 'window' : 'door');
                        onCloseMobile?.();
                      }}
                      className={`flex flex-col items-center rounded-xl border p-2.5 text-center transition-all ${
                        active ? 'border-[#1E5EFF] bg-[#1E5EFF]/6 shadow-xs' : 'border-[#E5E9F0] bg-white hover:border-[#94A3B8]'
                      }`}
                    >
                      <div
                        className="w-12 h-12 rounded-md border-[3px] flex items-center justify-center"
                        style={{ borderColor: def.frameColor, backgroundColor: def.leafColor }}
                      >
                        {(def.isWindow || def.kind.includes('glass') || def.kind.includes('alu')) && (
                          <div className="w-[2px] h-full opacity-75" style={{ backgroundColor: def.frameColor }} />
                        )}
                      </div>
                      <span className="mt-1.5 text-[10.5px] font-semibold text-[#171E29] line-clamp-1">{def.name}</span>
                      <span className="font-mono-num text-[9px] text-[#94A3B8]">{def.width.toFixed(2)}×{def.height.toFixed(2)}m</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : effectiveSubView === 'roofs' ? (
            <div className="p-2.5 grid grid-cols-2 gap-2">
              {(Object.keys(ROOF_DEFS) as RoofKind[]).map((rk) => {
                const def = ROOF_DEFS[rk];
                return (
                  <button
                    key={rk}
                    type="button"
                    onClick={() => {
                      onStartRoof?.(rk);
                      onCloseMobile?.();
                    }}
                    className="flex flex-col items-center rounded-xl border border-[#E5E9F0] bg-white p-2.5 text-center hover:border-[#1E5EFF] hover:shadow-sm"
                  >
                    <svg viewBox="0 0 64 44" className="w-14 h-10">
                      {rk === 'flat_concrete' ? (
                        <rect x="8" y="18" width="48" height="14" rx="2" fill={def.primaryColor} stroke={def.secondaryColor} strokeWidth="2" />
                      ) : rk === 'metal_shed' ? (
                        <polygon points="8,28 56,14 56,22 8,34" fill={def.primaryColor} stroke={def.secondaryColor} strokeWidth="1.5" />
                      ) : (
                        <polygon points="6,30 32,10 58,30" fill={def.primaryColor} stroke={def.secondaryColor} strokeWidth="1.8" />
                      )}
                    </svg>
                    <span className="mt-1 text-[10.5px] font-semibold text-[#171E29] leading-tight">{def.name}</span>
                  </button>
                );
              })}
            </div>
          ) : effectiveSubView === 'foundations' ? (
            <div className="p-2.5 grid grid-cols-2 gap-2">
              {(Object.keys(FOUNDATION_DEFS) as FoundationKind[]).map((fk) => {
                const def = FOUNDATION_DEFS[fk];
                return (
                  <button
                    key={fk}
                    type="button"
                    onClick={() => {
                      onStartFoundation?.(fk);
                      onCloseMobile?.();
                    }}
                    className="flex flex-col items-center rounded-xl border border-[#E5E9F0] bg-white p-2.5 text-center hover:border-amber-500 hover:shadow-sm"
                  >
                    <svg viewBox="0 0 64 44" className="w-14 h-10">
                      {def.isLinear ? (
                        <rect x="6" y="20" width="52" height="14" fill="#94A3B8" stroke="#475569" strokeWidth="1.8" />
                      ) : fk === 'pile_cap' ? (
                        <>
                          <rect x="14" y="12" width="36" height="12" fill="#94A3B8" stroke="#475569" strokeWidth="1.5" />
                          <rect x="19" y="24" width="6" height="16" fill="#64748B" />
                          <rect x="39" y="24" width="6" height="16" fill="#64748B" />
                        </>
                      ) : (
                        <>
                          <rect x="25" y="8" width="14" height="14" fill="#64748B" />
                          <polygon points="10,36 22,22 42,22 54,36" fill="#94A3B8" stroke="#475569" strokeWidth="1.5" />
                        </>
                      )}
                    </svg>
                    <span className="mt-1 text-[10.5px] font-semibold text-[#171E29] leading-tight">{def.short}</span>
                    <span className="text-[9px] text-[#64748B] line-clamp-1">{def.width}m</span>
                  </button>
                );
              })}
            </div>
          ) : effectiveSubView === 'mep' ? (
            <div className="p-2.5 space-y-3">
              <div>
                <div className="text-[10.5px] font-semibold text-[#475569] uppercase tracking-wide mb-1.5">
                  Nguồn đầu (1-click đặt)
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {MEP_QUICK_DEVICES.filter((d) => d.role === 'source').map((d) => (
                    <button
                      key={d.kind}
                      type="button"
                      onClick={() => {
                        if (onQuickMepPlace) onQuickMepPlace(d.kind, d.system, d.host);
                        else handleAdd(d.kind);
                        onCloseMobile?.();
                      }}
                      className="flex flex-col items-center rounded-xl border border-sky-200 bg-sky-50/60 p-2 hover:border-[#1E5EFF] text-center"
                    >
                      <span className="w-3 h-3 rounded-full mb-1" style={{ backgroundColor: MEP_SYSTEM_DEFS[d.system].color }} />
                      <span className="text-[10.5px] font-semibold text-[#171E29] leading-tight">{d.name}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-[10.5px] font-semibold text-[#475569] uppercase tracking-wide mb-1.5">
                  Thiết bị đầu cuối
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {MEP_QUICK_DEVICES.filter((d) => d.role === 'terminal').map((d) => (
                    <button
                      key={d.kind}
                      type="button"
                      onClick={() => {
                        if (onQuickMepPlace) onQuickMepPlace(d.kind, d.system, d.host);
                        else handleAdd(d.kind);
                        onCloseMobile?.();
                      }}
                      className="flex flex-col items-center rounded-xl border border-[#E5E9F0] bg-white p-2 hover:border-[#1E5EFF] text-center"
                    >
                      <span className="w-3 h-3 rounded-full mb-1" style={{ backgroundColor: MEP_SYSTEM_DEFS[d.system].color }} />
                      <span className="text-[10.5px] font-semibold text-[#171E29] leading-tight">{d.name}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-[10.5px] font-semibold text-[#0369A1] uppercase tracking-wide mb-1.5">
                  Suối, rãnh & cống thoát nước
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {(Object.keys(DRAINAGE_STREAM_DEFS) as DrainageStreamKind[]).map((sk) => {
                    const def = DRAINAGE_STREAM_DEFS[sk];
                    return (
                      <button
                        key={sk}
                        type="button"
                        onClick={() => {
                          onStartDrainStream?.(sk);
                          onCloseMobile?.();
                        }}
                        className="flex items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50/50 px-2.5 py-2 hover:border-[#0284C7] text-left"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-3.5 h-3.5 rounded shrink-0 border border-black/15" style={{ backgroundColor: def.waterColor }} />
                          <span className="text-[11px] font-semibold text-[#171E29] truncate">{def.name}</span>
                        </div>
                        <span className="font-mono-num text-[9.5px] text-[#0369A1] shrink-0">R={def.width}m</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#F1F5F9]">
                {itemsByCats(['mep']).map((it) => (
                  <VisualCard key={it.kind} item={it} onAdd={handleAdd} active={pendingPlaceKind === it.kind} />
                ))}
              </div>
            </div>
          ) : effectiveSubView === 'materials' ? (
            <div className="p-2.5 space-y-2.5">
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#F1F3F6] p-0.5">
                <button type="button" onClick={() => setMatSub('wall')} className={`py-1 rounded-md text-xs font-medium ${matSub === 'wall' ? 'bg-white text-[#171E29] shadow-sm' : 'text-[#556274]'}`}>
                  Tường & vách
                </button>
                <button type="button" onClick={() => setMatSub('floor')} className={`py-1 rounded-md text-xs font-medium ${matSub === 'floor' ? 'bg-white text-[#171E29] shadow-sm' : 'text-[#556274]'}`}>
                  Sàn & cảnh quan
                </button>
              </div>
              <p className="text-[10px] text-[#64748B]">
                {selection?.type === 'wall'
                  ? 'Đang chọn tường: bấm để áp vật liệu riêng.'
                  : selection?.type === 'room'
                  ? 'Đang chọn phòng: bấm để lát sàn phòng.'
                  : 'Hoặc dùng Đổ màu (B) để tô trực tiếp.'}
              </p>
              {(matSub === 'wall' ? groupedWallMats : groupedFloorMats).map(([grp, mats]) => (
                <div key={grp} className="space-y-1">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-[#94A3B8]">{grp}</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {mats.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => (matSub === 'wall' ? onApplyWallMaterial(m.id as WallMaterialId, m.color) : onApplyFloorMaterial(m.id as FloorMaterialId, m.color))}
                        className="flex flex-col rounded-lg border border-[#E5E9F0] p-1.5 text-left hover:border-[#1E5EFF]"
                      >
                        <span className="h-7 w-full rounded border border-black/10" style={{ backgroundColor: m.color }} />
                        <span className="mt-1 text-[10px] font-semibold text-[#171E29] truncate">{m.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : effectiveSubView === 'glb' ? (
            <div className="p-2.5 space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#171E29]">Mô hình 3D thật ({BUILTIN_GLB_MODELS.length})</span>
                  <span className="text-[9.5px] text-[#1E5EFF] font-medium">Tải khi đặt</span>
                </div>
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-[9.5px] text-amber-800 flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
                  <span>File chỉ tải khi đặt vào cảnh. Mẫu &gt; {ASSET_SIZE_WARN_MB} MB có thể tốn RAM/dữ liệu trên điện thoại.</span>
                </div>
                <div className="space-y-1.5">
                  {BUILTIN_GLB_MODELS.map((m) => {
                    const heavy = isHeavyGlbSize(m.sizeMb);
                    const veryHeavy = isVeryHeavyGlbSize(m.sizeMb);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          onAddBuiltinGlb?.(m);
                          onCloseMobile?.();
                        }}
                        className={`w-full flex items-center justify-between gap-2 rounded-xl border bg-white px-2.5 py-2 text-left hover:border-[#1E5EFF] ${
                          veryHeavy ? 'border-amber-300' : 'border-[#E5E9F0]'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] font-semibold text-[#171E29] truncate">{m.name}</div>
                          <div className="flex items-center flex-wrap gap-1 mt-0.5">
                            <span className="font-mono-num text-[9px] text-[#64748B]">{m.group}</span>
                            <span
                              className={`font-mono-num text-[9px] px-1.5 py-0.5 rounded font-semibold ${
                                veryHeavy
                                  ? 'bg-red-50 text-red-700 border border-red-200'
                                  : heavy
                                    ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                    : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              }`}
                            >
                              {m.sizeMb}
                            </span>
                            {heavy && (
                              <span
                                className={`inline-flex items-center gap-0.5 text-[8.5px] font-medium px-1.5 py-0.5 rounded ${
                                  veryHeavy ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700'
                                }`}
                              >
                                <AlertTriangle className="w-2.5 h-2.5" />
                                {veryHeavy ? 'Rất nặng' : 'Nặng · Mobile'}
                              </span>
                            )}
                          </div>
                        </div>
                        <span className="shrink-0 rounded-md bg-[#1E5EFF] px-2 py-1 text-[10px] font-semibold text-white">Đặt</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="rounded-xl border border-[#DCE1E8] bg-[#F8FAFC] p-2.5 space-y-2">
                {onOpenGithubModal && (
                  <button
                    type="button"
                    onClick={onOpenGithubModal}
                    className="w-full flex items-center justify-center gap-1.5 rounded-lg bg-[#1E5EFF] py-2 text-xs font-semibold text-white hover:bg-[#174CD6]"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> Duyệt kho mô hình GitHub
                  </button>
                )}
                <input ref={fileInputRef} type="file" accept=".glb,.gltf" onChange={handleGlbFileChange} className="hidden" />
                <button type="button" disabled={glbBusy} onClick={() => fileInputRef.current?.click()} className="w-full flex items-center justify-center gap-1.5 rounded-lg bg-[#171E29] py-2 text-xs font-medium text-white">
                  <Upload className="w-3.5 h-3.5" /> {glbBusy ? 'Đang xử lý...' : 'Tải tệp .glb từ máy'}
                </button>
                <form onSubmit={handleGlbUrlSubmit} className="space-y-1.5">
                  <input type="text" value={glbName} onChange={(e) => setGlbName(e.target.value)} placeholder="Tên mô hình" className="w-full rounded border border-[#DCE1E8] px-2 py-1 text-[11px]" />
                  <input type="url" value={glbUrl} onChange={(e) => setGlbUrl(e.target.value)} placeholder="https://.../model.glb" className="w-full rounded border border-[#DCE1E8] px-2 py-1 text-[11px]" />
                  <button type="submit" disabled={glbBusy || !glbUrl.trim()} className="w-full rounded-lg border border-[#171E29] py-1 text-[11px] font-medium disabled:opacity-40">Tải từ URL</button>
                </form>
                {glbMsg && (
                  <div className={`text-[10px] rounded px-2 py-1 ${glbMsg.kind === 'ok' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'}`}>{glbMsg.text}</div>
                )}
              </div>
              {customModels.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-[#334155]">Đã nhập ({customModels.length})</div>
                  {customModels.map((m) => {
                    const mb = m.sizeBytes / (1024 * 1024);
                    const isHeavy = mb > ASSET_SIZE_WARN_MB;
                    return (
                      <div key={m.id} className="flex items-center justify-between gap-2 rounded-lg border border-[#E2E6EC] p-2">
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] font-medium truncate">{m.name}</div>
                          <div className="flex items-center gap-1 mt-0.5">
                            <span className={`font-mono-num text-[9px] ${isHeavy ? 'text-amber-700 font-semibold' : 'text-[#94A3B8]'}`}>
                              {mb.toFixed(1)} MB
                            </span>
                            {isHeavy && (
                              <span className="inline-flex items-center gap-0.5 text-[8.5px] text-amber-700 bg-amber-50 px-1 rounded">
                                <AlertTriangle className="w-2.5 h-2.5" /> Nặng
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <button type="button" onClick={() => onAddCustomModel(m)} className="px-2 py-0.5 rounded bg-[#1E5EFF] text-white text-[10px]">Đặt</button>
                          <button type="button" onClick={() => onDeleteCustomModel(m.id)} className="p-1 text-[#94A3B8] hover:text-red-600"><Trash2 className="w-3.5 h-3.5" /></button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              <div className="space-y-1 pt-2 border-t border-[#E2E6EC]">
                {VERIFIED_GITHUB_GLB_SOURCES.map((s) => (
                  <a key={s.url} href={s.url} target="_blank" rel="noreferrer" className="flex items-center justify-between text-[10.5px] text-[#1E5EFF] hover:underline">
                    <span className="truncate">{s.name}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                ))}
              </div>
            </div>
          ) : effectiveSubView === 'templates' ? (
            <div className="p-2.5 space-y-2">
              {PLAN_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    onLoadTemplate(tpl.id);
                    onCloseMobile?.();
                  }}
                  className="w-full rounded-xl border border-[#E5E9F0] p-3 text-left hover:border-[#1E5EFF]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#171E29]">{tpl.name}</span>
                    <span className="font-mono-num text-[10px] text-[#1E5EFF]">{tpl.areaLabel}</span>
                  </div>
                  <p className="mt-1 text-[10px] text-[#64748B] line-clamp-2">{tpl.description}</p>
                </button>
              ))}
            </div>
          ) : (
            <div className="p-2.5 space-y-2">
              {effectiveSubView === 'structure' && onAutoGenerateColumns && (
                <button
                  type="button"
                  onClick={() => {
                    onAutoGenerateColumns();
                    onCloseMobile?.();
                  }}
                  className="w-full rounded-xl bg-[#1E5EFF] px-3 py-2 text-[11.5px] font-semibold text-white hover:bg-[#174CD6] transition-colors"
                >
                  Tự sinh cột ôm mí tường (L/T/X)
                </button>
              )}
              <div className="grid grid-cols-2 gap-2">
              {itemsByCats(
                effectiveSubView === 'stairs'
                  ? ['stairs']
                  : effectiveSubView === 'structure'
                  ? ['structure']
                  : effectiveSubView === 'finishing'
                  ? ['finishing']
                  : effectiveSubView === 'bedroom'
                  ? ['bedroom']
                  : effectiveSubView === 'living'
                  ? ['living']
                  : effectiveSubView === 'bathroom'
                  ? ['bathroom']
                  : effectiveSubView === 'kitchen'
                  ? ['kitchen']
                  : effectiveSubView === 'office'
                  ? ['office']
                  : effectiveSubView === 'garage'
                  ? ['landscape']
                  : ['landscape']
              )
                .filter((it) => {
                  if (effectiveSubView === 'garage') {
                    return ['car_sedan', 'car_suv', 'motorbike', 'bicycle', 'gazebo', 'pergola'].includes(it.kind);
                  }
                  if (effectiveSubView === 'plants') {
                    return !['car_sedan', 'car_suv', 'motorbike', 'bicycle'].includes(it.kind);
                  }
                  return true;
                })
                .map((it) => (
                  <VisualCard key={it.kind} item={it} onAdd={handleAdd} active={pendingPlaceKind === it.kind} />
                ))}
              </div>
            </div>
          )}
        </div>
      </aside>
    );
  }
);
CatalogPanel.displayName = 'CatalogPanel';

// Small inline stair icon matching Home Designer 3D's clean silhouette
const LayersIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M4 18h4v-4h4v-4h4V6h4" />
    <path d="M4 20h16" />
  </svg>
);
