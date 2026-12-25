import * as THREE from 'three';

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  maxAniso: number,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAniso));
  tex.needsUpdate = true;
  return tex;
}

// Deterministic pseudo-random helper so textures look crisp & repeatable without Math.random flicker
function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface GMTextureSet {
  marbleMap: THREE.CanvasTexture;
  marbleRoughness: THREE.CanvasTexture;
  marbleBump: THREE.CanvasTexture;
  rugMap: THREE.CanvasTexture;
  rugBump: THREE.CanvasTexture;
  wallPanelMap: THREE.CanvasTexture;
  wallPanelBump: THREE.CanvasTexture;
  velvetMap: THREE.CanvasTexture;
  velvetBump: THREE.CanvasTexture;
  woodMap: THREE.CanvasTexture;
  woodRoughness: THREE.CanvasTexture;
  columnFluteBump: THREE.CanvasTexture;
  brushedBrassMap: THREE.CanvasTexture;
  asphaltMap: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  hotelFacadeMap: THREE.CanvasTexture;
  hotelSignMap: THREE.CanvasTexture;
  paintingMap: THREE.CanvasTexture;
  ammoCrateMap: THREE.CanvasTexture;
  smokeSprite: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  muzzleSprite: THREE.CanvasTexture;
  dispose: () => void;
}

export function createGrandMeridianTextures(maxAniso: number): GMTextureSet {
  const rand = seededRandom(202607);

  // 1. High-contrast Nero Marquina + warm Calacatta hotel marble floor (albedo + roughness + bump)
  const [mCanvas, mCtx] = makeCanvas(512, 512);
  const [mrCanvas, mrCtx] = makeCanvas(512, 512);
  const [mbCanvas, mbCtx] = makeCanvas(512, 512);

  mCtx.fillStyle = '#181513';
  mCtx.fillRect(0, 0, 512, 512);
  mrCtx.fillStyle = '#2d2d2d';
  mrCtx.fillRect(0, 0, 512, 512);
  mbCtx.fillStyle = '#c8c8c8';
  mbCtx.fillRect(0, 0, 512, 512);

  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const x = col * 128;
      const y = row * 128;
      const checker = (row + col) % 2 === 0;

      // Subtle gradient inside each stone slab for realistic depth
      const grad = mCtx.createLinearGradient(x, y, x + 128, y + 128);
      if (checker) {
        grad.addColorStop(0, '#221f1c');
        grad.addColorStop(0.5, '#191614');
        grad.addColorStop(1, '#27231e');
      } else {
        grad.addColorStop(0, '#38322b');
        grad.addColorStop(0.5, '#2d2822');
        grad.addColorStop(1, '#403830');
      }
      mCtx.fillStyle = grad;
      mCtx.fillRect(x + 2, y + 2, 124, 124);

      // Alternating polished vs honed sheen
      mrCtx.fillStyle = checker ? '#222222' : '#3a3a3a';
      mrCtx.fillRect(x + 2, y + 2, 124, 124);
      mbCtx.fillStyle = '#dadada';
      mbCtx.fillRect(x + 3, y + 3, 122, 122);

      // Thin inlaid brass/gold tile border
      mCtx.strokeStyle = '#8b6f3d';
      mCtx.lineWidth = 2;
      mCtx.strokeRect(x + 1, y + 1, 126, 126);

      // Recessed grout line in roughness & bump maps
      mrCtx.strokeStyle = '#c4c4c4';
      mrCtx.lineWidth = 3;
      mrCtx.strokeRect(x + 1, y + 1, 126, 126);
      mbCtx.strokeStyle = '#242424';
      mbCtx.lineWidth = 3;
      mbCtx.strokeRect(x + 1, y + 1, 126, 126);

      // Small corner brass diamond inlay
      mCtx.fillStyle = '#b9934c';
      mCtx.beginPath();
      mCtx.moveTo(x, y - 4);
      mCtx.lineTo(x + 4, y);
      mCtx.lineTo(x, y + 4);
      mCtx.lineTo(x - 4, y);
      mCtx.closePath();
      mCtx.fill();
    }
  }

  // Organic multi-branching mineral veins
  for (let i = 0; i < 64; i++) {
    const isGold = i % 3 === 0;
    const isFine = i % 2 === 0;
    mCtx.strokeStyle = isGold
      ? `rgba(218,184,120,${isFine ? 0.14 : 0.24})`
      : `rgba(240,234,222,${isFine ? 0.1 : 0.18})`;
    mCtx.lineWidth = isFine ? 0.7 : 1.8;
    mbCtx.strokeStyle = 'rgba(95,95,95,0.22)';
    mbCtx.lineWidth = isFine ? 0.8 : 1.4;
    mrCtx.strokeStyle = 'rgba(130,130,130,0.18)';
    mrCtx.lineWidth = isFine ? 1.0 : 2.0;

    let vx = rand() * 512;
    let vy = rand() * 512;
    mCtx.beginPath();
    mbCtx.beginPath();
    mrCtx.beginPath();
    mCtx.moveTo(vx, vy);
    mbCtx.moveTo(vx, vy);
    mrCtx.moveTo(vx, vy);
    for (let s = 0; s < 7; s++) {
      vx += Math.sin(i * 1.6 + s * 1.15) * 34 + (rand() - 0.35) * 28;
      vy += Math.cos(i * 1.9 + s * 1.25) * 26 + (rand() - 0.3) * 24;
      mCtx.lineTo(vx, vy);
      mbCtx.lineTo(vx, vy);
      mrCtx.lineTo(vx, vy);
    }
    mCtx.stroke();
    mbCtx.stroke();
    mrCtx.stroke();
  }
  const marbleMap = finalizeTexture(mCanvas, maxAniso, true, 7, 5);
  const marbleRoughness = finalizeTexture(mrCanvas, maxAniso, false, 7, 5);
  const marbleBump = finalizeTexture(mbCanvas, maxAniso, false, 7, 5);

  // 2. Luxury crimson & antique gold woven Persian lobby runner rug (+ weave bump)
  const [rCanvas, rCtx] = makeCanvas(512, 512);
  const [rbCanvas, rbCtx] = makeCanvas(512, 512);
  rCtx.fillStyle = '#53121e';
  rCtx.fillRect(0, 0, 512, 512);
  rbCtx.fillStyle = '#808080';
  rbCtx.fillRect(0, 0, 512, 512);

  // Fine woven weft/warp micro-texture
  for (let y = 0; y < 512; y += 4) {
    rCtx.fillStyle = y % 8 === 0 ? 'rgba(255,220,180,0.03)' : 'rgba(15,0,4,0.08)';
    rCtx.fillRect(0, y, 512, 2);
    rbCtx.fillStyle = y % 8 === 0 ? '#a8a8a8' : '#5c5c5c';
    rbCtx.fillRect(0, y, 512, 2);
  }
  for (let x = 0; x < 512; x += 6) {
    rCtx.fillStyle = 'rgba(0,0,0,0.05)';
    rCtx.fillRect(x, 0, 2, 512);
  }

  rCtx.strokeStyle = '#c8a156';
  rCtx.lineWidth = 18;
  rCtx.strokeRect(18, 18, 476, 476);
  rCtx.strokeStyle = '#181111';
  rCtx.lineWidth = 8;
  rCtx.strokeRect(42, 42, 428, 428);
  rCtx.strokeStyle = '#e0bf77';
  rCtx.lineWidth = 4;
  rCtx.strokeRect(64, 64, 384, 384);
  rCtx.strokeStyle = '#8e2432';
  rCtx.lineWidth = 2;
  rCtx.strokeRect(82, 82, 348, 348);

  // Corner filigree accents
  const cornerCoords: Array<[number, number]> = [
    [92, 92],
    [420, 92],
    [92, 420],
    [420, 420],
  ];
  for (const [cx, cy] of cornerCoords) {
    rCtx.fillStyle = '#d4af64';
    rCtx.beginPath();
    rCtx.arc(cx, cy, 12, 0, Math.PI * 2);
    rCtx.fill();
    rCtx.fillStyle = '#3c0e17';
    rCtx.beginPath();
    rCtx.arc(cx, cy, 6, 0, Math.PI * 2);
    rCtx.fill();
  }

  // Central ornamental medallion
  rCtx.save();
  rCtx.translate(256, 256);
  rCtx.fillStyle = '#360b14';
  rCtx.beginPath();
  rCtx.moveTo(0, -138);
  rCtx.lineTo(104, 0);
  rCtx.lineTo(0, 138);
  rCtx.lineTo(-104, 0);
  rCtx.closePath();
  rCtx.fill();
  rCtx.strokeStyle = '#d8b466';
  rCtx.lineWidth = 6;
  rCtx.stroke();
  rCtx.beginPath();
  rCtx.moveTo(0, -96);
  rCtx.lineTo(72, 0);
  rCtx.lineTo(0, 96);
  rCtx.lineTo(-72, 0);
  rCtx.closePath();
  rCtx.fillStyle = '#731b29';
  rCtx.fill();
  rCtx.strokeStyle = '#f0d48e';
  rCtx.lineWidth = 2.5;
  rCtx.stroke();
  rCtx.beginPath();
  rCtx.arc(0, 0, 34, 0, Math.PI * 2);
  rCtx.fillStyle = '#c8a156';
  rCtx.fill();
  rCtx.beginPath();
  rCtx.arc(0, 0, 20, 0, Math.PI * 2);
  rCtx.fillStyle = '#47111c';
  rCtx.fill();
  rCtx.restore();

  for (let i = 0; i < 16; i++) {
    const pos = 66 + i * 24;
    rCtx.fillStyle = 'rgba(222,188,116,0.45)';
    rCtx.fillRect(pos, 26, 8, 12);
    rCtx.fillRect(pos, 474, 8, 12);
    rCtx.fillRect(26, pos, 12, 8);
    rCtx.fillRect(474, pos, 12, 8);
  }
  const rugMap = finalizeTexture(rCanvas, maxAniso, true, 1, 1);
  const rugBump = finalizeTexture(rbCanvas, maxAniso, false, 1, 1);

  // 3. Ornate lobby wall paneling (damask plaster + raised mahogany wainscot + bump)
  const [wCanvas, wCtx] = makeCanvas(512, 512);
  const [wbCanvas, wbCtx] = makeCanvas(512, 512);
  const wGrad = wCtx.createLinearGradient(0, 0, 0, 512);
  wGrad.addColorStop(0, '#302924');
  wGrad.addColorStop(0.58, '#4a3f37');
  wGrad.addColorStop(1, '#261812');
  wCtx.fillStyle = wGrad;
  wCtx.fillRect(0, 0, 512, 512);
  wbCtx.fillStyle = '#707070';
  wbCtx.fillRect(0, 0, 512, 512);

  // Subtle champagne damask vertical weave
  for (let x = 0; x < 512; x += 32) {
    wCtx.fillStyle = 'rgba(225,198,142,0.06)';
    wCtx.fillRect(x, 0, 12, 316);
    wbCtx.fillStyle = '#828282';
    wbCtx.fillRect(x, 0, 12, 316);
  }
  // Upper crown plaster panel molding
  for (let i = 0; i < 4; i++) {
    const px = i * 128 + 18;
    wCtx.strokeStyle = 'rgba(218,186,120,0.22)';
    wCtx.lineWidth = 3;
    wCtx.strokeRect(px, 34, 92, 248);
    wbCtx.strokeStyle = '#cfcfcf';
    wbCtx.lineWidth = 5;
    wbCtx.strokeRect(px, 34, 92, 248);
  }

  // Brass chair rail molding
  wCtx.fillStyle = '#9c7b42';
  wCtx.fillRect(0, 310, 512, 16);
  wCtx.fillStyle = '#e0bf78';
  wCtx.fillRect(0, 313, 512, 5);
  wbCtx.fillStyle = '#ffffff';
  wbCtx.fillRect(0, 310, 512, 16);

  // Lower walnut wainscot panels
  wCtx.fillStyle = '#2b1911';
  wCtx.fillRect(0, 326, 512, 186);
  wbCtx.fillStyle = '#5a5a5a';
  wbCtx.fillRect(0, 326, 512, 186);
  for (let i = 0; i < 4; i++) {
    const px = i * 128 + 14;
    wCtx.fillStyle = '#382217';
    wCtx.fillRect(px + 6, 350, 88, 130);
    wCtx.strokeStyle = '#735032';
    wCtx.lineWidth = 5;
    wCtx.strokeRect(px, 344, 100, 142);
    wCtx.strokeStyle = 'rgba(220,185,118,0.42)';
    wCtx.lineWidth = 1.5;
    wCtx.strokeRect(px + 8, 352, 84, 126);

    wbCtx.fillStyle = '#a0a0a0';
    wbCtx.fillRect(px + 10, 354, 80, 122);
    wbCtx.strokeStyle = '#e8e8e8';
    wbCtx.lineWidth = 6;
    wbCtx.strokeRect(px, 344, 100, 142);
  }
  const wallPanelMap = finalizeTexture(wCanvas, maxAniso, true, 4, 1);
  const wallPanelBump = finalizeTexture(wbCanvas, maxAniso, false, 4, 1);

  // 4. Plush diamond-tufted velvet (+ bump)
  const [vCanvas, vCtx] = makeCanvas(256, 256);
  const [vbCanvas, vbCtx] = makeCanvas(256, 256);
  vCtx.fillStyle = '#681c28';
  vCtx.fillRect(0, 0, 256, 256);
  vbCtx.fillStyle = '#999999';
  vbCtx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 32) {
    for (let x = 0; x < 256; x += 32) {
      const puff = vCtx.createRadialGradient(x + 16, y + 16, 2, x + 16, y + 16, 20);
      puff.addColorStop(0, 'rgba(255,190,195,0.14)');
      puff.addColorStop(1, 'rgba(22,4,8,0.28)');
      vCtx.fillStyle = puff;
      vCtx.fillRect(x, y, 32, 32);

      const bp = vbCtx.createRadialGradient(x + 16, y + 16, 2, x + 16, y + 16, 18);
      bp.addColorStop(0, '#ffffff');
      bp.addColorStop(1, '#303030');
      vbCtx.fillStyle = bp;
      vbCtx.fillRect(x, y, 32, 32);

      vCtx.fillStyle = 'rgba(18,3,6,0.58)';
      vCtx.beginPath();
      vCtx.arc(x, y, 2.8, 0, Math.PI * 2);
      vCtx.fill();
      vbCtx.fillStyle = '#0c0c0c';
      vbCtx.beginPath();
      vbCtx.arc(x, y, 3.2, 0, Math.PI * 2);
      vbCtx.fill();
    }
  }
  const velvetMap = finalizeTexture(vCanvas, maxAniso, true, 2, 1);
  const velvetBump = finalizeTexture(vbCanvas, maxAniso, false, 2, 1);

  // 5. Fine-grained dark mahogany/walnut wood (+ roughness)
  const [wdCanvas, wdCtx] = makeCanvas(256, 256);
  const [wdrCanvas, wdrCtx] = makeCanvas(256, 256);
  wdCtx.fillStyle = '#382015';
  wdCtx.fillRect(0, 0, 256, 256);
  wdrCtx.fillStyle = '#5e5e5e';
  wdrCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    const wave = Math.sin(y * 0.14) * 8 + (rand() - 0.5) * 6;
    const tone = Math.max(20, Math.min(90, Math.round(52 + wave)));
    wdCtx.fillStyle = `rgb(${tone + 18}, ${Math.round(tone * 0.62)}, ${Math.round(tone * 0.42)})`;
    wdCtx.fillRect(0, y, 256, 2);
    const rv = Math.max(60, Math.min(130, Math.round(92 + wave * 1.4)));
    wdrCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    wdrCtx.fillRect(0, y, 256, 2);
  }
  const woodMap = finalizeTexture(wdCanvas, maxAniso, true, 2, 1);
  const woodRoughness = finalizeTexture(wdrCanvas, maxAniso, false, 2, 1);

  // 6. Fluted marble column bump map
  const [cfCanvas, cfCtx] = makeCanvas(256, 64);
  for (let x = 0; x < 256; x++) {
    const v = Math.round(128 + Math.sin((x / 256) * Math.PI * 32) * 110);
    cfCtx.fillStyle = `rgb(${v},${v},${v})`;
    cfCtx.fillRect(x, 0, 1, 64);
  }
  const columnFluteBump = finalizeTexture(cfCanvas, maxAniso, false, 1, 1);

  // 7. Brushed antique brass map
  const [bbCanvas, bbCtx] = makeCanvas(256, 256);
  bbCtx.fillStyle = '#cfa95a';
  bbCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    const alpha = 0.04 + rand() * 0.08;
    bbCtx.fillStyle = rand() > 0.5 ? `rgba(255,244,200,${alpha})` : `rgba(80,58,20,${alpha})`;
    bbCtx.fillRect(0, y, 256, 1);
  }
  const brushedBrassMap = finalizeTexture(bbCanvas, maxAniso, true, 1, 1);

  // 8. Wet night plaza asphalt (albedo + glossy puddle roughness + aggregate bump)
  const [aCanvas, aCtx] = makeCanvas(512, 512);
  const [arCanvas, arCtx] = makeCanvas(512, 512);
  const [abCanvas, abCtx] = makeCanvas(512, 512);
  aCtx.fillStyle = '#17191e';
  aCtx.fillRect(0, 0, 512, 512);
  arCtx.fillStyle = '#a8a8a8';
  arCtx.fillRect(0, 0, 512, 512);
  abCtx.fillStyle = '#808080';
  abCtx.fillRect(0, 0, 512, 512);

  // Rain puddle gloss patches for crisp night reflections
  for (let i = 0; i < 9; i++) {
    const px = rand() * 512;
    const py = rand() * 512;
    const pr = 40 + rand() * 68;
    const pg = arCtx.createRadialGradient(px, py, 8, px, py, pr);
    pg.addColorStop(0, '#1e1e1e');
    pg.addColorStop(0.65, '#3a3a3a');
    pg.addColorStop(1, 'rgba(168,168,168,0)');
    arCtx.fillStyle = pg;
    arCtx.beginPath();
    arCtx.arc(px, py, pr, 0, Math.PI * 2);
    arCtx.fill();

    const ag = aCtx.createRadialGradient(px, py, 8, px, py, pr);
    ag.addColorStop(0, 'rgba(10,13,20,0.45)');
    ag.addColorStop(1, 'rgba(10,13,20,0)');
    aCtx.fillStyle = ag;
    aCtx.beginPath();
    aCtx.arc(px, py, pr, 0, Math.PI * 2);
    aCtx.fill();
  }

  for (let i = 0; i < 5200; i++) {
    const sx = rand() * 512;
    const sy = rand() * 512;
    const shade = 18 + Math.floor(rand() * 24);
    aCtx.fillStyle = `rgb(${shade},${shade + 2},${shade + 6})`;
    aCtx.fillRect(sx, sy, 2, 2);
    const bs = 90 + Math.floor(rand() * 80);
    abCtx.fillStyle = `rgb(${bs},${bs},${bs})`;
    abCtx.fillRect(sx, sy, 2, 2);
  }
  aCtx.fillStyle = 'rgba(235,205,115,0.48)';
  aCtx.fillRect(248, 0, 14, 180);
  aCtx.fillRect(248, 256, 14, 180);
  const asphaltMap = finalizeTexture(aCanvas, maxAniso, true, 8, 8);
  const asphaltRoughness = finalizeTexture(arCanvas, maxAniso, false, 8, 8);
  const asphaltBump = finalizeTexture(abCanvas, maxAniso, false, 8, 8);

  // 9. Exterior Grand Meridian Hotel window grid with warm/cool suite depth
  const [hCanvas, hCtx] = makeCanvas(512, 512);
  hCtx.fillStyle = '#181a21';
  hCtx.fillRect(0, 0, 512, 512);
  for (let row = 0; row < 12; row++) {
    const y = row * 42;
    hCtx.fillStyle = '#2c2927';
    hCtx.fillRect(0, y, 512, 8);
    hCtx.fillStyle = '#967b4b';
    hCtx.fillRect(0, y + 7, 512, 2);
    for (let col = 0; col < 10; col++) {
      const x = col * 50 + 8;
      const litSeed = (row * 31 + col * 17) % 100;
      if (litSeed > 50) {
        const wg = hCtx.createLinearGradient(x, y + 12, x, y + 36);
        if (litSeed > 76) {
          wg.addColorStop(0, '#ffe2a6');
          wg.addColorStop(1, '#c88c48');
        } else {
          wg.addColorStop(0, '#a8cee9');
          wg.addColorStop(1, '#4c7399');
        }
        hCtx.fillStyle = wg;
      } else if (litSeed > 34) {
        hCtx.fillStyle = '#473828';
      } else {
        hCtx.fillStyle = '#10151e';
      }
      hCtx.fillRect(x, y + 12, 34, 24);
      // Curtain / interior mullion line
      hCtx.fillStyle = 'rgba(18,18,22,0.45)';
      hCtx.fillRect(x + 16, y + 12, 2, 24);
      hCtx.strokeStyle = '#3c352d';
      hCtx.lineWidth = 2;
      hCtx.strokeRect(x, y + 12, 34, 24);
    }
  }
  const hotelFacadeMap = finalizeTexture(hCanvas, maxAniso, true, 2, 3);

  // 10. Illuminated "GRAND MERIDIAN" exterior sign
  const [sCanvas, sCtx] = makeCanvas(1024, 192);
  sCtx.fillStyle = '#121010';
  sCtx.fillRect(0, 0, 1024, 192);
  sCtx.strokeStyle = '#d4af64';
  sCtx.lineWidth = 8;
  sCtx.strokeRect(10, 10, 1004, 172);
  sCtx.strokeStyle = '#8d6c32';
  sCtx.lineWidth = 2;
  sCtx.strokeRect(22, 22, 980, 148);
  sCtx.fillStyle = '#ffe5aa';
  sCtx.font = '700 84px Georgia, serif';
  sCtx.textAlign = 'center';
  sCtx.textBaseline = 'middle';
  sCtx.fillText('GRAND MERIDIAN', 512, 84);
  sCtx.fillStyle = '#d4af64';
  sCtx.font = '600 28px system-ui, sans-serif';
  sCtx.fillText('LUXURY HOTEL & RESIDENCES', 512, 144);
  const hotelSignMap = finalizeTexture(sCanvas, maxAniso, true, 1, 1);
  hotelSignMap.wrapS = THREE.ClampToEdgeWrapping;
  hotelSignMap.wrapT = THREE.ClampToEdgeWrapping;

  // 11. Luxury abstract gold/slate lobby painting
  const [pCanvas, pCtx] = makeCanvas(256, 384);
  const pGrad = pCtx.createLinearGradient(0, 0, 256, 384);
  pGrad.addColorStop(0, '#1e2430');
  pGrad.addColorStop(0.55, '#3b2e26');
  pGrad.addColorStop(1, '#12141a');
  pCtx.fillStyle = pGrad;
  pCtx.fillRect(0, 0, 256, 384);
  pCtx.strokeStyle = 'rgba(220,180,98,0.65)';
  pCtx.lineWidth = 4;
  pCtx.beginPath();
  pCtx.arc(128, 170, 72, 0.2, Math.PI * 1.45);
  pCtx.stroke();
  pCtx.fillStyle = 'rgba(205,156,74,0.34)';
  pCtx.fillRect(46, 198, 164, 18);
  pCtx.fillStyle = 'rgba(245,232,204,0.22)';
  pCtx.beginPath();
  pCtx.arc(146, 152, 42, 0, Math.PI * 2);
  pCtx.fill();
  const paintingMap = finalizeTexture(pCanvas, maxAniso, true, 1, 1);
  paintingMap.wrapS = THREE.ClampToEdgeWrapping;
  paintingMap.wrapT = THREE.ClampToEdgeWrapping;

  // 12. Tactical Ammo Crate texture ("+10")
  const [acCanvas, acCtx] = makeCanvas(256, 256);
  acCtx.fillStyle = '#262d20';
  acCtx.fillRect(0, 0, 256, 256);
  acCtx.strokeStyle = '#c89b3c';
  acCtx.lineWidth = 14;
  acCtx.strokeRect(14, 14, 228, 228);
  acCtx.fillStyle = '#f5c453';
  acCtx.fillRect(28, 36, 200, 26);
  acCtx.fillStyle = '#181a14';
  acCtx.font = '700 22px monospace';
  acCtx.textAlign = 'center';
  acCtx.textBaseline = 'middle';
  acCtx.fillText('AMMO SUPPLY', 128, 49);
  acCtx.fillStyle = '#f7e3a8';
  acCtx.font = '700 82px monospace';
  acCtx.fillText('+10', 128, 138);
  acCtx.fillStyle = '#d8b45c';
  acCtx.font = '600 20px monospace';
  acCtx.fillText('ROUNDS · PRESS E', 128, 200);
  const ammoCrateMap = finalizeTexture(acCanvas, maxAniso, true, 1, 1);

  // 13. Soft smoke puff sprite
  const [smCanvas, smCtx] = makeCanvas(128, 128);
  const smGrad = smCtx.createRadialGradient(64, 64, 8, 64, 64, 62);
  smGrad.addColorStop(0, 'rgba(205,210,220,0.46)');
  smGrad.addColorStop(0.5, 'rgba(130,136,148,0.22)');
  smGrad.addColorStop(1, 'rgba(80,86,96,0)');
  smCtx.fillStyle = smGrad;
  smCtx.fillRect(0, 0, 128, 128);
  const smokeSprite = new THREE.CanvasTexture(smCanvas);
  smokeSprite.colorSpace = THREE.SRGBColorSpace;

  // 14. Ground contact shadow disc
  const [csCanvas, csCtx] = makeCanvas(128, 128);
  const csGrad = csCtx.createRadialGradient(64, 64, 6, 64, 64, 60);
  csGrad.addColorStop(0, 'rgba(0,0,0,0.72)');
  csGrad.addColorStop(0.6, 'rgba(0,0,0,0.3)');
  csGrad.addColorStop(1, 'rgba(0,0,0,0)');
  csCtx.fillStyle = csGrad;
  csCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(csCanvas);

  // 15. Muzzle flash starburst sprite
  const [mfCanvas, mfCtx] = makeCanvas(128, 128);
  const mfGrad = mfCtx.createRadialGradient(64, 64, 4, 64, 64, 58);
  mfGrad.addColorStop(0, 'rgba(255,255,244,1)');
  mfGrad.addColorStop(0.28, 'rgba(255,205,95,0.95)');
  mfGrad.addColorStop(0.64, 'rgba(255,115,24,0.42)');
  mfGrad.addColorStop(1, 'rgba(255,90,0,0)');
  mfCtx.fillStyle = mfGrad;
  mfCtx.fillRect(0, 0, 128, 128);
  const muzzleSprite = new THREE.CanvasTexture(mfCanvas);
  muzzleSprite.colorSpace = THREE.SRGBColorSpace;

  const all = [
    marbleMap,
    marbleRoughness,
    marbleBump,
    rugMap,
    rugBump,
    wallPanelMap,
    wallPanelBump,
    velvetMap,
    velvetBump,
    woodMap,
    woodRoughness,
    columnFluteBump,
    brushedBrassMap,
    asphaltMap,
    asphaltRoughness,
    asphaltBump,
    hotelFacadeMap,
    hotelSignMap,
    paintingMap,
    ammoCrateMap,
    smokeSprite,
    contactShadow,
    muzzleSprite,
  ];

  return {
    marbleMap,
    marbleRoughness,
    marbleBump,
    rugMap,
    rugBump,
    wallPanelMap,
    wallPanelBump,
    velvetMap,
    velvetBump,
    woodMap,
    woodRoughness,
    columnFluteBump,
    brushedBrassMap,
    asphaltMap,
    asphaltRoughness,
    asphaltBump,
    hotelFacadeMap,
    hotelSignMap,
    paintingMap,
    ammoCrateMap,
    smokeSprite,
    contactShadow,
    muzzleSprite,
    dispose: () => all.forEach((t) => t.dispose()),
  };
}
