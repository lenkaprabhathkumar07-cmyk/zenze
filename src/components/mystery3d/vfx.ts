import * as THREE from 'three';

export type VfxQuality = 'low' | 'medium' | 'high';

interface BurstParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
  gravity: number;
  color: THREE.Color;
  kind: 'orb' | 'spark';
}

interface RingWave {
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
  riseSpeed: number;
}

const _dummy = new THREE.Object3D();
const _tmpColor = new THREE.Color();
const _tmpDir = new THREE.Vector3();

function createRingCanvasTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, half * 0.56, half, half, half * 0.98);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.42, 'rgba(255,255,255,0.22)');
  grad.addColorStop(0.68, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.84, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Pooled, zero-GC, event-driven 3D VFX system for ZENZE Mystery Adventure.
 * Every effect is strictly tied to a purposeful gameplay or environmental event
 * (pickup, unlock, clue discovery, secret reveal, puzzle solve, exit surge, machinery sparks).
 */
export class Mystery3DVfxEngine {
  public readonly group = new THREE.Group();
  private readonly quality: VfxQuality;
  private readonly maxParticles: number;
  private readonly particles: BurstParticle[] = [];
  private readonly particleMesh: THREE.InstancedMesh;
  private readonly particleGeo: THREE.BufferGeometry;
  private readonly particleMat: THREE.MeshBasicMaterial;
  private readonly rings: RingWave[] = [];
  private readonly ringGeo: THREE.PlaneGeometry;
  private readonly ringTex: THREE.CanvasTexture;
  private readonly pulseLight: THREE.PointLight;
  private lightAge = 0;
  private lightMaxAge = 0;
  private lightPeak = 0;
  private cursor = 0;

  constructor(quality: VfxQuality) {
    this.quality = quality;
    this.maxParticles = quality === 'high' ? 120 : quality === 'medium' ? 72 : 36;

    // Instanced burst particles (small crisp diamond/octahedrons, zero texture fetches)
    this.particleGeo = new THREE.OctahedronGeometry(0.055, 0);
    this.particleMat = new THREE.MeshBasicMaterial({
      color: '#FFFFFF',
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.particleMesh = new THREE.InstancedMesh(this.particleGeo, this.particleMat, this.maxParticles);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;

    for (let i = 0; i < this.maxParticles; i++) {
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(0, -100, 0),
        vel: new THREE.Vector3(),
        age: 0,
        maxAge: 0.5,
        startScale: 1,
        endScale: 0.05,
        gravity: 0,
        color: new THREE.Color('#F2D27C'),
        kind: 'orb',
      });
      _dummy.position.set(0, -100, 0);
      _dummy.scale.setScalar(0.0001);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      this.particleMesh.setColorAt(i, _tmpColor.set('#FFFFFF'));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    this.group.add(this.particleMesh);

    // Pooled expanding shockwave/halo rings
    this.ringTex = createRingCanvasTexture();
    this.ringGeo = new THREE.PlaneGeometry(1, 1);
    const ringCount = quality === 'high' ? 10 : 6;
    for (let i = 0; i < ringCount; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.ringTex,
        color: '#F2D27C',
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      const mesh = new THREE.Mesh(this.ringGeo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.rings.push({
        active: false,
        mesh,
        mat,
        age: 0,
        maxAge: 0.5,
        startScale: 0.25,
        endScale: 1.8,
        baseOpacity: 0.85,
        riseSpeed: 0,
      });
    }

    // Single reusable dynamic flash light (never creates/removes lights at runtime)
    this.pulseLight = new THREE.PointLight('#F2D27C', 0, 9, 1.8);
    this.pulseLight.position.set(0, -100, 0);
    this.group.add(this.pulseLight);
  }

  private allocParticle(): BurstParticle {
    const p = this.particles[this.cursor];
    this.cursor = (this.cursor + 1) % this.maxParticles;
    return p;
  }

  private spawnRing(
    x: number,
    y: number,
    z: number,
    colorHex: string,
    startScale: number,
    endScale: number,
    maxAge: number,
    baseOpacity: number,
    horizontal = true,
    riseSpeed = 0,
    rotY = 0
  ): void {
    const slot = this.rings.find((r) => !r.active) || this.rings[0];
    if (!slot) return;
    slot.active = true;
    slot.age = 0;
    slot.maxAge = maxAge;
    slot.startScale = startScale;
    slot.endScale = endScale;
    slot.baseOpacity = baseOpacity;
    slot.riseSpeed = riseSpeed;
    slot.mat.color.set(colorHex);
    slot.mat.opacity = baseOpacity;
    slot.mesh.position.set(x, y, z);
    if (horizontal) {
      slot.mesh.rotation.set(-Math.PI / 2, 0, 0);
    } else {
      slot.mesh.rotation.set(0, rotY, 0);
    }
    slot.mesh.scale.setScalar(startScale);
    slot.mesh.visible = true;
  }

  private triggerLight(x: number, y: number, z: number, colorHex: string, peak: number, duration: number): void {
    if (this.quality === 'low') return;
    this.pulseLight.position.set(x, y, z);
    this.pulseLight.color.set(colorHex);
    this.lightPeak = peak;
    this.lightAge = 0;
    this.lightMaxAge = duration;
    this.pulseLight.intensity = peak;
  }

  /** Golden/emerald highlight burst when picking up a key or item. */
  public spawnPickupBurst(x: number, y: number, z: number, isKey: boolean, colorHex?: string): void {
    const mainCol = colorHex || (isKey ? '#FDE047' : '#6EE7B7');
    const ringCol = isKey ? '#F2D27C' : '#34D399';
    const count = this.quality === 'high' ? 18 : this.quality === 'medium' ? 12 : 7;

    this.spawnRing(x, Math.max(0.06, y - 0.12), z, ringCol, 0.25, isKey ? 1.55 : 1.25, 0.55, 0.82, true, 0.45);
    this.triggerLight(x, y + 0.18, z, ringCol, isKey ? 3.2 : 2.2, 0.48);

    for (let i = 0; i < count; i++) {
      const p = this.allocParticle();
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.35;
      const spd = 0.65 + Math.random() * 1.15;
      p.active = true;
      p.kind = 'orb';
      p.age = 0;
      p.maxAge = 0.42 + Math.random() * 0.26;
      p.pos.set(x, y, z);
      p.vel.set(Math.cos(ang) * spd, 1.4 + Math.random() * 1.6, Math.sin(ang) * spd);
      p.gravity = 3.2;
      p.startScale = isKey ? 0.95 : 0.78;
      p.endScale = 0.05;
      p.color.set(i % 2 === 0 ? ringCol : mainCol);
    }
  }

  /** Crisp keyhole brass-emerald unlock pulse. */
  public spawnDoorUnlockBurst(x: number, y: number, z: number, rotY = 0): void {
    this.spawnRing(x, y + 1.12, z, '#34D399', 0.16, 1.15, 0.5, 0.88, false, 0, rotY);
    this.spawnRing(x, 0.05, z, '#F2D27C', 0.35, 1.85, 0.65, 0.55, true, 0);
    this.triggerLight(x, y + 1.15, z, '#6EE7B7', 3.4, 0.55);

    const count = this.quality === 'high' ? 16 : this.quality === 'medium' ? 10 : 6;
    for (let i = 0; i < count; i++) {
      const p = this.allocParticle();
      const ang = (i / count) * Math.PI * 2;
      const spd = 0.9 + Math.random() * 1.25;
      p.active = true;
      p.kind = 'spark';
      p.age = 0;
      p.maxAge = 0.36 + Math.random() * 0.2;
      p.pos.set(x, y + 1.12, z);
      p.vel.set(Math.cos(ang) * spd, 0.6 + Math.random() * 1.2, Math.sin(ang) * spd);
      p.gravity = 4.6;
      p.startScale = 0.72;
      p.endScale = 0.04;
      p.color.set(i % 3 === 0 ? '#6EE7B7' : '#FDE047');
    }
  }

  /** Subtle ground sweep ring when a door opens or closes. */
  public spawnDoorSwingFlash(x: number, z: number): void {
    this.spawnRing(x, 0.04, z, '#D8BA73', 0.3, 1.35, 0.45, 0.36, true, 0);
  }

  /** Refined cyan-gold ring when discovering an important clue/document. */
  public spawnClueBurst(x: number, y: number, z: number): void {
    this.spawnRing(x, Math.max(0.06, y), z, '#38BDF8', 0.22, 1.35, 0.55, 0.65, true, 0.28);
    this.triggerLight(x, y + 0.2, z, '#7DD3FC', 2.0, 0.42);
    const count = this.quality === 'high' ? 10 : 6;
    for (let i = 0; i < count; i++) {
      const p = this.allocParticle();
      const ang = (i / count) * Math.PI * 2;
      p.active = true;
      p.kind = 'orb';
      p.age = 0;
      p.maxAge = 0.45 + Math.random() * 0.2;
      p.pos.set(x, y, z);
      p.vel.set(Math.cos(ang) * 0.5, 0.9 + Math.random() * 0.8, Math.sin(ang) * 0.5);
      p.gravity = 1.2;
      p.startScale = 0.6;
      p.endScale = 0.04;
      p.color.set(i % 2 === 0 ? '#38BDF8' : '#F2D27C');
    }
  }

  /** Low golden seam light + crisp dust-kick particles along base of a secret passage. */
  public spawnSecretRevealBurst(x: number, z: number): void {
    this.spawnRing(x, 0.06, z, '#F2D27C', 0.45, 3.0, 0.85, 0.68, true, 0.15);
    this.triggerLight(x, 1.1, z, '#F2D27C', 3.6, 0.8);
    const count = this.quality === 'high' ? 22 : this.quality === 'medium' ? 14 : 8;
    for (let i = 0; i < count; i++) {
      const p = this.allocParticle();
      const spreadX = (Math.random() - 0.5) * 1.8;
      const spreadZ = (Math.random() - 0.5) * 0.7;
      p.active = true;
      p.kind = 'orb';
      p.age = 0;
      p.maxAge = 0.6 + Math.random() * 0.35;
      p.pos.set(x + spreadX, 0.14 + Math.random() * 0.6, z + spreadZ);
      p.vel.set((Math.random() - 0.5) * 1.0, 0.75 + Math.random() * 1.1, (Math.random() - 0.5) * 1.0);
      p.gravity = 1.4;
      p.startScale = 0.85;
      p.endScale = 0.1;
      p.color.set(i % 2 === 0 ? '#F2D27C' : '#CBD5E1');
    }
  }

  /** Layered emerald & gold pulse when solving the main puzzle mechanism. */
  public spawnPuzzleSolvedBurst(x: number, y: number, z: number): void {
    this.spawnRing(x, Math.max(0.08, y - 0.2), z, '#22C55E', 0.35, 3.4, 0.9, 0.9, true, 0.45);
    this.spawnRing(x, y + 0.1, z, '#FDE047', 0.25, 2.4, 0.7, 0.82, true, 0.85);
    this.triggerLight(x, y + 0.6, z, '#22C55E', 4.6, 0.95);
    const count = this.quality === 'high' ? 26 : this.quality === 'medium' ? 16 : 9;
    for (let i = 0; i < count; i++) {
      const p = this.allocParticle();
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.2;
      const spd = 1.0 + Math.random() * 1.7;
      p.active = true;
      p.kind = 'orb';
      p.age = 0;
      p.maxAge = 0.6 + Math.random() * 0.35;
      p.pos.set(x, y + 0.2, z);
      p.vel.set(Math.cos(ang) * spd, 1.9 + Math.random() * 1.9, Math.sin(ang) * spd);
      p.gravity = 3.2;
      p.startScale = 1.05;
      p.endScale = 0.05;
      p.color.set(i % 2 === 0 ? '#34D399' : '#FDE047');
    }
  }

  /** Grand emerald-gold surge radiating from the Exit Portal on level completion. */
  public spawnLevelCompleteBurst(x: number, z: number): void {
    this.spawnRing(x, 0.08, z, '#10B981', 0.4, 4.5, 1.1, 0.95, true, 0.55);
    this.spawnRing(x, 1.1, z, '#FDE047', 0.3, 3.2, 0.95, 0.85, true, 1.1);
    this.triggerLight(x, 1.6, z, '#34D399', 5.2, 1.2);
    const count = this.quality === 'high' ? 32 : this.quality === 'medium' ? 20 : 12;
    for (let i = 0; i < count; i++) {
      const p = this.allocParticle();
      const ang = (i / count) * Math.PI * 2;
      const spd = 0.8 + Math.random() * 1.8;
      p.active = true;
      p.kind = 'orb';
      p.age = 0;
      p.maxAge = 0.75 + Math.random() * 0.45;
      p.pos.set(x, 0.9 + Math.random() * 1.1, z);
      p.vel.set(Math.cos(ang) * spd, 2.2 + Math.random() * 2.4, Math.sin(ang) * spd);
      p.gravity = 2.4;
      p.startScale = 1.1;
      p.endScale = 0.04;
      p.color.set(i % 3 === 0 ? '#FDE047' : '#34D399');
    }
  }

  /** Tight directional electrical spark spray anchored to factory/power-plant machinery. */
  public spawnDirectionalSparks(x: number, y: number, z: number): void {
    if (this.quality === 'low') return;
    const count = this.quality === 'high' ? 11 : 7;
    this.triggerLight(x, y, z, '#FBBF24', 2.6, 0.24);
    for (let i = 0; i < count; i++) {
      const p = this.allocParticle();
      p.active = true;
      p.kind = 'spark';
      p.age = 0;
      p.maxAge = 0.28 + Math.random() * 0.22;
      p.pos.set(x, y, z);
      p.vel.set(
        (Math.random() - 0.5) * 2.6,
        0.9 + Math.random() * 2.0,
        (Math.random() - 0.2) * 2.2
      );
      p.gravity = 8.4;
      p.startScale = 0.62;
      p.endScale = 0.06;
      p.color.set(i % 2 === 0 ? '#FEF08A' : '#F97316');
    }
  }

  public update(dt: number): void {
    let anyParticleDirty = false;
    for (let i = 0; i < this.maxParticles; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyParticleDirty = true;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        _dummy.position.set(0, -100, 0);
        _dummy.scale.setScalar(0.0001);
        _dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }

      const t = p.age / p.maxAge;
      p.vel.y -= p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);
      if (p.pos.y < 0.02) {
        p.pos.y = 0.02;
        p.vel.y = Math.abs(p.vel.y) * 0.28;
        p.vel.x *= 0.65;
        p.vel.z *= 0.65;
      }

      const s = THREE.MathUtils.lerp(p.startScale, p.endScale, t);
      _dummy.position.copy(p.pos);
      if (p.kind === 'spark') {
        _tmpDir.copy(p.vel).normalize();
        _dummy.scale.set(s * 0.45, s * 2.1, s * 0.45);
        _dummy.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, _tmpDir);
      } else {
        _dummy.scale.setScalar(s);
        _dummy.rotation.set(p.age * 3.5, p.age * 2.8, 0);
      }
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      _tmpColor.copy(p.color).multiplyScalar(1 - t * 0.55);
      this.particleMesh.setColorAt(i, _tmpColor);
    }

    if (anyParticleDirty) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }

    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      if (!r.active) continue;
      r.age += dt;
      if (r.age >= r.maxAge) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const t = r.age / r.maxAge;
      const eased = 1 - Math.pow(1 - t, 3);
      r.mesh.scale.setScalar(THREE.MathUtils.lerp(r.startScale, r.endScale, eased));
      r.mesh.position.y += r.riseSpeed * dt;
      r.mat.opacity = r.baseOpacity * (1 - t);
    }

    if (this.lightMaxAge > 0) {
      this.lightAge += dt;
      if (this.lightAge >= this.lightMaxAge) {
        this.lightMaxAge = 0;
        this.pulseLight.intensity = 0;
        this.pulseLight.position.set(0, -100, 0);
      } else {
        const t = this.lightAge / this.lightMaxAge;
        this.pulseLight.intensity = this.lightPeak * (1 - t) * (1 - t);
      }
    }
  }

  public dispose(): void {
    this.particleGeo.dispose();
    this.particleMat.dispose();
    this.ringGeo.dispose();
    this.ringTex.dispose();
    for (const r of this.rings) {
      r.mat.dispose();
    }
  }
}
