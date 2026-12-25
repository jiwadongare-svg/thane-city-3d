/**
 * HUD, Circular Minimap, District Toast, and Multi-Touch Mobile Controls.
 */
export class UIManager {
  constructor({ onPlay, onCycleTime, onToggleMute, onToggleTouch, onTouchAction }) {
    this.startOverlay = document.getElementById('start-overlay');
    this.hud = document.getElementById('hud');
    this.minimapCanvas = document.getElementById('minimap-canvas');
    this.mmCtx = this.minimapCanvas.getContext('2d');

    this.districtLabel = document.getElementById('district-label');
    this.waypointDist = document.getElementById('waypoint-dist');
    this.districtToast = document.getElementById('district-toast');
    this.toastTitle = document.getElementById('toast-title');
    this.cashValue = document.getElementById('cash-value');
    this.clockValue = document.getElementById('clock-value');
    this.healthBar = document.getElementById('health-bar');
    this.armorBar = document.getElementById('armor-bar');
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
    this.joystick = { x: 0, y: 0, activeId: null };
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

    this.btnTime.addEventListener('click', () => onCycleTime?.());
    this.btnAudio.addEventListener('click', () => onToggleMute?.());
    this.btnTouchToggle.addEventListener('click', () => {
      this.touchEnabled = !this.touchEnabled;
      this.syncTouchVisibility(true);
      onToggleTouch?.(this.touchEnabled);
    });

    this._bindTouchControls(onTouchAction);
  }

  _bindTouchControls(onTouchAction) {
    // Virtual joystick (multi-touch safe)
    const maxR = 42;
    const resetJoy = () => {
      this.joystick.x = 0;
      this.joystick.y = 0;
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
      this.joystick.x = dx / maxR; // -1 left .. +1 right
      this.joystick.y = -dy / maxR; // -1 down .. +1 up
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

    // Action buttons
    const buttons = document.querySelectorAll('[data-touch]');
    buttons.forEach((btn) => {
      const action = btn.dataset.touch;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        btn.classList.add('pressed');
        if (action === 'enter') {
          onTouchAction?.('enter');
        } else if (action === 'jump') {
          this.touchState.jump = true;
          onTouchAction?.('jump');
        } else if (action in this.touchState) {
          this.touchState[action] = true;
        }
      });
      const release = (e) => {
        e.preventDefault();
        btn.classList.remove('pressed');
        if (action in this.touchState) {
          this.touchState[action] = false;
        }
      };
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('pointerleave', release);
    });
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
    const { player, world, vehicles, mission, fps, nearVehicle } = state;
    const isDriving = !!player.inVehicle;

    // Cash, Clock, Health, Armor
    this.cashValue.textContent = `₹ ${player.cash.toLocaleString('en-IN')}`;
    this.clockValue.textContent = world.getFormattedTime();
    this.healthBar.style.width = `${Math.max(0, (player.health / player.maxHealth) * 100)}%`;
    this.armorBar.style.width = `${Math.max(0, (player.armor / player.maxArmor) * 100)}%`;
    this.fpsBadge.textContent = `${Math.round(fps)} FPS`;

    // District detection & toast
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

    // Mission & Waypoint
    this.missionTitle.textContent = mission.phaseLabel;
    this.missionObjective.textContent = mission.getObjectiveText();
    const wp = mission.getActiveWaypoint();
    if (wp) {
      const dist = Math.round(Math.hypot(player.x - wp.x, player.z - wp.z));
      this.waypointDist.textContent = `${dist}m`;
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

    // Speedometer & Reticle (reticle appears only while aiming/firing)
    this.speedo.classList.toggle('hidden', !isDriving);
    this.reticle.classList.toggle('hidden', isDriving || !this.touchState.fire);
    if (isDriving) {
      const car = player.inVehicle;
      this.speedValue.textContent = String(car.getSpeedKPH());
      this.gearValue.textContent = car.getGearLabel();
      this.driftBadge.classList.toggle('hidden', !car.isDrifting);
    }

    // Swap mobile touch action group cleanly
    this.touchFoot.classList.toggle('hidden', isDriving);
    this.touchDrive.classList.toggle('hidden', !isDriving);

    this._renderMinimap(player, world, vehicles, wp);
  }

  _renderMinimap(player, world, vehicles, wp) {
    const ctx = this.mmCtx;
    const size = this.minimapCanvas.width;
    const half = size * 0.5;
    const scale = 0.78; // px per meter (~102m radius visible)

    ctx.save();
    ctx.clearRect(0, 0, size, size);

    // Circular radar clip
    ctx.beginPath();
    ctx.arc(half, half, half - 1, 0, Math.PI * 2);
    ctx.clip();

    // Base map fill (dark slate green suburban vibe)
    ctx.fillStyle = '#182420';
    ctx.fillRect(0, 0, size, size);

    const toMM = (wx, wz) => [half + (wx - player.x) * scale, half + (wz - player.z) * scale];

    // Draw roads
    for (const r of world.roads) {
      const [rx, rz] = toMM(r.x - r.w * 0.5, r.z - r.d * 0.5);
      ctx.fillStyle = r.isHighway ? '#39414f' : '#2d3542';
      ctx.fillRect(rx, rz, r.w * scale, r.d * scale);
    }

    // Draw Ghodbunder Flyover highlight deck
    const [fx, fz] = toMM(-110, -107);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(fx, fz, 220 * scale, 14 * scale);

    // Draw Brahmand Chowk roundabout
    const [cx, cz] = toMM(0, 0);
    ctx.beginPath();
    ctx.arc(cx, cz, 23 * scale, 0, Math.PI * 2);
    ctx.fillStyle = '#334155';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cz, 8.8 * scale, 0, Math.PI * 2);
    ctx.fillStyle = '#3b7d3b';
    ctx.fill();

    // Draw Safe House Garage marker
    const [gx, gz] = toMM(19, 24);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(gx - 4, gz - 4, 8, 8);

    // Draw parked / available vehicles
    for (const v of vehicles) {
      if (v === player.inVehicle) continue;
      const [vx, vz] = toMM(v.x, v.z);
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(vx, vz, 3.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw active yellow GPS waypoint (clamped to radar edge when far!)
    if (wp) {
      let dx = (wp.x - player.x) * scale;
      let dz = (wp.z - player.z) * scale;
      const d = Math.hypot(dx, dz);
      const maxD = half - 9;
      if (d > maxD) {
        dx = (dx / d) * maxD;
        dz = (dz / d) * maxD;
      }
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(half + dx, half + dz, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Player heading triangle at center
    ctx.save();
    ctx.translate(half, half);
    ctx.rotate(-player.yaw); // yaw=0 faces north (-Y on canvas)
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(-5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }
}
