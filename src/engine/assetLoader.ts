import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';

export const ASSET_SIZE_WARN_MB = 5;

export interface ModelDimensions {
  width: number;
  depth: number;
  height: number;
}

export interface LoadAssetOptions {
  /** Override cache key (useful when passing Blob URLs for IndexedDB models) */
  cacheKey?: string;
  /** Progress callback (0..100 when content-length is known) */
  onProgress?: (percent: number) => void;
  /** AbortSignal to cancel waiting callers */
  signal?: AbortSignal;
}

export interface PlaceholderOptions {
  color?: number;
  edgeColor?: number;
  opacity?: number;
  label?: string;
}

export interface AssetCacheStats {
  cachedModels: number;
  inFlightRequests: number;
  totalRefs: number;
  dracoEnabled: boolean;
  ktx2Enabled: boolean;
}

interface CachedAsset {
  key: string;
  url: string;
  scene: THREE.Group;
  sizeBytes?: number;
  refCount: number;
  lastUsedAt: number;
}

const DEFAULT_DRACO_PATH = 'https://www.gstatic.com/draco/versioned/decoders/1.5.7/';
const DEFAULT_KTX2_TRANSCODER_PATH = 'https://cdn.jsdelivr.net/npm/three@0.188.0/examples/jsm/libs/basis/';

const PLACEHOLDER_TAG = '__homeplan_asset_placeholder__';

function disposeMaterial(mat: THREE.Material): void {
  const rec = mat as unknown as Record<string, unknown>;
  const textureKeys = [
    'map',
    'normalMap',
    'roughnessMap',
    'metalnessMap',
    'emissiveMap',
    'aoMap',
    'bumpMap',
    'alphaMap',
    'envMap',
    'lightMap',
    'displacementMap',
  ];
  for (const key of textureKeys) {
    const val = rec[key];
    if (val instanceof THREE.Texture) {
      val.dispose();
    }
  }
  mat.dispose();
}

/** Recursively disposes geometries, materials, and textures in a Three.js subtree. */
export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach(disposeMaterial);
      } else {
        disposeMaterial(mesh.material);
      }
    }
  });
}

/**
 * Creates a translucent bounding-box placeholder with crisp wireframe edges,
 * pivoted at bottom-center (`y = 0`) so swapping in the real GLB never jumps.
 */
export function createPlaceholderBox(
  dims: ModelDimensions,
  options: PlaceholderOptions = {}
): THREE.Group {
  const w = Math.max(0.08, dims.width);
  const d = Math.max(0.08, dims.depth);
  const h = Math.max(0.08, dims.height);

  const group = new THREE.Group();
  group.name = PLACEHOLDER_TAG;
  group.userData[PLACEHOLDER_TAG] = true;

  const geo = new THREE.BoxGeometry(w, h, d);
  const fillMat = new THREE.MeshBasicMaterial({
    color: options.color ?? 0x3b82f6,
    transparent: true,
    opacity: options.opacity ?? 0.18,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, fillMat);
  mesh.position.y = h / 2;
  group.add(mesh);

  const edges = new THREE.EdgesGeometry(geo);
  const lineMat = new THREE.LineBasicMaterial({
    color: options.edgeColor ?? 0x2563eb,
    transparent: true,
    opacity: 0.72,
  });
  const wire = new THREE.LineSegments(edges, lineMat);
  wire.position.y = h / 2;
  group.add(wire);

  return group;
}

/** Fits and grounds a cloned GLB scene inside target dimensions at bottom-center pivot (0, 0, 0). */
export function fitModelToDimensions(model: THREE.Object3D, dims: ModelDimensions): void {
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  if (box.isEmpty()) return;

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const sx = size.x > 1e-4 ? dims.width / size.x : 1;
  const sy = size.y > 1e-4 ? dims.height / size.y : 1;
  const sz = size.z > 1e-4 ? dims.depth / size.z : 1;
  const uniform = Math.min(sx, sy, sz);

  model.scale.multiplyScalar(uniform);
  model.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(model);
  const scaledCenter = new THREE.Vector3();
  scaledBox.getCenter(scaledCenter);

  model.position.x -= scaledCenter.x;
  model.position.z -= scaledCenter.z;
  model.position.y -= scaledBox.min.y;
}

export interface LazyAssetLoaderConfig {
  dracoDecoderPath?: string;
  ktx2TranscoderPath?: string;
  enableDraco?: boolean;
  enableKtx2?: boolean;
  /** Timeout (ms) before falling back from Draco/KTX2 loader to plain GLTFLoader */
  decoderTimeoutMs?: number;
}

/**
 * On-demand GLB/GLTF asset loader with:
 *  - ZERO startup preloading (loads only when requested)
 *  - Session cache & in-flight deduplication
 *  - Optional DRACOLoader & KTX2Loader with graceful fallback
 *  - Explicit ref-counting & `dispose()` RAM/VRAM cleanup
 */
export class LazyAssetLoader {
  private readonly gltfLoader: GLTFLoader;
  private readonly plainGltfLoader: GLTFLoader;
  private dracoLoader: DRACOLoader | null = null;
  private ktx2Loader: KTX2Loader | null = null;
  private readonly cache = new Map<string, CachedAsset>();
  private readonly inFlight = new Map<string, Promise<THREE.Group>>();
  private readonly config: Required<LazyAssetLoaderConfig>;
  private dracoReady = false;
  private ktx2Ready = false;

  constructor(config: LazyAssetLoaderConfig = {}) {
    this.config = {
      dracoDecoderPath: config.dracoDecoderPath ?? DEFAULT_DRACO_PATH,
      ktx2TranscoderPath: config.ktx2TranscoderPath ?? DEFAULT_KTX2_TRANSCODER_PATH,
      enableDraco: config.enableDraco ?? true,
      enableKtx2: config.enableKtx2 ?? true,
      decoderTimeoutMs: config.decoderTimeoutMs ?? 6000,
    };
    this.gltfLoader = new GLTFLoader();
    this.plainGltfLoader = new GLTFLoader();
    this.initDracoSafe();
  }

  private initDracoSafe(): void {
    if (!this.config.enableDraco) return;
    try {
      const draco = new DRACOLoader();
      draco.setDecoderPath(this.config.dracoDecoderPath);
      this.gltfLoader.setDRACOLoader(draco);
      this.dracoLoader = draco;
      this.dracoReady = true;
    } catch {
      this.dracoLoader = null;
      this.dracoReady = false;
    }
  }

  /** Enables KTX2 GPU-compressed textures when a WebGLRenderer becomes available. */
  attachRenderer(renderer: THREE.WebGLRenderer): void {
    if (!this.config.enableKtx2 || this.ktx2Ready) return;
    try {
      const ktx2 = new KTX2Loader();
      ktx2.setTranscoderPath(this.config.ktx2TranscoderPath);
      ktx2.detectSupport(renderer);
      this.gltfLoader.setKTX2Loader(ktx2);
      this.ktx2Loader = ktx2;
      this.ktx2Ready = true;
    } catch {
      this.ktx2Loader = null;
      this.ktx2Ready = false;
    }
  }

  /** True if the model template is already cached in memory. */
  has(key: string): boolean {
    return this.cache.has(key);
  }

  /** Returns live session cache & decoder stats. */
  getStats(): AssetCacheStats {
    let totalRefs = 0;
    this.cache.forEach((entry) => {
      totalRefs += entry.refCount;
    });
    return {
      cachedModels: this.cache.size,
      inFlightRequests: this.inFlight.size,
      totalRefs,
      dracoEnabled: this.dracoReady,
      ktx2Enabled: this.ktx2Ready,
    };
  }

  /**
   * Lazily fetches & caches a GLB/GLTF model and returns a cloned Object3D instance.
   * Increments the cache refCount; call `release(key)` when removing instances.
   */
  async loadModel(url: string, options: LoadAssetOptions = {}): Promise<THREE.Group> {
    const key = options.cacheKey ?? url;
    const cached = this.cache.get(key);
    if (cached) {
      cached.refCount += 1;
      cached.lastUsedAt = Date.now();
      return cached.scene.clone(true);
    }

    let pending = this.inFlight.get(key);
    if (!pending) {
      const runWithLoader = (loader: GLTFLoader, timeoutMs?: number) =>
        new Promise<THREE.Group>((resolve, reject) => {
          let settled = false;
          const timer =
            timeoutMs && timeoutMs > 0
              ? window.setTimeout(() => {
                  if (settled) return;
                  settled = true;
                  reject(new Error(`GLTF decoder load timed out after ${timeoutMs}ms`));
                }, timeoutMs)
              : null;
          const clearTimer = () => {
            if (timer !== null) window.clearTimeout(timer);
          };

          loader.load(
            url,
            (gltf) => {
              if (settled) return;
              settled = true;
              clearTimer();
              const template = gltf.scene;
              template.traverse((child) => {
                const mesh = child as THREE.Mesh;
                if (mesh.isMesh) {
                  mesh.castShadow = true;
                  mesh.receiveShadow = true;
                }
              });
              resolve(template);
            },
            (evt) => {
              if (settled) return;
              if (options.onProgress && evt.total > 0) {
                options.onProgress(Math.min(100, Math.round((evt.loaded / evt.total) * 100)));
              }
            },
            (err) => {
              if (settled) return;
              settled = true;
              clearTimer();
              reject(err);
            }
          );
        });

      const useDecoderTimeout = this.dracoReady || this.ktx2Ready;
      pending = (
        useDecoderTimeout
          ? runWithLoader(this.gltfLoader, this.config.decoderTimeoutMs).catch(() => {
              // Graceful fallback to plain GLTFLoader if CDN decoder stalls/fails
              return runWithLoader(this.plainGltfLoader);
            })
          : runWithLoader(this.plainGltfLoader)
      )
        .then((template) => {
          this.cache.set(key, {
            key,
            url,
            scene: template,
            refCount: 0,
            lastUsedAt: Date.now(),
          });
          this.inFlight.delete(key);
          return template;
        })
        .catch((err) => {
          this.inFlight.delete(key);
          throw err;
        });

      this.inFlight.set(key, pending);
    }

    if (options.signal?.aborted) {
      throw new DOMException('Asset load aborted', 'AbortError');
    }

    const template = await pending;
    if (options.signal?.aborted) {
      throw new DOMException('Asset load aborted', 'AbortError');
    }

    const entry = this.cache.get(key);
    if (entry) {
      entry.refCount += 1;
      entry.lastUsedAt = Date.now();
    }
    return template.clone(true);
  }

  /**
   * Immediately mounts a translucent bounding-box placeholder into `targetGroup`,
   * then replaces it seamlessly with the fitted GLB model once loaded.
   */
  async loadIntoGroup(
    url: string,
    dims: ModelDimensions,
    targetGroup: THREE.Group,
    options: LoadAssetOptions & {
      placeholder?: PlaceholderOptions;
      onReady?: (cloned: THREE.Group) => void;
    } = {}
  ): Promise<boolean> {
    const key = options.cacheKey ?? url;
    const token = `${key}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    targetGroup.userData.__assetLoadToken = token;

    // Remove previous placeholder children safely
    this.removePlaceholders(targetGroup);
    const placeholder = createPlaceholderBox(dims, options.placeholder);
    targetGroup.add(placeholder);

    try {
      const cloned = await this.loadModel(url, options);
      // Bail if superseded by a newer load or disposed
      if (options.signal?.aborted || targetGroup.userData.__assetLoadToken !== token) {
        this.release(key);
        return false;
      }
      fitModelToDimensions(cloned, dims);
      this.removePlaceholders(targetGroup);
      targetGroup.add(cloned);
      options.onReady?.(cloned);
      return true;
    } catch {
      if (targetGroup.userData.__assetLoadToken === token) {
        // Leave placeholder box tinted amber so user sees fallback footprint
        placeholder.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.material instanceof THREE.MeshBasicMaterial) {
            mesh.material.color.setHex(0xf59e0b);
            mesh.material.opacity = 0.22;
          }
        });
      }
      return false;
    }
  }

  private removePlaceholders(group: THREE.Group): void {
    const toRemove = group.children.filter(
      (c) => Boolean(c.userData?.[PLACEHOLDER_TAG]) || Boolean(c.userData?.isGlbPlaceholder)
    );
    for (const child of toRemove) {
      group.remove(child);
      disposeObject3D(child);
    }
  }

  /** Decrements reference count for a cached asset (does not destroy if still referenced). */
  release(key: string): void {
    const entry = this.cache.get(key);
    if (!entry) return;
    entry.refCount = Math.max(0, entry.refCount - 1);
  }

  /** Explicitly disposes and evicts a cached asset template from memory. */
  disposeAsset(key: string): boolean {
    const entry = this.cache.get(key);
    if (!entry) return false;
    disposeObject3D(entry.scene);
    this.cache.delete(key);
    return true;
  }

  /** Evicts unused cached models (refCount === 0) to reclaim memory on mobile. */
  pruneUnused(): number {
    let pruned = 0;
    for (const [key, entry] of this.cache.entries()) {
      if (entry.refCount === 0) {
        disposeObject3D(entry.scene);
        this.cache.delete(key);
        pruned += 1;
      }
    }
    return pruned;
  }

  /** Clears all cached assets and disposes Draco/KTX2 decoder workers. */
  dispose(): void {
    for (const entry of this.cache.values()) {
      disposeObject3D(entry.scene);
    }
    this.cache.clear();
    this.inFlight.clear();
    if (this.dracoLoader) {
      this.dracoLoader.dispose();
      this.dracoLoader = null;
      this.dracoReady = false;
    }
    if (this.ktx2Loader) {
      this.ktx2Loader.dispose();
      this.ktx2Loader = null;
      this.ktx2Ready = false;
    }
  }
}

export const sharedAssetLoader = new LazyAssetLoader();
