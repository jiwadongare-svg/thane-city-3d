import * as THREE from 'three';
import { AssetManager } from './assets.js';
import { ThaneWorld } from './world.js';
import { Vehicle, VEHICLE_SPECS } from './vehicles.js';
import { Player } from './player.js';
import { CameraRig } from './camera.js';
import { SoundEngine } from './audio.js';
import { MissionManager } from './missions.js';
import { WorldLifeManager } from './npc.js';
import { UIManager } from './ui.js';

const FIXED_DT = 1 / 60;
const ENTER_VEHICLE_DIST = 4.6;

class ThaneCityGame {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(window.innerWidth, window.innerHeight);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.2, 650);

    // Core systems
    this.assets = new AssetManager(this.renderer);
    this.world = new ThaneWorld(this.scene, this.renderer);
    this.audio = new SoundEngine();
    this.mission = new MissionManager(this.scene);
    this.worldLife = new WorldLifeManager(this.scene, this.world);
    this.cameraRig = new CameraRig(this.camera);

    // Player & Starter Sports Coupe at Brahmand Safe House
    this.player = new Player(this.scene, 4.5, 30, -0.35);
    this.vehicles = [];
    const starterCoupe = new Vehicle(VEHICLE_SPECS.coupe, 12, 24, 0, this.scene);
    starterCoupe.attachEffectsTo(this.scene);
    this.vehicles.push(starterCoupe);

    this.cameraRig.snapTo(this.player.x, this.player.y, this.player.z, -0.38);

    // Game & input state
    this.started = false;
    this.keys = new Set();
    this.jumpBuffer = false;
    this.enterRequested = false;
    this.mouseDrag = { active: false, pointerId: null, lastX: 0, lastY: 0 };
    this.contextLost = false;

    this.fpsSmoothed = 60;
    this.accumulator = 0;

    // UI
    this.ui = new UIManager({
      onPlay: () => this.startGame(),
      onCycleTime: () => this._cycleTime(),
      onToggleMute: () => this._toggleMute(),
      onToggleTouch: () => {},
      onTouchAction: (act) => {
        this.audio.unlock();
        if (act === 'enter') this.enterRequested = true;
        if (act === 'jump') this.jumpBuffer = true;
      },
    });

    this._bindEvents();
    this._startLoop();

    // Expose verification & debug handle
    Object.assign(window, {
      renderer: this.renderer,
      scene: this.scene,
      __THANE__: {
        game: this,
        player: this.player,
        world: this.world,
        vehicles: this.vehicles,
        cameraRig: this.cameraRig,
        mission: this.mission,
        getState: () => ({
          started: this.started,
          inVehicle: !!this.player.inVehicle,
          vehicleName: this.player.inVehicle?.name ?? null,
          x: Number(this.player.x.toFixed(2)),
          y: Number(this.player.y.toFixed(2)),
          z: Number(this.player.z.toFixed(2)),
          yaw: Number(this.player.yaw.toFixed(3)),
          speedKPH: this.player.inVehicle ? this.player.inVehicle.getSpeedKPH() : 0,
          cash: this.player.cash,
          district: this.world.getDistrictAt(this.player.x, this.player.z, this.player.y),
          waypointIdx: this.mission.currentIdx,
          time: this.world.getFormattedTime(),
          frame: this.renderer.info.render.frame,
          calls: this.renderer.info.render.calls,
          fps: Math.round(this.fpsSmoothed),
        }),
      },
    });
  }

  startGame() {
    if (this.started) return;
    this.started = true;
    this.audio.unlock();
    this.ui.hideStartOverlay();
    this.ui.showDistrictBanner('BRAHMAND');
  }

  _cycleTime() {
    this.audio.unlock();
    const label = this.world.cycleTimePreset();
    this.ui.showDistrictBanner(label.toUpperCase());
  }

  _toggleMute() {
    this.audio.unlock();
    const muted = this.audio.toggleMute();
    this.ui.setMuteIcon(muted);
  }

  _bindEvents() {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    window.addEventListener('keydown', (e) => {
      const code = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        e.preventDefault();
      }
      if (!this.started && (code === 'Enter' || code === 'Space')) {
        this.startGame();
        return;
      }
      if (!this.keys.has(code)) {
        if (code === 'Space' && !this.player.inVehicle) this.jumpBuffer = true;
        if (code === 'KeyE') this.enterRequested = true;
        if (code === 'KeyT') this._cycleTime();
        if (code === 'KeyM') this._toggleMute();
      }
      this.keys.add(code);
      this.audio.unlock();
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
    });

    // Camera look: drag on canvas (mouse or right-side touch)
    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.started) return;
      this.audio.unlock();
      this.mouseDrag.active = true;
      this.mouseDrag.pointerId = e.pointerId;
      this.mouseDrag.lastX = e.clientX;
      this.mouseDrag.lastY = e.clientY;
    });

    window.addEventListener('pointermove', (e) => {
      if (document.pointerLockElement === this.canvas) {
        this.cameraRig.addLookDelta(e.movementX, e.movementY, 0.0028);
        return;
      }
      if (!this.mouseDrag.active || e.pointerId !== this.mouseDrag.pointerId) return;
      const dx = e.clientX - this.mouseDrag.lastX;
      const dy = e.clientY - this.mouseDrag.lastY;
      this.mouseDrag.lastX = e.clientX;
      this.mouseDrag.lastY = e.clientY;
      this.cameraRig.addLookDelta(dx, dy, 0.0052);
    });

    const endDrag = (e) => {
      if (e.pointerId === this.mouseDrag.pointerId) {
        this.mouseDrag.active = false;
        this.mouseDrag.pointerId = null;
      }
    };
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);

    // WebGL context loss resilience
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.contextLost = true;
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
    });
  }

  _findNearestVehicle() {
    let best = null;
    let bestDist = ENTER_VEHICLE_DIST;
    for (const v of this.vehicles) {
      const d = Math.hypot(this.player.x - v.x, this.player.z - v.z);
      if (d <= bestDist && Math.abs(this.player.y - v.y) < 2.2) {
        best = v;
        bestDist = d;
      }
    }
    return best;
  }

  _readInputs() {
    const k = this.keys;
    const joy = this.ui.joystick;
    const ts = this.ui.touchState;

    const keyFwd = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const keyRight = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);

    const moveForward = Math.abs(joy.y) > 0.08 ? joy.y : keyFwd;
    const moveRight = Math.abs(joy.x) > 0.08 ? joy.x : keyRight;

    const throttle = ts.gas ? 1 : ts.brake ? -1 : moveForward;
    const steer = -moveRight; // right-handed yaw: +1 = left, -1 = right

    return {
      moveForward,
      moveRight,
      throttle,
      steer,
      sprint: k.has('ShiftLeft') || k.has('ShiftRight') || ts.sprint,
      jumpPressed: this.jumpBuffer,
      handbrake: k.has('Space') || ts.drift,
      fire: ts.fire,
    };
  }

  _stepSimulation(dt) {
    const nearVehicle = this.player.inVehicle ? null : this._findNearestVehicle();

    if (this.started && this.enterRequested) {
      this.enterRequested = false;
      if (this.player.inVehicle) {
        this.player.exitVehicle(this.world);
        this.audio.playCarDoor(false);
      } else if (nearVehicle) {
        this.player.enterVehicle(nearVehicle);
        this.cameraRig.manualLookTimer = 0; // smoothly align behind car
        this.audio.playCarDoor(true);
      }
    }

    const input = this.started
      ? this._readInputs()
      : { moveForward: 0, moveRight: 0, throttle: 0, steer: 0, sprint: false, jumpPressed: false, handbrake: true, fire: false };
    this.jumpBuffer = false;

    // Update vehicles
    let carHit = false;
    let carDrift = false;
    for (const v of this.vehicles) {
      const res = v.update(dt, input, this.world, this.world.nightFactor);
      if (v === this.player.inVehicle) {
        carHit = res.collided;
        carDrift = res.isDrifting;
      }
    }

    if (carHit && this.player.inVehicle && this.player.inVehicle.getSpeedKPH() > 18) {
      this.cameraRig.addTrauma(0.45);
      this.audio.playBump(Math.min(1, this.player.inVehicle.getSpeedKPH() / 90));
    }

    // Update player
    this.player.update(dt, input, this.cameraRig.yaw, this.world, this.vehicles, (sprint) =>
      this.audio.playFootstep(sprint)
    );

    // Mission waypoint check
    if (this.started) {
      this.mission.update(dt, this.player, (reward, completedLoop) => {
        this.audio.playWaypointChime();
        this.ui.showDistrictBanner(completedLoop ? `ROUTE COMPLETE +₹${reward}` : `CHECKPOINT +₹${reward}`);
      });
    }

    this.worldLife.update(dt, this.player, this.vehicles);

    // Engine audio
    if (this.player.inVehicle) {
      const v = this.player.inVehicle;
      const speedNorm = Math.min(1, Math.abs(v.speed) / v.spec.maxSpeed);
      this.audio.updateEngine(this.started, speedNorm, carDrift);
    } else {
      this.audio.updateEngine(false, 0, false);
    }
  }

  _startLoop() {
    this.timer = new THREE.Timer();
    this.timer.connect(document);

    this.renderer.setAnimationLoop(() => {
      this.timer.update();
      const dt = Math.min(Math.max(this.timer.getDelta(), 0), 0.1);
      if (dt > 0.0005) {
        const instFps = 1 / dt;
        this.fpsSmoothed = THREE.MathUtils.lerp(this.fpsSmoothed, instFps, 0.08);
      }

      if (this.contextLost) return;

      // Fixed-step accumulator for consistent driving & jumping physics
      this.accumulator += dt;
      let steps = 0;
      while (this.accumulator >= FIXED_DT && steps < 4) {
        this._stepSimulation(FIXED_DT);
        this.accumulator -= FIXED_DT;
        steps++;
      }

      // World lighting & fitted shadow camera follow
      this.world.update(dt, this.player.x, this.player.z);

      // Camera rig follows either car or player smoothly
      if (this.started) {
        const target = this.player.inVehicle ?? this.player;
        this.cameraRig.update(dt, target, this.world, !!this.player.inVehicle);
      } else {
        // Gentle scenic title orbit showcasing Brahmand Chowk, Safe House & Thane GT
        const t = performance.now() * 0.00018;
        this.camera.position.set(8 + Math.sin(t) * 18, 10.5, 42 + Math.cos(t) * 10);
        this.camera.lookAt(5, 2.2, 8);
      }

      if (this.started) {
        const nearVehicle = this.player.inVehicle ? null : this._findNearestVehicle();
        this.ui.update(dt, {
          player: this.player,
          world: this.world,
          vehicles: this.vehicles,
          mission: this.mission,
          fps: this.fpsSmoothed,
          nearVehicle,
        });
      }

      this.renderer.render(this.scene, this.camera);
    });
  }
}

try {
  new ThaneCityGame();
} catch (err) {
  console.error('Failed to start Thane City 3D:', err);
  const note = document.querySelector('.touch-note');
  const btn = document.getElementById('play-btn');
  if (btn) {
    btn.textContent = 'WEBGL UNAVAILABLE';
    btn.style.background = '#475569';
    btn.style.color = '#f8fafc';
  }
  if (note) {
    note.style.color = '#fca5a5';
    note.textContent = `Could not start 3D engine in this viewer: ${err?.message || err}. Open in Chrome/Safari with WebGL enabled.`;
  }
}
