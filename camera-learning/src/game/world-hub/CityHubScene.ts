import * as THREE from 'three';
import { createSignSprite, createThreeViewport, seededRandom } from '../core/threeCore';
import {
  addClouds,
  addFlowers,
  addHills,
  benchGeo,
  bushGeo,
  carGeos,
  groundTexture,
  houseGeo,
  lampGeo,
  mergeParts,
  P,
  plazaTexture,
  rockGeo,
  scatter,
  treeGeo,
  type Placement,
} from '../core/props';
import {
  createBuddyFactory,
  createHeroRig,
  type HeroAnimState,
  type HeroGender,
} from '../character/HeroRig';

export type WorldZoneId = 'builder' | 'dance' | 'driving' | 'arena';

export interface CityZoneDef {
  id: WorldZoneId;
  title: string;
  emoji: string;
  subtitle: string;
  x: number;
  z: number;
  color: number;
  cssColor: string;
}

export const CITY_ZONES: CityZoneDef[] = [
  {
    id: 'builder',
    title: 'Khu Xây Dựng',
    emoji: '🏗️',
    subtitle: 'Bé làm kiến trúc sư xây nhà 3D',
    x: -14,
    z: -12,
    color: 0xff9f1a,
    cssColor: '#ff9f1a',
  },
  {
    id: 'dance',
    title: 'Sân Khấu Nhảy',
    emoji: '💃',
    subtitle: 'Nhảy theo nhạc & học tiếng Anh',
    x: 14,
    z: -12,
    color: 0xff52b9,
    cssColor: '#ff52b9',
  },
  {
    id: 'driving',
    title: 'Thành Phố Lái Xe',
    emoji: '🚗',
    subtitle: 'Lái xe 3D giao hàng & luật giao thông',
    x: -14,
    z: 12,
    color: 0x00d2d3,
    cssColor: '#00d2d3',
  },
  {
    id: 'arena',
    title: 'Đấu Trường Quái Vật',
    emoji: '⚔️',
    subtitle: 'Chiến đấu 3D & mở rương kho báu',
    x: 14,
    z: 12,
    color: 0x7c5dfa,
    cssColor: '#7c5dfa',
  },
];

export interface CityHubController {
  setInputVector: (vx: number, vz: number) => void;
  walkToZone: (zoneId: WorldZoneId) => void;
  setOutfit: (suitColor: number, capeColor: number) => void;
  dispose: () => void;
}

/* ----------------------- Themed zone buildings (front = +Z) ----------------------- */

function builderHouseGeo(): THREE.BufferGeometry {
  const yellow = 0xffd43b;
  return mergeParts([
    houseGeo({ w: 5.0, h: 3.1, d: 4.4, wall: 0xffd9a0, roof: 0xff7a3d, roofStyle: 'gable', door: 0x9a5b34, chimney: true }),
    // Tower crane
    P.box(0.42, 7.4, 0.42, yellow, [3.5, 3.7, -1.3]),
    P.box(0.9, 0.3, 0.9, 0x6b7280, [3.5, 0.15, -1.3]),
    P.box(6.2, 0.32, 0.32, yellow, [1.2, 7.2, -1.3]),
    P.box(0.9, 0.7, 0.7, 0x6b7280, [4.3, 7.0, -1.3]),
    P.box(0.5, 0.5, 0.5, 0xff6b4a, [3.5, 7.62, -1.3]),
    P.cyl(0.03, 0.03, 1.5, 0x4b5563, [-1.2, 6.3, -1.3], undefined, 5),
    P.box(0.7, 0.4, 0.5, 0x9ca3af, [-1.2, 5.4, -1.3]),
    // Brick pile + cone
    P.box(0.9, 0.34, 0.5, 0xe2674a, [-2.1, 0.17, 3.2]),
    P.box(0.9, 0.34, 0.5, 0xd9573b, [-2.0, 0.51, 3.25], [0, 0.2, 0]),
    P.box(0.9, 0.34, 0.5, 0xe2674a, [-3.0, 0.17, 3.0], [0, -0.3, 0]),
    P.cone(0.28, 0.7, 0xff8a1f, [2.5, 0.4, 3.3], undefined, 10),
    P.cyl(0.36, 0.36, 0.08, 0xff8a1f, [2.5, 0.04, 3.3], undefined, 10),
    P.cyl(0.19, 0.22, 0.12, 0xffffff, [2.5, 0.38, 3.3], undefined, 10),
  ]);
}

function danceHallGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    houseGeo({ w: 5.4, h: 3.3, d: 4.6, wall: 0xff9bd8, roof: 0x8a5cf6, roofStyle: 'dome', door: 0x6a3fd8, awning: 0xffd43b, trim: 0xfff0fb }),
    P.star(0.75, 0.33, 0.22, 0xffd43b, [0, 6.05, 0]),
    P.cyl(0.07, 0.07, 0.7, 0xffd43b, [0, 5.4, 0], undefined, 6),
    // Speakers by the door
    P.rbox(0.9, 1.3, 0.8, 0.1, 0x3b2a80, [-2.2, 0.65, 2.9]),
    P.cyl(0.3, 0.3, 0.1, 0xff7ad1, [-2.2, 0.72, 3.32], [Math.PI / 2, 0, 0], 12),
    P.rbox(0.9, 1.3, 0.8, 0.1, 0x3b2a80, [2.2, 0.65, 2.9]),
    P.cyl(0.3, 0.3, 0.1, 0x6ef3ff, [2.2, 0.72, 3.32], [Math.PI / 2, 0, 0], 12),
  ];
  // Marquee bulbs
  const bulbCols = [0xfff3b0, 0x6ef3ff, 0xff7ad1];
  for (let i = 0; i < 9; i++) {
    parts.push(P.ball(0.13, bulbCols[i % 3], [-2.4 + i * 0.6, 3.25, 2.36], 1, 6));
  }
  return mergeParts(parts);
}

function garageGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    houseGeo({ w: 5.8, h: 3.0, d: 4.6, wall: 0x5fe0e6, roof: 0x1790a3, roofStyle: 'flat', door: 0xe9eef7, trim: 0xffffff }),
    // Roller door
    P.box(3.0, 2.3, 0.2, 0xe9eef7, [0, 1.45, 2.32]),
    P.box(3.3, 0.22, 0.26, 0xffffff, [0, 2.7, 2.32]),
    // Roof wheel sign
    P.torus(0.95, 0.3, 0x2b2d42, [0, 4.6, 0.6], undefined, 18),
    P.cyl(0.5, 0.5, 0.3, 0xffd43b, [0, 4.6, 0.6], [Math.PI / 2, 0, 0], 10),
    P.box(0.3, 0.5, 0.3, 0x1790a3, [0, 3.5, 0.6]),
    // Tyre stack + fuel pump
    P.torus(0.4, 0.17, 0x2b2d42, [-3.5, 0.17, 2.6], [Math.PI / 2, 0, 0], 12),
    P.torus(0.4, 0.17, 0x2b2d42, [-3.5, 0.51, 2.6], [Math.PI / 2, 0, 0], 12),
    P.torus(0.4, 0.17, 0x2b2d42, [-3.45, 0.85, 2.65], [Math.PI / 2, 0, 0], 12),
    P.rbox(0.7, 1.5, 0.5, 0.1, 0xff5d5d, [3.5, 0.75, 2.6]),
    P.box(0.46, 0.4, 0.06, 0xdff6ff, [3.5, 1.1, 2.86]),
  ];
  for (let i = 0; i < 5; i++) {
    parts.push(P.box(2.9, 0.05, 0.24, 0xbcc6d9, [0, 0.6 + i * 0.42, 2.32]));
  }
  // Racing checker strip
  for (let i = 0; i < 10; i++) {
    parts.push(P.box(0.5, 0.26, 0.1, i % 2 === 0 ? 0x1f2233 : 0xffffff, [-2.25 + i * 0.5, 3.06, 2.34]));
  }
  return mergeParts(parts);
}

function castleGeo(): THREE.BufferGeometry {
  const stone = 0xa99bff;
  const stoneDark = 0x8a79f0;
  const roof = 0x5b3fd9;
  const parts: THREE.BufferGeometry[] = [
    P.rbox(4.6, 4.0, 4.2, 0.14, stone, [0, 2.0, 0]),
    P.box(4.9, 0.4, 4.5, stoneDark, [0, 0.2, 0]),
    P.box(4.9, 0.3, 4.5, stoneDark, [0, 4.05, 0]),
    // Gate
    P.box(1.9, 2.0, 0.2, 0xffe9a8, [0, 1.0, 2.1]),
    P.cyl(0.95, 0.95, 0.2, 0xffe9a8, [0, 2.0, 2.1], [Math.PI / 2, 0, 0], 14),
    P.box(1.5, 1.9, 0.26, 0x3b2a75, [0, 0.95, 2.1]),
    P.cyl(0.75, 0.75, 0.26, 0x3b2a75, [0, 1.9, 2.1], [Math.PI / 2, 0, 0], 14),
    P.star(0.42, 0.19, 0.14, 0xffd43b, [0, 3.35, 2.16]),
  ];
  // Battlements
  for (let i = 0; i < 5; i++) {
    const x = -1.84 + i * 0.92;
    parts.push(P.box(0.52, 0.5, 0.4, stone, [x, 4.45, 1.95]));
    parts.push(P.box(0.52, 0.5, 0.4, stone, [x, 4.45, -1.95]));
  }
  for (let i = 0; i < 3; i++) {
    const z = -0.95 + i * 0.95;
    parts.push(P.box(0.4, 0.5, 0.52, stone, [-2.15, 4.45, z]));
    parts.push(P.box(0.4, 0.5, 0.52, stone, [2.15, 4.45, z]));
  }
  // Corner towers with flags
  [-1, 1].forEach((side) => {
    const x = side * 2.5;
    parts.push(P.cyl(0.95, 1.05, 5.6, stone, [x, 2.8, 2.0], undefined, 12));
    parts.push(P.cyl(1.12, 0.95, 0.4, stoneDark, [x, 5.7, 2.0], undefined, 12));
    parts.push(P.cone(1.2, 1.9, roof, [x, 6.85, 2.0], undefined, 12));
    parts.push(P.cyl(0.035, 0.035, 0.9, 0xffffff, [x, 8.1, 2.0], undefined, 5));
    parts.push(P.box(0.6, 0.36, 0.05, 0xff5d73, [x + 0.3, 8.35, 2.0]));
    parts.push(P.rbox(0.42, 0.7, 0.2, 0.06, 0xffe9a8, [x, 3.6, 2.98]));
  });
  return mergeParts(parts);
}

/* ----------------------------- Skyline landmarks ----------------------------- */

function schoolGeo(): THREE.BufferGeometry {
  return mergeParts([
    houseGeo({ w: 5.4, h: 3.0, d: 4.0, wall: 0xfff0c4, roof: 0xe8564e, roofStyle: 'gable', door: 0x4a8fe8, trim: 0xffffff }),
    P.box(1.5, 2.6, 1.5, 0xfff0c4, [0, 4.6, 0.6]),
    P.cone(1.35, 1.3, 0xe8564e, [0, 6.5, 0.6], [0, Math.PI / 4, 0], 4),
    P.cyl(0.5, 0.5, 0.12, 0xffffff, [0, 4.9, 1.38], [Math.PI / 2, 0, 0], 14),
    P.box(0.06, 0.3, 0.05, 0x2b2d42, [0, 5.0, 1.46]),
    P.box(0.22, 0.06, 0.05, 0x2b2d42, [0.08, 4.9, 1.46]),
    P.cyl(0.03, 0.03, 0.9, 0xffffff, [0, 7.5, 0.6], undefined, 5),
    P.box(0.55, 0.34, 0.05, 0xffd43b, [0.28, 7.72, 0.6]),
  ]);
}

function farmGeo(): THREE.BufferGeometry {
  return mergeParts([
    houseGeo({ w: 4.6, h: 3.0, d: 4.0, wall: 0xe5574b, roof: 0x8b3a34, roofStyle: 'gable', door: 0xffffff, trim: 0xffffff }),
    P.box(0.14, 1.9, 0.06, 0xe5574b, [0, 1.25, 2.12], [0, 0, 0.5]),
    P.box(0.14, 1.9, 0.06, 0xe5574b, [0, 1.25, 2.12], [0, 0, -0.5]),
    // Silo
    P.cyl(1.05, 1.05, 4.6, 0xe6e9f5, [3.6, 2.3, -0.4], undefined, 14),
    P.dome(1.1, 0xb9c2dd, [3.6, 4.6, -0.4], 1, 14),
    P.torus(1.07, 0.06, 0xb9c2dd, [3.6, 1.6, -0.4], [Math.PI / 2, 0, 0], 16),
    P.torus(1.07, 0.06, 0xb9c2dd, [3.6, 3.2, -0.4], [Math.PI / 2, 0, 0], 16),
    // Hay bales
    P.cyl(0.5, 0.5, 0.8, 0xf2c94c, [-3.2, 0.5, 2.4], [0, 0, Math.PI / 2], 12),
    P.cyl(0.5, 0.5, 0.8, 0xe9b93a, [-3.5, 0.5, 1.3], [0, 0.6, Math.PI / 2], 12),
  ]);
}

function hospitalGeo(): THREE.BufferGeometry {
  return mergeParts([
    houseGeo({ w: 5.2, h: 4.2, d: 4.0, wall: 0xffffff, roof: 0x6ec6ff, roofStyle: 'flat', door: 0x6ec6ff, trim: 0xbfe6ff, floors: 2, awning: 0xff6b81 }),
    P.rbox(1.5, 1.5, 0.3, 0.1, 0xffffff, [0, 5.3, 1.6]),
    P.box(0.34, 1.05, 0.12, 0xff5d73, [0, 5.3, 1.8]),
    P.box(1.05, 0.34, 0.12, 0xff5d73, [0, 5.3, 1.8]),
  ]);
}

function spaceStationGeo(): THREE.BufferGeometry {
  return mergeParts([
    // Launch pad + dome lab
    P.cyl(2.6, 2.9, 0.4, 0x9aa3c4, [0, 0.2, 0], undefined, 16),
    P.dome(1.7, 0xb894ff, [-3.6, 0, 0.6], [1, 0.9, 1], 14),
    P.cyl(1.75, 1.85, 0.3, 0x7d5bd6, [-3.6, 0.15, 0.6], undefined, 14),
    P.ball(0.34, 0x9be7ff, [-3.6, 0.9, 2.1], [1, 1, 0.5], 8),
    // Rocket
    P.cyl(0.95, 0.95, 3.6, 0xffffff, [0, 2.9, 0], undefined, 14),
    P.cone(0.95, 1.8, 0xff5d5d, [0, 5.6, 0], undefined, 14),
    P.cyl(0.7, 0.95, 0.7, 0xdfe4f2, [0, 0.9, 0], undefined, 14),
    P.torus(0.96, 0.08, 0xff5d5d, [0, 3.9, 0], [Math.PI / 2, 0, 0], 16),
    P.ball(0.42, 0x6ec6ff, [0, 3.2, 0.82], [1, 1, 0.5], 10),
    P.torus(0.44, 0.08, 0xffd43b, [0, 3.2, 0.9], undefined, 14),
    P.box(0.14, 1.5, 1.1, 0xff5d5d, [1.1, 1.3, 0], [0, 0, -0.25]),
    P.box(0.14, 1.5, 1.1, 0xff5d5d, [-1.1, 1.3, 0], [0, 0, 0.25]),
    P.box(1.1, 1.5, 0.14, 0xff5d5d, [0, 1.3, 1.1], [0.25, 0, 0]),
  ]);
}

export function mountCityHub(
  parent: HTMLElement,
  options: {
    suitColor: number;
    capeColor: number;
    avatar?: number; gender?: HeroGender;
    onNearZone: (zone: CityZoneDef | null) => void;
    onFps?: (fps: number) => void;
  }
): CityHubController {
  const ctx = createThreeViewport(parent, {
    skyTop: 0x2f8bf0,
    skyMid: 0x79c4ff,
    skyBottom: 0xd9f1ff,
    fogColor: 0xbfe4ff,
    fogDensity: 0.0052,
    fov: 47,
    shadowRange: 30,
  });

  if (!ctx) {
    return {
      setInputVector: () => {},
      walkToZone: () => {},
      setOutfit: () => {},
      dispose: () => {},
    };
  }

  let disposed = false;
  let animId = 0;
  const { scene } = ctx;
  const rnd = seededRandom(42);

  // ===================== GROUND, ROADS, PLAZA =====================
  const grassTex = groundTexture(0x6fd451, 16);
  const grassTop = new THREE.MeshToonMaterial({ map: grassTex, gradientMap: ctx.gradientMap });
  const soilMat = ctx.toonMat(0x8a6a4a);
  const grass = new THREE.Mesh(new THREE.CylinderGeometry(72, 70, 1.2, 56), [soilMat, grassTop, soilMat]);
  grass.position.y = -0.6;
  grass.receiveShadow = true;
  scene.add(grass);

  // Ring road with kerbs + dashed centre line
  const roadGeo = mergeParts([
    P.ring(21.5, 26.5, 0x565b82, 0.025, 64),
    P.ring(21.1, 21.5, 0xf4efe6, 0.045, 64),
    P.ring(26.5, 26.9, 0xf4efe6, 0.045, 64),
  ]);
  const road = new THREE.Mesh(roadGeo, ctx.paintMat);
  road.receiveShadow = true;
  scene.add(road);

  const dashItems: Placement[] = [];
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    dashItems.push({ x: Math.cos(a) * 24, y: 0.035, z: Math.sin(a) * 24, ry: -a });
  }
  scatter(ctx, scene, new THREE.BoxGeometry(0.24, 0.03, 1.5), new THREE.MeshBasicMaterial({ color: 0xfff3b0 }), dashItems, {
    castShadow: false,
  });

  // Central plaza
  const plazaTex = plazaTexture(0xf2e4cf, 0xffb347);
  const plazaTop = new THREE.MeshToonMaterial({ map: plazaTex, gradientMap: ctx.gradientMap });
  const plazaSide = ctx.toonMat(0xd9c4a6);
  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(7.4, 7.6, 0.16, 48), [plazaSide, plazaTop, plazaSide]);
  plaza.position.y = 0.04;
  plaza.receiveShadow = true;
  scene.add(plaza);

  // Walkways from the plaza to the four play zones
  const pathParts: THREE.BufferGeometry[] = [];
  CITY_ZONES.forEach((z) => {
    const len = Math.hypot(z.x, z.z) - 7.2 - 2.2;
    const mid = 7.2 + len / 2;
    const dir = Math.atan2(z.x, z.z);
    const cx = Math.sin(dir) * mid;
    const cz = Math.cos(dir) * mid;
    pathParts.push(P.box(2.9, 0.07, len, 0xf7e1ad, [cx, 0.035, cz], [0, dir, 0]));
    pathParts.push(P.box(3.3, 0.05, len, 0xe2c78e, [cx, 0.02, cz], [0, dir, 0]));
  });
  const paths = new THREE.Mesh(mergeParts(pathParts), ctx.paintMat);
  paths.receiveShadow = true;
  scene.add(paths);

  // ===================== FOUNTAIN =====================
  const stone = 0xefe9f7;
  const stoneDark = 0xcfc6e6;
  const fountainGeo = mergeParts([
    P.cyl(2.5, 2.7, 0.5, stoneDark, [0, 0.25, 0], undefined, 20),
    P.torus(2.32, 0.26, stone, [0, 0.62, 0], [Math.PI / 2, 0, 0], 24),
    P.cyl(0.42, 0.6, 1.5, stone, [0, 1.2, 0], undefined, 12),
    P.cyl(1.15, 0.5, 0.36, stone, [0, 2.0, 0], undefined, 16),
    P.torus(1.08, 0.12, stoneDark, [0, 2.18, 0], [Math.PI / 2, 0, 0], 18),
    P.cyl(0.2, 0.3, 0.7, stone, [0, 2.5, 0], undefined, 10),
  ]);
  ctx.addCartoonMesh(scene, fountainGeo, ctx.paintMat, 0.035);

  const waterMat = ctx.toonMat(0x5ad1ff, 0x2aa8ff, 0.35);
  const water = new THREE.Mesh(
    mergeParts([
      P.cyl(2.25, 2.25, 0.08, 0xffffff, [0, 0.66, 0], undefined, 24),
      P.cyl(1.02, 1.02, 0.06, 0xffffff, [0, 2.2, 0], undefined, 16),
    ]),
    waterMat
  );
  scene.add(water);

  // Looping water droplets (one instanced mesh)
  const DROPS = 20;
  const dropMesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.11, 6, 5),
    new THREE.MeshBasicMaterial({ color: 0xc9f1ff }),
    DROPS
  );
  dropMesh.frustumCulled = false;
  scene.add(dropMesh);
  const dropMatrix = new THREE.Matrix4();

  const fountainStar = ctx.addCartoonMesh(
    scene,
    P.star(0.6, 0.27, 0.2, 0xffffff),
    ctx.toonMat(0xffd32a, 0xffa801, 0.5),
    0.035
  );
  fountainStar.position.y = 3.5;

  // ===================== 4 PLAYABLE ZONE BUILDINGS =====================
  const zoneGeos: Record<WorldZoneId, () => THREE.BufferGeometry> = {
    builder: builderHouseGeo,
    dance: danceHallGeo,
    driving: garageGeo,
    arena: castleGeo,
  };
  const signHeights: Record<WorldZoneId, number> = { builder: 6.9, dance: 7.3, driving: 6.3, arena: 8.9 };
  const portalRings: THREE.Mesh[] = [];
  const portalArrows: THREE.Mesh[] = [];
  const arrowGeo = new THREE.ConeGeometry(0.42, 0.8, 4);
  arrowGeo.rotateX(Math.PI);

  CITY_ZONES.forEach((zone) => {
    const bGroup = new THREE.Group();
    bGroup.position.set(zone.x, 0, zone.z);
    bGroup.rotation.y = Math.atan2(-zone.x, -zone.z);
    scene.add(bGroup);

    ctx.addCartoonMesh(bGroup, zoneGeos[zone.id](), ctx.paintMat, 0.04);

    // Glowing entrance pad in front of the building
    const pad = new THREE.Mesh(
      new THREE.RingGeometry(1.45, 2.0, 32),
      new THREE.MeshBasicMaterial({ color: 0xffd32a, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
    );
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(0, 0.09, 4.5);
    bGroup.add(pad);
    portalRings.push(pad);

    const padGlow = new THREE.Mesh(
      new THREE.CircleGeometry(1.45, 24),
      new THREE.MeshBasicMaterial({ color: zone.color, transparent: true, opacity: 0.6, depthWrite: false })
    );
    padGlow.rotation.x = -Math.PI / 2;
    padGlow.position.set(0, 0.085, 4.5);
    bGroup.add(padGlow);

    const arrow = ctx.addCartoonMesh(bGroup, arrowGeo, ctx.toonMat(zone.color, zone.color, 0.35), 0.03);
    arrow.position.set(0, 2.2, 4.5);
    arrow.castShadow = false;
    portalArrows.push(arrow);

    const sign = createSignSprite(`${zone.emoji} ${zone.title}`, '#1f164d', zone.cssColor);
    sign.position.set(0, signHeights[zone.id], 0);
    bGroup.add(sign);
  });

  // ===================== SKYLINE LANDMARKS =====================
  const decoLandmarks: Array<{ x: number; z: number; label: string; geo: () => THREE.BufferGeometry; signY: number }> = [
    { x: 0, z: -31, label: '🏫 Trường Học', geo: schoolGeo, signY: 8.9 },
    { x: -31, z: 0, label: '🌾 Nông Trại', geo: farmGeo, signY: 6.6 },
    { x: 31, z: 0, label: '🏥 Bệnh Viện', geo: hospitalGeo, signY: 7.2 },
    { x: 0, z: 31, label: '🚀 Trạm Vũ Trụ', geo: spaceStationGeo, signY: 7.6 },
  ];
  decoLandmarks.forEach((dl) => {
    const g = new THREE.Group();
    g.position.set(dl.x, 0, dl.z);
    g.rotation.y = Math.atan2(-dl.x, -dl.z);
    ctx.addCartoonMesh(g, dl.geo(), ctx.paintMat, 0.04);
    const s = createSignSprite(dl.label, '#2c225c', '#ffffff');
    s.scale.set(3.8, 0.95, 1);
    s.position.y = dl.signY;
    g.add(s);
    scene.add(g);
  });

  // ===================== NATURE & STREET FURNITURE =====================
  const tints = [0xffffff, 0xeaffd6, 0xd9ffe9, 0xfff6d0];
  const roundTrees: Placement[] = [
    [-9.2, -2.6], [9.2, -2.6], [-9.2, 3.4], [9.2, 3.4],
    [-3.8, -16], [3.8, -16], [-3.8, 16], [3.8, 16],
    [-18.5, -3], [18.5, -3], [-18.5, 4], [18.5, 4],
    [-7.5, -18.6], [7.5, -18.6], [-7, 19], [7, 19],
  ].map(([x, z], i) => ({ x, z, ry: rnd() * 6, s: 1.0 + rnd() * 0.35, color: tints[i % tints.length] }));
  scatter(ctx, scene, treeGeo('round', 0x3fc46a, 0x7be082), ctx.paintMat, roundTrees, { ink: 0.04 });

  const outerTrees: Placement[] = [];
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 + 0.14;
    // keep the four landmark approaches clear
    if (Math.abs(Math.sin(a * 2)) < 0.3) continue;
    const r = 30 + rnd() * 9;
    outerTrees.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, ry: rnd() * 6, s: 1.3 + rnd() * 0.7, color: tints[i % tints.length] });
  }
  scatter(ctx, scene, treeGeo('pine', 0x2fae6a, 0x63d38a), ctx.paintMat, outerTrees, { ink: 0.04, castShadow: false });

  const bushes: Placement[] = [
    [-6.6, -6.4], [6.6, -6.4], [-6.6, 6.6], [6.6, 6.6],
    [-17.6, -8.2], [-10.2, -15.6], [17.6, -8.2], [10.2, -15.6],
    [-17.6, 8.2], [-10.2, 15.6], [17.6, 8.2], [10.2, 15.6],
    [-1.6, -19.4], [1.6, 19.6],
  ].map(([x, z]) => ({ x, z, ry: rnd() * 6, s: 0.9 + rnd() * 0.5 }));
  scatter(ctx, scene, bushGeo(0x35b862, 0x7be082), ctx.paintMat, bushes, { ink: 0.03, castShadow: false });

  const rocks: Placement[] = [
    [-11.5, 1.2], [11.8, -0.6], [-2.2, -11.5], [-19, 12.5], [19, -12.5],
  ].map(([x, z]) => ({ x, z, ry: rnd() * 6, s: 0.8 + rnd() * 0.6 }));
  scatter(ctx, scene, rockGeo(0xb9b4cf), ctx.paintMat, rocks, { ink: 0.03, castShadow: false });

  const flowers: Placement[] = [];
  for (let i = 0; i < 70; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 8.6 + rnd() * 11.5;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    // not on the diagonal walkways
    const onPath = CITY_ZONES.some((zn) => {
      const dir = Math.atan2(zn.x, zn.z);
      const along = x * Math.sin(dir) + z * Math.cos(dir);
      const across = Math.abs(x * Math.cos(dir) - z * Math.sin(dir));
      return along > 0 && across < 2.2;
    });
    if (onPath) continue;
    flowers.push({ x, z, ry: rnd() * 6, s: 1.2 + rnd() * 0.8 });
  }
  addFlowers(ctx, scene, flowers);

  const lamps: Placement[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    // leave the camera-side (south) edge of the plaza open so nothing hides the hero
    if (Math.sin(a) > 0.8) continue;
    lamps.push({ x: Math.cos(a) * 8.3, z: Math.sin(a) * 8.3 });
  }
  scatter(ctx, scene, lampGeo(), ctx.paintMat, lamps, { ink: 0.03 });

  const benches: Placement[] = [0, 2, 3].map((i) => {
    const a = (i / 4) * Math.PI * 2;
    return { x: Math.cos(a) * 6.2, z: Math.sin(a) * 6.2, ry: -a - Math.PI / 2 };
  });
  scatter(ctx, scene, benchGeo(), ctx.paintMat, benches, { ink: 0.025, castShadow: false });

  addHills(ctx, scene, 62, [0x8fdc7a, 0x76cfa0, 0xa6e58a], 14, 8);
  const clouds = addClouds(ctx, scene, 10, 62, 20);

  // ===================== TRAFFIC ON THE RING ROAD =====================
  const carColors = [0xff5d5d, 0xffd43b, 0x4dd6ff, 0xf783e0];
  const { body: carBodyGeo, trim: carTrimGeo } = carGeos();
  const carBody = new THREE.InstancedMesh(carBodyGeo, ctx.toonMat(0xffffff), carColors.length);
  const carTrim = new THREE.InstancedMesh(carTrimGeo, ctx.paintMat, carColors.length);
  const carInk = new THREE.InstancedMesh(ctx.hullOf(carBodyGeo), ctx.inkMat(0.035), carColors.length);
  const tmpColor = new THREE.Color();
  carColors.forEach((c, i) => carBody.setColorAt(i, tmpColor.setHex(c)));
  carBody.castShadow = true;
  [carBody, carTrim, carInk].forEach((m) => {
    m.frustumCulled = false;
    scene.add(m);
  });
  const cityCars = carColors.map((_, i) => ({
    angle: (i / carColors.length) * Math.PI * 2,
    speed: 0.3 + i * 0.035,
    radius: i % 2 === 0 ? 22.8 : 25.2,
  }));
  const carMatrix = new THREE.Matrix4();
  const carQuat = new THREE.Quaternion();
  const carPos = new THREE.Vector3();
  const carScale = new THREE.Vector3(1, 1, 1);
  const yAxis = new THREE.Vector3(0, 1, 0);

  // ===================== FRIENDLY TOWNSFOLK =====================
  const buddyFactory = createBuddyFactory(ctx);
  const npcs: { group: THREE.Group; phase: number }[] = [];
  const npcSpots = [
    { x: -4.8, z: 4.2, shirt: 0xff6b81, hair: 0x3b2417, girl: true },
    { x: 5.2, z: -3.8, shirt: 0xff9f1a, hair: 0x2d1b12, girl: false },
    { x: -5.5, z: -5.2, shirt: 0x00c2c7, hair: 0x6b3a1e, girl: false },
    { x: 4.6, z: 5.4, shirt: 0xa55eea, hair: 0x4a2a1b, girl: true },
  ];
  npcSpots.forEach((ns, i) => {
    const g = buddyFactory.create({ shirt: ns.shirt, hair: ns.hair, girl: ns.girl });
    g.position.set(ns.x, 0.1, ns.z);
    g.scale.setScalar(1.15);
    scene.add(g);
    npcs.push({ group: g, phase: i * 1.4 });
  });

  // ===================== PLAYER HERO =====================
  const hero = createHeroRig(ctx, options.suitColor, options.capeColor, options.gender ?? 'boy', options.avatar);
  hero.root.position.set(0, 0.1, 5.5);
  hero.root.scale.setScalar(1.2);
  scene.add(hero.root);

  // Input state (Keyboard + Touch Joystick + Auto-Walk target)
  const keys = { up: false, down: false, left: false, right: false };
  let joyX = 0;
  let joyZ = 0;
  let autoWalkTarget: THREE.Vector3 | null = null;
  let lastNearZoneId: WorldZoneId | null = null;

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') { keys.up = true; autoWalkTarget = null; }
    if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') { keys.down = true; autoWalkTarget = null; }
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { keys.left = true; autoWalkTarget = null; }
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') { keys.right = true; autoWalkTarget = null; }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') keys.up = false;
    if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') keys.down = false;
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = false;
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = false;
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  // FPS measurement
  let lastTime = performance.now();
  let fpsCount = 0;
  let fpsStart = lastTime;
  let outfitCheer = 0;

  const camTargetPos = new THREE.Vector3();
  ctx.camera.position.set(0, 9.4, 5.5 + 14.4);

  const animate = (now: number) => {
    if (disposed) return;
    animId = requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    const t = now * 0.001;

    // FPS telemetry
    fpsCount++;
    if (now - fpsStart >= 1000) {
      options.onFps?.(Math.round((fpsCount * 1000) / (now - fpsStart)));
      fpsCount = 0;
      fpsStart = now;
    }

    // Fountain
    fountainStar.rotation.y = t * 1.8;
    fountainStar.position.y = 3.5 + Math.sin(t * 3) * 0.16;
    waterMat.emissiveIntensity = 0.3 + Math.sin(t * 2.4) * 0.08;
    for (let i = 0; i < DROPS; i++) {
      const p = (t * 0.9 + i / DROPS) % 1;
      const a = (i * 2.399) % (Math.PI * 2);
      const r = 0.25 + p * 1.75;
      const y = 2.75 + Math.sin(p * Math.PI) * 0.8 - p * 2.0;
      const s = 0.7 + Math.sin(p * Math.PI) * 0.6;
      dropMatrix.makeScale(s, s, s);
      dropMatrix.setPosition(Math.cos(a) * r, y, Math.sin(a) * r);
      dropMesh.setMatrixAt(i, dropMatrix);
    }
    dropMesh.instanceMatrix.needsUpdate = true;

    // Portals
    portalRings.forEach((pr, idx) => {
      pr.rotation.z = t * 1.2 + idx;
      pr.scale.setScalar(1 + Math.sin(t * 4 + idx) * 0.08);
    });
    portalArrows.forEach((ar, idx) => {
      ar.position.y = 2.3 + Math.sin(t * 3.2 + idx) * 0.28;
      ar.rotation.y = t * 2;
    });

    // Traffic
    cityCars.forEach((c, i) => {
      c.angle += c.speed * dt;
      carPos.set(Math.cos(c.angle) * c.radius, 0.03, Math.sin(c.angle) * c.radius);
      carQuat.setFromAxisAngle(yAxis, -c.angle);
      carMatrix.compose(carPos, carQuat, carScale);
      carBody.setMatrixAt(i, carMatrix);
      carTrim.setMatrixAt(i, carMatrix);
      carInk.setMatrixAt(i, carMatrix);
    });
    carBody.instanceMatrix.needsUpdate = true;
    carTrim.instanceMatrix.needsUpdate = true;
    carInk.instanceMatrix.needsUpdate = true;

    clouds.rotation.y = t * 0.006;

    // Player Movement
    let mvX = (keys.right ? 1 : 0) - (keys.left ? 1 : 0) + joyX;
    let mvZ = (keys.down ? 1 : 0) - (keys.up ? 1 : 0) + joyZ;

    if (autoWalkTarget && Math.hypot(mvX, mvZ) < 0.1) {
      const dx = autoWalkTarget.x - hero.root.position.x;
      const dz = autoWalkTarget.z - hero.root.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.7) {
        mvX = dx / dist;
        mvZ = dz / dist;
      } else {
        autoWalkTarget = null;
      }
    }

    const mag = Math.hypot(mvX, mvZ);
    let animState: HeroAnimState = 'idle';
    if (mag > 0.1) {
      const nx = mvX / Math.max(1, mag);
      const nz = mvZ / Math.max(1, mag);
      const speed = 9.2;
      hero.root.position.x = THREE.MathUtils.clamp(hero.root.position.x + nx * speed * dt, -19.5, 19.5);
      hero.root.position.z = THREE.MathUtils.clamp(hero.root.position.z + nz * speed * dt, -19.5, 19.5);
      // Avoid walking into central fountain
      const fDist = Math.hypot(hero.root.position.x, hero.root.position.z);
      if (fDist < 3.1 && fDist > 0.01) {
        hero.root.position.x = (hero.root.position.x / fDist) * 3.1;
        hero.root.position.z = (hero.root.position.z / fDist) * 3.1;
      }
      // Smoothly turn towards the walking direction
      const targetYaw = Math.atan2(nx, nz);
      let dYaw = targetYaw - hero.root.rotation.y;
      dYaw = Math.atan2(Math.sin(dYaw), Math.cos(dYaw));
      hero.root.rotation.y += dYaw * Math.min(1, dt * 14);
      animState = mag > 0.75 ? 'run' : 'walk';
    } else if (outfitCheer > 0) {
      outfitCheer = Math.max(0, outfitCheer - dt);
      animState = 'celebrate';
    }

    hero.update(t, dt, animState);
    ctx.updateParticles(dt);

    // Townsfolk wave / hop and turn to watch the hero walk by
    npcs.forEach((n) => {
      n.group.position.y = 0.1 + Math.abs(Math.sin(t * 3.5 + n.phase)) * 0.22;
      const dx = hero.root.position.x - n.group.position.x;
      const dz = hero.root.position.z - n.group.position.z;
      const look = Math.atan2(dx, dz) + Math.sin(t * 1.2 + n.phase) * 0.25;
      let d = look - n.group.rotation.y;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      n.group.rotation.y += d * Math.min(1, dt * 3);
    });

    // Check proximity to the 4 playable zones
    let nearest: CityZoneDef | null = null;
    for (const z of CITY_ZONES) {
      const dist = Math.hypot(hero.root.position.x - z.x, hero.root.position.z - z.z);
      if (dist < 7.2) {
        nearest = z;
        break;
      }
    }
    const nearId = nearest?.id ?? null;
    if (nearId !== lastNearZoneId) {
      lastNearZoneId = nearId;
      options.onNearZone(nearest);
    }

    // Smooth 3rd-Person Follow Camera
    camTargetPos.set(hero.root.position.x * 0.85, 9.4, hero.root.position.z + 14.4);
    ctx.camera.position.lerp(camTargetPos, Math.min(1, dt * 4.5));
    ctx.camera.lookAt(hero.root.position.x, 1.6, hero.root.position.z - 2.6);

    // Keep the shadow frustum centred on the hero
    ctx.sun.position.set(hero.root.position.x + 16, 28, hero.root.position.z + 18);
    ctx.sun.target.position.set(hero.root.position.x, 0, hero.root.position.z);

    ctx.renderer.render(scene, ctx.camera);
  };

  animId = requestAnimationFrame(animate);

  return {
    setInputVector: (vx, vz) => {
      joyX = vx;
      joyZ = vz;
      if (Math.hypot(vx, vz) > 0.1) autoWalkTarget = null;
    },
    walkToZone: (zoneId) => {
      const z = CITY_ZONES.find((item) => item.id === zoneId);
      if (!z) return;
      const angle = Math.atan2(-z.x, -z.z);
      autoWalkTarget = new THREE.Vector3(z.x + Math.sin(angle) * 4.5, 0, z.z + Math.cos(angle) * 4.5);
      ctx.spawnBurst(hero.root.position.clone().add(new THREE.Vector3(0, 1, 0)), [0xffd32a, 0x00f2fe], 12, 4);
    },
    setOutfit: (suitColor, capeColor) => {
      hero.setOutfit(suitColor, capeColor);
      outfitCheer = 1.4;
      ctx.spawnBurst(hero.root.position.clone().add(new THREE.Vector3(0, 1.4, 0)), [suitColor, capeColor, 0xffd32a], 24, 5.5);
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
