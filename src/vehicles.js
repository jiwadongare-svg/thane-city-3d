import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { makeCanvasTexture, getEmissiveMapPack } from './assets.js';

/**
 * Vehicle specifications for Thane City 3D (6 distinct drivable classes).
 */
export const VEHICLE_SPECS = {
  coupe: {
    id: 'coupe',
    name: 'Thane GT',
    label: 'Sports Coupe',
    shape: 'coupe',
    maxSpeed: 39,
    reverseSpeed: 12,
    accel: 23,
    brakeForce: 36,
    drag: 0.72,
    turnRate: 2.38,
    gripNormal: 9.2,
    gripDrift: 2.35,
    radius: 2.1,
    bodyColor: 0xd93829,
    accentColor: 0xf5b93a,
    plate: 'MH 04 GT 01',
    price: 0,
    susp: { heaveK: 135, heaveC: 11.2, pitchK: 110, pitchC: 9.0, rollK: 120, rollC: 9.6, diveGain: 0.0032, rollGain: 0.0044, maxTravel: 0.16 },
  },
  suv: {
    id: 'suv',
    name: 'Sahyadri 4x4',
    label: 'SUV',
    shape: 'suv',
    maxSpeed: 31,
    reverseSpeed: 10,
    accel: 17,
    brakeForce: 30,
    drag: 0.85,
    turnRate: 1.95,
    gripNormal: 8.6,
    gripDrift: 3.1,
    radius: 2.35,
    bodyColor: 0x1e293b,
    accentColor: 0x94a3b8,
    plate: 'MH 04 SV 44',
    price: 4500,
    susp: { heaveK: 88, heaveC: 8.4, pitchK: 75, pitchC: 7.2, rollK: 72, rollC: 6.8, diveGain: 0.0045, rollGain: 0.0068, maxTravel: 0.24 },
  },
  hatchback: {
    id: 'hatchback',
    name: 'City Pulse',
    label: 'Hatchback',
    shape: 'hatchback',
    maxSpeed: 29,
    reverseSpeed: 9,
    accel: 18,
    brakeForce: 30,
    drag: 0.86,
    turnRate: 2.65,
    gripNormal: 9.4,
    gripDrift: 2.9,
    radius: 1.85,
    bodyColor: 0x2563eb,
    accentColor: 0x38bdf8,
    plate: 'MH 04 HB 12',
    price: 2000,
    susp: { heaveK: 105, heaveC: 9.2, pitchK: 88, pitchC: 8.0, rollK: 86, rollC: 7.8, diveGain: 0.0038, rollGain: 0.0058, maxTravel: 0.18 },
  },
  auto: {
    id: 'auto',
    name: 'MH-04 Rickshaw',
    label: 'Auto-Rickshaw',
    shape: 'auto',
    maxSpeed: 22,
    reverseSpeed: 7,
    accel: 16,
    brakeForce: 25,
    drag: 0.96,
    turnRate: 3.25,
    gripNormal: 8.2,
    gripDrift: 3.7,
    radius: 1.48,
    bodyColor: 0x134e3a, // classic Maharashtra green-and-yellow auto
    accentColor: 0xfacc15,
    plate: 'MH 04 AR 77',
    price: 1200,
    susp: { heaveK: 92, heaveC: 7.4, pitchK: 78, pitchC: 6.6, rollK: 66, rollC: 6.0, diveGain: 0.0048, rollGain: 0.0085, maxTravel: 0.2 },
  },
  police: {
    id: 'police',
    name: 'Thane Police',
    label: 'Police Interceptor',
    shape: 'police',
    maxSpeed: 41,
    reverseSpeed: 13,
    accel: 25,
    brakeForce: 38,
    drag: 0.72,
    turnRate: 2.45,
    gripNormal: 9.5,
    gripDrift: 2.5,
    radius: 2.15,
    bodyColor: 0xf8fafc,
    accentColor: 0x1d4ed8,
    plate: 'MH 04 P 100',
    price: 9000,
    susp: { heaveK: 128, heaveC: 10.8, pitchK: 105, pitchC: 8.8, rollK: 115, rollC: 9.4, diveGain: 0.0034, rollGain: 0.0048, maxTravel: 0.18 },
  },
  roadster: {
    id: 'roadster',
    name: 'Hiranandani Evo',
    label: 'Supercar',
    shape: 'coupe',
    maxSpeed: 45,
    reverseSpeed: 13,
    accel: 28,
    brakeForce: 40,
    drag: 0.68,
    turnRate: 2.52,
    gripNormal: 9.6,
    gripDrift: 2.2,
    radius: 2.1,
    bodyColor: 0xf97316,
    accentColor: 0x0f172a,
    plate: 'MH 04 EV 99',
    price: 12000,
    susp: { heaveK: 155, heaveC: 12.6, pitchK: 130, pitchC: 10.4, rollK: 145, rollC: 11.2, diveGain: 0.0026, rollGain: 0.0038, maxTravel: 0.14 },
  },
};

export class Vehicle {
  constructor(spec, x, z, yaw = 0, scene = null) {
    this.spec = spec;
    this.id = spec.id;
    this.name = spec.name;
    this.x = x;
    this.y = 0;
    this.z = z;
    this.vx = 0;
    this.vz = 0;
    this.yaw = yaw;
    this.steerAngle = 0;
    this.speed = 0;
    this.prevFwdVel = 0;
    this.prevMeanGroundY = 0;

    // 3-DOF damped spring-damper body suspension state
    this.suspHeave = 0;
    this.suspHeaveVel = 0;
    this.pitch = 0;
    this.suspPitchVel = 0;
    this.roll = 0;
    this.suspRollVel = 0;

    this.wheelSpin = 0;
    this.isDrifting = false;
    this.isBraking = false;
    this.occupied = false;
    this.sirenOn = spec.shape === 'police';
    this.isTraffic = false;
    this.isPoliceAI = false;

    this.group = new THREE.Group();
    this.bodyPivot = new THREE.Group();
    this.group.add(this.bodyPivot);

    this.wheels = []; // { steerPivot, wheelMesh, lx, baseY, lz, radius, isFront, groundY }
    this.wheelPivots = [];
    this.wheelMeshes = [];
    this.brakeLights = [];
    this.headlightMeshes = [];
    this.sirenRed = null;
    this.sirenBlue = null;
    this.headlightSpot = null;

    this._buildMeshByShape();
    this._buildDriftSmoke();
    this.syncMesh();

    if (scene) {
      scene.add(this.group);
    }
  }

  _makePlateMesh(text) {
    const tex = makeCanvasTexture(256, 64, (ctx, w, h) => {
      ctx.fillStyle = this.spec.shape === 'auto' ? '#facc15' : '#f8fafc';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, w - 6, h - 6);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 34px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, w / 2, h / 2 + 2);
    });
    return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4 });
  }

  _addWheels(positions, tireRadius = 0.36, tireWidth = 0.28) {
    const rubberMat = new THREE.MeshStandardMaterial({ color: 0x191c22, roughness: 0.9 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.22 });
    const tireGeo = new THREE.CylinderGeometry(tireRadius, tireRadius, tireWidth, 14);
    tireGeo.rotateZ(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(tireRadius * 0.6, tireRadius * 0.6, tireWidth + 0.02, 10);
    rimGeo.rotateZ(Math.PI / 2);

    for (const [wx, wy, wz, isFront] of positions) {
      const steerPivot = new THREE.Group();
      steerPivot.position.set(wx, wy, wz);
      const wheelMesh = new THREE.Group();
      const tire = new THREE.Mesh(tireGeo, rubberMat);
      tire.castShadow = true;
      wheelMesh.add(tire);
      wheelMesh.add(new THREE.Mesh(rimGeo, chromeMat));
      steerPivot.add(wheelMesh);
      this.group.add(steerPivot);
      this.wheelMeshes.push(wheelMesh);
      this.wheels.push({
        steerPivot,
        wheelMesh,
        lx: wx,
        baseY: wy,
        lz: wz,
        radius: tireRadius,
        isFront,
        groundY: 0,
      });
      if (isFront) this.wheelPivots.push(steerPivot);
    }
  }

  _buildLightsAndSpot(frontZ, rearZ, y, halfW, withSpot = true) {
    const ePack = getEmissiveMapPack();
    const headMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      map: ePack.headLightMap,
      emissive: 0xfff3cc,
      emissiveMap: ePack.headLightMap,
      emissiveIntensity: 0.18,
      roughness: 0.15,
    });
    for (const sx of [-halfW, halfW]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.15, 0.1), headMat);
      hl.position.set(sx, y, frontZ);
      this.bodyPivot.add(hl);
      this.headlightMeshes.push(hl);

      const tailMat = new THREE.MeshStandardMaterial({
        color: 0x7f1d1d,
        map: ePack.tailLightMap,
        emissive: 0xff3b3b,
        emissiveMap: ePack.tailLightMap,
        emissiveIntensity: 0.12,
        roughness: 0.18,
      });
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.15, 0.09), tailMat);
      tl.position.set(sx, y, rearZ);
      this.bodyPivot.add(tl);
      this.brakeLights.push(tailMat);
    }
    if (withSpot) {
      this.headlightSpot = new THREE.SpotLight(0xfff1c9, 0, 40, Math.PI * 0.25, 0.48, 1.3);
      this.headlightSpot.position.set(0, y + 0.2, frontZ + 0.1);
      this.headlightSpot.target.position.set(0, 0.0, frontZ - 16);
      this.bodyPivot.add(this.headlightSpot);
      this.bodyPivot.add(this.headlightSpot.target);
    }
  }

  _buildMeshByShape() {
    const shape = this.spec.shape;
    // Two-layer automotive clear coat: deep metallic color base + mirror-smooth glossy lacquer layer
    const paintMat = new THREE.MeshPhysicalMaterial({
      color: this.spec.bodyColor,
      metalness: shape === 'auto' ? 0.35 : 0.62,
      roughness: shape === 'auto' ? 0.36 : 0.3,
      clearcoat: 1.0,
      clearcoatRoughness: shape === 'auto' ? 0.06 : 0.025,
      ior: 1.56,
      reflectivity: 1.0,
      specularIntensity: 1.0,
      specularColor: new THREE.Color(0xffffff),
      envMapIntensity: 1.55,
    });
    const accentMat = new THREE.MeshPhysicalMaterial({
      color: this.spec.accentColor,
      metalness: 0.48,
      roughness: 0.28,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      ior: 1.52,
      envMapIntensity: 1.35,
    });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x141923, roughness: 0.5, metalness: 0.3 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x15273a,
      metalness: 0.15,
      roughness: 0.03,
      clearcoat: 1.0,
      clearcoatRoughness: 0.015,
      ior: 1.52,
      envMapIntensity: 1.6,
      transparent: true,
      opacity: 0.86,
    });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.94, roughness: 0.12 });
    const plateMat = this._makePlateMesh(this.spec.plate);

    if (shape === 'auto') {
      // Iconic Maharashtra Black/Green & Yellow 3-Wheeler Auto-Rickshaw with glossy enamel coat!
      const base = new THREE.Mesh(new RoundedBoxGeometry(1.36, 0.58, 2.65, 3, 0.1), paintMat);
      base.position.set(0, 0.58, 0.05);
      base.castShadow = true;
      this.bodyPivot.add(base);

      const hood = new THREE.Mesh(new RoundedBoxGeometry(1.32, 0.36, 0.72, 3, 0.09), accentMat);
      hood.position.set(0, 0.85, -1.02);
      this.bodyPivot.add(hood);

      const canopy = new THREE.Mesh(new RoundedBoxGeometry(1.36, 0.18, 2.15, 3, 0.07), accentMat);
      canopy.position.set(0, 1.72, 0.22);
      canopy.castShadow = true;
      this.bodyPivot.add(canopy);

      const backCurtain = new THREE.Mesh(new RoundedBoxGeometry(1.34, 0.88, 0.22, 2, 0.05), paintMat);
      backCurtain.position.set(0, 1.28, 1.2);
      this.bodyPivot.add(backCurtain);

      for (const sx of [-0.62, 0.62]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.9, 6), trimMat);
        post.position.set(sx, 1.3, -0.78);
        this.bodyPivot.add(post);
      }

      const wind = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.56, 0.06), glassMat);
      wind.position.set(0, 1.34, -0.82);
      this.bodyPivot.add(wind);

      const rearPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.16), plateMat);
      rearPlate.position.set(0, 0.54, 1.39);
      this.bodyPivot.add(rearPlate);

      this._buildLightsAndSpot(-1.38, 1.38, 0.68, 0.42, true);
      this._addWheels(
        [
          [0, 0.26, -1.05, true],
          [-0.68, 0.26, 0.95, false],
          [0.68, 0.26, 0.95, false],
        ],
        0.26,
        0.2
      );
      return;
    }

    if (shape === 'suv') {
      const chassis = new THREE.Mesh(new RoundedBoxGeometry(2.08, 0.74, 4.7, 4, 0.14), paintMat);
      chassis.position.set(0, 0.74, 0);
      chassis.castShadow = true;
      chassis.receiveShadow = true;
      this.bodyPivot.add(chassis);

      const cabin = new THREE.Mesh(new RoundedBoxGeometry(1.88, 0.72, 3.05, 3, 0.12), glassMat);
      cabin.position.set(0, 1.42, 0.42);
      cabin.castShadow = true;
      this.bodyPivot.add(cabin);

      const roof = new THREE.Mesh(new RoundedBoxGeometry(1.84, 0.18, 2.95, 3, 0.07), paintMat);
      roof.position.set(0, 1.82, 0.42);
      roof.castShadow = true;
      this.bodyPivot.add(roof);

      for (const rx of [-0.74, 0.74]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 2.3), chromeMat);
        rail.position.set(rx, 1.94, 0.42);
        this.bodyPivot.add(rail);
      }
      const bullbar = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.22, 0.16), chromeMat);
      bullbar.position.set(0, 0.62, -2.42);
      this.bodyPivot.add(bullbar);

      const rearSpare = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.24, 14), trimMat);
      rearSpare.rotation.x = Math.PI / 2;
      rearSpare.position.set(0, 1.0, 2.42);
      this.bodyPivot.add(rearSpare);

      const rearPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.16), plateMat);
      rearPlate.position.set(0, 0.56, 2.36);
      this.bodyPivot.add(rearPlate);

      this._buildLightsAndSpot(-2.36, 2.36, 0.84, 0.72, true);
      this._addWheels(
        [
          [-1.02, 0.44, -1.48, true],
          [1.02, 0.44, -1.48, true],
          [-1.02, 0.44, 1.48, false],
          [1.02, 0.44, 1.48, false],
        ],
        0.44,
        0.32
      );
      return;
    }

    if (shape === 'hatchback') {
      const chassis = new THREE.Mesh(new RoundedBoxGeometry(1.82, 0.6, 3.62, 4, 0.14), paintMat);
      chassis.position.set(0, 0.58, 0);
      chassis.castShadow = true;
      chassis.receiveShadow = true;
      this.bodyPivot.add(chassis);

      const cabin = new THREE.Mesh(new RoundedBoxGeometry(1.56, 0.58, 2.25, 3, 0.12), glassMat);
      cabin.position.set(0, 1.14, 0.34);
      cabin.castShadow = true;
      this.bodyPivot.add(cabin);

      const roof = new THREE.Mesh(new RoundedBoxGeometry(1.52, 0.14, 2.1, 3, 0.06), accentMat);
      roof.position.set(0, 1.46, 0.36);
      this.bodyPivot.add(roof);

      const rearPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.15), plateMat);
      rearPlate.position.set(0, 0.52, 1.81);
      this.bodyPivot.add(rearPlate);

      this._buildLightsAndSpot(-1.81, 1.81, 0.66, 0.62, true);
      this._addWheels(
        [
          [-0.9, 0.33, -1.16, true],
          [0.9, 0.33, -1.16, true],
          [-0.9, 0.33, 1.16, false],
          [0.9, 0.33, 1.16, false],
        ],
        0.33,
        0.24
      );
      return;
    }

    // Coupe / Roadster / Police Interceptor — beveled showroom curves catch sky & crisp sun ribbon!
    const isPolice = shape === 'police';
    const chassis = new THREE.Mesh(new RoundedBoxGeometry(1.96, 0.58, 4.48, 4, 0.14), paintMat);
    chassis.position.set(0, 0.56, 0);
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    this.bodyPivot.add(chassis);

    const skirt = new THREE.Mesh(new RoundedBoxGeometry(2.04, 0.14, 4.56, 2, 0.05), isPolice ? accentMat : trimMat);
    skirt.position.set(0, 0.32, 0);
    this.bodyPivot.add(skirt);

    const hood = new THREE.Mesh(new RoundedBoxGeometry(1.86, 0.22, 1.62, 4, 0.09), paintMat);
    hood.position.set(0, 0.82, -1.35);
    hood.rotation.x = 0.085;
    hood.castShadow = true;
    this.bodyPivot.add(hood);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(isPolice ? 1.98 : 0.26, 0.03, isPolice ? 1.2 : 4.28), accentMat);
    stripe.position.set(0, isPolice ? 0.86 : 0.865, isPolice ? 0.2 : 0);
    this.bodyPivot.add(stripe);

    const cabin = new THREE.Mesh(new RoundedBoxGeometry(1.64, 0.52, 2.02, 4, 0.13), glassMat);
    cabin.position.set(0, 1.08, 0.25);
    cabin.castShadow = true;
    this.bodyPivot.add(cabin);

    const roof = new THREE.Mesh(new RoundedBoxGeometry(1.54, 0.16, 1.58, 4, 0.07), paintMat);
    roof.position.set(0, 1.35, 0.32);
    roof.castShadow = true;
    this.bodyPivot.add(roof);

    if (isPolice) {
      // Flashing red & blue roof lightbar!
      const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.09, 0.28), trimMat);
      barBase.position.set(0, 1.43, 0.22);
      this.bodyPivot.add(barBase);
      const rMat = new THREE.MeshStandardMaterial({ color: 0xff2222, emissive: 0xff1111, emissiveIntensity: 1.8 });
      const bMat = new THREE.MeshStandardMaterial({ color: 0x2266ff, emissive: 0x1155ff, emissiveIntensity: 1.8 });
      this.sirenRed = rMat;
      this.sirenBlue = bMat;
      const rl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.24), rMat);
      rl.position.set(-0.32, 1.52, 0.22);
      this.bodyPivot.add(rl);
      const bl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.24), bMat);
      bl.position.set(0.32, 1.52, 0.22);
      this.bodyPivot.add(bl);
    } else {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.09, 0.42), trimMat);
      wing.position.set(0, 1.18, 1.98);
      wing.castShadow = true;
      this.bodyPivot.add(wing);
      for (const sx of [-0.65, 0.65]) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.22), trimMat);
        strut.position.set(sx, 0.98, 1.98);
        this.bodyPivot.add(strut);
      }
    }

    for (const sx of [-1.02, 1.02]) {
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.18), paintMat);
      mirror.position.set(sx, 0.92, -0.58);
      this.bodyPivot.add(mirror);
    }
    for (const ex of [-0.52, 0.52]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.22, 10), chromeMat);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(ex, 0.36, 2.25);
      this.bodyPivot.add(pipe);
    }

    const rearPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.16), plateMat);
    rearPlate.position.set(0, 0.54, 2.24);
    this.bodyPivot.add(rearPlate);
    const frontPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.16), plateMat);
    frontPlate.position.set(0, 0.48, -2.24);
    frontPlate.rotation.y = Math.PI;
    this.bodyPivot.add(frontPlate);

    this._buildLightsAndSpot(-2.21, 2.21, 0.66, 0.66, true);
    this._addWheels(
      [
        [-0.98, 0.36, -1.36, true],
        [0.98, 0.36, -1.36, true],
        [-0.98, 0.36, 1.36, false],
        [0.98, 0.36, 1.36, false],
      ],
      0.36,
      0.28
    );
  }

  _buildDriftSmoke() {
    this.smokeParticles = [];
    const geo = new THREE.SphereGeometry(0.22, 6, 6);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xdbe2ea,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
    });
    this.smokePool = new THREE.Group();
    for (let i = 0; i < 16; i++) {
      const p = new THREE.Mesh(geo, mat.clone());
      p.visible = false;
      this.smokePool.add(p);
      this.smokeParticles.push({ mesh: p, life: 0, maxLife: 0.42, vx: 0, vy: 0, vz: 0 });
    }
    this._smokeIdx = 0;
    this._smokeTimer = 0;
  }

  attachEffectsTo(scene) {
    scene.add(this.smokePool);
  }

  _spawnSmoke(wx, wy, wz) {
    const slot = this.smokeParticles[this._smokeIdx];
    this._smokeIdx = (this._smokeIdx + 1) % this.smokeParticles.length;
    slot.life = slot.maxLife;
    slot.mesh.position.set(wx, wy + 0.18, wz);
    slot.mesh.scale.setScalar(0.8);
    slot.mesh.material.opacity = 0.42;
    slot.mesh.visible = true;
    slot.vx = (Math.random() - 0.5) * 1.2;
    slot.vy = 0.7 + Math.random() * 0.5;
    slot.vz = (Math.random() - 0.5) * 1.2;
  }

  getForwardVector() {
    return { x: -Math.sin(this.yaw), z: -Math.cos(this.yaw) };
  }

  getRightVector() {
    return { x: Math.cos(this.yaw), z: -Math.sin(this.yaw) };
  }

  getSpeedKPH() {
    return Math.round(Math.hypot(this.vx, this.vz) * 3.6);
  }

  getGearLabel() {
    if (this.speed < -0.6) return 'R';
    const kph = Math.abs(this.speed) * 3.6;
    if (kph < 2) return 'N';
    if (kph < 28) return '1';
    if (kph < 55) return '2';
    if (kph < 84) return '3';
    if (kph < 115) return '4';
    return '5';
  }

  update(dt, input, world, nightFactor = 0, aiInput = null) {
    const s = this.spec;
    const activeInput = aiInput ?? (this.occupied ? input : null);
    const throttle = activeInput ? activeInput.throttle : 0;
    const steerInput = activeInput ? activeInput.steer : 0;
    const handbrake = activeInput ? activeInput.handbrake : true;

    const fwd = this.getForwardVector();
    const right = this.getRightVector();

    let fwdVel = this.vx * fwd.x + this.vz * fwd.z;
    let latVel = this.vx * right.x + this.vz * right.z;

    this.isBraking = false;
    if (throttle > 0.05) {
      fwdVel += s.accel * throttle * dt;
    } else if (throttle < -0.05) {
      if (fwdVel > 1.0) {
        fwdVel += s.brakeForce * throttle * dt;
        this.isBraking = true;
      } else {
        fwdVel += s.accel * 0.72 * throttle * dt;
      }
    }

    if (handbrake) {
      const decel = (activeInput ? 16 : 22) * dt;
      if (Math.abs(fwdVel) <= decel) fwdVel = 0;
      else fwdVel -= Math.sign(fwdVel) * decel;
      if (activeInput) this.isBraking = true;
    }

    fwdVel *= Math.exp(-s.drag * dt * 0.45);
    fwdVel = THREE.MathUtils.clamp(fwdVel, -s.reverseSpeed, s.maxSpeed);

    const targetSteer = steerInput * 0.5;
    this.steerAngle = THREE.MathUtils.lerp(this.steerAngle, targetSteer, 1 - Math.exp(-12 * dt));
    const speedFactor = THREE.MathUtils.clamp(Math.abs(fwdVel) / 6.0, 0, 1);
    const revSign = fwdVel >= -0.1 ? 1 : -1;
    const driftBonus = handbrake && Math.abs(fwdVel) > 6 ? 1.38 : 1.0;
    this.yaw += steerInput * s.turnRate * speedFactor * driftBonus * revSign * dt;

    const nf = this.getForwardVector();
    const nr = this.getRightVector();
    const isDrifting =
      this.occupied &&
      Math.abs(fwdVel) > 7 &&
      ((handbrake && Math.abs(steerInput) > 0.15) || Math.abs(latVel) > 3.6);
    this.isDrifting = isDrifting;

    const grip = isDrifting ? s.gripDrift : s.gripNormal;
    latVel *= Math.exp(-grip * dt);

    this.vx = nf.x * fwdVel + nr.x * latVel;
    this.vz = nf.z * fwdVel + nr.z * latVel;
    this.speed = fwdVel;

    const col = world.resolveCircleCollisions(this.x + this.vx * dt, this.z + this.vz * dt, s.radius, this.y, 1.4);
    this.x = col.x;
    this.z = col.z;
    let impactImpulse = 0;
    if (col.hit) {
      const len = Math.hypot(col.nx, col.nz);
      if (len > 0.001) {
        const nx = col.nx / len;
        const nz = col.nz / len;
        const dot = this.vx * nx + this.vz * nz;
        if (dot < 0) {
          impactImpulse = Math.min(1.5, Math.abs(dot) * 0.06);
          this.vx -= 1.35 * dot * nx;
          this.vz -= 1.35 * dot * nz;
          this.vx *= 0.72;
          this.vz *= 0.72;
        }
      }
    }

    // ------------------------------------------------------------------
    // Step 4: Spring Suspension + Per-Wheel Ground Contact Tracking
    // ------------------------------------------------------------------
    const cosY = Math.cos(this.yaw);
    const sinY = Math.sin(this.yaw);
    let sumY = 0;
    let frontSumY = 0;
    let frontCount = 0;
    let rearSumY = 0;
    let rearCount = 0;
    let leftSumY = 0;
    let leftCount = 0;
    let rightSumY = 0;
    let rightCount = 0;

    const wheelTrackLerp = 1 - Math.exp(-52 * dt);
    for (let i = 0; i < this.wheels.length; i++) {
      const w = this.wheels[i];
      // Transform local wheel offset (lx, lz) into world XZ
      const wx = this.x + w.lx * cosY + w.lz * sinY;
      const wz = this.z - w.lx * sinY + w.lz * cosY;
      const targetGY = world.getGroundHeight(wx, wz, this.y);
      w.groundY = THREE.MathUtils.lerp(w.groundY, targetGY, wheelTrackLerp);

      sumY += w.groundY;
      if (w.lz < 0) {
        frontSumY += w.groundY;
        frontCount++;
      } else {
        rearSumY += w.groundY;
        rearCount++;
      }
      if (w.lx < -0.1) {
        leftSumY += w.groundY;
        leftCount++;
      } else if (w.lx > 0.1) {
        rightSumY += w.groundY;
        rightCount++;
      }
    }

    const meanGroundY = this.wheels.length ? sumY / this.wheels.length : world.getGroundHeight(this.x, this.z, this.y);
    const groundDelta = meanGroundY - this.prevMeanGroundY;
    this.prevMeanGroundY = meanGroundY;

    // Wheels/axles track mean road height smoothly; spring absorbs rapid vertical bumps!
    const prevCarY = this.y;
    this.y = THREE.MathUtils.lerp(this.y, meanGroundY, 1 - Math.exp(-26 * dt));
    const roadStepErr = meanGroundY - this.y;

    const frontMeanY = frontCount ? frontSumY / frontCount : meanGroundY;
    const rearMeanY = rearCount ? rearSumY / rearCount : meanGroundY;
    const leftMeanY = leftCount ? leftSumY / leftCount : meanGroundY;
    const rightMeanY = rightCount ? rightSumY / rightCount : meanGroundY;

    // Road geometry slope angles
    const roadPitch = Math.atan2(frontMeanY - rearMeanY, 2.7);
    const roadRoll = Math.atan2(rightMeanY - leftMeanY, 1.8);

    // Inertial longitudinal acceleration (negative = braking -> front nose dips!)
    const safeDt = Math.max(0.004, dt);
    const fwdAccel = THREE.MathUtils.clamp((fwdVel - this.prevFwdVel) / safeDt, -42, 32);
    this.prevFwdVel = fwdVel;

    // Inertial lateral centrifugal acceleration during turns (positive = left turn -> body leans right!)
    const yawRate = steerInput * s.turnRate * speedFactor * driftBonus * revSign;
    const latAccel = THREE.MathUtils.clamp(fwdVel * yawRate, -32, 32);

    const susp = s.susp ?? {
      heaveK: 110,
      heaveC: 9.5,
      pitchK: 95,
      pitchC: 8.4,
      rollK: 100,
      rollC: 8.8,
      diveGain: 0.0032,
      rollGain: 0.0048,
      maxTravel: 0.16,
    };

    // Feed speed-breaker / ramp-crest vertical velocity & collisions into the heave & pitch springs
    if (Math.abs(groundDelta) > 0.002) {
      const bumpVel = THREE.MathUtils.clamp(groundDelta / safeDt, -4.5, 4.5);
      this.suspHeaveVel -= bumpVel * 0.42;
      this.suspPitchVel += THREE.MathUtils.clamp((frontMeanY - rearMeanY) * 8.5, -1.8, 1.8);
    }
    if (impactImpulse > 0) {
      this.suspHeaveVel += impactImpulse * 0.65;
      this.suspPitchVel -= impactImpulse * 1.1;
    }

    // Solve damped spring-damper ODEs: a = k * (target - x) - c * v
    const targetHeave = THREE.MathUtils.clamp(roadStepErr * 0.35 - Math.abs(fwdAccel) * 0.0005, -susp.maxTravel, susp.maxTravel);
    const heaveAcc = susp.heaveK * (targetHeave - this.suspHeave) - susp.heaveC * this.suspHeaveVel;
    this.suspHeaveVel += heaveAcc * dt;
    this.suspHeave = THREE.MathUtils.clamp(this.suspHeave + this.suspHeaveVel * dt, -susp.maxTravel, susp.maxTravel);

    const brakeExtra = this.isBraking && fwdVel > 1.0 ? -0.022 : 0;
    const inertialPitch = THREE.MathUtils.clamp(fwdAccel * susp.diveGain + brakeExtra, -0.11, 0.075);
    const targetPitch = roadPitch * 0.85 + inertialPitch;
    const pitchAcc = susp.pitchK * (targetPitch - this.pitch) - susp.pitchC * this.suspPitchVel;
    this.suspPitchVel += pitchAcc * dt;
    this.pitch = THREE.MathUtils.clamp(this.pitch + this.suspPitchVel * dt, -0.11, 0.1);

    const driftLean = isDrifting ? -Math.sign(steerInput || latAccel) * 0.02 : 0;
    const inertialRoll = THREE.MathUtils.clamp(-latAccel * susp.rollGain + driftLean, -0.095, 0.095);
    const targetRoll = roadRoll * 0.8 + inertialRoll;
    const rollAcc = susp.rollK * (targetRoll - this.roll) - susp.rollC * this.suspRollVel;
    this.suspRollVel += rollAcc * dt;
    this.roll = THREE.MathUtils.clamp(this.roll + this.suspRollVel * dt, -0.115, 0.115);

    this.wheelSpin -= (fwdVel / 0.36) * dt;

    const duskRamp = THREE.MathUtils.smoothstep(nightFactor, 0.08, 0.82);
    if (this.headlightSpot) {
      this.headlightSpot.intensity = this.occupied ? duskRamp * 44 + 2.5 : duskRamp * 10;
    }
    const headGlow = 0.14 + duskRamp * 1.28;
    for (const hm of this.headlightMeshes) {
      if (hm.material) hm.material.emissiveIntensity = headGlow;
    }
    const brakeGlow = this.isBraking ? 2.65 : 0.08 + duskRamp * 1.15;
    for (const bm of this.brakeLights) {
      bm.emissiveIntensity = brakeGlow;
    }

    // Flashing police siren lightbar
    if (this.sirenRed && this.sirenBlue) {
      const flash = Math.sin(performance.now() * 0.015);
      const active = this.sirenOn || this.occupied || this.isPoliceAI;
      this.sirenRed.emissiveIntensity = active ? (flash > 0 ? 3.2 : 0.15) : 0.2;
      this.sirenBlue.emissiveIntensity = active ? (flash <= 0 ? 3.2 : 0.15) : 0.2;
    }

    if (isDrifting) {
      this._smokeTimer -= dt;
      if (this._smokeTimer <= 0) {
        this._smokeTimer = 0.05;
        for (const side of [-0.8, 0.8]) {
          this._spawnSmoke(
            this.x + nr.x * side - nf.x * 1.35,
            this.y,
            this.z + nr.z * side - nf.z * 1.35
          );
        }
      }
    }
    for (const p of this.smokeParticles) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
      } else {
        const k = p.life / p.maxLife;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        p.mesh.scale.setScalar(0.8 + (1 - k) * 1.8);
        p.mesh.material.opacity = k * 0.4;
      }
    }

    this.syncMesh();
    return { collided: col.hit, isDrifting };
  }

  syncMesh() {
    this.group.position.set(this.x, this.y, this.z);
    this.group.rotation.y = this.yaw;

    // Sprung body heaves, dives under braking, leans in corners & settles on springs
    this.bodyPivot.position.y = this.suspHeave;
    this.bodyPivot.rotation.x = this.pitch;
    this.bodyPivot.rotation.z = this.roll;

    // Keep every wheel glued cleanly onto the road surface beneath it!
    for (let i = 0; i < this.wheels.length; i++) {
      const w = this.wheels[i];
      w.steerPivot.position.y = w.baseY + (w.groundY - this.y);
    }
    for (const wp of this.wheelPivots) {
      wp.rotation.y = this.steerAngle;
    }
    for (const wm of this.wheelMeshes) {
      wm.rotation.x = this.wheelSpin;
    }
  }
}
