import * as THREE from 'three';

export interface PbrTextureSet {
  paperAlbedo: THREE.CanvasTexture;
  paperNormal: THREE.CanvasTexture;
  paperRoughness: THREE.CanvasTexture;
  waxAlbedo: THREE.CanvasTexture;
  waxNormal: THREE.CanvasTexture;
  waxRoughness: THREE.CanvasTexture;
  metalNormal: THREE.CanvasTexture;
  metalRoughness: THREE.CanvasTexture;
  glassRippleNormal: THREE.CanvasTexture;
  obsidianAlbedo: THREE.CanvasTexture;
  obsidianNormal: THREE.CanvasTexture;
  knurlNormal: THREE.CanvasTexture;
  knurlRoughness: THREE.CanvasTexture;
  emissiveFiligree: THREE.CanvasTexture;
  stageAlbedo: THREE.CanvasTexture;
  stageNormal: THREE.CanvasTexture;
  stageRoughness: THREE.CanvasTexture;
  sparkSprite: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function heightToNormalCanvas(heightData: Float32Array, size: number, strength: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;

  const sample = (x: number, y: number) => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return heightData[wy * size + wx];
  };

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      const idx = (y * size + x) * 4;
      d[idx] = Math.round(((nx * invLen) * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round(((ny * invLen) * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round(((nz * invLen) * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  maxAniso: number,
  repeat = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = maxAniso;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

export function createPbrTextureSet(renderer: THREE.WebGLRenderer): PbrTextureSet {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const size = 256;
  const rand = seededRand(2027);

  // 1. Fine pearl-white woven cotton paper PBR set
  const paperH = new Float32Array(size * size);
  const paperAlbedoCanvas = document.createElement('canvas');
  paperAlbedoCanvas.width = size;
  paperAlbedoCanvas.height = size;
  const pCtx = paperAlbedoCanvas.getContext('2d')!;
  const pImg = pCtx.createImageData(size, size);

  const paperRoughCanvas = document.createElement('canvas');
  paperRoughCanvas.width = size;
  paperRoughCanvas.height = size;
  const prCtx = paperRoughCanvas.getContext('2d')!;
  const prImg = prCtx.createImageData(size, size);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const weaveX = Math.sin((x / size) * Math.PI * 64) * 0.5 + 0.5;
      const weaveY = Math.sin((y / size) * Math.PI * 64) * 0.5 + 0.5;
      const grain = rand() * 0.35;
      const fiber = ((x + y) % 2 === 0 ? weaveX : weaveY) * 0.45 + grain * 0.55;
      const h = fiber;
      paperH[y * size + x] = h;

      const idx = (y * size + x) * 4;
      const lum = Math.round(234 + h * 18);
      pImg.data[idx] = lum;
      pImg.data[idx + 1] = lum;
      pImg.data[idx + 2] = Math.min(255, lum + 1);
      pImg.data[idx + 3] = 255;

      const rough = Math.round(188 + (1 - h) * 52);
      prImg.data[idx] = rough;
      prImg.data[idx + 1] = rough;
      prImg.data[idx + 2] = rough;
      prImg.data[idx + 3] = 255;
    }
  }
  pCtx.putImageData(pImg, 0, 0);
  prCtx.putImageData(prImg, 0, 0);
  const paperNormalCanvas = heightToNormalCanvas(paperH, size, 2.2);

  // 2. Sculpted crimson wax swirl PBR set
  const waxH = new Float32Array(size * size);
  const waxAlbedoCanvas = document.createElement('canvas');
  waxAlbedoCanvas.width = size;
  waxAlbedoCanvas.height = size;
  const wCtx = waxAlbedoCanvas.getContext('2d')!;
  const wImg = wCtx.createImageData(size, size);

  const waxRoughCanvas = document.createElement('canvas');
  waxRoughCanvas.width = size;
  waxRoughCanvas.height = size;
  const wrCtx = waxRoughCanvas.getContext('2d')!;
  const wrImg = wrCtx.createImageData(size, size);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const v = y / size;
      const swirl =
        Math.sin((u * 3.0 + Math.sin(v * Math.PI * 2) * 0.45) * Math.PI * 2) * 0.35 +
        Math.cos((v * 4.0 + Math.cos(u * Math.PI * 2) * 0.35) * Math.PI * 2) * 0.25;
      const pit = (rand() - 0.5) * 0.14;
      const h = 0.5 + swirl * 0.4 + pit;
      waxH[y * size + x] = h;

      const idx = (y * size + x) * 4;
      wImg.data[idx] = Math.round(168 + h * 62);
      wImg.data[idx + 1] = Math.round(10 + h * 26);
      wImg.data[idx + 2] = Math.round(28 + h * 26);
      wImg.data[idx + 3] = 255;

      const rough = Math.round(70 + (1 - h) * 80);
      wrImg.data[idx] = rough;
      wrImg.data[idx + 1] = rough;
      wrImg.data[idx + 2] = rough;
      wrImg.data[idx + 3] = 255;
    }
  }
  wCtx.putImageData(wImg, 0, 0);
  wrCtx.putImageData(wrImg, 0, 0);
  const waxNormalCanvas = heightToNormalCanvas(waxH, size, 3.6);

  // 3. Brushed silver-chrome / obsidian metal PBR set
  const metalH = new Float32Array(size * size);
  const metalRoughCanvas = document.createElement('canvas');
  metalRoughCanvas.width = size;
  metalRoughCanvas.height = size;
  const mrCtx = metalRoughCanvas.getContext('2d')!;
  const mrImg = mrCtx.createImageData(size, size);

  for (let y = 0; y < size; y += 1) {
    const streak = 0.35 + rand() * 0.45;
    for (let x = 0; x < size; x += 1) {
      const fine = streak + Math.sin((x / size) * Math.PI * 4 + y * 0.08) * 0.14 + (rand() - 0.5) * 0.08;
      metalH[y * size + x] = fine;
      const idx = (y * size + x) * 4;
      const rVal = Math.round(38 + (1 - Math.max(0, Math.min(1, fine))) * 74);
      mrImg.data[idx] = rVal;
      mrImg.data[idx + 1] = rVal;
      mrImg.data[idx + 2] = rVal;
      mrImg.data[idx + 3] = 255;
    }
  }
  mrCtx.putImageData(mrImg, 0, 0);
  const metalNormalCanvas = heightToNormalCanvas(metalH, size, 1.9);

  // 4. Liquid glass caustic micro-ripple normal map
  const glassH = new Float32Array(size * size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;
      glassH[y * size + x] =
        0.5 +
        Math.sin(u * 2 + Math.cos(v * 2) * 0.65) * 0.22 +
        Math.cos(v * 3 - Math.sin(u * 2) * 0.55) * 0.18 +
        Math.sin((u + v) * 4) * 0.08;
    }
  }
  const glassRippleNormalCanvas = heightToNormalCanvas(glassH, size, 1.45);

  // 5. Smoked obsidian veined marble albedo & normal
  const obsH = new Float32Array(size * size);
  const obsidianAlbedoCanvas = document.createElement('canvas');
  obsidianAlbedoCanvas.width = size;
  obsidianAlbedoCanvas.height = size;
  const oCtx = obsidianAlbedoCanvas.getContext('2d')!;
  const oImg = oCtx.createImageData(size, size);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;
      const vein = Math.pow(
        Math.abs(Math.sin(u * 2.0 + v * 1.0 + Math.sin(v * 3.0) * 0.7)),
        14,
      );
      const grain = rand() * 0.08;
      obsH[y * size + x] = grain + vein * 0.5;
      const idx = (y * size + x) * 4;
      oImg.data[idx] = Math.round(11 + vein * 88 + grain * 18);
      oImg.data[idx + 1] = Math.round(11 + vein * 16 + grain * 16);
      oImg.data[idx + 2] = Math.round(14 + vein * 22 + grain * 18);
      oImg.data[idx + 3] = 255;
    }
  }
  oCtx.putImageData(oImg, 0, 0);
  const obsidianNormalCanvas = heightToNormalCanvas(obsH, size, 2.0);

  // 6. Soft starlight / snow spark sprite
  const sparkCanvas = document.createElement('canvas');
  sparkCanvas.width = 128;
  sparkCanvas.height = 128;
  const spCtx = sparkCanvas.getContext('2d')!;
  const spGrad = spCtx.createRadialGradient(64, 64, 0, 64, 64, 64);
  spGrad.addColorStop(0, 'rgba(255,255,255,1)');
  spGrad.addColorStop(0.2, 'rgba(255,255,255,0.85)');
  spGrad.addColorStop(0.55, 'rgba(255,255,255,0.22)');
  spGrad.addColorStop(1, 'rgba(255,255,255,0)');
  spCtx.fillStyle = spGrad;
  spCtx.fillRect(0, 0, 128, 128);
  const sparkSprite = new THREE.CanvasTexture(sparkCanvas);
  sparkSprite.colorSpace = THREE.SRGBColorSpace;
  sparkSprite.needsUpdate = true;

  // 7. Radial contact shadow texture
  const shCanvas = document.createElement('canvas');
  shCanvas.width = 256;
  shCanvas.height = 256;
  const shCtx = shCanvas.getContext('2d')!;
  const shGrad = shCtx.createRadialGradient(128, 128, 16, 128, 128, 126);
  shGrad.addColorStop(0, 'rgba(0,0,0,0.68)');
  shGrad.addColorStop(0.52, 'rgba(0,0,0,0.28)');
  shGrad.addColorStop(1, 'rgba(0,0,0,0)');
  shCtx.fillStyle = shGrad;
  shCtx.fillRect(0, 0, 256, 256);
  const contactShadow = new THREE.CanvasTexture(shCanvas);
  contactShadow.needsUpdate = true;

  // 8. Procedural diamond-knurled micro-relief PBR set (lock cylinder, hinge knuckles, collars)
  const knurlH = new Float32Array(size * size);
  const knurlRoughCanvas = document.createElement('canvas');
  knurlRoughCanvas.width = size;
  knurlRoughCanvas.height = size;
  const krCtx = knurlRoughCanvas.getContext('2d')!;
  const krImg = krCtx.createImageData(size, size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const a = Math.sin(((x + y) / size) * Math.PI * 36);
      const b = Math.sin(((x - y) / size) * Math.PI * 36);
      const h = 0.5 + 0.5 * Math.min(a, b);
      knurlH[y * size + x] = h;
      const idx = (y * size + x) * 4;
      const rough = Math.round(52 + (1 - h) * 110);
      krImg.data[idx] = rough;
      krImg.data[idx + 1] = rough;
      krImg.data[idx + 2] = rough;
      krImg.data[idx + 3] = 255;
    }
  }
  krCtx.putImageData(krImg, 0, 0);
  const knurlNormalCanvas = heightToNormalCanvas(knurlH, size, 4.2);

  // 9. Procedural emissive ruby filigree light-vein texture (chamber backplate & trim accents)
  const filCanvas = document.createElement('canvas');
  filCanvas.width = size;
  filCanvas.height = size;
  const fCtx = filCanvas.getContext('2d')!;
  fCtx.fillStyle = '#090103';
  fCtx.fillRect(0, 0, size, size);

  fCtx.strokeStyle = 'rgba(255, 42, 82, 0.72)';
  fCtx.lineWidth = 2;
  for (let i = 0; i < 8; i += 1) {
    const r = 24 + i * 22;
    fCtx.globalAlpha = 0.25 + (1 - i / 8) * 0.55;
    fCtx.beginPath();
    fCtx.arc(size / 2, size * 0.58, r, 0, Math.PI * 2);
    fCtx.stroke();
  }
  fCtx.globalAlpha = 0.5;
  for (let i = 0; i < 12; i += 1) {
    const ang = (Math.PI * 2 * i) / 12;
    fCtx.beginPath();
    fCtx.moveTo(size / 2 + Math.cos(ang) * 20, size * 0.58 + Math.sin(ang) * 20);
    fCtx.lineTo(size / 2 + Math.cos(ang) * 140, size * 0.58 + Math.sin(ang) * 140);
    fCtx.stroke();
  }
  fCtx.globalAlpha = 0.9;
  const coreGlow = fCtx.createRadialGradient(size / 2, size * 0.58, 4, size / 2, size * 0.58, 96);
  coreGlow.addColorStop(0, 'rgba(255, 196, 208, 0.92)');
  coreGlow.addColorStop(0.32, 'rgba(255, 24, 68, 0.65)');
  coreGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  fCtx.fillStyle = coreGlow;
  fCtx.fillRect(0, 0, size, size);

  // 10. Procedural dark brushed obsidian-slate architectural floor stage PBR set (shadow receiver)
  const stageH = new Float32Array(size * size);
  const stageAlbedoCanvas = document.createElement('canvas');
  stageAlbedoCanvas.width = size;
  stageAlbedoCanvas.height = size;
  const saCtx = stageAlbedoCanvas.getContext('2d')!;
  const saImg = saCtx.createImageData(size, size);

  const stageRoughCanvas = document.createElement('canvas');
  stageRoughCanvas.width = size;
  stageRoughCanvas.height = size;
  const srCtx = stageRoughCanvas.getContext('2d')!;
  const srImg = srCtx.createImageData(size, size);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = x / size - 0.5;
      const dy = y / size - 0.5;
      const rad = Math.hypot(dx, dy) * 2;
      const ring = Math.sin(rad * Math.PI * 24) * 0.16;
      const grain =
        Math.sin((x / size) * Math.PI * 10 + Math.cos((y / size) * Math.PI * 8) * 1.4) * 0.14 +
        (rand() - 0.5) * 0.16;
      const h = 0.5 + ring + grain;
      stageH[y * size + x] = h;
      const idx = (y * size + x) * 4;
      const base = Math.round(18 + h * 26);
      saImg.data[idx] = base;
      saImg.data[idx + 1] = base;
      saImg.data[idx + 2] = base + 5;
      saImg.data[idx + 3] = 255;

      const rough = Math.round(110 + (1 - Math.max(0, Math.min(1, h))) * 95);
      srImg.data[idx] = rough;
      srImg.data[idx + 1] = rough;
      srImg.data[idx + 2] = rough;
      srImg.data[idx + 3] = 255;
    }
  }
  saCtx.putImageData(saImg, 0, 0);
  srCtx.putImageData(srImg, 0, 0);
  const stageNormalCanvas = heightToNormalCanvas(stageH, size, 2.8);

  const set: PbrTextureSet = {
    paperAlbedo: configureTexture(paperAlbedoCanvas, true, maxAniso, 2),
    paperNormal: configureTexture(paperNormalCanvas, false, maxAniso, 2),
    paperRoughness: configureTexture(paperRoughCanvas, false, maxAniso, 2),
    waxAlbedo: configureTexture(waxAlbedoCanvas, true, maxAniso, 1),
    waxNormal: configureTexture(waxNormalCanvas, false, maxAniso, 1),
    waxRoughness: configureTexture(waxRoughCanvas, false, maxAniso, 1),
    metalNormal: configureTexture(metalNormalCanvas, false, maxAniso, 1),
    metalRoughness: configureTexture(metalRoughCanvas, false, maxAniso, 1),
    glassRippleNormal: configureTexture(glassRippleNormalCanvas, false, maxAniso, 1),
    obsidianAlbedo: configureTexture(obsidianAlbedoCanvas, true, maxAniso, 1),
    obsidianNormal: configureTexture(obsidianNormalCanvas, false, maxAniso, 1),
    knurlNormal: configureTexture(knurlNormalCanvas, false, maxAniso, 2),
    knurlRoughness: configureTexture(knurlRoughCanvas, false, maxAniso, 2),
    emissiveFiligree: configureTexture(filCanvas, true, maxAniso, 1),
    stageAlbedo: configureTexture(stageAlbedoCanvas, true, maxAniso, 1),
    stageNormal: configureTexture(stageNormalCanvas, false, maxAniso, 1),
    stageRoughness: configureTexture(stageRoughCanvas, false, maxAniso, 1),
    sparkSprite,
    contactShadow,
    dispose: () => {
      Object.values(set).forEach((val) => {
        if (val instanceof THREE.Texture) val.dispose();
      });
    },
  };

  return set;
}

export interface ReliefTextTexture {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  aspect: number;
  dispose: () => void;
}

/**
 * Generates crisp embossed 3D relief PBR maps (albedo + normal + roughness)
 * from high-resolution Cormorant Garamond serif typography so text catches
 * physical key, rim, and specular reflections like real sculpted metal/glass.
 */
export function createReliefTextTexture(
  text: string,
  options: {
    color?: string;
    accentColor?: string;
    fontSize?: number;
    italic?: boolean;
    weight?: number;
    canvasWidth?: number;
    canvasHeight?: number;
    maxAniso?: number;
    letterSpacing?: string;
  } = {},
): ReliefTextTexture {
  const w = options.canvasWidth ?? 1024;
  const h = options.canvasHeight ?? 256;
  const fontSize = options.fontSize ?? 116;
  const italic = options.italic ?? true;
  const weight = options.weight ?? 600;
  const color = options.color ?? '#f5f5f7';
  const maxAniso = options.maxAniso ?? 4;

  // Height map canvas (smooth beveled edges via layered blur draw)
  const hCanvas = document.createElement('canvas');
  hCanvas.width = w;
  hCanvas.height = h;
  const hCtx = hCanvas.getContext('2d')!;
  hCtx.fillStyle = '#000000';
  hCtx.fillRect(0, 0, w, h);

  const fontSpec = `${italic ? 'italic ' : ''}${weight} ${fontSize}px "Cormorant Garamond", Georgia, serif`;
  hCtx.font = fontSpec;
  hCtx.textAlign = 'center';
  hCtx.textBaseline = 'middle';

  // Soft outer bevel pass
  hCtx.shadowColor = '#ffffff';
  hCtx.shadowBlur = 14;
  hCtx.fillStyle = '#888888';
  hCtx.fillText(text, w / 2, h / 2, w * 0.92);

  // Mid raised body pass
  hCtx.shadowBlur = 5;
  hCtx.fillStyle = '#cccccc';
  hCtx.fillText(text, w / 2, h / 2, w * 0.92);

  // Sharp crest pass
  hCtx.shadowBlur = 0;
  hCtx.fillStyle = '#ffffff';
  hCtx.fillText(text, w / 2, h / 2, w * 0.92);

  const rawH = hCtx.getImageData(0, 0, w, h).data;
  const heights = new Float32Array(w * h);
  for (let i = 0; i < w * h; i += 1) {
    heights[i] = rawH[i * 4] / 255;
  }

  // Normal map computed directly from embossed text height
  const nCanvas = document.createElement('canvas');
  nCanvas.width = w;
  nCanvas.height = h;
  const nCtx = nCanvas.getContext('2d')!;
  const nImg = nCtx.createImageData(w, h);
  const nd = nImg.data;
  const strength = 6.5;

  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const dx = (heights[y * w + (x + 1)] - heights[y * w + (x - 1)]) * strength;
      const dy = (heights[(y + 1) * w + x] - heights[(y - 1) * w + x]) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      const idx = (y * w + x) * 4;
      nd[idx] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      nd[idx + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
      nd[idx + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
      nd[idx + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);

  // Albedo canvas with crisp transparent cutout + metallic shading gradient
  const cCanvas = document.createElement('canvas');
  cCanvas.width = w;
  cCanvas.height = h;
  const cCtx = cCanvas.getContext('2d')!;
  cCtx.clearRect(0, 0, w, h);
  cCtx.font = fontSpec;
  cCtx.textAlign = 'center';
  cCtx.textBaseline = 'middle';

  const textGrad = cCtx.createLinearGradient(0, h * 0.25, 0, h * 0.78);
  textGrad.addColorStop(0, '#ffffff');
  textGrad.addColorStop(0.5, color);
  textGrad.addColorStop(1, options.accentColor ?? '#c2c2c8');
  cCtx.fillStyle = textGrad;
  cCtx.fillText(text, w / 2, h / 2, w * 0.92);

  // Roughness canvas (glossy raised letters)
  const rCanvas = document.createElement('canvas');
  rCanvas.width = w;
  rCanvas.height = h;
  const rCtx = rCanvas.getContext('2d')!;
  rCtx.fillStyle = '#404040';
  rCtx.fillRect(0, 0, w, h);

  const map = new THREE.CanvasTexture(cCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAniso;
  map.needsUpdate = true;

  const normalMap = new THREE.CanvasTexture(nCanvas);
  normalMap.anisotropy = maxAniso;
  normalMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.anisotropy = maxAniso;
  roughnessMap.needsUpdate = true;

  return {
    map,
    normalMap,
    roughnessMap,
    aspect: w / h,
    dispose: () => {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}
