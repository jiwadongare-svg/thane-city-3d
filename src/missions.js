import * as THREE from 'three';

/**
 * Mission & Waypoint System (Phase 1 active exploration route + Phase 2 storyline schema).
 */
export const STORY_MISSIONS = [
  { id: 1, title: 'The Brahmand Delivery', district: 'Brahmand', reward: 2500 },
  { id: 2, title: 'Ghodbunder Street Race', district: 'Ghodbunder Road', reward: 5000 },
  { id: 3, title: 'Hiranandani Heist', district: 'Hiranandani Estate', reward: 8000 },
  { id: 4, title: 'Upvan Ambush', district: 'Upvan Lake', reward: 10000 },
  { id: 5, title: 'Thane Finale', district: 'Thane Station & Talao Pali', reward: 20000 },
];

export class MissionManager {
  constructor(scene) {
    this.scene = scene;
    this.phaseLabel = 'PHASE 1 · BRAHMAND TO GHODBUNDER';
    this.waypoints = [
      {
        x: 0,
        y: 0,
        z: -74,
        radius: 9,
        objective: 'Enter the Thane GT at Brahmand Garage (E) and head north to Ghodbunder Road.',
        reward: 250,
      },
      {
        x: -102,
        y: 0.4,
        z: -100,
        radius: 9,
        objective: 'Drive west to the Ghodbunder Flyover ramp and climb onto the elevated highway.',
        reward: 350,
      },
      {
        x: 0,
        y: 6.5,
        z: -100,
        radius: 10,
        objective: 'Cruise across the Ghodbunder Road Flyover checkpoint above Brahmand Avenue!',
        reward: 500,
      },
      {
        x: 12,
        y: 0,
        z: 24,
        radius: 8,
        objective: 'Nice run! Return to the Brahmand Safe House Garage to bank your bonus.',
        reward: 750,
      },
    ];
    this.currentIdx = 0;
    this.completedLoop = false;

    // Yellow glowing beacon pillar & pulsing ground ring
    this.markerGroup = new THREE.Group();
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xf5b93a,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 22, 20, 1, true), beamMat);
    beam.position.y = 11;
    this.markerGroup.add(beam);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });
    this.ringMesh = new THREE.Mesh(new THREE.RingGeometry(2.3, 3.1, 32), ringMat);
    this.ringMesh.rotation.x = -Math.PI / 2;
    this.ringMesh.position.y = 0.14;
    this.markerGroup.add(this.ringMesh);

    scene.add(this.markerGroup);
    this._syncMarker();
  }

  getActiveWaypoint() {
    if (this.currentIdx >= this.waypoints.length) return null;
    return this.waypoints[this.currentIdx];
  }

  getObjectiveText() {
    const wp = this.getActiveWaypoint();
    if (!wp) {
      return 'Free Roam unlocked! Explore Brahmand, drift the Chowk, or cruise the Ghodbunder Flyover.';
    }
    return wp.objective;
  }

  _syncMarker() {
    const wp = this.getActiveWaypoint();
    if (!wp) {
      this.markerGroup.visible = false;
      return;
    }
    this.markerGroup.visible = true;
    this.markerGroup.position.set(wp.x, wp.y, wp.z);
  }

  update(dt, player, onReach = null) {
    const wp = this.getActiveWaypoint();
    if (!wp) return;

    const pulse = 1 + Math.sin(performance.now() * 0.005) * 0.14;
    this.ringMesh.scale.set(pulse, pulse, 1);

    const dist = Math.hypot(player.x - wp.x, player.z - wp.z);
    const dy = Math.abs(player.y - wp.y);
    if (dist <= wp.radius && dy <= 4.2) {
      player.cash += wp.reward;
      const reachedReward = wp.reward;
      this.currentIdx += 1;
      if (this.currentIdx >= this.waypoints.length) {
        this.completedLoop = true;
      }
      this._syncMarker();
      if (onReach) onReach(reachedReward, this.completedLoop);
    }
  }
}
