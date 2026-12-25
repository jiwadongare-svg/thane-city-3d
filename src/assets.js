import * as THREE from 'three';

/**
 * Shared glTF/GLB asset loader following three.js r187 best practices.
 * Loaders & compressed decoders (DRACO, KTX2, Meshopt) are dynamically imported
 * only when a .glb model is actually requested, avoiding top-level
 * `new URL(..., import.meta.url)` failures inside standalone HTML / srcdoc previews.
 */
export class AssetManager {
  constructor(renderer) {
    this.renderer = renderer;
    this.cache = new Map();
    this.loader = null;
    this.skeletonUtils = null;
  }

  async _ensureLoader() {
    if (this.loader) return this.loader;
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const loader = new GLTFLoader();
    try {
      const [{ DRACOLoader, DRACO_GLTF_CONFIG }, { KTX2Loader }, { MeshoptDecoder }] = await Promise.all([
        import('three/addons/loaders/DRACOLoader.js'),
        import('three/addons/loaders/KTX2Loader.js'),
        import('three/addons/libs/meshopt_decoder.module.js'),
      ]);
      loader.setDRACOLoader(new DRACOLoader().setDecoderPath(DRACO_GLTF_CONFIG));
      if (this.renderer) {
        loader.setKTX2Loader(new KTX2Loader().detectSupport(this.renderer));
      }
      loader.setMeshoptDecoder(MeshoptDecoder);
    } catch {
      // Gracefully fall back to plain GLTFLoader when decoder assets are unavailable.
    }
    this.loader = loader;
    return loader;
  }

  async loadGLB(url) {
    if (this.cache.has(url)) {
      return this.cache.get(url);
    }
    const loader = await this._ensureLoader();
    const gltf = await loader.loadAsync(url);
    gltf.scene.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    this.cache.set(url, gltf);
    return gltf;
  }

  /**
   * Optional non-blocking loader: tries to fetch a GLB and returns null if absent.
   */
  async tryLoadGLB(url) {
    try {
      const res = await fetch(url, { method: 'HEAD' });
      if (!res.ok) return null;
      return await this.loadGLB(url);
    } catch {
      return null;
    }
  }

  /**
   * Clone a cached glTF root (preserving independent skin skeletons).
   */
  async cloneInstance(gltf, { skinned = false, targetHeight = null } = {}) {
    let root;
    if (skinned) {
      if (!this.skeletonUtils) {
        this.skeletonUtils = await import('three/addons/utils/SkeletonUtils.js');
      }
      root = this.skeletonUtils.clone(gltf.scene);
    } else {
      root = gltf.scene.clone(true);
    }
    if (targetHeight !== null) {
      const box = new THREE.Box3().setFromObject(root);
      const size = box.getSize(new THREE.Vector3());
      if (size.y > 0.001) {
        const s = targetHeight / size.y;
        root.scale.setScalar(s);
        box.setFromObject(root);
        root.position.y -= box.min.y;
      }
    }
    const mixer = gltf.animations?.length ? new THREE.AnimationMixer(root) : null;
    return { root, mixer, animations: gltf.animations ?? [] };
  }
}

/**
 * Helper to create crisp procedural CanvasTextures tagged with sRGB color space.
 */
export function makeCanvasTexture(width, height, drawFn, { repeat = [1, 1], srgb = true } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  drawFn(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  if (srgb) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}
