import * as THREE from 'three';
import type { DinoTextureSet } from './dinoTextures';

export interface DinoRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  neckPivot: THREE.Group;
  headPivot: THREE.Group;
  jawPivot: THREE.Group;
  tail1: THREE.Group;
  tail2: THREE.Group;
  tail3: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  shadowMesh: THREE.Mesh;
}

export interface DinoAnimState {
  phase: number;
  isGrounded: boolean;
  isDead: boolean;
  verticalVel: number;
  speedRatio: number; // 0..1
  time: number;
  heightOffset: number;
  landingImpact: number; // 0..1 smooth knee/body cushion after touchdown (no bounce)
  started: boolean;
}

/**
 * Builds a colourful, detailed composite 3D Dinosaur oriented in classic Chrome Dino
 * side profile: standing on the left, facing +X (right) toward approaching obstacles.
 */
export function buildDinoModel(textures: DinoTextureSet): DinoRig {
  const root = new THREE.Group();
  root.name = 'zenze_dino_root';

  const skinMat = new THREE.MeshStandardMaterial({
    map: textures.dinoSkinAlbedo,
    bumpMap: textures.dinoSkinBump,
    bumpScale: 0.04,
    roughness: 0.54,
    metalness: 0.06,
  });

  const bellyMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a, // Sunny warm cream-yellow underbelly for crisp colourful read
    roughness: 0.72,
    metalness: 0.02,
  });

  const crestMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b, // Bright golden-orange dorsal ridge & brow accent
    roughness: 0.34,
    metalness: 0.28,
  });

  const clawMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.32,
    metalness: 0.18,
  });

  const eyeWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.18,
    metalness: 0.02,
  });

  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });

  const teethMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.28,
    metalness: 0.04,
  });

  const castShadow = (mesh: THREE.Mesh): THREE.Mesh => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };

  // Contact shadow disc grounded just above the sandy path (stays flat under dino on jumps)
  const shadowMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 2.0),
    new THREE.MeshBasicMaterial({
      map: textures.shadowBlob,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    })
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.set(-0.2, 0.025, 0);
  root.add(shadowMesh);

  // Rotate internal rig -90 deg around Y so local -Z faces world +X (right side of screen!)
  const facingGroup = new THREE.Group();
  facingGroup.rotation.y = -Math.PI / 2;
  root.add(facingGroup);

  // Body pivot centered at hip height (y ≈ 1.48)
  const bodyPivot = new THREE.Group();
  bodyPivot.position.set(0, 1.48, 0);
  facingGroup.add(bodyPivot);

  // Sculpted barrel torso
  const torsoMain = castShadow(new THREE.Mesh(new THREE.CapsuleGeometry(0.55, 1.12, 10, 18), skinMat));
  torsoMain.rotation.x = Math.PI / 2 - 0.14;
  torsoMain.scale.set(0.92, 1.0, 1.08);
  torsoMain.position.set(0, 0.06, 0.06);
  bodyPivot.add(torsoMain);

  // Full chest silhouette
  const chest = castShadow(new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 12), skinMat));
  chest.scale.set(0.86, 0.94, 1.04);
  chest.position.set(0, 0.15, -0.44);
  bodyPivot.add(chest);

  // Cream-gold underbelly plating
  const belly = castShadow(new THREE.Mesh(new THREE.CapsuleGeometry(0.38, 1.02, 8, 14), bellyMat));
  belly.rotation.x = Math.PI / 2 - 0.12;
  belly.scale.set(0.84, 1, 0.62);
  belly.position.set(0, -0.22, -0.05);
  bodyPivot.add(belly);

  // Haunch / hip mass
  const pelvis = castShadow(new THREE.Mesh(new THREE.SphereGeometry(0.52, 14, 12), skinMat));
  pelvis.scale.set(1.04, 0.95, 1.0);
  pelvis.position.set(0, 0.04, 0.56);
  bodyPivot.add(pelvis);

  // Golden-orange dorsal ridges running along the spine
  for (let i = 0; i < 6; i++) {
    const spike = castShadow(new THREE.Mesh(new THREE.ConeGeometry(0.095 - i * 0.004, 0.28 - i * 0.012, 5), crestMat));
    spike.position.set(0, 0.58 - i * 0.024, -0.58 + i * 0.28);
    spike.rotation.x = -0.35;
    bodyPivot.add(spike);
  }

  // ==================== NECK & EXPRESSIVE HEAD ====================
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.26, -0.76);
  bodyPivot.add(neckPivot);

  const neck = castShadow(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 0.86, 12), skinMat));
  neck.position.set(0, 0.28, -0.24);
  neck.rotation.x = 0.66;
  neckPivot.add(neck);

  const neckBelly = castShadow(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 0.78, 10), bellyMat));
  neckBelly.position.set(0, 0.14, -0.29);
  neckBelly.rotation.x = 0.66;
  neckPivot.add(neckBelly);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.58, -0.54);
  neckPivot.add(headPivot);

  // Rounded strong cranium
  const cranium = castShadow(new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.48, 0.66), skinMat));
  cranium.position.set(0, 0.08, -0.05);
  headPivot.add(cranium);

  // Cheek/brow accents
  for (const side of [-1, 1]) {
    const brow = castShadow(new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.44), crestMat));
    brow.position.set(side * 0.24, 0.27, -0.15);
    brow.rotation.z = side * -0.15;
    brow.rotation.x = 0.1;
    headPivot.add(brow);
  }

  // Classic bold snout silhouette
  const snout = castShadow(new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.3, 0.82), skinMat));
  snout.position.set(0, 0.0, -0.62);
  snout.rotation.x = 0.04;
  headPivot.add(snout);

  const noseTip = castShadow(new THREE.Mesh(new THREE.SphereGeometry(0.21, 10, 10), skinMat));
  noseTip.scale.set(1.0, 0.72, 1.0);
  noseTip.position.set(0, 0.0, -0.96);
  headPivot.add(noseTip);

  // Crown horn crest
  const crown = castShadow(new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.34, 5), crestMat));
  crown.position.set(0, 0.36, 0.1);
  crown.rotation.x = -0.55;
  headPivot.add(crown);

  // Bright expressive eyes (super readable from the side camera!)
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 12), eyeWhiteMat);
    eye.position.set(side * 0.26, 0.15, -0.2);
    headPivot.add(eye);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.056, 8, 8), pupilMat);
    pupil.position.set(side * 0.34, 0.15, -0.24);
    headPivot.add(pupil);
  }

  // Crisp upper teeth
  for (let i = 0; i < 4; i++) {
    for (const side of [-1, 1]) {
      const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.1, 4), teethMat);
      tooth.rotation.x = Math.PI;
      tooth.position.set(side * 0.16, -0.17, -0.38 - i * 0.17);
      headPivot.add(tooth);
    }
  }

  // Articulated lower jaw
  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, -0.14, -0.1);
  headPivot.add(jawPivot);
  const jaw = castShadow(new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.78), bellyMat));
  jaw.position.set(0, -0.05, -0.42);
  jawPivot.add(jaw);

  // ==================== 3-SEGMENT ARTICULATED TAIL ====================
  const tail1 = new THREE.Group();
  tail1.position.set(0, 0.1, 0.9);
  bodyPivot.add(tail1);

  const t1Mesh = castShadow(new THREE.Mesh(new THREE.ConeGeometry(0.38, 1.32, 12), skinMat));
  t1Mesh.rotation.x = Math.PI / 2 + 0.06;
  t1Mesh.position.set(0, -0.03, 0.52);
  tail1.add(t1Mesh);

  const t1Crest = castShadow(new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.22, 4), crestMat));
  t1Crest.position.set(0, 0.28, 0.44);
  t1Crest.rotation.x = -0.3;
  tail1.add(t1Crest);

  const tail2 = new THREE.Group();
  tail2.position.set(0, -0.02, 1.02);
  tail1.add(tail2);

  const t2Mesh = castShadow(new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.3, 10), skinMat));
  t2Mesh.rotation.x = Math.PI / 2 + 0.04;
  t2Mesh.position.set(0, -0.02, 0.56);
  tail2.add(t2Mesh);

  const tail3 = new THREE.Group();
  tail3.position.set(0, 0, 1.1);
  tail2.add(tail3);

  const t3Mesh = castShadow(new THREE.Mesh(new THREE.ConeGeometry(0.13, 1.02, 8), skinMat));
  t3Mesh.rotation.x = Math.PI / 2;
  t3Mesh.position.set(0, 0, 0.48);
  tail3.add(t3Mesh);

  // ==================== ARTICULATED FOREARMS ====================
  const buildArm = (side: -1 | 1): THREE.Group => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.44, -0.08, -0.62);
    const upper = castShadow(new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.34, 6, 8), skinMat));
    upper.position.set(0, -0.18, -0.08);
    upper.rotation.x = -0.65;
    arm.add(upper);
    const claw1 = castShadow(new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.14, 4), clawMat));
    claw1.position.set(side * 0.02, -0.34, -0.22);
    claw1.rotation.x = -1.25;
    arm.add(claw1);
    const claw2 = castShadow(new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.13, 4), clawMat));
    claw2.position.set(-side * 0.02, -0.34, -0.18);
    claw2.rotation.x = -1.25;
    arm.add(claw2);
    return arm;
  };
  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);
  bodyPivot.add(leftArm, rightArm);

  // ==================== POWERFUL ARTICULATED HIND LEGS ====================
  const buildLeg = (side: -1 | 1): { hip: THREE.Group; knee: THREE.Group } => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.48, -0.02, 0.44);
    bodyPivot.add(hip);

    const thigh = castShadow(new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.6, 8, 12), skinMat));
    thigh.position.set(0, -0.34, -0.06);
    thigh.rotation.x = 0.24;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.7, -0.14);
    hip.add(knee);

    const shin = castShadow(new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.56, 8, 10), skinMat));
    shin.position.set(0, -0.32, 0.08);
    shin.rotation.x = -0.22;
    knee.add(shin);

    const footPad = castShadow(new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.46), skinMat));
    footPad.position.set(0, -0.7, -0.08);
    knee.add(footPad);

    for (let t = -1; t <= 1; t++) {
      const toe = castShadow(new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.24, 5), clawMat));
      toe.rotation.x = -Math.PI / 2;
      toe.position.set(t * 0.11, -0.71, -0.38);
      knee.add(toe);
    }

    return { hip, knee };
  };

  const left = buildLeg(-1);
  const right = buildLeg(1);

  return {
    root,
    bodyPivot,
    neckPivot,
    headPivot,
    jawPivot,
    tail1,
    tail2,
    tail3,
    leftHip: left.hip,
    leftKnee: left.knee,
    rightHip: right.hip,
    rightKnee: right.knee,
    leftArm,
    rightArm,
    shadowMesh,
  };
}

export function updateDinoAnimation(rig: DinoRig, state: DinoAnimState, dt: number): void {
  const damp = (cur: number, target: number, lambda: number): number =>
    THREE.MathUtils.damp(cur, target, lambda, dt);

  if (state.isDead) {
    rig.bodyPivot.position.y = damp(rig.bodyPivot.position.y, 1.38, 10);
    rig.bodyPivot.rotation.x = damp(rig.bodyPivot.rotation.x, -0.28, 10);
    rig.neckPivot.rotation.x = damp(rig.neckPivot.rotation.x, -0.25, 10);
    rig.jawPivot.rotation.x = damp(rig.jawPivot.rotation.x, 0.52, 10);
    rig.shadowMesh.scale.setScalar(damp(rig.shadowMesh.scale.x, 1.05, 6));
    return;
  }

  // Ground shadow stays cleanly beneath the dino on the track
  const shadowScale = Math.max(0.42, 1 - state.heightOffset * 0.13);
  rig.shadowMesh.scale.setScalar(shadowScale);
  const shMat = rig.shadowMesh.material as THREE.MeshBasicMaterial;
  shMat.opacity = Math.max(0.18, 0.68 - state.heightOffset * 0.15);

  if (!state.started) {
    const breath = Math.sin(state.time * 2.4);
    rig.bodyPivot.position.y = damp(rig.bodyPivot.position.y, 1.48 + breath * 0.04, 10);
    rig.bodyPivot.rotation.x = damp(rig.bodyPivot.rotation.x, 0.08 + breath * 0.02, 8);
    rig.bodyPivot.rotation.z = damp(rig.bodyPivot.rotation.z, 0, 8);
    rig.neckPivot.rotation.x = damp(rig.neckPivot.rotation.x, breath * 0.04, 8);
    rig.headPivot.rotation.x = damp(rig.headPivot.rotation.x, -breath * 0.03, 8);
    rig.jawPivot.rotation.x = damp(rig.jawPivot.rotation.x, 0.08 + Math.max(0, breath) * 0.06, 6);
    rig.tail1.rotation.y = Math.sin(state.time * 2.0) * 0.1;
    rig.tail2.rotation.y = Math.sin(state.time * 2.0 - 0.7) * 0.14;
    rig.tail3.rotation.y = Math.sin(state.time * 2.0 - 1.4) * 0.18;
    rig.leftHip.rotation.x = damp(rig.leftHip.rotation.x, 0, 10);
    rig.rightHip.rotation.x = damp(rig.rightHip.rotation.x, 0, 10);
    rig.leftKnee.rotation.x = damp(rig.leftKnee.rotation.x, 0, 10);
    rig.rightKnee.rotation.x = damp(rig.rightKnee.rotation.x, 0, 10);
    return;
  }

  const p = state.phase;
  const runAmp = 0.8 + state.speedRatio * 0.18;

  if (!state.isGrounded) {
    // Crisp, fluid athletic jump arc pose
    const riseRatio = THREE.MathUtils.clamp(state.verticalVel / 18, -1, 1);
    rig.bodyPivot.position.y = damp(rig.bodyPivot.position.y, 1.5, 16);
    rig.bodyPivot.rotation.x = damp(rig.bodyPivot.rotation.x, -riseRatio * 0.22, 14);
    rig.bodyPivot.rotation.z = damp(rig.bodyPivot.rotation.z, 0, 14);
    rig.neckPivot.rotation.x = damp(rig.neckPivot.rotation.x, riseRatio * 0.14, 14);
    rig.headPivot.rotation.x = damp(rig.headPivot.rotation.x, riseRatio * 0.08, 14);
    rig.jawPivot.rotation.x = damp(rig.jawPivot.rotation.x, riseRatio > 0 ? 0.2 : 0.06, 12);
    rig.leftHip.rotation.x = damp(rig.leftHip.rotation.x, 0.48, 14);
    rig.rightHip.rotation.x = damp(rig.rightHip.rotation.x, -0.32, 14);
    rig.leftKnee.rotation.x = damp(rig.leftKnee.rotation.x, -0.55, 14);
    rig.rightKnee.rotation.x = damp(rig.rightKnee.rotation.x, -0.42, 14);
    rig.leftArm.rotation.x = damp(rig.leftArm.rotation.x, -0.25, 12);
    rig.rightArm.rotation.x = damp(rig.rightArm.rotation.x, -0.15, 12);
    rig.tail1.rotation.x = damp(rig.tail1.rotation.x, riseRatio * -0.15, 12);
    rig.tail1.rotation.y = Math.sin(state.time * 4.2) * 0.06;
    rig.tail2.rotation.y = Math.sin(state.time * 4.2 - 0.6) * 0.09;
    rig.tail3.rotation.y = Math.sin(state.time * 4.2 - 1.2) * 0.12;
    return;
  }

  // Energetic side-profile sprint cycle with natural non-bouncing landing cushion
  const squash = state.landingImpact * 0.18;
  const bob = Math.abs(Math.sin(p)) * 0.13 * (1 - state.landingImpact * 0.65);
  rig.bodyPivot.position.y = damp(rig.bodyPivot.position.y, 1.46 + bob - squash, 22);
  rig.bodyPivot.rotation.x = damp(
    rig.bodyPivot.rotation.x,
    0.16 + state.speedRatio * 0.06 + state.landingImpact * 0.1 + Math.sin(p * 2) * 0.024,
    18
  );
  rig.bodyPivot.rotation.z = damp(rig.bodyPivot.rotation.z, 0, 18);

  rig.neckPivot.rotation.x = damp(rig.neckPivot.rotation.x, 0.12 + Math.sin(p * 2 + 0.4) * 0.05, 18);
  rig.headPivot.rotation.x = damp(rig.headPivot.rotation.x, -0.16 - Math.sin(p * 2 + 0.4) * 0.04, 18);
  rig.jawPivot.rotation.x = damp(rig.jawPivot.rotation.x, 0.08 + Math.max(0, Math.sin(p * 2)) * 0.08, 14);

  // Damped leg targets blend smoothly right out of landing without snapping
  const kneeBendExtra = state.landingImpact * 0.35;
  const leftHipTarget = Math.sin(p) * runAmp;
  const rightHipTarget = Math.sin(p + Math.PI) * runAmp;
  const leftKneeTarget = Math.min(0, -Math.max(0, Math.cos(p)) * 0.85) - kneeBendExtra;
  const rightKneeTarget = Math.min(0, -Math.max(0, Math.cos(p + Math.PI)) * 0.85) - kneeBendExtra;

  rig.leftHip.rotation.x = damp(rig.leftHip.rotation.x, leftHipTarget, 26);
  rig.leftKnee.rotation.x = damp(rig.leftKnee.rotation.x, leftKneeTarget, 26);
  rig.rightHip.rotation.x = damp(rig.rightHip.rotation.x, rightHipTarget, 26);
  rig.rightKnee.rotation.x = damp(rig.rightKnee.rotation.x, rightKneeTarget, 26);

  rig.leftArm.rotation.x = damp(rig.leftArm.rotation.x, Math.sin(p + Math.PI) * 0.25 + 0.1, 20);
  rig.rightArm.rotation.x = damp(rig.rightArm.rotation.x, Math.sin(p) * 0.25 + 0.1, 20);

  rig.tail1.rotation.x = damp(rig.tail1.rotation.x, 0.06, 14);
  rig.tail1.rotation.y = Math.sin(p) * 0.12;
  rig.tail2.rotation.y = Math.sin(p - 0.8) * 0.18;
  rig.tail3.rotation.y = Math.sin(p - 1.5) * 0.24;
}
