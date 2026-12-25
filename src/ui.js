import { WORLD_BOUNDS } from './world.js';
import { VEHICLE_SPECS } from './vehicles.js';

/**
 * UIManager — Phase 2:
 *  • Clickable circular radar minimap (opens full-screen interactive Thane City Map)
 *  • Full-screen Map Modal with click/tap-to-set custom cyan Waypoint Pin & Clear button
 *  • Letterboxed Storyline Cutscene overlay with speaker, subtitles & Skip
 *  • Brahmand Garage & Gear shop modal (buy vehicles or refill armor/ammo)
 *  • Wanted Stars, Weapon badge & switching, smooth damped mobile joystick + quick buttons
 */
export class UIManager {
  constructor({
    onPlay,
    onCycleTime,
    onToggleMute,
    onToggleTouch,
    onTouchAction,
    onSwitchWeapon,
    onReload,
    onSetWaypoint,
    onClearWaypoint,
    onSkipCutscene,
    onBuyItem,
  }) {
    this.startOverlay = document.getElementById('start-overlay');
    this.hud = document.getElementById('hud');
    this.minimapBtn = document.getElementById('minimap-btn');
    this.minimapCanvas = document.getElementById('minimap-canvas');
    this.mmCtx = this.minimapCanvas.getContext('2d');

    // Full-screen interactive map
    this.mapModal = document.getElementById('fullmap-modal');
    this.fullMapCanvas = document.getElementById('fullmap-canvas');
    this.fmCtx = this.fullMapCanvas.getContext('2d');
    this.mapOpen = false;

    // Cutscene UI
    this.cutsceneUI = document.getElementById('cutscene-ui');
    this.cineSpeaker = document.getElementById('cine-speaker');
    this.cineLine = document.getElementById('cine-line');
    document.getElementById('cine-skip').addEventListener('click', () => onSkipCutscene?.());

    // Garage Modal
    this.garageModal = document.getElementById('garage-modal');
    this.garageCash = document.getElementById('garage-cash');
    this.garageList = document.getElementById('garage-list');
    this.garageOpen = false;
    this.onBuyItem = onBuyItem;

    // Status HUD
    this.districtLabel = document.getElementById('district-label');
    this.waypointDist = document.getElementById('waypoint-dist');
    this.districtToast = document.getElementById('district-toast');
    this.toastTitle = document.getElementById('toast-title');
    this.cashValue = document.getElementById('cash-value');
    this.clockValue = document.getElementById('clock-value');
    this.wantedRow = document.getElementById('wanted-row');
    this.wantedStars = document.getElementById('wanted-stars');
    this.healthBar = document.getElementById('health-bar');
    this.armorBar = document.getElementById('armor-bar');
    this.weaponBtn = document.getElementById('weapon-btn');
    this.weaponName = document.getElementById('weapon-name');
    this.weaponAmmo = document.getElementById('weapon-ammo');
    this.missionTitle = document.getElementById('mission-title');
    this.missionObjective = document.getElementById('mission-objective');
    this.contextPrompt = document.getElementById('context-prompt');
    this.contextText = document.getElementById('context-text');
    this.speedo = document.getElementById('speedo');
    this.speedValue = document.getElementById('speed-value');
    this.gearValue = document.getElementById('gear-value');
    this.driftBadge = document.getElementById('drift-badge');
    this.fpsBadge = document.getElementById('fps-badge');
    this.reticle = document.getElementById('reticle');

    this.btnTime = document.getElementById('btn-time');
    this.btnAudio = document.getElementById('btn-audio');
    this.btnGarage = document.getElementById('btn-garage');
    this.btnTouchToggle = document.getElementById('btn-touch-toggle');

    this.touchControls = document.getElementById('touch-controls');
    this.touchFoot = document.getElementById('touch-foot');
    this.touchDrive = document.getElementById('touch-drive');
    this.joystickZone = document.getElementById('joystick-zone');
    this.joystickBase = document.getElementById('joystick-base');
    this.joystickThumb = document.getElementById('joystick-thumb');

    this.isTouchDevice =
      window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    this.touchEnabled = this.isTouchDevice;

    // Smooth analog joystick state (target vs damped output)
    this.joystick = { x: 0, y: 0, targetX: 0, targetY: 0, activeId: null };
    this.touchState = {
      sprint: false,
      jump: false,
      fire: false,
      gas: false,
      brake: false,
      drift: false,
    };

    this._lastDistrict = '';
    this._toastTimer = 0;
    this._lastState = null;

    // Debounced Play button supporting click + touch + pointerup across all browsers/WebViews
    const playBtn = document.getElementById('play-btn');
    let playFired = false;
    const triggerPlay = (e) => {
      if (playFired) return;
      if (e && e.type !== 'click') e.preventDefault?.();
      playFired = true;
      onPlay?.();
    };
    playBtn.addEventListener('click', triggerPlay);
    playBtn.addEventListener('touchend', triggerPlay, { passive: false });
    playBtn.addEventListener('pointerup', triggerPlay);
    playBtn.dataset.ready = '1';

    // HUD buttons
    this.minimapBtn.addEventListener('click', () => this.toggleMap());
    document.getElementById('btn-close-map').addEventListener('click', () => this.toggleMap(false));
    document.getElementById('btn-clear-wp').addEventListener('click', () => {
      onClearWaypoint?.();
      this.showDistrictBanner('WAYPOINT CLEARED');
    });

    this.btnTime.addEventListener('click', () => onCycleTime?.());
    this.btnAudio.addEventListener('click', () => onToggleMute?.());
    this.btnGarage.addEventListener('click', () => this.toggleGarage());
    document.getElementById('btn-close-garage').addEventListener('click', () => this.toggleGarage(false));
    this.weaponBtn.addEventListener('click', () => onSwitchWeapon?.());

    this.btnTouchToggle.addEventListener('click', () => {
      this.touchEnabled = !this.touchEnabled;
      this.syncTouchVisibility(true);
      onToggleTouch?.(this.touchEnabled);
    });

    // Click/tap anywhere on the full-screen map to place a custom cyan waypoint pin!
    this.fullMapCanvas.addEventListener('click', (e) => {
      const rect = this.fullMapCanvas.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width;
      const nz = (e.clientY - rect.top) / rect.height;
      const wx = WORLD_BOUNDS.minX + nx * (WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX);
      const wz = WORLD_BOUNDS.minZ + nz * (WORLD_BOUNDS.maxZ - WORLD_BOUNDS.minZ);
      onSetWaypoint?.(Math.round(wx), Math.round(wz));
      this.showDistrictBanner('WAYPOINT SET');
      if (this._lastState) {
        this._renderFullMap(this._lastState.player, this._lastState.world, this._lastState.vehicles, this._lastState.mission);
      }
    });

    this._bindTouchControls(onTouchAction, onSwitchWeapon, onReload);
  }

  _bindTouchControls(onTouchAction, onSwitchWeapon, onReload) {
    const maxR = 46;
    const resetJoy = () => {
      this.joystick.targetX = 0;
      this.joystick.targetY = 0;
      this.joystick.activeId = null;
      this.joystickThumb.style.transform = 'translate(-50%, -50%)';
    };

    const updateJoy = (clientX, clientY) => {
      const rect = this.joystickBase.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      const nx = dx / maxR;
      const ny = -dy / maxR;
      // Soft deadzone so tiny thumb jitter stays zero
      const mag = Math.hypot(nx, ny);
      if (mag < 0.08) {
        this.joystick.targetX = 0;
        this.joystick.targetY = 0;
      } else {
        this.joystick.targetX = nx;
        this.joystick.targetY = ny;
      }
      this.joystickThumb.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    };

    this.joystickZone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.joystick.activeId = e.pointerId;
      this.joystickZone.setPointerCapture?.(e.pointerId);
      updateJoy(e.clientX, e.clientY);
    });
    this.joystickZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joystick.activeId) return;
      e.preventDefault();
      updateJoy(e.clientX, e.clientY);
    });
    const endJoy = (e) => {
      if (e.pointerId === this.joystick.activeId) resetJoy();
    };
    this.joystickZone.addEventListener('pointerup', endJoy);
    this.joystickZone.addEventListener('pointercancel', endJoy);

    document.querySelectorAll('[data-touch]').forEach((btn) => {
      const action = btn.dataset.touch;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        btn.classList.add('pressed');
        if (action === 'enter') onTouchAction?.('enter');
        else if (action === 'jump') {
          this.touchState.jump = true;
          onTouchAction?.('jump');
        } else if (action === 'map') this.toggleMap();
        else if (action === 'wpn') onSwitchWeapon?.();
        else if (action === 'reload') onReload?.();
        else if (action in this.touchState) this.touchState[action] = true;
      });
      const release = (e) => {
        e.preventDefault();
        btn.classList.remove('pressed');
        if (action in this.touchState) this.touchState[action] = false;
      };
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('pointerleave', release);
    });
  }

  toggleMap(forceState = null) {
    this.mapOpen = forceState !== null ? forceState : !this.mapOpen;
    if (this.mapOpen) this.garageOpen = false;
    this.mapModal.classList.toggle('hidden', !this.mapOpen);
    this.garageModal.classList.toggle('hidden', !this.garageOpen);
    if (this.mapOpen && this._lastState) {
      this._renderFullMap(this._lastState.player, this._lastState.world, this._lastState.vehicles, this._lastState.mission);
    }
  }

  toggleGarage(forceState = null) {
    this.garageOpen = forceState !== null ? forceState : !this.garageOpen;
    if (this.garageOpen) this.mapOpen = false;
    this.garageModal.classList.toggle('hidden', !this.garageOpen);
    this.mapModal.classList.toggle('hidden', !this.mapOpen);
    if (this.garageOpen && this._lastState) {
      this._populateGarage(this._lastState.player, this._lastState.ownedVehicleIds);
    }
  }

  _populateGarage(player, ownedIds = new Set()) {
    this.garageCash.textContent = `Balance: ₹ ${player.cash.toLocaleString('en-IN')}`;
    this.garageList.innerHTML = '';

    // Ammo & Armor refill pack
    const gearCard = document.createElement('div');
    gearCard.className = 'garage-item';
    gearCard.innerHTML = `
      <div class="garage-item-title">Full Armor & Ammo</div>
      <div class="garage-item-sub">Restore HP/AR + refill Pistol, SMG & Shotgun</div>
      <button class="garage-buy-btn" ${player.cash < 500 ? 'disabled' : ''}>₹ 500</button>
    `;
    gearCard.querySelector('button').addEventListener('click', () => {
      this.onBuyItem?.({ type: 'gear', price: 500 });
      this._populateGarage(player, ownedIds);
    });
    this.garageList.appendChild(gearCard);

    // Vehicles
    for (const spec of Object.values(VEHICLE_SPECS)) {
      if (spec.price <= 0) continue;
      const owned = ownedIds.has(spec.id);
      const card = document.createElement('div');
      card.className = 'garage-item';
      card.innerHTML = `
        <div class="garage-item-title">${spec.name}</div>
        <div class="garage-item-sub">${spec.label} · Top ${Math.round(spec.maxSpeed * 3.6)} km/h</div>
        <button class="garage-buy-btn" ${!owned && player.cash < spec.price ? 'disabled' : ''}>
          ${owned ? 'SPAWN AT GARAGE' : `BUY ₹ ${spec.price.toLocaleString('en-IN')}`}
        </button>
      `;
      card.querySelector('button').addEventListener('click', () => {
        this.onBuyItem?.({ type: 'vehicle', specId: spec.id, price: owned ? 0 : spec.price });
        this.toggleGarage(false);
      });
      this.garageList.appendChild(card);
    }
  }

  hideStartOverlay() {
    this.startOverlay.classList.add('hidden');
    this.hud.classList.remove('hidden');
    this.syncTouchVisibility(true);
  }

  syncTouchVisibility(isPlaying) {
    this.touchControls.classList.toggle('hidden', !isPlaying || !this.touchEnabled);
    this.btnTouchToggle.classList.toggle('active', this.touchEnabled);
  }

  setMuteIcon(muted) {
    this.btnAudio.textContent = muted ? '🔇' : '🔊';
  }

  showDistrictBanner(title) {
    this.toastTitle.textContent = title;
    this.districtToast.classList.remove('hidden');
    this._toastTimer = 2.6;
  }

  update(dt, state) {
    this._lastState = state;
    const { player, world, vehicles, mission, worldLife, fps, nearVehicle } = state;
    const isDriving = !!player.inVehicle;

    // Smoothly damp joystick analog output for silky steering/walking
    const jt = 1 - Math.exp(-16 * dt);
    this.joystick.x += (this.joystick.targetX - this.joystick.x) * jt;
    this.joystick.y += (this.joystick.targetY - this.joystick.y) * jt;

    // Cutscene letterbox overlay vs normal HUD
    const inCutscene = !!mission.cutscene;
    this.cutsceneUI.classList.toggle('hidden', !inCutscene);
    this.hud.classList.toggle('hidden', inCutscene);
    if (inCutscene) {
      this.cineSpeaker.textContent = mission.cutscene.speaker;
      this.cineLine.textContent = mission.cutscene.line;
      this.touchControls.classList.add('hidden');
      return;
    }
    this.syncTouchVisibility(!this.mapOpen && !this.garageOpen);

    // Cash, Clock, Wanted, HP/AR
    this.cashValue.textContent = `₹ ${player.cash.toLocaleString('en-IN')}`;
    this.clockValue.textContent = world.getFormattedTime();
    this.healthBar.style.width = `${Math.max(0, (player.health / player.maxHealth) * 100)}%`;
    this.armorBar.style.width = `${Math.max(0, (player.armor / player.maxArmor) * 100)}%`;
    this.fpsBadge.textContent = `${Math.round(fps)} FPS`;

    const wl = worldLife?.wantedLevel ?? 0;
    this.wantedRow.classList.toggle('hidden', wl <= 0);
    if (wl > 0) this.wantedStars.textContent = '★'.repeat(wl);

    // Weapon badge
    const w = player.getActiveWeapon();
    this.weaponName.textContent = player.reloadTimer > 0 ? `${w.name} · RLD` : w.name;
    this.weaponAmmo.textContent = `${w.mag} / ${w.reserve}`;

    // District & Toast
    const district = world.getDistrictAt(player.x, player.z, player.y);
    this.districtLabel.textContent = district;
    if (district !== this._lastDistrict && this._lastDistrict !== '') {
      this.showDistrictBanner(district);
    }
    this._lastDistrict = district;

    if (this._toastTimer > 0) {
      this._toastTimer -= dt;
      if (this._toastTimer <= 0) this.districtToast.classList.add('hidden');
    }

    // Mission & Waypoint distance (prioritize custom pin if set)
    this.missionTitle.textContent = mission.getTitleText();
    this.missionObjective.textContent = mission.getObjectiveText();
    const targetWp = mission.customWaypoint ?? mission.getActiveWaypoint();
    if (targetWp) {
      const dist = Math.round(Math.hypot(player.x - targetWp.x, player.z - targetWp.z));
      this.waypointDist.textContent = `${dist}m`;
      this.waypointDist.style.color = mission.customWaypoint ? '#38bdf8' : '#f5b93a';
    } else {
      this.waypointDist.textContent = '';
    }

    // Context Enter/Exit prompt
    if (!isDriving && nearVehicle) {
      this.contextPrompt.classList.remove('hidden');
      this.contextText.textContent = `Enter ${nearVehicle.name}`;
    } else {
      this.contextPrompt.classList.add('hidden');
    }

    // Speedometer & Reticle
    this.speedo.classList.toggle('hidden', !isDriving);
    this.reticle.classList.toggle('hidden', isDriving || !this.touchState.fire);
    if (isDriving) {
      const car = player.inVehicle;
      this.speedValue.textContent = String(car.getSpeedKPH());
      this.gearValue.textContent = car.getGearLabel();
      this.driftBadge.classList.toggle('hidden', !car.isDrifting);
    }

    this.touchFoot.classList.toggle('hidden', isDriving);
    this.touchDrive.classList.toggle('hidden', !isDriving);

    this._renderMinimap(player, world, vehicles, mission);
    if (this.mapOpen) {
      this._renderFullMap(player, world, vehicles, mission);
    }
  }

  _renderMinimap(player, world, vehicles, mission) {
    const ctx = this.mmCtx;
    const size = this.minimapCanvas.width;
    const half = size * 0.5;
    const scale = 0.62;

    ctx.save();
    ctx.clearRect(0, 0, size, size);
    ctx.beginPath();
    ctx.arc(half, half, half - 1, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = '#14221d';
    ctx.fillRect(0, 0, size, size);

    const toMM = (wx, wz) => [half + (wx - player.x) * scale, half + (wz - player.z) * scale];

    // Lakes
    for (const lake of world.lakes) {
      const [lx, lz] = toMM(lake.x - lake.w * 0.5, lake.z - lake.d * 0.5);
      ctx.fillStyle = '#0e7490';
      ctx.fillRect(lx, lz, lake.w * scale, lake.d * scale);
    }

    // Roads
    for (const r of world.roads) {
      const [rx, rz] = toMM(r.x - r.w * 0.5, r.z - r.d * 0.5);
      ctx.fillStyle = r.isHighway ? '#3f495a' : '#2d3748';
      ctx.fillRect(rx, rz, r.w * scale, r.d * scale);
    }

    // Flyover
    const [fx, fz] = toMM(-110, -107);
    ctx.fillStyle = '#738299';
    ctx.fillRect(fx, fz, 220 * scale, 14 * scale);

    // Brahmand Chowk
    const [cx, cz] = toMM(0, 0);
    ctx.beginPath();
    ctx.arc(cx, cz, 23 * scale, 0, Math.PI * 2);
    ctx.fillStyle = '#334155';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cz, 8.8 * scale, 0, Math.PI * 2);
    ctx.fillStyle = '#3b7d3b';
    ctx.fill();

    // Safe House
    const [gx, gz] = toMM(19, 24);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(gx - 3.5, gz - 3.5, 7, 7);

    // Vehicles
    for (const v of vehicles) {
      if (v === player.inVehicle) continue;
      const [vx, vz] = toMM(v.x, v.z);
      ctx.fillStyle = v.isPoliceAI ? '#60a5fa' : '#ef4444';
      ctx.beginPath();
      ctx.arc(vx, vz, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Edge-clamped mission & custom waypoint pins
    const drawPin = (wx, wz, color) => {
      let dx = (wx - player.x) * scale;
      let dz = (wz - player.z) * scale;
      const d = Math.hypot(dx, dz);
      const maxD = half - 8;
      if (d > maxD) {
        dx = (dx / d) * maxD;
        dz = (dz / d) * maxD;
      }
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(half + dx, half + dz, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    };

    const wp = mission.getActiveWaypoint();
    if (wp) drawPin(wp.x, wp.z, '#facc15');
    if (mission.customWaypoint) drawPin(mission.customWaypoint.x, mission.customWaypoint.z, '#06b6d4');

    // Player heading arrow
    ctx.save();
    ctx.translate(half, half);
    ctx.rotate(-player.yaw);
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(-5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  _renderFullMap(player, world, vehicles, mission) {
    const ctx = this.fmCtx;
    const W = this.fullMapCanvas.width;
    const H = this.fullMapCanvas.height;
    const spanX = WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX;
    const spanZ = WORLD_BOUNDS.maxZ - WORLD_BOUNDS.minZ;
    const toX = (wx) => ((wx - WORLD_BOUNDS.minX) / spanX) * W;
    const toZ = (wz) => ((wz - WORLD_BOUNDS.minZ) / spanZ) * H;
    const sx = W / spanX;
    const sz = H / spanZ;

    ctx.fillStyle = '#15251f';
    ctx.fillRect(0, 0, W, H);

    // Subtle grid
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 64) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }
    for (let y = 0; y < H; y += 64) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }

    // Lakes
    for (const lake of world.lakes) {
      ctx.fillStyle = '#0e7490';
      ctx.fillRect(toX(lake.x - lake.w * 0.5), toZ(lake.z - lake.d * 0.5), lake.w * sx, lake.d * sz);
      ctx.strokeStyle = '#67e8f9';
      ctx.lineWidth = 1;
      ctx.strokeRect(toX(lake.x - lake.w * 0.5), toZ(lake.z - lake.d * 0.5), lake.w * sx, lake.d * sz);
    }

    // Roads
    for (const r of world.roads) {
      ctx.fillStyle = r.isHighway ? '#475569' : '#334155';
      ctx.fillRect(toX(r.x - r.w * 0.5), toZ(r.z - r.d * 0.5), r.w * sx, r.d * sz);
    }

    // Ghodbunder Flyover highlight
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(toX(-110), toZ(-107), 220 * sx, 14 * sz);

    // Brahmand Chowk
    ctx.beginPath();
    ctx.arc(toX(0), toZ(0), 23 * sx, 0, Math.PI * 2);
    ctx.fillStyle = '#475569';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(toX(0), toZ(0), 8.8 * sx, 0, Math.PI * 2);
    ctx.fillStyle = '#2e7d32';
    ctx.fill();

    // District labels
    ctx.font = 'bold 12px "Inter", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(248, 250, 252, 0.78)';
    for (const d of world.districtLabels) {
      ctx.fillText(d.name, toX(d.x), toZ(d.z));
    }

    // Safe House Garage
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(toX(19) - 6, toZ(24) - 6, 12, 12);

    // Vehicles
    for (const v of vehicles) {
      ctx.fillStyle = v.isPoliceAI ? '#60a5fa' : '#ef4444';
      ctx.beginPath();
      ctx.arc(toX(v.x), toZ(v.z), 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Mission Waypoint
    const wp = mission.getActiveWaypoint();
    if (wp) {
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(toX(wp.x), toZ(wp.z), 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Custom User Pin
    if (mission.customWaypoint) {
      const cx = toX(mission.customWaypoint.x);
      const cy = toZ(mission.customWaypoint.z);
      ctx.fillStyle = '#06b6d4';
      ctx.beginPath();
      ctx.arc(cx, cy, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Player Marker
    ctx.save();
    ctx.translate(toX(player.x), toZ(player.z));
    ctx.rotate(-player.yaw);
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(-6, 7);
    ctx.lineTo(0, 4);
    ctx.lineTo(6, 7);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }
}
