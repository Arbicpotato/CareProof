'use client';

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  Activity,
  Brain,
  HeartPulse,
  Bone,
  Layers,
  RotateCw,
  Pause,
  Play,
  ShieldCheck,
  Wind,
  Utensils,
  Droplets,
} from 'lucide-react';

export type AnatomicalSystem = 'all' | 'cardiac' | 'neuro' | 'spine' | 'respiratory' | 'digestive' | 'renal';

interface ClinicalHuman3DProps {
  patientName?: string;
  disease?: string;
  hospitalName?: string;
  trustScore?: number;
  isVerified?: boolean;
  /** Pass to control the highlighted system from outside; omit to let the tabs manage it. */
  activeSystem?: AnatomicalSystem;
  onSystemChange?: (system: AnatomicalSystem) => void;
}

const SYSTEM_TABS: { id: AnatomicalSystem; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'all', label: 'All Systems', icon: Layers },
  { id: 'cardiac', label: 'Cardiac', icon: HeartPulse },
  { id: 'neuro', label: 'Neuro', icon: Brain },
  { id: 'spine', label: 'Spine', icon: Bone },
  { id: 'respiratory', label: 'Lungs', icon: Wind },
  { id: 'digestive', label: 'Digestive', icon: Utensils },
  { id: 'renal', label: 'Renal', icon: Droplets },
];

const BODY_VERTEX_SHADER = `
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vWorldPos;

  // The model is rigged: without these chunks it renders at 1/100 size and never animates.
  #include <skinning_pars_vertex>

  void main() {
    vec3 objectNormal = vec3(normal);
    vec3 transformed = vec3(position);
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    #include <skinning_vertex>

    vec4 worldPosition = modelMatrix * vec4(transformed, 1.0);
    vWorldPos = worldPosition.xyz;
    vNormal = normalize(normalMatrix * objectNormal);
    vec4 mvPosition = viewMatrix * worldPosition;
    vViewDir = normalize(-mvPosition.xyz);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const BODY_FRAGMENT_SHADER = `
  uniform float uTime;
  uniform float uScanY;
  uniform vec3 uPrimaryColor;
  uniform vec3 uHighlightColor;
  uniform float uOpacity;

  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vWorldPos;

  void main() {
    vec3 normal = normalize(vNormal);
    vec3 viewDir = normalize(vViewDir);

    // Volumetric Fresnel rim lighting
    float fresnel = pow(1.0 - max(dot(normal, viewDir), 0.0), 1.9);

    // Fine anatomical horizontal scanlines
    float contour = sin(vWorldPos.y * 64.0) * 0.5 + 0.5;
    contour = smoothstep(0.88, 0.99, contour) * 0.12;

    // Holographic biometric surface node matrix
    float gridX = sin(vWorldPos.x * 46.0);
    float gridY = sin(vWorldPos.y * 46.0);
    float gridZ = sin(vWorldPos.z * 46.0);
    float nodeDot = smoothstep(0.91, 0.995, gridX * gridY * gridZ) * 0.5;

    // Smooth vertical MRI/CT scan plane
    float scanDist = abs(vWorldPos.y - uScanY);
    float scanBand = exp(-scanDist * 14.0) * 0.65;

    vec3 color = mix(uPrimaryColor, uHighlightColor, clamp(fresnel * 0.88 + scanBand + nodeDot, 0.0, 1.0));
    float alpha = clamp(uOpacity * (0.16 + fresnel * 0.80 + contour + nodeDot * 0.4 + scanBand * 0.5), 0.0, 0.95);

    gl_FragColor = vec4(color, alpha);
  }
`;

export default function ClinicalHuman3D({
  patientName = 'Active Patient Twin',
  disease = 'Multi-System Clinical Scan',
  hospitalName = 'Partner Medical Center',
  trustScore = 94,
  isVerified = true,
  activeSystem: controlledSystem,
  onSystemChange,
}: ClinicalHuman3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [internalSystem, setInternalSystem] = useState<AnatomicalSystem>('all');
  const activeSystem = controlledSystem ?? internalSystem;
  const [autoRotate, setAutoRotate] = useState(false); // paused by default so the body can face the cursor
  const [webglError, setWebglError] = useState(false);
  const [modelLoaded, setModelLoaded] = useState(false);

  const activeSystemRef = useRef<AnatomicalSystem>(activeSystem);
  const autoRotateRef = useRef<boolean>(autoRotate);
  const resetTriggerRef = useRef<number>(0);

  useEffect(() => {
    activeSystemRef.current = activeSystem;
  }, [activeSystem]);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      const errTimer = setTimeout(() => setWebglError(true), 0);
      return () => clearTimeout(errTimer);
    }

    const width = container.clientWidth || 380;
    const height = container.clientHeight || 440;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 100);
    camera.position.set(0, 0.18, 4.5);
    camera.lookAt(0, 0.0, 0);

    // Studio holographic lighting
    const ambientLight = new THREE.AmbientLight(0xbae6fd, 0.9);
    scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight(0xe0f2fe, 1.6);
    keyLight.position.set(3, 5, 4);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.5);
    rimLight.position.set(-4, 2, -3);
    scene.add(rimLight);

    // Master Turntable Group
    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    const humanGroup = new THREE.Group();
    rootGroup.add(humanGroup);

    // Shared Translucent Holographic Cyan-Blue Material
    const bodyShaderMat = new THREE.ShaderMaterial({
      vertexShader: BODY_VERTEX_SHADER,
      fragmentShader: BODY_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uScanY: { value: 0 },
        uPrimaryColor: { value: new THREE.Color('#0284C7') },
        uHighlightColor: { value: new THREE.Color('#BAE6FD') },
        uOpacity: { value: 0.95 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const wireframeMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true,
      transparent: true,
      depthWrite: false, // otherwise it cuts holes in the organs behind it
      opacity: 0.045,
    });

    // Load real sculpted 3D human GLB mesh
    let isDisposed = false;
    let mixer: THREE.AnimationMixer | null = null;
    const loader = new GLTFLoader();
    loader.load(
      '/models/human.glb',
      (gltf) => {
        if (isDisposed) return;
        const model = gltf.scene;

        // Normalize model height to 2.35 units and center vertically
        const box = new THREE.Box3().setFromObject(model);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        const targetHeight = 2.35;
        const scale = size.y > 0 ? targetHeight / size.y : 1;
        model.scale.setScalar(scale);

        model.position.set(
          -center.x * scale,
          -center.y * scale - 0.14,
          -center.z * scale
        );

        // Collect first: adding children during traverse() makes it visit them too, forever.
        const meshes: THREE.Mesh[] = [];
        model.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) meshes.push(child as THREE.Mesh);
        });
        meshes.forEach((mesh) => {
          mesh.material = bodyShaderMat;
          mesh.renderOrder = 2;

          // clone() keeps the skeleton binding, so the wireframe moves with the body.
          const wireOverlay = mesh.clone();
          wireOverlay.material = wireframeMat;
          mesh.parent?.add(wireOverlay);
        });

        humanGroup.add(model);

        if (gltf.animations && gltf.animations.length > 0) {
          mixer = new THREE.AnimationMixer(model);
          const idleClip =
            gltf.animations.find((a) => a.name.toLowerCase().includes('idle')) ||
            gltf.animations[0];
          const action = mixer.clipAction(idleClip);
          action.timeScale = 0.45; // Calm, subtle clinical breathing motion
          action.play();
        }

        setModelLoaded(true);
      },
      undefined,
      (err) => {
        console.error('Failed to load /models/human.glb:', err);
        if (!isDisposed) setWebglError(true);
      }
    );

    // -------------------------------------------------------
    // Internal Anatomical Telemetry Highlights (Heart, Brain, Spine)
    // -------------------------------------------------------
    // Every organ material registers here; the animation loop dims the ones outside the active tab.
    const organs: { mat: THREE.MeshStandardMaterial; system: AnatomicalSystem }[] = [];
    const makeOrgan = (system: AnatomicalSystem, color: number) => {
      const mat = new THREE.MeshStandardMaterial({
        color,
        emissive: color, // keeps them vivid under the blue lighting
        emissiveIntensity: 0.35,
        roughness: 0.45,
        transparent: true, // only so they draw after the skin; opacity is 1 when active
      });
      organs.push({ mat, system });
      return mat;
    };

    const heartMat = makeOrgan('cardiac', 0xc0243f);
    const heartCore = new THREE.Mesh(new THREE.SphereGeometry(0.065, 20, 16), heartMat);
    heartCore.position.set(0.05, 0.34, -0.03);
    humanGroup.add(heartCore);

    const brainMat = makeOrgan('neuro', 0xf2a7b8);
    const brainCore = new THREE.Mesh(new THREE.SphereGeometry(0.085, 20, 16), brainMat);
    brainCore.scale.set(0.85, 0.8, 1.05);
    brainCore.position.set(0, 0.90, -0.08);
    humanGroup.add(brainCore);

    const spineMat = makeOrgan('spine', 0xe8e2d0);
    const spineGroup = new THREE.Group();
    humanGroup.add(spineGroup);
    const discGeo = new THREE.CylinderGeometry(0.02, 0.022, 0.02, 12);
    for (let i = 0; i < 20; i++) {
      const t = i / 19;
      const y = -0.15 + t * 0.86;
      const z = Math.sin(t * Math.PI * 1.6) * 0.02 - 0.13;
      const disc = new THREE.Mesh(discGeo, spineMat);
      disc.position.set(0, y, z);
      spineGroup.add(disc);
    }

    // Torso organs, authored in raw GLB units (16.66 tall, faces +z, +x = patient's left) inside a
    // group that reproduces the model's normalisation above.
    // shortcut: constants are hardcoded for /models/human.glb, recompute them if the model is swapped.
    const MODEL_SCALE = 2.35 / 16.659;
    const organGroup = new THREE.Group();
    organGroup.scale.setScalar(MODEL_SCALE);
    organGroup.position.set(0, -0.162 * MODEL_SCALE - 0.14, -1.1 * MODEL_SCALE);
    humanGroup.add(organGroup);

    const blob = (mat: THREE.Material, r: [number, number, number], p: [number, number, number]) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), mat);
      m.scale.set(...r);
      m.position.set(...p);
      organGroup.add(m);
    };

    const lungMat = makeOrgan('respiratory', 0xe59aa6);
    blob(lungMat, [0.55, 1.0, 0.6], [-0.85, 3.6, 0.55]);
    blob(lungMat, [0.55, 1.0, 0.6], [0.85, 3.6, 0.55]);

    blob(makeOrgan('digestive', 0xa4402c), [0.7, 0.45, 0.55], [-0.45, 2.2, 0.8]); // liver
    blob(makeOrgan('digestive', 0xd98582), [0.45, 0.45, 0.4], [0.65, 2.1, 0.85]); // stomach

    const gutMat = makeOrgan('digestive', 0xe8b793);
    const colon = new THREE.CatmullRomCurve3(
      [[-1.0, 0.2], [-1.05, 0.7], [-1.0, 1.3], [-0.3, 1.45], [0.5, 1.4], [1.0, 1.3], [1.05, 0.7], [1.0, 0.2]].map(
        ([x, y]) => new THREE.Vector3(x, y, 0.6)
      )
    );
    organGroup.add(new THREE.Mesh(new THREE.TubeGeometry(colon, 48, 0.1, 8, false), gutMat));
    const smallBowel = new THREE.Mesh(new THREE.TorusKnotGeometry(0.4, 0.09, 96, 8, 3, 4), gutMat);
    smallBowel.scale.z = 0.6;
    smallBowel.position.set(0, 0.8, 0.6);
    organGroup.add(smallBowel);

    const kidneyMat = makeOrgan('renal', 0x8a3434);
    blob(kidneyMat, [0.2, 0.4, 0.2], [-0.7, 1.9, 0.05]);
    blob(kidneyMat, [0.2, 0.4, 0.2], [0.7, 1.9, 0.05]);
    blob(makeOrgan('renal', 0xd9a3a0), [0.28, 0.28, 0.28], [0, -0.2, 0.7]); // bladder

    // Draw organs after the translucent skin (renderOrder 2) so they read through it.
    humanGroup.traverse((o) => {
      o.renderOrder = 3;
    });

    // -------------------------------------------------------
    // Stacked Holographic Concentric Scan Rings & Vertical Light Beams
    // -------------------------------------------------------
    const pedestalGroup = new THREE.Group();
    scene.add(pedestalGroup);

    const ringHeights = [-1.32, -0.82, -0.30, 0.22, 0.72, 1.16];
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
    });
    const flareMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
    });

    ringHeights.forEach((ry, idx) => {
      const rRadius = 0.74 + (idx === 0 || idx === ringHeights.length - 1 ? 0.03 : 0);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(rRadius, 0.006, 10, 80), ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = ry;
      pedestalGroup.add(ring);

      // Luminous flare nodes along each ring
      for (let f = 0; f < 3; f++) {
        const angle = idx * 1.15 + (f * Math.PI * 2) / 3;
        const flare = new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 8), flareMat);
        flare.position.set(Math.cos(angle) * rRadius, ry, Math.sin(angle) * rRadius);
        pedestalGroup.add(flare);
      }
    });

    // Vertical holographic projection light pillars
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x0ea5e9,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const beamCount = 12;
    for (let b = 0; b < beamCount; b++) {
      const angle = (b / beamCount) * Math.PI * 2;
      const beamRadius = 0.74;
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 2.75, 6), beamMat);
      beam.position.set(Math.cos(angle) * beamRadius, -0.08, Math.sin(angle) * beamRadius);
      pedestalGroup.add(beam);
    }

    // Moving scan ring
    const scanRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.52, 0.005, 8, 64),
      new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
      })
    );
    scanRing.rotation.x = Math.PI / 2;
    humanGroup.add(scanRing);

    // -------------------------------------------------------
    // Pointer Drag Orbit + Smooth Inertia
    // -------------------------------------------------------
    let isDragging = false;
    let prevX = 0;
    let targetRotY = 0.22;
    let targetRotX = 0.03;
    let currentRotY = 0.22;
    let currentRotX = 0.03;
    let lastResetVal = resetTriggerRef.current;

    const canvas = renderer.domElement;
    canvas.style.cursor = 'grab';

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      prevX = e.clientX;
      canvas.style.cursor = 'grabbing';
    };

    // Horizontal cursor offset from the canvas centre, -1..1; the body turns toward it (y axis only).
    const look = { x: 0 };
    const onPointerMove = (e: PointerEvent) => {
      const r = container.getBoundingClientRect();
      look.x = Math.max(-1, Math.min(1, (e.clientX - r.left - r.width / 2) / Math.max(r.width, 300)));
      if (!isDragging) return;
      const dx = e.clientX - prevX;
      prevX = e.clientX;
      targetRotY += dx * 0.01; // drag spins around the y axis only
    };

    const onPointerUp = () => {
      isDragging = false;
      canvas.style.cursor = 'grab';
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    // Responsive ResizeObserver
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = entry.contentRect.width;
        const h = entry.contentRect.height;
        if (w > 0 && h > 0) {
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h);
        }
      }
    });
    resizeObserver.observe(container);

    // Animation Loop
    const clock = new THREE.Clock();
    let frameId = 0;

    const animate = () => {
      frameId = requestAnimationFrame(animate);
      const delta = clock.getDelta();
      const t = clock.elapsedTime;

      if (mixer) {
        mixer.update(delta);
      }

      if (resetTriggerRef.current !== lastResetVal) {
        lastResetVal = resetTriggerRef.current;
        targetRotY = 0.22;
        targetRotX = 0.03;
      }

      if (!isDragging && autoRotateRef.current) {
        targetRotY += 0.006;
      }

      currentRotY += (targetRotY - currentRotY) * 0.08;
      currentRotX += (targetRotX - currentRotX) * 0.08;
      rootGroup.rotation.y = currentRotY;
      rootGroup.rotation.x = currentRotX;
      // Follow the cursor only while auto-rotate is off; resuming rotation eases back to neutral.
      const lookYaw = autoRotateRef.current ? 0 : look.x * 1.4;
      humanGroup.rotation.y += (lookYaw - humanGroup.rotation.y) * 0.08;

      // Scan plane oscillation
      const scanY = Math.sin(t * 0.9) * 1.1 - 0.1;
      bodyShaderMat.uniforms.uTime.value = t;
      bodyShaderMat.uniforms.uScanY.value = scanY;
      scanRing.position.y = scanY;

      // 72 BPM double-beat cardiac pulse
      const beatCycle = (t * 1.2) % 1;
      const pulse1 = Math.exp(-Math.pow((beatCycle - 0.15) * 14, 2));
      const pulse2 = Math.exp(-Math.pow((beatCycle - 0.32) * 16, 2)) * 0.65;
      heartCore.scale.setScalar(1 + (pulse1 + pulse2) * 0.22);

      // Layer visibility by active anatomical tab
      const sys = activeSystemRef.current;
      organs.forEach(({ mat, system }) => {
        const on = sys === 'all' || sys === system;
        mat.opacity = on ? 1 : 0.12;
        mat.depthWrite = on; // faded organs must not hide the active ones
      });

      pedestalGroup.rotation.y = -t * 0.15;

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      isDisposed = true;
      cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.dispose();
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
    };
  }, []);

  return (
    <div className="surface-card rounded-2xl overflow-hidden">
      {/* Header Bar */}
      <div className="px-6 py-4 border-b border-[#E5E7EB] flex flex-col xl:flex-row xl:items-center justify-between gap-3 bg-white">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#F0FDFA] border border-[#99F6E4] flex items-center justify-center text-[#0F766E] shrink-0">
            <Activity className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-[#111827] whitespace-nowrap">
                3D Clinical Digital Twin
              </h2>
              <span className="text-[10px] font-mono font-semibold text-[#0F766E] bg-[#F0FDFA] border border-[#99F6E4] px-2 py-0.5 rounded-full whitespace-nowrap shrink-0">
                Interactive WebGL
              </span>
            </div>
            <p className="text-xs text-[#6B7280] mt-0.5 truncate">
              Drag to inspect 360° anatomical telemetry for <span className="font-medium text-[#111827]">{patientName}</span>
            </p>
          </div>
        </div>

        {/* Anatomical System Switcher */}
        <div className="flex flex-wrap items-center gap-1.5 bg-[#F3F1EC] p-1 rounded-xl border border-[#E5E7EB] shrink-0">
          {SYSTEM_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeSystem === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setInternalSystem(tab.id);
                  onSystemChange?.(tab.id);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-white text-[#111827] shadow-2xs border border-[#E5E7EB]/80'
                    : 'text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-[#0F766E]' : ''}`} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main 3D Stage + Clinical Telemetry Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* 3D Canvas Viewport */}
        <div className="lg:col-span-7 relative bg-gradient-to-b from-[#040D1E] via-[#081A38] to-[#040E21] min-h-[380px] sm:min-h-[440px] flex items-center justify-center border-b lg:border-b-0 lg:border-r border-[#E5E7EB] overflow-hidden">
          {webglError ? (
            <div className="p-6 text-center text-xs text-sky-200">
              WebGL 3D context unavailable in this browser environment.
            </div>
          ) : (
            <>
              <div ref={mountRef} className="w-full h-[380px] sm:h-[440px]" />
              {!modelLoaded && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <div className="text-center space-y-2">
                    <div className="w-7 h-7 border-2 border-sky-400 border-t-transparent rounded-full animate-spin mx-auto" />
                    <span className="text-[11px] font-mono text-sky-200 block">Loading 3D Mesh...</span>
                  </div>
                </div>
              )}
            </>
          )}

          {/* Subtle Top-Left Coordinate Pill */}
          <div className="absolute top-3.5 left-3.5 pointer-events-none bg-[#07142B]/80 backdrop-blur-xs border border-sky-400/30 rounded-lg px-2.5 py-1 text-[10px] font-mono text-sky-200">
            MODE: {activeSystem.toUpperCase()} · 72 BPM
          </div>

          {/* Bottom-Right Viewport Controls */}
          <div className="absolute bottom-3.5 right-3.5 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setAutoRotate((prev) => !prev)}
              className="bg-white/95 hover:bg-white border border-[#E5E7EB] text-[#111827] px-2.5 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 shadow-2xs cursor-pointer transition-colors"
            >
              {autoRotate ? <Pause className="w-3 h-3 text-[#0F766E]" /> : <Play className="w-3 h-3 text-[#0F766E]" />}
              <span>{autoRotate ? 'Pause' : 'Rotate'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                resetTriggerRef.current += 1;
              }}
              aria-label="Reset 3D camera angle"
              className="bg-white/95 hover:bg-white border border-[#E5E7EB] text-[#6B7280] hover:text-[#111827] p-1.5 rounded-lg shadow-2xs cursor-pointer transition-colors"
            >
              <RotateCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Clinical Readout Sidebar */}
        <div className="lg:col-span-5 p-6 bg-white flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div>
              <span className="text-[10px] font-mono uppercase tracking-wider text-[#6B7280] block">
                Active Case Telemetry
              </span>
              <h3 className="text-base font-bold text-[#111827] mt-1">{patientName}</h3>
              <p className="text-xs text-[#0F766E] font-medium mt-0.5">{disease}</p>
              <p className="text-xs text-[#6B7280] mt-0.5">{hospitalName}</p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="bg-[#FAF9F6] border border-[#E5E7EB] rounded-xl p-3">
                <span className="text-[10px] font-mono text-[#6B7280] uppercase block">Cardiac Pulse</span>
                <span className="text-lg font-bold text-[#111827] tabular-nums mt-0.5 block">72 BPM</span>
                <span className="text-[10px] text-[#059669] font-medium">Sinus rhythm</span>
              </div>
              <div className="bg-[#FAF9F6] border border-[#E5E7EB] rounded-xl p-3">
                <span className="text-[10px] font-mono text-[#6B7280] uppercase block">SpO₂ Saturation</span>
                <span className="text-lg font-bold text-[#111827] tabular-nums mt-0.5 block">98%</span>
                <span className="text-[10px] text-[#059669] font-medium">Respiratory normal</span>
              </div>
            </div>

            <div className="bg-[#FAF9F6] border border-[#E5E7EB] rounded-xl p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#6B7280] font-medium">AI Clinical Trust Index</span>
                <span className="font-bold text-[#111827] tabular-nums">{trustScore}%</span>
              </div>
              <div className="w-full bg-[#E5E7EB] h-1.5 rounded-full overflow-hidden">
                <div
                  className="bg-[#0F766E] h-full rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(100, Math.max(0, trustScore))}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] pt-1">
                <span className="text-[#6B7280]">Verification Status</span>
                <span className={`inline-flex items-center gap-1 font-semibold ${isVerified ? 'text-[#059669]' : 'text-amber-700'}`}>
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{isVerified ? 'Hospital Verified' : 'Pending Audit'}</span>
                </span>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-[#E5E7EB] text-[11px] text-[#6B7280] leading-relaxed">
            Real-time WebGL holographic mesh with concentric MRI scan rings, 72 BPM cardiac telemetry, neural cortex, and spinal alignment.
          </div>
        </div>
      </div>
    </div>
  );
}
