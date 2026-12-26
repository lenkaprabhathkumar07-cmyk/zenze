import * as THREE from 'three';
import type { SurvivalSprintThemePalette } from '../../shared/survivalSprint';

export interface SSPlayerRig {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftForearm: THREE.Group;
  rightForearm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftShin: THREE.Group;
  rightShin: THREE.Group;
  beaconMat: THREE.MeshStandardMaterial;
  armorMat: THREE.MeshStandardMaterial;
  updateAnimation: (params: {
    dt: number;
    speedRatio: number;
    grounded: boolean;
    verticalVel: number;
    hitFlash: number;
    actionPulse: number;
    landSquash: number;
  }) => void;
}

/**
 * Sculpted composite articulated runner character (bottom-center pivot at y = 0).
 * Uses rounded capsules/cylinders, knee & elbow joints, armored chestplate,
 * pauldrons, thruster spine pack, visor crest, and responsive layered animations.
 */
export function buildPlayerRig(theme: SurvivalSprintThemePalette): SSPlayerRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const suitMat = new THREE.MeshStandardMaterial({
    color: '#1b2430',
    roughness: 0.78,
    metalness: 0.14,
  });
  const jointMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    roughness: 0.55,
    metalness: 0.45,
  });
  const armorMat = new THREE.MeshStandardMaterial({
    color: '#ebe6dc',
    roughness: 0.28,
    metalness: 0.62,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: theme.trimHex,
    roughness: 0.22,
    metalness: 0.88,
  });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: theme.safeHex,
    emissive: theme.safeHex,
    emissiveIntensity: 1.5,
    roughness: 0.18,
    metalness: 0.35,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: '#38bdf8',
    emissive: '#0284c7',
    emissiveIntensity: 1.1,
    roughness: 0.08,
    metalness: 0.94,
  });

  // Articulated legs (hip pivot at y = 0.88, knee pivot inside leg at y = -0.42)
  const makeLeg = (xOff: number) => {
    const legGroup = new THREE.Group();
    legGroup.position.set(xOff, 0.88, 0);

    const hipJoint = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), jointMat);
    legGroup.add(hipJoint);

    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.088, 0.38, 12), suitMat);
    thigh.position.y = -0.21;
    thigh.castShadow = true;
    legGroup.add(thigh);

    const thighPlate = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.24, 0.08), armorMat);
    thighPlate.position.set(0, -0.2, 0.075);
    thighPlate.castShadow = true;
    legGroup.add(thighPlate);

    const shinGroup = new THREE.Group();
    shinGroup.position.set(0, -0.42, 0);

    const kneeCap = new THREE.Mesh(new THREE.SphereGeometry(0.088, 10, 8), accentMat);
    kneeCap.position.z = 0.03;
    shinGroup.add(kneeCap);

    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.072, 0.36, 12), armorMat);
    shin.position.y = -0.19;
    shin.castShadow = true;
    shinGroup.add(shin);

    // Sculpted athletic boot
    const bootSole = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.07, 0.28), jointMat);
    bootSole.position.set(0, -0.425, 0.05);
    bootSole.castShadow = true;
    shinGroup.add(bootSole);

    const bootUpper = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.09, 0.22), accentMat);
    bootUpper.position.set(0, -0.37, 0.04);
    bootUpper.castShadow = true;
    shinGroup.add(bootUpper);

    legGroup.add(shinGroup);
    return { legGroup, shinGroup };
  };

  const leftLegBuild = makeLeg(-0.145);
  const rightLegBuild = makeLeg(0.145);
  body.add(leftLegBuild.legGroup, rightLegBuild.legGroup);

  // Sculpted pelvis & tactical utility belt
  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.19, 0.16, 12), suitMat);
  pelvis.scale.set(1.12, 1, 0.72);
  pelvis.position.set(0, 0.92, 0);
  pelvis.castShadow = true;
  body.add(pelvis);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.225, 0.09, 14), accentMat);
  belt.scale.set(1.12, 1, 0.74);
  belt.position.set(0, 0.99, 0);
  belt.castShadow = true;
  body.add(belt);

  const pouchL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.08), jointMat);
  pouchL.position.set(-0.24, 0.97, 0.04);
  const pouchR = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.08), jointMat);
  pouchR.position.set(0.24, 0.97, 0.04);
  body.add(pouchL, pouchR);

  // Tapered athletic torso + sculpted chestplate + collar ring
  const torsoCore = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.205, 0.48, 12), suitMat);
  torsoCore.scale.set(1.1, 1, 0.68);
  torsoCore.position.set(0, 1.24, 0);
  torsoCore.castShadow = true;
  body.add(torsoCore);

  const chestPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.265, 0.225, 0.3, 8), armorMat);
  chestPlate.scale.set(1.06, 1, 0.76);
  chestPlate.position.set(0, 1.31, 0.025);
  chestPlate.castShadow = true;
  body.add(chestPlate);

  const sternumCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.06, 0), beaconMat);
  sternumCore.position.set(0, 1.33, 0.21);
  body.add(sternumCore);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.032, 8, 16), accentMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 1.49, 0);
  body.add(collar);

  // Thruster spine pack with twin metallic vents + HP beacon bar
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.36, 0.15), jointMat);
  pack.position.set(0, 1.28, -0.2);
  pack.castShadow = true;
  body.add(pack);

  const ventL = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.12, 8), accentMat);
  ventL.position.set(-0.09, 1.09, -0.21);
  const ventR = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.12, 8), accentMat);
  ventR.position.set(0.09, 1.09, -0.21);
  body.add(ventL, ventR);

  const beacon = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.065, 0.035), beaconMat);
  beacon.position.set(0, 1.31, -0.28);
  body.add(beacon);

  // Articulated arms (shoulder pivot y = 1.44, elbow pivot y = -0.28)
  const makeArm = (xOff: number, sign: number) => {
    const armGroup = new THREE.Group();
    armGroup.position.set(xOff, 1.44, 0);

    const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.125, 10, 8), accentMat);
    pauldron.scale.set(1.05, 0.85, 1.12);
    pauldron.position.set(sign * 0.02, 0.01, 0);
    pauldron.castShadow = true;
    armGroup.add(pauldron);

    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.068, 0.28, 10), suitMat);
    upper.position.y = -0.15;
    upper.castShadow = true;
    armGroup.add(upper);

    const forearmGroup = new THREE.Group();
    forearmGroup.position.set(0, -0.28, 0);

    const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.068, 8, 8), jointMat);
    forearmGroup.add(elbow);

    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.058, 0.26, 10), armorMat);
    forearm.position.y = -0.14;
    forearm.castShadow = true;
    forearmGroup.add(forearm);

    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.066, 8, 8), accentMat);
    glove.position.y = -0.28;
    forearmGroup.add(glove);

    armGroup.add(forearmGroup);
    return { armGroup, forearmGroup };
  };

  const leftArmBuild = makeArm(-0.34, -1);
  const rightArmBuild = makeArm(0.34, 1);
  body.add(leftArmBuild.armGroup, rightArmBuild.armGroup);

  // Sculpted helmet + glowing visor + crest fin
  const head = new THREE.Group();
  head.position.set(0, 1.54, 0);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.095, 0.12, 10), suitMat);
  neck.position.y = 0.03;
  head.add(neck);

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.195, 16, 14), armorMat);
  helmet.scale.set(0.95, 1.02, 1.08);
  helmet.position.y = 0.21;
  helmet.castShadow = true;
  head.add(helmet);

  const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.11, 0.2), jointMat);
  jaw.position.set(0, 0.12, 0.065);
  head.add(jaw);

  const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.155, 0.09, 14, 1, false, -0.95, 1.9), visorMat);
  visor.position.set(0, 0.22, 0.045);
  head.add(visor);

  const crest = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.07, 0.34), accentMat);
  crest.position.set(0, 0.4, -0.01);
  crest.castShadow = true;
  head.add(crest);

  body.add(head);

  let phase = 0;

  return {
    root,
    body,
    head,
    leftArm: leftArmBuild.armGroup,
    rightArm: rightArmBuild.armGroup,
    leftForearm: leftArmBuild.forearmGroup,
    rightForearm: rightArmBuild.forearmGroup,
    leftLeg: leftLegBuild.legGroup,
    rightLeg: rightLegBuild.legGroup,
    leftShin: leftLegBuild.shinGroup,
    rightShin: rightLegBuild.shinGroup,
    beaconMat,
    armorMat,
    updateAnimation({ dt, speedRatio, grounded, verticalVel, hitFlash, actionPulse, landSquash }) {
      armorMat.color.set(hitFlash > 0 ? '#ef4444' : '#ebe6dc');

      // Subtle landing squash-and-stretch volume preservation
      const sq = THREE.MathUtils.clamp(landSquash, 0, 1);
      body.scale.set(1 + sq * 0.1, 1 - sq * 0.14, 1 + sq * 0.1);

      if (!grounded) {
        const rise = THREE.MathUtils.clamp(verticalVel * 0.06, -0.5, 0.5);
        leftLegBuild.legGroup.rotation.x = THREE.MathUtils.damp(leftLegBuild.legGroup.rotation.x, -0.45 - rise * 0.25, 12, dt);
        rightLegBuild.legGroup.rotation.x = THREE.MathUtils.damp(rightLegBuild.legGroup.rotation.x, 0.35 + rise * 0.25, 12, dt);
        leftLegBuild.shinGroup.rotation.x = THREE.MathUtils.damp(leftLegBuild.shinGroup.rotation.x, 0.65, 12, dt);
        rightLegBuild.shinGroup.rotation.x = THREE.MathUtils.damp(rightLegBuild.shinGroup.rotation.x, 0.45, 12, dt);
        leftArmBuild.armGroup.rotation.x = THREE.MathUtils.damp(leftArmBuild.armGroup.rotation.x, -0.85, 12, dt);
        rightArmBuild.armGroup.rotation.x = THREE.MathUtils.damp(rightArmBuild.armGroup.rotation.x, -0.55, 12, dt);
        leftArmBuild.forearmGroup.rotation.x = -0.65;
        rightArmBuild.forearmGroup.rotation.x = -0.55;
        body.position.y = 0;
        body.rotation.x = THREE.MathUtils.damp(body.rotation.x, 0.14, 10, dt);
        body.rotation.y = THREE.MathUtils.damp(body.rotation.y, 0, 10, dt);
        return;
      }

      if (speedRatio > 0.06) {
        phase += dt * (8.5 + speedRatio * 7.8);
        const s = Math.sin(phase);
        const c = Math.cos(phase);
        const swing = s * (0.48 + speedRatio * 0.46);
        leftLegBuild.legGroup.rotation.x = swing;
        rightLegBuild.legGroup.rotation.x = -swing;
        leftLegBuild.shinGroup.rotation.x = Math.max(0.08, -Math.min(0, s) * 0.95 + 0.12);
        rightLegBuild.shinGroup.rotation.x = Math.max(0.08, -Math.min(0, -s) * 0.95 + 0.12);

        leftArmBuild.armGroup.rotation.x = -swing * 0.85;
        rightArmBuild.armGroup.rotation.x = swing * 0.85 - actionPulse * 1.1;
        leftArmBuild.forearmGroup.rotation.x = -0.55 - speedRatio * 0.45;
        rightForearmSet(rightArmBuild.forearmGroup, -0.55 - speedRatio * 0.45);

        body.position.y = Math.abs(c) * (0.045 + speedRatio * 0.045);
        body.rotation.x = THREE.MathUtils.damp(body.rotation.x, speedRatio * 0.22, 12, dt);
        body.rotation.y = s * 0.08 * speedRatio;
        head.rotation.y = -s * 0.05 * speedRatio;
      } else {
        phase += dt * 2.1;
        leftLegBuild.legGroup.rotation.x = THREE.MathUtils.damp(leftLegBuild.legGroup.rotation.x, 0, 10, dt);
        rightLegBuild.legGroup.rotation.x = THREE.MathUtils.damp(rightLegBuild.legGroup.rotation.x, 0, 10, dt);
        leftLegBuild.shinGroup.rotation.x = THREE.MathUtils.damp(leftLegBuild.shinGroup.rotation.x, 0.06, 10, dt);
        rightLegBuild.shinGroup.rotation.x = THREE.MathUtils.damp(rightLegBuild.shinGroup.rotation.x, 0.06, 10, dt);
        leftArmBuild.armGroup.rotation.x = THREE.MathUtils.damp(leftArmBuild.armGroup.rotation.x, 0.04 * Math.sin(phase), 10, dt);
        rightArmBuild.armGroup.rotation.x = THREE.MathUtils.damp(
          rightArmBuild.armGroup.rotation.x,
          -actionPulse * 1.25 - 0.04 * Math.sin(phase),
          12,
          dt
        );
        leftArmBuild.forearmGroup.rotation.x = THREE.MathUtils.damp(leftArmBuild.forearmGroup.rotation.x, -0.22, 10, dt);
        rightForearmSet(rightArmBuild.forearmGroup, THREE.MathUtils.damp(rightArmBuild.forearmGroup.rotation.x, -0.22, 10, dt));
        body.position.y = Math.sin(phase) * 0.018;
        body.rotation.x = THREE.MathUtils.damp(body.rotation.x, 0, 10, dt);
        body.rotation.y = THREE.MathUtils.damp(body.rotation.y, 0, 10, dt);
        head.rotation.y = Math.sin(phase * 0.6) * 0.06;
      }
    },
  };
}

function rightForearmSet(g: THREE.Group, v: number): void {
  g.rotation.x = v;
}

/**
 * Glowing composite collectible relic (layered crystal + dual brass gimbals + ground halo + light beam).
 */
export function buildCollectibleModel(accentHex: string, isSecret = false): THREE.Group {
  const group = new THREE.Group();
  const color = isSecret ? '#fbbf24' : '#38bdf8';

  const coreMat = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 1.55,
    roughness: 0.12,
    metalness: 0.85,
  });
  const ringMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    roughness: 0.22,
    metalness: 0.92,
  });

  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), coreMat);
  core.castShadow = true;
  group.add(core);

  const innerCore = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.22, 0),
    new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.72 })
  );
  group.add(innerCore);

  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.042, 10, 28), ringMat);
  ring1.rotation.x = Math.PI / 3;
  group.add(ring1);

  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.028, 10, 28), coreMat);
  ring2.rotation.y = Math.PI / 4;
  group.add(ring2);

  // Thin vertical light shaft so relics read crisply from across the arena
  const pillar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.24, 6.2, 8, 1, true),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  pillar.position.y = 2.6;
  group.add(pillar);

  return group;
}

/**
 * Ornate sculpted hidden vault key with glowing trigger halo.
 */
export function buildHiddenKeyModel(): THREE.Group {
  const group = new THREE.Group();
  const goldMat = new THREE.MeshStandardMaterial({
    color: '#fbbf24',
    emissive: '#d97706',
    emissiveIntensity: 1.25,
    roughness: 0.18,
    metalness: 0.94,
  });

  const bow = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.068, 10, 20), goldMat);
  bow.position.y = 0.26;
  const gem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.11, 0),
    new THREE.MeshStandardMaterial({
      color: '#fef08a',
      emissive: '#fbbf24',
      emissiveIntensity: 1.8,
      roughness: 0.1,
    })
  );
  gem.position.y = 0.26;
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.085, 0.09, 10), goldMat);
  collar.position.y = 0.0;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.56, 10), goldMat);
  shaft.position.y = -0.3;
  const tooth1 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.075, 0.06), goldMat);
  tooth1.position.set(0.1, -0.44, 0);
  const tooth2 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.065, 0.06), goldMat);
  tooth2.position.set(0.07, -0.54, 0);

  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.55, 0.025, 8, 28),
    new THREE.MeshBasicMaterial({
      color: '#fde047',
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    })
  );
  halo.rotation.x = Math.PI / 2;
  halo.position.y = -0.58;

  group.add(bow, gem, collar, shaft, tooth1, tooth2, halo);
  return group;
}

/**
 * Architectural Stage 5 exit portal arch with stepped buttresses and volumetric energy core.
 */
export function buildExitPortal(theme: SurvivalSprintThemePalette): {
  group: THREE.Group;
  energyMesh: THREE.Mesh;
} {
  const group = new THREE.Group();

  const pillarMat = new THREE.MeshStandardMaterial({
    color: theme.wallHex,
    roughness: 0.52,
    metalness: 0.48,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: theme.trimHex,
    roughness: 0.22,
    metalness: 0.9,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: theme.safeHex,
    emissive: theme.safeHex,
    emissiveIntensity: 1.5,
    roughness: 0.18,
  });

  // Left & right stepped pillars + bases
  for (const side of [-1, 1]) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.65, 1.5), trimMat);
    base.position.set(side * 2.5, 0.325, 0);
    base.castShadow = true;
    group.add(base);

    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.86, 5.2, 1.05), pillarMat);
    pillar.position.set(side * 2.5, 3.05, 0);
    pillar.castShadow = true;
    group.add(pillar);

    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 4.5, 1.12), glowMat);
    strip.position.set(side * 2.1, 2.85, 0);
    group.add(strip);
  }

  const lintel = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.95, 1.35), trimMat);
  lintel.position.set(0, 5.75, 0);
  lintel.castShadow = true;
  group.add(lintel);

  const crown = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.34, 1.44), glowMat);
  crown.position.set(0, 5.75, 0);
  group.add(crown);

  const energyMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(4.1, 5.1),
    new THREE.MeshBasicMaterial({
      color: theme.safeHex,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  energyMesh.position.set(0, 2.65, 0);
  group.add(energyMesh);

  return { group, energyMesh };
}

/**
 * Interactive control terminal (trap console or Stage 5 door-code terminal).
 */
export function buildTerminalModel(colorHex: string, accentHex: string): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 0.24, 0.72),
    new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.62, metalness: 0.42 })
  );
  base.position.y = 0.12;
  base.castShadow = true;
  g.add(base);

  const stand = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 1.16, 0.38),
    new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.42, metalness: 0.68 })
  );
  stand.position.y = 0.75;
  stand.castShadow = true;
  g.add(stand);

  const head = new THREE.Mesh(
    new THREE.BoxGeometry(0.86, 0.56, 0.26),
    new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.3, metalness: 0.75 })
  );
  head.position.set(0, 1.46, 0.06);
  head.rotation.x = -0.35;
  head.castShadow = true;
  g.add(head);

  const screen = new THREE.Mesh(
    new THREE.BoxGeometry(0.7, 0.42, 0.04),
    new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: 1.35,
      roughness: 0.12,
    })
  );
  screen.position.set(0, 1.47, 0.19);
  screen.rotation.x = -0.35;
  g.add(screen);

  const beacon = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.16, 0),
    new THREE.MeshStandardMaterial({
      color: accentHex,
      emissive: accentHex,
      emissiveIntensity: 1.3,
      roughness: 0.18,
    })
  );
  beacon.position.set(0, 2.08, 0);
  g.add(beacon);

  return g;
}
