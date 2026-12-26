import * as THREE from 'three';
import type { SurvivalSprintThemePalette } from '../../shared/survivalSprint';

export interface SSTextureSet {
  deckMap: THREE.CanvasTexture;
  deckBump: THREE.CanvasTexture;
  deckRoughness: THREE.CanvasTexture;
  hazardMap: THREE.CanvasTexture;
  wallMap: THREE.CanvasTexture;
  wallBump: THREE.CanvasTexture;
  movingMap: THREE.CanvasTexture;
  secretMap: THREE.CanvasTexture;
  shadowDiscMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function configureTex(
  tex: THREE.CanvasTexture,
  aniso: number,
  repeatX = 1,
  repeatY = 1,
  srgb = true
): THREE.CanvasTexture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, aniso);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createSurvivalSprintTextures(
  theme: SurvivalSprintThemePalette,
  maxAniso: number
): SSTextureSet {
  // 1. 512x512 brushed steel-concrete deck plate albedo + bump + roughness
  const [deckC, dctx] = makeCanvas(512, 512);
  dctx.fillStyle = theme.floorHex;
  dctx.fillRect(0, 0, 512, 512);

  // Brushed linear micro-grain + subtle concrete aggregate
  for (let i = 0; i < 2400; i++) {
    const x = (i * 107) % 512;
    const y = (i * 193) % 512;
    const len = 4 + (i % 14);
    dctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.032)' : 'rgba(0,0,0,0.065)';
    dctx.fillRect(x, y, len, 2);
  }
  for (let i = 0; i < 1600; i++) {
    const x = (i * 71 + 13) % 512;
    const y = (i * 149 + 29) % 512;
    dctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.05)';
    dctx.fillRect(x, y, 3, 3);
  }

  // Soft vignette per tile quadrant for grounded depth
  const drawQuadBevel = (qx: number, qy: number) => {
    dctx.strokeStyle = 'rgba(0,0,0,0.48)';
    dctx.lineWidth = 6;
    dctx.strokeRect(qx + 3, qy + 3, 250, 250);
    dctx.strokeStyle = 'rgba(255,255,255,0.09)';
    dctx.lineWidth = 2;
    dctx.strokeRect(qx + 14, qy + 14, 228, 228);
    // Subtle corner rivets
    const rivets = [
      [qx + 26, qy + 26],
      [qx + 230, qy + 26],
      [qx + 26, qy + 230],
      [qx + 230, qy + 230],
    ];
    for (const [rx, ry] of rivets) {
      dctx.fillStyle = 'rgba(0,0,0,0.45)';
      dctx.beginPath();
      dctx.arc(rx + 1, ry + 1, 5, 0, Math.PI * 2);
      dctx.fill();
      dctx.fillStyle = 'rgba(255,255,255,0.16)';
      dctx.beginPath();
      dctx.arc(rx, ry, 4, 0, Math.PI * 2);
      dctx.fill();
    }
  };
  drawQuadBevel(0, 0);
  drawQuadBevel(256, 0);
  drawQuadBevel(0, 256);
  drawQuadBevel(256, 256);

  // Subtle accent trim inlay line along outer edge
  dctx.strokeStyle = theme.trimHex;
  dctx.globalAlpha = 0.22;
  dctx.lineWidth = 3;
  dctx.beginPath();
  dctx.moveTo(0, 256);
  dctx.lineTo(512, 256);
  dctx.moveTo(256, 0);
  dctx.lineTo(256, 512);
  dctx.stroke();
  dctx.globalAlpha = 1;

  // Deck bump map
  const [bumpC, bctx] = makeCanvas(512, 512);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 1800; i++) {
    const x = (i * 89) % 512;
    const y = (i * 157) % 512;
    bctx.fillStyle = i % 2 === 0 ? '#969696' : '#6c6c6c';
    bctx.fillRect(x, y, 5, 2);
  }
  bctx.strokeStyle = '#181818';
  bctx.lineWidth = 10;
  bctx.strokeRect(5, 5, 502, 502);
  bctx.beginPath();
  bctx.moveTo(256, 0);
  bctx.lineTo(256, 512);
  bctx.moveTo(0, 256);
  bctx.lineTo(512, 256);
  bctx.stroke();
  for (const [ox, oy] of [[0, 0], [256, 0], [0, 256], [256, 256]]) {
    bctx.strokeStyle = '#aaaaaa';
    bctx.lineWidth = 3;
    bctx.strokeRect(ox + 16, oy + 16, 224, 224);
    for (const [rx, ry] of [[26, 26], [230, 26], [26, 230], [230, 230]]) {
      bctx.fillStyle = '#e2e2e2';
      bctx.beginPath();
      bctx.arc(ox + rx, oy + ry, 5, 0, Math.PI * 2);
      bctx.fill();
    }
  }

  // Deck roughness map (matte interior, smoother metal seams & rivets)
  const [roughC, rctx] = makeCanvas(512, 512);
  rctx.fillStyle = '#b4b4b4';
  rctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 1400; i++) {
    const x = (i * 131) % 512;
    const y = (i * 67) % 512;
    rctx.fillStyle = i % 2 === 0 ? '#9c9c9c' : '#c8c8c8';
    rctx.fillRect(x, y, 8, 6);
  }
  rctx.strokeStyle = '#525252';
  rctx.lineWidth = 10;
  rctx.strokeRect(5, 5, 502, 502);
  rctx.beginPath();
  rctx.moveTo(256, 0);
  rctx.lineTo(256, 512);
  rctx.moveTo(0, 256);
  rctx.lineTo(512, 256);
  rctx.stroke();

  // 2. Hazard chevron stripe texture with subtle industrial grime
  const [hazC, hctx] = makeCanvas(512, 256);
  hctx.fillStyle = '#18181b';
  hctx.fillRect(0, 0, 512, 256);
  hctx.fillStyle = theme.accentHex;
  for (let x = -256; x < 768; x += 84) {
    hctx.beginPath();
    hctx.moveTo(x, 0);
    hctx.lineTo(x + 42, 0);
    hctx.lineTo(x + 150, 256);
    hctx.lineTo(x + 108, 256);
    hctx.closePath();
    hctx.fill();
  }
  for (let i = 0; i < 650; i++) {
    hctx.fillStyle = 'rgba(0,0,0,0.12)';
    hctx.fillRect((i * 73) % 512, (i * 41) % 256, 6, 3);
  }
  hctx.fillStyle = 'rgba(0,0,0,0.34)';
  hctx.fillRect(0, 0, 512, 28);
  hctx.fillRect(0, 228, 512, 28);

  // 3. Architectural ribbed wall panel + bump
  const [wallC, wctx] = makeCanvas(512, 512);
  wctx.fillStyle = theme.wallHex;
  wctx.fillRect(0, 0, 512, 512);
  const [wallBC, wbctx] = makeCanvas(512, 512);
  wbctx.fillStyle = '#787878';
  wbctx.fillRect(0, 0, 512, 512);

  for (let y = 0; y < 512; y += 64) {
    wctx.fillStyle = y % 128 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.18)';
    wctx.fillRect(0, y, 512, 28);
    wbctx.fillStyle = y % 128 === 0 ? '#a8a8a8' : '#404040';
    wbctx.fillRect(0, y, 512, 26);
  }
  for (let x = 0; x < 512; x += 128) {
    wctx.fillStyle = 'rgba(0,0,0,0.32)';
    wctx.fillRect(x, 0, 6, 512);
    wbctx.fillStyle = '#1d1d1d';
    wbctx.fillRect(x, 0, 8, 512);
  }
  wctx.strokeStyle = theme.trimHex;
  wctx.globalAlpha = 0.42;
  wctx.lineWidth = 6;
  wctx.beginPath();
  wctx.moveTo(0, 476);
  wctx.lineTo(512, 476);
  wctx.stroke();
  wctx.globalAlpha = 1;

  // 4. Moving platform directional chevron plate
  const [movC, mctx] = makeCanvas(512, 512);
  mctx.fillStyle = '#1e2430';
  mctx.fillRect(0, 0, 512, 512);
  mctx.strokeStyle = theme.trimHex;
  mctx.lineWidth = 18;
  mctx.strokeRect(14, 14, 484, 484);
  mctx.fillStyle = 'rgba(255,255,255,0.04)';
  for (let y = 40; y < 480; y += 36) {
    mctx.fillRect(36, y, 440, 10);
  }
  mctx.strokeStyle = theme.accentHex;
  mctx.lineWidth = 12;
  for (let y = 128; y <= 384; y += 128) {
    mctx.beginPath();
    mctx.moveTo(116, y + 36);
    mctx.lineTo(256, y - 36);
    mctx.lineTo(396, y + 36);
    mctx.stroke();
  }

  // 5. Secret route gilded stone inlay
  const [secC, sctx] = makeCanvas(512, 512);
  sctx.fillStyle = '#262018';
  sctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 900; i++) {
    sctx.fillStyle = i % 2 === 0 ? 'rgba(255,220,150,0.04)' : 'rgba(0,0,0,0.09)';
    sctx.fillRect((i * 97) % 512, (i * 151) % 512, 6, 4);
  }
  sctx.strokeStyle = '#d4af37';
  sctx.lineWidth = 12;
  sctx.strokeRect(20, 20, 472, 472);
  sctx.lineWidth = 6;
  sctx.strokeRect(86, 86, 340, 340);
  sctx.beginPath();
  sctx.moveTo(256, 86);
  sctx.lineTo(426, 256);
  sctx.lineTo(256, 426);
  sctx.lineTo(86, 256);
  sctx.closePath();
  sctx.stroke();

  // 6. Soft radial contact shadow texture for grounded player feel
  const [shC, shCtx] = makeCanvas(128, 128);
  const grad = shCtx.createRadialGradient(64, 64, 8, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0,0,0,0.62)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  shCtx.fillStyle = grad;
  shCtx.fillRect(0, 0, 128, 128);

  const deckMap = configureTex(new THREE.CanvasTexture(deckC), maxAniso, 1, 1, true);
  const deckBump = configureTex(new THREE.CanvasTexture(bumpC), maxAniso, 1, 1, false);
  const deckRoughness = configureTex(new THREE.CanvasTexture(roughC), maxAniso, 1, 1, false);
  const hazardMap = configureTex(new THREE.CanvasTexture(hazC), maxAniso, 2, 1, true);
  const wallMap = configureTex(new THREE.CanvasTexture(wallC), maxAniso, 1, 1, true);
  const wallBump = configureTex(new THREE.CanvasTexture(wallBC), maxAniso, 1, 1, false);
  const movingMap = configureTex(new THREE.CanvasTexture(movC), maxAniso, 1, 1, true);
  const secretMap = configureTex(new THREE.CanvasTexture(secC), maxAniso, 1, 1, true);
  const shadowDiscMap = new THREE.CanvasTexture(shC);
  shadowDiscMap.colorSpace = THREE.SRGBColorSpace;
  shadowDiscMap.needsUpdate = true;

  return {
    deckMap,
    deckBump,
    deckRoughness,
    hazardMap,
    wallMap,
    wallBump,
    movingMap,
    secretMap,
    shadowDiscMap,
    dispose() {
      deckMap.dispose();
      deckBump.dispose();
      deckRoughness.dispose();
      hazardMap.dispose();
      wallMap.dispose();
      wallBump.dispose();
      movingMap.dispose();
      secretMap.dispose();
      shadowDiscMap.dispose();
    },
  };
}

export function createCodePlaqueTexture(
  digit: string,
  label: string,
  accentHex: string
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#0c0f16';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle radial glow behind digit
  const grad = ctx.createRadialGradient(256, 280, 20, 256, 280, 220);
  grad.addColorStop(0, 'rgba(251,191,36,0.2)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 18;
  ctx.strokeRect(20, 20, 472, 472);

  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 4;
  ctx.strokeRect(42, 42, 428, 428);

  ctx.fillStyle = '#9ca3af';
  ctx.font = 'bold 46px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label.toUpperCase(), 256, 114);

  ctx.fillStyle = '#fef3c7';
  ctx.font = 'bold 256px monospace';
  ctx.textBaseline = 'middle';
  ctx.fillText(digit, 256, 304);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
