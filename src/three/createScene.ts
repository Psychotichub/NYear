import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import type { LetterConfig, ScenePhase } from '../types/letter';
import { DEFAULT_PORTRAIT_URL } from '../types/letter';
import { createLoveLetterGalaxy, type LoveLetterGalaxyHandle } from './loveLetterGalaxy';
import { createLuxuryLetterbox } from './letterboxMesh';
import { createMaterialLibrary } from './materials';
import { createPbrTextureSet } from './pbrTextures';
import { createSculpted3DText, type Textured3DTextHandle } from './textMesh';

export interface SceneController {
  setPhase: (phase: ScenePhase) => void;
  updateConfig: (config: LetterConfig) => void;
  dispose: () => void;
}

interface ShardBody {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
  maxLife: number;
}

interface SwirlProp {
  group: THREE.Group;
  angle: number;
  startRadius: number;
  speed: number;
  delay: number;
  zOff: number;
  spin: number;
}

const _vec3 = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutQuart(t: number): number {
  return 1 - Math.pow(1 - t, 4);
}

/**
 * Renders the user's real photo clearly framed inside the portrait slab
 * with moody black/white/crimson-edge studio grading and subtle delicate
 * typographic matrix shimmer along the outer silhouette.
 */
function buildLayeredPortraitCanvas(
  img: HTMLImageElement,
  recipientName: string,
): HTMLCanvasElement {
  const targetW = 760;
  const targetH = 870;
  const out = document.createElement('canvas');
  out.width = targetW;
  out.height = targetH;
  const ctx = out.getContext('2d')!;

  ctx.fillStyle = '#060608';
  ctx.fillRect(0, 0, targetW, targetH);

  // Cover-crop photo cleanly (biasing slightly upward for faces)
  const imgAspect = img.naturalWidth / Math.max(1, img.naturalHeight);
  const boxAspect = targetW / targetH;
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;
  if (imgAspect > boxAspect) {
    sw = img.naturalHeight * boxAspect;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = img.naturalWidth / boxAspect;
    sy = (img.naturalHeight - sh) * 0.28;
  }

  // Draw crisp real photo first
  ctx.save();
  ctx.filter = 'contrast(1.08) saturate(0.86) brightness(0.96)';
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);
  ctx.restore();

  // Subtle crimson + obsidian atmospheric edge vignette tying photo into black/white/red world
  const vig = ctx.createRadialGradient(
    targetW * 0.48,
    targetH * 0.42,
    targetW * 0.24,
    targetW * 0.5,
    targetH * 0.5,
    targetW * 0.72,
  );
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(0.68, 'rgba(18,4,8,0.28)');
  vig.addColorStop(1, 'rgba(5,5,7,0.86)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, targetW, targetH);

  // Delicate translucent micro-text shimmer band subtly woven around edges
  const cols = 64;
  const rows = 58;
  const cellW = targetW / cols;
  const cellH = targetH / rows;
  const stream = `${(recipientName || 'Mi Nina').replace(/\s+/g, ' ').trim()} · 2027 · `;
  ctx.font = `500 ${Math.max(7, cellH * 0.55)}px "IBM Plex Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let cursor = 0;

  for (let y = 0; y < rows; y += 2) {
    for (let x = 0; x < cols; x += 2) {
      const nx = (x / cols - 0.5) * 2;
      const ny = (y / rows - 0.5) * 2;
      const edgeWeight = Math.max(0, Math.min(1, (Math.hypot(nx, ny * 0.9) - 0.52) * 1.4));
      if (edgeWeight < 0.08) continue;
      const ch = stream[cursor % stream.length];
      cursor += 1;
      ctx.fillStyle =
        (x + y) % 4 === 0
          ? `rgba(239,35,60,${edgeWeight * 0.22})`
          : `rgba(255,255,255,${edgeWeight * 0.14})`;
      ctx.fillText(ch, (x + 0.5) * cellW, (y + 0.5) * cellH);
    }
  }

  // Soft bottom obsidian fade for crisp title contrast beneath photo
  const bottomGrad = ctx.createLinearGradient(0, targetH * 0.72, 0, targetH);
  bottomGrad.addColorStop(0, 'rgba(5,5,7,0)');
  bottomGrad.addColorStop(1, 'rgba(5,5,7,0.82)');
  ctx.fillStyle = bottomGrad;
  ctx.fillRect(0, targetH * 0.72, targetW, targetH * 0.28);

  return out;
}

/**
 * Generates a high-contrast ASCII / code-matrix rendering of the user's real photo
 * in crisp white and crimson monospace glyphs on obsidian so the portrait visibly
 * compiles from live code into the finished photograph during the scan reveal.
 */
function buildCodePortraitCanvas(
  img: HTMLImageElement,
  recipientName: string,
): HTMLCanvasElement {
  const targetW = 760;
  const targetH = 870;
  const out = document.createElement('canvas');
  out.width = targetW;
  out.height = targetH;
  const ctx = out.getContext('2d')!;

  ctx.fillStyle = '#050507';
  ctx.fillRect(0, 0, targetW, targetH);

  // Sample photo onto low-res character grid matching portrait crop
  const cols = 64;
  const rows = 70;
  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = cols;
  sampleCanvas.height = rows;
  const sCtx = sampleCanvas.getContext('2d')!;

  const imgAspect = img.naturalWidth / Math.max(1, img.naturalHeight);
  const boxAspect = targetW / targetH;
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;
  if (imgAspect > boxAspect) {
    sw = img.naturalHeight * boxAspect;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = img.naturalWidth / boxAspect;
    sy = (img.naturalHeight - sh) * 0.28;
  }
  sCtx.drawImage(img, sx, sy, sw, sh, 0, 0, cols, rows);
  const data = sCtx.getImageData(0, 0, cols, rows).data;

  // Faint underlying dark monochrome photo echo for facial recognizability
  ctx.save();
  ctx.globalAlpha = 0.22;
  ctx.filter = 'grayscale(1) contrast(1.25)';
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);
  ctx.restore();

  // Subtle horizontal code grid lines
  ctx.strokeStyle = 'rgba(255,255,255,0.035)';
  ctx.lineWidth = 1;
  const cellW = targetW / cols;
  const cellH = targetH / rows;
  for (let r = 0; r < rows; r += 2) {
    ctx.beginPath();
    ctx.moveTo(0, r * cellH);
    ctx.lineTo(targetW, r * cellH);
    ctx.stroke();
  }

  const ramp = ' .:-=+*#%@01{}</>';
  const nameTag = (recipientName || 'Mi Nina').replace(/\s+/g, '');
  ctx.font = `600 ${Math.max(9, cellH * 0.92)}px "IBM Plex Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      const i = (y * cols + x) * 4;
      const lum = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255;
      if (lum < 0.09) continue;

      const idx = Math.min(ramp.length - 1, Math.floor(lum * ramp.length));
      // Sprinkle occasional characters from recipient name or binary digits for personal flair
      const pick =
        (x * 7 + y * 13) % 19 === 0 && lum > 0.35
          ? nameTag[(x + y) % nameTag.length]
          : ramp[idx];

      if (lum > 0.72) {
        ctx.fillStyle = `rgba(255,255,255,${Math.min(1, lum * 1.1)})`;
      } else if (lum > 0.42) {
        ctx.fillStyle =
          (x + y) % 5 === 0
            ? `rgba(255,58,88,${lum * 0.95})`
            : `rgba(230,232,238,${lum * 0.9})`;
      } else {
        ctx.fillStyle = `rgba(239,35,60,${0.25 + lum * 0.75})`;
      }

      ctx.fillText(pick, (x + 0.5) * cellW, (y + 0.5) * cellH);
    }
  }

  // Tiny subtle monospace header/footer coordinates baked into code layer
  ctx.fillStyle = 'rgba(255,77,109,0.72)';
  ctx.font = '500 13px "IBM Plex Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`render("${recipientName || 'Mi Nina'}", 2027);`, 22, 24);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,255,255,0.52)';
  ctx.fillText('760x870 · decoding', targetW - 22, 24);

  return out;
}

function buildRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2 + r, -h / 2);
  shape.lineTo(w / 2 - r, -h / 2);
  shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
  shape.lineTo(w / 2, h / 2 - r);
  shape.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
  shape.lineTo(-w / 2 + r, h / 2);
  shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
  shape.lineTo(-w / 2, -h / 2 + r);
  shape.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
  return shape;
}

function buildStarburstMesh(
  crimsonMat: THREE.Material,
  chromeMat: THREE.Material,
  glassMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), crimsonMat);
  g.add(core);

  const shell = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 1), glassMat);
  g.add(shell);

  const rayGeo = new THREE.ConeGeometry(0.036, 0.42, 6);
  const dirs: Array<[number, number, number]> = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
    [0.7, 0.7, 0],
    [-0.7, 0.7, 0],
    [0.7, -0.7, 0],
    [-0.7, -0.7, 0],
  ];
  dirs.forEach((d, idx) => {
    const ray = new THREE.Mesh(rayGeo, idx < 6 ? chromeMat : crimsonMat);
    const v = new THREE.Vector3(d[0], d[1], d[2]).normalize();
    ray.position.copy(v).multiplyScalar(0.22);
    ray.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v);
    if (idx >= 6) ray.scale.set(0.75, 0.75, 0.75);
    g.add(ray);
  });

  return g;
}

function buildChampagneFlutePair(
  glassMat: THREE.Material,
  chromeMat: THREE.Material,
  crimsonMat: THREE.Material,
): THREE.Group {
  const pair = new THREE.Group();
  const profile = [
    new THREE.Vector2(0.01, 0),
    new THREE.Vector2(0.11, 0),
    new THREE.Vector2(0.018, 0.02),
    new THREE.Vector2(0.014, 0.22),
    new THREE.Vector2(0.075, 0.29),
    new THREE.Vector2(0.09, 0.56),
    new THREE.Vector2(0.078, 0.56),
    new THREE.Vector2(0.062, 0.30),
    new THREE.Vector2(0.012, 0.24),
  ];
  const fluteGeo = new THREE.LatheGeometry(profile, 18);
  const liquidGeo = new THREE.CylinderGeometry(0.068, 0.044, 0.19, 14);

  [-1, 1].forEach((side) => {
    const flute = new THREE.Group();
    const body = new THREE.Mesh(fluteGeo, glassMat);
    flute.add(body);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.084, 0.008, 8, 20), chromeMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.56;
    flute.add(rim);
    const liquid = new THREE.Mesh(liquidGeo, crimsonMat);
    liquid.position.y = 0.4;
    flute.add(liquid);

    flute.position.set(side * 0.12, -0.25, 0);
    flute.rotation.z = side * 0.22;
    pair.add(flute);
  });

  return pair;
}

function makeAmbientOrbTexture(innerRgba: string, midRgba: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(256, 256, 12, 256, 256, 252);
  grad.addColorStop(0, innerRgba);
  grad.addColorStop(0.42, midRgba);
  grad.addColorStop(1, 'rgba(5, 5, 7, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createNewYearScene(
  container: HTMLDivElement,
  initialConfig: LetterConfig,
  callbacks: {
    onOpenEnvelope: () => void;
    onSwirlComplete: () => void;
    onMorphComplete: () => void;
    onTriggerMorph: () => void;
    onBeforeFrame?: (phase: ScenePhase, phaseElapsed: number) => void;
    onFrame?: (canvas: HTMLCanvasElement, phase: ScenePhase, phaseElapsed: number) => void;
  },
): SceneController {
  const isSoftwareGl = (() => {
    const probe = document.createElement('canvas').getContext('webgl2');
    if (!probe) return true;
    const ext = probe.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
    const gpu = String(probe.getParameter(param));
    probe.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  })();

  const width = Math.max(container.clientWidth, 1);
  const height = Math.max(container.clientHeight, 1);

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
    alpha: false,
  });
  renderer.setSize(width, height);
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x050507, 1);
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.touchAction = 'none';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#050507');
  scene.fog = new THREE.FogExp2('#070508', 0.042);

  const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
  camera.position.set(0, 0.16, 6.2);

  // Studio PBR Environment Reflections (RoomEnvironment)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmrem.dispose();

  const pbr = createPbrTextureSet(renderer);
  const mats = createMaterialLibrary(pbr, isSoftwareGl);
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  // Studio Lighting Rig with dedicated AmbientLight bounce + warm/cool/crimson contrast
  const ambientLight = new THREE.AmbientLight(0x3a2830, 0.78);
  scene.add(ambientLight);

  const hemiLight = new THREE.HemisphereLight(0xf8fafc, 0x22080d, 0.92);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xffffff, 2.75);
  keyLight.position.set(3.8, 4.8, 5.4);
  keyLight.castShadow = !isSoftwareGl;
  keyLight.shadow.mapSize.set(isSoftwareGl ? 1024 : 2048, isSoftwareGl ? 1024 : 2048);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 16;
  const sd = 3.6;
  keyLight.shadow.camera.left = -sd;
  keyLight.shadow.camera.right = sd;
  keyLight.shadow.camera.top = sd;
  keyLight.shadow.camera.bottom = -sd;
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.025;
  scene.add(keyLight);

  // Dramatic crimson rim light carving metallic & layered liquid-glass edges
  const redRimLight = new THREE.DirectionalLight(0xff1e42, 3.4);
  redRimLight.position.set(-4.8, 2.0, -2.2);
  scene.add(redRimLight);

  const whiteEdgeLight = new THREE.DirectionalLight(0xf4f4f6, 1.85);
  whiteEdgeLight.position.set(4.5, -2.0, -3.2);
  scene.add(whiteEdgeLight);

  // Moving crimson glint & crisp white glossy specular sweep illuminating PBR clearcoat curves
  const glintLight = new THREE.PointLight(0xff2e50, 3.0, 14, 2);
  glintLight.position.set(0, 1.4, 2.8);
  scene.add(glintLight);

  const glossSweepLight = new THREE.PointLight(0xffffff, 4.2, 16, 1.6);
  glossSweepLight.position.set(2.4, 3.2, 3.6);
  scene.add(glossSweepLight);

  if (!isSoftwareGl) {
    RectAreaLightUniformsLib.init();
    const topSoftbox = new THREE.RectAreaLight(0xffffff, 4.6, 7.2, 2.0);
    topSoftbox.position.set(0, 4.6, 2.4);
    topSoftbox.lookAt(0, 0.2, 0);
    scene.add(topSoftbox);

    const sideCrimsonBox = new THREE.RectAreaLight(0xe0183a, 3.4, 3.6, 4.4);
    sideCrimsonBox.position.set(-4.6, 0.4, 1.8);
    sideCrimsonBox.lookAt(0, 0.1, 0);
    scene.add(sideCrimsonBox);

    const sideWhiteStrip = new THREE.RectAreaLight(0xf8fafc, 3.2, 1.4, 4.8);
    sideWhiteStrip.position.set(4.8, 1.1, 2.0);
    sideWhiteStrip.lookAt(0, 0.1, 0);
    scene.add(sideWhiteStrip);
  }

  // --- VOLUMETRIC BACKGROUND AMBIENT LIGHT PLANES (subtle glow so obsidian backdrop stays rich) ---
  const crimsonOrbTex = makeAmbientOrbTexture('rgba(210, 20, 52, 0.22)', 'rgba(90, 8, 22, 0.09)');
  const whiteOrbTex = makeAmbientOrbTexture('rgba(240, 240, 246, 0.13)', 'rgba(150, 150, 168, 0.05)');
  const orbGeo = new THREE.PlaneGeometry(11, 11);

  const crimsonOrbMat = new THREE.MeshBasicMaterial({
    map: crimsonOrbTex,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const crimsonOrb = new THREE.Mesh(orbGeo, crimsonOrbMat);
  crimsonOrb.position.set(-1.6, 0.2, -4.4);
  scene.add(crimsonOrb);

  const whiteOrbMat = new THREE.MeshBasicMaterial({
    map: whiteOrbTex,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const whiteOrb = new THREE.Mesh(orbGeo, whiteOrbMat);
  whiteOrb.position.set(2.0, 1.1, -5.0);
  scene.add(whiteOrb);

  // --- 3D INSTANCED CRYSTAL SNOWFLAKES & RUBY FACETS ---
  const snowCount = 120;
  const snowGeo = new THREE.OctahedronGeometry(0.056, 0);
  const snowMesh = new THREE.InstancedMesh(snowGeo, mats.crystalSnow, snowCount);
  snowMesh.frustumCulled = false;
  const snowData = Array.from({ length: snowCount }, (_, i) => ({
    x: (Math.random() - 0.5) * 14,
    y: (Math.random() - 0.5) * 9,
    z: (Math.random() - 0.5) * 8 - 1.5,
    speed: 0.24 + Math.random() * 0.48,
    sway: Math.random() * Math.PI * 2,
    scale: 0.55 + Math.random() * 1.15,
    rotSpeed: (Math.random() - 0.5) * 1.8,
    isRed: i % 5 === 0,
  }));
  snowData.forEach((d, i) => {
    _color.set(d.isRed ? '#ff2448' : '#f4f4f6');
    snowMesh.setColorAt(i, _color);
  });
  if (snowMesh.instanceColor) snowMesh.instanceColor.needsUpdate = true;
  scene.add(snowMesh);

  // --- SCENE 1: EDITORIAL 3-TIER SCULPTED 3D INTRO MONUMENT + ORBITAL HALO RINGS ---
  const introGroup = new THREE.Group();
  scene.add(introGroup);
  let introEyebrowHandle: Textured3DTextHandle | null = null;
  let introNameHandle: Textured3DTextHandle | null = null;
  let introSubHandle: Textured3DTextHandle | null = null;

  const introStar = buildStarburstMesh(mats.crimsonLacquer, mats.brushedChrome, mats.liquidGlass);
  introStar.position.set(0, 1.38, 0.08);
  introStar.scale.setScalar(0.56);
  introGroup.add(introStar);

  // Delicate double celestial halo rings orbiting behind the typography (no heavy box slab)
  const introOuterRingGeo = new THREE.TorusGeometry(2.15, 0.011, 16, 128);
  const introOuterRing = new THREE.Mesh(introOuterRingGeo, mats.brushedChrome);
  introOuterRing.position.set(0, 0.04, -0.36);
  introOuterRing.rotation.set(0.32, -0.24, 0.12);
  introGroup.add(introOuterRing);

  const introOuterGemGeo = new THREE.OctahedronGeometry(0.068, 0);
  const introOuterGemA = new THREE.Mesh(introOuterGemGeo, mats.crimsonLacquer);
  introOuterGemA.position.set(2.15, 0, 0);
  introOuterRing.add(introOuterGemA);
  const introOuterGemB = new THREE.Mesh(introOuterGemGeo, mats.liquidGlass);
  introOuterGemB.position.set(-2.15, 0, 0);
  introOuterRing.add(introOuterGemB);

  const introInnerRingGeo = new THREE.TorusGeometry(1.74, 0.009, 16, 128);
  const introInnerRing = new THREE.Mesh(introInnerRingGeo, mats.crimsonLacquer);
  introInnerRing.position.set(0, 0.04, -0.42);
  introInnerRing.rotation.set(-0.28, 0.36, -0.18);
  introGroup.add(introInnerRing);

  const introInnerGem = new THREE.Mesh(introOuterGemGeo, mats.brushedChrome);
  introInnerGem.scale.setScalar(0.75);
  introInnerGem.position.set(0, 1.74, 0);
  introInnerRing.add(introInnerGem);

  // Fine horizontal crimson accent hairline separating name & whisper subtitle
  const introRuleGeo = new THREE.PlaneGeometry(2.45, 0.014);
  const introRuleMat = new THREE.MeshBasicMaterial({
    color: 0xff2448,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const introRule = new THREE.Mesh(introRuleGeo, introRuleMat);
  introRule.position.set(0, -0.35, 0.12);
  introRule.scale.x = 0.001;
  introGroup.add(introRule);

  // --- SCENES 2 & 3: REALISTIC COMPOSITE 3D PBR LUXURY LETTERBOX ---
  const envelopeGroup = new THREE.Group();
  scene.add(envelopeGroup);

  const letterbox = createLuxuryLetterbox(mats, pbr, isSoftwareGl);
  letterbox.group.position.set(0, 0.46, 0);
  letterbox.group.scale.setScalar(0.84);
  envelopeGroup.add(letterbox.group);

  const {
    doorPivot,
    flagPivot,
    risingCardGroup,
    waxSealGroup,
    heartMaterial,
    heartLight,
    namePlateAnchor,
    hitMesh: envHitMesh,
    interiorLight,
    sealWorldOrigin,
  } = letterbox;

  let monogramHandle: Textured3DTextHandle | null = null;
  let envNameHandle: Textured3DTextHandle | null = null;

  // Shattering wax, ruby lacquer & liquid-glass shards on seal break
  const shards: ShardBody[] = [];
  const shardGeo = new THREE.OctahedronGeometry(0.064, 0);

  const spawnWaxBurst = () => {
    for (let i = 0; i < 24; i += 1) {
      const m = new THREE.Mesh(
        shardGeo,
        i % 3 === 0 ? mats.liquidGlass : i % 2 === 0 ? mats.crimsonLacquer : mats.brushedChrome,
      );
      m.position.copy(sealWorldOrigin).multiplyScalar(0.84);
      m.position.y += 0.46;
      const a = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * 2.8;
      const vel = new THREE.Vector3(Math.cos(a) * spd, Math.sin(a) * spd + 0.65, 1.4 + Math.random() * 2.2);
      const rotVel = new THREE.Vector3(
        (Math.random() - 0.5) * 9,
        (Math.random() - 0.5) * 9,
        (Math.random() - 0.5) * 9,
      );
      m.scale.setScalar(0.5 + Math.random() * 1.1);
      envelopeGroup.add(m);
      shards.push({ mesh: m, vel, rotVel, life: 0, maxLife: 1.05 + Math.random() * 0.55 });
    }
  };

  // --- SCENES 4 & 5: 3D SPIRAL GALAXY, SWIRL PROPS & LAYERED LIQUID-GLASS PORTRAIT ---
  const galaxyGroup = new THREE.Group();
  galaxyGroup.visible = false;
  scene.add(galaxyGroup);

  // Dynamic 3D Love-Letter Galaxy woven directly from the letter text & miniature envelopes
  let letterGalaxy: LoveLetterGalaxyHandle = createLoveLetterGalaxy(initialConfig, mats);
  galaxyGroup.add(letterGalaxy.group);

  const swirlProps: SwirlProp[] = [];
  for (let i = 0; i < 6; i += 1) {
    const isFlute = i % 2 === 0;
    const g = isFlute
      ? buildChampagneFlutePair(mats.liquidGlass, mats.brushedChrome, mats.crimsonLacquer)
      : buildStarburstMesh(mats.crimsonLacquer, mats.brushedChrome, mats.liquidGlass);
    g.scale.setScalar(isFlute ? 0.56 : 0.48);
    g.visible = false;
    galaxyGroup.add(g);
    swirlProps.push({
      group: g,
      angle: (Math.PI * 2 * i) / 6,
      startRadius: 3.6 + (i % 3) * 0.7,
      speed: 1.05 + (i % 3) * 0.16,
      delay: i * 0.14,
      zOff: (Math.random() - 0.5) * 1.1,
      spin: (Math.random() - 0.5) * 2.0,
    });
  }

  // 3,200-particle black/white/crimson spiral galaxy morphing into the user's real couple photo
  const particleCount = 3200;
  const gPositions = new Float32Array(particleCount * 3);
  const gColors = new Float32Array(particleCount * 3);
  const gBaseAngles = new Float32Array(particleCount);
  const gBaseRadii = new Float32Array(particleCount);
  const gBaseZ = new Float32Array(particleCount);
  const gTargetX = new Float32Array(particleCount);
  const gTargetY = new Float32Array(particleCount);
  const gTargetLum = new Float32Array(particleCount);
  const gOrbitSpeed = new Float32Array(particleCount);

  const armCount = 4;
  for (let i = 0; i < particleCount; i += 1) {
    const arm = i % armCount;
    const u = Math.pow(Math.random(), 0.78);
    const rad = 0.08 + u * 2.85;
    const twist = rad * 1.65;
    const spread = (Math.random() - 0.5) * (0.28 + u * 0.52);
    const angle = (Math.PI * 2 * arm) / armCount + twist + spread;
    gBaseAngles[i] = angle;
    gBaseRadii[i] = rad;
    gBaseZ[i] = (Math.random() - 0.5) * (0.14 * (1 - u * 0.65));
    gOrbitSpeed[i] = 0.35 + (1 - u) * 0.65;

    if (u < 0.28) {
      _color.set('#ffffff');
    } else if (u < 0.58) {
      _color.set('#e4e4e7').lerp(new THREE.Color('#ff1e42'), (u - 0.28) * 1.8);
    } else {
      _color.set('#ef233c').lerp(new THREE.Color('#7a0016'), (u - 0.58) * 1.6);
    }
    gColors[i * 3] = _color.r;
    gColors[i * 3 + 1] = _color.g;
    gColors[i * 3 + 2] = _color.b;
  }

  const galaxyPointsGeo = new THREE.BufferGeometry();
  galaxyPointsGeo.setAttribute('position', new THREE.BufferAttribute(gPositions, 3));
  galaxyPointsGeo.setAttribute('color', new THREE.BufferAttribute(gColors, 3));

  const galaxyPointsMat = new THREE.PointsMaterial({
    size: 0.068,
    map: pbr.sparkSprite,
    vertexColors: true,
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const galaxyPoints = new THREE.Points(galaxyPointsGeo, galaxyPointsMat);
  galaxyGroup.add(galaxyPoints);

  // Museum-grade Layered 3D Liquid-Glass Portrait Display Frame
  const portraitGroup = new THREE.Group();
  portraitGroup.visible = false;
  portraitGroup.position.set(0, 0.32, 0.16);
  galaxyGroup.add(portraitGroup);

  const pFrameW = 2.72;
  const pFrameH = 3.12;

  // Glass Layer 1: Deep offset smoked obsidian slab
  const pBackObsidianGeo = new THREE.ExtrudeGeometry(
    buildRoundedRectShape(pFrameW + 0.34, pFrameH + 0.34, 0.18),
    { depth: 0.06, bevelEnabled: true, bevelThickness: 0.024, bevelSize: 0.024, bevelSegments: 3 },
  );
  pBackObsidianGeo.center();
  const pBackObsidian = new THREE.Mesh(pBackObsidianGeo, mats.obsidianGlass);
  pBackObsidian.position.set(0, -0.05, -0.18);
  portraitGroup.add(pBackObsidian);

  // Glass Layer 2: Beveled mid liquid-glass framing plate
  const pBevelGeo = new THREE.ExtrudeGeometry(buildRoundedRectShape(pFrameW + 0.16, pFrameH + 0.16, 0.14), {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.028,
    bevelSize: 0.028,
    bevelSegments: 4,
  });
  pBevelGeo.center();
  const pGlassMid = new THREE.Mesh(pBevelGeo, mats.frostedGlass);
  pGlassMid.position.z = -0.06;
  portraitGroup.add(pGlassMid);

  // Brushed chrome rim edge line
  const pTrimEdges = new THREE.LineSegments(
    new THREE.EdgesGeometry(pBevelGeo, 30),
    new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.42 }),
  );
  pTrimEdges.position.z = -0.06;
  portraitGroup.add(pTrimEdges);

  // Glass Layer 3: Optical crystal clear glass cover hovering cleanly over the photo
  const pGlassCover = new THREE.Mesh(
    new THREE.PlaneGeometry(pFrameW + 0.02, pFrameH + 0.02),
    mats.liquidGlass,
  );
  pGlassCover.position.z = 0.055;
  pGlassCover.renderOrder = 4;
  portraitGroup.add(pGlassCover);

  // Crimson lacquer corner brackets
  const brkGeo = new THREE.BoxGeometry(0.32, 0.026, 0.03);
  [
    [-pFrameW / 2, pFrameH / 2],
    [pFrameW / 2, pFrameH / 2],
    [-pFrameW / 2, -pFrameH / 2],
    [pFrameW / 2, -pFrameH / 2],
  ].forEach(([bx, by]) => {
    const h = new THREE.Mesh(brkGeo, mats.crimsonLacquer);
    h.position.set(bx > 0 ? bx - 0.15 : bx + 0.15, by, 0.072);
    portraitGroup.add(h);
    const v = new THREE.Mesh(brkGeo, mats.crimsonLacquer);
    v.rotation.z = Math.PI / 2;
    v.position.set(bx, by > 0 ? by - 0.15 : by + 0.15, 0.072);
    portraitGroup.add(v);
  });

  let portraitTex: THREE.CanvasTexture | null = null;
  let portraitCodeTex: THREE.CanvasTexture | null = null;
  const portraitScanUniform = { value: 0 };

  const portraitCodeMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const portraitCodePlane = new THREE.Mesh(
    new THREE.PlaneGeometry(pFrameW, pFrameH),
    portraitCodeMat,
  );
  portraitCodePlane.position.z = 0.011;
  portraitGroup.add(portraitCodePlane);

  const portraitImgMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.22,
    metalness: 0.08,
    clearcoat: 0.85,
    clearcoatRoughness: 0.1,
    transparent: true,
    opacity: 0,
    envMapIntensity: 1.15,
  });
  portraitImgMat.customProgramCacheKey = () => 'portrait-code-scan-v1';
  portraitImgMat.onBeforeCompile = (shader) => {
    shader.uniforms.uScan = portraitScanUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec2 vCodeUv;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vCodeUv = uv;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uScan;
varying vec2 vCodeUv;`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
float scanRow = 1.0 - vCodeUv.y;
if (uScan < 0.999 && scanRow > uScan) {
  discard;
}`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
if (uScan < 0.999) {
  float codeDist = max(0.0, uScan - (1.0 - vCodeUv.y));
  float scanGlow = exp(-codeDist * 32.0);
  vec3 edgeCol = mix(vec3(0.95, 0.14, 0.25), vec3(1.0, 0.95, 0.96), smoothstep(0.55, 1.0, scanGlow));
  totalEmissiveRadiance += edgeCol * scanGlow * 1.65;
}`,
      );
  };
  const portraitPlane = new THREE.Mesh(new THREE.PlaneGeometry(pFrameW, pFrameH), portraitImgMat);
  portraitPlane.position.z = 0.015;
  portraitGroup.add(portraitPlane);

  // Physical glowing horizontal crimson scan beam sweeping top-to-bottom during compile
  const scanBeamGeo = new THREE.PlaneGeometry(pFrameW * 1.02, 0.032);
  const scanBeamMat = new THREE.MeshBasicMaterial({
    color: 0xffeff2,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const scanBeamMesh = new THREE.Mesh(scanBeamGeo, scanBeamMat);
  scanBeamMesh.position.z = 0.048;
  scanBeamMesh.renderOrder = 5;
  portraitGroup.add(scanBeamMesh);

  const scanHaloGeo = new THREE.PlaneGeometry(pFrameW * 1.02, 0.28);
  const scanHaloMat = new THREE.MeshBasicMaterial({
    color: 0xef233c,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const scanHaloMesh = new THREE.Mesh(scanHaloGeo, scanHaloMat);
  scanHaloMesh.position.z = 0.046;
  scanHaloMesh.renderOrder = 5;
  portraitGroup.add(scanHaloMesh);

  const galaxyHit = new THREE.Mesh(
    new THREE.SphereGeometry(2.6, 12, 12),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  galaxyHit.userData.action = 'galaxy';
  galaxyGroup.add(galaxyHit);

  // Rebuild dynamic 3D text plaques & portrait photo texture
  let currentConfig = initialConfig;
  let lastPhotoSrc = '__INIT__';
  let lastRecipient = '';

  const rebuildTextMeshes = (cfg: LetterConfig) => {
    if (introEyebrowHandle) {
      introGroup.remove(introEyebrowHandle.group);
      introEyebrowHandle.dispose();
    }
    introEyebrowHandle = createSculpted3DText('NEW YEAR  ·  2027', {
      height: 0.24,
      maxWidth: 3.1,
      color: '#e4e4e7',
      accentColor: '#ff4d6d',
      edgeColor: '#520816',
      italic: false,
      weight: 500,
      fontSize: 78,
      metalness: 0.92,
      roughness: 0.16,
      emissive: '#22040a',
      emissiveIntensity: 0.22,
      depthLayers: 3,
      depthSpread: 0.018,
      maxAniso,
    });
    introEyebrowHandle.group.position.set(0, 0.88, 0.1);
    introGroup.add(introEyebrowHandle.group);

    if (introNameHandle) {
      introGroup.remove(introNameHandle.group);
      introNameHandle.dispose();
    }
    introNameHandle = createSculpted3DText(cfg.recipientName, {
      height: 1.08,
      maxWidth: 4.8,
      color: '#ffffff',
      accentColor: '#e4e4e8',
      edgeColor: '#c8102e',
      italic: true,
      weight: 600,
      fontSize: 152,
      metalness: 0.86,
      roughness: 0.12,
      emissive: '#38040e',
      emissiveIntensity: 0.36,
      depthLayers: 8,
      depthSpread: 0.082,
      maxAniso,
    });
    introNameHandle.group.position.set(0, 0.14, 0.2);
    introGroup.add(introNameHandle.group);

    if (introSubHandle) {
      introGroup.remove(introSubHandle.group);
      introSubHandle.dispose();
    }
    introSubHandle = createSculpted3DText('this is for you', {
      height: 0.38,
      maxWidth: 3.6,
      color: '#ffdbe2',
      accentColor: '#ff4d6d',
      edgeColor: '#6d0718',
      italic: true,
      weight: 500,
      fontSize: 112,
      metalness: 0.72,
      roughness: 0.18,
      emissive: '#3d0610',
      emissiveIntensity: 0.42,
      depthLayers: 4,
      depthSpread: 0.026,
      maxAniso,
    });
    introSubHandle.group.position.set(0, -0.68, 0.14);
    introGroup.add(introSubHandle.group);

    if (monogramHandle) {
      waxSealGroup.remove(monogramHandle.group);
      monogramHandle.dispose();
    }
    const initialChar = (cfg.recipientName.trim()[0] || 'M').toUpperCase();
    monogramHandle = createSculpted3DText(initialChar, {
      height: 0.24,
      maxWidth: 0.24,
      color: '#fafafa',
      accentColor: '#ffe4ea',
      edgeColor: '#540615',
      italic: false,
      weight: 600,
      fontSize: 164,
      metalness: 0.96,
      roughness: 0.12,
      depthLayers: 3,
      depthSpread: 0.02,
      maxAniso,
    });
    monogramHandle.group.position.set(0, 0.02, 0.155);
    waxSealGroup.add(monogramHandle.group);

    if (envNameHandle) {
      namePlateAnchor.remove(envNameHandle.group);
      envNameHandle.dispose();
    }
    envNameHandle = createSculpted3DText(cfg.recipientName, {
      height: 0.36,
      maxWidth: 1.06,
      color: '#ffffff',
      accentColor: '#e4e4e7',
      edgeColor: '#ff2448',
      metalness: 0.92,
      roughness: 0.14,
      emissive: '#38050d',
      emissiveIntensity: 0.4,
      depthLayers: 4,
      depthSpread: 0.02,
      maxAniso,
    });
    envNameHandle.group.position.set(0, 0, 0);
    namePlateAnchor.add(envNameHandle.group);
  };

  const applyPortraitFromImage = (img: HTMLImageElement, recipientName: string) => {
    const layeredCanvas = buildLayeredPortraitCanvas(img, recipientName);
    if (portraitTex) portraitTex.dispose();
    portraitTex = new THREE.CanvasTexture(layeredCanvas);
    portraitTex.colorSpace = THREE.SRGBColorSpace;
    portraitTex.anisotropy = maxAniso;
    portraitTex.needsUpdate = true;
    portraitImgMat.map = portraitTex;
    portraitImgMat.needsUpdate = true;

    const codeCanvas = buildCodePortraitCanvas(img, recipientName);
    if (portraitCodeTex) portraitCodeTex.dispose();
    portraitCodeTex = new THREE.CanvasTexture(codeCanvas);
    portraitCodeTex.colorSpace = THREE.SRGBColorSpace;
    portraitCodeTex.anisotropy = maxAniso;
    portraitCodeTex.needsUpdate = true;
    portraitCodeMat.map = portraitCodeTex;
    portraitCodeMat.needsUpdate = true;

    // Sample luminance targets straight from the couple's actual photo so galaxy morphs into them
    const sc = 56;
    const sr = 64;
    const sCanvas = document.createElement('canvas');
    sCanvas.width = sc;
    sCanvas.height = sr;
    const sCtx = sCanvas.getContext('2d')!;
    sCtx.drawImage(layeredCanvas, 0, 0, sc, sr);
    const d = sCtx.getImageData(0, 0, sc, sr).data;
    const targets: Array<{ x: number; y: number; lum: number }> = [];
    for (let y = 0; y < sr; y += 1) {
      for (let x = 0; x < sc; x += 1) {
        const i = (y * sc + x) * 4;
        const lum = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
        if (lum > 0.14) {
          targets.push({
            x: (x / sc - 0.5) * pFrameW * 0.94,
            y: (0.5 - y / sr) * pFrameH * 0.94 + 0.32,
            lum,
          });
        }
      }
    }
    for (let i = targets.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = targets[i];
      targets[i] = targets[j];
      targets[j] = tmp;
    }
    if (targets.length > 0) {
      for (let i = 0; i < particleCount; i += 1) {
        const t = targets[i % targets.length];
        gTargetX[i] = t.x;
        gTargetY[i] = t.y;
        gTargetLum[i] = t.lum;
      }
    }
  };

  const rebuildPortrait = (cfg: LetterConfig) => {
    const src = cfg.customPortraitDataUrl || DEFAULT_PORTRAIT_URL;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      applyPortraitFromImage(img, cfg.recipientName);
    };
    img.src = src;
  };

  rebuildTextMeshes(initialConfig);
  rebuildPortrait(initialConfig);
  lastPhotoSrc = initialConfig.customPortraitDataUrl || DEFAULT_PORTRAIT_URL;
  lastRecipient = initialConfig.recipientName;

  // Interactive pointer tracking, drag spin & raycasting
  const pointerNdc = new THREE.Vector2(0, 0);
  const smoothPointer = new THREE.Vector2(0, 0);
  const raycaster = new THREE.Raycaster();
  let dragging = false;
  let lastDragX = 0;
  let spinAngle = 0;
  let spinVelocity = 0.26;
  let hoveredEnvelope = false;

  let currentPhase: ScenePhase = 'intro';
  let phaseStart = performance.now();
  let swirlCompleted = false;
  let morphCompleted = false;
  let burstTriggered = false;
  let openRequested = false;
  let pointerDownX = 0;
  let pointerDownY = 0;
  let pointerDownActive = false;
  let pointerDownHitHeart = false;

  const updatePointer = (clientX: number, clientY: number) => {
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  };

  const hitTestHeart = (): boolean => {
    camera.updateMatrixWorld();
    waxSealGroup.updateWorldMatrix(true, true);
    raycaster.setFromCamera(pointerNdc, camera);
    return (
      raycaster.intersectObject(envHitMesh, false).length > 0 ||
      raycaster.intersectObject(waxSealGroup, true).length > 0
    );
  };

  const triggerOpenEnvelope = () => {
    if (currentPhase !== 'envelope' || openRequested) return;
    openRequested = true;
    hoveredEnvelope = false;
    renderer.domElement.style.cursor = 'default';
    callbacks.onOpenEnvelope();
  };

  const onPointerMove = (e: PointerEvent) => {
    updatePointer(e.clientX, e.clientY);

    if (dragging && currentPhase === 'galaxy') {
      const dx = e.clientX - lastDragX;
      lastDragX = e.clientX;
      spinVelocity = THREE.MathUtils.clamp(dx * 0.045, -4.5, 4.5);
    }

    if (currentPhase === 'envelope') {
      hoveredEnvelope = hitTestHeart();
      renderer.domElement.style.cursor = hoveredEnvelope ? 'pointer' : 'default';
    } else if (currentPhase === 'galaxy') {
      renderer.domElement.style.cursor = dragging ? 'grabbing' : 'grab';
    } else {
      renderer.domElement.style.cursor = 'default';
    }
  };

  const onPointerDown = (e: PointerEvent) => {
    updatePointer(e.clientX, e.clientY);
    pointerDownX = e.clientX;
    pointerDownY = e.clientY;
    pointerDownActive = true;
    pointerDownHitHeart = currentPhase === 'envelope' ? hitTestHeart() : false;

    if (currentPhase === 'galaxy') {
      dragging = true;
      lastDragX = e.clientX;
      renderer.domElement.style.cursor = 'grabbing';
    }
  };

  const onPointerUp = (e: PointerEvent) => {
    if (currentPhase === 'envelope' && pointerDownActive) {
      updatePointer(e.clientX, e.clientY);
      const dist = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
      if (dist < 18 && (pointerDownHitHeart || hitTestHeart())) {
        triggerOpenEnvelope();
      }
    }
    pointerDownActive = false;
    pointerDownHitHeart = false;
    dragging = false;
  };

  const onClick = (e: MouseEvent) => {
    updatePointer(e.clientX, e.clientY);
    if (currentPhase === 'envelope') {
      if (hitTestHeart()) {
        triggerOpenEnvelope();
      }
    } else if (currentPhase === 'galaxy' && Math.abs(spinVelocity) < 0.7) {
      camera.updateMatrixWorld();
      galaxyHit.updateWorldMatrix(true, false);
      raycaster.setFromCamera(pointerNdc, camera);
      if (raycaster.intersectObject(galaxyHit).length > 0) {
        callbacks.onTriggerMorph();
      }
    }
  };

  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointerup', onPointerUp);
  renderer.domElement.addEventListener('click', onClick);

  const onResize = () => {
    const w = Math.max(container.clientWidth, 1);
    const h = Math.max(container.clientHeight, 1);
    const pr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h);
  };
  window.addEventListener('resize', onResize);

  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }

  let frameId = 0;
  let lastTime = performance.now();
  let disposed = false;

  const afterDraw = (cb: () => void) => {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) {
      frameId = window.setTimeout(cb, 80);
      return;
    }
    gl.flush();
    const poll = () => {
      if (disposed) {
        gl.deleteSync(sync);
        return;
      }
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        frameId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        frameId = window.setTimeout(cb, 80);
      }
    };
    frameId = window.setTimeout(poll, 5);
  };

  const tick = (now: number) => {
    if (disposed) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    let elapsed = (now - phaseStart) / 1000;
    const total = now / 1000;

    callbacks.onBeforeFrame?.(currentPhase, elapsed);
    elapsed = (now - phaseStart) / 1000;

    smoothPointer.x = THREE.MathUtils.damp(smoothPointer.x, pointerNdc.x, 4.2, dt);
    smoothPointer.y = THREE.MathUtils.damp(smoothPointer.y, pointerNdc.y, 4.2, dt);

    // Drift background ambient light orbs smoothly and dim behind the portrait photo
    crimsonOrb.position.x = -1.6 + Math.sin(total * 0.35) * 1.1;
    crimsonOrb.position.y = 0.2 + Math.cos(total * 0.28) * 0.65;
    whiteOrb.position.x = 2.0 + Math.cos(total * 0.3) * 1.1;
    whiteOrb.position.y = 1.0 + Math.sin(total * 0.24) * 0.7;

    const targetCrimsonOrbOpacity =
      currentPhase === 'portrait' ? 0.26 : currentPhase === 'morph' ? 0.42 : 0.72;
    const targetWhiteOrbOpacity =
      currentPhase === 'portrait' ? 0.18 : currentPhase === 'morph' ? 0.32 : 0.65;
    crimsonOrbMat.opacity = THREE.MathUtils.damp(
      crimsonOrbMat.opacity,
      targetCrimsonOrbOpacity,
      2.6,
      dt,
    );
    whiteOrbMat.opacity = THREE.MathUtils.damp(
      whiteOrbMat.opacity,
      targetWhiteOrbOpacity,
      2.6,
      dt,
    );

    // Moving glint & white overhead sheen lights sliding over PBR curved lacquer & chrome
    glintLight.position.x = Math.sin(total * 0.75) * 3.1 + smoothPointer.x * 1.5;
    glintLight.position.y = Math.cos(total * 0.55) * 1.6 + smoothPointer.y * 1.1;
    glossSweepLight.position.x = Math.cos(total * 0.52) * 3.8 + smoothPointer.x * 1.2;
    glossSweepLight.position.y = 2.8 + Math.sin(total * 0.42) * 0.8;

    // Subtle organic camera breathing drift
    camera.position.x = THREE.MathUtils.damp(camera.position.x, smoothPointer.x * 0.18, 2.5, dt);
    camera.position.y = THREE.MathUtils.damp(
      camera.position.y,
      0.16 + Math.sin(total * 0.5) * 0.06 + smoothPointer.y * 0.12,
      2.5,
      dt,
    );

    // Animate 3D instanced crystal snowflakes & ruby accents
    for (let i = 0; i < snowCount; i += 1) {
      const s = snowData[i];
      s.y -= s.speed * dt;
      s.x += Math.sin(total * 0.8 + s.sway) * 0.16 * dt;
      if (s.y < -4.6) {
        s.y = 4.6;
        s.x = (Math.random() - 0.5) * 14;
      }
      _vec3.set(s.x, s.y, s.z);
      _euler.set(total * s.rotSpeed, total * s.rotSpeed * 0.7, s.sway);
      _quat.setFromEuler(_euler);
      const visScale =
        currentPhase === 'galaxy' || currentPhase === 'morph' || currentPhase === 'portrait'
          ? s.scale * 0.45
          : s.scale;
      _scale.setScalar(visScale);
      _mat4.compose(_vec3, _quat, _scale);
      snowMesh.setMatrixAt(i, _mat4);
    }
    snowMesh.instanceMatrix.needsUpdate = true;

    const isPortraitViewport = width / Math.max(1, height) < 0.78;
    const targetZ = isPortraitViewport
      ? 8.7
      : currentPhase === 'envelope' || currentPhase === 'opening'
        ? 6.9
        : 6.1;
    const targetFov =
      currentPhase === 'morph' && elapsed < 1.1
        ? 42 + Math.sin((elapsed / 1.1) * Math.PI) * 9
        : 42;
    camera.position.z = THREE.MathUtils.damp(camera.position.z, targetZ, 3.0, dt);
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 4.0, dt);
      camera.updateProjectionMatrix();
    }

    introGroup.visible = currentPhase === 'intro';
    envelopeGroup.visible =
      currentPhase === 'envelope' || currentPhase === 'opening' || currentPhase === 'letter';
    galaxyGroup.visible =
      currentPhase === 'swirl' ||
      currentPhase === 'galaxy' ||
      currentPhase === 'morph' ||
      currentPhase === 'portrait';

    if (currentPhase === 'intro') {
      const enter = easeOutQuart(Math.min(1, elapsed / 0.95));
      introStar.rotation.y = total * 1.15;
      introStar.rotation.x = Math.sin(total * 0.8) * 0.25;
      introOuterRing.rotation.z = total * 0.22;
      introOuterRing.rotation.y = -0.24 + Math.sin(total * 0.38) * 0.14;
      introInnerRing.rotation.z = -total * 0.32;
      introInnerRing.rotation.x = -0.28 + Math.cos(total * 0.42) * 0.14;
      introGroup.scale.setScalar(0.9 + enter * 0.1);
      introGroup.rotation.y = smoothPointer.x * 0.22 + (1 - enter) * -0.14;
      introGroup.rotation.x = -smoothPointer.y * 0.12 + (1 - enter) * 0.06;
      introGroup.position.y = (1 - enter) * -0.28 + Math.sin(total * 1.35) * 0.06;

      // Graceful staggered 3-tier compile reveal
      introEyebrowHandle?.setReveal(easeInOutCubic(Math.min(1, Math.max(0, (elapsed - 0.12) / 1.05))));
      introNameHandle?.setReveal(easeInOutCubic(Math.min(1, Math.max(0, (elapsed - 0.5) / 1.95))));
      const ruleT = easeInOutCubic(Math.min(1, Math.max(0, (elapsed - 0.9) / 1.15)));
      introRule.scale.x = Math.max(0.001, ruleT);
      introRuleMat.opacity = 0.85 * ruleT;
      introSubHandle?.setReveal(easeInOutCubic(Math.min(1, Math.max(0, (elapsed - 1.65) / 1.65))));
    }

    if (envelopeGroup.visible) {
      const hoverLift = currentPhase === 'envelope' && hoveredEnvelope ? 0.12 : 0;
      const targetScale =
        currentPhase === 'letter'
          ? 0.88
          : currentPhase === 'envelope' && hoveredEnvelope
            ? 1.035
            : 0.98;

      envelopeGroup.position.y = THREE.MathUtils.damp(
        envelopeGroup.position.y,
        (currentPhase === 'letter' ? -0.36 : Math.sin(total * 1.3) * 0.05) + hoverLift,
        4.2,
        dt,
      );
      const nextS = THREE.MathUtils.damp(envelopeGroup.scale.x, targetScale, 4.8, dt);
      envelopeGroup.scale.setScalar(nextS);

      // 3/4 showcase rotation so users see the arched glossy shell, side crimson flag & pedestal
      const showcaseYaw =
        currentPhase === 'envelope'
          ? -0.36 + Math.sin(total * 0.45) * 0.14
          : currentPhase === 'opening'
            ? -0.14
            : -0.26;
      envelopeGroup.rotation.y = THREE.MathUtils.damp(
        envelopeGroup.rotation.y,
        showcaseYaw + smoothPointer.x * 0.42,
        3.6,
        dt,
      );
      envelopeGroup.rotation.x = THREE.MathUtils.damp(
        envelopeGroup.rotation.x,
        -smoothPointer.y * 0.16 + (currentPhase === 'letter' ? -0.06 : 0.08),
        3.8,
        dt,
      );

      // Hinged front door swings smoothly forward/down revealing the glowing crimson interior
      const targetDoorRot =
        currentPhase === 'opening' || currentPhase === 'letter' ? Math.PI * 0.62 : 0;
      doorPivot.rotation.x = THREE.MathUtils.damp(
        doorPivot.rotation.x,
        targetDoorRot,
        currentPhase === 'opening' ? 3.2 : 4.2,
        dt,
      );

      // Articulated crimson signal flag lowers gracefully once letterbox is opened
      const targetFlagRot =
        currentPhase === 'opening' || currentPhase === 'letter' ? Math.PI * 0.56 : 0;
      flagPivot.rotation.x = THREE.MathUtils.damp(
        flagPivot.rotation.x,
        targetFlagRot,
        3.8,
        dt,
      );

      // Interior ruby light blooms softly when the heavy door swings open
      const targetInteriorGlow =
        currentPhase === 'opening' || currentPhase === 'letter' ? 3.2 : 0.75;
      interiorLight.intensity = THREE.MathUtils.damp(
        interiorLight.intensity,
        targetInteriorGlow,
        4.0,
        dt,
      );

      // Pearl-white letter glides outward & upward from the glowing crimson chamber
      const targetCardZ =
        currentPhase === 'opening' && elapsed > 0.45
          ? 1.38
          : currentPhase === 'letter'
            ? 1.56
            : 0.42;
      const targetCardY =
        currentPhase === 'opening' && elapsed > 0.45
          ? 0.42
          : currentPhase === 'letter'
            ? 0.72
            : -0.18;
      risingCardGroup.position.z = THREE.MathUtils.damp(risingCardGroup.position.z, targetCardZ, 3.2, dt);
      risingCardGroup.position.y = THREE.MathUtils.damp(risingCardGroup.position.y, targetCardY, 3.2, dt);

      if ((currentPhase === 'opening' || currentPhase === 'letter') && !burstTriggered) {
        burstTriggered = true;
        spawnWaxBurst();
      }
      if (currentPhase === 'envelope') {
        burstTriggered = false;
        waxSealGroup.visible = true;
        // Soft realistic double-beat heartbeat (lub-dub) drawing the eye directly to the 3D heart
        const beatPhase = (total * 0.92) % 1;
        const lub = Math.exp(-Math.pow((beatPhase - 0.1) * 14, 2)) * 0.075;
        const dub = Math.exp(-Math.pow((beatPhase - 0.27) * 16, 2)) * 0.05;
        const pulse = lub + dub;
        const targetHeartScale = (hoveredEnvelope ? 1.14 : 1.0) + pulse;
        waxSealGroup.scale.setScalar(
          THREE.MathUtils.damp(waxSealGroup.scale.x, targetHeartScale, 12, dt),
        );
        heartMaterial.emissiveIntensity = (hoveredEnvelope ? 0.45 : 0.2) + pulse * 2.2;
        heartLight.intensity = (hoveredEnvelope ? 1.8 : 0.9) + pulse * 5.0;
        monogramHandle?.setReveal(easeInOutCubic(Math.min(1, Math.max(0, (elapsed - 0.15) / 1.15))));
        envNameHandle?.setReveal(easeInOutCubic(Math.min(1, Math.max(0, (elapsed - 0.45) / 2.35))));
      } else {
        waxSealGroup.visible = false;
        heartLight.intensity = 0;
        envNameHandle?.setReveal(1);
      }

      for (let i = shards.length - 1; i >= 0; i -= 1) {
        const sh = shards[i];
        sh.life += dt;
        sh.vel.y -= 5.4 * dt;
        sh.mesh.position.addScaledVector(sh.vel, dt);
        sh.mesh.rotation.x += sh.rotVel.x * dt;
        sh.mesh.rotation.y += sh.rotVel.y * dt;
        sh.mesh.scale.multiplyScalar(Math.max(0.01, 1 - dt * 1.4));
        if (sh.life >= sh.maxLife) {
          envelopeGroup.remove(sh.mesh);
          shards.splice(i, 1);
        }
      }
    }

    if (galaxyGroup.visible) {
      if (currentPhase === 'morph') {
        const boost = Math.min(1, elapsed / 0.85);
        spinVelocity = 0.22 + easeInOutCubic(boost) * 4.2;
      } else if (!dragging) {
        spinVelocity = THREE.MathUtils.damp(spinVelocity, 0.22, 2.5, dt);
      }
      spinAngle += spinVelocity * dt;

      if (currentPhase === 'swirl') {
        swirlProps.forEach((sp) => {
          const lt = THREE.MathUtils.clamp((elapsed - sp.delay) / 2.6, 0, 1);
          if (lt <= 0 || lt >= 1) {
            sp.group.visible = false;
          } else {
            sp.group.visible = true;
            const r = sp.startRadius * Math.pow(1 - lt, 1.15);
            const a = sp.angle + lt * Math.PI * 1.9 * sp.speed * 0.65;
            sp.group.position.set(Math.cos(a) * r, Math.sin(a) * r * 0.62, sp.zOff * (1 - lt));
            sp.group.rotation.y += sp.spin * dt * 2.0;
            sp.group.rotation.z = a * 0.18;
            const sc = (1 - lt * 0.65) * (lt < 0.14 ? lt / 0.14 : 1);
            sp.group.scale.setScalar(Math.max(0.05, sc * 0.56));
          }
        });
        if (elapsed >= 3.75 && !swirlCompleted) {
          swirlCompleted = true;
          callbacks.onSwirlComplete();
        }
      } else {
        swirlProps.forEach((sp) => {
          sp.group.visible = false;
        });
      }

      let morphT = 0;
      let portraitAlpha = 0;
      let scanT = 0;
      if (currentPhase === 'morph') {
        morphT = elapsed > 0.65 ? easeInOutCubic(Math.min(1, (elapsed - 0.65) / 1.55)) : 0;
        portraitAlpha = elapsed > 1.35 ? easeOutQuart(Math.min(1, (elapsed - 1.35) / 0.95)) : 0;
        // Start scanning code-matrix gently into crisp photo during final moments of morph
        scanT = elapsed > 1.9 ? easeInOutCubic(Math.min(1, (elapsed - 1.9) / 3.2)) : 0;
        if (elapsed >= 2.75 && !morphCompleted) {
          morphCompleted = true;
          callbacks.onMorphComplete();
        }
      } else if (currentPhase === 'portrait') {
        morphT = 1;
        portraitAlpha = 1;
        // Slow, smooth top-to-bottom compile scan over first ~3.1s of portrait phase
        const shifted = Math.min(1, (elapsed + 0.65) / 3.55);
        scanT = easeInOutCubic(shifted);
      }

      const posAttr = galaxyPointsGeo.attributes.position as THREE.BufferAttribute;
      const tiltX = 0.62;
      const cosT = Math.cos(tiltX);
      const sinT = Math.sin(tiltX);
      const spreadScale =
        currentPhase === 'swirl' ? 0.22 + 0.78 * easeOutQuart(Math.min(1, elapsed / 3.4)) : 1;

      for (let i = 0; i < particleCount; i += 1) {
        const a = gBaseAngles[i] + spinAngle * gOrbitSpeed[i];
        const r = gBaseRadii[i] * spreadScale;
        const x0 = Math.cos(a) * r;
        const z0 = Math.sin(a) * r;
        const y0 = gBaseZ[i] * spreadScale;

        const gx = x0;
        const gy = y0 * cosT - z0 * sinT + 0.36;
        const gz = y0 * sinT + z0 * cosT;

        const px = gTargetX[i];
        const py = gTargetY[i];
        const pz = 0.08 + gTargetLum[i] * 0.14;

        posAttr.setXYZ(
          i,
          morphT > 0 ? gx + (px - gx) * morphT : gx,
          morphT > 0 ? gy + (py - gy) * morphT : gy,
          morphT > 0 ? gz + (pz - gz) * morphT : gz,
        );
      }
      posAttr.needsUpdate = true;
      galaxyPointsMat.opacity = currentPhase === 'portrait' ? 0.14 : 0.88;

      // Update floating love-letter words & mini sealed envelopes orbiting the galaxy
      letterGalaxy.update({
        phase: currentPhase,
        elapsed,
        total,
        spinAngle,
        morphT,
        dt,
      });

      portraitGroup.visible = portraitAlpha > 0.01;
      portraitImgMat.opacity = portraitAlpha;
      portraitScanUniform.value = scanT;

      // Keep ASCII code-matrix vividly lit under uncompiled rows, then settle to a subtle ghost rim
      const codePresence = scanT < 0.995 ? portraitAlpha * (0.98 - scanT * 0.25) : 0;
      portraitCodeMat.opacity = codePresence;
      portraitCodePlane.visible = codePresence > 0.02;

      // Drive the physical crimson/white laser scan beam across the portrait surface
      const beamActive = portraitAlpha > 0.08 && scanT > 0.01 && scanT < 0.992;
      scanBeamMesh.visible = beamActive;
      scanHaloMesh.visible = beamActive;
      if (beamActive) {
        const beamY = pFrameH / 2 - scanT * pFrameH;
        const flicker = 0.85 + Math.sin(total * 44) * 0.15;
        scanBeamMesh.position.y = beamY;
        scanHaloMesh.position.y = beamY;
        scanBeamMat.opacity = portraitAlpha * flicker * 0.92;
        scanHaloMat.opacity = portraitAlpha * flicker * 0.36;
      } else {
        scanBeamMat.opacity = 0;
        scanHaloMat.opacity = 0;
      }

      if (portraitGroup.visible) {
        const trimMat = pTrimEdges.material as THREE.LineBasicMaterial;
        trimMat.opacity = beamActive ? 0.56 + Math.sin(total * 20) * 0.24 : 0.42;
      }

      if (portraitGroup.visible) {
        portraitGroup.rotation.y = THREE.MathUtils.damp(
          portraitGroup.rotation.y,
          smoothPointer.x * 0.22,
          4.2,
          dt,
        );
        portraitGroup.rotation.x = THREE.MathUtils.damp(
          portraitGroup.rotation.x,
          -smoothPointer.y * 0.14,
          4.2,
          dt,
        );
        portraitGroup.position.y = 0.32 + Math.sin(total * 1.3) * 0.045;
      }
    }

    renderer.render(scene, camera);
    callbacks.onFrame?.(renderer.domElement, currentPhase, elapsed);
    if (isSoftwareGl)
      afterDraw(() => {
        if (!disposed) tick(performance.now());
      });
    else frameId = requestAnimationFrame(tick);
  };

  frameId = requestAnimationFrame(tick);

  return {
    setPhase: (phase: ScenePhase) => {
      if (currentPhase !== phase) {
        currentPhase = phase;
        phaseStart = performance.now();
        if (phase === 'envelope') {
          openRequested = false;
          envelopeGroup.visible = true;
          waxSealGroup.visible = true;
        }
        if (phase === 'opening' || phase === 'letter') {
          hoveredEnvelope = false;
        }
        if (phase === 'swirl') {
          swirlCompleted = false;
          morphCompleted = false;
        }
        if (phase === 'morph') {
          morphCompleted = false;
        }
      }
    },
    updateConfig: (cfg: LetterConfig) => {
      const textChanged =
        cfg.recipientName !== currentConfig.recipientName ||
        cfg.greetingLine !== currentConfig.greetingLine ||
        cfg.senderName !== currentConfig.senderName ||
        cfg.portraitSubtitle !== currentConfig.portraitSubtitle ||
        cfg.paragraphs.join('|') !== currentConfig.paragraphs.join('|');
      currentConfig = cfg;
      const nameChanged = cfg.recipientName !== lastRecipient;
      if (nameChanged) {
        lastRecipient = cfg.recipientName;
        rebuildTextMeshes(cfg);
      }
      if (textChanged) {
        galaxyGroup.remove(letterGalaxy.group);
        letterGalaxy.dispose();
        letterGalaxy = createLoveLetterGalaxy(cfg, mats);
        galaxyGroup.add(letterGalaxy.group);
      }
      const photoKey = cfg.customPortraitDataUrl || DEFAULT_PORTRAIT_URL;
      if (photoKey !== lastPhotoSrc || nameChanged) {
        lastPhotoSrc = photoKey;
        rebuildPortrait(currentConfig);
      }
    },
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('click', onClick);
      window.removeEventListener('resize', onResize);

      introEyebrowHandle?.dispose();
      introNameHandle?.dispose();
      introSubHandle?.dispose();
      introOuterRingGeo.dispose();
      introInnerRingGeo.dispose();
      introOuterGemGeo.dispose();
      introRuleGeo.dispose();
      introRuleMat.dispose();
      monogramHandle?.dispose();
      envNameHandle?.dispose();
      letterGalaxy.dispose();
      if (portraitTex) portraitTex.dispose();
      if (portraitCodeTex) portraitCodeTex.dispose();
      portraitCodeMat.dispose();
      scanBeamGeo.dispose();
      scanBeamMat.dispose();
      scanHaloGeo.dispose();
      scanHaloMat.dispose();
      crimsonOrbTex.dispose();
      whiteOrbTex.dispose();
      orbGeo.dispose();
      snowGeo.dispose();
      letterbox.dispose();
      shardGeo.dispose();
      galaxyPointsGeo.dispose();
      galaxyPointsMat.dispose();
      pBackObsidianGeo.dispose();
      pBevelGeo.dispose();
      portraitImgMat.dispose();
      envTex.dispose();
      mats.dispose();
      pbr.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
