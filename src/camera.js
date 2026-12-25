import * as THREE from 'three';

/**
 * Responsive Third-Person Camera Rig (follows camera-systems skill):
 *  • Frame-rate-independent exponential smoothing (`1 - Math.exp(-rate * dt)`)
 *  • Smoothly blends distance, height, look-ahead, and FOV between on-foot & driving modes
 *  • Orbit yaw/pitch with clamped pitch; gentle auto-recenter behind car when driving
 *  • Wall occlusion push-in against world AABB colliders + floor height clamp
 *  • Additive `shakeOffset` hook so future combat/collision trauma rides cleanly on top
 */
export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.yaw = -0.35; // matches player initial orientation toward Coupe & Chowk
    this.pitch = 0.28; // slightly looking down
    this.distance = 6.8;
    this.focus = new THREE.Vector3();
    this.pos = new THREE.Vector3();
    this.shakeOffset = new THREE.Vector3();
    this.trauma = 0;
    this.manualLookTimer = 0;
    this._initialized = false;
  }

  addLookDelta(dx, dy, sensitivity = 0.0045) {
    this.yaw -= dx * sensitivity;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * sensitivity, -0.22, 0.92);
    this.manualLookTimer = 1.8;
  }

  addTrauma(amount) {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  snapTo(targetX, targetY, targetZ, yaw = this.yaw) {
    this.yaw = yaw;
    this.focus.set(targetX, targetY + 1.5, targetZ);
    const backX = Math.sin(this.yaw) * Math.cos(this.pitch);
    const backZ = Math.cos(this.yaw) * Math.cos(this.pitch);
    this.pos.set(
      this.focus.x + backX * this.distance,
      this.focus.y + Math.sin(this.pitch) * this.distance,
      this.focus.z + backZ * this.distance
    );
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.focus);
    this._initialized = true;
  }

  update(dt, target, world, isDriving = false) {
    if (!this._initialized) {
      this.snapTo(target.x, target.y, target.z, target.yaw);
    }

    if (this.manualLookTimer > 0) {
      this.manualLookTimer -= dt;
    }

    // Gently swing behind the car when driving (unless user just dragged the camera)
    if (isDriving && this.manualLookTimer <= 0 && Math.abs(target.speed ?? 0) > 1.2) {
      let diff = target.yaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const alignRate = 3.2;
      this.yaw += diff * (1 - Math.exp(-alignRate * dt));
    }

    const desiredDist = isDriving ? 8.8 + Math.min(2.8, Math.abs(target.speed ?? 0) * 0.08) : 6.4;
    const desiredHeight = isDriving ? 2.4 : 1.75;
    const desiredPitch = isDriving && this.manualLookTimer <= 0 ? 0.24 : this.pitch;
    const desiredFov = isDriving ? 62 + Math.min(14, Math.abs(target.speed ?? 0) * 0.36) : 58;

    this.distance = THREE.MathUtils.lerp(this.distance, desiredDist, 1 - Math.exp(-5.5 * dt));
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, desiredFov, 1 - Math.exp(-5 * dt));
    this.camera.updateProjectionMatrix();

    // Look-ahead along travel velocity
    const leadScale = isDriving ? 0.16 : 0.08;
    const leadX = (target.vx ?? 0) * leadScale;
    const leadZ = (target.vz ?? 0) * leadScale;
    const desiredFocusX = target.x + leadX;
    const desiredFocusY = target.y + desiredHeight;
    const desiredFocusZ = target.z + leadZ;

    const focusSmooth = 1 - Math.exp(-(isDriving ? 9.5 : 11.0) * dt);
    this.focus.x = THREE.MathUtils.lerp(this.focus.x, desiredFocusX, focusSmooth);
    this.focus.y = THREE.MathUtils.lerp(this.focus.y, desiredFocusY, focusSmooth);
    this.focus.z = THREE.MathUtils.lerp(this.focus.z, desiredFocusZ, focusSmooth);

    const effPitch = isDriving && this.manualLookTimer <= 0 ? THREE.MathUtils.lerp(this.pitch, desiredPitch, 1 - Math.exp(-3 * dt)) : this.pitch;
    if (isDriving && this.manualLookTimer <= 0) this.pitch = effPitch;

    const cosP = Math.cos(effPitch);
    const backX = Math.sin(this.yaw) * cosP;
    const backZ = Math.cos(this.yaw) * cosP;
    const upY = Math.sin(effPitch);

    // Simple multi-sample occlusion pull-in so the camera never clips inside buildings
    let safeDist = this.distance;
    for (let step = 1; step <= 6; step++) {
      const d = (step / 6) * this.distance;
      const sx = this.focus.x + backX * d;
      const sy = this.focus.y + upY * d;
      const sz = this.focus.z + backZ * d;
      const check = world.resolveCircleCollisions(sx, sz, 0.55, sy - 0.3, 0.6);
      if (check.hit) {
        safeDist = Math.max(2.2, ((step - 1) / 6) * this.distance);
        break;
      }
    }

    const goalPosX = this.focus.x + backX * safeDist;
    const goalPosZ = this.focus.z + backZ * safeDist;
    const camGround = world.getGroundHeight(goalPosX, goalPosZ, this.focus.y);
    const goalPosY = Math.max(camGround + 0.9, this.focus.y + upY * safeDist);

    const posSmooth = 1 - Math.exp(-10.5 * dt);
    this.pos.x = THREE.MathUtils.lerp(this.pos.x, goalPosX, posSmooth);
    this.pos.y = THREE.MathUtils.lerp(this.pos.y, goalPosY, posSmooth);
    this.pos.z = THREE.MathUtils.lerp(this.pos.z, goalPosZ, posSmooth);

    // Decay additive screen shake
    if (this.trauma > 0) {
      this.trauma = Math.max(0, this.trauma - dt * 2.2);
      const s = this.trauma * this.trauma * 0.45;
      this.shakeOffset.set(
        (Math.random() - 0.5) * 2 * s,
        (Math.random() - 0.5) * 2 * s,
        (Math.random() - 0.5) * 2 * s
      );
    } else {
      this.shakeOffset.set(0, 0, 0);
    }

    this.camera.position.copy(this.pos).add(this.shakeOffset);
    this.camera.lookAt(this.focus);
  }
}
