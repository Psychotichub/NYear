import * as THREE from 'three';
import type { MaterialLibrary } from './materials';
import type { PbrTextureSet } from './pbrTextures';

export interface LuxuryLetterboxHandle {
  group: THREE.Group;
  doorPivot: THREE.Group;
  flagPivot: THREE.Group;
  risingCardGroup: THREE.Group;
  waxSealGroup: THREE.Group;
  heartMaterial: THREE.MeshPhysicalMaterial;
  heartLight: THREE.PointLight;
  namePlateAnchor: THREE.Group;
  hitMesh: THREE.Mesh;
  interiorLight: THREE.PointLight;
  sealWorldOrigin: THREE.Vector3;
  dispose: () => void;
}

function buildRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-w / 2 + r, -h / 2);
  s.lineTo(w / 2 - r, -h / 2);
  s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
  s.lineTo(w / 2, h / 2 - r);
  s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
  s.lineTo(-w / 2 + r, h / 2);
  s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
  s.lineTo(-w / 2, -h / 2 + r);
  s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
  return s;
}

/**
 * Arched classic European / luxury architectural mailbox front silhouette.
 * Centered horizontally on X=0, flat base on Y=-bodyH/2, arched crown rising to Y=+bodyH/2.
 */
function buildArchShape(w: number, rectH: number, archR: number): THREE.Shape {
  const halfW = w / 2;
  const totalH = rectH + archR;
  const bottomY = -totalH / 2;
  const shoulderY = bottomY + rectH;

  const s = new THREE.Shape();
  s.moveTo(-halfW, bottomY);
  s.lineTo(halfW, bottomY);
  s.lineTo(halfW, shoulderY);
  s.absarc(0, shoulderY, archR, 0, Math.PI, false);
  s.lineTo(-halfW, bottomY);
  return s;
}

/**
 * Builds a hollow arched shell frame so the inner crimson chamber is genuinely recessed.
 */
function buildArchFrameShape(w: number, rectH: number, archR: number, wall: number): THREE.Shape {
  const outer = buildArchShape(w, rectH, archR);
  const innerW = w - wall * 2;
  const innerRectH = rectH - wall;
  const innerR = Math.max(0.1, archR - wall);
  const totalH = rectH + archR;
  const bottomY = -totalH / 2;
  const innerBottomY = bottomY + wall;
  const innerShoulderY = innerBottomY + innerRectH;

  const hole = new THREE.Path();
  hole.moveTo(-innerW / 2, innerBottomY);
  hole.lineTo(innerW / 2, innerBottomY);
  hole.lineTo(innerW / 2, innerShoulderY);
  hole.absarc(0, innerShoulderY, innerR, 0, Math.PI, false);
  hole.lineTo(-innerW / 2, innerBottomY);
  outer.holes.push(hole);
  return outer;
}

/**
 * Symmetric plump heart silhouette built from smooth cubic Bézier curves
 * centered around (0, 0) for the glossy 3D crimson heart latch.
 */
function buildHeartShape(scale: number): THREE.Shape {
  const s = new THREE.Shape();
  const k = scale;
  s.moveTo(0, -0.34 * k);
  s.bezierCurveTo(0.08 * k, -0.26 * k, 0.42 * k, -0.02 * k, 0.42 * k, 0.2 * k);
  s.bezierCurveTo(0.42 * k, 0.39 * k, 0.21 * k, 0.46 * k, 0.06 * k, 0.32 * k);
  s.bezierCurveTo(0.025 * k, 0.28 * k, 0.0 * k, 0.24 * k, 0, 0.21 * k);
  s.bezierCurveTo(0.0 * k, 0.24 * k, -0.025 * k, 0.28 * k, -0.06 * k, 0.32 * k);
  s.bezierCurveTo(-0.21 * k, 0.46 * k, -0.42 * k, 0.39 * k, -0.42 * k, 0.2 * k);
  s.bezierCurveTo(-0.42 * k, -0.02 * k, -0.08 * k, -0.26 * k, 0, -0.34 * k);
  return s;
}

/**
 * Builds a realistic multi-part composite 3D PBR luxury letterbox with:
 * - Glossy piano-black clearcoat arched body shell
 * - Recessed crimson silk interior chamber with warm ruby PointLight
 * - Hinged front door with smoked optical glass window, chrome lock & tubular pull
 * - Engraved brushed chrome nameplate anchor (swings with the door)
 * - Articulated metallic crimson signal flag on right flank
 * - Fluted pedestal post, stepped collar base & radial grounding shadow
 * - Rising pearl-white stationery letter card inside
 */
export function createLuxuryLetterbox(
  mats: MaterialLibrary,
  pbr: PbrTextureSet,
  isSoftwareGl: boolean,
): LuxuryLetterboxHandle {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Proportions (hero box sits comfortably framed above center in 3D view)
  const boxW = 2.04;
  const archR = boxW / 2; // 1.02
  const rectH = 1.18;
  const totalH = rectH + archR; // 2.20
  const boxD = 2.22;
  const wallT = 0.085;
  const boxCenterY = 0.34;
  const boxBottomY = boxCenterY - totalH / 2; // -0.76

  const bodyGroup = new THREE.Group();
  bodyGroup.position.set(0, boxCenterY, 0);
  group.add(bodyGroup);

  // 1. Main glossy piano-black arched shell (hollow extruded tunnel)
  const shellGeo = track(
    new THREE.ExtrudeGeometry(buildArchFrameShape(boxW, rectH, archR, wallT), {
      depth: boxD,
      bevelEnabled: true,
      bevelThickness: 0.045,
      bevelSize: 0.04,
      bevelSegments: 5,
      curveSegments: 36,
    }),
  );
  shellGeo.center();
  const shellMesh = new THREE.Mesh(shellGeo, mats.pianoObsidian);
  shellMesh.castShadow = !isSoftwareGl;
  shellMesh.receiveShadow = true;
  bodyGroup.add(shellMesh);

  // 2. Sculpted solid rear endcap closing the back of the letterbox
  const backCapGeo = track(
    new THREE.ExtrudeGeometry(buildArchShape(boxW - 0.02, rectH, archR - 0.01), {
      depth: 0.1,
      bevelEnabled: true,
      bevelThickness: 0.035,
      bevelSize: 0.025,
      bevelSegments: 4,
      curveSegments: 36,
    }),
  );
  backCapGeo.center();
  const backCap = new THREE.Mesh(backCapGeo, mats.pianoObsidian);
  backCap.position.z = -boxD / 2 - 0.02;
  backCap.castShadow = !isSoftwareGl;
  bodyGroup.add(backCap);

  // 3. Brushed chrome front arched bezel ring (catches bright glossy rim highlights)
  const frontBezelGeo = track(
    new THREE.ExtrudeGeometry(buildArchFrameShape(boxW + 0.09, rectH + 0.04, archR + 0.045, 0.06), {
      depth: 0.065,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.016,
      bevelSegments: 3,
      curveSegments: 36,
    }),
  );
  frontBezelGeo.center();
  const frontBezel = new THREE.Mesh(frontBezelGeo, mats.brushedChrome);
  frontBezel.position.z = boxD / 2 + 0.025;
  bodyGroup.add(frontBezel);

  // 4. Anodized crimson exterior side racing ribs / trim strips (3-layer silhouette detail)
  const ribGeo = track(new THREE.BoxGeometry(0.035, 0.08, boxD * 0.94));
  [-1, 1].forEach((side) => {
    const rib = new THREE.Mesh(ribGeo, mats.anodizedCrimson);
    rib.position.set(side * (boxW / 2 + 0.048), -totalH / 2 + 0.34, 0);
    bodyGroup.add(rib);

    const lowerRib = new THREE.Mesh(ribGeo, mats.brushedChrome);
    lowerRib.scale.set(0.85, 0.45, 1.0);
    lowerRib.position.set(side * (boxW / 2 + 0.048), -totalH / 2 + 0.22, 0);
    bodyGroup.add(lowerRib);
  });

  // 5. Deep crimson silk interior chamber liner + glowing ruby cavity floor
  const innerFloorGeo = track(new THREE.BoxGeometry(boxW - wallT * 2.1, 0.05, boxD - 0.14));
  const innerFloor = new THREE.Mesh(innerFloorGeo, mats.crimsonSilk);
  innerFloor.position.set(0, -totalH / 2 + wallT + 0.025, 0);
  bodyGroup.add(innerFloor);

  const innerBackGeo = track(new THREE.ShapeGeometry(buildArchShape(boxW - wallT * 2.1, rectH - wallT, archR - wallT)));
  const innerBack = new THREE.Mesh(innerBackGeo, mats.crimsonSilk);
  innerBack.position.set(0, 0.02, -boxD / 2 + 0.12);
  bodyGroup.add(innerBack);

  // Internal ruby PointLight blooming softly inside chamber as door opens
  const interiorLight = new THREE.PointLight(0xff2448, 0.85, 6.0, 2);
  interiorLight.position.set(0, -0.05, boxD * 0.12);
  bodyGroup.add(interiorLight);

  // 6. Sculpted rear rain-lip / chrome crown fin along top arch centerline
  const finGeo = track(new THREE.BoxGeometry(0.05, 0.04, boxD * 0.88));
  const crownFin = new THREE.Mesh(finGeo, mats.brushedChrome);
  crownFin.position.set(0, totalH / 2 + 0.052, -0.04);
  bodyGroup.add(crownFin);

  // 7. Open semicircular upper rain overhang framing the front crown cleanly
  const hoodOuterR = archR + 0.09;
  const hoodInnerR = archR + 0.015;
  const hoodShape = new THREE.Shape();
  hoodShape.absarc(0, 0, hoodOuterR, 0, Math.PI, false);
  hoodShape.absarc(0, 0, hoodInnerR, Math.PI, 0, true);
  hoodShape.closePath();
  const hoodGeo = track(
    new THREE.ExtrudeGeometry(hoodShape, {
      depth: 0.24,
      bevelEnabled: true,
      bevelThickness: 0.022,
      bevelSize: 0.016,
      bevelSegments: 3,
      curveSegments: 36,
    }),
  );
  const rainHood = new THREE.Mesh(hoodGeo, mats.pianoObsidian);
  rainHood.position.set(0, -totalH / 2 + rectH, boxD / 2 - 0.01);
  rainHood.castShadow = !isSoftwareGl;
  bodyGroup.add(rainHood);

  // 8. Rising pearl-white stationery letter card inside the chamber
  const risingCardGroup = new THREE.Group();
  const cardGeo = track(
    new THREE.ExtrudeGeometry(buildRoundedRectShape(boxW - 0.56, 1.56, 0.07), {
      depth: 0.036,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.01,
      bevelSegments: 3,
    }),
  );
  cardGeo.center();
  const cardMesh = new THREE.Mesh(cardGeo, mats.pearlPaper);
  cardMesh.castShadow = !isSoftwareGl;
  risingCardGroup.add(cardMesh);

  const cardRimGeo = track(new THREE.BoxGeometry(boxW - 0.62, 0.04, 0.046));
  const cardRim = new THREE.Mesh(cardRimGeo, mats.crimsonLacquer);
  cardRim.position.set(0, 0.68, 0.01);
  risingCardGroup.add(cardRim);

  // Decorative crisp crimson hairline lines suggesting handwritten letter sheet
  const letterLineGeo = track(new THREE.BoxGeometry(boxW - 0.96, 0.016, 0.006));
  for (let i = 0; i < 4; i += 1) {
    const ln = new THREE.Mesh(letterLineGeo, i === 0 ? mats.anodizedCrimson : mats.brushedObsidian);
    ln.position.set(0, 0.36 - i * 0.2, 0.032);
    if (i === 3) ln.scale.x = 0.62;
    risingCardGroup.add(ln);
  }
  risingCardGroup.position.set(0, -0.18, 0.42);
  bodyGroup.add(risingCardGroup);

  // 9. Articulated hinged front door (swings forward/down around bottom chrome hinge bar)
  const hingeY = -totalH / 2 + wallT * 0.65;
  const hingeZ = boxD / 2 + 0.035;
  const doorPivot = new THREE.Group();
  doorPivot.position.set(0, hingeY, hingeZ);
  bodyGroup.add(doorPivot);

  // Chrome tubular bottom hinge pin
  const hingeBarGeo = track(new THREE.CylinderGeometry(0.045, 0.045, boxW - 0.14, 18));
  const hingeBar = new THREE.Mesh(hingeBarGeo, mats.brushedChrome);
  hingeBar.rotation.z = Math.PI / 2;
  hingeBar.position.set(0, 0, 0.02);
  doorPivot.add(hingeBar);

  // Main glossy arched door panel offset relative to bottom hinge pivot
  const doorLocalCenterY = (totalH - wallT) / 2 - 0.01;
  const doorPanelGeo = track(
    new THREE.ExtrudeGeometry(
      buildArchShape(boxW - wallT * 1.9, rectH - wallT * 0.85, archR - wallT * 0.95),
      {
        depth: 0.075,
        bevelEnabled: true,
        bevelThickness: 0.026,
        bevelSize: 0.022,
        bevelSegments: 4,
        curveSegments: 36,
      },
    ),
  );
  doorPanelGeo.center();
  const doorPanel = new THREE.Mesh(doorPanelGeo, mats.pianoObsidian);
  doorPanel.position.set(0, doorLocalCenterY, 0.02);
  doorPanel.castShadow = !isSoftwareGl;
  doorPanel.receiveShadow = true;
  doorPivot.add(doorPanel);

  // Glossy anodized crimson inner inlay arch accent line on door face
  const inlayGeo = track(
    new THREE.ExtrudeGeometry(
      buildArchFrameShape(boxW - 0.34, rectH - 0.24, archR - 0.17, 0.022),
      {
        depth: 0.016,
        bevelEnabled: false,
        curveSegments: 36,
      },
    ),
  );
  inlayGeo.center();
  const doorInlay = new THREE.Mesh(inlayGeo, mats.anodizedCrimson);
  doorInlay.position.set(0, doorLocalCenterY, 0.08);
  doorPivot.add(doorInlay);

  // Recessed horizontal brushed-chrome mail slot + crimson glowing interior slit
  const slotFrameGeo = track(
    new THREE.ExtrudeGeometry(buildRoundedRectShape(1.24, 0.24, 0.045), {
      depth: 0.04,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 3,
    }),
  );
  slotFrameGeo.center();
  const slotFrame = new THREE.Mesh(slotFrameGeo, mats.brushedChrome);
  slotFrame.position.set(0, doorLocalCenterY + 0.36, 0.09);
  doorPivot.add(slotFrame);

  const slotFlapGeo = track(new THREE.BoxGeometry(1.06, 0.1, 0.026));
  const slotFlap = new THREE.Mesh(slotFlapGeo, mats.brushedObsidian);
  slotFlap.position.set(0, doorLocalCenterY + 0.36, 0.118);
  doorPivot.add(slotFlap);

  const slotGlowGeo = track(new THREE.BoxGeometry(1.02, 0.026, 0.01));
  const slotGlow = new THREE.Mesh(slotGlowGeo, mats.crimsonLacquer);
  slotGlow.position.set(0, doorLocalCenterY + 0.315, 0.125);
  doorPivot.add(slotGlow);

  // Smoked optical liquid-glass inspection window framed by chrome bolts on lower door
  const winW = 1.18;
  const winH = 0.48;
  const winFrameGeo = track(
    new THREE.ExtrudeGeometry(buildRoundedRectShape(winW + 0.08, winH + 0.08, 0.06), {
      depth: 0.032,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.01,
      bevelSegments: 2,
    }),
  );
  winFrameGeo.center();
  const winFrame = new THREE.Mesh(winFrameGeo, mats.brushedChrome);
  winFrame.position.set(0, doorLocalCenterY - 0.34, 0.082);
  doorPivot.add(winFrame);

  const winBackGeo = track(new THREE.PlaneGeometry(winW, winH));
  const winBack = new THREE.Mesh(winBackGeo, mats.crimsonSilk);
  winBack.position.set(0, doorLocalCenterY - 0.34, 0.092);
  doorPivot.add(winBack);

  const winGlassGeo = track(new THREE.PlaneGeometry(winW, winH));
  const winGlass = new THREE.Mesh(winGlassGeo, mats.liquidGlass);
  winGlass.position.set(0, doorLocalCenterY - 0.34, 0.112);
  winGlass.renderOrder = 3;
  doorPivot.add(winGlass);

  // 4 chrome corner micro-rivets on glass window
  const boltGeo = track(new THREE.CylinderGeometry(0.024, 0.024, 0.03, 12));
  [
    [-winW / 2 + 0.03, winH / 2 - 0.03],
    [winW / 2 - 0.03, winH / 2 - 0.03],
    [-winW / 2 + 0.03, -winH / 2 + 0.03],
    [winW / 2 - 0.03, -winH / 2 + 0.03],
  ].forEach(([bx, by]) => {
    const bolt = new THREE.Mesh(boltGeo, mats.brushedChrome);
    bolt.rotation.x = Math.PI / 2;
    bolt.position.set(bx, doorLocalCenterY - 0.34 + by, 0.112);
    doorPivot.add(bolt);
  });

  // Nameplate anchor inside the smoked glass window (dynamic 3D chrome "Mi Nina")
  const namePlateAnchor = new THREE.Group();
  namePlateAnchor.position.set(0, doorLocalCenterY - 0.34, 0.125);
  doorPivot.add(namePlateAnchor);

  // Chrome tubular door pull bar along top lip above slot
  const pullBarGeo = track(new THREE.CylinderGeometry(0.026, 0.026, 0.72, 16));
  const pullBar = new THREE.Mesh(pullBarGeo, mats.brushedChrome);
  pullBar.rotation.z = Math.PI / 2;
  pullBar.position.set(0, doorLocalCenterY + 0.68, 0.175);
  doorPivot.add(pullBar);

  const standOffGeo = track(new THREE.CylinderGeometry(0.022, 0.028, 0.11, 14));
  [-0.28, 0.28].forEach((sx) => {
    const post = new THREE.Mesh(standOffGeo, mats.brushedChrome);
    post.rotation.x = Math.PI / 2;
    post.position.set(sx, doorLocalCenterY + 0.68, 0.12);
    doorPivot.add(post);
  });

  // Turned chrome key lock cylinder on lower right edge of door
  const lockRingGeo = track(new THREE.CylinderGeometry(0.075, 0.088, 0.04, 24));
  const lockRing = new THREE.Mesh(lockRingGeo, mats.brushedChrome);
  lockRing.rotation.x = Math.PI / 2;
  lockRing.position.set(0.7, doorLocalCenterY - 0.34, 0.095);
  doorPivot.add(lockRing);

  const keyholeGeo = track(new THREE.BoxGeometry(0.018, 0.068, 0.02));
  const keyhole = new THREE.Mesh(keyholeGeo, mats.brushedObsidian);
  keyhole.position.set(0.7, doorLocalCenterY - 0.34, 0.118);
  doorPivot.add(keyhole);

  // 10. Sculpted Glossy 3D Crimson Heart Latch (the ONLY clickable trigger on the letterbox)
  const waxSealGroup = new THREE.Group();
  waxSealGroup.position.set(0, doorLocalCenterY + 0.02, 0.165);

  const heartMaterial = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#d90429'),
      emissive: new THREE.Color('#ff1744'),
      emissiveIntensity: 0.48,
      roughness: 0.1,
      metalness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      sheen: 0.45,
      sheenColor: new THREE.Color('#ff99ad'),
      envMapIntensity: 1.9,
    }),
  );

  // Subtle brushed-chrome heart mounting bezel slightly behind the ruby heart
  const heartBackGeo = track(
    new THREE.ExtrudeGeometry(buildHeartShape(0.98), {
      depth: 0.036,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.02,
      bevelSegments: 4,
      curveSegments: 36,
    }),
  );
  heartBackGeo.center();
  const heartBack = new THREE.Mesh(heartBackGeo, mats.brushedChrome);
  heartBack.position.z = -0.032;
  waxSealGroup.add(heartBack);

  // Plump pillowy extruded 3D crimson heart jewel
  const heartGeo = track(
    new THREE.ExtrudeGeometry(buildHeartShape(0.88), {
      depth: 0.082,
      bevelEnabled: true,
      bevelThickness: 0.056,
      bevelSize: 0.042,
      bevelSegments: 6,
      curveSegments: 36,
    }),
  );
  heartGeo.center();
  const heartMesh = new THREE.Mesh(heartGeo, heartMaterial);
  heartMesh.position.z = 0.024;
  heartMesh.castShadow = !isSoftwareGl;
  waxSealGroup.add(heartMesh);

  // Delicate ruby halo light casting romantic crimson glow onto the piano-black door
  const heartLight = new THREE.PointLight(0xff2448, 1.35, 2.8, 2);
  heartLight.position.set(0, 0.02, 0.42);
  waxSealGroup.add(heartLight);

  doorPivot.add(waxSealGroup);

  const sealWorldOrigin = new THREE.Vector3(0, hingeY + doorLocalCenterY + 0.02, hingeZ + 0.22);

  // 11. Articulated Glossy Crimson Signal Flag mounted on right side of letterbox
  const flagPivot = new THREE.Group();
  flagPivot.position.set(boxW / 2 + 0.075, -totalH / 2 + 0.42, 0.42);
  bodyGroup.add(flagPivot);

  const hubGeo = track(new THREE.CylinderGeometry(0.095, 0.105, 0.085, 22));
  const hub = new THREE.Mesh(hubGeo, mats.brushedChrome);
  hub.rotation.z = Math.PI / 2;
  flagPivot.add(hub);

  const hubCapGeo = track(new THREE.SphereGeometry(0.058, 16, 12));
  const hubCap = new THREE.Mesh(hubCapGeo, mats.anodizedCrimson);
  hubCap.position.x = 0.052;
  flagPivot.add(hubCap);

  const armGeo = track(new THREE.BoxGeometry(0.036, 1.32, 0.085));
  const arm = new THREE.Mesh(armGeo, mats.anodizedCrimson);
  arm.position.set(0.045, 0.62, 0);
  arm.castShadow = !isSoftwareGl;
  flagPivot.add(arm);

  const vaneShape = new THREE.Shape();
  vaneShape.moveTo(0, 0);
  vaneShape.lineTo(0.42, 0);
  vaneShape.lineTo(0.42, 0.34);
  vaneShape.lineTo(0, 0.34);
  vaneShape.closePath();
  const vaneGeo = track(
    new THREE.ExtrudeGeometry(vaneShape, {
      depth: 0.028,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.01,
      bevelSegments: 2,
    }),
  );
  vaneGeo.center();
  const vane = new THREE.Mesh(vaneGeo, mats.crimsonLacquer);
  vane.rotation.y = Math.PI / 2;
  vane.position.set(0.045, 1.12, 0.21);
  vane.castShadow = !isSoftwareGl;
  flagPivot.add(vane);

  const vaneTrimGeo = track(new THREE.BoxGeometry(0.042, 0.026, 0.44));
  const vaneTrim = new THREE.Mesh(vaneTrimGeo, mats.brushedChrome);
  vaneTrim.position.set(0.045, 1.29, 0.21);
  flagPivot.add(vaneTrim);

  // 12. Architectural Fluted Pedestal Mounting Bracket, Post & Stepped Collar Base
  const bracketGeo = track(new THREE.BoxGeometry(boxW * 0.72, 0.14, boxD * 0.68));
  const bracket = new THREE.Mesh(bracketGeo, mats.brushedObsidian);
  bracket.position.set(0, boxBottomY - 0.09, 0);
  bracket.castShadow = !isSoftwareGl;
  group.add(bracket);

  const collarGeo = track(new THREE.CylinderGeometry(0.28, 0.36, 0.18, 28));
  const topCollar = new THREE.Mesh(collarGeo, mats.brushedChrome);
  topCollar.position.set(0, boxBottomY - 0.24, 0);
  group.add(topCollar);

  const postH = 1.68;
  const postGeo = track(new THREE.CylinderGeometry(0.19, 0.22, postH, 28));
  const post = new THREE.Mesh(postGeo, mats.pianoObsidian);
  post.position.set(0, boxBottomY - 0.32 - postH / 2, 0);
  post.castShadow = !isSoftwareGl;
  group.add(post);

  // Decorative chrome ring bands around pedestal column
  const ringBandGeo = track(new THREE.TorusGeometry(0.205, 0.022, 12, 32));
  [0.25, 0.85, 1.45].forEach((offset) => {
    const band = new THREE.Mesh(ringBandGeo, mats.brushedChrome);
    band.rotation.x = Math.PI / 2;
    band.position.set(0, boxBottomY - 0.32 - offset, 0);
    group.add(band);
  });

  // Stepped circular floor plinth (LatheGeometry) resting flush at bottom
  const plinthY = boxBottomY - 0.32 - postH;
  const plinthProfile = [
    new THREE.Vector2(0.01, 0),
    new THREE.Vector2(0.76, 0),
    new THREE.Vector2(0.76, 0.08),
    new THREE.Vector2(0.68, 0.14),
    new THREE.Vector2(0.46, 0.16),
    new THREE.Vector2(0.38, 0.28),
    new THREE.Vector2(0.24, 0.34),
    new THREE.Vector2(0.01, 0.34),
  ];
  const plinthGeo = track(new THREE.LatheGeometry(plinthProfile, 36));
  const plinth = new THREE.Mesh(plinthGeo, mats.pianoObsidian);
  plinth.position.set(0, plinthY - 0.16, 0);
  plinth.receiveShadow = true;
  group.add(plinth);

  const plinthRingGeo = track(new THREE.TorusGeometry(0.72, 0.018, 12, 48));
  const plinthRing = new THREE.Mesh(plinthRingGeo, mats.anodizedCrimson);
  plinthRing.rotation.x = Math.PI / 2;
  plinthRing.position.set(0, plinthY - 0.075, 0);
  group.add(plinthRing);

  // 13. Soft radial grounding contact shadow beneath pedestal plinth
  const shadowGeo = track(new THREE.PlaneGeometry(3.2, 3.2));
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      map: pbr.contactShadow,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    }),
  );
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, plinthY - 0.165, 0);
  group.add(shadow);

  // 14. Invisible hit target strictly scoped to the 3D Heart latch (not the post or bottom text)
  const hitGeo = track(new THREE.SphereGeometry(0.62, 16, 14));
  const hitMat = track(new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide }));
  const hitMesh = new THREE.Mesh(hitGeo, hitMat);
  hitMesh.position.set(0, 0, 0.06);
  hitMesh.userData.action = 'envelope';
  waxSealGroup.add(hitMesh);

  return {
    group,
    doorPivot,
    flagPivot,
    risingCardGroup,
    waxSealGroup,
    heartMaterial,
    heartLight,
    namePlateAnchor,
    hitMesh,
    interiorLight,
    sealWorldOrigin,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
