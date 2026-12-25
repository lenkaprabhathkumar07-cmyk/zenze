import * as THREE from 'three';
import type { GMCoverObstacle, GMEnemyArchetype } from './types';
import type { GMTextureSet } from './textures';

export interface GMVehicleRef {
  group: THREE.Group;
  redBar: THREE.Mesh;
  blueBar: THREE.Mesh;
  amberBar: THREE.Mesh;
  phase: number;
}

export interface GMSmokePuff {
  sprite: THREE.Sprite;
  baseX: number;
  baseY: number;
  baseZ: number;
  speed: number;
  phase: number;
  maxRise: number;
  baseScale: number;
}

export interface GMExteriorRefs {
  group: THREE.Group;
  vehicles: GMVehicleRef[];
  smokePuffs: GMSmokePuff[];
  helipadBeacon: THREE.Mesh;
  officers: THREE.Group[];
  dispose: () => void;
}

export interface GMInteriorRefs {
  group: THREE.Group;
  obstacles: GMCoverObstacle[];
  smokePuffs: GMSmokePuff[];
  emergencyStrobe: THREE.PointLight;
  emergencyBeaconMesh: THREE.Mesh;
  chandeliers: THREE.Group[];
  dispose: () => void;
}

export interface GMHeroRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  gunGroup: THREE.Group;
  magazine: THREE.Mesh;
  muzzleFlash: THREE.Sprite;
  muzzlePoint: THREE.Object3D;
  laserLine: THREE.Line;
  dispose: () => void;
}

export interface GMEnemyRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  gunGroup: THREE.Group;
  muzzleFlash: THREE.Sprite;
  muzzlePoint: THREE.Object3D;
  hpBarGroup: THREE.Group;
  hpPips: THREE.Mesh[];
  flashMaterials: THREE.MeshStandardMaterial[];
  baseEmissives: number[];
  dispose: () => void;
}

export interface GMAmmoPickupRig {
  root: THREE.Group;
  cratePivot: THREE.Group;
  ring: THREE.Mesh;
  dispose: () => void;
}

function disposeGroup(group: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) geometries.add(mesh.geometry);
    if (mesh.material) {
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => materials.add(m));
      } else {
        materials.add(mesh.material);
      }
    }
  });
  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => m.dispose());
}

function addContactShadow(
  parent: THREE.Object3D,
  textures: GMTextureSet,
  radiusX: number,
  radiusZ: number,
  y = 0.015
): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(radiusX * 2, radiusZ * 2);
  const mat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  parent.add(mesh);
  return mesh;
}

function buildSecurityVehicle(textures: GMTextureSet, phase: number): GMVehicleRef {
  const group = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({
    color: '#222a33',
    roughness: 0.36,
    metalness: 0.58,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: '#13161b',
    roughness: 0.74,
    metalness: 0.25,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: '#b8c0c8',
    roughness: 0.22,
    metalness: 0.9,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#0e1926',
    roughness: 0.08,
    metalness: 0.92,
  });

  // Lower armored body with chamfered rocker panels
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.34, 0.82, 5.18), hullMat);
  chassis.position.y = 0.96;
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  group.add(chassis);

  const skirt = new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.16, 4.92), trimMat);
  skirt.position.y = 0.6;
  group.add(skirt);

  // Tapered armored cabin & roofline
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.76, 3.25), hullMat);
  cabin.position.set(0, 1.72, -0.35);
  cabin.castShadow = true;
  group.add(cabin);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.08, 3.05), trimMat);
  roof.position.set(0, 2.12, -0.35);
  group.add(roof);

  // Side roof rails
  for (const rx of [-0.88, 0.88]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.6, 8), trimMat);
    rail.rotation.x = Math.PI / 2;
    rail.position.set(rx, 2.2, -0.45);
    group.add(rail);
  }

  // Sculpted sloped hood
  const hood = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.32, 1.62), hullMat);
  hood.position.set(0, 1.46, 1.76);
  hood.rotation.x = 0.12;
  group.add(hood);

  // Dark tinted windshield + side armored windows
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.56, 0.08), glassMat);
  windshield.position.set(0, 1.76, 1.28);
  windshield.rotation.x = -0.26;
  group.add(windshield);

  const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.5, 0.08), glassMat);
  rearGlass.position.set(0, 1.74, -1.98);
  group.add(rearGlass);

  for (const sx of [-1.05, 1.05]) {
    const sideWin = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.44, 2.62), glassMat);
    sideWin.position.set(sx, 1.76, -0.36);
    group.add(sideWin);
    // Side mirror
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.14), trimMat);
    mirror.position.set(sx + (sx > 0 ? 0.12 : -0.12), 1.48, 0.92);
    group.add(mirror);
  }

  // Push bumper bull-bar + grille
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.38, 0.1), chromeMat);
  grille.position.set(0, 1.06, 2.57);
  group.add(grille);

  const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.34, 0.28), trimMat);
  bumper.position.set(0, 0.72, 2.68);
  group.add(bumper);

  for (const bx of [-0.55, 0.55]) {
    const bullBar = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.62, 0.16), trimMat);
    bullBar.position.set(bx, 1.02, 2.74);
    group.add(bullBar);
  }

  // Wheels with rubber tire + alloy hub rims
  const tireGeo = new THREE.CylinderGeometry(0.49, 0.49, 0.38, 18);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.41, 14);
  rimGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.44, 10);
  hubGeo.rotateZ(Math.PI / 2);
  const wheelOffsets: Array<[number, number]> = [
    [-1.16, 1.58],
    [1.16, 1.58],
    [-1.16, -1.58],
    [1.16, -1.58],
  ];
  for (const [wx, wz] of wheelOffsets) {
    const tire = new THREE.Mesh(tireGeo, trimMat);
    tire.position.set(wx, 0.49, wz);
    const rim = new THREE.Mesh(rimGeo, chromeMat);
    rim.position.set(wx, 0.49, wz);
    const hub = new THREE.Mesh(hubGeo, trimMat);
    hub.position.set(wx, 0.49, wz);
    group.add(tire, rim, hub);
  }

  // Headlights & Taillights
  const headMat = new THREE.MeshBasicMaterial({ color: '#fff3d4' });
  const tailMat = new THREE.MeshBasicMaterial({ color: '#ff3434' });
  for (const lx of [-0.82, 0.82]) {
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.08), headMat);
    head.position.set(lx, 1.12, 2.6);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.08), tailMat);
    tail.position.set(lx, 1.12, -2.6);
    group.add(head, tail);
  }

  // Emergency roof lightbar
  const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.1, 0.34), trimMat);
  barBase.position.set(0, 2.22, 0.45);
  group.add(barBase);

  const redBar = new THREE.Mesh(
    new THREE.BoxGeometry(0.52, 0.14, 0.26),
    new THREE.MeshBasicMaterial({ color: '#ff2b2b' })
  );
  redBar.position.set(-0.5, 2.28, 0.45);
  const amberBar = new THREE.Mesh(
    new THREE.BoxGeometry(0.36, 0.14, 0.26),
    new THREE.MeshBasicMaterial({ color: '#ffbe3d' })
  );
  amberBar.position.set(0, 2.28, 0.45);
  const blueBar = new THREE.Mesh(
    new THREE.BoxGeometry(0.52, 0.14, 0.26),
    new THREE.MeshBasicMaterial({ color: '#2ea8ff' })
  );
  blueBar.position.set(0.5, 2.28, 0.45);
  group.add(redBar, amberBar, blueBar);

  addContactShadow(group, textures, 1.9, 3.1);
  return { group, redBar, blueBar, amberBar, phase };
}

function buildSecurityOfficer(textures: GMTextureSet): THREE.Group {
  const g = new THREE.Group();
  const suitMat = new THREE.MeshStandardMaterial({ color: '#1e2733', roughness: 0.78 });
  const vestMat = new THREE.MeshStandardMaterial({ color: '#141920', roughness: 0.56, metalness: 0.22 });
  const skinMat = new THREE.MeshStandardMaterial({ color: '#c49778', roughness: 0.68 });
  const helmMat = new THREE.MeshStandardMaterial({ color: '#19212a', roughness: 0.34, metalness: 0.42 });
  const visorMat = new THREE.MeshStandardMaterial({ color: '#11161d', roughness: 0.12, metalness: 0.85 });

  // Rounded legs & boots
  for (const lx of [-0.14, 0.14]) {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.088, 0.58, 6, 10), suitMat);
    leg.position.set(lx, 0.45, 0);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.28), vestMat);
    boot.position.set(lx, 0.07, 0.04);
    g.add(leg, boot);
  }

  // Tapered torso & armored vest
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.19, 0.6, 12), suitMat);
  torso.scale.set(1.08, 1, 0.68);
  torso.position.set(0, 1.12, 0);
  const vest = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.44, 0.32), vestMat);
  vest.position.set(0, 1.15, 0);

  // Rounded arms
  const lArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.42, 6, 10), suitMat);
  lArm.position.set(-0.31, 1.09, 0.08);
  lArm.rotation.x = -0.45;
  const rArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.42, 6, 10), suitMat);
  rArm.position.set(0.31, 1.09, 0.1);
  rArm.rotation.x = -0.62;

  // Sculpted head + ballistic helmet
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 12, 12), skinMat);
  head.scale.set(0.95, 1.08, 1.0);
  head.position.set(0, 1.58, 0);
  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.168, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
    helmMat
  );
  helmet.position.set(0, 1.61, -0.01);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.065, 0.07), visorMat);
  visor.position.set(0, 1.59, 0.13);

  const badge = new THREE.Mesh(
    new THREE.BoxGeometry(0.11, 0.055, 0.03),
    new THREE.MeshBasicMaterial({ color: '#d8b263' })
  );
  badge.position.set(0.12, 1.24, 0.17);
  const propRifle = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.095, 0.7), vestMat);
  propRifle.position.set(0.17, 1.08, 0.34);

  g.add(torso, vest, lArm, rArm, head, helmet, visor, badge, propRifle);
  addContactShadow(g, textures, 0.44, 0.44);
  return g;
}

export function buildExteriorWorld(textures: GMTextureSet): GMExteriorRefs {
  const group = new THREE.Group();
  const vehicles: GMVehicleRef[] = [];
  const smokePuffs: GMSmokePuff[] = [];
  const officers: THREE.Group[] = [];

  // Wet night asphalt plaza with reflective puddles & bump aggregate
  const plaza = new THREE.Mesh(
    new THREE.PlaneGeometry(180, 140),
    new THREE.MeshStandardMaterial({
      map: textures.asphaltMap,
      roughnessMap: textures.asphaltRoughness,
      bumpMap: textures.asphaltBump,
      bumpScale: 0.04,
      roughness: 0.85,
      metalness: 0.24,
    })
  );
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.set(0, -0.04, 72);
  plaza.receiveShadow = true;
  group.add(plaza);

  // Granite entrance sidewalk curb + brass bollards
  const curbMat = new THREE.MeshStandardMaterial({ color: '#3b3733', roughness: 0.68, metalness: 0.08 });
  const curb = new THREE.Mesh(new THREE.BoxGeometry(62, 0.22, 10), curbMat);
  curb.position.set(0, 0.05, 22);
  curb.receiveShadow = true;
  group.add(curb);

  const brassMat = new THREE.MeshStandardMaterial({
    map: textures.brushedBrassMap,
    color: '#d4ae5e',
    roughness: 0.26,
    metalness: 0.88,
  });
  for (const bx of [-12, -7.5, -3.2, 3.2, 7.5, 12]) {
    const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.85, 12), brassMat);
    bollard.position.set(bx, 0.56, 26.2);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), brassMat);
    cap.position.set(bx, 0.99, 26.2);
    group.add(bollard, cap);
  }

  // Grand Meridian exterior tower facade rising above the lobby roof
  const facadeMat = new THREE.MeshStandardMaterial({
    map: textures.hotelFacadeMap,
    emissive: '#423320',
    emissiveMap: textures.hotelFacadeMap,
    emissiveIntensity: 0.68,
    roughness: 0.34,
    metalness: 0.42,
  });
  const tower = new THREE.Mesh(new THREE.BoxGeometry(46, 36, 30), facadeMat);
  tower.position.set(0, 29, 1);
  group.add(tower);

  // Architectural cornice brass ledges for exterior depth
  for (const ly of [17.5, 28, 38.5]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(46.8, 0.42, 30.8), brassMat);
    band.position.set(0, ly, 1);
    group.add(band);
  }

  // Flank wings of the hotel
  const leftWing = new THREE.Mesh(new THREE.BoxGeometry(16, 26, 24), facadeMat);
  leftWing.position.set(-29, 13, 3);
  const rightWing = new THREE.Mesh(new THREE.BoxGeometry(16, 26, 24), facadeMat);
  rightWing.position.set(29, 13, 3);
  group.add(leftWing, rightWing);

  // Brass crown trim & rooftop helipad beacon
  const crown = new THREE.Mesh(new THREE.BoxGeometry(47.4, 1.2, 31.4), brassMat);
  crown.position.set(0, 47.2, 1);
  group.add(crown);

  const helipadBeacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.65, 12, 12),
    new THREE.MeshBasicMaterial({ color: '#ff3b30' })
  );
  helipadBeacon.position.set(0, 48.8, 13.5);
  group.add(helipadBeacon);

  // Front luxury porte-cochère canopy with warm recessed soffit
  const canopy = new THREE.Mesh(
    new THREE.BoxGeometry(20.4, 0.85, 9.2),
    new THREE.MeshStandardMaterial({ color: '#181615', roughness: 0.42, metalness: 0.62 })
  );
  canopy.position.set(0, 5.4, 21.5);
  group.add(canopy);
  const canopyTrim = new THREE.Mesh(new THREE.BoxGeometry(20.8, 0.24, 9.6), brassMat);
  canopyTrim.position.set(0, 5.86, 21.5);
  group.add(canopyTrim);
  const soffitGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(18.6, 7.6),
    new THREE.MeshBasicMaterial({ color: '#ffdfa0', transparent: true, opacity: 0.28 })
  );
  soffitGlow.rotation.x = Math.PI / 2;
  soffitGlow.position.set(0, 4.96, 21.5);
  group.add(soffitGlow);

  // Canopy pillars with brass plinths
  const pillarGeo = new THREE.CylinderGeometry(0.32, 0.36, 5.2, 16);
  for (const px of [-8.2, -3.6, 3.6, 8.2]) {
    const pillar = new THREE.Mesh(pillarGeo, brassMat);
    pillar.position.set(px, 2.6, 25.2);
    const pBase = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.5, 0.42, 16), curbMat);
    pBase.position.set(px, 0.21, 25.2);
    group.add(pillar, pBase);
  }

  // Illuminated "GRAND MERIDIAN" exterior signs
  const signMat = new THREE.MeshBasicMaterial({ map: textures.hotelSignMap });
  const mainSign = new THREE.Mesh(new THREE.PlaneGeometry(24, 4.5), signMat);
  mainSign.position.set(0, 13.8, 16.4);
  group.add(mainSign);

  const canopySign = new THREE.Mesh(new THREE.PlaneGeometry(11.5, 2.15), signMat);
  canopySign.position.set(0, 6.9, 25.8);
  group.add(canopySign);

  // Glowing golden entrance glow panel visible from the drone shot
  const doorGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(10.8, 4.4),
    new THREE.MeshBasicMaterial({ color: '#f7c57a', transparent: true, opacity: 0.24, side: THREE.DoubleSide })
  );
  doorGlow.position.set(0, 2.2, 17.35);
  group.add(doorGlow);

  // Surrounding night-time city skyline silhouettes
  const skyMatBase = new THREE.MeshStandardMaterial({
    color: '#11151d',
    emissive: '#1e2736',
    emissiveMap: textures.hotelFacadeMap,
    emissiveIntensity: 0.36,
    roughness: 0.65,
  });
  const skylineSpecs: Array<[number, number, number, number, number]> = [
    [-64, 44, -22, 18, 22],
    [-58, 32, 16, 16, 18],
    [-70, 52, 52, 20, 20],
    [64, 48, -18, 20, 22],
    [60, 36, 22, 16, 18],
    [72, 58, 56, 22, 22],
    [-38, 60, -48, 22, 22],
    [0, 68, -56, 26, 24],
    [38, 54, -46, 22, 22],
    [-46, 26, 86, 18, 16],
    [46, 30, 88, 18, 16],
  ];
  for (const [bx, bh, bz, bw, bd] of skylineSpecs) {
    const bld = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), skyMatBase);
    bld.position.set(bx, bh / 2, bz);
    group.add(bld);
  }

  // Street lamps along the grand approach
  const poleMat = new THREE.MeshStandardMaterial({ color: '#1b1d20', metalness: 0.72, roughness: 0.35 });
  const bulbMat = new THREE.MeshBasicMaterial({ color: '#ffe5ad' });
  for (const lx of [-18, 18]) {
    for (const lz of [30, 44, 58]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 7.2, 10), poleMat);
      pole.position.set(lx, 3.6, lz);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 10), bulbMat);
      lamp.position.set(lx, 7.25, lz);
      group.add(pole, lamp);
    }
  }

  // 6 armored security vehicles surrounding the hotel plaza
  const vehiclePlacements: Array<[number, number, number]> = [
    [-11.5, 36, 0.36],
    [11.5, 36, -0.36],
    [-16.5, 45, 0.58],
    [16.5, 45, -0.58],
    [-6.2, 50, 0.18],
    [6.2, 50, -0.18],
  ];
  vehiclePlacements.forEach(([vx, vz, ry], idx) => {
    const v = buildSecurityVehicle(textures, idx * 1.15);
    v.group.position.set(vx, 0, vz);
    v.group.rotation.y = ry;
    group.add(v.group);
    vehicles.push(v);
  });

  // Formation of fictional security personnel facing the hotel
  const officerPositions: Array<[number, number]> = [];
  for (let i = -4; i <= 4; i++) {
    officerPositions.push([i * 2.15, 40.2]);
  }
  for (let i = -4; i <= 4; i++) {
    officerPositions.push([i * 2.35, 43.2]);
  }
  officerPositions.forEach(([ox, oz]) => {
    if (Math.abs(ox) < 1.2 && oz < 41.5) return;
    const officer = buildSecurityOfficer(textures);
    officer.position.set(ox, 0, oz);
    officer.rotation.y = Math.PI;
    group.add(officer);
    officers.push(officer);
  });

  // Distant exterior billowing smoke plumes for Scene 1 & Scene 2
  const smokeAnchors: Array<[number, number, number, number]> = [
    [-18, 9, 15, 11],
    [22, 13, 12, 13],
    [-6, 18, 12, 10],
    [10, 22, 8, 14],
    [-28, 7, 26, 9],
    [26, 8, 28, 10],
  ];
  smokeAnchors.forEach(([sx, sy, sz, scale], idx) => {
    const mat = new THREE.SpriteMaterial({
      map: textures.smokeSprite,
      color: idx % 2 === 0 ? '#8c94a1' : '#b2a8a0',
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(sx, sy, sz);
    sprite.scale.set(scale, scale, 1);
    group.add(sprite);
    smokePuffs.push({
      sprite,
      baseX: sx,
      baseY: sy,
      baseZ: sz,
      speed: 0.55 + (idx % 3) * 0.18,
      phase: idx * 1.4,
      maxRise: 6.5,
      baseScale: scale,
    });
  });

  return {
    group,
    vehicles,
    smokePuffs,
    helipadBeacon,
    officers,
    dispose: () => disposeGroup(group),
  };
}

function buildSofa(
  textures: GMTextureSet,
  width: number,
  depth: number,
  rotY: number,
  damaged = false
): THREE.Group {
  const g = new THREE.Group();
  const velvetMat = new THREE.MeshStandardMaterial({
    map: textures.velvetMap,
    bumpMap: textures.velvetBump,
    bumpScale: 0.035,
    color: damaged ? '#59202a' : '#7a2534',
    roughness: 0.88,
    metalness: 0.04,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    map: textures.woodMap,
    roughnessMap: textures.woodRoughness,
    roughness: 0.52,
    metalness: 0.06,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    map: textures.brushedBrassMap,
    color: '#c9a252',
    roughness: 0.28,
    metalness: 0.85,
  });

  // Mahogany plinth base
  const base = new THREE.Mesh(new THREE.BoxGeometry(width + 0.06, 0.14, depth + 0.06), woodMat);
  base.position.y = 0.24;
  base.castShadow = true;
  g.add(base);

  // Brass inlay trim strip along plinth
  const baseTrim = new THREE.Mesh(new THREE.BoxGeometry(width + 0.08, 0.035, depth + 0.08), brassMat);
  baseTrim.position.y = 0.31;
  g.add(baseTrim);

  // Segmented plush seat cushions (3 cushions with rounded front bolsters)
  const cushionW = (width - 0.56) / 3;
  for (let i = 0; i < 3; i++) {
    const cx = (i - 1) * (cushionW + 0.015);
    const cush = new THREE.Mesh(new THREE.BoxGeometry(cushionW - 0.02, 0.28, depth - 0.22), velvetMat);
    cush.position.set(cx, 0.46, 0.08);
    cush.castShadow = true;
    cush.receiveShadow = true;
    g.add(cush);

    const lip = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, cushionW - 0.03, 12), velvetMat);
    lip.rotation.z = Math.PI / 2;
    lip.position.set(cx, 0.46, depth / 2 - 0.06);
    g.add(lip);
  }

  // Tufted sofa back with curved top crest
  const back = new THREE.Mesh(new THREE.BoxGeometry(width - 0.2, 0.72, 0.28), velvetMat);
  back.position.set(0, 0.82, -depth / 2 + 0.14);
  back.castShadow = true;
  g.add(back);

  const crest = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, width - 0.18, 12), velvetMat);
  crest.rotation.z = Math.PI / 2;
  crest.position.set(0, 1.18, -depth / 2 + 0.14);
  g.add(crest);

  // Rolled cylindrical armrests with brass end-caps
  for (const side of [-1, 1]) {
    const ax = side * (width / 2 - 0.15);
    const armBox = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.48, depth - 0.04), velvetMat);
    armBox.position.set(ax, 0.56, 0);
    armBox.castShadow = true;
    const armRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, depth, 14), velvetMat);
    armRoll.rotation.x = Math.PI / 2;
    armRoll.position.set(ax, 0.79, 0);
    const stud = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.04, 12), brassMat);
    stud.rotation.x = Math.PI / 2;
    stud.position.set(ax, 0.79, depth / 2 + 0.01);
    g.add(armBox, armRoll, stud);
  }

  // Tapered brass legs
  for (const fx of [-width / 2 + 0.22, width / 2 - 0.22]) {
    for (const fz of [-depth / 2 + 0.18, depth / 2 - 0.18]) {
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.036, 0.22, 10), brassMat);
      foot.position.set(fx, 0.11, fz);
      g.add(foot);
    }
  }

  // Accent gold & cream throw pillows
  const pillowGold = new THREE.MeshStandardMaterial({ color: '#c8a35a', roughness: 0.72 });
  const pillowIvory = new THREE.MeshStandardMaterial({ color: '#d8cbb4', roughness: 0.78 });
  const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, 0.15), pillowGold);
  p1.position.set(-width / 2 + 0.52, 0.78, -depth / 2 + 0.38);
  p1.rotation.set(-0.18, 0.24, damaged ? 0.38 : 0.1);
  const p2 = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.34, 0.14), pillowIvory);
  p2.position.set(width / 2 - 0.54, 0.76, -depth / 2 + 0.38);
  p2.rotation.set(-0.15, -0.22, -0.14);
  g.add(p1, p2);

  g.rotation.y = rotY;
  if (damaged) g.rotation.z = 0.045;
  addContactShadow(g, textures, width * 0.62, depth * 0.68);
  return g;
}

function buildFlutedColumn(textures: GMTextureSet): THREE.Group {
  const g = new THREE.Group();
  const marbleMat = new THREE.MeshStandardMaterial({
    color: '#dfd5c6',
    roughness: 0.28,
    metalness: 0.08,
    bumpMap: textures.columnFluteBump,
    bumpScale: 0.045,
  });
  const plinthMat = new THREE.MeshStandardMaterial({
    color: '#cec2b0',
    roughness: 0.32,
    metalness: 0.08,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    map: textures.brushedBrassMap,
    color: '#cda654',
    roughness: 0.24,
    metalness: 0.88,
  });

  // Two-tier chamfered plinth base
  const plinthLow = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.38, 1.82), plinthMat);
  plinthLow.position.y = 0.19;
  plinthLow.castShadow = true;
  plinthLow.receiveShadow = true;
  const plinthHi = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.48, 1.6), plinthMat);
  plinthHi.position.y = 0.62;
  plinthHi.castShadow = true;
  const baseBand = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.09, 1.66), brassMat);
  baseBand.position.y = 0.86;

  // Brass torus collar
  const torusBot = new THREE.Mesh(new THREE.TorusGeometry(0.73, 0.09, 10, 24), brassMat);
  torusBot.rotation.x = Math.PI / 2;
  torusBot.position.y = 0.96;

  // Fluted marble column shaft
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.69, 9.0, 28), marbleMat);
  shaft.position.y = 5.5;
  shaft.castShadow = true;
  shaft.receiveShadow = true;

  // Tiered brass capital
  const neckRing = new THREE.Mesh(new THREE.TorusGeometry(0.65, 0.075, 10, 24), brassMat);
  neckRing.rotation.x = Math.PI / 2;
  neckRing.position.y = 9.95;
  const capital = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.65, 0.48, 20), brassMat);
  capital.position.y = 10.22;
  const abacus = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.24, 1.9), plinthMat);
  abacus.position.y = 10.56;

  g.add(plinthLow, plinthHi, baseBand, torusBot, shaft, neckRing, capital, abacus);
  addContactShadow(g, textures, 1.3, 1.3);
  return g;
}

function buildChandelier(textures: GMTextureSet): THREE.Group {
  const g = new THREE.Group();
  const brassMat = new THREE.MeshStandardMaterial({
    map: textures.brushedBrassMap,
    color: '#d8b261',
    roughness: 0.22,
    metalness: 0.9,
  });
  const crystalMat = new THREE.MeshStandardMaterial({
    color: '#fff4dc',
    emissive: '#ffd584',
    emissiveIntensity: 0.45,
    roughness: 0.08,
    metalness: 0.25,
    transparent: true,
    opacity: 0.85,
  });
  const glowMat = new THREE.MeshBasicMaterial({ color: '#ffebb8' });

  const canopy = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.25, 0.22, 16), brassMat);
  canopy.position.y = 2.1;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.25, 12), brassMat);
  stem.position.y = 0.98;
  g.add(canopy, stem);

  const ringOuter = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.085, 12, 36), brassMat);
  ringOuter.rotation.x = Math.PI / 2;
  const ringInner = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.065, 10, 28), brassMat);
  ringInner.rotation.x = Math.PI / 2;
  ringInner.position.y = -0.58;
  g.add(ringOuter, ringInner);

  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const x = Math.cos(a) * 2.15;
    const z = Math.sin(a) * 2.15;
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.22, 8), brassMat);
    sleeve.position.set(x, 0.12, z);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), glowMat);
    bulb.position.set(x, 0.28, z);
    const drop = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), crystalMat);
    drop.scale.set(0.65, 1.85, 0.65);
    drop.position.set(x, -0.24, z);
    g.add(sleeve, bulb, drop);
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const x = Math.cos(a) * 1.18;
    const z = Math.sin(a) * 1.18;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 10), glowMat);
    bulb.position.set(x, -0.42, z);
    const drop = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), crystalMat);
    drop.scale.set(0.6, 1.7, 0.6);
    drop.position.set(x, -0.82, z);
    g.add(bulb, drop);
  }
  // Central crystal finial
  const finial = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), crystalMat);
  finial.scale.set(0.9, 1.9, 0.9);
  finial.position.y = -1.15;
  g.add(finial);
  return g;
}

function buildFramedArt(textures: GMTextureSet): THREE.Group {
  const g = new THREE.Group();
  const brassMat = new THREE.MeshStandardMaterial({
    map: textures.brushedBrassMap,
    color: '#c9a150',
    roughness: 0.26,
    metalness: 0.85,
  });
  const frame = new THREE.Mesh(new THREE.BoxGeometry(2.75, 3.85, 0.14), brassMat);
  const canvas = new THREE.Mesh(
    new THREE.PlaneGeometry(2.42, 3.52),
    new THREE.MeshStandardMaterial({ map: textures.paintingMap, roughness: 0.58 })
  );
  canvas.position.z = 0.075;
  const lightBar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.2, 8), brassMat);
  lightBar.rotation.z = Math.PI / 2;
  lightBar.position.set(0, 2.08, 0.24);
  const lightGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.1, 0.06),
    new THREE.MeshBasicMaterial({ color: '#ffe6ad' })
  );
  lightGlow.rotation.x = Math.PI / 2;
  lightGlow.position.set(0, 2.04, 0.24);
  g.add(frame, canvas, lightBar, lightGlow);
  return g;
}

function buildStanchion(brassMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.06, 14), brassMat);
  base.position.y = 0.03;
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.92, 10), brassMat);
  post.position.y = 0.5;
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), brassMat);
  finial.position.y = 0.98;
  g.add(base, post, finial);
  return g;
}

export function buildInteriorArena(textures: GMTextureSet): GMInteriorRefs {
  const group = new THREE.Group();
  const obstacles: GMCoverObstacle[] = [];
  const smokePuffs: GMSmokePuff[] = [];
  const chandeliers: THREE.Group[] = [];

  const brassMat = new THREE.MeshStandardMaterial({
    map: textures.brushedBrassMap,
    color: '#cca555',
    roughness: 0.26,
    metalness: 0.86,
  });

  // Floor: 44m x 34m polished Nero Marquina veined marble with bump + roughness contrast
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(44, 34),
    new THREE.MeshStandardMaterial({
      map: textures.marbleMap,
      roughnessMap: textures.marbleRoughness,
      bumpMap: textures.marbleBump,
      bumpScale: 0.02,
      roughness: 0.24,
      metalness: 0.28,
    })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  // Grand crimson & gold woven Persian runner rug
  const rug = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 21),
    new THREE.MeshStandardMaterial({
      map: textures.rugMap,
      bumpMap: textures.rugBump,
      bumpScale: 0.03,
      roughness: 0.94,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0, 0.012, 1.5);
  rug.receiveShadow = true;
  group.add(rug);

  // Ornate lobby walls with mahogany wainscoting & raised relief bump
  const wallMat = new THREE.MeshStandardMaterial({
    map: textures.wallPanelMap,
    bumpMap: textures.wallPanelBump,
    bumpScale: 0.06,
    roughness: 0.62,
    metalness: 0.1,
  });
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(44, 11, 0.8), wallMat);
  backWall.position.set(0, 5.5, -17.2);
  backWall.receiveShadow = true;
  group.add(backWall);

  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.8, 11, 34.8), wallMat);
  leftWall.position.set(-22.2, 5.5, 0);
  leftWall.receiveShadow = true;
  group.add(leftWall);

  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.8, 11, 34.8), wallMat);
  rightWall.position.set(22.2, 5.5, 0);
  rightWall.receiveShadow = true;
  group.add(rightWall);

  // Framed luxury abstract lobby artwork along left & right walls
  for (const wz of [-6, 4]) {
    const artL = buildFramedArt(textures);
    artL.position.set(-21.7, 3.85, wz);
    artL.rotation.y = Math.PI / 2;
    const artR = buildFramedArt(textures);
    artR.position.set(21.7, 3.85, wz);
    artR.rotation.y = -Math.PI / 2;
    group.add(artL, artR);
  }

  // Front entrance glass curtain wall with architectural brass mullions & double doors
  const glassWallMat = new THREE.MeshStandardMaterial({
    color: '#1b2c40',
    transparent: true,
    opacity: 0.28,
    roughness: 0.08,
    metalness: 0.85,
  });
  const frontLeftGlass = new THREE.Mesh(new THREE.BoxGeometry(16.5, 11, 0.25), glassWallMat);
  frontLeftGlass.position.set(-13.75, 5.5, 17);
  const frontRightGlass = new THREE.Mesh(new THREE.BoxGeometry(16.5, 11, 0.25), glassWallMat);
  frontRightGlass.position.set(13.75, 5.5, 17);
  const frontHeader = new THREE.Mesh(new THREE.BoxGeometry(11, 6.2, 0.4), wallMat);
  frontHeader.position.set(0, 7.9, 17);
  group.add(frontLeftGlass, frontRightGlass, frontHeader);

  // Mullion dividers along front glass curtain wall
  for (const mx of [-20, -16, -12, -8, 8, 12, 16, 20]) {
    const mul = new THREE.Mesh(new THREE.BoxGeometry(0.16, 11, 0.34), brassMat);
    mul.position.set(mx, 5.5, 17);
    group.add(mul);
  }
  const frameLeft = new THREE.Mesh(new THREE.BoxGeometry(0.46, 5.0, 0.6), brassMat);
  frameLeft.position.set(-5.4, 2.5, 17);
  const frameRight = frameLeft.clone();
  frameRight.position.x = 5.4;
  const frameTop = new THREE.Mesh(new THREE.BoxGeometry(11.3, 0.42, 0.62), brassMat);
  frameTop.position.set(0, 4.95, 17);
  group.add(frameLeft, frameRight, frameTop);

  // Ceiling with coffered walnut beams & brass corner inlays
  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(44.8, 35.2),
    new THREE.MeshStandardMaterial({ color: '#1e1916', roughness: 0.8 })
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = 11.0;
  group.add(ceiling);

  const beamMat = new THREE.MeshStandardMaterial({
    map: textures.woodMap,
    roughness: 0.56,
    metalness: 0.08,
  });
  for (const bz of [-10, -2, 6, 14]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(44.2, 0.52, 0.68), beamMat);
    beam.position.set(0, 10.74, bz);
    group.add(beam);
  }
  for (const bx of [-11, 0, 11]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.52, 34.2), beamMat);
    beam.position.set(bx, 10.74, 0);
    group.add(beam);
  }

  // Mezzanine balcony along back wall
  const mezzDeck = new THREE.Mesh(
    new THREE.BoxGeometry(43.2, 0.55, 5.2),
    new THREE.MeshStandardMaterial({
      map: textures.woodMap,
      roughnessMap: textures.woodRoughness,
      roughness: 0.5,
    })
  );
  mezzDeck.position.set(0, 6.4, -14.5);
  group.add(mezzDeck);
  const mezzFascia = new THREE.Mesh(new THREE.BoxGeometry(43.3, 0.16, 0.16), brassMat);
  mezzFascia.position.set(0, 6.66, -11.9);
  const mezzRail = new THREE.Mesh(new THREE.BoxGeometry(42.5, 0.12, 0.18), brassMat);
  mezzRail.position.set(0, 7.65, -12.0);
  group.add(mezzFascia, mezzRail);
  for (let rx = -20; rx <= 20; rx += 2.2) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.0, 8), brassMat);
    post.position.set(rx, 7.15, -12.0);
    group.add(post);
  }

  // Twin grand staircases on back corners with brass handrails
  const stairMat = new THREE.MeshStandardMaterial({
    color: '#34241c',
    map: textures.woodMap,
    roughness: 0.55,
  });
  for (const dir of [-1, 1]) {
    for (let s = 0; s < 10; s++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.58, 0.9), stairMat);
      step.position.set(dir * (16.5 - s * 0.25), 0.35 + s * 0.58, -8.5 - s * 0.65);
      const lip = new THREE.Mesh(new THREE.BoxGeometry(3.22, 0.04, 0.08), brassMat);
      lip.position.set(dir * (16.5 - s * 0.25), 0.65 + s * 0.58, -8.05 - s * 0.65);
      group.add(step, lip);
    }
  }

  // Back wall Grand Meridian emblem plaque
  const lobbyEmblem = new THREE.Mesh(
    new THREE.PlaneGeometry(11.5, 2.2),
    new THREE.MeshBasicMaterial({ map: textures.hotelSignMap })
  );
  lobbyEmblem.position.set(0, 9.0, -16.7);
  group.add(lobbyEmblem);

  // Sculpted brass wall sconces with frosted warm glass tubes
  const sconceGlowMat = new THREE.MeshBasicMaterial({ color: '#ffdfa0' });
  for (const wx of [-21.65, 21.65]) {
    for (const wz of [-10, -2, 6, 12]) {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.15, 0.28), brassMat);
      plate.position.set(wx, 4.4, wz);
      const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.82, 10), sconceGlowMat);
      shade.position.set(wx + (wx < 0 ? 0.14 : -0.14), 4.4, wz);
      group.add(plate, shade);
    }
  }

  // Velvet-rope brass stanchions framing the central entry aisle
  const ropeMat = new THREE.MeshStandardMaterial({ color: '#7a1926', roughness: 0.92 });
  for (const sx of [-2.4, 2.4]) {
    const s1 = buildStanchion(brassMat);
    s1.position.set(sx, 0, 14.8);
    const s2 = buildStanchion(brassMat);
    s2.position.set(sx, 0, 12.2);
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 2.6, 8), ropeMat);
    rope.rotation.x = Math.PI / 2;
    rope.position.set(sx, 0.78, 13.5);
    group.add(s1, s2, rope);
  }

  // 3 grand crystal chandeliers hanging from ceiling
  const chandelierPositions: Array<[number, number]> = [
    [0, 1.0],
    [-11.5, -2.5],
    [11.5, -2.5],
  ];
  chandelierPositions.forEach(([cx, cz]) => {
    const ch = buildChandelier(textures);
    ch.position.set(cx, 8.85, cz);
    group.add(ch);
    chandeliers.push(ch);
  });

  // Helper to register cover furniture obstacle with real AABB + cover slots
  const addCoverObstacle = (
    id: string,
    kind: GMCoverObstacle['kind'],
    cx: number,
    cz: number,
    w: number,
    d: number,
    h: number,
    mesh: THREE.Object3D
  ): void => {
    mesh.position.set(cx, 0, cz);
    group.add(mesh);
    obstacles.push({
      id,
      kind,
      minX: cx - w / 2,
      maxX: cx + w / 2,
      minZ: cz - d / 2,
      maxZ: cz + d / 2,
      height: h,
      blocksBullets: true,
      coverSlots: [
        { x: cx, z: cz - d / 2 - 0.85, normalX: 0, normalZ: -1 },
        { x: cx, z: cz + d / 2 + 0.85, normalX: 0, normalZ: 1 },
        { x: cx - w / 2 - 0.85, z: cz, normalX: -1, normalZ: 0 },
        { x: cx + w / 2 + 0.85, z: cz, normalX: 1, normalZ: 0 },
      ],
    });
  };

  // --- 10 PRIMARY COVER OBJECTS (index 0..9 align with INITIAL_ENEMY_CONFIGS) ---
  addCoverObstacle('sofa_0', 'sofa', -10.5, 6.2, 4.2, 1.35, 1.25, buildSofa(textures, 4.2, 1.35, 0));
  addCoverObstacle('sofa_1', 'sofa', 10.5, 6.2, 4.2, 1.35, 1.25, buildSofa(textures, 4.2, 1.35, 0));
  addCoverObstacle('col_2', 'column', -14.2, 0.2, 1.85, 1.85, 10.5, buildFlutedColumn(textures));
  addCoverObstacle('sofa_3', 'sofa', -5.4, 1.2, 3.8, 1.35, 1.25, buildSofa(textures, 3.8, 1.35, 0, true));
  addCoverObstacle('sofa_4', 'sofa', 5.4, 1.2, 3.8, 1.35, 1.25, buildSofa(textures, 3.8, 1.35, 0));
  addCoverObstacle('col_5', 'column', 14.2, 0.2, 1.85, 1.85, 10.5, buildFlutedColumn(textures));
  addCoverObstacle('col_6', 'column', -10.5, -5.2, 1.85, 1.85, 10.5, buildFlutedColumn(textures));

  // 7: Grand central mahogany & marble reception desk
  const desk = new THREE.Group();
  const deskWood = new THREE.MeshStandardMaterial({
    map: textures.woodMap,
    roughnessMap: textures.woodRoughness,
    roughness: 0.4,
    metalness: 0.08,
  });
  const deskTopMat = new THREE.MeshStandardMaterial({
    color: '#ece3d3',
    roughness: 0.18,
    metalness: 0.14,
  });
  const deskBody = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.22, 1.65), deskWood);
  deskBody.position.y = 0.61;
  deskBody.castShadow = true;
  deskBody.receiveShadow = true;
  const deskTop = new THREE.Mesh(new THREE.BoxGeometry(7.56, 0.16, 1.94), deskTopMat);
  deskTop.position.y = 1.26;
  const deskTrim = new THREE.Mesh(new THREE.BoxGeometry(7.38, 0.08, 1.78), brassMat);
  deskTrim.position.y = 0.94;
  const deskToeKick = new THREE.Mesh(new THREE.BoxGeometry(7.26, 0.12, 1.72), brassMat);
  deskToeKick.position.y = 0.06;
  const deskBell = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), brassMat);
  deskBell.scale.set(1, 0.72, 1);
  deskBell.position.set(1.85, 1.38, 0.22);

  // Brass concierge lamps with warm shades
  for (const lx of [-2.45, 2.45]) {
    const lStem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.09, 0.56, 10), brassMat);
    lStem.position.set(lx, 1.6, -0.2);
    const lShade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.26, 0.24, 14),
      new THREE.MeshBasicMaterial({ color: '#ffe4a8' })
    );
    lShade.position.set(lx, 1.88, -0.2);
    desk.add(lStem, lShade);
  }
  // Dual front-desk monitor screens
  const screenMat = new THREE.MeshStandardMaterial({
    color: '#172230',
    emissive: '#1e354f',
    emissiveIntensity: 0.4,
    roughness: 0.12,
    metalness: 0.7,
  });
  for (const sx of [-0.7, 0.7]) {
    const mon = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.36, 0.04), screenMat);
    mon.position.set(sx, 1.56, -0.35);
    desk.add(mon);
  }
  desk.add(deskBody, deskTop, deskTrim, deskToeKick, deskBell);
  addContactShadow(desk, textures, 4.1, 1.4);
  addCoverObstacle('desk_7', 'desk', 0, -9.2, 7.4, 1.85, 1.38, desk);

  addCoverObstacle('col_8', 'column', 10.5, -5.2, 1.85, 1.85, 10.5, buildFlutedColumn(textures));

  // 9 & 10: Entry marble planter barricades with sculpted layered foliage
  const buildPlanter = (): THREE.Group => {
    const p = new THREE.Group();
    const stoneMat = new THREE.MeshStandardMaterial({
      color: '#2c2622',
      bumpMap: textures.marbleBump,
      bumpScale: 0.015,
      roughness: 0.46,
    });
    const box = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.92, 1.15), stoneMat);
    box.position.y = 0.46;
    box.castShadow = true;
    const lip = new THREE.Mesh(new THREE.BoxGeometry(3.32, 0.1, 1.26), brassMat);
    lip.position.y = 0.93;
    const soil = new THREE.Mesh(
      new THREE.BoxGeometry(2.9, 0.1, 0.9),
      new THREE.MeshStandardMaterial({ color: '#1b1410', roughness: 0.96 })
    );
    soil.position.y = 0.96;
    const hedgeMat = new THREE.MeshStandardMaterial({ color: '#214729', roughness: 0.86 });
    const leafMat = new THREE.MeshStandardMaterial({ color: '#2f5d38', roughness: 0.82 });
    for (const fx of [-0.95, 0, 0.95]) {
      const bush = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), hedgeMat);
      bush.position.set(fx, 1.22, 0);
      bush.scale.set(1.06, 0.78, 0.88);
      const top = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 8), leafMat);
      top.position.set(fx + 0.1, 1.44, -0.05);
      p.add(bush, top);
    }
    p.add(box, lip, soil);
    addContactShadow(p, textures, 1.9, 0.9);
    return p;
  };
  addCoverObstacle('planter_9', 'planter', -4.2, 10.2, 3.2, 1.2, 1.4, buildPlanter());
  addCoverObstacle('planter_10', 'planter', 4.2, 10.2, 3.2, 1.2, 1.4, buildPlanter());

  // Side sofas & beveled marble coffee tables
  addCoverObstacle('sofa_left_side', 'sofa', -17.6, -7.2, 3.8, 1.3, 1.25, buildSofa(textures, 3.8, 1.3, 0, true));
  addCoverObstacle('sofa_right_side', 'sofa', 17.6, -7.2, 3.8, 1.3, 1.25, buildSofa(textures, 3.8, 1.3, 0));

  const buildCoffeeTable = (flipped = false): THREE.Group => {
    const t = new THREE.Group();
    const top = new THREE.Mesh(
      new THREE.BoxGeometry(2.34, 0.11, 1.12),
      new THREE.MeshStandardMaterial({ color: '#e2d8c7', roughness: 0.16, metalness: 0.16 })
    );
    top.position.y = 0.56;
    top.castShadow = true;
    const edge = new THREE.Mesh(new THREE.BoxGeometry(2.36, 0.04, 1.14), brassMat);
    edge.position.y = 0.51;
    // Open architectural brass legs & lower shelf
    for (const lx of [-0.95, 0.95]) {
      for (const lz of [-0.4, 0.4]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.5, 8), brassMat);
        leg.position.set(lx, 0.25, lz);
        t.add(leg);
      }
    }
    const shelf = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 0.05, 0.78),
      new THREE.MeshStandardMaterial({ color: '#2b221c', roughness: 0.55 })
    );
    shelf.position.y = 0.18;
    t.add(top, edge, shelf);
    if (flipped) {
      t.rotation.x = 0.42;
      t.position.y = 0.22;
    }
    addContactShadow(t, textures, 1.3, 0.8);
    return t;
  };
  addCoverObstacle('table_center_l', 'table', -10.5, 8.6, 2.3, 1.1, 0.72, buildCoffeeTable(false));
  addCoverObstacle('table_center_r', 'table', 10.5, 8.6, 2.3, 1.1, 0.78, buildCoffeeTable(true));

  // Decorative brass luggage cart near left reception corner
  const cart = new THREE.Group();
  const cartDeck = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.14, 0.82), ropeMat);
  cartDeck.position.y = 0.22;
  const cartRim = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.08, 0.88), brassMat);
  cartRim.position.y = 0.15;
  const archL = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.03, 8, 16, Math.PI), brassMat);
  archL.position.set(0, 1.62, 0);
  for (const cx of [-0.52, 0.52]) {
    const upright = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.4, 8), brassMat);
    upright.position.set(cx, 0.92, 0);
    cart.add(upright);
  }
  const bagMat = new THREE.MeshStandardMaterial({ color: '#4a2e1e', roughness: 0.65 });
  const suitcase = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.46, 0.32), bagMat);
  suitcase.position.set(-0.22, 0.52, 0);
  cart.add(cartDeck, cartRim, archL, suitcase);
  cart.position.set(-7.6, 0, -10.2);
  cart.rotation.y = 0.4;
  addContactShadow(cart, textures, 0.8, 0.55);
  group.add(cart);

  // Subtle scattered marble debris chunks
  const debrisMat = new THREE.MeshStandardMaterial({
    color: '#756c62',
    bumpMap: textures.marbleBump,
    bumpScale: 0.03,
    roughness: 0.82,
  });
  const debrisCoords: Array<[number, number, number]> = [
    [-7.8, 4.6, 0.3],
    [6.4, 3.8, 0.5],
    [-2.6, -4.1, 0.8],
    [4.2, -5.2, 0.1],
    [-13.0, -3.5, 0.4],
    [12.8, -1.8, 0.6],
    [0.8, 6.8, 0.25],
    [-6.9, 11.4, 0.35],
    [8.2, 11.2, 0.7],
  ];
  debrisCoords.forEach(([dx, dz, rot], idx) => {
    const chunk = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.16 + (idx % 3) * 0.07, 1),
      debrisMat
    );
    chunk.position.set(dx, 0.07, dz);
    chunk.rotation.set(rot, rot * 2, 0);
    chunk.scale.set(1.45, 0.42, 1.05);
    group.add(chunk);
  });

  // Emergency pulsing ceiling strobe beacon
  const emergencyBeaconMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 12, 12),
    new THREE.MeshBasicMaterial({ color: '#ff3b30' })
  );
  emergencyBeaconMesh.position.set(0, 10.6, -8.5);
  group.add(emergencyBeaconMesh);

  const emergencyStrobe = new THREE.PointLight('#ff4030', 14, 24, 1.8);
  emergencyStrobe.position.set(0, 9.6, -8.5);
  group.add(emergencyStrobe);

  // Subtle interior smoke drifting across the battle-damaged lobby
  const interiorSmokeSpots: Array<[number, number, number, number]> = [
    [-8.5, 1.6, 2.0, 5.8],
    [9.2, 1.8, -1.5, 6.4],
    [0.0, 2.2, -6.5, 7.2],
    [-13.5, 1.5, -6.5, 5.5],
    [13.5, 1.5, -5.8, 5.5],
  ];
  interiorSmokeSpots.forEach(([sx, sy, sz, scale], idx) => {
    const mat = new THREE.SpriteMaterial({
      map: textures.smokeSprite,
      color: '#a8a29c',
      transparent: true,
      opacity: 0.17,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(sx, sy, sz);
    sprite.scale.set(scale, scale, 1);
    group.add(sprite);
    smokePuffs.push({
      sprite,
      baseX: sx,
      baseY: sy,
      baseZ: sz,
      speed: 0.45 + (idx % 2) * 0.2,
      phase: idx * 1.1,
      maxRise: 2.2,
      baseScale: scale,
    });
  });

  return {
    group,
    obstacles,
    smokePuffs,
    emergencyStrobe,
    emergencyBeaconMesh,
    chandeliers,
    dispose: () => disposeGroup(group),
  };
}

export function buildHeroModel(textures: GMTextureSet): GMHeroRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const jacketMat = new THREE.MeshStandardMaterial({ color: '#1a202a', roughness: 0.72, metalness: 0.12 });
  const vestMat = new THREE.MeshStandardMaterial({ color: '#2b333e', roughness: 0.48, metalness: 0.34 });
  const pouchMat = new THREE.MeshStandardMaterial({ color: '#202630', roughness: 0.68, metalness: 0.18 });
  const accentMat = new THREE.MeshStandardMaterial({
    map: textures.brushedBrassMap,
    color: '#d4af5f',
    roughness: 0.24,
    metalness: 0.88,
  });
  const pantsMat = new THREE.MeshStandardMaterial({ color: '#14181f', roughness: 0.82 });
  const padMat = new THREE.MeshStandardMaterial({ color: '#222730', roughness: 0.38, metalness: 0.48 });
  const bootMat = new THREE.MeshStandardMaterial({ color: '#0d0f13', roughness: 0.42, metalness: 0.24 });
  const skinMat = new THREE.MeshStandardMaterial({ color: '#c99b7b', roughness: 0.64 });
  const hairMat = new THREE.MeshStandardMaterial({ color: '#1a1412', roughness: 0.82 });
  const gunMetal = new THREE.MeshStandardMaterial({ color: '#252a32', roughness: 0.24, metalness: 0.88 });
  const gunDark = new THREE.MeshStandardMaterial({ color: '#111418', roughness: 0.46, metalness: 0.58 });
  const lensMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 0.5, roughness: 0.08, metalness: 0.9 });

  // Sculpted tactical torso (tapered chest + plate carrier + pouches + comms radio + pack)
  const torso = new THREE.Group();
  torso.position.y = 0.96;

  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.19, 0.58, 14), jacketMat);
  chest.scale.set(1.12, 1, 0.66);
  chest.position.y = 0.3;
  chest.castShadow = true;

  const shoulderYoke = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.44, 6, 10), jacketMat);
  shoulderYoke.rotation.z = Math.PI / 2;
  shoulderYoke.position.set(0, 0.52, 0);

  const armorFront = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.4, 0.34), vestMat);
  armorFront.position.set(0, 0.33, 0);
  armorFront.castShadow = true;

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.135, 0.12, 12), vestMat);
  collar.position.set(0, 0.6, 0);

  const strapL = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.48, 0.37), accentMat);
  strapL.position.set(-0.14, 0.33, 0);
  const strapR = strapL.clone();
  strapR.position.x = 0.14;

  // Front modular mag pouches
  for (const px of [-0.11, 0, 0.11]) {
    const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.12, 0.07), pouchMat);
    pouch.position.set(px, 0.18, -0.19);
    torso.add(pouch);
  }
  // Tactical belt + holster
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.095, 14), bootMat);
  belt.scale.set(1.16, 1, 0.72);
  belt.position.y = 0.04;
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.075, 0.04), accentMat);
  buckle.position.set(0, 0.04, -0.165);

  // Back pack + radio antenna
  const backPack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 0.15), vestMat);
  backPack.position.set(0, 0.35, 0.2);
  const packTop = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.3, 10), vestMat);
  packTop.rotation.z = Math.PI / 2;
  packTop.position.set(0, 0.52, 0.2);
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.36, 6), gunDark);
  antenna.position.set(-0.12, 0.66, 0.2);

  torso.add(chest, shoulderYoke, armorFront, collar, strapL, strapR, belt, buckle, backPack, packTop, antenna);
  bodyPivot.add(torso);

  // Contoured rounded head + hair + tactical headset
  const head = new THREE.Group();
  head.position.set(0, 0.65, 0);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.148, 14, 14), skinMat);
  skull.scale.set(0.94, 1.08, 1.02);
  skull.position.y = 0.15;
  skull.castShadow = true;

  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.156, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
    hairMat
  );
  hair.scale.set(0.96, 1.04, 1.05);
  hair.position.set(0, 0.17, 0.012);

  // Comms earcups & headband
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.156, 0.018, 8, 18, Math.PI), accentMat);
  band.position.set(0, 0.17, 0.01);
  for (const ex of [-0.148, 0.148]) {
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.04, 10), padMat);
    cup.rotation.z = Math.PI / 2;
    cup.position.set(ex, 0.15, 0.01);
    head.add(cup);
  }
  const mic = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.12, 6), gunDark);
  mic.rotation.z = Math.PI / 2.2;
  mic.position.set(-0.09, 0.1, -0.11);
  head.add(skull, hair, band, mic);
  torso.add(head);

  // Composite rounded legs with tactical knee pads & contoured boots
  const buildLeg = (xOffset: number): THREE.Group => {
    const leg = new THREE.Group();
    leg.position.set(xOffset, 0.94, 0);
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.092, 0.28, 6, 12), pantsMat);
    thigh.position.y = -0.22;
    thigh.castShadow = true;
    const knee = new THREE.Mesh(new THREE.SphereGeometry(0.088, 10, 8), padMat);
    knee.position.set(0, -0.43, -0.04);
    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.078, 0.28, 6, 12), pantsMat);
    shin.position.y = -0.63;
    const bootShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.086, 0.092, 0.14, 10), bootMat);
    bootShaft.position.y = -0.78;
    const bootFoot = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.3), bootMat);
    bootFoot.position.set(0, -0.88, -0.055);
    leg.add(thigh, knee, shin, bootShaft, bootFoot);
    return leg;
  };
  const leftLeg = buildLeg(-0.14);
  const rightLeg = buildLeg(0.14);
  bodyPivot.add(leftLeg, rightLeg);

  // Rounded tactical arms with shoulder pauldrons & armored gloves
  const buildArm = (xOffset: number): THREE.Group => {
    const arm = new THREE.Group();
    arm.position.set(xOffset, 0.51, 0);
    const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), padMat);
    pauldron.position.set(xOffset > 0 ? 0.015 : -0.015, 0.01, 0);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.18, 6, 10), jacketMat);
    upper.position.y = -0.13;
    const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.068, 8, 8), padMat);
    elbow.position.y = -0.25;
    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.17, 6, 10), jacketMat);
    forearm.position.y = -0.36;
    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.066, 8, 8), bootMat);
    glove.position.y = -0.49;
    arm.add(pauldron, upper, elbow, forearm, glove);
    return arm;
  };
  const leftArm = buildArm(-0.31);
  const rightArm = buildArm(0.31);
  torso.add(leftArm, rightArm);

  // High-detail composite tactical carbine
  const gunGroup = new THREE.Group();
  gunGroup.position.set(0.02, -0.47, 0.06);
  gunGroup.rotation.x = -Math.PI / 2;

  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.135, 0.44), gunMetal);
  const handguard = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.046, 0.28, 8), gunDark);
  handguard.rotation.x = Math.PI / 2;
  handguard.position.set(0, 0.025, -0.29);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.022, 0.26, 10), gunMetal);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.025, -0.46);
  const suppressor = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.12, 10), gunDark);
  suppressor.rotation.x = Math.PI / 2;
  suppressor.position.set(0, 0.025, -0.58);

  // Holographic sight + tinted lens
  const opticBase = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.068, 0.14), gunDark);
  opticBase.position.set(0, 0.098, -0.02);
  const opticLens = new THREE.Mesh(new THREE.PlaneGeometry(0.042, 0.042), lensMat);
  opticLens.position.set(0, 0.102, 0.052);

  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.115, 0.23), gunDark);
  stock.position.set(0, -0.01, 0.31);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.13, 0.075), gunDark);
  grip.position.set(0, -0.105, 0.1);
  grip.rotation.x = 0.25;
  const foregrip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.095, 8), gunDark);
  foregrip.position.set(0, -0.052, -0.26);
  const magazine = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.2, 0.088), accentMat);
  magazine.position.set(0, -0.14, -0.08);
  magazine.rotation.x = 0.12;
  gunGroup.add(receiver, handguard, barrel, suppressor, opticBase, opticLens, stock, grip, foregrip, magazine);

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.025, -0.65);
  gunGroup.add(muzzlePoint);

  const muzzleFlash = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: textures.muzzleSprite,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  muzzleFlash.position.set(0, 0.025, -0.68);
  muzzleFlash.scale.set(0.75, 0.75, 1);
  gunGroup.add(muzzleFlash);

  const laserGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0.025, -0.62),
    new THREE.Vector3(0, 0.025, -16),
  ]);
  const laserLine = new THREE.Line(
    laserGeo,
    new THREE.LineBasicMaterial({ color: '#ff5247', transparent: true, opacity: 0.26 })
  );
  gunGroup.add(laserLine);

  rightArm.add(gunGroup);
  addContactShadow(root, textures, 0.5, 0.5);

  return {
    root,
    bodyPivot,
    torso,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    gunGroup,
    magazine,
    muzzleFlash,
    muzzlePoint,
    laserLine,
    dispose: () => disposeGroup(root),
  };
}

const ARCHETYPE_COLORS: Record<
  GMEnemyArchetype,
  { suit: string; vest: string; accent: string; headGear: 'helmet' | 'hood' | 'cap' | 'visor' }
> = {
  vanguard: { suit: '#3a2224', vest: '#1d1315', accent: '#ef5350', headGear: 'helmet' },
  enforcer: { suit: '#292f38', vest: '#3f2920', accent: '#f59e0b', headGear: 'visor' },
  recon: { suit: '#21312e', vest: '#141e1c', accent: '#38bdf8', headGear: 'hood' },
  breacher: { suit: '#33293b', vest: '#1e1724', accent: '#fb7185', headGear: 'cap' },
};

export function buildEnemyModel(archetype: GMEnemyArchetype, textures: GMTextureSet): GMEnemyRig {
  const palette = ARCHETYPE_COLORS[archetype];
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const suitMat = new THREE.MeshStandardMaterial({ color: palette.suit, roughness: 0.78, metalness: 0.08 });
  const vestMat = new THREE.MeshStandardMaterial({ color: palette.vest, roughness: 0.46, metalness: 0.34 });
  const padMat = new THREE.MeshStandardMaterial({ color: '#1b1e24', roughness: 0.36, metalness: 0.52 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: palette.accent,
    emissive: palette.accent,
    emissiveIntensity: 0.42,
    roughness: 0.32,
    metalness: 0.35,
  });
  const skinMat = new THREE.MeshStandardMaterial({ color: '#b58d72', roughness: 0.68 });
  const bootMat = new THREE.MeshStandardMaterial({ color: '#111316', roughness: 0.44, metalness: 0.2 });
  const gunMat = new THREE.MeshStandardMaterial({ color: '#1c2026', roughness: 0.26, metalness: 0.86 });

  const flashMaterials = [suitMat, vestMat, accentMat];
  const baseEmissives = flashMaterials.map((m) => m.emissiveIntensity);

  // Tapered armored torso
  const torso = new THREE.Group();
  torso.position.y = 0.94;
  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.19, 0.56, 12), suitMat);
  chest.scale.set(1.1, 1, 0.66);
  chest.position.y = 0.3;
  chest.castShadow = true;

  const shoulderYoke = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.42, 6, 10), suitMat);
  shoulderYoke.rotation.z = Math.PI / 2;
  shoulderYoke.position.y = 0.51;

  const rig = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.38, 0.33), vestMat);
  rig.position.y = 0.31;
  rig.castShadow = true;

  const chestStrip = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 0.355), accentMat);
  chestStrip.position.y = 0.41;

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.085, 12), bootMat);
  belt.scale.set(1.12, 1, 0.7);
  belt.position.y = 0.04;

  torso.add(chest, shoulderYoke, rig, chestStrip, belt);
  bodyPivot.add(torso);

  // Contoured head + distinctive rounded archetype headgear
  const head = new THREE.Group();
  head.position.set(0, 0.64, 0);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.145, 12, 12), skinMat);
  skull.scale.set(0.95, 1.06, 1.0);
  skull.position.y = 0.14;
  head.add(skull);

  if (palette.headGear === 'helmet') {
    const helm = new THREE.Mesh(
      new THREE.SphereGeometry(0.17, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.64),
      vestMat
    );
    helm.position.set(0, 0.17, 0.01);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.072, 0.065), accentMat);
    visor.position.set(0, 0.16, -0.135);
    const nvgMount = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.06), padMat);
    nvgMount.position.set(0, 0.26, -0.14);
    head.add(helm, visor, nvgMount);
  } else if (palette.headGear === 'visor') {
    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.175, 12, 12), vestMat);
    helm.scale.set(1.02, 0.94, 1.05);
    helm.position.set(0, 0.18, 0);
    const gog = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.088, 0.075), accentMat);
    gog.position.set(0, 0.16, -0.14);
    head.add(helm, gog);
  } else if (palette.headGear === 'hood') {
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.178, 12, 12), suitMat);
    hood.scale.set(1.02, 1.12, 1.12);
    hood.position.set(0, 0.16, 0.025);
    const mask = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.11, 10), accentMat);
    mask.position.set(0, 0.11, -0.09);
    head.add(hood, mask);
  } else {
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.158, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
      vestMat
    );
    cap.position.set(0, 0.18, 0);
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.025, 0.16), vestMat);
    brim.position.set(0, 0.21, -0.14);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.156, 0.022, 8, 16), accentMat);
    band.rotation.x = Math.PI / 2;
    band.position.set(0, 0.21, 0);
    head.add(cap, brim, band);
  }
  torso.add(head);

  // Rounded legs with knee pads & boots
  const buildLeg = (xOffset: number): THREE.Group => {
    const leg = new THREE.Group();
    leg.position.set(xOffset, 0.92, 0);
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.26, 6, 10), suitMat);
    thigh.position.y = -0.22;
    thigh.castShadow = true;
    const knee = new THREE.Mesh(new THREE.SphereGeometry(0.082, 8, 8), padMat);
    knee.position.set(0, -0.42, -0.04);
    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.076, 0.26, 6, 10), suitMat);
    shin.position.y = -0.61;
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.13, 0.29), bootMat);
    boot.position.set(0, -0.86, -0.045);
    leg.add(thigh, knee, shin, boot);
    return leg;
  };
  const leftLeg = buildLeg(-0.14);
  const rightLeg = buildLeg(0.14);
  bodyPivot.add(leftLeg, rightLeg);

  // Rounded arms + Weapon
  const buildArm = (xOffset: number): THREE.Group => {
    const arm = new THREE.Group();
    arm.position.set(xOffset, 0.51, 0);
    const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), padMat);
    pauldron.position.set(xOffset > 0 ? 0.015 : -0.015, 0.01, 0);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.066, 0.18, 6, 10), suitMat);
    upper.position.y = -0.14;
    const lower = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.18, 6, 10), suitMat);
    lower.position.y = -0.35;
    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.062, 8, 8), bootMat);
    glove.position.y = -0.48;
    arm.add(pauldron, upper, lower, glove);
    return arm;
  };
  const leftArm = buildArm(-0.31);
  const rightArm = buildArm(0.31);
  torso.add(leftArm);

  const gunGroup = new THREE.Group();
  gunGroup.position.set(-0.04, -0.46, 0.06);
  gunGroup.rotation.x = -Math.PI / 2;
  const gunBody = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.44), gunMat);
  const gunBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.28, 8), gunMat);
  gunBarrel.rotation.x = Math.PI / 2;
  gunBarrel.position.set(0, 0.02, -0.32);
  const gunMag = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.075), vestMat);
  gunMag.position.set(0, -0.12, -0.06);
  const gunOptic = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.1), padMat);
  gunOptic.position.set(0, 0.085, -0.02);
  gunGroup.add(gunBody, gunBarrel, gunMag, gunOptic);

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.02, -0.48);
  gunGroup.add(muzzlePoint);

  const muzzleFlash = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: textures.muzzleSprite,
      color: '#ff9040',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  muzzleFlash.position.set(0, 0.02, -0.5);
  muzzleFlash.scale.set(0.58, 0.58, 1);
  gunGroup.add(muzzleFlash);

  rightArm.add(gunGroup);
  torso.add(rightArm);

  // Diegetic overhead 3-pip HP bar (reflects exact 3 hits to defeat)
  const hpBarGroup = new THREE.Group();
  hpBarGroup.position.set(0, 2.24, 0);
  const barBack = new THREE.Mesh(
    new THREE.PlaneGeometry(0.86, 0.16),
    new THREE.MeshBasicMaterial({ color: '#111418', transparent: true, opacity: 0.85, side: THREE.DoubleSide })
  );
  hpBarGroup.add(barBack);

  const hpPips: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const pip = new THREE.Mesh(
      new THREE.PlaneGeometry(0.22, 0.08),
      new THREE.MeshBasicMaterial({ color: '#ef4444', side: THREE.DoubleSide })
    );
    pip.position.set((i - 1) * 0.26, 0, 0.01);
    hpBarGroup.add(pip);
    hpPips.push(pip);
  }
  root.add(hpBarGroup);

  addContactShadow(root, textures, 0.48, 0.48);

  return {
    root,
    bodyPivot,
    torso,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    gunGroup,
    muzzleFlash,
    muzzlePoint,
    hpBarGroup,
    hpPips,
    flashMaterials,
    baseEmissives,
    dispose: () => disposeGroup(root),
  };
}

export function buildAmmoPickupModel(textures: GMTextureSet): GMAmmoPickupRig {
  const root = new THREE.Group();
  const cratePivot = new THREE.Group();
  root.add(cratePivot);

  const crateMat = new THREE.MeshStandardMaterial({
    map: textures.ammoCrateMap,
    roughness: 0.42,
    metalness: 0.38,
    emissive: '#3d2c08',
    emissiveIntensity: 0.45,
  });
  const latchMat = new THREE.MeshStandardMaterial({
    map: textures.brushedBrassMap,
    color: '#e5b84b',
    roughness: 0.22,
    metalness: 0.88,
  });

  const box = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.46, 0.56), crateMat);
  box.position.y = 0.38;
  box.castShadow = true;
  cratePivot.add(box);

  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.08, 0.6), latchMat);
  lid.position.y = 0.63;
  cratePivot.add(lid);

  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.06, 0.08), latchMat);
  handle.position.y = 0.71;
  cratePivot.add(handle);

  const latchL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.04), latchMat);
  latchL.position.set(-0.22, 0.52, 0.3);
  const latchR = latchL.clone();
  latchR.position.x = 0.22;
  cratePivot.add(latchL, latchR);

  // Glowing ground beacon ring
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.68, 0.86, 32),
    new THREE.MeshBasicMaterial({
      color: '#fbbf24',
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  root.add(ring);

  addContactShadow(root, textures, 0.62, 0.5);

  return {
    root,
    cratePivot,
    ring,
    dispose: () => disposeGroup(root),
  };
}
