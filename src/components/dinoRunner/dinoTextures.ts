import * as THREE from 'three';

export interface DinoTextureSet {
  trackAlbedo: THREE.CanvasTexture;
  trackBump: THREE.CanvasTexture;
  groundAlbedo: THREE.CanvasTexture;
  rockAlbedo: THREE.CanvasTexture;
  rockBump: THREE.CanvasTexture;
  barkAlbedo: THREE.CanvasTexture;
  dinoSkinAlbedo: THREE.CanvasTexture;
  dinoSkinBump: THREE.CanvasTexture;
  cactusAlbedo: THREE.CanvasTexture;
  shadowBlob: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function pseudoNoise(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function createDinoTextures(maxAnisotropy: number): DinoTextureSet {
  const textures: THREE.CanvasTexture[] = [];
  const register = (tex: THREE.CanvasTexture, srgb = true, repeatX = 1, repeatY = 1): THREE.CanvasTexture => {
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
    tex.needsUpdate = true;
    textures.push(tex);
    return tex;
  };

  // 1. Horizontal Side-Scrolling Sandy Trail (warm sunlit terracotta/ochre with crisp curb edges)
  const [trC, trCtx] = makeCanvas(512, 256);
  const [trBC, trBCtx] = makeCanvas(512, 256);
  const rngTrack = pseudoNoise(101);
  trCtx.fillStyle = '#e5b97d';
  trCtx.fillRect(0, 0, 512, 256);
  trBCtx.fillStyle = '#808080';
  trBCtx.fillRect(0, 0, 512, 256);

  // Subtle horizontal track shading
  const topEdge = trCtx.createLinearGradient(0, 0, 0, 48);
  topEdge.addColorStop(0, '#c28b52');
  topEdge.addColorStop(1, 'rgba(229,185,125,0)');
  trCtx.fillStyle = topEdge;
  trCtx.fillRect(0, 0, 512, 48);

  const botEdge = trCtx.createLinearGradient(0, 208, 0, 256);
  botEdge.addColorStop(0, 'rgba(229,185,125,0)');
  botEdge.addColorStop(1, '#ba824a');
  trCtx.fillStyle = botEdge;
  trCtx.fillRect(0, 208, 512, 48);

  // Pebbles & textured grit for crisp horizontal motion read
  for (let i = 0; i < 3200; i++) {
    const x = rngTrack() * 512;
    const y = rngTrack() * 256;
    const r = 1.0 + rngTrack() * 2.8;
    trCtx.fillStyle = rngTrack() > 0.45 ? 'rgba(255,241,210,0.34)' : 'rgba(138,88,44,0.28)';
    trCtx.beginPath();
    trCtx.arc(x, y, r, 0, Math.PI * 2);
    trCtx.fill();

    trBCtx.fillStyle = rngTrack() > 0.5 ? 'rgba(210,210,210,0.35)' : 'rgba(55,55,55,0.35)';
    trBCtx.beginPath();
    trBCtx.arc(x, y, r, 0, Math.PI * 2);
    trBCtx.fill();
  }

  // Crisp light stone dashes along middle of running path for classic speed feel
  trCtx.fillStyle = 'rgba(255,248,228,0.62)';
  for (let x = 0; x < 512; x += 128) {
    trCtx.fillRect(x + 22, 122, 54, 12);
    trCtx.fillStyle = 'rgba(128,84,42,0.24)';
    trCtx.fillRect(x + 22, 134, 54, 4);
    trCtx.fillStyle = 'rgba(255,248,228,0.62)';
  }

  // Lush green border curbing along back/front seam of runner strip
  trCtx.fillStyle = '#5ab04a';
  trCtx.fillRect(0, 0, 512, 14);
  trCtx.fillRect(0, 242, 512, 14);
  trCtx.fillStyle = '#3f8f37';
  for (let x = 0; x < 512; x += 32) {
    trCtx.fillRect(x, 12, 18, 5);
    trCtx.fillRect(x + 12, 239, 18, 5);
  }
  const trackAlbedo = register(new THREE.CanvasTexture(trC), true, 12, 1);
  const trackBump = register(new THREE.CanvasTexture(trBC), false, 12, 1);

  // 2. Colourful Sunlit Meadow Ground behind the path
  const [gdC, gdCtx] = makeCanvas(512, 512);
  const rngGround = pseudoNoise(202);
  gdCtx.fillStyle = '#79c25b';
  gdCtx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 22) {
    gdCtx.fillStyle = y % 44 === 0 ? 'rgba(155,224,106,0.34)' : 'rgba(84,158,64,0.28)';
    gdCtx.fillRect(0, y, 512, 11);
  }
  for (let i = 0; i < 2400; i++) {
    const x = rngGround() * 512;
    const y = rngGround() * 512;
    const r = 1.5 + rngGround() * 3.5;
    gdCtx.fillStyle = rngGround() > 0.5 ? 'rgba(182,235,126,0.25)' : 'rgba(56,122,46,0.22)';
    gdCtx.fillRect(x, y, r, r * 0.6);
  }
  // Tiny scattered pastel wildflowers
  const flowerColors = ['#ffe066', '#ff85a2', '#ffffff', '#ffb703'];
  for (let i = 0; i < 95; i++) {
    gdCtx.fillStyle = flowerColors[Math.floor(rngGround() * flowerColors.length)];
    gdCtx.beginPath();
    gdCtx.arc(rngGround() * 512, rngGround() * 512, 1.8 + rngGround() * 1.4, 0, Math.PI * 2);
    gdCtx.fill();
  }
  const groundAlbedo = register(new THREE.CanvasTexture(gdC), true, 16, 6);

  // 3. Vibrant Stratified Rock Texture
  const [rkC, rkCtx] = makeCanvas(256, 256);
  const [rkBC, rkBCtx] = makeCanvas(256, 256);
  const rngRock = pseudoNoise(303);
  const strataColors = ['#c97a4f', '#ad5e3b', '#de9464', '#8e4931', '#e4a77a', '#b86b45'];
  rkBCtx.fillStyle = '#808080';
  rkBCtx.fillRect(0, 0, 256, 256);
  let ry = 0;
  while (ry < 256) {
    const h = 10 + Math.floor(rngRock() * 22);
    rkCtx.fillStyle = strataColors[Math.floor(rngRock() * strataColors.length)];
    rkCtx.fillRect(0, ry, 256, h);
    const bv = 95 + Math.floor(rngRock() * 80);
    rkBCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    rkBCtx.fillRect(0, ry, 256, h);
    ry += h;
  }
  for (let i = 0; i < 900; i++) {
    rkCtx.fillStyle = rngRock() > 0.5 ? 'rgba(255,234,205,0.16)' : 'rgba(65,30,18,0.18)';
    rkCtx.fillRect(rngRock() * 256, rngRock() * 256, 3 + rngRock() * 4, 2);
  }
  const rockAlbedo = register(new THREE.CanvasTexture(rkC), true, 2, 1);
  const rockBump = register(new THREE.CanvasTexture(rkBC), false, 2, 1);

  // 4. Warm Tree Bark Texture
  const [bkC, bkCtx] = makeCanvas(128, 128);
  const rngBark = pseudoNoise(355);
  bkCtx.fillStyle = '#7c4e2d';
  bkCtx.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 10) {
    bkCtx.fillStyle = rngBark() > 0.5 ? '#663d20' : '#936039';
    bkCtx.fillRect(x, 0, 5 + rngBark() * 3, 128);
  }
  const barkAlbedo = register(new THREE.CanvasTexture(bkC), true, 1, 2);

  // 5. Colourful Premium Dinosaur Hide (vivid emerald-teal with bright lime flecks & warm stripes)
  const [skC, skCtx] = makeCanvas(256, 256);
  const [skBC, skBCtx] = makeCanvas(256, 256);
  const rngSkin = pseudoNoise(404);
  const skinGrad = skCtx.createLinearGradient(0, 0, 0, 256);
  skinGrad.addColorStop(0, '#0f766e');
  skinGrad.addColorStop(0.45, '#10b981');
  skinGrad.addColorStop(1, '#0d9488');
  skCtx.fillStyle = skinGrad;
  skCtx.fillRect(0, 0, 256, 256);
  skBCtx.fillStyle = '#606060';
  skBCtx.fillRect(0, 0, 256, 256);

  // Vibrant dorsal bands
  for (let x = 0; x < 256; x += 42) {
    skCtx.fillStyle = 'rgba(6, 78, 59, 0.36)';
    skCtx.beginPath();
    skCtx.ellipse(x + 14, 128, 11, 128, 0.14, 0, Math.PI * 2);
    skCtx.fill();
  }

  for (let y = 0; y < 256; y += 8) {
    for (let x = 0; x < 256; x += 8) {
      const ox = (y / 8) % 2 === 0 ? 0 : 4;
      const r = 2.6 + rngSkin() * 1.1;
      const shade = 0.14 + rngSkin() * 0.22;
      skCtx.fillStyle = rngSkin() > 0.3 ? `rgba(167,243,208,${shade})` : `rgba(6,78,59,${shade * 1.1})`;
      skCtx.beginPath();
      skCtx.arc((x + ox) % 256, y, r, 0, Math.PI * 2);
      skCtx.fill();

      skBCtx.fillStyle = `rgba(220,220,220,${0.35 + rngSkin() * 0.45})`;
      skBCtx.beginPath();
      skBCtx.arc((x + ox) % 256, y, r * 0.9, 0, Math.PI * 2);
      skBCtx.fill();
    }
  }
  const dinoSkinAlbedo = register(new THREE.CanvasTexture(skC), true, 2, 2);
  const dinoSkinBump = register(new THREE.CanvasTexture(skBC), false, 2, 2);

  // 6. Colourful Ribbed Cactus Skin (bright sunlit jade with cream spine dots)
  const [ccC, ccCtx] = makeCanvas(128, 128);
  ccCtx.fillStyle = '#2ea043';
  ccCtx.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 16) {
    ccCtx.fillStyle = '#1f7a34';
    ccCtx.fillRect(x, 0, 5, 128);
    ccCtx.fillStyle = '#56d364';
    ccCtx.fillRect(x + 7, 0, 4, 128);
    for (let y = 8; y < 128; y += 22) {
      ccCtx.fillStyle = '#fff5c2';
      ccCtx.fillRect(x + 8, y, 2, 3);
    }
  }
  const cactusAlbedo = register(new THREE.CanvasTexture(ccC), true, 1, 2);

  // 7. Soft Contact Shadow Blob
  const [shC, shCtx] = makeCanvas(128, 128);
  const shGrad = shCtx.createRadialGradient(64, 64, 6, 64, 64, 60);
  shGrad.addColorStop(0, 'rgba(20,30,15,0.58)');
  shGrad.addColorStop(0.55, 'rgba(20,30,15,0.24)');
  shGrad.addColorStop(1, 'rgba(20,30,15,0)');
  shCtx.fillStyle = shGrad;
  shCtx.fillRect(0, 0, 128, 128);
  const shadowBlob = new THREE.CanvasTexture(shC);
  shadowBlob.colorSpace = THREE.SRGBColorSpace;
  shadowBlob.needsUpdate = true;
  textures.push(shadowBlob);

  return {
    trackAlbedo,
    trackBump,
    groundAlbedo,
    rockAlbedo,
    rockBump,
    barkAlbedo,
    dinoSkinAlbedo,
    dinoSkinBump,
    cactusAlbedo,
    shadowBlob,
    dispose: () => {
      textures.forEach((t) => t.dispose());
    },
  };
}
