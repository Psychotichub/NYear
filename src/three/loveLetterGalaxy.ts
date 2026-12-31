import * as THREE from 'three';
import type { LetterConfig } from '../types/letter';
import type { MaterialLibrary } from './materials';

interface LetterOrbitNode {
  sprite: THREE.Sprite;
  material: THREE.SpriteMaterial;
  texture: THREE.CanvasTexture;
  arm: number;
  baseAngle: number;
  baseRadius: number;
  baseZ: number;
  orbitSpeed: number;
  baseScaleW: number;
  baseScaleH: number;
  delay: number;
  isCrimson: boolean;
}

interface MiniEnvelopeNode {
  group: THREE.Group;
  arm: number;
  baseAngle: number;
  baseRadius: number;
  baseZ: number;
  orbitSpeed: number;
  delay: number;
  tumble: THREE.Vector3;
}

export interface LoveLetterGalaxyHandle {
  group: THREE.Group;
  update: (params: {
    phase: string;
    elapsed: number;
    total: number;
    spinAngle: number;
    morphT: number;
    dt: number;
  }) => void;
  dispose: () => void;
}

function splitIntoPoeticChunks(cfg: LetterConfig): string[] {
  const raw: string[] = [];

  if (cfg.recipientName.trim()) {
    raw.push(cfg.recipientName.trim());
  }
  if (cfg.greetingLine.trim()) {
    raw.push(cfg.greetingLine.trim());
  }

  cfg.paragraphs.forEach((para) => {
    const cleaned = para.replace(/[—–]+/g, ' ').replace(/\s+/g, ' ').trim();
    const words = cleaned.split(' ').filter(Boolean);
    let i = 0;
    while (i < words.length) {
      const size = i % 3 === 0 ? 2 : 3;
      const chunk = words.slice(i, i + size).join(' ').replace(/[.,;:]+$/, '');
      if (chunk.length >= 3) {
        raw.push(chunk);
      }
      i += size;
    }
  });

  if (cfg.senderName.trim()) {
    raw.push(cfg.senderName.trim());
  }
  if (cfg.portraitSubtitle.trim()) {
    raw.push(cfg.portraitSubtitle.trim());
  }
  raw.push('2027');

  // Target ~40 balanced orbiting phrases so the spiral arms read richly without overcrowding
  const deduped = raw.filter(Boolean);
  if (deduped.length === 0) return ['Mi Nina', '2027'];

  const targetCount = 40;
  const out: string[] = [];
  for (let i = 0; i < targetCount; i += 1) {
    out.push(deduped[i % deduped.length]);
  }
  return out;
}

function makeWordSpriteTexture(
  text: string,
  accent: 'white' | 'crimson' | 'silver',
  useMono: boolean,
): { texture: THREE.CanvasTexture; aspect: number } {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const fontSize = useMono ? 34 : 46;
  const fontSpec = useMono
    ? `500 ${fontSize}px "IBM Plex Mono", monospace`
    : `italic 600 ${fontSize}px "Cormorant Garamond", Georgia, serif`;

  ctx.font = fontSpec;
  const measured = Math.max(96, Math.ceil(ctx.measureText(text).width));
  const padX = 48;
  const w = Math.min(768, measured + padX * 2);
  const h = 112;
  canvas.width = w;
  canvas.height = h;

  ctx.clearRect(0, 0, w, h);
  ctx.font = fontSpec;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Soft starlight bloom halo behind lettering
  if (accent === 'crimson') {
    ctx.shadowColor = 'rgba(239, 35, 60, 0.92)';
    ctx.shadowBlur = 22;
    ctx.fillStyle = '#ff6b84';
  } else if (accent === 'silver') {
    ctx.shadowColor = 'rgba(220, 20, 60, 0.55)';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#d8d8e2';
  } else {
    ctx.shadowColor = 'rgba(255, 255, 255, 0.65)';
    ctx.shadowBlur = 20;
    ctx.fillStyle = '#ffffff';
  }

  ctx.fillText(text, w / 2, h / 2, w - 28);

  // Crisp core pass on top for effortless readability
  ctx.shadowBlur = 0;
  ctx.fillStyle =
    accent === 'crimson' ? '#ff99aa' : accent === 'silver' ? '#f0f0f5' : '#ffffff';
  ctx.fillText(text, w / 2, h / 2, w - 28);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;

  return { texture, aspect: w / h };
}

function buildMiniEnvelopeMesh(
  mats: MaterialLibrary,
  envGeo: THREE.BoxGeometry,
  flapGeo: THREE.ConeGeometry,
  sealGeo: THREE.CylinderGeometry,
): THREE.Group {
  const g = new THREE.Group();

  const body = new THREE.Mesh(envGeo, mats.pearlPaper);
  g.add(body);

  const flap = new THREE.Mesh(flapGeo, mats.pearlPaperInner);
  flap.rotation.z = Math.PI;
  flap.scale.set(1, 0.55, 0.14);
  flap.position.set(0, 0.04, 0.016);
  g.add(flap);

  const seal = new THREE.Mesh(sealGeo, mats.crimsonLacquer);
  seal.rotation.x = Math.PI / 2;
  seal.position.set(0, -0.005, 0.02);
  g.add(seal);

  return g;
}

/**
 * Builds a breathtaking 3D spiral galaxy literally woven from the user's love letter:
 * - 40 glowing, camera-facing love-letter phrase ribbons distributed across 4 spiral arms
 * - 12 miniature folded pearl-white & crimson-sealed envelopes drifting along outer arms
 * - Cinematic outward vortex burst during 'swirl', smooth 3D orbit during 'galaxy',
 *   and inward convergence during 'morph' into the couple photo.
 */
export function createLoveLetterGalaxy(
  config: LetterConfig,
  mats: MaterialLibrary,
): LoveLetterGalaxyHandle {
  const group = new THREE.Group();
  const tokens = splitIntoPoeticChunks(config);
  const armCount = 4;

  const nodes: LetterOrbitNode[] = [];
  tokens.forEach((phrase, i) => {
    const arm = i % armCount;
    const u = Math.pow((i + 0.5) / tokens.length, 0.85); // 0 inner -> 1 outer
    const rad = 0.58 + u * 2.75;
    const twist = rad * 1.55;
    const jitter = ((i * 73) % 100) / 100 - 0.5;
    const baseAngle = (Math.PI * 2 * arm) / armCount + twist + jitter * 0.34;
    const baseZ = jitter * 0.55;

    const accent: 'white' | 'crimson' | 'silver' =
      i % 4 === 0 ? 'crimson' : i % 3 === 0 ? 'silver' : 'white';
    const useMono = i % 7 === 5;
    const { texture, aspect } = makeWordSpriteTexture(phrase, accent, useMono);

    const material = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const sprite = new THREE.Sprite(material);
    const scaleH = (0.24 + (1 - u) * 0.1) * (accent === 'crimson' ? 1.12 : 1.0);
    const scaleW = scaleH * aspect;
    sprite.scale.set(scaleW, scaleH, 1);
    group.add(sprite);

    nodes.push({
      sprite,
      material,
      texture,
      arm,
      baseAngle,
      baseRadius: rad,
      baseZ,
      orbitSpeed: 0.28 + (1 - u) * 0.42,
      baseScaleW: scaleW,
      baseScaleH: scaleH,
      delay: (i / tokens.length) * 1.15,
      isCrimson: accent === 'crimson',
    });
  });

  // Shared miniature envelope geometries (disposed cleanly once)
  const miniEnvGeo = new THREE.BoxGeometry(0.28, 0.18, 0.022);
  const miniFlapGeo = new THREE.ConeGeometry(0.18, 0.18, 4);
  const miniSealGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.018, 14);

  const miniEnvelopes: MiniEnvelopeNode[] = [];
  for (let i = 0; i < 12; i += 1) {
    const arm = i % armCount;
    const u = (i + 0.35) / 12;
    const rad = 0.95 + u * 2.3;
    const twist = rad * 1.5;
    const baseAngle = (Math.PI * 2 * arm) / armCount + twist + 0.22;
    const eg = buildMiniEnvelopeMesh(mats, miniEnvGeo, miniFlapGeo, miniSealGeo);
    eg.scale.setScalar(0.88 + (i % 3) * 0.14);
    group.add(eg);

    miniEnvelopes.push({
      group: eg,
      arm,
      baseAngle,
      baseRadius: rad,
      baseZ: ((i * 37) % 100) / 100 * 0.5 - 0.25,
      orbitSpeed: 0.34 + (1 - u) * 0.35,
      delay: (i / 12) * 0.9,
      tumble: new THREE.Vector3(0.4 + (i % 3) * 0.22, 0.75 + (i % 2) * 0.3, 0.32),
    });
  }

  const tiltX = 0.62;
  const cosT = Math.cos(tiltX);
  const sinT = Math.sin(tiltX);

  const easeOutQuart = (t: number) => 1 - Math.pow(1 - t, 4);
  const easeInOutCubic = (t: number) =>
    t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

  return {
    group,
    update: ({ phase, elapsed, total, spinAngle, morphT, dt }) => {
      // Dramatic outward unfold during 'swirl', calm reading during 'galaxy',
      // luminous inward pull during 'morph', subtle distant echoes on 'portrait'.
      const isSwirl = phase === 'swirl';
      const isGalaxy = phase === 'galaxy';
      const isMorph = phase === 'morph';
      const isPortrait = phase === 'portrait';

      nodes.forEach((n, idx) => {
        let localR = n.baseRadius;
        let alpha = 0;
        let scaleBoost = 1;
        let extraTwist = 0;

        if (isSwirl) {
          const lt = THREE.MathUtils.clamp((elapsed - n.delay) / 2.25, 0, 1);
          const eased = easeOutQuart(lt);
          // Words burst gently from the folded letter center outward into spiral arms
          localR = 0.08 + eased * n.baseRadius;
          extraTwist = (1 - eased) * Math.PI * 1.4;
          alpha = lt > 0 ? Math.min(0.95, lt * 1.8) : 0;
          scaleBoost = 0.35 + eased * 0.75;
        } else if (isGalaxy) {
          const shimmer = 0.8 + Math.sin(total * 1.4 + idx * 0.9) * 0.16;
          alpha = Math.min(1, 0.85 * shimmer + (n.isCrimson ? 0.14 : 0));
          scaleBoost = 1 + Math.sin(total * 1.1 + idx) * 0.05;
        } else if (isMorph) {
          const pull = easeInOutCubic(morphT);
          localR = n.baseRadius * (1 - pull * 0.92);
          extraTwist = pull * Math.PI * 2.2;
          alpha = (1 - pull) * 0.95;
          scaleBoost = 1 - pull * 0.55;
        } else if (isPortrait) {
          // Soft halo of distant love-letter words still drifting gently around the portrait
          localR = n.baseRadius * 1.18 + 0.5;
          alpha = idx % 3 === 0 ? 0.24 : 0;
          scaleBoost = 0.86;
        }

        const a = n.baseAngle + spinAngle * n.orbitSpeed + extraTwist;
        const x0 = Math.cos(a) * localR;
        const z0 = Math.sin(a) * localR;
        const y0 = n.baseZ + Math.sin(total * 0.9 + idx) * 0.06;

        const gx = x0;
        const gy = y0 * cosT - z0 * sinT + 0.36;
        const gz = y0 * sinT + z0 * cosT;

        n.sprite.position.set(gx, gy, gz);
        // Subtle depth-based fade so foreground phrases pop sharply over rear ones
        const depthFade = THREE.MathUtils.clamp(0.55 + (gz + 2.4) / 5.2, 0.38, 1.0);
        n.material.opacity = alpha * depthFade;
        n.sprite.visible = n.material.opacity > 0.02;
        n.sprite.scale.set(n.baseScaleW * scaleBoost, n.baseScaleH * scaleBoost, 1);
      });

      miniEnvelopes.forEach((me, idx) => {
        let localR = me.baseRadius;
        let visScale = 1;
        let extraTwist = 0;

        if (isSwirl) {
          const lt = THREE.MathUtils.clamp((elapsed - me.delay) / 2.35, 0, 1);
          const eased = easeOutQuart(lt);
          localR = 0.05 + eased * me.baseRadius;
          extraTwist = (1 - eased) * Math.PI * 1.8;
          visScale = lt > 0 ? 0.15 + eased * 0.95 : 0;
        } else if (isGalaxy) {
          visScale = 1;
        } else if (isMorph) {
          const pull = easeInOutCubic(morphT);
          localR = me.baseRadius * (1 - pull * 0.96);
          extraTwist = pull * Math.PI * 2.8;
          visScale = Math.max(0.01, 1 - pull);
        } else if (isPortrait) {
          visScale = 0;
        }

        const a = me.baseAngle + spinAngle * me.orbitSpeed + extraTwist;
        const x0 = Math.cos(a) * localR;
        const z0 = Math.sin(a) * localR;
        const y0 = me.baseZ + Math.sin(total * 1.2 + idx * 1.7) * 0.08;

        const gx = x0;
        const gy = y0 * cosT - z0 * sinT + 0.36;
        const gz = y0 * sinT + z0 * cosT;

        me.group.visible = visScale > 0.04;
        if (me.group.visible) {
          me.group.position.set(gx, gy, gz);
          me.group.scale.setScalar(visScale * 0.92);
          me.group.rotation.x += me.tumble.x * dt;
          me.group.rotation.y += me.tumble.y * dt;
          me.group.rotation.z += me.tumble.z * dt;
        }
      });
    },
    dispose: () => {
      nodes.forEach((n) => {
        group.remove(n.sprite);
        n.material.dispose();
        n.texture.dispose();
      });
      miniEnvGeo.dispose();
      miniFlapGeo.dispose();
      miniSealGeo.dispose();
    },
  };
}
