import * as THREE from 'three';

export interface ProceduralTexHandle {
  texture: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas context unavailable');
  }
  return [canvas, ctx];
}

function finalizeColorTexture(
  canvas: HTMLCanvasElement,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1
): ProceduralTexHandle {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.max(1, maxAnisotropy);
  if (repeatX !== 1 || repeatY !== 1) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeatX, repeatY);
  }
  texture.needsUpdate = true;
  return {
    texture,
    dispose: () => texture.dispose(),
  };
}

export function createBrushedMetalTexture(
  baseHex: string,
  streakHex: string,
  maxAnisotropy: number
): ProceduralTexHandle {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = streakHex;
  for (let i = 0; i < 600; i++) {
    ctx.globalAlpha = 0.04 + (i % 5) * 0.015;
    ctx.lineWidth = (i % 3) + 0.5;
    const y = (i * 29) % 512;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y + ((i % 3) - 1));
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return finalizeColorTexture(canvas, maxAnisotropy, 1, 1);
}

export function createPcbTexture(maxAnisotropy: number): ProceduralTexHandle {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#0e251e';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle solder-mask grid & copper bus traces
  ctx.strokeStyle = '#19493b';
  ctx.lineWidth = 2;
  for (let i = 16; i < 512; i += 24) {
    ctx.beginPath();
    ctx.moveTo(i, 12);
    ctx.lineTo(i, 180);
    ctx.lineTo(i + 24, 210);
    ctx.lineTo(i + 24, 495);
    ctx.stroke();
  }

  // Gold plated vias & mounting pads
  ctx.fillStyle = '#d4a64a';
  const pads = [
    [28, 28],
    [256, 28],
    [484, 28],
    [28, 256],
    [484, 256],
    [28, 484],
    [256, 484],
    [484, 484],
  ];
  for (const [px, py] of pads) {
    ctx.beginPath();
    ctx.arc(px, py, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#071410';
    ctx.beginPath();
    ctx.arc(px, py, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d4a64a';
  }

  // Silkscreen markings
  ctx.fillStyle = '#c5e2d8';
  ctx.font = 'bold 18px monospace';
  ctx.fillText('NETMENTOR ATX-SRV REV 4.2', 42, 468);
  ctx.font = '13px monospace';
  ctx.fillStyle = '#7bb8a6';
  ctx.fillText('12-PHASE VRM • DDR4 DUAL-CH • PCIe 4.0', 42, 492);

  return finalizeColorTexture(canvas, maxAnisotropy);
}

export function createPostDisplayTexture(
  code: string,
  healthy: boolean,
  maxAnisotropy: number
): ProceduralTexHandle {
  const [canvas, ctx] = makeCanvas(256, 128);
  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = healthy ? '#10b981' : '#f59e0b';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 120);

  ctx.fillStyle = healthy ? '#34d399' : '#fbbf24';
  ctx.font = 'bold 64px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(code, 128, 56);

  ctx.font = 'bold 14px monospace';
  ctx.fillStyle = healthy ? '#a7f3d0' : '#fde68a';
  ctx.fillText(healthy ? 'POST OK • BOOT READY' : 'FAULT • CHECK STAGE', 128, 104);

  return finalizeColorTexture(canvas, maxAnisotropy);
}

export function createPsuStickerTexture(
  healthy: boolean,
  maxAnisotropy: number
): ProceduralTexHandle {
  const [canvas, ctx] = makeCanvas(512, 256);
  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 0, 512, 256);

  ctx.fillStyle = healthy ? '#10b981' : '#f59e0b';
  ctx.fillRect(0, 0, 512, 36);
  ctx.fillStyle = '#060a12';
  ctx.font = 'bold 20px monospace';
  ctx.fillText('NM-650G 80+ GOLD MODULAR ATX', 18, 25);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 18px monospace';
  ctx.fillText(
    healthy ? '+12V: +12.04V (PASS)' : '+12V: +9.82V SAG (FAULT)',
    18,
    82
  );
  ctx.fillStyle = '#94a3b8';
  ctx.font = '15px monospace';
  ctx.fillText('+5.0V: +5.01V DC   +3.3V: +3.32V DC', 18, 122);
  ctx.fillText('PG SIGNAL: 310ms   MAX LOAD: 650W / 54A', 18, 158);
  ctx.fillStyle = healthy ? '#34d399' : '#fbbf24';
  ctx.fillText(healthy ? 'BENCH CALIBRATED • ACTIVE' : 'REPLACE / PROBE 24-PIN', 18, 214);

  return finalizeColorTexture(canvas, maxAnisotropy);
}

export function createSwitchFaceplateTexture(
  healthy: boolean,
  maxAnisotropy: number
): ProceduralTexHandle {
  const [canvas, ctx] = makeCanvas(1024, 192);
  ctx.fillStyle = '#16202e';
  ctx.fillRect(0, 0, 1024, 192);

  ctx.fillStyle = '#06b6d4';
  ctx.fillRect(0, 0, 1024, 10);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 24px monospace';
  ctx.fillText('CATALYST 9300-24P  •  L2/L3 PoE+', 26, 48);

  // Status LED cluster
  const leds: Array<[string, string]> = [
    ['SYST', '#10b981'],
    ['STAT', '#10b981'],
    ['PoE', '#06b6d4'],
    ['UPLK', healthy ? '#10b981' : '#f59e0b'],
  ];
  leds.forEach(([label, color], idx) => {
    const x = 32 + idx * 82;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x + 8, 96, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 14px monospace';
    ctx.fillText(label, x + 22, 101);
  });

  // Mini OLED readout box on faceplate
  ctx.fillStyle = '#050911';
  ctx.fillRect(670, 30, 324, 132);
  ctx.strokeStyle = healthy ? '#10b981' : '#f59e0b';
  ctx.lineWidth = 3;
  ctx.strokeRect(670, 30, 324, 132);

  ctx.fillStyle = healthy ? '#34d399' : '#fbbf24';
  ctx.font = 'bold 20px monospace';
  ctx.fillText(healthy ? 'Gi1/0/1: UP (-2.1 dBm)' : 'Gi1/0/1: FLAP (-26.4 dBm)', 686, 74);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '16px monospace';
  ctx.fillText('PoE BUDGET: 142W / 370W', 686, 110);
  ctx.fillText('TEMP: 34.0 C  FAN: NOMINAL', 686, 140);

  return finalizeColorTexture(canvas, maxAnisotropy);
}

export function createRackPduDisplayTexture(
  healthy: boolean,
  maxAnisotropy: number
): ProceduralTexHandle {
  const [canvas, ctx] = makeCanvas(512, 192);
  ctx.fillStyle = '#0a0f1a';
  ctx.fillRect(0, 0, 512, 192);

  ctx.strokeStyle = healthy ? '#10b981' : '#f59e0b';
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, 500, 180);

  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 22px monospace';
  ctx.fillText('SMART-UPS 1500VA + METERED PDU', 24, 42);

  ctx.fillStyle = healthy ? '#34d399' : '#fbbf24';
  ctx.font = 'bold 28px monospace';
  ctx.fillText(
    healthy ? 'BUS A: 1.2kW   BUS B: 1.2kW' : 'BUS A: 2.4kW   BUS B: TRIP!',
    24,
    98
  );

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '18px monospace';
  ctx.fillText(
    healthy ? 'INPUT: 208V 60Hz • BATT 100% NOMINAL' : 'BREAKER B OPEN • RESET / BALANCE LOAD',
    24,
    146
  );

  return finalizeColorTexture(canvas, maxAnisotropy);
}

export function createContactShadowTexture(): ProceduralTexHandle {
  const [canvas, ctx] = makeCanvas(256, 256);
  const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 124);
  grad.addColorStop(0, 'rgba(2, 6, 23, 0.72)');
  grad.addColorStop(0.55, 'rgba(2, 6, 23, 0.32)');
  grad.addColorStop(1, 'rgba(2, 6, 23, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return {
    texture,
    dispose: () => texture.dispose(),
  };
}
