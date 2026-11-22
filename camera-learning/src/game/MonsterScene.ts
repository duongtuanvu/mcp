import * as THREE from 'three';
import { ELEMENTAL_SKILLS, getWorldForGrade, type SkillId } from './worlds';

export type GameCommand =
  | 'READY'
  | 'CORRECT'
  | 'WRONG'
  | 'ATTACK'
  | 'CHEST'
  | 'RESET'
  | 'SHIELD_ON'
  | 'SHIELD_BREAK';

export interface GameCommandPayload {
  skill?: SkillId;
  superCombo?: boolean;
}

export const GAME_COMMAND = 'monster-math:command';

export function dispatchGameCommand(command: GameCommand, payload?: GameCommandPayload) {
  window.dispatchEvent(new CustomEvent(GAME_COMMAND, { detail: { command, payload } }));
}

interface Particle3D {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  life: number;
  maxLife: number;
  gravity: number;
  scale0: number;
}

interface Shockwave3D {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  maxScale: number;
}

interface FloatingText3D {
  sprite: THREE.Sprite;
  vy: number;
  life: number;
  maxLife: number;
}

interface Projectile3D {
  group: THREE.Group;
  start: THREE.Vector3;
  target: THREE.Vector3;
  arcHeight: number;
  progress: number;
  speed: number;
  trailColors: number[];
  onHit: () => void;
}

// Create a crisp 3-band cel-shading gradient map for cartoon 3D look
function createToonGradientMap(): THREE.DataTexture {
  const colors = new Uint8Array([95, 175, 255]);
  const tex = new THREE.DataTexture(colors, 3, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

// Create a rich painted cartoon Sky Dome texture
function createSkyTexture(topHex: number, midHex: number, bottomHex: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const toCss = (hex: number) => '#' + hex.toString(16).padStart(6, '0');

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, toCss(topHex));
  grad.addColorStop(0.48, toCss(midHex));
  grad.addColorStop(0.82, toCss(bottomHex));
  grad.addColorStop(1.0, toCss(topHex));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Soft glowing aurora / horizon bands
  ctx.globalAlpha = 0.22;
  const rad = ctx.createRadialGradient(256, 265, 20, 256, 265, 220);
  rad.addColorStop(0, '#fff5cc');
  rad.addColorStop(0.5, toCss(bottomHex));
  rad.addColorStop(1, 'transparent');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle cartoon sparkles in upper sky
  ctx.globalAlpha = 0.85;
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 65; i++) {
    const x = (i * 97 + 23) % 512;
    const y = (i * 53 + 11) % 240;
    const r = i % 5 === 0 ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Create a stylized cartoon stone-tile & magic-rune battle arena floor texture
function createArenaFloorTexture(baseHex: number, runeHex: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const toCss = (hex: number) => '#' + hex.toString(16).padStart(6, '0');

  // Base radial stone color
  const grad = ctx.createRadialGradient(256, 256, 30, 256, 256, 256);
  grad.addColorStop(0, toCss(baseHex));
  grad.addColorStop(1, '#1c183c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Concentric stone rings & radial tile grooves
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 4;
  [85, 155, 220].forEach((r) => {
    ctx.beginPath();
    ctx.arc(256, 256, r, 0, Math.PI * 2);
    ctx.stroke();
  });

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(256 + Math.cos(a) * 85, 256 + Math.sin(a) * 85);
    ctx.lineTo(256 + Math.cos(a) * 250, 256 + Math.sin(a) * 250);
    ctx.stroke();
  }

  // Glowing battle center emblem
  ctx.strokeStyle = toCss(runeHex);
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(256, 256, 232, 0, Math.PI * 2);
  ctx.stroke();

  ctx.globalAlpha = 0.65;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(256, 256, 70, 0, Math.PI * 2);
  ctx.stroke();

  // Center star crest
  ctx.fillStyle = toCss(runeHex);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 44 : 18;
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    if (i === 0) ctx.moveTo(256 + Math.cos(a) * r, 256 + Math.sin(a) * r);
    else ctx.lineTo(256 + Math.cos(a) * r, 256 + Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Create a comic-book floating 3D damage / callout sprite
function createCalloutSprite(text: string, fillCss: string, strokeCss = '#1a103b'): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  ctx.font = '900 72px "Baloo 2", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 14;
  ctx.strokeStyle = strokeCss;
  ctx.strokeText(text, 256, 82);
  ctx.fillStyle = fillCss;
  ctx.fillText(text, 256, 82);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(3.4, 1.06, 1);
  return sprite;
}

export function mountGame(parent: HTMLElement, options?: { grade?: number }) {
  let disposed = false;
  let animId = 0;
  const world = getWorldForGrade(options?.grade ?? 3);

  parent.innerHTML = '';

  const width = parent.clientWidth || 1280;
  const height = parent.clientHeight || 720;

  // ===================== SCENE & GRADIENT SKY DOME =====================
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(world.skyColor);
  scene.fog = new THREE.FogExp2(world.fogColor, 0.012);

  const skyMidColor =
    world.grade === 1
      ? 0x6c5ce7
      : world.grade === 2
        ? 0x0984e3
        : world.grade === 3
          ? 0x833471
          : world.grade === 4
            ? 0x2e86de
            : 0x341f97;
  const skyBotColor =
    world.grade === 1
      ? 0xff9ff3
      : world.grade === 2
        ? 0x48dbfb
        : world.grade === 3
          ? 0xff7f50
          : world.grade === 4
            ? 0x7ef9ff
            : 0xff52b9;

  const skyTex = createSkyTexture(world.skyColor, skyMidColor, skyBotColor);
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(90, 28, 20),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false })
  );
  scene.add(skyDome);

  // ===================== DYNAMIC 3/4 ACTION BATTLE CAMERA =====================
  // Over-the-shoulder diagonal RPG camera: Hero in foreground-left, Boss in midground-right!
  const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 220);
  const idleCamPos = new THREE.Vector3(-4.1, 4.15, 10.6);
  const idleLookAt = new THREE.Vector3(0.45, 1.15, -0.4);
  const currentLookAt = idleLookAt.clone();
  const desiredCamPos = idleCamPos.clone();
  const desiredLookAt = idleLookAt.clone();
  camera.position.copy(idleCamPos);
  camera.lookAt(idleLookAt);

  // Renderer
  let renderer: THREE.WebGLRenderer | null = null;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height, false);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.16;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    parent.appendChild(renderer.domElement);
  } catch {
    const fallback = document.createElement('div');
    fallback.style.cssText = 'width:100%;height:100%;background:linear-gradient(180deg,#1a1446,#2e1f6e);';
    parent.appendChild(fallback);
    return () => {
      parent.innerHTML = '';
    };
  }

  // ===================== CEL-SHADING & LIGHTING =====================
  const gradientMap = createToonGradientMap();

  const toonMat = (color: number, emissive = 0x000000, emissiveIntensity = 0) =>
    new THREE.MeshToonMaterial({
      color,
      gradientMap,
      emissive,
      emissiveIntensity,
    });

  const outlineMat = new THREE.MeshBasicMaterial({ color: 0x160e33, side: THREE.BackSide });

  // Helper to add a crisp cartoon ink outline around key character meshes
  const addCartoonMesh = (
    parentGroup: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    outlineScale = 1.07
  ) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (outlineScale > 1) {
      const outline = new THREE.Mesh(geo, outlineMat);
      outline.scale.setScalar(outlineScale);
      mesh.add(outline);
    }
    parentGroup.add(mesh);
    return mesh;
  };

  const hemiLight = new THREE.HemisphereLight(0xeef6ff, world.fogColor, 1.55);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff6dd, 2.35);
  sunLight.position.set(8, 15, 10);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 1024;
  sunLight.shadow.mapSize.height = 1024;
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = 42;
  const sd = 11;
  sunLight.shadow.camera.left = -sd;
  sunLight.shadow.camera.right = sd;
  sunLight.shadow.camera.top = sd;
  sunLight.shadow.camera.bottom = -sd;
  sunLight.shadow.bias = -0.001;
  scene.add(sunLight);

  const heroRim = new THREE.PointLight(0x00f2fe, 2.8, 12);
  heroRim.position.set(-4.0, 3.2, 4.0);
  scene.add(heroRim);

  const bossRim = new THREE.PointLight(world.bossAccent, 3.0, 14);
  bossRim.position.set(4.0, 4.2, -1.5);
  scene.add(bossRim);

  const flashLight = new THREE.PointLight(0xffe680, 0, 24);
  flashLight.position.set(1.5, 3.5, 1.5);
  scene.add(flashLight);

  // ===================== LUSH 3D CARTOON BATTLE ISLAND & ARCHIPELAGO =====================
  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  const islandGroup = new THREE.Group();
  islandGroup.position.set(0, -0.35, 0);
  worldGroup.add(islandGroup);

  // Layered lush outer grass / meadow rim
  const outerRim = new THREE.Mesh(
    new THREE.CylinderGeometry(8.2, 7.5, 0.85, 36),
    toonMat(world.grassColor)
  );
  outerRim.position.y = 0.72;
  outerRim.receiveShadow = true;
  islandGroup.add(outerRim);

  // Textured Stone-Rune Battle Arena Floor
  const arenaTex = createArenaFloorTexture(world.arenaColor, world.runeColor);
  const arenaTopMat = new THREE.MeshStandardMaterial({
    map: arenaTex,
    roughness: 0.55,
    metalness: 0.12,
  });
  const arenaSideMat = toonMat(0x2c2459);
  const arenaMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(6.35, 6.65, 0.35, 40),
    [arenaSideMat, arenaTopMat, arenaSideMat]
  );
  arenaMesh.position.y = 1.24;
  arenaMesh.receiveShadow = true;
  islandGroup.add(arenaMesh);

  // Beveled Golden Arena Border Ring
  const borderRing = new THREE.Mesh(
    new THREE.TorusGeometry(6.42, 0.14, 10, 48),
    toonMat(0xffd32a, 0xffa801, 0.25)
  );
  borderRing.rotation.x = Math.PI / 2;
  borderRing.position.y = 1.38;
  islandGroup.add(borderRing);

  // Sculpted Floating Island Rock Underside + Hanging Crystals
  const rockMain = new THREE.Mesh(
    new THREE.ConeGeometry(7.5, 5.4, 11),
    toonMat(world.rockColor)
  );
  rockMain.rotation.x = Math.PI;
  rockMain.position.y = -2.2;
  islandGroup.add(rockMain);

  // 4 Stone Battle Pillars with Glowing Magic Torches around the back of the arena!
  const torchFlames: THREE.Mesh[] = [];
  const pillarAngles = [-2.55, -1.9, -1.25, -0.6];
  pillarAngles.forEach((ang) => {
    const px = Math.cos(ang) * 6.95;
    const pz = Math.sin(ang) * 6.95;
    const pillar = new THREE.Group();
    pillar.position.set(px, 1.15, pz);

    const col = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.36, 2.2, 8),
      toonMat(0x52488a)
    );
    col.position.y = 1.1;
    col.castShadow = true;
    pillar.add(col);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.22, 0.75), toonMat(0xffd32a));
    cap.position.y = 2.25;
    pillar.add(cap);

    const flame = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.32, 0),
      new THREE.MeshBasicMaterial({ color: world.runeColor })
    );
    flame.position.y = 2.75;
    pillar.add(flame);
    torchFlames.push(flame);

    islandGroup.add(pillar);
  });

  // Epic Background Landmark on the Far Edge (Cartoon Castle / Crystal Gate / Volcano Arch)
  const landmarkGroup = new THREE.Group();
  landmarkGroup.position.set(0.6, 1.15, -7.2);
  islandGroup.add(landmarkGroup);

  const archLeft = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.72, 4.4, 8), toonMat(0x4a3d80));
  archLeft.position.set(-2.3, 2.2, 0);
  const archRight = archLeft.clone();
  archRight.position.set(2.3, 2.2, 0);
  const archRoofL = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.6, 8), toonMat(world.bossAccent));
  archRoofL.position.set(-2.3, 5.1, 0);
  const archRoofR = archRoofL.clone();
  archRoofR.position.set(2.3, 5.1, 0);
  const archBridge = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.65, 0.8), toonMat(0x6353a3));
  archBridge.position.set(0, 3.85, 0);
  const archGem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.65, 0),
    toonMat(world.runeColor, world.runeColor, 0.85)
  );
  archGem.position.set(0, 4.75, 0.2);
  landmarkGroup.add(archLeft, archRight, archRoofL, archRoofR, archBridge, archGem);

  // Cute Stylized Cartoon Trees, Bushes & Glowing Mushrooms around Arena Rim
  const makeCartoonTree = (x: number, z: number, scale: number, crownColor: number) => {
    const tree = new THREE.Group();
    tree.position.set(x, 1.15, z);
    tree.scale.setScalar(scale);
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.3, 1.1, 8),
      toonMat(world.grade === 4 ? 0x74b9ff : 0x9c5a3c)
    );
    trunk.position.y = 0.55;
    trunk.castShadow = true;
    tree.add(trunk);

    if (world.grade === 4) {
      const c1 = new THREE.Mesh(new THREE.ConeGeometry(0.85, 1.25, 7), toonMat(crownColor));
      c1.position.y = 1.35;
      const c2 = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.0, 7), toonMat(0xffffff));
      c2.position.y = 1.95;
      tree.add(c1, c2);
    } else {
      const c1 = new THREE.Mesh(new THREE.SphereGeometry(0.75, 14, 14), toonMat(crownColor));
      c1.position.set(0, 1.45, 0);
      c1.castShadow = true;
      const c2 = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 14), toonMat(crownColor));
      c2.position.set(0.38, 1.85, 0.15);
      const c3 = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 12), toonMat(world.crystalColors[0]));
      c3.position.set(-0.35, 1.72, -0.1);
      tree.add(c1, c2, c3);
    }
    islandGroup.add(tree);
  };

  makeCartoonTree(-6.1, -3.6, 1.15, world.treeColor);
  makeCartoonTree(6.2, -3.5, 1.1, world.treeColor);
  makeCartoonTree(-7.1, 0.4, 0.9, world.crystalColors[1]);
  makeCartoonTree(7.1, 0.8, 0.95, world.crystalColors[2]);

  // Glowing Cute Mushrooms along foreground/sides
  const mushroomSpots = [
    [-5.8, 2.2, 0.7],
    [-5.2, 2.8, 0.5],
    [5.9, 2.1, 0.75],
    [5.1, -4.6, 0.65],
  ];
  mushroomSpots.forEach(([mx, mz, ms], idx) => {
    const mush = new THREE.Group();
    mush.position.set(mx, 1.15, mz);
    mush.scale.setScalar(ms);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.4, 8), toonMat(0xfff5e6));
    stem.position.y = 0.2;
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
      toonMat(world.crystalColors[idx % 4], world.crystalColors[idx % 4], 0.35)
    );
    cap.position.y = 0.38;
    mush.add(stem, cap);
    islandGroup.add(mush);
  });

  // Distant Floating Sky Islands with Waterfalls / Energy Falls for deep 3D perspective!
  const distantIslands: THREE.Group[] = [];
  const bgIslandConfigs = [
    { x: -13.5, y: 2.8, z: -15.5, s: 1.15 },
    { x: 14.2, y: 3.6, z: -17.0, s: 1.3 },
    { x: 0.5, y: 6.4, z: -24.0, s: 1.45 },
  ];
  bgIslandConfigs.forEach((cfg, idx) => {
    const di = new THREE.Group();
    di.position.set(cfg.x, cfg.y, cfg.z);
    di.scale.setScalar(cfg.s);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.2, 0.65, 14), toonMat(world.grassColor));
    const bot = new THREE.Mesh(new THREE.ConeGeometry(2.3, 3.2, 8), toonMat(world.rockColor));
    bot.rotation.x = Math.PI;
    bot.position.y = -1.9;
    const fall = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.16, 7.5, 8),
      new THREE.MeshBasicMaterial({
        color: world.runeColor,
        transparent: true,
        opacity: 0.52,
      })
    );
    fall.position.set(0.6, -3.5, 1.8);
    const miniTree = new THREE.Mesh(
      new THREE.SphereGeometry(0.85, 10, 10),
      toonMat(world.crystalColors[idx % 4])
    );
    miniTree.position.set(-0.6, 1.0, -0.3);
    di.add(top, bot, fall, miniTree);
    scene.add(di);
    distantIslands.push(di);
  });

  // Ringed Planet & Fluffy Cartoon Clouds
  const planetGroup = new THREE.Group();
  planetGroup.position.set(11.5, 9.2, -24);
  scene.add(planetGroup);

  const planetMesh = new THREE.Mesh(
    new THREE.SphereGeometry(2.3, 24, 24),
    toonMat(world.planetColor, world.planetColor, 0.3)
  );
  const planetRing = new THREE.Mesh(
    new THREE.TorusGeometry(3.5, 0.22, 10, 42),
    toonMat(0xffeaa7, 0xfdcb6e, 0.35)
  );
  planetRing.rotation.x = Math.PI * 0.35;
  planetRing.rotation.y = -Math.PI * 0.18;
  planetGroup.add(planetMesh, planetRing);

  const clouds: THREE.Group[] = [];
  const makeCloud = (x: number, y: number, z: number, scale: number) => {
    const cloud = new THREE.Group();
    cloud.position.set(x, y, z);
    cloud.scale.setScalar(scale);
    const mat = toonMat(0xf5f2ff, 0xffffff, 0.15);
    [
      [0, 0, 0, 1.05],
      [-0.85, -0.18, 0.12, 0.72],
      [0.85, -0.14, 0.06, 0.78],
      [0.32, 0.42, -0.1, 0.65],
    ].forEach(([px, py, pz, r]) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 12), mat);
      m.position.set(px, py, pz);
      cloud.add(m);
    });
    scene.add(cloud);
    clouds.push(cloud);
  };
  makeCloud(-10.5, 7.8, -16, 1.35);
  makeCloud(3.5, 9.2, -20, 1.25);
  makeCloud(-3.2, 6.6, -14, 0.9);

  // Ambient Floating Fireflies / Magic Motes drifting across the arena
  const ambientMotes: { mesh: THREE.Mesh; baseX: number; baseY: number; baseZ: number; phase: number }[] = [];
  const moteGeo = new THREE.OctahedronGeometry(0.09, 0);
  for (let i = 0; i < 28; i++) {
    const m = new THREE.Mesh(
      moteGeo,
      new THREE.MeshBasicMaterial({ color: world.crystalColors[i % 4] })
    );
    const bx = ((i * 29) % 14) - 7;
    const by = 1.5 + ((i * 17) % 5);
    const bz = ((i * 23) % 10) - 5;
    m.position.set(bx, by, bz);
    scene.add(m);
    ambientMotes.push({ mesh: m, baseX: bx, baseY: by, baseZ: bz, phase: i * 0.7 });
  }

  // ===================== 3D CARTOON HERO (FOREGROUND-LEFT, FACING BOSS) =====================
  const heroHome = new THREE.Vector3(-2.35, 1.04, 2.25);
  const bossHome = new THREE.Vector3(2.35, 1.04, -2.05);
  const heroToBossAngle = Math.atan2(bossHome.x - heroHome.x, bossHome.z - heroHome.z);
  const bossToHeroAngle = Math.atan2(heroHome.x - bossHome.x, heroHome.z - bossHome.z);

  const heroGroup = new THREE.Group();
  heroGroup.position.copy(heroHome);
  heroGroup.rotation.y = heroToBossAngle;
  scene.add(heroGroup);

  const heroBaseRing = new THREE.Mesh(
    new THREE.RingGeometry(0.9, 1.15, 32),
    new THREE.MeshBasicMaterial({ color: 0x00f2fe, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
  );
  heroBaseRing.rotation.x = -Math.PI / 2;
  heroBaseRing.position.y = 0.04;
  heroGroup.add(heroBaseRing);

  // Power Charge Pillar Aura (lights up on CORRECT)
  const heroChargePillar = new THREE.Mesh(
    new THREE.CylinderGeometry(1.15, 1.25, 3.8, 20, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xffd32a,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
    })
  );
  heroChargePillar.position.y = 1.9;
  heroGroup.add(heroChargePillar);

  // Magic Shield Bubble
  const heroShieldBubble = new THREE.Mesh(
    new THREE.SphereGeometry(1.6, 22, 22),
    new THREE.MeshStandardMaterial({
      color: 0x00f2fe,
      emissive: 0x00f2fe,
      emissiveIntensity: 0.5,
      transparent: true,
      opacity: 0.26,
      roughness: 0.1,
    })
  );
  heroShieldBubble.position.y = 1.38;
  heroShieldBubble.visible = false;
  heroGroup.add(heroShieldBubble);

  const heroBodyPivot = new THREE.Group();
  heroGroup.add(heroBodyPivot);

  // Boots (animated when dashing!)
  const bootGeo = new THREE.CapsuleGeometry(0.22, 0.25, 8, 12);
  const leftBoot = addCartoonMesh(heroBodyPivot, bootGeo, toonMat(0xff4757), 1.08);
  leftBoot.rotation.x = Math.PI / 2;
  leftBoot.position.set(-0.32, 0.22, 0.12);
  const rightBoot = addCartoonMesh(heroBodyPivot, bootGeo, toonMat(0xff4757), 1.08);
  rightBoot.rotation.x = Math.PI / 2;
  rightBoot.position.set(0.32, 0.22, 0.12);

  // Armored Torso with Ink Outline
  const torsoMesh = addCartoonMesh(
    heroBodyPivot,
    new THREE.CylinderGeometry(0.52, 0.62, 1.15, 18),
    toonMat(0x3742fa, 0x1e3799, 0.15),
    1.07
  );
  torsoMesh.position.y = 0.88;

  const beltMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62, 0.64, 0.18, 18),
    toonMat(0xffa502, 0xff9f1a, 0.2)
  );
  beltMesh.position.y = 0.56;
  heroBodyPivot.add(beltMesh);

  const chestStar = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.24, 0),
    toonMat(0xffeaa7, 0xffd32a, 0.7)
  );
  chestStar.position.set(0, 0.96, 0.55);
  chestStar.scale.set(1, 1, 0.45);
  heroBodyPivot.add(chestStar);

  // Flowing Superhero Cape (very visible from 3/4 over-the-shoulder angle!)
  const capeMesh = addCartoonMesh(
    heroBodyPivot,
    new THREE.ConeGeometry(0.88, 1.6, 12),
    toonMat(0xff4757, 0xc0392b, 0.15),
    1.05
  );
  capeMesh.position.set(0, 0.85, -0.48);
  capeMesh.rotation.x = 0.42;
  capeMesh.scale.set(1, 1, 0.3);

  // Chibi Head + Helmet
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.92, 0);
  heroBodyPivot.add(headGroup);

  addCartoonMesh(headGroup, new THREE.SphereGeometry(0.68, 22, 22), toonMat(0xffdab9), 1.06);

  const helmetMesh = addCartoonMesh(
    headGroup,
    new THREE.SphereGeometry(0.74, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.58),
    toonMat(0x1e90ff, 0x0984e3, 0.15),
    1.05
  );
  helmetMesh.rotation.x = -0.22;

  const crestMesh = addCartoonMesh(
    headGroup,
    new THREE.ConeGeometry(0.24, 0.58, 4),
    toonMat(0xffd32a, 0xffa801, 0.4),
    1.08
  );
  crestMesh.position.set(0, 0.66, 0.48);
  crestMesh.rotation.x = 0.35;

  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1e272e });
  const shineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const heroLeftEye = new THREE.Group();
  heroLeftEye.position.set(-0.24, 0.02, 0.62);
  const lIris = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 12), eyeMat);
  lIris.scale.set(1, 1.25, 0.5);
  const lShine = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), shineMat);
  lShine.position.set(-0.03, 0.05, 0.05);
  heroLeftEye.add(lIris, lShine);
  const heroRightEye = heroLeftEye.clone();
  heroRightEye.position.set(0.24, 0.02, 0.62);
  headGroup.add(heroLeftEye, heroRightEye);

  // Hero Left Arm (with Hero Shield Crest) & Right Arm (holding Glowing Magic Star Wand/Sword!)
  const leftArm = addCartoonMesh(
    heroBodyPivot,
    new THREE.CapsuleGeometry(0.16, 0.45, 8, 12),
    toonMat(0x3742fa),
    1.08
  );
  leftArm.position.set(-0.72, 0.98, 0.12);
  leftArm.rotation.z = 0.45;

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.68, 1.08, 0.18);
  heroBodyPivot.add(rightArmPivot);

  const rightArm = addCartoonMesh(
    rightArmPivot,
    new THREE.CapsuleGeometry(0.17, 0.48, 8, 12),
    toonMat(0x3742fa),
    1.08
  );
  rightArm.position.set(0.15, -0.05, 0.22);
  rightArm.rotation.x = Math.PI * 0.35;
  rightArm.rotation.z = -0.35;

  // Glowing 3D Magic Star Scepter + Orbiting Energy Orb in Hero's Hand
  const wandGroup = new THREE.Group();
  wandGroup.position.set(0.28, 0.12, 0.62);
  wandGroup.rotation.x = 0.5;
  rightArmPivot.add(wandGroup);

  const wandHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.15, 8), toonMat(0xffd32a));
  wandHandle.position.y = 0.35;
  const wandStar = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.28, 0),
    toonMat(0x00f2fe, 0x00f2fe, 1.0)
  );
  wandStar.position.y = 1.0;
  const wandHalo = new THREE.Mesh(
    new THREE.TorusGeometry(0.42, 0.04, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0xffeaa7 })
  );
  wandHalo.position.y = 1.0;
  wandGroup.add(wandHandle, wandStar, wandHalo);

  // Cute Floating 3D Fairy Star Companion
  const starPetGroup = new THREE.Group();
  starPetGroup.position.set(-1.15, 2.55, 0.1);
  heroGroup.add(starPetGroup);

  const petBody = addCartoonMesh(
    starPetGroup,
    new THREE.OctahedronGeometry(0.27, 0),
    toonMat(0xffd32a, 0xffd32a, 0.7),
    1.1
  );
  const petWingL = new THREE.Mesh(
    new THREE.ConeGeometry(0.15, 0.38, 4),
    toonMat(0xffffff, 0x7ef9ff, 0.5)
  );
  petWingL.position.set(-0.28, 0.05, -0.05);
  petWingL.rotation.z = Math.PI * 0.45;
  const petWingR = petWingL.clone();
  petWingR.position.set(0.28, 0.05, -0.05);
  petWingR.rotation.z = -Math.PI * 0.45;
  starPetGroup.add(petWingL, petWingR);

  // ===================== WORLD-SPECIFIC 3D BOSS MONSTER (MIDGROUND-RIGHT) =====================
  const bossGroup = new THREE.Group();
  bossGroup.position.copy(bossHome);
  bossGroup.rotation.y = bossToHeroAngle;
  scene.add(bossGroup);

  const bossBaseRing = new THREE.Mesh(
    new THREE.RingGeometry(1.4, 1.72, 36),
    new THREE.MeshBasicMaterial({ color: world.bossAccent, side: THREE.DoubleSide, transparent: true, opacity: 0.8 })
  );
  bossBaseRing.rotation.x = -Math.PI / 2;
  bossBaseRing.position.y = 0.04;
  bossGroup.add(bossBaseRing);

  const bossBodyPivot = new THREE.Group();
  bossGroup.add(bossBodyPivot);

  const bossMainMat = toonMat(world.bossPrimary, world.bossPrimary, 0.18);
  const bossSubMat = toonMat(world.bossSecondary, world.bossSecondary, 0.16);
  const bossAccentMat = toonMat(world.bossAccent, world.bossAccent, 0.35);

  // Boss Feet or Animated Tentacles
  const bossTentacles: THREE.Mesh[] = [];
  if (world.bossStyle === 'octo') {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const tent = addCartoonMesh(bossBodyPivot, new THREE.CapsuleGeometry(0.22, 0.72, 6, 10), bossMainMat, 1.08);
      tent.position.set(Math.cos(a) * 1.05, 0.38, Math.sin(a) * 1.05);
      tent.rotation.z = -Math.cos(a) * 0.65;
      tent.rotation.x = Math.sin(a) * 0.65;
      bossTentacles.push(tent);
    }
  } else {
    const bossFootGeo = new THREE.SphereGeometry(0.48, 14, 14);
    const bossLeftFoot = addCartoonMesh(bossBodyPivot, bossFootGeo, bossMainMat, 1.07);
    bossLeftFoot.scale.set(1.1, 0.6, 1.35);
    bossLeftFoot.position.set(-0.74, 0.26, 0.22);
    const bossRightFoot = addCartoonMesh(bossBodyPivot, bossFootGeo, bossMainMat, 1.07);
    bossRightFoot.scale.set(1.1, 0.6, 1.35);
    bossRightFoot.position.set(0.74, 0.26, 0.22);
  }

  // Boss Torso with Cartoon Ink Outline (Slightly larger for epic boss presence!)
  const bossTorsoGeo =
    world.bossStyle === 'golem'
      ? new THREE.IcosahedronGeometry(1.55, 0)
      : new THREE.SphereGeometry(1.52, 26, 26);
  const bossTorso = addCartoonMesh(bossBodyPivot, bossTorsoGeo, bossMainMat, 1.055);
  bossTorso.scale.set(1.06, world.bossStyle === 'slime' ? 0.96 : 1.14, 0.98);
  bossTorso.position.y = 1.62;

  const bossBelly = new THREE.Mesh(new THREE.SphereGeometry(1.04, 20, 20), bossSubMat);
  bossBelly.scale.set(1.0, 0.92, 0.55);
  bossBelly.position.set(0, 1.4, 1.06);
  bossBodyPivot.add(bossBelly);

  // Boss Arms / Claws waving menacingly
  const bossArmL = addCartoonMesh(bossBodyPivot, new THREE.CapsuleGeometry(0.24, 0.65, 6, 10), bossMainMat, 1.08);
  bossArmL.position.set(-1.55, 1.55, 0.55);
  bossArmL.rotation.z = 0.55;
  bossArmL.rotation.x = -0.45;
  const bossArmR = addCartoonMesh(bossBodyPivot, new THREE.CapsuleGeometry(0.24, 0.65, 6, 10), bossMainMat, 1.08);
  bossArmR.position.set(1.55, 1.55, 0.55);
  bossArmR.rotation.z = -0.55;
  bossArmR.rotation.x = -0.45;

  // Boss Crown / Cosmic Halo
  const crownGroup = new THREE.Group();
  crownGroup.position.set(0, 3.25, 0);
  bossBodyPivot.add(crownGroup);

  if (world.bossStyle === 'cosmic') {
    const cosmicHalo = addCartoonMesh(crownGroup, new THREE.TorusGeometry(0.95, 0.11, 10, 32), bossAccentMat, 1.08);
    cosmicHalo.rotation.x = Math.PI * 0.42;
  } else {
    addCartoonMesh(crownGroup, new THREE.CylinderGeometry(0.62, 0.5, 0.46, 7), bossAccentMat, 1.08);
    const crownGem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.2, 0),
      toonMat(0xff3838, 0xff3838, 0.85)
    );
    crownGem.position.set(0, 0.06, 0.52);
    crownGroup.add(crownGem);
  }

  // Boss Horns
  const hornMat = toonMat(0xffeaa7);
  [-1, 1].forEach((side) => {
    const horn = addCartoonMesh(
      bossBodyPivot,
      new THREE.ConeGeometry(0.26, world.bossStyle === 'dragon' ? 1.28 : 0.92, 10),
      hornMat,
      1.08
    );
    horn.position.set(side * 0.96, 2.95, 0.12);
    horn.rotation.z = -side * 0.52;
    horn.rotation.x = 0.2;
  });

  // Flapping Wings / Floating Crystal Shoulders
  const wingGeo =
    world.bossStyle === 'golem'
      ? new THREE.OctahedronGeometry(0.76, 0)
      : new THREE.ConeGeometry(0.84, world.bossStyle === 'dragon' ? 2.25 : 1.7, 5);
  const leftWing = addCartoonMesh(bossBodyPivot, wingGeo, bossSubMat, 1.06);
  leftWing.position.set(-1.68, 2.05, -0.25);
  leftWing.rotation.z = Math.PI * 0.6;
  leftWing.scale.set(1, 1, 0.28);
  const rightWing = addCartoonMesh(bossBodyPivot, wingGeo, bossSubMat, 1.06);
  rightWing.position.set(1.68, 2.05, -0.25);
  rightWing.rotation.z = -Math.PI * 0.6;
  rightWing.scale.set(1, 1, 0.28);

  // Expressive Googly Boss Eyes
  const whiteEyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x1e272e });
  [-1, 1].forEach((side) => {
    const eyeGrp = new THREE.Group();
    eyeGrp.position.set(side * 0.56, 2.18, 1.28);
    const eyeball = new THREE.Mesh(new THREE.SphereGeometry(0.38, 16, 16), whiteEyeMat);
    eyeball.scale.set(1, 1.15, 0.65);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 12), pupilMat);
    pupil.position.set(-side * 0.05, -0.02, 0.22);
    const highlight = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), shineMat);
    highlight.position.set(-side * 0.1, 0.09, 0.34);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.15, 0.2), toonMat(0x1f1942));
    brow.position.set(0, 0.38, 0.16);
    brow.rotation.z = -side * 0.28;
    eyeGrp.add(eyeball, pupil, highlight, brow);
    bossBodyPivot.add(eyeGrp);
  });

  // Mouth & Fangs
  const mouthMesh = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), toonMat(0x2c0735));
  mouthMesh.scale.set(1.3, 0.65, 0.45);
  mouthMesh.position.set(0, 1.52, 1.38);
  bossBodyPivot.add(mouthMesh);

  const fangGeo = new THREE.ConeGeometry(0.1, 0.26, 8);
  const fang1 = new THREE.Mesh(fangGeo, whiteEyeMat);
  fang1.rotation.x = Math.PI;
  fang1.position.set(-0.26, 1.66, 1.5);
  const fang2 = fang1.clone();
  fang2.position.set(0.26, 1.66, 1.5);
  bossBodyPivot.add(fang1, fang2);

  // 5 Floating 3D HP Crystal Orbs orbiting above Boss
  const hpOrbsGroup = new THREE.Group();
  hpOrbsGroup.position.set(0, 4.05, 0.4);
  bossGroup.add(hpOrbsGroup);

  const hpOrbs: THREE.Mesh[] = [];
  const hpOrbGeo = new THREE.OctahedronGeometry(0.24, 0);
  for (let i = 0; i < 5; i++) {
    const orb = addCartoonMesh(hpOrbsGroup, hpOrbGeo, toonMat(0xff4757, 0xff4757, 0.8), 1.1);
    orb.position.set((i - 2) * 0.6, 0, 0);
    hpOrbs.push(orb);
  }

  // ===================== 3D GOLDEN TREASURE CHEST =====================
  const chestGroup = new THREE.Group();
  chestGroup.position.copy(bossHome);
  chestGroup.rotation.y = bossToHeroAngle;
  chestGroup.visible = false;
  scene.add(chestGroup);

  const chestAura = new THREE.Mesh(
    new THREE.RingGeometry(1.2, 1.62, 36),
    new THREE.MeshBasicMaterial({ color: 0xffd32a, side: THREE.DoubleSide, transparent: true, opacity: 0.88 })
  );
  chestAura.rotation.x = -Math.PI / 2;
  chestAura.position.y = 0.05;
  chestGroup.add(chestAura);

  const woodMat = toonMat(0xb33939);
  const goldMat = toonMat(0xffd32a, 0xffa801, 0.35);

  const chestBase = addCartoonMesh(chestGroup, new THREE.BoxGeometry(1.9, 1.02, 1.35), woodMat, 1.05);
  chestBase.position.y = 0.56;

  const chestGoldTrim = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.2, 1.41), goldMat);
  chestGoldTrim.position.y = 0.98;
  chestGroup.add(chestGoldTrim);

  const chestLidPivot = new THREE.Group();
  chestLidPivot.position.set(0, 1.05, -0.65);
  chestGroup.add(chestLidPivot);

  const chestLidMesh = addCartoonMesh(
    chestLidPivot,
    new THREE.CylinderGeometry(0.68, 0.68, 1.92, 16, 1, false, 0, Math.PI),
    woodMat,
    1.05
  );
  chestLidMesh.rotation.z = Math.PI / 2;
  chestLidMesh.position.set(0, 0, 0.65);

  const chestLock = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.46, 0.2), goldMat);
  chestLock.position.set(0, -0.05, 1.34);
  chestLidPivot.add(chestLock);

  // ===================== PARTICLES, SHOCKWAVES, FLOATING TEXT & PROJECTILES =====================
  const particles: Particle3D[] = [];
  const shockwaves: Shockwave3D[] = [];
  const floatingTexts: FloatingText3D[] = [];
  const projectiles: Projectile3D[] = [];

  const particleGeos = [
    new THREE.OctahedronGeometry(0.18, 0),
    new THREE.SphereGeometry(0.15, 10, 10),
    new THREE.BoxGeometry(0.2, 0.2, 0.2),
    new THREE.CylinderGeometry(0.2, 0.2, 0.07, 14),
  ];

  const spawnFloatingText = (text: string, pos: THREE.Vector3, fillCss: string) => {
    const sprite = createCalloutSprite(text, fillCss);
    sprite.position.copy(pos);
    scene.add(sprite);
    floatingTexts.push({ sprite, vy: 2.3, life: 0, maxLife: 1.05 });
  };

  const spawnShockwave3D = (pos: THREE.Vector3, color: number, maxScale = 4.2) => {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.6, 0.09, 10, 32),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 })
    );
    ring.position.copy(pos);
    ring.lookAt(camera.position);
    scene.add(ring);
    shockwaves.push({ mesh: ring, life: 0, maxLife: 0.48, maxScale });
  };

  const spawnBurst3D = (
    pos: THREE.Vector3,
    colors: number[],
    count = 24,
    speed = 5.5,
    gravity = 9.5,
    coinMode = false
  ) => {
    for (let i = 0; i < count; i++) {
      const color = colors[i % colors.length];
      const geo = coinMode ? particleGeos[3] : particleGeos[i % 3];
      const mat = new THREE.MeshBasicMaterial({ color });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(pos);
      const scale0 = 0.72 + Math.random() * 0.85;
      mesh.scale.setScalar(scale0);
      scene.add(mesh);

      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.45;
      const elevation = (Math.random() - 0.15) * Math.PI * 0.72;
      const spd = speed * (0.55 + Math.random() * 0.75);
      particles.push({
        mesh,
        vx: Math.cos(angle) * Math.cos(elevation) * spd,
        vy: Math.abs(Math.sin(elevation) * spd) + (coinMode ? 4.4 : 2.0),
        vz: Math.sin(angle) * Math.cos(elevation) * spd,
        rotX: (Math.random() - 0.5) * 12,
        rotY: (Math.random() - 0.5) * 12,
        rotZ: (Math.random() - 0.5) * 12,
        life: 0,
        maxLife: 0.65 + Math.random() * 0.55,
        gravity,
        scale0,
      });
    }
  };

  // ===================== BATTLE STATE & CINEMATIC CAMERA MODES =====================
  type CamMode = 'idle' | 'heroCharge' | 'attackTrack' | 'bossImpact' | 'bossCounter' | 'chest';
  let camMode: CamMode = 'idle';
  let camModeTimer = 0;

  let monsterHP = 5;
  let shakeTime = 0;
  let shakeIntensity = 0;
  let hitstopTime = 0;
  let heroJumpTime = 0;
  let heroDashTime = 0;
  let heroHurtTime = 0;
  let bossHitTime = 0;
  let bossCounterTime = 0;
  let bossDefeated = false;
  let chestOpenTarget = 0;
  let chestFountainTimer = 0;
  let aspectZoomFactor = 1;

  const updateHpOrbs = () => {
    hpOrbs.forEach((orb, idx) => {
      orb.visible = idx < monsterHP;
    });
  };

  // ===================== GAME COMMAND HANDLER =====================
  const handleCommand = (action: GameCommand, payload?: GameCommandPayload) => {
    if (action === 'READY' || action === 'RESET') {
      monsterHP = 5;
      bossDefeated = false;
      bossGroup.visible = true;
      bossGroup.scale.setScalar(1);
      bossGroup.position.copy(bossHome);
      chestGroup.visible = false;
      chestLidPivot.rotation.x = 0;
      chestOpenTarget = 0;
      chestFountainTimer = 0;
      heroShieldBubble.visible = false;
      camMode = 'idle';
      camModeTimer = 0;
      updateHpOrbs();
      return;
    }

    if (action === 'SHIELD_ON') {
      heroShieldBubble.visible = true;
      spawnBurst3D(heroHome.clone().add(new THREE.Vector3(0, 1.5, 0)), [0x00f2fe, 0xffffff], 22, 4.2);
      spawnFloatingText('🛡️ KHIÊN BẬT!', heroHome.clone().add(new THREE.Vector3(0, 3.1, 0)), '#7ef9ff');
      return;
    }

    if (action === 'SHIELD_BREAK') {
      // Boss fires counter-attack, Hero's Shield blocks it!
      bossCounterTime = 0.5;
      camMode = 'bossCounter';
      camModeTimer = 0.9;
      const start = bossHome.clone().add(new THREE.Vector3(-0.3, 1.8, 0.5));
      const target = heroHome.clone().add(new THREE.Vector3(0, 1.4, 0));
      const slimeGroup = new THREE.Group();
      slimeGroup.position.copy(start);
      slimeGroup.add(
        new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 12), toonMat(0xff4757, 0xff4757, 0.8))
      );
      scene.add(slimeGroup);
      projectiles.push({
        group: slimeGroup,
        start,
        target,
        arcHeight: 1.2,
        progress: 0,
        speed: 3.6,
        trailColors: [0xff4757, 0xa55eea],
        onHit: () => {
          heroShieldBubble.visible = false;
          shakeTime = 0.25;
          shakeIntensity = 0.2;
          spawnShockwave3D(target, 0x00f2fe, 3.5);
          spawnBurst3D(target, [0x00f2fe, 0xa8e6ff, 0xffffff], 26, 5.2);
          spawnFloatingText('🛡️ ĐỠ ĐÒN!', heroHome.clone().add(new THREE.Vector3(0, 3.2, 0)), '#7ef9ff');
        },
      });
      return;
    }

    if (action === 'WRONG') {
      // Real battle feel: Boss launches a silly counter-attack fireball/slime at Hero!
      bossCounterTime = 0.55;
      camMode = 'bossCounter';
      camModeTimer = 0.95;
      const start = bossHome.clone().add(new THREE.Vector3(-0.3, 1.8, 0.5));
      const target = heroHome.clone().add(new THREE.Vector3(0, 1.4, 0));
      const slimeGroup = new THREE.Group();
      slimeGroup.position.copy(start);
      slimeGroup.add(
        new THREE.Mesh(new THREE.DodecahedronGeometry(0.45, 0), toonMat(0xff52b9, 0xff4757, 0.75))
      );
      scene.add(slimeGroup);

      projectiles.push({
        group: slimeGroup,
        start,
        target,
        arcHeight: 1.35,
        progress: 0,
        speed: 3.4,
        trailColors: [0xff4757, 0xff52b9],
        onHit: () => {
          heroHurtTime = 0.45;
          shakeTime = 0.35;
          shakeIntensity = 0.26;
          spawnShockwave3D(target, 0xff4757, 2.8);
          spawnBurst3D(target, [0xff4757, 0xff9ff3, 0xffd32a], 20, 4.8);
          spawnFloatingText('Ối! Thử lại!', heroHome.clone().add(new THREE.Vector3(0, 3.1, 0)), '#ff9ff3');
        },
      });
      return;
    }

    if (action === 'CORRECT') {
      heroJumpTime = 0.7;
      camMode = 'heroCharge';
      camModeTimer = 1.25;
      flashLight.color.setHex(0xffd32a);
      flashLight.intensity = 4.2;
      const heroPos = heroHome.clone().add(new THREE.Vector3(0, 1.7, 0));
      spawnShockwave3D(heroPos, 0xffd32a, 3.0);
      spawnBurst3D(heroPos, [0x00f2fe, 0x7bed9f, 0xffd32a], 28, 5.4);
      spawnFloatingText('⚡ NẠP NĂNG LƯỢNG!', heroHome.clone().add(new THREE.Vector3(0, 3.25, 0)), '#ffeaa7');
      return;
    }

    if (action === 'ATTACK') {
      heroDashTime = 0.5;
      camMode = 'attackTrack';
      camModeTimer = 1.2;

      const skill = ELEMENTAL_SKILLS.find((s) => s.id === payload?.skill) || ELEMENTAL_SKILLS[0];
      const isSuper = Boolean(payload?.superCombo);
      const projScale = isSuper ? 1.65 : 1.08;

      const start = heroHome.clone().add(new THREE.Vector3(0.65, 1.65, -0.55));
      const target = bossHome.clone().add(new THREE.Vector3(0, 1.7, 0.4));

      const projGroup = new THREE.Group();
      projGroup.position.copy(start);
      projGroup.scale.setScalar(projScale);

      const core = new THREE.Mesh(
        skill.id === 'ice'
          ? new THREE.IcosahedronGeometry(0.45, 0)
          : new THREE.OctahedronGeometry(0.46, 0),
        toonMat(skill.color, skill.color, 1.4)
      );
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(0.62, 0.09, 10, 24),
        new THREE.MeshBasicMaterial({ color: skill.accentColor })
      );
      const pointL = new THREE.PointLight(skill.color, isSuper ? 8 : 5, 10);
      projGroup.add(core, halo, pointL);
      scene.add(projGroup);

      projectiles.push({
        group: projGroup,
        start,
        target,
        arcHeight: isSuper ? 1.65 : 1.25,
        progress: 0,
        speed: 2.9,
        trailColors: [skill.color, skill.accentColor],
        onHit: () => {
          camMode = 'bossImpact';
          camModeTimer = 0.72;
          hitstopTime = isSuper ? 0.085 : 0.055; // Crisp anime punch freeze-frame!
          shakeTime = isSuper ? 0.58 : 0.42;
          shakeIntensity = isSuper ? 0.48 : 0.34;
          flashLight.color.setHex(skill.accentColor);
          flashLight.intensity = isSuper ? 10.5 : 7.5;
          bossHitTime = 0.62;

          spawnShockwave3D(target, skill.color, isSuper ? 5.6 : 4.0);
          spawnFloatingText(
            isSuper ? '💥 SIÊU ĐÒN -1!' : '⚡ TRÚNG ĐÍCH -1!',
            bossHome.clone().add(new THREE.Vector3(0, 3.9, 0)),
            isSuper ? '#ffd32a' : '#7ef9ff'
          );

          const prevHP = monsterHP;
          monsterHP = Math.max(0, monsterHP - 1);

          if (prevHP > 0 && hpOrbs[prevHP - 1]) {
            const worldPos = new THREE.Vector3();
            hpOrbs[prevHP - 1].getWorldPosition(worldPos);
            spawnBurst3D(worldPos, [0xff4757, 0xffa502, 0xffffff], 18, 4.4);
          }
          updateHpOrbs();

          spawnBurst3D(
            target,
            [skill.color, skill.accentColor, 0xffffff],
            isSuper ? 58 : 38,
            isSuper ? 9.0 : 7.2
          );

          if (monsterHP === 0) {
            bossDefeated = true;
            spawnShockwave3D(bossHome.clone().add(new THREE.Vector3(0, 1.8, 0)), 0xffd32a, 6.8);
            spawnBurst3D(
              bossHome.clone().add(new THREE.Vector3(0, 1.8, 0)),
              [0xffeaa7, 0xf368e0, 0x00f2fe, 0xff9f43],
              60,
              9.2
            );
            spawnFloatingText('🏆 CHIẾN THẮNG!', bossHome.clone().add(new THREE.Vector3(0, 4.1, 0)), '#ffd32a');
            setTimeout(() => {
              if (disposed) return;
              bossGroup.visible = false;
              chestGroup.visible = true;
              chestGroup.scale.setScalar(0.1);
              spawnBurst3D(bossHome.clone().add(new THREE.Vector3(0, 1.0, 0)), [0xffd32a, 0xffeaa7, 0xffffff], 30, 5.8);
            }, 440);
          }
        },
      });
      return;
    }

    if (action === 'CHEST') {
      chestGroup.visible = true;
      chestOpenTarget = -Math.PI * 0.65;
      chestFountainTimer = 1.45;
      camMode = 'chest';
      camModeTimer = 3.0;
      flashLight.color.setHex(0xffd32a);
      flashLight.intensity = 7.0;
      const chestPos = bossHome.clone().add(new THREE.Vector3(0, 1.25, 0));
      spawnShockwave3D(chestPos, 0xffd32a, 4.8);
      spawnBurst3D(chestPos, [0xffd32a, 0xffeaa7, 0x00f2fe, 0xff6b81], 52, 7.8, 8.5, true);
      spawnFloatingText('✨ KHO BÁU VÀNG! ✨', bossHome.clone().add(new THREE.Vector3(0, 3.2, 0)), '#ffd32a');
      return;
    }
  };

  const onWindowCommand = (e: Event) => {
    const detail = (e as CustomEvent<GameCommand | { command: GameCommand; payload?: GameCommandPayload }>).detail;
    if (typeof detail === 'string') {
      handleCommand(detail);
    } else if (detail && typeof detail === 'object') {
      handleCommand(detail.command, detail.payload);
    }
  };
  window.addEventListener(GAME_COMMAND, onWindowCommand);

  // ===================== RESIZE & ORIENTATION HANDLING =====================
  const onResize = () => {
    if (disposed || !renderer) return;
    const w = Math.max(1, parent.clientWidth || 1280);
    const h = Math.max(1, parent.clientHeight || 720);
    const aspect = w / h;
    camera.aspect = aspect;
    aspectZoomFactor = Math.max(1, 1.62 / Math.max(0.8, aspect));
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  };
  const onOrientationChange = () => {
    onResize();
    setTimeout(onResize, 120);
    setTimeout(onResize, 320);
  };
  const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
  resizeObserver?.observe(parent);
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', onOrientationChange);
  window.visualViewport?.addEventListener('resize', onResize);
  onResize();

  // ===================== MAIN 3D ACTION LOOP =====================
  let lastTime = performance.now();

  const animate = (now: number) => {
    if (disposed || !renderer) return;
    animId = requestAnimationFrame(animate);

    const rawDt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    // Anime hit-stop micro-freeze on heavy impacts
    if (hitstopTime > 0) {
      hitstopTime = Math.max(0, hitstopTime - rawDt);
      renderer.render(scene, camera);
      return;
    }

    const dt = rawDt;
    const t = now * 0.001;

    // 1. Living Cartoon World Animations
    heroBaseRing.rotation.z = -t * 0.9;
    bossBaseRing.rotation.z = t * 0.65;
    chestAura.rotation.z = -t * 1.2;
    archGem.rotation.y = t * 1.4;
    archGem.position.y = 4.75 + Math.sin(t * 2.5) * 0.16;

    torchFlames.forEach((f, i) => {
      f.rotation.y = t * 3 + i;
      const sc = 0.85 + Math.sin(t * 9 + i * 2) * 0.2;
      f.scale.set(sc, sc * 1.35, sc);
    });

    distantIslands.forEach((di, i) => {
      di.position.y = bgIslandConfigs[i].y + Math.sin(t * 0.9 + i * 2.1) * 0.35;
    });

    planetGroup.rotation.y = t * 0.12;
    clouds.forEach((c, i) => {
      c.position.x += Math.sin(t * 0.25 + i) * 0.003;
    });

    ambientMotes.forEach((m) => {
      m.mesh.position.y = m.baseY + Math.sin(t * 2.1 + m.phase) * 0.45;
      m.mesh.position.x = m.baseX + Math.cos(t * 1.3 + m.phase) * 0.3;
      m.mesh.rotation.y = t * 2.5;
    });

    if (flashLight.intensity > 0) {
      flashLight.intensity = Math.max(0, flashLight.intensity - dt * 15);
    }

    // 2. Hero & Star Pet Battle Stance Animations
    const blink = Math.sin(t * 1.7) > 0.97 ? 0.12 : 1;
    heroLeftEye.scale.y = blink;
    heroRightEye.scale.y = blink;

    wandStar.rotation.y = t * 3.5;
    wandHalo.rotation.x = Math.sin(t * 3.2) * 0.8;
    wandHalo.rotation.y = t * 4.2;
    capeMesh.rotation.x = 0.42 + Math.sin(t * 5.2) * 0.1;

    starPetGroup.position.y = 2.55 + Math.sin(t * 4.5) * 0.2;
    petBody.rotation.y = t * 3.2;
    petWingL.rotation.y = Math.sin(t * 15) * 0.5;
    petWingR.rotation.y = -Math.sin(t * 15) * 0.5;

    if (heroShieldBubble.visible) {
      heroShieldBubble.rotation.y = t * 1.4;
      heroShieldBubble.scale.setScalar(1 + Math.sin(t * 5) * 0.035);
    }

    // Hero charge pillar glow
    const chargeMat = heroChargePillar.material as THREE.MeshBasicMaterial;
    if (heroJumpTime > 0) {
      chargeMat.opacity = Math.min(0.45, chargeMat.opacity + dt * 3);
      heroChargePillar.rotation.y = t * 5;
    } else {
      chargeMat.opacity = Math.max(0, chargeMat.opacity - dt * 2.2);
    }

    let heroY = Math.sin(t * 3.4) * 0.09;
    let heroRotY = heroToBossAngle;
    const heroPos = heroHome.clone();

    if (heroJumpTime > 0) {
      heroJumpTime = Math.max(0, heroJumpTime - dt);
      const p = 1 - heroJumpTime / 0.7;
      heroY += Math.sin(p * Math.PI) * 1.2;
      heroRotY = heroToBossAngle + p * Math.PI * 2;
    }

    if (heroDashTime > 0) {
      heroDashTime = Math.max(0, heroDashTime - dt);
      const p = Math.sin((1 - heroDashTime / 0.5) * Math.PI);
      heroPos.lerp(bossHome, p * 0.32);
      rightArmPivot.rotation.x = -p * 1.4;
      leftBoot.position.z = 0.12 + Math.sin(p * Math.PI * 3) * 0.22;
      rightBoot.position.z = 0.12 - Math.sin(p * Math.PI * 3) * 0.22;
    } else {
      rightArmPivot.rotation.x = Math.sin(t * 3.4) * 0.14;
      leftBoot.position.z = 0.12;
      rightBoot.position.z = 0.12;
    }

    if (heroHurtTime > 0) {
      heroHurtTime = Math.max(0, heroHurtTime - dt);
      const recoil = Math.sin((heroHurtTime / 0.45) * Math.PI);
      heroBodyPivot.rotation.x = -recoil * 0.35;
      heroPos.x -= recoil * 0.4;
      heroPos.z += recoil * 0.35;
    } else {
      heroBodyPivot.rotation.x = 0;
    }

    heroGroup.position.copy(heroPos);
    heroBodyPivot.position.y = heroY;
    heroGroup.rotation.y = heroRotY;

    // 3. Boss Monster Alive Animations
    if (bossGroup.visible) {
      const bossBob = Math.sin(t * 2.7 + 1.2) * 0.14;
      leftWing.rotation.y = Math.sin(t * 6.8) * 0.38;
      rightWing.rotation.y = -Math.sin(t * 6.8) * 0.38;
      bossArmL.rotation.x = -0.45 + Math.sin(t * 3.8) * 0.22;
      bossArmR.rotation.x = -0.45 - Math.sin(t * 3.8) * 0.22;
      crownGroup.rotation.y = t * 1.5;
      bossTentacles.forEach((tent, idx) => {
        tent.rotation.y = Math.sin(t * 5.2 + idx) * 0.28;
      });
      hpOrbs.forEach((orb, idx) => {
        orb.position.y = Math.sin(t * 4.2 + idx * 0.9) * 0.12;
        orb.rotation.y = t * 2.8 + idx;
      });

      if (bossDefeated) {
        bossGroup.scale.multiplyScalar(0.9);
        bossGroup.rotation.y += dt * 13;
      } else if (bossHitTime > 0) {
        bossHitTime = Math.max(0, bossHitTime - dt);
        const recoil = Math.sin((bossHitTime / 0.62) * Math.PI);
        bossGroup.position.set(bossHome.x + recoil * 0.7, bossHome.y, bossHome.z - recoil * 0.65);
        bossBodyPivot.scale.set(1 + recoil * 0.25, 1 - recoil * 0.2, 1 + recoil * 0.25);
        bossBodyPivot.rotation.x = -recoil * 0.32;
      } else if (bossCounterTime > 0) {
        bossCounterTime = Math.max(0, bossCounterTime - dt);
        const lunge = Math.sin((bossCounterTime / 0.55) * Math.PI);
        bossGroup.position.lerpVectors(bossHome, heroHome, lunge * 0.18);
        bossBodyPivot.position.y = bossBob + lunge * 0.45;
        bossBodyPivot.scale.setScalar(1 + lunge * 0.12);
      } else {
        bossGroup.position.copy(bossHome);
        bossBodyPivot.position.y = bossBob;
        bossBodyPivot.scale.set(1, 1, 1);
        bossBodyPivot.rotation.x = 0;
        bossGroup.rotation.y = bossToHeroAngle + Math.sin(t * 1.4) * 0.08;
      }
    }

    // 4. Treasure Chest Animations
    if (chestGroup.visible) {
      chestGroup.scale.lerp(new THREE.Vector3(1.15, 1.15, 1.15), Math.min(1, dt * 8));
      chestGroup.position.y = bossHome.y + Math.sin(t * 3.5) * 0.09;
      chestLidPivot.rotation.x += (chestOpenTarget - chestLidPivot.rotation.x) * Math.min(1, dt * 7);

      if (chestFountainTimer > 0) {
        chestFountainTimer = Math.max(0, chestFountainTimer - dt);
        if (Math.random() < 0.48) {
          spawnBurst3D(
            bossHome.clone().add(new THREE.Vector3(0, 1.15, 0)),
            [0xffd32a, 0xffeaa7, 0x00f2fe],
            4,
            6.0,
            8.5,
            true
          );
        }
      }
    }

    // 5. Update 3D Projectiles (Diagonal Depth Arcs!)
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      p.progress += dt * p.speed;
      if (p.progress >= 1) {
        scene.remove(p.group);
        projectiles.splice(i, 1);
        p.onHit();
      } else {
        const pos = new THREE.Vector3().lerpVectors(p.start, p.target, p.progress);
        pos.y += Math.sin(p.progress * Math.PI) * p.arcHeight;
        p.group.position.copy(pos);
        p.group.rotation.z -= dt * 16;
        p.group.rotation.x += dt * 11;
        if (Math.random() < 0.78) {
          spawnBurst3D(pos, p.trailColors, 1, 1.4, 2.0);
        }
      }
    }

    // 6. Update 3D Shockwaves
    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const sw = shockwaves[i];
      sw.life += dt;
      if (sw.life >= sw.maxLife) {
        scene.remove(sw.mesh);
        sw.mesh.geometry.dispose();
        (sw.mesh.material as THREE.Material).dispose();
        shockwaves.splice(i, 1);
      } else {
        const p = sw.life / sw.maxLife;
        sw.mesh.scale.setScalar(1 + p * sw.maxScale);
        (sw.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - p);
      }
    }

    // 7. Update Floating 3D Comic Callouts
    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.life += dt;
      if (ft.life >= ft.maxLife) {
        scene.remove(ft.sprite);
        ft.sprite.material.map?.dispose();
        ft.sprite.material.dispose();
        floatingTexts.splice(i, 1);
      } else {
        ft.sprite.position.y += ft.vy * dt;
        ft.vy *= 0.94;
        const remain = 1 - ft.life / ft.maxLife;
        ft.sprite.material.opacity = Math.min(1, remain * 1.8);
      }
    }

    // 8. Update 3D Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.life += dt;
      if (pt.life >= pt.maxLife) {
        scene.remove(pt.mesh);
        pt.mesh.geometry.dispose();
        (pt.mesh.material as THREE.Material).dispose();
        particles.splice(i, 1);
      } else {
        pt.vy -= pt.gravity * dt;
        pt.mesh.position.x += pt.vx * dt;
        pt.mesh.position.y += pt.vy * dt;
        pt.mesh.position.z += pt.vz * dt;
        pt.mesh.rotation.x += pt.rotX * dt;
        pt.mesh.rotation.y += pt.rotY * dt;
        pt.mesh.rotation.z += pt.rotZ * dt;
        const remain = 1 - pt.life / pt.maxLife;
        pt.mesh.scale.setScalar(Math.max(0.01, pt.scale0 * remain));
      }
    }

    // 9. Dynamic Cinematic Battle Camera!
    if (camModeTimer > 0) {
      camModeTimer = Math.max(0, camModeTimer - dt);
      if (camModeTimer === 0 && camMode !== 'chest') {
        camMode = 'idle';
      }
    }

    if (camMode === 'heroCharge') {
      desiredCamPos.set(-4.6, 3.4, 7.6 * aspectZoomFactor);
      desiredLookAt.set(-1.3, 1.8, 1.3);
    } else if (camMode === 'attackTrack') {
      desiredCamPos.set(-1.8, 4.3, 8.8 * aspectZoomFactor);
      desiredLookAt.set(1.1, 1.6, -0.8);
    } else if (camMode === 'bossImpact') {
      desiredCamPos.set(-0.2, 3.6, 6.2 * aspectZoomFactor);
      desiredLookAt.set(2.1, 1.8, -1.8);
    } else if (camMode === 'bossCounter') {
      desiredCamPos.set(-3.2, 3.8, 9.2 * aspectZoomFactor);
      desiredLookAt.set(-0.8, 1.4, 0.8);
    } else if (camMode === 'chest') {
      desiredCamPos.set(0.4 + Math.sin(t * 0.9) * 1.4, 3.5, 4.8 * aspectZoomFactor);
      desiredLookAt.set(bossHome.x, 1.4, bossHome.z);
    } else {
      // Gentle living 3/4 battle camera sway
      desiredCamPos.set(
        idleCamPos.x + Math.sin(t * 0.55) * 0.65,
        idleCamPos.y + Math.cos(t * 0.45) * 0.2,
        idleCamPos.z * aspectZoomFactor
      );
      desiredLookAt.copy(idleLookAt);
    }

    camera.position.lerp(desiredCamPos, Math.min(1, dt * 4.5));
    currentLookAt.lerp(desiredLookAt, Math.min(1, dt * 5.2));

    if (shakeTime > 0) {
      shakeTime = Math.max(0, shakeTime - dt);
      camera.position.x += (Math.random() - 0.5) * shakeIntensity;
      camera.position.y += (Math.random() - 0.5) * shakeIntensity;
    }
    camera.lookAt(currentLookAt);

    renderer.render(scene, camera);
  };

  animId = requestAnimationFrame(animate);

  return () => {
    disposed = true;
    cancelAnimationFrame(animId);
    window.removeEventListener(GAME_COMMAND, onWindowCommand);
    window.removeEventListener('resize', onResize);
    window.removeEventListener('orientationchange', onOrientationChange);
    window.visualViewport?.removeEventListener('resize', onResize);
    resizeObserver?.disconnect();
    gradientMap.dispose();
    skyTex.dispose();
    arenaTex.dispose();
    if (renderer) {
      renderer.dispose();
      if (renderer.domElement.parentNode === parent) {
        parent.removeChild(renderer.domElement);
      }
    }
  };
}
