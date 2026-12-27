import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ConstructionPhase,
  DimensionLine,
  DimMode,
  DrainageStream,
  DrainageStreamKind,
  DrawContinuity,
  FloorMaterialId,
  FloorPlan,
  FoundationItem,
  FoundationKind,
  FurnitureItem,
  FurnitureKind,
  MepHostSurface,
  MepPoint,
  MepRun,
  MepSystem,
  Opening,
  OpeningKind,
  RoofKind,
  RoomZone,
  SelectionTarget,
  ToolMode,
  Vec2,
  Wall,
  WallMaterialId,
} from '../types/plan';
import {
  clamp,
  computeDimensionGeometry,
  computePlanBounds,
  dist,
  findBestSnapPoint,
  findNearestWall,
  formatArea,
  formatLength,
  getLevelFloorBounds,
  getOpeningWorldCenter,
  getRoomArea,
  getRoomBoundaryWalls,
  getRoomCentroid,
  getRoomPolygon,
  isPointInRoom,
  projectPointToSegment,
  resizeRoomEdgeAndCoupledWalls,
  RoomEdgeSide,
  SnapResult,
  snapValue,
  splitRoomByLine,
  splitWallAtPoint,
  translateRoom,
  uid,
  wallAngle,
  wallLength,
} from '../utils/geometry';
import { defaultSnapController, SnapEngineResult } from '../engine/snapEngine';
import { solveWallTranslation } from '../engine/constraintSolver';
import { drawSnapEngineOverlay } from '../engine/snapOverlay';
import { finalizePlacedItem, resolvePlacement } from '../engine/placementEngine';
import { getHostTypeLabel } from '../engine/catalogMeta';
import { DRAINAGE_STREAM_DEFS, FOUNDATION_DEFS, generateAutoRoof, MEP_HOST_DEFS, MEP_SYSTEM_DEFS } from '../three/architecturalSystems';
import { FLOOR_MATERIALS, getCatalogItem, OPENING_DEFS } from '../data/catalog';
import { Eye, EyeOff, Maximize2, Minus, Plus, Ruler } from 'lucide-react';

interface Canvas2DProps {
  plan: FloorPlan;
  tool: ToolMode;
  drawContinuity?: DrawContinuity;
  phase: ConstructionPhase;
  activeLevel: number;
  clashIds: Set<string>;
  activeOpeningKind: OpeningKind;
  dimMode?: DimMode;
  activeMepSystem?: MepSystem;
  activeMepHost?: MepHostSurface;
  activeMepElevation?: number;
  activeStreamKind?: DrainageStreamKind;
  activeRoofKind?: RoofKind;
  activeFoundationKind?: FoundationKind;
  roomSelectMode?: 'both' | 'floor';
  mergeRoomIds?: string[];
  onToggleMergeRoom?: (roomId: string) => void;
  mepConnectFromId?: string | null;
  onMepDeviceClick?: (item: FurnitureItem) => void;
  paintConfig: { wallMat: WallMaterialId; floorMat: FloorMaterialId; color: string };
  selection: SelectionTarget;
  onSelect: (target: SelectionTarget) => void;
  onCommitPlan: (updater: (prev: FloorPlan) => FloorPlan) => void;
  onPreviewPlan: (updater: (prev: FloorPlan) => FloorPlan) => void;
  onAddFurnitureAt: (kind: FurnitureKind, x: number, y: number) => void;
  onCancelTool: () => void;
  onEditDimension?: (dimId: string) => void;
  onZoomChange?: (ppm: number) => void;
  selectedFurnitureIds?: string[];
  onToggleMultiSelect?: (id: string) => void;
  onClearMultiSelect?: () => void;
  pendingPlaceKind?: FurnitureKind | null;
  onPlaceFurnitureItem?: (item: FurnitureItem) => void;
  onClearPendingPlace?: () => void;
}

interface ViewState {
  cx: number; // world center X
  cy: number; // world center Y
  ppm: number; // pixels per meter
}

type DragState =
  | { kind: 'pan'; startSX: number; startSY: number; startCX: number; startCY: number }
  | { kind: 'wall_end'; wallId: string; end: 1 | 2; linked: Array<{ wallId: string; end: 1 | 2 }> }
  | { kind: 'wall_move'; wallId: string; startWorld: Vec2; origPlan: FloorPlan; moved: boolean; constrainPerp: boolean }
  | { kind: 'opening_move'; openingId: string; wallId: string }
  | { kind: 'furniture_move'; id: string; dx: number; dy: number }
  | { kind: 'furniture_rotate'; id: string }
  | { kind: 'furniture_resize'; id: string; handle: 'se' | 'ne' | 'sw' | 'nw'; orig: FurnitureItem }
  | { kind: 'room_move'; id: string; startWorld: Vec2; orig: RoomZone }
  | { kind: 'room_resize'; id: string; orig: RoomZone }
  | { kind: 'room_edge'; id: string; side: RoomEdgeSide; startWorld: Vec2; origRoom: RoomZone; origWalls: Wall[]; origRooms: RoomZone[] }
  | { kind: 'dim_offset'; id: string; orig: DimensionLine }
  | { kind: 'fd_move'; id: string; startWorld: Vec2; orig: FoundationItem }
  | { kind: 'room_draw'; start: Vec2; current: Vec2 };

export const Canvas2D: React.FC<Canvas2DProps> = ({
  plan,
  tool,
  drawContinuity = 'single',
  phase,
  activeLevel,
  clashIds,
  activeOpeningKind,
  dimMode = 'outer',
  activeMepSystem = 'water_cold',
  activeMepHost = 'wall',
  activeMepElevation = 0.45,
  activeStreamKind = 'stream',
  activeRoofKind = 'tile_hip',
  activeFoundationKind = 'isolated_pad',
  roomSelectMode = 'both',
  mergeRoomIds = [],
  onToggleMergeRoom,
  mepConnectFromId = null,
  onMepDeviceClick,
  paintConfig,
  selection,
  onSelect,
  onCommitPlan,
  onPreviewPlan,
  onAddFurnitureAt,
  onCancelTool,
  onEditDimension,
  onZoomChange,
  selectedFurnitureIds = [],
  onToggleMultiSelect,
  onClearMultiSelect,
  pendingPlaceKind = null,
  onPlaceFurnitureItem,
  onClearPendingPlace,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [view, setView] = useState<ViewState>({ cx: 5, cy: 3.6, ppm: 76 });
  const [hoverWorld, setHoverWorld] = useState<Vec2>({ x: 0, y: 0 });
  const [drawStart, setDrawStart] = useState<Vec2 | null>(null);
  const [dimStart, setDimStart] = useState<Vec2 | null>(null);
  const [splitStart, setSplitStart] = useState<Vec2 | null>(null);
  const [mepDraft, setMepDraft] = useState<MepPoint[]>([]);
  const [streamDraft, setStreamDraft] = useState<Vec2[]>([]);
  const [spaceDown, setSpaceDown] = useState(false);
  const [roomPreview, setRoomPreview] = useState<{ start: Vec2; current: Vec2 } | null>(null);
  const [snapResult, setSnapResult] = useState<SnapEngineResult | null>(null);
  const [typedLen, setTypedLen] = useState('');
  const altHeldRef = useRef(false);

  useEffect(() => {
    onZoomChange?.(view.ppm);
  }, [view.ppm, onZoomChange]);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      altHeldRef.current = ev.altKey;
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
    };
  }, []);

  const dragRef = useRef<DragState | null>(null);
  const activePointersRef = useRef<Map<number, Vec2>>(new Map());
  const pinchStartRef = useRef<{ dist: number; ppm: number; midWorld: Vec2 } | null>(null);
  const planRef = useRef(plan);
  planRef.current = plan;
  const hoverWorldRef = useRef(hoverWorld);
  hoverWorldRef.current = hoverWorld;
  const drawStartRef = useRef(drawStart);
  drawStartRef.current = drawStart;
  const typedLenRef = useRef(typedLen);
  typedLenRef.current = typedLen;
  const didFitRef = useRef<string | null>(null);

  const fitView = useCallback((targetPlan: FloorPlan) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const b = computePlanBounds(targetPlan);
    const pad = 2.6;
    const ppmX = rect.width / Math.max(4, b.width + pad);
    const ppmY = rect.height / Math.max(4, b.height + pad);
    const ppm = clamp(Math.min(ppmX, ppmY), 22, 160);
    setView({ cx: b.cx, cy: b.cy, ppm });
  }, []);

  useEffect(() => {
    if (didFitRef.current !== plan.id && size.w > 100) {
      fitView(plan);
      didFitRef.current = plan.id;
    }
  }, [plan, size.w, fitView]);

  // Resize observer
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      setSize({ w: Math.max(100, Math.floor(r.width)), h: Math.max(100, Math.floor(r.height)) });
    };
    update();
    const obs = new ResizeObserver(update);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const commitMepDraft = useCallback(() => {
    setMepDraft((pts) => {
      if (pts.length >= 2) {
        const def = MEP_SYSTEM_DEFS[activeMepSystem];
        const run: MepRun = {
          id: uid('mep'),
          name: `${def.short} (${MEP_HOST_DEFS[activeMepHost].short})`,
          system: activeMepSystem,
          hostSurface: activeMepHost,
          points: pts,
          diameterMm: def.defaultDiameterMm,
          level: activeLevel,
        };
        onCommitPlan((prev) => ({ ...prev, mepRuns: [...(prev.mepRuns || []), run] }));
        onSelect({ type: 'mep', id: run.id });
      }
      return [];
    });
  }, [activeMepSystem, activeMepHost, activeLevel, onCommitPlan, onSelect]);

  const commitStreamDraft = useCallback(() => {
    setStreamDraft((pts) => {
      if (pts.length >= 2) {
        const def = DRAINAGE_STREAM_DEFS[activeStreamKind];
        const st: DrainageStream = {
          id: uid('str'),
          name: def.name,
          kind: activeStreamKind,
          points: pts,
          width: def.width,
          depth: def.depth,
          flowDir: 'forward',
          level: Math.max(0, activeLevel),
        };
        onCommitPlan((prev) => ({ ...prev, drainageStreams: [...(prev.drainageStreams || []), st] }));
        onSelect({ type: 'stream', id: st.id });
      }
      return [];
    });
  }, [activeStreamKind, activeLevel, onCommitPlan, onSelect]);

  // Cancel active chains when tool changes
  useEffect(() => {
    setDrawStart(null);
    setDimStart(null);
    setSplitStart(null);
    setRoomPreview(null);
    setMepDraft([]);
    setStreamDraft([]);
    setTypedLen('');
  }, [tool]);

  // Space for pan, Escape to finish drawing chain, direct CAD numeric length input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      if (e.code === 'Space') {
        setSpaceDown(true);
        return;
      }
      if (e.key === 'Escape') {
        if (pendingPlaceKind && onClearPendingPlace) {
          onClearPendingPlace();
          return;
        }
        if (mepDraft.length >= 2) commitMepDraft();
        else setMepDraft([]);
        if (streamDraft.length >= 2) commitStreamDraft();
        else setStreamDraft([]);
        setDrawStart(null);
        setDimStart(null);
        setSplitStart(null);
        setRoomPreview(null);
        setTypedLen('');
        onCancelTool();
        return;
      }
      if (e.key === 'Enter' && tool === 'mep_run' && mepDraft.length >= 2) {
        e.preventDefault();
        commitMepDraft();
        return;
      }
      if (e.key === 'Enter' && tool === 'drain_stream' && streamDraft.length >= 2) {
        e.preventDefault();
        commitStreamDraft();
        return;
      }

      // CAD direct-distance entry while drawing wall / partition / fence
      const isDrawingWall = (tool === 'wall' || tool === 'partition' || tool === 'fence') && drawStartRef.current;
      if (isDrawingWall) {
        if (/^[0-9.]$/.test(e.key)) {
          setTypedLen((prev) => (prev.length < 7 ? prev + e.key : prev));
          return;
        }
        if (e.key === 'Backspace' && typedLenRef.current.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          setTypedLen((prev) => prev.slice(0, -1));
          return;
        }
        if (e.key === 'Enter' && typedLenRef.current.length > 0) {
          const val = parseFloat(typedLenRef.current);
          const start = drawStartRef.current!;
          const cur = hoverWorldRef.current;
          if (Number.isFinite(val) && val >= 0.15) {
            const ang = Math.atan2(cur.y - start.y, cur.x - start.x);
            const lenM = planRef.current.settings.unit === 'cm' ? val / 100 : val;
            const pt: Vec2 = {
              x: Math.round((start.x + Math.cos(ang) * lenM) * 100) / 100,
              y: Math.round((start.y + Math.sin(ang) * lenM) * 100) / 100,
            };
            const isPart = tool === 'partition';
            const isFence = tool === 'fence';
            const newWall: Wall = {
              id: uid('w'),
              x1: start.x,
              y1: start.y,
              x2: pt.x,
              y2: pt.y,
              thickness: isFence ? 0.16 : isPart ? planRef.current.settings.defaultPartitionThickness : planRef.current.settings.defaultWallThickness,
              height: isFence ? 1.9 : planRef.current.settings.defaultWallHeight,
              material: isFence ? 'stone_split' : isPart ? 'plaster_cream' : 'plaster_white',
              color: isFence ? '#9C968C' : isPart ? '#ECE5D6' : '#F3F2EE',
              isPartition: isPart,
              isFence,
              level: activeLevel,
            };
            onCommitPlan((prev) => ({ ...prev, walls: [...prev.walls, newWall] }));
            onSelect({ type: 'wall', id: newWall.id });
            setDrawStart(drawContinuity === 'continuous' ? pt : null);
          }
          setTypedLen('');
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceDown(false);
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [onCancelTool, tool, drawContinuity, onCommitPlan, onSelect, commitMepDraft, commitStreamDraft, mepDraft.length, streamDraft.length, activeLevel, pendingPlaceKind, onClearPendingPlace]);

  const screenToWorld = useCallback(
    (sx: number, sy: number): Vec2 => ({
      x: view.cx + (sx - size.w / 2) / view.ppm,
      y: view.cy + (sy - size.h / 2) / view.ppm,
    }),
    [view, size]
  );

  const worldToScreen = useCallback(
    (wx: number, wy: number): Vec2 => ({
      x: size.w / 2 + (wx - view.cx) * view.ppm,
      y: size.h / 2 + (wy - view.cy) * view.ppm,
    }),
    [view, size]
  );

  const snapPoint = useCallback(
    (raw: Vec2, anchor?: Vec2 | null, altOverride?: boolean): SnapResult & { engine: SnapEngineResult } => {
      const altKey = altOverride ?? altHeldRef.current;
      const eng = defaultSnapController.snap(raw, planRef.current, {
        radius: Math.max(0.2, 18 / view.ppm),
        anchor,
        activeLevel,
        altKey,
      });
      const legacyKind =
        eng.type === 'perpendicular'
          ? 'perpendicular'
          : eng.type === 'none' && eng.polarAngleDeg !== null
          ? 'ortho'
          : eng.type;
      return {
        pt: eng.point,
        kind: legacyKind,
        label: eng.label,
        engine: eng,
      };
    },
    [view.ppm, activeLevel]
  );

  // Hit-testing helpers
  const hitTestFurnitureHandles = (sx: number, sy: number): DragState | null => {
    if (selection?.type !== 'furniture') return null;
    const f = plan.furniture.find((i) => i.id === selection.id);
    if (!f || f.locked) return null;
    const c = worldToScreen(f.x, f.y);
    const rad = (f.rotation * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const localToScreen = (lx: number, ly: number) => ({
      x: c.x + (lx * cos - ly * sin) * view.ppm,
      y: c.y + (lx * sin + ly * cos) * view.ppm,
    });

    // Rotation handle on top (-Y local)
    const rotH = localToScreen(0, -f.depth / 2 - 26 / view.ppm);
    if (dist(sx, sy, rotH.x, rotH.y) <= 12) {
      return { kind: 'furniture_rotate', id: f.id };
    }

    // 4 Corner resize handles
    const corners: Array<['nw' | 'ne' | 'se' | 'sw', number, number]> = [
      ['nw', -f.width / 2, -f.depth / 2],
      ['ne', f.width / 2, -f.depth / 2],
      ['se', f.width / 2, f.depth / 2],
      ['sw', -f.width / 2, f.depth / 2],
    ];
    for (const [h, lx, ly] of corners) {
      const p = localToScreen(lx, ly);
      if (dist(sx, sy, p.x, p.y) <= 10) {
        return { kind: 'furniture_resize', id: f.id, handle: h, orig: { ...f } };
      }
    }
    return null;
  };

  const hitTestFurniture = (wx: number, wy: number): FurnitureItem | null => {
    for (let i = plan.furniture.length - 1; i >= 0; i--) {
      const f = plan.furniture[i];
      if ((f.level ?? 0) !== activeLevel) continue;
      const dx = wx - f.x;
      const dy = wy - f.y;
      const rad = (-f.rotation * Math.PI) / 180;
      const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
      const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
      const pad = 0.08;
      if (Math.abs(lx) <= f.width / 2 + pad && Math.abs(ly) <= f.depth / 2 + pad) {
        return f;
      }
    }
    return null;
  };

  const hitTestOpening = (wx: number, wy: number): Opening | null => {
    const hiddenSet = new Set(plan.settings.hiddenWallIds || []);
    for (const op of plan.openings) {
      const w = plan.walls.find(
        (x) => x.id === op.wallId && (x.level ?? 0) === activeLevel && !hiddenSet.has(x.id)
      );
      if (!w) continue;
      const center = getOpeningWorldCenter(op, w);
      const hitR = Math.max(0.32, op.width * 0.45);
      if (dist(wx, wy, center.x, center.y) <= hitR) {
        return op;
      }
    }
    return null;
  };

  const hitTestWallEndpoint = (wx: number, wy: number): { wall: Wall; end: 1 | 2 } | null => {
    const hiddenSet = new Set(plan.settings.hiddenWallIds || []);
    const thresh = 12 / view.ppm;
    for (const w of plan.walls) {
      if ((w.level ?? 0) !== activeLevel || hiddenSet.has(w.id)) continue;
      if (dist(wx, wy, w.x1, w.y1) <= thresh) return { wall: w, end: 1 };
      if (dist(wx, wy, w.x2, w.y2) <= thresh) return { wall: w, end: 2 };
    }
    return null;
  };

  const snapshotPlanForDrag = (p: FloorPlan): FloorPlan => ({
    ...p,
    walls: p.walls.map((x) => ({ ...x })),
    rooms: p.rooms.map((x) => ({ ...x, polygon: x.polygon?.map((pt) => ({ ...pt })) })),
    openings: p.openings.map((x) => ({ ...x })),
    furniture: p.furniture.map((x) => ({ ...x })),
    mepRuns: (p.mepRuns || []).map((x) => ({ ...x, points: x.points.map((pt) => ({ ...pt })) })),
  });

  const hitTestRoom = (wx: number, wy: number): RoomZone | null => {
    for (let i = plan.rooms.length - 1; i >= 0; i--) {
      const r = plan.rooms[i];
      if ((r.level ?? 0) !== activeLevel) continue;
      if (isPointInRoom(wx, wy, r)) {
        return r;
      }
    }
    return null;
  };

  const hitTestDimension = (wx: number, wy: number): DimensionLine | null => {
    const thresh = 14 / view.ppm;
    for (const d of plan.dimensions) {
      if ((d.level ?? 0) !== activeLevel) continue;
      const ang = Math.atan2(d.y2 - d.y1, d.x2 - d.x1);
      const nx = -Math.sin(ang);
      const ny = Math.cos(ang);
      const ox1 = d.x1 + nx * d.offset;
      const oy1 = d.y1 + ny * d.offset;
      const ox2 = d.x2 + nx * d.offset;
      const oy2 = d.y2 + ny * d.offset;
      const p = projectPointToSegment(wx, wy, ox1, oy1, ox2, oy2);
      if (p.distance <= thresh) return d;
    }
    return null;
  };

  // Pointer handlers (desktop mouse + mobile touch pinch-to-zoom & pan)
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const rawWorld = screenToWorld(sx, sy);

    if (e.pointerType === 'touch') {
      activePointersRef.current.set(e.pointerId, { x: sx, y: sy });
      if (activePointersRef.current.size === 2) {
        const pts = Array.from(activePointersRef.current.values());
        const d = Math.max(10, dist(pts[0].x, pts[0].y, pts[1].x, pts[1].y));
        const mx = (pts[0].x + pts[1].x) / 2;
        const my = (pts[0].y + pts[1].y) / 2;
        pinchStartRef.current = { dist: d, ppm: view.ppm, midWorld: screenToWorld(mx, my) };
        dragRef.current = null;
        return;
      }
    }

    // Pan with middle mouse, right button (when not drawing), or Space+left
    if (e.button === 1 || spaceDown || (e.button === 2 && !drawStart && !dimStart && !splitStart && mepDraft.length === 0 && streamDraft.length === 0)) {
      dragRef.current = { kind: 'pan', startSX: sx, startSY: sy, startCX: view.cx, startCY: view.cy };
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }

    // Right click cancels current wall/dim/split/mep/stream chain
    if (e.button === 2) {
      setDrawStart(null);
      setDimStart(null);
      setSplitStart(null);
      if (tool === 'mep_run' && mepDraft.length >= 2) {
        commitMepDraft();
      } else {
        setMepDraft([]);
      }
      if (tool === 'drain_stream' && streamDraft.length >= 2) {
        commitStreamDraft();
      } else {
        setStreamDraft([]);
      }
      return;
    }

    // Precision click-to-place from Catalog (supports snap, host binding & clash check)
    if (pendingPlaceKind) {
      const res = resolvePlacement(planRef.current, pendingPlaceKind, rawWorld, {
        activeLevel,
        altKey: altHeldRef.current,
      });
      if (res) {
        if (onPlaceFurnitureItem) {
          onPlaceFurnitureItem(finalizePlacedItem(res));
        } else {
          onAddFurnitureAt(pendingPlaceKind, res.x, res.y);
          onClearPendingPlace?.();
        }
      }
      return;
    }

    // Drawing walls / partitions / outdoor fences
    if (tool === 'wall' || tool === 'partition' || tool === 'fence') {
      const { pt } = snapPoint(rawWorld, drawStart);
      if (!drawStart) {
        setDrawStart(pt);
        setTypedLen('');
      } else {
        if (dist(drawStart.x, drawStart.y, pt.x, pt.y) >= 0.15) {
          const isPart = tool === 'partition';
          const isFence = tool === 'fence';
          const newWall: Wall = {
            id: uid('w'),
            x1: drawStart.x,
            y1: drawStart.y,
            x2: pt.x,
            y2: pt.y,
            thickness: isFence ? 0.16 : isPart ? plan.settings.defaultPartitionThickness : plan.settings.defaultWallThickness,
            height: isFence ? 1.9 : plan.settings.defaultWallHeight,
            material: isFence ? 'stone_split' : isPart ? 'plaster_cream' : 'plaster_white',
            color: isFence ? '#9C968C' : isPart ? '#ECE5D6' : '#F3F2EE',
            isPartition: isPart,
            isFence,
            level: activeLevel,
          };
          onCommitPlan((prev) => ({ ...prev, walls: [...prev.walls, newWall] }));
          onSelect({ type: 'wall', id: newWall.id });
          setDrawStart(drawContinuity === 'continuous' ? pt : null);
          setTypedLen('');
        }
      }
      return;
    }

    // Quick Column placement tool (snaps cleanly to wall intersections / flush faces)
    if (tool === 'column') {
      const { pt } = snapPoint(rawWorld);
      onAddFurnitureAt('column', pt.x, pt.y);
      return;
    }

    // Quick Beam drawing tool (click-to-click segment)
    if (tool === 'beam') {
      const { pt } = snapPoint(rawWorld, drawStart);
      if (!drawStart) {
        setDrawStart(pt);
        setTypedLen('');
      } else {
        const len = dist(drawStart.x, drawStart.y, pt.x, pt.y);
        if (len >= 0.3) {
          const cx = (drawStart.x + pt.x) / 2;
          const cy = (drawStart.y + pt.y) / 2;
          const rot = (Math.atan2(pt.y - drawStart.y, pt.x - drawStart.x) * 180) / Math.PI;
          const bItem: FurnitureItem = {
            id: uid('f'),
            kind: 'beam',
            name: 'Dầm bê tông',
            x: cx,
            y: cy,
            elevation: Math.max(2.0, (plan.settings.defaultWallHeight || 3.0) - 0.35),
            width: Math.round(len * 100) / 100,
            depth: 0.22,
            height: 0.35,
            rotation: Math.round(rot * 10) / 10,
            primaryColor: '#BFC2C6',
            secondaryColor: '#8E9296',
            phase: 'structure',
            level: activeLevel,
          };
          onCommitPlan((prev) => ({ ...prev, furniture: [...prev.furniture, bItem] }));
          onSelect({ type: 'furniture', id: bItem.id });
          setDrawStart(drawContinuity === 'continuous' ? pt : null);
        }
      }
      return;
    }

    // Merge multiple rooms into one unified polygon zone
    if (tool === 'merge_rooms') {
      const hitR = hitTestRoom(rawWorld.x, rawWorld.y);
      if (hitR && onToggleMergeRoom) {
        onToggleMergeRoom(hitR.id);
      }
      return;
    }

    // Split a room into two polygons with a 2-point cutting line
    if (tool === 'split_room') {
      const { pt } = snapPoint(rawWorld, splitStart);
      if (!splitStart) {
        setSplitStart(pt);
      } else {
        if (dist(splitStart.x, splitStart.y, pt.x, pt.y) >= 0.3) {
          const mid = { x: (splitStart.x + pt.x) / 2, y: (splitStart.y + pt.y) / 2 };
          const targetRoom =
            (selection?.type === 'room'
              ? plan.rooms.find((r) => r.id === selection.id && (r.level ?? 0) === activeLevel)
              : undefined) ||
            hitTestRoom(mid.x, mid.y) ||
            hitTestRoom(splitStart.x, splitStart.y) ||
            hitTestRoom(pt.x, pt.y);
          if (targetRoom) {
            const pair = splitRoomByLine(targetRoom, splitStart, pt);
            if (pair) {
              const [r1, r2] = pair;
              onCommitPlan((prev) => ({
                ...prev,
                rooms: prev.rooms.flatMap((r) => (r.id === targetRoom.id ? [r1, r2] : [r])),
              }));
              onSelect({ type: 'room', id: r1.id });
            }
          }
        }
        setSplitStart(null);
      }
      return;
    }

    // Drainage stream / trench / culvert polyline drawing
    if (tool === 'drain_stream') {
      const last = streamDraft.length > 0 ? streamDraft[streamDraft.length - 1] : null;
      const { pt } = snapPoint(rawWorld, last);
      setStreamDraft([...streamDraft, pt]);
      return;
    }

    // MEP polyline routing tool (multi-point runs; deterministic elevation from host surface)
    if (tool === 'mep_run') {
      const { pt } = snapPoint(rawWorld, mepDraft.length > 0 ? { x: mepDraft[mepDraft.length - 1].x, y: mepDraft[mepDraft.length - 1].y } : null);
      const wallH = plan.settings.defaultWallHeight || 3.0;
      const hostElev = Number.isFinite(activeMepElevation)
        ? activeMepElevation
        : MEP_HOST_DEFS[activeMepHost].defaultElev(wallH, activeMepSystem);
      const nextPts = [...mepDraft, { x: pt.x, y: pt.y, elevation: hostElev }];
      setMepDraft(nextPts);
      return;
    }

    // Roof placement tool (click to add/auto-fit roof)
    if (tool === 'roof') {
      const rf = generateAutoRoof(plan, activeRoofKind);
      onCommitPlan((prev) => ({ ...prev, roofs: [...(prev.roofs || []), rf] }));
      onSelect({ type: 'roof', id: rf.id });
      onCancelTool();
      return;
    }

    // Foundation placement tool (pad/raft/pile = 1 click; strip/grade_beam = 2 click segment)
    if (tool === 'foundation') {
      const def = FOUNDATION_DEFS[activeFoundationKind];
      const { pt } = snapPoint(rawWorld, drawStart);
      if (def.isLinear) {
        if (!drawStart) {
          setDrawStart(pt);
        } else if (dist(drawStart.x, drawStart.y, pt.x, pt.y) >= 0.25) {
          const fd: FoundationItem = {
            id: uid('fd'),
            name: def.name,
            kind: activeFoundationKind,
            x: drawStart.x,
            y: drawStart.y,
            x2: pt.x,
            y2: pt.y,
            width: def.width,
            depth: def.depth,
            height: def.height,
            excavationDepth: def.excavationDepth,
            rotation: 0,
            concreteColor: '#9CA3AF',
          };
          onCommitPlan((prev) => ({ ...prev, foundations: [...(prev.foundations || []), fd] }));
          onSelect({ type: 'foundation', id: fd.id });
          setDrawStart(drawContinuity === 'continuous' ? pt : null);
        }
      } else {
        const fd: FoundationItem = {
          id: uid('fd'),
          name: def.name,
          kind: activeFoundationKind,
          x: pt.x,
          y: pt.y,
          width: def.width,
          depth: def.depth,
          height: def.height,
          excavationDepth: def.excavationDepth,
          rotation: 0,
          concreteColor: '#8E96A0',
        };
        onCommitPlan((prev) => ({ ...prev, foundations: [...(prev.foundations || []), fd] }));
        onSelect({ type: 'foundation', id: fd.id });
      }
      return;
    }

    // Floor Void / Opening cutout tool (click to place standard stairwell opening)
    if (tool === 'void') {
      const { pt } = snapPoint(rawWorld);
      onAddFurnitureAt('floor_void', pt.x, pt.y);
      return;
    }

    // Paint bucket tool in 2D
    if (tool === 'paint') {
      const hitF = hitTestFurniture(rawWorld.x, rawWorld.y);
      if (hitF) {
        onCommitPlan((prev) => ({
          ...prev,
          furniture: prev.furniture.map((f) => (f.id === hitF.id ? { ...f, primaryColor: paintConfig.color } : f)),
        }));
        onSelect({ type: 'furniture', id: hitF.id });
        return;
      }
      const hitW = findNearestWall(rawWorld.x, rawWorld.y, plan.walls, 0.28);
      if (hitW) {
        onCommitPlan((prev) => ({
          ...prev,
          walls: prev.walls.map((w) => (w.id === hitW.wall.id ? { ...w, material: paintConfig.wallMat, color: paintConfig.color } : w)),
        }));
        onSelect({ type: 'wall', id: hitW.wall.id });
        return;
      }
      const hitR = hitTestRoom(rawWorld.x, rawWorld.y);
      if (hitR) {
        onCommitPlan((prev) => ({
          ...prev,
          rooms: prev.rooms.map((r) => (r.id === hitR.id ? { ...r, floorMaterial: paintConfig.floorMat, floorColor: paintConfig.color } : r)),
        }));
        onSelect({ type: 'room', id: hitR.id });
      }
      return;
    }

    // Quick room draw
    if (tool === 'room') {
      const { pt } = snapPoint(rawWorld);
      dragRef.current = { kind: 'room_draw', start: pt, current: pt };
      setRoomPreview({ start: pt, current: pt });
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }

    // Add Door / Window on nearest wall
    if (tool === 'door' || tool === 'window') {
      const nearest = findNearestWall(rawWorld.x, rawWorld.y, plan.walls, 0.55);
      if (nearest) {
        const def = OPENING_DEFS[activeOpeningKind];
        const wLen = wallLength(nearest.wall);
        const safeW = Math.min(def.width, Math.max(0.5, wLen - 0.16));
        const halfT = safeW / (2 * wLen);
        const t = clamp(nearest.proj.t, halfT, 1 - halfT);
        const op: Opening = {
          id: uid('op'),
          wallId: nearest.wall.id,
          kind: activeOpeningKind,
          t,
          width: safeW,
          height: def.height,
          sillHeight: def.sillHeight,
          flipSwing: false,
          flipHinge: false,
          openRatio: def.isWindow ? 0 : 0.25,
          frameColor: def.frameColor,
          leafColor: def.leafColor,
        };
        onCommitPlan((prev) => ({ ...prev, openings: [...prev.openings, op] }));
        onSelect({ type: 'opening', id: op.id });
      }
      return;
    }

    // Dimension line tool (supports center / clear lọt lòng / outer phủ bì!)
    if (tool === 'dimension') {
      if (!dimStart) {
        const hitW = findNearestWall(rawWorld.x, rawWorld.y, plan.walls, 0.22);
        const snap = snapPoint(rawWorld, null);
        // Click wall middle to auto-create dimension with selected dimMode (lọt lòng / phủ bì / tim)
        if (hitW && snap.kind !== 'endpoint' && snap.kind !== 'corner' && snap.kind !== 'intersection') {
          const w = hitW.wall;
          const dim: DimensionLine = {
            id: uid('dim'),
            x1: w.x1,
            y1: w.y1,
            x2: w.x2,
            y2: w.y2,
            offset: -0.58,
            dimMode,
            level: activeLevel,
          };
          onCommitPlan((prev) => ({ ...prev, dimensions: [...prev.dimensions, dim] }));
          onSelect({ type: 'dimension', id: dim.id });
          return;
        }
        setDimStart(snap.pt);
      } else {
        const { pt } = snapPoint(rawWorld, dimStart);
        if (dist(dimStart.x, dimStart.y, pt.x, pt.y) >= 0.2) {
          const dim: DimensionLine = {
            id: uid('dim'),
            x1: dimStart.x,
            y1: dimStart.y,
            x2: pt.x,
            y2: pt.y,
            offset: -0.55,
            dimMode,
            level: activeLevel,
          };
          onCommitPlan((prev) => ({ ...prev, dimensions: [...prev.dimensions, dim] }));
          onSelect({ type: 'dimension', id: dim.id });
        }
        setDimStart(null);
      }
      return;
    }

    // Delete tool
    if (tool === 'delete') {
      const f = hitTestFurniture(rawWorld.x, rawWorld.y);
      if (f) {
        onCommitPlan((prev) => ({ ...prev, furniture: prev.furniture.filter((x) => x.id !== f.id) }));
        onSelect(null);
        return;
      }
      const op = hitTestOpening(rawWorld.x, rawWorld.y);
      if (op) {
        onCommitPlan((prev) => ({ ...prev, openings: prev.openings.filter((x) => x.id !== op.id) }));
        onSelect(null);
        return;
      }
      const dim = hitTestDimension(rawWorld.x, rawWorld.y);
      if (dim) {
        onCommitPlan((prev) => ({ ...prev, dimensions: prev.dimensions.filter((x) => x.id !== dim.id) }));
        onSelect(null);
        return;
      }
      if (phase === 'mep' || plan.settings.showMep !== false) {
        const hitMep = (plan.mepRuns || []).find((run) => {
          if ((run.level ?? 0) !== activeLevel) return false;
          for (let i = 0; i < run.points.length - 1; i++) {
            const p1 = run.points[i];
            const p2 = run.points[i + 1];
            const pr = projectPointToSegment(rawWorld.x, rawWorld.y, p1.x, p1.y, p2.x, p2.y);
            if (pr.distance < 0.2) return true;
          }
          return false;
        });
        if (hitMep) {
          onCommitPlan((prev) => ({ ...prev, mepRuns: (prev.mepRuns || []).filter((x) => x.id !== hitMep.id) }));
          onSelect(null);
          return;
        }
      }
      const hitStr = (plan.drainageStreams || []).find((st) => {
        if ((st.level ?? 0) !== activeLevel) return false;
        for (let i = 0; i < st.points.length - 1; i++) {
          const p1 = st.points[i];
          const p2 = st.points[i + 1];
          const pr = projectPointToSegment(rawWorld.x, rawWorld.y, p1.x, p1.y, p2.x, p2.y);
          if (pr.distance < Math.max(0.28, st.width * 0.6)) return true;
        }
        return false;
      });
      if (hitStr) {
        onCommitPlan((prev) => ({ ...prev, drainageStreams: (prev.drainageStreams || []).filter((x) => x.id !== hitStr.id) }));
        onSelect(null);
        return;
      }
      if (activeLevel === -1 || phase === 'foundation') {
        const hitFd = (plan.foundations || []).find((fd) => {
          if (fd.x2 !== undefined && fd.y2 !== undefined) {
            const pr = projectPointToSegment(rawWorld.x, rawWorld.y, fd.x, fd.y, fd.x2, fd.y2);
            return pr.distance < Math.max(0.25, fd.width * 0.6);
          }
          return Math.abs(rawWorld.x - fd.x) <= fd.width / 2 + 0.12 && Math.abs(rawWorld.y - fd.y) <= fd.depth / 2 + 0.12;
        });
        if (hitFd) {
          onCommitPlan((prev) => ({ ...prev, foundations: (prev.foundations || []).filter((x) => x.id !== hitFd.id) }));
          onSelect(null);
          return;
        }
      }
      if (phase === 'roof') {
        const hitRf = (plan.roofs || []).find(
          (rf) =>
            rawWorld.x >= rf.x - rf.overhang &&
            rawWorld.x <= rf.x + rf.width + rf.overhang &&
            rawWorld.y >= rf.y - rf.overhang &&
            rawWorld.y <= rf.y + rf.depth + rf.overhang
        );
        if (hitRf) {
          onCommitPlan((prev) => ({ ...prev, roofs: (prev.roofs || []).filter((x) => x.id !== hitRf.id) }));
          onSelect(null);
          return;
        }
      }
      const nw = findNearestWall(rawWorld.x, rawWorld.y, plan.walls, 0.28);
      if (nw) {
        onCommitPlan((prev) => ({
          ...prev,
          walls: prev.walls.filter((x) => x.id !== nw.wall.id),
          openings: prev.openings.filter((o) => o.wallId !== nw.wall.id),
        }));
        onSelect(null);
        return;
      }
      const r = hitTestRoom(rawWorld.x, rawWorld.y);
      if (r) {
        onCommitPlan((prev) => ({ ...prev, rooms: prev.rooms.filter((x) => x.id !== r.id) }));
        onSelect(null);
      }
      return;
    }

    // SELECT tool — check handles first!
    const handleDrag = hitTestFurnitureHandles(sx, sy);
    if (handleDrag) {
      dragRef.current = handleDrag;
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }

    // Check furniture (or MEP device auto-connect!)
    const hitF = hitTestFurniture(rawWorld.x, rawWorld.y);
    if (hitF) {
      if (mepConnectFromId && onMepDeviceClick) {
        onMepDeviceClick(hitF);
        return;
      }
      if (e.shiftKey && onToggleMultiSelect) {
        onToggleMultiSelect(hitF.id);
        return;
      }
      onClearMultiSelect?.();
      onSelect({ type: 'furniture', id: hitF.id });
      if (!hitF.locked) {
        dragRef.current = { kind: 'furniture_move', id: hitF.id, dx: rawWorld.x - hitF.x, dy: rawWorld.y - hitF.y };
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
      }
      return;
    }

    // Check Home Designer 3D blue double-arrow midpoint handles FIRST!
    if (selection?.type === 'wall') {
      const hiddenSet = new Set(plan.settings.hiddenWallIds || []);
      const sw = plan.walls.find((w) => w.id === selection.id);
      if (sw && (sw.level ?? 0) === activeLevel && !hiddenSet.has(sw.id) && sw.lockMode !== 'locked') {
        const ms = worldToScreen((sw.x1 + sw.x2) / 2, (sw.y1 + sw.y2) / 2);
        if (dist(sx, sy, ms.x, ms.y) < 19) {
          dragRef.current = {
            kind: 'wall_move',
            wallId: sw.id,
            startWorld: rawWorld,
            origPlan: snapshotPlanForDrag(planRef.current),
            moved: false,
            constrainPerp: true,
          };
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
          return;
        }
      }
    }
    if (selection?.type === 'room') {
      const sr = plan.rooms.find((r) => r.id === selection.id);
      if (sr && (sr.level ?? 0) === activeLevel) {
        const edges: Array<{ side: RoomEdgeSide; wx: number; wy: number }> = [
          { side: 'top', wx: sr.x + sr.width / 2, wy: sr.y },
          { side: 'bottom', wx: sr.x + sr.width / 2, wy: sr.y + sr.depth },
          { side: 'left', wx: sr.x, wy: sr.y + sr.depth / 2 },
          { side: 'right', wx: sr.x + sr.width, wy: sr.y + sr.depth / 2 },
        ];
        for (const ed of edges) {
          const es = worldToScreen(ed.wx, ed.wy);
          if (dist(sx, sy, es.x, es.y) < 19) {
            dragRef.current = {
              kind: 'room_edge',
              id: sr.id,
              side: ed.side,
              startWorld: rawWorld,
              origRoom: { ...sr },
              origWalls: plan.walls.map((x) => ({ ...x })),
              origRooms: plan.rooms.map((x) => ({ ...x })),
            };
            (e.target as HTMLElement).setPointerCapture(e.pointerId);
            return;
          }
        }
      }
    }

    // Check wall endpoint drag
    const ep = hitTestWallEndpoint(rawWorld.x, rawWorld.y);
    if (ep) {
      onSelect({ type: 'wall', id: ep.wall.id });
      const px = ep.end === 1 ? ep.wall.x1 : ep.wall.x2;
      const py = ep.end === 1 ? ep.wall.y1 : ep.wall.y2;
      const linked: Array<{ wallId: string; end: 1 | 2 }> = [];
      for (const w of plan.walls) {
        if ((w.level ?? 0) !== activeLevel) continue;
        if (dist(w.x1, w.y1, px, py) < 0.1) linked.push({ wallId: w.id, end: 1 });
        if (dist(w.x2, w.y2, px, py) < 0.1) linked.push({ wallId: w.id, end: 2 });
      }
      dragRef.current = { kind: 'wall_end', wallId: ep.wall.id, end: ep.end, linked };
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }

    // Check opening
    const hitOp = hitTestOpening(rawWorld.x, rawWorld.y);
    if (hitOp) {
      onSelect({ type: 'opening', id: hitOp.id });
      dragRef.current = { kind: 'opening_move', openingId: hitOp.id, wallId: hitOp.wallId };
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }

    // Check dimension line (drag to pull offset handle inward/outward!)
    const hitDim = hitTestDimension(rawWorld.x, rawWorld.y);
    if (hitDim) {
      onSelect({ type: 'dimension', id: hitDim.id });
      dragRef.current = { kind: 'dim_offset', id: hitDim.id, orig: { ...hitDim } };
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }

    // Check wall body (coupled move with connected walls, room floors & hosted items via constraintSolver)
    const hiddenWallsDown = new Set(plan.settings.hiddenWallIds || []);
    const hitW = findNearestWall(
      rawWorld.x,
      rawWorld.y,
      plan.walls.filter((w) => (w.level ?? 0) === activeLevel && !hiddenWallsDown.has(w.id)),
      0.24
    );
    if (hitW) {
      onSelect({ type: 'wall', id: hitW.wall.id });
      if (hitW.wall.lockMode !== 'locked') {
        dragRef.current = {
          kind: 'wall_move',
          wallId: hitW.wall.id,
          startWorld: rawWorld,
          origPlan: snapshotPlanForDrag(planRef.current),
          moved: false,
          constrainPerp: true,
        };
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
      }
      return;
    }

    // Check MEP runs when visible (prioritize in mep phase, or on direct pipe click)
    if (phase === 'mep' || plan.settings.showMep !== false) {
      const hitMep = (plan.mepRuns || []).find((run) => {
        if ((run.level ?? 0) !== activeLevel) return false;
        for (let i = 0; i < run.points.length - 1; i++) {
          const p1 = run.points[i];
          const p2 = run.points[i + 1];
          const pr = projectPointToSegment(rawWorld.x, rawWorld.y, p1.x, p1.y, p2.x, p2.y);
          if (pr.distance < 0.18) return true;
        }
        return false;
      });
      if (hitMep && phase === 'mep') {
        onSelect({ type: 'mep', id: hitMep.id });
        return;
      }
    }

    // Check Foundation items in foundation level / phase / tool (click to select & drag to move!)
    if (activeLevel === -1 || phase === 'foundation') {
      const hitFd = (plan.foundations || []).find((fd) => {
        if (fd.x2 !== undefined && fd.y2 !== undefined) {
          const pr = projectPointToSegment(rawWorld.x, rawWorld.y, fd.x, fd.y, fd.x2, fd.y2);
          return pr.distance < Math.max(0.28, fd.width * 0.65);
        }
        return Math.abs(rawWorld.x - fd.x) <= fd.width / 2 + 0.14 && Math.abs(rawWorld.y - fd.y) <= fd.depth / 2 + 0.14;
      });
      if (hitFd) {
        onSelect({ type: 'foundation', id: hitFd.id });
        dragRef.current = { kind: 'fd_move', id: hitFd.id, startWorld: rawWorld, orig: { ...hitFd } };
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        return;
      }
    }

    // Check Roof outline/area when in roof phase
    if (phase === 'roof') {
      const hitRf = (plan.roofs || []).find(
        (rf) =>
          rawWorld.x >= rf.x - rf.overhang &&
          rawWorld.x <= rf.x + rf.width + rf.overhang &&
          rawWorld.y >= rf.y - rf.overhang &&
          rawWorld.y <= rf.y + rf.depth + rf.overhang
      );
      if (hitRf) {
        onSelect({ type: 'roof', id: hitRf.id });
        return;
      }
    }

    // Check drainage streams/trenches/culverts
    const hitStream = (plan.drainageStreams || []).find((st) => {
      if ((st.level ?? 0) !== activeLevel) return false;
      for (let i = 0; i < st.points.length - 1; i++) {
        const p1 = st.points[i];
        const p2 = st.points[i + 1];
        const pr = projectPointToSegment(rawWorld.x, rawWorld.y, p1.x, p1.y, p2.x, p2.y);
        if (pr.distance < Math.max(0.25, st.width * 0.6)) return true;
      }
      return false;
    });
    if (hitStream) {
      onSelect({ type: 'stream', id: hitStream.id });
      return;
    }

    // Check room zone
    const hitR = hitTestRoom(rawWorld.x, rawWorld.y);
    if (hitR) {
      onSelect({ type: 'room', id: hitR.id });
      // Allow dragging room corner resize handle on rectangular rooms only
      if (!hitR.polygon && dist(rawWorld.x, rawWorld.y, hitR.x + hitR.width, hitR.y + hitR.depth) < 16 / view.ppm) {
        dragRef.current = { kind: 'room_resize', id: hitR.id, orig: { ...hitR } };
      } else {
        dragRef.current = { kind: 'room_move', id: hitR.id, startWorld: rawWorld, orig: { ...hitR } };
      }
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }

    // Fallback MEP click outside MEP phase
    if (plan.settings.showMep !== false) {
      const hitMep = (plan.mepRuns || []).find((run) => {
        if ((run.level ?? 0) !== activeLevel) return false;
        for (let i = 0; i < run.points.length - 1; i++) {
          const p1 = run.points[i];
          const p2 = run.points[i + 1];
          const pr = projectPointToSegment(rawWorld.x, rawWorld.y, p1.x, p1.y, p2.x, p2.y);
          if (pr.distance < 0.16) return true;
        }
        return false;
      });
      if (hitMep) {
        onSelect({ type: 'mep', id: hitMep.id });
        return;
      }
    }

    // Empty canvas click — deselect and allow pan
    onClearMultiSelect?.();
    onSelect(null);
    dragRef.current = { kind: 'pan', startSX: sx, startSY: sy, startCX: view.cx, startCY: view.cy };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const rawWorld = screenToWorld(sx, sy);

    if (e.pointerType === 'touch' && activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: sx, y: sy });
      if (activePointersRef.current.size === 2 && pinchStartRef.current) {
        const pts = Array.from(activePointersRef.current.values());
        const d = Math.max(10, dist(pts[0].x, pts[0].y, pts[1].x, pts[1].y));
        const mx = (pts[0].x + pts[1].x) / 2;
        const my = (pts[0].y + pts[1].y) / 2;
        const nextPPM = clamp(pinchStartRef.current.ppm * (d / pinchStartRef.current.dist), 18, 220);
        setView({
          ppm: nextPPM,
          cx: pinchStartRef.current.midWorld.x - (mx - size.w / 2) / nextPPM,
          cy: pinchStartRef.current.midWorld.y - (my - size.h / 2) / nextPPM,
        });
        return;
      }
    }

    const anchor =
      tool === 'wall' || tool === 'partition' || tool === 'fence' || tool === 'beam' || tool === 'foundation'
        ? drawStart
        : tool === 'dimension'
        ? dimStart
        : tool === 'split_room'
        ? splitStart
        : tool === 'drain_stream' && streamDraft.length > 0
        ? streamDraft[streamDraft.length - 1]
        : null;
    altHeldRef.current = e.altKey;
    const sr = snapPoint(rawWorld, anchor, e.altKey);
    setHoverWorld(sr.pt);
    setSnapResult(sr.engine.type !== 'none' || sr.engine.guides.length > 0 ? sr.engine : null);

    const d = dragRef.current;
    if (!d) return;

    if (d.kind === 'pan') {
      setView((prev) => ({
        ...prev,
        cx: d.startCX - (sx - d.startSX) / prev.ppm,
        cy: d.startCY - (sy - d.startSY) / prev.ppm,
      }));
      return;
    }

    if (d.kind === 'dim_offset') {
      const { orig } = d;
      const ang = Math.atan2(orig.y2 - orig.y1, orig.x2 - orig.x1);
      const nx = -Math.sin(ang);
      const ny = Math.cos(ang);
      const rawOff = (rawWorld.x - orig.x1) * nx + (rawWorld.y - orig.y1) * ny;
      const snappedOff = Math.round(rawOff * 20) / 20;
      const dimId = d.id;
      onPreviewPlan((prev) => ({
        ...prev,
        dimensions: prev.dimensions.map((dm) => (dm.id === dimId ? { ...dm, offset: snappedOff } : dm)),
      }));
      return;
    }

    if (d.kind === 'room_draw') {
      d.current = sr.pt;
      setRoomPreview({ start: d.start, current: sr.pt });
      return;
    }

    if (d.kind === 'furniture_move') {
      const targetX = rawWorld.x - d.dx;
      const targetY = rawWorld.y - d.dy;
      const nx = plan.settings.snapToGrid ? snapValue(targetX, 0.05) : targetX;
      const ny = plan.settings.snapToGrid ? snapValue(targetY, 0.05) : targetY;
      onPreviewPlan((prev) => ({
        ...prev,
        furniture: prev.furniture.map((f) => (f.id === d.id ? { ...f, x: nx, y: ny } : f)),
      }));
      return;
    }

    if (d.kind === 'furniture_rotate') {
      const f = planRef.current.furniture.find((i) => i.id === d.id);
      if (!f) return;
      const degRaw = (Math.atan2(rawWorld.y - f.y, rawWorld.x - f.x) * 180) / Math.PI + 90;
      const degNorm = ((degRaw % 360) + 360) % 360;
      const degSnap = Math.round(degNorm / 5) * 5;
      onPreviewPlan((prev) => ({
        ...prev,
        furniture: prev.furniture.map((item) => (item.id === d.id ? { ...item, rotation: degSnap % 360 } : item)),
      }));
      return;
    }

    if (d.kind === 'furniture_resize') {
      const { orig } = d;
      const dx = rawWorld.x - orig.x;
      const dy = rawWorld.y - orig.y;
      const rad = (-orig.rotation * Math.PI) / 180;
      const lx = Math.abs(dx * Math.cos(rad) - dy * Math.sin(rad));
      const ly = Math.abs(dx * Math.sin(rad) + dy * Math.cos(rad));
      const nw = clamp(Math.round(lx * 2 * 20) / 20, 0.25, 8);
      const nd = clamp(Math.round(ly * 2 * 20) / 20, 0.2, 8);
      onPreviewPlan((prev) => ({
        ...prev,
        furniture: prev.furniture.map((item) => (item.id === d.id ? { ...item, width: nw, depth: nd } : item)),
      }));
      return;
    }

    if (d.kind === 'wall_end') {
      const { pt } = snapPoint(rawWorld);
      onPreviewPlan((prev) => ({
        ...prev,
        walls: prev.walls.map((w) => {
          const links = d.linked.filter((l) => l.wallId === w.id);
          if (links.length === 0) return w;
          let nw = w;
          for (const l of links) {
            nw = l.end === 1 ? { ...nw, x1: pt.x, y1: pt.y } : { ...nw, x2: pt.x, y2: pt.y };
          }
          return nw;
        }),
      }));
      return;
    }

    if (d.kind === 'wall_move') {
      const g = plan.settings.snapToGrid ? plan.settings.gridSize : 0.05;
      const solved = solveWallTranslation(
        d.origPlan,
        d.wallId,
        rawWorld.x - d.startWorld.x,
        rawWorld.y - d.startWorld.y,
        { gridSnap: g, constrainPerp: d.constrainPerp }
      );
      if (!solved.applied) return;
      d.moved = d.moved || solved.deltaMeters > 1e-4;
      onPreviewPlan((prev) => ({
        ...prev,
        walls: solved.plan.walls,
        rooms: solved.plan.rooms,
        openings: solved.plan.openings,
        furniture: solved.plan.furniture,
        mepRuns: solved.plan.mepRuns,
      }));
      return;
    }

    if (d.kind === 'room_edge') {
      const g = plan.settings.snapToGrid ? Math.min(0.1, plan.settings.gridSize) : 0.05;
      const rawDelta =
        d.side === 'left' || d.side === 'right'
          ? rawWorld.x - d.startWorld.x
          : rawWorld.y - d.startWorld.y;
      const delta = snapValue(rawDelta, g);
      const coupled = resizeRoomEdgeAndCoupledWalls(d.origWalls, d.origRooms, d.origRoom, d.side, delta);
      onPreviewPlan((prev) => ({
        ...prev,
        walls: coupled.walls,
        rooms: coupled.rooms,
      }));
      return;
    }

    if (d.kind === 'opening_move') {
      const w = planRef.current.walls.find((x) => x.id === d.wallId);
      const op = planRef.current.openings.find((x) => x.id === d.openingId);
      if (!w || !op) return;
      const len = wallLength(w);
      if (len < 0.2) return;
      const proj = projectPointToSegment(rawWorld.x, rawWorld.y, w.x1, w.y1, w.x2, w.y2);
      const halfT = op.width / (2 * len);
      const t = clamp(proj.t, halfT, 1 - halfT);
      onPreviewPlan((prev) => ({
        ...prev,
        openings: prev.openings.map((o) => (o.id === d.openingId ? { ...o, t } : o)),
      }));
      return;
    }

    if (d.kind === 'room_move') {
      const g = plan.settings.snapToGrid ? plan.settings.gridSize : 0.1;
      const dx = snapValue(rawWorld.x - d.startWorld.x, g);
      const dy = snapValue(rawWorld.y - d.startWorld.y, g);
      const moved = translateRoom(d.orig, dx, dy);
      onPreviewPlan((prev) => ({
        ...prev,
        rooms: prev.rooms.map((r) => (r.id === d.id ? moved : r)),
      }));
      return;
    }

    if (d.kind === 'room_resize') {
      const g = plan.settings.snapToGrid ? plan.settings.gridSize : 0.1;
      const nw = Math.max(0.8, snapValue(rawWorld.x - d.orig.x, g));
      const nd = Math.max(0.8, snapValue(rawWorld.y - d.orig.y, g));
      onPreviewPlan((prev) => ({
        ...prev,
        rooms: prev.rooms.map((r) => (r.id === d.id ? { ...r, width: nw, depth: nd } : r)),
      }));
      return;
    }

    if (d.kind === 'fd_move') {
      const g = plan.settings.snapToGrid ? plan.settings.gridSize : 0.05;
      const dx = snapValue(rawWorld.x - d.startWorld.x, g);
      const dy = snapValue(rawWorld.y - d.startWorld.y, g);
      onPreviewPlan((prev) => ({
        ...prev,
        foundations: (prev.foundations || []).map((fd) => {
          if (fd.id !== d.id) return fd;
          if (d.orig.x2 !== undefined && d.orig.y2 !== undefined) {
            return { ...fd, x: d.orig.x + dx, y: d.orig.y + dy, x2: d.orig.x2 + dx, y2: d.orig.y2 + dy };
          }
          return { ...fd, x: d.orig.x + dx, y: d.orig.y + dy };
        }),
      }));
      return;
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }
    const d = dragRef.current;
    dragRef.current = null;
    if (!d) return;
    try {
      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    if (d.kind === 'room_draw') {
      const x = Math.min(d.start.x, d.current.x);
      const y = Math.min(d.start.y, d.current.y);
      const width = Math.abs(d.current.x - d.start.x);
      const depth = Math.abs(d.current.y - d.start.y);
      setRoomPreview(null);
      if (width >= 0.8 && depth >= 0.8) {
        const room: RoomZone = {
          id: uid('r'),
          name: `Phòng mới ${plan.rooms.length + 1}`,
          x,
          y,
          width,
          depth,
          floorMaterial: 'oak_wood',
          floorColor: '#C89F6F',
          showCeiling: false,
          level: activeLevel,
        };
        const t = plan.settings.defaultWallThickness;
        const h = plan.settings.defaultWallHeight;
        const newWalls: Wall[] = [
          { id: uid('w'), x1: x, y1: y, x2: x + width, y2: y, thickness: t, height: h, material: 'plaster_white', color: '#F3F2EE', level: activeLevel },
          { id: uid('w'), x1: x + width, y1: y, x2: x + width, y2: y + depth, thickness: t, height: h, material: 'plaster_white', color: '#F3F2EE', level: activeLevel },
          { id: uid('w'), x1: x + width, y1: y + depth, x2: x, y2: y + depth, thickness: t, height: h, material: 'plaster_white', color: '#F3F2EE', level: activeLevel },
          { id: uid('w'), x1: x, y1: y + depth, x2: x, y2: y, thickness: t, height: h, material: 'plaster_white', color: '#F3F2EE', level: activeLevel },
        ];
        onCommitPlan((prev) => ({
          ...prev,
          rooms: [...prev.rooms, room],
          walls: [...prev.walls, ...newWalls],
        }));
        onSelect({ type: 'room', id: room.id });
      }
    } else if (d.kind === 'wall_move') {
      if (d.moved) {
        const finalPlan = planRef.current;
        // Restore pre-drag snapshot synchronously so onCommitPlan records the true pre-drag state for 1-step Undo
        onPreviewPlan(() => d.origPlan);
        onCommitPlan(() => finalPlan);
      }
    } else if (d.kind !== 'pan') {
      // Push final state to undo history
      onCommitPlan((prev) => ({ ...prev, updatedAt: Date.now() }));
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const rect = canvasRef.current!.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const before = screenToWorld(sx, sy);
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    const nextPPM = clamp(view.ppm * factor, 18, 220);
    setView({
      ppm: nextPPM,
      cx: before.x - (sx - size.w / 2) / nextPPM,
      cy: before.y - (sy - size.h / 2) / nextPPM,
    });
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const kind = e.dataTransfer.getData('text/furniture-kind') as FurnitureKind;
    if (!kind) return;
    const rect = canvasRef.current!.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const raw = screenToWorld(sx, sy);
    const res = resolvePlacement(planRef.current, kind, raw, {
      activeLevel,
      altKey: e.altKey,
    });
    if (res && onPlaceFurnitureItem) {
      onPlaceFurnitureItem(finalizePlacedItem(res));
    } else if (res) {
      onAddFurnitureAt(kind, res.x, res.y);
    } else {
      const { pt } = snapPoint(raw);
      onAddFurnitureAt(kind, pt.x, pt.y);
    }
  };

  // MAIN 2D DRAW PASS
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size.w * dpr;
    canvas.height = size.h * dpr;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(dpr, dpr);

    // Drafting board background
    ctx.fillStyle = '#F3F4F6';
    ctx.fillRect(0, 0, size.w, size.h);

    const w2s = (x: number, y: number) => ({
      x: size.w / 2 + (x - view.cx) * view.ppm,
      y: size.h / 2 + (y - view.cy) * view.ppm,
    });

    // 1. Minor & major grid
    if (plan.settings.showGrid) {
      const minW = screenToWorld(0, 0);
      const maxW = screenToWorld(size.w, size.h);
      const stepMinor = Math.max(0.25, plan.settings.gridSize);
      const startX = Math.floor(minW.x / stepMinor) * stepMinor;
      const startY = Math.floor(minW.y / stepMinor) * stepMinor;

      if (view.ppm * stepMinor > 10) {
        ctx.strokeStyle = 'rgba(23, 30, 41, 0.055)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let x = startX; x <= maxW.x; x += stepMinor) {
          const sx = w2s(x, 0).x;
          ctx.moveTo(Math.round(sx) + 0.5, 0);
          ctx.lineTo(Math.round(sx) + 0.5, size.h);
        }
        for (let y = startY; y <= maxW.y; y += stepMinor) {
          const sy = w2s(0, y).y;
          ctx.moveTo(0, Math.round(sy) + 0.5);
          ctx.lineTo(size.w, Math.round(sy) + 0.5);
        }
        ctx.stroke();
      }

      // 1m major grid
      ctx.strokeStyle = 'rgba(23, 30, 41, 0.11)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = Math.floor(minW.x); x <= maxW.x; x += 1) {
        const sx = w2s(x, 0).x;
        ctx.moveTo(Math.round(sx) + 0.5, 0);
        ctx.lineTo(Math.round(sx) + 0.5, size.h);
      }
      for (let y = Math.floor(minW.y); y <= maxW.y; y += 1) {
        const sy = w2s(0, y).y;
        ctx.moveTo(0, Math.round(sy) + 0.5);
        ctx.lineTo(size.w, Math.round(sy) + 0.5);
      }
      ctx.stroke();
    }

    const hiddenWallSet = new Set(plan.settings.hiddenWallIds || []);
    const levelRooms = plan.rooms.filter((r) => (r.level ?? 0) === activeLevel);
    const levelWalls = plan.walls.filter((w) => (w.level ?? 0) === activeLevel && !hiddenWallSet.has(w.id));
    const levelWallIds = new Set(levelWalls.map((w) => w.id));
    const isFdView2D = activeLevel === -1 || phase === 'foundation';
    const levelFurniture = plan.furniture.filter((f) => {
      if ((f.level ?? 0) === activeLevel) return true;
      return isFdView2D && (f.kind === 'septic_tank' || f.kind === 'mep_drain_pit' || f.kind === 'mep_floor_drain');
    });
    const levelDims = plan.dimensions.filter((d) => (d.level ?? 0) === activeLevel || (activeLevel === -1 && (d.level ?? 0) === 0));
    const showHidden = plan.settings.showHiddenLines ?? true;

    // 1b. Dedicated FOUNDATION LEVEL (activeLevel === -1): ghost Tầng 1 walls & columns above!
    if (activeLevel === -1) {
      ctx.save();
      const l0Rooms = plan.rooms.filter((x) => (x.level ?? 0) === 0);
      for (const r of l0Rooms) {
        const p1 = w2s(r.x, r.y);
        ctx.fillStyle = 'rgba(146, 64, 14, 0.05)';
        ctx.fillRect(p1.x, p1.y, r.width * view.ppm, r.depth * view.ppm);
      }
      ctx.globalAlpha = 0.32;
      for (const w of plan.walls.filter((x) => (x.level ?? 0) === 0 && !x.isFence)) {
        const a = w2s(w.x1, w.y1);
        const b = w2s(w.x2, w.y2);
        ctx.strokeStyle = '#64748B';
        ctx.lineWidth = Math.max(2, w.thickness * view.ppm);
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      for (const col of plan.furniture.filter((x) => (x.level ?? 0) === 0 && (x.kind === 'column' || x.kind === 'column_round'))) {
        const c = w2s(col.x, col.y);
        ctx.fillStyle = '#475569';
        ctx.fillRect(c.x - (col.width * view.ppm) / 2, c.y - (col.depth * view.ppm) / 2, col.width * view.ppm, col.depth * view.ppm);
      }
      ctx.restore();
    }

    // 1c. Optional dashed Land Boundary (Ranh đất / chỉ giới xây dựng)
    if (plan.settings.showLandBoundary) {
      const b = computePlanBounds(plan);
      const pad = 2.0;
      const lp1 = w2s(b.minX - pad, b.minY - pad);
      const lp2 = w2s(b.maxX + pad, b.maxY + pad);
      ctx.save();
      ctx.strokeStyle = '#65A30D';
      ctx.fillStyle = 'rgba(132, 204, 22, 0.04)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([10, 6]);
      ctx.fillRect(lp1.x, lp1.y, lp2.x - lp1.x, lp2.y - lp1.y);
      ctx.strokeRect(lp1.x, lp1.y, lp2.x - lp1.x, lp2.y - lp1.y);
      ctx.setLineDash([]);
      const lotW = Math.max(0, b.maxX - b.minX + pad * 2);
      const lotD = Math.max(0, b.maxY - b.minY + pad * 2);
      ctx.font = '600 10px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = '#4D7C0F';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`Ranh đất (${lotW.toFixed(1)} × ${lotD.toFixed(1)} m · ${(lotW * lotD).toFixed(1)} m²)`, lp1.x + 6, lp1.y - 4);
      ctx.restore();
    }

    // 1c. Ghost Underlay of level below + Auto Floor Deck Outline if upper floor has no rooms yet!
    if (activeLevel > 0) {
      ctx.save();
      const belowRooms = plan.rooms.filter((x) => (x.level ?? 0) === activeLevel - 1);
      for (const r of belowRooms) {
        const p1 = w2s(r.x, r.y);
        ctx.fillStyle = 'rgba(100, 116, 139, 0.06)';
        ctx.fillRect(p1.x, p1.y, r.width * view.ppm, r.depth * view.ppm);
      }
      // Show subtle placeholder slab deck when active upper floor has no rooms yet
      if (levelRooms.length === 0) {
        const fb = getLevelFloorBounds(plan, activeLevel);
        if (fb) {
          const p1 = w2s(fb.minX, fb.minY);
          const fw = (fb.maxX - fb.minX) * view.ppm;
          const fd = (fb.maxY - fb.minY) * view.ppm;
          ctx.fillStyle = 'rgba(226, 232, 240, 0.42)';
          ctx.fillRect(p1.x, p1.y, fw, fd);
          ctx.strokeStyle = '#94A3B8';
          ctx.lineWidth = 1.5;
          ctx.setLineDash([8, 6]);
          ctx.strokeRect(p1.x, p1.y, fw, fd);
          ctx.setLineDash([]);
          ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
          ctx.fillStyle = '#64748B';
          ctx.textAlign = 'center';
          ctx.fillText('Sàn nền chờ (Tầng dưới) — Bấm "Chép phòng" hoặc vẽ phòng mới', p1.x + fw / 2, p1.y + 18);
        }
      }
      ctx.globalAlpha = 0.25;
      for (const w of plan.walls.filter((x) => (x.level ?? 0) === activeLevel - 1)) {
        const a = w2s(w.x1, w.y1);
        const b = w2s(w.x2, w.y2);
        ctx.strokeStyle = '#64748B';
        ctx.lineWidth = Math.max(2, w.thickness * view.ppm);
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      // Also ghost stairs below so users align floor_void cutouts right on top!
      for (const st of plan.furniture.filter((x) => (x.level ?? 0) === activeLevel - 1 && x.kind.startsWith('stairs'))) {
        const s = w2s(st.x, st.y);
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate((st.rotation * Math.PI) / 180);
        ctx.strokeStyle = '#B45309';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 3]);
        ctx.strokeRect((-st.width / 2) * view.ppm, (-st.depth / 2) * view.ppm, st.width * view.ppm, st.depth * view.ppm);
        ctx.restore();
      }
      ctx.setLineDash([]);
      ctx.restore();
    }

    // 2. Room zones (supports unified polygon rooms + merge highlights)
    for (const r of levelRooms) {
      const poly = getRoomPolygon(r);
      const p1 = w2s(r.x, r.y);
      const rw = r.width * view.ppm;
      const rh = r.depth * view.ppm;
      const isSel = selection?.type === 'room' && selection.id === r.id;
      const isMergePicked = mergeRoomIds.includes(r.id);
      const isClash = clashIds.has(r.id);
      const mat = FLOOR_MATERIALS.find((m) => m.id === r.floorMaterial);

      const traceRoomPath = () => {
        ctx.beginPath();
        poly.forEach((pt, idx) => {
          const sp = w2s(pt.x, pt.y);
          if (idx === 0) ctx.moveTo(sp.x, sp.y);
          else ctx.lineTo(sp.x, sp.y);
        });
        ctx.closePath();
      };

      traceRoomPath();
      ctx.fillStyle = r.floorColor || mat?.color || '#ECEAE4';
      ctx.fill();

      // Subtle architectural hatch for wood / tile rooms
      ctx.save();
      traceRoomPath();
      ctx.clip();
      ctx.strokeStyle = 'rgba(23, 30, 41, 0.055)';
      ctx.lineWidth = 1;
      if (r.floorMaterial.includes('wood') || r.floorMaterial === 'balcony_deck') {
        const step = Math.max(8, view.ppm * 0.22);
        ctx.beginPath();
        for (let y = p1.y; y <= p1.y + rh; y += step) {
          ctx.moveTo(p1.x, y);
          ctx.lineTo(p1.x + rw, y);
        }
        ctx.stroke();
      } else if (r.floorMaterial.includes('tile') || r.floorMaterial === 'marble_white') {
        const step = Math.max(12, view.ppm * 0.6);
        ctx.beginPath();
        for (let x = p1.x; x <= p1.x + rw; x += step) {
          ctx.moveTo(x, p1.y);
          ctx.lineTo(x, p1.y + rh);
        }
        for (let y = p1.y; y <= p1.y + rh; y += step) {
          ctx.moveTo(p1.x, y);
          ctx.lineTo(p1.x + rw, y);
        }
        ctx.stroke();
      }
      if (isMergePicked) {
        ctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
        ctx.fillRect(p1.x - 4, p1.y - 4, rw + 8, rh + 8);
      }
      ctx.restore();

      if (isClash) {
        traceRoomPath();
        ctx.strokeStyle = '#DC2626';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([7, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      if (isMergePicked) {
        traceRoomPath();
        ctx.strokeStyle = '#059669';
        ctx.lineWidth = 2.6;
        ctx.setLineDash([8, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      if (isSel) {
        traceRoomPath();
        ctx.strokeStyle = '#1E5EFF';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
        // Bottom-right resize knob on rectangular rooms
        if (!r.polygon) {
          ctx.fillStyle = '#1E5EFF';
          ctx.fillRect(p1.x + rw - 5, p1.y + rh - 5, 10, 10);
        }
      }

      if (plan.settings.showRoomLabels) {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const cent = getRoomCentroid(r);
        const sc = w2s(cent.x, cent.y);
        ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
        ctx.fillStyle = 'rgba(23, 30, 41, 0.78)';
        ctx.fillText(r.name, sc.x, sc.y - 8);
        ctx.font = '500 11px "JetBrains Mono", monospace';
        ctx.fillStyle = 'rgba(23, 30, 41, 0.56)';
        ctx.fillText(formatArea(getRoomArea(r)), sc.x, sc.y + 8);
        ctx.restore();
      }
    }

    // 3. Furniture (dim non-active phase items + respect showHiddenLines for overhead items)
    for (const f of levelFurniture) {
      const isOverhead = f.kind === 'beam' || f.kind === 'roof_slab' || f.kind === 'floor_void';
      if (isOverhead && !showHidden && f.kind !== 'floor_void') continue;
      const fPhase = f.phase || getCatalogItem(f.kind)?.phase || 'furnishing';
      const inPhase =
        phase === 'all' ||
        (phase === 'furnishing' ? true : phase === 'finishing' ? fPhase === 'structure' || fPhase === 'finishing' : fPhase === phase);
      ctx.save();
      if (!inPhase) ctx.globalAlpha = 0.22;
      const isMulti = selectedFurnitureIds.includes(f.id);
      const isSelectedSingle = selection?.type === 'furniture' && selection.id === f.id;
      const isItemClash = clashIds.has(f.id);
      drawFurniture2D(ctx, f, w2s(f.x, f.y), view.ppm, isSelectedSingle, plan.settings.unit, showHidden, isItemClash);
      if (isMulti) {
        const sc = w2s(f.x, f.y);
        const pw = f.width * view.ppm;
        const pd = f.depth * view.ppm;
        ctx.save();
        ctx.translate(sc.x, sc.y);
        ctx.rotate((f.rotation * Math.PI) / 180);
        ctx.strokeStyle = '#1E5EFF';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 3]);
        ctx.fillStyle = 'rgba(30, 94, 255, 0.08)';
        ctx.fillRect(-pw / 2 - 4, -pd / 2 - 4, pw + 8, pd + 8);
        ctx.strokeRect(-pw / 2 - 4, -pd / 2 - 4, pw + 8, pd + 8);
        ctx.restore();
      }
      if (isItemClash && (isSelectedSingle || dragRef.current?.kind === 'furniture_move' && dragRef.current.id === f.id)) {
        const sc = w2s(f.x, f.y);
        const label = '⚠ Va chạm';
        ctx.save();
        ctx.font = '700 9.5px "Inter", sans-serif';
        const tw = ctx.measureText(label).width;
        const bx = sc.x - tw / 2 - 5;
        const by = sc.y - (f.depth * view.ppm) / 2 - 22;
        ctx.fillStyle = '#FEF2F2';
        ctx.strokeStyle = '#DC2626';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(bx, by, tw + 10, 15, 5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#B91C1C';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, sc.x, by + 7.5);
        ctx.restore();
      }
      if (mepConnectFromId === f.id) {
        const sc = w2s(f.x, f.y);
        const rad = Math.max(16, (Math.max(f.width, f.depth) * view.ppm) * 0.65 + 7);
        ctx.save();
        ctx.strokeStyle = '#0EA5E9';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.arc(sc.x, sc.y, rad, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(14, 165, 233, 0.14)';
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    // Auto-highlight room boundary walls in Home Designer green when a room is selected in 'both' mode
    const coupledRoomWallIds = new Set<string>();
    const selectedRoomObj =
      selection?.type === 'room' ? levelRooms.find((r) => r.id === selection.id) : undefined;
    if (selectedRoomObj && roomSelectMode === 'both') {
      for (const m of getRoomBoundaryWalls(selectedRoomObj, levelWalls)) {
        coupledRoomWallIds.add(m.wall.id);
      }
    }

    // 4. Walls — Seamless Two-Pass Joinery (Pass 1: outer border, Pass 2: monolithic core fill)
    const solidWalls = levelWalls.filter((w) => !w.isFence);
    const fenceWalls = levelWalls.filter((w) => w.isFence);

    // Pass 1: Outer shell of all solid walls (round caps weld L/T/X corners seamlessly)
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const w of solidWalls) {
      const a = w2s(w.x1, w.y1);
      const b = w2s(w.x2, w.y2);
      const tPx = Math.max(4, w.thickness * view.ppm);
      const isSel = selection?.type === 'wall' && selection.id === w.id;
      const isCoupled = coupledRoomWallIds.has(w.id);
      const isClash = clashIds.has(w.id);
      ctx.strokeStyle = isClash ? '#DC2626' : isSel || isCoupled ? '#16A34A' : w.isPartition ? '#4A5563' : '#1E2530';
      ctx.lineWidth = isClash || isSel || isCoupled ? tPx + 3 : tPx;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    // Pass 2: Interior fill of all solid walls so junctions merge without dividing lines
    for (const w of solidWalls) {
      const a = w2s(w.x1, w.y1);
      const b = w2s(w.x2, w.y2);
      const tPx = Math.max(4, w.thickness * view.ppm);
      const isSel = selection?.type === 'wall' && selection.id === w.id;
      const isCoupled = coupledRoomWallIds.has(w.id);
      const isClash = clashIds.has(w.id);
      ctx.strokeStyle = isClash ? '#FEE2E2' : isSel || isCoupled ? '#86EFAC' : w.color || '#F3F2EE';
      ctx.lineWidth = Math.max(1.5, tPx - 3.5);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();

    // Outdoor fences
    for (const w of fenceWalls) {
      const a = w2s(w.x1, w.y1);
      const b = w2s(w.x2, w.y2);
      const tPx = Math.max(4, w.thickness * view.ppm);
      const isSel = selection?.type === 'wall' && selection.id === w.id;
      const isClash = clashIds.has(w.id);
      ctx.save();
      ctx.lineCap = 'square';
      ctx.strokeStyle = isClash ? '#DC2626' : isSel ? '#22C55E' : '#5B6572';
      ctx.lineWidth = Math.max(4, tPx * 0.9);
      ctx.setLineDash([8, 4]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Wall endpoints + Home Designer 3D Blue Double-Arrow Push-Pull Handles!
    const drawPushArrowHandle = (x: number, y: number, ang: number) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      ctx.fillStyle = '#38BDF8';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.6;
      // Top arrow triangle
      ctx.beginPath();
      ctx.moveTo(0, -18);
      ctx.lineTo(-9, -6);
      ctx.lineTo(9, -6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Bottom arrow triangle
      ctx.beginPath();
      ctx.moveTo(0, 18);
      ctx.lineTo(-9, 6);
      ctx.lineTo(9, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };

    if (tool === 'wall' || tool === 'partition' || selection?.type === 'wall' || selectedRoomObj) {
      const seen = new Set<string>();
      for (const w of levelWalls) {
        const isSel = selection?.type === 'wall' && selection.id === w.id;
        const isCoupled = coupledRoomWallIds.has(w.id);
        for (const pt of [
          { x: w.x1, y: w.y1 },
          { x: w.x2, y: w.y2 },
        ]) {
          const key = `${pt.x.toFixed(2)},${pt.y.toFixed(2)}`;
          if (!isSel && !isCoupled && seen.has(key)) continue;
          seen.add(key);
          const s = w2s(pt.x, pt.y);
          ctx.fillStyle = isSel || isCoupled ? '#FFFFFF' : '#FFFFFF';
          ctx.strokeStyle = isSel || isCoupled ? '#0284C7' : '#1E2530';
          ctx.lineWidth = isSel || isCoupled ? 2.4 : 1.5;
          ctx.beginPath();
          ctx.arc(s.x, s.y, isSel || isCoupled ? 6.2 : 3.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        if (isSel) {
          const ms = w2s((w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2);
          drawPushArrowHandle(ms.x, ms.y, wallAngle(w));
        }
      }
    }

    // Blue midpoint double-arrow handles on ALL 4 edges of the selected rectangular room
    if (selectedRoomObj && !selectedRoomObj.polygon) {
      const top = w2s(selectedRoomObj.x + selectedRoomObj.width / 2, selectedRoomObj.y);
      const bot = w2s(selectedRoomObj.x + selectedRoomObj.width / 2, selectedRoomObj.y + selectedRoomObj.depth);
      const lft = w2s(selectedRoomObj.x, selectedRoomObj.y + selectedRoomObj.depth / 2);
      const rgt = w2s(selectedRoomObj.x + selectedRoomObj.width, selectedRoomObj.y + selectedRoomObj.depth / 2);
      drawPushArrowHandle(top.x, top.y, 0);
      drawPushArrowHandle(bot.x, bot.y, 0);
      drawPushArrowHandle(lft.x, lft.y, Math.PI / 2);
      drawPushArrowHandle(rgt.x, rgt.y, Math.PI / 2);
    }

    // 5. Openings (Doors & Windows)
    for (const op of plan.openings) {
      if (!levelWallIds.has(op.wallId)) continue;
      const w = levelWalls.find((x) => x.id === op.wallId);
      if (!w) continue;
      drawOpening2D(ctx, op, w, w2s, view.ppm, selection?.type === 'opening' && selection.id === op.id);
    }

    // 6. Auto Wall Dimensions
    if (plan.settings.showAutoDims) {
      const b = computePlanBounds(plan);
      for (const w of levelWalls) {
        const len = wallLength(w);
        if (len < 0.35) continue;
        // Skip interior tiny segments if crowded; show outer or main partitions
        const mx = (w.x1 + w.x2) / 2;
        const my = (w.y1 + w.y2) / 2;
        const ang = wallAngle(w);
        const nx = -Math.sin(ang);
        const ny = Math.cos(ang);
        // Push label outward from plan center
        const sign = (mx - b.cx) * nx + (my - b.cy) * ny >= 0 ? 1 : -1;
        const off = w.thickness / 2 + 0.28;
        const p = w2s(mx + nx * off * sign, my + ny * off * sign);

        ctx.save();
        ctx.translate(p.x, p.y);
        let rot = ang;
        if (rot > Math.PI / 2 || rot < -Math.PI / 2) rot += Math.PI;
        ctx.rotate(rot);
        const text = formatLength(len, plan.settings.unit);
        ctx.font = '500 10px "JetBrains Mono", monospace';
        const tw = ctx.measureText(text).width;
        ctx.fillStyle = 'rgba(243, 244, 246, 0.88)';
        ctx.fillRect(-tw / 2 - 3, -7, tw + 6, 14);
        ctx.fillStyle = '#334155';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, 0, 0.5);
        ctx.restore();
      }
    }

    // 6b. Foundations & Excavation Layer (visible on Móng floor (-1), Móng phase, or foundation tool — no flashing on Tầng 1!)
    if (activeLevel === -1 || phase === 'foundation' || tool === 'foundation') {
      for (const fd of plan.foundations || []) {
        const isSel = selection?.type === 'foundation' && selection.id === fd.id;
        ctx.save();
        if ((fd.kind === 'strip_footing' || fd.kind === 'grade_beam') && fd.x2 !== undefined && fd.y2 !== undefined) {
          const a = w2s(fd.x, fd.y);
          const b = w2s(fd.x2, fd.y2);
          ctx.strokeStyle = isSel ? '#1E5EFF' : fd.kind === 'grade_beam' ? '#475569' : '#92400E';
          ctx.lineWidth = Math.max(6, fd.width * view.ppm);
          ctx.globalAlpha = 0.45;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
          ctx.globalAlpha = 1;
          ctx.strokeStyle = isSel ? '#1E5EFF' : '#78350F';
          ctx.lineWidth = 1.5;
          ctx.setLineDash([6, 4]);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        } else {
          const c = w2s(fd.x, fd.y);
          const fw = fd.width * view.ppm;
          const fh = fd.depth * view.ppm;
          ctx.fillStyle = isSel ? 'rgba(30,94,255,0.22)' : 'rgba(146,64,14,0.18)';
          ctx.strokeStyle = isSel ? '#1E5EFF' : '#92400E';
          ctx.lineWidth = isSel ? 2.2 : 1.5;
          ctx.setLineDash([6, 4]);
          ctx.fillRect(c.x - fw / 2, c.y - fh / 2, fw, fh);
          ctx.strokeRect(c.x - fw / 2, c.y - fh / 2, fw, fh);
          // Cross-hatched footing lines
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(c.x - fw / 2, c.y - fh / 2);
          ctx.lineTo(c.x + fw / 2, c.y + fh / 2);
          ctx.moveTo(c.x + fw / 2, c.y - fh / 2);
          ctx.lineTo(c.x - fw / 2, c.y + fh / 2);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // 6c. Roof Outlines & Slope Ridge Lines (visible in Roof phase or when toggled)
    if (phase === 'roof' || (plan.settings.showRoofs && phase === 'all')) {
      for (const rf of plan.roofs || []) {
        if (phase !== 'roof' && (rf.level ?? 0) !== activeLevel) continue;
        const isSel = selection?.type === 'roof' && selection.id === rf.id;
        const c = w2s(rf.x, rf.y);
        const rw = (rf.width + rf.overhang * 2) * view.ppm;
        const rd = (rf.depth + rf.overhang * 2) * view.ppm;
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate((rf.rotation * Math.PI) / 180);
        ctx.strokeStyle = isSel ? '#1E5EFF' : '#9A3412';
        ctx.lineWidth = isSel ? 2.4 : 1.6;
        ctx.setLineDash([9, 5]);
        if (phase === 'roof') {
          ctx.fillStyle = `${rf.primaryColor}28`;
          ctx.fillRect(-rw / 2, -rd / 2, rw, rd);
        }
        ctx.strokeRect(-rw / 2, -rd / 2, rw, rd);
        ctx.setLineDash([]);
        // Ridge lines
        if (rf.kind === 'tile_gable' || rf.kind === 'metal_gable') {
          ctx.beginPath();
          ctx.moveTo(-rw / 2, 0);
          ctx.lineTo(rw / 2, 0);
          ctx.stroke();
        } else if (rf.kind === 'tile_hip') {
          const rh = Math.max(0, Math.abs(rw - rd) / 2);
          ctx.beginPath();
          if (rw >= rd) {
            ctx.moveTo(-rh, 0); ctx.lineTo(rh, 0);
            ctx.moveTo(-rw / 2, -rd / 2); ctx.lineTo(-rh, 0);
            ctx.moveTo(-rw / 2, rd / 2); ctx.lineTo(-rh, 0);
            ctx.moveTo(rw / 2, -rd / 2); ctx.lineTo(rh, 0);
            ctx.moveTo(rw / 2, rd / 2); ctx.lineTo(rh, 0);
          } else {
            ctx.moveTo(0, -rh); ctx.lineTo(0, rh);
            ctx.moveTo(-rw / 2, -rd / 2); ctx.lineTo(0, -rh);
            ctx.moveTo(rw / 2, -rd / 2); ctx.lineTo(0, -rh);
            ctx.moveTo(-rw / 2, rd / 2); ctx.lineTo(0, rh);
            ctx.moveTo(rw / 2, rd / 2); ctx.lineTo(0, rh);
          }
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // 6d. Drainage Streams / Trenches / Box Culverts (suối, rãnh thoát nước, cống hộp)
    for (const st of plan.drainageStreams || []) {
      if ((st.level ?? 0) !== activeLevel) continue;
      if (st.points.length < 2) continue;
      const def = DRAINAGE_STREAM_DEFS[st.kind];
      const isSel = selection?.type === 'stream' && selection.id === st.id;
      const wPx = Math.max(8, st.width * view.ppm);
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      // Bank / concrete edge
      ctx.strokeStyle = isSel ? '#1E5EFF' : def.bankColor;
      ctx.lineWidth = wPx + (isSel ? 6 : 4);
      ctx.beginPath();
      st.points.forEach((pt, idx) => {
        const s = w2s(pt.x, pt.y);
        if (idx === 0) ctx.moveTo(s.x, s.y);
        else ctx.lineTo(s.x, s.y);
      });
      ctx.stroke();
      // Water / inner channel
      ctx.strokeStyle = def.waterColor;
      ctx.lineWidth = Math.max(4, wPx - 2);
      if (st.kind === 'trench') ctx.setLineDash([10, 4]);
      ctx.beginPath();
      st.points.forEach((pt, idx) => {
        const s = w2s(pt.x, pt.y);
        if (idx === 0) ctx.moveTo(s.x, s.y);
        else ctx.lineTo(s.x, s.y);
      });
      ctx.stroke();
      ctx.setLineDash([]);
      // Flow direction chevrons
      const orderedPts = st.flowDir === 'reverse' ? [...st.points].reverse() : st.points;
      ctx.fillStyle = '#FFFFFF';
      for (let i = 0; i < orderedPts.length - 1; i++) {
        const p1 = w2s(orderedPts[i].x, orderedPts[i].y);
        const p2 = w2s(orderedPts[i + 1].x, orderedPts[i + 1].y);
        const segPx = dist(p1.x, p1.y, p2.x, p2.y);
        if (segPx < 28) continue;
        const ang = Math.atan2(p2.y - p1.y, p2.x - p1.x);
        const mx = (p1.x + p2.x) / 2;
        const my = (p1.y + p2.y) / 2;
        ctx.save();
        ctx.translate(mx, my);
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.moveTo(6, 0);
        ctx.lineTo(-4, -4.5);
        ctx.lineTo(-4, 4.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    // 6e. MEP Network Runs (pipes, electrical conduits, elbows, slope & elevation badges)
    const showAllMep2D = phase === 'mep' || Boolean(plan.settings.showMep);
    for (const run of plan.mepRuns || []) {
      const isUndergroundOrDrain =
        run.hostSurface === 'underground' ||
        run.system === 'drain_waste' ||
        run.system === 'drain_rain' ||
        (run.level ?? 0) === -1;
      if (!showAllMep2D && !(isFdView2D && isUndergroundOrDrain)) continue;
      if (!isFdView2D && (run.level ?? 0) !== activeLevel) continue;
      const def = MEP_SYSTEM_DEFS[run.system];
        const isSel = selection?.type === 'mep' && selection.id === run.id;
        ctx.save();
        ctx.strokeStyle = isSel ? '#1E5EFF' : def.color;
        ctx.fillStyle = isSel ? '#1E5EFF' : def.color;
        ctx.lineWidth = Math.max(phase === 'mep' ? 4 : 2.6, (run.diameterMm / 1000) * view.ppm * 1.4);
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.globalAlpha = phase === 'mep' ? 0.95 : 0.6;
        ctx.beginPath();
        run.points.forEach((pt, idx) => {
          const s = w2s(pt.x, pt.y);
          if (idx === 0) ctx.moveTo(s.x, s.y);
          else ctx.lineTo(s.x, s.y);
        });
        ctx.stroke();
        for (const pt of run.points) {
          const s = w2s(pt.x, pt.y);
          ctx.beginPath();
          ctx.arc(s.x, s.y, phase === 'mep' ? 4.5 : 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
        // Slope & elevation readout badge in MEP phase or when selected
        if ((phase === 'mep' || isSel) && run.points.length >= 2) {
          const p0 = run.points[0];
          const p1 = run.points[1];
          const mid = w2s((p0.x + p1.x) / 2, (p0.y + p1.y) / 2);
          const elevTxt = `H=${p0.elevation >= 0 ? '+' : ''}${p0.elevation.toFixed(2)}m`;
          const badge = run.slopePct ? `i=${run.slopePct}% · ${elevTxt}` : elevTxt;
          ctx.globalAlpha = 0.94;
          ctx.font = '600 9.5px "JetBrains Mono", monospace';
          const tw = ctx.measureText(badge).width;
          ctx.fillStyle = '#FFFFFF';
          ctx.strokeStyle = isSel ? '#1E5EFF' : def.color;
          ctx.lineWidth = 1;
          ctx.fillRect(mid.x - tw / 2 - 4, mid.y - 17, tw + 8, 14);
          ctx.strokeRect(mid.x - tw / 2 - 4, mid.y - 17, tw + 8, 14);
          ctx.fillStyle = '#171E29';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(badge, mid.x, mid.y - 10);
        }
        ctx.restore();
      }

    // 7. Manual Architectural Dimension Lines (center / clear lọt lòng / outer phủ bì)
    if (plan.settings.showAutoDims) {
      for (const d of levelDims) {
        const isSel = selection?.type === 'dimension' && selection.id === d.id;
        drawDimensionLine2D(ctx, d, plan, w2s, plan.settings.unit, isSel);
      }
    }

    // 8. Interactive Previews (wall/partition/fence drawing, room drawing, opening ghost, dim ghost)
    if ((tool === 'wall' || tool === 'partition' || tool === 'fence') && drawStart) {
      const a = w2s(drawStart.x, drawStart.y);
      const b = w2s(hoverWorld.x, hoverWorld.y);
      ctx.save();
      ctx.strokeStyle = tool === 'fence' ? '#475569' : '#1E5EFF';
      ctx.lineWidth = Math.max(
        4,
        (tool === 'fence'
          ? 0.16
          : tool === 'partition'
          ? plan.settings.defaultPartitionThickness
          : plan.settings.defaultWallThickness) * view.ppm
      );
      if (tool === 'fence') ctx.setLineDash([8, 4]);
      ctx.globalAlpha = 0.6;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      const len = dist(drawStart.x, drawStart.y, hoverWorld.x, hoverWorld.y);
      const deg = Math.round(((Math.atan2(hoverWorld.y - drawStart.y, hoverWorld.x - drawStart.x) * 180) / Math.PI + 360) % 360);
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2 - 16;
      const label = typedLen
        ? `Nhập: ${typedLen}${plan.settings.unit} (Enter)`
        : `${formatLength(len, plan.settings.unit)} · ${deg}°`;
      ctx.font = '600 11px "JetBrains Mono", monospace';
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = '#171E29';
      ctx.fillRect(mx - tw / 2 - 7, my - 9, tw + 14, 18);
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, mx, my);
      ctx.restore();
    }

    if (roomPreview) {
      const x = Math.min(roomPreview.start.x, roomPreview.current.x);
      const y = Math.min(roomPreview.start.y, roomPreview.current.y);
      const rw = Math.abs(roomPreview.current.x - roomPreview.start.x);
      const rd = Math.abs(roomPreview.current.y - roomPreview.start.y);
      const p1 = w2s(x, y);
      ctx.save();
      ctx.fillStyle = 'rgba(30, 94, 255, 0.12)';
      ctx.strokeStyle = '#1E5EFF';
      ctx.lineWidth = 2;
      ctx.fillRect(p1.x, p1.y, rw * view.ppm, rd * view.ppm);
      ctx.strokeRect(p1.x, p1.y, rw * view.ppm, rd * view.ppm);
      ctx.font = '600 12px "JetBrains Mono", monospace';
      ctx.fillStyle = '#1E5EFF';
      ctx.textAlign = 'center';
      ctx.fillText(
        `${formatLength(rw, plan.settings.unit)} × ${formatLength(rd, plan.settings.unit)} (${formatArea(rw * rd)})`,
        p1.x + (rw * view.ppm) / 2,
        p1.y + (rd * view.ppm) / 2
      );
      ctx.restore();
    }

    if (tool === 'dimension' && dimStart) {
      const previewDim: DimensionLine = {
        id: 'preview',
        x1: dimStart.x,
        y1: dimStart.y,
        x2: hoverWorld.x,
        y2: hoverWorld.y,
        offset: -0.55,
        dimMode,
        level: activeLevel,
      };
      drawDimensionLine2D(ctx, previewDim, plan, w2s, plan.settings.unit, true);
    }

    if (tool === 'beam' && drawStart) {
      const a = w2s(drawStart.x, drawStart.y);
      const b = w2s(hoverWorld.x, hoverWorld.y);
      ctx.save();
      ctx.strokeStyle = '#64748B';
      ctx.lineWidth = Math.max(5, 0.22 * view.ppm);
      ctx.setLineDash([8, 4]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.restore();
    }

    if (tool === 'mep_run' && mepDraft.length > 0) {
      const def = MEP_SYSTEM_DEFS[activeMepSystem];
      ctx.save();
      ctx.strokeStyle = def.color;
      ctx.lineWidth = 3.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      mepDraft.forEach((pt, idx) => {
        const s = w2s(pt.x, pt.y);
        if (idx === 0) ctx.moveTo(s.x, s.y);
        else ctx.lineTo(s.x, s.y);
      });
      const hs = w2s(hoverWorld.x, hoverWorld.y);
      ctx.lineTo(hs.x, hs.y);
      ctx.stroke();
      ctx.restore();
    }

    if (tool === 'drain_stream' && streamDraft.length > 0) {
      const def = DRAINAGE_STREAM_DEFS[activeStreamKind];
      ctx.save();
      ctx.strokeStyle = def.waterColor;
      ctx.lineWidth = Math.max(8, def.width * view.ppm * 0.7);
      ctx.globalAlpha = 0.65;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      streamDraft.forEach((pt, idx) => {
        const s = w2s(pt.x, pt.y);
        if (idx === 0) ctx.moveTo(s.x, s.y);
        else ctx.lineTo(s.x, s.y);
      });
      const hs = w2s(hoverWorld.x, hoverWorld.y);
      ctx.lineTo(hs.x, hs.y);
      ctx.stroke();
      ctx.restore();
    }

    if (tool === 'split_room' && splitStart) {
      const a = w2s(splitStart.x, splitStart.y);
      const b = w2s(hoverWorld.x, hoverWorld.y);
      ctx.save();
      ctx.strokeStyle = '#DC2626';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#DC2626';
      ctx.beginPath();
      ctx.arc(a.x, a.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (tool === 'door' || tool === 'window') {
      const nearest = findNearestWall(hoverWorld.x, hoverWorld.y, plan.walls, 0.65);
      if (nearest) {
        const def = OPENING_DEFS[activeOpeningKind];
        const ghost: Opening = {
          id: 'ghost',
          wallId: nearest.wall.id,
          kind: activeOpeningKind,
          t: clamp(nearest.proj.t, 0.08, 0.92),
          width: Math.min(def.width, Math.max(0.5, wallLength(nearest.wall) - 0.16)),
          height: def.height,
          sillHeight: def.sillHeight,
          flipSwing: false,
          flipHinge: false,
          openRatio: 0.3,
          frameColor: '#1E5EFF',
          leafColor: '#1E5EFF',
        };
        ctx.save();
        ctx.globalAlpha = 0.72;
        drawOpening2D(ctx, ghost, nearest.wall, w2s, view.ppm, true);
        ctx.restore();
      }
    }

    if (pendingPlaceKind) {
      const preview = resolvePlacement(plan, pendingPlaceKind, hoverWorld, {
        activeLevel,
        altKey: altHeldRef.current,
      });
      if (preview) {
        const it = preview.previewItem;
        const sc = w2s(it.x, it.y);
        const pw = Math.max(12, it.width * view.ppm);
        const pd = Math.max(10, it.depth * view.ppm);
        const strokeCol = preview.hasClash ? '#DC2626' : '#059669';
        const fillCol = preview.hasClash ? 'rgba(220,38,38,0.18)' : 'rgba(16,185,129,0.18)';
        ctx.save();
        ctx.translate(sc.x, sc.y);
        ctx.rotate((it.rotation * Math.PI) / 180);
        ctx.fillStyle = fillCol;
        ctx.strokeStyle = strokeCol;
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.fillRect(-pw / 2, -pd / 2, pw, pd);
        ctx.strokeRect(-pw / 2, -pd / 2, pw, pd);
        ctx.setLineDash([]);
        // Front indicator tick
        ctx.beginPath();
        ctx.moveTo(0, -pd / 2);
        ctx.lineTo(0, -pd / 2 - 7);
        ctx.stroke();
        ctx.restore();

        // Compact status badge above ghost
        const badgeText = preview.hasClash
          ? `⚠ Va chạm (${preview.clashCount}) · ${getHostTypeLabel(preview.hostType)}`
          : `${it.name} · ${getHostTypeLabel(preview.hostType)}${preview.alignedToWall ? ' · Bám tường' : ''} · Esc hủy`;
        ctx.save();
        ctx.font = '600 11px Inter, system-ui, sans-serif';
        const tw = ctx.measureText(badgeText).width + 14;
        const bx = sc.x - tw / 2;
        const by = sc.y - Math.max(pw, pd) / 2 - 28;
        ctx.fillStyle = preview.hasClash ? '#991B1B' : '#065F46';
        ctx.beginPath();
        ctx.roundRect(bx, by, tw, 20, 5);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(badgeText, sc.x, by + 10);
        ctx.restore();
        if (plan.settings.showSnapGuides !== false && (preview.snap.type !== 'none' || preview.snap.guides.length > 0)) {
          drawSnapEngineOverlay(ctx, preview.snap, w2s, size.w, size.h);
        }
      }
    } else if (
      plan.settings.showSnapGuides !== false &&
      snapResult &&
      (tool === 'wall' || tool === 'partition' || tool === 'fence' || tool === 'column' || tool === 'beam' || tool === 'mep_run' || tool === 'drain_stream' || tool === 'split_room' || tool === 'foundation' || tool === 'dimension' || tool === 'room')
    ) {
      drawSnapEngineOverlay(ctx, snapResult, w2s, size.w, size.h);
    }
  }, [plan, phase, activeLevel, clashIds, size, view, selection, selectedFurnitureIds, tool, drawContinuity, activeOpeningKind, dimMode, activeMepSystem, activeMepHost, activeMepElevation, activeStreamKind, roomSelectMode, mergeRoomIds, mepConnectFromId, mepDraft, streamDraft, splitStart, hoverWorld, drawStart, dimStart, roomPreview, snapResult, typedLen, screenToWorld, pendingPlaceKind]);

  const cursorStyle = spaceDown
    ? 'grab'
    : pendingPlaceKind
    ? 'crosshair'
    : tool === 'select'
    ? 'default'
    : tool === 'delete'
    ? 'not-allowed'
    : 'crosshair';

  const toolTip =
    tool === 'wall'
      ? `Click đặt điểm (${drawContinuity === 'continuous' ? 'Liên tục' : 'Đơn'}) · Gõ số + Enter nhập dài`
      : tool === 'partition'
      ? `Vẽ vách ngăn 10cm (${drawContinuity === 'continuous' ? 'Liên tục' : 'Đơn'}) · Bắt sát mí`
      : tool === 'fence'
      ? 'Vẽ tường rào bao ngoài sân vườn · Gõ số + Enter'
      : tool === 'column'
      ? 'Click giao điểm/mí tường để đặt nhanh cột BTCT ăn mí'
      : tool === 'beam'
      ? 'Click 2 điểm để kéo dầm bê tông chịu lực ngang'
      : tool === 'merge_rooms'
      ? `Chọn nhiều phòng để gộp thành 1 khối (${mergeRoomIds.length} đã chọn)`
      : tool === 'split_room'
      ? 'Click 2 điểm kẻ đường cắt chia đôi phòng'
      : tool === 'drain_stream'
      ? 'Click nối tuyến suối / rãnh thoát nước · Double-click / Hoàn tất'
      : tool === 'mep_run'
      ? 'Click nối tuyến ống/dây · Nhấn Enter / Double-click để hoàn tất'
      : tool === 'roof'
      ? 'Click lên bản vẽ để sinh tự động mái khớp toàn bộ khung nhà'
      : tool === 'foundation'
      ? 'Click đặt móng đơn/bè/cọc hoặc kéo 2 điểm vẽ móng băng/đà kiềng'
      : tool === 'void'
      ? 'Click để đặt lỗ trống sàn / thông tầng / lỗ chờ cầu thang'
      : tool === 'paint'
      ? 'Click vào tường, sàn hoặc đồ vật để đổ màu & vật liệu nhanh'
      : tool === 'room'
      ? 'Kéo chuột tạo nhanh 1 phòng kèm 4 tường bao'
      : tool === 'door' || tool === 'window'
      ? 'Rê gần tường rồi click để đặt cửa'
      : tool === 'dimension'
      ? `Dim (${dimMode === 'clear' ? 'Lọt lòng LL' : dimMode === 'outer' ? 'Phủ bì PB' : 'Tim tường'}) · Click 2 điểm hoặc click thẳng tường`
      : tool === 'delete'
      ? 'Click vào tường, cửa, nội thất, suối/rãnh hoặc Dim để xóa'
      : 'Kéo đối tượng để chỉnh · Lăn chuột zoom · Space + kéo để di chuyển';

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden bg-[#F3F4F6] select-none"
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        const rect = canvasRef.current?.getBoundingClientRect();
        if (rect) {
          setHoverWorld(screenToWorld(e.clientX - rect.left, e.clientY - rect.top));
        }
      }}
      onDrop={handleDrop}
      onContextMenu={(e) => {
        e.preventDefault();
        if (tool === 'mep_run' && mepDraft.length >= 2) commitMepDraft();
        if (tool === 'drain_stream' && streamDraft.length >= 2) commitStreamDraft();
      }}
    >
      <canvas
        ref={canvasRef}
        style={{ width: size.w, height: size.h, cursor: cursorStyle }}
        className="block touch-none"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={(e) => {
          if (tool === 'mep_run' && mepDraft.length >= 2) {
            commitMepDraft();
            return;
          }
          if (tool === 'drain_stream' && streamDraft.length >= 2) {
            commitStreamDraft();
            return;
          }
          if (tool === 'select') {
            const rect = canvasRef.current!.getBoundingClientRect();
            const rw = screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
            // Double-click Dimension line to edit driving constraint!
            const hitDim = hitTestDimension(rw.x, rw.y);
            if (hitDim && onEditDimension) {
              onSelect({ type: 'dimension', id: hitDim.id });
              onEditDimension(hitDim.id);
              return;
            }
            const hiddenSet = new Set(plan.settings.hiddenWallIds || []);
            const hitW = findNearestWall(rw.x, rw.y, plan.walls.filter((w) => (w.level ?? 0) === activeLevel && !hiddenSet.has(w.id)), 0.25);
            if (hitW) {
              const res = splitWallAtPoint(hitW.wall, rw, plan.openings);
              if (res) {
                onCommitPlan((prev) => ({
                  ...prev,
                  walls: prev.walls.flatMap((w) => (w.id === hitW.wall.id ? [res.w1, res.w2] : [w])),
                  openings: res.updatedOpenings,
                }));
                onSelect({ type: 'wall', id: res.w2.id });
              }
            }
          }
        }}
        onWheel={handleWheel}
      />
      {tool === 'mep_run' && mepDraft.length >= 1 && (
        <div className="pointer-events-auto absolute top-3 right-3 flex items-center gap-1.5 rounded-lg border border-[#1E5EFF] bg-white px-2.5 py-1.5 shadow-md">
          <span className="text-[11px] font-semibold text-[#171E29]">
            {mepDraft.length} điểm tuyến
          </span>
          {mepDraft.length >= 2 && (
            <button
              type="button"
              onClick={commitMepDraft}
              className="rounded bg-[#1E5EFF] px-2 py-0.5 text-[10.5px] font-semibold text-white hover:bg-[#174CD6]"
            >
              Hoàn tất
            </button>
          )}
          <button
            type="button"
            onClick={() => setMepDraft([])}
            className="rounded bg-[#F1F5F9] px-1.5 py-0.5 text-[10.5px] text-[#475569] hover:bg-[#E2E8F0]"
          >
            Hủy
          </button>
        </div>
      )}
      {tool === 'drain_stream' && streamDraft.length >= 1 && (
        <div className="pointer-events-auto absolute top-3 right-3 flex items-center gap-1.5 rounded-lg border border-[#0284C7] bg-white px-2.5 py-1.5 shadow-md">
          <span className="text-[11px] font-semibold text-[#171E29]">
            {streamDraft.length} điểm {DRAINAGE_STREAM_DEFS[activeStreamKind].short}
          </span>
          {streamDraft.length >= 2 && (
            <button
              type="button"
              onClick={commitStreamDraft}
              className="rounded bg-[#0284C7] px-2 py-0.5 text-[10.5px] font-semibold text-white hover:bg-[#0369A1]"
            >
              Hoàn tất
            </button>
          )}
          <button
            type="button"
            onClick={() => setStreamDraft([])}
            className="rounded bg-[#F1F5F9] px-1.5 py-0.5 text-[10.5px] text-[#475569] hover:bg-[#E2E8F0]"
          >
            Hủy
          </button>
        </div>
      )}

      {/* Quick visibility toggles (top-left, clear of right rail & zoom) */}
      <div className="pointer-events-auto absolute top-3 left-3 z-10 flex items-center gap-1.5 flex-wrap max-w-[70vw]">
        <button
          type="button"
          onClick={() =>
            onCommitPlan((prev) => {
              const nextOn = !(prev.settings.showAutoDims || prev.settings.showRoomLabels);
              return {
                ...prev,
                settings: {
                  ...prev.settings,
                  showAutoDims: nextOn,
                  showRoomLabels: nextOn,
                },
              };
            })
          }
          title="Bật/tắt kích thước Dim và nhãn tên phòng để nhìn mặt bằng thoáng hơn"
          className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[10.5px] font-semibold shadow-sm transition-colors whitespace-nowrap ${
            plan.settings.showAutoDims || plan.settings.showRoomLabels
              ? 'border-[#1E5EFF]/40 bg-white/95 text-[#1E5EFF]'
              : 'border-[#DCE1E8] bg-white/85 text-[#64748B]'
          }`}
        >
          {plan.settings.showAutoDims || plan.settings.showRoomLabels ? (
            <Eye className="w-3 h-3" />
          ) : (
            <EyeOff className="w-3 h-3" />
          )}
          Dim/Ghi chú
        </button>
        <button
          type="button"
          onClick={() =>
            onCommitPlan((prev) => {
              const nextOn = !(prev.settings.showLandBoundary || prev.settings.showSnapGuides !== false);
              return {
                ...prev,
                settings: {
                  ...prev.settings,
                  showLandBoundary: nextOn,
                  showSnapGuides: nextOn,
                },
              };
            })
          }
          title="Bật/tắt đường ranh đất nét đứt và đường gióng bắt điểm"
          className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[10.5px] font-semibold shadow-sm transition-colors whitespace-nowrap ${
            plan.settings.showLandBoundary || plan.settings.showSnapGuides !== false
              ? 'border-lime-500/50 bg-white/95 text-lime-700'
              : 'border-[#DCE1E8] bg-white/85 text-[#64748B]'
          }`}
        >
          {plan.settings.showLandBoundary || plan.settings.showSnapGuides !== false ? (
            <Eye className="w-3 h-3" />
          ) : (
            <EyeOff className="w-3 h-3" />
          )}
          Ranh/Đường gióng
        </button>
      </div>

      {/* Bottom floating scale/coord (left) & isolated zoom controls (right) */}
      <div className="pointer-events-none absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2">
        <div className="pointer-events-auto flex items-center gap-2 rounded-lg border border-[#E2E6EC] bg-white/95 px-2.5 py-1.5 text-[11px] text-[#475569] shadow-sm max-w-[58vw] overflow-hidden">
          <Ruler className="w-3.5 h-3.5 text-[#1E5EFF] shrink-0" />
          {/* Metric Scale Bar safely separated from Zoom buttons */}
          <div className="flex items-center gap-1.5 shrink-0" title={toolTip}>
            <div className="flex flex-col items-end">
              <div className="flex justify-between w-full text-[8.5px] font-mono-num font-bold text-[#334155] leading-none mb-0.5">
                <span>0</span>
                <span>{view.ppm < 36 ? '5m' : '2m'}</span>
              </div>
              <div
                className="h-1.5 border-x border-b border-[#1E293B] flex overflow-hidden"
                style={{ width: Math.max(36, Math.min(76, Math.round((view.ppm < 36 ? 5 : 2) * view.ppm))) }}
              >
                <div className="w-1/2 h-full bg-[#1E293B]" />
                <div className="w-1/2 h-full bg-white" />
              </div>
            </div>
          </div>
          <span className="text-[#CBD2D9] shrink-0">·</span>
          <span className="font-mono-num text-[#171E29] whitespace-nowrap text-[10.5px]">
            {hoverWorld.x.toFixed(1)}, {hoverWorld.y.toFixed(1)}m
          </span>
          <span className="hidden lg:inline text-[#CBD2D9]">·</span>
          <span className="hidden lg:inline truncate max-w-[280px] text-[10.5px]">{toolTip}</span>
        </div>

        <div className="pointer-events-auto flex items-center gap-0.5 rounded-lg border border-[#E2E6EC] bg-white/95 p-1 shadow-sm shrink-0">
          <button
            type="button"
            onClick={() => setView((v) => ({ ...v, ppm: clamp(v.ppm / 1.2, 18, 220) }))}
            title="Thu nhỏ"
            className="p-1.5 rounded hover:bg-[#F1F3F6] text-[#334155] transition-colors"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono-num px-1 text-[10.5px] text-[#334155] min-w-[38px] text-center">
            {Math.round((view.ppm / 76) * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setView((v) => ({ ...v, ppm: clamp(v.ppm * 1.2, 18, 220) }))}
            title="Phóng to"
            className="p-1.5 rounded hover:bg-[#F1F3F6] text-[#334155] transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <div className="w-px h-4 bg-[#E2E6EC] mx-0.5" />
          <button
            type="button"
            onClick={() => fitView(plan)}
            title="Căn vừa khung hình"
            className="p-1.5 rounded hover:bg-[#F1F3F6] text-[#334155] transition-colors"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};

function drawOpening2D(
  ctx: CanvasRenderingContext2D,
  op: Opening,
  wall: Wall,
  w2s: (x: number, y: number) => Vec2,
  ppm: number,
  isSelected: boolean
) {
  const c = getOpeningWorldCenter(op, wall);
  const sc = w2s(c.x, c.y);
  const ang = wallAngle(wall);
  const wPx = op.width * ppm;
  const tPx = Math.max(6, wall.thickness * ppm);
  const isWin = op.kind.startsWith('window');

  ctx.save();
  ctx.translate(sc.x, sc.y);
  ctx.rotate(ang);

  // Clear wall gap cleanly
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(-wPx / 2, -tPx / 2 - 1, wPx, tPx + 2);

  const stroke = isSelected ? '#1E5EFF' : '#1E2530';
  ctx.strokeStyle = stroke;
  ctx.lineWidth = isSelected ? 2 : 1.4;

  if (isWin) {
    // Window frame + double glass lines
    ctx.fillStyle = '#D9EEFA';
    ctx.fillRect(-wPx / 2, -tPx / 2 + 2, wPx, tPx - 4);
    ctx.strokeRect(-wPx / 2, -tPx / 2 + 2, wPx, tPx - 4);
    ctx.beginPath();
    ctx.moveTo(-wPx / 2, 0);
    ctx.lineTo(wPx / 2, 0);
    ctx.stroke();
  } else if (op.kind === 'archway') {
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(-wPx / 2, -tPx / 2 + 1, wPx, tPx - 2);
    ctx.setLineDash([]);
  } else if (op.kind === 'door_sliding') {
    ctx.fillStyle = '#E0F1FA';
    ctx.fillRect(-wPx / 2, -2, wPx / 2 + 2, 4);
    ctx.fillRect(-2, -5, wPx / 2 + 2, 4);
    ctx.strokeRect(-wPx / 2, -2, wPx / 2 + 2, 4);
    ctx.strokeRect(-2, -5, wPx / 2 + 2, 4);
  } else if (op.kind === 'door_double') {
    const half = wPx / 2;
    const dir = op.flipSwing ? -1 : 1;
    // Left leaf + arc
    ctx.beginPath();
    ctx.moveTo(-half, 0);
    ctx.lineTo(-half, dir * half);
    ctx.stroke();
    ctx.strokeStyle = isSelected ? 'rgba(30,94,255,0.65)' : 'rgba(30,37,48,0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(-half, 0, half, dir > 0 ? 0 : -Math.PI / 2, dir > 0 ? Math.PI / 2 : 0);
    ctx.stroke();
    // Right leaf + arc
    ctx.strokeStyle = stroke;
    ctx.lineWidth = isSelected ? 2 : 1.4;
    ctx.beginPath();
    ctx.moveTo(half, 0);
    ctx.lineTo(half, dir * half);
    ctx.stroke();
    ctx.strokeStyle = isSelected ? 'rgba(30,94,255,0.65)' : 'rgba(30,37,48,0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(half, 0, half, dir > 0 ? Math.PI / 2 : Math.PI, dir > 0 ? Math.PI : Math.PI * 1.5);
    ctx.stroke();
  } else {
    // Single door
    const dir = op.flipSwing ? -1 : 1;
    const hingeX = op.flipHinge ? wPx / 2 : -wPx / 2;
    const leafX = hingeX;
    ctx.beginPath();
    ctx.moveTo(hingeX, 0);
    ctx.lineTo(leafX, dir * wPx);
    ctx.stroke();
    ctx.strokeStyle = isSelected ? 'rgba(30,94,255,0.65)' : 'rgba(30,37,48,0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (!op.flipHinge) {
      ctx.arc(hingeX, 0, wPx, dir > 0 ? 0 : -Math.PI / 2, dir > 0 ? Math.PI / 2 : 0);
    } else {
      ctx.arc(hingeX, 0, wPx, dir > 0 ? Math.PI / 2 : Math.PI, dir > 0 ? Math.PI : Math.PI * 1.5);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawFurniture2D(
  ctx: CanvasRenderingContext2D,
  f: FurnitureItem,
  sc: Vec2,
  ppm: number,
  isSelected: boolean,
  unit: 'm' | 'cm',
  showHidden = true,
  isClash = false
) {
  const w = f.width * ppm;
  const d = f.depth * ppm;

  ctx.save();
  ctx.translate(sc.x, sc.y);
  ctx.rotate((f.rotation * Math.PI) / 180);

  // Overhead / Hidden-line elements: floor_void, beam, roof_slab
  if (f.kind === 'floor_void') {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.08)';
    ctx.fillRect(-w / 2, -d / 2, w, d);
    ctx.strokeStyle = isClash ? '#DC2626' : '#334155';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(-w / 2, -d / 2, w, d);
    ctx.beginPath();
    ctx.moveTo(-w / 2, -d / 2);
    ctx.lineTo(w / 2, d / 2);
    ctx.moveTo(w / 2, -d / 2);
    ctx.lineTo(-w / 2, d / 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#334155';
    ctx.font = '600 10px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('LỖ TRỐNG', 0, 0);
  } else if ((f.kind === 'beam' || f.kind === 'roof_slab') && showHidden) {
    ctx.strokeStyle = isClash ? '#DC2626' : '#475569';
    ctx.lineWidth = f.kind === 'beam' ? 1.5 : 1.3;
    ctx.setLineDash([7, 4]);
    ctx.strokeRect(-w / 2, -d / 2, w, d);
    ctx.setLineDash([]);
  } else if (f.kind === 'stairs_spiral') {
    const r = Math.min(w, d) / 2;
    ctx.fillStyle = '#F8FAFC';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      ctx.stroke();
    }
    ctx.fillStyle = f.secondaryColor;
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(4, r * 0.16), 0, Math.PI * 2);
    ctx.fill();
  } else if (f.kind === 'rug') {
    ctx.fillStyle = f.primaryColor;
    ctx.globalAlpha = 0.72;
    ctx.fillRect(-w / 2, -d / 2, w, d);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = f.secondaryColor;
    ctx.lineWidth = 1;
    ctx.strokeRect(-w / 2 + 4, -d / 2 + 4, Math.max(2, w - 8), Math.max(2, d - 8));
  } else if (
    f.kind.startsWith('plant') ||
    f.kind === 'outdoor_tree' ||
    f.kind === 'hedge_bush' ||
    f.kind === 'floor_lamp' ||
    f.kind === 'pendant_light' ||
    f.kind === 'garden_lamp' ||
    f.kind === 'column_round' ||
    f.kind === 'water_tank'
  ) {
    const r = Math.min(w, d) / 2;
    ctx.fillStyle = f.primaryColor;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(23,30,41,0.38)';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    if (f.kind.startsWith('plant') || f.kind === 'outdoor_tree' || f.kind === 'hedge_bush') {
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.arc(-r * 0.2, -r * 0.2, r * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (f.kind === 'car_sedan' || f.kind === 'car_suv') {
    ctx.fillStyle = f.primaryColor;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -d / 2, w, d, Math.min(w, d) * 0.22);
    ctx.fill();
    ctx.strokeStyle = 'rgba(23,30,41,0.6)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = f.secondaryColor;
    ctx.fillRect(-w * 0.38, -d * 0.24, w * 0.76, d * 0.5);
  } else if (f.kind === 'motorbike' || f.kind === 'bicycle') {
    ctx.fillStyle = f.primaryColor;
    ctx.fillRect(-w * 0.32, -d * 0.44, w * 0.64, d * 0.88);
    ctx.strokeStyle = '#1E2530';
    ctx.lineWidth = 1;
    ctx.strokeRect(-w * 0.32, -d * 0.44, w * 0.64, d * 0.88);
    ctx.beginPath();
    ctx.moveTo(-w * 0.45, d * 0.25);
    ctx.lineTo(w * 0.45, d * 0.25);
    ctx.stroke();
  } else if (f.kind === 'pool_rect' || f.kind === 'koi_pond') {
    ctx.fillStyle = f.primaryColor;
    ctx.fillRect(-w / 2, -d / 2, w, d);
    ctx.strokeStyle = f.secondaryColor;
    ctx.lineWidth = Math.max(3, Math.min(w, d) * 0.08);
    ctx.strokeRect(-w / 2, -d / 2, w, d);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1;
    for (let y = -d * 0.25; y <= d * 0.25; y += d * 0.25) {
      ctx.beginPath();
      ctx.moveTo(-w * 0.35, y);
      ctx.lineTo(w * 0.35, y);
      ctx.stroke();
    }
  } else if (f.kind === 'ceiling_fan') {
    const r = Math.min(w, d) / 2;
    ctx.strokeStyle = f.primaryColor;
    ctx.lineWidth = Math.max(3, r * 0.14);
    ctx.beginPath();
    ctx.moveTo(-r, 0);
    ctx.lineTo(r, 0);
    ctx.moveTo(0, -r);
    ctx.lineTo(0, r);
    ctx.stroke();
    ctx.fillStyle = f.secondaryColor;
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(3, r * 0.2), 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = f.primaryColor;
    ctx.fillRect(-w / 2, -d / 2, w, d);
    ctx.strokeStyle = 'rgba(23, 30, 41, 0.52)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(-w / 2, -d / 2, w, d);

    ctx.fillStyle = f.secondaryColor;
    if (f.kind === 'bed_double' || f.kind === 'bed_single') {
      ctx.fillRect(-w / 2, -d / 2, w, Math.max(4, d * 0.08));
      ctx.fillStyle = '#FFFFFF';
      const pCount = f.kind === 'bed_double' ? 2 : 1;
      for (let i = 0; i < pCount; i++) {
        const pw = pCount === 2 ? w * 0.36 : w * 0.52;
        const px = pCount === 2 ? (i === 0 ? -w * 0.22 : w * 0.22) : 0;
        ctx.fillRect(px - pw / 2, -d / 2 + d * 0.12, pw, d * 0.18);
        ctx.strokeRect(px - pw / 2, -d / 2 + d * 0.12, pw, d * 0.18);
      }
      ctx.fillStyle = f.secondaryColor;
      ctx.globalAlpha = 0.72;
      ctx.fillRect(-w / 2 + 2, -d / 2 + d * 0.42, w - 4, d * 0.54);
      ctx.globalAlpha = 1;
    } else if (f.kind === 'sofa_l') {
      ctx.fillRect(-w / 2, -d / 2, w, Math.max(6, d * 0.16));
      ctx.fillRect(-w / 2, -d / 2, Math.max(6, w * 0.35), d);
    } else if (f.kind === 'sofa_3' || f.kind === 'armchair') {
      ctx.fillRect(-w / 2, -d / 2, w, Math.max(6, d * 0.22));
    } else if (f.kind === 'dining_table' || f.kind === 'patio_set') {
      ctx.fillStyle = f.primaryColor;
      ctx.fillRect(-w / 2, -d * 0.32, w, d * 0.64);
      ctx.strokeRect(-w / 2, -d * 0.32, w, d * 0.64);
    } else if (
      f.kind === 'stairs' ||
      f.kind === 'stairs_l' ||
      f.kind === 'stairs_u' ||
      f.kind === 'stairs_concrete' ||
      f.kind === 'stairs_cantilever' ||
      f.kind === 'entry_steps'
    ) {
      const steps = f.kind === 'entry_steps' ? 4 : f.kind === 'stairs_u' ? 7 : 10;
      ctx.strokeStyle = 'rgba(23,30,41,0.48)';
      ctx.lineWidth = 1;
      if (f.kind === 'stairs_u') {
        ctx.beginPath();
        ctx.moveTo(0, -d / 2);
        ctx.lineTo(0, d * 0.2);
        ctx.stroke();
      }
      for (let i = 1; i < steps; i++) {
        const sy = -d / 2 + (i / steps) * (f.kind === 'stairs_u' ? d * 0.72 : d);
        ctx.beginPath();
        ctx.moveTo(-w / 2, sy);
        ctx.lineTo(w / 2, sy);
        ctx.stroke();
      }
    } else if (f.kind === 'toilet') {
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(0, d * 0.12, w * 0.4, d * 0.32, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillRect(-w * 0.44, -d * 0.48, w * 0.88, d * 0.28);
      ctx.strokeRect(-w * 0.44, -d * 0.48, w * 0.88, d * 0.28);
    } else if (f.kind === 'shower_box' || f.kind === 'gazebo') {
      ctx.strokeStyle = 'rgba(30,37,48,0.45)';
      ctx.beginPath();
      ctx.moveTo(-w / 2, -d / 2);
      ctx.lineTo(w / 2, d / 2);
      ctx.moveTo(w / 2, -d / 2);
      ctx.lineTo(-w / 2, d / 2);
      ctx.stroke();
    } else if (f.kind === 'solar_panel' || f.kind === 'solar_heater') {
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(-w / 6, -d / 2);
      ctx.lineTo(-w / 6, d / 2);
      ctx.moveTo(w / 6, -d / 2);
      ctx.lineTo(w / 6, d / 2);
      ctx.moveTo(-w / 2, 0);
      ctx.lineTo(w / 2, 0);
      ctx.stroke();
    } else if (f.kind === 'tv_console') {
      ctx.fillStyle = '#1E2530';
      ctx.fillRect(-w * 0.38, -3, w * 0.76, 6);
    }
  }

  // Front direction indicator notch when selected
  if (isSelected) {
    ctx.strokeStyle = '#1E5EFF';
    ctx.lineWidth = 2;
    ctx.strokeRect(-w / 2 - 2, -d / 2 - 2, w + 4, d + 4);

    // Rotation stem & knob
    ctx.beginPath();
    ctx.moveTo(0, -d / 2 - 2);
    ctx.lineTo(0, -d / 2 - 26);
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(0, -d / 2 - 26, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 4 Corner resize handles
    ctx.fillStyle = '#FFFFFF';
    [
      [-w / 2 - 2, -d / 2 - 2],
      [w / 2 + 2, -d / 2 - 2],
      [w / 2 + 2, d / 2 + 2],
      [-w / 2 - 2, d / 2 + 2],
    ].forEach(([cx, cy]) => {
      ctx.fillRect(cx - 4, cy - 4, 8, 8);
      ctx.strokeRect(cx - 4, cy - 4, 8, 8);
    });

    // Live dimension badge
    ctx.rotate((-f.rotation * Math.PI) / 180);
    const dimLabel = `${formatLength(f.width, unit)} × ${formatLength(f.depth, unit)}`;
    ctx.font = '600 10px "JetBrains Mono", monospace';
    const tw = ctx.measureText(dimLabel).width;
    ctx.fillStyle = '#171E29';
    ctx.fillRect(-tw / 2 - 5, d / 2 + 12, tw + 10, 16);
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(dimLabel, 0, d / 2 + 20);
  }

  ctx.restore();
}

function drawDimensionLine2D(
  ctx: CanvasRenderingContext2D,
  d: DimensionLine,
  plan: FloorPlan,
  w2s: (x: number, y: number) => Vec2,
  unit: 'm' | 'cm',
  isSelected: boolean
) {
  const geom = computeDimensionGeometry(d, plan);
  if (geom.length < 0.05) return;
  const ang = Math.atan2(geom.y2 - geom.y1, geom.x2 - geom.x1);
  const nx = -Math.sin(ang);
  const ny = Math.cos(ang);

  const p1 = w2s(geom.x1, geom.y1);
  const p2 = w2s(geom.x2, geom.y2);
  const q1 = w2s(geom.x1 + nx * d.offset, geom.y1 + ny * d.offset);
  const q2 = w2s(geom.x2 + nx * d.offset, geom.y2 + ny * d.offset);

  const defaultColor = geom.mode === 'clear' ? '#0D9488' : geom.mode === 'outer' ? '#1D4ED8' : '#0F766E';
  const color = isSelected ? '#1E5EFF' : d.color || defaultColor;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = isSelected ? 1.8 : 1.2;

  // Extension lines
  ctx.globalAlpha = 0.55;
  ctx.beginPath();
  ctx.moveTo(p1.x, p1.y);
  ctx.lineTo(q1.x, q1.y);
  ctx.moveTo(p2.x, p2.y);
  ctx.lineTo(q2.x, q2.y);
  ctx.stroke();

  // Main dimension line
  ctx.globalAlpha = 1;
  ctx.beginPath();
  ctx.moveTo(q1.x, q1.y);
  ctx.lineTo(q2.x, q2.y);
  ctx.stroke();

  // Architectural 45° tick marks
  const tick = 5;
  [q1, q2].forEach((q) => {
    ctx.beginPath();
    ctx.moveTo(q.x - tick, q.y + tick);
    ctx.lineTo(q.x + tick, q.y - tick);
    ctx.stroke();
  });

  // Value pill centered (shows LL = lọt lòng, PB = phủ bì, ⚡ = driving dim)
  const suffix = geom.tag ? ` ${geom.tag}` : '';
  const drivePrefix = d.isDriving ? '◆ ' : '';
  const text = d.label || `${drivePrefix}${formatLength(geom.length, unit)}${suffix}`;
  const mx = (q1.x + q2.x) / 2;
  const my = (q1.y + q2.y) / 2;
  ctx.translate(mx, my);
  let rot = ang;
  if (rot > Math.PI / 2 || rot < -Math.PI / 2) rot += Math.PI;
  ctx.rotate(rot);
  ctx.font = '600 10.5px "JetBrains Mono", monospace';
  const tw = ctx.measureText(text).width;
  ctx.fillStyle = d.isDriving ? '#ECFDF5' : '#FFFFFF';
  ctx.strokeStyle = d.isDriving ? '#059669' : color;
  ctx.lineWidth = d.isDriving || isSelected ? 1.5 : 1;
  ctx.fillRect(-tw / 2 - 4, -8, tw + 8, 16);
  ctx.strokeRect(-tw / 2 - 4, -8, tw + 8, 16);
  ctx.fillStyle = d.isDriving ? '#065F46' : color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 0.5);
  ctx.restore();
}
