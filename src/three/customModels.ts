import type * as THREE from 'three';
import {
  ASSET_SIZE_WARN_MB,
  createPlaceholderBox,
  disposeObject3D,
  sharedAssetLoader,
} from '../engine/assetLoader';
import { CustomModelAsset, FurnitureItem } from '../types/plan';

export { ASSET_SIZE_WARN_MB, createPlaceholderBox, disposeObject3D, sharedAssetLoader };

const DB_NAME = 'homeplan3d_glb_store_v1';
const STORE_META = 'meta';
const STORE_BLOBS = 'blobs';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_META)) db.createObjectStore(STORE_META, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(STORE_BLOBS)) db.createObjectStore(STORE_BLOBS);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// In-memory Blob URL cache so Three.js loads models instantly without re-reading IndexedDB
const urlCache = new Map<string, string>();

export async function listCustomModels(): Promise<CustomModelAsset[]> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).getAll();
      req.onsuccess = () => resolve((req.result as CustomModelAsset[]).sort((a, b) => b.addedAt - a.addedAt));
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveCustomModel(name: string, blob: Blob, source: string): Promise<CustomModelAsset> {
  const id = `glb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const asset: CustomModelAsset = {
    id,
    name: name.replace(/\.(glb|gltf)$/i, '').slice(0, 48) || 'Mô hình 3D',
    source,
    sizeBytes: blob.size,
    addedAt: Date.now(),
  };
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_META, STORE_BLOBS], 'readwrite');
    tx.objectStore(STORE_META).put(asset);
    tx.objectStore(STORE_BLOBS).put(blob, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  urlCache.set(id, URL.createObjectURL(blob));
  return asset;
}

export async function deleteCustomModel(id: string): Promise<void> {
  const cached = urlCache.get(id);
  if (cached) {
    URL.revokeObjectURL(cached);
    urlCache.delete(id);
  }
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_META, STORE_BLOBS], 'readwrite');
    tx.objectStore(STORE_META).delete(id);
    tx.objectStore(STORE_BLOBS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getCustomModelUrl(id: string): Promise<string | null> {
  if (urlCache.has(id)) return urlCache.get(id)!;
  try {
    const db = await openDb();
    const blob = await new Promise<Blob | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_BLOBS, 'readonly');
      const req = tx.objectStore(STORE_BLOBS).get(id);
      req.onsuccess = () => resolve(req.result as Blob | undefined);
      req.onerror = () => reject(req.error);
    });
    if (!blob) return null;
    const url = URL.createObjectURL(blob);
    urlCache.set(id, url);
    return url;
  } catch {
    return null;
  }
}

export interface BuiltinGlbDef {
  id: string;
  name: string;
  url: string;
  sizeMb: string;
  width: number;
  depth: number;
  height: number;
  elevation: number;
  phase: 'furnishing' | 'mep' | 'finishing';
  group: string;
  desc: string;
}

export const BUILTIN_GLB_MODELS: BuiltinGlbDef[] = [
  { id: 'glb_glass_vase_flowers', name: 'Bình hoa thủy tinh PBR', url: '/models/glass_vase_flowers.glb', sizeMb: '1.8 MB', width: 0.36, depth: 0.36, height: 0.52, elevation: 0.42, phase: 'furnishing', group: 'Decor', desc: 'Bình hoa thủy tinh tán xạ ánh sáng thật đặt bàn trà.' },
  { id: 'glb_glam_velvet_sofa', name: 'Sofa nhung xanh cổ điển', url: '/models/glam_velvet_sofa.glb', sizeMb: '3.1 MB', width: 2.15, depth: 0.92, height: 0.84, elevation: 0, phase: 'furnishing', group: 'Phòng khách', desc: 'Sofa vải nhung có hiệu ứng ánh vải PBR chuẩn Khronos.' },
  { id: 'glb_iridescence_lamp', name: 'Đèn bàn pha lê ánh sắc', url: '/models/iridescence_lamp.glb', sizeMb: '3.9 MB', width: 0.36, depth: 0.36, height: 0.58, elevation: 0.55, phase: 'mep', group: 'Đèn', desc: 'Đèn ngủ / đèn trang trí thủy tinh ánh cầu vồng thật.' },
  { id: 'glb_sheen_chair', name: 'Ghế bành vải nỉ Sheen', url: '/models/sheen_chair.glb', sizeMb: '4.0 MB', width: 0.72, depth: 0.72, height: 0.82, elevation: 0, phase: 'furnishing', group: 'Phòng khách', desc: 'Ghế đơn bọc vải nỉ mịn chi tiết cao kèm chân gỗ thật.' },
  { id: 'glb_toy_car', name: 'Mô hình xe cổ trưng bày', url: '/models/toy_car.glb', sizeMb: '5.2 MB', width: 0.32, depth: 0.65, height: 0.24, elevation: 0.75, phase: 'furnishing', group: 'Decor', desc: 'Xe mô hình sơn bóng đặt kệ TV hoặc bàn làm việc.' },
  { id: 'glb_monstera_plant', name: 'Chậu cây lá nhiệt đới PBR', url: '/models/monstera_plant.glb', sizeMb: '5.5 MB', width: 0.65, depth: 0.65, height: 1.05, elevation: 0, phase: 'furnishing', group: 'Cây xanh', desc: 'Lá cây xuyên sáng tự nhiên tả thực cho phòng khách/hiên.' },
  { id: 'glb_barn_lamp', name: 'Đèn treo công nghiệp kim loại', url: '/models/barn_lamp.glb', sizeMb: '7.5 MB', width: 0.42, depth: 0.42, height: 0.52, elevation: 2.2, phase: 'mep', group: 'Đèn', desc: 'Chao đèn kim loại xước anisotropy chuẩn xưởng/bếp.' },
  { id: 'glb_scatter_plant', name: 'Chậu cây bụi tả thực', url: '/models/scatter_plant.glb', sizeMb: '9.0 MB', width: 0.78, depth: 0.78, height: 1.25, elevation: 0, phase: 'furnishing', group: 'Cây xanh', desc: 'Cây cảnh chậu đất nung mật độ lá cao (khá nặng).' },
  { id: 'glb_lantern', name: 'Đèn trụ lồng kính sân vườn', url: '/models/lantern.glb', sizeMb: '9.2 MB', width: 0.34, depth: 0.34, height: 1.55, elevation: 0, phase: 'mep', group: 'Cảnh quan', desc: 'Đèn đường cổ điển bằng đồng/kính đặt lối đi sân vườn.' },
  { id: 'glb_leather_sofa', name: 'Sofa gỗ da thật PBR', url: '/models/leather_sofa.glb', sizeMb: '9.7 MB', width: 2.1, depth: 0.94, height: 0.85, elevation: 0, phase: 'furnishing', group: 'Phòng khách', desc: 'Sofa khung gỗ tự nhiên đệm da bóng mượt (mẫu chi tiết cao).' },
  { id: 'glb_commercial_fridge', name: 'Tủ mát 2 cánh kính', url: '/models/commercial_fridge.glb', sizeMb: '9.7 MB', width: 1.35, depth: 0.82, height: 2.05, elevation: 0, phase: 'mep', group: 'Bếp', desc: 'Tủ lạnh/tủ trưng bày kính inox chuyên nghiệp.' },
  { id: 'glb_car_concept', name: 'Ô tô Concept hiện đại', url: '/models/car_concept.glb', sizeMb: '12.0 MB', width: 1.95, depth: 4.55, height: 1.38, elevation: 0, phase: 'furnishing', group: 'Xe', desc: 'Siêu xe 3D độ nét cực cao đỗ sân trước / gara.' },
];

export const VERIFIED_GITHUB_GLB_SOURCES = [
  {
    name: 'Khronos glTF Sample Assets',
    desc: 'Bộ mẫu 3D PBR chuẩn CC0/CC-BY chính thức: Sheen Chair, Wood Leather Sofa, Potted Plant...',
    url: 'https://github.com/KhronosGroup/glTF-Sample-Assets',
  },
  {
    name: 'Khronos Asset Gallery (Xem trước & Tải)',
    desc: 'Xem trước từng mẫu ghế, sofa, cây xanh, đèn, xe và tải file .glb dùng ngay.',
    url: 'https://github.khronos.org/glTF-Assets/',
  },
];

/** Parses strings like "9.7 MB" into a numeric MB value. */
export function parseGlbSizeMb(sizeMb: string): number {
  const num = parseFloat(sizeMb.replace(',', '.'));
  return Number.isFinite(num) ? num : 0;
}

/** True when a built-in GLB exceeds the mobile warning threshold (5 MB). */
export function isHeavyGlbSize(sizeMb: string): boolean {
  return parseGlbSizeMb(sizeMb) > ASSET_SIZE_WARN_MB;
}

/** True for the heaviest tier of GLB models (>= 9 MB). */
export function isVeryHeavyGlbSize(sizeMb: string): boolean {
  return parseGlbSizeMb(sizeMb) >= 9;
}

/** Attaches the active WebGLRenderer so KTX2 GPU-compressed textures can initialize lazily. */
export function attachAssetLoaderRenderer(renderer: THREE.WebGLRenderer): void {
  sharedAssetLoader.attachRenderer(renderer);
}

/**
 * Lazily loads a built-in `/models/*.glb` or IndexedDB custom model into `targetGroup`.
 * Immediately displays a translucent bounding-box placeholder matching `item` dimensions
 * and swaps in the fitted GLB without moving the object pivot or gizmo.
 */
export function loadCustomModelIntoGroup(
  item: FurnitureItem,
  targetGroup: THREE.Group,
  options?: {
    onLoaded?: () => void;
    isDisposed?: () => boolean;
  }
): void {
  const cacheKey = item.modelUrl || item.modelAssetId;
  if (!cacheKey) return;

  const dims = { width: item.width, depth: item.depth, height: item.height };
  const tagMeshes = (cloned: THREE.Group) => {
    cloned.traverse((ch) => {
      ch.userData = { targetType: 'furniture', id: item.id };
    });
  };

  if (item.modelUrl) {
    void sharedAssetLoader
      .loadIntoGroup(item.modelUrl, dims, targetGroup, {
        cacheKey,
        onReady: (cloned) => {
          if (options?.isDisposed?.()) return;
          tagMeshes(cloned);
          options?.onLoaded?.();
        },
      });
    return;
  }

  if (item.modelAssetId) {
    const placeholder = createPlaceholderBox(dims);
    targetGroup.add(placeholder);
    void getCustomModelUrl(item.modelAssetId).then((blobUrl) => {
      if (!blobUrl || options?.isDisposed?.()) return;
      void sharedAssetLoader
        .loadIntoGroup(blobUrl, dims, targetGroup, {
          cacheKey,
          onReady: (cloned) => {
            if (options?.isDisposed?.()) return;
            tagMeshes(cloned);
            options?.onLoaded?.();
          },
        });
    });
  }
}
