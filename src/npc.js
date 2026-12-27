import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getFlyoverDeckHeight } from './world.js';
import { getEmissiveMapPack } from './assets.js';

/**
 * WorldLifeManager:
 *  • Stylized walking pedestrians along Brahmand, Upvan Lake, and Talao Pali footpaths
 *    (flee cleanly when gunfire sounds or fast cars approach)
 *  • Step 5 Spline Traffic: closed-loop CatmullRomCurve3 lane splines across all 5 districts
 *    (Ghodbunder Flyover, Ghodbunder Surface Highway, Brahmand Outer Ring, Brahmand Chowk
 *    Roundabout Circuit, Hiranandani Boulevard, Talao Pali Rd & Upvan Lakefront) with uniform
 *    arc-length speed, heterogeneous target speeds, IDM safe headway braking & zero-overlap guard.
 *  • Simple Wanted Stars (0–3) triggering a flashing Police Interceptor chase!
 */

const VARIANT_LENGTHS = {
  auto: 2.55,
  hatchback: 3.55,
  sedan: 4.15,
  suv: 4.5,
};

export class WorldLifeManager {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.pedestrians = [];
    this.lanes = [];
    this.traffic = [];
    this.wantedLevel = 0;
    this.wantedDecayTimer = 0;

    this._spawnPedestrians();
    this._buildTrafficLanes();
    this._spawnTraffic();
  }

  _spawnPedestrians() {
    const shirtHexes = [
      0xef4444, 0xf59e0b, 0x10b981, 0x8b5cf6, 0xec4899, 0x06b6d4,
      0xf97316, 0x3b82f6, 0xf8fafc, 0x14b8a6, 0xe11d48, 0x84cc16,
    ];
    const pantHexes = [0x1f2937, 0x334155, 0x475569, 0x3b2f2f, 0x1e293b];
    const skinHexes = [0xc68b59, 0xb5784a, 0xd8a070];

    const shirtMats = shirtHexes.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.76 }));
    const pantMats = pantHexes.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.86 }));
    const skinHeadMats = skinHexes.map(() => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.74 }));

    // 19 paved footpath corridors cleanly outside every road carriageway & Chowk circle
    const zones = [
      { ax: -10.2, az: -74, bx: -10.2, bz: -26, halfW: 0.95, count: 6, name: 'Brahmand NW Sidewalk' },
      { ax: -10.2, az: 26, bx: -10.2, bz: 47, halfW: 0.95, count: 5, name: 'Brahmand SW Sidewalk' },
      { ax: 10.0, az: -74, bx: 10.0, bz: -26, halfW: 0.95, count: 6, name: 'Brahmand NE Sidewalk' },
      { ax: 10.0, az: 34, bx: 10.0, bz: 47, halfW: 0.95, count: 4, name: 'Brahmand SE Sidewalk' },
      { ax: -60, az: 8.2, bx: -26, bz: 8.2, halfW: 0.85, count: 4, name: 'Cross Lane SW' },
      { ax: -60, az: -8.2, bx: -26, bz: -8.2, halfW: 0.85, count: 3, name: 'Cross Lane NW' },
      { ax: 26, az: 8.2, bx: 60, bz: 8.2, halfW: 0.85, count: 4, name: 'Cross Lane SE' },
      { ax: 26, az: -8.2, bx: 60, bz: -8.2, halfW: 0.85, count: 3, name: 'Cross Lane NE' },
      { ax: -60, az: 64.2, bx: -12, bz: 64.2, halfW: 0.95, count: 3, name: 'South Loop W' },
      { ax: 12, az: 64.2, bx: 60, bz: 64.2, halfW: 0.95, count: 3, name: 'South Loop E' },
      { ax: -42, az: -79.2, bx: -12, bz: -79.2, halfW: 0.95, count: 4, name: 'Ghodbunder S West' },
      { ax: 12, az: -79.2, bx: 60, bz: -79.2, halfW: 0.95, count: 4, name: 'Ghodbunder S Mid' },
      { ax: 76, az: -79.2, bx: 138, bz: -79.2, halfW: 0.95, count: 4, name: 'Ghodbunder S East' },
      { ax: -112, az: -120.8, bx: 146, bz: -120.8, halfW: 1.15, count: 7, name: 'Ghodbunder N Towers' },
      { ax: -214, az: -140.8, bx: -132, bz: -140.8, halfW: 1.25, count: 4, name: 'Upvan Lakefront' },
      { ax: 148.5, az: -163, bx: 148.5, bz: -125, halfW: 0.75, count: 3, name: 'Hiranandani West' },
      { ax: 167.5, az: -163, bx: 167.5, bz: -125, halfW: 0.75, count: 3, name: 'Hiranandani Park' },
      { ax: 138.2, az: 8, bx: 138.2, bz: 58, halfW: 0.85, count: 3, name: 'Talao Pali West' },
      { ax: 158, az: -8.8, bx: 222, bz: -8.8, halfW: 0.75, count: 5, name: 'Station Market' },
    ];
    this.pedestrianZones = zones;

    const bodyGeo = new THREE.BoxGeometry(0.4, 0.56, 0.24);
    const armGeo = new THREE.BoxGeometry(0.13, 0.48, 0.14);
    const legGeo = new THREE.BoxGeometry(0.16, 0.66, 0.16);

    // Merge skin head + crisp dark hair cap per skin tone (saves 78 draw calls with zero gradient bleed)
    const colorBox = (w, h, d, hex, tx = 0, ty = 0, tz = 0) => {
      const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
      if (tx || ty || tz) g.translate(tx, ty, tz);
      const count = g.attributes.position.count;
      const arr = new Float32Array(count * 3);
      const col = new THREE.Color(hex);
      for (let idx = 0; idx < count; idx++) {
        arr[idx * 3] = col.r;
        arr[idx * 3 + 1] = col.g;
        arr[idx * 3 + 2] = col.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      return g;
    };
    const headGeos = skinHexes.map((skinHex) =>
      mergeGeometries([
        colorBox(0.25, 0.27, 0.25, skinHex, 0, -0.01, 0),
        colorBox(0.27, 0.1, 0.27, 0x181414, 0, 0.11, 0.01),
      ])
    );

    let pedId = 0;
    for (let zIdx = 0; zIdx < zones.length; zIdx++) {
      const z = zones[zIdx];
      const dx = z.bx - z.ax;
      const dz = z.bz - z.az;
      const len = Math.max(1, Math.hypot(dx, dz));
      z.len = len;
      z.dirX = dx / len;
      z.dirZ = dz / len;
      // Right-hand perpendicular to zone forward axis
      z.perpX = -z.dirZ;
      z.perpZ = z.dirX;

      for (let k = 0; k < z.count; k++) {
        const i = pedId++;
        const g = new THREE.Group();
        const heightScale = 0.91 + ((i * 29) % 9) * 0.025;

        const torso = new THREE.Mesh(bodyGeo, shirtMats[i % shirtMats.length]);
        torso.position.y = 1.02;
        torso.castShadow = true;
        g.add(torso);

        const skinIdx = i % skinHexes.length;
        const head = new THREE.Mesh(headGeos[skinIdx], skinHeadMats[skinIdx]);
        head.position.y = 1.49;
        g.add(head);

        const armL = new THREE.Mesh(armGeo, shirtMats[i % shirtMats.length]);
        armL.position.set(-0.27, 1.0, 0);
        g.add(armL);
        const armR = new THREE.Mesh(armGeo, shirtMats[i % shirtMats.length]);
        armR.position.set(0.27, 1.0, 0);
        g.add(armR);

        const legL = new THREE.Mesh(legGeo, pantMats[i % pantMats.length]);
        legL.position.set(-0.1, 0.36, 0);
        g.add(legL);
        const legR = new THREE.Mesh(legGeo, pantMats[i % pantMats.length]);
        legR.position.set(0.1, 0.36, 0);
        g.add(legR);

        g.scale.setScalar(heightScale);

        const t = (k + 0.35 + ((i * 17) % 10) * 0.03) / Math.max(1, z.count);
        const laneOffset = (((i * 37) % 11) / 10 - 0.5) * 2 * z.halfW * 0.78;
        let x = THREE.MathUtils.lerp(z.ax, z.bx, THREE.MathUtils.clamp(t, 0.06, 0.94)) + z.perpX * laneOffset;
        let pz = THREE.MathUtils.lerp(z.az, z.bz, THREE.MathUtils.clamp(t, 0.06, 0.94)) + z.perpZ * laneOffset;

        const curbCheck = this.world.clampOffRoad(x, pz, 0.55);
        x = curbCheck.x;
        pz = curbCheck.z;
        const colCheck = this.world.resolveCircleCollisions(x, pz, 0.42, 0, 1.7);
        x = colCheck.x;
        pz = colCheck.z;

        const dir = k % 2 === 0 ? 1 : -1;
        // Distinct natural walking speeds (strollers 1.15 m/s up to brisk commuters 2.38 m/s)
        const speed = 1.15 + ((i * 53 + zIdx * 19) % 17) * 0.075;
        const vx = z.dirX * dir * speed;
        const vz = z.dirZ * dir * speed;

        g.position.set(x, 0, pz);
        g.rotation.y = Math.atan2(-vx, -vz);
        this.scene.add(g);

        this.pedestrians.push({
          id: i,
          group: g,
          armL,
          armR,
          legL,
          legR,
          zone: z,
          t: THREE.MathUtils.clamp(t, 0.06, 0.94),
          dir,
          laneOffset,
          speed,
          x,
          z: pz,
          vx,
          vz,
          yaw: Math.atan2(-vx, -vz),
          fleeTimer: 0,
          fleeVx: 0,
          fleeVz: 0,
          phase: i * 0.95,
          radius: 0.34,
        });
      }
    }
  }

  _makeSplineLane(id, name, waypointsXZ, useFlyoverHeight = false, vehicleDefs = []) {
    const pts = waypointsXZ.map(([x, z]) => {
      const y = useFlyoverHeight ? getFlyoverDeckHeight(x) : 0;
      return new THREE.Vector3(x, y, z);
    });

    // Centripetal Catmull-Rom keeps turns strictly inside lane corners without overshoot
    const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.5);
    curve.arcLengthDivisions = 500;
    const length = curve.getLength();

    const sampleCount = Math.max(256, Math.round(length * 1.4));
    const lut = new Array(sampleCount);
    const tmpTan = new THREE.Vector3();
    const tmpPt = new THREE.Vector3();

    for (let i = 0; i < sampleCount; i++) {
      const u = i / sampleCount;
      curve.getPointAt(u, tmpPt);
      curve.getTangentAt(u, tmpTan);
      const hLen = Math.max(1e-4, Math.hypot(tmpTan.x, tmpTan.z));
      const tx = tmpTan.x / hLen;
      const tz = tmpTan.z / hLen;
      const groundY = useFlyoverHeight
        ? getFlyoverDeckHeight(tmpPt.x)
        : this.world.getGroundHeight(tmpPt.x, tmpPt.z, 0);

      lut[i] = {
        x: tmpPt.x,
        y: groundY,
        z: tmpPt.z,
        tx,
        tz,
        yaw: Math.atan2(-tx, -tz),
        slopePitch: 0,
      };
    }

    const ds2 = (2 * length) / sampleCount;
    for (let i = 0; i < sampleCount; i++) {
      const prev = lut[(i - 1 + sampleCount) % sampleCount];
      const next = lut[(i + 1) % sampleCount];
      lut[i].slopePitch = Math.atan2(next.y - prev.y, ds2);
    }

    const sampleAtS = (s) => {
      const wrapped = ((s % length) + length) % length;
      const f = (wrapped / length) * sampleCount;
      const i0 = Math.floor(f) % sampleCount;
      const i1 = (i0 + 1) % sampleCount;
      const alpha = f - Math.floor(f);
      const a = lut[i0];
      const b = lut[i1];

      const tx = a.tx + (b.tx - a.tx) * alpha;
      const tz = a.tz + (b.tz - a.tz) * alpha;
      const inv = 1 / Math.max(1e-5, Math.hypot(tx, tz));
      const ntx = tx * inv;
      const ntz = tz * inv;

      return {
        x: a.x + (b.x - a.x) * alpha,
        y: a.y + (b.y - a.y) * alpha,
        z: a.z + (b.z - a.z) * alpha,
        tx: ntx,
        tz: ntz,
        yaw: Math.atan2(-ntx, -ntz),
        slopePitch: a.slopePitch + (b.slopePitch - a.slopePitch) * alpha,
      };
    };

    const lane = {
      id,
      name,
      curve,
      length,
      sampleAtS,
      useFlyoverHeight,
      vehicleDefs,
      cars: [],
    };
    this.lanes.push(lane);
    return lane;
  }

  _buildTrafficLanes() {
    // 1. Ghodbunder Elevated Flyover Express Loop (EB z=-96.7, WB z=-103.3, y = 0 <-> 6.5m)
    this._makeSplineLane(
      'gb-flyover-express',
      'Ghodbunder Flyover Express',
      [
        [-165, -95.0],
        [-110, -96.7],
        [-48, -96.7],
        [0, -96.7],
        [48, -96.7],
        [110, -96.7],
        [165, -95.0],
        [182, -95.8],
        [187, -100.0],
        [182, -104.2],
        [165, -105.0],
        [110, -103.3],
        [48, -103.3],
        [0, -103.3],
        [-48, -103.3],
        [-110, -103.3],
        [-165, -105.0],
        [-180, -104.2],
        [-184, -100.0],
        [-180, -95.8],
      ],
      true,
      [
        { u: 0.05, speed: 20.5, variant: 'sedan', color: 0xe2e8f0 },
        { u: 0.30, speed: 15.0, variant: 'suv', color: 0x0ea5e9 },
        { u: 0.56, speed: 22.0, variant: 'sedan', color: 0xd94626 },
        { u: 0.80, speed: 16.5, variant: 'hatchback', color: 0xf59e0b },
      ]
    );

    // 2. Ghodbunder Surface Highway Loop (inner surface lanes: EB z=-90.5, WB z=-109.5)
    this._makeSplineLane(
      'gb-surface-highway',
      'Ghodbunder Surface Highway',
      [
        [-174, -90.5],
        [-110, -90.5],
        [-40, -90.5],
        [40, -90.5],
        [110, -90.5],
        [174, -90.5],
        [191, -92.0],
        [197.5, -100.0],
        [191, -108.0],
        [174, -109.5],
        [110, -109.5],
        [40, -109.5],
        [-40, -109.5],
        [-110, -109.5],
        [-174, -109.5],
        [-190, -108.0],
        [-196.5, -100.0],
        [-190, -92.0],
      ],
      false,
      [
        { u: 0.03, speed: 10.8, variant: 'auto', color: 0x134e3a },
        { u: 0.16, speed: 18.8, variant: 'sedan', color: 0x0284c7 },
        { u: 0.33, speed: 13.8, variant: 'hatchback', color: 0x10b981 },
        { u: 0.51, speed: 17.6, variant: 'suv', color: 0x334155 },
        { u: 0.67, speed: 10.4, variant: 'auto', color: 0x134e3a },
        { u: 0.84, speed: 19.2, variant: 'sedan', color: 0xfacc15 },
      ]
    );

    // 3. Brahmand Outer District Loop (West Lane -> Ghodbunder Outer EB -> East Lane -> South Loop)
    this._makeSplineLane(
      'brahmand-outer-loop',
      'Brahmand Outer Ring',
      [
        [-68.0, 48.0],
        [-68.0, 0.0],
        [-68.0, -76.0],
        [-67.2, -82.5],
        [-64.5, -84.8],
        [-58.0, -85.4],
        [0.0, -85.4],
        [60.0, -85.4],
        [67.6, -84.8],
        [70.0, -82.4],
        [70.4, -76.0],
        [70.4, 0.0],
        [70.4, 49.0],
        [69.6, 56.2],
        [67.4, 58.3],
        [60.0, 58.8],
        [0.0, 58.8],
        [-58.0, 58.8],
        [-65.2, 58.2],
        [-67.5, 56.0],
      ],
      false,
      [
        { u: 0.06, speed: 11.2, variant: 'hatchback', color: 0x38bdf8 },
        { u: 0.31, speed: 15.2, variant: 'sedan', color: 0xe2e8f0 },
        { u: 0.56, speed: 9.8, variant: 'auto', color: 0x134e3a },
        { u: 0.81, speed: 13.6, variant: 'suv', color: 0x475569 },
      ]
    );

    // 4. Brahmand Chowk & Safe House Circuit (rides speed bump (0,38), circles Clock Tower, Cross Lane -> South Loop)
    this._makeSplineLane(
      'brahmand-chowk-ring',
      'Brahmand Chowk Circuit',
      [
        [-3.8, 45.5],
        [-3.8, 30.0],
        [-4.2, 22.0],
        [-8.8, 13.2],
        [-12.6, 5.0],
        [-12.8, -2.0],
        [-9.5, -9.5],
        [0.0, -13.0],
        [9.5, -9.5],
        [13.0, -3.6],
        [22.0, -2.8],
        [45.0, -2.8],
        [58.5, -2.8],
        [63.8, -2.2],
        [65.3, 3.8],
        [65.3, 28.0],
        [65.3, 46.5],
        [64.5, 52.0],
        [59.5, 53.5],
        [25.0, 53.5],
        [3.5, 53.5],
        [-2.2, 52.5],
      ],
      false,
      [
        { u: 0.04, speed: 12.6, variant: 'sedan', color: 0xf97316 },
        { u: 0.28, speed: 9.2, variant: 'auto', color: 0x134e3a },
        { u: 0.54, speed: 13.8, variant: 'hatchback', color: 0x14b8a6 },
        { u: 0.78, speed: 10.6, variant: 'suv', color: 0x64748b },
      ]
    );

    // 5. Hiranandani Estate Boulevard Loop
    this._makeSplineLane(
      'hiranandani-boulevard',
      'Hiranandani Boulevard',
      [
        [154.5, -126.0],
        [154.5, -170.0],
        [154.5, -211.0],
        [155.5, -216.2],
        [158.0, -218.2],
        [160.5, -216.2],
        [161.5, -211.0],
        [161.5, -170.0],
        [161.5, -126.0],
        [160.5, -120.5],
        [158.0, -118.5],
        [155.5, -120.5],
      ],
      false,
      [
        { u: 0.08, speed: 14.5, variant: 'sedan', color: 0xf8fafc },
        { u: 0.42, speed: 11.0, variant: 'suv', color: 0x1e293b },
        { u: 0.74, speed: 16.0, variant: 'sedan', color: 0x2563eb },
      ]
    );

    // 6. Talao Pali & Thane Station Avenue Loop
    this._makeSplineLane(
      'talao-pali-station',
      'Talao Pali Road',
      [
        [151.5, -72.0],
        [151.5, 0.0],
        [151.5, 55.0],
        [150.5, 60.2],
        [148.0, 62.2],
        [145.5, 60.2],
        [144.5, 55.0],
        [144.5, 0.0],
        [144.5, -72.0],
        [145.5, -77.5],
        [148.0, -79.5],
        [150.5, -77.5],
      ],
      false,
      [
        { u: 0.06, speed: 9.6, variant: 'auto', color: 0x134e3a },
        { u: 0.40, speed: 13.4, variant: 'hatchback', color: 0xfacc15 },
        { u: 0.72, speed: 11.2, variant: 'sedan', color: 0x0f766e },
      ]
    );

    // 7. Upvan Lakefront Promenade Loop
    this._makeSplineLane(
      'upvan-lakefront',
      'Upvan Lakefront Rd',
      [
        [-130.0, -129.0],
        [-172.0, -129.0],
        [-212.0, -129.0],
        [-218.5, -129.8],
        [-221.2, -132.0],
        [-218.5, -134.2],
        [-212.0, -135.0],
        [-172.0, -135.0],
        [-130.0, -135.0],
        [-123.5, -134.2],
        [-120.8, -132.0],
        [-123.5, -129.8],
      ],
      false,
      [
        { u: 0.12, speed: 10.4, variant: 'suv', color: 0x059669 },
        { u: 0.62, speed: 13.6, variant: 'sedan', color: 0xe2e8f0 },
      ]
    );
  }

  _spawnTraffic() {
    // Shared materials & geometries keep draw calls & shader compile fast
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x182538,
      roughness: 0.08,
      metalness: 0.25,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.45,
    });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x14171f, roughness: 0.9 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xdbe3ee, metalness: 0.85, roughness: 0.24 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65 });
    const ePack = getEmissiveMapPack();
    const headMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      map: ePack.headLightMap,
      emissive: 0xfff3cc,
      emissiveMap: ePack.headLightMap,
      emissiveIntensity: 0.14,
      roughness: 0.18,
    });
    const tailNormalMat = new THREE.MeshStandardMaterial({
      color: 0x7f1d1d,
      map: ePack.tailLightMap,
      emissive: 0xff3b3b,
      emissiveMap: ePack.tailLightMap,
      emissiveIntensity: 0.1,
      roughness: 0.22,
    });
    const tailBrakeMat = new THREE.MeshStandardMaterial({
      color: 0xb91c1c,
      map: ePack.tailLightMap,
      emissive: 0xff1f1f,
      emissiveMap: ePack.tailLightMap,
      emissiveIntensity: 2.35,
      roughness: 0.16,
    });
    this.trafficHeadMat = headMat;
    this.trafficTailNormalMat = tailNormalMat;
    this.trafficTailBrakeMat = tailBrakeMat;
    const autoTopMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45 });

    const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 12);
    wheelGeo.rotateZ(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.26, 8);
    rimGeo.rotateZ(Math.PI / 2);

    const geos = {
      autoBody: new THREE.BoxGeometry(1.32, 0.56, 2.48),
      autoTop: new THREE.BoxGeometry(1.26, 0.18, 1.92),
      autoGlass: new THREE.BoxGeometry(1.16, 0.48, 0.12),
      sedanBody: new THREE.BoxGeometry(1.86, 0.56, 4.1),
      sedanCabin: new THREE.BoxGeometry(1.58, 0.48, 2.05),
      hatchBody: new THREE.BoxGeometry(1.78, 0.58, 3.5),
      hatchCabin: new THREE.BoxGeometry(1.56, 0.5, 2.1),
      suvBody: new THREE.BoxGeometry(2.0, 0.72, 4.45),
      suvCabin: new THREE.BoxGeometry(1.8, 0.56, 2.5),
      bumper: new THREE.BoxGeometry(1.84, 0.16, 0.14),
      headlight: new THREE.BoxGeometry(0.3, 0.12, 0.08),
      taillight: new THREE.BoxGeometry(0.34, 0.13, 0.08),
    };

    const paintCache = new Map();
    const getPaintMat = (hex) => {
      if (!paintCache.has(hex)) {
        paintCache.set(
          hex,
          new THREE.MeshPhysicalMaterial({
            color: hex,
            metalness: 0.56,
            roughness: 0.28,
            clearcoat: 1.0,
            clearcoatRoughness: 0.035,
            ior: 1.54,
            envMapIntensity: 1.45,
          })
        );
      }
      return paintCache.get(hex);
    };

    for (const lane of this.lanes) {
      for (const def of lane.vehicleDefs) {
        const g = new THREE.Group();
        const bodyGroup = new THREE.Group();
        g.add(bodyGroup);

        const paintMat = getPaintMat(def.color);
        const variant = def.variant;
        const length = VARIANT_LENGTHS[variant] ?? 4.1;
        const halfZ = length * 0.5;
        const wheelMeshes = [];
        const brakeMeshes = [];

        if (variant === 'auto') {
          const b = new THREE.Mesh(geos.autoBody, paintMat);
          b.position.y = 0.56;
          b.castShadow = true;
          bodyGroup.add(b);

          const ws = new THREE.Mesh(geos.autoGlass, glassMat);
          ws.position.set(0, 1.12, -0.78);
          bodyGroup.add(ws);

          const top = new THREE.Mesh(geos.autoTop, autoTopMat);
          top.position.set(0, 1.56, 0.1);
          top.castShadow = true;
          bodyGroup.add(top);

          for (const sx of [-0.54, 0.54]) {
            const p = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.72, 0.08), trimMat);
            p.position.set(sx, 1.16, 0.94);
            bodyGroup.add(p);
          }
        } else {
          const bodyGeo = variant === 'suv' ? geos.suvBody : variant === 'hatchback' ? geos.hatchBody : geos.sedanBody;
          const cabinGeo = variant === 'suv' ? geos.suvCabin : variant === 'hatchback' ? geos.hatchCabin : geos.sedanCabin;
          const bodyY = variant === 'suv' ? 0.68 : 0.56;
          const cabinY = variant === 'suv' ? 1.28 : 1.06;
          const cabinZ = variant === 'hatchback' ? 0.28 : 0.14;

          const b = new THREE.Mesh(bodyGeo, paintMat);
          b.position.y = bodyY;
          b.castShadow = true;
          bodyGroup.add(b);

          const c = new THREE.Mesh(cabinGeo, glassMat);
          c.position.set(0, cabinY, cabinZ);
          c.castShadow = true;
          bodyGroup.add(c);

          const roofCap = new THREE.Mesh(
            new THREE.BoxGeometry(variant === 'suv' ? 1.66 : 1.44, 0.08, variant === 'suv' ? 2.25 : 1.85),
            paintMat
          );
          roofCap.position.set(0, cabinY + (variant === 'suv' ? 0.3 : 0.26), cabinZ);
          bodyGroup.add(roofCap);

          for (const zOff of [-halfZ + 0.04, halfZ - 0.04]) {
            const bmp = new THREE.Mesh(geos.bumper, trimMat);
            bmp.position.set(0, 0.36, zOff);
            bodyGroup.add(bmp);
          }
        }

        // Wheels
        const wheelPositions =
          variant === 'auto'
            ? [
                [0, -0.9],
                [-0.64, 0.85],
                [0.64, 0.85],
              ]
            : [
                [-0.9, -halfZ * 0.64],
                [0.9, -halfZ * 0.64],
                [-0.9, halfZ * 0.64],
                [0.9, halfZ * 0.64],
              ];
        for (const [wx, wz] of wheelPositions) {
          const wPivot = new THREE.Group();
          wPivot.position.set(wx, 0.32, wz);
          const t = new THREE.Mesh(wheelGeo, tireMat);
          t.castShadow = true;
          const r = new THREE.Mesh(rimGeo, rimMat);
          wPivot.add(t, r);
          g.add(wPivot);
          wheelMeshes.push(wPivot);
        }

        // Headlights & Taillights
        const lightW = variant === 'auto' ? 0.42 : 0.64;
        const lightY = variant === 'suv' ? 0.68 : 0.56;
        if (variant === 'auto') {
          const hl = new THREE.Mesh(geos.headlight, headMat);
          hl.position.set(0, 0.56, -halfZ);
          bodyGroup.add(hl);
        } else {
          for (const sx of [-lightW, lightW]) {
            const hl = new THREE.Mesh(geos.headlight, headMat);
            hl.position.set(sx, lightY, -halfZ);
            bodyGroup.add(hl);
          }
        }
        for (const sx of [-lightW, lightW]) {
          const tl = new THREE.Mesh(geos.taillight, tailNormalMat);
          tl.position.set(sx, lightY, halfZ);
          bodyGroup.add(tl);
          brakeMeshes.push(tl);
        }

        const startS = ((def.u % 1) + 1) % 1 * lane.length;
        const pose = lane.sampleAtS(startS);
        g.position.set(pose.x, pose.y, pose.z);
        g.rotation.y = pose.yaw;
        this.scene.add(g);

        const carObj = {
          group: g,
          bodyGroup,
          wheelMeshes,
          brakeMeshes,
          tailNormalMat,
          tailBrakeMat,
          laneId: lane.id,
          lane,
          s: startS,
          speed: def.speed * 0.85,
          desiredSpeed: def.speed,
          length,
          variant,
          isBraking: false,
          wheelSpin: 0,
          suspPitch: 0,
          suspPitchVel: 0,
          prevY: pose.y,
          x: pose.x,
          y: pose.y,
          z: pose.z,
        };
        lane.cars.push(carObj);
        this.traffic.push(carObj);
      }

      // Ensure cars on each lane start strictly ordered around the closed loop
      lane.cars.sort((a, b) => a.s - b.s);
    }
  }

  addWanted(amount = 1) {
    this.wantedLevel = Math.min(3, this.wantedLevel + amount);
    this.wantedDecayTimer = 18;
  }

  notifyShotFired(sx, sz) {
    let startled = false;
    for (const ped of this.pedestrians) {
      const dx = ped.group.position.x - sx;
      const dz = ped.group.position.z - sz;
      const d = Math.hypot(dx, dz);
      if (d < 26) {
        const inv = 1 / Math.max(0.1, d);
        ped.fleeTimer = 4.5;
        ped.fleeVx = dx * inv * 5.2;
        ped.fleeVz = dz * inv * 5.2;
        startled = true;
      }
    }
    if (startled) this.addWanted(1);
  }

  _updateTraffic(dt, player, vehicles) {
    const safeDt = Math.max(0.004, dt);
    const duskRamp = THREE.MathUtils.smoothstep(this.world.nightFactor ?? 0, 0.08, 0.82);
    if (this.trafficHeadMat) this.trafficHeadMat.emissiveIntensity = 0.12 + duskRamp * 1.28;
    if (this.trafficTailNormalMat) this.trafficTailNormalMat.emissiveIntensity = 0.08 + duskRamp * 1.15;

    // Collect world-space dynamic obstacles (player & idle parkable vehicles) so traffic brakes for them
    const roadObstacles = [];
    if (!player.inVehicle) {
      roadObstacles.push({ x: player.x, y: player.y, z: player.z, vx: 0, vz: 0, radius: 0.7 });
    }
    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      roadObstacles.push({
        x: v.x,
        y: v.y,
        z: v.z,
        vx: v.vx || 0,
        vz: v.vz || 0,
        radius: v.spec?.radius || 2.1,
      });
    }

    for (const lane of this.lanes) {
      const cars = lane.cars;
      const count = cars.length;
      if (count === 0) continue;
      const L = lane.length;
      cars.sort((a, b) => a.s - b.s);

      // Step 1: IDM Safe-Gap Headway & Speed Controller along the lane spline
      for (let i = 0; i < count; i++) {
        const car = cars[i];
        const pose = lane.sampleAtS(car.s);

        let effectiveGap = 999;
        let leaderSpeed = car.desiredSpeed;

        // 1a. Check leader vehicle ahead on the exact same closed spline
        if (count > 1) {
          const leader = cars[(i + 1) % count];
          const centerDist = ((leader.s - car.s) % L + L) % L;
          const netGap = centerDist - 0.5 * (car.length + leader.length);
          effectiveGap = netGap;
          leaderSpeed = leader.speed;
        }

        // 1b. Check player / parked cars directly in this vehicle's forward lane corridor
        for (let o = 0; o < roadObstacles.length; o++) {
          const obs = roadObstacles[o];
          if (Math.abs(obs.y - car.y) > 2.0) continue;
          const dx = obs.x - car.x;
          const dz = obs.z - car.z;
          const fwdDist = dx * pose.tx + dz * pose.tz;
          if (fwdDist <= 0 || fwdDist > 26) continue;
          const latDist = Math.abs(-dx * pose.tz + dz * pose.tx);
          if (latDist < 1.85 + obs.radius * 0.45) {
            const obsGap = fwdDist - 0.5 * car.length - obs.radius;
            if (obsGap < effectiveGap) {
              effectiveGap = obsGap;
              leaderSpeed = Math.max(0, obs.vx * pose.tx + obs.vz * pose.tz);
            }
          }
        }

        // 1c. IDM longitudinal acceleration with dynamic safe headway & stop gap
        const minStopGap = 2.8;
        const timeHeadway = 1.25;
        const v0 = car.desiredSpeed;
        const approachRate = Math.max(0, car.speed - leaderSpeed);
        const sStar = minStopGap + car.speed * timeHeadway + (car.speed * approachRate) / (2 * Math.sqrt(5.2 * 14.0));

        const freeTerm = 1 - Math.pow(car.speed / Math.max(1, v0), 4);
        const gapClamped = Math.max(0.15, effectiveGap);
        const brakeTerm = effectiveGap < 90 ? Math.pow(sStar / gapClamped, 2) : 0;

        let accel = 5.2 * (freeTerm - brakeTerm);
        accel = THREE.MathUtils.clamp(accel, -20.0, 5.2);

        car.speed = THREE.MathUtils.clamp(car.speed + accel * dt, 0, v0);
        car.isBraking = accel < -1.4 || (effectiveGap < minStopGap + 2.5 && car.speed < 2.0);
        car.s = ((car.s + car.speed * dt) % L + L) % L;
      }

      // Step 2: Strict Zero-Overlap Modulo Bumper Clamp around the closed lane ring
      if (count > 1) {
        cars.sort((a, b) => a.s - b.s);
        for (let pass = 0; pass < 2; pass++) {
          for (let i = count - 1; i >= 0; i--) {
            const car = cars[i];
            const leader = cars[(i + 1) % count];
            const centerDist = ((leader.s - car.s) % L + L) % L;
            const minSep = 0.5 * (car.length + leader.length) + 1.85;
            if (centerDist < minSep) {
              car.s = ((leader.s - minSep) % L + L) % L;
              car.speed = Math.min(car.speed, leader.speed);
              car.isBraking = true;
            }
          }
        }
      }

      // Step 3: Update 3D transforms, wheel spin, brake lights & gentle pitch springs
      for (let i = 0; i < count; i++) {
        const car = cars[i];
        const pose = lane.sampleAtS(car.s);
        car.x = pose.x;
        car.y = pose.y;
        car.z = pose.z;

        const targetPitch = pose.slopePitch * 0.9 + (car.isBraking ? -0.042 : 0);
        const pitchAcc = 90 * (targetPitch - car.suspPitch) - 9.5 * car.suspPitchVel;
        car.suspPitchVel += pitchAcc * dt;
        car.suspPitch = THREE.MathUtils.clamp(car.suspPitch + car.suspPitchVel * dt, -0.14, 0.14);

        car.group.position.set(pose.x, pose.y, pose.z);
        car.group.rotation.y = pose.yaw;
        car.bodyGroup.rotation.x = car.suspPitch;

        car.wheelSpin -= (car.speed / 0.32) * dt;
        for (let w = 0; w < car.wheelMeshes.length; w++) {
          car.wheelMeshes[w].rotation.x = car.wheelSpin;
        }
        const tlMat = car.isBraking ? car.tailBrakeMat : car.tailNormalMat;
        for (let b = 0; b < car.brakeMeshes.length; b++) {
          if (car.brakeMeshes[b].material !== tlMat) {
            car.brakeMeshes[b].material = tlMat;
          }
        }
        car.prevY = pose.y;
      }
    }

    // Gentle player-vehicle vs spline-traffic physical bumper response (prevents ghosting)
    if (player.inVehicle) {
      const pv = player.inVehicle;
      const pRad = pv.spec?.radius || 2.0;
      for (let i = 0; i < this.traffic.length; i++) {
        const car = this.traffic[i];
        if (Math.abs(pv.y - car.y) > 1.8) continue;
        const dx = pv.x - car.x;
        const dz = pv.z - car.z;
        const minD = pRad + car.length * 0.38;
        const distSq = dx * dx + dz * dz;
        if (distSq > 0.001 && distSq < minD * minD) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const nz = dz / dist;
          const push = minD - dist;
          pv.x += nx * push;
          pv.z += nz * push;
          const vn = pv.vx * nx + pv.vz * nz;
          if (vn < 0) {
            pv.vx -= 1.2 * vn * nx;
            pv.vz -= 1.2 * vn * nz;
            pv.vx *= 0.72;
            pv.vz *= 0.72;
          }
          car.speed = 0;
          car.isBraking = true;
        }
      }
    }
  }

  _updatePedestrians(dt, player, vehicles) {
    const peds = this.pedestrians;
    const count = peds.length;
    if (count === 0) return;

    // 1. Build O(N) spatial hash grid (3.0m cells, integer keys)
    const grid = new Map();
    const cellKey = (cx, cz) => ((cx + 512) << 11) | (cz + 512);
    for (let i = 0; i < count; i++) {
      const p = peds[i];
      const cx = Math.floor(p.x / 3.0);
      const cz = Math.floor(p.z / 3.0);
      const k = cellKey(cx, cz);
      let bucket = grid.get(k);
      if (!bucket) {
        bucket = [];
        grid.set(k, bucket);
      }
      bucket.push(p);
    }

    const props = this.world.propObstacles || [];
    const safeDt = Math.max(0.004, dt);

    // 2. Steer each pedestrian with priority-truncated forces
    for (let i = 0; i < count; i++) {
      const ped = peds[i];
      let targetVx = 0;
      let targetVz = 0;
      let maxSpd = ped.speed;

      // React if a fast player vehicle speeds right next to sidewalk
      if (ped.fleeTimer <= 0 && player.inVehicle && player.inVehicle.getSpeedKPH() > 28) {
        const dx = ped.x - player.x;
        const dz = ped.z - player.z;
        const d = Math.hypot(dx, dz);
        if (d < 8.5) {
          ped.fleeTimer = 2.2;
          ped.fleeVx = (dx / Math.max(0.1, d)) * 4.5;
          ped.fleeVz = (dz / Math.max(0.1, d)) * 4.5;
        }
      }

      let desDirX = 0;
      let desDirZ = -1;

      if (ped.fleeTimer > 0) {
        ped.fleeTimer -= dt;
        targetVx = ped.fleeVx;
        targetVz = ped.fleeVz;
        maxSpd = 5.2;
        const fl = Math.hypot(targetVx, targetVz);
        if (fl > 0.01) {
          desDirX = targetVx / fl;
          desDirZ = targetVz / fl;
        }
      } else {
        const z = ped.zone;
        // Project current position onto corridor spine
        const relX = ped.x - z.ax;
        const relZ = ped.z - z.az;
        const along = relX * z.dirX + relZ * z.dirZ;

        if (along >= z.len - 1.3) ped.dir = -1;
        else if (along <= 1.3) ped.dir = 1;

        const lookAheadAlong = THREE.MathUtils.clamp(along + ped.dir * 2.8, 0.8, z.len - 0.8);
        const goalX = z.ax + z.dirX * lookAheadAlong + z.perpX * ped.laneOffset;
        const goalZ = z.az + z.dirZ * lookAheadAlong + z.perpZ * ped.laneOffset;

        const gx = goalX - ped.x;
        const gz = goalZ - ped.z;
        const gDist = Math.max(0.01, Math.hypot(gx, gz));
        desDirX = gx / gDist;
        desDirZ = gz / gDist;
        targetVx = desDirX * ped.speed;
        targetVz = desDirZ * ped.speed;
      }

      // Priority steering accumulator: curb > crowd separation/sidestep > props & vehicles
      let steerX = 0;
      let steerZ = 0;

      // 2a. Soft curb sensor (steer away before ever stepping off the curb)
      const probeX = ped.x + desDirX * 0.85;
      const probeZ = ped.z + desDirZ * 0.85;
      const curbProbe = this.world.clampOffRoad(probeX, probeZ, 0.72);
      if (curbProbe.pushed) {
        const nLen = Math.hypot(curbProbe.nx, curbProbe.nz);
        if (nLen > 0.001) {
          steerX += (curbProbe.nx / nLen) * 6.4;
          steerZ += (curbProbe.nz / nLen) * 6.4;
        }
      }

      // 2b. Crowd separation + predictive side-stepping around nearby pedestrians
      const rightX = -desDirZ;
      const rightZ = desDirX;
      const pcx = Math.floor(ped.x / 3.0);
      const pcz = Math.floor(ped.z / 3.0);

      for (let ox = -1; ox <= 1; ox++) {
        for (let oz = -1; oz <= 1; oz++) {
          const bucket = grid.get(cellKey(pcx + ox, pcz + oz));
          if (!bucket) continue;
          for (let b = 0; b < bucket.length; b++) {
            const other = bucket[b];
            if (other === ped) continue;
            const toOtherX = other.x - ped.x;
            const toOtherZ = other.z - ped.z;
            const dSq = toOtherX * toOtherX + toOtherZ * toOtherZ;
            if (dSq > 6.76 || dSq < 1e-6) continue; // > 2.6m

            const d = Math.sqrt(dSq);
            const awayX = -toOtherX / d;
            const awayZ = -toOtherZ / d;

            // Direct personal-space repulsion when close
            if (d < 1.2) {
              const push = ((1.2 - d) / 1.2) * 4.8;
              steerX += awayX * push;
              steerZ += awayZ * push;
            }

            // Predictive lateral side-step when other pedestrian lies ahead in our path
            const fwdDot = toOtherX * desDirX + toOtherZ * desDirZ;
            if (fwdDot > -0.15 && d < 2.55) {
              const signedRight = toOtherX * rightX + toOtherZ * rightZ;
              if (Math.abs(signedRight) < 1.15) {
                // Step consistently past them (keep-left convention on neutral head-on, else widen offset)
                const evadeSign = Math.abs(signedRight) > 0.14 ? -Math.sign(signedRight) : -1;
                const prox = (2.55 - d) / 2.55;
                const sideForce = prox * 3.8;
                steerX += rightX * evadeSign * sideForce;
                steerZ += rightZ * evadeSign * sideForce;
              }
            }
          }
        }
      }

      // 2c. Avoid roadside trees & lamp poles cleanly
      for (let pIdx = 0; pIdx < props.length; pIdx++) {
        const pr = props[pIdx];
        const dx = ped.x - pr.x;
        const dz = ped.z - pr.z;
        const minClear = pr.r + 0.72;
        if (Math.abs(dx) > minClear || Math.abs(dz) > minClear) continue;
        const dSq = dx * dx + dz * dz;
        if (dSq < minClear * minClear && dSq > 1e-5) {
          const d = Math.sqrt(dSq);
          const push = ((minClear - d) / minClear) * 5.0;
          steerX += (dx / d) * push;
          steerZ += (dz / d) * push;
        }
      }

      // 2d. Steer politely around player & parked cars near curb
      if (!player.inVehicle) {
        const dx = ped.x - player.x;
        const dz = ped.z - player.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < 3.24 && dSq > 1e-5) {
          const d = Math.sqrt(dSq);
          const push = ((1.8 - d) / 1.8) * 3.6;
          steerX += (dx / d) * push;
          steerZ += (dz / d) * push;
        }
      }
      for (let vIdx = 0; vIdx < vehicles.length; vIdx++) {
        const v = vehicles[vIdx];
        const vr = (v.spec?.radius || 2.0) + 0.85;
        const dx = ped.x - v.x;
        const dz = ped.z - v.z;
        if (Math.abs(dx) > vr || Math.abs(dz) > vr) continue;
        const dSq = dx * dx + dz * dz;
        if (dSq < vr * vr && dSq > 1e-5) {
          const d = Math.sqrt(dSq);
          const push = ((vr - d) / vr) * 6.5;
          steerX += (dx / d) * push;
          steerZ += (dz / d) * push;
        }
      }

      // Priority truncation: avoidance budget takes priority before desired travel velocity
      const desiredVx = targetVx + steerX;
      const desiredVz = targetVz + steerZ;
      const dSpd = Math.hypot(desiredVx, desiredVz);
      let finalVx = desiredVx;
      let finalVz = desiredVz;
      if (dSpd > maxSpd * 1.15) {
        const s = (maxSpd * 1.15) / dSpd;
        finalVx *= s;
        finalVz *= s;
      }

      const blend = 1 - Math.exp(-8.5 * safeDt);
      ped.vx = THREE.MathUtils.lerp(ped.vx, finalVx, blend);
      ped.vz = THREE.MathUtils.lerp(ped.vz, finalVz, blend);

      ped.x += ped.vx * dt;
      ped.z += ped.vz * dt;

      // Hard wall/building collider resolution + hard curb containment
      const col = this.world.resolveCircleCollisions(ped.x, ped.z, 0.36, 0, 1.7);
      ped.x = col.x;
      ped.z = col.z;

      const roadGuard = this.world.clampOffRoad(ped.x, ped.z, 0.48);
      if (roadGuard.pushed) {
        ped.x = roadGuard.x;
        ped.z = roadGuard.z;
        const nLen = Math.hypot(roadGuard.nx, roadGuard.nz);
        if (nLen > 0.001) {
          const nx = roadGuard.nx / nLen;
          const nz = roadGuard.nz / nLen;
          const vn = ped.vx * nx + ped.vz * nz;
          if (vn < 0) {
            ped.vx -= vn * nx;
            ped.vz -= vn * nz;
          }
          if (ped.fleeTimer > 0) {
            const fn = ped.fleeVx * nx + ped.fleeVz * nz;
            if (fn < 0) {
              ped.fleeVx -= fn * nx;
              ped.fleeVz -= fn * nz;
            }
          }
        }
      }
    }

    // 3. Fast pairwise solid personal-radius guard (zero pedestrian overlap) + final curb lock
    for (let i = 0; i < count; i++) {
      const a = peds[i];
      const cx = Math.floor(a.x / 3.0);
      const cz = Math.floor(a.z / 3.0);
      for (let ox = -1; ox <= 1; ox++) {
        for (let oz = -1; oz <= 1; oz++) {
          const bucket = grid.get(cellKey(cx + ox, cz + oz));
          if (!bucket) continue;
          for (let b = 0; b < bucket.length; b++) {
            const other = bucket[b];
            if (other.id <= a.id) continue;
            const dx = a.x - other.x;
            const dz = a.z - other.z;
            const minSep = a.radius + other.radius + 0.04; // 0.72m
            const dSq = dx * dx + dz * dz;
            if (dSq < minSep * minSep && dSq > 1e-6) {
              const d = Math.sqrt(dSq);
              const push = (minSep - d) * 0.5;
              const nx = dx / d;
              const nz = dz / d;
              a.x += nx * push;
              a.z += nz * push;
              other.x -= nx * push;
              other.z -= nz * push;
            }
          }
        }
      }
      const guard = this.world.clampOffRoad(a.x, a.z, 0.48);
      a.x = guard.x;
      a.z = guard.z;
    }

    // 4. Sync 3D positions, smooth heading yaw, articulated walk cycles & distance visibility cull
    const refX = player.x;
    const refZ = player.z;
    const maxVisDistSq = 145 * 145;
    for (let i = 0; i < count; i++) {
      const ped = peds[i];
      const dSq = (ped.x - refX) * (ped.x - refX) + (ped.z - refZ) * (ped.z - refZ);
      const visible = dSq <= maxVisDistSq;
      if (ped.group.visible !== visible) ped.group.visible = visible;
      if (!visible) continue;

      const speedNow = Math.hypot(ped.vx, ped.vz);

      if (speedNow > 0.15) {
        const targetYaw = Math.atan2(-ped.vx, -ped.vz);
        let diff = targetYaw - ped.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        ped.yaw += diff * Math.min(1, 10 * safeDt);
      }

      ped.phase += dt * (2.5 + speedNow * 3.4);
      const strideAmp = THREE.MathUtils.clamp(speedNow * 0.3, 0.1, 0.65);
      const swing = Math.sin(ped.phase) * strideAmp;
      const bob = Math.abs(Math.sin(ped.phase)) * 0.035;

      ped.group.position.set(ped.x, bob, ped.z);
      ped.group.rotation.y = ped.yaw;
      ped.legL.rotation.x = swing;
      ped.legR.rotation.x = -swing;
      if (ped.armL && ped.armR) {
        ped.armL.rotation.x = -swing * 0.72;
        ped.armR.rotation.x = swing * 0.72;
      }
    }
  }

  update(dt, player, vehicles = []) {
    // Wanted decay over time when calm
    if (this.wantedLevel > 0) {
      this.wantedDecayTimer -= dt;
      if (this.wantedDecayTimer <= 0) {
        this.wantedLevel = Math.max(0, this.wantedLevel - 1);
        this.wantedDecayTimer = 12;
      }
    }

    // Update sidewalk crowd steering across Thane City
    this._updatePedestrians(dt, player, vehicles);

    // Update Spline AI Traffic across all lanes
    this._updateTraffic(dt, player, vehicles);

    // Police Interceptor AI chase when Wanted > 0
    for (const v of vehicles) {
      if (!v.isPoliceAI || v.occupied) continue;
      if (this.wantedLevel > 0) {
        const dx = player.x - v.x;
        const dz = player.z - v.z;
        const dist = Math.hypot(dx, dz);
        const targetYaw = Math.atan2(-dx, -dz);
        let diff = targetYaw - v.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        v.sirenOn = true;
        v.update(dt, null, this.world, this.world.nightFactor, {
          throttle: dist > 10 ? 0.85 : 0,
          steer: THREE.MathUtils.clamp(diff * 2.2, -1, 1),
          handbrake: dist <= 10,
        });
      }
    }
  }
}
