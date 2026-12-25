import * as THREE from 'three';

/**
 * 5-Mission Connected Thane City Storyline + Cinematic Cutscenes + Custom GPS Waypoint Pin.
 */
export const STORY_MISSIONS = [
  {
    id: 1,
    title: '1. The Brahmand Delivery',
    district: 'BRAHMAND → THANE STATION',
    reward: 2500,
    cutscene: {
      speaker: 'RAVI (SAFE HOUSE)',
      line: 'Grab the Thane GT from the garage! Deliver this parcel east past Brahmand Chowk to Thane Station Market.',
      camStart: [-22, 16, 48],
      camEnd: [18, 9, 28],
      lookAt: [4, 2, 10],
      duration: 5.5,
    },
    waypoints: [
      { x: 0, y: 0, z: -26, radius: 10, objective: 'Drive north through Brahmand Chowk toward Ghodbunder Rd.' },
      { x: 148, y: 0, z: 0, radius: 11, objective: 'Take Station Market Rd east toward Talao Pali & Thane Station.' },
      { x: 174, y: 0, z: -42, radius: 11, objective: 'Deliver the parcel outside Thane Station entrance!' },
    ],
  },
  {
    id: 2,
    title: '2. Ghodbunder Street Race',
    district: 'GHODBUNDER FLYOVER',
    reward: 5000,
    cutscene: {
      speaker: 'DEV (RIVAL DRIVER)',
      line: 'Think your Thane GT is fast? Meet me on Ghodbunder Highway and launch over the elevated flyover!',
      camStart: [-130, 19, -78],
      camEnd: [35, 16, -86],
      lookAt: [0, 5, -100],
      duration: 5.5,
    },
    waypoints: [
      { x: -102, y: 0.4, z: -100, radius: 11, objective: 'Hit the west Ghodbunder Flyover ramp at speed!' },
      { x: 0, y: 6.5, z: -100, radius: 11, objective: 'Blast across the Ghodbunder Flyover crest!' },
      { x: 158, y: 0, z: -112, radius: 12, objective: 'Cross the finish line at Hiranandani Estate Gate!' },
    ],
  },
  {
    id: 3,
    title: '3. Hiranandani Heist',
    district: 'HIRANANDANI ESTATE',
    reward: 8000,
    cutscene: {
      speaker: 'MEERA (DISPATCH)',
      line: 'The syndicate vault key is waiting at the Hiranandani Central Park fountain. Grab it and race back to Brahmand!',
      camStart: [128, 28, -125],
      camEnd: [215, 22, -165],
      lookAt: [178, 12, -168],
      duration: 5.5,
    },
    waypoints: [
      { x: 180, y: 0, z: -158, radius: 11, objective: 'Pick up the vault key beside Hiranandani Central Fountain.' },
      { x: 12, y: 0, z: 24, radius: 10, objective: 'Escape back to Brahmand Safe House Garage with the key!' },
    ],
  },
  {
    id: 4,
    title: '4. Upvan Ambush',
    district: 'UPVAN LAKE & YEOOR HILLS',
    reward: 10000,
    cutscene: {
      speaker: 'RAVI (SAFE HOUSE)',
      line: 'They tracked us to Upvan Lake under Yeoor Hills! Sweep the lakefront promenade and escape cleanly.',
      camStart: [-110, 22, -135],
      camEnd: [-215, 18, -142],
      lookAt: [-172, 2, -178],
      duration: 6.0,
    },
    waypoints: [
      { x: -162, y: 0, z: -136, radius: 11, objective: 'Reach the Upvan Lake wooden viewing jetty!' },
      { x: -206, y: 0, z: -132, radius: 10, objective: 'Clear the west lakefront lookout along Yeoor Hills!' },
      { x: -122, y: 0, z: -102, radius: 12, objective: 'Break out south back onto Ghodbunder Highway!' },
    ],
  },
  {
    id: 5,
    title: '5. Thane Finale',
    district: 'TALAO PALI → BRAHMAND CHOWK',
    reward: 20000,
    cutscene: {
      speaker: 'RAVI (SAFE HOUSE)',
      line: 'This is it — cruise past Talao Pali waters, soar over Ghodbunder Flyover, and claim Thane City at Brahmand Chowk!',
      camStart: [135, 22, 72],
      camEnd: [215, 16, 12],
      lookAt: [188, 1, 40],
      duration: 6.0,
    },
    waypoints: [
      { x: 150, y: 0, z: 40, radius: 11, objective: 'Pass the shimmering Talao Pali lakefront!' },
      { x: 0, y: 6.5, z: -100, radius: 12, objective: 'Cross the Ghodbunder Road Flyover one last time!' },
      { x: 0, y: 0, z: 22, radius: 11, objective: 'Return to Brahmand Chowk to complete the Thane Storyline!' },
    ],
  },
];

export const INTRO_CUTSCENE = {
  speaker: 'THANE CITY 3D',
  line: 'Welcome to Thane — from Brahmand Chowk and Ghodbunder Flyover to Upvan Lake, Hiranandani Estate, and Talao Pali.',
  camStart: [-58, 34, 62],
  camEnd: [28, 15, 42],
  lookAt: [4, 4, -20],
  duration: 5.2,
};

export class MissionManager {
  constructor(scene) {
    this.scene = scene;
    this.missionIdx = 0;
    this.stepIdx = 0;
    this.completedAll = false;
    this.customWaypoint = null; // { x, z } set from expandable map!

    // Active cutscene playback state
    this.cutscene = null; // { speaker, line, camStart, camEnd, lookAt, duration, elapsed }

    // Yellow mission beacon marker
    this.markerGroup = this._createBeacon(0xf5b93a, 0xfef08a, 24);
    scene.add(this.markerGroup);

    // Cyan custom user map waypoint marker
    this.customMarkerGroup = this._createBeacon(0x06b6d4, 0x7dd3fc, 28);
    this.customMarkerGroup.visible = false;
    scene.add(this.customMarkerGroup);

    this._syncMarker();
  }

  _createBeacon(beamColor, ringColor, height) {
    const g = new THREE.Group();
    const beamMat = new THREE.MeshBasicMaterial({
      color: beamColor,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, height, 18, 1, true), beamMat);
    beam.position.y = height * 0.5;
    g.add(beam);

    const ringMat = new THREE.MeshBasicMaterial({
      color: ringColor,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.2, 3.1, 32), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.16;
    g.add(ring);
    g.userData.ring = ring;
    return g;
  }

  startCutscene(spec) {
    if (!spec) return;
    this.cutscene = {
      ...spec,
      elapsed: 0,
    };
  }

  skipCutscene() {
    this.cutscene = null;
  }

  getActiveMission() {
    if (this.completedAll || this.missionIdx >= STORY_MISSIONS.length) return null;
    return STORY_MISSIONS[this.missionIdx];
  }

  getTitleText() {
    const m = this.getActiveMission();
    return m ? m.title.toUpperCase() : 'FREE ROAM · THANE LEGEND';
  }

  getActiveWaypoint() {
    const m = this.getActiveMission();
    if (!m) return null;
    return m.waypoints[this.stepIdx] ?? null;
  }

  getObjectiveText() {
    const wp = this.getActiveWaypoint();
    if (!wp) {
      return 'Story complete! Explore all 5 districts, collect rides, or tap the minimap to set waypoints.';
    }
    return wp.objective;
  }

  setCustomWaypoint(x, z) {
    this.customWaypoint = { x, z };
    this.customMarkerGroup.position.set(x, 0, z);
    this.customMarkerGroup.visible = true;
  }

  clearCustomWaypoint() {
    this.customWaypoint = null;
    this.customMarkerGroup.visible = false;
  }

  _syncMarker() {
    const wp = this.getActiveWaypoint();
    if (!wp) {
      this.markerGroup.visible = false;
      return;
    }
    this.markerGroup.visible = true;
    this.markerGroup.position.set(wp.x, wp.y ?? 0, wp.z);
  }

  update(dt, player, onMissionEvent = null) {
    const pulse = 1 + Math.sin(performance.now() * 0.0055) * 0.15;
    if (this.markerGroup.visible) {
      this.markerGroup.userData.ring.scale.set(pulse, pulse, 1);
    }
    if (this.customMarkerGroup.visible) {
      this.customMarkerGroup.userData.ring.scale.set(pulse, pulse, 1);
      const distC = Math.hypot(player.x - this.customWaypoint.x, player.z - this.customWaypoint.z);
      if (distC < 8) {
        this.clearCustomWaypoint();
      }
    }

    // Advance active cinematic cutscene
    if (this.cutscene) {
      this.cutscene.elapsed += dt;
      if (this.cutscene.elapsed >= this.cutscene.duration) {
        this.cutscene = null;
      }
      return;
    }

    const m = this.getActiveMission();
    const wp = this.getActiveWaypoint();
    if (!m || !wp) return;

    const dist = Math.hypot(player.x - wp.x, player.z - wp.z);
    const dy = Math.abs(player.y - (wp.y ?? 0));
    if (dist <= wp.radius && dy <= 4.6) {
      this.stepIdx += 1;
      if (this.stepIdx >= m.waypoints.length) {
        player.cash += m.reward;
        const doneTitle = m.title;
        const doneReward = m.reward;
        this.missionIdx += 1;
        this.stepIdx = 0;
        if (this.missionIdx >= STORY_MISSIONS.length) {
          this.completedAll = true;
        } else {
          this.startCutscene(STORY_MISSIONS[this.missionIdx].cutscene);
        }
        this._syncMarker();
        if (onMissionEvent) onMissionEvent({ type: 'mission_complete', title: doneTitle, reward: doneReward });
      } else {
        this._syncMarker();
        if (onMissionEvent) onMissionEvent({ type: 'checkpoint' });
      }
    }
  }
}
