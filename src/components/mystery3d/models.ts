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
import { createDocumentTexture } from './textures';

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

export function buildDoorModel(spec: Mystery3DDoorSpec, accentHex: string): {
  group: THREE.Group;
  hinge: THREE.Group;
  lockMesh: THREE.Mesh;
} {
  const group = new THREE.Group();
  group.position.set(spec.x, 0, spec.z);
  group.rotation.y = spec.rotY;

  const frameMat = new THREE.MeshStandardMaterial({ color: '#1F1B18', roughness: 0.55, metalness: 0.25 });
  const leafMat = new THREE.MeshStandardMaterial({ color: '#3E2723', roughness: 0.45, metalness: 0.15 });
  const brassMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.25, metalness: 0.85 });

  const jambW = 0.14;
  const doorW = spec.width;
  const doorH = spec.height;

  // Frame left, right, header
  const leftJamb = new THREE.Mesh(new THREE.BoxGeometry(jambW, doorH, 0.28), frameMat);
  leftJamb.position.set(-doorW / 2 - jambW / 2, doorH / 2, 0);
  const rightJamb = new THREE.Mesh(new THREE.BoxGeometry(jambW, doorH, 0.28), frameMat);
  rightJamb.position.set(doorW / 2 + jambW / 2, doorH / 2, 0);
  const header = new THREE.Mesh(new THREE.BoxGeometry(doorW + jambW * 2, 0.18, 0.3), frameMat);
  header.position.set(0, doorH + 0.09, 0);
  group.add(leftJamb, rightJamb, header);

  // Hinge pivot on left edge
  const hinge = new THREE.Group();
  hinge.position.set(-doorW / 2, 0, 0);

  const leaf = new THREE.Mesh(new THREE.BoxGeometry(doorW, doorH, 0.11), leafMat);
  leaf.position.set(doorW / 2, doorH / 2, 0);
  leaf.castShadow = true;
  leaf.receiveShadow = true;

  const insetTop = new THREE.Mesh(new THREE.BoxGeometry(doorW * 0.68, doorH * 0.34, 0.14), brassMat);
  insetTop.position.set(doorW / 2, doorH * 0.72, 0);

  const handlePlate = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.26, 0.15), brassMat);
  handlePlate.position.set(doorW - 0.18, 1.05, 0);

  const knobF = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 12), brassMat);
  knobF.position.set(doorW - 0.18, 1.05, 0.11);
  const knobB = knobF.clone();
  knobB.position.z = -0.11;

  const lockMat = new THREE.MeshStandardMaterial({
    color: spec.isOpen ? '#22C55E' : spec.lockedByItemId || spec.lockedByMechanism ? '#EF4444' : '#38BDF8',
    emissive: spec.isOpen ? '#22C55E' : spec.lockedByItemId || spec.lockedByMechanism ? '#EF4444' : '#38BDF8',
    emissiveIntensity: 0.75,
    roughness: 0.2,
  });
  const lockMesh = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 10), lockMat);
  lockMesh.position.set(doorW - 0.18, 1.28, 0.08);

  hinge.add(leaf, insetTop, handlePlate, knobF, knobB, lockMesh);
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

  const slider = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: '#2E1E16', roughness: 0.65, metalness: 0.15 });
  const backing = new THREE.Mesh(new THREE.BoxGeometry(spec.w, spec.h, spec.d), frameMat);
  backing.position.set(0, spec.h / 2, 0);
  backing.castShadow = true;
  backing.receiveShadow = true;
  slider.add(backing);

  if (spec.facadeType === 'bookcase') {
    const bookColors = ['#8C1D2F', '#1E3A5F', '#1F513B', '#B45309', '#4C1D95'];
    for (let shelf = 0; shelf < 3; shelf++) {
      const sy = 0.6 + shelf * 0.78;
      const ledge = new THREE.Mesh(new THREE.BoxGeometry(spec.w * 0.92, 0.06, spec.d + 0.14), frameMat);
      ledge.position.set(0, sy, 0.06);
      slider.add(ledge);
      for (let b = 0; b < 6; b++) {
        const bMat = new THREE.MeshStandardMaterial({
          color: bookColors[(shelf + b) % bookColors.length],
          roughness: 0.7,
        });
        const book = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34 + ((b % 3) * 0.05), 0.22), bMat);
        book.position.set(-spec.w * 0.35 + b * (spec.w * 0.14), sy + 0.2, spec.d / 2 + 0.05);
        slider.add(book);
      }
    }
  } else if (spec.facadeType === 'mirror') {
    const goldMat = new THREE.MeshStandardMaterial({ color: accentHex, metalness: 0.85, roughness: 0.25 });
    const glassMat = new THREE.MeshStandardMaterial({ color: '#7DD3FC', metalness: 0.92, roughness: 0.08 });
    const border = new THREE.Mesh(new THREE.BoxGeometry(spec.w * 0.86, spec.h * 0.85, 0.08), goldMat);
    border.position.set(0, spec.h * 0.5, spec.d / 2 + 0.02);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(spec.w * 0.74, spec.h * 0.74, 0.09), glassMat);
    pane.position.set(0, spec.h * 0.5, spec.d / 2 + 0.04);
    slider.add(border, pane);
  } else {
    const trimMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.5, metalness: 0.45 });
    const crest = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), trimMat);
    crest.position.set(0, spec.h * 0.55, spec.d / 2 + 0.08);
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

  const woodMat = new THREE.MeshStandardMaterial({ color: '#3D271E', roughness: 0.55, metalness: 0.12 });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#1F1815', roughness: 0.6, metalness: 0.25 });
  const brassMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.25, metalness: 0.85 });

  const movingPart = new THREE.Group();

  if (spec.containerType === 'drawer_desk') {
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.1, 0.9), woodMat);
    top.position.set(0, 0.84, 0);
    top.castShadow = true;
    top.receiveShadow = true;
    group.add(top);

    [
      [-0.72, -0.36],
      [0.72, -0.36],
      [-0.72, 0.36],
      [0.72, 0.36],
    ].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.82, 0.1), darkMat);
      leg.position.set(lx, 0.41, lz);
      leg.castShadow = true;
      group.add(leg);
    });

    const drawerBox = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.2, 0.72), woodMat);
    drawerBox.position.set(0, 0.68, 0.04);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 10), brassMat);
    knob.position.set(0, 0.68, 0.43);
    movingPart.add(drawerBox, knob);
    if (spec.opened) movingPart.position.z = 0.46;
  } else if (spec.containerType === 'cupboard') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.05, 0.72), woodMat);
    body.position.set(0, 1.025, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    const crown = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.12, 0.82), darkMat);
    crown.position.set(0, 2.1, 0);
    group.add(body, crown);

    movingPart.position.set(-0.66, 0, 0.37);
    const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(1.32, 1.82, 0.07), woodMat);
    doorPanel.position.set(0.66, 1.0, 0);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.22, 8), brassMat);
    handle.position.set(1.18, 1.05, 0.05);
    movingPart.add(doorPanel, handle);
    if (spec.opened) movingPart.rotation.y = -Math.PI * 0.48;
  } else {
    // Chest / safe_box
    const isSafe = spec.containerType === 'safe_box';
    const boxMat = isSafe ? darkMat : woodMat;
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.62, 0.7), boxMat);
    base.position.set(0, 0.31, 0);
    base.castShadow = true;
    group.add(base);

    movingPart.position.set(0, 0.62, -0.35);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.16, 0.74), brassMat);
    lid.position.set(0, 0.08, 0.35);
    movingPart.add(lid);
    if (spec.opened) movingPart.rotation.x = -Math.PI * 0.42;
  }

  group.add(movingPart);
  tagInteractable(group, 'container', spec.id, spec.label);
  return { group, movingPart };
}

export function buildItemModel(spec: Mystery3DItemSpec): THREE.Group {
  const group = new THREE.Group();
  group.position.set(spec.x, spec.y, spec.z);

  const mat = new THREE.MeshStandardMaterial({
    color: spec.colorHex,
    emissive: spec.colorHex,
    emissiveIntensity: 0.35,
    metalness: 0.8,
    roughness: 0.2,
  });

  if (spec.itemType.includes('key') && spec.itemType !== 'keycard') {
    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.025, 10, 20), mat);
    bow.position.set(-0.14, 0, 0);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.28, 8), mat);
    shaft.rotation.z = Math.PI / 2;
    shaft.position.set(0.06, 0, 0);
    const bit = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, 0.025), mat);
    bit.position.set(0.16, -0.04, 0);
    group.add(bow, shaft, bit);
  } else if (spec.itemType === 'crystal') {
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), mat);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.018, 8, 24), mat);
    ring.rotation.x = Math.PI / 2;
    group.add(crystal, ring);
  } else if (spec.itemType === 'gear') {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.04, 8, 18), mat);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.07, 12), mat);
    hub.rotation.x = Math.PI / 2;
    group.add(rim, hub);
  } else {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.16, 0.03), mat);
    const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.04, 12), mat);
    badge.rotation.x = Math.PI / 2;
    badge.position.x = -0.06;
    group.add(slab, badge);
  }

  group.visible = !spec.collected;
  tagInteractable(group, 'item', spec.id, spec.label);
  return group;
}

export function buildDocumentModel(spec: Mystery3DDocumentSpec): THREE.Group {
  const group = new THREE.Group();
  group.position.set(spec.x, spec.y, spec.z);
  group.rotation.y = spec.rotY;

  const tex = createDocumentTexture(spec.headline, spec.bodyLines, spec.docType);
  const faceMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.65, metalness: 0.05 });
  const frameMat = new THREE.MeshStandardMaterial({ color: '#3F2E21', roughness: 0.5, metalness: 0.25 });

  if (spec.docType === 'photo') {
    const backing = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.92, 0.05), frameMat);
    const canvasPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.8), faceMat);
    canvasPlane.position.z = 0.028;
    group.add(backing, canvasPlane);
  } else {
    const sheet = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.015, 0.58), faceMat);
    const seal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 0.02, 12),
      new THREE.MeshStandardMaterial({ color: '#8C1D2F', roughness: 0.4 })
    );
    seal.position.set(0.14, 0.012, 0.18);
    group.add(sheet, seal);
  }

  tagInteractable(group, 'document', spec.id, spec.title);
  return group;
}

export function buildNpcModel(spec: Mystery3DNpcSpec): THREE.Group {
  const group = new THREE.Group();
  group.position.set(spec.x, 0, spec.z);
  group.rotation.y = spec.rotY;

  const coatMat = new THREE.MeshStandardMaterial({ color: spec.coatColor, roughness: 0.65 });
  const accentMat = new THREE.MeshStandardMaterial({ color: spec.accentColor, roughness: 0.35, metalness: 0.45 });
  const skinMat = new THREE.MeshStandardMaterial({ color: '#D8B49A', roughness: 0.7 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: '#171717', roughness: 0.5 });

  // Grounded legs
  [-0.12, 0.12].forEach((lx) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.065, 0.82, 10), shoeMat);
    leg.position.set(lx, 0.41, 0);
    leg.castShadow = true;
    group.add(leg);
  });

  // Tailored torso coat
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.72, 12), coatMat);
  torso.position.set(0, 1.16, 0);
  torso.castShadow = true;

  const sash = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.24, 0.12, 12), accentMat);
  sash.position.set(0, 1.12, 0);

  // Arms
  [-0.27, 0.27].forEach((ax) => {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.56, 8), coatMat);
    arm.position.set(ax, 1.15, 0);
    arm.castShadow = true;
    group.add(arm);
  });

  // Head pivot for idle look
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.66, 0);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 16), skinMat);
  head.castShadow = true;
  headGroup.add(head);

  if (spec.hatStyle === 'fedora') {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.03, 16), shoeMat);
    brim.position.y = 0.11;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.16, 16), shoeMat);
    crown.position.y = 0.2;
    headGroup.add(brim, crown);
  } else if (spec.hatStyle === 'hood' || spec.hatStyle === 'crown') {
    const hat = new THREE.Mesh(
      spec.hatStyle === 'crown' ? new THREE.ConeGeometry(0.16, 0.22, 6) : new THREE.ConeGeometry(0.2, 0.3, 12),
      accentMat
    );
    hat.position.y = 0.2;
    headGroup.add(hat);
  }

  group.userData.headGroup = headGroup;
  group.add(torso, sash, headGroup);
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

  const baseMat = new THREE.MeshStandardMaterial({ color: '#1F2937', metalness: 0.7, roughness: 0.35 });
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.56, 0.1), baseMat);
  group.add(plate);

  const indMat = new THREE.MeshStandardMaterial({
    color: spec.toggled ? '#22C55E' : spec.colorHex,
    emissive: spec.toggled ? '#22C55E' : spec.colorHex,
    emissiveIntensity: 0.9,
  });
  const indicator = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 10), indMat);
  indicator.position.set(0, 0.18, 0.06);
  group.add(indicator);

  const handle = new THREE.Group();
  handle.position.set(0, -0.02, 0.06);
  const armMat = new THREE.MeshStandardMaterial({ color: '#D8BA73', metalness: 0.85, roughness: 0.2 });
  if (spec.switchType === 'valve') {
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.025, 8, 18), armMat);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.03, 0.03), armMat);
    handle.add(wheel, bar);
    if (spec.toggled) handle.rotation.z = Math.PI * 0.75;
  } else {
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.3, 8), armMat);
    stick.position.set(0, 0.12, 0.08);
    stick.rotation.x = Math.PI * 0.25;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 10), indMat);
    tip.position.set(0, 0.22, 0.18);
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

  const baseMat = new THREE.MeshStandardMaterial({ color: '#27272A', metalness: 0.8, roughness: 0.3 });
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.08, 12), baseMat);
  pad.position.y = 0.04;
  group.add(pad);

  const hazardMesh = new THREE.Group();
  const beamMat = new THREE.MeshStandardMaterial({
    color: '#EF4444',
    emissive: '#EF4444',
    emissiveIntensity: 1.5,
    transparent: true,
    opacity: 0.88,
  });

  if (spec.trapType === 'pendulum_blade') {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.2, 8), baseMat);
    rod.position.y = 2.1;
    const blade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.55, 0.08, 16),
      new THREE.MeshStandardMaterial({ color: '#D4D4D8', metalness: 0.9, roughness: 0.15 })
    );
    blade.rotation.z = Math.PI / 2;
    blade.position.y = 1.05;
    const edgeGlow = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.025, 8, 20), beamMat);
    edgeGlow.rotation.y = Math.PI / 2;
    edgeGlow.position.y = 1.05;
    hazardMesh.add(rod, blade, edgeGlow);
  } else if (spec.trapType === 'spike_plate') {
    for (let sx = -0.35; sx <= 0.35; sx += 0.35) {
      for (let sz = -0.35; sz <= 0.35; sz += 0.35) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.55, 6), beamMat);
        spike.position.set(sx, 0.32, sz);
        hazardMesh.add(spike);
      }
    }
  } else {
    // laser_sweep
    const beam1 = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.2, 8), beamMat);
    beam1.rotation.z = Math.PI / 2;
    beam1.position.y = 0.85;
    const beam2 = beam1.clone();
    beam2.position.y = 1.4;
    hazardMesh.add(beam1, beam2);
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

  const stoneMat = new THREE.MeshStandardMaterial({ color: '#1E1E24', roughness: 0.45, metalness: 0.35 });
  const brassMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.25, metalness: 0.85 });

  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.54, 1.12, 8), stoneMat);
  plinth.position.y = 0.56;
  plinth.castShadow = true;

  const cap = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.14, 0.52), brassMat);
  cap.position.set(0, 1.16, 0);

  const ringMat = new THREE.MeshStandardMaterial({
    color: solved ? '#22C55E' : accentHex,
    emissive: solved ? '#22C55E' : accentHex,
    emissiveIntensity: 0.9,
    metalness: 0.7,
    roughness: 0.2,
  });
  const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.045, 12, 24), ringMat);
  ringMesh.position.set(0, 1.45, 0);

  group.add(plinth, cap, ringMesh);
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
): { group: THREE.Group; coreMesh: THREE.Mesh } {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = rotY;

  const frameMat = new THREE.MeshStandardMaterial({ color: '#1F1B18', roughness: 0.4, metalness: 0.6 });
  const archLeft = new THREE.Mesh(new THREE.BoxGeometry(0.26, 2.7, 0.35), frameMat);
  archLeft.position.set(-0.95, 1.35, 0);
  const archRight = archLeft.clone();
  archRight.position.x = 0.95;
  const archTop = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.28, 0.38), frameMat);
  archTop.position.set(0, 2.75, 0);

  const coreMat = new THREE.MeshStandardMaterial({
    color: unlocked ? '#10B981' : '#8C1D2F',
    emissive: unlocked ? '#10B981' : '#8C1D2F',
    emissiveIntensity: unlocked ? 1.15 : 0.4,
    transparent: true,
    opacity: unlocked ? 0.72 : 0.92,
  });
  const coreMesh = new THREE.Mesh(new THREE.BoxGeometry(1.64, 2.55, 0.14), coreMat);
  coreMesh.position.set(0, 1.28, 0);

  group.add(archLeft, archRight, archTop, coreMesh);
  tagInteractable(group, 'exit', id, label);
  return { group, coreMesh };
}

export function buildLandmarkModel(spec: Mystery3DLandmarkSpec, accentHex: string): THREE.Group {
  const group = new THREE.Group();
  group.position.set(spec.x, spec.y, spec.z);
  group.rotation.y = spec.rotY;
  group.scale.setScalar(spec.scale || 1);

  const metalMat = new THREE.MeshStandardMaterial({ color: accentHex, metalness: 0.85, roughness: 0.25 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#2F2D2A', metalness: 0.15, roughness: 0.7 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 0.75,
  });

  switch (spec.landmarkType) {
    case 'chandelier': {
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 8), metalMat);
      chain.position.y = 3.25;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.05, 10, 24), metalMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 2.8;
      group.add(chain, ring);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), glowMat);
        bulb.position.set(Math.cos(a) * 0.85, 2.9, Math.sin(a) * 0.85);
        group.add(bulb);
      }
      break;
    }
    case 'fountain': {
      const basin = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.4, 0.45, 16), stoneMat);
      basin.position.y = 0.225;
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 1.2, 12), stoneMat);
      pillar.position.y = 0.8;
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.25, 0.25, 14), metalMat);
      bowl.position.y = 1.4;
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 12), glowMat);
      orb.position.y = 1.72;
      group.add(basin, pillar, bowl, orb);
      break;
    }
    case 'sarcophagus': {
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.75, 2.4), stoneMat);
      base.position.y = 0.375;
      const lid = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.22, 2.25), metalMat);
      lid.position.y = 0.85;
      const crest = new THREE.Mesh(new THREE.OctahedronGeometry(0.25, 0), glowMat);
      crest.position.set(0, 1.15, 0.3);
      group.add(base, lid, crest);
      break;
    }
    case 'turbine':
    case 'vault_wheel': {
      const frame = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.14, 12, 28), stoneMat);
      frame.position.y = 1.45;
      const spokes = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.8, 10), metalMat);
      spokes.position.y = 1.45;
      const spokes2 = spokes.clone();
      spokes2.rotation.z = Math.PI / 2;
      group.add(frame, spokes, spokes2);
      break;
    }
    case 'telescope': {
      const tripod = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.1, 3), stoneMat);
      tripod.position.y = 0.55;
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 1.9, 14), metalMat);
      tube.position.set(0, 1.35, 0);
      tube.rotation.x = Math.PI * 0.3;
      const lens = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 12), glowMat);
      lens.position.set(0, 1.85, -0.75);
      group.add(tripod, tube, lens);
      break;
    }
    default: {
      const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.65, 1.0, 12), stoneMat);
      pedestal.position.y = 0.5;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.06, 10, 24), metalMat);
      ring.position.y = 1.45;
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), glowMat);
      crystal.position.y = 1.45;
      group.add(pedestal, ring, crystal);
      break;
    }
  }
  return group;
}
