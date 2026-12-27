import * as THREE from 'three';

/**
 * Lightweight Real-Time Global Illumination System (Step 2):
 *  1. Custom Thane City PMREM Color-Bounce Probe (sky zenith, sun spot,
 *     terracotta/ochre/teal neighbor bounce walls, warm sunlit street floor).
 *  2. Shadowless dual-bounce directional fill lights (street up-bounce &
 *     cross-facade warm bounce opposite the sun).
 *  3. Zero-draw-call `onBeforeCompile` GI bounce + ground-contact AO shader
 *     patch for modular building walls, trims, and accents (handles InstancedMesh!).
 */
export class GlobalIlluminationSystem {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;

    // Shared reactive uniforms updated automatically with time of day
    this.uniforms = {
      uSunDir: { value: new THREE.Vector3(0.6, 0.55, 0.5).normalize() },
      uStreetBounceCol: { value: new THREE.Color(0xe6be93) },
      uWallBounceWarm: { value: new THREE.Color(0xe49d72) },
      uWallBounceCool: { value: new THREE.Color(0x88bfd6) },
      uBounceStrength: { value: 1.0 },
      uAoStrength: { value: 0.28 },
    };

    this._buildBouncePMREM();
    this._buildBounceLights();
  }

  _buildBouncePMREM() {
    const probe = new THREE.Scene();
    probe.background = new THREE.Color(0x85b9e8);

    const mkPanel = (w, h, color, x, y, z, rx = 0, ry = 0, emissive = false) => {
      const mat = emissive
        ? new THREE.MeshBasicMaterial({ color })
        : new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, 0);
      probe.add(m);
    };

    // Vivid crisp sky zenith (clear sky reflection on clearcoat car roofs & hoods)
    mkPanel(48, 48, 0x3b8eea, 0, 14, 0, Math.PI / 2, 0);
    // Warm sunlit road / sandstone pavement floor bounce
    mkPanel(48, 48, 0x9b8064, 0, -8, 0, -Math.PI / 2, 0);

    // Surrounding Thane neighborhood color-bounce cards (terracotta, ochre, sage, glass)
    mkPanel(28, 14, 0xd99068, 0, 2, -16, 0, 0);                // North: terracotta tower bounce
    mkPanel(28, 14, 0x7cb0a1, 0, 2, 16, 0, Math.PI);           // South: green trees & teal awning bounce
    mkPanel(28, 14, 0xe8c488, 16, 2, 0, 0, -Math.PI / 2);      // East: sunlit sandstone bounce
    mkPanel(28, 14, 0x6e9dc7, -16, 2, 0, 0, Math.PI / 2);      // West: cool sky/glass bounce

    // ONE tight, crisp HDR-bright circular sun disc for automotive clearcoat specular highlight
    const sunDiscMat = new THREE.MeshBasicMaterial({ toneMapped: false });
    sunDiscMat.color.setRGB(5.5, 5.1, 4.2);
    const sunDisc = new THREE.Mesh(new THREE.SphereGeometry(2.2, 16, 12), sunDiscMat);
    sunDisc.position.set(11, 12.5, 8.5);
    probe.add(sunDisc);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const rt = pmrem.fromScene(probe, 0.02);
    this.scene.environment = rt.texture;
    this.scene.environmentIntensity = 0.68;
    pmrem.dispose();
  }

  _buildBounceLights() {
    // 1. Warm street-to-building up-bounce (shady walls & balcony undersides pick up sunlit road warmth)
    this.streetBounceLight = new THREE.DirectionalLight(0xffd09c, 0.62);
    this.streetBounceLight.castShadow = false;
    this.streetBounceLight.position.set(-45, -18, -35);
    this.scene.add(this.streetBounceLight);

    // 2. Opposite-facade color bleed fill (simulates sunlight bouncing off nearby terracotta/pastel walls)
    this.wallBounceLight = new THREE.DirectionalLight(0xf2b58d, 0.52);
    this.wallBounceLight.castShadow = false;
    this.wallBounceLight.position.set(-65, 16, -42);
    this.scene.add(this.wallBounceLight);
  }

  /**
   * Patch a MeshStandardMaterial in-place with lightweight GI bounce + contact AO.
   * Works seamlessly for both regular meshes and InstancedMeshes.
   */
  patchMaterial(material) {
    const uniforms = this.uniforms;
    material.customProgramCacheKey = () => 'thane-gi-bounce-v1';
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          varying vec3 vGiWorldPos;
          varying vec3 vGiWorldNormal;
          `
        )
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `
          #include <begin_vertex>
          vec4 giLocalPos = vec4( transformed, 1.0 );
          vec3 giLocalNorm = objectNormal;
          #ifdef USE_INSTANCING
            giLocalPos = instanceMatrix * giLocalPos;
            giLocalNorm = mat3( instanceMatrix ) * giLocalNorm;
          #endif
          vGiWorldPos = ( modelMatrix * giLocalPos ).xyz;
          vGiWorldNormal = normalize( mat3( modelMatrix ) * giLocalNorm );
          `
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          uniform vec3 uSunDir;
          uniform vec3 uStreetBounceCol;
          uniform vec3 uWallBounceWarm;
          uniform vec3 uWallBounceCool;
          uniform float uBounceStrength;
          uniform float uAoStrength;
          varying vec3 vGiWorldPos;
          varying vec3 vGiWorldNormal;
          `
        )
        .replace(
          '#include <opaque_fragment>',
          /* glsl */ `
          vec3 giN = normalize( vGiWorldNormal );
          // Shade mask: strongest on faces turned away from direct sunlight
          float giShade = smoothstep( 0.42, -0.35, dot( giN, normalize( uSunDir ) ) );

          // 1) Street-to-wall warm bounce (strongest from ground up to ~15m & on undersides!)
          float giHeightFade = exp( -max( vGiWorldPos.y, 0.0 ) * 0.085 );
          float giUnderside = smoothstep( 0.2, -0.65, giN.y ) * 0.45;
          float giSideMask = 1.0 - abs( giN.y ) * 0.55;
          vec3 giStreet = uStreetBounceCol * ( giHeightFade * giSideMask * ( 0.22 + giShade * 0.28 ) + giUnderside * 0.22 );

          // 2) Nearby building cross-bounce color bleed (organic warm terracotta <-> soft teal/sky shift)
          float giHueWave = 0.5 + 0.5 * sin( vGiWorldPos.x * 0.055 + vGiWorldPos.z * 0.042 );
          vec3 giNeighborCol = mix( uWallBounceWarm, uWallBounceCool, giHueWave * 0.62 );
          vec3 giCross = giNeighborCol * giShade * giSideMask * 0.20;

          // Multiply subtle bounce irradiance onto the wall albedo so colors mix naturally
          outgoingLight += diffuseColor.rgb * ( giStreet + giCross ) * uBounceStrength;

          // 3) Soft ground-contact AO where walls meet sidewalk/pavement
          float giContactAO = mix( 1.0 - uAoStrength, 1.0, smoothstep( 0.0, 2.2, vGiWorldPos.y ) );
          outgoingLight *= giContactAO;

          #include <opaque_fragment>
          `
        );
    };
    material.needsUpdate = true;
    return material;
  }

  applyLighting({ sunOffset, sunColor, nightFactor, skyColor }) {
    const dir = this.uniforms.uSunDir.value.copy(sunOffset).normalize();

    // Place bounce lights opposite the sun so shady facades receive warm bounced sunlight
    this.streetBounceLight.position.set(-sunOffset.x * 0.7, -22, -sunOffset.z * 0.7);
    this.wallBounceLight.position.set(-sunOffset.x * 0.9, 14, -sunOffset.z * 0.55);

    const dayMix = 1.0 - nightFactor * 0.82;
    this.streetBounceLight.intensity = 0.68 * dayMix + 0.14 * nightFactor;
    this.wallBounceLight.intensity = 0.54 * dayMix + 0.08 * nightFactor;

    // Morning: crisp warm ochre bounce | Golden Hour: deep peach/amber bounce | Night: subtle warm streetlamp/cool sky
    const streetDay = new THREE.Color(0xe6be93).lerp(sunColor, 0.28);
    const streetNight = new THREE.Color(0x523b2a);
    this.streetBounceLight.color.copy(streetDay).lerp(streetNight, nightFactor);

    const wallWarm = new THREE.Color(0xe89c70).lerp(sunColor, 0.35);
    const wallCool = new THREE.Color(0x7cb8d9).lerp(skyColor, 0.55);
    this.wallBounceLight.color.copy(wallWarm).lerp(new THREE.Color(0x4a386e), nightFactor * 0.85);

    this.uniforms.uStreetBounceCol.value.copy(this.streetBounceLight.color);
    this.uniforms.uWallBounceWarm.value.copy(wallWarm).lerp(new THREE.Color(0x4a382b), nightFactor);
    this.uniforms.uWallBounceCool.value.copy(wallCool).lerp(new THREE.Color(0x283a5c), nightFactor);
    this.uniforms.uBounceStrength.value = THREE.MathUtils.lerp(1.15, 0.42, nightFactor);
    this.uniforms.uAoStrength.value = THREE.MathUtils.lerp(0.32, 0.22, nightFactor);
  }
}
