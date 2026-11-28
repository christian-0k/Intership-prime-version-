import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { HardwareAssemblyId } from '../../services/firestoreService';
import type { CameraPreset } from './hardwareSimTypes';
import { buildHardwareAssembly, BuiltHardwareAssembly } from './hardwareAssemblies';

interface HardwareMaintenanceCanvasProps {
  assemblyId: HardwareAssemblyId;
  explodedPercent: number;
  cameraPreset: CameraPreset;
  cameraTrigger: number;
  selectedPartId: string | null;
  hoveredPartId: string | null;
  faultedParts: Set<string>;
  repairedParts: Set<string>;
  onPartHover: (partId: string | null) => void;
  onPartClick: (partId: string) => void;
}

const _pointer = new THREE.Vector2();
const _raycaster = new THREE.Raycaster();
const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();
const _desiredPartPos = new THREE.Vector3();
const _swProbeRegex = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i;

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : '';
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    return _swProbeRegex.test(rendererStr);
  } catch {
    return false;
  }
}

function getPresetCamera(
  assemblyId: HardwareAssemblyId,
  preset: CameraPreset
): { pos: [number, number, number]; target: [number, number, number] } {
  if (assemblyId === 'network_rack') {
    switch (preset) {
      case 'front':
        return { pos: [0, 1.85, 5.1], target: [0, 1.65, 0] };
      case 'top':
        return { pos: [0.2, 5.4, 2.2], target: [0, 1.6, 0] };
      case 'close':
        return { pos: [1.4, 2.4, 2.8], target: [0, 2.2, 0.35] };
      default:
        return { pos: [3.2, 2.55, 4.35], target: [0, 1.65, 0] };
    }
  }
  if (assemblyId === 'catalyst_switch') {
    switch (preset) {
      case 'front':
        return { pos: [0, 0.72, 4.1], target: [0, 0.35, 0] };
      case 'top':
        return { pos: [0, 4.2, 0.45], target: [0, 0.35, 0] };
      case 'close':
        return { pos: [1.55, 0.85, 2.2], target: [1.05, 0.35, 0.85] };
      default:
        return { pos: [2.85, 1.95, 3.3], target: [0, 0.35, 0] };
    }
  }
  // atx_bench
  switch (preset) {
    case 'front':
      return { pos: [0, 1.45, 4.1], target: [0, 0.45, 0] };
    case 'top':
      return { pos: [0, 4.4, 0.35], target: [0, 0.4, 0] };
    case 'close':
      return { pos: [0.95, 1.35, 1.95], target: [0.25, 0.45, -0.05] };
    default:
      return { pos: [2.95, 2.45, 3.25], target: [0, 0.42, 0] };
  }
}

export const HardwareMaintenanceCanvas: React.FC<HardwareMaintenanceCanvasProps> = ({
  assemblyId,
  explodedPercent,
  cameraPreset,
  cameraTrigger,
  selectedPartId,
  hoveredPartId,
  faultedParts,
  repairedParts,
  onPartHover,
  onPartClick,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [contextLost, setContextLost] = useState(false);
  const [mountNonce, setMountNonce] = useState(0);

  // Latest props ref so Three.js loop reads fresh state without re-creating renderer
  const stateRef = useRef({
    explodedFactor: explodedPercent / 100,
    selectedPartId,
    hoveredPartId,
    onPartHover,
    onPartClick,
    cameraMoving: false,
  });
  stateRef.current.explodedFactor = explodedPercent / 100;
  stateRef.current.selectedPartId = selectedPartId;
  stateRef.current.hoveredPartId = hoveredPartId;
  stateRef.current.onPartHover = onPartHover;
  stateRef.current.onPartClick = onPartClick;

  const assemblyRef = useRef<BuiltHardwareAssembly | null>(null);
  const requestRenderRef = useRef<() => void>(() => {});
  const cameraMoveRef = useRef<(preset: CameraPreset) => void>(() => {});

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = Math.max(320, container.clientWidth);
    const height = Math.max(240, container.clientHeight);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#070b14');
    scene.fog = new THREE.Fog('#070b14', 10, 26);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    // Floor technical grid plane
    const gridHelper = new THREE.GridHelper(18, 36, '#1e293b', '#0f172a');
    gridHelper.position.y = 0;
    scene.add(gridHelper);

    // Three-point lighting
    const hemiLight = new THREE.HemisphereLight('#bae6fd', '#0f172a', 0.65);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#fff4e6', 2.4);
    keyLight.position.set(4.5, 7.2, 5.2);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 20;
    keyLight.shadow.camera.left = -4;
    keyLight.shadow.camera.right = 4;
    keyLight.shadow.camera.top = 4;
    keyLight.shadow.camera.bottom = -4;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#38bdf8', 0.9);
    rimLight.position.set(-4.5, 3.2, -4.8);
    scene.add(rimLight);

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 60);
    camera.layers.enable(1);
    const initialCam = getPresetCamera(assemblyId, cameraPreset);
    camera.position.set(...initialCam.pos);
    _targetPos.set(...initialCam.pos);
    _targetLook.set(...initialCam.target);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...initialCam.target);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 1.4;
    controls.maxDistance = 12;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.update();

    // Build selected hardware model
    const maxAniso = isSoftwareGl ? 1 : Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const built = buildHardwareAssembly(assemblyId, maxAniso);
    assemblyRef.current = built;
    built.applyFaultVisuals(faultedParts, repairedParts);
    scene.add(built.root);

    cameraMoveRef.current = (preset: CameraPreset) => {
      const cfg = getPresetCamera(assemblyId, preset);
      _targetPos.set(...cfg.pos);
      _targetLook.set(...cfg.target);
      stateRef.current.cameraMoving = true;
      requestRenderRef.current();
    };

    // Raycaster setup (layer 1 only)
    _raycaster.layers.set(1);

    let rafId = 0;
    let renderScheduled = false;
    let lastRenderTs = 0;
    let lastHoverCheck = 0;
    let lastFrameTime = performance.now();
    let destroyed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (isSoftwareGl && typeof gl.fenceSync === 'function') {
        const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (fence) {
          gl.flush();
          const poll = () => {
            if (destroyed) {
              gl.deleteSync(fence);
              return;
            }
            const status = gl.clientWaitSync(fence, 0, 0);
            if (status === gl.TIMEOUT_EXPIRED) {
              requestAnimationFrame(poll);
            } else {
              gl.deleteSync(fence);
              cb();
            }
          };
          requestAnimationFrame(poll);
          return;
        }
      }
      requestAnimationFrame(cb);
    };

    const tick = (now: number) => {
      renderScheduled = false;
      if (destroyed) return;
      if (isSoftwareGl && now - lastRenderTs < 75) {
        rafId = requestAnimationFrame(tick);
        renderScheduled = true;
        return;
      }

      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
      lastFrameTime = now;
      lastRenderTs = now;

      let needsAnotherFrame = false;

      // Spin cooling rotors smoothly when not faulted at thermal stall
      if (built.animatedSpinners.length > 0 && !isSoftwareGl) {
        const spinSpeed = 7.5 * dt;
        for (const spinner of built.animatedSpinners) {
          spinner.rotation.y += spinSpeed;
        }
        needsAnotherFrame = true;
      }

      // Smoothly damp exploded view offsets
      const factor = stateRef.current.explodedFactor;
      built.parts.forEach((part) => {
        _desiredPartPos
          .copy(part.basePosition)
          .addScaledVector(part.explodedOffset, factor);
        if (part.object.position.distanceToSquared(_desiredPartPos) > 0.00002) {
          part.object.position.x = THREE.MathUtils.damp(
            part.object.position.x,
            _desiredPartPos.x,
            10,
            dt
          );
          part.object.position.y = THREE.MathUtils.damp(
            part.object.position.y,
            _desiredPartPos.y,
            10,
            dt
          );
          part.object.position.z = THREE.MathUtils.damp(
            part.object.position.z,
            _desiredPartPos.z,
            10,
            dt
          );
          needsAnotherFrame = true;
        }
      });

      // Smoothly damp camera preset transitions
      if (stateRef.current.cameraMoving) {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetPos.x, 7, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetPos.y, 7, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetPos.z, 7, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetLook.x, 7, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetLook.y, 7, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetLook.z, 7, dt);
        if (
          camera.position.distanceToSquared(_targetPos) < 0.001 &&
          controls.target.distanceToSquared(_targetLook) < 0.001
        ) {
          stateRef.current.cameraMoving = false;
        } else {
          needsAnotherFrame = true;
        }
      }

      const controlsChanged = controls.update();
      if (controlsChanged) needsAnotherFrame = true;

      // Subtle emissive highlight on hovered / selected part
      built.parts.forEach((part, id) => {
        const isSel = stateRef.current.selectedPartId === id;
        const isHov = stateRef.current.hoveredPartId === id;
        for (const m of part.meshes) {
          const mat = m.material as THREE.MeshStandardMaterial;
          if (!mat || !mat.emissive) continue;
          if (m.userData._origEmissiveHex === undefined) {
            m.userData._origEmissiveHex = mat.emissive.getHex();
            m.userData._origEmissiveIntensity = mat.emissiveIntensity;
          }
          if (isSel) {
            mat.emissive.setHex(0x0ea5e9);
            mat.emissiveIntensity = 0.45;
          } else if (isHov) {
            mat.emissive.setHex(0x38bdf8);
            mat.emissiveIntensity = 0.28;
          } else {
            mat.emissive.setHex(m.userData._origEmissiveHex);
            mat.emissiveIntensity = m.userData._origEmissiveIntensity;
          }
        }
      });

      renderer.render(scene, camera);

      if (needsAnotherFrame) {
        afterDraw(() => {
          if (!destroyed) requestRender();
        });
      }
    };

    const requestRender = () => {
      if (destroyed || renderScheduled) return;
      renderScheduled = true;
      rafId = requestAnimationFrame(tick);
    };
    requestRenderRef.current = requestRender;

    const handleControlChange = () => {
      requestRender();
    };
    const handleControlStart = () => {
      stateRef.current.cameraMoving = false;
    };
    controls.addEventListener('change', handleControlChange);
    controls.addEventListener('start', handleControlStart);

    // Pointer hover & click raycasting
    let pointerDownX = 0;
    let pointerDownY = 0;
    const findHitPartId = (clientX: number, clientY: number): string | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      _pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_pointer, camera);
      const hits = _raycaster.intersectObjects(built.root.children, true);
      if (hits.length === 0) return null;
      return (hits[0].object.userData?.partId as string) || null;
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
      if (dist > 6) return; // drag orbit, not click
      const hitId = findHitPartId(e.clientX, e.clientY);
      if (hitId) {
        stateRef.current.onPartClick(hitId);
        requestRender();
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverCheck < 50) return;
      lastHoverCheck = now;
      const hitId = findHitPartId(e.clientX, e.clientY);
      if (hitId !== stateRef.current.hoveredPartId) {
        renderer.domElement.style.cursor = hitId ? 'pointer' : 'grab';
        stateRef.current.onPartHover(hitId);
        requestRender();
      }
    };

    const domEl = renderer.domElement;
    domEl.style.cursor = 'grab';
    domEl.addEventListener('pointerdown', onPointerDown);
    domEl.addEventListener('pointerup', onPointerUp);
    domEl.addEventListener('pointermove', onPointerMove);

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
      requestRender();
    };
    domEl.addEventListener('webglcontextlost', onContextLost);
    domEl.addEventListener('webglcontextrestored', onContextRestored);

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(320, Math.floor(entry.contentRect.width));
      const h = Math.max(240, Math.floor(entry.contentRect.height));
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObserver.observe(container);

    requestRender();

    return () => {
      destroyed = true;
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.removeEventListener('change', handleControlChange);
      controls.removeEventListener('start', handleControlStart);
      controls.dispose();
      domEl.removeEventListener('pointerdown', onPointerDown);
      domEl.removeEventListener('pointerup', onPointerUp);
      domEl.removeEventListener('pointermove', onPointerMove);
      domEl.removeEventListener('webglcontextlost', onContextLost);
      domEl.removeEventListener('webglcontextrestored', onContextRestored);
      built.dispose();
      gridHelper.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (domEl.parentNode === container) {
        container.removeChild(domEl);
      }
      assemblyRef.current = null;
    };
  }, [assemblyId, mountNonce]);

  // Trigger render when exploded slider changes
  useEffect(() => {
    requestRenderRef.current();
  }, [explodedPercent, selectedPartId, hoveredPartId]);

  // Trigger camera preset damping when user picks a camera preset
  useEffect(() => {
    if (cameraTrigger > 0) {
      cameraMoveRef.current(cameraPreset);
    }
  }, [cameraPreset, cameraTrigger]);

  // Update dynamic procedural textures/LEDs on fault or repair changes
  useEffect(() => {
    if (assemblyRef.current) {
      assemblyRef.current.applyFaultVisuals(faultedParts, repairedParts);
      requestRenderRef.current();
    }
  }, [faultedParts, repairedParts]);

  return (
    <div className="relative w-full h-full bg-[#070b14] overflow-hidden select-none">
      <div ref={mountRef} className="w-full h-full" />
      {contextLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-950/90 z-30 p-6">
          <div className="max-w-sm rounded-xl border border-amber-500/40 bg-slate-900 p-5 text-center space-y-3 font-mono text-xs">
            <div className="text-amber-400 font-bold uppercase">WebGL Context Interrupted</div>
            <p className="text-slate-300 font-sans">
              Your browser suspended the 3D hardware graphics context. Click reload to re-initialize the bench.
            </p>
            <button
              type="button"
              onClick={() => {
                setContextLost(false);
                setMountNonce((n) => n + 1);
              }}
              className="px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 font-bold"
            >
              Reload 3D Bench
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
