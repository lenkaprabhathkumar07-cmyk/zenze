import * as THREE from 'three';
import type { DinoTextureSet } from './dinoTextures';
import type { DinoDifficultyConfig } from '../../shared/dinoRunner';

interface ParallaxProp {
  mesh: THREE.Group;
  x: number;
  parallax: number;
  span: number;
}

export interface DinoEnvironment {
  group: THREE.Group;
  update: (dt: number, speed: number, diff: DinoDifficultyConfig, time: number) => void;
  dispose: () => void;
}

const SKY_VERT = /* glsl */ `
varying vec3 vWorldPos;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const SKY_FRAG = /* glsl */ `
uniform vec3 uTopColor;
uniform vec3 uBottomColor;
varying vec3 vWorldPos;
void main() {
  float h = normalize(vWorldPos).y;
  float t = smoothstep(-0.04, 0.56, h);
  gl_FragColor = vec4(mix(uBottomColor, uTopColor, t), 1.0);
}
`;

// Vibrant daytime -> golden sunset -> coral dusk -> twilight palettes (always colourful & clear!)
const COLOURFUL_SKY_THEMES: Record<
  DinoDifficultyConfig['key'],
  { top: number; bottom: number; fog: number; sun: number; sunIntensity: number }
> = {
  easy: { top: 0x38bdf8, bottom: 0xe0f7ff, fog: 0xcff2fc, sun: 0xfff3b0, sunIntensity: 2.35 },
  medium: { top: 0x0ea5e9, bottom: 0xfde68a, fog: 0xfae3b4, sun: 0xffe08a, sunIntensity: 2.55 },
  hard: { top: 0x6366f1, bottom: 0xfdba74, fog: 0xf8c39b, sun: 0xffb366, sunIntensity: 2.65 },
  very_hard: { top: 0x7c3aed, bottom: 0xf9a8d4, fog: 0xeab0d0, sun: 0xff9ec4, sunIntensity: 2.5 },
  very_extreme_hard: { top: 0x312e81, bottom: 0xfb7185, fog: 0xd47692, sun: 0xff758f, sunIntensity: 2.45 },
};

export function buildDinoEnvironment(
  textures: DinoTextureSet,
  fog: THREE.Fog,
  sunLight: THREE.DirectionalLight
): DinoEnvironment {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const rng = (seed: number) => {
    const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
  };

  // 1. Bright Colourful Gradient Sky Dome
  const skyUniforms = {
    uTopColor: { value: new THREE.Color(COLOURFUL_SKY_THEMES.easy.top) },
    uBottomColor: { value: new THREE.Color(COLOURFUL_SKY_THEMES.easy.bottom) },
  };
  const skyGeo = new THREE.SphereGeometry(160, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  group.add(skyDome);
  disposables.push(skyGeo, skyMat);

  // 2. Warm Glowing Sun & Halo in the background sky
  const sunGeo = new THREE.CircleGeometry(4.2, 28);
  const sunMat = new THREE.MeshBasicMaterial({ color: 0xfff5b8, fog: false });
  const sunMesh = new THREE.Mesh(sunGeo, sunMat);
  sunMesh.position.set(16, 12.5, -58);
  group.add(sunMesh);

  const haloGeo = new THREE.CircleGeometry(6.8, 28);
  const haloMat = new THREE.MeshBasicMaterial({
    color: 0xffea99,
    transparent: true,
    opacity: 0.25,
    fog: false,
    depthWrite: false,
  });
  const haloMesh = new THREE.Mesh(haloGeo, haloMat);
  haloMesh.position.set(16, 12.5, -58.5);
  group.add(haloMesh);
  disposables.push(sunGeo, sunMat, haloGeo, haloMat);

  // 3. Horizontal Runner Path (Classic Chrome Dino flat horizon line at y = 0!)
  const trackGeo = new THREE.PlaneGeometry(140, 4.4);
  const trackMat = new THREE.MeshStandardMaterial({
    map: textures.trackAlbedo,
    bumpMap: textures.trackBump,
    bumpScale: 0.04,
    roughness: 0.84,
    metalness: 0.03,
  });
  const trackMesh = new THREE.Mesh(trackGeo, trackMat);
  trackMesh.rotation.x = -Math.PI / 2;
  trackMesh.position.set(0, 0, 0);
  trackMesh.receiveShadow = true;
  group.add(trackMesh);
  disposables.push(trackGeo, trackMat);

  // 4. Expansive Lush Valley Meadow behind & in front of the track
  const groundGeo = new THREE.PlaneGeometry(180, 96);
  const groundMat = new THREE.MeshStandardMaterial({
    map: textures.groundAlbedo,
    roughness: 0.9,
    metalness: 0.01,
  });
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.rotation.x = -Math.PI / 2;
  groundMesh.position.set(0, -0.04, -50.2);
  groundMesh.receiveShadow = true;
  group.add(groundMesh);

  const fgGeo = new THREE.PlaneGeometry(180, 20);
  const fgMesh = new THREE.Mesh(fgGeo, groundMat);
  fgMesh.rotation.x = -Math.PI / 2;
  fgMesh.position.set(0, -0.05, 12.2);
  fgMesh.receiveShadow = true;
  group.add(fgMesh);
  disposables.push(groundGeo, fgGeo, groundMat);

  // Shared materials for vibrant 3D scenery
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0,
  });
  const farMtnMat = new THREE.MeshStandardMaterial({
    color: 0x60a5fa,
    roughness: 0.95,
    metalness: 0,
  });
  const midMtnMat = new THREE.MeshStandardMaterial({
    map: textures.rockAlbedo,
    color: 0xf4b998,
    roughness: 0.9,
    metalness: 0.02,
  });
  const snowCapMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.85,
    metalness: 0,
  });
  const hillMat = new THREE.MeshStandardMaterial({
    color: 0x4ade80,
    roughness: 0.9,
    metalness: 0.01,
  });
  const hillAltMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    roughness: 0.92,
    metalness: 0.01,
  });
  const barkMat = new THREE.MeshStandardMaterial({
    map: textures.barkAlbedo,
    roughness: 0.9,
    metalness: 0.01,
  });
  const pineMat = new THREE.MeshStandardMaterial({
    color: 0x15803d,
    roughness: 0.82,
    metalness: 0.01,
  });
  const leafColors = [0x22c55e, 0x16a34a, 0x84cc16, 0xf59e0b, 0xf472b6];
  const leafMats = leafColors.map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.78, metalness: 0.02 })
  );
  disposables.push(cloudMat, farMtnMat, midMtnMat, snowCapMat, hillMat, hillAltMat, barkMat, pineMat, ...leafMats);

  const props: ParallaxProp[] = [];

  // 5. Fluffy 3D Clouds drifting slowly across the sky
  const cloudCount = 12;
  const cloudSpan = 96;
  for (let i = 0; i < cloudCount; i++) {
    const g = new THREE.Group();
    const puffs = 3 + Math.floor(rng(i * 4 + 1) * 3);
    for (let p = 0; p < puffs; p++) {
      const r = 0.8 + rng(i * 11 + p) * 0.75;
      const geo = new THREE.SphereGeometry(r, 10, 8);
      const m = new THREE.Mesh(geo, cloudMat);
      m.position.set((p - (puffs - 1) / 2) * 1.15, rng(i * 13 + p) * 0.48, (rng(i * 7 + p) - 0.5) * 0.6);
      m.scale.set(1.25, 0.78, 0.9);
      g.add(m);
      disposables.push(geo);
    }
    const x = -48 + (i / cloudCount) * cloudSpan + rng(i * 3) * 4;
    const y = 7.4 + rng(i * 5 + 2) * 5.2;
    const z = -20 - rng(i * 9 + 1) * 26;
    g.position.set(x, y, z);
    group.add(g);
    props.push({ mesh: g, x, parallax: 0.08 + rng(i * 2) * 0.06, span: cloudSpan });
  }

  // 6. Far Stylized Snow-Capped 3D Mountain Range
  const farMtnCount = 11;
  const farSpan = 128;
  for (let i = 0; i < farMtnCount; i++) {
    const g = new THREE.Group();
    const h = 10.5 + rng(i * 7 + 1) * 10;
    const r = 7.5 + rng(i * 7 + 2) * 5.5;
    const coneGeo = new THREE.ConeGeometry(r, h, 6);
    const cone = new THREE.Mesh(coneGeo, i % 2 === 0 ? farMtnMat : midMtnMat);
    cone.position.y = h * 0.5 - 0.3;
    cone.rotation.y = rng(i * 7 + 3) * Math.PI;
    g.add(cone);
    disposables.push(coneGeo);

    const capH = h * 0.28;
    const capGeo = new THREE.ConeGeometry(r * 0.29, capH, 6);
    const cap = new THREE.Mesh(capGeo, snowCapMat);
    cap.position.y = h - capH * 0.5 - 0.26;
    cap.rotation.y = cone.rotation.y;
    g.add(cap);
    disposables.push(capGeo);

    const x = -64 + (i / farMtnCount) * farSpan;
    g.position.set(x, 0, -40 - rng(i * 5) * 10);
    group.add(g);
    props.push({ mesh: g, x, parallax: 0.14, span: farSpan });
  }

  // 7. Rolling Colourful Green Midground Hills
  const hillCount = 12;
  const hillSpan = 116;
  for (let i = 0; i < hillCount; i++) {
    const g = new THREE.Group();
    const r = 6.5 + rng(i * 8 + 1) * 5.5;
    const hGeo = new THREE.SphereGeometry(r, 14, 10);
    const hMesh = new THREE.Mesh(hGeo, i % 2 === 0 ? hillMat : hillAltMat);
    hMesh.scale.set(1.7, 0.52 + rng(i * 8 + 2) * 0.25, 0.9);
    hMesh.position.y = -r * 0.12;
    hMesh.receiveShadow = true;
    g.add(hMesh);
    disposables.push(hGeo);

    const x = -58 + (i / hillCount) * hillSpan;
    g.position.set(x, 0, -24 - rng(i * 4) * 6);
    group.add(g);
    props.push({ mesh: g, x, parallax: 0.28, span: hillSpan });
  }

  // 8. Beautiful Background 3D Trees (Conifer Pines & Colourful Round Canopy Trees!)
  const treeCount = 24;
  const treeSpan = 104;
  for (let i = 0; i < treeCount; i++) {
    const g = new THREE.Group();
    const scale = 0.78 + rng(i * 6 + 1) * 0.65;
    const isPine = i % 2 === 0;

    const trunkGeo = new THREE.CylinderGeometry(0.18 * scale, 0.28 * scale, 1.9 * scale, 7);
    const trunk = new THREE.Mesh(trunkGeo, barkMat);
    trunk.position.y = 0.95 * scale;
    trunk.castShadow = false;
    g.add(trunk);
    disposables.push(trunkGeo);

    if (isPine) {
      for (let tier = 0; tier < 3; tier++) {
        const tierR = (1.15 - tier * 0.26) * scale;
        const tierH = (1.6 - tier * 0.22) * scale;
        const cGeo = new THREE.ConeGeometry(tierR, tierH, 7);
        const cMesh = new THREE.Mesh(cGeo, pineMat);
        cMesh.position.y = (1.7 + tier * 0.92) * scale;
        g.add(cMesh);
        disposables.push(cGeo);
      }
    } else {
      const mat = leafMats[i % leafMats.length];
      const mainGeo = new THREE.DodecahedronGeometry(1.15 * scale, 1);
      const mainCrown = new THREE.Mesh(mainGeo, mat);
      mainCrown.position.y = 2.55 * scale;
      g.add(mainCrown);

      const sideGeo = new THREE.DodecahedronGeometry(0.75 * scale, 1);
      const sideCrown = new THREE.Mesh(sideGeo, mat);
      sideCrown.position.set(0.68 * scale, 2.25 * scale, 0.25 * scale);
      g.add(sideCrown);
      disposables.push(mainGeo, sideGeo);
    }

    const x = -52 + (i / treeCount) * treeSpan + rng(i * 9) * 1.8;
    const z = -6.2 - rng(i * 5 + 3) * 13.5;
    g.position.set(x, -0.02, z);
    group.add(g);
    props.push({ mesh: g, x, parallax: 0.45 + (1 - Math.abs(z) / 22) * 0.35, span: treeSpan });
  }

  // 9. Instanced Colourful Grass Tufts & Flowers hugging the back edge of the track
  const tuftCount = 64;
  const tuftGeo = new THREE.ConeGeometry(0.18, 0.48, 5);
  const tuftMat = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.01 });
  const tufts = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftCount);
  const tuftData: Array<{ x: number; z: number; scale: number; rot: number }> = [];
  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  for (let i = 0; i < tuftCount; i++) {
    const x = -40 + rng(i * 5 + 1) * 80;
    const z = i % 5 === 0 ? 2.5 + rng(i * 3) * 1.6 : -2.4 - rng(i * 3) * 3.8;
    const scale = 0.7 + rng(i * 7) * 0.65;
    const rot = rng(i * 9) * Math.PI * 2;
    tuftData.push({ x, z, scale, rot });
    dummy.position.set(x, scale * 0.2, z);
    dummy.scale.set(scale, scale, scale);
    dummy.rotation.set(0, rot, 0);
    dummy.updateMatrix();
    tufts.setMatrixAt(i, dummy.matrix);
    if (i % 7 === 0) cTmp.setHex(0xfde047);
    else if (i % 9 === 0) cTmp.setHex(0xf472b6);
    else cTmp.setHSL(0.3 + rng(i) * 0.08, 0.62, 0.48);
    tufts.setColorAt(i, cTmp);
  }
  tufts.instanceMatrix.needsUpdate = true;
  if (tufts.instanceColor) tufts.instanceColor.needsUpdate = true;
  tufts.frustumCulled = false;
  group.add(tufts);
  disposables.push(tuftGeo, tuftMat);

  // Target colors for smooth difficulty-driven transitions (zero per-frame alloc)
  const targetTop = new THREE.Color();
  const targetBot = new THREE.Color();
  const targetFog = new THREE.Color();
  const targetSun = new THREE.Color();

  return {
    group,
    update: (dt: number, speed: number, diff: DinoDifficultyConfig, time: number) => {
      // Scroll path & meadow horizontally right -> left (-X), wrapped to avoid float drift
      textures.trackAlbedo.offset.x = (textures.trackAlbedo.offset.x + speed * dt * 0.086) % 1;
      textures.trackBump.offset.x = textures.trackAlbedo.offset.x;
      textures.groundAlbedo.offset.x = (textures.groundAlbedo.offset.x + speed * dt * 0.056) % 1;

      // Parallax scroll clouds, mountains, hills & 3D trees leftward
      if (speed > 0) {
        for (let i = 0; i < props.length; i++) {
          const p = props[i];
          p.x -= speed * p.parallax * dt;
          const minX = -p.span * 0.5;
          if (p.x < minX) {
            p.x += p.span;
          }
          p.mesh.position.x = p.x;
        }
      }

      // Scroll grass tufts & flowers cleanly with track
      for (let i = 0; i < tuftCount; i++) {
        const t = tuftData[i];
        t.x -= speed * dt;
        if (t.x < -40) t.x += 80;
        dummy.position.set(t.x, t.scale * 0.2, t.z);
        dummy.scale.set(t.scale, t.scale, t.scale);
        dummy.rotation.set(0, t.rot + Math.sin(time * 3 + i) * 0.06, 0);
        dummy.updateMatrix();
        tufts.setMatrixAt(i, dummy.matrix);
      }
      tufts.instanceMatrix.needsUpdate = true;

      // Smooth, refresh-rate-independent sky transitions across difficulty bands
      const theme = COLOURFUL_SKY_THEMES[diff.key] || COLOURFUL_SKY_THEMES.easy;
      const lerpAmt = 1 - Math.exp(-1.4 * dt);
      targetTop.setHex(theme.top);
      targetBot.setHex(theme.bottom);
      targetFog.setHex(theme.fog);
      targetSun.setHex(theme.sun);

      skyUniforms.uTopColor.value.lerp(targetTop, lerpAmt);
      skyUniforms.uBottomColor.value.lerp(targetBot, lerpAmt);
      fog.color.lerp(targetFog, lerpAmt);
      sunMat.color.lerp(targetSun, lerpAmt);
      haloMat.color.lerp(targetSun, lerpAmt);
      sunLight.color.lerp(targetSun, lerpAmt);
      sunLight.intensity = THREE.MathUtils.damp(sunLight.intensity, theme.sunIntensity, 1.5, dt);
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
