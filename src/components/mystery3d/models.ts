import * as THREE from 'three';
import type {
  Mystery3DContainerSpec,
  Mystery3DDoorSpec,
  Mystery3DDocumentSpec,
  Mystery3DItemSpec,
  Mystery3DLandmarkSpec,
  Mystery3DNpcSpec,
  Mystery3DSecretPassageSpec,
  Mystery3DSwitchSpec,
  Mystery3DTrapSpec,
} from '../../shared/types';
import { createDocumentTexture, createWoodPbrTextures, type PbrTextureSet } from './textures';

export function tagInteractable(
  root: THREE.Object3D,
  kind: string,
  id: string,
  label: string
): void {
  root.userData.interactKind = kind;
  root.userData.interactId = id;
  root.userData.interactLabel = label;
  root.traverse((child) => {
    child.userData.interactKind = kind;
    child.userData.interactId = id;
    child.userData.interactLabel = label;
  });
}

let cachedWoodPbr: PbrTextureSet | null = null;
function getSharedWoodPbr(): PbrTextureSet {
  if (!cachedWoodPbr) {
    cachedWoodPbr = createWoodPbrTextures('#4D2F21', 8);
  }
  return cachedWoodPbr;
}

export function buildDoorModel(
  spec: Mystery3DDoorSpec,
  accentHex: string,
  doorStyle: 'wood' | 'steel' | 'iron' = 'wood'
): {
  group: THREE.Group;
  hinge: THREE.Group;
  lockMesh: THREE.Mesh;
} {
  const group = new THREE.Group();
  group.position.set(spec.x, 0, spec.z);
  group.rotation.y = spec.rotY;

  const wood = getSharedWoodPbr();
  const frameMat = new THREE.MeshStandardMaterial({
    color: doorStyle === 'steel' ? '#2A3038' : doorStyle === 'iron' ? '#23262B' : '#201916',
    roughness: doorStyle === 'steel' ? 0.42 : 0.48,
    metalness: doorStyle === 'steel' ? 0.78 : doorStyle === 'iron' ? 0.65 : 0.25,
  });
  const leafMat =
    doorStyle === 'wood'
      ? new THREE.MeshStandardMaterial({
          map: wood.map,
          bumpMap: wood.bumpMap,
          bumpScale: 0.015,
          roughnessMap: wood.roughnessMap,
          color: '#6E4634',
          roughness: 0.55,
          metalness: 0.08,
        })
      : new THREE.MeshStandardMaterial({
          color: doorStyle === 'steel' ? '#4F5A66' : '#32373E',
          roughness: doorStyle === 'steel' ? 0.36 : 0.52,
          metalness: doorStyle === 'steel' ? 0.74 : 0.58,
        });
  const trimMat = new THREE.MeshStandardMaterial({
    color: doorStyle === 'steel' ? '#2E343D' : doorStyle === 'iron' ? '#1E2226' : '#2C1B14',
    roughness: 0.45,
    metalness: doorStyle === 'steel' ? 0.72 : 0.15,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: doorStyle === 'steel' ? '#CBD5E1' : doorStyle === 'iron' ? '#9CA3AF' : accentHex,
    roughness: 0.24,
    metalness: 0.88,
  });

  const jambW = 0.16;
  const doorW = spec.width;
  const doorH = spec.height;

  // Molded architectural door casing + cornice architrave
  const leftJamb = new THREE.Mesh(new THREE.BoxGeometry(jambW, doorH, 0.34), frameMat);
  leftJamb.position.set(-doorW / 2 - jambW / 2, doorH / 2, 0);
  const rightJamb = new THREE.Mesh(new THREE.BoxGeometry(jambW, doorH, 0.34), frameMat);
  rightJamb.position.set(doorW / 2 + jambW / 2, doorH / 2, 0);
  const leftPlinth = new THREE.Mesh(new THREE.BoxGeometry(jambW + 0.05, 0.2, 0.4), brassMat);
  leftPlinth.position.set(-doorW / 2 - jambW / 2, 0.1, 0);
  const rightPlinth = leftPlinth.clone();
  rightPlinth.position.x = doorW / 2 + jambW / 2;

  const header = new THREE.Mesh(new THREE.BoxGeometry(doorW + jambW * 2 + 0.12, 0.22, 0.38), frameMat);
  header.position.set(0, doorH + 0.11, 0);
  const crown = new THREE.Mesh(new THREE.BoxGeometry(doorW + jambW * 2 + 0.24, 0.08, 0.44), brassMat);
  crown.position.set(0, doorH + 0.24, 0);

  leftJamb.castShadow = true;
  rightJamb.castShadow = true;
  header.castShadow = true;
  group.add(leftJamb, rightJamb, leftPlinth, rightPlinth, header, crown);

  // Hinge pivot on left edge
  const hinge = new THREE.Group();
  hinge.position.set(-doorW / 2, 0, 0);

  const leaf = new THREE.Mesh(new THREE.BoxGeometry(doorW, doorH, 0.11), leafMat);
  leaf.position.set(doorW / 2, doorH / 2, 0);
  leaf.castShadow = true;
  leaf.receiveShadow = true;

  // Recessed raised molding panels (upper + lower pairs)
  const panelCoords: Array<[number, number, number, number]> = [
    [doorW * 0.28, doorH * 0.68, doorW * 0.34, doorH * 0.34],
    [doorW * 0.72, doorH * 0.68, doorW * 0.34, doorH * 0.34],
    [doorW * 0.28, doorH * 0.26, doorW * 0.34, doorH * 0.28],
    [doorW * 0.72, doorH * 0.26, doorW * 0.34, doorH * 0.28],
  ];
  panelCoords.forEach(([px, py, pw, ph]) => {
    const molding = new THREE.Mesh(new THREE.BoxGeometry(pw, ph, 0.135), trimMat);
    molding.position.set(px, py, 0);
    const fillet = new THREE.Mesh(new THREE.BoxGeometry(pw * 0.8, ph * 0.8, 0.145), brassMat);
    fillet.position.set(px, py, 0);
    hinge.add(molding, fillet);
  });

  // Twin hinges on hinge axis
  [doorH * 0.2, doorH * 0.8].forEach((hy) => {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.16, 10), brassMat);
    barrel.position.set(0.01, hy, 0.06);
    hinge.add(barrel);
  });

  // Brass escutcheon + lever handle on both sides
  const handlePlate = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.32, 0.14), brassMat);
  handlePlate.position.set(doorW - 0.19, 1.05, 0);

  [-0.085, 0.085].forEach((sideZ) => {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.07, 10), brassMat);
    stem.rotation.x = Math.PI / 2;
    stem.position.set(doorW - 0.19, 1.08, sideZ);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.028, 0.028), brassMat);
    grip.position.set(doorW - 0.25, 1.08, sideZ + (sideZ > 0 ? 0.03 : -0.03));
    hinge.add(stem, grip);
  });

  // Realistic machined brass escutcheon deadbolt latch (crimson = locked, emerald = unlocked/open)
  const isLockedInitial = Boolean(
    spec.isLocked ?? (!spec.isOpen && (spec.lockedByItemId || spec.lockedByMechanism || spec.lockedBySwitchId))
  );
  const lockColor = spec.isOpen || !isLockedInitial ? '#16A34A' : '#B91C1C';
  const lockMat = new THREE.MeshStandardMaterial({
    color: lockColor,
    emissive: lockColor,
    emissiveIntensity: 0.18,
    roughness: 0.32,
    metalness: 0.65,
  });
  const keyholePlate = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.145), brassMat);
  keyholePlate.position.set(doorW - 0.19, 1.24, 0);
  const lockMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.155, 12), lockMat);
  lockMesh.rotation.x = Math.PI / 2;
  lockMesh.position.set(doorW - 0.19, 1.24, 0);

  hinge.add(leaf, handlePlate, keyholePlate, lockMesh);
  if (spec.isOpen) {
    hinge.rotation.y = -Math.PI * 0.48;
  }
  group.add(hinge);
  tagInteractable(group, 'door', spec.id, spec.label);
  return { group, hinge, lockMesh };
}

export function buildSecretPassageModel(spec: Mystery3DSecretPassageSpec, accentHex: string): {
  group: THREE.Group;
  slider: THREE.Group;
} {
  const group = new THREE.Group();
  group.position.set(spec.x, 0, spec.z);
  group.rotation.y = spec.rotY;

  const wood = getSharedWoodPbr();
  const slider = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({
    map: wood.map,
    bumpMap: wood.bumpMap,
    bumpScale: 0.015,
    color: '#3A2318',
    roughness: 0.58,
    metalness: 0.12,
  });
  const backing = new THREE.Mesh(new THREE.BoxGeometry(spec.w, spec.h, spec.d), frameMat);
  backing.position.set(0, spec.h / 2, 0);
  backing.castShadow = true;
  backing.receiveShadow = true;

  const baseSkirt = new THREE.Mesh(
    new THREE.BoxGeometry(spec.w + 0.06, 0.16, spec.d + 0.14),
    new THREE.MeshStandardMaterial({ color: '#1F1410', roughness: 0.55 })
  );
  baseSkirt.position.set(0, 0.08, 0);
  const crownCap = baseSkirt.clone();
  crownCap.position.set(0, spec.h - 0.07, 0);
  slider.add(backing, baseSkirt, crownCap);

  if (spec.facadeType === 'bookcase') {
    const bookColors = ['#8C1D2F', '#1E3A5F', '#1F513B', '#B45309', '#4C1D95', '#78350F'];
    for (let shelf = 0; shelf < 4; shelf++) {
      const sy = 0.42 + shelf * 0.62;
      const ledge = new THREE.Mesh(new THREE.BoxGeometry(spec.w * 0.9, 0.055, spec.d + 0.18), frameMat);
      ledge.position.set(0, sy, 0.04);
      ledge.castShadow = true;
      slider.add(ledge);

      for (let b = 0; b < 8; b++) {
        const bMat = new THREE.MeshStandardMaterial({
          color: bookColors[(shelf * 3 + b) % bookColors.length],
          roughness: 0.65,
        });
        const bh = 0.34 + ((b * 7 + shelf) % 4) * 0.04;
        const book = new THREE.Mesh(new THREE.BoxGeometry(0.11, bh, 0.2), bMat);
        book.position.set(-spec.w * 0.38 + b * (spec.w * 0.105), sy + bh / 2 + 0.025, spec.d / 2 + 0.03);
        book.rotation.z = b === 5 && shelf === 1 ? 0.14 : 0; // slightly tilted clue volume!
        book.castShadow = true;
        slider.add(book);
      }
    }
  } else if (spec.facadeType === 'mirror') {
    const goldMat = new THREE.MeshStandardMaterial({ color: accentHex, metalness: 0.88, roughness: 0.22 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: '#BAE6FD',
      metalness: 0.85,
      roughness: 0.06,
      clearcoat: 1,
    });
    const border = new THREE.Mesh(new THREE.BoxGeometry(spec.w * 0.84, spec.h * 0.84, 0.09), goldMat);
    border.position.set(0, spec.h * 0.5, spec.d / 2 + 0.02);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(spec.w * 0.72, spec.h * 0.74, 0.1), glassMat);
    pane.position.set(0, spec.h * 0.5, spec.d / 2 + 0.04);
    slider.add(border, pane);
  } else {
    const stoneMat = new THREE.MeshStandardMaterial({ color: '#3F362C', roughness: 0.82 });
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 3; c++) {
        const brick = new THREE.Mesh(new THREE.BoxGeometry(spec.w * 0.29, 0.38, 0.12), stoneMat);
        brick.position.set(
          -spec.w * 0.31 + c * (spec.w * 0.31) + (r % 2 === 0 ? 0.04 : -0.04),
          0.35 + r * 0.44,
          spec.d / 2 + 0.02
        );
        slider.add(brick);
      }
    }
    const sealMat = new THREE.MeshStandardMaterial({
      color: accentHex,
      emissive: accentHex,
      emissiveIntensity: 0.06,
      metalness: 0.82,
      roughness: 0.28,
    });
    const crest = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), sealMat);
    crest.position.set(0, spec.h * 0.52, spec.d / 2 + 0.1);
    slider.add(crest);
  }

  if (spec.revealed) {
    slider.position.x = spec.w * 0.92;
  }

  group.add(slider);
  tagInteractable(group, 'secret', spec.id, spec.label);
  return { group, slider };
}

export function buildContainerModel(spec: Mystery3DContainerSpec, accentHex: string): {
  group: THREE.Group;
  movingPart: THREE.Group;
} {
  const group = new THREE.Group();
  group.position.set(spec.x, 0, spec.z);
  group.rotation.y = spec.rotY;

  const wood = getSharedWoodPbr();
  const woodMat = new THREE.MeshStandardMaterial({
    map: wood.map,
    bumpMap: wood.bumpMap,
    bumpScale: 0.015,
    roughnessMap: wood.roughnessMap,
    color: '#5C3828',
    roughness: 0.52,
    metalness: 0.08,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#1E1A18', roughness: 0.55, metalness: 0.35 });
  const brassMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.22, metalness: 0.88 });
  const blotterMat = new THREE.MeshStandardMaterial({ color: '#163B2C', roughness: 0.88 });

  const movingPart = new THREE.Group();

  if (spec.containerType === 'drawer_desk') {
    // Rich executive mahogany desk with leather blotter, brass corners, inkwell & drawer
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.09, 0.94), woodMat);
    top.position.set(0, 0.84, 0);
    top.castShadow = true;
    top.receiveShadow = true;

    const skirt = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.22, 0.84), woodMat);
    skirt.position.set(0, 0.69, -0.02);
    skirt.castShadow = true;

    const blotter = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.014, 0.55), blotterMat);
    blotter.position.set(0, 0.892, 0.04);

    // Desk accessories (inkwell + brass lamp stand base)
    const inkwell = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.06, 12), brassMat);
    inkwell.position.set(0.58, 0.91, -0.22);
    const quill = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.012, 0.22, 6), new THREE.MeshStandardMaterial({ color: '#FAF9F7' }));
    quill.position.set(0.61, 0.99, -0.2);
    quill.rotation.z = -0.35;

    group.add(top, skirt, blotter, inkwell, quill);

    [
      [-0.74, -0.38],
      [0.74, -0.38],
      [-0.74, 0.38],
      [0.74, 0.38],
    ].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.032, 0.78, 10), darkMat);
      leg.position.set(lx, 0.39, lz);
      leg.castShadow = true;
      const shoe = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.034, 0.08, 10), brassMat);
      shoe.position.set(lx, 0.04, lz);
      group.add(leg, shoe);
    });

    const drawerBox = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.18, 0.74), woodMat);
    drawerBox.position.set(0, 0.68, 0.06);
    drawerBox.castShadow = true;
    const velvetBed = new THREE.Mesh(
      new THREE.BoxGeometry(1.02, 0.02, 0.64),
      new THREE.MeshStandardMaterial({ color: '#4A121D', roughness: 0.95 })
    );
    velvetBed.position.set(0, 0.765, 0.06);
    const faceplate = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.2, 0.04), brassMat);
    faceplate.position.set(0, 0.68, 0.43);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 12), brassMat);
    knob.position.set(0, 0.68, 0.48);

    movingPart.add(drawerBox, velvetBed, faceplate, knob);
    if (spec.opened) movingPart.position.z = 0.48;
  } else if (spec.containerType === 'cupboard') {
    // Hollow cabinet with interior shelf so stored keys & clues are unmistakably visible when opened
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(1.44, 2.08, 0.08), darkMat);
    backWall.position.set(0, 1.04, -0.33);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.08, 0.74), woodMat);
    leftWall.position.set(-0.68, 1.04, 0);
    leftWall.castShadow = true;
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.08, 0.74), woodMat);
    rightWall.position.set(0.68, 1.04, 0);
    rightWall.castShadow = true;
    const bottomSlab = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.12, 0.74), woodMat);
    bottomSlab.position.set(0, 0.06, 0);
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.05, 0.64), woodMat);
    shelf.position.set(0, 0.99, -0.02);
    shelf.receiveShadow = true;
    const shelfRunner = new THREE.Mesh(
      new THREE.BoxGeometry(1.24, 0.015, 0.56),
      new THREE.MeshStandardMaterial({ color: '#5B1826', roughness: 0.9 })
    );
    shelfRunner.position.set(0, 1.02, -0.02);
    const shelfTrim = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.03, 0.03), brassMat);
    shelfTrim.position.set(0, 0.99, 0.3);
    const topSlab = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.08, 0.74), woodMat);
    topSlab.position.set(0, 2.04, 0);
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.12, 0.8), darkMat);
    plinth.position.set(0, 0.06, 0);
    const crown = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.14, 0.84), darkMat);
    crown.position.set(0, 2.14, 0);
    const crestTrim = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.04, 0.86), brassMat);
    crestTrim.position.set(0, 2.06, 0);
    group.add(backWall, leftWall, rightWall, bottomSlab, shelf, shelfRunner, shelfTrim, topSlab, plinth, crown, crestTrim);

    movingPart.position.set(-0.66, 0, 0.38);
    const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(1.32, 1.84, 0.07), woodMat);
    doorPanel.position.set(0.66, 1.04, 0);
    doorPanel.castShadow = true;
    const doorTrim = new THREE.Mesh(new THREE.BoxGeometry(1.06, 1.54, 0.09), brassMat);
    doorTrim.position.set(0.66, 1.04, 0.01);
    const doorInset = new THREE.Mesh(new THREE.BoxGeometry(0.96, 1.44, 0.1), darkMat);
    doorInset.position.set(0.66, 1.04, 0.015);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.24, 10), brassMat);
    handle.position.set(1.22, 1.04, 0.07);
    movingPart.add(doorPanel, doorTrim, doorInset, handle);
    if (spec.opened) movingPart.rotation.y = -Math.PI * 0.5;
  } else {
    // Reinforced iron-strapped chest / steel bank safe
    const isSafe = spec.containerType === 'safe_box';
    const boxMat = isSafe ? darkMat : woodMat;
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.64, 0.72), boxMat);
    base.position.set(0, 0.32, 0);
    base.castShadow = true;
    base.receiveShadow = true;

    [-0.42, 0.42].forEach((bx) => {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.66, 0.75), brassMat);
      strap.position.set(bx, 0.33, 0);
      group.add(strap);
    });
    const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.06), brassMat);
    clasp.position.set(0, 0.55, 0.37);
    group.add(base, clasp);

    movingPart.position.set(0, 0.64, -0.36);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.16, 0.76), boxMat);
    lid.position.set(0, 0.08, 0.36);
    const lidRim = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.05, 0.79), brassMat);
    lidRim.position.set(0, 0.02, 0.36);
    movingPart.add(lid, lidRim);
    if (spec.opened) movingPart.rotation.x = -Math.PI * 0.44;
  }

  group.add(movingPart);
  tagInteractable(group, 'container', spec.id, spec.label);
  return { group, movingPart };
}

export function buildItemModel(spec: Mystery3DItemSpec): THREE.Group {
  const group = new THREE.Group();
  group.position.set(spec.x, spec.y, spec.z);

  const metalMat = new THREE.MeshStandardMaterial({
    color: spec.colorHex,
    emissive: spec.colorHex,
    emissiveIntensity: 0.34,
    metalness: 0.88,
    roughness: 0.18,
  });
  const darkGripMat = new THREE.MeshStandardMaterial({
    color: '#1E2229',
    metalness: 0.38,
    roughness: 0.54,
  });

  // Grounded slate/brass presentation tray beneath floor collectibles so objects pop clearly without stark white glare
  if (!spec.parentContainerId && spec.y < 0.2) {
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.26, 0.016, 20),
      new THREE.MeshStandardMaterial({ color: '#2F2A26', roughness: 0.85, metalness: 0.15 })
    );
    pad.position.y = -0.026;
    pad.receiveShadow = true;
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(0.245, 0.012, 8, 24),
      new THREE.MeshStandardMaterial({ color: '#D8BA73', roughness: 0.3, metalness: 0.85 })
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.y = -0.018;
    group.add(pad, rim);
  }

  if (spec.itemType === 'flashlight') {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.03, 0.2, 14), darkGripMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.castShadow = true;
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.033, 0.06, 14), metalMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.z = 0.115;
    collar.castShadow = true;
    const lens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 0.01, 14),
      new THREE.MeshPhysicalMaterial({ color: '#E2E8F0', roughness: 0.12, metalness: 0.1, clearcoat: 1 })
    );
    lens.rotation.x = Math.PI / 2;
    lens.position.z = 0.145;
    const tailCap = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.024, 14), metalMat);
    tailCap.rotation.x = Math.PI / 2;
    tailCap.position.z = -0.105;
    const btn = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.012, 0.028), metalMat);
    btn.position.set(0, 0.034, 0.04);
    group.add(barrel, collar, lens, tailCap, btn);
  } else if (spec.itemType === 'battery') {
    const cellBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.032, 0.085, 16),
      new THREE.MeshStandardMaterial({ color: '#1E293B', metalness: 0.45, roughness: 0.35 })
    );
    cellBody.position.y = 0.01;
    cellBody.castShadow = true;
    const copperBand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.033, 0.033, 0.032, 16),
      new THREE.MeshStandardMaterial({ color: '#D97706', metalness: 0.85, roughness: 0.2 })
    );
    copperBand.position.y = 0.035;
    const terminalCap = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.014, 12), metalMat);
    terminalCap.position.y = 0.058;
    group.add(cellBody, copperBand, terminalCap);
  } else if (spec.itemType === 'tool_prybar') {
    const shank = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.018, 0.024), metalMat);
    shank.castShadow = true;
    const hook = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.022, 0.036), metalMat);
    hook.position.set(-0.19, 0.015, 0);
    hook.rotation.z = 0.55;
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.01, 0.034), metalMat);
    tip.position.set(0.19, 0.008, 0);
    tip.rotation.z = -0.25;
    group.add(shank, hook, tip);
  } else if (spec.itemType === 'puzzle_half_a' || spec.itemType === 'puzzle_half_b') {
    const isLeft = spec.itemType === 'puzzle_half_a';
    const halfDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.12, 0.024, 16, 1, false, isLeft ? Math.PI : 0, Math.PI),
      metalMat
    );
    halfDisc.castShadow = true;
    const gem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.032, 0.028, 12),
      new THREE.MeshStandardMaterial({ color: isLeft ? '#2563EB' : '#D97706', roughness: 0.2, metalness: 0.3 })
    );
    gem.position.set(isLeft ? -0.045 : 0.045, 0.006, 0);
    group.add(halfDisc, gem);
  } else if (spec.itemType === 'seal') {
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.024, 24), metalMat);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.014, 8, 24), darkGripMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.01;
    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, 0.03, 12),
      new THREE.MeshStandardMaterial({ color: '#8C1D2F', roughness: 0.22, metalness: 0.35 })
    );
    core.position.y = 0.005;
    group.add(disc, rim, core);
  } else if (spec.itemType === 'note_item') {
    const paper = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.012, 0.16),
      new THREE.MeshStandardMaterial({ color: '#F3EAD8', roughness: 0.78 })
    );
    const wax = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.024, 0.016, 12),
      new THREE.MeshStandardMaterial({ color: '#8C1D2F', roughness: 0.4 })
    );
    wax.position.set(0.04, 0.008, 0.02);
    group.add(paper, wax);
  } else if (spec.itemType.includes('key') && spec.itemType !== 'keycard') {
    // High-visibility sculpted antique key (oversized crisp silhouette, elevated slight angle for standing readability)
    const keyPivot = new THREE.Group();
    const bowOuter = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.026, 12, 24), metalMat);
    bowOuter.rotation.x = Math.PI / 2;
    bowOuter.position.set(-0.155, 0, 0);
    const bowInnerBar1 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.024, 0.022), metalMat);
    bowInnerBar1.position.set(-0.155, 0, 0);
    const bowInnerBar2 = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.024, 0.16), metalMat);
    bowInnerBar2.position.set(-0.155, 0, 0);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.015, 8, 16), metalMat);
    collar.rotation.y = Math.PI / 2;
    collar.position.set(-0.025, 0, 0);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.34, 10), metalMat);
    shaft.rotation.z = Math.PI / 2;
    shaft.position.set(0.09, 0, 0);
    const bit1 = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.024, 0.092), metalMat);
    bit1.position.set(0.165, 0, 0.046);
    const bit2 = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.024, 0.068), metalMat);
    bit2.position.set(0.225, 0, 0.034);
    const tipCap = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 10), metalMat);
    tipCap.position.set(0.265, 0, 0);
    keyPivot.add(bowOuter, bowInnerBar1, bowInnerBar2, collar, shaft, bit1, bit2, tipCap);
    keyPivot.scale.setScalar(1.22);
    keyPivot.position.y = 0.055;
    keyPivot.rotation.x = 0.35;
    keyPivot.castShadow = true;
    group.add(keyPivot);
  } else if (spec.itemType === 'crystal') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.04, 12), darkGripMat);
    base.position.y = -0.05;
    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.13, 0),
      new THREE.MeshPhysicalMaterial({
        color: spec.colorHex,
        roughness: 0.12,
        metalness: 0.15,
        clearcoat: 1,
      })
    );
    crystal.position.y = 0.06;
    group.add(base, crystal);
  } else if (spec.itemType === 'gear') {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.03, 10, 24), metalMat);
    rim.rotation.x = Math.PI / 2;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 14), metalMat);
    group.add(rim, hub);
    for (let t = 0; t < 8; t++) {
      const a = (t / 8) * Math.PI * 2;
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.03, 0.048), metalMat);
      tooth.position.set(Math.cos(a) * 0.16, 0, Math.sin(a) * 0.16);
      tooth.rotation.y = -a;
      group.add(tooth);
    }
  } else {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.018, 0.16), metalMat);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.022, 0.032), darkGripMat);
    stripe.position.z = -0.04;
    const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.024, 14), metalMat);
    badge.position.set(-0.06, 0.004, 0.02);
    group.add(slab, stripe, badge);
  }

  group.visible = !spec.collected;
  tagInteractable(group, 'item', spec.id, spec.label);
  return group;
}

export function buildDocumentModel(spec: Mystery3DDocumentSpec, accentHex = '#D8BA73'): THREE.Group {
  const group = new THREE.Group();
  group.position.set(spec.x, spec.y, spec.z);
  group.rotation.y = spec.rotY;

  const tex = createDocumentTexture(spec.headline, spec.bodyLines, spec.docType, accentHex);
  const faceMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62, metalness: 0.04 });
  const frameMat = new THREE.MeshStandardMaterial({ color: '#3B281E', roughness: 0.45, metalness: 0.28 });

  if (spec.docType === 'photo') {
    const backing = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.94, 0.055), frameMat);
    const goldRim = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 0.88, 0.06),
      new THREE.MeshStandardMaterial({ color: accentHex, metalness: 0.85, roughness: 0.22 })
    );
    const canvasPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.8), faceMat);
    canvasPlane.position.z = 0.033;
    group.add(backing, goldRim, canvasPlane);
  } else {
    const sheet = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.016, 0.6), faceMat);
    const ribbon = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.02, 0.56),
      new THREE.MeshStandardMaterial({ color: '#8C1D2F', roughness: 0.55 })
    );
    ribbon.position.set(0.15, 0.002, 0);
    const seal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.045, 0.024, 14),
      new THREE.MeshStandardMaterial({ color: '#8C1D2F', roughness: 0.38, metalness: 0.2 })
    );
    seal.position.set(0.15, 0.014, 0.19);
    group.add(sheet, ribbon, seal);
  }

  tagInteractable(group, 'document', spec.id, spec.title);
  return group;
}

export function buildNpcModel(spec: Mystery3DNpcSpec): THREE.Group {
  const group = new THREE.Group();
  group.position.set(spec.x, 0, spec.z);
  group.rotation.y = spec.rotY;

  const coatMat = new THREE.MeshStandardMaterial({ color: spec.coatColor, roughness: 0.7, metalness: 0.06 });
  const vestMat = new THREE.MeshStandardMaterial({ color: '#1B1A20', roughness: 0.65, metalness: 0.08 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: '#EDE7DE', roughness: 0.58 });
  const accentMat = new THREE.MeshStandardMaterial({ color: spec.accentColor, roughness: 0.28, metalness: 0.78 });
  const skinMat = new THREE.MeshStandardMaterial({ color: '#D7AE91', roughness: 0.62 });
  const hairMat = new THREE.MeshStandardMaterial({ color: '#241B17', roughness: 0.8 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: '#141416', roughness: 0.4, metalness: 0.22 });

  // Grounded boots & tailored trousers
  [-0.105, 0.105].forEach((lx) => {
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.09, 0.22), shoeMat);
    boot.position.set(lx, 0.045, 0.04);
    boot.castShadow = true;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.058, 0.76, 12), vestMat);
    leg.position.set(lx, 0.46, 0);
    leg.castShadow = true;
    group.add(boot, leg);
  });

  // Tailored torso + overcoat skirt + crisp brass buttons & silk tie
  const coatUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.18, 0.46, 16), coatMat);
  coatUpper.position.set(0, 1.32, 0);
  coatUpper.scale.set(1.12, 1, 0.78);
  coatUpper.castShadow = true;

  const coatSkirt = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.275, 0.42, 16), coatMat);
  coatSkirt.position.set(0, 0.96, 0);
  coatSkirt.scale.set(1.12, 1, 0.82);
  coatSkirt.castShadow = true;

  // Nested V-neck waistcoat & vertical tie cleanly flush on chest
  const vestPanel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.32, 12), vestMat);
  vestPanel.position.set(0, 1.37, 0.075);
  vestPanel.scale.set(0.88, 1, 0.72);

  const cravat = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.24, 0.025), accentMat);
  cravat.position.set(0, 1.36, 0.175);

  // Coat collar embracing neck snugly + brass pocket emblem
  const coatCollar = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.026, 8, 16), coatMat);
  coatCollar.rotation.x = Math.PI / 2;
  coatCollar.position.set(0, 1.545, 0.01);

  const sash = new THREE.Mesh(new THREE.CylinderGeometry(0.198, 0.198, 0.06, 16), accentMat);
  sash.position.set(0, 1.13, 0);
  sash.scale.set(1.13, 1, 0.8);

  const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.022, 14), accentMat);
  badge.rotation.x = Math.PI / 2;
  badge.position.set(-0.125, 1.37, 0.16);

  // Upper arms + slight bend forearms + crisp white cuffs + hands
  [-0.255, 0.255].forEach((ax, idx) => {
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 12), coatMat);
    shoulder.position.set(ax, 1.47, 0);
    const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.048, 0.28, 10), coatMat);
    upperArm.position.set(ax, 1.32, 0.02);
    upperArm.rotation.x = -0.15;
    upperArm.castShadow = true;

    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.042, 0.26, 10), coatMat);
    forearm.position.set(ax * 0.96, 1.1, idx === 0 ? 0.09 : 0.14);
    forearm.rotation.x = idx === 0 ? -0.35 : -0.68;
    forearm.castShadow = true;

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.035, 10), shirtMat);
    cuff.position.set(ax * 0.94, 0.98, idx === 0 ? 0.13 : 0.21);
    cuff.rotation.x = forearm.rotation.x;

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 10), skinMat);
    hand.position.set(ax * 0.93, 0.94, idx === 0 ? 0.15 : 0.24);
    group.add(shoulder, upperArm, forearm, cuff, hand);
  });

  // Brass Pocket-Watch / Chronometer prop held slightly forward
  const pocketWatch = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.018, 14), accentMat);
  pocketWatch.rotation.z = Math.PI / 2;
  pocketWatch.position.set(0.24, 0.96, 0.27);
  group.add(pocketWatch);

  // Smooth Neck + Sculpted Head Pivot
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.068, 0.13, 12), skinMat);
  neck.position.set(0, 1.58, 0.01);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.72, 0.01);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.148, 20, 20), skinMat);
  head.scale.set(0.9, 1.07, 0.95);
  head.castShadow = true;
  headGroup.add(head);

  // Subtle ears, defined eyes, nose bridge & trim hair
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#18181B', roughness: 0.15 });
  const scleraMat = new THREE.MeshStandardMaterial({ color: '#FAF9F7', roughness: 0.3 });
  [-0.048, 0.048].forEach((ex) => {
    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.021, 8, 8), scleraMat);
    sclera.position.set(ex, 0.02, 0.125);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 8), eyeMat);
    pupil.position.set(ex, 0.02, 0.138);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.011, 0.02), hairMat);
    brow.position.set(ex, 0.052, 0.13);
    headGroup.add(sclera, pupil, brow);
  });
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.048, 0.032), skinMat);
  nose.position.set(0, -0.004, 0.146);
  const hairBack = new THREE.Mesh(
    new THREE.SphereGeometry(0.152, 16, 16, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairMat
  );
  hairBack.rotation.x = -0.35;
  headGroup.add(nose, hairBack);

  if (spec.hatStyle === 'fedora') {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.255, 0.022, 20), shoeMat);
    brim.position.y = 0.128;
    const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.032, 20), accentMat);
    ribbon.position.y = 0.152;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.128, 0.15, 0.14, 20), shoeMat);
    crown.position.y = 0.222;
    headGroup.add(brim, ribbon, crown);
  } else if (spec.hatStyle === 'hood' || spec.hatStyle === 'crown') {
    const hat = new THREE.Mesh(
      spec.hatStyle === 'crown' ? new THREE.CylinderGeometry(0.145, 0.125, 0.13, 8) : new THREE.ConeGeometry(0.2, 0.28, 14),
      accentMat
    );
    hat.position.y = 0.19;
    headGroup.add(hat);
  }

  group.userData.headGroup = headGroup;
  group.add(coatUpper, coatSkirt, vestPanel, cravat, coatCollar, sash, badge, neck, headGroup);
  tagInteractable(group, 'npc', spec.id, `${spec.name} (${spec.role})`);
  return group;
}

export function buildSwitchModel(spec: Mystery3DSwitchSpec): {
  group: THREE.Group;
  handle: THREE.Group;
  indicator: THREE.Mesh;
} {
  const group = new THREE.Group();
  group.position.set(spec.x, spec.y, spec.z);
  group.rotation.y = spec.rotY;

  const baseMat = new THREE.MeshStandardMaterial({ color: '#1F2937', metalness: 0.78, roughness: 0.3 });
  const brassMat = new THREE.MeshStandardMaterial({ color: '#D8BA73', metalness: 0.88, roughness: 0.22 });

  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.62, 0.11), baseMat);
  const rim = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.66, 0.06), brassMat);
  rim.position.z = -0.02;
  group.add(rim, plate);

  const indMat = new THREE.MeshStandardMaterial({
    color: spec.toggled ? '#22C55E' : spec.colorHex,
    emissive: spec.toggled ? '#22C55E' : spec.colorHex,
    emissiveIntensity: 1.0,
  });
  const indicator = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 12), indMat);
  indicator.position.set(0, 0.2, 0.065);
  group.add(indicator);

  const handle = new THREE.Group();
  handle.position.set(0, -0.03, 0.065);
  if (spec.switchType === 'valve') {
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.026, 10, 22), brassMat);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.03, 0.03), brassMat);
    const bar2 = bar.clone();
    bar2.rotation.z = Math.PI / 2;
    handle.add(wheel, bar, bar2);
    if (spec.toggled) handle.rotation.z = Math.PI * 0.75;
  } else {
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.32, 10), brassMat);
    stick.position.set(0, 0.12, 0.08);
    stick.rotation.x = Math.PI * 0.25;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 12), indMat);
    tip.position.set(0, 0.23, 0.19);
    handle.add(stick, tip);
    handle.rotation.x = spec.toggled ? 0.85 : -0.35;
  }

  group.add(handle);
  tagInteractable(group, 'switch', spec.id, spec.label);
  return { group, handle, indicator };
}

export function buildTrapModel(spec: Mystery3DTrapSpec): {
  group: THREE.Group;
  hazardMesh: THREE.Group;
} {
  const group = new THREE.Group();
  group.position.set(spec.x, 0, spec.z);

  const baseMat = new THREE.MeshStandardMaterial({ color: '#27272A', metalness: 0.85, roughness: 0.28 });
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.4, 0.08, 16), baseMat);
  pad.position.y = 0.04;
  const cautionRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.35, 0.025, 8, 24),
    new THREE.MeshStandardMaterial({ color: '#F59E0B', emissive: '#F59E0B', emissiveIntensity: 0.4 })
  );
  cautionRim.rotation.x = Math.PI / 2;
  cautionRim.position.y = 0.08;
  group.add(pad, cautionRim);

  const hazardMesh = new THREE.Group();
  const beamMat = new THREE.MeshStandardMaterial({
    color: '#EF4444',
    emissive: '#EF4444',
    emissiveIntensity: 1.6,
    transparent: true,
    opacity: 0.88,
  });

  if (spec.trapType === 'pendulum_blade') {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 2.3, 10), baseMat);
    rod.position.y = 2.15;
    const blade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.58, 0.58, 0.07, 20),
      new THREE.MeshStandardMaterial({ color: '#E4E4E7', metalness: 0.92, roughness: 0.14 })
    );
    blade.rotation.z = Math.PI / 2;
    blade.position.y = 1.05;
    const edgeGlow = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.024, 10, 24), beamMat);
    edgeGlow.rotation.y = Math.PI / 2;
    edgeGlow.position.y = 1.05;
    hazardMesh.add(rod, blade, edgeGlow);
  } else if (spec.trapType === 'spike_plate') {
    for (let sx = -0.34; sx <= 0.34; sx += 0.34) {
      for (let sz = -0.34; sz <= 0.34; sz += 0.34) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.58, 8), beamMat);
        spike.position.set(sx, 0.34, sz);
        hazardMesh.add(spike);
      }
    }
  } else {
    const emitterL = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.85, 10), baseMat);
    emitterL.position.set(-1.12, 0.95, 0);
    const emitterR = emitterL.clone();
    emitterR.position.x = 1.12;
    const beam1 = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 2.24, 10), beamMat);
    beam1.rotation.z = Math.PI / 2;
    beam1.position.y = 0.85;
    const beam2 = beam1.clone();
    beam2.position.y = 1.42;
    hazardMesh.add(emitterL, emitterR, beam1, beam2);
  }

  hazardMesh.visible = spec.active;
  group.add(hazardMesh);
  return { group, hazardMesh };
}

export function buildMechanismModel(
  x: number,
  z: number,
  rotY: number,
  id: string,
  label: string,
  accentHex: string,
  solved: boolean
): { group: THREE.Group; ringMesh: THREE.Mesh } {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = rotY;

  const stoneMat = new THREE.MeshStandardMaterial({ color: '#1E1D22', roughness: 0.44, metalness: 0.4 });
  const brassMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.22, metalness: 0.88 });

  const stepBase = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.78, 0.14, 8), stoneMat);
  stepBase.position.y = 0.07;
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.56, 0.98, 8), stoneMat);
  plinth.position.y = 0.63;
  plinth.castShadow = true;

  // Corner brass flutes
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.96, 8), brassMat);
    col.position.set(Math.cos(a) * 0.46, 0.63, Math.sin(a) * 0.46);
    group.add(col);
  }

  const cap = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.14, 0.62), brassMat);
  cap.position.set(0, 1.18, 0);

  const ringMat = new THREE.MeshStandardMaterial({
    color: solved ? '#22C55E' : accentHex,
    emissive: solved ? '#22C55E' : accentHex,
    emissiveIntensity: 0.95,
    metalness: 0.75,
    roughness: 0.18,
  });
  const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.045, 14, 30), ringMat);
  ringMesh.position.set(0, 1.54, 0);

  const innerDial = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.028, 12, 24), brassMat);
  innerDial.rotation.x = Math.PI / 4;
  ringMesh.add(innerDial);

  const coreGem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.11, 0),
    new THREE.MeshPhysicalMaterial({
      color: solved ? '#22C55E' : '#FAF9F7',
      emissive: solved ? '#22C55E' : accentHex,
      emissiveIntensity: 1.1,
      roughness: 0.08,
    })
  );
  ringMesh.add(coreGem);

  group.add(stepBase, plinth, cap, ringMesh);
  tagInteractable(group, 'mechanism', id, label);
  return { group, ringMesh };
}

export function buildExitPortalModel(
  x: number,
  z: number,
  rotY: number,
  id: string,
  label: string,
  unlocked: boolean
): { group: THREE.Group; coreMesh: THREE.Mesh; innerRing: THREE.Mesh; groundRing: THREE.Mesh } {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = rotY;

  const frameMat = new THREE.MeshPhysicalMaterial({
    color: '#1F1B18',
    roughness: 0.36,
    metalness: 0.65,
    clearcoat: 0.35,
    clearcoatRoughness: 0.3,
  });
  const trimMat = new THREE.MeshPhysicalMaterial({
    color: '#D8BA73',
    roughness: 0.2,
    metalness: 0.92,
    clearcoat: 0.45,
    clearcoatRoughness: 0.18,
  });

  const archLeft = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.75, 0.42), frameMat);
  archLeft.position.set(-0.98, 1.375, 0);
  archLeft.castShadow = true;
  const archRight = archLeft.clone();
  archRight.position.x = 0.98;
  const archTop = new THREE.Mesh(new THREE.BoxGeometry(2.34, 0.34, 0.46), frameMat);
  archTop.position.set(0, 2.82, 0);
  archTop.castShadow = true;
  const keystone = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), trimMat);
  keystone.position.set(0, 2.84, 0.22);

  // Subtle floor threshold step for crisp grounding
  const threshold = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.08, 0.72), frameMat);
  threshold.position.set(0, 0.04, 0);
  threshold.receiveShadow = true;

  const coreMat = new THREE.MeshPhysicalMaterial({
    color: unlocked ? '#10B981' : '#8C1D2F',
    emissive: unlocked ? '#10B981' : '#8C1D2F',
    emissiveIntensity: unlocked ? 1.3 : 0.48,
    transparent: true,
    opacity: unlocked ? 0.68 : 0.88,
    roughness: 0.14,
    metalness: 0.2,
    clearcoat: 0.8,
    clearcoatRoughness: 0.12,
  });
  const coreMesh = new THREE.Mesh(new THREE.BoxGeometry(1.66, 2.58, 0.14), coreMat);
  coreMesh.position.set(0, 1.29, 0);

  const innerRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.64, 0.036, 12, 32),
    new THREE.MeshStandardMaterial({
      color: '#D8BA73',
      emissive: unlocked ? '#22C55E' : '#8C1D2F',
      emissiveIntensity: unlocked ? 1.05 : 0.58,
      metalness: 0.85,
      roughness: 0.22,
    })
  );
  innerRing.position.set(0, 1.32, 0.11);

  const groundRing = new THREE.Mesh(
    new THREE.RingGeometry(0.92, 1.18, 32),
    new THREE.MeshBasicMaterial({
      color: unlocked ? '#34D399' : '#8C1D2F',
      transparent: true,
      opacity: unlocked ? 0.52 : 0.22,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  groundRing.rotation.x = -Math.PI / 2;
  groundRing.position.set(0, 0.03, 0.42);

  group.add(threshold, archLeft, archRight, archTop, keystone, coreMesh, innerRing, groundRing);
  tagInteractable(group, 'exit', id, label);
  return { group, coreMesh, innerRing, groundRing };
}

export function buildLandmarkModel(spec: Mystery3DLandmarkSpec, accentHex: string): THREE.Group {
  const group = new THREE.Group();
  group.position.set(spec.x, spec.y, spec.z);
  group.rotation.y = spec.rotY;
  group.scale.setScalar(spec.scale || 1);

  const metalMat = new THREE.MeshStandardMaterial({ color: accentHex, metalness: 0.88, roughness: 0.22 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#33302B', metalness: 0.15, roughness: 0.65 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: '#F5EFE6',
    emissive: accentHex,
    emissiveIntensity: 0.32,
    roughness: 0.28,
  });

  switch (spec.landmarkType) {
    case 'chandelier': {
      const canopy = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.14, 0.14, 16), metalMat);
      canopy.position.y = 4.22;
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1.25, 10), metalMat);
      chain.position.y = 3.55;
      const ringMain = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.055, 12, 32), metalMat);
      ringMain.rotation.x = Math.PI / 2;
      ringMain.position.y = 2.92;
      const ringUpper = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.038, 10, 24), metalMat);
      ringUpper.rotation.x = Math.PI / 2;
      ringUpper.position.y = 3.35;
      group.add(canopy, chain, ringMain, ringUpper);

      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const px = Math.cos(a) * 1.05;
        const pz = Math.sin(a) * 1.05;
        const candle = new THREE.Mesh(
          new THREE.CylinderGeometry(0.032, 0.036, 0.2, 8),
          new THREE.MeshStandardMaterial({ color: '#FAF9F7' })
        );
        candle.position.set(px, 3.05, pz);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 10), glowMat);
        bulb.position.set(px, 3.2, pz);
        const drop = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.06, 0),
          new THREE.MeshPhysicalMaterial({ color: '#E0F2FE', roughness: 0.08, clearcoat: 1 })
        );
        drop.position.set(px * 0.85, 2.74, pz * 0.85);
        group.add(candle, bulb, drop);
      }
      break;
    }
    case 'fountain': {
      const basin = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.5, 0.45, 20), stoneMat);
      basin.position.y = 0.225;
      const water = new THREE.Mesh(
        new THREE.CylinderGeometry(1.22, 1.22, 0.04, 20),
        new THREE.MeshPhysicalMaterial({ color: '#38BDF8', roughness: 0.08, clearcoat: 1, transparent: true, opacity: 0.82 })
      );
      water.position.y = 0.42;
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 1.2, 14), stoneMat);
      pillar.position.y = 0.85;
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.25, 0.25, 16), metalMat);
      bowl.position.y = 1.44;
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 14), glowMat);
      orb.position.y = 1.76;
      group.add(basin, water, pillar, bowl, orb);
      break;
    }
    case 'sarcophagus': {
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.14, 2.6), stoneMat);
      plinth.position.y = 0.07;
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.65, 2.3), stoneMat);
      base.position.y = 0.46;
      const lid = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.22, 2.15), metalMat);
      lid.position.y = 0.89;
      const crest = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), glowMat);
      crest.position.set(0, 1.2, 0.35);
      group.add(plinth, base, lid, crest);
      break;
    }
    case 'turbine':
    case 'vault_wheel': {
      const pedestal = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.32, 0.8), stoneMat);
      pedestal.position.y = 0.16;
      const frame = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.14, 14, 32), stoneMat);
      frame.position.y = 1.45;
      const spokes = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.82, 12), metalMat);
      spokes.position.y = 1.45;
      const spokes2 = spokes.clone();
      spokes2.rotation.z = Math.PI / 2;
      const hub = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 12), glowMat);
      hub.position.y = 1.45;
      group.add(pedestal, frame, spokes, spokes2, hub);
      break;
    }
    case 'telescope': {
      const tripod = new THREE.Mesh(new THREE.ConeGeometry(0.65, 1.12, 3), stoneMat);
      tripod.position.y = 0.56;
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.24, 1.95, 16), metalMat);
      tube.position.set(0, 1.38, 0);
      tube.rotation.x = Math.PI * 0.3;
      const lens = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 14), glowMat);
      lens.position.set(0, 1.88, -0.78);
      group.add(tripod, tube, lens);
      break;
    }
    default: {
      const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.65, 1.0, 14), stoneMat);
      pedestal.position.y = 0.5;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.055, 12, 28), metalMat);
      ring.position.y = 1.5;
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), glowMat);
      crystal.position.y = 1.5;
      group.add(pedestal, ring, crystal);
      break;
    }
  }
  return group;
}
