import * as THREE from 'three';

/**
 * Atmosphere & Water Visuals Module:
 *  • Procedural Sky Dome gradient shader with Mie sun halo & night stars
 *  • Visible glowing Sun Disc + animated additive God Rays (lightweight volumetric shafts)
 *  • Drifting stylized multi-puff sunlit clouds tinted by time of day
 *  • Animated GLSL Rippling Water shader (Upvan Lake & Talao Pali)
 */
export class AtmosphereSystem {
  constructor(scene) {
    this.scene = scene;
    this.elapsed = 0;
    this.waterMaterials = [];
    this.cloudGroups = [];
    this.sunDir = new THREE.Vector3(0.5, 0.55, 0.4).normalize();

    this._buildSkyDome();
    this._buildSunAndGodRays();
    this._buildClouds();
  }

  _buildSkyDome() {
    this.skyUniforms = {
      uTopColor: { value: new THREE.Color(0x2d74cf) },
      uMidColor: { value: new THREE.Color(0x6ab3f2) },
      uHorizonColor: { value: new THREE.Color(0xbce2ff) },
      uSunColor: { value: new THREE.Color(0xfff1c4) },
      uSunsetBelt: { value: new THREE.Color(0xff7b2e) },
      uSunsetStrength: { value: 0.0 },
      uSunDir: { value: this.sunDir.clone() },
      uNight: { value: 0.0 },
      uTime: { value: 0.0 },
    };

    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunColor;
        uniform vec3 uSunsetBelt;
        uniform float uSunsetStrength;
        uniform vec3 uSunDir;
        uniform float uNight;
        uniform float uTime;
        varying vec3 vWorldDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0, 1.0);

          // 3-stop smooth atmospheric gradient: horizon -> mid-sky belt -> zenith
          float midMix = smoothstep(0.0, 0.22, h);
          float topMix = smoothstep(0.15, 0.85, h);
          vec3 col = mix(uHorizonColor, uMidColor, midMix);
          col = mix(col, uTopColor, topMix);

          // Directional sunset & twilight azimuthal scatter belt (orange -> rose -> purple)
          vec2 dXZ = normalize(vec2(dir.x, dir.z) + vec2(1e-4, 0.0));
          vec2 sXZ = normalize(vec2(uSunDir.x, uSunDir.z) + vec2(1e-4, 0.0));
          float sunAz = pow(max(dot(dXZ, sXZ), 0.0), 2.1);
          col += uSunsetBelt * exp(-h * 4.8) * (0.34 + 0.66 * sunAz) * uSunsetStrength;

          // Sun Mie glow halo (tracks actual orbital sun smoothly to horizon & fades cleanly after sunset)
          float sunAbove = smoothstep(-0.08, 0.14, uSunDir.y);
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          float halo = (pow(sunDot, 12.0) * 0.44 + pow(sunDot, 180.0) * 0.95) * sunAbove;
          col += uSunColor * halo * (1.0 - uNight * 0.72);

          // Night & deep purple twilight stars
          if (uNight > 0.56 && dir.y > 0.06) {
            vec2 sp = floor(dir.xz / max(0.12, dir.y) * 95.0);
            float n = hash21(sp);
            if (n > 0.9942) {
              float tw = 0.55 + 0.45 * sin(uTime * 2.4 + n * 180.0);
              col += vec3(0.92, 0.94, 1.0) * tw * smoothstep(0.56, 0.94, uNight) * smoothstep(0.06, 0.34, dir.y);
            }
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(520, 28, 18), skyMat);
    this.scene.add(this.skyDome);
  }

  _buildSunAndGodRays() {
    this.sunAnchor = new THREE.Group();

    // Soft radial sun sprite texture
    const sunCanvas = document.createElement('canvas');
    sunCanvas.width = 256;
    sunCanvas.height = 256;
    const sctx = sunCanvas.getContext('2d');
    const grad = sctx.createRadialGradient(128, 128, 10, 128, 128, 124);
    grad.addColorStop(0.0, 'rgba(255, 255, 240, 1.0)');
    grad.addColorStop(0.2, 'rgba(255, 238, 180, 0.92)');
    grad.addColorStop(0.5, 'rgba(255, 195, 110, 0.28)');
    grad.addColorStop(1.0, 'rgba(255, 170, 80, 0.0)');
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, 256, 256);
    const sunTex = new THREE.CanvasTexture(sunCanvas);
    sunTex.colorSpace = THREE.SRGBColorSpace;

    this.sunSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: sunTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.sunSprite.scale.set(110, 110, 1);
    this.sunAnchor.add(this.sunSprite);

    // Lightweight diagonal God Ray shaft texture
    const rayCanvas = document.createElement('canvas');
    rayCanvas.width = 128;
    rayCanvas.height = 512;
    const rctx = rayCanvas.getContext('2d');
    const rgrad = rctx.createLinearGradient(0, 0, 0, 512);
    rgrad.addColorStop(0.0, 'rgba(255, 236, 175, 0.0)');
    rgrad.addColorStop(0.18, 'rgba(255, 232, 160, 0.26)');
    rgrad.addColorStop(0.65, 'rgba(255, 214, 130, 0.11)');
    rgrad.addColorStop(1.0, 'rgba(255, 200, 110, 0.0)');
    rctx.fillStyle = rgrad;
    rctx.fillRect(0, 0, 128, 512);
    const mask = rctx.createLinearGradient(0, 0, 128, 0);
    mask.addColorStop(0.0, 'rgba(0,0,0,1)');
    mask.addColorStop(0.28, 'rgba(0,0,0,0)');
    mask.addColorStop(0.72, 'rgba(0,0,0,0)');
    mask.addColorStop(1.0, 'rgba(0,0,0,1)');
    rctx.globalCompositeOperation = 'destination-out';
    rctx.fillStyle = mask;
    rctx.fillRect(0, 0, 128, 512);
    const rayTex = new THREE.CanvasTexture(rayCanvas);
    rayTex.colorSpace = THREE.SRGBColorSpace;

    this.godRayMat = new THREE.MeshBasicMaterial({
      map: rayTex,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.godRaysGroup = new THREE.Group();
    const rayAngles = [-0.52, -0.26, 0.0, 0.24, 0.48];
    const rayGeo = new THREE.PlaneGeometry(46, 250);
    for (let i = 0; i < rayAngles.length; i++) {
      const ray = new THREE.Mesh(rayGeo, this.godRayMat);
      ray.rotation.z = rayAngles[i] * 0.72;
      ray.position.set(rayAngles[i] * 60, -90, 0);
      this.godRaysGroup.add(ray);
    }
    this.sunAnchor.add(this.godRaysGroup);
    this.scene.add(this.sunAnchor);
  }

  _buildClouds() {
    this.cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.0,
      transparent: true,
      opacity: 0.9,
      emissive: 0xffe8c2,
      emissiveIntensity: 0.1,
    });

    const puffGeo = new THREE.IcosahedronGeometry(1, 1);
    const cloudSpecs = [
      [-180, 74, -180, 1.35],
      [-90, 82, -210, 1.55],
      [20, 78, -195, 1.25],
      [135, 84, -185, 1.45],
      [215, 72, -80, 1.35],
      [-220, 76, -45, 1.25],
      [-140, 86, 40, 1.5],
      [-15, 88, -40, 1.15],
      [95, 76, 20, 1.4],
      [195, 82, 95, 1.3],
      [-85, 70, 120, 1.2],
      [35, 80, 130, 1.45],
      [-200, 82, -255, 1.65],
      [60, 74, -265, 1.5],
      [195, 72, -230, 1.35],
      [265, 68, 25, 1.4],
    ];

    this.cloudsRoot = new THREE.Group();
    for (let i = 0; i < cloudSpecs.length; i++) {
      const [cx, cy, cz, scale] = cloudSpecs[i];
      const cg = new THREE.Group();
      cg.position.set(cx, cy, cz);
      const puffs = [
        [0, 0, 0, 13, 6.2, 8.5],
        [-10, -1.2, 1.5, 9.2, 4.8, 7.2],
        [11, -1.0, -1.2, 10.5, 5.1, 7.5],
        [2, 3.2, -0.5, 8.0, 4.6, 6.4],
      ];
      for (const [px, py, pz, sx, sy, sz] of puffs) {
        const m = new THREE.Mesh(puffGeo, this.cloudMat);
        m.position.set(px * scale, py * scale, pz * scale);
        m.scale.set(sx * scale, sy * scale, sz * scale);
        cg.add(m);
      }
      cg.userData = { speed: 1.8 + (i % 4) * 0.7, baseX: cx };
      this.cloudsRoot.add(cg);
      this.cloudGroups.push(cg);
    }
    this.scene.add(this.cloudsRoot);
  }

  /**
   * Create a shimmering animated GLSL rippling water lake plane.
   */
  createWaterSurface(width, depth, x, z, y = 0.28, shallowColor = 0x1ea3b5, deepColor = 0x0b486b, circular = false) {
    const uniforms = {
      uTime: { value: 0 },
      uSunDir: { value: this.sunDir.clone() },
      uSunColor: { value: new THREE.Color(0xfff1c4) },
      uSkyColor: { value: new THREE.Color(0x88c5f0) },
      uShallow: { value: new THREE.Color(shallowColor) },
      uDeep: { value: new THREE.Color(deepColor) },
      uNight: { value: 0.0 },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: true,
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying vec3 vWorldPos;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 p = position;
          float w1 = sin(p.x * 0.35 + uTime * 1.9) * 0.032;
          float w2 = cos(p.y * 0.42 - uTime * 1.5) * 0.024;
          p.z += w1 + w2;
          vec4 wp = modelMatrix * vec4(p, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSkyColor;
        uniform vec3 uShallow;
        uniform vec3 uDeep;
        uniform float uNight;
        varying vec3 vWorldPos;
        varying vec2 vUv;

        void main() {
          // Fine, crisp multi-frequency water ripples (realistic lake shimmer)
          vec2 p = vWorldPos.xz;
          float r1 = sin(p.x * 0.95 + uTime * 2.1) * cos(p.y * 0.85 - uTime * 1.6);
          float r2 = sin((p.x + p.y) * 1.45 - uTime * 2.6);
          float r3 = cos((p.x * 1.9 - p.y * 1.65) + uTime * 1.95);
          vec3 n = normalize(vec3((r1 + r2 * 0.45) * 0.085, 1.0, (r3 + r2 * 0.45) * 0.085));

          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - max(dot(n, viewDir), 0.0), 3.0);

          float edgeDist = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
          float depthMix = smoothstep(0.0, 0.24, edgeDist);
          vec3 waterCol = mix(uShallow, uDeep, depthMix);
          waterCol = mix(waterCol, uSkyColor, clamp(fresnel * 0.65, 0.0, 0.62));

          vec3 halfVec = normalize(normalize(uSunDir) + viewDir);
          float spec = pow(max(dot(n, halfVec), 0.0), 84.0) * 1.35;
          float softGlint = pow(max(dot(n, halfVec), 0.0), 14.0) * 0.16;
          waterCol += uSunColor * (spec + softGlint) * (1.0 - uNight * 0.72);

          // Delicate animated shoreline foam rim
          float foamBand = smoothstep(0.048, 0.0, edgeDist + sin(p.x * 0.6 + p.y * 0.5 + uTime * 2.3) * 0.008);
          vec3 foamCol = mix(vec3(0.88, 0.96, 1.0), vec3(0.28, 0.38, 0.52), uNight);
          waterCol = mix(waterCol, foamCol, foamBand * 0.55);

          waterCol *= mix(1.0, 0.45, uNight);

          gl_FragColor = vec4(waterCol, 0.94);
        }
      `,
    });

    const geo = circular
      ? new THREE.CircleGeometry(width * 0.5, 28)
      : new THREE.PlaneGeometry(width, depth, 42, 42);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.waterMaterials.push(mat);
    return mesh;
  }

  applyLighting({ topColor, midColor, horizonColor, sunColor, sunsetBelt, sunsetStrength = 0, sunOffset, visualSunDir, nightFactor, cloudColor }) {
    this.sunDir.copy(visualSunDir ?? sunOffset).normalize();
    this.skyUniforms.uTopColor.value.copy(topColor);
    this.skyUniforms.uMidColor.value.copy(midColor ?? topColor);
    this.skyUniforms.uHorizonColor.value.copy(horizonColor);
    this.skyUniforms.uSunColor.value.copy(sunColor);
    if (sunsetBelt) this.skyUniforms.uSunsetBelt.value.copy(sunsetBelt);
    this.skyUniforms.uSunsetStrength.value = sunsetStrength;
    this.skyUniforms.uSunDir.value.copy(this.sunDir);
    this.skyUniforms.uNight.value = nightFactor;

    // Position visible sun disc along true orbital trajectory; fade gracefully below horizon
    const sunVis = THREE.MathUtils.smoothstep(this.sunDir.y, -0.1, 0.12);
    this.sunAnchor.visible = sunVis > 0.01;
    this.sunSprite.material.color.copy(sunColor);
    this.sunSprite.material.opacity = THREE.MathUtils.lerp(0.1, 1.0, sunVis) * (1.0 - nightFactor * 0.45);

    // God rays peak during low morning / golden sunset sun and fade out once sun dips below horizon
    const lowSunBoost = 1.0 - THREE.MathUtils.clamp((this.sunDir.y - 0.12) * 1.15, 0.0, 0.68);
    this.godRayMat.color.copy(sunColor);
    this.godRayMat.opacity = 0.36 * lowSunBoost * sunVis * (1.0 - nightFactor * 0.8);
    this.godRaysGroup.visible = sunVis > 0.06 && nightFactor < 0.85;

    // Clouds pick up blue daylight, golden orange sunset, and purple twilight hues
    this.cloudMat.color.copy(cloudColor);
    this.cloudMat.emissive.copy(sunsetStrength > 0.15 && sunsetBelt ? sunsetBelt : sunColor);
    this.cloudMat.emissiveIntensity = THREE.MathUtils.lerp(0.16, 0.03, nightFactor) + sunsetStrength * 0.18;

    for (const wm of this.waterMaterials) {
      wm.uniforms.uSunDir.value.copy(this.sunDir);
      wm.uniforms.uSunColor.value.copy(sunColor);
      wm.uniforms.uSkyColor.value.copy(horizonColor);
      wm.uniforms.uNight.value = nightFactor;
    }
  }

  update(dt, focusX, focusZ, camera) {
    this.elapsed += dt;
    this.skyUniforms.uTime.value = this.elapsed;

    // Keep sky dome & sun centered relative to player so horizon never ends
    this.skyDome.position.set(focusX, 0, focusZ);
    this.sunAnchor.position.set(
      focusX + this.sunDir.x * 320,
      Math.max(-28, this.sunDir.y * 320),
      focusZ + this.sunDir.z * 320
    );
    if (camera) {
      this.godRaysGroup.lookAt(camera.position.x, camera.position.y * 0.5, camera.position.z);
    }

    // Gentle cloud drift
    for (const cg of this.cloudGroups) {
      cg.position.x += cg.userData.speed * dt;
      if (cg.position.x > 290) cg.position.x = -290;
    }

    // Animate rippling water
    for (const wm of this.waterMaterials) {
      wm.uniforms.uTime.value = this.elapsed;
    }
  }
}
