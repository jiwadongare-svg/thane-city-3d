import * as THREE from 'three';
import { makeCanvasTexture } from './assets.js';

/**
 * Vehicle specifications (Phase 1 spawns Sports Coupe; additional models ready for Phase 2).
 */
export const VEHICLE_SPECS = {
  coupe: {
    id: 'coupe',
    name: 'Thane GT',
    label: 'Sports Coupe',
    maxSpeed: 38, // m/s (~137 km/h arcade feel)
    reverseSpeed: 12,
    accel: 22,
    brakeForce: 34,
    drag: 0.72,
    turnRate: 2.35,
    gripNormal: 9.2,
    gripDrift: 2.4,
    radius: 2.1,
    bodyColor: 0xd93829,
    length: 4.5,
    width: 1.96,
    height: 1.32,
  },
  // Ready for Phase 2 unlocks
  suv: {
    id: 'suv',
    name: 'Sahyadri 4x4',
    label: 'SUV',
    maxSpeed: 30,
    reverseSpeed: 10,
    accel: 16,
    brakeForce: 28,
    drag: 0.85,
    turnRate: 1.9,
    gripNormal: 8.5,
    gripDrift: 3.1,
    radius: 2.35,
    bodyColor: 0x1e293b,
    length: 4.8,
    width: 2.1,
    height: 1.85,
  },
  auto: {
    id: 'auto',
    name: 'MH-04 Rickshaw',
    label: 'Auto-Rickshaw',
    maxSpeed: 21,
    reverseSpeed: 7,
    accel: 15,
    brakeForce: 24,
    drag: 1.0,
    turnRate: 3.1,
    gripNormal: 8.0,
    gripDrift: 3.8,
    radius: 1.5,
    bodyColor: 0x111827,
    length: 2.7,
    width: 1.35,
    height: 1.75,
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
    this.speed = 0; // signed forward speed (m/s)
    this.pitch = 0;
    this.roll = 0;
    this.wheelSpin = 0;
    this.isDrifting = false;
    this.isBraking = false;
    this.occupied = false;

    this.group = new THREE.Group();
    this.bodyPivot = new THREE.Group();
    this.group.add(this.bodyPivot);

    this.wheelPivots = []; // front steer pivots
    this.wheelMeshes = []; // rolling wheels
    this.brakeLights = [];
    this.headlightMeshes = [];
    this.headlightSpot = null;

    this._buildCoupeMesh();
    this._buildDriftSmoke();
    this.syncMesh();

    if (scene) {
      scene.add(this.group);
    }
  }

  _buildCoupeMesh() {
    const paintMat = new THREE.MeshPhysicalMaterial({
      color: this.spec.bodyColor,
      metalness: 0.45,
      roughness: 0.24,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x141923, roughness: 0.5, metalness: 0.35 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x182b3e,
      metalness: 0.1,
      roughness: 0.08,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.84,
    });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.18 });
    const rubberMat = new THREE.MeshStandardMaterial({ color: 0x191c22, roughness: 0.9 });
    const goldStripeMat = new THREE.MeshStandardMaterial({ color: 0xf5b93a, roughness: 0.32, metalness: 0.4 });

    // Lower chassis (local forward = -Z!)
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.56, 4.46), paintMat);
    chassis.position.set(0, 0.56, 0);
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    this.bodyPivot.add(chassis);

    // Sculpted side skirts & front splitter
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.14, 4.54), trimMat);
    skirt.position.set(0, 0.32, 0);
    this.bodyPivot.add(skirt);

    // Sloped hood nose
    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.18, 1.55), paintMat);
    hood.position.set(0, 0.82, -1.35);
    hood.rotation.x = 0.09;
    hood.castShadow = true;
    this.bodyPivot.add(hood);

    // Racing stripe running front-to-back
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.025, 4.4), goldStripeMat);
    stripe.position.set(0, 0.855, 0);
    this.bodyPivot.add(stripe);

    // Cabin greenhouse
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.5, 2.0), glassMat);
    cabin.position.set(0, 1.07, 0.25);
    cabin.castShadow = true;
    this.bodyPivot.add(cabin);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.12, 1.55), paintMat);
    roof.position.set(0, 1.33, 0.32);
    roof.castShadow = true;
    this.bodyPivot.add(roof);

    // Rear GT Spoiler
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.09, 0.42), trimMat);
    wing.position.set(0, 1.18, 1.98);
    wing.castShadow = true;
    this.bodyPivot.add(wing);
    for (const sx of [-0.65, 0.65]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.22), trimMat);
      strut.position.set(sx, 0.98, 1.98);
      this.bodyPivot.add(strut);
    }

    // Side mirrors
    for (const sx of [-1.02, 1.02]) {
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.18), paintMat);
      mirror.position.set(sx, 0.92, -0.58);
      this.bodyPivot.add(mirror);
    }

    // Twin chrome exhaust pipes
    for (const ex of [-0.52, 0.52]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.22, 10), chromeMat);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(ex, 0.36, 2.25);
      this.bodyPivot.add(pipe);
    }

    // MH 04 License Plate (front & rear)
    const plateTex = makeCanvasTexture(256, 64, (ctx, w, h) => {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, w - 6, h - 6);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 34px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('MH 04 GT 01', w / 2, h / 2 + 2);
    });
    const plateMat = new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.4 });
    const rearPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.16), plateMat);
    rearPlate.position.set(0, 0.54, 2.24);
    this.bodyPivot.add(rearPlate);
    const frontPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.16), plateMat);
    frontPlate.position.set(0, 0.48, -2.24);
    frontPlate.rotation.y = Math.PI;
    this.bodyPivot.add(frontPlate);

    // Headlights (front = -Z)
    const headMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfff0b8,
      emissiveIntensity: 0.9,
      roughness: 0.15,
    });
    for (const hx of [-0.66, 0.66]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.1), headMat);
      hl.position.set(hx, 0.66, -2.21);
      this.bodyPivot.add(hl);
      this.headlightMeshes.push(hl);
    }

    // Dual-purpose headlamp glow spot (activates noticeably at evening/night)
    this.headlightSpot = new THREE.SpotLight(0xfff1c9, 0, 38, Math.PI * 0.24, 0.45, 1.3);
    this.headlightSpot.position.set(0, 0.9, -2.1);
    this.headlightSpot.target.position.set(0, 0.0, -18);
    this.bodyPivot.add(this.headlightSpot);
    this.bodyPivot.add(this.headlightSpot.target);

    // Brake / Taillights (rear = +Z)
    for (const tx of [-0.64, 0.64]) {
      const tailMat = new THREE.MeshStandardMaterial({
        color: 0x991b1b,
        emissive: 0xef4444,
        emissiveIntensity: 0.55,
        roughness: 0.2,
      });
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.09), tailMat);
      tl.position.set(tx, 0.66, 2.21);
      this.bodyPivot.add(tl);
      this.brakeLights.push(tailMat);
    }

    // Wheels (FL, FR steer + spin; RL, RR spin)
    const tireGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 16);
    tireGeo.rotateZ(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.3, 10);
    rimGeo.rotateZ(Math.PI / 2);

    const wheelPositions = [
      [-0.98, 0.36, -1.36, true],
      [0.98, 0.36, -1.36, true],
      [-0.98, 0.36, 1.36, false],
      [0.98, 0.36, 1.36, false],
    ];
    for (const [wx, wy, wz, isFront] of wheelPositions) {
      const steerPivot = new THREE.Group();
      steerPivot.position.set(wx, wy, wz);
      const wheelMesh = new THREE.Group();
      const tire = new THREE.Mesh(tireGeo, rubberMat);
      tire.castShadow = true;
      wheelMesh.add(tire);
      const rim = new THREE.Mesh(rimGeo, chromeMat);
      wheelMesh.add(rim);
      steerPivot.add(wheelMesh);
      this.group.add(steerPivot);
      this.wheelMeshes.push(wheelMesh);
      if (isFront) this.wheelPivots.push(steerPivot);
    }
  }

  _buildDriftSmoke() {
    this.smokeParticles = [];
    const geo = new THREE.SphereGeometry(0.22, 6, 6);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xdbe2ea,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    this.smokePool = new THREE.Group();
    for (let i = 0; i < 18; i++) {
      const p = new THREE.Mesh(geo, mat.clone());
      p.visible = false;
      this.smokePool.add(p);
      this.smokeParticles.push({ mesh: p, life: 0, maxLife: 0.45, vx: 0, vy: 0, vz: 0 });
    }
    this._smokeIdx = 0;
    this._smokeTimer = 0;
  }

  attachEffectsTo(scene) {
    scene.add(this.smokePool);
  }

  _spawnSmoke(worldX, worldY, worldZ) {
    const slot = this.smokeParticles[this._smokeIdx];
    this._smokeIdx = (this._smokeIdx + 1) % this.smokeParticles.length;
    slot.life = slot.maxLife;
    slot.mesh.position.set(worldX, worldY + 0.18, worldZ);
    slot.mesh.scale.setScalar(0.8);
    slot.mesh.material.opacity = 0.45;
    slot.mesh.visible = true;
    slot.vx = (Math.random() - 0.5) * 1.2;
    slot.vy = 0.7 + Math.random() * 0.6;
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
    if (kph < 112) return '4';
    return '5';
  }

  update(dt, input, world, nightFactor = 0) {
    const s = this.spec;
    const throttle = this.occupied ? input.throttle : 0; // -1..+1
    const steerInput = this.occupied ? input.steer : 0; // -1 right, +1 left
    const handbrake = this.occupied ? input.handbrake : true;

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
      const decel = (this.occupied ? 16 : 22) * dt;
      if (Math.abs(fwdVel) <= decel) fwdVel = 0;
      else fwdVel -= Math.sign(fwdVel) * decel;
      if (this.occupied) this.isBraking = true;
    }

    // Rolling drag & speed cap
    fwdVel *= Math.exp(-s.drag * dt * 0.45);
    fwdVel = THREE.MathUtils.clamp(fwdVel, -s.reverseSpeed, s.maxSpeed);

    // Speed-sensitive steering (only turns when moving)
    const targetSteer = steerInput * 0.5;
    this.steerAngle = THREE.MathUtils.lerp(this.steerAngle, targetSteer, 1 - Math.exp(-12 * dt));
    const speedFactor = THREE.MathUtils.clamp(Math.abs(fwdVel) / 6.0, 0, 1);
    const revSign = fwdVel >= -0.1 ? 1 : -1;
    const driftBonus = handbrake && Math.abs(fwdVel) > 6 ? 1.38 : 1.0;
    this.yaw += steerInput * s.turnRate * speedFactor * driftBonus * revSign * dt;

    // Recompute basis after yaw update for crisp lateral grip vs drift slide
    const nf = this.getForwardVector();
    const nr = this.getRightVector();
    const isDrifting =
      this.occupied && Math.abs(fwdVel) > 7 && ((handbrake && Math.abs(steerInput) > 0.15) || Math.abs(latVel) > 3.6);
    this.isDrifting = isDrifting;

    const grip = isDrifting ? s.gripDrift : s.gripNormal;
    latVel *= Math.exp(-grip * dt);

    this.vx = nf.x * fwdVel + nr.x * latVel;
    this.vz = nf.z * fwdVel + nr.z * latVel;
    this.speed = fwdVel;

    // Integrate horizontal position & resolve collisions
    const nextX = this.x + this.vx * dt;
    const nextZ = this.z + this.vz * dt;
    const col = world.resolveCircleCollisions(nextX, nextZ, s.radius, this.y, 1.4);
    this.x = col.x;
    this.z = col.z;
    if (col.hit) {
      const len = Math.hypot(col.nx, col.nz);
      if (len > 0.001) {
        const nx = col.nx / len;
        const nz = col.nz / len;
        const dot = this.vx * nx + this.vz * nz;
        if (dot < 0) {
          this.vx -= 1.35 * dot * nx;
          this.vz -= 1.35 * dot * nz;
          this.vx *= 0.72;
          this.vz *= 0.72;
        }
      }
    }

    // Smoothly track road & Ghodbunder Flyover ramp height
    const groundY = world.getGroundHeight(this.x, this.z, this.y);
    const prevGround = this.y;
    this.y = THREE.MathUtils.lerp(this.y, groundY, 1 - Math.exp(-18 * dt));

    // Pitch tilt matches ramp slope + acceleration squat
    const slopePitch = THREE.MathUtils.clamp((this.y - prevGround) / Math.max(0.05, Math.abs(fwdVel) * dt + 0.05), -0.25, 0.25);
    const accelPitch = THREE.MathUtils.clamp(-throttle * 0.035, -0.04, 0.04);
    this.pitch = THREE.MathUtils.lerp(this.pitch, slopePitch * 0.65 + accelPitch, 1 - Math.exp(-10 * dt));
    this.roll = THREE.MathUtils.lerp(this.roll, -steerInput * speedFactor * (isDrifting ? 0.09 : 0.05), 1 - Math.exp(-10 * dt));

    // Wheel spin
    this.wheelSpin -= (fwdVel / 0.36) * dt;

    // Night headlight spot & brake light brightness
    if (this.headlightSpot) {
      this.headlightSpot.intensity = this.occupied ? nightFactor * 42 + 4 : nightFactor * 14;
    }
    const brakeGlow = this.isBraking ? 2.4 : 0.35 + nightFactor * 0.85;
    for (const bm of this.brakeLights) {
      bm.emissiveIntensity = brakeGlow;
    }

    // Drift tire smoke particles
    if (isDrifting) {
      this._smokeTimer -= dt;
      if (this._smokeTimer <= 0) {
        this._smokeTimer = 0.045;
        for (const side of [-0.9, 0.9]) {
          this._spawnSmoke(
            this.x + nr.x * side - nf.x * 1.4,
            this.y,
            this.z + nr.z * side - nf.z * 1.4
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
        p.mesh.scale.setScalar(0.8 + (1 - k) * 1.9);
        p.mesh.material.opacity = k * 0.42;
      }
    }

    this.syncMesh();
    return { collided: col.hit, isDrifting };
  }

  syncMesh() {
    this.group.position.set(this.x, this.y, this.z);
    this.group.rotation.y = this.yaw;
    this.bodyPivot.rotation.x = this.pitch;
    this.bodyPivot.rotation.z = this.roll;

    for (const wp of this.wheelPivots) {
      wp.rotation.y = this.steerAngle;
    }
    for (const wm of this.wheelMeshes) {
      wm.rotation.x = this.wheelSpin;
    }
  }
}
