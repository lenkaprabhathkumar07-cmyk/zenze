import * as THREE from 'three';
import type { Mystery3DFloorPattern, MysteryWorldBiome } from '../../shared/types';

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function toTex(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  maxAnisotropy: number,
  repeatX: number,
  repeatY: number,
  clampY = false
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = clampY ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(16, Math.max(4, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0 || 1337;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const MAX_BITMAP_CACHE = 48;

function setBounded<K, V>(map: Map<K, V>, key: K, val: V, limit = MAX_BITMAP_CACHE): V {
  if (map.size >= limit) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(key, val);
  return val;
}

interface PbrCanvasSet {
  albedo: HTMLCanvasElement;
  bump: HTMLCanvasElement;
  rough: HTMLCanvasElement;
}

const floorBitmapCache = new Map<string, PbrCanvasSet>();
const wallBitmapCache = new Map<string, PbrCanvasSet>();
const woodBitmapCache = new Map<string, PbrCanvasSet>();
const rugBitmapCache = new Map<string, HTMLCanvasElement>();
const paintingBitmapCache = new Map<string, HTMLCanvasElement>();
const noiseTileCache = new Map<string, HTMLCanvasElement>();

let cachedContactShadowCanvas: HTMLCanvasElement | null = null;
let cachedSoftGlowCanvas: HTMLCanvasElement | null = null;
let cachedLeafCanvas: HTMLCanvasElement | null = null;
let cachedRainStreakCanvas: HTMLCanvasElement | null = null;

function addSurfaceNoise(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  alpha: number,
  seed: number,
  step = 4
): void {
  const tileKey = `${seed}|${Math.round(alpha * 1000)}|${step}`;
  let tile = noiseTileCache.get(tileKey);
  if (!tile) {
    const tileSize = 128;
    const [tc, tCtx] = makeCanvas(tileSize, tileSize);
    const imgData = tCtx.createImageData(tileSize, tileSize);
    const data = imgData.data;
    const rnd = seededRand(seed);
    const aByte = Math.max(0, Math.min(255, Math.round(alpha * 255)));
    const block = Math.max(1, Math.min(8, Math.round(step)));
    for (let y = 0; y < tileSize; y += block) {
      for (let x = 0; x < tileSize; x += block) {
        const v = Math.floor(rnd() * 255);
        for (let dy = 0; dy < block && y + dy < tileSize; dy++) {
          for (let dx = 0; dx < block && x + dx < tileSize; dx++) {
            const idx = ((y + dy) * tileSize + (x + dx)) * 4;
            data[idx] = v;
            data[idx + 1] = v;
            data[idx + 2] = v;
            data[idx + 3] = aByte;
          }
        }
      }
    }
    tCtx.putImageData(imgData, 0, 0);
    tile = setBounded(noiseTileCache, tileKey, tc, 24);
  }
  const pat = ctx.createPattern(tile, 'repeat');
  if (!pat) return;
  ctx.save();
  ctx.fillStyle = pat;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

function shadeHex(hex: string, factor: number): string {
  const c = new THREE.Color(hex);
  c.multiplyScalar(factor);
  return `#${c.getHexString()}`;
}

export function createProceduralFloorPbr(
  pattern: Mystery3DFloorPattern,
  baseHex: string,
  accentHex: string,
  maxAnisotropy: number,
  worldW = 12,
  worldD = 12,
  targetSize: 512 | 1024 = 512
): PbrTextureSet {
  const rx = Math.max(2, worldW / 2.4);
  const ry = Math.max(2, worldD / 2.4);
  const cacheKey = `${pattern}|${baseHex}|${accentHex}|${targetSize}`;
  const cached = floorBitmapCache.get(cacheKey);
  if (cached) {
    return {
      map: toTex(cached.albedo, true, maxAnisotropy, rx, ry),
      bumpMap: toTex(cached.bump, false, maxAnisotropy, rx, ry),
      roughnessMap: toTex(cached.rough, false, maxAnisotropy, rx, ry),
    };
  }

  const S = 1024;
  const TEX = targetSize;
  const [albedoC, aCtx] = makeCanvas(TEX, TEX);
  const [bumpC, bCtx] = makeCanvas(TEX, TEX);
  const [roughC, rCtx] = makeCanvas(TEX, TEX);
  aCtx.scale(TEX / S, TEX / S);
  bCtx.scale(TEX / S, TEX / S);
  rCtx.scale(TEX / S, TEX / S);
  const rnd = seededRand(4109);

  // Neutral baseline
  aCtx.fillStyle = baseHex;
  aCtx.fillRect(0, 0, S, S);
  bCtx.fillStyle = '#B8B8B8';
  bCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = pattern === 'marble' ? '#424242' : pattern === 'steel' ? '#585858' : '#969696';
  rCtx.fillRect(0, 0, S, S);

  if (pattern === 'wood') {
    // Crisp parquet / herringbone-inspired inlaid planks with rich grain + bevel seams
    const cols = 8;
    const rows = 4;
    const pw = S / cols;
    const ph = S / rows;
    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (pw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const px = c * pw + offset;
        const py = r * ph;
        const tone = 0.88 + rnd() * 0.28;
        aCtx.fillStyle = shadeHex(baseHex, tone);
        aCtx.fillRect(px + 2, py + 2, pw - 4, ph - 4);

        // Micro wood-grain curves
        for (let g = 0; g < 10; g++) {
          const gx = px + 6 + g * ((pw - 12) / 10);
          aCtx.strokeStyle = g % 2 === 0 ? 'rgba(0,0,0,0.16)' : 'rgba(255,235,205,0.06)';
          aCtx.lineWidth = 1.6;
          aCtx.beginPath();
          aCtx.moveTo(gx, py + 3);
          aCtx.bezierCurveTo(gx + 5, py + ph * 0.35, gx - 5, py + ph * 0.7, gx, py + ph - 3);
          aCtx.stroke();

          bCtx.strokeStyle = 'rgba(95,95,95,0.35)';
          bCtx.lineWidth = 1.5;
          bCtx.beginPath();
          bCtx.moveTo(gx, py + 3);
          bCtx.lineTo(gx, py + ph - 3);
          bCtx.stroke();
        }

        // Recessed plank groove in albedo, bump, roughness
        aCtx.strokeStyle = 'rgba(10,7,5,0.65)';
        aCtx.lineWidth = 4;
        aCtx.strokeRect(px, py, pw, ph);

        bCtx.strokeStyle = '#202020';
        bCtx.lineWidth = 5;
        bCtx.strokeRect(px, py, pw, ph);

        // Varnished planks are smoother than grooves
        const rVal = Math.floor(72 + rnd() * 35);
        rCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
        rCtx.fillRect(px + 3, py + 3, pw - 6, ph - 6);
        rCtx.strokeStyle = '#DCDCDC';
        rCtx.lineWidth = 5;
        rCtx.strokeRect(px, py, pw, ph);
      }
    }
    // Subtle brass diamond inlay at tile borders
    aCtx.strokeStyle = accentHex;
    aCtx.globalAlpha = 0.22;
    aCtx.lineWidth = 3;
    aCtx.strokeRect(12, 12, S - 24, S - 24);
    aCtx.globalAlpha = 1;
  } else if (pattern === 'marble' || pattern === 'tile') {
    const tiles = 4;
    const ts = S / tiles;
    for (let r = 0; r < tiles; r++) {
      for (let c = 0; c < tiles; c++) {
        const x = c * ts;
        const y = r * ts;
        const alt = (r + c) % 2 === 0;
        aCtx.fillStyle = alt ? shadeHex(baseHex, 1.18) : shadeHex(baseHex, 0.85);
        aCtx.fillRect(x + 3, y + 3, ts - 6, ts - 6);

        // Mineral marbling veins
        for (let v = 0; v < (pattern === 'marble' ? 5 : 2); v++) {
          aCtx.strokeStyle = alt ? 'rgba(255,255,255,0.16)' : 'rgba(255,228,185,0.11)';
          aCtx.lineWidth = 1.5 + rnd() * 2;
          aCtx.beginPath();
          const sx = x + rnd() * ts;
          const sy = y + rnd() * ts;
          aCtx.moveTo(sx, sy);
          aCtx.bezierCurveTo(
            x + rnd() * ts,
            y + rnd() * ts,
            x + rnd() * ts,
            y + rnd() * ts,
            x + rnd() * ts,
            y + rnd() * ts
          );
          aCtx.stroke();
        }

        // Accent inner fillet
        aCtx.strokeStyle = accentHex;
        aCtx.globalAlpha = 0.16;
        aCtx.lineWidth = 2;
        aCtx.strokeRect(x + 16, y + 16, ts - 32, ts - 32);
        aCtx.globalAlpha = 1;

        // Grout seams
        aCtx.strokeStyle = 'rgba(0,0,0,0.58)';
        aCtx.lineWidth = 5;
        aCtx.strokeRect(x, y, ts, ts);

        bCtx.strokeStyle = '#252525';
        bCtx.lineWidth = 6;
        bCtx.strokeRect(x, y, ts, ts);

        const rough = pattern === 'marble' ? 38 + Math.floor(rnd() * 22) : 65 + Math.floor(rnd() * 25);
        rCtx.fillStyle = `rgb(${rough},${rough},${rough})`;
        rCtx.fillRect(x + 4, y + 4, ts - 8, ts - 8);
        rCtx.strokeStyle = '#D8D8D8';
        rCtx.lineWidth = 6;
        rCtx.strokeRect(x, y, ts, ts);
      }
    }
  } else if (pattern === 'steel') {
    const plates = 4;
    const ps = S / plates;
    for (let r = 0; r < plates; r++) {
      for (let c = 0; c < plates; c++) {
        const x = c * ps;
        const y = r * ps;
        aCtx.fillStyle = shadeHex(baseHex, 0.94 + rnd() * 0.16);
        aCtx.fillRect(x + 3, y + 3, ps - 6, ps - 6);

        // Brushed metal streaks
        for (let s = 0; s < 16; s++) {
          aCtx.fillStyle = s % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)';
          aCtx.fillRect(x + 4, y + s * (ps / 16), ps - 8, 3);
        }

        // Raised diamond tread ticks
        aCtx.fillStyle = 'rgba(255,255,255,0.12)';
        bCtx.fillStyle = '#FFFFFF';
        rCtx.fillStyle = '#404040';
        for (let dy = 32; dy < ps - 24; dy += 44) {
          for (let dx = 32; dx < ps - 24; dx += 44) {
            aCtx.save();
            aCtx.translate(x + dx, y + dy);
            aCtx.rotate(((dx + dy) % 88 === 0 ? 1 : -1) * Math.PI * 0.25);
            aCtx.fillRect(-7, -2, 14, 4);
            aCtx.restore();

            bCtx.save();
            bCtx.translate(x + dx, y + dy);
            bCtx.rotate(((dx + dy) % 88 === 0 ? 1 : -1) * Math.PI * 0.25);
            bCtx.fillRect(-7, -2, 14, 4);
            bCtx.restore();
          }
        }

        // Corner rivets
        [
          [x + 18, y + 18],
          [x + ps - 18, y + 18],
          [x + 18, y + ps - 18],
          [x + ps - 18, y + ps - 18],
        ].forEach(([rx, ry]) => {
          aCtx.fillStyle = 'rgba(255,255,255,0.28)';
          aCtx.beginPath();
          aCtx.arc(rx, ry, 6, 0, Math.PI * 2);
          aCtx.fill();
          bCtx.fillStyle = '#FFFFFF';
          bCtx.beginPath();
          bCtx.arc(rx, ry, 6, 0, Math.PI * 2);
          bCtx.fill();
        });

        aCtx.strokeStyle = 'rgba(0,0,0,0.65)';
        aCtx.lineWidth = 6;
        aCtx.strokeRect(x, y, ps, ps);
        bCtx.strokeStyle = '#181818';
        bCtx.lineWidth = 6;
        bCtx.strokeRect(x, y, ps, ps);
      }
    }
  } else if (pattern === 'concrete') {
    // Expansion-jointed workshop / bunker concrete with subtle oil sheen & wear patches
    const cols = 2;
    const rows = 2;
    const cw = S / cols;
    const ch = S / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        aCtx.fillStyle = shadeHex(baseHex, 0.94 + rnd() * 0.14);
        aCtx.fillRect(c * cw + 3, r * ch + 3, cw - 6, ch - 6);
        aCtx.strokeStyle = 'rgba(0,0,0,0.45)';
        aCtx.lineWidth = 5;
        aCtx.strokeRect(c * cw, r * ch, cw, ch);
        bCtx.strokeStyle = '#383838';
        bCtx.lineWidth = 6;
        bCtx.strokeRect(c * cw, r * ch, cw, ch);
      }
    }
    for (let p = 0; p < 18; p++) {
      const px = rnd() * S;
      const py = rnd() * S;
      const rad = 30 + rnd() * 90;
      const grad = aCtx.createRadialGradient(px, py, 4, px, py, rad);
      grad.addColorStop(0, rnd() > 0.45 ? 'rgba(0,0,0,0.14)' : 'rgba(255,255,255,0.06)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      aCtx.fillStyle = grad;
      aCtx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
      rCtx.fillStyle = 'rgba(72,72,72,0.45)';
      rCtx.beginPath();
      rCtx.arc(px, py, rad * 0.55, 0, Math.PI * 2);
      rCtx.fill();
    }
  } else if (pattern === 'asphalt' || pattern === 'gravel') {
    for (let i = 0; i < 4200; i++) {
      const x = rnd() * S;
      const y = rnd() * S;
      const sz = pattern === 'gravel' ? 2 + rnd() * 6 : 1.5 + rnd() * 3.5;
      aCtx.fillStyle = shadeHex(baseHex, 0.72 + rnd() * 0.56);
      aCtx.fillRect(x, y, sz, sz);
      bCtx.fillStyle = rnd() > 0.5 ? '#D4D4D4' : '#707070';
      bCtx.fillRect(x, y, sz, sz);
    }
    rCtx.fillStyle = pattern === 'asphalt' ? '#707070' : '#B8B8B8';
    rCtx.fillRect(0, 0, S, S);
  } else if (pattern === 'dirt' || pattern === 'grass') {
    // Organic forest soil, fallen needles, or lush meadow turf
    for (let i = 0; i < 3600; i++) {
      const x = rnd() * S;
      const y = rnd() * S;
      const rx = 2 + rnd() * 9;
      const ry = pattern === 'grass' ? 6 + rnd() * 14 : 2 + rnd() * 8;
      aCtx.fillStyle =
        pattern === 'grass'
          ? shadeHex(baseHex, 0.76 + rnd() * 0.5)
          : rnd() > 0.85
            ? '#4B3A26'
            : shadeHex(baseHex, 0.75 + rnd() * 0.48);
      aCtx.fillRect(x, y, rx, ry);
      bCtx.fillStyle = rnd() > 0.5 ? '#C8C8C8' : '#7E7E7E';
      bCtx.fillRect(x, y, rx, ry * 0.6);
    }
    for (let j = 0; j < 26; j++) {
      const px = rnd() * S;
      const py = rnd() * S;
      const rad = 28 + rnd() * 75;
      const grad = aCtx.createRadialGradient(px, py, 2, px, py, rad);
      grad.addColorStop(0, pattern === 'grass' ? 'rgba(20,42,18,0.22)' : 'rgba(25,18,10,0.24)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      aCtx.fillStyle = grad;
      aCtx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
    }
    rCtx.fillStyle = '#C8C8C8';
    rCtx.fillRect(0, 0, S, S);
  } else if (pattern === 'snow' || pattern === 'sand') {
    for (let r = 0; r < 24; r++) {
      const y = (r / 24) * S;
      const grad = aCtx.createLinearGradient(0, y, 0, y + 48);
      grad.addColorStop(0, 'rgba(255,255,255,0.12)');
      grad.addColorStop(0.5, 'rgba(0,0,0,0.06)');
      grad.addColorStop(1, 'rgba(255,255,255,0.0)');
      aCtx.fillStyle = grad;
      aCtx.fillRect(0, y, S, 48);
      bCtx.fillStyle = r % 2 === 0 ? '#CECECE' : '#9E9E9E';
      bCtx.fillRect(0, y, S, 24);
    }
    rCtx.fillStyle = pattern === 'snow' ? '#888888' : '#C2C2C2';
    rCtx.fillRect(0, 0, S, S);
  } else if (pattern === 'water_stone') {
    const rows = 5;
    const rh = S / rows;
    for (let r = 0; r < rows; r++) {
      const shift = (r % 2) * 110;
      for (let c = -1; c <= 5; c++) {
        const bx = c * 220 + shift;
        const by = r * rh;
        aCtx.fillStyle = shadeHex(baseHex, 0.8 + rnd() * 0.34);
        aCtx.fillRect(bx + 4, by + 4, 212, rh - 8);
        aCtx.strokeStyle = 'rgba(20,40,48,0.65)';
        aCtx.lineWidth = 8;
        aCtx.strokeRect(bx, by, 220, rh);
        bCtx.strokeStyle = '#202020';
        bCtx.lineWidth = 8;
        bCtx.strokeRect(bx, by, 220, rh);
        // Wet glossy rock sheen
        rCtx.fillStyle = rnd() > 0.4 ? '#444444' : '#787878';
        rCtx.fillRect(bx + 6, by + 6, 208, rh - 12);
      }
    }
  } else {
    // Dressed stone / sandstone courses
    const rows = 6;
    const rh = S / rows;
    for (let r = 0; r < rows; r++) {
      const shift = (r % 2) * 128;
      for (let c = -1; c <= 4; c++) {
        const bx = c * 256 + shift;
        const by = r * rh;
        const bw = 250;
        const bh = rh - 6;
        aCtx.fillStyle = shadeHex(baseHex, 0.85 + rnd() * 0.28);
        aCtx.fillRect(bx + 3, by + 3, bw, bh);

        // Chisel pockmarks
        for (let p = 0; p < 18; p++) {
          const px = bx + 12 + rnd() * (bw - 24);
          const py = by + 12 + rnd() * (bh - 24);
          aCtx.fillStyle = rnd() > 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.06)';
          aCtx.fillRect(px, py, 6 + rnd() * 14, 3 + rnd() * 6);
          bCtx.fillStyle = rnd() > 0.5 ? '#888888' : '#DADADA';
          bCtx.fillRect(px, py, 6 + rnd() * 14, 3 + rnd() * 6);
        }

        aCtx.strokeStyle = 'rgba(15,10,8,0.55)';
        aCtx.lineWidth = 6;
        aCtx.strokeRect(bx, by, 256, rh);

        bCtx.strokeStyle = '#222222';
        bCtx.lineWidth = 8;
        bCtx.strokeRect(bx, by, 256, rh);

        const rv = Math.floor(138 + rnd() * 40);
        rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
        rCtx.fillRect(bx + 4, by + 4, bw - 2, bh - 2);
      }
    }
  }

  addSurfaceNoise(aCtx, S, S, 0.035, 918, 6);
  addSurfaceNoise(bCtx, S, S, 0.06, 919, 6);

  setBounded(floorBitmapCache, cacheKey, { albedo: albedoC, bump: bumpC, rough: roughC });
  return {
    map: toTex(albedoC, true, maxAnisotropy, rx, ry),
    bumpMap: toTex(bumpC, false, maxAnisotropy, rx, ry),
    roughnessMap: toTex(roughC, false, maxAnisotropy, rx, ry),
  };
}

export function createProceduralWallPbr(
  wallHex: string,
  accentHex: string,
  biome: MysteryWorldBiome,
  maxAnisotropy: number,
  repeatX = 2,
  targetSize: 512 | 1024 = 512
): PbrTextureSet {
  const cacheKey = `${wallHex}|${accentHex}|${biome}|${targetSize}`;
  const cached = wallBitmapCache.get(cacheKey);
  if (cached) {
    return {
      map: toTex(cached.albedo, true, maxAnisotropy, repeatX, 1, true),
      bumpMap: toTex(cached.bump, false, maxAnisotropy, repeatX, 1, true),
      roughnessMap: toTex(cached.rough, false, maxAnisotropy, repeatX, 1, true),
    };
  }

  const S = 1024;
  const TEX = targetSize;
  const [albedoC, aCtx] = makeCanvas(TEX, TEX);
  const [bumpC, bCtx] = makeCanvas(TEX, TEX);
  const [roughC, rCtx] = makeCanvas(TEX, TEX);
  aCtx.scale(TEX / S, TEX / S);
  bCtx.scale(TEX / S, TEX / S);
  rCtx.scale(TEX / S, TEX / S);
  const rnd = seededRand(7721);

  aCtx.fillStyle = wallHex;
  aCtx.fillRect(0, 0, S, S);
  bCtx.fillStyle = '#A8A8A8';
  bCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = '#B8B8B8';
  rCtx.fillRect(0, 0, S, S);

  if (biome === 'manor' || biome === 'mansion' || biome === 'palazzo' || biome === 'train' || biome === 'hotel' || biome === 'library' || biome === 'theatre' || biome === 'museum') {
    // Rich damask wall upper field + brass dado rail + paneled wainscoting
    for (let y = 40; y < 650; y += 96) {
      for (let x = 40; x < S; x += 96) {
        aCtx.strokeStyle = 'rgba(255,235,205,0.055)';
        aCtx.lineWidth = 2.5;
        aCtx.beginPath();
        aCtx.moveTo(x, y - 24);
        aCtx.lineTo(x + 22, y);
        aCtx.lineTo(x, y + 24);
        aCtx.lineTo(x - 22, y);
        aCtx.closePath();
        aCtx.stroke();

        bCtx.strokeStyle = '#C8C8C8';
        bCtx.lineWidth = 3;
        bCtx.stroke();
      }
    }

    // Wainscoting lower dado
    aCtx.fillStyle = shadeHex(wallHex, 0.7);
    aCtx.fillRect(0, 680, S, 344);
    bCtx.fillStyle = '#C4C4C4';
    bCtx.fillRect(0, 680, S, 344);

    // Recessed molded picture panels (upper & lower)
    for (let i = 0; i < 4; i++) {
      const px = i * 256 + 24;
      aCtx.strokeStyle = 'rgba(0,0,0,0.42)';
      aCtx.lineWidth = 6;
      aCtx.strokeRect(px, 88, 208, 536);
      aCtx.strokeStyle = 'rgba(255,235,200,0.1)';
      aCtx.lineWidth = 2;
      aCtx.strokeRect(px + 10, 98, 188, 516);

      bCtx.strokeStyle = '#505050';
      bCtx.lineWidth = 6;
      bCtx.strokeRect(px, 88, 208, 536);

      // Lower wainscot panel
      aCtx.strokeStyle = 'rgba(0,0,0,0.5)';
      aCtx.lineWidth = 5;
      aCtx.strokeRect(px, 725, 208, 230);
      bCtx.strokeStyle = '#454545';
      bCtx.strokeRect(px, 725, 208, 230);
    }

    // Gilded dado rail & crown strip
    aCtx.fillStyle = accentHex;
    aCtx.globalAlpha = 0.48;
    aCtx.fillRect(0, 668, S, 16);
    aCtx.fillRect(0, 22, S, 14);
    aCtx.globalAlpha = 1;
    bCtx.fillStyle = '#EEEEEE';
    bCtx.fillRect(0, 668, S, 16);
    bCtx.fillRect(0, 22, S, 14);
    rCtx.fillStyle = '#484848';
    rCtx.fillRect(0, 668, S, 16);
    rCtx.fillRect(0, 22, S, 14);
  } else if (biome === 'submarine' || biome === 'station' || biome === 'lab' || biome === 'research_facility' || biome === 'deep_sea' || biome === 'bunker') {
    // Riveted bulkhead & telemetry trim strips
    const cols = 4;
    const cw = S / cols;
    for (let c = 0; c < cols; c++) {
      const px = c * cw;
      aCtx.fillStyle = shadeHex(wallHex, 0.92 + (c % 2) * 0.12);
      aCtx.fillRect(px + 4, 24, cw - 8, S - 48);
      aCtx.strokeStyle = 'rgba(0,0,0,0.55)';
      aCtx.lineWidth = 6;
      aCtx.strokeRect(px, 24, cw, S - 48);
      bCtx.strokeStyle = '#2A2A2A';
      bCtx.lineWidth = 6;
      bCtx.strokeRect(px, 24, cw, S - 48);
      rCtx.fillStyle = '#606060';
      rCtx.fillRect(px + 8, 32, cw - 16, S - 64);

      for (let ry = 64; ry < S - 64; ry += 140) {
        [px + 18, px + cw - 18].forEach((rx) => {
          aCtx.fillStyle = 'rgba(255,255,255,0.22)';
          aCtx.beginPath();
          aCtx.arc(rx, ry, 5, 0, Math.PI * 2);
          aCtx.fill();
          bCtx.fillStyle = '#FFFFFF';
          bCtx.beginPath();
          bCtx.arc(rx, ry, 5, 0, Math.PI * 2);
          bCtx.fill();
        });
      }
    }
    aCtx.fillStyle = accentHex;
    aCtx.globalAlpha = 0.55;
    aCtx.fillRect(0, 620, S, 14);
    aCtx.fillRect(0, 955, S, 10);
    aCtx.globalAlpha = 1;
  } else if (biome === 'garage' || biome === 'factory' || biome === 'power_plant' || biome === 'warehouse' || biome === 'parking' || biome === 'airport' || biome === 'railway' || biome === 'metro' || biome === 'hospital' || biome === 'school' || biome === 'prison' || biome === 'mall' || biome === 'ruined_mall') {
    if (biome === 'hospital' || biome === 'school' || biome === 'metro' || biome === 'railway' || biome === 'mall') {
      const tileH = 64;
      for (let y = 520; y < S; y += tileH) {
        for (let x = 0; x < S; x += 64) {
          aCtx.fillStyle = shadeHex(wallHex, 0.92 + rnd() * 0.16);
          aCtx.fillRect(x + 2, y + 2, 60, tileH - 4);
          aCtx.strokeStyle = 'rgba(0,0,0,0.32)';
          aCtx.lineWidth = 3;
          aCtx.strokeRect(x, y, 64, tileH);
          bCtx.strokeStyle = '#606060';
          bCtx.lineWidth = 3;
          bCtx.strokeRect(x, y, 64, tileH);
        }
      }
      aCtx.fillStyle = accentHex;
      aCtx.globalAlpha = 0.65;
      aCtx.fillRect(0, 504, S, 16);
      aCtx.globalAlpha = 1;
      rCtx.fillStyle = '#555555';
      rCtx.fillRect(0, 520, S, 504);
    } else if (biome === 'garage' || biome === 'factory' || biome === 'power_plant') {
      // Corrugated steel cladding upper + yellow/black safety stripe + lower concrete block dado
      for (let x = 0; x < S; x += 32) {
        aCtx.fillStyle = x % 64 === 0 ? shadeHex(wallHex, 1.09) : shadeHex(wallHex, 0.85);
        aCtx.fillRect(x, 0, 32, 620);
        bCtx.fillStyle = x % 64 === 0 ? '#E0E0E0' : '#767676';
        bCtx.fillRect(x, 0, 32, 620);
      }
      aCtx.fillStyle = '#EAB308';
      aCtx.fillRect(0, 620, S, 42);
      aCtx.fillStyle = '#18181B';
      for (let sx = -44; sx < S + 44; sx += 64) {
        aCtx.beginPath();
        aCtx.moveTo(sx, 620);
        aCtx.lineTo(sx + 28, 620);
        aCtx.lineTo(sx - 8, 662);
        aCtx.lineTo(sx - 36, 662);
        aCtx.closePath();
        aCtx.fill();
      }
      aCtx.fillStyle = shadeHex(wallHex, 0.72);
      aCtx.fillRect(0, 662, S, 362);
      for (let y = 662; y < S; y += 72) {
        for (let x = 0; x < S; x += 128) {
          aCtx.strokeStyle = 'rgba(0,0,0,0.42)';
          aCtx.lineWidth = 4;
          aCtx.strokeRect(x, y, 128, 72);
        }
      }
      rCtx.fillStyle = '#757575';
      rCtx.fillRect(0, 0, S, 620);
      rCtx.fillStyle = '#B8B8B8';
      rCtx.fillRect(0, 662, S, 362);
    } else {
      const rh = 64;
      for (let r = 0; r < S / rh; r++) {
        const shift = (r % 2) * 64;
        for (let x = -64; x < S + 64; x += 128) {
          aCtx.fillStyle = shadeHex(wallHex, 0.85 + rnd() * 0.3);
          aCtx.fillRect(x + shift + 3, r * rh + 3, 122, rh - 6);
          aCtx.strokeStyle = 'rgba(0,0,0,0.42)';
          aCtx.lineWidth = 4;
          aCtx.strokeRect(x + shift, r * rh, 128, rh);
          bCtx.strokeStyle = '#383838';
          bCtx.lineWidth = 5;
          bCtx.strokeRect(x + shift, r * rh, 128, rh);
        }
      }
    }
  } else {
    // Dressed stone blocks with ornamental frieze border (tomb / catacomb / church / cave / etc.)
    const rows = 8;
    const rh = S / rows;
    for (let r = 0; r < rows; r++) {
      const shift = (r % 2) * 128;
      for (let c = -1; c <= 4; c++) {
        const bx = c * 256 + shift;
        const by = r * rh;
        aCtx.fillStyle = shadeHex(wallHex, 0.86 + rnd() * 0.28);
        aCtx.fillRect(bx + 3, by + 3, 250, rh - 6);
        aCtx.strokeStyle = 'rgba(0,0,0,0.48)';
        aCtx.lineWidth = 5;
        aCtx.strokeRect(bx, by, 256, rh);
        bCtx.strokeStyle = '#303030';
        bCtx.lineWidth = 6;
        bCtx.strokeRect(bx, by, 256, rh);
      }
    }
    // Engraved glyph / botanical / clockwork frieze band
    aCtx.fillStyle = accentHex;
    aCtx.globalAlpha = 0.35;
    aCtx.fillRect(0, 636, S, 24);
    aCtx.globalAlpha = 1;
    for (let fx = 32; fx < S; fx += 64) {
      aCtx.strokeStyle = accentHex;
      aCtx.globalAlpha = 0.45;
      aCtx.lineWidth = 3;
      aCtx.strokeRect(fx - 12, 640, 24, 16);
      aCtx.globalAlpha = 1;
    }
  }

  addSurfaceNoise(aCtx, S, S, 0.03, 551, 6);
  addSurfaceNoise(bCtx, S, S, 0.05, 552, 6);

  setBounded(wallBitmapCache, cacheKey, { albedo: albedoC, bump: bumpC, rough: roughC });
  return {
    map: toTex(albedoC, true, maxAnisotropy, repeatX, 1, true),
    bumpMap: toTex(bumpC, false, maxAnisotropy, repeatX, 1, true),
    roughnessMap: toTex(roughC, false, maxAnisotropy, repeatX, 1, true),
  };
}

export function createWoodPbrTextures(
  baseHex = '#4B2E22',
  maxAnisotropy = 8
): PbrTextureSet {
  const cached = woodBitmapCache.get(baseHex);
  if (cached) {
    return {
      map: toTex(cached.albedo, true, maxAnisotropy, 1, 1),
      bumpMap: toTex(cached.bump, false, maxAnisotropy, 1, 1),
      roughnessMap: toTex(cached.rough, false, maxAnisotropy, 1, 1),
    };
  }
  const S = 512;
  const [albedoC, aCtx] = makeCanvas(S, S);
  const [bumpC, bCtx] = makeCanvas(S, S);
  const [roughC, rCtx] = makeCanvas(S, S);
  aCtx.fillStyle = baseHex;
  aCtx.fillRect(0, 0, S, S);
  bCtx.fillStyle = '#B0B0B0';
  bCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = '#6B6B6B';
  rCtx.fillRect(0, 0, S, S);

  for (let i = 0; i < 64; i++) {
    const x = (i / 64) * S;
    aCtx.strokeStyle = i % 2 === 0 ? 'rgba(0,0,0,0.2)' : 'rgba(255,215,180,0.06)';
    aCtx.lineWidth = 2;
    aCtx.beginPath();
    aCtx.moveTo(x, 0);
    aCtx.bezierCurveTo(x + 8, S * 0.35, x - 8, S * 0.7, x, S);
    aCtx.stroke();

    bCtx.strokeStyle = i % 2 === 0 ? '#787878' : '#CFCFCF';
    bCtx.lineWidth = 1.5;
    bCtx.beginPath();
    bCtx.moveTo(x, 0);
    bCtx.lineTo(x, S);
    bCtx.stroke();
  }
  setBounded(woodBitmapCache, baseHex, { albedo: albedoC, bump: bumpC, rough: roughC });
  return {
    map: toTex(albedoC, true, maxAnisotropy, 1, 1),
    bumpMap: toTex(bumpC, false, maxAnisotropy, 1, 1),
    roughnessMap: toTex(roughC, false, maxAnisotropy, 1, 1),
  };
}

export function createOrientalRugTexture(accentHex: string, maxAnisotropy = 8): THREE.CanvasTexture {
  const cached = rugBitmapCache.get(accentHex);
  if (cached) {
    return toTex(cached, true, maxAnisotropy, 1, 1);
  }
  const S = 512;
  const [c, ctx] = makeCanvas(S, S);
  ctx.fillStyle = '#4E161E';
  ctx.fillRect(0, 0, S, S);

  // Outer borders
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 14;
  ctx.strokeRect(20, 20, S - 40, S - 40);
  ctx.strokeStyle = '#181414';
  ctx.lineWidth = 8;
  ctx.strokeRect(42, 42, S - 84, S - 84);
  ctx.strokeStyle = '#D8BA73';
  ctx.lineWidth = 4;
  ctx.strokeRect(56, 56, S - 112, S - 112);

  // Center medallion
  ctx.fillStyle = '#2B1117';
  ctx.beginPath();
  ctx.ellipse(S / 2, S / 2, 118, 165, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#D8BA73';
  ctx.lineWidth = 5;
  ctx.stroke();

  ctx.fillStyle = accentHex;
  ctx.beginPath();
  ctx.moveTo(S / 2, S / 2 - 90);
  ctx.lineTo(S / 2 + 65, S / 2);
  ctx.lineTo(S / 2, S / 2 + 90);
  ctx.lineTo(S / 2 - 65, S / 2);
  ctx.closePath();
  ctx.fill();

  addSurfaceNoise(ctx, S, S, 0.08, 303, 3);
  setBounded(rugBitmapCache, accentHex, c);
  return toTex(c, true, maxAnisotropy, 1, 1);
}

export function createGalleryPaintingTexture(seedIdx: number, accentHex: string): THREE.CanvasTexture {
  const cacheKey = `${seedIdx}|${accentHex}`;
  const cached = paintingBitmapCache.get(cacheKey);
  if (cached) {
    return toTex(cached, true, 8, 1, 1);
  }
  const [c, ctx] = makeCanvas(512, 640);
  const skyColors = [
    ['#1B2838', '#415A77', '#D8BA73'],
    ['#2D142C', '#510A32', '#F59E0B'],
    ['#132A13', '#31572C', '#ECF39E'],
    ['#1F1A24', '#4A304D', '#F472B6'],
  ];
  const pal = skyColors[seedIdx % skyColors.length];
  const grad = ctx.createLinearGradient(0, 0, 0, 640);
  grad.addColorStop(0, pal[0]);
  grad.addColorStop(0.55, pal[1]);
  grad.addColorStop(1, '#181414');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 640);

  // Moon / sun crest + silhouette hills/arch
  ctx.fillStyle = pal[2];
  ctx.beginPath();
  ctx.arc(256 + ((seedIdx % 3) - 1) * 60, 210, 68, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#121013';
  ctx.beginPath();
  ctx.moveTo(0, 440);
  ctx.quadraticCurveTo(140, 355, 270, 430);
  ctx.quadraticCurveTo(395, 340, 512, 420);
  ctx.lineTo(512, 640);
  ctx.lineTo(0, 640);
  ctx.closePath();
  ctx.fill();

  // Atelier golden filigree silhouette
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 4;
  ctx.strokeRect(22, 22, 468, 596);
  addSurfaceNoise(ctx, 512, 640, 0.05, 811 + seedIdx, 4);
  setBounded(paintingBitmapCache, cacheKey, c);
  return toTex(c, true, 8, 1, 1);
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const test = current ? `${current} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = w;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export function createDocumentTexture(
  headline: string,
  bodyLines: string[],
  docType: string,
  accentHex = '#D8BA73'
): THREE.CanvasTexture {
  const W = 1024;
  const H = 1280;
  const [canvas, ctx] = makeCanvas(W, H);

  if (docType === 'blueprint') {
    ctx.fillStyle = '#0D2642';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(125,211,252,0.22)';
    ctx.lineWidth = 2;
    for (let x = 0; x < W; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let y = 0; y < H; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    ctx.strokeStyle = '#7DD3FC';
    ctx.lineWidth = 6;
    ctx.strokeRect(42, 42, W - 84, H - 84);
    ctx.strokeRect(60, 60, W - 120, H - 120);

    // Schematic dial diagram corner
    ctx.strokeStyle = 'rgba(186,230,253,0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(W - 210, H - 220, 110, 0, Math.PI * 2);
    ctx.arc(W - 210, H - 220, 65, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#E0F2FE';
  } else if (docType === 'photo') {
    ctx.fillStyle = '#221B17';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#EFE6D5';
    ctx.fillRect(46, 46, W - 92, H - 92);
    ctx.fillStyle = '#332C28';
    ctx.fillRect(96, 108, W - 192, 650);

    // Sepia surveillance plate graphic
    const rg = ctx.createRadialGradient(W / 2, 410, 30, W / 2, 410, 340);
    rg.addColorStop(0, accentHex);
    rg.addColorStop(0.55, '#6A5B4F');
    rg.addColorStop(1, '#1C1816');
    ctx.fillStyle = rg;
    ctx.fillRect(96, 108, W - 192, 650);

    ctx.strokeStyle = '#F5E9CE';
    ctx.lineWidth = 4;
    ctx.strokeRect(130, 140, W - 260, 586);
    ctx.fillStyle = '#1E1A17';
  } else {
    ctx.fillStyle = '#F2E7D0';
    ctx.fillRect(0, 0, W, H);
    addSurfaceNoise(ctx, W, H, 0.04, 604, 6);

    ctx.strokeStyle = '#8C1D2F';
    ctx.lineWidth = 6;
    ctx.strokeRect(42, 42, W - 84, H - 84);
    ctx.strokeStyle = 'rgba(140,29,47,0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(64, 64, W - 128, H - 128);

    // Wax crest header emblem
    ctx.fillStyle = '#8C1D2F';
    ctx.beginPath();
    ctx.arc(W - 140, 148, 46, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#D8BA73';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = '#1C1713';
  }

  const headY = docType === 'photo' ? 865 : 175;
  ctx.font = 'bold 46px Georgia, serif';
  ctx.fillText(headline.slice(0, 30), 96, headY);

  ctx.fillStyle = docType === 'blueprint' ? '#38BDF8' : '#8C1D2F';
  ctx.fillRect(96, headY + 26, W - 280, 4);

  ctx.fillStyle = docType === 'blueprint' ? '#E0F2FE' : '#1E1916';
  ctx.font = '34px "Courier New", monospace';

  let cursorY = headY + 95;
  for (const rawLine of bodyLines) {
    const wrapped = wrapTextLines(ctx, rawLine, W - 200);
    for (const ln of wrapped) {
      if (cursorY > H - 110) break;
      ctx.fillText(ln, 96, cursorY);
      cursorY += 54;
    }
    cursorY += 16;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/** Soft radial ambient-occlusion decal for grounded props, vehicles, portals, and landmarks. */
export function createContactShadowTexture(): THREE.CanvasTexture {
  if (!cachedContactShadowCanvas) {
    const size = 128;
    const [c, ctx] = makeCanvas(size, size);
    const half = size / 2;
    const grad = ctx.createRadialGradient(half, half, 4, half, half, half);
    grad.addColorStop(0, 'rgba(0,0,0,0.62)');
    grad.addColorStop(0.5, 'rgba(0,0,0,0.3)');
    grad.addColorStop(0.82, 'rgba(0,0,0,0.08)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    cachedContactShadowCanvas = c;
  }
  const tex = new THREE.CanvasTexture(cachedContactShadowCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Soft radial glow texture for light pools, waterfall mist, and subtle embers. */
export function createSoftGlowTexture(): THREE.CanvasTexture {
  if (!cachedSoftGlowCanvas) {
    const size = 128;
    const [c, ctx] = makeCanvas(size, size);
    const half = size / 2;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, 'rgba(255,255,255,0.92)');
    grad.addColorStop(0.35, 'rgba(255,255,255,0.42)');
    grad.addColorStop(0.75, 'rgba(255,255,255,0.08)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    cachedSoftGlowCanvas = c;
  }
  const tex = new THREE.CanvasTexture(cachedSoftGlowCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Crisp leaf silhouette texture for subtle downwind forest foliage drift. */
export function createLeafTexture(): THREE.CanvasTexture {
  if (!cachedLeafCanvas) {
    const size = 64;
    const [c, ctx] = makeCanvas(size, size);
    ctx.translate(size / 2, size / 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.bezierCurveTo(18, -14, 16, 12, 0, 24);
    ctx.bezierCurveTo(-16, 12, -18, -14, 0, -24);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.lineTo(0, 22);
    ctx.stroke();
    cachedLeafCanvas = c;
  }
  const tex = new THREE.CanvasTexture(cachedLeafCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Thin translucent rain-streak texture for wet outdoor city/colony scenes. */
export function createRainStreakTexture(): THREE.CanvasTexture {
  if (!cachedRainStreakCanvas) {
    const [c, ctx] = makeCanvas(16, 128);
    const grad = ctx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, 'rgba(210,235,255,0)');
    grad.addColorStop(0.45, 'rgba(210,235,255,0.55)');
    grad.addColorStop(0.85, 'rgba(235,248,255,0.85)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(6, 0, 4, 128);
    cachedRainStreakCanvas = c;
  }
  const tex = new THREE.CanvasTexture(cachedRainStreakCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Warms only the selected level's procedural PBR bitmaps in the browser cache
 * before the WebGL scene finishes initializing.
 */
export function prewarmLevelPbrBitmaps(
  opts: {
    floorPattern: Mystery3DFloorPattern;
    floorHex: string;
    wallHex: string;
    accentHex: string;
    biome: MysteryWorldBiome;
    targetSize?: 512 | 1024;
  }
): void {
  if (typeof document === 'undefined') return;
  const size = opts.targetSize ?? 512;
  const f = createProceduralFloorPbr(opts.floorPattern, opts.floorHex, opts.accentHex, 4, 12, 12, size);
  f.map.dispose();
  f.bumpMap.dispose();
  f.roughnessMap.dispose();
  const w = createProceduralWallPbr(opts.wallHex, opts.accentHex, opts.biome, 4, 2, size);
  w.map.dispose();
  w.bumpMap.dispose();
  w.roughnessMap.dispose();
}
