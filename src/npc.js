import * as THREE from 'three';
import { getFlyoverDeckHeight } from './world.js';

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
    const shirts = [0xef4444, 0xf59e0b, 0x10b981, 0x8b5cf6, 0xec4899, 0x06b6d4, 0xf97316];
    const pants = [0x1f2937, 0x334155, 0x475569, 0x3b2f2f];
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xc68b59, roughness: 0.7 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x181414, roughness: 0.88 });

    const paths = [
      { ax: -11.5, az: -62, bx: -11.5, bz: 48 }, // Brahmand Main West footpath
      { ax: 11.5, az: -62, bx: 11.5, bz: -18 },  // Brahmand Main East footpath
      { ax: -215, az: -138, bx: -132, bz: -138 }, // Upvan Lake promenade
      { ax: 155.2, az: 16, bx: 155.2, bz: 68 },     // Talao Pali promenade
      { ax: 162, az: -6, bx: 215, bz: -6 },       // Station Market footpath
      { ax: -55, az: 11, bx: 55, bz: 11 },        // Brahmand Cross Lane
      { ax: 152, az: -195, bx: 152, bz: -136 },   // Hiranandani park walk
    ];

    const bodyGeo = new THREE.BoxGeometry(0.4, 0.56, 0.24);
    const legGeo = new THREE.BoxGeometry(0.16, 0.68, 0.16);
    const headGeo = new THREE.BoxGeometry(0.26, 0.28, 0.26);

    for (let i = 0; i < 16; i++) {
      const p = paths[i % paths.length];
      const t = (i * 0.37) % 1;
      const g = new THREE.Group();
      const sMat = new THREE.MeshStandardMaterial({ color: shirts[i % shirts.length], roughness: 0.75 });
      const pMat = new THREE.MeshStandardMaterial({ color: pants[i % pants.length], roughness: 0.85 });

      const torso = new THREE.Mesh(bodyGeo, sMat);
      torso.position.y = 1.05;
      torso.castShadow = true;
      g.add(torso);

      const head = new THREE.Mesh(headGeo, skinMat);
      head.position.y = 1.5;
      head.castShadow = true;
      g.add(head);

      const hair = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 0.28), hairMat);
      hair.position.set(0, 1.63, 0.01);
      g.add(hair);

      const legL = new THREE.Mesh(legGeo, pMat);
      legL.position.set(-0.1, 0.38, 0);
      g.add(legL);
      const legR = new THREE.Mesh(legGeo, pMat);
      legR.position.set(0.1, 0.38, 0);
      g.add(legR);

      const x = THREE.MathUtils.lerp(p.ax, p.bx, t);
      const z = THREE.MathUtils.lerp(p.az, p.bz, t);
      g.position.set(x, 0, z);
      this.scene.add(g);

      this.pedestrians.push({
        group: g,
        legL,
        legR,
        path: p,
        t,
        dir: i % 2 === 0 ? 1 : -1,
        speed: 1.4 + (i % 3) * 0.45,
        fleeTimer: 0,
        fleeVx: 0,
        fleeVz: 0,
        phase: i * 0.9,
      });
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
    const headMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfff1c4,
      emissiveIntensity: 0.85,
      roughness: 0.2,
    });
    const tailNormalMat = new THREE.MeshStandardMaterial({
      color: 0x991b1b,
      emissive: 0xef4444,
      emissiveIntensity: 0.45,
      roughness: 0.25,
    });
    const tailBrakeMat = new THREE.MeshStandardMaterial({
      color: 0xb91c1c,
      emissive: 0xff0808,
      emissiveIntensity: 1.85,
      roughness: 0.18,
    });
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

  update(dt, player, vehicles = []) {
    // Wanted decay over time when calm
    if (this.wantedLevel > 0) {
      this.wantedDecayTimer -= dt;
      if (this.wantedDecayTimer <= 0) {
        this.wantedLevel = Math.max(0, this.wantedLevel - 1);
        this.wantedDecayTimer = 12;
      }
    }

    // Update pedestrians (patrol footpath or flee from cars / shots)
    for (const ped of this.pedestrians) {
      const pos = ped.group.position;
      if (ped.fleeTimer > 0) {
        ped.fleeTimer -= dt;
        const nx = pos.x + ped.fleeVx * dt;
        const nz = pos.z + ped.fleeVz * dt;
        const col = this.world.resolveCircleCollisions(nx, nz, 0.45, 0, 1.7);
        pos.x = col.x;
        pos.z = col.z;
        ped.group.rotation.y = Math.atan2(-ped.fleeVx, -ped.fleeVz);
        ped.phase += dt * 13;
      } else {
        if (player.inVehicle && player.inVehicle.getSpeedKPH() > 28) {
          const dx = pos.x - player.x;
          const dz = pos.z - player.z;
          const d = Math.hypot(dx, dz);
          if (d < 8.5) {
            ped.fleeTimer = 2.4;
            ped.fleeVx = (dx / Math.max(0.1, d)) * 4.5;
            ped.fleeVz = (dz / Math.max(0.1, d)) * 4.5;
          }
        }
        const p = ped.path;
        const len = Math.max(1, Math.hypot(p.bx - p.ax, p.bz - p.az));
        ped.t += (ped.dir * ped.speed * dt) / len;
        if (ped.t >= 1) {
          ped.t = 1;
          ped.dir = -1;
        } else if (ped.t <= 0) {
          ped.t = 0;
          ped.dir = 1;
        }
        const tx = THREE.MathUtils.lerp(p.ax, p.bx, ped.t);
        const tz = THREE.MathUtils.lerp(p.az, p.bz, ped.t);
        const vx = tx - pos.x;
        const vz = tz - pos.z;
        pos.x = tx;
        pos.z = tz;
        if (Math.hypot(vx, vz) > 0.001) {
          ped.group.rotation.y = Math.atan2(-vx, -vz);
        }
        ped.phase += dt * 6.8;
      }
      const swing = Math.sin(ped.phase) * 0.55;
      ped.legL.rotation.x = swing;
      ped.legR.rotation.x = -swing;
    }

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
