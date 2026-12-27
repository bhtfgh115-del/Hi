import * as THREE from 'three';

export type RenderQualityTier = 'high' | 'balanced' | 'mobile';

export interface RenderQualityProfile {
  tier: RenderQualityTier;
  label: string;
  pixelRatioCap: number;
  shadowMapSize: 2048 | 1024 | 512;
  shadowsEnabled: boolean;
  anisotropyCap: number;
  envIntensity: number;
  lodNearM: number;
  lodFarM: number;
}

export const RENDER_QUALITY_PROFILES: Record<RenderQualityTier, RenderQualityProfile> = {
  high: {
    tier: 'high',
    label: 'Cao',
    pixelRatioCap: 2.0,
    shadowMapSize: 2048,
    shadowsEnabled: true,
    anisotropyCap: 8,
    envIntensity: 1.0,
    lodNearM: 24,
    lodFarM: 52,
  },
  balanced: {
    tier: 'balanced',
    label: 'Cân bằng',
    pixelRatioCap: 1.5,
    shadowMapSize: 1024,
    shadowsEnabled: true,
    anisotropyCap: 4,
    envIntensity: 0.9,
    lodNearM: 16,
    lodFarM: 36,
  },
  mobile: {
    tier: 'mobile',
    label: 'Mobile',
    pixelRatioCap: 1.0,
    shadowMapSize: 512,
    shadowsEnabled: false,
    anisotropyCap: 2,
    envIntensity: 0.8,
    lodNearM: 10,
    lodFarM: 22,
  },
};

/** Detects an appropriate default rendering tier for the current device. */
export function detectDefaultQualityTier(): RenderQualityTier {
  if (typeof window === 'undefined') return 'balanced';
  const w = window.innerWidth;
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
  if (w < 640 || cores <= 4) return 'mobile';
  if (w < 1100 || cores <= 6) return 'balanced';
  return 'high';
}

/**
 * Applies pixel-ratio, shadow-map budget, and environment intensity to a live
 * Three.js renderer + directional sun light without rebuilding scene geometry.
 */
export function applyQualityTierToRenderer(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  sunLight: THREE.DirectionalLight,
  tier: RenderQualityTier,
  isSoftwareGl: boolean
): void {
  const p = RENDER_QUALITY_PROFILES[tier];
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, p.pixelRatioCap));
  const useShadows = !isSoftwareGl && p.shadowsEnabled;
  renderer.shadowMap.enabled = useShadows;
  sunLight.castShadow = useShadows;

  if (sunLight.shadow.mapSize.x !== p.shadowMapSize || sunLight.shadow.mapSize.y !== p.shadowMapSize) {
    sunLight.shadow.mapSize.set(p.shadowMapSize, p.shadowMapSize);
    if (sunLight.shadow.map) {
      sunLight.shadow.map.dispose();
      sunLight.shadow.map = null;
    }
  }

  scene.environmentIntensity = p.envIntensity;
}

/**
 * Tunes materials and shadow casting on a loaded GLB/mesh subtree to stay
 * within the active quality tier's mobile GPU budget.
 */
export function optimizeSubtreeForTier(root: THREE.Object3D, tier: RenderQualityTier): void {
  const p = RENDER_QUALITY_PROFILES[tier];
  const allowCast = p.shadowsEnabled;
  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    mesh.castShadow = allowCast && tier !== 'balanced' ? true : allowCast;
    mesh.receiveShadow = allowCast;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat) continue;
      const std = mat as THREE.MeshStandardMaterial;
      if (std.map) {
        std.map.anisotropy = Math.min(std.map.anisotropy || 1, p.anisotropyCap);
      }
      if (std.normalMap) {
        std.normalMap.anisotropy = Math.min(std.normalMap.anisotropy || 1, p.anisotropyCap);
      }
    }
  });
}

/**
 * Wraps a detailed Object3D with a lightweight translucent bounding box proxy
 * at `lodFarM` distance using THREE.LOD so heavy GLB models stay responsive on mobile.
 */
export function wrapWithSimpleLod(
  detailed: THREE.Object3D,
  dims: { width: number; depth: number; height: number; color?: string },
  tier: RenderQualityTier
): THREE.LOD {
  const p = RENDER_QUALITY_PROFILES[tier];
  const lod = new THREE.LOD();
  lod.addLevel(detailed, 0);

  const proxyGeo = new THREE.BoxGeometry(
    Math.max(0.15, dims.width),
    Math.max(0.15, dims.height),
    Math.max(0.15, dims.depth)
  );
  proxyGeo.translate(0, Math.max(0.15, dims.height) / 2, 0);
  const proxyMat = new THREE.MeshStandardMaterial({
    color: dims.color || '#CBD5E1',
    roughness: 0.78,
    metalness: 0.05,
  });
  const proxyMesh = new THREE.Mesh(proxyGeo, proxyMat);
  proxyMesh.name = 'lod_proxy_far';
  lod.addLevel(proxyMesh, p.lodFarM);

  return lod;
}
