# Thane City 3D

A stylized, high-FPS 3D open-world action-driving browser game set in **Thane City, Maharashtra**, built with **Three.js r187** and **Vite**.

## Live Demo
Play directly in your browser (desktop or mobile):
**https://jiwadongare-svg.github.io/thane-city-3d/**

## Phase 1 Features (Playable Build)
- **Brahmand Hub:** Roundabout **Brahmand Chowk** with heritage clock monument, residential towers with ground-floor shop awnings & rooftop water tanks, narrow lanes, benches, instanced trees, streetlamps, and the player's **Safe House & Garage**.
- **Ghodbunder Road:** 6-lane divided highway with instanced lane markings, median barriers, overhead highway gantries, modern commercial glass towers, and a **drivable elevated flyover** with smooth ramps and height-aware guardrails.
- **Thane GT Sports Coupe (`MH 04 GT 01`):** Clearcoat PBR paint, steering/spinning wheels, headlights/taillights/brake lights, drift smoke particles, suspension tilt, and arcade driving/drift physics.
- **Third-Person Character:** Camera-relative walk, sprint, coyote-time jump, procedural limb/idle animations, collision sliding, and safe vehicle enter/exit.
- **Responsive Camera Rig:** Frame-rate-independent smooth follow (`1 - exp(-rate * dt)`) blending cleanly between on-foot and driving modes, look-ahead, speed FOV kick, occlusion push-in, and shake hook.
- **Dynamic Lighting Cycle:** Smooth **Morning → Golden Hour → Evening Dusk → Night** transitions with fitted moving sun shadows, `RoomEnvironment` PMREM IBL, glowing apartment windows, shop signs, streetlamps, and headlights.
- **Audio & HUD:** Procedural Web Audio API engine/footstep/door/bump/chime synth, circular radar minimap with GPS waypoint beacon, cash/HP/AR bars, speedometer, district banners, and auto-detected multi-touch mobile controls.
- **Modular glTF Pipeline:** Shared lazy-loaded `GLTFLoader` + `DRACOLoader` + `KTX2Loader` + `MeshoptDecoder` ready for custom `.glb` assets in Phase 2.

## Controls
- **Desktop:** `WASD` / Arrow Keys move & drive · **Drag Mouse** orbit camera · `Shift` sprint · `Space` jump / handbrake drift · `E` enter/exit car · `T` cycle time of day · `M` mute audio
- **Mobile:** Left virtual joystick + right context buttons (`RUN` / `JUMP` / `FIRE` / `CAR` on foot; `DRIFT` / `BRK` / `GAS` / `EXIT` while driving)

## Project Structure
```text
src/
├── main.js       # Three.js bootstrap, fixed-step loop, input fusion, context-loss guard
├── world.js      # Brahmand, Chowk, Safe House, Ghodbunder Rd, flyover & lighting cycle
├── vehicles.js   # Thane GT Sports Coupe & arcade driving/drift physics
├── player.js     # Third-person controller, animations & vehicle enter/exit
├── camera.js     # Frame-rate-independent follow/orbit camera rig
├── audio.js      # Procedural Web Audio API synthesizer
├── missions.js   # Phase 1 flyover route & Phase 2 5-mission schema
├── npc.js        # Module boundary for Phase 2 pedestrians, traffic & police AI
├── ui.js         # Circular minimap, HUD & multi-touch mobile controls
├── assets.js     # Lazy glTF/DRACO/KTX2/Meshopt loader & CanvasTexture helper
└── style.css     # Responsive HUD & mobile touch styles
```

## Run Locally
```bash
npm install
npm run dev
```

To build for production:
```bash
npm run build
npm run preview
```

## Roadmap (Phase 2)
- Remaining districts: Hiranandani Estate, Upvan Lake & Yeoor Hills lakefront road, Thane Station & Talao Pali market streets
- Full 5+ vehicle fleet (SUV, Hatchback, Auto-Rickshaw, Police Interceptor) & Brahmand Garage upgrades
- Weapons wheel (Pistol, SMG, Shotgun), muzzle flash, reload mechanics & combat SFX
- AI pedestrians, lane-following traffic, Wanted/Police chases & the 5-mission storyline
