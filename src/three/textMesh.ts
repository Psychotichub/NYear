import * as THREE from 'three';
import { createReliefTextTexture, type ReliefTextTexture } from './pbrTextures';

export interface Textured3DTextHandle {
  group: THREE.Group;
  /** Progress 0..1 revealing the 3D text left-to-right like live-compiled code */
  setReveal: (progress: number) => void;
  dispose: () => void;
}

function attachHorizontalCodeReveal(
  mat: THREE.MeshPhysicalMaterial,
  uniform: { value: number },
  cacheKey: string,
  withEmissiveEdge: boolean,
): void {
  mat.customProgramCacheKey = () => cacheKey;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uReveal = uniform;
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
uniform float uReveal;
varying vec2 vCodeUv;`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
if (uReveal < 0.999) {
  float revealFade = 1.0 - smoothstep(uReveal - 0.085, uReveal + 0.015, vCodeUv.x);
  if (revealFade <= 0.01) discard;
  diffuseColor.a *= revealFade;
}`,
      );

    if (withEmissiveEdge) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
if (uReveal < 0.999) {
  float codeEdge = max(0.0, uReveal - vCodeUv.x);
  float glow = exp(-codeEdge * 18.0);
  totalEmissiveRadiance += vec3(0.96, 0.14, 0.25) * glow * 1.15;
}`,
      );
    }
  };
}

/**
 * Builds a real multi-layer 3D PBR embossed text plaque with a live
 * horizontal code-compile reveal shader and sweeping crimson cursor bar.
 */
export function createSculpted3DText(
  text: string,
  options: {
    height: number;
    maxWidth?: number;
    depthLayers?: number;
    depthSpread?: number;
    color?: string;
    accentColor?: string;
    edgeColor?: string;
    metalness?: number;
    roughness?: number;
    emissive?: string;
    emissiveIntensity?: number;
    italic?: boolean;
    weight?: number;
    fontSize?: number;
    maxAniso?: number;
    withGlassBackplate?: boolean;
    glassMaterial?: THREE.Material;
    trimMaterial?: THREE.Material;
  },
): Textured3DTextHandle {
  const group = new THREE.Group();
  const relief: ReliefTextTexture = createReliefTextTexture(text, {
    color: options.color ?? '#f7f7f9',
    accentColor: options.accentColor ?? '#c8c8d0',
    fontSize: options.fontSize ?? 118,
    italic: options.italic ?? true,
    weight: options.weight ?? 600,
    canvasWidth: 1024,
    canvasHeight: 240,
    maxAniso: options.maxAniso ?? 4,
  });

  const aspect = relief.aspect;
  let planeH = options.height;
  let planeW = planeH * aspect;
  if (options.maxWidth && planeW > options.maxWidth) {
    const scale = options.maxWidth / planeW;
    planeW *= scale;
    planeH *= scale;
  }

  const planeGeo = new THREE.PlaneGeometry(planeW, planeH);
  const disposables: Array<{ dispose: () => void }> = [planeGeo, relief];
  const revealUniform = { value: 1 };

  const layers = options.depthLayers ?? 5;
  const spread = options.depthSpread ?? 0.048;

  // Rear metallic/crimson extrusion slices giving solid physical 3D thickness
  const sideMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(options.edgeColor ?? '#26080f'),
    map: relief.map,
    alphaTest: 0.25,
    metalness: 0.78,
    roughness: 0.3,
    clearcoat: 0.8,
    side: THREE.DoubleSide,
  });
  attachHorizontalCodeReveal(sideMat, revealUniform, 'code-text-side-v1', false);
  disposables.push(sideMat);

  for (let i = layers; i >= 1; i -= 1) {
    const slice = new THREE.Mesh(planeGeo, sideMat);
    slice.position.z = -(i / layers) * spread;
    group.add(slice);
  }

  // Front sculpted PBR textured face with computed normal relief & clearcoat
  const frontMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#ffffff'),
    map: relief.map,
    normalMap: relief.normalMap,
    normalScale: new THREE.Vector2(1.4, 1.4),
    roughnessMap: relief.roughnessMap,
    roughness: options.roughness ?? 0.18,
    metalness: options.metalness ?? 0.82,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    emissive: new THREE.Color(options.emissive ?? '#24050c'),
    emissiveIntensity: options.emissiveIntensity ?? 0.25,
    transparent: true,
    alphaTest: 0.18,
    envMapIntensity: 1.6,
  });
  attachHorizontalCodeReveal(frontMat, revealUniform, 'code-text-front-v1', true);
  disposables.push(frontMat);

  const frontMesh = new THREE.Mesh(planeGeo, frontMat);
  frontMesh.position.z = 0.002;
  group.add(frontMesh);

  // Sweeping crimson code-cursor bar visible while text is compiling (0 < p < 1)
  const caretW = Math.max(0.018, planeH * 0.048);
  const caretH = planeH * 0.62;
  const caretGeo = new THREE.PlaneGeometry(caretW, caretH);
  const caretMat = new THREE.MeshBasicMaterial({
    color: 0xff2448,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const caretMesh = new THREE.Mesh(caretGeo, caretMat);
  caretMesh.position.z = 0.032;
  caretMesh.visible = false;
  group.add(caretMesh);
  disposables.push(caretGeo, caretMat);

  // Optional liquid-glass monument backing frame behind intro title
  if (options.withGlassBackplate && options.glassMaterial) {
    const padX = 0.36;
    const padY = 0.22;
    const bw = planeW * 0.84 + padX * 2;
    const bh = planeH * 0.82 + padY * 2;
    const r = 0.16;

    const shape = new THREE.Shape();
    shape.moveTo(-bw / 2 + r, -bh / 2);
    shape.lineTo(bw / 2 - r, -bh / 2);
    shape.quadraticCurveTo(bw / 2, -bh / 2, bw / 2, -bh / 2 + r);
    shape.lineTo(bw / 2, bh / 2 - r);
    shape.quadraticCurveTo(bw / 2, bh / 2, bw / 2 - r, bh / 2);
    shape.lineTo(-bw / 2 + r, bh / 2);
    shape.quadraticCurveTo(-bw / 2, bh / 2, -bw / 2, bh / 2 - r);
    shape.lineTo(-bw / 2, -bh / 2 + r);
    shape.quadraticCurveTo(-bw / 2, -bh / 2, -bw / 2 + r, -bh / 2);

    const glassGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.08,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.03,
      bevelSegments: 4,
    });
    glassGeo.center();
    disposables.push(glassGeo);

    const glassSlab = new THREE.Mesh(glassGeo, options.glassMaterial);
    glassSlab.position.z = -0.14;
    group.add(glassSlab);

    if (options.trimMaterial) {
      const edgeGeo = new THREE.EdgesGeometry(glassGeo, 28);
      const lineMat = new THREE.LineBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.28,
      });
      const edges = new THREE.LineSegments(edgeGeo, lineMat);
      edges.position.z = -0.14;
      group.add(edges);
      disposables.push(edgeGeo, lineMat);
    }
  }

  return {
    group,
    setReveal: (progress: number) => {
      const p = THREE.MathUtils.clamp(progress, 0, 1);
      revealUniform.value = p;
      const showCaret = p > 0.01 && p < 0.992;
      caretMesh.visible = showCaret;
      if (showCaret) {
        caretMesh.position.x = (p - 0.5) * planeW;
        // Soft smooth pulse on caret opacity
        caretMat.opacity = 0.65 + Math.sin(performance.now() * 0.008) * 0.28;
      }
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
