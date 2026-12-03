import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { calmScenery, createSignSprite, createThreeViewport, markFocal, seededRandom } from '../../core/threeCore';
import {
  addClouds,
  addFlowers,
  addHills,
  bushGeo,
  groundTexture,
  houseGeo,
  lampGeo,
  mergeParts,
  P,
  scatter,
  treeGeo,
  type Placement,
} from '../../core/props';
import { createHeroRig, type HeroGender } from '../../character/HeroRig';
import type { DrivingMission } from '../../../learning/types';

export interface DrivingSceneController {
  setControls: (throttle: number, steer: number) => void;
  setActiveStop: (index: number) => void;
  setCarColors: (bodyColor: number, accentColor: number, speedBonus: number) => void;
  celebrateDelivery: () => void;
  dispose: () => void;
}

const ROAD_LINES = [-14, 0, 14];
const BLOCKS: Array<[number, number]> = [
  [-7, -7],
  [7, -7],
  [-7, 7],
  [7, 7],
];

/* ------------------------------ City buildings ------------------------------ */

function cityBlockGeo(index: number): THREE.BufferGeometry {
  const pavement = P.rbox(6.2, 0.12, 6.2, 0.05, 0xe6e1ee, [0, 0.06, 0]);
  if (index === 0) {
    return mergeParts([
      pavement,
      houseGeo({ w: 4.2, h: 3.5, d: 4.2, wall: 0xffa9cf, roof: 0xd9508c, roofStyle: 'flat', awning: 0xffffff, door: 0x8a4fd0, floors: 2 }),
      // Ice-cream sign on the roof
      P.cone(0.45, 1.0, 0xf2c078, [0, 4.5, 0.6], [Math.PI, 0, 0], 10),
      P.ball(0.52, 0xfff0f6, [0, 5.25, 0.6], 1, 10),
      P.ball(0.16, 0xff5d73, [0, 5.8, 0.6], 1, 6),
    ]);
  }
  if (index === 1) {
    return mergeParts([
      pavement,
      houseGeo({ w: 4.2, h: 4.9, d: 4.2, wall: 0x86c5ff, roof: 0x3f7fdc, roofStyle: 'flat', door: 0x2d5fb8, floors: 2 }),
      // Rooftop water tank + antenna
      P.cyl(0.7, 0.7, 0.9, 0xdfe4f2, [-0.9, 6.1, -0.6], undefined, 12),
      P.cone(0.76, 0.4, 0x9aa3c4, [-0.9, 6.75, -0.6], undefined, 12),
      P.box(1.0, 0.5, 1.0, 0x9aa3c4, [-0.9, 5.4, -0.6]),
      P.cyl(0.03, 0.03, 1.5, 0x4b4f73, [1.1, 6.0, 0.8], undefined, 5),
      P.ball(0.1, 0xff5d73, [1.1, 6.8, 0.8], 1, 6),
    ]);
  }
  if (index === 2) {
    return mergeParts([
      pavement,
      houseGeo({ w: 4.2, h: 3.4, d: 4.0, wall: 0xffc27a, roof: 0xe8564e, roofStyle: 'gable', door: 0x9a5b34, chimney: true, awning: 0x4cc9a4 }),
    ]);
  }
  return mergeParts([
    pavement,
    houseGeo({ w: 4.2, h: 4.2, d: 4.2, wall: 0x8ee6c4, roof: 0x2fae8a, roofStyle: 'dome', door: 0x1c8f6e, floors: 2, awning: 0xffd43b }),
  ]);
}

function stopBuildingGeo(index: number): THREE.BufferGeometry {
  const kind = index % 3;
  if (kind === 0) {
    // Bakery with a cupcake on the roof
    return mergeParts([
      houseGeo({ w: 4.6, h: 3.2, d: 4.2, wall: 0xffe6c2, roof: 0xff8fa3, roofStyle: 'flat', awning: 0xff6b81, door: 0x9a5b34 }),
      P.cyl(0.55, 0.42, 0.7, 0xc98d5a, [0, 3.95, 0.4], undefined, 12),
      P.ball(0.62, 0xfff0f6, [0, 4.55, 0.4], [1, 0.75, 1], 10),
      P.ball(0.42, 0xffb3c6, [0, 4.95, 0.4], [1, 0.75, 1], 10),
      P.ball(0.15, 0xff4d6d, [0, 5.32, 0.4], 1, 6),
    ]);
  }
  if (kind === 1) {
    // School with a clock tower
    return mergeParts([
      houseGeo({ w: 4.8, h: 3.0, d: 4.0, wall: 0xfff0c4, roof: 0xe8564e, roofStyle: 'gable', door: 0x4a8fe8 }),
      P.box(1.4, 2.4, 1.4, 0xfff0c4, [0, 4.5, 0.6]),
      P.cone(1.25, 1.2, 0xe8564e, [0, 6.3, 0.6], [0, Math.PI / 4, 0], 4),
      P.cyl(0.46, 0.46, 0.12, 0xffffff, [0, 4.8, 1.33], [Math.PI / 2, 0, 0], 14),
      P.box(0.06, 0.28, 0.05, 0x2b2d42, [0, 4.9, 1.4]),
      P.box(0.2, 0.06, 0.05, 0x2b2d42, [0.07, 4.8, 1.4]),
    ]);
  }
  // Hospital
  return mergeParts([
    houseGeo({ w: 4.8, h: 4.2, d: 4.0, wall: 0xffffff, roof: 0x6ec6ff, roofStyle: 'flat', door: 0x6ec6ff, trim: 0xbfe6ff, floors: 2, awning: 0xff6b81 }),
    P.rbox(1.4, 1.4, 0.3, 0.1, 0xffffff, [0, 5.25, 1.6]),
    P.box(0.32, 1.0, 0.12, 0xff5d73, [0, 5.25, 1.8]),
    P.box(1.0, 0.32, 0.12, 0xff5d73, [0, 5.25, 1.8]),
  ]);
}

function arrowGeometry(): THREE.BufferGeometry {
  // Chunky flat arrow pointing towards -Z
  const s = new THREE.Shape();
  s.moveTo(0, 0.62);
  s.lineTo(0.5, 0.02);
  s.lineTo(0.2, 0.02);
  s.lineTo(0.2, -0.5);
  s.lineTo(-0.2, -0.5);
  s.lineTo(-0.2, 0.02);
  s.lineTo(-0.5, 0.02);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.18, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 1 });
  g.translate(0, 0, -0.09);
  g.rotateX(-Math.PI / 2);
  return g;
}

export function mountDrivingScene(
  parent: HTMLElement,
  options: {
    missions: DrivingMission[];
    bodyColor: number;
    accentColor: number;
    speedBonus: number;
    /** Driver character shown in the car. */
    avatar?: number; gender?: HeroGender;
    suitColor?: number;
    capeColor?: number;
    onReachStop: (stopIndex: number) => void;
    onSpeedChange?: (kmh: number) => void;
  }
): DrivingSceneController {
  const ctx = createThreeViewport(parent, {
    skyTop: 0x2f8bf0,
    skyMid: 0x7cc6ff,
    skyBottom: 0xddf2ff,
    fogColor: 0xc4e6ff,
    fogDensity: 0.0052,
    fov: 50,
    shadowRange: 24,
  });

  if (!ctx) {
    return {
      setControls: () => {},
      setActiveStop: () => {},
      setCarColors: () => {},
      celebrateDelivery: () => {},
      dispose: () => {},
    };
  }

  let disposed = false;
  let animId = 0;
  const { scene } = ctx;
  const rnd = seededRandom(77);

  // ===================== GROUND, ROADS & MARKINGS =====================
  const grassTex = groundTexture(0x72d655, 22);
  const grass = new THREE.Mesh(
    new THREE.PlaneGeometry(150, 150),
    new THREE.MeshToonMaterial({ map: grassTex, gradientMap: ctx.gradientMap })
  );
  grass.rotation.x = -Math.PI / 2;
  grass.receiveShadow = true;
  scene.add(grass);

  const asphalt = 0x565b82;
  const kerb = 0xf1ece4;
  const roadParts: THREE.BufferGeometry[] = [];
  ROAD_LINES.forEach((pos) => {
    roadParts.push(P.box(44, 0.05, 6.1, kerb, [0, 0.025, pos]));
    roadParts.push(P.box(6.1, 0.05, 44, kerb, [pos, 0.025, 0]));
  });
  ROAD_LINES.forEach((pos) => {
    roadParts.push(P.box(44.6, 0.07, 5.2, asphalt, [0, 0.035, pos]));
    roadParts.push(P.box(5.2, 0.07, 44.6, asphalt, [pos, 0.035, 0]));
  });
  const roads = new THREE.Mesh(mergeParts(roadParts), ctx.paintMat);
  roads.receiveShadow = true;
  scene.add(roads);

  // Dashed centre lines (skipping the intersections) + zebra crossings: 2 draw calls
  const nearCrossing = (d: number) => ROAD_LINES.some((c) => Math.abs(d - c) < 3.5);
  const dashes: Placement[] = [];
  ROAD_LINES.forEach((pos) => {
    for (let d = -21; d <= 21; d += 2.4) {
      if (nearCrossing(d)) continue;
      dashes.push({ x: d, y: 0.075, z: pos, ry: Math.PI / 2 });
      dashes.push({ x: pos, y: 0.075, z: d });
    }
  });
  const markMat = new THREE.MeshBasicMaterial({ color: 0xfff3b0 });
  scatter(ctx, scene, new THREE.BoxGeometry(0.2, 0.02, 1.2), markMat, dashes, { castShadow: false });

  const zebra: Placement[] = [];
  for (let i = -2; i <= 2; i++) {
    zebra.push({ x: i * 0.95, y: 0.075, z: 3.4 });
    zebra.push({ x: i * 0.95, y: 0.075, z: -3.4 });
    zebra.push({ x: 3.4, y: 0.075, z: i * 0.95, ry: Math.PI / 2 });
    zebra.push({ x: -3.4, y: 0.075, z: i * 0.95, ry: Math.PI / 2 });
  }
  scatter(ctx, scene, new THREE.BoxGeometry(0.5, 0.02, 1.5), new THREE.MeshBasicMaterial({ color: 0xffffff }), zebra, {
    castShadow: false,
  });

  // ===================== TRAFFIC LIGHT =====================
  const tlGroup = new THREE.Group();
  tlGroup.position.set(3.4, 0, -3.4);
  scene.add(tlGroup);
  ctx.addCartoonMesh(
    tlGroup,
    mergeParts([
      P.cyl(0.26, 0.32, 0.3, 0x3a3f5f, [0, 0.15, 0], undefined, 10),
      P.cyl(0.11, 0.13, 4.0, 0x4b5075, [0, 2.2, 0], undefined, 8),
      P.rbox(0.86, 2.0, 0.6, 0.16, 0x2b2f4a, [0, 4.5, 0]),
      P.rbox(0.96, 0.14, 0.7, 0.05, 0xffd43b, [0, 5.56, 0]),
      P.box(0.5, 0.06, 0.3, 0x2b2f4a, [0, 5.28, 0.4]),
      P.box(0.5, 0.06, 0.3, 0x2b2f4a, [0, 4.74, 0.4]),
      P.box(0.5, 0.06, 0.3, 0x2b2f4a, [0, 4.2, 0.4]),
    ]),
    ctx.paintMat,
    0.03
  );
  const bulbGeo = new THREE.SphereGeometry(0.21, 12, 10);
  const makeBulb = (y: number, color: number) => {
    const m = new THREE.Mesh(bulbGeo, new THREE.MeshBasicMaterial({ color }));
    m.position.set(0, y, 0.3);
    tlGroup.add(m);
    return m;
  };
  const redLight = makeBulb(5.04, 0xff3838);
  const yellowLight = makeBulb(4.5, 0xffd32a);
  const greenLight = makeBulb(3.96, 0x2ed573);

  // ===================== CITY BLOCKS (inner quadrants) =====================
  BLOCKS.forEach(([bx, bz], i) => {
    const b = ctx.addCartoonMesh(scene, cityBlockGeo(i), ctx.paintMat, 0.04);
    b.position.set(bx, 0, bz);
    // shop fronts face the central avenue
    b.rotation.y = bx > 0 ? -Math.PI / 2 : Math.PI / 2;
  });

  // ===================== SCENERY =====================
  const tints = [0xffffff, 0xeaffd6, 0xd9ffe9, 0xfff6d0];
  const trees: Placement[] = [];
  const pines: Placement[] = [];
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2 + rnd() * 0.1;
    const r = 30 + rnd() * 12;
    const item = { x: Math.cos(a) * r, z: Math.sin(a) * r, ry: rnd() * 6, s: 1.3 + rnd() * 0.8, color: tints[i % 4] };
    // keep the delivery landmarks unobstructed
    if (options.missions.some((m) => Math.hypot(item.x - m.targetPos.x * 1.45, item.z - m.targetPos.z) < 7)) continue;
    if (i % 3 === 0) trees.push(item);
    else pines.push(item);
  }
  scatter(ctx, scene, treeGeo('round', 0x3fc46a, 0x7be082), ctx.paintMat, trees, { ink: 0.04 });
  scatter(ctx, scene, treeGeo('pine', 0x2fae6a, 0x63d38a), ctx.paintMat, pines, { ink: 0.04 });

  const bushes: Placement[] = [];
  for (let i = 0; i < 16; i++) {
    const side = i % 4;
    const d = -18 + rnd() * 36;
    const off = 18.2 + rnd() * 1.2;
    const [x, z] = side === 0 ? [d, off] : side === 1 ? [d, -off] : side === 2 ? [off, d] : [-off, d];
    if (options.missions.some((m) => Math.hypot(x - m.targetPos.x, z - m.targetPos.z) < 5)) continue;
    bushes.push({ x, z, ry: rnd() * 6, s: 0.8 + rnd() * 0.5 });
  }
  scatter(ctx, scene, bushGeo(0x35b862, 0x7be082), ctx.paintMat, bushes, { ink: 0.03, castShadow: false });

  const lamps: Placement[] = [];
  [-10.5, 10.5].forEach((d) => {
    lamps.push({ x: d, z: 3.25 }, { x: d, z: -3.25 }, { x: 3.25, z: d }, { x: -3.25, z: d });
  });
  scatter(ctx, scene, lampGeo(), ctx.paintMat, lamps, { ink: 0.03 });

  const flowerSpots: Placement[] = [];
  for (let i = 0; i < 46; i++) {
    const x = -19 + rnd() * 38;
    const z = -19 + rnd() * 38;
    const onRoad = ROAD_LINES.some((c) => Math.abs(x - c) < 3.4 || Math.abs(z - c) < 3.4);
    const onBlock = BLOCKS.some(([bx, bz]) => Math.abs(x - bx) < 3.4 && Math.abs(z - bz) < 3.4);
    if (onRoad || onBlock) continue;
    flowerSpots.push({ x, z, ry: rnd() * 6, s: 1.3 + rnd() * 0.8 });
  }
  addFlowers(ctx, scene, flowerSpots);

  addHills(ctx, scene, 62, [0x8fdc7a, 0x79d0a2, 0xa8e68c], 14, 12);
  const clouds = addClouds(ctx, scene, 10, 60, 22);

  // ===================== DELIVERY STOP LANDMARKS & BEACONS =====================
  const stopBeacons: THREE.Group[] = [];
  const beaconParts: { ring: THREE.Mesh; arrow: THREE.Mesh }[] = [];
  const beaconColors = [0xffd32a, 0x00f2fe, 0xff6b81];
  const beaconArrowGeo = new THREE.ConeGeometry(0.6, 1.1, 4);
  beaconArrowGeo.rotateX(Math.PI);

  options.missions.forEach((m, idx) => {
    const color = beaconColors[idx % 3];
    const west = m.targetPos.x < 0;

    // Landmark building beside the drop-off zone (always visible)
    const landmark = ctx.addCartoonMesh(scene, stopBuildingGeo(idx), ctx.paintMat, 0.04);
    landmark.position.set(m.targetPos.x + (west ? -7.4 : 7.4), 0, m.targetPos.z);
    landmark.rotation.y = west ? Math.PI / 2 : -Math.PI / 2;

    const g = new THREE.Group();
    g.position.set(m.targetPos.x, 0, m.targetPos.z);
    scene.add(g);

    // Glowing target ring, light pillar & bouncing arrow on the road
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.7, 2.4, 32),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.95 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.12;

    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 1.7, 7, 20, 1, true),
      new THREE.MeshBasicMaterial({
        color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    beam.position.y = 3.5;

    const arrow = ctx.addCartoonMesh(g, beaconArrowGeo, ctx.toonMat(color, color, 0.5), 0.035);
    arrow.castShadow = false;
    arrow.position.y = 4.0;

    const sign = createSignSprite(`${m.stopEmoji} ${m.stopName}`, '#1b1448', '#ffd32a');
    sign.position.set(0, 6.9, 0);

    g.add(ring, beam, sign);
    markFocal(g);
    stopBeacons.push(g);
    beaconParts.push({ ring, arrow });
  });

  // ===================== DRIVABLE CAR =====================
  const carGroup = new THREE.Group();
  carGroup.position.set(0, 0, 12);
  scene.add(carGroup);
  // Inner pivot for body roll / squash while the outer group steers
  const carBody = new THREE.Group();
  carGroup.add(carBody);

  const carBodyMat = ctx.toonMat(options.bodyColor);
  const carAccentMat = ctx.toonMat(options.accentColor);

  const bodyGeo = mergeParts([
    (() => {
      const g = new RoundedBoxGeometry(1.95, 0.66, 3.5, 3, 0.3);
      g.translate(0, 0.7, 0);
      return g;
    })(),
    (() => {
      // raised rear deck behind the driver
      const g = new RoundedBoxGeometry(1.7, 0.4, 1.0, 2, 0.18);
      g.translate(0, 1.02, 1.12);
      return g;
    })(),
    (() => {
      const g = new RoundedBoxGeometry(1.7, 0.3, 1.1, 2, 0.14);
      g.translate(0, 0.98, -1.05);
      return g;
    })(),
  ]);
  ctx.addCartoonMesh(carBody, bodyGeo, carBodyMat, 0.04);

  const accentGeo = mergeParts([
    P.box(0.5, 0.04, 1.06, 0xffffff, [0, 1.14, -1.05]),
    P.box(0.5, 0.04, 0.96, 0xffffff, [0, 1.23, 1.12]),
    // spoiler
    P.rbox(1.9, 0.1, 0.46, 0.04, 0xffffff, [0, 1.56, 1.6]),
    P.box(0.1, 0.36, 0.2, 0xffffff, [-0.62, 1.38, 1.56]),
    P.box(0.1, 0.36, 0.2, 0xffffff, [0.62, 1.38, 1.56]),
    // wing mirrors
    P.rbox(0.26, 0.18, 0.14, 0.05, 0xffffff, [-1.08, 1.12, -0.42]),
    P.rbox(0.26, 0.18, 0.14, 0.05, 0xffffff, [1.08, 1.12, -0.42]),
  ]);
  ctx.addCartoonMesh(carBody, accentGeo, carAccentMat, 0.03);

  const glass = 0xa9e4ff;
  const trimGeo = mergeParts([
    // cockpit well + steering wheel + windshield
    P.rbox(1.44, 0.1, 1.2, 0.04, 0x2b2d42, [0, 1.0, 0.1]),
    P.torus(0.2, 0.05, 0x2b2d42, [0, 1.3, -0.3], [-0.5, 0, 0], 12),
    P.cyl(0.035, 0.035, 0.3, 0x2b2d42, [0, 1.18, -0.38], [-0.5, 0, 0], 5),
    P.rbox(1.56, 0.5, 0.08, 0.03, glass, [0, 1.36, -0.52], [0.36, 0, 0]),
    P.rbox(1.66, 0.09, 0.1, 0.03, 0xe9ecf5, [0, 1.6, -0.61], [0.36, 0, 0]),
    P.rbox(1.66, 0.09, 0.1, 0.03, 0xe9ecf5, [0, 1.13, -0.44], [0.36, 0, 0]),
    // bumpers, grille, lights
    P.rbox(2.02, 0.24, 0.26, 0.09, 0xe9ecf5, [0, 0.5, -1.7]),
    P.rbox(2.02, 0.24, 0.26, 0.09, 0xe9ecf5, [0, 0.5, 1.7]),
    P.rbox(0.8, 0.2, 0.08, 0.04, 0x2b2d42, [0, 0.78, -1.74]),
    P.ball(0.2, 0xfff3b0, [-0.64, 0.82, -1.68], [1, 1, 0.5], 10),
    P.ball(0.2, 0xfff3b0, [0.64, 0.82, -1.68], [1, 1, 0.5], 10),
    P.rbox(0.42, 0.18, 0.08, 0.05, 0xff4d6d, [-0.62, 0.86, 1.74]),
    P.rbox(0.42, 0.18, 0.08, 0.05, 0xff4d6d, [0.62, 0.86, 1.74]),
    P.cyl(0.07, 0.07, 0.3, 0x9aa3c4, [0.55, 0.42, 1.82], [Math.PI / 2, 0, 0], 8),
    // wheel arches
    P.torus(0.48, 0.07, 0x2b2d42, [-0.99, 0.42, -1.05], [0, Math.PI / 2, 0], 14),
    P.torus(0.48, 0.07, 0x2b2d42, [0.99, 0.42, -1.05], [0, Math.PI / 2, 0], 14),
    P.torus(0.48, 0.07, 0x2b2d42, [-0.99, 0.42, 1.05], [0, Math.PI / 2, 0], 14),
    P.torus(0.48, 0.07, 0x2b2d42, [0.99, 0.42, 1.05], [0, Math.PI / 2, 0], 14),
  ]);
  ctx.addCartoonMesh(carBody, trimGeo, ctx.paintMat, 0.025);

  // 4 spinning wheels
  const wheels: THREE.Mesh[] = [];
  const wheelGeo = mergeParts([
    P.cyl(0.42, 0.42, 0.34, 0x2b2d42, undefined, [0, 0, Math.PI / 2], 16),
    P.cyl(0.22, 0.22, 0.36, 0xe9ecf5, undefined, [0, 0, Math.PI / 2], 8),
    P.box(0.37, 0.1, 0.34, 0x9aa3c4),
    P.box(0.37, 0.34, 0.1, 0x9aa3c4),
  ]);
  [
    [-1.0, 0.42, -1.05],
    [1.0, 0.42, -1.05],
    [-1.0, 0.42, 1.05],
    [1.0, 0.42, 1.05],
  ].forEach(([wx, wy, wz]) => {
    const w = ctx.addCartoonMesh(carGroup, wheelGeo, ctx.paintMat, 0.025);
    w.position.set(wx, wy, wz);
    wheels.push(w);
  });

  // The child at the wheel
  const driver = createHeroRig(ctx, options.suitColor, options.capeColor, options.gender ?? 'boy', options.avatar);
  driver.root.scale.setScalar(0.66);
  driver.root.position.set(0, 0.5, 0.42);
  driver.root.rotation.y = Math.PI;
  driver.parts.leftLeg.visible = false;
  driver.parts.rightLeg.visible = false;
  carBody.add(driver.root);

  // Direction arrow above the car pointing to the active delivery stop
  // (tilted towards the chase camera so its shape always reads clearly)
  const arrowTilt = new THREE.Group();
  arrowTilt.position.set(0, 3.0, 0);
  arrowTilt.rotation.x = 0.5;
  carGroup.add(arrowTilt);
  const guideArrow = ctx.addCartoonMesh(arrowTilt, arrowGeometry(), ctx.toonMat(0xffd32a, 0xffa801, 0.35), 0.04);
  guideArrow.castShadow = false;

  // ===================== DRIVING PHYSICS & CONTROLS =====================
  let activeStop = 0;
  let stopTriggered = false;
  let speedBonus = options.speedBonus || 1.0;

  let carSpeed = 0;
  let carHeading = 0; // 0 = facing -Z
  let touchThrottle = 0;
  let touchSteer = 0;
  let cheerTime = 0;
  const keys = { up: false, down: false, left: false, right: false };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') keys.up = true;
    if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') keys.down = true;
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = true;
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = true;
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') keys.up = false;
    if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') keys.down = false;
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = false;
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = false;
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  const updateBeaconVisibility = () => {
    stopBeacons.forEach((b, idx) => {
      b.visible = idx === activeStop;
    });
  };
  updateBeaconVisibility();
  markFocal(carGroup);
  calmScenery(scene);

  let lastTime = performance.now();
  let lastSpeedReport = 0;
  const desiredCam = new THREE.Vector3();
  ctx.camera.position.set(0, 6.4, 12 + 11.2);

  const animate = (now: number) => {
    if (disposed) return;
    animId = requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    const t = now * 0.001;

    // Cycle traffic lights
    const phase = Math.floor(t / 3.5) % 3;
    (redLight.material as THREE.MeshBasicMaterial).color.setHex(phase === 0 ? 0xff3838 : 0x4a1620);
    (yellowLight.material as THREE.MeshBasicMaterial).color.setHex(phase === 1 ? 0xffd32a : 0x4a3d16);
    (greenLight.material as THREE.MeshBasicMaterial).color.setHex(phase === 2 ? 0x2ed573 : 0x164a2a);

    // Steering & Acceleration
    const throttle = THREE.MathUtils.clamp((keys.up ? 1 : 0) - (keys.down ? 1 : 0) + touchThrottle, -1, 1);
    const steer = THREE.MathUtils.clamp((keys.left ? 1 : 0) - (keys.right ? 1 : 0) + touchSteer, -1, 1);

    const maxSpeed = 16.5 * speedBonus;
    if (Math.abs(throttle) > 0.05) {
      carSpeed += throttle * 22 * dt;
    } else {
      carSpeed *= Math.pow(0.06, dt); // smooth friction
    }
    carSpeed = THREE.MathUtils.clamp(carSpeed, -maxSpeed * 0.5, maxSpeed);

    if (Math.abs(carSpeed) > 0.35) {
      const dir = carSpeed >= 0 ? 1 : -1;
      carHeading += steer * 2.4 * dir * dt;
    }

    const nextX = THREE.MathUtils.clamp(carGroup.position.x - Math.sin(carHeading) * carSpeed * dt, -20, 20);
    const nextZ = THREE.MathUtils.clamp(carGroup.position.z - Math.cos(carHeading) * carSpeed * dt, -20, 20);

    // Simple obstacle bounce against inner 4 city blocks
    let blocked = false;
    for (const [bx, bz] of BLOCKS) {
      if (Math.abs(nextX - bx) < 3.1 && Math.abs(nextZ - bz) < 3.1) {
        blocked = true;
        break;
      }
    }
    if (!blocked) {
      carGroup.position.x = nextX;
      carGroup.position.z = nextZ;
    } else {
      carSpeed *= -0.35;
    }

    carGroup.rotation.y = carHeading;
    wheels.forEach((w) => {
      w.rotation.x -= carSpeed * dt * 1.8;
    });

    // Toy-car body language: lean into corners, squat on throttle, idle engine wobble
    const speedRatio = THREE.MathUtils.clamp(carSpeed / maxSpeed, -1, 1);
    const k = Math.min(1, dt * 8);
    carBody.rotation.z = THREE.MathUtils.lerp(carBody.rotation.z, -steer * speedRatio * 0.12, k);
    carBody.rotation.x = THREE.MathUtils.lerp(carBody.rotation.x, throttle * 0.035, k);
    carBody.position.y = Math.sin(t * 22) * 0.008 * (0.4 + Math.abs(speedRatio)) + Math.max(0, Math.sin(cheerTime * 9)) * 0.22;
    if (cheerTime > 0) cheerTime = Math.max(0, cheerTime - dt);

    driver.parts.cape.rotation.z = Math.sin(t * 11) * 0.06 * Math.abs(speedRatio);
    driver.root.rotation.z = steer * 0.14 * Math.min(1, Math.abs(speedRatio) * 2);
    driver.update(t, dt, cheerTime > 0 ? 'celebrate' : 'drive');
    if (cheerTime <= 0) {
      driver.parts.cape.rotation.x = 0.55 + Math.abs(speedRatio) * 0.75 + Math.sin(t * 10) * 0.07 * Math.abs(speedRatio);
    }

    // Report speed periodically
    if (now - lastSpeedReport > 180) {
      options.onSpeedChange?.(Math.round(Math.abs(carSpeed) * 3.2));
      lastSpeedReport = now;
    }

    // Point Guide Arrow above car directly toward active stop
    const activeMission = options.missions[activeStop];
    if (activeMission) {
      const dx = activeMission.targetPos.x - carGroup.position.x;
      const dz = activeMission.targetPos.z - carGroup.position.z;
      const worldAngle = Math.atan2(-dx, -dz);
      guideArrow.rotation.y = worldAngle - carHeading;
      arrowTilt.position.y = 3.0 + Math.sin(t * 5) * 0.14;

      const dist = Math.hypot(dx, dz);
      if (dist < 3.2 && !stopTriggered) {
        stopTriggered = true;
        carSpeed = 0;
        options.onReachStop(activeStop);
      }
    }

    const bp = beaconParts[activeStop];
    if (bp) {
      bp.ring.rotation.z = t * 1.4;
      bp.ring.scale.setScalar(1 + Math.sin(t * 4) * 0.07);
      bp.arrow.position.y = 4.0 + Math.sin(t * 3.4) * 0.35;
      bp.arrow.rotation.y = t * 2.2;
    }
    clouds.rotation.y = t * 0.006;

    ctx.updateParticles(dt);

    // Smooth 3rd-Person Chase Camera behind car
    const camDist = 11.2;
    desiredCam.set(
      carGroup.position.x + Math.sin(carHeading) * camDist,
      6.4,
      carGroup.position.z + Math.cos(carHeading) * camDist
    );
    ctx.camera.position.lerp(desiredCam, Math.min(1, dt * 5.0));
    ctx.camera.lookAt(carGroup.position.x, 1.5, carGroup.position.z);

    // Keep the shadow map centred on the car
    ctx.sun.position.set(carGroup.position.x + 16, 28, carGroup.position.z + 18);
    ctx.sun.target.position.set(carGroup.position.x, 0, carGroup.position.z);

    ctx.renderer.render(scene, ctx.camera);
  };

  animId = requestAnimationFrame(animate);

  return {
    setControls: (throttle, steer) => {
      touchThrottle = throttle;
      touchSteer = steer;
    },
    setActiveStop: (index) => {
      activeStop = index;
      stopTriggered = false;
      updateBeaconVisibility();
    },
    setCarColors: (bodyColor, accentColor, nextBonus) => {
      carBodyMat.color.setHex(bodyColor);
      carAccentMat.color.setHex(accentColor);
      speedBonus = nextBonus;
      ctx.spawnBurst(carGroup.position.clone().add(new THREE.Vector3(0, 1.4, 0)), [bodyColor, accentColor, 0xffd32a], 24, 5.5);
    },
    celebrateDelivery: () => {
      cheerTime = 1.4;
      ctx.spawnBurst(carGroup.position.clone().add(new THREE.Vector3(0, 1.8, 0)), [0xffd32a, 0x00f2fe, 0x2ed573], 32, 6.8);
    },
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(animId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      ctx.dispose();
    },
  };
}
