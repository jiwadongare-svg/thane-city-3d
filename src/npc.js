import * as THREE from 'three';

/**
 * WorldLifeManager:
 *  • Stylized walking pedestrians along Brahmand, Upvan Lake, and Talao Pali footpaths
 *    (flee cleanly when gunfire sounds or fast cars approach)
 *  • Lane-following AI traffic vehicles smoothly cruising Ghodbunder Road & Brahmand loops
 *  • Simple Wanted Stars (0–3) triggering a flashing Police Interceptor chase!
 */
export class WorldLifeManager {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.pedestrians = [];
    this.traffic = [];
    this.wantedLevel = 0;
    this.wantedDecayTimer = 0;

    this._spawnPedestrians();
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

  _spawnTraffic() {
    const colors = [0xe2e8f0, 0xf59e0b, 0x0ea5e9, 0x10b981, 0x334155, 0xfacc15];
    const lanes = [
      // Ghodbunder Eastbound & Westbound
      { z: -87, dir: 1, speed: 15, x: -180, color: colors[0], isAuto: false },
      { z: -93, dir: 1, speed: 18, x: -40, color: colors[1], isAuto: false },
      { z: -87, dir: 1, speed: 13, x: 95, color: colors[5], isAuto: true },
      { z: -113, dir: -1, speed: 16, x: 165, color: colors[2], isAuto: false },
      { z: -108, dir: -1, speed: 19, x: 15, color: colors[3], isAuto: false },
      { z: -113, dir: -1, speed: 12, x: -115, color: colors[4], isAuto: true },
    ];

    const glassMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.25, metalness: 0.5 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.9 });
    const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.26, 8);
    wheelGeo.rotateZ(Math.PI / 2);

    for (const lane of lanes) {
      const g = new THREE.Group();
      const bodyMat = new THREE.MeshStandardMaterial({
        color: lane.isAuto ? 0x134e3a : lane.color,
        roughness: 0.35,
        metalness: 0.35,
      });
      if (lane.isAuto) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.55, 2.5), bodyMat);
        b.position.y = 0.55;
        b.castShadow = true;
        g.add(b);
        const top = new THREE.Mesh(
          new THREE.BoxGeometry(1.3, 0.16, 2.0),
          new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5 })
        );
        top.position.set(0, 1.62, 0.1);
        g.add(top);
      } else {
        const b = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.62, 4.1), bodyMat);
        b.position.y = 0.58;
        b.castShadow = true;
        g.add(b);
        const c = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.5, 2.2), glassMat);
        c.position.set(0, 1.12, 0.15);
        g.add(c);
      }
      for (const [wx, wz] of [
        [-0.9, -1.2],
        [0.9, -1.2],
        [-0.9, 1.2],
        [0.9, 1.2],
      ]) {
        if (lane.isAuto && wz < 0 && wx < 0) continue;
        const w = new THREE.Mesh(wheelGeo, tireMat);
        w.position.set(lane.isAuto && wz < 0 ? 0 : wx, 0.32, wz);
        g.add(w);
      }

      g.rotation.y = lane.dir > 0 ? -Math.PI / 2 : Math.PI / 2;
      g.position.set(lane.x, 0, lane.z);
      this.scene.add(g);

      this.traffic.push({ group: g, ...lane });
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
        // React if player car speeds right past them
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

    // Update Ghodbunder AI traffic
    for (const car of this.traffic) {
      let stopped = false;
      const dx = player.x - car.group.position.x;
      const dz = player.z - car.group.position.z;
      if (Math.abs(dz) < 3.6 && Math.sign(dx) === car.dir && Math.abs(dx) < 12 && player.y < 2) {
        stopped = true;
      }
      if (!stopped) {
        car.group.position.x += car.dir * car.speed * dt;
        if (car.dir > 0 && car.group.position.x > 228) car.group.position.x = -228;
        if (car.dir < 0 && car.group.position.x < -228) car.group.position.x = 228;
      }
    }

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
