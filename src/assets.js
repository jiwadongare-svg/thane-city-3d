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

let _cachedEmissivePack = null;

/**
 * Shared procedural emissiveMap textures for Thane City buildings, shops, and vehicles.
 * Cached once and shared across instanced batches and vehicles with zero GPU overhead.
 */
export function getEmissiveMapPack() {
  if (_cachedEmissivePack) return _cachedEmissivePack;

  // 1. Cozy Warm Apartment Window (overhead bulb falloff, curtain shadows, dark sash crossbars)
  const winWarmMap = makeCanvasTexture(128, 128, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, '#fff0c4');
    grad.addColorStop(0.45, '#ffbe62');
    grad.addColorStop(1.0, '#99521a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Side curtain folds shading left & right window edges
    const leftC = ctx.createLinearGradient(0, 0, w * 0.32, 0);
    leftC.addColorStop(0, 'rgba(12, 8, 4, 0.72)');
    leftC.addColorStop(0.55, 'rgba(20, 12, 6, 0.38)');
    leftC.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = leftC;
    ctx.fillRect(0, 0, w * 0.34, h);

    const rightC = ctx.createLinearGradient(w, 0, w * 0.68, 0);
    rightC.addColorStop(0, 'rgba(12, 8, 4, 0.72)');
    rightC.addColorStop(0.55, 'rgba(20, 12, 6, 0.38)');
    rightC.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rightC;
    ctx.fillRect(w * 0.66, 0, w * 0.34, h);

    // Dark recessed perimeter frame + center sash bars
    ctx.fillStyle = '#08080a';
    ctx.fillRect(0, 0, w, 6);
    ctx.fillRect(0, h - 6, w, 6);
    ctx.fillRect(0, 0, 6, h);
    ctx.fillRect(w - 6, 0, 6, h);
    ctx.fillRect(w * 0.5 - 3, 0, 6, h);
    ctx.fillRect(0, h * 0.48 - 2, w, 4);
  });

  // 2. Cool TV / Tubelight Living-Room Window (horizontal Venetian blind stripes + mullion)
  const winCoolMap = makeCanvasTexture(128, 128, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, '#d8f0ff');
    grad.addColorStop(0.55, '#8bc8f5');
    grad.addColorStop(1.0, '#3a6c9c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle Venetian blind lines
    ctx.fillStyle = 'rgba(12, 22, 34, 0.36)';
    for (let y = 14; y < h - 12; y += 14) {
      ctx.fillRect(6, y, w - 12, 4);
    }

    ctx.fillStyle = '#06090e';
    ctx.fillRect(0, 0, w, 6);
    ctx.fillRect(0, h - 6, w, 6);
    ctx.fillRect(0, 0, 6, h);
    ctx.fillRect(w - 6, 0, 6, h);
    ctx.fillRect(w * 0.5 - 3, 0, 6, h);
  });

  // 3. Ground-Floor Shop Showcase Emissive Map (bright interior tube + lower display counter shadow)
  const shopGlassMap = makeCanvasTexture(256, 128, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0.0, '#fff4cf');
    g.addColorStop(0.32, '#ffd078');
    g.addColorStop(0.76, '#b86e28');
    g.addColorStop(1.0, '#2a1608');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Ceiling fluorescent fixtures
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(w * 0.16, 10, w * 0.24, 8);
    ctx.fillRect(w * 0.6, 10, w * 0.24, 8);

    // Display racks / goods silhouette along bottom
    ctx.fillStyle = 'rgba(14, 10, 6, 0.58)';
    ctx.fillRect(10, h * 0.66, w * 0.28, h * 0.34);
    ctx.fillRect(w * 0.42, h * 0.72, w * 0.2, h * 0.28);
    ctx.fillRect(w * 0.68, h * 0.62, w * 0.22, h * 0.38);

    // Glass mullion dividers
    ctx.fillStyle = '#08080a';
    ctx.fillRect(0, 0, w, 5);
    ctx.fillRect(0, h - 5, w, 5);
    ctx.fillRect(0, 0, 5, h);
    ctx.fillRect(w - 5, 0, 5, h);
    ctx.fillRect(w * 0.5 - 3, 0, 6, h);
  });

  // 4. Commercial Office Curtain-Wall Grid Emissive Map (~44% dark rooms, ~56% warm/cool office floors)
  const commOfficeMap = makeCanvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
    const cols = 6;
    const rows = 12;
    const cw = w / cols;
    const rh = h / rows;

    for (let r = 0; r < rows; r++) {
      // Floor-level office activity bias (executive upper/mid floors vs darker empty floors)
      const floorSeed = Math.sin((r + 1) * 19.31) * 43758.5453;
      const floorFrac = floorSeed - Math.floor(floorSeed);
      for (let c = 0; c < cols; c++) {
        const hash = Math.sin((r * 17.3 + c * 41.7) * 12.9898) * 43758.5453;
        const frac = hash - Math.floor(hash);
        const threshold = floorFrac > 0.72 ? 0.58 : 0.42;
        if (frac > threshold) {
          const padX = 5;
          const padY = 6;
          const bx = c * cw + padX;
          const by = r * rh + padY;
          const bw = cw - padX * 2;
          const bh = rh - padY * 2;

          const isWarm = frac > 0.76;
          const g = ctx.createLinearGradient(bx, by, bx, by + bh);
          if (isWarm) {
            g.addColorStop(0.0, '#ffe8b0');
            g.addColorStop(0.65, '#f2b15e');
            g.addColorStop(1.0, '#804c1c');
          } else {
            g.addColorStop(0.0, '#dcf1ff');
            g.addColorStop(0.65, '#7cbfe8');
            g.addColorStop(1.0, '#315473');
          }
          ctx.fillStyle = g;
          ctx.fillRect(bx, by, bw, bh);

          // Subtle office cubicle / blind divider
          ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
          ctx.fillRect(bx, by + bh * 0.62, bw, bh * 0.38);
        }
      }
    }
  });

  // 5. Automotive LED Taillight Emissive Map (crisp twin LED blades, bright brake core, amber turn strip)
  const tailLightMap = makeCanvasTexture(128, 64, (ctx, w, h) => {
    ctx.fillStyle = '#180404';
    ctx.fillRect(0, 0, w, h);

    // Outer dark housing border
    ctx.strokeStyle = '#050202';
    ctx.lineWidth = 5;
    ctx.strokeRect(2.5, 2.5, w - 5, h - 5);

    // Signature red LED outer C-bars
    ctx.fillStyle = '#ff2222';
    ctx.fillRect(9, 10, w - 36, 10);
    ctx.fillRect(9, h - 20, w - 36, 10);
    ctx.fillRect(9, 10, 12, h - 20);

    // Bright center brake-lamp cluster
    const rad = ctx.createRadialGradient(w * 0.45, h * 0.5, 3, w * 0.45, h * 0.5, 26);
    rad.addColorStop(0.0, '#ff8f7a');
    rad.addColorStop(0.45, '#ff1c1c');
    rad.addColorStop(1.0, 'rgba(180, 12, 12, 0.25)');
    ctx.fillStyle = rad;
    ctx.fillRect(22, 18, w - 52, h - 36);

    // Sleek amber corner turn-signal lens strip
    ctx.fillStyle = '#ff9d1a';
    ctx.fillRect(w - 22, 11, 13, h - 22);
  });

  // 6. Automotive LED Headlight Optic Emissive Map
  const headLightMap = makeCanvasTexture(128, 64, (ctx, w, h) => {
    ctx.fillStyle = '#1b212c';
    ctx.fillRect(0, 0, w, h);

    // Lower DRL LED strip
    ctx.fillStyle = '#dff2ff';
    ctx.fillRect(8, h - 14, w - 16, 7);

    // Dual projector optics
    for (const cx of [w * 0.34, w * 0.68]) {
      const rg = ctx.createRadialGradient(cx, h * 0.42, 3, cx, h * 0.42, 20);
      rg.addColorStop(0.0, '#ffffff');
      rg.addColorStop(0.45, '#fff3c4');
      rg.addColorStop(1.0, 'rgba(200, 220, 245, 0.0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(cx, h * 0.42, 20, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  _cachedEmissivePack = {
    winWarmMap,
    winCoolMap,
    shopGlassMap,
    commOfficeMap,
    tailLightMap,
    headLightMap,
  };
  return _cachedEmissivePack;
}
