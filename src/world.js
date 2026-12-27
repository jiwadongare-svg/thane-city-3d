import * as THREE from 'three';
import { makeCanvasTexture } from './assets.js';
import { AtmosphereSystem } from './atmosphere.js';
import { ModularCityBuilder } from './buildings.js';
import { GlobalIlluminationSystem } from './gi.js';

/**
 * Thane City 3D World Builder — Phase 2 (All 5 Interconnected Districts):
 *   • Brahmand (Starting Hub): Chowk roundabout + clock monument, Safe House & Garage.
 *   • Ghodbunder Road: 6-lane divided highway with overhead gantries & drivable flyover.
 *   • Hiranandani Estate: Glass high-rise towers, clean boulevards, landscaped park & fountain.
 *   • Upvan Lake & Yeoor Hills Edge: Rippling GLSL water lake, wooden jetty & mountain backdrop.
 *   • Thane Station & Talao Pali: Rippling city lake, station canopy & bustling market stalls.
 *   • Atmosphere: Sky dome gradient, glowing sun disc, drifting clouds, God Rays & dynamic cycle.
 */

export const WORLD_BOUNDS = {
  minX: -242,
  maxX: 242,
  minZ: -228,
  maxZ: 122,
};

export const FLYOVER = {
  centerZ: -100,
  halfWidth: 7.0,
  flatHalfLen: 48,
  rampEnd: 110,
  height: 6.5,
};

export function getFlyoverDeckHeight(x) {
  const ax = Math.abs(x);
  if (ax <= FLYOVER.flatHalfLen) return FLYOVER.height;
  if (ax >= FLYOVER.rampEnd) return 0;
  return FLYOVER.height * (1 - (ax - FLYOVER.flatHalfLen) / (FLYOVER.rampEnd - FLYOVER.flatHalfLen));
}

export function isOnFlyoverFootprint(x, z, margin = 0) {
  return (
    Math.abs(x) <= FLYOVER.rampEnd + margin &&
    Math.abs(z - FLYOVER.centerZ) <= FLYOVER.halfWidth + margin
  );
}

// Continuous 24-hour sky & mood curve driven by one `timeOfDay` scalar (Blue -> Orange -> Purple -> Night -> Dawn)
const SKY_KEYFRAMES = [
  {
    hour: 0.0,
    topSky: 0x050816,
    midSky: 0x0d1330,
    sky: 0x161d42,
    cloud: 0x262f52,
    fog: 0x101733,
    sunColor: 0x8fa8e6,
    sunsetBelt: 0x262d54,
    sunsetStrength: 0.0,
    sunIntensity: 0.82,
    hemiSky: 0x2d3f6b,
    hemiGround: 0x10131d,
    hemiIntensity: 0.48,
    envIntensity: 0.16,
    exposure: 1.12,
    nightFactor: 1.0,
  },
  {
    hour: 5.0,
    topSky: 0x120f36,
    midSky: 0x3b225c,
    sky: 0x6b356e,
    cloud: 0x5c3c6b,
    fog: 0x32224d,
    sunColor: 0xd97398,
    sunsetBelt: 0xb04882,
    sunsetStrength: 0.42,
    sunIntensity: 0.65,
    hemiSky: 0x5e4a7d,
    hemiGround: 0x20182a,
    hemiIntensity: 0.52,
    envIntensity: 0.22,
    exposure: 1.08,
    nightFactor: 0.88,
  },
  {
    hour: 6.2,
    topSky: 0x2d4a94,
    midSky: 0xd16c73,
    sky: 0xffa054,
    cloud: 0xffcfad,
    fog: 0xe6956c,
    sunColor: 0xffb36b,
    sunsetBelt: 0xff7733,
    sunsetStrength: 0.64,
    sunIntensity: 2.35,
    hemiSky: 0xffcfa3,
    hemiGround: 0x453038,
    hemiIntensity: 0.82,
    envIntensity: 0.38,
    exposure: 1.04,
    nightFactor: 0.34,
  },
  {
    hour: 8.5,
    topSky: 0x2d74cf,
    midSky: 0x6ab3f2,
    sky: 0xbce2ff,
    cloud: 0xffffff,
    fog: 0xb5dbf8,
    sunColor: 0xfff3d6,
    sunsetBelt: 0xffd296,
    sunsetStrength: 0.04,
    sunIntensity: 3.15,
    hemiSky: 0xc2e2ff,
    hemiGround: 0x5c5345,
    hemiIntensity: 1.05,
    envIntensity: 0.55,
    exposure: 1.02,
    nightFactor: 0.0,
  },
  {
    hour: 12.5,
    topSky: 0x1e60cc,
    midSky: 0x54a2f0,
    sky: 0xbce4ff,
    cloud: 0xffffff,
    fog: 0xb7dff9,
    sunColor: 0xfff7e3,
    sunsetBelt: 0xffffff,
    sunsetStrength: 0.0,
    sunIntensity: 3.3,
    hemiSky: 0xd4ecff,
    hemiGround: 0x685f52,
    hemiIntensity: 1.12,
    envIntensity: 0.58,
    exposure: 1.0,
    nightFactor: 0.0,
  },
  {
    hour: 16.0,
    topSky: 0x2a60bd,
    midSky: 0x74a3db,
    sky: 0xdce4ee,
    cloud: 0xfcf6ed,
    fog: 0xcbd9eb,
    sunColor: 0xffe4b8,
    sunsetBelt: 0xffb366,
    sunsetStrength: 0.14,
    sunIntensity: 3.05,
    hemiSky: 0xd4e2f4,
    hemiGround: 0x5c5145,
    hemiIntensity: 1.0,
    envIntensity: 0.52,
    exposure: 1.02,
    nightFactor: 0.04,
  },
  {
    hour: 17.65,
    topSky: 0x3a428c,
    midSky: 0xe87b42,
    sky: 0xff9d3b,
    cloud: 0xffcca3,
    fog: 0xe89056,
    sunColor: 0xffa647,
    sunsetBelt: 0xff6e24,
    sunsetStrength: 0.72,
    sunIntensity: 2.75,
    hemiSky: 0xffc696,
    hemiGround: 0x4d2f34,
    hemiIntensity: 0.88,
    envIntensity: 0.44,
    exposure: 1.03,
    nightFactor: 0.28,
  },
  {
    hour: 18.55,
    topSky: 0x1c144a,
    midSky: 0x732d8c,
    sky: 0xcb4f85,
    cloud: 0x995294,
    fog: 0x5f2d6d,
    sunColor: 0xf07898,
    sunsetBelt: 0xb83eb5,
    sunsetStrength: 0.58,
    sunIntensity: 1.15,
    hemiSky: 0x8d5299,
    hemiGround: 0x281c36,
    hemiIntensity: 0.68,
    envIntensity: 0.28,
    exposure: 1.07,
    nightFactor: 0.76,
  },
  {
    hour: 19.35,
    topSky: 0x0e0c2b,
    midSky: 0x2b1d54,
    sky: 0x4b2b6e,
    cloud: 0x473668,
    fog: 0x241b45,
    sunColor: 0x9aa8ff,
    sunsetBelt: 0x6d359c,
    sunsetStrength: 0.24,
    sunIntensity: 0.88,
    hemiSky: 0x4f4882,
    hemiGround: 0x191729,
    hemiIntensity: 0.56,
    envIntensity: 0.21,
    exposure: 1.1,
    nightFactor: 0.94,
  },
  {
    hour: 22.0,
    topSky: 0x050816,
    midSky: 0x0e1432,
    sky: 0x181f45,
    cloud: 0x262f54,
    fog: 0x111834,
    sunColor: 0x8fa8e6,
    sunsetBelt: 0x262d54,
    sunsetStrength: 0.0,
    sunIntensity: 0.82,
    hemiSky: 0x2d3f6b,
    hemiGround: 0x10131d,
    hemiIntensity: 0.48,
    envIntensity: 0.16,
    exposure: 1.12,
    nightFactor: 1.0,
  },
];

const TIME_PRESETS = [
  { name: 'Morning Blue', hour: 8.5 },
  { name: 'Midday Blue', hour: 12.5 },
  { name: 'Sunset Orange', hour: 17.65 },
  { name: 'Purple Twilight', hour: 18.55 },
  { name: 'Thane Night', hour: 22.0 },
];

export class ThaneWorld {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.colliders = []; // { minX, maxX, minZ, maxZ, minY, maxY, tag }
    this.roads = []; // minimap / traffic metadata
    this.lakes = []; // minimap lake rectangles
    this.speedBumps = []; // physical raised speed breakers sampled by wheel suspension
    this.propObstacles = []; // ground-level trees and lamp poles avoided by sidewalk crowd steering
    this.districtLabels = [
      { name: 'BRAHMAND', x: 0, z: 22 },
      { name: 'GHODBUNDER RD', x: -12, z: -100 },
      { name: 'HIRANANDANI', x: 162, z: -175 },
      { name: 'UPVAN LAKE', x: -170, z: -176 },
      { name: 'TALAO PALI', x: 186, z: 32 },
      { name: 'THANE STN', x: 186, z: -42 },
    ];
    this.nightMaterials = [];
    this.streetLampBulbs = [];
    this.windowMaterials = [];
    this.garageSpotLights = [];

    // Canonical single-scalar timeOfDay (hours 0..24) controlling solar arc, shadows & sky palette
    this.timeHours = 8.5;
    this.autoCycle = true;
    this.cycleSpeed = 0.045; // hours per real second (~9 min full day-night cycle)
    this.nightFactor = 0;
    this.shadowStretch = 1.0;

    this._setupEnvironment();
    this._setupLights();
    this.atmosphere = new AtmosphereSystem(scene);
    this._createTextures();
    this._buildTerrainAndRoads();
    this._buildGhodbunderFlyover();
    this._buildBrahmandChowk();
    this._buildSafeHouseAndGarage();
    this._buildBrahmandTowers();
    this._buildStreetFurnitureAndSigns();
    this._buildTreesAndHills();
    this._buildPhase2Districts();
    this._applyLighting(this.timeHours);
  }

  get timeOfDay() {
    return this.timeHours;
  }

  set timeOfDay(h) {
    this.setTimeOfDay(h);
  }

  setTimeOfDay(h) {
    const val = Number.isFinite(h) ? h : 0;
    this.timeHours = ((val % 24) + 24) % 24;
    this._applyLighting(this.timeHours);
    return this.timeHours;
  }

  _setupEnvironment() {
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    // Step 2: Custom Thane City color-bounce PMREM probe + shadowless bounce fill rig
    this.gi = new GlobalIlluminationSystem(this.scene, this.renderer);

    this.scene.background = new THREE.Color(0x89c2f0);
    this.scene.fog = new THREE.FogExp2(0xaad2f2, 0.0024);
  }

  _setupLights() {
    this.hemiLight = new THREE.HemisphereLight(0xc2e2ff, 0x5c5345, 1.05);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff3d6, 3.1);
    this.sunLight.position.set(70, 88, 55);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    const cam = this.sunLight.shadow.camera;
    cam.near = 10;
    cam.far = 380;
    cam.left = -118;
    cam.right = 118;
    cam.top = 118;
    cam.bottom = -118;
    this.sunLight.shadow.bias = -0.00055;
    this.sunLight.shadow.normalBias = 0.05;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);
    this._sunOffset = new THREE.Vector3(70, 88, 55);
    this._visualSunDir = new THREE.Vector3(0.6, 0.55, 0.36).normalize();

    // Subtle warm fill at Brahmand Chowk monument (no shadow cost)
    this.chowkLight = new THREE.PointLight(0xffcb78, 0, 36, 1.4);
    this.chowkLight.position.set(0, 7.5, 0);
    this.scene.add(this.chowkLight);

    // Warm light inside the Safe House Garage bay
    const garageLight = new THREE.PointLight(0xffd27d, 8, 22, 1.4);
    garageLight.position.set(17, 4.2, 24);
    this.scene.add(garageLight);
    this.garageSpotLights.push(garageLight);
  }

  _createTextures() {
    // Asphalt road texture with fine subtle grain
    this.asphaltTex = makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#303642';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 6500; i++) {
          const x = Math.random() * w;
          const y = Math.random() * h;
          const v = 42 + Math.floor(Math.random() * 14);
          ctx.fillStyle = `rgb(${v},${v + 3},${v + 8})`;
          ctx.fillRect(x, y, 1, 1);
        }
      },
      { repeat: [4, 4] }
    );

    // Footpath concrete paver blocks
    this.paverTex = makeCanvasTexture(
      128,
      128,
      (ctx, w, h) => {
        ctx.fillStyle = '#b7b0a4';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#90887c';
        ctx.lineWidth = 2;
        for (let y = 0; y < h; y += 32) {
          const off = (y / 32) % 2 === 0 ? 0 : 16;
          for (let x = -16; x < w + 16; x += 32) {
            ctx.fillStyle = (x + y) % 64 === 0 ? '#bdb6a9' : '#aca498';
            ctx.fillRect(x + off + 1, y + 1, 30, 30);
            ctx.strokeRect(x + off, y, 32, 32);
          }
        }
      },
      { repeat: [12, 12] }
    );

    // Lush suburban ground grass
    this.grassTex = makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#4e7d43';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 2400; i++) {
          const x = Math.random() * w;
          const y = Math.random() * h;
          const g = 105 + Math.floor(Math.random() * 48);
          ctx.fillStyle = `rgb(${64 + Math.floor(Math.random() * 28)},${g},${52 + Math.floor(Math.random() * 20)})`;
          ctx.fillRect(x, y, 3, 3);
        }
      },
      { repeat: [36, 36] }
    );

    // Building facade texture factory (cached by key so towers share textures & materials!)
    this._facadeCache = new Map();
    this._createFacadePair = (baseHex, accentHex, cols, rows, isGlass = false) => {
      const key = `${baseHex}|${accentHex}|${cols}|${rows}|${isGlass ? 1 : 0}`;
      if (this._facadeCache.has(key)) {
        return this._facadeCache.get(key);
      }
      const colorMap = makeCanvasTexture(256, 256, (ctx, w, h) => {
        ctx.fillStyle = baseHex;
        ctx.fillRect(0, 0, w, h);
        // Horizontal floor ledges (typical Thane residential balconies)
        const cw = w / cols;
        const rh = h / rows;
        for (let r = 0; r < rows; r++) {
          ctx.fillStyle = accentHex;
          ctx.fillRect(0, r * rh + rh - 5, w, 5);
          for (let c = 0; c < cols; c++) {
            const padX = isGlass ? 2 : 7;
            const padY = isGlass ? 3 : 8;
            ctx.fillStyle = isGlass ? '#2e5979' : '#26394d';
            ctx.fillRect(c * cw + padX, r * rh + padY, cw - padX * 2, rh - padY * 2 - 4);
            // Window glare highlight
            ctx.fillStyle = isGlass ? 'rgba(170,225,255,0.28)' : 'rgba(180,215,245,0.18)';
            ctx.fillRect(c * cw + padX + 2, r * rh + padY + 2, (cw - padX * 2) * 0.42, (rh - padY * 2 - 4) * 0.35);
            // Balcony rail on residential towers
            if (!isGlass) {
              ctx.fillStyle = '#ddd6ca';
              ctx.fillRect(c * cw + padX - 2, r * rh + rh - 12, cw - padX * 2 + 4, 4);
            }
          }
        }
      });

      const emissiveMap = makeCanvasTexture(256, 256, (ctx, w, h) => {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, w, h);
        const cw = w / cols;
        const rh = h / rows;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            // Deterministic lit-window scatter so buildings sparkle organically at night
            const hash = Math.sin((r * 13.7 + c * 31.3) * 12.9898) * 43758.5453;
            const frac = hash - Math.floor(hash);
            if (frac > 0.36) {
              const padX = isGlass ? 3 : 8;
              const padY = isGlass ? 4 : 9;
              ctx.fillStyle = frac > 0.7 ? '#ffd68c' : '#9ed4ff';
              ctx.fillRect(c * cw + padX, r * rh + padY, cw - padX * 2, rh - padY * 2 - 5);
            }
          }
        }
      });

      const mat = new THREE.MeshStandardMaterial({
        map: colorMap,
        emissiveMap,
        emissive: 0xffffff,
        emissiveIntensity: 0.0,
        roughness: isGlass ? 0.25 : 0.72,
        metalness: isGlass ? 0.55 : 0.06,
      });
      this.windowMaterials.push(mat);
      const pair = { colorMap, emissiveMap, mat };
      this._facadeCache.set(key, pair);
      return pair;
    };

    // Overhead signboard texture helper
    this._makeSignTexture = (lines, bg = '#0f6a3b', fg = '#ffffff', border = '#f8fafc') =>
      makeCanvasTexture(512, 128, (ctx, w, h) => {
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = border;
        ctx.lineWidth = 8;
        ctx.strokeRect(8, 8, w - 16, h - 16);
        ctx.fillStyle = fg;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (lines.length === 1) {
          ctx.font = 'bold 48px "Segoe UI", system-ui, sans-serif';
          ctx.fillText(lines[0], w / 2, h / 2 + 2);
        } else {
          ctx.font = 'bold 34px "Segoe UI", system-ui, sans-serif';
          ctx.fillText(lines[0], w / 2, h * 0.36);
          ctx.font = 'bold 24px "Segoe UI", system-ui, sans-serif';
          ctx.fillStyle = '#fde68a';
          ctx.fillText(lines[1], w / 2, h * 0.72);
        }
      });
  }

  _addCollider(minX, maxX, minZ, maxZ, minY = 0, maxY = 100, tag = 'solid') {
    this.colliders.push({ minX, maxX, minZ, maxZ, minY, maxY, tag });
  }

  _buildTerrainAndRoads() {
    // Base grass terrain
    const groundMat = new THREE.MeshStandardMaterial({
      map: this.grassTex,
      roughness: 0.96,
      metalness: 0.0,
    });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(760, 760), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.04;
    ground.receiveShadow = true;
    this.scene.add(ground);

    const asphaltMat = new THREE.MeshStandardMaterial({
      map: this.asphaltTex,
      roughness: 0.88,
      metalness: 0.05,
    });
    const sidewalkMat = new THREE.MeshStandardMaterial({
      map: this.paverTex,
      roughness: 0.92,
      metalness: 0.0,
    });
    const stripeWhite = new THREE.MeshBasicMaterial({ color: 0xeff2f7 });
    const stripeAmber = new THREE.MeshBasicMaterial({ color: 0xf4b63d });

    const addRoad = (x, z, w, d, label = 'road', isHighway = false) => {
      // Footpath apron slightly wider and raised
      if (!isHighway) {
        const apron = new THREE.Mesh(new THREE.BoxGeometry(w + 6.5, 0.14, d + 6.5), sidewalkMat);
        apron.position.set(x, -0.06, z);
        apron.receiveShadow = true;
        this.scene.add(apron);
      }
      const roadTex = this.asphaltTex.clone();
      roadTex.needsUpdate = true;
      roadTex.repeat.set(Math.max(1, w / 10), Math.max(1, d / 10));
      const rMat = new THREE.MeshStandardMaterial({
        map: roadTex,
        roughness: 0.86,
        metalness: 0.04,
      });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), rMat);
      mesh.position.set(x, 0, z);
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      this.roads.push({ x, z, w, d, label, isHighway });
    };

    // 1. Ghodbunder Road (6-lane E–W highway at z = -100)
    const gbApron = new THREE.Mesh(new THREE.BoxGeometry(480, 0.14, 48), sidewalkMat);
    gbApron.position.set(0, -0.06, -100);
    gbApron.receiveShadow = true;
    this.scene.add(gbApron);
    addRoad(0, -100, 480, 36, 'Ghodbunder Road', true);

    // Ghodbunder median jersey barrier (leave breaks at x = 0 junction and flyover ramps)
    const medianMat = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.88 });
    const addMedianSeg = (x1, x2) => {
      const len = x2 - x1;
      const cx = (x1 + x2) * 0.5;
      const curb = new THREE.Mesh(new THREE.BoxGeometry(len, 0.65, 2.2), medianMat);
      curb.position.set(cx, 0.32, -100);
      curb.castShadow = true;
      curb.receiveShadow = true;
      this.scene.add(curb);
      this._addCollider(x1, x2, -101.2, -98.8, 0, 1.5, 'median');
    };
    addMedianSeg(-174, -116);
    addMedianSeg(116, 140);
    addMedianSeg(168, 178);

    // Highway lane markings batched into a single InstancedMesh (1 draw call vs 148!)
    const dashGeo = new THREE.PlaneGeometry(5.5, 0.24);
    dashGeo.rotateX(-Math.PI / 2);
    const dashXs = [];
    for (let x = -215; x <= 215; x += 12) dashXs.push(x);
    const dashLanes = [-112, -106, -94, -88];
    const dashIM = new THREE.InstancedMesh(dashGeo, stripeWhite, dashXs.length * dashLanes.length);
    const dDummy = new THREE.Object3D();
    let dIdx = 0;
    for (const x of dashXs) {
      for (const lz of dashLanes) {
        dDummy.position.set(x, 0.04, lz);
        dDummy.updateMatrix();
        dashIM.setMatrixAt(dIdx++, dDummy.matrix);
      }
    }
    dashIM.instanceMatrix.needsUpdate = true;
    this.scene.add(dashIM);
    // Edge shoulder stripes
    for (const lz of [-117.2, -82.8]) {
      const edge = new THREE.Mesh(new THREE.PlaneGeometry(460, 0.28), stripeAmber);
      edge.rotation.x = -Math.PI / 2;
      edge.position.set(0, 0.04, lz);
      this.scene.add(edge);
    }

    // 2. Brahmand Main Avenue (N-S connector)
    addRoad(0, 8, 16, 178, 'Brahmand Main Ave');
    for (let z = -76; z <= 90; z += 9) {
      if (Math.abs(z) < 23) continue; // skip chowk center
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 4.4), stripeAmber);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(0, 0.04, z);
      this.scene.add(dash);
    }

    // Zebra crossing near Ghodbunder junction
    for (let i = -3; i <= 3; i++) {
      const zebra = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 3.8), stripeWhite);
      zebra.rotation.x = -Math.PI / 2;
      zebra.position.set(i * 2.1, 0.045, -79);
      this.scene.add(zebra);
    }

    // 3. Brahmand Cross Lane (E-W through Chowk)
    addRoad(0, 0, 180, 12, 'Brahmand Cross Lane');

    // 4. South Loop Lane
    addRoad(0, 56, 146, 12, 'Brahmand South Loop');

    // 5. West & East Vertical Service Lanes
    addRoad(-68, -10, 10, 144, 'Brahmand West Lane');
    addRoad(68, -10, 10, 144, 'Brahmand East Lane');

    // Safe House Driveway pad connecting East side of Main Ave to Garage
    const drive = new THREE.Mesh(new THREE.BoxGeometry(16, 0.07, 15), asphaltMat);
    drive.position.set(13, 0.0, 24);
    drive.receiveShadow = true;
    this.scene.add(drive);

    // Physical yellow-and-black Thane speed breakers (excites vehicle spring suspension!)
    const bumpTex = makeCanvasTexture(128, 32, (ctx, w, h) => {
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#f5b93a' : '#1e293b';
        ctx.fillRect((i * w) / 8, 0, w / 8, h);
      }
    });
    const bumpMat = new THREE.MeshStandardMaterial({ map: bumpTex, roughness: 0.72, metalness: 0.05 });
    const addSpeedBump = (x, z, width, alongZ = false, height = 0.14, halfSpan = 0.95) => {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(halfSpan, halfSpan, width, 14, 1, false, 0, Math.PI), bumpMat);
      mesh.rotation.order = 'YXZ';
      if (alongZ) {
        mesh.rotation.set(0, Math.PI / 2, Math.PI / 2);
      } else {
        mesh.rotation.set(0, 0, Math.PI / 2);
      }
      mesh.scale.set(height / halfSpan, 1, 1);
      mesh.position.set(x, 0.01, z);
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      this.speedBumps.push({ x, z, halfWidth: width * 0.5, alongZ, height, halfSpan });
    };
    addSpeedBump(0, -34, 14.5, false); // Brahmand Main Ave North of Chowk
    addSpeedBump(0, 38, 14.5, false);  // Brahmand Main Ave South near Safe House
    addSpeedBump(0, -68, 14.5, false); // Approaching Ghodbunder Rd junction
    addSpeedBump(-36, 0, 10.5, true);  // Brahmand West Cross Lane

    // Subtle yellow boundary chevron boards at edges of playable map
    const railMat = new THREE.MeshStandardMaterial({ color: 0xf4b63d, roughness: 0.6, metalness: 0.2 });
    const postMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 });
    const addEdgeBarrier = (x, z, len, alongX) => {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(alongX ? len : 0.6, 0.7, alongX ? 0.6 : len),
        railMat
      );
      mesh.position.set(x, 0.7, z);
      this.scene.add(mesh);
      for (let t = -len / 2 + 2; t <= len / 2 - 2; t += 8) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.9, 0.25), postMat);
        post.position.set(alongX ? x + t : x, 0.45, alongX ? z : z + t);
        this.scene.add(post);
      }
    };
    addEdgeBarrier(-206, -100, 38, false);
    addEdgeBarrier(206, -100, 38, false);
    addEdgeBarrier(0, 96, 18, true);
  }

  _buildGhodbunderFlyover() {
    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0xc9ccd1,
      roughness: 0.9,
      metalness: 0.02,
    });
    const deckAsphaltMat = new THREE.MeshStandardMaterial({
      map: this.asphaltTex,
      roughness: 0.85,
      metalness: 0.04,
    });
    const railMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.65,
      metalness: 0.15,
    });
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xf5b93a });

    const hw = FLYOVER.halfWidth;
    const h = FLYOVER.height;
    const zc = FLYOVER.centerZ;
    const flatLen = FLYOVER.flatHalfLen * 2;
    const rampLen = FLYOVER.rampEnd - FLYOVER.flatHalfLen;
    const slopeAngle = Math.atan2(h, rampLen);
    const slopeHyp = Math.hypot(rampLen, h);

    // Center flat deck
    const flatDeck = new THREE.Mesh(new THREE.BoxGeometry(flatLen, 1.1, hw * 2), concreteMat);
    flatDeck.position.set(0, h - 0.55, zc);
    flatDeck.castShadow = true;
    flatDeck.receiveShadow = true;
    this.scene.add(flatDeck);

    const flatRoad = new THREE.Mesh(new THREE.PlaneGeometry(flatLen, hw * 2 - 1.2), deckAsphaltMat);
    flatRoad.rotation.x = -Math.PI / 2;
    flatRoad.position.set(0, h + 0.02, zc);
    flatRoad.receiveShadow = true;
    this.scene.add(flatRoad);

    // Yellow dashed center divider on flat deck
    for (let x = -42; x <= 42; x += 8) {
      const d = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 0.25), stripeMat);
      d.rotation.x = -Math.PI / 2;
      d.position.set(x, h + 0.04, zc);
      this.scene.add(d);
    }

    // Flat side guardrails (collidable ONLY while elevated on flyover!)
    for (const side of [-1, 1]) {
      const gz = zc + side * (hw - 0.35);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(flatLen, 1.15, 0.55), railMat);
      rail.position.set(0, h + 0.57, gz);
      rail.castShadow = true;
      rail.receiveShadow = true;
      this.scene.add(rail);
      this._addCollider(-FLYOVER.flatHalfLen, FLYOVER.flatHalfLen, gz - 0.4, gz + 0.4, h - 0.8, h + 2.5, 'flyover_rail');
    }

    // West & East sloped ramps with smooth concrete fill wedges underneath
    for (const dir of [-1, 1]) {
      const startX = dir * FLYOVER.flatHalfLen;
      const endX = dir * FLYOVER.rampEnd;
      const midX = (startX + endX) * 0.5;
      const midY = h * 0.5;

      const rampGroup = new THREE.Group();
      rampGroup.position.set(midX, midY, zc);
      rampGroup.rotation.z = dir === -1 ? slopeAngle : -slopeAngle;

      const rampSlab = new THREE.Mesh(new THREE.BoxGeometry(slopeHyp, 0.9, hw * 2), concreteMat);
      rampSlab.position.y = -0.45;
      rampSlab.castShadow = true;
      rampSlab.receiveShadow = true;
      rampGroup.add(rampSlab);

      const rampRoad = new THREE.Mesh(new THREE.PlaneGeometry(slopeHyp, hw * 2 - 1.2), deckAsphaltMat);
      rampRoad.rotation.x = -Math.PI / 2;
      rampRoad.position.y = 0.02;
      rampRoad.receiveShadow = true;
      rampGroup.add(rampRoad);

      // Sloped yellow center stripe
      for (let t = -slopeHyp * 0.42; t <= slopeHyp * 0.42; t += 8.5) {
        const sd = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 0.25), stripeMat);
        sd.rotation.x = -Math.PI / 2;
        sd.position.set(t, 0.04, 0);
        rampGroup.add(sd);
      }

      // Sloped guardrails
      for (const side of [-1, 1]) {
        const sr = new THREE.Mesh(new THREE.BoxGeometry(slopeHyp, 1.05, 0.5), railMat);
        sr.position.set(0, 0.52, side * (hw - 0.35));
        sr.castShadow = true;
        rampGroup.add(sr);
      }
      this.scene.add(rampGroup);

      // Exact triangular concrete fill wall underneath the sloped ramp (never pokes through road!)
      const triShape = new THREE.Shape();
      if (dir === -1) {
        triShape.moveTo(0, 0);
        triShape.lineTo(rampLen, 0);
        triShape.lineTo(rampLen, h - 0.55);
        triShape.closePath();
      } else {
        triShape.moveTo(0, 0);
        triShape.lineTo(rampLen, 0);
        triShape.lineTo(0, h - 0.55);
        triShape.closePath();
      }
      const wedgeGeo = new THREE.ExtrudeGeometry(triShape, {
        depth: hw * 2 - 0.8,
        bevelEnabled: false,
      });
      const wedge = new THREE.Mesh(wedgeGeo, concreteMat);
      wedge.position.set(dir === -1 ? endX : startX, 0, zc - (hw - 0.4));
      wedge.castShadow = true;
      wedge.receiveShadow = true;
      this.scene.add(wedge);

      // Segmented height-aware guardrails along the ramp edges
      for (let i = 0; i < 6; i++) {
        const rx1 = Math.min(startX, endX) + (i / 6) * rampLen;
        const rx2 = Math.min(startX, endX) + ((i + 1) / 6) * rampLen;
        const ry = getFlyoverDeckHeight((rx1 + rx2) * 0.5);
        for (const side of [-1, 1]) {
          const gz = zc + side * (hw - 0.35);
          this._addCollider(rx1, rx2, gz - 0.35, gz + 0.35, ry - 0.9, ry + 2.4, 'flyover_rail');
        }
      }

      // Overhead flyover light poles along the deck edges
      for (let px = -40; px <= 40; px += 20) {
        if (dir === -1) {
          this._addStreetLamp(px, zc - hw + 0.4, h, 0, true);
          this._addStreetLamp(px, zc + hw - 0.4, h, Math.PI, true);
        }
      }
    }

    // Concrete piers supporting flat deck (keep x=0 open for Brahmand Ave!)
    for (const px of [-46, -24, 24, 46]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.8, h - 0.8, 12), concreteMat);
      pillar.position.set(px, (h - 0.8) * 0.5, zc);
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      this.scene.add(pillar);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.1, hw * 1.4), concreteMat);
      cap.position.set(px, h - 1.35, zc);
      cap.castShadow = true;
      this.scene.add(cap);
      this._addCollider(px - 1.8, px + 1.8, zc - 1.8, zc + 1.8, 0, h - 0.8, 'flyover_pier');
    }

    // Overhead green Highway Gantries at both ends of Ghodbunder Flyover
    this._addHighwayGantry(-118, zc, ['← GHODBUNDER RD  |  HIRANANDANI', '↑ FLYOVER   •   THANE WEST']);
    this._addHighwayGantry(118, zc, ['THANE STATION  |  TALAO PALI →', '↑ FLYOVER   •   MH 04']);
  }

  _addHighwayGantry(x, z, lines) {
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.65, roughness: 0.4 });
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    for (const side of [-1, 1]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 10.5, 10), steelMat);
      col.position.set(0, 5.25, side * 19.5);
      col.castShadow = true;
      g.add(col);
    }
    const truss = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.9, 40), steelMat);
    truss.position.set(0, 10.2, 0);
    g.add(truss);

    const signTex = this._makeSignTexture(lines);
    const signMat = new THREE.MeshStandardMaterial({
      map: signTex,
      roughness: 0.45,
      emissive: 0x0a2e1a,
      emissiveMap: signTex,
      emissiveIntensity: 0.2,
    });
    this.nightMaterials.push({ mat: signMat, day: 0.08, night: 0.65 });

    const board = new THREE.Mesh(new THREE.BoxGeometry(0.4, 3.6, 15), signMat);
    board.position.set(0, 10.2, 0);
    g.add(board);
    // Rotate sign board to face along X axis (drivers approaching east/west)
    board.rotation.y = Math.PI / 2;
    board.scale.set(1, 1, 1);
    // Fix orientation cleanly: plane faces +/-X
    board.rotation.y = 0;
    const planeGeo = new THREE.PlaneGeometry(15, 3.6);
    const f1 = new THREE.Mesh(planeGeo, signMat);
    f1.position.set(0.24, 10.2, 0);
    f1.rotation.y = Math.PI / 2;
    g.add(f1);
    const f2 = new THREE.Mesh(planeGeo, signMat);
    f2.position.set(-0.24, 10.2, 0);
    f2.rotation.y = -Math.PI / 2;
    g.add(f2);
    this.scene.add(g);
  }

  _buildBrahmandChowk() {
    // Roundabout outer asphalt disk
    const ringMat = new THREE.MeshStandardMaterial({
      map: this.asphaltTex,
      roughness: 0.86,
      metalness: 0.04,
    });
    const outer = new THREE.Mesh(new THREE.CylinderGeometry(23.5, 23.5, 0.07, 40), ringMat);
    outer.position.set(0, 0.005, 0);
    outer.receiveShadow = true;
    this.scene.add(outer);

    // Painted roundabout ring markings
    const mark = new THREE.Mesh(
      new THREE.RingGeometry(16.0, 16.35, 48),
      new THREE.MeshBasicMaterial({ color: 0xf4b63d, side: THREE.DoubleSide })
    );
    mark.rotation.x = -Math.PI / 2;
    mark.position.set(0, 0.055, 0);
    this.scene.add(mark);

    // Central raised landscaped island
    const curbMat = new THREE.MeshStandardMaterial({ color: 0xd9a066, roughness: 0.82 });
    const islandCurb = new THREE.Mesh(new THREE.CylinderGeometry(8.8, 9.2, 0.65, 32), curbMat);
    islandCurb.position.set(0, 0.32, 0);
    islandCurb.castShadow = true;
    islandCurb.receiveShadow = true;
    this.scene.add(islandCurb);

    const lawn = new THREE.Mesh(
      new THREE.CylinderGeometry(8.0, 8.0, 0.12, 32),
      new THREE.MeshStandardMaterial({ map: this.grassTex, roughness: 0.94 })
    );
    lawn.position.set(0, 0.64, 0);
    lawn.receiveShadow = true;
    this.scene.add(lawn);

    // Brahmand Heritage Clock Monument
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xe6dac7, roughness: 0.78 });
    const accentMat = new THREE.MeshStandardMaterial({ color: 0xc26d38, roughness: 0.65 });
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.3, 4.4), stoneMat);
    plinth.position.set(0, 1.25, 0);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    this.scene.add(plinth);

    const shaft = new THREE.Mesh(new THREE.BoxGeometry(2.5, 5.2, 2.5), stoneMat);
    shaft.position.set(0, 4.4, 0);
    shaft.castShadow = true;
    this.scene.add(shaft);

    const crown = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.65, 3.2), accentMat);
    crown.position.set(0, 7.15, 0);
    crown.castShadow = true;
    this.scene.add(crown);

    const dome = new THREE.Mesh(new THREE.ConeGeometry(1.85, 2.2, 8), accentMat);
    dome.position.set(0, 8.55, 0);
    dome.castShadow = true;
    this.scene.add(dome);

    // Glowing amber clock faces & finial with crisp clock dial hands
    const clockDialTex = makeCanvasTexture(128, 128, (ctx, w, h) => {
      const c = w / 2;
      ctx.fillStyle = '#fff9e6';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#7c3a21';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(c, c, 58, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#1e293b';
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2;
        ctx.lineWidth = i % 3 === 0 ? 5 : 2.5;
        ctx.beginPath();
        ctx.moveTo(c + Math.cos(ang) * 42, c + Math.sin(ang) * 42);
        ctx.lineTo(c + Math.cos(ang) * 52, c + Math.sin(ang) * 52);
        ctx.stroke();
      }
      // Clock hands
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(c, c);
      ctx.lineTo(c, c - 30);
      ctx.stroke();
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(c, c);
      ctx.lineTo(c + 26, c + 10);
      ctx.stroke();
    });
    const clockMat = new THREE.MeshStandardMaterial({
      map: clockDialTex,
      emissiveMap: clockDialTex,
      emissive: 0xffd27a,
      emissiveIntensity: 0.35,
      roughness: 0.3,
    });
    this.nightMaterials.push({ mat: clockMat, day: 0.12, night: 1.15 });
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const face = new THREE.Mesh(new THREE.CircleGeometry(0.82, 24), clockMat);
      face.position.set(Math.sin(a) * 1.28, 5.65, Math.cos(a) * 1.28);
      face.rotation.y = a;
      this.scene.add(face);
    }

    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 12), clockMat);
    finial.position.set(0, 9.75, 0);
    this.scene.add(finial);

    // 4 ornamental sign plaques facing each road
    const chowkSign = this._makeSignTexture(['BRAHMAND CHOWK'], '#8f3a1e', '#fff7ed', '#f5b93a');
    const cMat = new THREE.MeshStandardMaterial({ map: chowkSign, roughness: 0.5 });
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const pl = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.85, 0.12), cMat);
      pl.position.set(Math.sin(a) * 1.42, 2.75, Math.cos(a) * 1.42);
      pl.rotation.y = a;
      this.scene.add(pl);
    }

    // Collide with the whole central island curb cleanly (approximate cylinder with box)
    this._addCollider(-8.4, 8.4, -8.4, 8.4, 0, 12, 'chowk_island');

    // Ring of small flowering bushes around the monument
    const bushColors = [0x3d8b40, 0x2e7d32, 0xe85d75, 0xf59e0b];
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const r = 6.1;
      const bush = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.85 + (i % 2) * 0.2, 0),
        new THREE.MeshStandardMaterial({ color: bushColors[i % bushColors.length], roughness: 0.85 })
      );
      bush.position.set(Math.cos(ang) * r, 1.05, Math.sin(ang) * r);
      bush.castShadow = true;
      this.scene.add(bush);
    }
  }

  _buildSafeHouseAndGarage() {
    // Player's Brahmand Safe House & open Garage bay (x: 19..34, z: 16..32)
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xf1e7d8, roughness: 0.82 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.25 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x7c3a21, roughness: 0.75 });
    const bayFloorMat = new THREE.MeshStandardMaterial({ color: 0x3b4252, roughness: 0.72, metalness: 0.1 });
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0xffd56a,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.4,
      roughness: 0.25,
    });
    this.nightMaterials.push({ mat: glowMat, day: 0.9, night: 2.0 });

    // Garage floor pad
    const floor = new THREE.Mesh(new THREE.BoxGeometry(11, 0.12, 11.5), bayFloorMat);
    floor.position.set(22, 0.04, 24);
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Back wall & side walls of garage (open facing West toward Main Ave!)
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(0.8, 5.2, 11.5), wallMat);
    backWall.position.set(27.2, 2.6, 24);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    this.scene.add(backWall);

    const northWall = new THREE.Mesh(new THREE.BoxGeometry(11, 5.2, 0.8), wallMat);
    northWall.position.set(22, 2.6, 18.6);
    northWall.castShadow = true;
    northWall.receiveShadow = true;
    this.scene.add(northWall);

    const southWall = new THREE.Mesh(new THREE.BoxGeometry(11, 5.2, 0.8), wallMat);
    southWall.position.set(22, 2.6, 29.4);
    southWall.castShadow = true;
    southWall.receiveShadow = true;
    this.scene.add(southWall);

    // Upper floor safe house residence
    const upper = new THREE.Mesh(new THREE.BoxGeometry(12.2, 4.4, 12.6), wallMat);
    upper.position.set(22.2, 7.4, 24);
    upper.castShadow = true;
    upper.receiveShadow = true;
    this.scene.add(upper);

    // Sloped terracotta awning & trim
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(12.8, 0.55, 13.0), trimMat);
    fascia.position.set(22.0, 5.25, 24);
    fascia.castShadow = true;
    this.scene.add(fascia);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(13.2, 0.65, 13.4), roofMat);
    roof.position.set(22.2, 9.85, 24);
    roof.castShadow = true;
    this.scene.add(roof);

    // Glowing garage bay arch strip
    const archTop = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.25, 10.0), glowMat);
    archTop.position.set(16.6, 4.85, 24);
    this.scene.add(archTop);

    // Safe House sign board above garage
    const signTex = this._makeSignTexture(['BRAHMAND GARAGE', 'SAFE HOUSE  ·  UPGRADES'], '#1e293b', '#f8fafc', '#f5b93a');
    const signMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(9.6, 2.1),
      new THREE.MeshStandardMaterial({
        map: signTex,
        emissiveMap: signTex,
        emissive: 0xffffff,
        emissiveIntensity: 0.3,
        roughness: 0.4,
      })
    );
    signMesh.position.set(16.05, 6.9, 24);
    signMesh.rotation.y = -Math.PI / 2;
    this.scene.add(signMesh);

    // Glowing driveway parking chevron strip (visual marker for home base)
    const padBorder = new THREE.Mesh(
      new THREE.RingGeometry(2.6, 2.85, 32),
      new THREE.MeshBasicMaterial({ color: 0xf5b93a, side: THREE.DoubleSide })
    );
    padBorder.rotation.x = -Math.PI / 2;
    padBorder.position.set(12, 0.06, 24);
    this.scene.add(padBorder);

    // Colliders for safe house walls (garage interior remains enterable!)
    this._addCollider(26.8, 28.0, 18.2, 29.8, 0, 10, 'safehouse_back');
    this._addCollider(16.4, 27.6, 18.1, 19.0, 0, 10, 'safehouse_n');
    this._addCollider(16.4, 27.6, 29.0, 29.9, 0, 10, 'safehouse_s');
  }

  _buildBrahmandTowers() {
    this.modularBuildings = new ModularCityBuilder(
      this.scene,
      this.nightMaterials,
      this.windowMaterials,
      (lines, bg, fg, border) => this._makeSignTexture(lines, bg, fg, border),
      this.gi
    );

    const addTower = (x, z, w, d, h, palIdx, shopFace = null, signIdx = 0) => {
      const totalH = this.modularBuildings.addResidentialBuilding(x, z, w, d, h, palIdx, shopFace, signIdx);
      this._addCollider(x - w * 0.5, x + w * 0.5, z - d * 0.5, z + d * 0.5, 0, totalH + 4, 'building');
    };

    // North-West Brahmand residential cluster (x: -55..-18, z: -64..-16)
    addTower(-29, -28, 17, 15, 25, 0, 'E', 0);
    addTower(-48, -28, 14, 15, 19, 2, 'S', 1);
    addTower(-30, -54, 19, 14, 30, 1, 'E', 2);
    addTower(-50, -54, 14, 14, 23, 3, 'N', 4);

    // North-East Brahmand residential cluster (x: 18..55, z: -64..-16)
    addTower(29, -28, 17, 15, 27, 3, 'W', 3);
    addTower(49, -28, 14, 15, 21, 5, 'S', 5);
    addTower(30, -54, 19, 14, 32, 4, 'W', 4);
    addTower(50, -54, 14, 14, 24, 6, 'N', 6);

    // South-West Brahmand cluster (x: -55..-18, z: 16..44)
    addTower(-28, 28, 16, 14, 20, 1, 'E', 1);
    addTower(-48, 28, 15, 14, 26, 4, 'N', 7);

    // South-East cluster behind Safe House
    addTower(48, 28, 16, 15, 24, 2, 'N', 3);
    addTower(28, 42, 14, 10, 17, 7, 'W', 4);

    // Outer West & East Brahmand apartment blocks
    addTower(-92, -32, 20, 18, 28, 5, 'E', 2);
    addTower(-92, 28, 18, 18, 22, 2, 'E', 5);
    addTower(-92, 60, 18, 14, 18, 3, 'N', 0);
    addTower(92, -32, 20, 18, 31, 6, 'W', 4);
    addTower(92, 28, 18, 18, 25, 4, 'W', 1);
    addTower(92, 60, 18, 14, 20, 7, 'N', 6);

    // South of South Loop Lane (z > 68)
    addTower(-34, 78, 20, 14, 21, 2, 'N', 3);
    addTower(34, 78, 20, 14, 23, 1, 'N', 7);
    addTower(0, 106, 22, 14, 18, 0, 'N', 1);

    // North side of Ghodbunder Road (modern stepped commercial towers with vertical fins)
    const addCommercialTower = (x, z, w, d, h, palIdx) => {
      const finalH = this.modularBuildings.addCommercialTower(x, z, w, d, h, palIdx);
      this._addCollider(x - w * 0.5, x + w * 0.5, z - d * 0.5, z + d * 0.5, 0, finalH + 6, 'tower');
    };

    addCommercialTower(-75, -142, 22, 18, 42, 0);
    addCommercialTower(-32, -145, 24, 18, 52, 1);
    addCommercialTower(18, -144, 20, 18, 46, 2);
    addCommercialTower(66, -142, 24, 18, 58, 3);
    addCommercialTower(118, -142, 22, 18, 48, 0);
  }

  _addStreetLamp(x, z, baseY = 0, rotY = 0, onFlyover = false) {
    if (!this._sharedPoleMat) {
      this._sharedPoleMat = new THREE.MeshStandardMaterial({ color: 0x3f4a5a, metalness: 0.6, roughness: 0.45 });
    }
    if (!this._sharedBulbMat) {
      this._sharedBulbMat = new THREE.MeshStandardMaterial({
        color: 0xfff3c4,
        emissive: 0xffc966,
        emissiveIntensity: 0.15,
        roughness: 0.2,
      });
      this.nightMaterials.push({ mat: this._sharedBulbMat, day: 0.05, night: 2.2 });
    }
    const poleMat = this._sharedPoleMat;

    const g = new THREE.Group();
    g.position.set(x, baseY, z);
    g.rotation.y = rotY;
    const h = onFlyover ? 5.2 : 6.4;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, h, 6), poleMat);
    pole.position.y = h * 0.5;
    g.add(pole);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 1.9), poleMat);
    arm.position.set(0, h, 0.85);
    g.add(arm);

    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.65), this._sharedBulbMat);
    bulb.position.set(0, h - 0.1, 1.55);
    g.add(bulb);
    this.scene.add(g);
    this.streetLampBulbs.push(bulb);
    if (!onFlyover && baseY === 0) {
      this.propObstacles.push({ x, z, r: 0.35 });
    }
  }

  _buildStreetFurnitureAndSigns() {
    // Streetlamps lining Brahmand Main Ave
    for (let z = -70; z <= 82; z += 22) {
      if (Math.abs(z) < 22) continue;
      this._addStreetLamp(-10.2, z, 0, Math.PI / 2);
      this._addStreetLamp(10.2, z, 0, -Math.PI / 2);
    }

    // Streetlamps lining Ghodbunder Road service curbs
    for (let x = -180; x <= 180; x += 28) {
      this._addStreetLamp(x, -120.5, 0, 0);
      this._addStreetLamp(x, -79.5, 0, Math.PI);
    }

    // Streetlamps ringing Brahmand Chowk (placed on the 4 diagonal corners clear of all roads!)
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      this._addStreetLamp(Math.cos(a) * 23.5, Math.sin(a) * 23.5, 0, -a - Math.PI / 2);
    }

    // Wooden benches & bollards near Chowk
    const benchMat = new THREE.MeshStandardMaterial({ color: 0x7c4a2d, roughness: 0.82 });
    const legMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, metalness: 0.5, roughness: 0.5 });
    for (const [bx, bz, ry] of [
      [-15, 19, 0.6],
      [15, -19, -2.5],
      [-15, -19, 2.5],
    ]) {
      const bg = new THREE.Group();
      bg.position.set(bx, 0, bz);
      bg.rotation.y = ry;
      const seat = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.14, 0.65), benchMat);
      seat.position.y = 0.52;
      seat.castShadow = true;
      bg.add(seat);
      const back = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.55, 0.12), benchMat);
      back.position.set(0, 0.85, -0.28);
      bg.add(back);
      for (const lx of [-0.9, 0.9]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.52, 0.55), legMat);
        leg.position.set(lx, 0.26, 0);
        bg.add(leg);
      }
      this.scene.add(bg);
    }

    // District directional signpost at Brahmand Main Ave heading North
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 4.4, 8), legMat);
    pole.position.set(10.8, 2.2, -16);
    this.scene.add(pole);
    const dirTex = this._makeSignTexture(
      ['↑ GHODBUNDER RD FLYOVER', '← UPVAN LAKE   |   HIRANANDANI →'],
      '#0f6a3b',
      '#ffffff',
      '#fde68a'
    );
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(5.8, 1.45, 0.16),
      new THREE.MeshStandardMaterial({ map: dirTex, roughness: 0.45 })
    );
    board.position.set(10.8, 4.2, -16);
    this.scene.add(board);
  }

  _buildTreesAndHills() {
    // Stylized Thane rain-trees & palms using InstancedMesh for crisp FPS
    const trunkGeo = new THREE.CylinderGeometry(0.28, 0.44, 4.4, 7);
    const crownGeo = new THREE.DodecahedronGeometry(2.7, 1);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4b34, roughness: 0.92 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x3b8038, roughness: 0.82 });

    const treeCoords = [
      // Around Brahmand Chowk & Main Ave
      [-12, -12],
      [12, -12],
      [-12, 12],
      [12, 12],
      [-11.5, 42],
      [11.5, 42],
      [-11.5, -42],
      [11.5, -42],
      [-11.5, -68],
      [11.5, -68],
      // Cross lanes & parks
      [-38, 9.5],
      [38, 9.5],
      [-38, -9.5],
      [38, -9.5],
      [-58, 14],
      [58, -14],
      [-40, 44],
      [40, 44],
      [-76, -10],
      [76, -10],
      [-76, 42],
      [76, 42],
      // Along Ghodbunder Road service verges
      [-150, -76],
      [-125, -76],
      [-85, -76],
      [-55, -76],
      [-28, -76],
      [28, -76],
      [55, -76],
      [85, -76],
      [125, -76],
      [150, -76],
      [-155, -124],
      [-110, -124],
      [-60, -124],
      [0, -124],
      [60, -124],
      [110, -124],
      [155, -124],
      // Southern green edge
      [-56, 76],
      [-18, 76],
      [18, 76],
      [56, 76],
    ];

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCoords.length);
    const crowns = new THREE.InstancedMesh(crownGeo, leafMat, treeCoords.length);
    trunks.castShadow = true;
    trunks.receiveShadow = true;
    crowns.castShadow = true;
    crowns.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    treeCoords.forEach(([tx, tz], idx) => {
      const s = 0.85 + ((idx * 37) % 10) * 0.045;
      this.propObstacles.push({ x: tx, z: tz, r: 0.65 * s });
      dummy.position.set(tx, 2.2 * s, tz);
      dummy.scale.set(s, s, s);
      dummy.rotation.set(0, idx * 1.1, 0);
      dummy.updateMatrix();
      trunks.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(tx, 5.2 * s, tz);
      dummy.scale.set(s * 1.05, s * 0.82, s * 1.05);
      dummy.updateMatrix();
      crowns.setMatrixAt(idx, dummy.matrix);

      tint.setHSL(0.28 + ((idx * 17) % 7) * 0.01, 0.42, 0.34 + ((idx * 11) % 5) * 0.03);
      crowns.setColorAt(idx, tint);
    });
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    this.scene.add(trunks, crowns);

    // Distant Yeoor Hills lush green mountain backdrop (iconic west/north Thane silhouette)
    const hillMat = new THREE.MeshStandardMaterial({ color: 0x2f5e3b, roughness: 0.96, metalness: 0 });
    const hillSpecs = [
      [-185, -225, 115, 58, 72],
      [-95, -245, 128, 74, 85],
      [15, -255, 145, 62, 76],
      [145, -295, 130, 52, 72],
      [-265, -135, 95, 55, 115],
      [-265, 10, 90, 46, 110],
    ];
    for (const [hx, hz, w, h, d] of hillSpecs) {
      const hill = new THREE.Mesh(new THREE.ConeGeometry(1, h, 9), hillMat);
      hill.position.set(hx, h * 0.42 - 3, hz);
      hill.scale.set(w * 0.72, 1, d * 0.72);
      hill.rotation.y = (hx + hz) * 0.02;
      this.scene.add(hill);
    }
  }

  _buildPhase2Districts() {
    const roadMat = new THREE.MeshStandardMaterial({
      map: this.asphaltTex,
      roughness: 0.86,
      metalness: 0.04,
    });
    const paverMat = new THREE.MeshStandardMaterial({
      map: this.paverTex,
      roughness: 0.9,
    });
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xd8cfc2, roughness: 0.82 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c4a2d, roughness: 0.85 });

    const addExtraRoad = (x, z, w, d, label) => {
      const apron = new THREE.Mesh(new THREE.BoxGeometry(w + 5.5, 0.14, d + 5.5), paverMat);
      apron.position.set(x, -0.06, z);
      apron.receiveShadow = true;
      this.scene.add(apron);
      const r = new THREE.Mesh(new THREE.BoxGeometry(w, 0.065, d), roadMat);
      r.position.set(x, 0, z);
      r.receiveShadow = true;
      this.scene.add(r);
      this.roads.push({ x, z, w, d, label, isHighway: false });
    };

    // ------------------------------------------------------------------
    // 1. UPVAN LAKE & YEOOR HILLS EDGE (NW)
    // ------------------------------------------------------------------
    addExtraRoad(-122, -162, 12, 92, 'Upvan Connector');
    addExtraRoad(-172, -132, 112, 12, 'Upvan Lakefront Rd');

    const upvanX = -172;
    const upvanZ = -178;
    const upvanW = 92;
    const upvanD = 62;
    this.atmosphere.createWaterSurface(upvanW, upvanD, upvanX, upvanZ, 0.26, 0x22a6b8, 0x0b435e);
    this.lakes.push({ x: upvanX, z: upvanZ, w: upvanW, d: upvanD, name: 'Upvan Lake' });

    // Lakeside stone promenade & collision rail so cars don't sink into the lake
    const railMat = new THREE.MeshStandardMaterial({ color: 0xe6dac7, roughness: 0.75 });
    for (const [cx, cz, cw, cd] of [
      [upvanX, upvanZ - upvanD / 2 - 1.2, upvanW + 4, 2.4],
      [upvanX, upvanZ + upvanD / 2 + 1.2, upvanW + 4, 2.4],
      [upvanX - upvanW / 2 - 1.2, upvanZ, 2.4, upvanD + 4],
      [upvanX + upvanW / 2 + 1.2, upvanZ, 2.4, upvanD + 4],
    ]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(cw, 0.6, cd), railMat);
      curb.position.set(cx, 0.28, cz);
      curb.castShadow = true;
      curb.receiveShadow = true;
      this.scene.add(curb);
      this._addCollider(cx - cw / 2, cx + cw / 2, cz - cd / 2, cz + cd / 2, 0, 2.5, 'lake_curb');
    }

    // Wooden lakeside viewing jetty extending over Upvan Lake
    const jetty = new THREE.Mesh(new THREE.BoxGeometry(10, 0.28, 16), woodMat);
    jetty.position.set(upvanX + 10, 0.56, upvanZ + upvanD / 2 - 5);
    jetty.castShadow = true;
    jetty.receiveShadow = true;
    this.scene.add(jetty);
    for (const px of [-4.2, 4.2]) {
      for (const pz of [-5, 3]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 1.8, 6), woodMat);
        post.position.set(upvanX + 10 + px, 0.75, upvanZ + upvanD / 2 - 5 + pz);
        this.scene.add(post);
      }
    }
    // Scenic lakefront lamps
    for (let lx = -212; lx <= -132; lx += 26) {
      this._addStreetLamp(lx, -142, 0, 0);
    }

    // Extra lush Yeoor Hills peak backdrop directly behind Upvan Lake
    const yeoorMat = new THREE.MeshStandardMaterial({ color: 0x265934, roughness: 0.95 });
    for (const [hx, hz, r, h] of [
      [-185, -248, 56, 72],
      [-232, -210, 48, 58],
      [-132, -252, 52, 66],
    ]) {
      const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 8), yeoorMat);
      m.position.set(hx, h * 0.4, hz);
      this.scene.add(m);
    }

    // ------------------------------------------------------------------
    // 2. HIRANANDANI ESTATE (NE) — Modern Glass Towers & Central Park
    // ------------------------------------------------------------------
    addExtraRoad(158, -168, 14, 108, 'Hiranandani Boulevard');
    addExtraRoad(168, -172, 118, 12, 'Hiranandani Plaza Rd');

    const hiraTowers = [
      [130, -198, 22, 20, 62, 0],
      [188, -198, 24, 20, 74, 1],
      [216, -158, 20, 18, 56, 2],
      [216, -198, 20, 20, 68, 3],
      [130, -148, 18, 16, 48, 1],
    ];
    for (const [x, z, w, d, h, pIdx] of hiraTowers) {
      const finalH = this.modularBuildings.addCommercialTower(x, z, w, d, h, pIdx);
      this._addCollider(x - w / 2, x + w / 2, z - d / 2, z + d / 2, 0, finalH + 6, 'hira_tower');
    }

    // Hiranandani Central Park & ornamental fountain
    const parkGrass = new THREE.Mesh(
      new THREE.BoxGeometry(30, 0.14, 22),
      new THREE.MeshStandardMaterial({ map: this.grassTex, roughness: 0.94 })
    );
    parkGrass.position.set(188, 0.04, -148);
    parkGrass.receiveShadow = true;
    this.scene.add(parkGrass);
    const fountainBasin = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 5.2, 0.65, 24), stoneMat);
    fountainBasin.position.set(188, 0.36, -148);
    fountainBasin.castShadow = true;
    this.scene.add(fountainBasin);
    this.atmosphere.createWaterSurface(8.8, 8.8, 188, -148, 0.72, 0x38bdf8, 0x0369a1, true);
    this._addCollider(183, 193, -153, -143, 0, 2.5, 'fountain');

    const hiraSignTex = this._makeSignTexture(['HIRANANDANI ESTATE', 'THANE WEST · BOULEVARD'], '#1e3a5f', '#ffffff', '#f5b93a');
    const hiraBoard = new THREE.Mesh(
      new THREE.BoxGeometry(9.5, 2.0, 0.25),
      new THREE.MeshStandardMaterial({ map: hiraSignTex, roughness: 0.45 })
    );
    hiraBoard.position.set(158, 5.6, -124);
    this.scene.add(hiraBoard);

    // ------------------------------------------------------------------
    // 3. THANE STATION & TALAO PALI (East / SE)
    // ------------------------------------------------------------------
    addExtraRoad(148, -10, 14, 152, 'Talao Pali Road');
    addExtraRoad(182, 0, 114, 12, 'Station Market Rd');
    addExtraRoad(182, -68, 86, 10, 'Station Forecourt Rd');

    // Talao Pali Lake (rippling animated water shader!)
    const tpX = 188;
    const tpZ = 40;
    const tpW = 58;
    const tpD = 50;
    this.atmosphere.createWaterSurface(tpW, tpD, tpX, tpZ, 0.26, 0x209eb5, 0x0a3f57);
    this.lakes.push({ x: tpX, z: tpZ, w: tpW, d: tpD, name: 'Talao Pali' });

    for (const [cx, cz, cw, cd] of [
      [tpX, tpZ - tpD / 2 - 1.1, tpW + 4, 2.2],
      [tpX, tpZ + tpD / 2 + 1.1, tpW + 4, 2.2],
      [tpX - tpW / 2 - 1.1, tpZ, 2.2, tpD + 4],
      [tpX + tpW / 2 + 1.1, tpZ, 2.2, tpD + 4],
    ]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(cw, 0.65, cd), stoneMat);
      wall.position.set(cx, 0.32, cz);
      wall.castShadow = true;
      wall.receiveShadow = true;
      this.scene.add(wall);
      this._addCollider(cx - cw / 2, cx + cw / 2, cz - cd / 2, cz + cd / 2, 0, 2.5, 'talao_curb');
    }

    // Thane Station arched canopy facade & signboard
    const stnMat = new THREE.MeshStandardMaterial({ color: 0xe6d7c3, roughness: 0.78 });
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0x1e40af, roughness: 0.55, metalness: 0.25 });
    const stnBody = new THREE.Mesh(new THREE.BoxGeometry(36, 10.5, 16), stnMat);
    stnBody.position.set(194, 5.25, -42);
    stnBody.castShadow = true;
    stnBody.receiveShadow = true;
    this.scene.add(stnBody);
    const stnRoof = new THREE.Mesh(new THREE.BoxGeometry(40, 1.4, 20), canopyMat);
    stnRoof.position.set(194, 11.2, -42);
    stnRoof.castShadow = true;
    this.scene.add(stnRoof);
    const stnSignTex = this._makeSignTexture(['THANE STATION', 'PLATFORM 1–10  ·  CENTRAL'], '#1e3a8a', '#fef08a', '#f8fafc');
    const stnSign = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 3.2),
      new THREE.MeshStandardMaterial({ map: stnSignTex, emissiveMap: stnSignTex, emissive: 0xffffff, emissiveIntensity: 0.25 })
    );
    stnSign.position.set(175.8, 7.6, -42);
    stnSign.rotation.y = -Math.PI / 2;
    this.scene.add(stnSign);
    this._addCollider(176, 212, -50, -34, 0, 12, 'thane_station');

    // Colorful Talao Pali modular market stalls along Station Market Rd
    const stallColors = [0xd94626, 0x0f766e, 0xd97706, 0x7c3aed, 0x2563eb];
    for (let i = 0; i < 5; i++) {
      const sx = 166 + i * 11;
      const sz = -14;
      this.modularBuildings.addResidentialBuilding(sx, sz, 6.8, 5.4, 4.6 + (i % 2) * 3.0, i + 2, 'S', i + 3);
      // Small recessed counter skirt in front
      const counter = new THREE.Mesh(
        new THREE.BoxGeometry(5.8, 0.95, 0.7),
        new THREE.MeshStandardMaterial({ color: stallColors[i % stallColors.length], roughness: 0.7 })
      );
      counter.position.set(sx, 0.48, sz + 3.0);
      counter.castShadow = true;
      this.scene.add(counter);
      this._addCollider(sx - 3.4, sx + 3.4, sz - 2.7, sz + 3.2, 0, 8, 'stall');
    }

    // Streetlamps along Talao Pali
    for (let lz = 12; lz <= 68; lz += 22) {
      this._addStreetLamp(156, lz, 0, Math.PI / 2);
    }

    // Flush all modular building parts into batched InstancedMeshes
    this.modularBuildings.flush();
  }

  getGroundHeight(x, z, currentY = 0) {
    if (isOnFlyoverFootprint(x, z)) {
      const deckH = getFlyoverDeckHeight(x);
      if (deckH <= 0.15 || currentY >= deckH - 1.65) {
        return deckH;
      }
    }
    if (currentY < 1.2 && this.speedBumps?.length) {
      for (let i = 0; i < this.speedBumps.length; i++) {
        const b = this.speedBumps[i];
        const along = b.alongZ ? Math.abs(z - b.z) : Math.abs(x - b.x);
        if (along > b.halfWidth) continue;
        const d = b.alongZ ? Math.abs(x - b.x) : Math.abs(z - b.z);
        if (d < b.halfSpan) {
          return b.height * 0.5 * (1 + Math.cos((Math.PI * d) / b.halfSpan));
        }
      }
    }
    return 0;
  }

  /**
   * Resolve a horizontal circle (x, z, radius, footY, bodyHeight) against world AABB colliders.
   * Returns corrected { x, z, hit, nx, nz }.
   */
  resolveCircleCollisions(x, z, radius, footY = 0, bodyHeight = 1.8) {
    let rx = THREE.MathUtils.clamp(x, WORLD_BOUNDS.minX + radius, WORLD_BOUNDS.maxX - radius);
    let rz = THREE.MathUtils.clamp(z, WORLD_BOUNDS.minZ + radius, WORLD_BOUNDS.maxZ - radius);
    let hit = rx !== x || rz !== z;
    let nx = 0;
    let nz = 0;

    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      if (footY + bodyHeight <= c.minY || footY >= c.maxY) continue;

      const closestX = THREE.MathUtils.clamp(rx, c.minX, c.maxX);
      const closestZ = THREE.MathUtils.clamp(rz, c.minZ, c.maxZ);
      const dx = rx - closestX;
      const dz = rz - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        hit = true;
        if (distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          const pnx = dx / dist;
          const pnz = dz / dist;
          rx += pnx * push;
          rz += pnz * push;
          nx += pnx;
          nz += pnz;
        } else {
          const left = rx - c.minX;
          const right = c.maxX - rx;
          const top = rz - c.minZ;
          const bottom = c.maxZ - rz;
          const m = Math.min(left, right, top, bottom);
          if (m === left) {
            rx = c.minX - radius;
            nx -= 1;
          } else if (m === right) {
            rx = c.maxX + radius;
            nx += 1;
          } else if (m === top) {
            rz = c.minZ - radius;
            nz -= 1;
          } else {
            rz = c.maxZ + radius;
            nz += 1;
          }
        }
      }
    }

    return { x: rx, z: rz, hit, nx, nz };
  }

  /**
   * Returns true if (x, z) lies inside (or within margin of) any paved roadway,
   * the Brahmand Chowk roundabout carriageway, or the Safe House driveway pad.
   */
  isPointOnRoad(x, z, margin = 0.35) {
    for (let i = 0; i < this.roads.length; i++) {
      const r = this.roads[i];
      if (Math.abs(x - r.x) < r.w * 0.5 + margin && Math.abs(z - r.z) < r.d * 0.5 + margin) {
        return true;
      }
    }
    if (x * x + z * z < (23.5 + margin) * (23.5 + margin)) {
      return true;
    }
    if (Math.abs(x - 13) < 8.0 + margin && Math.abs(z - 24) < 7.5 + margin) {
      return true;
    }
    return false;
  }

  /**
   * Hard curb containment: pushes any pedestrian within `margin` meters of a road surface
   * back onto the nearest curb edge and returns { x, z, pushed, nx, nz }.
   */
  clampOffRoad(x, z, margin = 0.48) {
    let rx = x;
    let rz = z;
    let pushed = false;
    let nx = 0;
    let nz = 0;

    for (let pass = 0; pass < 2; pass++) {
      const chowkR = 23.5 + margin;
      const cDistSq = rx * rx + rz * rz;
      if (cDistSq < chowkR * chowkR) {
        const d = Math.max(0.001, Math.sqrt(cDistSq));
        const pnx = rx / d;
        const pnz = rz / d;
        rx = pnx * chowkR;
        rz = pnz * chowkR;
        nx += pnx;
        nz += pnz;
        pushed = true;
      }

      // Safe House driveway (x: 13, w: 16, z: 24, d: 15)
      const dhx = 8.0 + margin;
      const dhz = 7.5 + margin;
      if (Math.abs(rx - 13) < dhx && Math.abs(rz - 24) < dhz) {
        const ox = dhx - Math.abs(rx - 13);
        const oz = dhz - Math.abs(rz - 24);
        if (ox < oz) {
          const sx = rx >= 13 ? 1 : -1;
          rx = 13 + sx * dhx;
          nx += sx;
        } else {
          const sz = rz >= 24 ? 1 : -1;
          rz = 24 + sz * dhz;
          nz += sz;
        }
        pushed = true;
      }

      for (let i = 0; i < this.roads.length; i++) {
        const r = this.roads[i];
        const hw = r.w * 0.5 + margin;
        const hd = r.d * 0.5 + margin;
        const dx = rx - r.x;
        const dz = rz - r.z;
        if (Math.abs(dx) < hw && Math.abs(dz) < hd) {
          const penX = hw - Math.abs(dx);
          const penZ = hd - Math.abs(dz);
          if (penX < penZ) {
            const sx = dx >= 0 ? 1 : -1;
            rx = r.x + sx * hw;
            nx += sx;
          } else {
            const sz = dz >= 0 ? 1 : -1;
            rz = r.z + sz * hd;
            nz += sz;
          }
          pushed = true;
        }
      }
    }

    return { x: rx, z: rz, pushed, nx, nz };
  }

  getDistrictAt(x, z, y = 0) {
    if (Math.abs(z - FLYOVER.centerZ) <= FLYOVER.halfWidth + 1 && Math.abs(x) <= FLYOVER.rampEnd && y > 1.8) {
      return 'GHODBUNDER FLYOVER';
    }
    if (z <= -76 && z >= -124) {
      return 'GHODBUNDER ROAD';
    }
    if (z < -124 && x < -90) {
      return 'UPVAN LAKE';
    }
    if (z < -124 && x > 90) {
      return 'HIRANANDANI ESTATE';
    }
    if (x > 125 && z > -76 && z < -8) {
      return 'THANE STATION';
    }
    if (x > 125 && z >= -8) {
      return 'TALAO PALI';
    }
    if (Math.hypot(x, z) < 25) {
      return 'BRAHMAND CHOWK';
    }
    if (x >= 9 && x <= 30 && z >= 16 && z <= 32) {
      return 'BRAHMAND SAFE HOUSE';
    }
    return 'BRAHMAND';
  }

  cycleTimePreset() {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < TIME_PRESETS.length; i++) {
      const d = Math.abs(this.timeHours - TIME_PRESETS[i].hour);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    const next = TIME_PRESETS[(bestIdx + 1) % TIME_PRESETS.length];
    this.setTimeOfDay(next.hour);
    return next.name;
  }

  getFormattedTime() {
    const wrapped = ((this.timeHours % 24) + 24) % 24;
    const h = Math.floor(wrapped);
    const m = Math.floor((wrapped - h) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  _lerpPreset(h) {
    const wrapped = ((h % 24) + 24) % 24;
    const keys = [...SKY_KEYFRAMES, { ...SKY_KEYFRAMES[0], hour: 24.0 }];
    for (let i = 0; i < keys.length - 1; i++) {
      const a = keys[i];
      const b = keys[i + 1];
      if (wrapped >= a.hour && wrapped <= b.hour) {
        const rawT = (wrapped - a.hour) / Math.max(0.001, b.hour - a.hour);
        const t = rawT * rawT * (3 - 2 * rawT); // smoothstep for silky sky color transitions
        return { a, b, t };
      }
    }
    return { a: SKY_KEYFRAMES[0], b: SKY_KEYFRAMES[0], t: 0 };
  }

  _applyLighting(h) {
    const wrapped = ((h % 24) + 24) % 24;
    const { a, b, t } = this._lerpPreset(wrapped);
    const topSky = new THREE.Color(a.topSky).lerp(new THREE.Color(b.topSky), t);
    const midSky = new THREE.Color(a.midSky).lerp(new THREE.Color(b.midSky), t);
    const sky = new THREE.Color(a.sky).lerp(new THREE.Color(b.sky), t);
    const cloudCol = new THREE.Color(a.cloud).lerp(new THREE.Color(b.cloud), t);
    const fog = new THREE.Color(a.fog).lerp(new THREE.Color(b.fog), t);
    const sunCol = new THREE.Color(a.sunColor).lerp(new THREE.Color(b.sunColor), t);
    const sunsetBelt = new THREE.Color(a.sunsetBelt).lerp(new THREE.Color(b.sunsetBelt), t);
    const sunsetStrength = THREE.MathUtils.lerp(a.sunsetStrength, b.sunsetStrength, t);
    const hemiSky = new THREE.Color(a.hemiSky).lerp(new THREE.Color(b.hemiSky), t);
    const hemiGround = new THREE.Color(a.hemiGround).lerp(new THREE.Color(b.hemiGround), t);

    // Compute continuous orbital sun trajectory from the single timeOfDay scalar (05:45 East -> 12:00 Noon -> 18:15 West)
    const sunTheta = ((wrapped - 5.75) / (18.25 - 5.75)) * Math.PI;
    const rawSx = Math.cos(sunTheta);
    const rawSy = Math.sin(sunTheta) * 0.9;
    const rawSz = 0.36;
    this._visualSunDir.set(rawSx, rawSy, rawSz).normalize();

    // Directional shadow-casting vector stretches shadows naturally up to ~7.3x at low sunrise/sunset angles
    // before handing off seamlessly across horizon crossing to cool moonlight shadows.
    const dayBlend = THREE.MathUtils.smoothstep(this._visualSunDir.y, -0.02, 0.1);
    const moonBlend = THREE.MathUtils.smoothstep(-this._visualSunDir.y, 0.02, 0.14);
    const baseSunInt = THREE.MathUtils.lerp(a.sunIntensity, b.sunIntensity, t);
    let activeDir;
    let activeIntensity;

    if (this._visualSunDir.y >= -0.02) {
      activeDir = new THREE.Vector3(
        this._visualSunDir.x,
        Math.max(0.135, this._visualSunDir.y),
        this._visualSunDir.z
      ).normalize();
      activeIntensity = baseSunInt * (0.25 + 0.75 * dayBlend);
    } else {
      activeDir = new THREE.Vector3(-rawSx * 0.55, 0.72, -0.42).normalize();
      activeIntensity = baseSunInt * moonBlend;
    }

    this._sunOffset.copy(activeDir).multiplyScalar(165);
    this.shadowStretch = +(Math.hypot(activeDir.x, activeDir.z) / Math.max(0.12, activeDir.y)).toFixed(2);

    this.scene.background.copy(sky);
    this.scene.fog.color.copy(fog);
    this.sunLight.color.copy(sunCol);
    this.sunLight.intensity = activeIntensity;
    this.hemiLight.color.copy(hemiSky);
    this.hemiLight.groundColor.copy(hemiGround);
    this.hemiLight.intensity = THREE.MathUtils.lerp(a.hemiIntensity, b.hemiIntensity, t);
    this.scene.environmentIntensity = THREE.MathUtils.lerp(a.envIntensity, b.envIntensity, t);
    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(a.exposure, b.exposure, t);

    const nf = THREE.MathUtils.lerp(a.nightFactor, b.nightFactor, t);
    this.nightFactor = nf;
    this.chowkLight.intensity = nf * 22;

    this.atmosphere.applyLighting({
      topColor: topSky,
      midColor: midSky,
      horizonColor: sky,
      sunColor: sunCol,
      sunsetBelt,
      sunsetStrength,
      sunOffset: this._sunOffset,
      visualSunDir: this._visualSunDir,
      nightFactor: nf,
      cloudColor: cloudCol,
    });

    this.gi.applyLighting({
      sunOffset: this._sunOffset,
      sunColor: sunCol,
      nightFactor: nf,
      skyColor: midSky,
    });

    for (const entry of this.nightMaterials) {
      const ramp =
        entry.start !== undefined
          ? THREE.MathUtils.smoothstep(nf, entry.start, entry.end ?? 0.85)
          : nf;
      entry.mat.emissiveIntensity = THREE.MathUtils.lerp(entry.day, entry.night, ramp);
    }
    for (const wm of this.windowMaterials) {
      if (wm && wm.mat) {
        const ramp = THREE.MathUtils.smoothstep(nf, wm.start ?? 0.12, wm.end ?? 0.85);
        wm.mat.emissiveIntensity = ramp * (wm.peak ?? 1.0);
      } else if (wm) {
        wm.emissiveIntensity = nf * 0.95;
      }
    }
    for (const gl of this.garageSpotLights) {
      gl.intensity = THREE.MathUtils.lerp(5, 22, nf);
    }
  }

  update(dt, focusX, focusZ, camera = null) {
    if (this.autoCycle) {
      this.setTimeOfDay(this.timeHours + dt * this.cycleSpeed);
    }
    this.sunLight.target.position.set(focusX, 0, focusZ);
    this.sunLight.position.set(
      focusX + this._sunOffset.x,
      this._sunOffset.y,
      focusZ + this._sunOffset.z
    );
    this.atmosphere.update(dt, focusX, focusZ, camera);
  }
}
