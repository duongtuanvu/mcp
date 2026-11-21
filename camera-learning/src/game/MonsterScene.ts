import * as THREE from 'three';

export type GameCommand = 'READY' | 'CORRECT' | 'WRONG' | 'ATTACK' | 'CHEST' | 'RESET';
export const GAME_COMMAND = 'monster-math:command';

export function dispatchGameCommand(command: GameCommand) {
  window.dispatchEvent(new CustomEvent(GAME_COMMAND, { detail: command }));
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

interface Projectile3D {
  group: THREE.Group;
  startX: number;
  startY: number;
  startZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  progress: number;
  onHit: () => void;
}

export function mountGame(parent: HTMLElement) {
  let disposed = false;
  let animId = 0;

  // Container cleanup
  parent.innerHTML = '';

  const width = parent.clientWidth || 1280;
  const height = parent.clientHeight || 720;

  // Scene setup
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x131138);
  scene.fog = new THREE.FogExp2(0x191547, 0.018);

  // Camera setup — positioned so hero & boss sit prominently above the bottom question card
  const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 200);
  const baseCamPos = new THREE.Vector3(0, 3.3, 14.8);
  const baseLookAt = new THREE.Vector3(0, 0.45, 0);
  camera.position.copy(baseCamPos);
  camera.lookAt(baseLookAt);

  // Renderer setup with WebGL fallback safety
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
    renderer.toneMappingExposure = 1.18;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    parent.appendChild(renderer.domElement);
  } catch {
    // Graceful fallback if WebGL context cannot be created
    const fallback = document.createElement('div');
    fallback.style.cssText = 'width:100%;height:100%;background:linear-gradient(180deg,#1a1446,#2e1f6e);';
    parent.appendChild(fallback);
    return () => {
      parent.innerHTML = '';
    };
  }

  // ===================== LIGHTING =====================
  const hemiLight = new THREE.HemisphereLight(0xb6dcff, 0x3b2166, 1.35);
  scene.add(hemiLight);

  const dirLight = new THREE.DirectionalLight(0xfff3d6, 2.2);
  dirLight.position.set(6, 13, 9);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.width = 1024;
  dirLight.shadow.mapSize.height = 1024;
  dirLight.shadow.camera.near = 1;
  dirLight.shadow.camera.far = 35;
  const d = 9;
  dirLight.shadow.camera.left = -d;
  dirLight.shadow.camera.right = d;
  dirLight.shadow.camera.top = d;
  dirLight.shadow.camera.bottom = -d;
  dirLight.shadow.bias = -0.001;
  scene.add(dirLight);

  const heroRimLight = new THREE.PointLight(0x38f9d7, 2.5, 12);
  heroRimLight.position.set(-4.5, 3.5, 3);
  scene.add(heroRimLight);

  const bossRimLight = new THREE.PointLight(0xff52b9, 2.6, 13);
  bossRimLight.position.set(4.5, 4.0, 3);
  scene.add(bossRimLight);

  const flashLight = new THREE.PointLight(0xffe680, 0, 18);
  flashLight.position.set(2.5, 3.2, 3.5);
  scene.add(flashLight);

  // Shared Geometries & Materials helper
  const toonMat = (color: number, roughness = 0.35, metalness = 0.08, emissive = 0x000000, emissiveIntensity = 0) =>
    new THREE.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      emissive,
      emissiveIntensity,
    });

  // ===================== 3D SKY & FLOATING FANTASY ISLAND =====================
  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  // 1. Main Floating Battle Island
  const islandGroup = new THREE.Group();
  islandGroup.position.set(0, -0.35, 0);
  worldGroup.add(islandGroup);

  // Lush magical grass top
  const grassGeo = new THREE.CylinderGeometry(6.8, 6.4, 0.7, 32);
  const grassMesh = new THREE.Mesh(grassGeo, toonMat(0x2ed573, 0.45, 0.05));
  grassMesh.position.y = 0.85;
  grassMesh.receiveShadow = true;
  islandGroup.add(grassMesh);

  // Stone Arena Platform in center
  const arenaGeo = new THREE.CylinderGeometry(5.5, 5.7, 0.22, 32);
  const arenaMesh = new THREE.Mesh(arenaGeo, toonMat(0x393370, 0.4, 0.15));
  arenaMesh.position.y = 1.24;
  arenaMesh.receiveShadow = true;
  islandGroup.add(arenaMesh);

  // Glowing Magical Rune Ring on Arena Floor
  const runeRingGeo = new THREE.RingGeometry(4.65, 4.9, 48);
  const runeRingMat = new THREE.MeshBasicMaterial({
    color: 0x5efce8,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.65,
  });
  const runeRing = new THREE.Mesh(runeRingGeo, runeRingMat);
  runeRing.rotation.x = -Math.PI / 2;
  runeRing.position.y = 1.37;
  islandGroup.add(runeRing);

  // Rocky inverted cone bottom of floating island
  const rockGeo = new THREE.ConeGeometry(6.3, 4.2, 12);
  const rockMesh = new THREE.Mesh(rockGeo, toonMat(0x4b388c, 0.65, 0.1));
  rockMesh.rotation.x = Math.PI;
  rockMesh.position.y = -1.5;
  islandGroup.add(rockMesh);

  // Decorative 3D Crystals & Cute Fantasy Trees around the back of the island
  const floatingCrystals: THREE.Mesh[] = [];
  const crystalPositions = [
    { x: -5.4, y: 2.3, z: -2.6, color: 0x00f2fe, scale: 0.75 },
    { x: 5.5, y: 2.5, z: -2.4, color: 0xff61d2, scale: 0.85 },
    { x: -3.2, y: 2.0, z: -4.4, color: 0xffd200, scale: 0.6 },
    { x: 3.1, y: 2.1, z: -4.3, color: 0x7f7fd5, scale: 0.65 },
  ];
  const crystalGeo = new THREE.OctahedronGeometry(0.65, 0);
  crystalPositions.forEach((cp) => {
    const cMat = toonMat(cp.color, 0.15, 0.3, cp.color, 0.45);
    const crystal = new THREE.Mesh(crystalGeo, cMat);
    crystal.position.set(cp.x, cp.y, cp.z);
    crystal.scale.set(cp.scale, cp.scale * 1.65, cp.scale);
    crystal.castShadow = true;
    islandGroup.add(crystal);
    floatingCrystals.push(crystal);
  });

  // Cute 3D Trees on Island Edge
  const makeTree = (x: number, z: number, scale: number, crownColor: number) => {
    const tree = new THREE.Group();
    tree.position.set(x, 1.2, z);
    tree.scale.setScalar(scale);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 0.9, 10), toonMat(0x8c583a, 0.6));
    trunk.position.y = 0.45;
    trunk.castShadow = true;
    tree.add(trunk);

    const c1 = new THREE.Mesh(new THREE.SphereGeometry(0.65, 16, 16), toonMat(crownColor, 0.4));
    c1.position.set(0, 1.15, 0);
    c1.castShadow = true;
    tree.add(c1);

    const c2 = new THREE.Mesh(new THREE.SphereGeometry(0.48, 16, 16), toonMat(crownColor, 0.4));
    c2.position.set(0.28, 1.55, 0.12);
    tree.add(c2);

    islandGroup.add(tree);
  };
  makeTree(-4.6, -3.3, 1.05, 0x26de81);
  makeTree(4.7, -3.2, 0.95, 0x20bf6b);
  makeTree(0, -4.9, 0.85, 0x0fb9b1);

  // 2. Background 3D Ringed Planet, Moon, Clouds & Twinkling Stars
  const planetGroup = new THREE.Group();
  planetGroup.position.set(7.5, 6.2, -14);
  scene.add(planetGroup);

  const planetMesh = new THREE.Mesh(
    new THREE.SphereGeometry(1.75, 28, 28),
    toonMat(0xffbe76, 0.35, 0.1, 0xff9f43, 0.35)
  );
  planetGroup.add(planetMesh);

  const planetRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.7, 0.18, 12, 48),
    toonMat(0xffeaa7, 0.3, 0.2, 0xfdcb6e, 0.3)
  );
  planetRing.rotation.x = Math.PI * 0.35;
  planetRing.rotation.y = -Math.PI * 0.15;
  planetGroup.add(planetRing);

  // Fluffy 3D Clouds
  const clouds: THREE.Group[] = [];
  const makeCloud = (x: number, y: number, z: number, scale: number) => {
    const cloud = new THREE.Group();
    cloud.position.set(x, y, z);
    cloud.scale.setScalar(scale);
    const mat = toonMat(0xd6ccff, 0.7, 0.0, 0x4834d4, 0.15);
    const puffs = [
      [0, 0, 0, 0.9],
      [-0.75, -0.15, 0.1, 0.65],
      [0.75, -0.12, 0.05, 0.7],
      [0.3, 0.35, -0.1, 0.6],
    ];
    puffs.forEach(([px, py, pz, r]) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 14), mat);
      m.position.set(px, py, pz);
      cloud.add(m);
    });
    scene.add(cloud);
    clouds.push(cloud);
  };
  makeCloud(-7.5, 5.5, -11, 1.1);
  makeCloud(1.5, 6.4, -13, 0.95);
  makeCloud(-2.5, 4.4, -9.5, 0.75);

  // Starfield 3D Spheres
  const starMeshes: THREE.Mesh[] = [];
  const starGeo = new THREE.OctahedronGeometry(0.14, 0);
  for (let i = 0; i < 42; i++) {
    const starColor = i % 3 === 0 ? 0xffeaa7 : i % 3 === 1 ? 0x74b9ff : 0xfd79a8;
    const starMat = new THREE.MeshBasicMaterial({ color: starColor });
    const star = new THREE.Mesh(starGeo, starMat);
    const sx = ((i * 37) % 30) - 15;
    const sy = 2.5 + ((i * 19) % 10);
    const sz = -8 - (i % 10);
    star.position.set(sx, sy, sz);
    scene.add(star);
    starMeshes.push(star);
  }

  // ===================== 3D CHIBI HERO =====================
  const heroHomeX = -2.95;
  const heroHomeY = 1.02;
  const heroGroup = new THREE.Group();
  heroGroup.position.set(heroHomeX, heroHomeY, 0.4);
  heroGroup.rotation.y = 0.52; // Facing slightly toward the boss and camera
  scene.add(heroGroup);

  // Hero glowing pedestal ring
  const heroBaseRing = new THREE.Mesh(
    new THREE.RingGeometry(0.85, 1.06, 32),
    new THREE.MeshBasicMaterial({ color: 0x00f2fe, side: THREE.DoubleSide, transparent: true, opacity: 0.75 })
  );
  heroBaseRing.rotation.x = -Math.PI / 2;
  heroBaseRing.position.y = 0.03;
  heroGroup.add(heroBaseRing);

  const heroBodyPivot = new THREE.Group();
  heroGroup.add(heroBodyPivot);

  // Boots
  const bootMat = toonMat(0xff4757, 0.3, 0.15);
  const bootGeo = new THREE.CapsuleGeometry(0.22, 0.25, 8, 12);
  const leftBoot = new THREE.Mesh(bootGeo, bootMat);
  leftBoot.rotation.x = Math.PI / 2;
  leftBoot.position.set(-0.32, 0.22, 0.12);
  leftBoot.castShadow = true;
  const rightBoot = leftBoot.clone();
  rightBoot.position.set(0.32, 0.22, 0.12);
  heroBodyPivot.add(leftBoot, rightBoot);

  // Torso Armor
  const torsoMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.52, 0.62, 1.15, 20),
    toonMat(0x3742fa, 0.3, 0.2, 0x1e3799, 0.2)
  );
  torsoMesh.position.y = 0.88;
  torsoMesh.castShadow = true;
  heroBodyPivot.add(torsoMesh);

  // Golden Belt
  const beltMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.61, 0.63, 0.18, 20),
    toonMat(0xffa502, 0.25, 0.6, 0xff9f1a, 0.2)
  );
  beltMesh.position.y = 0.56;
  heroBodyPivot.add(beltMesh);

  // Glowing Star Emblem on Chest
  const chestStar = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.24, 0),
    toonMat(0xffeaa7, 0.15, 0.5, 0xffd32a, 0.7)
  );
  chestStar.position.set(0, 0.96, 0.53);
  chestStar.scale.set(1, 1, 0.45);
  heroBodyPivot.add(chestStar);

  // Flowing 3D Superhero Cape
  const capeMesh = new THREE.Mesh(
    new THREE.ConeGeometry(0.85, 1.5, 12),
    toonMat(0xff4757, 0.4, 0.05, 0xc0392b, 0.15)
  );
  capeMesh.position.set(0, 0.85, -0.45);
  capeMesh.rotation.x = 0.38;
  capeMesh.scale.set(1, 1, 0.32);
  heroBodyPivot.add(capeMesh);

  // Chibi Head
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.92, 0);
  heroBodyPivot.add(headGroup);

  const faceMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.68, 24, 24),
    toonMat(0xffdab9, 0.4, 0.02)
  );
  faceMesh.castShadow = true;
  headGroup.add(faceMesh);

  // Hero Helmet / Hair Visor
  const helmetMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.73, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.58),
    toonMat(0x1e90ff, 0.25, 0.35, 0x0984e3, 0.15)
  );
  helmetMesh.rotation.x = -0.22;
  headGroup.add(helmetMesh);

  // Golden Crown Crest on Helmet
  const crestMesh = new THREE.Mesh(
    new THREE.ConeGeometry(0.24, 0.55, 4),
    toonMat(0xffd32a, 0.2, 0.6, 0xffa801, 0.4)
  );
  crestMesh.position.set(0, 0.65, 0.48);
  crestMesh.rotation.x = 0.35;
  headGroup.add(crestMesh);

  // Big Anime Eyes + Catchlights
  const eyeMat = toonMat(0x1e272e, 0.1, 0.1);
  const shineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const heroLeftEye = new THREE.Group();
  heroLeftEye.position.set(-0.24, 0.02, 0.61);
  const lIris = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 14), eyeMat);
  lIris.scale.set(1, 1.25, 0.5);
  const lShine = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), shineMat);
  lShine.position.set(-0.03, 0.05, 0.05);
  heroLeftEye.add(lIris, lShine);

  const heroRightEye = heroLeftEye.clone();
  heroRightEye.position.set(0.24, 0.02, 0.61);
  headGroup.add(heroLeftEye, heroRightEye);

  // Rosy Cheeks
  const cheekMat = toonMat(0xff7675, 0.5, 0, 0xff7675, 0.25);
  const lCheek = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), cheekMat);
  lCheek.position.set(-0.39, -0.14, 0.54);
  lCheek.scale.set(1.2, 0.7, 0.5);
  const rCheek = lCheek.clone();
  rCheek.position.set(0.39, -0.14, 0.54);
  headGroup.add(lCheek, rCheek);

  // Happy Smile
  const smileMesh = new THREE.Mesh(
    new THREE.TorusGeometry(0.13, 0.03, 8, 16, Math.PI),
    toonMat(0xd63031, 0.3)
  );
  smileMesh.rotation.x = Math.PI;
  smileMesh.position.set(0, -0.15, 0.64);
  headGroup.add(smileMesh);

  // Hero Arms & Magic Power Orb
  const leftArm = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.16, 0.45, 8, 12),
    toonMat(0x3742fa, 0.3, 0.2)
  );
  leftArm.position.set(-0.72, 0.98, 0.1);
  leftArm.rotation.z = 0.45;
  heroBodyPivot.add(leftArm);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.68, 1.08, 0.15);
  heroBodyPivot.add(rightArmPivot);

  const rightArm = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.17, 0.48, 8, 12),
    toonMat(0x3742fa, 0.3, 0.2)
  );
  rightArm.position.set(0.15, -0.05, 0.22);
  rightArm.rotation.x = Math.PI * 0.35;
  rightArm.rotation.z = -0.35;
  rightArmPivot.add(rightArm);

  // Floating Magic Energy Orb in Hero's Hand
  const magicOrbGroup = new THREE.Group();
  magicOrbGroup.position.set(0.32, 0.05, 0.65);
  rightArmPivot.add(magicOrbGroup);

  const magicOrbCore = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.24, 1),
    toonMat(0x00f2fe, 0.1, 0.2, 0x00f2fe, 0.9)
  );
  const magicOrbRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.36, 0.035, 10, 28),
    new THREE.MeshBasicMaterial({ color: 0xffeaa7 })
  );
  magicOrbGroup.add(magicOrbCore, magicOrbRing);

  // ===================== 3D BOSS MONSTER =====================
  const bossHomeX = 2.85;
  const bossHomeY = 1.02;
  const bossGroup = new THREE.Group();
  bossGroup.position.set(bossHomeX, bossHomeY, 0.2);
  bossGroup.rotation.y = -0.52; // Facing hero and camera
  scene.add(bossGroup);

  // Boss glowing menace ring on ground
  const bossBaseRing = new THREE.Mesh(
    new THREE.RingGeometry(1.25, 1.52, 36),
    new THREE.MeshBasicMaterial({ color: 0xff52b9, side: THREE.DoubleSide, transparent: true, opacity: 0.7 })
  );
  bossBaseRing.rotation.x = -Math.PI / 2;
  bossBaseRing.position.y = 0.03;
  bossGroup.add(bossBaseRing);

  const bossBodyPivot = new THREE.Group();
  bossGroup.add(bossBodyPivot);

  // Boss Feet
  const bossFootMat = toonMat(0x6c5ce7, 0.35, 0.1);
  const bossFootGeo = new THREE.SphereGeometry(0.45, 16, 16);
  const bossLeftFoot = new THREE.Mesh(bossFootGeo, bossFootMat);
  bossLeftFoot.scale.set(1.1, 0.6, 1.35);
  bossLeftFoot.position.set(-0.68, 0.25, 0.2);
  bossLeftFoot.castShadow = true;
  const bossRightFoot = bossLeftFoot.clone();
  bossRightFoot.position.set(0.68, 0.25, 0.2);
  bossBodyPivot.add(bossLeftFoot, bossRightFoot);

  // Main Chubby 3D Monster Body
  const bossMainMat = toonMat(0x8e44ad, 0.28, 0.12, 0x5f27cd, 0.22);
  const bossTorso = new THREE.Mesh(new THREE.SphereGeometry(1.38, 28, 28), bossMainMat);
  bossTorso.scale.set(1.06, 1.12, 0.98);
  bossTorso.position.y = 1.45;
  bossTorso.castShadow = true;
  bossBodyPivot.add(bossTorso);

  // Glowing Monster Belly
  const bossBelly = new THREE.Mesh(
    new THREE.SphereGeometry(0.98, 24, 24),
    toonMat(0xd980fa, 0.35, 0.05, 0xb53471, 0.18)
  );
  bossBelly.scale.set(1.0, 0.95, 0.55);
  bossBelly.position.set(0, 1.25, 0.96);
  bossBodyPivot.add(bossBelly);

  // Golden King Crown on Boss Head
  const crownGroup = new THREE.Group();
  crownGroup.position.set(0, 2.95, 0);
  bossBodyPivot.add(crownGroup);

  const crownBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.45, 0.42, 7),
    toonMat(0xffd32a, 0.2, 0.7, 0xffa801, 0.35)
  );
  crownGroup.add(crownBase);

  const crownGem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.18, 0),
    toonMat(0xff3838, 0.1, 0.3, 0xff3838, 0.8)
  );
  crownGem.position.set(0, 0.05, 0.48);
  crownGroup.add(crownGem);

  // Curved Monster Horns
  const hornMat = toonMat(0xffeaa7, 0.25, 0.3);
  const makeHorn = (side: number) => {
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.85, 12), hornMat);
    horn.position.set(side * 0.88, 2.68, 0.1);
    horn.rotation.z = -side * 0.52;
    horn.rotation.x = 0.2;
    horn.castShadow = true;
    bossBodyPivot.add(horn);
  };
  makeHorn(-1);
  makeHorn(1);

  // Flapping Dragon/Bat Wings
  const wingMat = toonMat(0xf368e0, 0.3, 0.15, 0xd980fa, 0.25);
  const leftWing = new THREE.Mesh(new THREE.ConeGeometry(0.75, 1.6, 5), wingMat);
  leftWing.position.set(-1.45, 1.85, -0.2);
  leftWing.rotation.z = Math.PI * 0.6;
  leftWing.scale.set(1, 1, 0.25);
  const rightWing = leftWing.clone();
  rightWing.position.set(1.45, 1.85, -0.2);
  rightWing.rotation.z = -Math.PI * 0.6;
  bossBodyPivot.add(leftWing, rightWing);

  // Expressive Googly 3D Monster Eyes
  const whiteEyeMat = toonMat(0xffffff, 0.1, 0.05);
  const pupilMat = toonMat(0x2d3436, 0.1, 0.1);
  const makeBossEye = (side: number) => {
    const eyeGrp = new THREE.Group();
    eyeGrp.position.set(side * 0.52, 1.98, 1.16);
    const eyeball = new THREE.Mesh(new THREE.SphereGeometry(0.34, 18, 18), whiteEyeMat);
    eyeball.scale.set(1, 1.15, 0.65);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 14), pupilMat);
    pupil.position.set(-side * 0.05, -0.02, 0.2);
    const highlight = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), shineMat);
    highlight.position.set(-side * 0.09, 0.08, 0.31);
    // Chunky eyebrow
    const brow = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.13, 0.18),
      toonMat(0x2c2c54, 0.4)
    );
    brow.position.set(0, 0.34, 0.15);
    brow.rotation.z = -side * 0.26;
    eyeGrp.add(eyeball, pupil, highlight, brow);
    bossBodyPivot.add(eyeGrp);
  };
  makeBossEye(-1);
  makeBossEye(1);

  // Monster Mouth & Cute Fangs
  const mouthMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.46, 16, 12),
    toonMat(0x2c0735, 0.5)
  );
  mouthMesh.scale.set(1.3, 0.65, 0.45);
  mouthMesh.position.set(0, 1.38, 1.24);
  bossBodyPivot.add(mouthMesh);

  const fangGeo = new THREE.ConeGeometry(0.09, 0.24, 8);
  const fang1 = new THREE.Mesh(fangGeo, whiteEyeMat);
  fang1.rotation.x = Math.PI;
  fang1.position.set(-0.24, 1.5, 1.36);
  const fang2 = fang1.clone();
  fang2.position.set(0.24, 1.5, 1.36);
  bossBodyPivot.add(fang1, fang2);

  // 5 Floating 3D HP Crystal Orbs orbiting above Boss
  const hpOrbsGroup = new THREE.Group();
  hpOrbsGroup.position.set(0, 3.62, 0.4);
  bossGroup.add(hpOrbsGroup);

  const hpOrbs: THREE.Mesh[] = [];
  const hpOrbGeo = new THREE.OctahedronGeometry(0.22, 0);
  for (let i = 0; i < 5; i++) {
    const orb = new THREE.Mesh(
      hpOrbGeo,
      toonMat(0xff4757, 0.15, 0.3, 0xff4757, 0.75)
    );
    orb.position.set((i - 2) * 0.56, 0, 0);
    hpOrbsGroup.add(orb);
    hpOrbs.push(orb);
  }

  // ===================== 3D GOLDEN TREASURE CHEST =====================
  const chestGroup = new THREE.Group();
  chestGroup.position.set(bossHomeX, bossHomeY, 0.45);
  chestGroup.rotation.y = -0.45;
  chestGroup.visible = false;
  scene.add(chestGroup);

  // Glowing golden aura underneath chest
  const chestAura = new THREE.Mesh(
    new THREE.RingGeometry(1.1, 1.48, 36),
    new THREE.MeshBasicMaterial({ color: 0xffd32a, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
  );
  chestAura.rotation.x = -Math.PI / 2;
  chestAura.position.y = 0.04;
  chestGroup.add(chestAura);

  // Chest Base Box
  const woodMat = toonMat(0xb33939, 0.35, 0.15);
  const goldMat = toonMat(0xffd32a, 0.18, 0.75, 0xffa801, 0.35);

  const chestBase = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.95, 1.25), woodMat);
  chestBase.position.y = 0.52;
  chestBase.castShadow = true;
  chestGroup.add(chestBase);

  const chestGoldTrim = new THREE.Mesh(new THREE.BoxGeometry(1.83, 0.18, 1.31), goldMat);
  chestGoldTrim.position.y = 0.92;
  chestGroup.add(chestGoldTrim);

  // Hinged Chest Lid
  const chestLidPivot = new THREE.Group();
  chestLidPivot.position.set(0, 0.98, -0.6);
  chestGroup.add(chestLidPivot);

  const chestLidMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62, 0.62, 1.76, 18, 1, false, 0, Math.PI),
    woodMat
  );
  chestLidMesh.rotation.z = Math.PI / 2;
  chestLidMesh.position.set(0, 0, 0.6);
  chestLidMesh.castShadow = true;
  chestLidPivot.add(chestLidMesh);

  const chestLock = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.18), goldMat);
  chestLock.position.set(0, -0.05, 1.24);
  chestLidPivot.add(chestLock);

  // ===================== 3D PARTICLES & PROJECTILES =====================
  const particles: Particle3D[] = [];
  const projectiles: Projectile3D[] = [];
  const particleGeos = [
    new THREE.OctahedronGeometry(0.16, 0),
    new THREE.SphereGeometry(0.13, 10, 10),
    new THREE.BoxGeometry(0.18, 0.18, 0.18),
    new THREE.CylinderGeometry(0.18, 0.18, 0.06, 14), // 3D Gold Coin!
  ];

  const spawnBurst3D = (
    x: number,
    y: number,
    z: number,
    colors: number[],
    count = 24,
    speed = 5.5,
    gravity = 9.5,
    coinMode = false
  ) => {
    for (let i = 0; i < count; i++) {
      const color = colors[i % colors.length];
      const geo = coinMode ? particleGeos[3] : particleGeos[i % 3];
      const mat = new THREE.MeshStandardMaterial({
        color,
        roughness: 0.15,
        metalness: coinMode ? 0.85 : 0.3,
        emissive: color,
        emissiveIntensity: 0.65,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      const scale0 = 0.7 + Math.random() * 0.8;
      mesh.scale.setScalar(scale0);
      scene.add(mesh);

      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const elevation = (Math.random() - 0.15) * Math.PI * 0.7;
      const spd = speed * (0.55 + Math.random() * 0.75);
      particles.push({
        mesh,
        vx: Math.cos(angle) * Math.cos(elevation) * spd,
        vy: Math.abs(Math.sin(elevation) * spd) + (coinMode ? 4.2 : 1.8),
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

  // ===================== STATE & ANIMATION VARIABLES =====================
  let monsterHP = 5;
  let shakeTime = 0;
  let shakeIntensity = 0;
  let heroJumpTime = 0;
  let heroLungeTime = 0;
  let bossHitTime = 0;
  let bossLaughTime = 0;
  let bossDefeated = false;
  let chestOpenTarget = 0;
  let chestFountainTimer = 0;
  let camZoomTarget = 0;

  const updateHpOrbs = () => {
    hpOrbs.forEach((orb, idx) => {
      orb.visible = idx < monsterHP;
    });
  };

  // ===================== GAME COMMAND HANDLER =====================
  const handleCommand = (action: GameCommand) => {
    if (action === 'READY' || action === 'RESET') {
      monsterHP = 5;
      bossDefeated = false;
      bossGroup.visible = true;
      bossGroup.scale.setScalar(1);
      bossGroup.position.set(bossHomeX, bossHomeY, 0.2);
      chestGroup.visible = false;
      chestLidPivot.rotation.x = 0;
      chestOpenTarget = 0;
      chestFountainTimer = 0;
      camZoomTarget = 0;
      updateHpOrbs();
      return;
    }

    if (action === 'WRONG') {
      shakeTime = 0.35;
      shakeIntensity = 0.22;
      bossLaughTime = 0.65;
      spawnBurst3D(bossHomeX - 0.4, bossHomeY + 1.8, 0.8, [0xff4757, 0xff6b81, 0xa55eea], 18, 4.5);
      return;
    }

    if (action === 'CORRECT') {
      heroJumpTime = 0.65;
      flashLight.intensity = 3.5;
      spawnBurst3D(heroHomeX, heroHomeY + 1.6, 0.8, [0x00f2fe, 0x7bed9f, 0xffeaa7], 26, 5.2);
      return;
    }

    if (action === 'ATTACK') {
      heroLungeTime = 0.42;
      // Create 3D Blazing Star Comet Projectile
      const projGroup = new THREE.Group();
      const startX = heroHomeX + 0.9;
      const startY = heroHomeY + 1.35;
      const startZ = 0.7;
      projGroup.position.set(startX, startY, startZ);

      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.42, 0),
        toonMat(0xffeaa7, 0.1, 0.2, 0xffd32a, 1.2)
      );
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(0.55, 0.07, 10, 24),
        new THREE.MeshBasicMaterial({ color: 0x00f2fe })
      );
      const pointL = new THREE.PointLight(0x00f2fe, 4, 6);
      projGroup.add(core, halo, pointL);
      scene.add(projGroup);

      projectiles.push({
        group: projGroup,
        startX,
        startY,
        startZ,
        targetX: bossHomeX - 0.3,
        targetY: bossHomeY + 1.55,
        targetZ: 0.6,
        progress: 0,
        onHit: () => {
          shakeTime = 0.42;
          shakeIntensity = 0.34;
          flashLight.intensity = 7.0;
          bossHitTime = 0.55;

          const prevHP = monsterHP;
          monsterHP = Math.max(0, monsterHP - 1);

          // Explode the lost HP crystal orb!
          if (prevHP > 0 && hpOrbs[prevHP - 1]) {
            const worldPos = new THREE.Vector3();
            hpOrbs[prevHP - 1].getWorldPosition(worldPos);
            spawnBurst3D(worldPos.x, worldPos.y, worldPos.z, [0xff4757, 0xffa502, 0xffffff], 16, 4.0);
          }
          updateHpOrbs();

          // Big 3D impact explosion on Boss
          spawnBurst3D(
            bossHomeX - 0.2,
            bossHomeY + 1.55,
            0.9,
            [0xffd32a, 0x00f2fe, 0xff52b9, 0xffffff],
            36,
            7.2
          );

          if (monsterHP === 0) {
            bossDefeated = true;
            // Supernova defeat explosion + reveal 3D Treasure Chest
            spawnBurst3D(
              bossHomeX,
              bossHomeY + 1.6,
              0.5,
              [0xffeaa7, 0xf368e0, 0x00f2fe, 0xff9f43],
              48,
              8.5
            );
            setTimeout(() => {
              if (disposed) return;
              bossGroup.visible = false;
              chestGroup.visible = true;
              chestGroup.scale.setScalar(0.1);
              spawnBurst3D(bossHomeX, bossHomeY + 0.8, 0.8, [0xffd32a, 0xffeaa7, 0xffffff], 28, 5.5);
            }, 420);
          }
        },
      });
      return;
    }

    if (action === 'CHEST') {
      chestGroup.visible = true;
      chestOpenTarget = -Math.PI * 0.62;
      chestFountainTimer = 1.35;
      camZoomTarget = 1;
      flashLight.intensity = 6.5;
      spawnBurst3D(
        bossHomeX,
        bossHomeY + 1.1,
        0.7,
        [0xffd32a, 0xffeaa7, 0x00f2fe, 0xff6b81],
        45,
        7.5,
        8.5,
        true
      );
      return;
    }
  };

  const onWindowCommand = (e: Event) => {
    handleCommand((e as CustomEvent<GameCommand>).detail);
  };
  window.addEventListener(GAME_COMMAND, onWindowCommand);

  // ===================== RESIZE HANDLING =====================
  const onResize = () => {
    if (disposed || !renderer) return;
    const w = Math.max(1, parent.clientWidth || 1280);
    const h = Math.max(1, parent.clientHeight || 720);
    const aspect = w / h;
    camera.aspect = aspect;
    baseCamPos.z = 14.8 * Math.max(1, 1.65 / Math.max(0.8, aspect));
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

  // ===================== MAIN 3D RENDER LOOP =====================
  let lastTime = performance.now();

  const animate = (now: number) => {
    if (disposed || !renderer) return;
    animId = requestAnimationFrame(animate);

    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    const t = now * 0.001;

    // 1. Environment Animations
    runeRing.rotation.z = t * 0.35;
    heroBaseRing.rotation.z = -t * 0.8;
    bossBaseRing.rotation.z = t * 0.6;
    chestAura.rotation.z = -t * 1.1;

    planetGroup.rotation.y = t * 0.15;
    floatingCrystals.forEach((c, i) => {
      c.position.y = crystalPositions[i].y + Math.sin(t * 2.2 + i * 1.5) * 0.22;
      c.rotation.y = t * 0.9 + i;
    });

    clouds.forEach((cloud, i) => {
      cloud.position.y += Math.sin(t * 1.2 + i) * 0.0015;
    });

    starMeshes.forEach((star, i) => {
      const s = 0.65 + Math.sin(t * 3.2 + i * 1.7) * 0.35;
      star.scale.setScalar(s);
      star.rotation.y = t * 1.5 + i;
    });

    // Decay flash light
    if (flashLight.intensity > 0) {
      flashLight.intensity = Math.max(0, flashLight.intensity - dt * 14);
    }

    // 2. Hero Animations (Idle breathing, blinking, jumping, lunging)
    const blink = Math.sin(t * 1.7) > 0.97 ? 0.12 : 1;
    heroLeftEye.scale.y = blink;
    heroRightEye.scale.y = blink;

    magicOrbCore.rotation.x = t * 2.5;
    magicOrbCore.rotation.y = t * 3.1;
    magicOrbRing.rotation.x = Math.sin(t * 3) * 0.8;
    magicOrbRing.rotation.y = t * 4;
    capeMesh.rotation.x = 0.38 + Math.sin(t * 4.2) * 0.08;

    let heroOffsetX = 0;
    let heroOffsetY = Math.sin(t * 3.2) * 0.09;
    let heroRotY = 0.52;

    if (heroJumpTime > 0) {
      heroJumpTime = Math.max(0, heroJumpTime - dt);
      const p = 1 - heroJumpTime / 0.65;
      heroOffsetY += Math.sin(p * Math.PI) * 1.15;
      heroRotY = 0.52 + p * Math.PI * 2;
    }

    if (heroLungeTime > 0) {
      heroLungeTime = Math.max(0, heroLungeTime - dt);
      const p = Math.sin((1 - heroLungeTime / 0.42) * Math.PI);
      heroOffsetX = p * 1.35;
      rightArmPivot.rotation.x = -p * 1.2;
    } else {
      rightArmPivot.rotation.x = Math.sin(t * 3.2) * 0.12;
    }

    heroGroup.position.x = heroHomeX + heroOffsetX;
    heroBodyPivot.position.y = heroOffsetY;
    heroGroup.rotation.y = heroRotY;

    // 3. Boss Monster Animations
    if (bossGroup.visible) {
      const bossBob = Math.sin(t * 2.6 + 1.2) * 0.14;
      leftWing.rotation.y = Math.sin(t * 6.5) * 0.35;
      rightWing.rotation.y = -Math.sin(t * 6.5) * 0.35;
      crownGroup.rotation.y = t * 1.4;

      hpOrbs.forEach((orb, idx) => {
        orb.position.y = Math.sin(t * 4 + idx * 0.9) * 0.1;
        orb.rotation.y = t * 2.5 + idx;
      });

      if (bossDefeated) {
        bossGroup.scale.multiplyScalar(0.9);
        bossGroup.rotation.y += dt * 12;
      } else if (bossHitTime > 0) {
        bossHitTime = Math.max(0, bossHitTime - dt);
        const recoil = Math.sin((bossHitTime / 0.55) * Math.PI);
        bossGroup.position.x = bossHomeX + recoil * 0.65;
        bossBodyPivot.scale.set(1 + recoil * 0.22, 1 - recoil * 0.18, 1 + recoil * 0.22);
        bossBodyPivot.rotation.z = -recoil * 0.28;
      } else if (bossLaughTime > 0) {
        bossLaughTime = Math.max(0, bossLaughTime - dt);
        const laugh = Math.sin(bossLaughTime * 28) * 0.18;
        bossBodyPivot.position.y = bossBob + Math.abs(laugh) * 0.8;
        bossBodyPivot.scale.setScalar(1.08);
      } else {
        bossGroup.position.x = bossHomeX;
        bossBodyPivot.position.y = bossBob;
        bossBodyPivot.scale.set(1, 1, 1);
        bossBodyPivot.rotation.z = 0;
        bossGroup.rotation.y = -0.52 + Math.sin(t * 1.5) * 0.08;
      }
    }

    // 4. Treasure Chest Animations
    if (chestGroup.visible) {
      chestGroup.scale.lerp(new THREE.Vector3(1.12, 1.12, 1.12), Math.min(1, dt * 8));
      chestGroup.position.y = bossHomeY + Math.sin(t * 3.5) * 0.08;
      chestLidPivot.rotation.x += (chestOpenTarget - chestLidPivot.rotation.x) * Math.min(1, dt * 7);

      if (chestFountainTimer > 0) {
        chestFountainTimer = Math.max(0, chestFountainTimer - dt);
        if (Math.random() < 0.45) {
          spawnBurst3D(
            bossHomeX,
            bossHomeY + 1.05,
            0.55,
            [0xffd32a, 0xffeaa7, 0x00f2fe],
            4,
            5.8,
            8.5,
            true
          );
        }
      }
    }

    // 5. Update 3D Projectiles
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      p.progress += dt * 3.3;
      if (p.progress >= 1) {
        scene.remove(p.group);
        projectiles.splice(i, 1);
        p.onHit();
      } else {
        const curX = THREE.MathUtils.lerp(p.startX, p.targetX, p.progress);
        const curY =
          THREE.MathUtils.lerp(p.startY, p.targetY, p.progress) +
          Math.sin(p.progress * Math.PI) * 1.15;
        const curZ = THREE.MathUtils.lerp(p.startZ, p.targetZ, p.progress);
        p.group.position.set(curX, curY, curZ);
        p.group.rotation.z -= dt * 15;
        p.group.rotation.x += dt * 10;

        // Trail particle
        if (Math.random() < 0.7) {
          spawnBurst3D(curX, curY, curZ, [0x00f2fe, 0xffeaa7], 1, 1.2, 2.0);
        }
      }
    }

    // 6. Update 3D Particles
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

    // 7. Camera Motion & Shake
    const targetPos = baseCamPos.clone();
    if (camZoomTarget > 0) {
      targetPos.set(1.1, 3.1, 12.6);
    }
    camera.position.lerp(targetPos, Math.min(1, dt * 3.5));

    if (shakeTime > 0) {
      shakeTime = Math.max(0, shakeTime - dt);
      camera.position.x += (Math.random() - 0.5) * shakeIntensity;
      camera.position.y += (Math.random() - 0.5) * shakeIntensity;
    }
    camera.lookAt(baseLookAt);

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
    if (renderer) {
      renderer.dispose();
      if (renderer.domElement.parentNode === parent) {
        parent.removeChild(renderer.domElement);
      }
    }
  };
}
