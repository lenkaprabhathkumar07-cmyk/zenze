import * as THREE from 'three';
import type { Mystery3DSceneConfig, MysteryWorldBiome } from '../../shared/types';
import {
  createGalleryPaintingTexture,
  createOrientalRugTexture,
  createWoodPbrTextures,
} from './textures';

export interface BuiltEnvironmentExtras {
  group: THREE.Group;
  disposables: Array<{ dispose: () => void }>;
  animatedProps: {
    flameMeshes: THREE.Mesh[];
    spinMeshes: THREE.Object3D[];
    pointLights: Array<{ light: THREE.PointLight; baseIntensity: number }>;
  };
}

function buildWallSconce(accentHex: string, lightHex: string): {
  mesh: THREE.Group;
  bulb: THREE.Mesh;
} {
  const g = new THREE.Group();
  const brass = new THREE.MeshStandardMaterial({ color: accentHex, metalness: 0.88, roughness: 0.22 });
  const glow = new THREE.MeshStandardMaterial({
    color: '#FFFBEB',
    emissive: lightHex,
    emissiveIntensity: 1.5,
  });

  const backplate = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.04, 12), brass);
  backplate.rotation.x = Math.PI / 2;
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.2, 8), brass);
  arm.rotation.x = Math.PI / 2;
  arm.position.z = 0.1;
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.035, 0.08, 10), brass);
  cup.position.set(0, 0.04, 0.2);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 10), glow);
  bulb.position.set(0, 0.11, 0.2);
  g.add(backplate, arm, cup, bulb);
  return { mesh: g, bulb };
}

function buildFramedPainting(
  seedIdx: number,
  accentHex: string,
  disposables: Array<{ dispose: () => void }>
): THREE.Group {
  const g = new THREE.Group();
  const artTex = createGalleryPaintingTexture(seedIdx, accentHex);
  disposables.push(artTex);

  const frameMat = new THREE.MeshStandardMaterial({ color: accentHex, metalness: 0.85, roughness: 0.25 });
  const matBoard = new THREE.MeshStandardMaterial({ color: '#EAE2D2', roughness: 0.8 });
  const artMat = new THREE.MeshStandardMaterial({ map: artTex, roughness: 0.5 });

  const outerFrame = new THREE.Mesh(new THREE.BoxGeometry(1.42, 1.72, 0.06), frameMat);
  const innerMat = new THREE.Mesh(new THREE.BoxGeometry(1.22, 1.52, 0.07), matBoard);
  const canvas = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 1.36), artMat);
  canvas.position.z = 0.04;

  g.add(outerFrame, innerMat, canvas);
  return g;
}

function buildPillar(h: number, accentHex: string, stoneHex: string): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: stoneHex, roughness: 0.72, metalness: 0.08 });
  const trimMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.28, metalness: 0.82 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.24, 0.56), stoneMat);
  base.position.y = 0.12;
  const ringB = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.08, 12), trimMat);
  ringB.position.y = 0.28;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, h - 0.62, 14), stoneMat);
  shaft.position.y = h / 2;
  shaft.castShadow = true;
  const ringT = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.22, 0.1, 12), trimMat);
  ringT.position.y = h - 0.28;
  const capital = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.22, 0.58), stoneMat);
  capital.position.y = h - 0.11;

  g.add(base, ringB, shaft, ringT, capital);
  return g;
}

function buildDecorativeBookshelf(accentHex: string): THREE.Group {
  const g = new THREE.Group();
  const woodPbr = createWoodPbrTextures('#3D251A', 6);
  const woodMat = new THREE.MeshStandardMaterial({
    map: woodPbr.map,
    bumpMap: woodPbr.bumpMap,
    bumpScale: 0.015,
    color: '#5B3726',
    roughness: 0.55,
  });
  const brass = new THREE.MeshStandardMaterial({ color: accentHex, metalness: 0.8, roughness: 0.25 });

  const back = new THREE.Mesh(new THREE.BoxGeometry(1.65, 2.55, 0.36), woodMat);
  back.position.set(0, 1.275, 0);
  back.castShadow = true;
  back.receiveShadow = true;
  const crown = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.14, 0.44), brass);
  crown.position.set(0, 2.58, 0);
  g.add(back, crown);

  const colors = ['#8C1D2F', '#1E3A5F', '#1E4D38', '#B45309', '#5B21B6', '#78350F'];
  for (let row = 0; row < 4; row++) {
    const sy = 0.36 + row * 0.56;
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.05, 0.42), woodMat);
    shelf.position.set(0, sy, 0.04);
    g.add(shelf);
    for (let b = 0; b < 7; b++) {
      const bh = 0.3 + ((b + row) % 3) * 0.04;
      const bk = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, bh, 0.22),
        new THREE.MeshStandardMaterial({ color: colors[(row + b) % colors.length], roughness: 0.7 })
      );
      bk.position.set(-0.56 + b * 0.185, sy + bh / 2 + 0.025, 0.14);
      g.add(bk);
    }
  }
  return g;
}

function buildPortholeWindow(accentHex: string, biome: MysteryWorldBiome): THREE.Group {
  const g = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: accentHex, metalness: 0.88, roughness: 0.24 });
  const viewMat = new THREE.MeshStandardMaterial({
    color: biome === 'submarine' ? '#0EA5E9' : '#1E1B4B',
    emissive: biome === 'submarine' ? '#0369A1' : '#312E81',
    emissiveIntensity: 0.85,
    roughness: 0.1,
  });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.08, 12, 24), frameMat);
  const pane = new THREE.Mesh(new THREE.CircleGeometry(0.49, 24), viewMat);
  g.add(rim, pane);
  return g;
}

function buildStandingBrazier(accentHex: string): {
  mesh: THREE.Group;
  flame: THREE.Mesh;
} {
  const g = new THREE.Group();
  const ironMat = new THREE.MeshStandardMaterial({ color: '#1F1E24', metalness: 0.72, roughness: 0.42 });
  const bronzeMat = new THREE.MeshStandardMaterial({ color: accentHex, metalness: 0.85, roughness: 0.25 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 0.16, 12), ironMat);
  base.position.y = 0.08;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.9, 10), ironMat);
  stem.position.y = 0.58;
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.14, 0.24, 14), bronzeMat);
  bowl.position.y = 1.12;
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.16, 0.34, 8),
    new THREE.MeshStandardMaterial({
      color: '#FDE047',
      emissive: '#F97316',
      emissiveIntensity: 0.9,
      roughness: 0.35,
    })
  );
  flame.position.y = 1.36;
  g.add(base, stem, bowl, flame);
  return { mesh: g, flame };
}

function buildBotanicalPlanter(accentHex: string): THREE.Group {
  const g = new THREE.Group();
  const potMat = new THREE.MeshStandardMaterial({ color: '#33312E', roughness: 0.65 });
  const leafMat = new THREE.MeshStandardMaterial({ color: '#15803D', roughness: 0.72 });
  const orchidMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    roughness: 0.48,
    metalness: 0.08,
  });

  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 0.48, 12), potMat);
  pot.position.y = 0.24;
  pot.castShadow = true;
  g.add(pot);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const frond = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.46, 5), leafMat);
    frond.position.set(Math.cos(a) * 0.16, 0.58, Math.sin(a) * 0.16);
    frond.rotation.z = -Math.cos(a) * 0.55;
    frond.rotation.x = Math.sin(a) * 0.55;
    g.add(frond);
  }
  const bloom = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), orchidMat);
  bloom.position.set(0, 0.8, 0);
  g.add(bloom);
  return g;
}

export function buildBiomeEnvironmentExtras(
  sceneCfg: Mystery3DSceneConfig,
  maxAnisotropy: number
): BuiltEnvironmentExtras {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const flameMeshes: THREE.Mesh[] = [];
  const spinMeshes: THREE.Object3D[] = [];
  const pointLights: Array<{ light: THREE.PointLight; baseIntensity: number }> = [];

  const accentHex = sceneCfg.theme.accentHex;
  const keyHex = sceneCfg.theme.keyLightHex;
  const biome = sceneCfg.biome;

  // 1. Room Baseboards, Crown Moldings, Corner Pillars, & Overhead Ceiling Beams
  const trimMat = new THREE.MeshStandardMaterial({
    color: biome === 'submarine' || biome === 'station' ? '#24303C' : '#1E1612',
    roughness: 0.45,
    metalness: 0.35,
  });

  for (const room of sceneCfg.rooms) {
    // Corner fluted pillars positioned snugly at room interior corners (never in doorways)
    const corners: Array<[number, number]> = [
      [room.x - room.w / 2 + 0.44, room.z - room.d / 2 + 0.44],
      [room.x + room.w / 2 - 0.44, room.z - room.d / 2 + 0.44],
      [room.x - room.w / 2 + 0.44, room.z + room.d / 2 - 0.44],
      [room.x + room.w / 2 - 0.44, room.z + room.d / 2 - 0.44],
    ];
    for (const [cx, cz] of corners) {
      const p = buildPillar(room.h, accentHex, sceneCfg.theme.wallHex);
      p.position.set(cx, 0, cz);
      group.add(p);
    }

    // Ceiling coffer cross-beams for vertical architectural presence
    const beamCount = Math.max(2, Math.floor(room.d / 4));
    for (let b = 0; b < beamCount; b++) {
      const bz = room.z - room.d / 2 + (b + 0.5) * (room.d / beamCount);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(room.w - 0.3, 0.22, 0.28), trimMat);
      beam.position.set(room.x, room.h - 0.11, bz);
      group.add(beam);
    }

    // Hanging central brass pendant chandelier in Main & Vault halls (emissive orb, zero extra GPU lights)
    if (room.id === 'room_main' || room.id === 'room_vault') {
      const chand = new THREE.Group();
      const brassChMat = new THREE.MeshStandardMaterial({ color: accentHex, metalness: 0.88, roughness: 0.2 });
      const glowOrbMat = new THREE.MeshStandardMaterial({
        color: '#FFFBEB',
        emissive: keyHex,
        emissiveIntensity: 1.65,
        roughness: 0.2,
      });
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.65, 8), brassChMat);
      rod.position.y = room.h - 0.32;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.032, 10, 24), brassChMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = room.h - 0.68;
      const centerOrb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 14), glowOrbMat);
      centerOrb.position.y = room.h - 0.72;
      chand.add(rod, ring, centerOrb);
      for (let li = 0; li < 4; li++) {
        const la = (li / 4) * Math.PI * 2;
        const smallOrb = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 10), glowOrbMat);
        smallOrb.position.set(Math.cos(la) * 0.55, room.h - 0.62, Math.sin(la) * 0.55);
        chand.add(smallOrb);
      }
      chand.position.set(room.x, 0, room.z);
      group.add(chand);
    }
  }

  // Brass architectural lintel trim over the North doorway archway (masonry header sits in w_div_n_header)
  const headerTrimMat = new THREE.MeshStandardMaterial({ color: accentHex, metalness: 0.8, roughness: 0.26 });
  const northLintelTrim = new THREE.Mesh(new THREE.BoxGeometry(2.68, 0.14, 0.46), headerTrimMat);
  northLintelTrim.position.set(0, 2.74, -6);
  group.add(northLintelTrim);

  // 2. Entry Hall & Vault Floor Rugs + Perimeter Wall Decor (kept strictly out of doorways & colliders)
  if (
    biome === 'manor' ||
    biome === 'palazzo' ||
    biome === 'train' ||
    biome === 'conservatory' ||
    biome === 'clocktower' ||
    biome === 'apothecary'
  ) {
    const rugTex = createOrientalRugTexture(accentHex, maxAnisotropy);
    disposables.push(rugTex);
    const rugMat = new THREE.MeshStandardMaterial({
      map: rugTex,
      roughness: 0.92,
      metalness: 0.02,
    });
    const entryRug = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.016, 4.2), rugMat);
    entryRug.position.set(0, 0.008, 0.8);
    entryRug.receiveShadow = true;
    group.add(entryRug);

    const vaultRug = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.016, 4.0), rugMat);
    vaultRug.position.set(0, 0.008, -11.5);
    vaultRug.receiveShadow = true;
    group.add(vaultRug);
  }

  // 3. Wall Sconces along Main & Vault rooms (pure emissive glow + brass mount, zero shader overload)
  const sconceSpots: Array<[number, number, number]> = [
    [-3.4, -5.78, 0],
    [3.4, -5.78, 0],
    [-2.8, 5.78, Math.PI],
    [2.8, 5.78, Math.PI],
    [-4.78, -9.2, Math.PI / 2],
    [4.78, -9.2, -Math.PI / 2],
    [-4.78, -13.5, Math.PI / 2],
    [4.78, -13.5, -Math.PI / 2],
  ];
  sconceSpots.forEach(([sx, sz, sRot]) => {
    const { mesh } = buildWallSconce(accentHex, keyHex);
    mesh.position.set(sx, 2.35, sz);
    mesh.rotation.y = sRot;
    group.add(mesh);
  });

  // 4. Biome-specific Perimeter Props (visible immediately in Main Hall + North Vault)
  if (biome === 'manor' || biome === 'palazzo' || biome === 'train') {
    const p1 = buildFramedPainting(0, accentHex, disposables);
    p1.position.set(-2.9, 2.15, 5.78);
    p1.rotation.y = Math.PI;
    const p2 = buildFramedPainting(1, accentHex, disposables);
    p2.position.set(2.9, 2.15, 5.78);
    p2.rotation.y = Math.PI;
    const p3 = buildFramedPainting(2, accentHex, disposables);
    p3.position.set(-4.78, 2.15, -11.4);
    p3.rotation.y = Math.PI / 2;
    const p4 = buildFramedPainting(3, accentHex, disposables);
    p4.position.set(4.78, 2.15, -11.4);
    p4.rotation.y = -Math.PI / 2;
    group.add(p1, p2, p3, p4);

    const shelfL = buildDecorativeBookshelf(accentHex);
    shelfL.position.set(-4.8, 0, 5.45);
    shelfL.rotation.y = Math.PI;
    const shelfR = buildDecorativeBookshelf(accentHex);
    shelfR.position.set(4.8, 0, 5.45);
    shelfR.rotation.y = Math.PI;
    group.add(shelfL, shelfR);
  } else if (biome === 'submarine' || biome === 'station') {
    const port1 = buildPortholeWindow(accentHex, biome);
    port1.position.set(-2.8, 2.2, -5.78);
    const port2 = buildPortholeWindow(accentHex, biome);
    port2.position.set(2.8, 2.2, -5.78);
    const port3 = buildPortholeWindow(accentHex, biome);
    port3.position.set(-4.78, 2.15, -11.5);
    port3.rotation.y = Math.PI / 2;
    const port4 = buildPortholeWindow(accentHex, biome);
    port4.position.set(4.78, 2.15, -11.5);
    port4.rotation.y = -Math.PI / 2;
    group.add(port1, port2, port3, port4);
  } else if (biome === 'tomb' || biome === 'catacomb') {
    const bCoords: Array<[number, number]> = [
      [-4.6, 4.6],
      [4.6, 4.6],
      [-2.1, -5.1],
      [2.1, -5.1],
      [-3.8, -14.3],
      [3.8, -14.3],
    ];
    bCoords.forEach(([bx, bz]) => {
      const br = buildStandingBrazier(accentHex);
      br.mesh.position.set(bx, 0, bz);
      group.add(br.mesh);
      flameMeshes.push(br.flame);
    });
  } else if (biome === 'clocktower') {
    const brassMat = new THREE.MeshStandardMaterial({ color: accentHex, metalness: 0.88, roughness: 0.22 });
    const gearSpots: Array<[number, number, number, number, number]> = [
      [0, 3.45, -5.72, 0, 0.72],
      [-2.6, 2.35, -5.74, 0, 0.85],
      [2.6, 2.35, -5.74, 0, 0.85],
      [-4.75, 2.5, -11.5, Math.PI / 2, 0.92],
      [4.75, 2.5, -11.5, -Math.PI / 2, 0.92],
    ];
    gearSpots.forEach(([gx, gy, gz, gRot, sc]) => {
      const gGroup = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.82 * sc, 0.08 * sc, 10, 24), brassMat);
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(1.55 * sc, 0.08 * sc, 0.05), brassMat);
      const spoke2 = spoke.clone();
      spoke2.rotation.z = Math.PI / 2;
      gGroup.add(ring, spoke, spoke2);
      gGroup.position.set(gx, gy, gz);
      gGroup.rotation.y = gRot;
      group.add(gGroup);
      spinMeshes.push(gGroup);
    });
  } else if (biome === 'conservatory' || biome === 'apothecary') {
    [
      [-4.6, 4.6],
      [4.6, 4.6],
      [-2.1, -5.1],
      [2.1, -5.1],
      [-3.8, -14.3],
      [3.8, -14.3],
    ].forEach(([px, pz]) => {
      const pl = buildBotanicalPlanter(accentHex);
      pl.position.set(px, 0, pz);
      group.add(pl);
    });
  }

  return {
    group,
    disposables,
    animatedProps: {
      flameMeshes,
      spinMeshes,
      pointLights,
    },
  };
}
