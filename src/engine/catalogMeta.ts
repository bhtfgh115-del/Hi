import type { FurnitureKind } from '../types/plan';

export type CatalogHostType = 'floor' | 'wall' | 'ceiling' | 'ground' | 'opening' | 'free';

const CEILING_KINDS = new Set<FurnitureKind>([
  'pendant_light',
  'track_light',
  'ceiling_fan',
]);

const WALL_KINDS = new Set<FurnitureKind>([
  'wall_art',
  'wall_mirror',
  'curtain',
  'air_conditioner',
  'electrical_panel',
  'cctv_cam',
  'kitchen_upper',
  'mep_switch',
  'mep_outlet',
  'mep_faucet',
]);

const GROUND_KINDS = new Set<FurnitureKind>([
  'septic_tank',
  'mep_drain_pit',
  'mep_floor_drain',
  'plant_tree',
  'car_sedan',
  'car_suv',
  'motorbike',
  'bicycle',
]);

const FREE_KINDS = new Set<FurnitureKind>([
  'vase_decor',
  'tea_set',
  'microwave',
  'beam',
  'roof_slab',
  'floor_void',
  'custom_glb',
]);

export const HOST_TYPE_LABELS: Record<CatalogHostType, string> = {
  floor: 'Đặt sàn',
  wall: 'Gắn tường',
  ceiling: 'Treo trần',
  ground: 'Nền / Âm đất',
  opening: 'Ô cửa',
  free: 'Tự do',
};

/** Returns the logical BIM host surface type for any catalog furniture kind. */
export function getCatalogHostType(kind: FurnitureKind): CatalogHostType {
  if (CEILING_KINDS.has(kind)) return 'ceiling';
  if (WALL_KINDS.has(kind)) return 'wall';
  if (GROUND_KINDS.has(kind)) return 'ground';
  if (FREE_KINDS.has(kind)) return 'free';
  return 'floor';
}

export function getHostTypeLabel(host: CatalogHostType): string {
  return HOST_TYPE_LABELS[host];
}
