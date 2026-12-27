export type ViewMode = '2d' | '3d' | 'walk' | 'svg';

export type WalkMode = 'realistic' | 'noclip';

export type DimMode = 'center' | 'clear' | 'outer';

export type ToolMode =
  | 'select'
  | 'wall'
  | 'partition'
  | 'fence'
  | 'column'
  | 'beam'
  | 'room'
  | 'merge_rooms'
  | 'split_room'
  | 'void'
  | 'door'
  | 'window'
  | 'dimension'
  | 'mep_run'
  | 'drain_stream'
  | 'roof'
  | 'foundation'
  | 'paint'
  | 'delete';

export type DrawContinuity = 'single' | 'continuous';

export type GizmoMode = 'translate' | 'rotate' | 'scale';

export type RenderStyle = 'realistic' | 'hidden_line' | 'clay';

export type SnapKind =
  | 'none'
  | 'endpoint'
  | 'midpoint'
  | 'corner'
  | 'intersection'
  | 'perpendicular'
  | 'face'
  | 'edge'
  | 'grid'
  | 'ortho';

/** Anchor policy for driving dimensions & parametric wall edits */
export type DimAnchorMode = 'keepA' | 'keepB' | 'center';

/** Constraint lock mode for walls and wall-hosted items */
export type ConstraintLockMode = 'locked' | 'relative' | 'free';

export type LengthUnit = 'm' | 'cm';

export type LightingPreset = 'day' | 'sunset' | 'night';

export type WallCutMode = 'full' | 'cutaway' | 'low' | 'roof';

/** Construction workflow phase filter */
export type ConstructionPhase =
  | 'all'
  | 'foundation'
  | 'structure'
  | 'finishing'
  | 'roof'
  | 'mep'
  | 'furnishing';

export type RoofKind =
  | 'flat_concrete'
  | 'tile_gable'
  | 'tile_hip'
  | 'metal_shed'
  | 'metal_gable';

export interface RoofItem {
  id: string;
  name: string;
  kind: RoofKind;
  x: number; // center X (m)
  y: number; // center Y (world Z, m)
  width: number;
  depth: number;
  rotation: number; // deg
  elevation: number; // base Y (top of walls)
  slopeDeg: number; // pitch angle in degrees
  overhang: number; // eaves overhang in meters
  parapetHeight: number; // for flat_concrete
  autoGableInfill?: boolean; // auto close gaps between wall tops and sloped roof (default true)
  ridgeAxis?: 'x' | 'z'; // ridge direction
  primaryColor: string;
  secondaryColor: string;
  level?: number;
}

export type FoundationKind =
  | 'isolated_pad'
  | 'strip_footing'
  | 'raft_slab'
  | 'pile_cap'
  | 'grade_beam';

export interface FoundationItem {
  id: string;
  name: string;
  kind: FoundationKind;
  x: number;
  y: number;
  x2?: number; // used for strip_footing & grade_beam
  y2?: number;
  width: number; // pad width or strip/beam width
  depth: number; // pad depth or slab depth
  height: number; // footing thickness or beam depth
  excavationDepth: number; // depth below y=0 (positive meters)
  hasTieBeam?: boolean; // auto tie beam linking pads/pile caps
  raftOverhang?: number; // raft slab perimeter overhang beyond walls
  pileLength?: number; // driven pile length for pile_cap
  rotation: number;
  concreteColor: string;
}

export type MepHostSurface = 'underground' | 'floor' | 'wall' | 'ceiling' | 'roof';

export type MepSystem =
  | 'elec_power'
  | 'elec_light'
  | 'elec_ac'
  | 'water_cold'
  | 'water_hot'
  | 'drain_waste'
  | 'drain_rain';

export interface MepPoint {
  x: number;
  y: number;
  elevation: number; // meters relative to level elevation
}

export interface MepRun {
  id: string;
  name: string;
  system: MepSystem;
  hostSurface?: MepHostSurface;
  slopePct?: number; // gravity slope % for drainage runs (e.g. 1.8)
  points: MepPoint[];
  diameterMm: number;
  level?: number;
  hostWallId?: string;
  hostOffset?: number;
  lockMode?: ConstraintLockMode;
}

export type DrainageStreamKind = 'stream' | 'trench' | 'culvert';

export interface DrainageStream {
  id: string;
  name: string;
  kind: DrainageStreamKind;
  points: Vec2[];
  width: number; // channel width (m)
  depth: number; // channel depth (m)
  flowDir?: 'forward' | 'reverse';
  level?: number;
}

export type CinematicPreset =
  | 'none'
  | 'orbit360'
  | 'drone'
  | 'facade'
  | 'sunset_pan';

export interface EnvironmentOptions {
  showSurroundings: boolean;
  showHouses: boolean;
  showRiverAndMountains: boolean;
  showTraffic: boolean;
}

export interface FloorLevel {
  index: number; // -1 = hầm, 0 = tầng 1 (trệt), 1 = tầng 2, ...
  name: string;
  elevation: number; // meters from ground 0
  height: number; // floor-to-floor height in meters
}

export type WallMaterialId =
  | 'plaster_white'
  | 'plaster_cream'
  | 'plaster_sage'
  | 'plaster_slate'
  | 'concrete'
  | 'brick_red'
  | 'brick_tile'
  | 'wood_panel'
  | 'wood_teak'
  | 'marble_light'
  | 'granite_dark'
  | 'stone_split'
  | 'laterite_gray'
  | 'breeze_block'
  | 'glass_wall'
  | 'corrugated';

export type FloorMaterialId =
  | 'oak_wood'
  | 'walnut_wood'
  | 'tile_cream'
  | 'tile_gray'
  | 'marble_white'
  | 'concrete_polish'
  | 'terrazzo'
  | 'carpet_beige'
  | 'balcony_deck'
  | 'cobble_stone'
  | 'garden_gravel'
  | 'garden_turf'
  | 'paver_brick'
  | 'pool_tile';

export interface Vec2 {
  x: number;
  y: number; // world Z in 3D, meters
}

export interface Wall {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  thickness: number; // meters (0.10 partition, 0.15/0.20 masonry)
  height: number; // meters (default 3.0)
  material: WallMaterialId;
  color: string;
  exteriorColor?: string;
  isPartition?: boolean;
  isFence?: boolean; // outdoor boundary wall / fence
  level?: number; // default 0
  lockMode?: ConstraintLockMode;
}

export type OpeningKind =
  | 'door_single'
  | 'door_double'
  | 'door_steel_single'
  | 'door_steel_double'
  | 'door_alu_glass'
  | 'door_sliding'
  | 'door_sliding_4'
  | 'door_glass_pivot'
  | 'door_wc_alu'
  | 'archway'
  | 'window_std'
  | 'window_wide'
  | 'window_fixed'
  | 'window_louver'
  | 'window_floor';

export type OpeningGroup = 'Cửa gỗ' | 'Cửa thép' | 'Nhôm kính' | 'Vách kính' | 'Cửa sổ' | 'Thông phòng';

export interface Opening {
  id: string;
  wallId: string;
  kind: OpeningKind;
  t: number; // 0..1 along wall
  width: number;
  height: number;
  sillHeight: number;
  flipSwing: boolean;
  flipHinge: boolean;
  openRatio: number; // 0 = closed, 1 = open
  frameColor: string;
  leafColor: string;
  hostWallId?: string; // optional explicit alias of wallId for associative BIM engine
  hostOffset?: number; // longitudinal distance (m) from wall start (x1, y1)
  lockMode?: ConstraintLockMode;
}

export type FurnitureCategory =
  | 'structure'
  | 'stairs'
  | 'finishing'
  | 'mep'
  | 'living'
  | 'bedroom'
  | 'kitchen'
  | 'bathroom'
  | 'office'
  | 'landscape';

export type FurnitureKind =
  // Living & Daily
  | 'sofa_l'
  | 'sofa_3'
  | 'armchair'
  | 'coffee_table'
  | 'tv_console'
  | 'rug'
  | 'floor_lamp'
  | 'bookshelf'
  | 'shoe_cabinet'
  | 'vase_decor'
  | 'tea_set'
  | 'stand_fan'
  // Bedroom
  | 'bed_double'
  | 'bed_single'
  | 'wardrobe'
  | 'wardrobe_glass'
  | 'nightstand'
  | 'vanity'
  // Kitchen & Dining
  | 'kitchen_counter'
  | 'kitchen_stove'
  | 'kitchen_island'
  | 'kitchen_upper'
  | 'fridge'
  | 'microwave'
  | 'washing_machine'
  | 'dining_table'
  | 'dining_chair'
  // Bathroom
  | 'toilet'
  | 'sink_vanity'
  | 'bathtub'
  | 'shower_box'
  // Office
  | 'desk'
  | 'office_chair'
  // Structure & Floor Void
  | 'column'
  | 'column_round'
  | 'beam'
  | 'floor_void'
  | 'roof_slab'
  | 'fence_concrete'
  | 'fence_iron'
  | 'gate_double'
  | 'water_tank'
  | 'entry_steps'
  // Stairs (multiple styles!)
  | 'stairs'
  | 'stairs_l'
  | 'stairs_u'
  | 'stairs_spiral'
  | 'stairs_concrete'
  | 'stairs_cantilever'
  // Finishing
  | 'slat_panel'
  | 'glass_partition'
  | 'breeze_screen'
  | 'wall_mirror'
  | 'wall_art'
  | 'curtain'
  | 'pergola'
  // MEP Equipment & Terminals
  | 'air_conditioner'
  | 'ceiling_fan'
  | 'pendant_light'
  | 'track_light'
  | 'electrical_panel'
  | 'mep_outlet'
  | 'mep_switch'
  | 'mep_water_pump'
  | 'mep_drain_pit'
  | 'septic_tank'
  | 'mep_faucet'
  | 'mep_floor_drain'
  | 'solar_heater'
  | 'solar_panel'
  | 'cctv_cam'
  // Landscape & Vehicles
  | 'plant_monstera'
  | 'plant_tree'
  | 'outdoor_tree'
  | 'hedge_bush'
  | 'garden_rock'
  | 'garden_lamp'
  | 'patio_set'
  | 'swing_bench'
  | 'bbq_grill'
  | 'gazebo'
  | 'pool_rect'
  | 'koi_pond'
  | 'car_sedan'
  | 'car_suv'
  | 'motorbike'
  | 'bicycle'
  // Imported GLB / GLTF 3D model
  | 'custom_glb';

export interface CustomModelAsset {
  id: string;
  name: string;
  source: string; // filename or GitHub URL
  sizeBytes: number;
  addedAt: number;
  defaultScale?: number;
}

export type WallAlignMode = 'center' | 'flush_inner' | 'flush_outer' | 'auto_corner';

export interface FurnitureItem {
  id: string;
  kind: FurnitureKind;
  name: string;
  x: number;
  y: number;
  elevation: number;
  width: number;
  depth: number;
  height: number;
  rotation: number; // degrees clockwise in 2D
  primaryColor: string;
  secondaryColor: string;
  locked?: boolean;
  phase?: ConstructionPhase;
  level?: number; // default 0
  wallAlign?: WallAlignMode; // flush alignment for auto/manual structural columns
  linkedWallIds?: string[]; // linked walls for structural columns
  modelAssetId?: string; // links to IndexedDB GLB/GLTF asset when kind === 'custom_glb'
  modelUrl?: string; // links to built-in /models/*.glb asset when kind === 'custom_glb'
  hostWallId?: string; // parent wall ID for auto-binding wall-mounted equipment
  hostOffset?: number; // longitudinal distance (m) from parent wall start (x1, y1)
  lockMode?: ConstraintLockMode;
}

export interface RoomZone {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  depth: number;
  polygon?: Vec2[]; // optional unified polygon vertices for L/U/merged rooms
  groupId?: string;
  floorThickness?: number; // slab thickness in meters (e.g. 0.12)
  floorMaterial: FloorMaterialId;
  floorColor: string;
  showCeiling: boolean;
  level?: number; // default 0
}

export interface DimensionLine {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  offset: number;
  label?: string;
  color?: string;
  dimMode?: DimMode; // center (tim), clear (lọt lòng), outer (phủ bì)
  level?: number; // default 0
  isDriving?: boolean; // true = driving dimension (editable constraint), false/undefined = read-only measuring dim
  anchorMode?: DimAnchorMode; // which end stays fixed when editing driving dimension
}

export interface ClashIssue {
  id: string;
  severity: 'error' | 'warning';
  kind: 'wall_overlap' | 'opening_overlap' | 'furniture_overlap' | 'room_overlap';
  title: string;
  description: string;
  level: number;
  target: SelectionTarget;
  relatedIds: string[];
}

export interface ProjectSettings {
  unit: LengthUnit;
  gridSize: number;
  snapToGrid: boolean;
  snapToWalls: boolean;
  showGrid: boolean;
  showAutoDims: boolean;
  showRoomLabels: boolean;
  showHiddenLines: boolean;
  autoDimMode?: DimMode;
  showRoofs?: boolean;
  showExcavation?: boolean;
  showMep?: boolean;
  showLandBoundary?: boolean;
  showSnapGuides?: boolean;
  hiddenWallIds?: string[];
  defaultWallHeight: number;
  defaultWallThickness: number;
  defaultPartitionThickness: number;
}

export interface FloorPlan {
  id: string;
  name: string;
  description: string;
  updatedAt: number;
  levels?: FloorLevel[];
  walls: Wall[];
  openings: Opening[];
  furniture: FurnitureItem[];
  rooms: RoomZone[];
  dimensions: DimensionLine[];
  roofs?: RoofItem[];
  foundations?: FoundationItem[];
  mepRuns?: MepRun[];
  drainageStreams?: DrainageStream[];
  settings: ProjectSettings;
}

export type SelectionTarget =
  | { type: 'wall'; id: string }
  | { type: 'opening'; id: string }
  | { type: 'furniture'; id: string }
  | { type: 'room'; id: string }
  | { type: 'dimension'; id: string }
  | { type: 'roof'; id: string }
  | { type: 'foundation'; id: string }
  | { type: 'mep'; id: string }
  | { type: 'stream'; id: string }
  | null;

export interface CatalogItemDef {
  kind: FurnitureKind;
  name: string;
  category: FurnitureCategory;
  layerGroup: 'Kết cấu & Thang' | 'Hoàn thiện' | 'Thiết bị MEP' | 'Nội thất' | 'Cảnh quan & Xe';
  phase: ConstructionPhase;
  width: number;
  depth: number;
  height: number;
  elevation: number;
  primaryColor: string;
  secondaryColor: string;
  summary: string;
  description: string;
  colorPresets?: Array<{ label: string; primary: string; secondary: string }>;
}

export interface MaterialDef<T extends string> {
  id: T;
  name: string;
  group: string;
  description: string;
  color: string;
  accent: string;
  roughness: number;
  metalness: number;
}

export const FOUNDATION_LEVEL_INDEX = -1;

export function getPlanLevels(plan: FloorPlan): FloorLevel[] {
  const base: FloorLevel[] =
    plan.levels && plan.levels.length > 0
      ? [...plan.levels]
      : [{ index: 0, name: 'Tầng 1 (Trệt)', elevation: 0, height: plan.settings.defaultWallHeight || 3.2 }];
  if (!base.some((l) => l.index === FOUNDATION_LEVEL_INDEX)) {
    base.unshift({ index: FOUNDATION_LEVEL_INDEX, name: 'Móng', elevation: -1.5, height: 1.5 });
  }
  return base.sort((a, b) => a.index - b.index);
}

export function getLevelElevation(plan: FloorPlan, levelIndex: number): number {
  if (levelIndex === FOUNDATION_LEVEL_INDEX) return -1.5;
  const lv = getPlanLevels(plan).find((l) => l.index === levelIndex);
  return lv ? lv.elevation : levelIndex * (plan.settings.defaultWallHeight || 3.2);
}
