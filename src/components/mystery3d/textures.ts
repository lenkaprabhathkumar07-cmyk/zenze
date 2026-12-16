import * as THREE from 'three';
import type { Mystery3DFloorPattern } from '../../shared/types';

export function createProceduralFloorTexture(
  pattern: Mystery3DFloorPattern,
  baseHex: string,
  accentHex: string,
  maxAnisotropy: number,
  repeatX = 6,
  repeatY = 6
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);

  if (pattern === 'wood') {
    const planks = 8;
    const plankW = 512 / planks;
    for (let i = 0; i < planks; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(i * plankW, 0, plankW - 2, 512);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect((i + 1) * plankW - 2, 0, 2, 512);
      // Wood grain streaks
      ctx.strokeStyle = 'rgba(0,0,0,0.12)';
      ctx.lineWidth = 1.5;
      for (let g = 0; g < 6; g++) {
        ctx.beginPath();
        const gx = i * plankW + 10 + g * 9;
        ctx.moveTo(gx, 0);
        ctx.bezierCurveTo(gx + 4, 170, gx - 4, 340, gx, 512);
        ctx.stroke();
      }
    }
  } else if (pattern === 'marble' || pattern === 'tile') {
    const tiles = 4;
    const tileS = 512 / tiles;
    for (let r = 0; r < tiles; r++) {
      for (let c = 0; c < tiles; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)';
        ctx.fillRect(c * tileS, r * tileS, tileS, tileS);
        ctx.strokeStyle = 'rgba(0,0,0,0.4)';
        ctx.lineWidth = 2;
        ctx.strokeRect(c * tileS, r * tileS, tileS, tileS);
        if (pattern === 'marble') {
          ctx.strokeStyle = 'rgba(255,255,255,0.1)';
          ctx.beginPath();
          ctx.moveTo(c * tileS + 12, r * tileS + 18);
          ctx.quadraticCurveTo(c * tileS + 64, r * tileS + 75, c * tileS + 115, r * tileS + 108);
          ctx.stroke();
        }
      }
    }
  } else if (pattern === 'steel') {
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 2;
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        const x = c * 128;
        const y = r * 128;
        ctx.strokeRect(x + 2, y + 2, 124, 124);
        // Rivets & diamond tread
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        [
          [x + 12, y + 12],
          [x + 116, y + 12],
          [x + 12, y + 116],
          [x + 116, y + 116],
        ].forEach(([rx, ry]) => {
          ctx.beginPath();
          ctx.arc(rx, ry, 3, 0, Math.PI * 2);
          ctx.fill();
        });
      }
    }
  } else {
    // Stone / sandstone courses
    const rows = 6;
    const rowH = 512 / rows;
    for (let r = 0; r < rows; r++) {
      const offset = r % 2 === 0 ? 0 : 64;
      for (let c = -1; c < 5; c++) {
        const x = c * 128 + offset;
        const y = r * rowH;
        ctx.fillStyle = (r + c) % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.08)';
        ctx.fillRect(x, y, 126, rowH - 2);
        ctx.strokeStyle = 'rgba(0,0,0,0.35)';
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y, 126, rowH - 2);
      }
    }
  }

  // Subtle accent border filigree
  ctx.strokeStyle = accentHex;
  ctx.globalAlpha = 0.08;
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, 496, 496);
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

export function createProceduralWallTexture(
  wallHex: string,
  accentHex: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = wallHex;
  ctx.fillRect(0, 0, 512, 512);

  // Architectural wainscot & vertical panelling
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(0, 355, 512, 157);
  ctx.fillStyle = accentHex;
  ctx.globalAlpha = 0.28;
  ctx.fillRect(0, 350, 512, 6);
  ctx.fillRect(0, 14, 512, 5);
  ctx.globalAlpha = 1;

  for (let i = 0; i < 4; i++) {
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 3;
    ctx.strokeRect(i * 128 + 14, 48, 100, 276);
    ctx.strokeStyle = 'rgba(0,0,0,0.3)';
    ctx.strokeRect(i * 128 + 14, 376, 100, 108);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(4, 1);
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

export function createDocumentTexture(
  headline: string,
  bodyLines: string[],
  docType: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;

  if (docType === 'blueprint') {
    ctx.fillStyle = '#0F2A47';
    ctx.fillRect(0, 0, 256, 320);
    ctx.strokeStyle = 'rgba(125,211,252,0.25)';
    for (let x = 0; x < 256; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 320);
      ctx.stroke();
    }
    for (let y = 0; y < 320; y += 24) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
    ctx.fillStyle = '#BAE6FD';
  } else if (docType === 'photo') {
    ctx.fillStyle = '#2B231D';
    ctx.fillRect(0, 0, 256, 320);
    ctx.fillStyle = '#E8DFD1';
    ctx.fillRect(14, 14, 228, 292);
    ctx.fillStyle = '#574B42';
    ctx.fillRect(28, 28, 200, 170);
    ctx.fillStyle = '#D8BA73';
    ctx.beginPath();
    ctx.arc(128, 112, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1C1917';
  } else {
    ctx.fillStyle = '#F3EAD8';
    ctx.fillRect(0, 0, 256, 320);
    ctx.strokeStyle = '#8C1D2F';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, 236, 300);
    ctx.fillStyle = '#1E1B18';
  }

  ctx.font = 'bold 14px Georgia, serif';
  ctx.fillText(headline.slice(0, 26), 24, docType === 'photo' ? 230 : 48);

  ctx.font = '11px monospace';
  bodyLines.slice(0, 5).forEach((line, idx) => {
    ctx.fillText(line.slice(0, 30), 24, (docType === 'photo' ? 255 : 85) + idx * 24);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
