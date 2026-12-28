import * as THREE from 'three';
import type { DinoTextureSet } from './dinoTextures';

export type DinoObstacleKind = 'cactus_small' | 'cactus_cluster' | 'tree' | 'rock' | 'bird';

export interface ActiveObstacle {
  id: number;
  kind: DinoObstacleKind;
  mesh: THREE.Group;
  hitMinY: number;
  hitMaxY: number;
  halfX: number;
  x: number;
  cleared: boolean;
  wingNear?: THREE.Mesh;
  wingFar?: THREE.Mesh;
  flapPhase: number;
}

export interface ActiveGem {
  id: number;
  mesh: THREE.Group;
  y: number;
  x: number;
  collected: boolean;
  spinPhase: number;
}

/**
 * Builds colourful 3D obstacles oriented in classic side-view profile moving right -> left (-X).
 * - Ground obstacles (cacti, small trees, rocks): Jump over using UP.
 * - Flying 3D birds (vivid flapping wings at head height): Duck under using DOWN.
 */
export class DinoObstacleFactory {
  private nextId = 1;
  private cactusMat: THREE.MeshStandardMaterial;
  private cactusTealMat: THREE.MeshStandardMaterial;
  private flowerPinkMat: THREE.MeshStandardMaterial;
  private flowerGoldMat: THREE.MeshStandardMaterial;
  private rockMat: THREE.MeshStandardMaterial;
  private mossMat: THREE.MeshStandardMaterial;
  private barkMat: THREE.MeshStandardMaterial;
  private leafLightMat: THREE.MeshStandardMaterial;
  private leafDeepMat: THREE.MeshStandardMaterial;
  private birdBodyMat: THREE.MeshStandardMaterial;
  private birdWingMat: THREE.MeshStandardMaterial;
  private birdAccentMat: THREE.MeshStandardMaterial;
  private beakMat: THREE.MeshStandardMaterial;
  private eyeWhiteMat: THREE.MeshBasicMaterial;
  private goldGemMat: THREE.MeshStandardMaterial;
  private gemHaloMat: THREE.MeshBasicMaterial;
  private shadowMat: THREE.MeshBasicMaterial;

  constructor(textures: DinoTextureSet) {
    this.cactusMat = new THREE.MeshStandardMaterial({
      map: textures.cactusAlbedo,
      roughness: 0.72,
      metalness: 0.04,
    });
    this.cactusTealMat = new THREE.MeshStandardMaterial({
      map: textures.cactusAlbedo,
      color: 0xa7f3d0,
      roughness: 0.68,
      metalness: 0.04,
    });
    this.flowerPinkMat = new THREE.MeshStandardMaterial({
      color: 0xff5c8a,
      roughness: 0.45,
      metalness: 0.04,
    });
    this.flowerGoldMat = new THREE.MeshStandardMaterial({
      color: 0xffbe0b,
      roughness: 0.42,
      metalness: 0.06,
    });
    this.rockMat = new THREE.MeshStandardMaterial({
      map: textures.rockAlbedo,
      bumpMap: textures.rockBump,
      bumpScale: 0.06,
      roughness: 0.85,
      metalness: 0.03,
    });
    this.mossMat = new THREE.MeshStandardMaterial({
      color: 0x4ade80,
      roughness: 0.9,
      metalness: 0.01,
    });
    this.barkMat = new THREE.MeshStandardMaterial({
      map: textures.barkAlbedo,
      roughness: 0.9,
      metalness: 0.02,
    });
    this.leafLightMat = new THREE.MeshStandardMaterial({
      color: 0x43aa59,
      roughness: 0.78,
      metalness: 0.02,
    });
    this.leafDeepMat = new THREE.MeshStandardMaterial({
      color: 0x1f8a4c,
      roughness: 0.82,
      metalness: 0.02,
    });
    this.birdBodyMat = new THREE.MeshStandardMaterial({
      color: 0x4f46e5, // Vivid royal indigo/cobalt body for strong sky contrast
      roughness: 0.45,
      metalness: 0.14,
    });
    this.birdWingMat = new THREE.MeshStandardMaterial({
      color: 0xf97316, // Bright coral-orange flapping wings
      roughness: 0.56,
      metalness: 0.06,
      side: THREE.DoubleSide,
    });
    this.birdAccentMat = new THREE.MeshStandardMaterial({
      color: 0xec4899,
      roughness: 0.45,
      metalness: 0.06,
    });
    this.beakMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.35,
      metalness: 0.2,
    });
    this.eyeWhiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.goldGemMat = new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: 0xd98a18,
      emissiveIntensity: 0.65,
      roughness: 0.14,
      metalness: 0.85,
    });
    this.gemHaloMat = new THREE.MeshBasicMaterial({
      color: 0xfff1a8,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
    });
    this.shadowMat = new THREE.MeshBasicMaterial({
      map: textures.shadowBlob,
      transparent: true,
      depthWrite: false,
      opacity: 0.58,
    });
  }

  private addShadow(group: THREE.Group, sx: number, sz: number): void {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), this.shadowMat);
    s.rotation.x = -Math.PI / 2;
    s.position.y = 0.028;
    group.add(s);
  }

  /** Cactus arms extend along X axis so they show in crisp classic Chrome Dino side silhouette! */
  private makeCactusStem(
    height: number,
    radius: number,
    hasArms: boolean,
    mat: THREE.Material,
    flowerMat: THREE.Material
  ): THREE.Group {
    const g = new THREE.Group();
    const stem = new THREE.Mesh(new THREE.CapsuleGeometry(radius, height, 6, 12), mat);
    stem.position.y = height * 0.5 + radius;
    stem.castShadow = true;
    stem.receiveShadow = true;
    g.add(stem);

    if (hasArms) {
      for (const side of [-1, 1]) {
        if (side === 1 && height < 1.15) continue;
        const armY = height * (side === -1 ? 0.52 : 0.66);
        const hArm = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.64, radius * 0.64, 0.48, 8), mat);
        hArm.rotation.z = Math.PI / 2;
        hArm.position.set(side * (radius + 0.2), armY, 0);
        hArm.castShadow = true;
        g.add(hArm);

        const vArm = new THREE.Mesh(new THREE.CapsuleGeometry(radius * 0.6, 0.48, 5, 8), mat);
        vArm.position.set(side * (radius + 0.42), armY + 0.3, 0);
        vArm.castShadow = true;
        g.add(vArm);
      }
    }

    // Bright blooming flower on top
    const flower = new THREE.Mesh(new THREE.DodecahedronGeometry(0.14, 0), flowerMat);
    flower.position.set(0, height + radius * 1.98, 0);
    g.add(flower);
    return g;
  }

  public spawnObstacle(kind: DinoObstacleKind, x: number): ActiveObstacle {
    const group = new THREE.Group();
    group.position.set(x, 0, 0);

    let hitMinY = 0;
    let hitMaxY = 1.6;
    let halfX = 0.55;
    let wingNear: THREE.Mesh | undefined;
    let wingFar: THREE.Mesh | undefined;

    if (kind === 'cactus_small') {
      const stem = this.makeCactusStem(1.18, 0.28, true, this.cactusMat, this.flowerPinkMat);
      group.add(stem);
      this.addShadow(group, 1.9, 1.4);
      hitMaxY = 1.62;
      halfX = 0.58;
    } else if (kind === 'cactus_cluster') {
      const c1 = this.makeCactusStem(1.38, 0.27, true, this.cactusMat, this.flowerPinkMat);
      c1.position.set(-0.48, 0, 0.04);
      const c2 = this.makeCactusStem(1.05, 0.24, false, this.cactusTealMat, this.flowerGoldMat);
      c2.position.set(0.46, 0, -0.06);
      const c3 = this.makeCactusStem(0.76, 0.2, false, this.cactusMat, this.flowerPinkMat);
      c3.position.set(0.05, 0, 0.26);
      group.add(c1, c2, c3);
      this.addShadow(group, 2.7, 1.8);
      hitMaxY = 1.72;
      halfX = 0.85;
    } else if (kind === 'tree') {
      // Compact colourful 3D shrub/tree obstacle (jump cleanly over!)
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 0.72, 8), this.barkMat);
      trunk.position.y = 0.36;
      trunk.castShadow = true;
      trunk.receiveShadow = true;
      group.add(trunk);

      const canopy1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.62, 1), this.leafDeepMat);
      canopy1.position.set(-0.22, 1.0, 0.04);
      canopy1.scale.set(1.05, 0.88, 0.95);
      canopy1.castShadow = true;
      group.add(canopy1);

      const canopy2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.52, 1), this.leafLightMat);
      canopy2.position.set(0.28, 0.95, -0.06);
      canopy2.scale.set(1.0, 0.84, 0.9);
      canopy2.castShadow = true;
      group.add(canopy2);

      const topPuff = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42, 1), this.leafLightMat);
      topPuff.position.set(0.02, 1.32, 0.02);
      topPuff.castShadow = true;
      group.add(topPuff);

      // Tiny colourful berries/blossoms
      const berryOffsets: Array<[number, number, number]> = [
        [-0.36, 1.12, 0.44],
        [0.24, 1.06, 0.38],
        [0.0, 1.48, 0.24],
      ];
      for (const [bx, by, bz] of berryOffsets) {
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), this.flowerPinkMat);
        b.position.set(bx, by, bz);
        group.add(b);
      }

      this.addShadow(group, 2.5, 1.8);
      hitMaxY = 1.62;
      halfX = 0.72;
    } else if (kind === 'rock') {
      const base = new THREE.Mesh(new THREE.DodecahedronGeometry(0.86, 0), this.rockMat);
      base.scale.set(1.18, 0.86, 0.92);
      base.position.set(0, 0.62, 0);
      base.rotation.set(0.22, 0.4, 0.14);
      base.castShadow = true;
      base.receiveShadow = true;
      group.add(base);

      const shard = new THREE.Mesh(new THREE.DodecahedronGeometry(0.46, 0), this.rockMat);
      shard.position.set(0.68, 0.34, 0.12);
      shard.scale.set(1.05, 0.82, 0.85);
      shard.castShadow = true;
      group.add(shard);

      const moss = new THREE.Mesh(new THREE.SphereGeometry(0.36, 8, 6), this.mossMat);
      moss.scale.set(1.3, 0.42, 0.95);
      moss.position.set(-0.18, 1.24, 0.08);
      group.add(moss);

      this.addShadow(group, 2.8, 1.8);
      hitMaxY = 1.38;
      halfX = 0.78;
    } else {
      // Flying 3D bird flying right -> left (-X), oriented in crisp side-view silhouette!
      const flyY = 2.02;
      const bird = new THREE.Group();
      bird.position.y = flyY;
      group.add(bird);

      const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.64, 6, 10), this.birdBodyMat);
      torso.rotation.z = Math.PI / 2;
      torso.castShadow = true;
      bird.add(torso);

      const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), this.birdBodyMat);
      head.position.set(-0.48, 0.08, 0);
      head.castShadow = true;
      bird.add(head);

      const crest = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.48, 5), this.birdAccentMat);
      crest.rotation.z = -Math.PI / 2 - 0.38;
      crest.position.set(-0.24, 0.24, 0);
      bird.add(crest);

      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.52, 5), this.beakMat);
      beak.rotation.z = Math.PI / 2;
      beak.position.set(-0.84, 0.05, 0);
      bird.add(beak);

      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.048, 6, 6), this.eyeWhiteMat);
      eye.position.set(-0.56, 0.14, 0.19);
      bird.add(eye);

      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.52, 4), this.birdWingMat);
      tail.rotation.z = -Math.PI / 2;
      tail.position.set(0.62, 0.02, 0);
      bird.add(tail);

      // Large sweeping wings extending along Z so flapping UP/DOWN is unmistakably visible from side view!
      const wingGeo = new THREE.BufferGeometry();
      const verts = new Float32Array([
        -0.32, 0, 0,
        0.38, 0, 0,
        0.06, 0.08, 1.55,
      ]);
      wingGeo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
      wingGeo.computeVertexNormals();

      wingNear = new THREE.Mesh(wingGeo, this.birdWingMat);
      wingNear.position.set(-0.04, 0.08, 0.16);
      wingNear.castShadow = true;
      bird.add(wingNear);

      const wingGeoFar = wingGeo.clone();
      wingGeoFar.scale(1, 1, -1);
      wingGeoFar.computeVertexNormals();
      wingFar = new THREE.Mesh(wingGeoFar, this.birdWingMat);
      wingFar.position.set(-0.04, 0.08, -0.16);
      wingFar.castShadow = true;
      bird.add(wingFar);

      this.addShadow(group, 2.0, 1.2);
      // Standing dino head hits ~2.38; ducking dino head stays <= 1.20 -> crystal-clear duck clearance!
      hitMinY = 1.48;
      hitMaxY = 2.66;
      halfX = 0.72;
    }

    return {
      id: this.nextId++,
      kind,
      mesh: group,
      hitMinY,
      hitMaxY,
      halfX,
      x,
      cleared: false,
      wingNear,
      wingFar,
      flapPhase: Math.random() * Math.PI * 2,
    };
  }

  public spawnGem(y: number, x: number): ActiveGem {
    const group = new THREE.Group();
    group.position.set(x, y, 0);

    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.4, 0), this.goldGemMat);
    gem.scale.set(0.85, 1.22, 0.85);
    gem.castShadow = true;
    group.add(gem);

    const halo = new THREE.Mesh(new THREE.SphereGeometry(0.64, 12, 12), this.gemHaloMat);
    group.add(halo);

    return {
      id: this.nextId++,
      mesh: group,
      y,
      x,
      collected: false,
      spinPhase: Math.random() * Math.PI * 2,
    };
  }

  public releaseObjectGeometries(obj: THREE.Object3D): void {
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh && child.geometry) {
        child.geometry.dispose();
      }
    });
  }

  public dispose(): void {
    this.cactusMat.dispose();
    this.cactusTealMat.dispose();
    this.flowerPinkMat.dispose();
    this.flowerGoldMat.dispose();
    this.rockMat.dispose();
    this.mossMat.dispose();
    this.barkMat.dispose();
    this.leafLightMat.dispose();
    this.leafDeepMat.dispose();
    this.birdBodyMat.dispose();
    this.birdWingMat.dispose();
    this.birdAccentMat.dispose();
    this.beakMat.dispose();
    this.eyeWhiteMat.dispose();
    this.goldGemMat.dispose();
    this.gemHaloMat.dispose();
    this.shadowMat.dispose();
  }
}
