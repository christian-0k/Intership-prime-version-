import * as THREE from 'three';
import type { HardwareAssemblyId } from '../../services/firestoreService';
import {
  createBrushedMetalTexture,
  createContactShadowTexture,
  createPcbTexture,
  createPostDisplayTexture,
  createPsuStickerTexture,
  createRackPduDisplayTexture,
  createSwitchFaceplateTexture,
} from './proceduralTextures';

export interface InteractivePartRef {
  partId: string;
  object: THREE.Object3D;
  basePosition: THREE.Vector3;
  explodedOffset: THREE.Vector3;
  meshes: THREE.Mesh[];
}

export interface BuiltHardwareAssembly {
  root: THREE.Group;
  parts: Map<string, InteractivePartRef>;
  animatedSpinners: THREE.Object3D[];
  applyFaultVisuals: (faultedParts: Set<string>, repairedParts: Set<string>) => void;
  dispose: () => void;
}

function makeRoundedBoxGeometry(
  width: number,
  height: number,
  depth: number,
  radius: number,
  bevelThickness = 0.015
): THREE.ExtrudeGeometry {
  const w = Math.max(0.05, width - bevelThickness * 2);
  const d = Math.max(0.05, depth - bevelThickness * 2);
  const r = Math.min(radius, w * 0.4, d * 0.4);
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2 + r, -d / 2);
  shape.lineTo(w / 2 - r, -d / 2);
  shape.quadraticCurveTo(w / 2, -d / 2, w / 2, -d / 2 + r);
  shape.lineTo(w / 2, d / 2 - r);
  shape.quadraticCurveTo(w / 2, d / 2, w / 2 - r, d / 2);
  shape.lineTo(-w / 2 + r, d / 2);
  shape.quadraticCurveTo(-w / 2, d / 2, -w / 2, d / 2 - r);
  shape.lineTo(-w / 2, -d / 2 + r);
  shape.quadraticCurveTo(-w / 2, -d / 2, -w / 2 + r, -d / 2);

  const extrude = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.01, height - bevelThickness * 2),
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: bevelThickness,
    bevelThickness,
  });
  extrude.rotateX(-Math.PI / 2);
  extrude.center();
  return extrude;
}

function registerInteractivePart(
  parts: Map<string, InteractivePartRef>,
  partId: string,
  object: THREE.Object3D,
  explodedOffset: THREE.Vector3
) {
  object.userData.partId = partId;
  const meshes: THREE.Mesh[] = [];
  object.traverse((child) => {
    child.userData.partId = partId;
    if ((child as THREE.Mesh).isMesh) {
      const m = child as THREE.Mesh;
      m.layers.enable(1);
      m.castShadow = true;
      m.receiveShadow = true;
      meshes.push(m);
    }
  });
  parts.set(partId, {
    partId,
    object,
    basePosition: object.position.clone(),
    explodedOffset,
    meshes,
  });
}

function createFanRotor(
  bladeCount: number,
  radius: number,
  bladeMat: THREE.Material,
  hubMat: THREE.Material
): THREE.Group {
  const rotor = new THREE.Group();
  const hubGeo = new THREE.CylinderGeometry(radius * 0.28, radius * 0.3, 0.06, 20);
  const hub = new THREE.Mesh(hubGeo, hubMat);
  rotor.add(hub);

  const bladeGeo = new THREE.BoxGeometry(radius * 0.68, 0.018, radius * 0.24);
  for (let i = 0; i < bladeCount; i++) {
    const angle = (i / bladeCount) * Math.PI * 2;
    const pivot = new THREE.Group();
    pivot.rotation.y = angle;
    const blade = new THREE.Mesh(bladeGeo, bladeMat);
    blade.position.set(radius * 0.56, 0, 0);
    blade.rotation.x = 0.42;
    pivot.add(blade);
    rotor.add(pivot);
  }
  return rotor;
}

function addGroundShadowPlane(
  root: THREE.Group,
  width: number,
  depth: number,
  disposables: Array<{ dispose: () => void }>
) {
  const shadowTex = createContactShadowTexture();
  disposables.push(shadowTex);
  const geo = new THREE.PlaneGeometry(width, depth);
  const mat = new THREE.MeshBasicMaterial({
    map: shadowTex.texture,
    transparent: true,
    depthWrite: false,
  });
  disposables.push(geo, mat);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(0, 0.025, 0);
  root.add(mesh);
}

export function buildHardwareAssembly(
  assemblyId: HardwareAssemblyId,
  maxAnisotropy: number
): BuiltHardwareAssembly {
  const root = new THREE.Group();
  const parts = new Map<string, InteractivePartRef>();
  const animatedSpinners: THREE.Object3D[] = [];
  const disposables: Array<{ dispose: () => void }> = [];

  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Shared PBR material contrast palette (matte plastics >= 0.72 roughness vs bare/brushed metals 0.22–0.38)
  const brushedSteel = track(createBrushedMetalTexture('#334155', '#64748b', maxAnisotropy));
  const steelMat = track(
    new THREE.MeshStandardMaterial({
      map: brushedSteel.texture,
      metalness: 0.85,
      roughness: 0.3,
    })
  );
  const aluminumMat = track(
    new THREE.MeshStandardMaterial({
      color: '#cbd5e1',
      metalness: 0.9,
      roughness: 0.24,
    })
  );
  const copperMat = track(
    new THREE.MeshStandardMaterial({
      color: '#d97745',
      metalness: 0.88,
      roughness: 0.26,
    })
  );
  const goldContactMat = track(
    new THREE.MeshStandardMaterial({
      color: '#eab308',
      metalness: 0.92,
      roughness: 0.2,
    })
  );
  const mattePlasticMat = track(
    new THREE.MeshStandardMaterial({
      color: '#181e29',
      metalness: 0.04,
      roughness: 0.82,
    })
  );
  const rubberFootMat = track(
    new THREE.MeshStandardMaterial({
      color: '#0b0e14',
      metalness: 0.0,
      roughness: 0.92,
    })
  );
  const cyanAccentMat = track(
    new THREE.MeshStandardMaterial({
      color: '#06b6d4',
      metalness: 0.12,
      roughness: 0.45,
      emissive: '#083344',
      emissiveIntensity: 0.45,
    })
  );
  const emeraldLedMat = track(
    new THREE.MeshStandardMaterial({
      color: '#10b981',
      roughness: 0.35,
      emissive: '#10b981',
      emissiveIntensity: 0.9,
    })
  );
  const amberAlertMat = track(
    new THREE.MeshStandardMaterial({
      color: '#f59e0b',
      roughness: 0.35,
      emissive: '#f59e0b',
      emissiveIntensity: 1.0,
    })
  );

  // Dynamic status materials mutated on fault/repair
  const statusMaterials = new Map<string, THREE.MeshStandardMaterial>();

  if (assemblyId === 'atx_bench') {
    addGroundShadowPlane(root, 5.4, 3.8, disposables);

    // 1. Open-air Bench Frame (bottom-center grounded)
    const benchGroup = new THREE.Group();
    const deckGeo = track(makeRoundedBoxGeometry(3.8, 0.14, 2.5, 0.1, 0.02));
    const deck = new THREE.Mesh(deckGeo, steelMat);
    deck.position.set(0, 0.17, 0);
    benchGroup.add(deck);

    const footGeo = track(new THREE.CylinderGeometry(0.11, 0.14, 0.1, 16));
    const footPositions: Array<[number, number]> = [
      [-1.7, -1.05],
      [1.7, -1.05],
      [-1.7, 1.05],
      [1.7, 1.05],
    ];
    for (const [fx, fz] of footPositions) {
      const foot = new THREE.Mesh(footGeo, rubberFootMat);
      foot.position.set(fx, 0.05, fz);
      benchGroup.add(foot);
    }
    // 9 brass standoffs
    const standoffGeo = track(new THREE.CylinderGeometry(0.03, 0.03, 0.08, 8));
    for (const sx of [-1.25, -0.45, 0.35]) {
      for (const sz of [-0.85, 0, 0.85]) {
        const st = new THREE.Mesh(standoffGeo, goldContactMat);
        st.position.set(sx, 0.28, sz);
        benchGroup.add(st);
      }
    }
    root.add(benchGroup);
    registerInteractivePart(parts, 'bench_chassis', benchGroup, new THREE.Vector3(0, -0.35, 0));

    // 2. ATX Motherboard
    const moboGroup = new THREE.Group();
    moboGroup.position.set(-0.45, 0.35, 0);
    const pcbTex = track(createPcbTexture(maxAnisotropy));
    const pcbMat = track(
      new THREE.MeshStandardMaterial({
        map: pcbTex.texture,
        roughness: 0.68,
        metalness: 0.12,
      })
    );
    const pcbGeo = track(makeRoundedBoxGeometry(2.1, 0.06, 2.0, 0.05, 0.01));
    const pcbMesh = new THREE.Mesh(pcbGeo, pcbMat);
    moboGroup.add(pcbMesh);

    // VRM Heatsinks + Rear I/O shield
    const vrmGeo = track(new THREE.BoxGeometry(0.18, 0.26, 1.1));
    const vrm = new THREE.Mesh(vrmGeo, aluminumMat);
    vrm.position.set(-0.82, 0.16, -0.15);
    moboGroup.add(vrm);

    const vrmTopGeo = track(new THREE.BoxGeometry(0.85, 0.22, 0.18));
    const vrmTop = new THREE.Mesh(vrmTopGeo, aluminumMat);
    vrmTop.position.set(-0.22, 0.14, -0.82);
    moboGroup.add(vrmTop);

    // CPU Socket Retention Frame
    const socketGeo = track(new THREE.BoxGeometry(0.56, 0.06, 0.56));
    const socket = new THREE.Mesh(socketGeo, steelMat);
    socket.position.set(-0.18, 0.06, -0.16);
    moboGroup.add(socket);

    // PCIe x16 reinforced slot
    const pcieGeo = track(new THREE.BoxGeometry(1.15, 0.08, 0.1));
    const pcie = new THREE.Mesh(pcieGeo, aluminumMat);
    pcie.position.set(-0.22, 0.07, 0.62);
    moboGroup.add(pcie);

    root.add(moboGroup);
    registerInteractivePart(parts, 'motherboard', moboGroup, new THREE.Vector3(0, 0.15, 0));

    // 3. LatheGeometry + Rotor CPU Cooler
    const coolerGroup = new THREE.Group();
    coolerGroup.position.set(-0.63, 0.44, -0.16);
    const lathePts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.24, 0.0),
      new THREE.Vector2(0.24, 0.08),
      new THREE.Vector2(0.32, 0.14),
      new THREE.Vector2(0.34, 0.34),
      new THREE.Vector2(0.28, 0.36),
      new THREE.Vector2(0.0, 0.36),
    ];
    const sinkGeo = track(new THREE.LatheGeometry(lathePts, 28));
    const sinkMesh = new THREE.Mesh(sinkGeo, copperMat);
    coolerGroup.add(sinkMesh);

    // Fin rings
    const finGeo = track(new THREE.CylinderGeometry(0.36, 0.36, 0.015, 28));
    for (let f = 0; f < 5; f++) {
      const fin = new THREE.Mesh(finGeo, aluminumMat);
      fin.position.y = 0.13 + f * 0.045;
      coolerGroup.add(fin);
    }

    const shroudGeo = track(new THREE.CylinderGeometry(0.38, 0.38, 0.09, 28, 1, true));
    const shroudMat = track(
      new THREE.MeshStandardMaterial({
        color: '#1e293b',
        roughness: 0.78,
        metalness: 0.1,
        side: THREE.DoubleSide,
      })
    );
    const shroud = new THREE.Mesh(shroudGeo, shroudMat);
    shroud.position.y = 0.4;
    coolerGroup.add(shroud);

    const rotor = createFanRotor(7, 0.34, mattePlasticMat, cyanAccentMat);
    rotor.position.y = 0.4;
    coolerGroup.add(rotor);
    animatedSpinners.push(rotor);

    root.add(coolerGroup);
    registerInteractivePart(parts, 'cpu_cooler', coolerGroup, new THREE.Vector3(0, 0.95, 0));

    // 4. Dual DDR4 DIMM Modules (A2 and B2)
    const makeDimm = (partId: string, zOff: number, xOff: number, initialFault: boolean) => {
      const dimmGroup = new THREE.Group();
      dimmGroup.position.set(xOff, 0.56, zOff);
      const bodyGeo = track(makeRoundedBoxGeometry(0.07, 0.34, 0.92, 0.015, 0.008));
      const spreaderMat = track(
        new THREE.MeshStandardMaterial({
          color: initialFault ? '#92400e' : '#1e293b',
          metalness: 0.65,
          roughness: 0.34,
        })
      );
      statusMaterials.set(partId, spreaderMat);
      const body = new THREE.Mesh(bodyGeo, spreaderMat);
      dimmGroup.add(body);

      const pinsGeo = track(new THREE.BoxGeometry(0.04, 0.05, 0.88));
      const pins = new THREE.Mesh(pinsGeo, goldContactMat);
      pins.position.y = -0.18;
      dimmGroup.add(pins);

      const barGeo = track(new THREE.BoxGeometry(0.075, 0.035, 0.88));
      const barMat = track(
        new THREE.MeshStandardMaterial({
          color: initialFault ? '#f59e0b' : '#06b6d4',
          emissive: initialFault ? '#f59e0b' : '#0891b2',
          emissiveIntensity: 0.85,
          roughness: 0.3,
        })
      );
      statusMaterials.set(`${partId}_led`, barMat);
      const bar = new THREE.Mesh(barGeo, barMat);
      bar.position.y = 0.17;
      dimmGroup.add(bar);

      root.add(dimmGroup);
      registerInteractivePart(
        parts,
        partId,
        dimmGroup,
        new THREE.Vector3(partId === 'dimm_b2' ? 0.45 : 0.25, 0.85, 0)
      );
    };

    makeDimm('dimm_a2', -0.18, 0.06, false);
    makeDimm('dimm_b2', -0.18, 0.22, false);

    // 5. M.2 NVMe SSD
    const nvmeGroup = new THREE.Group();
    nvmeGroup.position.set(-0.62, 0.42, 0.34);
    const nvmeGeo = track(new THREE.BoxGeometry(0.68, 0.04, 0.18));
    const nvme = new THREE.Mesh(nvmeGeo, mattePlasticMat);
    nvmeGroup.add(nvme);
    const nvmePlateGeo = track(new THREE.BoxGeometry(0.56, 0.02, 0.16));
    const nvmePlate = new THREE.Mesh(nvmePlateGeo, copperMat);
    nvmePlate.position.y = 0.03;
    nvmeGroup.add(nvmePlate);
    root.add(nvmeGroup);
    registerInteractivePart(parts, 'nvme_ssd', nvmeGroup, new THREE.Vector3(-0.3, 0.65, 0.4));

    // 6. 7-Segment POST Diagnostic Display
    const postGroup = new THREE.Group();
    postGroup.position.set(-1.12, 0.44, 0.72);
    const postTex = track(createPostDisplayTexture('0x7F', true, maxAnisotropy));
    const postMat = track(
      new THREE.MeshStandardMaterial({
        map: postTex.texture,
        emissive: '#064e3b',
        emissiveIntensity: 0.5,
        roughness: 0.4,
      })
    );
    statusMaterials.set('post_display', postMat);
    const postGeo = track(new THREE.BoxGeometry(0.42, 0.11, 0.24));
    const postMesh = new THREE.Mesh(postGeo, postMat);
    postGroup.add(postMesh);
    root.add(postGroup);
    registerInteractivePart(parts, 'post_display', postGroup, new THREE.Vector3(-0.45, 0.6, 0.45));

    // 7. 650W Modular ATX Power Supply Unit
    const psuGroup = new THREE.Group();
    psuGroup.position.set(1.22, 0.56, -0.15);
    const psuBodyGeo = track(makeRoundedBoxGeometry(0.95, 0.64, 1.15, 0.04, 0.015));
    const psuBody = new THREE.Mesh(psuBodyGeo, mattePlasticMat);
    psuGroup.add(psuBody);

    const stickerTex = track(createPsuStickerTexture(true, maxAnisotropy));
    const stickerMat = track(
      new THREE.MeshStandardMaterial({
        map: stickerTex.texture,
        roughness: 0.5,
        metalness: 0.08,
      })
    );
    statusMaterials.set('psu_sticker', stickerMat);
    const stickerGeo = track(new THREE.PlaneGeometry(0.86, 0.46));
    const sticker = new THREE.Mesh(stickerGeo, stickerMat);
    sticker.position.set(0, 0.325, 0);
    sticker.rotation.x = -Math.PI / 2;
    psuGroup.add(sticker);

    const psuLedGeo = track(new THREE.BoxGeometry(0.14, 0.08, 0.04));
    const psuLedMat = track(emeraldLedMat.clone());
    statusMaterials.set('psu_unit_led', psuLedMat);
    const psuLed = new THREE.Mesh(psuLedGeo, psuLedMat);
    psuLed.position.set(-0.3, 0.12, 0.58);
    psuGroup.add(psuLed);

    root.add(psuGroup);
    registerInteractivePart(parts, 'psu_unit', psuGroup, new THREE.Vector3(0.85, 0.45, 0));

    // 8. 24-Pin Braided ATX Cable Harness (TubeGeometry)
    const harnessGroup = new THREE.Group();
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.82, 0.48, 0.18),
      new THREE.Vector3(0.68, 0.72, 0.25),
      new THREE.Vector3(0.54, 0.56, 0.08),
      new THREE.Vector3(0.45, 0.42, -0.08),
    ]);
    const tubeGeo = track(new THREE.TubeGeometry(curve, 24, 0.045, 10, false));
    const harnessMat = track(
      new THREE.MeshStandardMaterial({
        color: '#0f172a',
        roughness: 0.85,
        metalness: 0.05,
      })
    );
    statusMaterials.set('atx_harness', harnessMat);
    const tube = new THREE.Mesh(tubeGeo, harnessMat);
    harnessGroup.add(tube);

    const plugGeo = track(new THREE.BoxGeometry(0.1, 0.11, 0.34));
    const plug = new THREE.Mesh(plugGeo, mattePlasticMat);
    plug.position.set(0.45, 0.42, -0.08);
    harnessGroup.add(plug);

    root.add(harnessGroup);
    registerInteractivePart(parts, 'atx_harness', harnessGroup, new THREE.Vector3(0.4, 0.7, 0.25));
  } else if (assemblyId === 'catalyst_switch') {
    addGroundShadowPlane(root, 5.4, 3.6, disposables);

    // 1. 1U Aluminum Switch Chassis
    const chassisGroup = new THREE.Group();
    chassisGroup.position.set(0, 0.34, 0);
    const bodyGeo = track(makeRoundedBoxGeometry(3.8, 0.54, 2.1, 0.04, 0.015));
    const body = new THREE.Mesh(bodyGeo, steelMat);
    chassisGroup.add(body);

    const faceTex = track(createSwitchFaceplateTexture(true, maxAnisotropy));
    const faceMat = track(
      new THREE.MeshStandardMaterial({
        map: faceTex.texture,
        roughness: 0.46,
        metalness: 0.3,
      })
    );
    statusMaterials.set('switch_faceplate', faceMat);
    const faceGeo = track(new THREE.PlaneGeometry(3.72, 0.48));
    const face = new THREE.Mesh(faceGeo, faceMat);
    face.position.set(0, 0.0, 1.055);
    chassisGroup.add(face);

    const topBadgeGeo = track(new THREE.BoxGeometry(2.6, 0.02, 0.4));
    const topBadge = new THREE.Mesh(topBadgeGeo, cyanAccentMat);
    topBadge.position.set(-0.2, 0.275, 0.4);
    chassisGroup.add(topBadge);

    root.add(chassisGroup);
    registerInteractivePart(parts, 'switch_chassis', chassisGroup, new THREE.Vector3(0, 0.35, 0));

    // 2. Rack Mount Ears
    const earsGroup = new THREE.Group();
    const earGeo = track(new THREE.BoxGeometry(0.24, 0.52, 0.06));
    const leftEar = new THREE.Mesh(earGeo, aluminumMat);
    leftEar.position.set(-2.0, 0.34, 1.02);
    const rightEar = new THREE.Mesh(earGeo, aluminumMat);
    rightEar.position.set(2.0, 0.34, 1.02);
    earsGroup.add(leftEar, rightEar);
    root.add(earsGroup);
    registerInteractivePart(parts, 'rack_ears', earsGroup, new THREE.Vector3(0, 0, 0.65));

    // 3. 24x RJ-45 Port Bank using InstancedMesh
    const rj45Group = new THREE.Group();
    const portGeo = track(new THREE.BoxGeometry(0.11, 0.1, 0.14));
    const portMat = track(
      new THREE.MeshStandardMaterial({
        color: '#0b1220',
        metalness: 0.45,
        roughness: 0.5,
      })
    );
    const portInst = new THREE.InstancedMesh(portGeo, portMat, 24);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 24; i++) {
      const col = Math.floor(i / 2);
      const row = i % 2;
      const groupGap = Math.floor(col / 4) * 0.08;
      dummy.position.set(-1.35 + col * 0.145 + groupGap, row === 0 ? 0.42 : 0.28, 1.05);
      dummy.updateMatrix();
      portInst.setMatrixAt(i, dummy.matrix);
    }
    portInst.instanceMatrix.needsUpdate = true;
    portInst.computeBoundingSphere();
    rj45Group.add(portInst);
    root.add(rj45Group);
    registerInteractivePart(parts, 'rj45_bank', rj45Group, new THREE.Vector3(-0.3, 0.4, 0.75));

    // 4. 4x SFP+ Cage Bank
    const cageGroup = new THREE.Group();
    const cageGeo = track(new THREE.BoxGeometry(0.76, 0.32, 0.32));
    const cage = new THREE.Mesh(cageGeo, aluminumMat);
    cage.position.set(1.26, 0.34, 0.96);
    cageGroup.add(cage);
    root.add(cageGroup);
    registerInteractivePart(parts, 'sfp_cages', cageGroup, new THREE.Vector3(0.45, 0.35, 0.7));

    // 5. SFP-10G-SR Transceiver (Gi1/0/1) with bail handle
    const sfpGroup = new THREE.Group();
    sfpGroup.position.set(1.04, 0.34, 1.18);
    const sfpBodyGeo = track(new THREE.BoxGeometry(0.13, 0.11, 0.36));
    const sfpMat = track(
      new THREE.MeshStandardMaterial({
        color: '#e2e8f0',
        metalness: 0.9,
        roughness: 0.22,
      })
    );
    sfpGroup.add(new THREE.Mesh(sfpBodyGeo, sfpMat));

    const bailGeo = track(new THREE.BoxGeometry(0.14, 0.04, 0.12));
    const bailMat = track(
      new THREE.MeshStandardMaterial({
        color: '#06b6d4',
        emissive: '#0891b2',
        emissiveIntensity: 0.7,
        roughness: 0.35,
      })
    );
    statusMaterials.set('sfp_transceiver_1', bailMat);
    const bail = new THREE.Mesh(bailGeo, bailMat);
    bail.position.set(0, -0.02, 0.2);
    sfpGroup.add(bail);
    root.add(sfpGroup);
    registerInteractivePart(
      parts,
      'sfp_transceiver_1',
      sfpGroup,
      new THREE.Vector3(0.45, 0.2, 1.1)
    );

    // 6. Hot-Swap Rear PSU Bay A
    const psuAGroup = new THREE.Group();
    psuAGroup.position.set(-1.1, 0.34, -0.92);
    const psuABoxGeo = track(new THREE.BoxGeometry(0.95, 0.44, 0.56));
    const psuABox = new THREE.Mesh(psuABoxGeo, mattePlasticMat);
    const handleGeo = track(new THREE.BoxGeometry(0.4, 0.06, 0.08));
    const handle = new THREE.Mesh(handleGeo, cyanAccentMat);
    handle.position.set(0, 0, -0.3);
    psuAGroup.add(psuABox, handle);
    root.add(psuAGroup);
    registerInteractivePart(parts, 'switch_psu_a', psuAGroup, new THREE.Vector3(-0.35, 0.2, -0.9));

    // 7. Side Cooling Blowers
    const fanTrayGroup = new THREE.Group();
    fanTrayGroup.position.set(1.15, 0.34, -0.92);
    const trayGeo = track(new THREE.BoxGeometry(1.15, 0.44, 0.48));
    const tray = new THREE.Mesh(trayGeo, steelMat);
    fanTrayGroup.add(tray);

    const switchRotor = createFanRotor(6, 0.16, mattePlasticMat, emeraldLedMat);
    switchRotor.rotation.x = Math.PI / 2;
    switchRotor.position.set(-0.26, 0, -0.25);
    fanTrayGroup.add(switchRotor);
    animatedSpinners.push(switchRotor);

    const switchRotor2 = createFanRotor(6, 0.16, mattePlasticMat, emeraldLedMat);
    switchRotor2.rotation.x = Math.PI / 2;
    switchRotor2.position.set(0.26, 0, -0.25);
    fanTrayGroup.add(switchRotor2);
    animatedSpinners.push(switchRotor2);

    root.add(fanTrayGroup);
    registerInteractivePart(parts, 'switch_fans', fanTrayGroup, new THREE.Vector3(0.35, 0.2, -0.9));
  } else {
    // 12U Network Rack
    addGroundShadowPlane(root, 4.4, 4.0, disposables);

    // 1. Open-frame 12U Steel Rack Uprights
    const rackGroup = new THREE.Group();
    const postGeo = track(new THREE.BoxGeometry(0.12, 3.3, 0.12));
    const postCoords: Array<[number, number]> = [
      [-1.08, 0.84],
      [1.08, 0.84],
      [-1.08, -0.84],
      [1.08, -0.84],
    ];
    for (const [px, pz] of postCoords) {
      const post = new THREE.Mesh(postGeo, steelMat);
      post.position.set(px, 1.72, pz);
      rackGroup.add(post);
    }
    const baseGeo = track(makeRoundedBoxGeometry(2.45, 0.12, 2.0, 0.04, 0.015));
    const base = new THREE.Mesh(baseGeo, mattePlasticMat);
    base.position.set(0, 0.06, 0);
    rackGroup.add(base);

    const topGeo = track(makeRoundedBoxGeometry(2.45, 0.1, 2.0, 0.04, 0.015));
    const topCap = new THREE.Mesh(topGeo, steelMat);
    topCap.position.set(0, 3.4, 0);
    rackGroup.add(topCap);

    // Instanced rack unit cage nuts
    const nutGeo = track(new THREE.BoxGeometry(0.06, 0.04, 0.04));
    const nutInst = new THREE.InstancedMesh(nutGeo, aluminumMat, 24);
    const dummy = new THREE.Object3D();
    for (let u = 0; u < 12; u++) {
      const y = 0.38 + u * 0.25;
      dummy.position.set(-1.02, y, 0.88);
      dummy.updateMatrix();
      nutInst.setMatrixAt(u * 2, dummy.matrix);
      dummy.position.set(1.02, y, 0.88);
      dummy.updateMatrix();
      nutInst.setMatrixAt(u * 2 + 1, dummy.matrix);
    }
    nutInst.instanceMatrix.needsUpdate = true;
    nutInst.computeBoundingSphere();
    rackGroup.add(nutInst);

    root.add(rackGroup);
    registerInteractivePart(parts, 'rack_frame', rackGroup, new THREE.Vector3(0, 0, -0.45));

    // 2. Top-of-Rack Aggregation Switch (U11)
    const torGroup = new THREE.Group();
    torGroup.position.set(0, 2.95, 0);
    const torGeo = track(makeRoundedBoxGeometry(2.04, 0.24, 1.56, 0.03, 0.01));
    torGroup.add(new THREE.Mesh(torGeo, steelMat));
    const torStrip = new THREE.Mesh(
      track(new THREE.BoxGeometry(1.75, 0.06, 0.04)),
      cyanAccentMat
    );
    torStrip.position.set(0, 0.04, 0.78);
    torGroup.add(torStrip);
    const torLedMat = track(emeraldLedMat.clone());
    statusMaterials.set('tor_switch_led', torLedMat);
    const torLed = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.06, 0.05)), torLedMat);
    torLed.position.set(-0.76, -0.03, 0.78);
    torGroup.add(torLed);
    root.add(torGroup);
    registerInteractivePart(parts, 'tor_switch', torGroup, new THREE.Vector3(0, 0.45, 0.85));

    // 3. Cat6A Keystone Patch Panel (U9)
    const patchGroup = new THREE.Group();
    patchGroup.position.set(0, 2.45, 0.36);
    const panelGeo = track(makeRoundedBoxGeometry(2.04, 0.22, 0.84, 0.02, 0.01));
    patchGroup.add(new THREE.Mesh(panelGeo, mattePlasticMat));
    const portRowGeo = track(new THREE.BoxGeometry(1.72, 0.08, 0.06));
    const portRow = new THREE.Mesh(portRowGeo, goldContactMat);
    portRow.position.set(0, 0, 0.42);
    patchGroup.add(portRow);
    root.add(patchGroup);
    registerInteractivePart(parts, 'patch_panel', patchGroup, new THREE.Vector3(-0.35, 0.2, 0.75));

    // 4. Cat6A Patch Cables Harness (TubeGeometry jumpers)
    const cablesGroup = new THREE.Group();
    const cableMatA = track(
      new THREE.MeshStandardMaterial({
        color: '#0284c7',
        roughness: 0.7,
        metalness: 0.05,
      })
    );
    const cableMatFault = track(
      new THREE.MeshStandardMaterial({
        color: '#0ea5e9',
        roughness: 0.65,
        metalness: 0.05,
      })
    );
    statusMaterials.set('patch_cables', cableMatFault);
    const xPositions = [-0.55, -0.2, 0.2, 0.55];
    xPositions.forEach((xp, idx) => {
      const c = new THREE.CatmullRomCurve3([
        new THREE.Vector3(xp, 2.94, 0.8),
        new THREE.Vector3(xp + 0.08, 2.74, 1.02),
        new THREE.Vector3(xp, 2.46, 0.8),
      ]);
      const g = track(new THREE.TubeGeometry(c, 16, 0.024, 8, false));
      cablesGroup.add(new THREE.Mesh(g, idx === 1 ? cableMatFault : cableMatA));
    });
    root.add(cablesGroup);
    registerInteractivePart(parts, 'patch_cables', cablesGroup, new THREE.Vector3(0.3, 0.25, 1.15));

    // 5. Compute Node 01 (U6)
    const node1Group = new THREE.Group();
    node1Group.position.set(0, 1.72, 0);
    const nodeGeo = track(makeRoundedBoxGeometry(2.04, 0.26, 1.62, 0.03, 0.01));
    node1Group.add(new THREE.Mesh(nodeGeo, aluminumMat));
    const bezel1 = new THREE.Mesh(
      track(new THREE.BoxGeometry(1.88, 0.18, 0.05)),
      mattePlasticMat
    );
    bezel1.position.set(0, 0, 0.81);
    node1Group.add(bezel1);
    root.add(node1Group);
    registerInteractivePart(parts, 'compute_node_1', node1Group, new THREE.Vector3(-0.35, 0.08, 0.75));

    // 6. Compute Node 02 (U4)
    const node2Group = new THREE.Group();
    node2Group.position.set(0, 1.24, 0);
    node2Group.add(new THREE.Mesh(nodeGeo, aluminumMat));
    const bezel2 = new THREE.Mesh(
      track(new THREE.BoxGeometry(1.88, 0.18, 0.05)),
      mattePlasticMat
    );
    bezel2.position.set(0, 0, 0.81);
    node2Group.add(bezel2);
    root.add(node2Group);
    registerInteractivePart(parts, 'compute_node_2', node2Group, new THREE.Vector3(0.35, -0.05, 0.75));

    // 7. Bottom Smart-UPS & Metered PDU (U1-U2)
    const pduGroup = new THREE.Group();
    pduGroup.position.set(0, 0.52, 0);
    const pduBoxGeo = track(makeRoundedBoxGeometry(2.04, 0.48, 1.64, 0.03, 0.012));
    pduGroup.add(new THREE.Mesh(pduBoxGeo, mattePlasticMat));

    const pduTex = track(createRackPduDisplayTexture(true, maxAnisotropy));
    const pduScreenMat = track(
      new THREE.MeshStandardMaterial({
        map: pduTex.texture,
        roughness: 0.35,
        emissive: '#083344',
        emissiveIntensity: 0.45,
      })
    );
    statusMaterials.set('rack_pdu_screen', pduScreenMat);
    const screenGeo = track(new THREE.PlaneGeometry(1.42, 0.34));
    const screen = new THREE.Mesh(screenGeo, pduScreenMat);
    screen.position.set(-0.18, 0.02, 0.825);
    pduGroup.add(screen);

    const breakerMat = track(emeraldLedMat.clone());
    statusMaterials.set('rack_pdu_breaker', breakerMat);
    const breaker = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.16, 0.08)), breakerMat);
    breaker.position.set(0.72, 0, 0.82);
    pduGroup.add(breaker);

    root.add(pduGroup);
    registerInteractivePart(parts, 'rack_pdu', pduGroup, new THREE.Vector3(0, -0.1, 0.95));
  }

  // Dynamic fault & repair texture/material updater
  let activeDynamicTextures: Array<{ dispose: () => void }> = [];
  const applyFaultVisuals = (faultedParts: Set<string>, repairedParts: Set<string>) => {
    activeDynamicTextures.forEach((d) => d.dispose());
    activeDynamicTextures = [];

    if (assemblyId === 'atx_bench') {
      const psuFault = faultedParts.has('psu_unit') && !repairedParts.has('psu_unit');
      const psuStickerMat = statusMaterials.get('psu_sticker');
      if (psuStickerMat) {
        const nextTex = createPsuStickerTexture(!psuFault, maxAnisotropy);
        activeDynamicTextures.push(nextTex);
        psuStickerMat.map = nextTex.texture;
        psuStickerMat.needsUpdate = true;
      }
      const psuLedMat = statusMaterials.get('psu_unit_led');
      if (psuLedMat) {
        psuLedMat.color.set(psuFault ? '#f59e0b' : '#10b981');
        psuLedMat.emissive.set(psuFault ? '#f59e0b' : '#10b981');
      }

      const dimmFault = faultedParts.has('dimm_b2') && !repairedParts.has('dimm_b2');
      const dimmMat = statusMaterials.get('dimm_b2');
      const dimmLed = statusMaterials.get('dimm_b2_led');
      if (dimmMat) dimmMat.color.set(dimmFault ? '#92400e' : '#1e293b');
      if (dimmLed) {
        dimmLed.color.set(dimmFault ? '#f59e0b' : '#06b6d4');
        dimmLed.emissive.set(dimmFault ? '#f59e0b' : '#0891b2');
      }

      const postMat = statusMaterials.get('post_display');
      if (postMat) {
        const postTex = createPostDisplayTexture(dimmFault ? '0x55' : '0x7F', !dimmFault, maxAnisotropy);
        activeDynamicTextures.push(postTex);
        postMat.map = postTex.texture;
        postMat.emissive.set(dimmFault ? '#78350f' : '#064e3b');
        postMat.needsUpdate = true;
      }
    } else if (assemblyId === 'catalyst_switch') {
      const sfpFault =
        faultedParts.has('sfp_transceiver_1') && !repairedParts.has('sfp_transceiver_1');
      const faceMat = statusMaterials.get('switch_faceplate');
      if (faceMat) {
        const faceTex = createSwitchFaceplateTexture(!sfpFault, maxAnisotropy);
        activeDynamicTextures.push(faceTex);
        faceMat.map = faceTex.texture;
        faceMat.needsUpdate = true;
      }
      const bailMat = statusMaterials.get('sfp_transceiver_1');
      if (bailMat) {
        bailMat.color.set(sfpFault ? '#f59e0b' : '#06b6d4');
        bailMat.emissive.set(sfpFault ? '#f59e0b' : '#0891b2');
      }
    } else {
      const pduFault = faultedParts.has('rack_pdu') && !repairedParts.has('rack_pdu');
      const patchFault = faultedParts.has('patch_cables') && !repairedParts.has('patch_cables');
      const pduScreenMat = statusMaterials.get('rack_pdu_screen');
      if (pduScreenMat) {
        const tex = createRackPduDisplayTexture(!pduFault, maxAnisotropy);
        activeDynamicTextures.push(tex);
        pduScreenMat.map = tex.texture;
        pduScreenMat.needsUpdate = true;
      }
      const breakerMat = statusMaterials.get('rack_pdu_breaker');
      if (breakerMat) {
        breakerMat.color.set(pduFault ? '#f59e0b' : '#10b981');
        breakerMat.emissive.set(pduFault ? '#f59e0b' : '#10b981');
      }
      const cableMat = statusMaterials.get('patch_cables');
      if (cableMat) {
        cableMat.color.set(patchFault ? '#f59e0b' : '#0ea5e9');
      }
      const torLed = statusMaterials.get('tor_switch_led');
      if (torLed) {
        torLed.color.set(patchFault || pduFault ? '#f59e0b' : '#10b981');
        torLed.emissive.set(patchFault || pduFault ? '#f59e0b' : '#10b981');
      }
    }
  };

  return {
    root,
    parts,
    animatedSpinners,
    applyFaultVisuals,
    dispose: () => {
      activeDynamicTextures.forEach((d) => d.dispose());
      disposables.forEach((d) => d.dispose());
    },
  };
}
