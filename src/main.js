import * as THREE from 'three';
import { AssetManager } from './assets.js';
import { ThaneWorld } from './world.js';
import { Vehicle, VEHICLE_SPECS } from './vehicles.js';
import { Player } from './player.js';
import { CameraRig } from './camera.js';
import { SoundEngine } from './audio.js';
import { MissionManager, INTRO_CUTSCENE } from './missions.js';
import { WorldLifeManager } from './npc.js';
import { UIManager } from './ui.js';

const FIXED_DT = 1 / 60;
const ENTER_VEHICLE_DIST = 4.9;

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
    this.camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.2, 760);

    // Core systems
    this.assets = new AssetManager(this.renderer);
    this.world = new ThaneWorld(this.scene, this.renderer);
    this.audio = new SoundEngine();
    this.mission = new MissionManager(this.scene);
    this.worldLife = new WorldLifeManager(this.scene, this.world);
    this.cameraRig = new CameraRig(this.camera);

    // Player & 6 Distinct Vehicles parked across Thane City!
    this.player = new Player(this.scene, 4.5, 30, -0.35);
    this.vehicles = [];
    this.ownedVehicleIds = new Set(['coupe']);

    const spawnList = [
      [VEHICLE_SPECS.coupe, 12, 24, 0, false],             // Brahmand Safe House Garage
      [VEHICLE_SPECS.auto, -16, 12, Math.PI / 2, false],    // Brahmand Chowk Auto-Rickshaw
      [VEHICLE_SPECS.hatchback, 16, -24, 0, false],         // Brahmand Main Ave Hatchback
      [VEHICLE_SPECS.suv, -148, -132, Math.PI / 2, false],  // Upvan Lakefront SUV
      [VEHICLE_SPECS.roadster, 158, -148, 0, false],        // Hiranandani Estate Supercar
      [VEHICLE_SPECS.police, -48, -79.4, -Math.PI / 2, true], // Ghodbunder Police Interceptor shoulder lookout
    ];
    for (const [spec, vx, vz, vyaw, isPoliceAI] of spawnList) {
      const v = new Vehicle(spec, vx, vz, vyaw, this.scene);
      v.attachEffectsTo(this.scene);
      v.isPoliceAI = isPoliceAI;
      this.vehicles.push(v);
    }

    this.cameraRig.snapTo(this.player.x, this.player.y, this.player.z, -0.38);

    // Game & input state
    this.started = false;
    this.keys = new Set();
    this.jumpBuffer = false;
    this.enterRequested = false;
    this.mouseFire = false;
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
      onSwitchWeapon: () => this._switchWeapon(),
      onReload: () => this._reloadWeapon(),
      onSetWaypoint: (x, z) => this.mission.setCustomWaypoint(x, z),
      onClearWaypoint: () => this.mission.clearCustomWaypoint(),
      onSkipCutscene: () => this.mission.skipCutscene(),
      onBuyItem: (item) => this._buyItem(item),
    });

    this._bindEvents();
    this._startLoop();

    // Verification handle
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
        worldLife: this.worldLife,
        ui: this.ui,
        getState: () => ({
          started: this.started,
          inCutscene: !!this.mission.cutscene,
          inVehicle: !!this.player.inVehicle,
          vehicleName: this.player.inVehicle?.name ?? null,
          vehicleCount: this.vehicles.length,
          x: Number(this.player.x.toFixed(2)),
          y: Number(this.player.y.toFixed(2)),
          z: Number(this.player.z.toFixed(2)),
          speedKPH: this.player.inVehicle ? this.player.inVehicle.getSpeedKPH() : 0,
          cash: this.player.cash,
          wanted: this.worldLife.wantedLevel,
          weapon: this.player.getActiveWeapon().name,
          district: this.world.getDistrictAt(this.player.x, this.player.z, this.player.y),
          missionIdx: this.mission.missionIdx,
          customWaypoint: this.mission.customWaypoint,
          mapOpen: this.ui.mapOpen,
          garageOpen: this.ui.garageOpen,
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
    this.mission.startCutscene(INTRO_CUTSCENE);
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

  _switchWeapon(idx = null) {
    this.audio.unlock();
    const w = this.player.switchWeapon(idx);
    this.ui.showDistrictBanner(w.name);
  }

  _reloadWeapon() {
    this.audio.unlock();
    if (this.player.startReload()) {
      this.audio.playReload();
    }
  }

  _buyItem(item) {
    this.audio.unlock();
    if (item.type === 'gear') {
      if (this.player.cash >= item.price) {
        this.player.cash -= item.price;
        this.player.refillAmmoAndArmor();
        this.audio.playWaypointChime();
        this.ui.showDistrictBanner('ARMOR & AMMO REFILLED');
      }
      return;
    }
    if (item.type === 'vehicle') {
      const spec = VEHICLE_SPECS[item.specId];
      if (!spec) return;
      if (!this.ownedVehicleIds.has(spec.id)) {
        if (this.player.cash < item.price) return;
        this.player.cash -= item.price;
        this.ownedVehicleIds.add(spec.id);
      }
      const v = new Vehicle(spec, 12, 24, 0, this.scene);
      v.attachEffectsTo(this.scene);
      this.vehicles.push(v);
      this.audio.playWaypointChime();
      this.ui.showDistrictBanner(`${spec.name.toUpperCase()} DELIVERED`);
    }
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
      if (this.mission.cutscene && (code === 'Space' || code === 'Escape' || code === 'Enter')) {
        this.mission.skipCutscene();
        return;
      }
      if (!this.keys.has(code)) {
        if (code === 'Space' && !this.player.inVehicle) this.jumpBuffer = true;
        if (code === 'KeyE') this.enterRequested = true;
        if (code === 'KeyT') this._cycleTime();
        if (code === 'KeyK') this._toggleMute();
        if (code === 'KeyM') this.ui.toggleMap();
        if (code === 'KeyG') this.ui.toggleGarage();
        if (code === 'KeyR') this._reloadWeapon();
        if (code === 'KeyF') this.mouseFire = true;
        if (code === 'Digit1') this._switchWeapon(0);
        if (code === 'Digit2') this._switchWeapon(1);
        if (code === 'Digit3') this._switchWeapon(2);
        if (code === 'Escape') {
          this.ui.toggleMap(false);
          this.ui.toggleGarage(false);
        }
      }
      this.keys.add(code);
      this.audio.unlock();
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'KeyF') this.mouseFire = false;
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouseFire = false;
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.started || this.ui.mapOpen || this.ui.garageOpen) return;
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

    const moveForward = Math.abs(joy.y) > 0.06 ? joy.y : keyFwd;
    const moveRight = Math.abs(joy.x) > 0.06 ? joy.x : keyRight;

    const throttle = ts.gas ? 1 : ts.brake ? -1 : moveForward;
    const steer = -moveRight;

    return {
      moveForward,
      moveRight,
      throttle,
      steer,
      sprint: k.has('ShiftLeft') || k.has('ShiftRight') || ts.sprint,
      jumpPressed: this.jumpBuffer,
      handbrake: k.has('Space') || ts.drift,
      fire: ts.fire || this.mouseFire,
      onFire: (weaponId, sx, sz) => {
        this.audio.playGunshot(weaponId);
        this.cameraRig.addTrauma(weaponId === 'shotgun' ? 0.35 : 0.12);
        this.worldLife.notifyShotFired(sx, sz);
      },
      onReload: () => this.audio.playReload(),
    };
  }

  _stepSimulation(dt) {
    const paused = !this.started || !!this.mission.cutscene || this.ui.mapOpen || this.ui.garageOpen;
    const nearVehicle = this.player.inVehicle ? null : this._findNearestVehicle();

    if (!paused && this.enterRequested) {
      this.enterRequested = false;
      if (this.player.inVehicle) {
        this.player.exitVehicle(this.world);
        this.audio.playCarDoor(false);
      } else if (nearVehicle) {
        this.player.enterVehicle(nearVehicle);
        this.cameraRig.manualLookTimer = 0;
        this.audio.playCarDoor(true);
      }
    }

    const input = !paused
      ? this._readInputs()
      : { moveForward: 0, moveRight: 0, throttle: 0, steer: 0, sprint: false, jumpPressed: false, handbrake: true, fire: false };
    this.jumpBuffer = false;

    let carHit = false;
    let carDrift = false;
    for (const v of this.vehicles) {
      if (v.isPoliceAI && !v.occupied && this.worldLife.wantedLevel > 0) continue;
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

    if (!paused) {
      this.player.update(dt, input, this.cameraRig.yaw, this.world, this.vehicles, (sprint) =>
        this.audio.playFootstep(sprint)
      );
    }

    if (this.started) {
      this.mission.update(dt, this.player, (ev) => {
        this.audio.playWaypointChime();
        if (ev.type === 'mission_complete') {
          this.ui.showDistrictBanner(`MISSION CLEAR +₹${ev.reward.toLocaleString('en-IN')}`);
        } else {
          this.ui.showDistrictBanner('CHECKPOINT REACHED');
        }
      });
    }

    this.worldLife.update(dt, this.player, this.vehicles);

    if (this.player.inVehicle && !paused) {
      const v = this.player.inVehicle;
      const speedNorm = Math.min(1, Math.abs(v.speed) / v.spec.maxSpeed);
      this.audio.updateEngine(true, speedNorm, carDrift);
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
        this.fpsSmoothed = THREE.MathUtils.lerp(this.fpsSmoothed, 1 / dt, 0.08);
      }

      if (this.contextLost) return;

      this.accumulator += dt;
      let steps = 0;
      while (this.accumulator >= FIXED_DT && steps < 4) {
        this._stepSimulation(FIXED_DT);
        this.accumulator -= FIXED_DT;
        steps++;
      }

      this.world.update(dt, this.player.x, this.player.z, this.camera);

      // Camera: Cutscene sweep OR active gameplay rig OR scenic title pan
      if (this.mission.cutscene) {
        const c = this.mission.cutscene;
        const p = Math.min(1, c.elapsed / c.duration);
        const ease = p * p * (3 - 2 * p);
        this.camera.position.set(
          THREE.MathUtils.lerp(c.camStart[0], c.camEnd[0], ease),
          THREE.MathUtils.lerp(c.camStart[1], c.camEnd[1], ease),
          THREE.MathUtils.lerp(c.camStart[2], c.camEnd[2], ease)
        );
        this.camera.lookAt(c.lookAt[0], c.lookAt[1], c.lookAt[2]);
      } else if (this.started) {
        const target = this.player.inVehicle ?? this.player;
        this.cameraRig.update(dt, target, this.world, !!this.player.inVehicle);
      } else {
        const t = performance.now() * 0.00018;
        this.camera.position.set(8 + Math.sin(t) * 20, 11.5, 44 + Math.cos(t) * 10);
        this.camera.lookAt(5, 2.2, 8);
      }

      if (this.started) {
        const nearVehicle = this.player.inVehicle ? null : this._findNearestVehicle();
        this.ui.update(dt, {
          player: this.player,
          world: this.world,
          vehicles: this.vehicles,
          mission: this.mission,
          worldLife: this.worldLife,
          ownedVehicleIds: this.ownedVehicleIds,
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
