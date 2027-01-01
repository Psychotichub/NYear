import * as THREE from 'three';
import type { PbrTextureSet } from './pbrTextures';

export interface MaterialLibrary {
  liquidGlass: THREE.MeshPhysicalMaterial;
  frostedGlass: THREE.MeshPhysicalMaterial;
  obsidianGlass: THREE.MeshPhysicalMaterial;
  pearlPaper: THREE.MeshPhysicalMaterial;
  pearlPaperInner: THREE.MeshPhysicalMaterial;
  crimsonSilk: THREE.MeshPhysicalMaterial;
  crimsonWax: THREE.MeshPhysicalMaterial;
  crimsonLacquer: THREE.MeshPhysicalMaterial;
  brushedChrome: THREE.MeshPhysicalMaterial;
  brushedObsidian: THREE.MeshPhysicalMaterial;
  pianoObsidian: THREE.MeshPhysicalMaterial;
  anodizedCrimson: THREE.MeshPhysicalMaterial;
  knurledChrome: THREE.MeshPhysicalMaterial;
  obsidianStage: THREE.MeshPhysicalMaterial;
  crystalSnow: THREE.MeshPhysicalMaterial;
  dispose: () => void;
}

export function createMaterialLibrary(
  textures: PbrTextureSet,
  isSoftwareGl: boolean,
): MaterialLibrary {
  // 1. Optical crystal-clear liquid glass with micro-ripple normal & iridescence
  const liquidGlass = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#f7f8fa'),
    metalness: 0.05,
    roughness: 0.08,
    transmission: isSoftwareGl ? 0 : 0.9,
    transparent: true,
    opacity: isSoftwareGl ? 0.34 : 0.92,
    ior: 1.54,
    thickness: 1.35,
    attenuationColor: new THREE.Color('#ffffff'),
    attenuationDistance: 4.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    iridescence: 0.3,
    iridescenceIOR: 1.35,
    normalMap: textures.glassRippleNormal,
    normalScale: new THREE.Vector2(0.18, 0.18),
    envMapIntensity: 1.5,
    depthWrite: false,
  });

  // 2. Frosted satin translucent glass (envelope sleeve / letter slab)
  const frostedGlass = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#f3f4f6'),
    metalness: 0.06,
    roughness: 0.24,
    transmission: isSoftwareGl ? 0 : 0.72,
    transparent: true,
    opacity: isSoftwareGl ? 0.44 : 0.88,
    ior: 1.48,
    thickness: 0.75,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
    normalMap: textures.glassRippleNormal,
    normalScale: new THREE.Vector2(0.14, 0.14),
    envMapIntensity: 1.35,
  });

  // 3. Smoked obsidian glass with subtle crimson attenuation
  const obsidianGlass = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#141417'),
    map: textures.obsidianAlbedo,
    normalMap: textures.obsidianNormal,
    normalScale: new THREE.Vector2(0.28, 0.28),
    metalness: 0.18,
    roughness: 0.14,
    transmission: isSoftwareGl ? 0 : 0.52,
    transparent: true,
    opacity: isSoftwareGl ? 0.72 : 0.92,
    ior: 1.62,
    thickness: 1.1,
    attenuationColor: new THREE.Color('#4a0814'),
    attenuationDistance: 2.2,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.45,
  });

  // 4. Tactile pearl-white linen stationery paper (front flaps)
  const pearlPaper = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#f6f6f7'),
    map: textures.paperAlbedo,
    normalMap: textures.paperNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: textures.paperRoughness,
    roughness: 0.78,
    metalness: 0.02,
    sheen: 0.6,
    sheenRoughness: 0.65,
    sheenColor: new THREE.Color('#ffffff'),
    clearcoat: 0.12,
    clearcoatRoughness: 0.5,
    envMapIntensity: 0.9,
    side: THREE.DoubleSide,
  });

  // 5. Slightly darker ivory-grey inner paper contrast
  const pearlPaperInner = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#dcdce0'),
    map: textures.paperAlbedo,
    normalMap: textures.paperNormal,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughnessMap: textures.paperRoughness,
    roughness: 0.84,
    metalness: 0.02,
    sheen: 0.4,
    sheenColor: new THREE.Color('#f4f4f6'),
    side: THREE.DoubleSide,
  });

  // 6. Deep crimson silk inner liner (visible glowing through envelope seam)
  const crimsonSilk = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#9e0b22'),
    emissive: new THREE.Color('#3d030d'),
    emissiveIntensity: 0.22,
    roughness: 0.42,
    metalness: 0.16,
    sheen: 1.0,
    sheenRoughness: 0.32,
    sheenColor: new THREE.Color('#ff2949'),
    clearcoat: 0.25,
    side: THREE.DoubleSide,
  });

  // 7. Sculpted glossy crimson wax seal
  const crimsonWax = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#cf1434'),
    map: textures.waxAlbedo,
    normalMap: textures.waxNormal,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: textures.waxRoughness,
    roughness: 0.36,
    metalness: 0.06,
    clearcoat: 0.92,
    clearcoatRoughness: 0.15,
    sheen: 0.3,
    sheenColor: new THREE.Color('#ff4d6d'),
    emissive: new THREE.Color('#280209'),
    emissiveIntensity: 0.18,
    envMapIntensity: 1.25,
  });

  // 8. Mirror-finish crimson lacquer (3D starbursts, accents, rims)
  const crimsonLacquer = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#e0183a'),
    metalness: 0.42,
    roughness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    normalMap: textures.metalNormal,
    normalScale: new THREE.Vector2(0.12, 0.12),
    emissive: new THREE.Color('#5a0414'),
    emissiveIntensity: 0.22,
    envMapIntensity: 1.6,
  });

  // 9. Anisotropic brushed silver-chrome metal (monogram, frame rivets, flutes)
  const brushedChrome = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#f4f4f6'),
    metalness: 0.96,
    roughness: 0.16,
    roughnessMap: textures.metalRoughness,
    normalMap: textures.metalNormal,
    normalScale: new THREE.Vector2(0.32, 0.32),
    anisotropy: 0.85,
    anisotropyRotation: 0.25,
    clearcoat: 0.85,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.75,
  });

  // 10. Brushed matte black anodized obsidian metal (frame backing, contrast trims)
  const brushedObsidian = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#18181b'),
    metalness: 0.88,
    roughness: 0.34,
    roughnessMap: textures.metalRoughness,
    normalMap: textures.metalNormal,
    normalScale: new THREE.Vector2(0.36, 0.36),
    anisotropy: 0.72,
    anisotropyRotation: Math.PI / 2,
    clearcoat: 0.45,
    clearcoatRoughness: 0.22,
    envMapIntensity: 1.4,
  });

  // 11. Deep glossy piano-black automotive clearcoat lacquer (letterbox shell & arched roof)
  const pianoObsidian = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#0c0c10'),
    map: textures.obsidianAlbedo,
    normalMap: textures.metalNormal,
    normalScale: new THREE.Vector2(0.14, 0.14),
    roughnessMap: textures.metalRoughness,
    metalness: 0.72,
    roughness: 0.16,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    reflectivity: 1.0,
    envMapIntensity: 2.1,
  });

  // 12. Brushed anodized metallic crimson (letterbox flag, side flutes, inner trim)
  const anodizedCrimson = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#cc1032'),
    metalness: 0.84,
    roughness: 0.2,
    roughnessMap: textures.metalRoughness,
    normalMap: textures.metalNormal,
    normalScale: new THREE.Vector2(0.26, 0.26),
    anisotropy: 0.8,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    emissive: new THREE.Color('#4a0410'),
    emissiveIntensity: 0.18,
    envMapIntensity: 1.9,
  });

  // 13. Diamond-knurled precision chrome (lock cylinder, hinge knuckles, pedestal collars)
  const knurledChrome = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#f0f1f4'),
    metalness: 0.96,
    roughness: 0.24,
    roughnessMap: textures.knurlRoughness,
    normalMap: textures.knurlNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    clearcoat: 0.65,
    clearcoatRoughness: 0.14,
    envMapIntensity: 1.85,
  });

  // 14. Tactile brushed dark obsidian-slate stage disc receiving soft cast shadows
  const obsidianStage = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#282830'),
    map: textures.stageAlbedo,
    normalMap: textures.stageNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: textures.stageRoughness,
    roughness: 0.58,
    metalness: 0.22,
    clearcoat: 0.24,
    clearcoatRoughness: 0.42,
    envMapIntensity: 0.95,
  });

  // 17. Liquid-glass faceted crystal snowflakes
  const crystalSnow = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#ffffff'),
    metalness: 0.12,
    roughness: 0.12,
    transparent: true,
    opacity: 0.78,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    iridescence: 0.4,
    envMapIntensity: 1.7,
    emissive: new THREE.Color('#1a060a'),
    emissiveIntensity: 0.18,
  });

  const lib: MaterialLibrary = {
    liquidGlass,
    frostedGlass,
    obsidianGlass,
    pearlPaper,
    pearlPaperInner,
    crimsonSilk,
    crimsonWax,
    crimsonLacquer,
    brushedChrome,
    brushedObsidian,
    pianoObsidian,
    anodizedCrimson,
    knurledChrome,
    obsidianStage,
    crystalSnow,
    dispose: () => {
      Object.values(lib).forEach((val) => {
        if (val instanceof THREE.Material) val.dispose();
      });
    },
  };

  return lib;
}
