import * as THREE from 'three';
import { getEmissiveMapPack } from './assets.js';

/**
 * Deterministic PRNG so every building gets a reproducible, unique modular mix
 * without any two neighbors matching.
 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Rich, color-varied Thane City building palettes.
 * Walls, trims, accents, shutters, and awnings mix cleanly so neighbors pop apart.
 */
const RESIDENTIAL_PALETTES = [
  { wall: 0xefe1d1, trim: 0xd9c7b4, accent: 0xc26e48, roof: 0x8b4a2f, awning: 0x0f766e, rail: 0x2d3748 },
  { wall: 0xe3e9f0, trim: 0xc9d4e0, accent: 0x457399, roof: 0x2c4760, awning: 0xb45309, rail: 0x1e293b },
  { wall: 0xf4e6bf, trim: 0xdfcda0, accent: 0xc08a2f, roof: 0x73521d, awning: 0x991b1b, rail: 0x334155 },
  { wall: 0xd7e6dd, trim: 0xbad0c3, accent: 0x3f7863, roof: 0x284b3e, awning: 0x1d4ed8, rail: 0x1f2937 },
  { wall: 0xead6da, trim: 0xd3b9bf, accent: 0x985065, roof: 0x5c2f3c, awning: 0x6d28d9, rail: 0x27272a },
  { wall: 0xe8ded3, trim: 0xd0c2b3, accent: 0xb2543a, roof: 0x6e3525, awning: 0x047857, rail: 0x2c3440 },
  { wall: 0xdfebf0, trim: 0xc4d6df, accent: 0x2e7d91, roof: 0x1e5260, awning: 0xc2410c, rail: 0x1e293b },
  { wall: 0xf2dfd0, trim: 0xdcc3ae, accent: 0xb8764f, roof: 0x75472d, awning: 0x1e40af, rail: 0x333842 },
];

const COMMERCIAL_PALETTES = [
  { wall: 0x476480, trim: 0xcbd5e1, accent: 0x243a4f, roof: 0x1d2e3e, fin: 0x94a3b8, glass: 0x2a5478 },
  { wall: 0xdbe3ec, trim: 0x94a3b8, accent: 0x3b6388, roof: 0x334155, fin: 0x64748b, glass: 0x254f73 },
  { wall: 0x3c5261, trim: 0xd4a44d, accent: 0x1f2f3b, roof: 0x182530, fin: 0xd4a44d, glass: 0x1f4966 },
  { wall: 0xcad6e0, trim: 0x64748b, accent: 0x475569, roof: 0x2c3e50, fin: 0xe2e8f0, glass: 0x36648b },
];

const SHOP_SIGNS = [
  ['THANE CHAI HOUSE', 'GARAM MASALA CHAI'],
  ['BRAHMAND SUPERMART', 'OPEN 24 HOURS'],
  ['MH 04 AUTO PARTS', 'REPAIR & TYRES'],
  ['WADA PAV CORNER', 'FRESH & HOT'],
  ['SAHYADRI MEDICAL', 'PHARMACY'],
  ['SHREE BAKERY', 'CAKES & KHAARI'],
  ['TALAO SWEETS', 'FARSAN & MITHAI'],
  ['THANE MOBILES', 'SALES & SERVICE'],
];

/**
 * Instanced batch collector so hundreds of modular walls, windows, doors,
 * balconies, railings, shopfronts, and rooftop props draw in ~25 draw calls.
 */
class InstanceBatcher {
  constructor() {
    this.buckets = new Map();
    this._dummy = new THREE.Object3D();
    this._color = new THREE.Color();
  }

  push(key, geo, mat, x, y, z, sx, sy, sz, rotY = 0, rotX = 0, colorHex = null, castShadow = false, receiveShadow = false) {
    let b = this.buckets.get(key);
    if (!b) {
      b = { geo, mat, items: [], castShadow, receiveShadow };
      this.buckets.set(key, b);
    }
    b.items.push({ x, y, z, sx, sy, sz, rotY, rotX, colorHex });
  }

  flush(scene) {
    for (const [, b] of this.buckets) {
      const count = b.items.length;
      if (count === 0) continue;
      const im = new THREE.InstancedMesh(b.geo, b.mat, count);
      im.castShadow = b.castShadow;
      im.receiveShadow = b.receiveShadow;
      let hasColor = false;
      for (let i = 0; i < count; i++) {
        const it = b.items[i];
        this._dummy.position.set(it.x, it.y, it.z);
        this._dummy.rotation.order = 'YXZ';
        this._dummy.rotation.set(it.rotX, it.rotY, 0);
        this._dummy.scale.set(it.sx, it.sy, it.sz);
        this._dummy.updateMatrix();
        im.setMatrixAt(i, this._dummy.matrix);
        if (it.colorHex !== null) {
          this._color.setHex(it.colorHex);
          im.setColorAt(i, this._color);
          hasColor = true;
        }
      }
      im.instanceMatrix.needsUpdate = true;
      if (hasColor && im.instanceColor) im.instanceColor.needsUpdate = true;
      scene.add(im);
    }
  }
}

export class ModularCityBuilder {
  constructor(scene, nightMaterials, windowMaterials, makeSignTexture, gi = null) {
    this.scene = scene;
    this.nightMaterials = nightMaterials;
    this.windowMaterials = windowMaterials;
    this.makeSignTexture = makeSignTexture;
    this.gi = gi;
    this.batch = new InstanceBatcher();

    this._initSharedKit();
    this._signMatCache = new Map();
    this._lastPaletteIdx = -1;
    this._buildCount = 0;
    this.stats = { darkWindows: 0, earlyWindows: 0, coolWindows: 0, lateWindows: 0, shopWindows: 0, shopSigns: 0 };
  }

  _initSharedKit() {
    // Shared unit primitives scaled per modular bay
    this.boxGeo = new THREE.BoxGeometry(1, 1, 1);
    this.cylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
    this.planeGeo = new THREE.PlaneGeometry(1, 1);

    // Base architectural materials (per-instance vertex colors tint walls, trims, awnings, roofs)
    this.wallMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0.02 });
    this.trimMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, metalness: 0.04 });
    this.accentMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.68, metalness: 0.06 });
    this.metalMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.62 });
    this.awnMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.66, metalness: 0.02 });
    this.darkFrameMat = new THREE.MeshStandardMaterial({ color: 0x1e2530, roughness: 0.55, metalness: 0.35 });
    this.doorGlassMat = new THREE.MeshStandardMaterial({ color: 0x1f364b, roughness: 0.18, metalness: 0.6 });
    this.shutterMat = new THREE.MeshStandardMaterial({ color: 0x7c8794, roughness: 0.58, metalness: 0.55 });
    this.tankMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.62, metalness: 0.1 });
    this.shrubMat = new THREE.MeshStandardMaterial({ color: 0x2f7d3a, roughness: 0.88, metalness: 0.0 });
    this.solarMat = new THREE.MeshStandardMaterial({ color: 0x172c4f, roughness: 0.22, metalness: 0.75 });

    // Inject cheap real-time GI street bounce + neighbor color bleed + contact AO
    if (this.gi) {
      this.gi.patchMaterial(this.wallMat);
      this.gi.patchMaterial(this.trimMat);
      this.gi.patchMaterial(this.accentMat);
      this.gi.patchMaterial(this.awnMat);
    }

    const ePack = getEmissiveMapPack();

    // Window glass materials (~43% stay permanently dark so flats feel inhabited;
    // lit windows carry interior-curtain/blind emissive maps & turn on slowly across sunset!)
    this.winDarkMat = new THREE.MeshStandardMaterial({
      color: 0x1a3044,
      roughness: 0.12,
      metalness: 0.76,
      emissive: 0x000000,
      emissiveIntensity: 0.0,
    });
    this.winEarlyWarmMat = new THREE.MeshStandardMaterial({
      color: 0x243c54,
      roughness: 0.15,
      metalness: 0.68,
      emissive: 0xffd280,
      emissiveMap: ePack.winWarmMap,
      emissiveIntensity: 0.0,
    });
    this.winCoolTvMat = new THREE.MeshStandardMaterial({
      color: 0x26435e,
      roughness: 0.15,
      metalness: 0.68,
      emissive: 0xa6dcff,
      emissiveMap: ePack.winCoolMap,
      emissiveIntensity: 0.0,
    });
    this.winLateWarmMat = new THREE.MeshStandardMaterial({
      color: 0x223a50,
      roughness: 0.15,
      metalness: 0.68,
      emissive: 0xffbf66,
      emissiveMap: ePack.winWarmMap,
      emissiveIntensity: 0.0,
    });
    this.shopGlassMat = new THREE.MeshStandardMaterial({
      color: 0x2b3e50,
      roughness: 0.14,
      metalness: 0.65,
      emissive: 0xffe49c,
      emissiveMap: ePack.shopGlassMap,
      emissiveIntensity: 0.0,
    });

    // Commercial curtain-wall glass with multi-floor grid emissive map (~44% dark offices!)
    this.commGlassMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.12,
      metalness: 0.8,
      emissive: 0xffffff,
      emissiveMap: ePack.commOfficeMap,
      emissiveIntensity: 0.0,
    });

    // Staggered sunset turn-on curves driven smoothly by world nightFactor (0 -> 1)
    this.windowMaterials.push(
      { mat: this.shopGlassMat, start: 0.08, end: 0.62, peak: 1.25 },
      { mat: this.winEarlyWarmMat, start: 0.12, end: 0.64, peak: 1.18 },
      { mat: this.winCoolTvMat, start: 0.24, end: 0.78, peak: 1.05 },
      { mat: this.winLateWarmMat, start: 0.42, end: 0.94, peak: 1.12 },
      { mat: this.commGlassMat, start: 0.2, end: 0.84, peak: 1.15 }
    );
  }

  _getShopSignMat(signIdx, bgHex) {
    const cssBg = '#' + bgHex.toString(16).padStart(6, '0');
    const key = `${signIdx % SHOP_SIGNS.length}|${cssBg}`;
    if (this._signMatCache.has(key)) return this._signMatCache.get(key);
    const tex = this.makeSignTexture(SHOP_SIGNS[signIdx % SHOP_SIGNS.length], cssBg, '#ffffff', '#fde68a');
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: 0xfff6dc,
      emissiveIntensity: 0.05,
      roughness: 0.38,
    });
    this.nightMaterials.push({ mat, day: 0.04, night: 1.45, start: 0.1, end: 0.75 });
    this.stats.shopSigns++;
    this._signMatCache.set(key, mat);
    return mat;
  }

  /**
   * Transform a local building-face coordinate (u along face, v up, n outward)
   * into world space for one of the 4 cardinal walls.
   */
  _faceToWorld(bx, bz, halfW, halfD, face, u, v, n) {
    if (face === 'N') return { x: bx + u, y: v, z: bz - halfD - n, rotY: Math.PI };
    if (face === 'S') return { x: bx + u, y: v, z: bz + halfD + n, rotY: 0 };
    if (face === 'E') return { x: bx + halfW + n, y: v, z: bz - u, rotY: Math.PI / 2 };
    return { x: bx - halfW - n, y: v, z: bz - u, rotY: -Math.PI / 2 };
  }

  _pushPart(key, geo, mat, wp, sx, sy, sz, colorHex = null, cast = false, recv = false, rotX = 0) {
    this.batch.push(key, geo, mat, wp.x, wp.y, wp.z, sx, sy, sz, wp.rotY, rotX, colorHex, cast, recv);
  }

  /**
   * Build a richly varied modular residential building from walls, ledges, pilasters,
   * recessed windows, balconies (rail or planter), ground doors, and shop fronts.
   */
  addResidentialBuilding(x, z, w, d, targetH, palIdx, shopFace = null, signIdx = 0) {
    const seed = Math.round((x + 300) * 97 + (z + 300) * 313 + this._buildCount * 53);
    const rng = mulberry32(seed);
    this._buildCount++;

    // Ensure no two consecutive neighbors share a palette
    let pIdx = palIdx % RESIDENTIAL_PALETTES.length;
    if (pIdx === this._lastPaletteIdx) {
      pIdx = (pIdx + 1 + Math.floor(rng() * 3)) % RESIDENTIAL_PALETTES.length;
    }
    this._lastPaletteIdx = pIdx;
    const p = RESIDENTIAL_PALETTES[pIdx];

    const floorH = 3.25;
    const groundH = 4.45;
    const upperFloors = Math.max(3, Math.round((targetH - groundH) / floorH) + (rng() > 0.65 ? 1 : 0));
    const totalH = groundH + upperFloors * floorH;
    const halfW = w * 0.5;
    const halfD = d * 0.5;

    // Pick distinct modular style choices for this building
    const winStyle = Math.floor(rng() * 3); // 0: punched + sill, 1: tall mullion, 2: wide slider
    const balcPattern = Math.floor(rng() * 4); // 0: alternating, 1: center-stack, 2: outer-wings, 3: every-other-floor
    const balcStyle = rng() > 0.45 ? 'rail' : 'planter';
    const roofStyle = Math.floor(rng() * 3); // 0: penthouse + tanks, 1: stepped setback crown, 2: terracotta trim + solar
    const hasSideBalc = rng() > 0.3;

    // Main core wall volume + grounded concrete plinth
    this.batch.push('wall', this.boxGeo, this.wallMat, x, totalH * 0.5, z, w, totalH, d, 0, 0, p.wall, true, true);
    this.batch.push('trim', this.boxGeo, this.trimMat, x, groundH * 0.5, z, w + 0.34, groundH, d + 0.34, 0, 0, p.trim, false, true);

    // Subtle colored ground base skirt
    this.batch.push('accent', this.boxGeo, this.accentMat, x, 0.35, z, w + 0.46, 0.7, d + 0.46, 0, 0, p.accent, false, true);

    // Corner pilasters (give real 3D architectural relief instead of flat boxes!)
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        this.batch.push(
          'accent',
          this.boxGeo,
          this.accentMat,
          x + sx * (halfW - 0.15),
          totalH * 0.5,
          z + sz * (halfD - 0.15),
          0.72,
          totalH + 0.1,
          0.72,
          0,
          0,
          p.accent,
          true,
          true
        );
      }
    }

    // Horizontal floor-slab ledges every 1–2 floors
    const ledgeStep = rng() > 0.5 ? 1 : 2;
    for (let f = 0; f <= upperFloors; f += ledgeStep) {
      const ly = groundH + f * floorH;
      this.batch.push(
        'trim',
        this.boxGeo,
        this.trimMat,
        x,
        ly,
        z,
        w + 0.52,
        0.24,
        d + 0.52,
        0,
        0,
        p.trim,
        false,
        true
      );
    }

    // Always place a crisp cornice band at roof edge + parapet walls
    this.batch.push('accent', this.boxGeo, this.accentMat, x, totalH + 0.08, z, w + 0.72, 0.32, d + 0.72, 0, 0, p.accent, true, true);
    const paraH = 1.05;
    for (const side of [-1, 1]) {
      this.batch.push('trim', this.boxGeo, this.trimMat, x, totalH + paraH * 0.5, z + side * (halfD - 0.2), w + 0.25, paraH, 0.42, 0, 0, p.roof, true, true);
      this.batch.push('trim', this.boxGeo, this.trimMat, x + side * (halfW - 0.2), totalH + paraH * 0.5, z, 0.42, paraH, d + 0.25, 0, 0, p.roof, true, true);
    }

    // Populate all 4 facades with modular windows, balconies, doors, and shopfronts
    const faces = [
      { id: 'S', span: w },
      { id: 'N', span: w },
      { id: 'E', span: d },
      { id: 'W', span: d },
    ];
    const doorFace = shopFace ? (shopFace === 'E' ? 'S' : shopFace === 'W' ? 'N' : 'E') : faces[Math.floor(rng() * 4)].id;

    for (const face of faces) {
      const isShop = shopFace === face.id;
      const isDoor = !isShop && doorFace === face.id;
      const bays = Math.max(2, Math.floor((face.span - 2.4) / 3.4));
      const baySpacing = (face.span - 2.2) / bays;
      const startU = -((bays - 1) * baySpacing) * 0.5;

      // Ground floor: Shop Front OR Residential Entrance Door
      if (isShop) {
        this._buildShopFront(x, z, halfW, halfD, face.id, face.span, p, signIdx, rng);
      } else if (isDoor) {
        this._buildEntranceDoor(x, z, halfW, halfD, face.id, p);
      } else {
        // Simple ground-floor high privacy vents
        for (let b = 0; b < bays; b++) {
          const u = startU + b * baySpacing;
          const wp = this._faceToWorld(x, z, halfW, halfD, face.id, u, 2.35, 0.22);
          this._pushPart('dark', this.boxGeo, this.darkFrameMat, wp, 1.35, 1.05, 0.14);
        }
      }

      // Upper floors: Modular Windows & Balconies
      for (let f = 0; f < upperFloors; f++) {
        const fy = groundH + f * floorH + floorH * 0.52;
        for (let b = 0; b < bays; b++) {
          const u = startU + b * baySpacing;
          const allowBalc = (isShop || isDoor || hasSideBalc) && bays >= 2;
          let hasBalc = false;
          if (allowBalc) {
            if (balcPattern === 0) hasBalc = (f + b) % 2 === 0;
            else if (balcPattern === 1) hasBalc = b === Math.floor(bays / 2);
            else if (balcPattern === 2) hasBalc = b === 0 || b === bays - 1;
            else hasBalc = f % 2 === 1 && (b === 0 || b === bays - 1);
          }

          if (hasBalc) {
            this._buildBalcony(x, z, halfW, halfD, face.id, u, groundH + f * floorH, p, balcStyle, rng);
          } else {
            this._buildWindow(x, z, halfW, halfD, face.id, u, fy, winStyle, p, rng);
          }
        }
      }
    }

    // Varied rooftop silhouette kits
    if (roofStyle === 0) {
      // Staircase / lift penthouse + twin water tanks
      const pw = Math.min(5.2, w * 0.35);
      const pd = Math.min(4.6, d * 0.34);
      this.batch.push('wall', this.boxGeo, this.wallMat, x - w * 0.16, totalH + 1.55, z + d * 0.12, pw, 3.1, pd, 0, 0, p.wall, true, true);
      this.batch.push('accent', this.boxGeo, this.accentMat, x - w * 0.16, totalH + 3.22, z + d * 0.12, pw + 0.35, 0.28, pd + 0.35, 0, 0, p.roof, true, false);
      this.batch.push('tank', this.cylGeo, this.tankMat, x + w * 0.2, totalH + 1.25, z - d * 0.18, 1.9, 2.3, 1.9, 0, 0, null, true, false);
      this.batch.push('tank', this.cylGeo, this.tankMat, x + w * 0.2 - 2.1, totalH + 1.15, z - d * 0.18, 1.5, 2.0, 1.5, 0, 0, null, true, false);
    } else if (roofStyle === 1) {
      // Stepped upper setback floor for richer skyline variety
      this.batch.push('wall', this.boxGeo, this.wallMat, x, totalH + 1.85, z, w * 0.68, 3.6, d * 0.66, 0, 0, p.trim, true, true);
      this.batch.push('accent', this.boxGeo, this.accentMat, x, totalH + 3.78, z, w * 0.72, 0.36, d * 0.7, 0, 0, p.accent, true, false);
      this.batch.push('tank', this.cylGeo, this.tankMat, x, totalH + 4.9, z, 1.7, 2.0, 1.7, 0, 0, null, true, false);
    } else {
      // Modern rooftop solar array + slim water tank
      this.batch.push('tank', this.cylGeo, this.tankMat, x + w * 0.24, totalH + 1.2, z - d * 0.18, 1.8, 2.2, 1.8, 0, 0, null, true, false);
      for (let i = -1; i <= 1; i++) {
        this.batch.push('solar', this.boxGeo, this.solarMat, x - w * 0.14 + i * 2.1, totalH + 0.9, z + d * 0.12, 1.7, 0.08, 2.8, 0, -0.35, null, false, false);
      }
    }

    return totalH;
  }

  _pickWindowMaterial(rng) {
    const roll = rng();
    if (roll < 0.43) {
      this.stats.darkWindows++;
      return { mat: this.winDarkMat, key: 'winDark' };
    }
    if (roll < 0.65) {
      this.stats.earlyWindows++;
      return { mat: this.winEarlyWarmMat, key: 'winEarlyWarm' };
    }
    if (roll < 0.79) {
      this.stats.coolWindows++;
      return { mat: this.winCoolTvMat, key: 'winCoolTv' };
    }
    this.stats.lateWindows++;
    return { mat: this.winLateWarmMat, key: 'winLateWarm' };
  }

  _buildWindow(bx, bz, halfW, halfD, face, u, y, style, p, rng) {
    const ww = style === 2 ? 2.1 : style === 1 ? 1.55 : 1.35;
    const wh = style === 1 ? 1.95 : 1.45;

    // Leave ~43% of residential windows dark so occupied flats feel natural
    const { mat: gMat, key: gKey } = this._pickWindowMaterial(rng);

    // Outer recessed dark surround frame
    const framePos = this._faceToWorld(bx, bz, halfW, halfD, face, u, y, 0.06);
    this._pushPart('dark', this.boxGeo, this.darkFrameMat, framePos, ww + 0.22, wh + 0.22, 0.12);

    // Glass pane slightly forward inside frame
    const glassPos = this._faceToWorld(bx, bz, halfW, halfD, face, u, y, 0.11);
    this._pushPart(gKey, this.boxGeo, gMat, glassPos, ww, wh, 0.06);

    // Center mullion bar for tall/wide windows
    if (style >= 1) {
      const mulPos = this._faceToWorld(bx, bz, halfW, halfD, face, u, y, 0.14);
      this._pushPart('dark', this.boxGeo, this.darkFrameMat, mulPos, 0.08, wh, 0.05);
    }

    // Protruding window sill + top sunshade chhajja (classic Indian building detail!)
    const sillPos = this._faceToWorld(bx, bz, halfW, halfD, face, u, y - wh * 0.5 - 0.1, 0.22);
    this._pushPart('trim', this.boxGeo, this.trimMat, sillPos, ww + 0.42, 0.14, 0.36, p.trim);

    const shadePos = this._faceToWorld(bx, bz, halfW, halfD, face, u, y + wh * 0.5 + 0.14, 0.32);
    this._pushPart('accent', this.boxGeo, this.accentMat, shadePos, ww + 0.48, 0.13, 0.56, p.accent, true, false);
  }

  _buildBalcony(bx, bz, halfW, halfD, face, u, floorY, p, style, rng) {
    const bw = 2.45;
    const depth = 1.05;

    // Balcony concrete floor slab protruding outward
    const slabPos = this._faceToWorld(bx, bz, halfW, halfD, face, u, floorY + 0.12, depth * 0.5);
    this._pushPart('trim', this.boxGeo, this.trimMat, slabPos, bw, 0.22, depth, p.trim, true, true);

    // Sliding glass balcony door recessed behind slab
    const { mat: gMat, key: gKey } = this._pickWindowMaterial(rng);
    const doorFrame = this._faceToWorld(bx, bz, halfW, halfD, face, u, floorY + 1.25, 0.06);
    this._pushPart('dark', this.boxGeo, this.darkFrameMat, doorFrame, 1.55, 2.15, 0.12);
    const doorGlass = this._faceToWorld(bx, bz, halfW, halfD, face, u, floorY + 1.25, 0.11);
    this._pushPart(gKey, this.boxGeo, gMat, doorGlass, 1.38, 1.98, 0.05);

    if (style === 'rail') {
      // Slim metallic railing top & mid bars + corner posts
      for (const ry of [0.6, 0.98]) {
        const barPos = this._faceToWorld(bx, bz, halfW, halfD, face, u, floorY + ry, depth - 0.08);
        this._pushPart('metal', this.boxGeo, this.metalMat, barPos, bw, 0.08, 0.08, p.rail);
      }
      for (const su of [-bw * 0.46, 0, bw * 0.46]) {
        const postPos = this._faceToWorld(bx, bz, halfW, halfD, face, u + su, floorY + 0.58, depth - 0.08);
        this._pushPart('metal', this.boxGeo, this.metalMat, postPos, 0.07, 0.88, 0.07, p.rail);
      }
    } else {
      // Masonry half-wall parapet + lush green balcony planter shrub!
      const wallPos = this._faceToWorld(bx, bz, halfW, halfD, face, u, floorY + 0.62, depth - 0.12);
      this._pushPart('accent', this.boxGeo, this.accentMat, wallPos, bw, 0.86, 0.18, p.accent, true, true);
      const bushPos = this._faceToWorld(bx, bz, halfW, halfD, face, u + (rng() - 0.5) * 0.7, floorY + 1.12, depth - 0.25);
      this._pushPart('shrub', this.boxGeo, this.shrubMat, bushPos, 0.68, 0.36, 0.34);
    }
  }

  _buildEntranceDoor(bx, bz, halfW, halfD, face, p) {
    // Concrete step + recessed glass double door + entry canopy
    const stepPos = this._faceToWorld(bx, bz, halfW, halfD, face, 0, 0.16, 0.55);
    this._pushPart('trim', this.boxGeo, this.trimMat, stepPos, 3.6, 0.32, 0.9, p.trim, false, true);

    const framePos = this._faceToWorld(bx, bz, halfW, halfD, face, 0, 1.5, 0.22);
    this._pushPart('dark', this.boxGeo, this.darkFrameMat, framePos, 2.7, 2.8, 0.18);

    const glassPos = this._faceToWorld(bx, bz, halfW, halfD, face, 0, 1.48, 0.28);
    this._pushPart('doorGlass', this.boxGeo, this.doorGlassMat, glassPos, 2.35, 2.52, 0.08);

    // Center door divider & brass handle
    const divPos = this._faceToWorld(bx, bz, halfW, halfD, face, 0, 1.48, 0.32);
    this._pushPart('dark', this.boxGeo, this.darkFrameMat, divPos, 0.1, 2.52, 0.05);

    const canopyPos = this._faceToWorld(bx, bz, halfW, halfD, face, 0, 3.15, 0.95);
    this._pushPart('accent', this.boxGeo, this.accentMat, canopyPos, 3.9, 0.22, 1.75, p.accent, true, true);
  }

  _buildShopFront(bx, bz, halfW, halfD, face, span, p, signIdx, rng) {
    const shopSpan = span * 0.78;
    const bays = Math.max(2, Math.round(shopSpan / 3.8));
    const bayW = shopSpan / bays;
    const startU = -((bays - 1) * bayW) * 0.5;

    for (let i = 0; i < bays; i++) {
      const u = startU + i * bayW;
      const isShutter = i === 0 && rng() > 0.55;
      const framePos = this._faceToWorld(bx, bz, halfW, halfD, face, u, 1.42, 0.21);
      this._pushPart('dark', this.boxGeo, this.darkFrameMat, framePos, bayW - 0.3, 2.7, 0.16);
      const innerPos = this._faceToWorld(bx, bz, halfW, halfD, face, u, 1.38, 0.32);
      if (isShutter) {
        this._pushPart('shutter', this.boxGeo, this.shutterMat, innerPos, bayW - 0.56, 2.45, 0.08);
      } else {
        this.stats.shopWindows++;
        this._pushPart('shopGlass', this.boxGeo, this.shopGlassMat, innerPos, bayW - 0.56, 2.38, 0.06);
      }
    }

    // Sloped colorful fabric shop awning (tilts outward away from wall!)
    const awnPos = this._faceToWorld(bx, bz, halfW, halfD, face, 0, 2.82, 0.92);
    this._pushPart('awn', this.boxGeo, this.awnMat, awnPos, shopSpan + 0.4, 0.16, 1.5, p.awning, true, true, 0.22);

    // Crisp framed signboard box seated cleanly between awning and 1st-floor balconies
    const signBack = this._faceToWorld(bx, bz, halfW, halfD, face, 0, 3.64, 0.36);
    this._pushPart('dark', this.boxGeo, this.darkFrameMat, signBack, shopSpan * 0.9, 1.0, 0.18);

    const signMat = this._getShopSignMat(signIdx, p.awning);
    const signPlane = new THREE.Mesh(this.planeGeo, signMat);
    const sp = this._faceToWorld(bx, bz, halfW, halfD, face, 0, 3.64, 0.47);
    signPlane.position.set(sp.x, sp.y, sp.z);
    signPlane.rotation.y = sp.rotY;
    signPlane.scale.set(shopSpan * 0.86, 0.92, 1);
    this.scene.add(signPlane);
  }

  /**
   * Build a stepped modern commercial / Hiranandani glass high-rise tower
   * with vertical architectural fins, podium base, horizontal mullion bands & crown.
   */
  addCommercialTower(x, z, w, d, targetH, palIdx) {
    const seed = Math.round((x + 400) * 131 + (z + 400) * 211 + palIdx * 37);
    const rng = mulberry32(seed);
    const p = COMMERCIAL_PALETTES[palIdx % COMMERCIAL_PALETTES.length];
    const h = targetH + (rng() - 0.5) * 6;
    const podiumH = 5.4;

    // Ground lobby podium with glass entrance overhang
    this.batch.push('wall', this.boxGeo, this.wallMat, x, podiumH * 0.5, z, w + 1.4, podiumH, d + 1.4, 0, 0, p.accent, true, true);
    this.batch.push('trim', this.boxGeo, this.trimMat, x, podiumH + 0.18, z, w + 2.2, 0.36, d + 2.2, 0, 0, p.trim, false, true);

    // Main reflective curtain-wall tower shaft
    this.batch.push('commGlass', this.boxGeo, this.commGlassMat, x, podiumH + (h - podiumH) * 0.5, z, w, h - podiumH, d, 0, 0, p.glass, true, true);

    // Horizontal aluminum spandrel bands every 3.8m
    for (let y = podiumH + 3.8; y < h; y += 3.8) {
      this.batch.push('trim', this.boxGeo, this.trimMat, x, y, z, w + 0.28, 0.42, d + 0.28, 0, 0, p.trim, false, true);
    }

    // Vertical architectural fins along N/S & E/W facades
    const finCountX = Math.max(3, Math.round(w / 4.2));
    for (let i = 0; i <= finCountX; i++) {
      const fx = x - w * 0.5 + (i / finCountX) * w;
      this.batch.push('fin', this.boxGeo, this.metalMat, fx, podiumH + (h - podiumH) * 0.5, z + d * 0.5 + 0.16, 0.28, h - podiumH, 0.38, 0, 0, p.fin);
      this.batch.push('fin', this.boxGeo, this.metalMat, fx, podiumH + (h - podiumH) * 0.5, z - d * 0.5 - 0.16, 0.28, h - podiumH, 0.38, 0, 0, p.fin);
    }
    const finCountZ = Math.max(3, Math.round(d / 4.2));
    for (let i = 0; i <= finCountZ; i++) {
      const fz = z - d * 0.5 + (i / finCountZ) * d;
      this.batch.push('fin', this.boxGeo, this.metalMat, x + w * 0.5 + 0.16, podiumH + (h - podiumH) * 0.5, fz, 0.38, h - podiumH, 0.28, 0, 0, p.fin);
      this.batch.push('fin', this.boxGeo, this.metalMat, x - w * 0.5 - 0.16, podiumH + (h - podiumH) * 0.5, fz, 0.38, h - podiumH, 0.28, 0, 0, p.fin);
    }

    // Stepped glass crown + glowing roof trim
    const crownH = 3.2 + rng() * 3.0;
    this.batch.push('commGlass', this.boxGeo, this.commGlassMat, x, h + crownH * 0.5, z, w * 0.78, crownH, d * 0.78, 0, 0, p.wall, true, false);
    this.batch.push('fin', this.boxGeo, this.metalMat, x, h + crownH + 0.35, z, w * 0.84, 0.7, d * 0.84, 0, 0, p.trim, true, false);

    return h;
  }

  flush() {
    this.batch.flush(this.scene);
  }
}
