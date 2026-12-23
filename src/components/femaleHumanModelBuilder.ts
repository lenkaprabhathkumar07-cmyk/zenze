import * as THREE from 'three';
import type { MeasurementKey } from '../shared/measurementGuide';

export interface BuiltHumanModel {
  root: THREE.Group;
  bodyCurves: Record<MeasurementKey, { curve: THREE.CatmullRomCurve3; closed: boolean; pinPos: THREE.Vector3 }>;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  textures: THREE.Texture[];
}

/** Smooth Catmull-Rom interpolation across anatomical stations */
function interp1D(stations: Array<[number, number]>, y: number): number {
  if (y <= stations[0][0]) return stations[0][1];
  const last = stations[stations.length - 1];
  if (y >= last[0]) return last[1];
  for (let i = 0; i < stations.length - 1; i++) {
    const [y0, v0] = stations[i];
    const [y1, v1] = stations[i + 1];
    if (y >= y0 && y <= y1) {
      const t = (y - y0) / (y1 - y0 || 1);
      // Smooth Hermite blend (smoothstep) for zero sharp creases between anatomical rings
      const s = t * t * (3 - 2 * t);
      return v0 + (v1 - v0) * s;
    }
  }
  return last[1];
}

// Anatomical Torso Stations (1 unit = 1m, total figure height ~1.69m, feet flat at y = 0)
// Values: [y, halfWidthX, zFront, zBack]
const TORSO_HALF_W: Array<[number, number]> = [
  [0.77, 0.132], // crotch / lower pelvis base
  [0.82, 0.168], // lower hip curve
  [0.88, 0.184], // fullest hip & upper glute
  [0.95, 0.174], // high hip / iliac crest
  [1.01, 0.149], // lower abdomen transition
  [1.06, 0.128], // natural narrowest waist
  [1.13, 0.134], // upper waist / lower ribcage
  [1.20, 0.143], // underbust ribcage
  [1.27, 0.156], // bust fullest line
  [1.34, 0.152], // upper chest
  [1.39, 0.176], // outer shoulder slope transition
  [1.43, 0.162], // trapezius ridge
  [1.455, 0.088], // base of neck collar
  [1.485, 0.054], // lower neck
  [1.545, 0.049], // mid neck
  [1.585, 0.052], // upper neck entering jaw
];

const TORSO_Z_FRONT: Array<[number, number]> = [
  [0.77, 0.068],
  [0.82, 0.095],
  [0.88, 0.105], // lower pelvis front
  [0.95, 0.104], // lower abdomen gentle curve
  [1.01, 0.093],
  [1.06, 0.082], // waist front
  [1.13, 0.089], // upper waist front
  [1.20, 0.096], // underbust ribcage
  [1.27, 0.108], // sternum under dual bust boost
  [1.34, 0.102], // upper chest
  [1.39, 0.088], // clavicle line
  [1.43, 0.064],
  [1.455, 0.054],
  [1.485, 0.049],
  [1.545, 0.048],
  [1.585, 0.056],
];

const TORSO_Z_BACK: Array<[number, number]> = [
  [0.77, 0.072],
  [0.82, 0.128], // lower glute curve
  [0.88, 0.138], // fullest glute curve
  [0.95, 0.118], // upper glute curve
  [1.01, 0.098], // sacrum transition
  [1.06, 0.086], // lumbar arch inward
  [1.13, 0.092], // upper waist back
  [1.20, 0.101], // mid back
  [1.27, 0.111], // shoulder blades (scapula)
  [1.34, 0.114], // upper back
  [1.39, 0.102], // upper shoulder back
  [1.43, 0.074], // trapezius back
  [1.455, 0.060], // neck base back
  [1.485, 0.053],
  [1.545, 0.050],
  [1.585, 0.054],
];

// Natural subtle S-curve spine X=0 center shift in Z
const SPINE_Z_SHIFT: Array<[number, number]> = [
  [0.77, -0.008],
  [0.88, -0.004],
  [1.06, 0.012], // subtle lumbar lordosis forward
  [1.27, -0.004], // subtle thoracic curve back
  [1.42, 0.004],
  [1.58, 0.012], // natural forward neck posture
];

/** Evaluates a point on the sculpted torso surface at height `y` and angle `theta` (0 = front +Z, PI/2 = right +X, PI = back -Z). */
function evalTorsoPoint(y: number, theta: number, pad = 0): THREE.Vector3 {
  const hw = interp1D(TORSO_HALF_W, y) + pad;
  const zf = interp1D(TORSO_Z_FRONT, y) + pad;
  const zb = interp1D(TORSO_Z_BACK, y) + pad;
  const zShift = interp1D(SPINE_Z_SHIFT, y);

  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);

  // Superellipse slightly squarer across ribs/shoulders, rounder at hips
  const superExp = y > 1.25 && y < 1.44 ? 2.15 : 2.0;
  const absS = Math.abs(sinT);
  const absC = Math.abs(cosT);
  const norm = Math.pow(Math.pow(absS, superExp) + Math.pow(absC, superExp), -1 / superExp);
  const x = sinT * norm * hw;
  let z = cosT * norm * (cosT >= 0 ? zf : zb);

  // Sculpt natural modest dual bust contour (teardrop volume between y=1.18 and y=1.37)
  if (cosT > 0.05 && y > 1.18 && y < 1.375) {
    const ny = (y - 1.18) / (1.375 - 1.18);
    // Slightly fuller lower bust transitioning smoothly into upper slope
    const yProfile = Math.sin(Math.pow(ny, 0.85) * Math.PI);
    const breastX = 0.068;
    const dxL = (Math.abs(x) - breastX) / 0.058;
    const lobe = Math.exp(-dxL * dxL);
    // Sternum gentle trough in center
    const sternum = 1.0 - 0.34 * Math.exp(-(x * x) / (0.026 * 0.026));
    const frontMask = Math.pow(cosT, 1.35);
    z += 0.044 * yProfile * lobe * sternum * frontMask;
  }

  // Sculpt subtle realistic buttock dual contour (between y=0.775 and y=0.98)
  if (cosT < -0.05 && y > 0.775 && y < 0.99) {
    const ny = (y - 0.775) / (0.99 - 0.775);
    const yProfile = Math.sin(ny * Math.PI);
    const dxG = (Math.abs(x) - 0.072) / 0.072;
    const lobe = Math.exp(-dxG * dxG);
    const midline = 1.0 - 0.25 * Math.exp(-(x * x) / (0.018 * 0.018));
    z -= 0.024 * yProfile * lobe * midline * Math.pow(-cosT, 1.3);
  }

  // Subtle sternum & collar bone indentation
  if (cosT > 0.5 && y > 1.37 && y < 1.445) {
    const notch = Math.exp(-(x * x) / (0.024 * 0.024)) * Math.sin(((y - 1.37) / 0.075) * Math.PI);
    z -= 0.006 * notch;
  }

  // Subtle natural center spine groove on back
  if (cosT < -0.6 && y > 0.96 && y < 1.39) {
    const spine = Math.exp(-(x * x) / (0.020 * 0.020));
    z += 0.007 * spine * Math.sin(((y - 0.96) / 0.43) * Math.PI);
  }

  return new THREE.Vector3(x, y, z + zShift);
}

/** Builds a smooth lofted indexed BufferGeometry from an array of cross-section rings with vertex UVs & smooth normals. */
function buildLoftGeometry(
  rings: THREE.Vector3[][],
  capBottom = false,
  capTop = false
): THREE.BufferGeometry {
  const numRings = rings.length;
  const segs = rings[0].length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < numRings; r++) {
    const v = r / Math.max(1, numRings - 1);
    for (let s = 0; s <= segs; s++) {
      const p = rings[r][s % segs];
      positions.push(p.x, p.y, p.z);
      uvs.push(s / segs, v);
    }
  }

  const stride = segs + 1;
  for (let r = 0; r < numRings - 1; r++) {
    for (let s = 0; s < segs; s++) {
      const a = r * stride + s;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, d, b);
      indices.push(d, c, b);
    }
  }

  if (capBottom) {
    const center = new THREE.Vector3();
    rings[0].forEach((p) => center.add(p));
    center.divideScalar(segs);
    const ci = positions.length / 3;
    positions.push(center.x, center.y, center.z);
    uvs.push(0.5, 0);
    for (let s = 0; s < segs; s++) {
      indices.push(ci, s, s + 1);
    }
  }

  if (capTop) {
    const topRing = rings[numRings - 1];
    const center = new THREE.Vector3();
    topRing.forEach((p) => center.add(p));
    center.divideScalar(segs);
    const ci = positions.length / 3;
    positions.push(center.x, center.y, center.z);
    uvs.push(0.5, 1);
    const base = (numRings - 1) * stride;
    for (let s = 0; s < segs; s++) {
      indices.push(ci, base + s + 1, base + s);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Realistic human skin procedural albedo & micro-pore bump textures */
function createRealisticSkinTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  // Warm natural medium-light skin tone
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#D7A88D');
  grad.addColorStop(0.5, '#CFA084');
  grad.addColorStop(1, '#C69579');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle organic skin mottling (warm peach / soft olive undertones)
  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 900; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 6 + rand() * 24;
    ctx.fillStyle =
      i % 2 === 0 ? 'rgba(235, 178, 152, 0.045)' : 'rgba(176, 122, 98, 0.04)';
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  // Fine pore micro-relief bump texture
  const b = document.createElement('canvas');
  b.width = 256;
  b.height = 256;
  const bctx = b.getContext('2d')!;
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4200; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const v = 114 + Math.floor(rand() * 28);
    bctx.fillStyle = `rgb(${v},${v},${v})`;
    bctx.fillRect(x, y, 1.5, 1.5);
  }
  const bumpMap = new THREE.CanvasTexture(b);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(4, 4);
  return { map, bumpMap };
}

/** Realistic matte neutral athletic jersey measurement suit texture */
function createSuitFabricTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  // Modest warm charcoal-taupe so every measurement tape pops with crisp studio contrast
  ctx.fillStyle = '#56504D';
  ctx.fillRect(0, 0, size, size);
  for (let x = 0; x < size; x += 2) {
    ctx.fillStyle = x % 4 === 0 ? 'rgba(255,250,245,0.035)' : 'rgba(20,18,16,0.045)';
    ctx.fillRect(x, 0, 1, size);
  }
  for (let y = 0; y < size; y += 3) {
    ctx.fillStyle = 'rgba(255,255,255,0.018)';
    ctx.fillRect(0, y, size, 1);
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(5, 8);

  const b = document.createElement('canvas');
  b.width = 256;
  b.height = 256;
  const bctx = b.getContext('2d')!;
  bctx.fillStyle = '#7E7E7E';
  bctx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 2) {
    bctx.fillStyle = x % 4 === 0 ? '#939393' : '#6A6A6A';
    bctx.fillRect(x, 0, 1, 256);
  }
  const bumpMap = new THREE.CanvasTexture(b);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(8, 12);
  return { map, bumpMap };
}

/** Fine dark-espresso brushed hair texture */
function createHairTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#2B201C';
  ctx.fillRect(0, 0, 256, 256);
  let s = 9183;
  const r = () => {
    s = (s * 48271) % 2147483647;
    return s / 2147483647;
  };
  for (let x = 0; x < 256; x += 1) {
    const shade = 28 + Math.floor(r() * 34);
    ctx.fillStyle = `rgb(${shade + 12}, ${shade + 4}, ${shade})`;
    ctx.fillRect(x, 0, 1, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** Builds one sculpted leg + modest fitted ankle + bare foot resting flat at y = 0 */
function buildLegAndFoot(
  side: -1 | 1,
  suitMat: THREE.Material,
  skinMat: THREE.Material,
  isSoftwareGl: boolean
): { suitGeo: THREE.BufferGeometry; ankleGeo: THREE.BufferGeometry; footMesh: THREE.Group; extraGeos: THREE.BufferGeometry[] } {
  const extraGeos: THREE.BufferGeometry[] = [];
  const segs = 40;

  // Suit leg runs from pelvis hip junction (y = 0.86) smoothly down to ankle cuff (y = 0.115)
  const legStations: Array<[number, number, number, number, number, number]> = [
    // [y, centerX, centerZ, rx, rzFront, rzBack]
    [0.865, side * 0.088, -0.008, 0.094, 0.094, 0.114],
    [0.77, side * 0.091, -0.006, 0.089, 0.088, 0.104], // upper thigh
    [0.67, side * 0.087, 0.004, 0.078, 0.079, 0.085], // mid thigh
    [0.56, side * 0.081, 0.011, 0.064, 0.066, 0.066], // lower thigh
    [0.48, side * 0.076, 0.010, 0.056, 0.060, 0.056], // knee
    [0.41, side * 0.074, 0.002, 0.055, 0.052, 0.062], // upper calf transition
    [0.33, side * 0.073, -0.006, 0.057, 0.049, 0.067], // fullest calf muscle
    [0.22, side * 0.071, -0.003, 0.044, 0.041, 0.048], // lower calf taper
    [0.12, side * 0.070, 0.001, 0.036, 0.036, 0.039], // suit ankle cuff
  ];

  const makeRings = (stations: typeof legStations) => {
    const rings: THREE.Vector3[][] = [];
    for (let i = 0; i < stations.length; i++) {
      const [y, cx, cz, rx, rzf, rzb] = stations[i];
      const ring: THREE.Vector3[] = [];
      for (let s = 0; s < segs; s++) {
        const theta = (s / segs) * Math.PI * 2;
        const sinT = Math.sin(theta);
        const cosT = Math.cos(theta);
        const rz = cosT >= 0 ? rzf : rzb;
        ring.push(new THREE.Vector3(cx + sinT * rx, y, cz + cosT * rz));
      }
      rings.push(ring);
    }
    return rings;
  };

  const suitGeo = buildLoftGeometry(makeRings(legStations), false, true);

  // Bare skin ankle band entering foot smoothly
  const ankleStations: typeof legStations = [
    [0.125, side * 0.070, 0.001, 0.0345, 0.0345, 0.0375],
    [0.072, side * 0.070, 0.002, 0.032, 0.035, 0.036],
    [0.036, side * 0.070, 0.005, 0.034, 0.042, 0.036],
  ];
  const ankleGeo = buildLoftGeometry(makeRings(ankleStations), true, true);

  // Sculpted natural bare foot resting flat on y = 0
  const footMesh = new THREE.Group();
  const footCurve = [
    { z: -0.042, yBottom: 0.0, yTop: 0.056, hw: 0.031 }, // heel
    { z: 0.005, yBottom: 0.0, yTop: 0.062, hw: 0.032 }, // ankle instep
    { z: 0.058, yBottom: 0.002, yTop: 0.052, hw: 0.035 }, // arch
    { z: 0.118, yBottom: 0.0, yTop: 0.034, hw: 0.040 }, // ball of foot
    { z: 0.168, yBottom: 0.0, yTop: 0.022, hw: 0.036 }, // toes front
    { z: 0.184, yBottom: 0.003, yTop: 0.014, hw: 0.024 }, // toe tip rounding
  ];
  const footRings: THREE.Vector3[][] = footCurve.map((st) => {
    const r: THREE.Vector3[] = [];
    const midY = (st.yBottom + st.yTop) / 2;
    const ry = (st.yTop - st.yBottom) / 2;
    for (let s = 0; s < 24; s++) {
      const a = (s / 24) * Math.PI * 2;
      let py = midY + Math.sin(a) * ry;
      if (py < st.yBottom + 0.002) py = st.yBottom; // flatten sole cleanly on floor y = 0!
      const px = Math.cos(a) * st.hw;
      r.push(new THREE.Vector3(px, py, st.z));
    }
    return r;
  });
  const footGeo = buildLoftGeometry(footRings, true, true);
  extraGeos.push(footGeo);
  const footObj = new THREE.Mesh(footGeo, skinMat);
  footObj.castShadow = !isSoftwareGl;
  footObj.receiveShadow = !isSoftwareGl;
  footMesh.add(footObj);
  footMesh.position.set(side * 0.070, 0, 0.0);
  footMesh.rotation.y = side * 0.075; // natural 4° outward foot angle

  return { suitGeo, ankleGeo, footMesh, extraGeos };
}

/** Builds a natural sculpted human arm + wrist + relaxed hand slightly abducted away from hips */
function buildArmAndHand(
  side: -1 | 1,
  skinMat: THREE.Material,
  isSoftwareGl: boolean
): { group: THREE.Group; armGeo: THREE.BufferGeometry; extraGeos: THREE.BufferGeometry[]; outerCurve: THREE.CatmullRomCurve3 } {
  const group = new THREE.Group();
  const extraGeos: THREE.BufferGeometry[] = [];
  const segs = 28;

  // Spine path of arm from shoulder socket down to wrist (slightly bent naturally at elbow)
  const armPath = [
    { p: new THREE.Vector3(side * 0.148, 1.385, -0.006), rX: 0.048, rZ: 0.050 }, // shoulder root tucked inside torso
    { p: new THREE.Vector3(side * 0.194, 1.368, -0.008), rX: 0.046, rZ: 0.048 }, // outer deltoid curve
    { p: new THREE.Vector3(side * 0.214, 1.29, -0.010), rX: 0.041, rZ: 0.043 }, // mid upper arm
    { p: new THREE.Vector3(side * 0.228, 1.18, -0.008), rX: 0.036, rZ: 0.038 }, // above elbow
    { p: new THREE.Vector3(side * 0.236, 1.11, -0.010), rX: 0.034, rZ: 0.036 }, // elbow
    { p: new THREE.Vector3(side * 0.252, 1.02, 0.010), rX: 0.035, rZ: 0.036 }, // upper forearm fuller
    { p: new THREE.Vector3(side * 0.264, 0.92, 0.032), rX: 0.027, rZ: 0.029 }, // lower forearm
    { p: new THREE.Vector3(side * 0.268, 0.855, 0.046), rX: 0.022, rZ: 0.026 }, // slender wrist
  ];

  const rings: THREE.Vector3[][] = armPath.map((st, idx) => {
    const prev = armPath[Math.max(0, idx - 1)].p;
    const next = armPath[Math.min(armPath.length - 1, idx + 1)].p;
    const tangent = new THREE.Vector3().subVectors(next, prev).normalize();
    const refUp = new THREE.Vector3(0, 0, 1);
    const axisX = new THREE.Vector3().crossVectors(refUp, tangent).normalize();
    const axisZ = new THREE.Vector3().crossVectors(tangent, axisX).normalize();
    const ring: THREE.Vector3[] = [];
    for (let s = 0; s < segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      const pt = st.p
        .clone()
        .addScaledVector(axisX, Math.sin(a) * st.rX)
        .addScaledVector(axisZ, Math.cos(a) * st.rZ);
      ring.push(pt);
    }
    return ring;
  });

  const armGeo = buildLoftGeometry(rings, true, true);
  const armMesh = new THREE.Mesh(armGeo, skinMat);
  armMesh.castShadow = !isSoftwareGl;
  armMesh.receiveShadow = !isSoftwareGl;
  group.add(armMesh);

  // Relaxed sculpted hand (palm + gentle fingers + thumb lobe)
  const handGroup = new THREE.Group();
  handGroup.position.set(side * 0.269, 0.848, 0.048);
  handGroup.rotation.set(0.22, side * 0.12, side * 0.14);

  const palmGeo = new THREE.SphereGeometry(0.032, 16, 14);
  palmGeo.scale(0.55, 1.38, 0.96);
  const palm = new THREE.Mesh(palmGeo, skinMat);
  palm.position.set(0, -0.036, 0);
  palm.castShadow = !isSoftwareGl;
  handGroup.add(palm);
  extraGeos.push(palmGeo);

  // 4 naturally relaxed slightly curved fingers
  const fSpecs = [
    { z: 0.020, len: 0.056, r: 0.0068 }, // index
    { z: 0.006, len: 0.062, r: 0.0070 }, // middle
    { z: -0.008, len: 0.058, r: 0.0066 }, // ring
    { z: -0.021, len: 0.046, r: 0.0056 }, // pinky
  ];
  fSpecs.forEach((f) => {
    const fCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.068, f.z),
      new THREE.Vector3(-side * 0.004, -0.068 - f.len * 0.55, f.z),
      new THREE.Vector3(-side * 0.009, -0.068 - f.len, f.z),
    ]);
    const fg = new THREE.TubeGeometry(fCurve, 8, f.r, 8, false);
    const fm = new THREE.Mesh(fg, skinMat);
    fm.castShadow = !isSoftwareGl;
    handGroup.add(fm);
    extraGeos.push(fg);
  });

  // Natural thumb resting softly forward
  const tCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.028, 0.024),
    new THREE.Vector3(-side * 0.005, -0.052, 0.042),
    new THREE.Vector3(-side * 0.006, -0.072, 0.046),
  ]);
  const tg = new THREE.TubeGeometry(tCurve, 8, 0.0076, 8, false);
  const tm = new THREE.Mesh(tg, skinMat);
  handGroup.add(tm);
  extraGeos.push(tg);
  group.add(handGroup);

  // Outer sleeve measurement curve tracing the actual outer skin surface of the arm
  const outerCurve = new THREE.CatmullRomCurve3(
    armPath.slice(1).map((st) => new THREE.Vector3(st.p.x + side * (st.rX + 0.006), st.p.y + 0.002, st.p.z))
  );

  return { group, armGeo, extraGeos, outerCurve };
}

/** Builds a realistic sculpted adult female head, refined minimal editorial facial anatomy, and sleek pulled-back hair chignon so the back shoulder measurement line stays completely uncovered. */
function buildHeadAndHair(
  skinMat: THREE.Material,
  hairMat: THREE.Material,
  isSoftwareGl: boolean
): { group: THREE.Group; geometries: THREE.BufferGeometry[]; materials: THREE.Material[] } {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  // Anatomically proportioned adult female head height (~22 cm, y = 1.50 to 1.72)
  const headStations: Array<[number, number, number, number, number]> = [
    // [y, rx, zFront, zBack, zShift]
    [1.495, 0.022, 0.025, 0.020, 0.015], // chin base tuck
    [1.515, 0.046, 0.068, 0.044, 0.014], // jaw/chin
    [1.545, 0.061, 0.088, 0.064, 0.012], // lower jaw / mouth line
    [1.585, 0.069, 0.095, 0.082, 0.008], // cheekbones
    [1.622, 0.071, 0.094, 0.094, 0.004], // eye/brow level
    [1.662, 0.069, 0.087, 0.096, 0.001], // forehead
    [1.695, 0.056, 0.066, 0.076, -0.002], // upper cranium
    [1.716, 0.028, 0.032, 0.036, -0.003], // crown
  ];
  const segs = 40;
  const headRings: THREE.Vector3[][] = headStations.map(([y, rx, zf, zb, zs]) => {
    const r: THREE.Vector3[] = [];
    for (let s = 0; s < segs; s++) {
      const theta = (s / segs) * Math.PI * 2;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      let z = cosT * (cosT >= 0 ? zf : zb) + zs;
      let x = sinT * rx;
      // Subtle sculpted nose bridge & tip
      if (cosT > 0.85 && y > 1.56 && y < 1.635) {
        const noseX = Math.exp(-(x * x) / (0.011 * 0.011));
        const noseY = Math.sin(((y - 1.56) / 0.075) * Math.PI);
        z += 0.020 * noseX * noseY * Math.pow(cosT, 3);
      }
      // Gentle eye socket recess
      if (cosT > 0.65 && y > 1.595 && y < 1.632) {
        const eyeX = Math.exp(-Math.pow((Math.abs(x) - 0.026) / 0.014, 2));
        const eyeY = Math.sin(((y - 1.595) / 0.037) * Math.PI);
        z -= 0.007 * eyeX * eyeY;
      }
      // Subtle sculpted closed lips volume
      if (cosT > 0.8 && y > 1.535 && y < 1.560) {
        const lipX = Math.exp(-(x * x) / (0.022 * 0.022));
        const lipY = Math.sin(((y - 1.535) / 0.025) * Math.PI);
        z += 0.006 * lipX * lipY;
      }
      r.push(new THREE.Vector3(x, y, z));
    }
    return r;
  });

  const headGeo = buildLoftGeometry(headRings, true, true);
  geometries.push(headGeo);
  const headMesh = new THREE.Mesh(headGeo, skinMat);
  headMesh.castShadow = !isSoftwareGl;
  headMesh.receiveShadow = !isSoftwareGl;
  group.add(headMesh);

  // Subtle realistic ears tucked symmetrically
  for (const side of [-1, 1]) {
    const earGeo = new THREE.SphereGeometry(0.020, 12, 10);
    earGeo.scale(0.32, 1.35, 0.72);
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.position.set(side * 0.070, 1.60, -0.004);
    ear.rotation.z = side * -0.14;
    group.add(ear);
    geometries.push(earGeo);
  }

  // Minimalist editorial closed-brow & lash accents (tasteful, lifelike, zero cartoon look)
  const browMat = new THREE.MeshStandardMaterial({
    color: '#2F221C',
    roughness: 0.75,
    metalness: 0.0,
  });
  const lipMat = new THREE.MeshStandardMaterial({
    color: '#B6776C',
    roughness: 0.45,
    metalness: 0.02,
  });
  materials.push(browMat, lipMat);

  for (const side of [-1, 1]) {
    const browCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.014, 1.627, 0.094),
      new THREE.Vector3(side * 0.028, 1.630, 0.092),
      new THREE.Vector3(side * 0.044, 1.625, 0.083),
    ]);
    const browGeo = new THREE.TubeGeometry(browCurve, 8, 0.0020, 6, false);
    group.add(new THREE.Mesh(browGeo, browMat));
    geometries.push(browGeo);

    const eyeLineCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.015, 1.613, 0.091),
      new THREE.Vector3(side * 0.028, 1.614, 0.090),
      new THREE.Vector3(side * 0.040, 1.612, 0.083),
    ]);
    const eyeLineGeo = new THREE.TubeGeometry(eyeLineCurve, 8, 0.0018, 6, false);
    group.add(new THREE.Mesh(eyeLineGeo, browMat));
    geometries.push(eyeLineGeo);
  }

  const lipCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.019, 1.547, 0.094),
    new THREE.Vector3(-0.007, 1.549, 0.100),
    new THREE.Vector3(0.0, 1.547, 0.101),
    new THREE.Vector3(0.007, 1.549, 0.100),
    new THREE.Vector3(0.019, 1.547, 0.094),
  ]);
  const lipGeo = new THREE.TubeGeometry(lipCurve, 12, 0.0024, 6, false);
  group.add(new THREE.Mesh(lipGeo, lipMat));
  geometries.push(lipGeo);

  // Sleek editorial hair cap + low atelier chignon bun (keeps neck & upper back shoulders completely clear!)
  const hairCapGeo = new THREE.SphereGeometry(0.078, 32, 24, 0, Math.PI * 2, 0, Math.PI * 0.64);
  hairCapGeo.scale(0.96, 1.18, 1.24);
  const hairCap = new THREE.Mesh(hairCapGeo, hairMat);
  hairCap.position.set(0, 1.630, -0.008);
  hairCap.rotation.x = -0.26;
  hairCap.castShadow = !isSoftwareGl;
  group.add(hairCap);
  geometries.push(hairCapGeo);

  // Sleek nape hair volume leading into the bun
  const napeGeo = new THREE.SphereGeometry(0.068, 24, 18);
  napeGeo.scale(0.95, 0.92, 0.85);
  const nape = new THREE.Mesh(napeGeo, hairMat);
  nape.position.set(0, 1.585, -0.048);
  nape.castShadow = !isSoftwareGl;
  group.add(nape);
  geometries.push(napeGeo);

  // Sleek low chignon bun
  const bunGeo = new THREE.SphereGeometry(0.044, 24, 18);
  bunGeo.scale(1.06, 0.92, 0.88);
  const bun = new THREE.Mesh(bunGeo, hairMat);
  bun.position.set(0, 1.568, -0.104);
  bun.castShadow = !isSoftwareGl;
  group.add(bun);
  geometries.push(bunGeo);

  // Soft champagne hair elastic ring accent
  const tieGeo = new THREE.TorusGeometry(0.029, 0.0038, 10, 24);
  const tieMat = new THREE.MeshStandardMaterial({
    color: '#C8A46B',
    metalness: 0.72,
    roughness: 0.28,
  });
  const tie = new THREE.Mesh(tieGeo, tieMat);
  tie.position.set(0, 1.572, -0.088);
  group.add(tie);
  geometries.push(tieGeo);
  materials.push(tieMat);

  return { group, geometries, materials };
}

/** Builds the complete realistic full-body adult female 3D human model wearing a modest neutral matte measurement suit + surface-accurate interactive measurement curves. */
export function buildRealisticFemaleHumanModel(isSoftwareGl: boolean): BuiltHumanModel {
  const root = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const skinTex = createRealisticSkinTextures();
  const suitTex = createSuitFabricTextures();
  const hairTex = createHairTexture();
  textures.push(skinTex.map, skinTex.bumpMap, suitTex.map, suitTex.bumpMap, hairTex);

  const skinMat = new THREE.MeshPhysicalMaterial({
    map: skinTex.map,
    bumpMap: skinTex.bumpMap,
    bumpScale: 0.0014,
    roughness: 0.56,
    metalness: 0.0,
    sheen: 0.26,
    sheenRoughness: 0.65,
    sheenColor: new THREE.Color('#FFDCC5'),
  });

  const suitMat = new THREE.MeshPhysicalMaterial({
    color: '#FFFFFF',
    map: suitTex.map,
    bumpMap: suitTex.bumpMap,
    bumpScale: 0.0018,
    roughness: 0.88,
    metalness: 0.0,
    sheen: 0.42,
    sheenRoughness: 0.74,
    sheenColor: new THREE.Color('#9A918B'),
  });

  const hairMat = new THREE.MeshPhysicalMaterial({
    map: hairTex,
    roughness: 0.44,
    metalness: 0.04,
    sheen: 0.55,
    sheenRoughness: 0.5,
    sheenColor: new THREE.Color('#664C3E'),
  });

  const seamMat = new THREE.MeshStandardMaterial({
    color: '#7A726D',
    roughness: 0.78,
    metalness: 0.1,
  });

  materials.push(skinMat, suitMat, hairMat, seamMat);

  // 1. Torso measurement suit (y = 0.77 to y = 1.435, modest crew/boat neckline covering full chest & back)
  const segs = 56;
  const suitTorsoYs: number[] = [];
  for (let i = 0; i <= 34; i++) {
    suitTorsoYs.push(0.77 + (i / 34) * (1.43 - 0.77));
  }
  const suitTorsoRings = suitTorsoYs.map((y) => {
    const ring: THREE.Vector3[] = [];
    for (let s = 0; s < segs; s++) {
      const theta = (s / segs) * Math.PI * 2;
      ring.push(evalTorsoPoint(y, theta, 0.002));
    }
    return ring;
  });
  const suitTorsoGeo = buildLoftGeometry(suitTorsoRings, true, true);
  const suitTorsoMesh = new THREE.Mesh(suitTorsoGeo, suitMat);
  suitTorsoMesh.castShadow = !isSoftwareGl;
  suitTorsoMesh.receiveShadow = !isSoftwareGl;
  root.add(suitTorsoMesh);
  geometries.push(suitTorsoGeo);

  // 2. Exposed natural skin neck & upper collarbone/trapezius blend (y = 1.41 to 1.585)
  const neckYs: number[] = [];
  for (let i = 0; i <= 14; i++) {
    neckYs.push(1.41 + (i / 14) * (1.585 - 1.41));
  }
  const neckRings = neckYs.map((y) => {
    const ring: THREE.Vector3[] = [];
    for (let s = 0; s < segs; s++) {
      const theta = (s / segs) * Math.PI * 2;
      ring.push(evalTorsoPoint(y, theta, 0));
    }
    return ring;
  });
  const neckGeo = buildLoftGeometry(neckRings, false, true);
  const neckMesh = new THREE.Mesh(neckGeo, skinMat);
  neckMesh.castShadow = !isSoftwareGl;
  neckMesh.receiveShadow = !isSoftwareGl;
  root.add(neckMesh);
  geometries.push(neckGeo);

  // Modest suit neckline piping trim ring for crisp tailored definition
  const collarPts: THREE.Vector3[] = [];
  for (let s = 0; s < 48; s++) {
    const theta = (s / 48) * Math.PI * 2;
    collarPts.push(evalTorsoPoint(1.428, theta, 0.004));
  }
  const collarGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(collarPts, true), 52, 0.0042, 8, true);
  root.add(new THREE.Mesh(collarGeo, seamMat));
  geometries.push(collarGeo);

  // Subtle vertical princess / center tailoring seam lines on the neutral suit
  for (const theta of [0, Math.PI, Math.PI / 2, -Math.PI / 2]) {
    const pts: THREE.Vector3[] = [];
    for (let y = 0.80; y <= 1.425; y += 0.03) {
      pts.push(evalTorsoPoint(y, theta, 0.0032));
    }
    const sg = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 28, 0.0014, 6, false);
    root.add(new THREE.Mesh(sg, seamMat));
    geometries.push(sg);
  }

  // 3. Sculpted Head & Hair (warm realistic skin + sleek chignon keeping upper back clear)
  const head = buildHeadAndHair(skinMat, hairMat, isSoftwareGl);
  root.add(head.group);
  geometries.push(...head.geometries);
  materials.push(...head.materials);

  // 4. Both Legs + Modest Full-Length Leggings + Grounded Bare Feet (resting flat on y = 0)
  for (const side of [-1, 1] as const) {
    const leg = buildLegAndFoot(side, suitMat, skinMat, isSoftwareGl);
    const suitLegMesh = new THREE.Mesh(leg.suitGeo, suitMat);
    suitLegMesh.castShadow = !isSoftwareGl;
    suitLegMesh.receiveShadow = !isSoftwareGl;
    root.add(suitLegMesh);

    const ankleMesh = new THREE.Mesh(leg.ankleGeo, skinMat);
    ankleMesh.castShadow = !isSoftwareGl;
    ankleMesh.receiveShadow = !isSoftwareGl;
    root.add(ankleMesh);

    root.add(leg.footMesh);
    geometries.push(leg.suitGeo, leg.ankleGeo, ...leg.extraGeos);
  }

  // 5. Both Arms + Sculpted Relaxed Hands (natural skin, slight abduction for waist/hip/armhole clarity)
  let rightOuterArmCurve: THREE.CatmullRomCurve3 | null = null;
  for (const side of [-1, 1] as const) {
    const arm = buildArmAndHand(side, skinMat, isSoftwareGl);
    root.add(arm.group);
    geometries.push(arm.armGeo, ...arm.extraGeos);
    if (side === 1) rightOuterArmCurve = arm.outerCurve;
  }

  // 6. Compute exact surface-hugging interactive curves for ALL 9 ZENZE measurement points
  const makeTorsoLoop = (y: number, pad = 0.0085): THREE.CatmullRomCurve3 => {
    const pts: THREE.Vector3[] = [];
    const n = 56;
    for (let i = 0; i < n; i++) {
      const theta = (i / n) * Math.PI * 2;
      pts.push(evalTorsoPoint(y, theta, pad));
    }
    return new THREE.CatmullRomCurve3(pts, true);
  };

  // Back shoulder seam-to-seam curve hugging real sculpted upper back
  const shoulderPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const theta = Math.PI * 0.56 + t * (Math.PI * 0.88); // sweeps right shoulder across back to left shoulder
    const y = 1.385 + Math.sin(t * Math.PI) * 0.022;
    shoulderPts.push(evalTorsoPoint(y, theta, 0.011));
  }

  // Armhole vertical oval hugging right shoulder socket & underarm cleanly
  const armholePts: THREE.Vector3[] = [];
  const ahSamples = 28;
  for (let i = 0; i < ahSamples; i++) {
    const a = (i / ahSamples) * Math.PI * 2;
    const y = 1.305 + Math.cos(a) * 0.098;
    const z = Math.sin(a) * 0.072;
    const theta = z >= 0 ? Math.PI * 0.5 - Math.min(0.65, Math.abs(z) * 5.2) : Math.PI * 0.5 + Math.min(0.65, Math.abs(z) * 5.2);
    const pt = evalTorsoPoint(Math.min(1.41, Math.max(1.20, y)), theta, 0.012);
    pt.x = Math.max(pt.x, 0.148 + Math.max(0, Math.cos(a)) * 0.012);
    armholePts.push(pt);
  }

  // Vertical Dress Length tape straight down front from high shoulder point beside neck to lower calf hem
  const dressLengthPts: THREE.Vector3[] = [];
  for (let y = 1.425; y >= 0.80; y -= 0.045) {
    const p = evalTorsoPoint(y, -0.34, 0.013);
    dressLengthPts.push(p);
  }
  dressLengthPts.push(
    new THREE.Vector3(-0.078, 0.62, 0.106),
    new THREE.Vector3(-0.076, 0.42, 0.098),
    new THREE.Vector3(-0.075, 0.25, 0.088)
  );

  // Hem subtle reference ring at mid-calf height around legs
  const hemAnchor = evalTorsoPoint(1.27, 0.42, 0.014);

  const bodyCurves: BuiltHumanModel['bodyCurves'] = {
    chest: {
      curve: makeTorsoLoop(1.27, 0.009),
      closed: true,
      pinPos: evalTorsoPoint(1.27, 0.35, 0.022),
    },
    underbust: {
      curve: makeTorsoLoop(1.20, 0.009),
      closed: true,
      pinPos: evalTorsoPoint(1.20, -0.35, 0.022),
    },
    upperWaist: {
      curve: makeTorsoLoop(1.13, 0.009),
      closed: true,
      pinPos: evalTorsoPoint(1.13, 0.38, 0.022),
    },
    waist: {
      curve: makeTorsoLoop(1.06, 0.009),
      closed: true,
      pinPos: evalTorsoPoint(1.06, -0.38, 0.022),
    },
    hips: {
      curve: makeTorsoLoop(0.88, 0.009),
      closed: true,
      pinPos: evalTorsoPoint(0.88, 0.42, 0.022),
    },
    shoulder: {
      curve: new THREE.CatmullRomCurve3(shoulderPts, false),
      closed: false,
      pinPos: evalTorsoPoint(1.407, Math.PI, 0.026),
    },
    armhole: {
      curve: new THREE.CatmullRomCurve3(armholePts, true),
      closed: true,
      pinPos: new THREE.Vector3(0.184, 1.33, 0.072),
    },
    sleeveLength: {
      curve:
        rightOuterArmCurve ||
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(0.20, 1.37, 0),
          new THREE.Vector3(0.27, 0.86, 0.046),
        ]),
      closed: false,
      pinPos: new THREE.Vector3(0.278, 1.12, 0.002),
    },
    dressLength: {
      curve: new THREE.CatmullRomCurve3(dressLengthPts, false),
      closed: false,
      pinPos: new THREE.Vector3(-0.088, 0.52, 0.114),
    },
  };

  // Silence unused var
  void hemAnchor;

  return {
    root,
    bodyCurves,
    geometries,
    materials,
    textures,
  };
}
