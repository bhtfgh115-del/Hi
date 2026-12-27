import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ConstructionPhase,
  CustomModelAsset,
  DimMode,
  DrainageStreamKind,
  DrawContinuity,
  EnvironmentOptions,
  FloorLevel,
  FloorMaterialId,
  FloorPlan,
  FoundationKind,
  FurnitureItem,
  FurnitureKind,
  getPlanLevels,
  GizmoMode,
  LightingPreset,
  MepHostSurface,
  MepSystem,
  OpeningKind,
  RenderStyle,
  RoofKind,
  RoomZone,
  SelectionTarget,
  ToolMode,
  ViewMode,
  Wall,
  WallCutMode,
  WallMaterialId,
} from './types/plan';
import { FLOOR_MATERIALS, getCatalogItem, PHASE_LABELS, WALL_MATERIALS } from './data/catalog';
import { clonePlan, PLAN_TEMPLATES } from './data/templates';
import {
  computePlanBounds,
  computePlanStats,
  generateAutoColumnsForLevel,
  getRoomArea,
  getRoomCentroid,
  mergeRoomsIntoPolygon,
  splitWallAtPoint,
  uid,
  wallAngle,
  wallLength,
} from './utils/geometry';
import { detectPlanClashes } from './utils/clashDetection';
import { defaultSnapController } from './engine/snapEngine';
import {
  solveDimensionConstraint,
  solveWallLengthConstraint,
  solveWallThicknessChange,
} from './engine/constraintSolver';
import { DimEditModal, DimEditRequest } from './components/DimEditModal';
import { PlannerRightRail } from './components/PlannerRightRail';
import { MultiSelectBar } from './components/MultiSelectBar';
import {
  AlignMode,
  alignFurnitureItems,
  DistributeAxis,
  distributeFurnitureItems,
  nudgeFurnitureItems,
} from './engine/bimEngine';
import { BuiltinGlbDef, deleteCustomModel, listCustomModels, saveCustomModel } from './three/customModels';
import {
  autoRouteDrainagePath,
  autoRouteMepPath,
  DRAINAGE_STREAM_DEFS,
  FOUNDATION_DEFS,
  generateAutoFoundations,
  generateAutoRoof,
  MEP_HOST_DEFS,
  MEP_QUICK_DEVICES,
  MEP_SYSTEM_DEFS,
  ROOF_DEFS,
} from './three/architecturalSystems';
import { Canvas2D } from './components/Canvas2D';
import { Viewport3D } from './components/Viewport3D';
import { CatalogMainTab, CatalogPanel, CatalogSubView, RoomShapePreset } from './components/CatalogPanel';
import { InspectorPanel } from './components/InspectorPanel';
import { SvgLayerStudio } from './components/SvgLayerStudio';
import { ProjectsModal } from './components/ProjectsModal';
import { GithubModelBrowserModal } from './components/GithubModelBrowserModal';
import { loadRecentCatalogKinds, recordRecentCatalogKind } from './engine/placementEngine';
import {
  AlertTriangle,
  Box,
  Cable,
  ChevronDown,
  ChevronUp,
  Columns2,
  Columns3,
  Copy,
  DoorOpen,
  Droplets,
  Eraser,
  Fence,
  FolderOpen,
  Footprints,
  GitMerge,
  Grid2x2,
  Home,
  Layers,
  Link2,
  Magnet,
  Minus,
  MoreHorizontal,
  MousePointer2,
  PaintBucket,
  PanelLeftOpen,
  PanelRightOpen,
  PanelTopClose,
  PanelTopOpen,
  PenLine,
  Plus,
  Redo2,
  Repeat,
  Ruler,
  Save,
  Scissors,
  Shovel,
  SlidersHorizontal,
  Sofa,
  SplitSquareHorizontal,
  Square,
  Trash2,
  Undo2,
  Wand2,
  Waves,
} from 'lucide-react';

const STORAGE_KEY = 'homeplan3d_projects_v1';

function loadInitialProjects(): FloorPlan[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as FloorPlan[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return [PLAN_TEMPLATES[0].create()];
}

export default function App() {
  const [initialProjects] = useState<FloorPlan[]>(loadInitialProjects);
  const [projects, setProjects] = useState<FloorPlan[]>(initialProjects);
  const [activeId, setActiveId] = useState<string>(initialProjects[0].id);
  const [plan, setPlan] = useState<FloorPlan>(initialProjects[0]);
  const [historyPast, setHistoryPast] = useState<FloorPlan[]>([]);
  const [historyFuture, setHistoryFuture] = useState<FloorPlan[]>([]);

  const [viewMode, setViewMode] = useState<ViewMode>('2d');
  const [tool, setTool] = useState<ToolMode>('select');
  const [gizmoMode, setGizmoMode] = useState<GizmoMode>('translate');
  const [paintConfig, setPaintConfig] = useState<{ wallMat: WallMaterialId; floorMat: FloorMaterialId; color: string }>({
    wallMat: 'plaster_cream',
    floorMat: 'oak_wood',
    color: '#ECE5D6',
  });
  const [phase, setPhase] = useState<ConstructionPhase>('all');
  const [activeLevel, setActiveLevel] = useState<number>(0);
  const [showAllLevels, setShowAllLevels] = useState<boolean>(true);
  const [renderStyle, setRenderStyle] = useState<RenderStyle>('realistic');
  const [customModels, setCustomModels] = useState<CustomModelAsset[]>([]);
  const [clashOpen, setClashOpen] = useState<boolean>(false);
  const [activeOpeningKind, setActiveOpeningKind] = useState<OpeningKind>('door_single');
  const [dimMode, setDimMode] = useState<DimMode>(initialProjects[0].settings.autoDimMode || 'outer');
  const [activeMepSystem, setActiveMepSystem] = useState<MepSystem>('water_cold');
  const [activeMepHost, setActiveMepHost] = useState<MepHostSurface>('wall');
  const [activeMepElevation, setActiveMepElevation] = useState<number>(0.55);
  const [mepConnectFromId, setMepConnectFromId] = useState<string | null>(null);
  const [drawContinuity, setDrawContinuity] = useState<DrawContinuity>('single');
  const [activeStreamKind, setActiveStreamKind] = useState<DrainageStreamKind>('stream');
  const [mergeRoomIds, setMergeRoomIds] = useState<string[]>([]);
  const [mepBarOpen, setMepBarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [roomSelectMode, setRoomSelectMode] = useState<'both' | 'floor'>('both');
  const [activeRoofKind, setActiveRoofKind] = useState<RoofKind>('tile_hip');
  const [activeFoundationKind, setActiveFoundationKind] = useState<FoundationKind>('isolated_pad');
  const [selection, setSelection] = useState<SelectionTarget>(null);
  const [multiSelectIds, setMultiSelectIds] = useState<string[]>([]);
  const [lighting, setLighting] = useState<LightingPreset>('day');
  const [wallCut, setWallCut] = useState<WallCutMode>('full');
  const [envOptions, setEnvOptions] = useState<EnvironmentOptions>({
    showSurroundings: true,
    showHouses: true,
    showRiverAndMountains: true,
    showTraffic: true,
  });

  // Auto-collapse side drawers on mobile phones so viewport is unobstructed
  const [leftOpen, setLeftOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [rightOpen, setRightOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1200 : true
  );
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [saveToast, setSaveToast] = useState(false);
  const [dimEditReq, setDimEditReq] = useState<DimEditRequest | null>(null);
  const [camHeadingDeg, setCamHeadingDeg] = useState(0);
  const [canvasPpm, setCanvasPpm] = useState(76);
  const [pendingPlaceKind, setPendingPlaceKind] = useState<FurnitureKind | null>(null);
  const [recentKinds, setRecentKinds] = useState<FurnitureKind[]>(() => loadRecentCatalogKinds());
  const [githubModalOpen, setGithubModalOpen] = useState(false);
  const [subBarOpen, setSubBarOpen] = useState(true);
  const [levelExtrasOpen, setLevelExtrasOpen] = useState(false);
  const [openToolGroup, setOpenToolGroup] = useState<string | null>(null);
  const [catalogNav, setCatalogNav] = useState<{
    tab: CatalogMainTab;
    subView?: CatalogSubView;
    nonce: number;
  } | null>(null);

  // Clear pending merge selections when switching away from merge_rooms
  useEffect(() => {
    if (tool !== 'merge_rooms') {
      setMergeRoomIds([]);
    }
  }, [tool]);

  // Load saved GLB/GLTF models from IndexedDB on mount
  useEffect(() => {
    listCustomModels().then(setCustomModels);
  }, []);

  const levels = useMemo(() => getPlanLevels(plan), [plan]);
  const clashes = useMemo(() => detectPlanClashes(plan), [plan]);
  const clashIds = useMemo(() => {
    const s = new Set<string>();
    for (const c of clashes) {
      for (const id of c.relatedIds) s.add(id);
    }
    return s;
  }, [clashes]);

  const planStats = useMemo(() => computePlanStats(plan), [plan]);

  const persistPlan = useCallback((next: FloorPlan) => {
    setProjects((prev) => {
      const exists = prev.some((p) => p.id === next.id);
      const updated = exists ? prev.map((p) => (p.id === next.id ? next : p)) : [next, ...prev];
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      } catch {
        // quota exceeded
      }
      return updated;
    });
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => persistPlan(plan), 600);
    return () => window.clearTimeout(t);
  }, [plan, persistPlan]);

  const planRef = useRef<FloorPlan>(plan);
  planRef.current = plan;

  const handlePreviewPlan = useCallback((updater: (prev: FloorPlan) => FloorPlan) => {
    setPlan((prev) => {
      const next = updater(prev);
      planRef.current = next;
      return next;
    });
  }, []);

  const handleCommitPlan = useCallback((updater: (prev: FloorPlan) => FloorPlan) => {
    const prev = planRef.current;
    const next = { ...updater(prev), updatedAt: Date.now() };
    setHistoryPast((past) => [...past.slice(-34), clonePlan(prev)]);
    setHistoryFuture([]);
    planRef.current = next;
    setPlan(next);
  }, []);

  const handleToggleSnapMagnet = useCallback(() => {
    const next = !planRef.current.settings.snapToWalls;
    defaultSnapController.enabled = next;
    handleCommitPlan((prev) => ({
      ...prev,
      settings: { ...prev.settings, snapToWalls: next, snapToGrid: next },
    }));
  }, [handleCommitPlan]);

  const handleToggleLandBoundary = useCallback(() => {
    handleCommitPlan((prev) => ({
      ...prev,
      settings: { ...prev.settings, showLandBoundary: !prev.settings.showLandBoundary },
    }));
  }, [handleCommitPlan]);

  const handleToggleWallVisibility = useCallback((wallId: string) => {
    handleCommitPlan((prev) => {
      const cur = new Set(prev.settings.hiddenWallIds || []);
      if (cur.has(wallId)) cur.delete(wallId);
      else cur.add(wallId);
      return {
        ...prev,
        settings: { ...prev.settings, hiddenWallIds: Array.from(cur) },
      };
    });
  }, [handleCommitPlan]);

  const handleChangeWallThickness = useCallback((wallId: string, nextThickness: number) => {
    handleCommitPlan((prev) => solveWallThicknessChange(prev, wallId, nextThickness).plan);
  }, [handleCommitPlan]);

  const handleOpenDimensionEdit = useCallback((dimId: string) => {
    const d = planRef.current.dimensions.find((x) => x.id === dimId);
    if (!d) return;
    setDimEditReq({
      kind: 'dimension',
      id: d.id,
      label: d.label || 'Đường Dim',
      currentMeters: Math.hypot(d.x2 - d.x1, d.y2 - d.y1),
      isDriving: Boolean(d.isDriving),
      anchorMode: d.anchorMode ?? 'keepA',
    });
  }, []);

  const handleApplyDimEdit = useCallback(
    (params: {
      kind: 'dimension' | 'wall';
      id: string;
      targetMeters: number;
      anchorMode: 'keepA' | 'keepB' | 'center';
      isDriving: boolean;
    }): string | null => {
      let failure: string | null = null;
      if (params.kind === 'dimension') {
        const res = solveDimensionConstraint(planRef.current, params.id, params.targetMeters, {
          anchorMode: params.anchorMode,
          forceDriving: params.isDriving,
        });
        if (!res.applied) {
          failure = res.reason || 'Không thể cập nhật đường Dim.';
          return failure;
        }
        handleCommitPlan((prev) => {
          const solved = solveDimensionConstraint(prev, params.id, params.targetMeters, {
            anchorMode: params.anchorMode,
            forceDriving: params.isDriving,
          });
          return solved.applied ? solved.plan : prev;
        });
        return null;
      }
      const res = solveWallLengthConstraint(planRef.current, params.id, params.targetMeters, params.anchorMode);
      if (!res.applied) {
        return res.reason || 'Không thể thay đổi chiều dài tường.';
      }
      handleCommitPlan((prev) => {
        const solved = solveWallLengthConstraint(prev, params.id, params.targetMeters, params.anchorMode);
        return solved.applied ? solved.plan : prev;
      });
      return null;
    },
    [handleCommitPlan]
  );

  const activeMultiSelectIds = useMemo(() => {
    const valid = new Set(plan.furniture.map((f) => f.id));
    return multiSelectIds.filter((id) => valid.has(id));
  }, [multiSelectIds, plan.furniture]);

  const handleToggleMultiSelect = useCallback((id: string) => {
    setMultiSelectIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      const base =
        prev.length === 0 && selection?.type === 'furniture' && selection.id !== id
          ? [selection.id]
          : prev;
      return [...base, id];
    });
  }, [selection]);

  const handleClearMultiSelect = useCallback(() => {
    setMultiSelectIds([]);
  }, []);

  const handleAlignMulti = useCallback(
    (mode: AlignMode) => {
      if (activeMultiSelectIds.length < 2) return;
      handleCommitPlan((prev) => alignFurnitureItems(prev, activeMultiSelectIds, mode).plan);
    },
    [activeMultiSelectIds, handleCommitPlan]
  );

  const handleDistributeMulti = useCallback(
    (axis: DistributeAxis) => {
      if (activeMultiSelectIds.length < 3) return;
      handleCommitPlan((prev) => distributeFurnitureItems(prev, activeMultiSelectIds, axis).plan);
    },
    [activeMultiSelectIds, handleCommitPlan]
  );

  const handleNudgeSelection = useCallback(
    (dx: number, dy: number) => {
      const ids =
        activeMultiSelectIds.length >= 2
          ? activeMultiSelectIds
          : selection?.type === 'furniture'
          ? [selection.id]
          : [];
      if (ids.length === 0) return;
      handleCommitPlan((prev) => nudgeFurnitureItems(prev, ids, dx, dy).plan);
    },
    [activeMultiSelectIds, selection, handleCommitPlan]
  );

  const handleUndo = useCallback(() => {
    setHistoryPast((past) => {
      if (past.length === 0) return past;
      const previous = past[past.length - 1];
      const current = planRef.current;
      planRef.current = previous;
      queueMicrotask(() => {
        setHistoryFuture((future) => [clonePlan(current), ...future.slice(0, 34)]);
        setPlan(previous);
        setSelection(null);
      });
      return past.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setHistoryFuture((future) => {
      if (future.length === 0) return future;
      const next = future[0];
      const current = planRef.current;
      planRef.current = next;
      queueMicrotask(() => {
        setHistoryPast((past) => [...past.slice(-34), clonePlan(current)]);
        setPlan(next);
        setSelection(null);
      });
      return future.slice(1);
    });
  }, []);

  const handleAddFurnitureAt = useCallback(
    (kind: FurnitureKind, x: number, y: number, rotation = 0, levelOverride?: number) => {
      const def = getCatalogItem(kind);
      if (!def) return;
      const item: FurnitureItem = {
        id: uid('f'),
        kind: def.kind,
        name: def.name,
        x,
        y,
        elevation: def.elevation,
        width: def.width,
        depth: def.depth,
        height: def.height,
        rotation,
        primaryColor: def.primaryColor,
        secondaryColor: def.secondaryColor,
        phase: def.phase,
        level: levelOverride ?? activeLevel,
      };
      handleCommitPlan((prev) => ({ ...prev, furniture: [...prev.furniture, item] }));
      setSelection({ type: 'furniture', id: item.id });
      setTool('select');
    },
    [handleCommitPlan, activeLevel]
  );

  const handlePlaceFurnitureItem = useCallback(
    (item: FurnitureItem) => {
      handleCommitPlan((prev) => ({ ...prev, furniture: [...prev.furniture, item] }));
      setSelection({ type: 'furniture', id: item.id });
      setRecentKinds(recordRecentCatalogKind(item.kind));
      if (drawContinuity !== 'continuous') {
        setPendingPlaceKind(null);
      }
      setTool('select');
    },
    [handleCommitPlan, drawContinuity]
  );

  const handleAddCustomModel = useCallback(
    (asset: CustomModelAsset) => {
      const b = computePlanBounds(planRef.current);
      const item: FurnitureItem = {
        id: uid('f'),
        kind: 'custom_glb',
        name: asset.name,
        modelAssetId: asset.id,
        x: b.cx,
        y: b.cy,
        elevation: 0,
        width: 1.2,
        depth: 1.0,
        height: 1.2,
        rotation: 0,
        primaryColor: '#64748B',
        secondaryColor: '#94A3B8',
        phase: 'furnishing',
        level: activeLevel,
      };
      handleCommitPlan((prev) => ({ ...prev, furniture: [...prev.furniture, item] }));
      setSelection({ type: 'furniture', id: item.id });
      setViewMode('3d');
    },
    [handleCommitPlan, activeLevel]
  );

  const handleImportGlbFile = useCallback(
    async (file: File) => {
      const asset = await saveCustomModel(file.name, file, 'file');
      setCustomModels((prev) => [asset, ...prev]);
      handleAddCustomModel(asset);
    },
    [handleAddCustomModel]
  );

  const handleImportGlbUrl = useCallback(
    async (url: string, name: string) => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}: không thể tải tệp .glb từ URL này.`);
      const blob = await res.blob();
      const asset = await saveCustomModel(name, blob, 'url');
      setCustomModels((prev) => [asset, ...prev]);
      handleAddCustomModel(asset);
    },
    [handleAddCustomModel]
  );

  const handleAddBuiltinGlb = useCallback(
    (def: BuiltinGlbDef) => {
      const b = computePlanBounds(planRef.current);
      const jitter = (planRef.current.furniture.length % 5) * 0.25 - 0.5;
      const item: FurnitureItem = {
        id: uid('f'),
        kind: 'custom_glb',
        name: def.name,
        modelUrl: def.url,
        x: Math.round((b.cx + jitter) * 20) / 20,
        y: Math.round((b.cy + jitter) * 20) / 20,
        elevation: def.elevation,
        width: def.width,
        depth: def.depth,
        height: def.height,
        rotation: 0,
        primaryColor: '#FFFFFF',
        secondaryColor: '#94A3B8',
        phase: def.phase,
        level: activeLevel,
      };
      handleCommitPlan((prev) => ({ ...prev, furniture: [...prev.furniture, item] }));
      setSelection({ type: 'furniture', id: item.id });
      setViewMode('3d');
      setTool('select');
    },
    [handleCommitPlan, activeLevel]
  );

  const handleDeleteCustomModel = useCallback(async (id: string) => {
    await deleteCustomModel(id);
    setCustomModels((prev) => prev.filter((m) => m.id !== id));
  }, []);

  const handleAddLevel = useCallback(() => {
    const current = getPlanLevels(planRef.current);
    const upperLevels = current.filter((l) => l.index >= 0);
    const nextIdx = upperLevels.length > 0 ? Math.max(...upperLevels.map((l) => l.index)) + 1 : 0;
    const last = upperLevels[upperLevels.length - 1];
    const nextElev = last ? last.elevation + last.height : 0;
    const newLevel: FloorLevel = {
      index: nextIdx,
      name: `Tầng ${nextIdx + 1}`,
      elevation: Math.round(nextElev * 100) / 100,
      height: planRef.current.settings.defaultWallHeight || 3.0,
    };
    handleCommitPlan((prev) => ({ ...prev, levels: [...getPlanLevels(prev), newLevel] }));
    setActiveLevel(nextIdx);
  }, [handleCommitPlan]);

  const handleDeleteLevel = useCallback(
    (levelIdx: number) => {
      if (levelIdx <= 0) return; // Keep Móng (-1) & Tầng 1 (0) protected
      handleCommitPlan((prev) => {
        const remainingLevels = getPlanLevels(prev)
          .filter((l) => l.index !== levelIdx)
          .map((l) => (l.index > levelIdx ? { ...l, index: l.index - 1, name: `Tầng ${l.index}` } : l));
        // Recompute elevation stack cleanly from level 0 upwards
        let elev = 0;
        const normalized = remainingLevels.map((l) => {
          if (l.index < 0) return { ...l, elevation: -1.5 };
          const out = { ...l, elevation: Math.round(elev * 100) / 100 };
          elev += l.height;
          return out;
        });
        const removedWallIds = new Set(prev.walls.filter((w) => (w.level ?? 0) === levelIdx).map((w) => w.id));
        const shiftLvl = (lv?: number) => {
          const cur = lv ?? 0;
          return cur > levelIdx ? cur - 1 : cur;
        };
        return {
          ...prev,
          levels: normalized,
          walls: prev.walls.filter((w) => (w.level ?? 0) !== levelIdx).map((w) => ({ ...w, level: shiftLvl(w.level) })),
          rooms: prev.rooms.filter((r) => (r.level ?? 0) !== levelIdx).map((r) => ({ ...r, level: shiftLvl(r.level) })),
          furniture: prev.furniture.filter((f) => (f.level ?? 0) !== levelIdx).map((f) => ({ ...f, level: shiftLvl(f.level) })),
          dimensions: prev.dimensions.filter((d) => (d.level ?? 0) !== levelIdx).map((d) => ({ ...d, level: shiftLvl(d.level) })),
          openings: prev.openings.filter((o) => !removedWallIds.has(o.wallId)),
          mepRuns: (prev.mepRuns || []).filter((m) => (m.level ?? 0) !== levelIdx).map((m) => ({ ...m, level: shiftLvl(m.level) })),
          drainageStreams: (prev.drainageStreams || [])
            .filter((s) => (s.level ?? 0) !== levelIdx)
            .map((s) => ({ ...s, level: shiftLvl(s.level) })),
        };
      });
      setSelection(null);
      setActiveLevel((cur) => (cur >= levelIdx ? Math.max(0, cur - 1) : cur));
    },
    [handleCommitPlan]
  );

  const handleUpdateLevelHeight = useCallback(
    (levelIdx: number, nextHeight: number) => {
      if (levelIdx < 0) return;
      const clamped = Math.max(2.2, Math.min(6.0, Math.round(nextHeight * 20) / 20));
      handleCommitPlan((prev) => {
        const curLevels = getPlanLevels(prev).map((lv) => ({ ...lv }));
        let elev = 0;
        const updated = curLevels.map((lv) => {
          if (lv.index < 0) return { ...lv, elevation: -1.5 };
          const h = lv.index === levelIdx ? clamped : lv.height;
          const out = { ...lv, elevation: Math.round(elev * 100) / 100, height: h };
          elev += h;
          return out;
        });
        return { ...prev, levels: updated };
      });
    },
    [handleCommitPlan]
  );

  const handleSelectMepHost = useCallback(
    (host: MepHostSurface, sysOverride?: MepSystem) => {
      const sys = sysOverride ?? activeMepSystem;
      const lvH = levels.find((l) => l.index === activeLevel)?.height ?? planRef.current.settings.defaultWallHeight ?? 3.0;
      setActiveMepHost(host);
      setActiveMepElevation(MEP_HOST_DEFS[host].defaultElev(lvH, sys));
    },
    [activeMepSystem, levels, activeLevel]
  );

  const handleMepDeviceAutoConnect = useCallback(
    (targetId: string) => {
      if (!mepConnectFromId || mepConnectFromId === targetId) return;
      const from = planRef.current.furniture.find((f) => f.id === mepConnectFromId);
      const to = planRef.current.furniture.find((f) => f.id === targetId);
      if (!from || !to) return;
      const lvH = levels.find((l) => l.index === (from.level ?? 0))?.height ?? 3.0;
      const run = autoRouteMepPath(from, to, activeMepSystem, activeMepHost, lvH);
      handleCommitPlan((prev) => ({
        ...prev,
        mepRuns: [...(prev.mepRuns || []), run],
        settings: { ...prev.settings, showMep: true },
      }));
      setSelection({ type: 'mep', id: run.id });
      setMepConnectFromId(null);
      setPhase('mep');
    },
    [mepConnectFromId, activeMepSystem, activeMepHost, levels, handleCommitPlan]
  );

  const handleQuickMepPlace = useCallback(
    (kind: FurnitureKind, sys: MepSystem, host: MepHostSurface) => {
      setActiveMepSystem(sys);
      handleSelectMepHost(host, sys);
      const p = planRef.current;
      const def = getCatalogItem(kind);
      if (!def) return;
      const b = computePlanBounds(p);
      let x = b.cx;
      let y = b.cy;
      let rot = 0;
      let targetLvl = Math.max(0, activeLevel);

      if (selection?.type === 'wall') {
        const w = p.walls.find((ww) => ww.id === selection.id);
        if (w) {
          const ang = wallAngle(w);
          const nx = -Math.sin(ang);
          const ny = Math.cos(ang);
          const off = w.thickness / 2 + def.depth / 2;
          x = (w.x1 + w.x2) / 2 + nx * off;
          y = (w.y1 + w.y2) / 2 + ny * off;
          rot = ang;
          targetLvl = w.level ?? targetLvl;
        }
      } else if (selection?.type === 'room') {
        const r = p.rooms.find((rr) => rr.id === selection.id);
        if (r) {
          const c = getRoomCentroid(r);
          x = c.x;
          y = c.y;
          targetLvl = r.level ?? targetLvl;
        }
      } else {
        const jitter = (p.furniture.length % 4) * 0.45 - 0.6;
        x = b.cx + jitter;
        y = b.cy + jitter;
      }

      const item: FurnitureItem = {
        id: uid('f'),
        kind: def.kind,
        name: def.name,
        x: Math.round(x * 20) / 20,
        y: Math.round(y * 20) / 20,
        elevation: def.elevation,
        width: def.width,
        depth: def.depth,
        height: def.height,
        rotation: rot,
        primaryColor: def.primaryColor,
        secondaryColor: def.secondaryColor,
        phase: 'mep',
        level: targetLvl,
      };
      handleCommitPlan((prev) => ({ ...prev, furniture: [...prev.furniture, item] }));
      setSelection({ type: 'furniture', id: item.id });
      setPhase('mep');
      setTool('select');
    },
    [activeLevel, selection, handleCommitPlan, handleSelectMepHost]
  );

  const handleQuickAddOpeningOnWall = useCallback(
    (wallId: string, kind: OpeningKind) => {
      const p = planRef.current;
      const w = p.walls.find((ww) => ww.id === wallId);
      if (!w) return;
      const len = wallLength(w);
      if (len < 0.7) return;
      const isWin = kind.startsWith('window');
      const existingCount = p.openings.filter((o) => o.wallId === wallId).length;
      const width = Math.min(len * 0.6, isWin ? 1.4 : 0.9);
      const t = Math.min(0.85, Math.max(0.15, 0.5 + (existingCount % 2 === 0 ? 0 : 0.22)));
      const opening = {
        id: uid('o'),
        wallId: w.id,
        kind,
        t,
        width,
        height: isWin ? 1.2 : 2.1,
        sillHeight: isWin ? 0.9 : 0,
        flipSwing: false,
        flipHinge: false,
        openRatio: 0,
        frameColor: isWin ? '#475569' : '#6E4F3A',
        leafColor: isWin ? '#BAE6FD' : '#9C734B',
      };
      handleCommitPlan((prev) => ({ ...prev, openings: [...prev.openings, opening] }));
      setSelection({ type: 'opening', id: opening.id });
    },
    [handleCommitPlan]
  );

  const handleAddRoomPreset = useCallback(
    (preset: RoomShapePreset) => {
      const b = computePlanBounds(planRef.current);
      const ox = Math.round((b.maxX + 0.6) * 2) / 2;
      const oy = Math.round(b.minY * 2) / 2;
      const t = planRef.current.settings.defaultWallThickness || 0.15;
      const h = planRef.current.settings.defaultWallHeight || 3.0;
      const targetLvl = Math.max(0, activeLevel);

      const dims: Record<RoomShapePreset, { w: number; d: number; name: string; mat: FloorMaterialId }> = {
        rect: { w: 5, d: 4, name: 'Phòng mới', mat: 'oak_wood' },
        square: { w: 4, d: 4, name: 'Phòng vuông', mat: 'oak_wood' },
        l_shape: { w: 6, d: 5, name: 'Phòng chữ L', mat: 'tile_cream' },
        u_shape: { w: 7, d: 5, name: 'Phòng chữ U', mat: 'tile_cream' },
        corridor: { w: 6, d: 2.4, name: 'Hành lang / Bếp', mat: 'tile_gray' },
        bath: { w: 2.6, d: 2.2, name: 'Phòng tắm / WC', mat: 'tile_gray' },
      };
      const cfg = dims[preset];
      const mkWall = (x1: number, y1: number, x2: number, y2: number): Wall => ({
        id: uid('w'),
        x1, y1, x2, y2,
        thickness: t,
        height: h,
        material: 'plaster_cream',
        color: '#ECE5D6',
        level: targetLvl,
      });

      const newRooms: RoomZone[] = [];
      const newWalls: Wall[] = [];

      if (preset === 'l_shape') {
        const poly = [
          { x: ox, y: oy },
          { x: ox + 3.5, y: oy },
          { x: ox + 3.5, y: oy + 2.2 },
          { x: ox + 6, y: oy + 2.2 },
          { x: ox + 6, y: oy + 5 },
          { x: ox, y: oy + 5 },
        ];
        newRooms.push({
          id: uid('r'),
          name: cfg.name,
          x: ox,
          y: oy,
          width: 6,
          depth: 5,
          polygon: poly,
          floorMaterial: cfg.mat,
          floorColor: '#ECE5D6',
          showCeiling: true,
          floorThickness: 0.12,
          level: targetLvl,
        });
        newWalls.push(
          mkWall(ox, oy, ox + 3.5, oy),
          mkWall(ox + 3.5, oy, ox + 3.5, oy + 2.2),
          mkWall(ox + 3.5, oy + 2.2, ox + 6, oy + 2.2),
          mkWall(ox + 6, oy + 2.2, ox + 6, oy + 5),
          mkWall(ox + 6, oy + 5, ox, oy + 5),
          mkWall(ox, oy + 5, ox, oy)
        );
      } else if (preset === 'u_shape') {
        const poly = [
          { x: ox, y: oy },
          { x: ox + 2.2, y: oy },
          { x: ox + 2.2, y: oy + 2.4 },
          { x: ox + 4.8, y: oy + 2.4 },
          { x: ox + 4.8, y: oy },
          { x: ox + 7, y: oy },
          { x: ox + 7, y: oy + 5 },
          { x: ox, y: oy + 5 },
        ];
        newRooms.push({
          id: uid('r'),
          name: cfg.name,
          x: ox,
          y: oy,
          width: 7,
          depth: 5,
          polygon: poly,
          floorMaterial: cfg.mat,
          floorColor: '#ECE5D6',
          showCeiling: true,
          floorThickness: 0.12,
          level: targetLvl,
        });
        newWalls.push(
          mkWall(ox, oy, ox + 2.2, oy),
          mkWall(ox + 2.2, oy, ox + 2.2, oy + 2.4),
          mkWall(ox + 2.2, oy + 2.4, ox + 4.8, oy + 2.4),
          mkWall(ox + 4.8, oy + 2.4, ox + 4.8, oy),
          mkWall(ox + 4.8, oy, ox + 7, oy),
          mkWall(ox + 7, oy, ox + 7, oy + 5),
          mkWall(ox + 7, oy + 5, ox, oy + 5),
          mkWall(ox, oy + 5, ox, oy)
        );
      } else {
        newRooms.push({
          id: uid('r'),
          name: cfg.name,
          x: ox, y: oy,
          width: cfg.w, depth: cfg.d,
          floorMaterial: cfg.mat,
          floorColor: cfg.mat === 'oak_wood' ? '#DFC6A1' : '#DDE1E6',
          showCeiling: true,
          floorThickness: 0.12,
          level: targetLvl,
        });
        newWalls.push(
          mkWall(ox, oy, ox + cfg.w, oy),
          mkWall(ox + cfg.w, oy, ox + cfg.w, oy + cfg.d),
          mkWall(ox + cfg.w, oy + cfg.d, ox, oy + cfg.d),
          mkWall(ox, oy + cfg.d, ox, oy)
        );
      }

      handleCommitPlan((prev) => ({
        ...prev,
        rooms: [...prev.rooms, ...newRooms],
        walls: [...prev.walls, ...newWalls],
      }));
      setActiveLevel(targetLvl);
      setSelection({ type: 'room', id: newRooms[0].id });
      setTool('select');
    },
    [activeLevel, handleCommitPlan]
  );

  const handleSplitSelectedWall = useCallback(() => {
    if (selection?.type !== 'wall') return;
    const w = planRef.current.walls.find((x) => x.id === selection.id);
    if (!w) return;
    const mid = { x: (w.x1 + w.x2) / 2, y: (w.y1 + w.y2) / 2 };
    const res = splitWallAtPoint(w, mid, planRef.current.openings);
    if (!res) return;
    handleCommitPlan((prev) => ({
      ...prev,
      walls: prev.walls.flatMap((x) => (x.id === w.id ? [res.w1, res.w2] : [x])),
      openings: res.updatedOpenings,
    }));
    setSelection({ type: 'wall', id: res.w2.id });
  }, [selection, handleCommitPlan]);

  const handleDuplicateSelected = useCallback(() => {
    if (!selection) return;
    if (selection.type === 'furniture') {
      const f = planRef.current.furniture.find((x) => x.id === selection.id);
      if (!f) return;
      const copy: FurnitureItem = { ...f, id: uid('f'), x: f.x + 0.6, y: f.y + 0.6 };
      handleCommitPlan((prev) => ({ ...prev, furniture: [...prev.furniture, copy] }));
      setSelection({ type: 'furniture', id: copy.id });
    } else if (selection.type === 'room') {
      const r = planRef.current.rooms.find((x) => x.id === selection.id);
      if (!r) return;
      const copy: RoomZone = { ...r, id: uid('r'), x: r.x + r.width + 0.5 };
      handleCommitPlan((prev) => ({ ...prev, rooms: [...prev.rooms, copy] }));
      setSelection({ type: 'room', id: copy.id });
    } else if (selection.type === 'wall') {
      const w = planRef.current.walls.find((x) => x.id === selection.id);
      if (!w) return;
      const copy: Wall = { ...w, id: uid('w'), y1: w.y1 + 0.8, y2: w.y2 + 0.8 };
      handleCommitPlan((prev) => ({ ...prev, walls: [...prev.walls, copy] }));
      setSelection({ type: 'wall', id: copy.id });
    }
  }, [selection, handleCommitPlan]);

  const handleCopyRoomsFromBelow = useCallback(() => {
    if (activeLevel <= 0) return;
    const p = planRef.current;
    const lowerWalls = p.walls.filter((w) => (w.level ?? 0) === activeLevel - 1 && !w.isFence);
    const lowerRooms = p.rooms.filter((r) => (r.level ?? 0) === activeLevel - 1);
    if (lowerWalls.length === 0 && lowerRooms.length === 0) return;
    const copiedWalls = lowerWalls.map((w) => ({ ...w, id: uid('w'), level: activeLevel }));
    const copiedRooms = lowerRooms.map((r) => ({ ...r, id: uid('r'), level: activeLevel }));
    handleCommitPlan((prev) => ({
      ...prev,
      walls: [...prev.walls, ...copiedWalls],
      rooms: [...prev.rooms, ...copiedRooms],
    }));
  }, [activeLevel, handleCommitPlan]);

  const handleToggleMergeRoom = useCallback((roomId: string) => {
    setMergeRoomIds((prev) =>
      prev.includes(roomId) ? prev.filter((id) => id !== roomId) : [...prev, roomId]
    );
  }, []);

  const handleMergeSelectedRooms = useCallback(() => {
    if (mergeRoomIds.length < 2) return;
    const targets = planRef.current.rooms.filter((r) => mergeRoomIds.includes(r.id));
    if (targets.length < 2) return;
    const merged = mergeRoomsIntoPolygon(targets);
    if (!merged) return;
    const removeSet = new Set(targets.map((r) => r.id));
    handleCommitPlan((prev) => ({
      ...prev,
      rooms: [...prev.rooms.filter((r) => !removeSet.has(r.id)), merged],
    }));
    setMergeRoomIds([]);
    setSelection({ type: 'room', id: merged.id });
    setTool('select');
  }, [mergeRoomIds, handleCommitPlan]);

  const handleAutoGenerateColumns = useCallback(() => {
    const targetLvl = Math.max(0, activeLevel);
    const cols = generateAutoColumnsForLevel(planRef.current, targetLvl);
    if (cols.length === 0) return;
    handleCommitPlan((prev) => ({
      ...prev,
      furniture: [...prev.furniture, ...cols],
    }));
    setSelection({ type: 'furniture', id: cols[0].id });
  }, [activeLevel, handleCommitPlan]);

  const handleAutoRouteDrain = useCallback(
    (furnitureId: string) => {
      const p = planRef.current;
      const item = p.furniture.find((f) => f.id === furnitureId);
      if (!item) return;
      const lvH = levels.find((l) => l.index === (item.level ?? 0))?.height ?? p.settings.defaultWallHeight ?? 3.0;
      const run = autoRouteDrainagePath(item, p, lvH);
      if (!run) return;
      handleCommitPlan((prev) => ({
        ...prev,
        mepRuns: [...(prev.mepRuns || []), run],
        settings: { ...prev.settings, showMep: true },
      }));
      setSelection({ type: 'mep', id: run.id });
      setPhase('mep');
    },
    [levels, handleCommitPlan]
  );

  const handleAutoGenerateFoundations = useCallback(
    (kindOverride?: FoundationKind) => {
      const kind = kindOverride ?? activeFoundationKind;
      setActiveFoundationKind(kind);
      handleCommitPlan((prev) => ({
        ...prev,
        foundations: generateAutoFoundations(prev, kind),
        settings: { ...prev.settings, showExcavation: true },
      }));
      setPhase('foundation');
      setViewMode('3d');
    },
    [activeFoundationKind, handleCommitPlan]
  );

  const handleAutoGenerateRoof = useCallback(
    (kind: RoofKind) => {
      const rf = generateAutoRoof(planRef.current, kind);
      if (!rf) return;
      handleCommitPlan((prev) => ({
        ...prev,
        roofs: [rf],
        settings: { ...prev.settings, showRoofs: true },
      }));
      setSelection({ type: 'roof', id: rf.id });
      setPhase('roof');
      setViewMode('3d');
    },
    [handleCommitPlan]
  );

  const handleDimModeChange = useCallback(
    (nextMode: DimMode) => {
      setDimMode(nextMode);
      handleCommitPlan((prev) => ({
        ...prev,
        settings: { ...prev.settings, autoDimMode: nextMode },
      }));
    },
    [handleCommitPlan]
  );

  const handleAddFurnitureCenter = useCallback(
    (kind: FurnitureKind) => {
      const def = getCatalogItem(kind);
      if (selection?.type === 'room') {
        const r = plan.rooms.find((rr) => rr.id === selection.id);
        if (r) {
          const c = getRoomCentroid(r);
          handleAddFurnitureAt(kind, Math.round(c.x * 20) / 20, Math.round(c.y * 20) / 20, 0, r.level ?? activeLevel);
          return;
        }
      }
      if (selection?.type === 'wall') {
        const w = plan.walls.find((ww) => ww.id === selection.id);
        if (w) {
          const ang = wallAngle(w);
          const nx = -Math.sin(ang);
          const ny = Math.cos(ang);
          const off = def ? w.thickness / 2 + def.depth / 2 : 0.25;
          handleAddFurnitureAt(
            kind,
            Math.round(((w.x1 + w.x2) / 2 + nx * off) * 20) / 20,
            Math.round(((w.y1 + w.y2) / 2 + ny * off) * 20) / 20,
            ang,
            w.level ?? activeLevel
          );
          return;
        }
      }
      const b = computePlanBounds(plan);
      const jitter = (plan.furniture.length % 5) * 0.22 - 0.44;
      handleAddFurnitureAt(
        kind,
        Math.round((b.cx + jitter) * 20) / 20,
        Math.round((b.cy + jitter) * 20) / 20
      );
    },
    [plan, selection, activeLevel, handleAddFurnitureAt]
  );

  const handleApplyWallMaterial = useCallback(
    (material: WallMaterialId, color: string) => {
      setPaintConfig((prev) => ({ ...prev, wallMat: material, color }));
      if (selection?.type === 'wall') {
        handleCommitPlan((prev) => ({
          ...prev,
          walls: prev.walls.map((w) => (w.id === selection.id ? { ...w, material, color } : w)),
        }));
      } else {
        handleCommitPlan((prev) => ({
          ...prev,
          walls: prev.walls.map((w) => (w.isFence ? w : { ...w, material, color })),
        }));
      }
    },
    [selection, handleCommitPlan]
  );

  const handleApplyFloorMaterial = useCallback(
    (floorMaterial: FloorMaterialId, floorColor: string) => {
      setPaintConfig((prev) => ({ ...prev, floorMat: floorMaterial, color: floorColor }));
      if (selection?.type === 'room') {
        handleCommitPlan((prev) => ({
          ...prev,
          rooms: prev.rooms.map((r) =>
            r.id === selection.id ? { ...r, floorMaterial, floorColor } : r
          ),
        }));
      } else if (plan.rooms[0]) {
        const firstId = plan.rooms[0].id;
        handleCommitPlan((prev) => ({
          ...prev,
          rooms: prev.rooms.map((r) => (r.id === firstId ? { ...r, floorMaterial, floorColor } : r)),
        }));
      }
    },
    [selection, plan.rooms, handleCommitPlan]
  );

  const handleLoadTemplate = useCallback(
    (templateId: string) => {
      const tpl = PLAN_TEMPLATES.find((t) => t.id === templateId);
      if (!tpl) return;
      const next = tpl.create();
      next.id = `plan_${Date.now()}`;
      setPlan(next);
      setActiveId(next.id);
      setHistoryPast([]);
      setHistoryFuture([]);
      setSelection(null);
      persistPlan(next);
      setViewMode('3d');
    },
    [persistPlan]
  );

  const handleManualSave = () => {
    persistPlan(plan);
    setSaveToast(true);
    window.setTimeout(() => setSaveToast(false), 1800);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleManualSave();
        return;
      }
      if (viewMode === 'walk') return;

      if (e.key === 'Escape' && pendingPlaceKind) {
        setPendingPlaceKind(null);
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (!selection) return;
        e.preventDefault();
        if (selection.type === 'furniture') {
          handleCommitPlan((p) => ({ ...p, furniture: p.furniture.filter((f) => f.id !== selection.id) }));
        } else if (selection.type === 'wall') {
          handleCommitPlan((p) => ({
            ...p,
            walls: p.walls.filter((w) => w.id !== selection.id),
            openings: p.openings.filter((o) => o.wallId !== selection.id),
          }));
        } else if (selection.type === 'opening') {
          handleCommitPlan((p) => ({ ...p, openings: p.openings.filter((o) => o.id !== selection.id) }));
        } else if (selection.type === 'dimension') {
          handleCommitPlan((p) => ({ ...p, dimensions: p.dimensions.filter((d) => d.id !== selection.id) }));
        } else if (selection.type === 'room') {
          handleCommitPlan((p) => ({ ...p, rooms: p.rooms.filter((r) => r.id !== selection.id) }));
        } else if (selection.type === 'roof') {
          handleCommitPlan((p) => ({ ...p, roofs: (p.roofs || []).filter((r) => r.id !== selection.id) }));
        } else if (selection.type === 'foundation') {
          handleCommitPlan((p) => ({
            ...p,
            foundations: (p.foundations || []).filter((f) => f.id !== selection.id),
          }));
        } else if (selection.type === 'mep') {
          handleCommitPlan((p) => ({
            ...p,
            mepRuns: (p.mepRuns || []).filter((m) => m.id !== selection.id),
          }));
        } else if (selection.type === 'stream') {
          handleCommitPlan((p) => ({
            ...p,
            drainageStreams: (p.drainageStreams || []).filter((s) => s.id !== selection.id),
          }));
        }
        setSelection(null);
        return;
      }

      const k = e.key.toLowerCase();
      // In 3D select mode, Unity-style W/E/R switch Transform gizmo (Translate / Rotate / Scale)
      if (viewMode === '3d' && tool === 'select' && selection?.type === 'furniture') {
        if (k === 'w') { setGizmoMode('translate'); return; }
        if (k === 'e') { setGizmoMode('rotate'); return; }
        if (k === 'r') { setGizmoMode('scale'); return; }
      }

      if (viewMode === '2d' || viewMode === '3d') {
        if (
          e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight' ||
          e.key === 'ArrowUp' ||
          e.key === 'ArrowDown'
        ) {
          const hasTarget = activeMultiSelectIds.length >= 2 || selection?.type === 'furniture';
          if (hasTarget) {
            e.preventDefault();
            const step = Math.max(0.05, planRef.current.settings.gridSize || 0.1) * (e.shiftKey ? 4 : 1);
            const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
            const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
            handleNudgeSelection(dx, dy);
            return;
          }
        }
        if (k === 'v') setTool('select');
        else if (k === 'w') setTool('wall');
        else if (k === 'p') setTool('partition');
        else if (k === 'f') setTool('fence');
        else if (k === 'r' && viewMode === '2d') setTool('room');
        else if (k === 'd') setTool('door');
        else if (k === 'g') setTool('window');
        else if (k === 'm') setTool('dimension');
        else if (k === 'b') setTool('paint');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [viewMode, tool, selection, activeMultiSelectIds, pendingPlaceKind, handleNudgeSelection, handleUndo, handleRedo, handleCommitPlan]);

  const TOOL_GROUPS: Array<{
    id: string;
    label: string;
    short: string;
    tooltip: string;
    icon: React.ComponentType<{ className?: string }>;
    catalogTab?: CatalogMainTab;
    catalogSubView?: CatalogSubView;
    openCatalog?: boolean;
    tools: Array<{ id: ToolMode; label: string; short: string; keyHint: string; icon: React.ComponentType<{ className?: string }> }>;
  }> = [
    {
      id: 'select_dim',
      label: 'Chọn / Đo',
      short: 'Chọn/Đo',
      tooltip: 'Chọn đối tượng, đo kích thước Dim, đổ màu, xóa',
      icon: MousePointer2,
      tools: [
        { id: 'select', label: 'Chọn / Di chuyển', short: 'Chọn', keyHint: 'V', icon: MousePointer2 },
        { id: 'dimension', label: 'Đo kích thước Dim', short: 'Đo Dim', keyHint: 'M', icon: Ruler },
        { id: 'paint', label: 'Đổ màu & vật liệu', short: 'Đổ màu', keyHint: 'B', icon: PaintBucket },
        { id: 'delete', label: 'Xóa đối tượng', short: 'Xóa', keyHint: 'Del', icon: Eraser },
      ],
    },
    {
      id: 'land_fd',
      label: 'Đất & Móng',
      short: 'Đất & Móng',
      tooltip: 'Ranh đất, đặt móng đơn/băng/bè/đài cọc/đà kiềng, suối/rãnh thoát nước',
      icon: Shovel,
      catalogTab: 'build',
      catalogSubView: 'foundations',
      openCatalog: true,
      tools: [
        { id: 'foundation', label: 'Đặt móng / Đà kiềng', short: 'Móng', keyHint: 'K', icon: Shovel },
        { id: 'drain_stream', label: 'Vẽ suối / rãnh / cống hộp', short: 'Suối/Rãnh', keyHint: '', icon: Waves },
      ],
    },
    {
      id: 'wall_room',
      label: 'Tường & Phòng',
      short: 'Tường & Phòng',
      tooltip: 'Vẽ tường chịu lực, vách ngăn, hàng rào, tạo/gộp/chia phòng',
      icon: PenLine,
      catalogTab: 'walls',
      tools: [
        { id: 'wall', label: 'Vẽ tường chịu lực', short: 'Tường', keyHint: 'W', icon: PenLine },
        { id: 'partition', label: 'Vẽ vách ngăn 10cm', short: 'Vách', keyHint: 'P', icon: Columns2 },
        { id: 'fence', label: 'Vẽ tường rào sân vườn', short: 'Rào', keyHint: 'F', icon: Fence },
        { id: 'room', label: 'Tạo phòng nhanh (2D)', short: 'Phòng', keyHint: 'R', icon: Square },
        { id: 'merge_rooms', label: 'Gộp nhiều phòng', short: 'Gộp phòng', keyHint: '', icon: GitMerge },
        { id: 'split_room', label: 'Kẻ đường chia phòng', short: 'Chia phòng', keyHint: '', icon: SplitSquareHorizontal },
      ],
    },
    {
      id: 'door_struct',
      label: 'Cửa & Thang',
      short: 'Cửa & Thang',
      tooltip: 'Cửa đi, cửa sổ, cột/dầm BTCT, lỗ trống sàn / cầu thang',
      icon: DoorOpen,
      catalogTab: 'build',
      tools: [
        { id: 'door', label: 'Đặt cửa đi', short: 'Cửa đi', keyHint: 'D', icon: DoorOpen },
        { id: 'window', label: 'Đặt cửa sổ / Vách kính', short: 'Cửa sổ', keyHint: 'G', icon: Grid2x2 },
        { id: 'column', label: 'Đặt cột kết cấu BTCT', short: 'Cột', keyHint: 'C', icon: Columns3 },
        { id: 'beam', label: 'Vẽ dầm kết cấu BTCT', short: 'Dầm', keyHint: 'J', icon: Minus },
        { id: 'void', label: 'Lỗ trống sàn / Thông tầng', short: 'Lỗ trống', keyHint: 'O', icon: Scissors },
      ],
    },
    {
      id: 'objects_gh',
      label: 'Đồ & GitHub',
      short: 'Đồ & GitHub',
      tooltip: 'Mở lưới ảnh nội thất (bếp, khách, WC, ngủ) & kho mô hình 3D GitHub',
      icon: Sofa,
      catalogTab: 'interior',
      openCatalog: true,
      tools: [],
    },
    {
      id: 'mep_roof',
      label: 'MEP & Mái',
      short: 'MEP & Mái',
      tooltip: 'Đi tuyến điện/nước 5 mặt phẳng, thoát nước dốc i=1.8% & mái nhà',
      icon: Cable,
      catalogTab: 'build',
      catalogSubView: 'mep',
      tools: [
        { id: 'mep_run', label: 'Vẽ tuyến điện / ống nước MEP', short: 'Điện/Nước', keyHint: 'N', icon: Cable },
        { id: 'roof', label: 'Vẽ mái nhà', short: 'Mái', keyHint: 'H', icon: Home },
      ],
    },
  ];

  // Show at most ONE contextual sub-bar below Row 2 so headers never stack/crowd
  const activeContextBar: 'none' | 'foundation' | 'mep' | 'roof' =
    tool === 'foundation'
      ? 'foundation'
      : tool === 'mep_run'
      ? 'mep'
      : tool === 'roof'
      ? 'roof'
      : activeLevel === -1 || phase === 'foundation'
      ? 'foundation'
      : phase === 'mep'
      ? 'mep'
      : phase === 'roof'
      ? 'roof'
      : 'none';

  const closeMobileDrawers = () => {
    if (window.innerWidth < 1024) {
      setLeftOpen(false);
      setRightOpen(false);
    }
  };

  return (
    <div className="h-[100dvh] w-full flex flex-col overflow-hidden bg-[#F4F5F7]">
      {/* TOP BAR (responsive desktop + mobile) */}
      <header className="h-[50px] shrink-0 border-b border-[#E2E6EC] bg-white px-2.5 sm:px-4 flex items-center justify-between gap-2 sm:gap-4 overflow-x-auto">
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[15px] sm:text-[16px] font-bold tracking-tight text-[#171E29] whitespace-nowrap">
            HomePlan 3D
          </span>
        </div>

        {/* Mode Switcher */}
        <nav className="flex items-center gap-0.5 sm:gap-1 rounded-lg bg-[#F1F3F6] p-0.5 sm:p-1 shrink-0">
          {(
            [
              { id: '2d', label: '2D', full: 'Mặt bằng 2D', icon: Grid2x2 },
              { id: '3d', label: '3D', full: 'Phối cảnh 3D', icon: Box },
              { id: 'walk', label: 'Đi bộ', full: 'Đi bộ 3D', icon: Footprints },
              { id: 'svg', label: 'SVG', full: 'Lớp SVG', icon: Layers },
            ] as const
          ).map((m) => {
            const Icon = m.icon;
            const active = viewMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setViewMode(m.id)}
                className={`flex items-center gap-1.5 rounded-md px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active ? 'bg-white text-[#171E29] shadow-sm' : 'text-[#556274] hover:text-[#171E29]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span className="hidden md:inline">{m.full}</span>
                <span className="md:hidden">{m.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Actions */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0 relative">
          {/* Live total area badge (m²) */}
          <div
            title="Tổng diện tích sàn cập nhật thời gian thực"
            className="hidden sm:flex items-center gap-1 rounded-lg bg-[#F1F5F9] px-2 py-1 text-[11px] font-mono-num font-bold text-[#171E29] whitespace-nowrap"
          >
            <span>{planStats.totalFloorArea.toFixed(1)}</span>
            <span className="text-[10px] font-semibold text-[#64748B]">m²</span>
          </div>
          {/* 1-tap Snap Magnet toggle */}
          <button
            type="button"
            onClick={handleToggleSnapMagnet}
            title={plan.settings.snapToWalls ? 'Tắt bắt điểm nam châm (giữ Alt để bỏ qua tạm)' : 'Bật bắt điểm nam châm'}
            className={`p-1.5 sm:p-2 rounded-lg transition-colors ${
              plan.settings.snapToWalls
                ? 'bg-[#1E5EFF] text-white'
                : 'text-[#64748B] hover:bg-[#F1F3F6]'
            }`}
          >
            <Magnet className="w-4 h-4" />
          </button>
          {/* Ruler / Grid toggle */}
          <button
            type="button"
            onClick={() =>
              handleCommitPlan((prev) => ({
                ...prev,
                settings: { ...prev.settings, showGrid: !prev.settings.showGrid },
              }))
            }
            title={plan.settings.showGrid ? 'Ẩn lưới / thước tỷ lệ' : 'Hiện lưới / thước tỷ lệ'}
            className={`hidden sm:flex p-1.5 sm:p-2 rounded-lg transition-colors ${
              plan.settings.showGrid
                ? 'bg-[#E2E8F0] text-[#171E29]'
                : 'text-[#64748B] hover:bg-[#F1F3F6]'
            }`}
          >
            <Ruler className="w-4 h-4" />
          </button>
          {clashes.length > 0 && (
            <button
              type="button"
              onClick={() => setClashOpen((v) => !v)}
              title="Xem cảnh báo chồng chéo vật liệu"
              className="flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 whitespace-nowrap"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
              <span className="font-mono-num">{clashes.length}</span>
              <span className="hidden md:inline">chồng chéo</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleUndo}
            disabled={historyPast.length === 0}
            title="Hoàn tác (Ctrl+Z)"
            className="p-1.5 rounded-lg text-[#475569] hover:bg-[#F1F3F6] disabled:opacity-30"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={historyFuture.length === 0}
            title="Làm lại (Ctrl+Y)"
            className="p-1.5 rounded-lg text-[#475569] hover:bg-[#F1F3F6] disabled:opacity-30 hidden sm:flex"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          {(viewMode === '2d' || viewMode === '3d') && (
            <button
              type="button"
              onClick={() => setSubBarOpen((v) => !v)}
              title={subBarOpen ? 'Thu gọn thanh tầng & công cụ phụ' : 'Mở thanh tầng & công cụ phụ'}
              className={`p-1.5 rounded-lg border transition-colors ${
                subBarOpen
                  ? 'border-[#DCE1E8] bg-[#F1F5F9] text-[#171E29]'
                  : 'border-[#DCE1E8] bg-white text-[#64748B] hover:bg-[#F8FAFC]'
              }`}
            >
              {subBarOpen ? <PanelTopClose className="w-4 h-4" /> : <PanelTopOpen className="w-4 h-4" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => setProjectsOpen(true)}
            title="Quản lý dự án"
            className="flex items-center gap-1 rounded-lg border border-[#DCE1E8] px-2 py-1.5 text-xs font-medium text-[#334155] hover:bg-[#F5F7FA] whitespace-nowrap"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Dự án</span>
          </button>
          <button
            type="button"
            onClick={handleManualSave}
            className="flex items-center gap-1 rounded-lg bg-[#171E29] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#263245] whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{saveToast ? 'Đã lưu' : 'Lưu'}</span>
          </button>
        </div>
      </header>

      {/* ROW 2: MINIMALIST FLOOR SWITCHER (collapsible via Row 1 toggle) */}
      {(viewMode === '2d' || viewMode === '3d') && subBarOpen && (
        <div className="h-[38px] shrink-0 border-b border-[#E2E6EC] bg-[#FAFBFC] px-2 sm:px-4 flex items-center justify-between gap-2 overflow-x-auto">
          <div className="flex items-center gap-1 shrink-0">
            {levels.map((lv) => {
              const isAct = activeLevel === lv.index;
              const elevLabel = lv.elevation < 0 ? `${lv.elevation.toFixed(1)}m` : lv.elevation === 0 ? '+0.0m' : `+${lv.elevation.toFixed(1)}m`;
              const shortName = lv.index === -1 ? 'Móng' : `T${lv.index + 1}`;
              return (
                <button
                  key={lv.index}
                  type="button"
                  onClick={() => {
                    setActiveLevel(lv.index);
                    setShowAllLevels(false);
                    if (lv.index === -1) setPhase('foundation');
                    else if (phase === 'foundation') setPhase('all');
                  }}
                  title={`${lv.name} · Cao độ ${elevLabel} · Cao tầng ${lv.height.toFixed(2)}m`}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    isAct && !showAllLevels
                      ? lv.index === -1
                        ? 'bg-amber-700 text-white'
                        : 'bg-[#1E5EFF] text-white'
                      : isAct
                      ? 'bg-[#1E5EFF]/15 text-[#1E5EFF]'
                      : lv.index === -1
                      ? 'text-amber-800 hover:bg-amber-50'
                      : 'text-[#475569] hover:bg-[#E9EDF2]'
                  }`}
                >
                  {shortName}
                </button>
              );
            })}
            <button
              type="button"
              onClick={handleAddLevel}
              title="Thêm tầng mới"
              className="flex items-center justify-center w-7 h-7 rounded-md border border-[#DCE1E8] bg-white text-[#334155] hover:bg-[#EEF2F6] shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setLevelExtrasOpen((v) => !v)}
              title="Tùy chọn tầng, giai đoạn thi công & chế độ vẽ liên tục"
              className={`flex items-center gap-1 px-2 py-1 rounded-md border text-[10.5px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                levelExtrasOpen
                  ? 'border-[#1E5EFF] bg-[#1E5EFF]/8 text-[#1E5EFF]'
                  : 'border-[#DCE1E8] bg-white text-[#475569] hover:bg-[#F1F5F9]'
              }`}
            >
              <MoreHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Tùy chọn</span>
            </button>

            {levelExtrasOpen && (
              <div className="flex items-center gap-1 pl-1.5 ml-1 border-l border-[#D8DDE5] shrink-0">
                {activeLevel >= 0 && (
                  <label
                    className="flex items-center gap-1 px-1.5 py-0.5 rounded-md border border-[#DCE1E8] bg-white text-[10px] text-[#64748B] whitespace-nowrap"
                    title="Chiều cao tầng đang chọn"
                  >
                    Cao:
                    <input
                      type="number"
                      step={0.1}
                      min={2.2}
                      max={6.0}
                      value={levels.find((l) => l.index === activeLevel)?.height ?? 3.0}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        if (!Number.isNaN(val)) handleUpdateLevelHeight(activeLevel, val);
                      }}
                      className="w-9 text-[10.5px] font-mono-num font-semibold text-[#171E29] bg-transparent outline-none text-right"
                    />
                    m
                  </label>
                )}
                {activeLevel > 0 && (
                  <button
                    type="button"
                    onClick={handleCopyRoomsFromBelow}
                    title="Sao chép phòng & tường từ tầng dưới"
                    className="flex items-center gap-1 px-2 py-1 rounded-md border border-[#DCE1E8] bg-white text-[10px] font-medium text-[#334155] hover:bg-[#EEF2F6] whitespace-nowrap"
                  >
                    <Copy className="w-3 h-3" /> Chép dưới
                  </button>
                )}
                {activeLevel > 0 && (
                  <button
                    type="button"
                    onClick={() => handleDeleteLevel(activeLevel)}
                    title="Xóa tầng đang chọn"
                    className="flex items-center gap-0.5 px-1.5 py-1 rounded-md border border-red-200 bg-red-50 text-[10px] font-medium text-red-700 hover:bg-red-100 whitespace-nowrap"
                  >
                    <Trash2 className="w-3 h-3" /> Xóa
                  </button>
                )}
                {viewMode === '3d' && levels.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setShowAllLevels((v) => !v)}
                    className={`px-2 py-1 rounded-md text-[10px] font-medium whitespace-nowrap ${
                      showAllLevels ? 'bg-[#171E29] text-white' : 'bg-[#EEF2F6] text-[#334155]'
                    }`}
                  >
                    {showAllLevels ? 'Tất cả tầng' : '1 tầng'}
                  </button>
                )}
                <div className="w-px h-4 bg-[#D8DDE5] mx-0.5 shrink-0" />
                {PHASE_LABELS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    title={p.desc}
                    onClick={() => setPhase(p.id)}
                    className={`px-1.5 py-1 rounded-md text-[10px] font-medium whitespace-nowrap ${
                      phase === p.id
                        ? 'bg-[#171E29] text-white'
                        : 'text-[#475569] hover:bg-[#E9EDF2]'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setDrawContinuity((c) => (c === 'single' ? 'continuous' : 'single'))}
                  title="Chuyển Vẽ đơn / Vẽ liên tục"
                  className={`flex items-center gap-0.5 px-1.5 py-1 rounded-md text-[10px] font-semibold whitespace-nowrap ${
                    drawContinuity === 'continuous'
                      ? 'bg-[#1E5EFF] text-white'
                      : 'border border-[#DCE1E8] bg-white text-[#475569]'
                  }`}
                >
                  <Repeat className="w-2.5 h-2.5" />
                  {drawContinuity === 'continuous' ? 'Liên tục' : 'Vẽ đơn'}
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0 lg:hidden">
            <button
              type="button"
              onClick={() => {
                setRightOpen(false);
                setLeftOpen((v) => !v);
              }}
              className={`flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium whitespace-nowrap ${
                leftOpen ? 'border-[#1E5EFF] bg-[#1E5EFF]/8 text-[#171E29]' : 'border-[#DCE1E8] bg-white text-[#334155]'
              }`}
            >
              <PanelLeftOpen className="w-3.5 h-3.5" /> Thư viện
            </button>
            <button
              type="button"
              onClick={() => {
                setLeftOpen(false);
                setRightOpen((v) => !v);
              }}
              className={`flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium whitespace-nowrap ${
                rightOpen ? 'border-[#1E5EFF] bg-[#1E5EFF]/8 text-[#171E29]' : 'border-[#DCE1E8] bg-white text-[#334155]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" /> Thuộc tính
            </button>
          </div>
        </div>
      )}

      {/* NON-BLOCKING SINGLE CONTEXTUAL SUB-BAR: MEP */}
      {(viewMode === '2d' || viewMode === '3d') && subBarOpen && activeContextBar === 'mep' && (
        <div className="shrink-0 border-b border-sky-200 bg-sky-50/75 px-2.5 sm:px-4 py-1.5">
          {/* Mobile collapsible chip */}
          <div className="flex items-center justify-between gap-2 lg:hidden mb-1">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-sky-900 min-w-0 truncate">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: MEP_SYSTEM_DEFS[activeMepSystem].color }}
              />
              <span className="truncate">
                MEP · {MEP_HOST_DEFS[activeMepHost].short} ({activeMepElevation.toFixed(2)}m) · {MEP_SYSTEM_DEFS[activeMepSystem].short}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMepBarOpen((v) => !v)}
              className="flex items-center gap-1 px-2 py-0.5 rounded-md border border-sky-300 bg-white text-[10.5px] font-semibold text-sky-800 shrink-0 whitespace-nowrap"
            >
              {mepBarOpen ? 'Thu gọn' : 'Mở thanh MEP'}
              {mepBarOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>
          </div>

          <div className={`${mepBarOpen ? 'flex' : 'hidden'} lg:flex flex-col gap-1.5`}>
            {/* Row 1: Host plane (5 levels) + deterministic elevation + systems */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <span className="text-[10.5px] font-bold text-sky-900 whitespace-nowrap shrink-0">1. Mặt phẳng:</span>
              {(['underground', 'floor', 'wall', 'ceiling', 'roof'] as MepHostSurface[]).map((hs) => (
                <button
                  key={hs}
                  type="button"
                  onClick={() => handleSelectMepHost(hs)}
                  className={`px-2 py-0.5 rounded-md text-[10.5px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    activeMepHost === hs
                      ? 'bg-sky-600 text-white shadow-sm'
                      : 'bg-white border border-sky-200/80 text-[#334155] hover:bg-sky-100'
                  }`}
                >
                  {MEP_HOST_DEFS[hs].short}
                </button>
              ))}
              <label
                className="flex items-center gap-1 px-1.5 py-0.5 rounded-md border border-sky-200 bg-white text-[10px] text-sky-900 whitespace-nowrap shrink-0"
                title="Cao độ chuẩn của tuyến MEP so với sàn tầng đang chọn"
              >
                Cao độ:
                <input
                  type="number"
                  step={0.05}
                  value={activeMepElevation}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    if (!Number.isNaN(val)) setActiveMepElevation(Math.round(val * 100) / 100);
                  }}
                  className="w-12 text-[10.5px] font-mono-num font-semibold text-[#171E29] bg-transparent outline-none text-right"
                />
                m
              </label>
              <div className="w-px h-4 bg-sky-200 mx-0.5 shrink-0" />
              <span className="text-[10.5px] font-bold text-sky-900 whitespace-nowrap shrink-0">2. Hệ:</span>
              {(Object.keys(MEP_SYSTEM_DEFS) as MepSystem[]).map((sys) => {
                const def = MEP_SYSTEM_DEFS[sys];
                const act = activeMepSystem === sys;
                return (
                  <button
                    key={sys}
                    type="button"
                    onClick={() => {
                      setActiveMepSystem(sys);
                      const lvH = levels.find((l) => l.index === activeLevel)?.height ?? 3.0;
                      setActiveMepElevation(MEP_HOST_DEFS[activeMepHost].defaultElev(lvH, sys));
                    }}
                    className={`flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                      act
                        ? 'bg-[#171E29] text-white'
                        : 'bg-white border border-[#DCE1E8] text-[#334155] hover:bg-sky-100'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: def.color }} />
                    {def.short}
                  </button>
                );
              })}
            </div>

            {/* Row 2: Quick devices + Draw Route + Auto-Connect + Smart Auto-Drain */}
            <div className="flex items-center gap-1.5 overflow-x-auto border-t border-sky-200/70 pt-1">
              <span className="text-[10.5px] font-bold text-sky-900 whitespace-nowrap shrink-0">3. Thiết bị:</span>
              {MEP_QUICK_DEVICES.slice(0, 6).map((d) => (
                <button
                  key={d.kind}
                  type="button"
                  onClick={() => handleQuickMepPlace(d.kind, d.system, d.host)}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-medium whitespace-nowrap shrink-0 border ${
                    d.role === 'source'
                      ? 'border-sky-300 bg-white text-sky-900 hover:bg-sky-100'
                      : 'border-[#DCE1E8] bg-white text-[#334155] hover:bg-[#F1F5F9]'
                  }`}
                >
                  + {d.name}
                </button>
              ))}
              <div className="w-px h-4 bg-sky-200 mx-0.5 shrink-0" />
              <button
                type="button"
                onClick={() => {
                  setMepConnectFromId(null);
                  setTool((t) => (t === 'mep_run' ? 'select' : 'mep_run'));
                }}
                className={`px-2.5 py-0.5 rounded-md text-[10.5px] font-semibold whitespace-nowrap shrink-0 ${
                  tool === 'mep_run'
                    ? 'bg-[#1E5EFF] text-white shadow-sm'
                    : 'border border-sky-300 bg-white text-[#171E29] hover:bg-sky-100'
                }`}
              >
                {tool === 'mep_run'
                  ? `Đang vẽ (${MEP_HOST_DEFS[activeMepHost].short} ${activeMepElevation.toFixed(2)}m)`
                  : '4. Vẽ ống/dây (2D/3D)'}
              </button>
              <button
                type="button"
                disabled={selection?.type !== 'furniture' && !mepConnectFromId}
                onClick={() => {
                  if (mepConnectFromId) {
                    setMepConnectFromId(null);
                  } else if (selection?.type === 'furniture') {
                    setTool('select');
                    setMepConnectFromId(selection.id);
                  }
                }}
                title="Chọn 1 thiết bị nguồn trước, bấm nút này rồi click thiết bị đầu cuối để tự đi ống vuông góc!"
                className={`flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold whitespace-nowrap shrink-0 disabled:opacity-40 ${
                  mepConnectFromId
                    ? 'bg-emerald-600 text-white'
                    : 'border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                }`}
              >
                <Link2 className="w-3 h-3" />
                {mepConnectFromId ? 'Chọn thiết bị đích...' : 'Tự nối nguồn → đích'}
              </button>
              <button
                type="button"
                disabled={selection?.type !== 'furniture'}
                onClick={() => {
                  if (selection?.type === 'furniture') handleAutoRouteDrain(selection.id);
                }}
                title="Chọn 1 thiết bị thoát nước (phễu, lavabo, WC, hố ga...) để tự động vẽ ống thoát có độ dốc i=1.8%"
                className="flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold whitespace-nowrap shrink-0 border border-cyan-300 bg-cyan-50 text-cyan-900 hover:bg-cyan-100 disabled:opacity-40"
              >
                <Droplets className="w-3 h-3" /> Tự thoát nước (i=1.8%)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* NON-BLOCKING SINGLE CONTEXTUAL SUB-BAR: FOUNDATION */}
      {(viewMode === '2d' || viewMode === '3d') && subBarOpen && activeContextBar === 'foundation' && (
        <div className="shrink-0 border-b border-amber-200 bg-amber-50/80 px-2.5 sm:px-4 py-1.5 flex items-center gap-1.5 overflow-x-auto">
          <span className="text-[11px] font-bold text-amber-900 whitespace-nowrap shrink-0">Móng:</span>
          {(Object.keys(FOUNDATION_DEFS) as FoundationKind[]).map((fk) => (
            <button
              key={fk}
              type="button"
              onClick={() => {
                setActiveFoundationKind(fk);
                setTool('foundation');
              }}
              className={`px-2 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                activeFoundationKind === fk && tool === 'foundation'
                  ? 'bg-amber-600 text-white shadow-sm'
                  : 'bg-white border border-amber-200/80 text-[#334155] hover:bg-amber-100'
              }`}
            >
              {FOUNDATION_DEFS[fk].short}
            </button>
          ))}
          <div className="w-px h-4 bg-amber-300/60 mx-0.5 shrink-0" />
          <button
            type="button"
            onClick={() => handleAutoGenerateFoundations()}
            className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#171E29] text-white text-[11px] font-semibold hover:bg-[#263245] whitespace-nowrap shrink-0"
          >
            <Wand2 className="w-3 h-3" /> Tự sinh móng & hố đào
          </button>
          <div className="w-px h-4 bg-amber-300/60 mx-0.5 shrink-0" />
          <button
            type="button"
            onClick={() => {
              const b = computePlanBounds(planRef.current);
              handleAddFurnitureAt('septic_tank', Math.round((b.cx + 1.2) * 20) / 20, Math.round((b.maxY - 1.2) * 20) / 20, 0, 0);
            }}
            className="px-2 py-1 rounded-md border border-slate-300 bg-white text-[11px] font-semibold text-[#171E29] hover:bg-slate-100 whitespace-nowrap shrink-0"
            title="Đặt bể tự hoại 3 ngăn bê tông âm đất dưới hố móng"
          >
            + Bể phốt 3 ngăn
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveMepSystem('drain_waste');
              setActiveMepHost('underground');
              setActiveMepElevation(-0.45);
              setTool('mep_run');
              handleCommitPlan((prev) => ({
                ...prev,
                settings: { ...prev.settings, showMep: true },
              }));
            }}
            className={`px-2 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap shrink-0 ${
              tool === 'mep_run' && activeMepHost === 'underground'
                ? 'bg-sky-600 text-white'
                : 'border border-sky-300 bg-sky-50 text-sky-900 hover:bg-sky-100'
            }`}
            title="Vẽ tuyến ống thoát nước thải âm đất (-0.45m) ngay trong mặt bằng móng 3D"
          >
            Ống thoát ngầm
          </button>
          <button
            type="button"
            onClick={() => setTool('dimension')}
            className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap shrink-0 ${
              tool === 'dimension'
                ? 'bg-[#1E5EFF] text-white'
                : 'border border-[#DCE1E8] bg-white text-[#334155] hover:bg-[#F1F5F9]'
            }`}
          >
            <Ruler className="w-3 h-3" /> Đo Dim
          </button>
          {(plan.foundations?.length || 0) === 0 && (
            <span className="text-[10.5px] font-medium text-amber-800 whitespace-nowrap shrink-0 ml-1">
              (Chưa có móng — chạm để đặt hoặc bấm Tự sinh)
            </span>
          )}
        </div>
      )}

      {/* NON-BLOCKING SINGLE CONTEXTUAL SUB-BAR: ROOF */}
      {(viewMode === '2d' || viewMode === '3d') && subBarOpen && activeContextBar === 'roof' && (
        <div className="shrink-0 border-b border-orange-200 bg-orange-50/80 px-2.5 sm:px-4 py-1.5 flex items-center gap-1.5 overflow-x-auto">
          <span className="text-[11px] font-bold text-orange-900 whitespace-nowrap shrink-0">Mái:</span>
          {(Object.keys(ROOF_DEFS) as RoofKind[]).map((rk) => (
            <button
              key={rk}
              type="button"
              onClick={() => {
                setActiveRoofKind(rk);
                setTool('roof');
              }}
              className={`px-2 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                activeRoofKind === rk
                  ? 'bg-orange-600 text-white shadow-sm'
                  : 'bg-white border border-orange-200/80 text-[#334155] hover:bg-orange-100'
              }`}
            >
              {ROOF_DEFS[rk].name}
            </button>
          ))}
          <div className="w-px h-4 bg-orange-300/60 mx-0.5 shrink-0" />
          <button
            type="button"
            onClick={() => handleAutoGenerateRoof(activeRoofKind)}
            className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#171E29] text-white text-[11px] font-semibold hover:bg-[#263245] whitespace-nowrap shrink-0"
          >
            <Wand2 className="w-3 h-3" /> Tự tạo mái khớp nhà
          </button>
          <button
            type="button"
            onClick={() =>
              handleCommitPlan((prev) => ({
                ...prev,
                settings: { ...prev.settings, showRoofs: prev.settings.showRoofs === false ? true : false },
              }))
            }
            className="px-2 py-1 rounded-md border border-[#DCE1E8] bg-white text-[11px] font-medium text-[#334155] hover:bg-[#F1F5F9] whitespace-nowrap shrink-0"
          >
            {plan.settings.showRoofs === false ? 'Hiện mái' : 'Ẩn mái'}
          </button>
        </div>
      )}

      {/* Clash Warnings Popover */}
      {clashOpen && clashes.length > 0 && (
        <div className="fixed top-[54px] right-4 z-50 w-[320px] max-w-[92vw] rounded-xl border border-amber-300 bg-white shadow-xl overflow-hidden">
          <div className="px-3 py-2 bg-amber-50 border-b border-amber-200 flex items-center justify-between">
            <span className="text-xs font-semibold text-amber-900">
              Cảnh báo chồng chéo ({clashes.length})
            </span>
            <button
              type="button"
              onClick={() => setClashOpen(false)}
              className="text-[11px] text-amber-700 hover:underline"
            >
              Đóng
            </button>
          </div>
          <div className="max-h-[260px] overflow-y-auto divide-y divide-[#EEF1F5]">
            {clashes.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setActiveLevel(c.level);
                  if (c.target) setSelection(c.target);
                  setClashOpen(false);
                }}
                className="w-full px-3 py-2 text-left hover:bg-[#FFFBEB] transition-colors"
              >
                <div className="text-[11px] font-semibold text-[#171E29]">{c.title}</div>
                <div className="text-[10px] text-[#64748B] mt-0.5 leading-snug">{c.description}</div>
                <div className="text-[9.5px] text-amber-700 mt-0.5">
                  Tầng {c.level + 1} · Bấm để nhảy tới & chọn đối tượng
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* MAIN STUDIO WORKSPACE */}
      <main className="flex-1 flex overflow-hidden relative">
        {/* Compact 6-Group Left Tool Rail (replaces 19-button vertical list) */}
        {(viewMode === '2d' || viewMode === '3d') && (
          <div className="relative w-[68px] sm:w-[74px] shrink-0 border-r border-[#E2E6EC] bg-white flex flex-col items-center py-2 px-1 gap-1.5 z-30">
            {TOOL_GROUPS.map((grp) => {
              const Icon = grp.icon;
              const isToolActive = grp.tools.some((t) => t.id === tool);
              const isOpen = openToolGroup === grp.id;
              const active = isOpen || isToolActive;
              return (
                <button
                  key={grp.id}
                  type="button"
                  title={grp.tooltip}
                  onClick={() => {
                    if (grp.openCatalog && grp.catalogTab) {
                      setCatalogNav({
                        tab: grp.catalogTab,
                        subView: grp.catalogSubView,
                        nonce: Date.now(),
                      });
                      setLeftOpen(true);
                    }
                    if (grp.id === 'objects_gh') {
                      setOpenToolGroup(null);
                      return;
                    }
                    setOpenToolGroup((prev) => (prev === grp.id ? null : grp.id));
                    if (grp.tools.length > 0 && !grp.tools.some((t) => t.id === tool)) {
                      setTool(grp.tools[0].id);
                    }
                  }}
                  className={`w-full rounded-xl py-2 px-1 flex flex-col items-center justify-center gap-1 transition-colors shrink-0 ${
                    active
                      ? 'bg-[#1E5EFF] text-white shadow-sm'
                      : 'text-[#475569] hover:bg-[#F1F3F6] hover:text-[#171E29]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="text-[9.5px] font-semibold leading-tight text-center">
                    {grp.short}
                  </span>
                </button>
              );
            })}

            {/* Contextual flyout popover for tools inside the selected group */}
            {openToolGroup && (() => {
              const grp = TOOL_GROUPS.find((g) => g.id === openToolGroup);
              if (!grp || grp.tools.length === 0) return null;
              return (
                <div className="absolute left-[72px] sm:left-[78px] top-2 z-50 w-[196px] rounded-xl border border-[#DCE1E8] bg-white p-1.5 shadow-xl">
                  <div className="flex items-center justify-between px-2 py-1 mb-1 border-b border-[#F1F5F9]">
                    <span className="text-[11px] font-bold text-[#171E29]">{grp.label}</span>
                    <button
                      type="button"
                      onClick={() => setOpenToolGroup(null)}
                      className="text-[10px] text-[#64748B] hover:text-[#171E29]"
                    >
                      Đóng
                    </button>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    {grp.tools.map((t) => {
                      const TIcon = t.icon;
                      const tActive = tool === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          title={t.label}
                          onClick={() => {
                            setTool(t.id);
                            setOpenToolGroup(null);
                          }}
                          className={`flex items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs font-medium transition-colors ${
                            tActive
                              ? 'bg-[#1E5EFF] text-white'
                              : 'text-[#334155] hover:bg-[#F1F5F9]'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <TIcon className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{t.short}</span>
                          </span>
                          {t.keyHint && (
                            <span
                              className={`text-[9.5px] font-mono-num px-1 rounded ${
                                tActive ? 'bg-white/20 text-white' : 'bg-[#F1F5F9] text-[#64748B]'
                              }`}
                            >
                              {t.keyHint}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* Mobile backdrop when overlay drawer is open */}
        {(leftOpen || rightOpen) && (viewMode === '2d' || viewMode === '3d') && (
          <div
            className="absolute inset-0 bg-black/30 z-20 lg:hidden"
            onClick={closeMobileDrawers}
          />
        )}

        {/* Left Catalog Drawer (overlay on < lg, pinned on lg+) */}
        {leftOpen && (viewMode === '2d' || viewMode === '3d') && (
          <div className="absolute lg:static inset-y-0 top-0 left-0 z-30 lg:z-auto h-full shadow-xl lg:shadow-none">
            <CatalogPanel
              tool={tool}
              phase={phase}
              selection={selection}
              activeOpeningKind={activeOpeningKind}
              customModels={customModels}
              onSelectOpeningKind={(kind, t) => {
                setActiveOpeningKind(kind);
                setTool(t);
              }}
              onAddFurniture={handleAddFurnitureCenter}
              onAddRoomPreset={handleAddRoomPreset}
              onStartRoof={(rk) => {
                setActiveRoofKind(rk);
                setPhase('roof');
                setTool('roof');
              }}
              onStartFoundation={(fk) => {
                setActiveFoundationKind(fk);
                setActiveLevel(-1);
                setPhase('foundation');
                setTool('foundation');
              }}
              onStartDrainStream={(sk) => {
                setActiveStreamKind(sk);
                setTool('drain_stream');
              }}
              onAutoGenerateColumns={handleAutoGenerateColumns}
              onStartTool={(t) => setTool(t)}
              onQuickMepPlace={handleQuickMepPlace}
              onAddCustomModel={handleAddCustomModel}
              onAddBuiltinGlb={handleAddBuiltinGlb}
              onImportGlbFile={handleImportGlbFile}
              onImportGlbUrl={handleImportGlbUrl}
              onDeleteCustomModel={handleDeleteCustomModel}
              onLoadTemplate={handleLoadTemplate}
              onApplyWallMaterial={handleApplyWallMaterial}
              onApplyFloorMaterial={handleApplyFloorMaterial}
              showLandBoundary={Boolean(plan.settings.showLandBoundary)}
              onToggleLandBoundary={handleToggleLandBoundary}
              pendingPlaceKind={pendingPlaceKind}
              onPickPendingPlace={(k) => {
                setPendingPlaceKind(k);
                if (k) setTool('select');
              }}
              recentKinds={recentKinds}
              onOpenGithubModal={() => setGithubModalOpen(true)}
              externalNav={catalogNav}
              onCloseMobile={() => setLeftOpen(false)}
            />
          </div>
        )}

        {/* Center Unobstructed Viewport */}
        <div className="flex-1 relative overflow-hidden min-w-0">
          {/* Stacked Contextual Floating Tool Strips (zero overlap) */}
          {(viewMode === '2d' || viewMode === '3d') && (
            <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center gap-1.5 max-w-[92vw]">
              {tool === 'paint' && (
                <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-[#D8DDE5] bg-white/96 px-3 py-1.5 shadow-md max-w-full overflow-x-auto">
                  <span className="text-[11px] font-semibold text-[#171E29] whitespace-nowrap">Đổ màu:</span>
                  <input
                    type="color"
                    value={paintConfig.color}
                    onChange={(e) => setPaintConfig((p) => ({ ...p, color: e.target.value }))}
                    title="Chọn màu tùy ý"
                    className="w-6 h-6 rounded border border-[#CBD5E1] cursor-pointer shrink-0"
                  />
                  {['#F3F2EE', '#ECE5D6', '#DCE7F0', '#E4EFE4', '#D6B898', '#9C968C', '#475569', '#B85042', '#2E5E4E'].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setPaintConfig((p) => ({ ...p, color: c }))}
                      style={{ backgroundColor: c }}
                      className={`w-5 h-5 rounded-full border shrink-0 ${paintConfig.color.toLowerCase() === c.toLowerCase() ? 'ring-2 ring-[#1E5EFF] border-white' : 'border-black/20'}`}
                    />
                  ))}
                  <select
                    value={paintConfig.wallMat}
                    onChange={(e) => setPaintConfig((p) => ({ ...p, wallMat: e.target.value as WallMaterialId }))}
                    className="rounded border border-[#DCE1E8] bg-[#F8F9FB] px-1.5 py-0.5 text-[11px] text-[#171E29]"
                    title="Vật liệu tường"
                  >
                    {WALL_MATERIALS.map((m) => (
                      <option key={m.id} value={m.id}>{m.name}</option>
                    ))}
                  </select>
                  <select
                    value={paintConfig.floorMat}
                    onChange={(e) => setPaintConfig((p) => ({ ...p, floorMat: e.target.value as FloorMaterialId }))}
                    className="rounded border border-[#DCE1E8] bg-[#F8F9FB] px-1.5 py-0.5 text-[11px] text-[#171E29]"
                    title="Vật liệu sàn"
                  >
                    {FLOOR_MATERIALS.map((m) => (
                      <option key={m.id} value={m.id}>{m.name}</option>
                    ))}
                  </select>
                </div>
              )}

              {tool === 'dimension' && (
                <div className="pointer-events-auto flex items-center gap-1 rounded-xl border border-[#D8DDE5] bg-white/96 px-2.5 py-1.5 shadow-md max-w-full overflow-x-auto">
                  <span className="text-[11px] font-semibold text-[#171E29] mr-1 whitespace-nowrap">Chế độ Dim:</span>
                  {(
                    [
                      { id: 'center', label: 'Tim tường' },
                      { id: 'clear', label: 'Lọt lòng (LL)' },
                      { id: 'outer', label: 'Phủ bì (PB)' },
                    ] as const
                  ).map((dm) => (
                    <button
                      key={dm.id}
                      type="button"
                      onClick={() => handleDimModeChange(dm.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors ${
                        dimMode === dm.id
                          ? 'bg-[#1E5EFF] text-white'
                          : 'text-[#475569] hover:bg-[#F1F3F6]'
                      }`}
                    >
                      {dm.label}
                    </button>
                  ))}
                </div>
              )}



              {tool === 'merge_rooms' && (
                <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-emerald-300 bg-white/96 px-3 py-1.5 shadow-md max-w-full overflow-x-auto">
                  <GitMerge className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span className="text-[11px] font-semibold text-emerald-900 whitespace-nowrap">
                    Gộp phòng: {mergeRoomIds.length} đã chọn
                  </span>
                  <button
                    type="button"
                    disabled={mergeRoomIds.length < 2}
                    onClick={handleMergeSelectedRooms}
                    className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700 disabled:opacity-40 whitespace-nowrap"
                  >
                    Gộp thành 1 khối
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMergeRoomIds([]);
                      setTool('select');
                    }}
                    className="px-2 py-1 rounded-lg border border-[#DCE1E8] bg-white text-[11px] font-medium text-[#334155] hover:bg-[#F1F5F9] whitespace-nowrap"
                  >
                    Hủy
                  </button>
                </div>
              )}

              {tool === 'split_room' && (
                <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-indigo-200 bg-white/96 px-3 py-1.5 shadow-md max-w-full overflow-x-auto">
                  <SplitSquareHorizontal className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  <span className="text-[11px] font-semibold text-indigo-900 whitespace-nowrap">
                    Kẻ đường cắt qua phòng (chọn 2 điểm trong 2D)
                  </span>
                  <button
                    type="button"
                    onClick={() => setTool('select')}
                    className="px-2 py-0.5 rounded-lg border border-[#DCE1E8] bg-white text-[10.5px] font-medium text-[#334155] hover:bg-[#F1F5F9] whitespace-nowrap"
                  >
                    Hủy
                  </button>
                </div>
              )}

              {tool === 'drain_stream' && (
                <div className="pointer-events-auto flex items-center gap-1.5 rounded-xl border border-cyan-200 bg-white/96 px-2.5 py-1.5 shadow-md max-w-full overflow-x-auto">
                  <Waves className="w-3.5 h-3.5 text-cyan-600 shrink-0" />
                  <span className="text-[11px] font-semibold text-cyan-900 whitespace-nowrap">Thoát nước:</span>
                  {(Object.keys(DRAINAGE_STREAM_DEFS) as DrainageStreamKind[]).map((sk) => (
                    <button
                      key={sk}
                      type="button"
                      onClick={() => setActiveStreamKind(sk)}
                      className={`px-2 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors ${
                        activeStreamKind === sk
                          ? 'bg-cyan-600 text-white'
                          : 'bg-[#F8FAFC] text-[#334155] hover:bg-cyan-50'
                      }`}
                    >
                      {DRAINAGE_STREAM_DEFS[sk].short}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setTool('select')}
                    className="px-2 py-1 rounded-lg border border-[#DCE1E8] bg-white text-[11px] font-medium text-[#334155] hover:bg-[#F1F5F9] whitespace-nowrap"
                  >
                    Xong
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Right-edge Planner 5D Rail (2D/3D/Visit, Wall view, Up/Down floors, Compass, Scale bar) */}
          {(viewMode === '2d' || viewMode === '3d') && (
            <PlannerRightRail
              viewMode={viewMode}
              wallCut={wallCut}
              activeLevel={activeLevel}
              levels={levels}
              headingDeg={camHeadingDeg}
              canvasPpm={canvasPpm}
              onChangeViewMode={setViewMode}
              onChangeWallCut={setWallCut}
              onStepLevel={(dir) => {
                if (dir === 'up') {
                  const higher = levels.filter((l) => l.index > activeLevel);
                  if (higher[0]) {
                    setActiveLevel(higher[0].index);
                    setShowAllLevels(false);
                  }
                } else {
                  const lower = levels.filter((l) => l.index < activeLevel);
                  if (lower.length > 0) {
                    const next = lower[lower.length - 1];
                    setActiveLevel(next.index);
                    setShowAllLevels(false);
                    if (next.index === -1) setPhase('foundation');
                  }
                }
              }}
            />
          )}

          {/* Top-Right Contextual Quick Action Pill (Duplicate / Split Breakpoint / Delete!) */}
          {(viewMode === '2d' || viewMode === '3d') && selection && (
            <div className="absolute top-3 right-14 z-10 flex items-center gap-1 rounded-xl bg-[#1E293B]/92 px-2 py-1 text-white shadow-lg">
              {selection.type === 'wall' && (
                <button
                  type="button"
                  onClick={handleSplitSelectedWall}
                  title="Tách đôi tường tạo điểm gãy kéo bẻ góc tùy ý"
                  className="flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-white/15 text-[11px] font-medium"
                >
                  <Scissors className="w-3.5 h-3.5 text-sky-300" />
                  <span className="hidden sm:inline">Tách điểm gãy</span>
                </button>
              )}
              {selection.type === 'room' && (
                <button
                  type="button"
                  onClick={() => setRoomSelectMode((m) => (m === 'both' ? 'floor' : 'both'))}
                  className="px-2 py-1 rounded-lg hover:bg-white/15 text-[11px] font-medium"
                  title="Chuyển đổi chọn cả nền + tường bao hoặc chỉ nền"
                >
                  {roomSelectMode === 'both' ? 'Nền + Tường' : 'Chỉ nền'}
                </button>
              )}
              {(selection.type === 'furniture' || selection.type === 'room' || selection.type === 'wall') && (
                <button
                  type="button"
                  onClick={handleDuplicateSelected}
                  title="Nhân bản đối tượng"
                  className="p-1.5 rounded-lg hover:bg-white/15"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete' }));
                }}
                title="Xóa đối tượng"
                className="p-1.5 rounded-lg hover:bg-red-500/30 text-red-400"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Bottom-Center Floating Numeric Editor Pill (Home Designer 3D exact pattern!) */}
          {viewMode === '2d' && selection?.type === 'wall' && (() => {
            const w = plan.walls.find((x) => x.id === selection.id);
            if (!w) return null;
            const len = wallLength(w);
            return (
              <div className="absolute bottom-14 left-1/2 -translate-x-1/2 z-10 flex items-center gap-4 rounded-xl bg-[#1E293B]/92 px-4 py-2 text-white shadow-xl">
                <label className="flex flex-col text-[10px] text-slate-300">
                  Độ dày (cm)
                  <input
                    type="number"
                    step={1}
                    min={5}
                    max={50}
                    value={Math.round(w.thickness * 100)}
                    onChange={(e) => {
                      const cm = parseFloat(e.target.value);
                      if (!Number.isNaN(cm) && cm >= 5) {
                        handleChangeWallThickness(w.id, cm / 100);
                      }
                    }}
                    className="w-16 bg-transparent border-b border-slate-500 text-sm font-mono-num font-semibold text-white outline-none focus:border-sky-400"
                  />
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setDimEditReq({
                      kind: 'wall',
                      id: w.id,
                      label: 'Chiều dài tường',
                      currentMeters: len,
                      isDriving: true,
                      anchorMode: 'keepA',
                    })
                  }
                  className="flex flex-col text-left text-[10px] text-slate-300 hover:text-sky-300"
                  title="Bấm để sửa chiều dài với chế độ neo Giữ A / Giữ B / Chia đều"
                >
                  Chiều dài (bấm sửa)
                  <span className="text-sm font-mono-num font-semibold text-white border-b border-sky-400">
                    {Math.round(len * 1000)} mm
                  </span>
                </button>
              </div>
            );
          })()}

          {viewMode === '2d' && selection?.type === 'room' && (() => {
            const r = plan.rooms.find((x) => x.id === selection.id);
            if (!r) return null;
            const lv = levels.find((l) => l.index === (r.level ?? 0));
            return (
              <div className="absolute bottom-14 left-1/2 -translate-x-1/2 z-10 flex items-center gap-4 rounded-xl bg-[#1E293B]/92 px-4 py-2 text-white shadow-xl">
                <label className="flex flex-col text-[10px] text-slate-300">
                  Độ dày sàn (cm)
                  <input
                    type="number"
                    step={1}
                    min={0}
                    max={40}
                    value={Math.round((r.floorThickness ?? 0.12) * 100)}
                    onChange={(e) => {
                      const cm = parseFloat(e.target.value);
                      if (!Number.isNaN(cm) && cm >= 0) {
                        handleCommitPlan((prev) => ({
                          ...prev,
                          rooms: prev.rooms.map((x) => (x.id === r.id ? { ...x, floorThickness: cm / 100 } : x)),
                        }));
                      }
                    }}
                    className="w-16 bg-transparent border-b border-slate-500 text-sm font-mono-num font-semibold text-white outline-none focus:border-sky-400"
                  />
                </label>
                <label className="flex flex-col text-[10px] text-slate-300">
                  Chiều cao phòng (m)
                  <input
                    type="number"
                    step={0.1}
                    min={2.2}
                    max={6.0}
                    value={lv?.height ?? 3.0}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (!Number.isNaN(val)) handleUpdateLevelHeight(r.level ?? 0, val);
                    }}
                    className="w-20 bg-transparent border-b border-slate-500 text-sm font-mono-num font-semibold text-white outline-none focus:border-sky-400"
                  />
                </label>
                <div className="flex flex-col text-[10px] text-slate-300 pl-2 border-l border-white/15">
                  Diện tích
                  <span className="text-sm font-mono-num font-semibold text-emerald-300">
                    {getRoomArea(r).toFixed(1)} m²
                  </span>
                </div>
              </div>
            );
          })()}

          {viewMode === '2d' && (
            <Canvas2D
              plan={plan}
              tool={tool}
              drawContinuity={drawContinuity}
              phase={phase}
              activeLevel={activeLevel}
              clashIds={clashIds}
              activeOpeningKind={activeOpeningKind}
              dimMode={dimMode}
              activeMepSystem={activeMepSystem}
              activeMepHost={activeMepHost}
              activeMepElevation={activeMepElevation}
              activeStreamKind={activeStreamKind}
              activeRoofKind={activeRoofKind}
              activeFoundationKind={activeFoundationKind}
              roomSelectMode={roomSelectMode}
              mergeRoomIds={mergeRoomIds}
              onToggleMergeRoom={handleToggleMergeRoom}
              mepConnectFromId={mepConnectFromId}
              onMepDeviceClick={(item) => handleMepDeviceAutoConnect(item.id)}
              paintConfig={paintConfig}
              selection={selection}
              onSelect={setSelection}
              onCommitPlan={handleCommitPlan}
              onPreviewPlan={handlePreviewPlan}
              onAddFurnitureAt={handleAddFurnitureAt}
              onCancelTool={() => setTool('select')}
              onEditDimension={handleOpenDimensionEdit}
              onZoomChange={setCanvasPpm}
              selectedFurnitureIds={activeMultiSelectIds}
              onToggleMultiSelect={handleToggleMultiSelect}
              onClearMultiSelect={handleClearMultiSelect}
              pendingPlaceKind={pendingPlaceKind}
              onPlaceFurnitureItem={handlePlaceFurnitureItem}
              onClearPendingPlace={() => setPendingPlaceKind(null)}
            />
          )}

          {viewMode === '2d' && activeMultiSelectIds.length >= 2 && (
            <MultiSelectBar
              count={activeMultiSelectIds.length}
              onAlign={handleAlignMulti}
              onDistribute={handleDistributeMulti}
              onClear={handleClearMultiSelect}
            />
          )}

          {(viewMode === '3d' || viewMode === 'walk') && (
            <Viewport3D
              plan={plan}
              mode={viewMode}
              tool={tool}
              drawContinuity={drawContinuity}
              gizmoMode={gizmoMode}
              activeLevel={activeLevel}
              showAllLevels={showAllLevels}
              renderStyle={renderStyle}
              activeOpeningKind={activeOpeningKind}
              paintConfig={paintConfig}
              phase={phase}
              selection={selection}
              lighting={lighting}
              wallCut={wallCut}
              envOptions={envOptions}
              activeMepSystem={activeMepSystem}
              activeMepHost={activeMepHost}
              activeMepElevation={activeMepElevation}
              activeStreamKind={activeStreamKind}
              activeFoundationKind={activeFoundationKind}
              mepConnectFromId={mepConnectFromId}
              onMepDeviceClick={handleMepDeviceAutoConnect}
              onLightingChange={setLighting}
              onWallCutChange={setWallCut}
              onRenderStyleChange={setRenderStyle}
              onEnvOptionsChange={setEnvOptions}
              onGizmoModeChange={setGizmoMode}
              onSelect={setSelection}
              onCommitPlan={handleCommitPlan}
              onPreviewPlan={handlePreviewPlan}
              onAddFurnitureAt={handleAddFurnitureAt}
              onHeadingChange={setCamHeadingDeg}
              pendingPlaceKind={pendingPlaceKind}
              onPlaceFurnitureItem={handlePlaceFurnitureItem}
              onClearPendingPlace={() => setPendingPlaceKind(null)}
            />
          )}

          {viewMode === 'svg' && <SvgLayerStudio plan={plan} />}

          {/* Desktop floating restore buttons when side drawers are collapsed */}
          {(viewMode === '2d' || viewMode === '3d') && !leftOpen && (
            <button
              type="button"
              onClick={() => setLeftOpen(true)}
              title="Mở thư viện"
              className="hidden lg:flex absolute top-12 left-3 z-10 p-2 rounded-lg border border-[#D8DDE5] bg-white/95 text-[#334155] shadow-sm hover:bg-white"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          )}
          {(viewMode === '2d' || viewMode === '3d') && !rightOpen && (
            <button
              type="button"
              onClick={() => setRightOpen(true)}
              title="Mở thuộc tính"
              className="hidden lg:flex absolute top-3 right-3 p-2 rounded-lg border border-[#D8DDE5] bg-white/95 text-[#334155] shadow-sm hover:bg-white"
            >
              <PanelRightOpen className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Right Properties Inspector (overlay on < lg, pinned on lg+) */}
        {rightOpen && (viewMode === '2d' || viewMode === '3d') && (
          <div className="absolute lg:static inset-y-0 top-0 right-0 z-30 lg:z-auto h-full shadow-xl lg:shadow-none">
            <InspectorPanel
              plan={plan}
              selection={selection}
              onCommitPlan={handleCommitPlan}
              onSelect={setSelection}
              onAutoRouteDrain={handleAutoRouteDrain}
              onRegenerateFoundations={(fk) => handleAutoGenerateFoundations(fk)}
              onStartTool={(t) => setTool(t)}
              onQuickAddOpeningOnWall={handleQuickAddOpeningOnWall}
              onQuickAddOnSelection={handleAddFurnitureCenter}
              onOpenDimEdit={setDimEditReq}
              onChangeWallThickness={handleChangeWallThickness}
              onToggleWallVisibility={handleToggleWallVisibility}
              onCloseMobile={() => setRightOpen(false)}
            />
          </div>
        )}
      </main>

      <DimEditModal
        request={dimEditReq}
        onClose={() => setDimEditReq(null)}
        onApply={handleApplyDimEdit}
      />

      <ProjectsModal
        open={projectsOpen}
        projects={projects}
        activeId={activeId}
        onClose={() => setProjectsOpen(false)}
        onOpenProject={(p) => {
          setPlan(p);
          setActiveId(p.id);
          setHistoryPast([]);
          setHistoryFuture([]);
          setSelection(null);
        }}
        onNewBlank={() => handleLoadTemplate('tpl_blank')}
        onDeleteProject={(id) => {
          setProjects((prev) => {
            const next = prev.filter((p) => p.id !== id);
            localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
            if (activeId === id && next[0]) {
              setPlan(next[0]);
              setActiveId(next[0].id);
            }
            return next;
          });
        }}
        onImportJson={(p) => {
          setPlan(p);
          setActiveId(p.id);
          persistPlan(p);
          setViewMode('2d');
        }}
      />

      <GithubModelBrowserModal
        open={githubModalOpen}
        onClose={() => setGithubModalOpen(false)}
        onSaved={(asset) => setCustomModels((prev) => [asset, ...prev])}
      />
    </div>
  );
}
