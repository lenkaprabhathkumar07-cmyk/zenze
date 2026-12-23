import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Eye, RotateCcw, Ruler } from 'lucide-react';
import {
  ALL_MEASUREMENT_POINTS,
  MEASUREMENT_FIELD_MAP,
  type BodyCameraPreset,
  type MeasurementKey,
} from '../shared/measurementGuide';
import { buildRealisticFemaleHumanModel } from './femaleHumanModelBuilder';

interface FemaleBodyMeasurementGuide3DProps {
  activeKey: MeasurementKey;
  onSelectKey: (key: MeasurementKey) => void;
  unit?: 'in' | 'cm';
  completedKeys?: Partial<Record<MeasurementKey, boolean>>;
  compact?: boolean;
}

const DEFAULT_TARGET = new THREE.Vector3(0, 0.90, 0);

const CAMERA_PRESETS: Record<
  BodyCameraPreset,
  { pos: THREE.Vector3; target: THREE.Vector3 }
> = {
  front: {
    pos: new THREE.Vector3(0.06, 1.02, 3.15),
    target: new THREE.Vector3(0, 0.88, 0),
  },
  side: {
    pos: new THREE.Vector3(2.95, 1.06, 0.35),
    target: new THREE.Vector3(0, 0.94, 0),
  },
  back: {
    pos: new THREE.Vector3(-0.06, 1.12, -2.95),
    target: new THREE.Vector3(0, 0.96, 0),
  },
  reset: {
    pos: new THREE.Vector3(0.92, 1.08, 3.05),
    target: new THREE.Vector3(0, 0.88, 0),
  },
};

/** Smart close-up focus view tailored per body measurement point so customers see tape placement clearly */
const POINT_FOCUS_VIEWS: Record<
  MeasurementKey,
  { pos: THREE.Vector3; target: THREE.Vector3 }
> = {
  chest: {
    pos: new THREE.Vector3(0.28, 1.28, 1.55),
    target: new THREE.Vector3(0, 1.24, 0),
  },
  underbust: {
    pos: new THREE.Vector3(-0.28, 1.22, 1.55),
    target: new THREE.Vector3(0, 1.19, 0),
  },
  upperWaist: {
    pos: new THREE.Vector3(0.26, 1.16, 1.55),
    target: new THREE.Vector3(0, 1.13, 0),
  },
  waist: {
    pos: new THREE.Vector3(-0.26, 1.10, 1.58),
    target: new THREE.Vector3(0, 1.06, 0),
  },
  hips: {
    pos: new THREE.Vector3(0.32, 0.94, 1.72),
    target: new THREE.Vector3(0, 0.89, 0),
  },
  shoulder: {
    pos: new THREE.Vector3(-0.18, 1.46, -1.45),
    target: new THREE.Vector3(0, 1.36, -0.02),
  },
  armhole: {
    pos: new THREE.Vector3(1.22, 1.34, 0.72),
    target: new THREE.Vector3(0.16, 1.30, 0),
  },
  sleeveLength: {
    pos: new THREE.Vector3(1.48, 1.16, 0.78),
    target: new THREE.Vector3(0.18, 1.10, 0.01),
  },
  dressLength: {
    pos: new THREE.Vector3(0.18, 0.98, 2.85),
    target: new THREE.Vector3(0, 0.86, 0),
  },
};

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(30, 24, 20, 0.36)');
    grad.addColorStop(0.45, 'rgba(30, 24, 20, 0.14)');
    grad.addColorStop(1, 'rgba(30, 24, 20, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createTapeTexture(baseHex: string): THREE.CanvasTexture {
  const w = 256;
  const h = 32;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    for (let x = 0; x < w; x += 8) {
      const tickH = x % 32 === 0 ? 13 : x % 16 === 0 ? 9 : 5;
      ctx.fillRect(x, 0, 1.5, tickH);
      ctx.fillRect(x, h - tickH, 1.5, tickH);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(9, 1);
  tex.needsUpdate = true;
  return tex;
}

export function FemaleBodyMeasurementGuide3D({
  activeKey,
  onSelectKey,
  unit = 'in',
  completedKeys,
  compact = false,
}: FemaleBodyMeasurementGuide3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [preset, setPreset] = useState<BodyCameraPreset>(
    MEASUREMENT_FIELD_MAP[activeKey]?.cameraView || 'front'
  );
  const [contextLost, setContextLost] = useState(false);

  const onSelectKeyRef = useRef(onSelectKey);
  onSelectKeyRef.current = onSelectKey;

  const activeKeyRef = useRef<MeasurementKey>(activeKey);
  activeKeyRef.current = activeKey;

  const cameraCtrlRef = useRef<{
    goToGoal: (pos: THREE.Vector3, target: THREE.Vector3) => void;
    updateHighlight: (key: MeasurementKey) => void;
  } | null>(null);

  const activeSpec = useMemo(
    () => MEASUREMENT_FIELD_MAP[activeKey] || ALL_MEASUREMENT_POINTS[0],
    [activeKey]
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = Math.max(container.clientWidth, 280);
    const height = Math.max(container.clientHeight, compact ? 360 : 440);

    // Detect software GL fallback only for performance flags (identical scene & lights)
    const testCanvas = document.createElement('canvas');
    const gl = testCanvas.getContext('webgl2') || testCanvas.getContext('webgl');
    let isSoftwareGl = false;
    if (gl) {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        const rendererStr = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
        isSoftwareGl = /swiftshader|llvmpipe|software|mesa offscreen/i.test(rendererStr);
      }
    }

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#EAE5DC');
    scene.fog = new THREE.Fog('#EAE5DC', 5.8, 12);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 30);
    const initGoal = POINT_FOCUS_VIEWS[activeKeyRef.current] || CAMERA_PRESETS.front;
    camera.position.copy(initGoal.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(initGoal.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 0.95;
    controls.maxDistance = 4.6;
    controls.minPolarAngle = 0.18;
    controls.maxPolarAngle = Math.PI * 0.52;
    controls.update();

    // Realistic Photography Studio 3-Point Lighting
    const hemiLight = new THREE.HemisphereLight('#F9FBFF', '#C4B6A4', 0.92);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#FFF4E4', 1.65);
    keyLight.position.set(2.4, 3.8, 2.9);
    keyLight.castShadow = !isSoftwareGl;
    if (!isSoftwareGl) {
      keyLight.shadow.mapSize.set(2048, 2048);
      keyLight.shadow.camera.near = 0.5;
      keyLight.shadow.camera.far = 11;
      keyLight.shadow.camera.left = -1.4;
      keyLight.shadow.camera.right = 1.4;
      keyLight.shadow.camera.top = 2.4;
      keyLight.shadow.camera.bottom = -0.4;
      keyLight.shadow.bias = -0.0004;
      keyLight.shadow.normalBias = 0.015;
    }
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#E0EAF6', 0.62);
    fillLight.position.set(-2.6, 1.9, 1.8);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight('#FFF6EA', 0.95);
    rimLight.position.set(-1.9, 2.9, -2.9);
    scene.add(rimLight);

    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const textures: THREE.Texture[] = [];

    // Studio floor resting flush at y = 0 + soft contact shadows under both bare feet
    const floorGeo = new THREE.CircleGeometry(6, 64);
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#E3DDD3',
      roughness: 0.92,
      metalness: 0.0,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0;
    floor.receiveShadow = !isSoftwareGl;
    scene.add(floor);
    geometries.push(floorGeo);
    materials.push(floorMat);

    const shadowTex = createContactShadowTexture();
    textures.push(shadowTex);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
    });
    materials.push(shadowMat);

    const footShadowGeo = new THREE.PlaneGeometry(0.42, 0.42);
    geometries.push(footShadowGeo);
    for (const side of [-1, 1]) {
      const sh = new THREE.Mesh(footShadowGeo, shadowMat);
      sh.rotation.x = -Math.PI / 2;
      sh.position.set(side * 0.072, 0.002, 0.055);
      scene.add(sh);
    }

    // Subtle studio floor measuring compass circle ring (grounds figure like a couture fitting room)
    const platformRingGeo = new THREE.TorusGeometry(0.46, 0.0035, 10, 72);
    const platformRingMat = new THREE.MeshStandardMaterial({
      color: '#C8A46B',
      metalness: 0.72,
      roughness: 0.34,
      transparent: true,
      opacity: 0.45,
    });
    const platformRing = new THREE.Mesh(platformRingGeo, platformRingMat);
    platformRing.rotation.x = Math.PI / 2;
    platformRing.position.y = 0.004;
    scene.add(platformRing);
    geometries.push(platformRingGeo);
    materials.push(platformRingMat);

    // Build realistic full-body adult female human model
    const human = buildRealisticFemaleHumanModel(isSoftwareGl);
    scene.add(human.root);
    geometries.push(...human.geometries);
    materials.push(...human.materials);
    textures.push(...human.textures);

    // Subtle hem guide circle around lower calves when Dress Length is active
    const hemRingGeo = new THREE.TorusGeometry(0.19, 0.0035, 10, 56);
    const hemRingMat = new THREE.MeshStandardMaterial({
      color: '#B85F42',
      roughness: 0.4,
      metalness: 0.4,
      transparent: true,
      opacity: 0,
    });
    const hemRing = new THREE.Mesh(hemRingGeo, hemRingMat);
    hemRing.rotation.x = Math.PI / 2;
    hemRing.scale.set(1.05, 0.72, 1);
    hemRing.position.set(0, 0.25, 0.01);
    scene.add(hemRing);
    geometries.push(hemRingGeo);
    materials.push(hemRingMat);

    // Mount all 9 interactive measuring tapes & marker pins directly on the real 3D body surface
    type TapeHandle = {
      key: MeasurementKey;
      mesh: THREE.Mesh;
      pin: THREE.Mesh;
      mat: THREE.MeshStandardMaterial;
      pinMat: THREE.MeshStandardMaterial;
      ringMat: THREE.MeshBasicMaterial;
      ring: THREE.Mesh;
    };
    const tapeHandles: TapeHandle[] = [];
    const pickables: THREE.Object3D[] = [];

    for (const spec of ALL_MEASUREMENT_POINTS) {
      const curveData = human.bodyCurves[spec.key];
      if (!curveData) continue;

      const tapeTex = createTapeTexture(spec.color);
      textures.push(tapeTex);

      const mat = new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        map: tapeTex,
        roughness: 0.40,
        metalness: 0.08,
        emissive: new THREE.Color(spec.color),
        emissiveIntensity: 0.06,
        transparent: true,
        opacity: 0.28,
      });

      const tubeRadius = spec.key === 'dressLength' || spec.key === 'sleeveLength' ? 0.0062 : 0.0068;
      const geo = new THREE.TubeGeometry(
        curveData.curve,
        curveData.closed ? 64 : 36,
        tubeRadius,
        12,
        curveData.closed
      );
      const mesh = new THREE.Mesh(geo, mat);
      mesh.userData = { measurementKey: spec.key };
      human.root.add(mesh);
      geometries.push(geo);
      materials.push(mat);

      // Interactive locator pin seated cleanly on the tape
      const pinMat = new THREE.MeshStandardMaterial({
        color: spec.color,
        roughness: 0.22,
        metalness: 0.28,
        emissive: new THREE.Color(spec.color),
        emissiveIntensity: 0.16,
      });
      const pinGeo = new THREE.SphereGeometry(0.017, 18, 14);
      const pin = new THREE.Mesh(pinGeo, pinMat);
      pin.position.copy(curveData.pinPos);
      pin.userData = { measurementKey: spec.key };
      human.root.add(pin);
      geometries.push(pinGeo);
      materials.push(pinMat);

      // Subtle thin crisp halo ring around the active pin (non-pulsating!)
      const ringGeo = new THREE.TorusGeometry(0.024, 0.0022, 8, 28);
      const ringMat = new THREE.MeshBasicMaterial({
        color: '#FFFFFF',
        transparent: true,
        opacity: 0,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.copy(curveData.pinPos);
      ring.lookAt(curveData.pinPos.clone().add(new THREE.Vector3(curveData.pinPos.x, 0, curveData.pinPos.z).normalize()));
      human.root.add(ring);
      geometries.push(ringGeo);
      materials.push(ringMat);

      pickables.push(mesh, pin);
      tapeHandles.push({ key: spec.key, mesh, pin, mat, pinMat, ring, ringMat });
    }

    // Camera transition state
    let transitionGoal: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null;
    let rafId: number | null = null;
    let renderScheduled = false;
    let waitingAfterDraw = false;
    let disposed = false;

    const updateHighlight = (selected: MeasurementKey) => {
      for (const h of tapeHandles) {
        const isActive = h.key === selected;
        h.mat.opacity = isActive ? 1.0 : 0.24;
        h.mat.emissiveIntensity = isActive ? 0.45 : 0.02;
        h.pin.scale.setScalar(isActive ? 1.38 : 0.85);
        h.pinMat.emissiveIntensity = isActive ? 0.65 : 0.08;
        h.ringMat.opacity = isActive ? 0.92 : 0;
        h.ring.visible = isActive;
      }
      hemRingMat.opacity = selected === 'dressLength' ? 0.82 : 0;
      requestRender();
    };

    const goToGoal = (pos: THREE.Vector3, target: THREE.Vector3) => {
      transitionGoal = { pos: pos.clone(), target: target.clone() };
      requestRender();
    };

    cameraCtrlRef.current = { goToGoal, updateHighlight };

    const performFrame = () => {
      renderScheduled = false;
      if (disposed || waitingAfterDraw) return;

      let needsMore = false;

      if (transitionGoal) {
        const alpha = 0.14;
        camera.position.lerp(transitionGoal.pos, alpha);
        controls.target.lerp(transitionGoal.target, alpha);
        if (
          camera.position.distanceTo(transitionGoal.pos) < 0.015 &&
          controls.target.distanceTo(transitionGoal.target) < 0.015
        ) {
          camera.position.copy(transitionGoal.pos);
          controls.target.copy(transitionGoal.target);
          transitionGoal = null;
        } else {
          needsMore = true;
        }
      }

      if (controls.update()) {
        if (!isSoftwareGl) needsMore = true;
      }

      renderer.render(scene, camera);

      if (isSoftwareGl && needsMore) {
        waitingAfterDraw = true;
        setTimeout(() => {
          waitingAfterDraw = false;
          if (!disposed) requestRender();
        }, 32);
      } else if (needsMore) {
        requestRender();
      }
    };

    const requestRender = () => {
      if (disposed || renderScheduled || waitingAfterDraw) return;
      renderScheduled = true;
      rafId = requestAnimationFrame(performFrame);
    };

    // Cancel scripted camera tween the instant user drags or zooms
    const handleControlStart = () => {
      transitionGoal = null;
    };
    const handleControlChange = () => {
      requestRender();
    };
    controls.addEventListener('start', handleControlStart);
    controls.addEventListener('change', handleControlChange);

    // Raycast click / hover directly on the 3D body measuring tapes and pins
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const getPointerKey = (clientX: number, clientY: number): MeasurementKey | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(pickables, false);
      if (hits.length > 0) {
        return (hits[0].object.userData?.measurementKey as MeasurementKey | undefined) || null;
      }
      return null;
    };

    const handlePointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const handlePointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const hitKey = getPointerKey(e.clientX, e.clientY);
      if (hitKey) {
        onSelectKeyRef.current(hitKey);
      }
    };
    const handlePointerMove = (e: PointerEvent) => {
      if (isSoftwareGl) return;
      const hitKey = getPointerKey(e.clientX, e.clientY);
      renderer.domElement.style.cursor = hitKey ? 'pointer' : 'grab';
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);
    renderer.domElement.addEventListener('pointermove', handlePointerMove);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const resizeObserver = new ResizeObserver(() => {
      if (disposed || !container) return;
      const w = Math.max(container.clientWidth, 240);
      const h = Math.max(container.clientHeight, compact ? 340 : 400);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObserver.observe(container);

    updateHighlight(activeKeyRef.current);
    requestRender();

    return () => {
      disposed = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', handleControlStart);
      controls.removeEventListener('change', handleControlChange);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      controls.dispose();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      envTarget.dispose();
      renderer.dispose();
      cameraCtrlRef.current = null;
    };
  }, [compact]);

  // Smoothly focus camera on selected measurement point & highlight its exact body band
  useEffect(() => {
    const spec = MEASUREMENT_FIELD_MAP[activeKey];
    if (!spec) return;
    setPreset(spec.cameraView);
    cameraCtrlRef.current?.updateHighlight(activeKey);
    const focus = POINT_FOCUS_VIEWS[activeKey] || CAMERA_PRESETS[spec.cameraView];
    cameraCtrlRef.current?.goToGoal(focus.pos, focus.target || DEFAULT_TARGET);
  }, [activeKey]);

  const handlePresetClick = (p: BodyCameraPreset) => {
    setPreset(p);
    const targetPreset = CAMERA_PRESETS[p] || CAMERA_PRESETS.front;
    cameraCtrlRef.current?.goToGoal(targetPreset.pos, targetPreset.target);
  };

  return (
    <div className="space-y-3">
      {/* Unobstructed Realistic 3D Human Body Viewport */}
      <div className="rounded-2xl overflow-hidden border border-[#E8E4DC] dark:border-[#27272C] bg-[#EAE5DC]">
        <div
          ref={containerRef}
          className={`w-full relative select-none ${
            compact ? 'h-[360px] sm:h-[420px]' : 'h-[400px] sm:h-[490px]'
          }`}
          aria-label="Interactive realistic 3D female human body measurement guide"
        />

        {contextLost && (
          <div className="px-4 py-3 text-center text-xs bg-[#FAF9F7] text-[#6B6862] border-t border-[#E8E4DC]">
            3D view paused temporarily. Select any measurement point below to view instructions.
          </div>
        )}

        {/* Compact camera toolbar below canvas */}
        <div className="px-3 py-2.5 bg-[#FFFFFF] dark:bg-[#16161A] border-t border-[#E8E4DC] dark:border-[#27272C] flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1.5 text-[#6B6862] dark:text-[#A39F97]">
            <Eye className="w-3.5 h-3.5 shrink-0" />
            <span>Drag to rotate · Scroll/pinch to zoom · Click body points</span>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                ['front', 'Front'],
                ['side', 'Side'],
                ['back', 'Back'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => handlePresetClick(key)}
                className={`px-2.5 py-1 rounded-md border font-semibold cursor-pointer transition-colors ${
                  preset === key
                    ? 'border-[#141413] bg-[#141413] text-white dark:border-[#C8A46B] dark:bg-[#C8A46B] dark:text-[#141413]'
                    : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] hover:border-[#C8A46B]'
                }`}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => handlePresetClick('reset')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] hover:border-[#C8A46B] font-semibold cursor-pointer"
              aria-label="Reset full-body 3D view"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Full Body</span>
            </button>
          </div>
        </div>
      </div>

      {/* All 9 Interactive Body Measurement Point Selectors */}
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Body measurement points">
        {ALL_MEASUREMENT_POINTS.map((field) => {
          const isActive = field.key === activeKey;
          const isDone = Boolean(completedKeys?.[field.key]);
          return (
            <button
              key={field.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onSelectKey(field.key)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                isActive
                  ? 'border-[#141413] bg-[#141413] text-white dark:border-[#C8A46B] dark:bg-[#C8A46B] dark:text-[#141413]'
                  : isDone
                    ? 'border-[#15803D]/50 bg-[#DCFCE7]/50 dark:bg-[#14532D]/35 text-[#14532D] dark:text-[#BBF7D0]'
                    : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#F5F3EE] hover:border-[#C8A46B]'
              }`}
            >
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/60"
                style={{ backgroundColor: field.color }}
              />
              <span>{field.shortLabel}</span>
            </button>
          );
        })}
      </div>

      {/* Active Measurement Point Instruction Card */}
      <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-2.5 text-xs">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className="w-3 h-3 rounded-full shrink-0"
              style={{ backgroundColor: activeSpec.color }}
            />
            <h4 className="font-display text-base font-semibold text-[#141413] dark:text-[#F5F3EE]">
              {activeSpec.label}
            </h4>
            {!activeSpec.required && (
              <span className="px-1.5 py-0.5 rounded bg-[#EFECE6] dark:bg-[#222228] text-[10px] font-semibold text-[#6B6862] dark:text-[#A39F97]">
                Optional precision fit
              </span>
            )}
          </div>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FFFFFF] dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C] text-[10px] font-mono-tabular font-semibold text-[#6B6862] dark:text-[#A39F97]">
            <Ruler className="w-3 h-3" />
            <span>
              {unit === 'in'
                ? `${activeSpec.minIn}–${activeSpec.maxIn} in`
                : `${activeSpec.minCm}–${activeSpec.maxCm} cm`}
            </span>
          </span>
        </div>

        <p className="text-[#141413] dark:text-[#F5F3EE] font-medium leading-relaxed">
          {activeSpec.instruction}
        </p>

        <div className="text-[11px] text-[#57544F] dark:text-[#B5B0A8]">
          <strong className="text-[#141413] dark:text-[#F5F3EE]">Where to place the tape:</strong>{' '}
          {activeSpec.tapePlacement}
        </div>

        <ol className="space-y-1 list-decimal pl-4 text-[11px] text-[#57544F] dark:text-[#B5B0A8]">
          {activeSpec.steps.map((step, idx) => (
            <li key={idx}>{step}</li>
          ))}
        </ol>

        <div className="pt-2 border-t border-[#E8E4DC] dark:border-[#27272C] text-[11px] text-[#8C1D2F] dark:text-[#E06D7E]">
          <strong>Tip:</strong> {activeSpec.beginnerTip}
        </div>
      </div>
    </div>
  );
}
