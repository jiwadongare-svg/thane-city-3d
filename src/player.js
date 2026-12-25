import * as THREE from 'three';

/**
 * Third-person articulated Player Controller:
 *  • Camera-relative WASD / virtual joystick movement
 *  • Smooth walk, sprint, jump (with coyote time), idle breathing, limb swing animations
 *  • Height-aware collision sliding against world buildings & parked cars
 *  • Clean enter/exit vehicle state machine + Phase 2 shooting/glTF mixer hooks
 */
export class Player {
  constructor(scene, x = 4.5, z = 30, yaw = -0.35) {
    this.x = x;
    this.y = 0;
    this.z = z;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.yaw = yaw;
    this.radius = 0.48;
    this.height = 1.78;
    this.grounded = true;
    this.coyoteTimer = 0;
    this.inVehicle = null;

    this.health = 100;
    this.maxHealth = 100;
    this.armor = 65;
    this.maxArmor = 100;
    this.cash = 1500;

    // Weapons arsenal (Pistol / SMG / Shotgun)
    this.weapons = [
      { id: 'pistol', name: 'PISTOL', mag: 12, maxMag: 12, reserve: 48, fireRate: 0.28, reloadTime: 1.0 },
      { id: 'smg', name: 'SMG', mag: 30, maxMag: 30, reserve: 120, fireRate: 0.095, reloadTime: 1.35 },
      { id: 'shotgun', name: 'SHOTGUN', mag: 6, maxMag: 6, reserve: 24, fireRate: 0.62, reloadTime: 1.6 },
    ];
    this.activeWeaponIdx = 0;
    this.fireCooldown = 0;
    this.reloadTimer = 0;
    this.muzzleFlashTimer = 0;

    this.walkCycle = 0;
    this.stepTimer = 0;
    this.isMoving = false;
    this.isSprinting = false;
    this.mixer = null; // reserved for optional glTF character override

    this.group = new THREE.Group();
    this._buildCharacterMesh();
    this.syncMesh();
    scene.add(this.group);
  }

  getActiveWeapon() {
    return this.weapons[this.activeWeaponIdx];
  }

  switchWeapon(idxOrStep) {
    if (typeof idxOrStep === 'number' && idxOrStep >= 0 && idxOrStep < this.weapons.length) {
      this.activeWeaponIdx = idxOrStep;
    } else {
      this.activeWeaponIdx = (this.activeWeaponIdx + 1) % this.weapons.length;
    }
    this.reloadTimer = 0;
    return this.getActiveWeapon();
  }

  startReload() {
    const w = this.getActiveWeapon();
    if (this.reloadTimer > 0 || w.mag >= w.maxMag || w.reserve <= 0) return false;
    this.reloadTimer = w.reloadTime;
    return true;
  }

  refillAmmoAndArmor() {
    this.health = this.maxHealth;
    this.armor = this.maxArmor;
    this.weapons[0].reserve = 72;
    this.weapons[1].reserve = 180;
    this.weapons[2].reserve = 36;
  }

  _buildCharacterMesh() {
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xc68b59, roughness: 0.65 });
    const jacketMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.72 });
    const teeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.8 });
    const jeansMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.85 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.6 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x171412, roughness: 0.88 });
    const gunMat = new THREE.MeshStandardMaterial({ color: 0x262b33, metalness: 0.7, roughness: 0.35 });

    // Torso (faces -Z local)
    this.bodyPivot = new THREE.Group();
    this.bodyPivot.position.y = 0.92;
    this.group.add(this.bodyPivot);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.56, 0.26), jacketMat);
    torso.position.y = 0.26;
    torso.castShadow = true;
    this.bodyPivot.add(torso);

    const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.5, 0.02), teeMat);
    shirt.position.set(0, 0.24, -0.132);
    this.bodyPivot.add(shirt);

    // Head + hair + eyes facing -Z forward
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.31, 0.3), skinMat);
    head.position.y = 0.72;
    head.castShadow = true;
    this.bodyPivot.add(head);

    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x111827 });
    for (const ex of [-0.065, 0.065]) {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.02), eyeMat);
      eye.position.set(ex, 0.73, -0.151);
      this.bodyPivot.add(eye);
    }

    const hair = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.32), hairMat);
    hair.position.set(0, 0.84, 0.02);
    this.bodyPivot.add(hair);

    // Arms with shoulder pivots
    this.armL = new THREE.Group();
    this.armL.position.set(-0.31, 0.48, 0);
    const armLMesh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.52, 0.14), jacketMat);
    armLMesh.position.y = -0.22;
    armLMesh.castShadow = true;
    this.armL.add(armLMesh);
    const handL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), skinMat);
    handL.position.y = -0.5;
    this.armL.add(handL);
    this.bodyPivot.add(this.armL);

    this.armR = new THREE.Group();
    this.armR.position.set(0.31, 0.48, 0);
    const armRMesh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.52, 0.14), jacketMat);
    armRMesh.position.y = -0.22;
    armRMesh.castShadow = true;
    this.armR.add(armRMesh);
    const handR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), skinMat);
    handR.position.y = -0.5;
    this.armR.add(handR);
    const pistol = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 0.28), gunMat);
    pistol.position.set(0, -0.52, -0.14);
    pistol.visible = false;
    this.pistolProp = pistol;
    this.armR.add(pistol);

    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xffe680,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
    });
    this.muzzleFlash = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 6), flashMat);
    this.muzzleFlash.position.set(0, -0.52, -0.34);
    this.muzzleFlash.visible = false;
    this.armR.add(this.muzzleFlash);
    this.bodyPivot.add(this.armR);

    // Legs with hip pivots
    this.legL = new THREE.Group();
    this.legL.position.set(-0.13, 0.88, 0);
    const legLMesh = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.72, 0.19), jeansMat);
    legLMesh.position.y = -0.36;
    legLMesh.castShadow = true;
    this.legL.add(legLMesh);
    const shoeL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.28), shoeMat);
    shoeL.position.set(0, -0.78, -0.05);
    this.legL.add(shoeL);
    this.group.add(this.legL);

    this.legR = new THREE.Group();
    this.legR.position.set(0.13, 0.88, 0);
    const legRMesh = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.72, 0.19), jeansMat);
    legRMesh.position.y = -0.36;
    legRMesh.castShadow = true;
    this.legR.add(legRMesh);
    const shoeR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.28), shoeMat);
    shoeR.position.set(0, -0.78, -0.05);
    this.legR.add(shoeR);
    this.group.add(this.legR);
  }

  enterVehicle(vehicle) {
    this.inVehicle = vehicle;
    vehicle.occupied = true;
    this.group.visible = false;
  }

  exitVehicle(world) {
    if (!this.inVehicle) return null;
    const v = this.inVehicle;
    v.occupied = false;
    this.inVehicle = null;

    // Try driver side (-right), then passenger side (+right), then behind
    const right = v.getRightVector();
    const fwd = v.getForwardVector();
    const candidates = [
      [v.x - right.x * 2.25, v.z - right.z * 2.25],
      [v.x + right.x * 2.25, v.z + right.z * 2.25],
      [v.x - fwd.x * 3.1, v.z - fwd.z * 3.1],
    ];
    let chosen = candidates[0];
    for (const [cx, cz] of candidates) {
      const check = world.resolveCircleCollisions(cx, cz, this.radius, v.y, this.height);
      if (!check.hit) {
        chosen = [cx, cz];
        break;
      }
    }
    this.x = chosen[0];
    this.z = chosen[1];
    this.y = world.getGroundHeight(this.x, this.z, v.y + 0.5);
    this.vx = 0;
    this.vz = 0;
    this.vy = 0;
    this.yaw = v.yaw;
    this.grounded = true;
    this.group.visible = true;
    this.syncMesh();
    return v;
  }

  update(dt, input, cameraYaw, world, vehicles = [], onFootstep = null) {
    if (this.inVehicle) {
      this.x = this.inVehicle.x;
      this.y = this.inVehicle.y;
      this.z = this.inVehicle.z;
      this.yaw = this.inVehicle.yaw;
      return;
    }

    // Camera-relative horizontal input vector
    const fwdX = -Math.sin(cameraYaw);
    const fwdZ = -Math.cos(cameraYaw);
    const rightX = Math.cos(cameraYaw);
    const rightZ = -Math.sin(cameraYaw);

    let mx = fwdX * input.moveForward + rightX * input.moveRight;
    let mz = fwdZ * input.moveForward + rightZ * input.moveRight;
    const mag = Math.hypot(mx, mz);
    if (mag > 0.001) {
      const clamped = Math.min(mag, 1);
      mx = (mx / mag) * clamped;
      mz = (mz / mag) * clamped;
    }

    this.isMoving = mag > 0.08;
    this.isSprinting = this.isMoving && input.sprint;
    const targetSpeed = this.isSprinting ? 9.8 : 5.4;

    const accelRate = this.grounded ? 14 : 5.5;
    const t = 1 - Math.exp(-accelRate * dt);
    this.vx = THREE.MathUtils.lerp(this.vx, mx * targetSpeed, t);
    this.vz = THREE.MathUtils.lerp(this.vz, mz * targetSpeed, t);

    // Smoothly turn character toward travel direction
    if (this.isMoving) {
      const targetYaw = Math.atan2(-mx, -mz);
      let diff = targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * (1 - Math.exp(-12 * dt));
    }

    // Coyote time & jump
    if (this.grounded) {
      this.coyoteTimer = 0.12;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    if (input.jumpPressed && this.coyoteTimer > 0) {
      this.vy = 8.4;
      this.grounded = false;
      this.coyoteTimer = 0;
    }

    // Gravity
    this.vy -= 22.0 * dt;

    // Horizontal move & world collision
    let nx = this.x + this.vx * dt;
    let nz = this.z + this.vz * dt;
    const col = world.resolveCircleCollisions(nx, nz, this.radius, this.y, this.height);
    nx = col.x;
    nz = col.z;

    // Soft collision against parked cars
    for (const v of vehicles) {
      const dx = nx - v.x;
      const dz = nz - v.z;
      const minD = this.radius + v.spec.radius * 0.85;
      const dSq = dx * dx + dz * dz;
      if (dSq < minD * minD && Math.abs(this.y - v.y) < 1.8) {
        const d = Math.max(0.01, Math.sqrt(dSq));
        nx = v.x + (dx / d) * minD;
        nz = v.z + (dz / d) * minD;
      }
    }

    this.x = nx;
    this.z = nz;

    // Vertical move & ground/flyover snapping
    this.y += this.vy * dt;
    const groundY = world.getGroundHeight(this.x, this.z, this.y + 0.35);
    if (this.y <= groundY) {
      this.y = groundY;
      this.vy = 0;
      this.grounded = true;
    } else if (this.y - groundY > 0.25) {
      this.grounded = false;
    }

    // Procedural walk / sprint / jump animation
    const speedMag = Math.hypot(this.vx, this.vz);
    if (!this.grounded) {
      this.legL.rotation.x = 0.4;
      this.legR.rotation.x = -0.35;
      this.armL.rotation.x = -0.5;
      this.armR.rotation.x = -0.5;
      this.bodyPivot.position.y = 0.94;
    } else if (speedMag > 0.35) {
      this.walkCycle += dt * (this.isSprinting ? 12.5 : 8.5) * (0.45 + 0.55 * (speedMag / targetSpeed));
      const swing = Math.sin(this.walkCycle) * (this.isSprinting ? 0.85 : 0.55);
      this.legL.rotation.x = swing;
      this.legR.rotation.x = -swing;
      this.armL.rotation.x = -swing * 0.82;
      this.armR.rotation.x = swing * 0.82;
      this.bodyPivot.position.y = 0.92 + Math.abs(Math.cos(this.walkCycle)) * 0.055;

      this.stepTimer -= dt;
      if (this.stepTimer <= 0 && onFootstep) {
        onFootstep(this.isSprinting);
        this.stepTimer = this.isSprinting ? 0.28 : 0.43;
      }
    } else {
      const idleLerp = 1 - Math.exp(-10 * dt);
      this.legL.rotation.x = THREE.MathUtils.lerp(this.legL.rotation.x, 0, idleLerp);
      this.legR.rotation.x = THREE.MathUtils.lerp(this.legR.rotation.x, 0, idleLerp);
      this.armL.rotation.x = THREE.MathUtils.lerp(this.armL.rotation.x, 0, idleLerp);
      this.armR.rotation.x = THREE.MathUtils.lerp(this.armR.rotation.x, 0, idleLerp);
      this.bodyPivot.position.y = 0.92 + Math.sin(performance.now() * 0.003) * 0.015;
    }

    // Weapon cooldown, reload & firing
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      this.muzzleFlash.visible = this.muzzleFlashTimer > 0;
    }
    if (this.reloadTimer > 0) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        const w = this.getActiveWeapon();
        const need = w.maxMag - w.mag;
        const take = Math.min(need, w.reserve);
        w.mag += take;
        w.reserve -= take;
      }
    }

    if (input.fire) {
      this.pistolProp.visible = true;
      this.armR.rotation.x = -1.45;
      // Aim character smoothly toward camera yaw while firing
      let ad = cameraYaw - this.yaw;
      while (ad > Math.PI) ad -= Math.PI * 2;
      while (ad < -Math.PI) ad += Math.PI * 2;
      this.yaw += ad * (1 - Math.exp(-16 * dt));

      const w = this.getActiveWeapon();
      if (this.reloadTimer <= 0 && this.fireCooldown <= 0) {
        if (w.mag > 0) {
          w.mag -= 1;
          this.fireCooldown = w.fireRate;
          this.muzzleFlashTimer = 0.055;
          this.muzzleFlash.visible = true;
          this.muzzleFlash.scale.setScalar(w.id === 'shotgun' ? 1.7 : w.id === 'smg' ? 0.95 : 1.15);
          if (input.onFire) input.onFire(w.id, this.x, this.z);
        } else if (w.reserve > 0) {
          this.startReload();
          if (input.onReload) input.onReload();
        }
      }
    } else {
      this.pistolProp.visible = this.reloadTimer > 0;
    }

    if (this.mixer) this.mixer.update(dt);
    this.syncMesh();
  }

  syncMesh() {
    this.group.position.set(this.x, this.y, this.z);
    this.group.rotation.y = this.yaw;
  }
}
