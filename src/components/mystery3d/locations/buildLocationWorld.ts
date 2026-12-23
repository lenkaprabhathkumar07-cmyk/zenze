import * as THREE from 'three';
import type { Mystery3DSceneConfig } from '../../../shared/types';
import {
  createContactShadowTexture,
  createLeafTexture,
  createOrientalRugTexture,
  createRainStreakTexture,
  createSoftGlowTexture,
} from '../textures';

export type LocationWorldQuality = 'low' | 'medium' | 'high';

export interface LocationWorldOptions {
  quality?: LocationWorldQuality;
  onLightning?: () => void;
  onSpark?: (pos: THREE.Vector3) => void;
}

export interface LocationWorldBuildResult {
  group: THREE.Group;
  disposables: Array<{ dispose: () => void }>;
  update: (elapsed: number, dt: number) => void;
  /** Transient sky flash intensity (0..1) driven by distant lightning in stormy outdoor scenes. */
  getStormFlash: () => number;
}

const _fxDummy = new THREE.Object3D();
const _sparkPos = new THREE.Vector3();

function makeSeeded(seed: number) {
  let s = (seed || 1) >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeSkyDome(topHex: string, horizonHex: string, showMoon: boolean): {
  group: THREE.Group;
  disposables: Array<{ dispose: () => void }>;
} {
  const g = new THREE.Group();
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(0.5, 0.5);
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, topHex);
  grad.addColorStop(0.55, horizonHex);
  grad.addColorStop(1, horizonHex);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  // Crisp subtle pin-point stars on dark night skies (zero blurry squares)
  const topCol = new THREE.Color(topHex);
  if (topCol.getHSL({ h: 0, s: 0, l: 0 }).l < 0.25) {
    const rnd = makeSeeded(4421);
    for (let i = 0; i < 180; i++) {
      const sx = rnd() * 1024;
      const sy = rnd() * 235;
      const sr = 0.55 + rnd() * 0.65;
      ctx.fillStyle = `rgba(255,252,240,${0.3 + rnd() * 0.48})`;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(78, 32, 20),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false })
  );
  g.add(dome);

  const disposables: Array<{ dispose: () => void }> = [tex];

  if (showMoon) {
    const moon = new THREE.Mesh(
      new THREE.SphereGeometry(3.2, 24, 20),
      new THREE.MeshBasicMaterial({ color: '#F4F7FF', fog: false })
    );
    moon.position.set(22, 30, -54);
    g.add(moon);
  }

  return { group: g, disposables };
}

function makePineTree(scale = 1, snowCapped = false, rnd = Math.random): THREE.Group {
  const t = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#3B281B', roughness: 0.92, metalness: 0.02 });
  const leafColor = snowCapped ? '#2A4338' : rnd() > 0.5 ? '#1B3623' : '#234229';
  const leafMat = new THREE.MeshStandardMaterial({ color: leafColor, roughness: 0.86, metalness: 0.02 });

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * scale, 0.28 * scale, 3.2 * scale, 7), trunkMat);
  trunk.position.y = 1.6 * scale;
  trunk.castShadow = true;
  t.add(trunk);

  for (let tier = 0; tier < 4; tier++) {
    const r = (1.9 - tier * 0.36) * scale;
    const h = (2.1 - tier * 0.18) * scale;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), leafMat);
    cone.position.y = (2.9 + tier * 1.15) * scale;
    t.add(cone);

    if (snowCapped) {
      const cap = new THREE.Mesh(
        new THREE.ConeGeometry(r * 0.72, h * 0.42, 7),
        new THREE.MeshStandardMaterial({ color: '#DCE7F0', roughness: 0.82 })
      );
      cap.position.y = cone.position.y + h * 0.32;
      t.add(cap);
    }
  }
  return t;
}

function makePalmTree(scale = 1): THREE.Group {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#5E4631', roughness: 0.9 });
  const frondMat = new THREE.MeshStandardMaterial({ color: '#2F5E2B', roughness: 0.78, side: THREE.DoubleSide });
  for (let s = 0; s < 5; s++) {
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * scale * (1 - s * 0.08), 0.22 * scale * (1 - s * 0.08), 1.1 * scale, 7), trunkMat);
    seg.position.set(Math.sin(s * 0.25) * 0.28 * scale, (0.55 + s * 1.0) * scale, 0);
    seg.rotation.z = -0.07 * s;
    g.add(seg);
  }
  const topX = Math.sin(4 * 0.25) * 0.28 * scale;
  const topY = 5.1 * scale;
  for (let f = 0; f < 7; f++) {
    const ang = (f / 7) * Math.PI * 2;
    const frond = new THREE.Mesh(new THREE.PlaneGeometry(0.55 * scale, 2.8 * scale), frondMat);
    frond.position.set(topX + Math.cos(ang) * 1.1 * scale, topY - 0.1 * scale, Math.sin(ang) * 1.1 * scale);
    frond.rotation.y = -ang + Math.PI / 2;
    frond.rotation.x = Math.PI * 0.38;
    g.add(frond);
  }
  return g;
}

function makeDeadTree(scale = 1): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: '#332C28', roughness: 0.95 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * scale, 0.3 * scale, 3.8 * scale, 6), mat);
  trunk.position.y = 1.9 * scale;
  trunk.rotation.z = 0.08;
  g.add(trunk);
  const b1 = new THREE.Mesh(new THREE.CylinderGeometry(0.06 * scale, 0.14 * scale, 2.2 * scale, 5), mat);
  b1.position.set(0.65 * scale, 3.1 * scale, 0.2 * scale);
  b1.rotation.z = -0.85;
  g.add(b1);
  const b2 = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * scale, 0.12 * scale, 1.9 * scale, 5), mat);
  b2.position.set(-0.6 * scale, 3.4 * scale, -0.2 * scale);
  b2.rotation.z = 0.78;
  b2.rotation.y = 0.4;
  g.add(b2);
  return g;
}

function makeLanternPost(accentHex = '#F5C469', height = 2.6): THREE.Group {
  const g = new THREE.Group();
  const ironMat = new THREE.MeshStandardMaterial({ color: '#222428', roughness: 0.45, metalness: 0.82 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 1.5,
    roughness: 0.2,
  });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.28, 8), ironMat);
  base.position.y = 0.14;
  g.add(base);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.065, height, 8), ironMat);
  pole.position.y = height / 2;
  g.add(pole);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.05, 0.05), ironMat);
  arm.position.set(0.2, height - 0.1, 0);
  g.add(arm);
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.24), glassMat);
  lamp.position.set(0.38, height - 0.3, 0);
  g.add(lamp);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.16, 4), ironMat);
  cap.position.set(0.38, height - 0.08, 0);
  cap.rotation.y = Math.PI / 4;
  g.add(cap);
  return g;
}

function makeBoulder(scale = 1, hex = '#4A4E4D'): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.75 * scale, 1),
    new THREE.MeshStandardMaterial({ color: hex, roughness: 0.9, metalness: 0.05 })
  );
  m.scale.set(1.25, 0.72, 1.0);
  m.position.y = 0.35 * scale;
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function makeCompositeCar(
  bodyHex: string,
  variant: 'sedan' | 'van' | 'coupe' = 'sedan',
  shadowTex?: THREE.Texture
): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: bodyHex,
    roughness: 0.24,
    metalness: 0.72,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.4,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#162433',
    roughness: 0.08,
    metalness: 0.88,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.5,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: '#18191C', roughness: 0.88, metalness: 0.05 });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#C5CBD4', roughness: 0.22, metalness: 0.9, envMapIntensity: 1.3 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: '#DCE2EA', roughness: 0.16, metalness: 0.95, envMapIntensity: 1.4 });
  const headMat = new THREE.MeshStandardMaterial({ color: '#FFF6D8', emissive: '#FFE8A3', emissiveIntensity: 0.9, roughness: 0.12 });
  const tailMat = new THREE.MeshStandardMaterial({ color: '#DC2626', emissive: '#991B1B', emissiveIntensity: 0.72, roughness: 0.22 });

  const length = variant === 'van' ? 4.4 : 4.1;
  const width = 1.82;
  const lowerH = variant === 'van' ? 0.88 : 0.62;

  const lower = new THREE.Mesh(new THREE.BoxGeometry(width, lowerH, length), bodyMat);
  lower.position.y = 0.36 + lowerH / 2;
  lower.castShadow = true;
  lower.receiveShadow = true;
  g.add(lower);

  if (variant === 'van') {
    const upper = new THREE.Mesh(new THREE.BoxGeometry(width - 0.06, 0.95, length - 0.25), bodyMat);
    upper.position.set(0, 0.36 + lowerH + 0.45, -0.05);
    upper.castShadow = true;
    g.add(upper);

    const wind = new THREE.Mesh(new THREE.BoxGeometry(width - 0.18, 0.62, 0.08), glassMat);
    wind.position.set(0, 1.56, length / 2 - 0.15);
    g.add(wind);

    // Roof rack bars
    for (const rz of [-1.2, 0, 1.0]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(width - 0.2, 0.06, 0.08), chromeMat);
      bar.position.set(0, 2.22, rz);
      g.add(bar);
    }
  } else {
    const cabH = variant === 'coupe' ? 0.5 : 0.58;
    const cabL = variant === 'coupe' ? 1.85 : 2.1;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(width - 0.22, cabH, cabL), bodyMat);
    cabin.position.set(0, 0.36 + lowerH + cabH / 2 - 0.03, -0.15);
    cabin.castShadow = true;
    g.add(cabin);

    const glassBand = new THREE.Mesh(new THREE.BoxGeometry(width - 0.18, cabH - 0.12, cabL - 0.18), glassMat);
    glassBand.position.set(0, 0.36 + lowerH + cabH / 2 - 0.04, -0.15);
    g.add(glassBand);
  }

  // Front grille & chrome bumper
  const bumperF = new THREE.Mesh(new THREE.BoxGeometry(width + 0.04, 0.2, 0.16), chromeMat);
  bumperF.position.set(0, 0.44, length / 2 + 0.02);
  g.add(bumperF);
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.24, 0.06), new THREE.MeshStandardMaterial({ color: '#1F2227', metalness: 0.7, roughness: 0.5 }));
  grille.position.set(0, 0.68, length / 2 + 0.02);
  g.add(grille);

  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.06), headMat);
    hl.position.set(side * 0.64, 0.72, length / 2 + 0.02);
    g.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.06), tailMat);
    tl.position.set(side * 0.64, 0.74, -length / 2 - 0.02);
    g.add(tl);
    // Side mirror
    const mir = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.1), bodyMat);
    mir.position.set(side * (width / 2 + 0.06), 1.04, 0.55);
    g.add(mir);
  }

  // 4 composite wheels (tire + alloy rim)
  const wheelCoords: Array<[number, number]> = [
    [-width / 2 - 0.02, length * 0.31],
    [width / 2 + 0.02, length * 0.31],
    [-width / 2 - 0.02, -length * 0.31],
    [width / 2 + 0.02, -length * 0.31],
  ];
  for (const [wx, wz] of wheelCoords) {
    const w = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.24, 16), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    w.add(tire);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.26, 12), rimMat);
    rim.rotation.z = Math.PI / 2;
    w.add(rim);
    w.position.set(wx, 0.36, wz);
    g.add(w);
  }

  if (shadowTex) {
    const contact = new THREE.Mesh(
      new THREE.PlaneGeometry(width + 0.9, length + 0.9),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      })
    );
    contact.rotation.x = -Math.PI / 2;
    contact.position.y = 0.025;
    g.add(contact);
  }

  return g;
}

function makeOilDrum(hex: string): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.48, metalness: 0.55 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.88, 16), mat);
  body.position.y = 0.44;
  body.castShadow = true;
  g.add(body);
  for (const ry of [0.28, 0.6]) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.295, 0.018, 6, 18), mat);
    rib.rotation.x = Math.PI / 2;
    rib.position.y = ry;
    g.add(rib);
  }
  return g;
}

function makeToolChest(): THREE.Group {
  const g = new THREE.Group();
  const redMat = new THREE.MeshStandardMaterial({ color: '#B91C1C', roughness: 0.34, metalness: 0.62 });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#D1D5DB', roughness: 0.24, metalness: 0.85 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.96, 0.54), redMat);
  body.position.y = 0.54;
  body.castShadow = true;
  g.add(body);
  for (let i = 0; i < 4; i++) {
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.04, 0.04), trimMat);
    handle.position.set(0, 0.24 + i * 0.2, 0.28);
    g.add(handle);
  }
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.05, 0.57), new THREE.MeshStandardMaterial({ color: '#1F2937', roughness: 0.72 }));
  top.position.y = 1.04;
  g.add(top);
  return g;
}

function makeHeadstone(variant = 0, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: '#64686E', roughness: 0.9, metalness: 0.05 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.75 * scale, 0.18 * scale, 0.36 * scale), mat);
  base.position.y = 0.09 * scale;
  g.add(base);
  if (variant % 3 === 0) {
    // Rounded arch stone
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.58 * scale, 0.88 * scale, 0.16 * scale), mat);
    body.position.y = 0.6 * scale;
    body.castShadow = true;
    g.add(body);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.29 * scale, 0.29 * scale, 0.16 * scale, 12, 1, false, 0, Math.PI), mat);
    cap.rotation.z = Math.PI / 2;
    cap.rotation.y = Math.PI / 2;
    cap.position.y = 1.04 * scale;
    g.add(cap);
  } else if (variant % 3 === 1) {
    // Stone cross
    const vert = new THREE.Mesh(new THREE.BoxGeometry(0.18 * scale, 1.35 * scale, 0.14 * scale), mat);
    vert.position.y = 0.82 * scale;
    vert.castShadow = true;
    g.add(vert);
    const cross = new THREE.Mesh(new THREE.BoxGeometry(0.72 * scale, 0.16 * scale, 0.14 * scale), mat);
    cross.position.y = 1.05 * scale;
    g.add(cross);
  } else {
    // Tall obelisk
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * scale, 0.26 * scale, 1.9 * scale, 4), mat);
    shaft.rotation.y = Math.PI / 4;
    shaft.position.y = 1.12 * scale;
    shaft.castShadow = true;
    g.add(shaft);
  }
  return g;
}

function makeHangingFluorescent(w = 2.6, hex = '#E8F4FF'): THREE.Group {
  const g = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({ color: '#3B3F46', roughness: 0.45, metalness: 0.78 });
  const tubeMat = new THREE.MeshStandardMaterial({
    color: hex,
    emissive: hex,
    emissiveIntensity: 1.85,
    roughness: 0.18,
  });
  const hood = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, 0.34), metalMat);
  g.add(hood);
  for (const dz of [-0.08, 0.08]) {
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, w - 0.16, 8), tubeMat);
    tube.rotation.z = Math.PI / 2;
    tube.position.set(0, -0.05, dz);
    g.add(tube);
  }
  return g;
}

function makePaintingFrame(accentHex: string, seed = 1): THREE.Group {
  const g = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.3, metalness: 0.78 });
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  const bg = ctx.createLinearGradient(0, 0, 0, 192);
  bg.addColorStop(0, seed % 2 === 0 ? '#1C2438' : '#2C1B1E');
  bg.addColorStop(1, seed % 2 === 0 ? '#4B3B2B' : '#120C0D');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 192);
  ctx.fillStyle = seed % 2 === 0 ? '#D8BA73' : '#C2A88B';
  ctx.beginPath();
  ctx.arc(128, 80, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0D0B0C';
  ctx.beginPath();
  ctx.ellipse(128, 168, 56, 62, 0, Math.PI, Math.PI * 2);
  ctx.fill();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.15, 0.08), frameMat);
  g.add(frame);
  const art = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.95), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }));
  art.position.z = 0.045;
  g.add(art);
  return g;
}

function makeBookshelf(w = 2.2, h = 3.2): THREE.Group {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: '#3A2319', roughness: 0.72 });
  const frame = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.42), wood);
  frame.position.y = h / 2;
  frame.castShadow = true;
  g.add(frame);

  const colors = ['#7F1D1D', '#1E3A5F', '#14532D', '#78350F', '#4C1D95', '#713F12'];
  const rnd = makeSeeded(9102 + Math.round(w * 100));
  const shelfCount = Math.max(3, Math.floor(h / 0.62));
  for (let s = 0; s < shelfCount; s++) {
    const sy = 0.35 + s * (h - 0.5) / shelfCount;
    let bx = -w / 2 + 0.14;
    while (bx < w / 2 - 0.18) {
      const bw = 0.06 + rnd() * 0.06;
      const bh = 0.28 + rnd() * 0.14;
      const book = new THREE.Mesh(
        new THREE.BoxGeometry(bw, bh, 0.24),
        new THREE.MeshStandardMaterial({ color: colors[Math.floor(rnd() * colors.length)], roughness: 0.8 })
      );
      book.position.set(bx + bw / 2, sy + bh / 2, 0.14);
      g.add(book);
      bx += bw + 0.015;
    }
  }
  return g;
}

function makeHospitalBed(): THREE.Group {
  const g = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: '#9CA3AF', roughness: 0.32, metalness: 0.82 });
  const sheet = new THREE.MeshStandardMaterial({ color: '#DCE3E8', roughness: 0.88 });
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.12, 2.05), steel);
  frame.position.y = 0.56;
  g.add(frame);
  const matt = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.2, 1.95), sheet);
  matt.position.y = 0.72;
  g.add(matt);
  const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.12, 0.36), new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.9 }));
  pillow.position.set(0, 0.86, -0.7);
  g.add(pillow);
  for (const [lx, lz] of [[-0.48, -0.95], [0.48, -0.95], [-0.48, 0.95], [0.48, 0.95]]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.56, 8), steel);
    leg.position.set(lx, 0.28, lz);
    g.add(leg);
  }
  const head = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.55, 0.06), steel);
  head.position.set(0, 0.82, -1.0);
  g.add(head);
  return g;
}

function makeWoodChair(color = '#4E3124'): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.72 });
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, 0.52), mat);
  seat.position.y = 0.45;
  g.add(seat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.58, 0.07), mat);
  back.position.set(0, 0.74, -0.23);
  g.add(back);
  for (const [lx, lz] of [[-0.22, -0.2], [0.22, -0.2], [-0.22, 0.2], [0.22, 0.2]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.45, 0.05), mat);
    leg.position.set(lx, 0.225, lz);
    g.add(leg);
  }
  return g;
}

function makeTent(color = '#8C4D2D'): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.86, side: THREE.DoubleSide });
  const tent = new THREE.Mesh(new THREE.ConeGeometry(1.45, 1.55, 4), mat);
  tent.rotation.y = Math.PI / 4;
  tent.scale.set(1.0, 1.0, 1.35);
  tent.position.y = 0.77;
  tent.castShadow = true;
  g.add(tent);
  const door = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.95), new THREE.MeshStandardMaterial({ color: '#141312', roughness: 0.95 }));
  door.position.set(0, 0.48, 0.99);
  g.add(door);
  return g;
}

function makeBarrelOrCrate(isCrate = true, hex = '#6E4C2E'): THREE.Mesh {
  const m = new THREE.Mesh(
    isCrate ? new THREE.BoxGeometry(0.85, 0.78, 0.85) : new THREE.CylinderGeometry(0.32, 0.34, 0.86, 12),
    new THREE.MeshStandardMaterial({ color: hex, roughness: 0.85 })
  );
  m.position.y = isCrate ? 0.39 : 0.43;
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function makeSafetyCone(): THREE.Group {
  const g = new THREE.Group();
  const orange = new THREE.MeshStandardMaterial({ color: '#F97316', roughness: 0.55 });
  const white = new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.45 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.05, 0.36), new THREE.MeshStandardMaterial({ color: '#18181B', roughness: 0.9 }));
  base.position.y = 0.025;
  g.add(base);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.55, 10), orange);
  cone.position.y = 0.3;
  g.add(cone);
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.085, 0.1, 10), white);
  stripe.position.y = 0.36;
  g.add(stripe);
  return g;
}

function makeAnimatedWaterTexture(baseHex = '#235E75'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 512);
  const rnd = makeSeeded(8821);
  for (let i = 0; i < 95; i++) {
    const x = rnd() * 256;
    const y = rnd() * 512;
    const h = 40 + rnd() * 90;
    const w = 6 + rnd() * 14;
    const grad = ctx.createLinearGradient(0, y, 0, y + h);
    grad.addColorStop(0, 'rgba(224,247,255,0)');
    grad.addColorStop(0.5, 'rgba(224,247,255,0.65)');
    grad.addColorStop(1, 'rgba(224,247,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildLocationWorld(
  sceneCfg: Mystery3DSceneConfig,
  maxAnisotropy = 8,
  options?: LocationWorldOptions
): LocationWorldBuildResult {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const updaters: Array<(elapsed: number, dt: number) => void> = [];
  const biome = sceneCfg.biome;
  const accent = sceneCfg.theme.accentHex;
  const quality: LocationWorldQuality = options?.quality || 'medium';
  const rnd = makeSeeded((sceneCfg.locationId || 1) * 7919);
  const contactShadowTex = createContactShadowTexture();
  disposables.push(contactShadowTex);
  let stormFlash = 0;

  // ==================== OUTDOOR SKY, MOON & EXTENDED GROUND ====================
  if (sceneCfg.isOutdoor) {
    const sky = makeSkyDome(
      sceneCfg.skyTopHex || '#121E30',
      sceneCfg.skyHorizonHex || '#354F63',
      true
    );
    group.add(sky.group);
    disposables.push(...sky.disposables);

    const outerGroundMat = new THREE.MeshStandardMaterial({
      color: sceneCfg.groundOuterHex || '#283629',
      roughness: 0.92,
      metalness: 0.04,
    });
    const outerGround = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), outerGroundMat);
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.y = -0.02;
    outerGround.receiveShadow = true;
    group.add(outerGround);

    // Distant horizon silhouette ring (mountains/trees/buildings) for true outdoor depth
    const ridgeHex = new THREE.Color(sceneCfg.skyHorizonHex || '#354F63').multiplyScalar(0.55).getStyle();
    const ridgeMat = new THREE.MeshStandardMaterial({ color: ridgeHex, roughness: 0.96, metalness: 0.02 });
    const peakCount = 24;
    for (let i = 0; i < peakCount; i++) {
      const ang = (i / peakCount) * Math.PI * 2;
      const dist = 42 + rnd() * 14;
      const h = biome === 'snow_mountain' || biome === 'mountain_village' ? 18 + rnd() * 16 : 9 + rnd() * 9;
      const peak = new THREE.Mesh(
        biome === 'city_street' || biome === 'colony' || biome === 'construction'
          ? new THREE.BoxGeometry(8 + rnd() * 6, h, 8 + rnd() * 6)
          : new THREE.ConeGeometry(8 + rnd() * 7, h, 6),
        ridgeMat
      );
      peak.position.set(Math.cos(ang) * dist, h / 2 - 1, Math.sin(ang) * dist);
      group.add(peak);
    }
  }

  // ==================== FLAGSHIP #1: ABANDONED MANSION ====================
  if (biome === 'mansion' || biome === 'manor' || biome === 'palazzo') {
    const rugTex = createOrientalRugTexture(accent, maxAnisotropy);
    disposables.push(rugTex);
    const runner = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 10.6),
      new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.92 })
    );
    runner.rotation.x = -Math.PI / 2;
    runner.position.set(0, 0.015, 0);
    runner.receiveShadow = true;
    group.add(runner);

    const vaultRug = new THREE.Mesh(
      new THREE.PlaneGeometry(4.2, 5.2),
      new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.92 })
    );
    vaultRug.rotation.x = -Math.PI / 2;
    vaultRug.position.set(0, 0.015, -11.0);
    group.add(vaultRug);

    // Grand marble pilasters, crown beams & coffers around main hall
    const trimMat = new THREE.MeshStandardMaterial({ color: '#2E1E17', roughness: 0.62 });
    const brassMat = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.25, metalness: 0.85 });
    for (const [px, pz] of [[-5.7, -5.6], [5.7, -5.6], [-5.7, 5.6], [5.7, 5.6], [-1.5, -5.75], [1.5, -5.75]]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.45, 5.0, 0.45), trimMat);
      col.position.set(px, 2.5, pz);
      col.castShadow = true;
      group.add(col);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.16, 0.56), brassMat);
      cap.position.set(px, 4.86, pz);
      group.add(cap);
    }
    // Ceiling timber coffer cross-beams so the mansion ceiling feels grand & sculpted
    for (const bz of [-3.2, 0.0, 3.2]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(11.8, 0.28, 0.34), trimMat);
      beam.position.set(0, 4.86, bz);
      group.add(beam);
    }
    for (const bx of [-3.4, 3.4]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.22, 11.8), trimMat);
      rib.position.set(bx, 4.88, 0);
      group.add(rib);
    }

    // Grand arched windows with moonlit glass & crimson velvet drapes on South/Side walls
    const drapeMat = new THREE.MeshStandardMaterial({ color: '#5E1722', roughness: 0.86 });
    const moonGlassMat = new THREE.MeshStandardMaterial({ color: '#6480A8', emissive: '#263B59', emissiveIntensity: 0.65, roughness: 0.15 });
    for (const side of [-1, 1]) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.9), moonGlassMat);
      win.position.set(side * 5.79, 2.6, 2.2);
      win.rotation.y = -side * Math.PI / 2;
      group.add(win);
      for (const dz of [-1.15, 1.15]) {
        const drape = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.8, 0.5), drapeMat);
        drape.position.set(side * 5.68, 2.3, 2.2 + dz);
        group.add(drape);
      }
      // Framed oil painting on North flank wall
      const art = makePaintingFrame(accent, side > 0 ? 2 : 1);
      art.position.set(side * 3.5, 2.45, -5.78);
      group.add(art);
    }

    // Fireplace mantle on South-West corner wall
    const mantel = new THREE.Group();
    const stone = new THREE.MeshStandardMaterial({ color: '#383330', roughness: 0.84 });
    const mBase = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.35, 0.52), stone);
    mBase.position.y = 0.67;
    mantel.add(mBase);
    const hearth = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.85, 0.25), new THREE.MeshStandardMaterial({ color: '#141110', roughness: 0.96 }));
    hearth.position.set(0, 0.45, 0.16);
    mantel.add(hearth);
    const embers = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.14, 0.18), new THREE.MeshStandardMaterial({ color: '#B45309', emissive: '#EA580C', emissiveIntensity: 0.9 }));
    embers.position.set(0, 0.1, 0.16);
    mantel.add(embers);
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.14, 0.64), trimMat);
    shelf.position.y = 1.4;
    mantel.add(shelf);
    mantel.position.set(-3.4, 0, 5.55);
    mantel.rotation.y = Math.PI;
    group.add(mantel);

    // Ornate Vintage Armchair & Side Table near South-East
    const chair = makeWoodChair('#4C1D24');
    chair.position.set(3.2, 0, 3.8);
    chair.rotation.y = -2.4;
    chair.scale.setScalar(1.22);
    group.add(chair);

    // Wall candle sconces flanking doorway for warm key-popping contrast
    for (const sx of [-1.8, 1.8]) {
      const sc = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), new THREE.MeshStandardMaterial({ color: '#FFE0A3', emissive: '#F59E0B', emissiveIntensity: 1.6 }));
      sc.position.set(sx, 2.35, -5.65);
      group.add(sc);
    }

    // Flanking wooden stair balusters leading up mezzanine facade
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 3.4), trimMat);
      rail.position.set(side * 4.5, 1.35, -13.2);
      rail.rotation.x = -0.35;
      group.add(rail);
    }
  }

  // ==================== FLAGSHIP #2: DENSE DARK FOREST (OUTDOOR) ====================
  else if (biome === 'forest') {
    // Winding dirt clearing trail from Spawn (0, 4.3) straight through North Stone Arch (0, -6)
    const trailMat = new THREE.MeshStandardMaterial({ color: '#4A3F32', roughness: 0.94 });
    const trail = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 22), trailMat);
    trail.rotation.x = -Math.PI / 2;
    trail.position.set(0, 0.015, -4);
    group.add(trail);

    // Wooden Ranger Cabin facade sheltering the NW desk & camp chest
    const cabinWood = new THREE.MeshStandardMaterial({ color: '#4A3321', roughness: 0.88 });
    const cabin = new THREE.Group();
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(4.4, 3.1, 0.25), cabinWood);
    backWall.position.set(0, 1.55, -1.35);
    cabin.add(backWall);
    const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.1, 2.6), cabinWood);
    sideL.position.set(-2.1, 1.55, -0.1);
    cabin.add(sideL);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.22, 3.6), new THREE.MeshStandardMaterial({ color: '#2B241E', roughness: 0.92 }));
    roof.position.set(0, 3.3, 0.05);
    roof.rotation.x = 0.22;
    cabin.add(roof);
    const postR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.0, 0.18), cabinWood);
    postR.position.set(2.1, 1.5, 1.0);
    cabin.add(postR);
    cabin.position.set(-4.3, 0, -4.4);
    group.add(cabin);

    // Reflective Forest Stream running along East clearing + Wooden Footbridge
    const streamMat = new THREE.MeshStandardMaterial({ color: '#1F4B5C', roughness: 0.18, metalness: 0.55 });
    const stream = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 38), streamMat);
    stream.rotation.x = -Math.PI / 2;
    stream.position.set(7.6, 0.02, -4);
    group.add(stream);

    // Wooden plank footbridge crossing stream (aesthetic leading line)
    for (let p = 0; p < 8; p++) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 1.9), cabinWood);
      plank.position.set(6.2 + p * 0.42, 0.14 + Math.sin((p / 7) * Math.PI) * 0.12, -2.5);
      group.add(plank);
    }

    // Ancient Overgrown Stone Ruin Archway framing North Vault clearing (replaces indoor wall)
    const ruinStone = new THREE.MeshStandardMaterial({ color: '#525852', roughness: 0.9 });
    for (const sx of [-2.0, 2.0]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.05, 4.1, 1.05), ruinStone);
      pillar.position.set(sx, 2.05, -6.0);
      pillar.castShadow = true;
      group.add(pillar);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.9, 1.15), ruinStone);
    lintel.position.set(0, 4.25, -6.0);
    group.add(lintel);

    // Warm trail lantern posts framing sightlines so keys & clues pop unmistakably
    const lanternPositions: Array<[number, number]> = [
      [-1.85, 2.5], [1.85, 2.5], [-1.85, -3.5], [1.85, -3.5], [-2.2, -9.8], [2.2, -9.8],
    ];
    for (const [lx, lz] of lanternPositions) {
      const lp = makeLanternPost('#F5C469', 2.45);
      lp.position.set(lx, 0, lz);
      group.add(lp);
    }

    // Fallen hollow log + mossy boulder outcrops inside clearing edges
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 3.4, 8), new THREE.MeshStandardMaterial({ color: '#3E2B1E', roughness: 0.95 }));
    log.rotation.z = Math.PI / 2;
    log.rotation.y = 0.35;
    log.position.set(3.2, 0.28, 4.9);
    group.add(log);

    for (const [bx, bz, bs] of [[-5.6, 2.8, 1.15], [5.2, -1.6, 0.9], [-4.8, -11.5, 1.3], [4.9, -12.2, 1.2], [-3.8, 5.4, 0.85]]) {
      const rock = makeBoulder(bs, '#4A524C');
      rock.position.x = bx;
      rock.position.z = bz;
      group.add(rock);
    }

    // Dense layered pine forest encircling the entire outdoor clearing & trail
    for (let i = 0; i < 64; i++) {
      const ang = (i / 64) * Math.PI * 2 + (rnd() - 0.5) * 0.08;
      const dist = 10.5 + rnd() * 14.0;
      const tx = Math.cos(ang) * dist;
      const tz = Math.sin(ang) * dist - 4.5;
      if (Math.abs(tx) < 6.8 && tz > -16.8 && tz < 6.8) continue;
      const pine = makePineTree(0.9 + rnd() * 0.65, false, rnd);
      pine.position.set(tx, 0, tz);
      group.add(pine);
    }
    // Foreground perimeter framing pines just outside playable edge (animated wind sway)
    const edgePines: Array<[number, number, number]> = [
      [-6.9, 5.0, 1.1], [-7.2, 0.6, 1.25], [-7.0, -4.2, 1.05], [-6.6, -10.5, 1.35],
      [6.4, 4.8, 1.05], [6.6, -6.5, 1.2], [6.4, -13.0, 1.15],
      [-3.5, -17.4, 1.3], [0, -18.2, 1.4], [3.6, -17.3, 1.2],
    ];
    const swayTrees: Array<{ obj: THREE.Group; phase: number; amp: number }> = [];
    for (let i = 0; i < edgePines.length; i++) {
      const [px, pz, ps] = edgePines[i];
      const p = makePineTree(ps, false, rnd);
      p.position.set(px, 0, pz);
      group.add(p);
      swayTrees.push({ obj: p, phase: i * 1.13, amp: 0.018 + (i % 3) * 0.008 });
    }

    // Subtle angled dappled sunlight shafts (hidden on Low)
    if (quality !== 'low') {
      const shaftMat = new THREE.MeshBasicMaterial({
        color: '#FFF2C2',
        transparent: true,
        opacity: 0.045,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const shaftGeo = new THREE.CylinderGeometry(0.45, 2.2, 11.5, 10, 1, true);
      disposables.push(shaftGeo, shaftMat);
      for (const [sx, sz] of [[-1.6, 0.8], [1.9, -4.2], [-0.4, -11.4]]) {
        const shaft = new THREE.Mesh(shaftGeo, shaftMat);
        shaft.position.set(sx, 5.2, sz);
        shaft.rotation.z = -0.26;
        shaft.rotation.x = 0.14;
        group.add(shaft);
      }
    }

    // Restrained downwind drifting forest leaves (purposeful foliage motion — zero random dot soup)
    const leafCount = quality === 'high' ? 18 : quality === 'medium' ? 10 : 0;
    let leafMesh: THREE.InstancedMesh | null = null;
    const leafData: Array<{ x: number; y: number; z: number; spd: number; phase: number; spin: number; scale: number }> = [];
    if (leafCount > 0) {
      const leafTex = createLeafTexture();
      const leafGeo = new THREE.PlaneGeometry(0.18, 0.22);
      const leafMat = new THREE.MeshBasicMaterial({
        map: leafTex,
        color: '#9FB86A',
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      disposables.push(leafTex, leafGeo, leafMat);
      leafMesh = new THREE.InstancedMesh(leafGeo, leafMat, leafCount);
      leafMesh.frustumCulled = false;
      for (let i = 0; i < leafCount; i++) {
        leafData.push({
          x: (rnd() - 0.5) * 14,
          y: 0.8 + rnd() * 5.2,
          z: -12 + rnd() * 18,
          spd: 0.45 + rnd() * 0.4,
          phase: rnd() * Math.PI * 2,
          spin: 0.8 + rnd() * 1.4,
          scale: 0.75 + rnd() * 0.55,
        });
      }
      group.add(leafMesh);
    }

    updaters.push((elapsed, dt) => {
      for (let i = 0; i < swayTrees.length; i++) {
        const t = swayTrees[i];
        t.obj.rotation.z = Math.sin(elapsed * 0.95 + t.phase) * t.amp;
        t.obj.rotation.x = Math.cos(elapsed * 0.72 + t.phase) * t.amp * 0.55;
      }
      if (leafMesh) {
        for (let i = 0; i < leafData.length; i++) {
          const ld = leafData[i];
          ld.x += dt * (0.48 + Math.sin(elapsed * 0.8 + ld.phase) * 0.22);
          ld.y -= dt * ld.spd * 0.55;
          ld.z += dt * 0.16;
          if (ld.y < 0.08 || ld.x > 8.5) {
            ld.y = 4.6 + (i % 3) * 0.75;
            ld.x = -8.0;
            ld.z = -12 + ((i * 3.1) % 17);
          }
          _fxDummy.position.set(ld.x, ld.y, ld.z);
          _fxDummy.rotation.set(
            Math.sin(elapsed * ld.spin + ld.phase) * 0.8,
            elapsed * ld.spin * 0.7 + ld.phase,
            Math.cos(elapsed * ld.spin * 0.9 + ld.phase) * 0.65
          );
          _fxDummy.scale.setScalar(ld.scale);
          _fxDummy.updateMatrix();
          leafMesh.setMatrixAt(i, _fxDummy.matrix);
        }
        leafMesh.instanceMatrix.needsUpdate = true;
      }
    });
  }

  // ==================== FLAGSHIP #3: MASSIVE VEHICLE GARAGE ====================
  else if (biome === 'garage') {
    const steelMat = new THREE.MeshStandardMaterial({ color: '#2B3038', roughness: 0.42, metalness: 0.78 });
    const yellowStripe = new THREE.MeshStandardMaterial({ color: '#EAB308', roughness: 0.75 });

    // Overhead exposed steel ceiling trusses & ducts
    for (const tz of [-4.2, -0.5, 3.2, -9.2, -13.2]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(tz < -6 ? 9.8 : 11.8, 0.28, 0.28), steelMat);
      beam.position.set(0, 5.35, tz);
      group.add(beam);
    }
    // Crisp glowing fluorescent bay shop lights + overhead light-pool sheen
    const poolGlowTex = createSoftGlowTexture();
    disposables.push(poolGlowTex);
    const floorPoolMat = new THREE.MeshBasicMaterial({
      map: poolGlowTex,
      color: '#DCEEFF',
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const floorPoolGeo = new THREE.PlaneGeometry(5.6, 5.6);
    disposables.push(floorPoolMat, floorPoolGeo);
    for (const [fx, fz] of [[-2.6, 0.5], [2.6, 0.5], [-2.2, -11.0], [2.2, -11.0]]) {
      const fl = makeHangingFluorescent(2.8, '#F2F8FF');
      fl.position.set(fx, 4.85, fz);
      group.add(fl);
      const sheen = new THREE.Mesh(floorPoolGeo, floorPoolMat);
      sheen.rotation.x = -Math.PI / 2;
      sheen.position.set(fx, 0.018, fz);
      group.add(sheen);
    }

    // Yellow painted service bay floor markings
    for (const bx of [-3.3, 3.3]) {
      const line = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 7.6), yellowStripe);
      line.rotation.x = -Math.PI / 2;
      line.position.set(bx, 0.015, 0.6);
      group.add(line);
    }

    // 1. Charcoal Muscle Sedan clearly framed on the East bay from spawn view
    const sedan = makeCompositeCar('#323A45', 'sedan', contactShadowTex);
    sedan.position.set(3.45, 0, -0.35);
    sedan.rotation.y = -Math.PI * 0.72;
    sedan.scale.setScalar(0.82);
    group.add(sedan);

    // 2. Two-Post Hydraulic Lift holding a Crimson Vintage Coupe clearly visible on West bay
    const liftGroup = new THREE.Group();
    const postMat = new THREE.MeshStandardMaterial({ color: '#2563EB', roughness: 0.36, metalness: 0.72 });
    for (const sx of [-1.25, 1.25]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.4, 0.24), postMat);
      post.position.set(sx, 1.7, 0);
      liftGroup.add(post);
      const pad = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.1, 1.2), steelMat);
      pad.position.set(sx * 0.75, 0.9, 0);
      liftGroup.add(pad);
    }
    const coupe = makeCompositeCar('#B91C1C', 'coupe', contactShadowTex);
    coupe.position.y = 0.92;
    coupe.scale.setScalar(0.8);
    liftGroup.add(coupe);
    liftGroup.position.set(-3.75, 0, -0.35);
    liftGroup.rotation.y = Math.PI * 0.68;
    liftGroup.scale.setScalar(0.76);
    group.add(liftGroup);

    // 3. Weathered White Utility Van inside the North Vault bay
    const van = makeCompositeCar('#CFD5DC', 'van', contactShadowTex);
    van.position.set(-3.1, 0, -12.2);
    van.rotation.y = 0.35;
    van.scale.setScalar(0.8);
    group.add(van);

    // Massive Corrugated Roll-Up Shutter Doors on both side walls
    const shutterMat = new THREE.MeshStandardMaterial({ color: '#64748B', roughness: 0.5, metalness: 0.72 });
    for (const side of [-1, 1]) {
      const sh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 3.6, 3.8), shutterMat);
      sh.position.set(side * 5.75, 1.8, -0.4);
      group.add(sh);
      const warn = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.2, 3.8), yellowStripe);
      warn.position.set(side * 5.75, 3.7, -0.4);
      group.add(warn);
    }

    // Rolling Red Tool Chest, Stacked Spare Tires, Oil Drums & Safety Cones
    const chest = makeToolChest();
    chest.position.set(2.3, 0, -4.9);
    group.add(chest);

    const drum1 = makeOilDrum('#1D4ED8');
    drum1.position.set(-2.35, 0, -4.95);
    group.add(drum1);
    const drum2 = makeOilDrum('#D97706');
    drum2.position.set(-1.72, 0, -4.95);
    group.add(drum2);

    const tireMat = new THREE.MeshStandardMaterial({ color: '#1A1C20', roughness: 0.9 });
    for (let t = 0; t < 3; t++) {
      const tire = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.14, 10, 18), tireMat);
      tire.rotation.x = Math.PI / 2;
      tire.position.set(4.1, 0.14 + t * 0.24, -13.6);
      group.add(tire);
    }

    for (const [cx, cz] of [[-1.65, -3.9], [1.65, -3.9], [1.75, 4.4]]) {
      const cone = makeSafetyCone();
      cone.position.set(cx, 0, cz);
      group.add(cone);
    }
  }

  // ==================== ISOLATED WATERFALL & DAM (OUTDOOR + ANIMATED WATER) ====================
  else if (biome === 'waterfall' || biome === 'dam') {
    const isDam = biome === 'dam';
    const waterTex = makeAnimatedWaterTexture(isDam ? '#3A6F87' : '#266E85');
    disposables.push(waterTex);

    const cliffMat = new THREE.MeshStandardMaterial({ color: isDam ? '#5B626A' : '#404A4F', roughness: 0.88 });
    const cliff = new THREE.Mesh(new THREE.BoxGeometry(22, 16, 4.2), cliffMat);
    cliff.position.set(0, 7.5, -18.5);
    group.add(cliff);

    const fallMat = new THREE.MeshStandardMaterial({
      map: waterTex,
      color: '#D8F6FF',
      emissive: '#38BDF8',
      emissiveIntensity: 0.28,
      transparent: true,
      opacity: 0.88,
      roughness: 0.18,
    });
    const fall = new THREE.Mesh(new THREE.PlaneGeometry(isDam ? 10 : 6.4, 14), fallMat);
    fall.position.set(0, 6.8, -16.25);
    group.add(fall);

    const poolMat = new THREE.MeshPhysicalMaterial({
      color: '#1A5268',
      roughness: 0.08,
      metalness: 0.55,
      clearcoat: 0.9,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.4,
    });
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(36, 12), poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(0, 0.02, -17.5);
    group.add(pool);

    // Purposeful waterfall impact splash foam & rising mist anchored strictly at pool impact line
    const mistTex = createSoftGlowTexture();
    disposables.push(mistTex);
    const splashRingMat = new THREE.MeshBasicMaterial({
      color: '#E0F7FF',
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const splashRing = new THREE.Mesh(new THREE.RingGeometry(1.4, isDam ? 5.6 : 3.8, 28), splashRingMat);
    splashRing.rotation.x = -Math.PI / 2;
    splashRing.position.set(0, 0.05, -16.1);
    group.add(splashRing);

    const mistPlanes: Array<{ mesh: THREE.Mesh; baseX: number; phase: number }> = [];
    const mistMat = new THREE.MeshBasicMaterial({
      map: mistTex,
      color: '#DDF6FF',
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mistGeo = new THREE.PlaneGeometry(3.8, 2.4);
    disposables.push(mistMat, mistGeo);
    const mistCount = quality === 'low' ? 2 : 5;
    for (let i = 0; i < mistCount; i++) {
      const m = new THREE.Mesh(mistGeo, mistMat);
      const bx = (i - (mistCount - 1) / 2) * (isDam ? 2.1 : 1.3);
      m.position.set(bx, 1.0, -15.75);
      group.add(m);
      mistPlanes.push({ mesh: m, baseX: bx, phase: i * 1.37 });
    }

    updaters.push((elapsed, dt) => {
      waterTex.offset.y += dt * (isDam ? 1.9 : 1.45);
      const pulse = 0.94 + Math.sin(elapsed * 4.2) * 0.08;
      splashRing.scale.set(pulse, pulse, 1);
      splashRingMat.opacity = 0.34 + Math.sin(elapsed * 3.1) * 0.1;
      for (let i = 0; i < mistPlanes.length; i++) {
        const mp = mistPlanes[i];
        mp.mesh.position.y = 0.9 + ((elapsed * 0.75 + mp.phase) % 1.4);
        mp.mesh.position.x = mp.baseX + Math.sin(elapsed * 1.2 + mp.phase) * 0.25;
        mp.mesh.scale.setScalar(0.85 + Math.sin(elapsed * 1.6 + mp.phase) * 0.22);
      }
    });

    if (!isDam) {
      for (const [bx, bz, bs] of [[-5.6, -2, 1.3], [5.8, -1, 1.4], [-5.2, -11, 1.5], [5.5, -11, 1.4]]) {
        const b = makeBoulder(bs, '#4A5759');
        b.position.x = bx; b.position.z = bz;
        group.add(b);
      }
      for (let i = 0; i < 28; i++) {
        const ang = (i / 28) * Math.PI * 1.4 - Math.PI * 0.2;
        const p = makePineTree(1.0 + rnd() * 0.5, false, rnd);
        p.position.set(Math.cos(ang) * 14, 0, Math.sin(ang) * 12 + 2);
        group.add(p);
      }
    } else {
      for (const gx of [-4.5, 4.5]) {
        const gantry = new THREE.Mesh(new THREE.BoxGeometry(0.6, 5.2, 0.6), new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.78, roughness: 0.4 }));
        gantry.position.set(gx, 2.6, -6);
        group.add(gantry);
      }
    }
    for (const [lx, lz] of [[-1.9, 2.2], [1.9, 2.2], [-1.9, -4.5], [1.9, -4.5]]) {
      const lp = makeLanternPost('#A5F3FC', 2.4);
      lp.position.set(lx, 0, lz);
      group.add(lp);
    }
  }

  // ==================== GRAVEYARD (OUTDOOR + HEADSTONES + CRYPT) ====================
  else if (biome === 'graveyard') {
    const ironMat = new THREE.MeshStandardMaterial({ color: '#1F2229', roughness: 0.5, metalness: 0.85 });
    for (let x = -7.5; x <= 7.5; x += 0.9) {
      if (Math.abs(x) < 1.6) continue;
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.2, 6), ironMat);
      bar.position.set(x, 1.1, 6.2);
      group.add(bar);
    }
    const stoneCoords: Array<[number, number]> = [
      [-3.5, 2.8], [-2.5, 0.8], [-4.4, -1.2], [3.4, 2.6], [2.4, 0.4], [4.5, -1.0],
      [-3.4, -9.8], [3.4, -9.8], [-3.8, -13.0], [3.8, -13.0],
    ];
    stoneCoords.forEach(([sx, sz], i) => {
      const hs = makeHeadstone(i, 0.95 + (i % 3) * 0.14);
      hs.position.set(sx, 0, sz);
      hs.rotation.y = (rnd() - 0.5) * 0.3;
      hs.rotation.z = (rnd() - 0.5) * 0.08;
      group.add(hs);
    });
    for (const [tx, tz] of [[-7.2, 3.2], [7.2, 2.4], [-7.5, -6.5], [7.4, -8.0]]) {
      const dt = makeDeadTree(1.25);
      dt.position.set(tx, 0, tz);
      group.add(dt);
    }
    for (const [lx, lz] of [[-1.9, 2.4], [1.9, 2.4], [-2.0, -5.0], [2.0, -5.0]]) {
      const lp = makeLanternPost('#FDE68A', 2.4);
      lp.position.set(lx, 0, lz);
      group.add(lp);
    }
    // Symmetric stone crypt portal archway & molded cornice lintel at North Vault
    const cryptMat = new THREE.MeshStandardMaterial({ color: '#4A4E57', roughness: 0.88 });
    const cryptTrim = new THREE.MeshStandardMaterial({ color: '#646A75', roughness: 0.8 });
    for (const sx of [-2.05, 2.05]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(1.05, 3.7, 1.05), cryptMat);
      p.position.set(sx, 1.85, -6);
      group.add(p);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.22, 1.22), cryptTrim);
      cap.position.set(sx, 3.7, -6);
      group.add(cap);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.65, 1.15), cryptMat);
    lintel.position.set(0, 4.05, -6);
    group.add(lintel);
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.22, 1.3), cryptTrim);
    cornice.position.set(0, 4.46, -6);
    group.add(cornice);
    const peakShape = new THREE.Shape();
    peakShape.moveTo(-2.75, 0);
    peakShape.lineTo(2.75, 0);
    peakShape.lineTo(0, 1.15);
    peakShape.closePath();
    const gable = new THREE.Mesh(
      new THREE.ExtrudeGeometry(peakShape, { depth: 1.0, bevelEnabled: false }),
      cryptMat
    );
    gable.position.set(0, 4.55, -6.5);
    group.add(gable);

    // Subtle occasional distant lightning flash + thunder callback (no harsh strobing)
    let nextLightningAt = 11.5 + rnd() * 6.5;
    let lightningAge = -1;
    updaters.push((elapsed, dt) => {
      if (elapsed >= nextLightningAt && lightningAge < 0) {
        lightningAge = 0;
        nextLightningAt = elapsed + 14.5 + Math.random() * 9;
        options?.onLightning?.();
      }
      if (lightningAge >= 0) {
        lightningAge += dt;
        if (lightningAge < 0.12) {
          stormFlash = 0.85;
        } else if (lightningAge < 0.22) {
          stormFlash = 0.15;
        } else if (lightningAge < 0.34) {
          stormFlash = 0.55;
        } else if (lightningAge < 0.72) {
          stormFlash = 0.55 * (1 - (lightningAge - 0.34) / 0.38);
        } else {
          stormFlash = 0;
          lightningAge = -1;
        }
      }
    });
  }

  // ==================== OTHER NATURE OUTDOOR (JUNGLE, SNOW, DESERT, SWAMP, CAMP, VILLAGE, ISLAND) ====================
  else if (
    biome === 'jungle' || biome === 'snow_mountain' || biome === 'desert_town' ||
    biome === 'swamp' || biome === 'campground' || biome === 'mountain_village' || biome === 'island'
  ) {
    if (biome === 'swamp' || biome === 'island') {
      const wMat = new THREE.MeshStandardMaterial({
        color: biome === 'island' ? '#1E7394' : '#263B32',
        roughness: 0.16,
        metalness: 0.58,
      });
      const water = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), wMat);
      water.rotation.x = -Math.PI / 2;
      water.position.y = biome === 'island' ? -0.18 : 0.01;
      group.add(water);
      if (biome === 'swamp') {
        const board = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.14, 24), new THREE.MeshStandardMaterial({ color: '#543F2C', roughness: 0.9 }));
        board.position.set(0, 0.08, -4);
        group.add(board);
      }
    }
    if (biome === 'campground') {
      const t1 = makeTent('#9A4B2A'); t1.position.set(-3.4, 0, 2.2); t1.rotation.y = 0.8; group.add(t1);
      const t2 = makeTent('#2F5B4A'); t2.position.set(3.4, 0, 2.4); t2.rotation.y = -0.9; group.add(t2);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.65, 0.14, 8, 12), new THREE.MeshStandardMaterial({ color: '#52525B', roughness: 0.9 }));
      ring.rotation.x = Math.PI / 2; ring.position.set(0, 0.08, 1.0); group.add(ring);
      const fire = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.52, 6), new THREE.MeshStandardMaterial({ color: '#FB923C', emissive: '#EA580C', emissiveIntensity: 1.85 }));
      fire.position.set(0, 0.28, 1.0); group.add(fire);
      updaters.push((elapsed) => {
        const s = 0.92 + Math.sin(elapsed * 9.5) * 0.08 + Math.sin(elapsed * 16.3) * 0.05;
        fire.scale.set(1, s, 1);
      });
    }
    if (biome === 'desert_town') {
      const wood = new THREE.MeshStandardMaterial({ color: '#6E5034', roughness: 0.9 });
      for (const side of [-1, 1]) {
        const facade = new THREE.Mesh(new THREE.BoxGeometry(0.6, 4.8, 10), wood);
        facade.position.set(side * 7.2, 2.4, 0);
        group.add(facade);
      }
      const b1 = makeBarrelOrCrate(false, '#5C3D24'); b1.position.set(3.5, 0, 3.6); group.add(b1);
      const cactMat = new THREE.MeshStandardMaterial({ color: '#3E6B3C', roughness: 0.86 });
      for (const [cx, cz] of [[-7.2, 6.2], [7.5, -5.8], [-8.0, -9.5]]) {
        const c = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 2.8, 8), cactMat);
        c.position.set(cx, 1.4, cz);
        group.add(c);
      }
    }
    if (biome === 'mountain_village') {
      const wall = new THREE.MeshStandardMaterial({ color: '#52463A', roughness: 0.9 });
      const roof = new THREE.MeshStandardMaterial({ color: '#2B2B2E', roughness: 0.88 });
      for (const side of [-1, 1]) {
        const hut = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.2, 5.2), wall);
        hut.position.set(side * 8.4, 1.6, -1);
        group.add(hut);
        const r = new THREE.Mesh(new THREE.ConeGeometry(3.8, 1.8, 4), roof);
        r.rotation.y = Math.PI / 4; r.position.set(side * 8.4, 4.1, -1);
        group.add(r);
      }
    }

    const count = 34;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const dist = 10.5 + rnd() * 12;
      const tx = Math.cos(ang) * dist;
      const tz = Math.sin(ang) * dist - 4;
      if (Math.abs(tx) < 6.5 && tz > -16.5 && tz < 6.5) continue;
      const prop =
        biome === 'jungle' || biome === 'island'
          ? makePalmTree(0.95 + rnd() * 0.45)
          : biome === 'snow_mountain'
            ? makePineTree(1.0 + rnd() * 0.55, true, rnd)
            : biome === 'swamp'
              ? makeDeadTree(1.1 + rnd() * 0.4)
              : biome === 'desert_town'
                ? makeBoulder(1.2 + rnd() * 0.8, '#8C6C4A')
                : makePineTree(0.95 + rnd() * 0.5, false, rnd);
      prop.position.set(tx, 0, tz);
      group.add(prop);
    }
    for (const [lx, lz] of [[-1.9, 2.2], [1.9, 2.2], [-1.9, -4.5], [1.9, -4.5]]) {
      const lp = makeLanternPost(accent, 2.45);
      lp.position.set(lx, 0, lz);
      group.add(lp);
    }
  }

  // ==================== URBAN OUTDOOR (CITY STREET, CONSTRUCTION, COLONY, MILITARY) ====================
  else if (biome === 'city_street' || biome === 'construction' || biome === 'colony' || biome === 'military_base') {
    if (biome === 'city_street') {
      const stripeMat = new THREE.MeshStandardMaterial({ color: '#EAB308', roughness: 0.8 });
      for (let z = 4; z >= -14; z -= 3) {
        const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 1.4), stripeMat);
        dash.rotation.x = -Math.PI / 2;
        dash.position.set(0, 0.02, z);
        group.add(dash);
      }
      const car = makeCompositeCar('#3B4252', 'sedan', contactShadowTex);
      car.position.set(3.5, 0, 2.4);
      car.rotation.y = 0.08;
      car.scale.setScalar(0.84);
      group.add(car);

      // Wet-road specular reflection puddles & warm streetlight ground pools
      const puddleMat = new THREE.MeshPhysicalMaterial({
        color: '#111827',
        roughness: 0.05,
        metalness: 0.72,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        transparent: true,
        opacity: 0.52,
      });
      const puddleGeo = new THREE.CircleGeometry(1.4, 18);
      disposables.push(puddleMat, puddleGeo);
      for (const [px, pz, sx, sz] of [[-1.6, 1.5, 1.3, 0.8], [1.4, -3.2, 1.6, 1.0], [-0.8, -8.5, 1.2, 0.9]]) {
        const pud = new THREE.Mesh(puddleGeo, puddleMat);
        pud.rotation.x = -Math.PI / 2;
        pud.scale.set(sx, sz, 1);
        pud.position.set(px, 0.018, pz);
        group.add(pud);
      }
    }
    if (biome === 'construction') {
      const scaffoldMat = new THREE.MeshStandardMaterial({ color: '#D97706', metalness: 0.65, roughness: 0.48 });
      for (const side of [-1, 1]) {
        for (const z of [-2, 2]) {
          const p = new THREE.Mesh(new THREE.BoxGeometry(0.12, 6.2, 0.12), scaffoldMat);
          p.position.set(side * 6.2, 3.1, z);
          group.add(p);
        }
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 4.2), scaffoldMat);
        bar.position.set(side * 6.2, 3.0, 0);
        group.add(bar);
      }
      for (const [cx, cz] of [[-2.0, -3.5], [2.0, -3.5], [2.2, 3.8]]) {
        const cone = makeSafetyCone(); cone.position.set(cx, 0, cz); group.add(cone);
      }
    }
    if (biome === 'military_base') {
      const bagMat = new THREE.MeshStandardMaterial({ color: '#8A8168', roughness: 0.94 });
      for (const bx of [-3.2, -2.5, 2.5, 3.2]) {
        const bag = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.45, 0.42), bagMat);
        bag.position.set(bx, 0.22, -4.8);
        group.add(bag);
      }
      const van = makeCompositeCar('#4B5546', 'van', contactShadowTex);
      van.position.set(-3.4, 0, 2.4);
      van.scale.setScalar(0.78);
      group.add(van);
    }
    // Surrounding building silhouettes along street sides
    const bMat = new THREE.MeshStandardMaterial({ color: sceneCfg.theme.wallHex, roughness: 0.85 });
    for (const side of [-1, 1]) {
      for (let z = -14; z <= 4; z += 6) {
        const bh = biome === 'military_base' ? 5.2 : 9.5 + rnd() * 5;
        const bldg = new THREE.Mesh(new THREE.BoxGeometry(5.5, bh, 5.2), bMat);
        bldg.position.set(side * 9.5, bh / 2, z);
        group.add(bldg);
      }
    }
    const streetPoolTex = createSoftGlowTexture();
    const streetPoolMat = new THREE.MeshBasicMaterial({
      map: streetPoolTex,
      color: '#FFE3A8',
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const streetPoolGeo = new THREE.PlaneGeometry(5.2, 5.2);
    disposables.push(streetPoolTex, streetPoolMat, streetPoolGeo);
    for (const [lx, lz] of [[-3.8, 3.6], [3.8, 3.6], [-3.8, -5.2], [3.8, -5.2]]) {
      const lp = makeLanternPost('#FFE8B5', 4.1);
      lp.position.set(lx, 0, lz);
      group.add(lp);
      const glow = new THREE.Mesh(streetPoolGeo, streetPoolMat);
      glow.rotation.x = -Math.PI / 2;
      glow.position.set(lx, 0.022, lz);
      group.add(glow);
    }

    // Angled directional rain streaks on city_street & colony (medium/high quality)
    if ((biome === 'city_street' || biome === 'colony') && quality !== 'low') {
      const rainCount = quality === 'high' ? 88 : 48;
      const rainTex = createRainStreakTexture();
      const rainGeo = new THREE.PlaneGeometry(0.032, 0.92);
      const rainMat = new THREE.MeshBasicMaterial({
        map: rainTex,
        color: '#CFE8FF',
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      disposables.push(rainTex, rainGeo, rainMat);
      const rainMesh = new THREE.InstancedMesh(rainGeo, rainMat, rainCount);
      rainMesh.frustumCulled = false;
      const drops: Array<{ x: number; y: number; z: number; spd: number }> = [];
      for (let i = 0; i < rainCount; i++) {
        drops.push({
          x: (rnd() - 0.5) * 18,
          y: rnd() * 12,
          z: -15 + rnd() * 24,
          spd: 11.5 + rnd() * 4.5,
        });
      }
      group.add(rainMesh);
      updaters.push((_elapsed, dt) => {
        for (let i = 0; i < drops.length; i++) {
          const d = drops[i];
          d.y -= d.spd * dt;
          d.x -= dt * 1.15;
          if (d.y < 0.1) {
            d.y = 11 + (i % 4) * 0.5;
            d.x = (i % 9) * 2.0 - 8;
          }
          _fxDummy.position.set(d.x, d.y, d.z);
          _fxDummy.rotation.set(0, 0, -0.09);
          _fxDummy.scale.setScalar(1);
          _fxDummy.updateMatrix();
          rainMesh.setMatrixAt(i, _fxDummy.matrix);
        }
        rainMesh.instanceMatrix.needsUpdate = true;
      });
    }
  }

  // ==================== SHIP & LIGHTHOUSE (OUTDOOR OCEAN) ====================
  else if (biome === 'ship' || biome === 'lighthouse') {
    const sea = new THREE.Mesh(
      new THREE.PlaneGeometry(160, 160),
      new THREE.MeshStandardMaterial({ color: '#143248', roughness: 0.16, metalness: 0.65 })
    );
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = -0.35;
    group.add(sea);

    if (biome === 'ship') {
      const railMat = new THREE.MeshStandardMaterial({ color: '#CBD5E1', metalness: 0.72, roughness: 0.4 });
      for (const side of [-1, 1]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.05, 22), railMat);
        rail.position.set(side * 5.9, 0.55, -5);
        group.add(rail);
      }
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 12, 10), new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.6, roughness: 0.55 }));
      mast.position.set(-4.2, 6, 3.8);
      group.add(mast);
    } else {
      const beam = new THREE.Mesh(
        new THREE.ConeGeometry(1.6, 18, 12, 1, true),
        new THREE.MeshBasicMaterial({ color: '#FFF3B0', transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false })
      );
      beam.rotation.z = Math.PI / 2;
      beam.position.set(0, 7.5, -14);
      group.add(beam);
      updaters.push((e) => {
        beam.rotation.y = e * 0.45;
      });
    }
    for (const [lx, lz] of [[-1.9, 2.2], [1.9, 2.2], [-1.9, -4.5], [1.9, -4.5]]) {
      const lp = makeLanternPost('#FDE68A', 2.4);
      lp.position.set(lx, 0, lz);
      group.add(lp);
    }
  }

  // ==================== INDOOR SPECIALIZED ARCHITECTURES (ALL REMAINING LOCATIONS) ====================
  else {
    // 1. Hospital / Orphanage
    if (biome === 'hospital' || biome === 'orphanage') {
      const bed1 = makeHospitalBed(); bed1.position.set(-3.9, 0, 2.4); bed1.rotation.y = Math.PI / 2; group.add(bed1);
      const bed2 = makeHospitalBed(); bed2.position.set(3.9, 0, 2.4); bed2.rotation.y = -Math.PI / 2; group.add(bed2);
      const fl1 = makeHangingFluorescent(2.6, '#E6FFF8'); fl1.position.set(0, 4.1, 0); group.add(fl1);
      const fl2 = makeHangingFluorescent(2.2, '#E6FFF8'); fl2.position.set(0, 4.1, -11); group.add(fl2);

      // Subtle rare clinical fluorescent flicker on far tube for suspenseful hospital lighting
      const flickerTubes: THREE.MeshStandardMaterial[] = [];
      fl2.traverse((o) => {
        if (
          o instanceof THREE.Mesh &&
          o.material instanceof THREE.MeshStandardMaterial &&
          o.material.emissiveIntensity > 0.5
        ) {
          flickerTubes.push(o.material);
        }
      });
      if (flickerTubes.length > 0) {
        updaters.push((elapsed) => {
          const cycle = elapsed % 9.5;
          const intensity =
            cycle > 8.6 && cycle < 8.95
              ? Math.sin(elapsed * 52) > 0.15
                ? 0.35
                : 1.6
              : 1.65;
          for (let i = 0; i < flickerTubes.length; i++) {
            flickerTubes[i].emissiveIntensity = intensity;
          }
        });
      }
    }
    // 2. Prison
    else if (biome === 'prison') {
      const barMat = new THREE.MeshStandardMaterial({ color: '#374151', metalness: 0.85, roughness: 0.35 });
      for (const side of [-1, 1]) {
        for (let z = -2.2; z <= 3.8; z += 0.35) {
          const b = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 4.2, 6), barMat);
          b.position.set(side * 4.9, 2.1, z);
          group.add(b);
        }
      }
      const fl = makeHangingFluorescent(2.4, '#FFF2CC'); fl.position.set(0, 4.1, 0); group.add(fl);
    }
    // 3. School
    else if (biome === 'school') {
      for (const [dx, dz] of [[-2.6, 1.8], [2.6, 1.8], [-2.6, 3.8], [2.6, 3.8]]) {
        const ch = makeWoodChair('#6B4C35'); ch.position.set(dx, 0, dz); ch.rotation.y = Math.PI; group.add(ch);
      }
      const board = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.5, 0.08), new THREE.MeshStandardMaterial({ color: '#1F3B2F', roughness: 0.9 }));
      board.position.set(-3.5, 2.2, -5.75);
      group.add(board);
      const fl = makeHangingFluorescent(2.8, '#FFF5DC'); fl.position.set(0, 4.15, 0); group.add(fl);
    }
    // 4. Library
    else if (biome === 'library') {
      for (const side of [-1, 1]) {
        for (const z of [-1.2, 2.4]) {
          const sh = makeBookshelf(2.5, 3.8);
          sh.position.set(side * 5.55, 0, z);
          sh.rotation.y = -side * Math.PI / 2;
          group.add(sh);
        }
      }
      const rugTex = createOrientalRugTexture(accent, maxAnisotropy);
      disposables.push(rugTex);
      const runner = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 9.8), new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.92 }));
      runner.rotation.x = -Math.PI / 2; runner.position.set(0, 0.015, 0); group.add(runner);
    }
    // 5. Church / Chapel / Theatre / Hotel / Museum / Circus
    else if (biome === 'chapel' || biome === 'church' || biome === 'theatre' || biome === 'hotel' || biome === 'museum' || biome === 'circus') {
      if (biome === 'chapel' || biome === 'church' || biome === 'theatre') {
        const pewColor = biome === 'theatre' ? '#6B1A26' : '#4A3122';
        for (const pz of [0.8, 2.4, 4.0]) {
          for (const side of [-1, 1]) {
            const pew = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.9, 0.55), new THREE.MeshStandardMaterial({ color: pewColor, roughness: 0.78 }));
            pew.position.set(side * 2.9, 0.45, pz);
            group.add(pew);
          }
        }
      }
      if (biome === 'museum') {
        const pedMat = new THREE.MeshStandardMaterial({ color: '#E5E7EB', roughness: 0.35 });
        for (const [px, pz] of [[-3.4, 2.6], [3.4, 2.6]]) {
          const ped = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.25, 0.9), pedMat);
          ped.position.set(px, 0.62, pz);
          group.add(ped);
          const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), new THREE.MeshStandardMaterial({ color: accent, metalness: 0.9, roughness: 0.2 }));
          orb.position.set(px, 1.55, pz);
          group.add(orb);
        }
      }
      const rugTex = createOrientalRugTexture(accent, maxAnisotropy);
      disposables.push(rugTex);
      const runner = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 10.6), new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.92 }));
      runner.rotation.x = -Math.PI / 2; runner.position.set(0, 0.015, 0); group.add(runner);
    }
    // 6. Factory / Power Plant / Warehouse / Lab / Research / Deep-Sea / Bunker / Water Facility / Parking
    else if (
      biome === 'factory' || biome === 'power_plant' || biome === 'warehouse' ||
      biome === 'lab' || biome === 'research_facility' || biome === 'deep_sea' ||
      biome === 'bunker' || biome === 'water_facility' || biome === 'parking' ||
      biome === 'mall' || biome === 'ruined_mall' || biome === 'airport'
    ) {
      const pipeMat = new THREE.MeshStandardMaterial({ color: '#64748B', metalness: 0.78, roughness: 0.36 });
      for (const side of [-1, 1]) {
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 11.4, 10), pipeMat);
        pipe.rotation.x = Math.PI / 2;
        pipe.position.set(side * 5.2, 4.1, 0);
        group.add(pipe);
      }
      const fl1 = makeHangingFluorescent(2.8, biome === 'lab' || biome === 'research_facility' || biome === 'deep_sea' ? '#D0F5FF' : '#FFF4E0');
      fl1.position.set(0, sceneCfg.rooms[0].h - 0.55, 0);
      group.add(fl1);
      if (biome === 'warehouse') {
        group.add(makeBarrelOrCrate(true, '#7C5430'));
        const c2 = makeBarrelOrCrate(true, '#6B4728'); c2.position.set(-3.6, 0, 2.8); group.add(c2);
        const c3 = makeBarrelOrCrate(true, '#855A33'); c3.position.set(3.6, 0, 2.8); group.add(c3);
      }
      if (biome === 'parking') {
        const pCar = makeCompositeCar('#4B5563', 'sedan', contactShadowTex);
        pCar.position.set(3.6, 0, 2.2);
        pCar.rotation.y = Math.PI * 0.5;
        pCar.scale.setScalar(0.8);
        group.add(pCar);
      }
      if (biome === 'factory' || biome === 'power_plant') {
        const d1 = makeOilDrum('#EA580C'); d1.position.set(-2.5, 0, -4.9); group.add(d1);
        const d2 = makeOilDrum('#0284C7'); d2.position.set(2.5, 0, -4.9); group.add(d2);

        // Industrial warning beacon + intermittent junction spark emitter
        const beaconMat = new THREE.MeshStandardMaterial({
          color: '#F59E0B',
          emissive: '#EA580C',
          emissiveIntensity: 1.8,
          roughness: 0.25,
        });
        const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.22, 12), beaconMat);
        beacon.position.set(-5.05, 3.35, -3.5);
        group.add(beacon);
        const panelBox = new THREE.Mesh(
          new THREE.BoxGeometry(0.28, 0.95, 0.65),
          new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.72, roughness: 0.42 })
        );
        panelBox.position.set(-5.35, 1.9, -3.5);
        group.add(panelBox);
        let nextSparkAt = 4.2 + rnd() * 3.5;
        updaters.push((elapsed) => {
          beaconMat.emissiveIntensity = 0.65 + Math.pow(0.5 + 0.5 * Math.sin(elapsed * 4.4), 3) * 1.95;
          if (elapsed >= nextSparkAt) {
            nextSparkAt = elapsed + 5.5 + Math.random() * 4.5;
            _sparkPos.set(-5.15, 2.05, -3.5);
            options?.onSpark?.(_sparkPos);
          }
        });
      }
      if (biome === 'lab' || biome === 'research_facility' || biome === 'deep_sea') {
        for (const side of [-1, 1]) {
          const tank = new THREE.Mesh(
            new THREE.CylinderGeometry(0.45, 0.45, 2.6, 14),
            new THREE.MeshStandardMaterial({ color: '#38BDF8', emissive: '#0284C7', emissiveIntensity: 0.45, transparent: true, opacity: 0.55, roughness: 0.14 })
          );
          tank.position.set(side * 4.9, 1.3, 2.5);
          group.add(tank);
        }
      }
    }
    // 7. Railway / Metro / Mine / Tunnel / Cave / Catacomb / Temple / Underground City
    else {
      if (biome === 'railway' || biome === 'metro' || biome === 'mine') {
        const railMat = new THREE.MeshStandardMaterial({ color: '#94A3B8', metalness: 0.85, roughness: 0.3 });
        for (const rx of [-0.75, 0.75]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 22), railMat);
          rail.position.set(rx, 0.04, -5);
          group.add(rail);
        }
        for (let z = 5; z >= -15; z -= 0.85) {
          const tie = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.05, 0.18), new THREE.MeshStandardMaterial({ color: '#3D2B1F', roughness: 0.92 }));
          tie.position.set(0, 0.025, z);
          group.add(tie);
        }
      } else {
        const flames: THREE.Mesh[] = [];
        for (const [bx, bz] of [[-4.8, 2.6], [4.8, 2.6], [-4.2, -10.5], [4.2, -10.5]]) {
          const br = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 0.95, 8), new THREE.MeshStandardMaterial({ color: '#3B342E', roughness: 0.7 }));
          br.position.set(bx, 0.47, bz);
          group.add(br);
          const flame = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.35, 6), new THREE.MeshStandardMaterial({ color: '#FDE047', emissive: '#EA580C', emissiveIntensity: 1.75 }));
          flame.position.set(bx, 1.08, bz);
          group.add(flame);
          flames.push(flame);
        }
        updaters.push((elapsed) => {
          for (let i = 0; i < flames.length; i++) {
            const s = 0.88 + Math.sin(elapsed * 8.5 + i * 2.1) * 0.1 + Math.cos(elapsed * 14.2 + i) * 0.05;
            flames[i].scale.set(1, s, 1);
          }
        });
      }
    }
  }

  return {
    group,
    disposables,
    update: (elapsed, dt) => {
      for (const fn of updaters) fn(elapsed, dt);
    },
    getStormFlash: () => stormFlash,
  };
}
