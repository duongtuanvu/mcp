import * as THREE from 'three';
import { ELEMENTAL_SKILLS, getWorldForGrade, type SkillId, type WorldTheme } from './worlds';
import {
  createSkyDomeTexture,
  createToonKit,
  cssHex,
  disposeObject3D,
  makeCanvasTexture,
  seededRandom,
  syncInkViewport,
  calmHex,
  calmScenery,
  markFocal,
} from './core/threeCore';
import {
  addClouds,
  addFlowers,
  glowTexture,
  gradientTintGeo,
  groundTexture,
  mergeParts,
  P,
  place,
  scatter,
  starGeometry,
  tintGeo,
  treeGeo,
  type Placement,
} from './core/props';
import { createHeroRig, type HeroGender, type HeroRigAnimState } from './character/HeroRig';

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

export interface MountGameOptions {
  grade?: number;
  /** Hero look: boy (short spiky hair, jumpsuit) or girl (pigtails + bow, dress). */
  gender?: HeroGender;
  avatar?: number;
  /** Outfit colours from the outfit shop (defaults keep the classic blue suit / red cape). */
  suitColor?: number;
  capeColor?: number;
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

const shade = (hex: number, k: number) => new THREE.Color(hex).multiplyScalar(k).getHex();
const tintTo = (hex: number, to: number, k: number) => new THREE.Color(hex).lerp(new THREE.Color(to), k).getHex();

// Stylized stone-tile & magic-rune battle arena floor
function createArenaFloorTexture(baseHex: number, runeHex: number): THREE.CanvasTexture {
  return makeCanvasTexture(512, 512, (ctx) => {
    const base = new THREE.Color(baseHex);
    const grad = ctx.createRadialGradient(256, 256, 30, 256, 256, 256);
    grad.addColorStop(0, cssHex(base.clone().lerp(new THREE.Color(0xffffff), 0.3).getHex()));
    grad.addColorStop(0.7, cssHex(baseHex));
    grad.addColorStop(1, cssHex(base.clone().multiplyScalar(0.62).getHex()));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // Checkered stone tiles in concentric rings
    const rings = [78, 132, 184, 232];
    for (let ri = 0; ri < rings.length - 1; ri++) {
      const segs = 10 + ri * 6;
      for (let s = 0; s < segs; s++) {
        const a0 = (s / segs) * Math.PI * 2;
        const a1 = ((s + 1) / segs) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(256, 256, rings[ri + 1], a0, a1);
        ctx.arc(256, 256, rings[ri], a1, a0, true);
        ctx.closePath();
        ctx.fillStyle = (s + ri) % 2 === 0 ? 'rgba(255,255,255,0.13)' : 'rgba(10,6,40,0.12)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(12,8,44,0.35)';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
    }

    // Glowing rune ring
    const rune = cssHex(runeHex);
    ctx.save();
    ctx.shadowColor = rune;
    ctx.shadowBlur = 16;
    ctx.strokeStyle = rune;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(256, 256, 238, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(256, 256, 72, 0, Math.PI * 2);
    ctx.stroke();
    // Rune diamonds
    ctx.fillStyle = rune;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const x = 256 + Math.cos(a) * 208;
      const y = 256 + Math.sin(a) * 208;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a + Math.PI / 4);
      ctx.fillRect(-7, -7, 14, 14);
      ctx.restore();
    }
    // Centre star crest
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 46 : 19;
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      if (i === 0) ctx.moveTo(256 + Math.cos(a) * r, 256 + Math.sin(a) * r);
      else ctx.lineTo(256 + Math.cos(a) * r, 256 + Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  });
}

// Comic-book floating damage / callout sprite
function createCalloutSprite(text: string, fillCss: string, strokeCss = '#1a103b'): THREE.Sprite {
  const tex = makeCanvasTexture(512, 160, (ctx) => {
    ctx.font = '900 72px "Baloo 2", "Nunito", "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 16;
    ctx.strokeStyle = strokeCss;
    ctx.strokeText(text, 256, 84, 480);
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#ffffff';
    ctx.strokeText(text, 256, 82, 480);
    ctx.fillStyle = fillCss;
    ctx.fillText(text, 256, 82, 480);
  });
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, toneMapped: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(3.4, 1.06, 1);
  sprite.renderOrder = 20;
  return sprite;
}

function heartGeometry(size: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, -0.55);
  s.bezierCurveTo(-0.95, 0.05, -0.6, 0.8, 0, 0.32);
  s.bezierCurveTo(0.6, 0.8, 0.95, 0.05, 0, -0.55);
  const g = new THREE.ExtrudeGeometry(s, {
    depth: 0.24,
    bevelEnabled: true,
    bevelSize: 0.1,
    bevelThickness: 0.1,
    bevelSegments: 2,
    curveSegments: 8,
  });
  g.translate(0, 0, -0.12);
  g.scale(size, size, size);
  return g;
}

/** Bat-style wing in the XY plane, root at the origin, spreading towards +X (painted: membrane + bones). */
function wingGeometry(span: number, height: number, membrane: number, bone: number): THREE.BufferGeometry {
  const tips: Array<[number, number]> = [
    [span * 0.5, height],
    [span, height * 0.6],
    [span * 0.78, -height * 0.02],
    [span * 0.5, -height * 0.16],
    [span * 0.24, -height * 0.2],
  ];
  const s = new THREE.Shape();
  s.moveTo(0, 0.4);
  s.lineTo(tips[0][0], tips[0][1]);
  s.lineTo(tips[1][0], tips[1][1]);
  // deep scallops between the finger tips
  s.quadraticCurveTo(span * 0.78, height * 0.5, tips[2][0], tips[2][1]);
  s.quadraticCurveTo(span * 0.56, height * 0.42, tips[3][0], tips[3][1]);
  s.quadraticCurveTo(span * 0.32, height * 0.32, tips[4][0], tips[4][1]);
  s.quadraticCurveTo(span * 0.1, height * 0.18, 0, -0.3);
  s.closePath();
  const web = new THREE.ExtrudeGeometry(s, {
    depth: 0.08,
    bevelEnabled: true,
    bevelSize: 0.03,
    bevelThickness: 0.03,
    bevelSegments: 1,
    curveSegments: 6,
  });
  web.translate(0, 0, -0.04);
  const parts: THREE.BufferGeometry[] = [tintGeo(web, membrane)];
  tips.forEach(([tx, ty]) => {
    const len = Math.hypot(tx, ty);
    const boneGeo = new THREE.CylinderGeometry(0.035, 0.09, len, 6);
    boneGeo.translate(0, len / 2, 0);
    parts.push(place(tintGeo(boneGeo, bone), [0, 0.05, 0], [0, 0, -Math.atan2(tx, ty)]));
    parts.push(P.ball(0.07, bone, [tx, ty + 0.05, 0], 1, 6));
  });
  parts.push(P.ball(0.2, bone, [0, 0.05, 0], 1, 8));
  return mergeParts(parts);
}

/** World-flavoured decoration scattered around the arena rim. */
function decoGeometry(world: WorldTheme): THREE.BufferGeometry {
  const c = world.crystalColors;
  switch (world.bossStyle) {
    case 'slime': // lollipops
      return mergeParts([
        P.cyl(0.05, 0.05, 1.1, 0xffffff, [0, 0.55, 0], undefined, 6),
        P.cyl(0.42, 0.42, 0.16, c[0], [0, 1.35, 0], [Math.PI / 2, 0, 0], 16),
        P.torus(0.26, 0.05, 0xffffff, [0, 1.35, 0.09], undefined, 14),
        P.ball(0.1, 0xffffff, [0, 1.35, 0.1], [1, 1, 0.5], 6),
        P.cyl(0.04, 0.04, 0.7, 0xffffff, [0.5, 0.35, 0.2], [0, 0, -0.2], 6),
        P.ball(0.26, c[1], [0.57, 0.82, 0.2], 1, 8),
      ]);
    case 'octo': // coral
      return mergeParts([
        P.cyl(0.12, 0.18, 0.9, c[2], [0, 0.45, 0], undefined, 7),
        P.cyl(0.09, 0.12, 0.7, c[2], [0.28, 0.85, 0], [0, 0, -0.7], 7),
        P.cyl(0.09, 0.12, 0.6, c[2], [-0.25, 0.75, 0.05], [0, 0, 0.8], 7),
        P.ball(0.15, 0xffffff, [0, 0.95, 0], 1, 6),
        P.ball(0.13, 0xffffff, [0.52, 1.05, 0], 1, 6),
        P.ball(0.13, 0xffffff, [-0.47, 0.92, 0.05], 1, 6),
        P.ball(0.3, c[0], [0.5, 0.2, 0.35], [1, 0.6, 1], 8),
      ]);
    case 'dragon': // mini volcano rocks
      return mergeParts([
        P.cone(0.7, 0.9, 0x5a3550, [0, 0.45, 0], undefined, 7),
        P.cyl(0.26, 0.3, 0.12, c[0], [0, 0.88, 0], undefined, 7),
        P.ball(0.16, c[1], [0, 0.98, 0], 1, 6),
        place(tintGeo(new THREE.DodecahedronGeometry(0.32, 0), 0x6b3f5e), [0.62, 0.22, 0.25], [0.4, 0.3, 0.2]),
      ]);
    case 'golem': // ice crystals
      return mergeParts([
        place(tintGeo(new THREE.OctahedronGeometry(0.34, 0), c[0]), [0, 0.6, 0], [0, 0.4, 0.08], [1, 2.1, 1]),
        place(tintGeo(new THREE.OctahedronGeometry(0.24, 0), c[1]), [0.4, 0.36, 0.1], [0, 0, -0.4], [1, 1.9, 1]),
        place(tintGeo(new THREE.OctahedronGeometry(0.2, 0), c[3]), [-0.36, 0.3, 0.12], [0, 0, 0.5], [1, 1.8, 1]),
      ]);
    default: // energy crystals
      return mergeParts([
        place(tintGeo(new THREE.OctahedronGeometry(0.32, 0), c[0]), [0, 0.62, 0], [0, 0.3, 0.1], [1, 2.0, 1]),
        place(tintGeo(new THREE.OctahedronGeometry(0.22, 0), c[1]), [0.42, 0.36, 0.08], [0, 0, -0.45], [1, 1.9, 1]),
        place(tintGeo(new THREE.OctahedronGeometry(0.2, 0), c[2]), [-0.38, 0.32, 0.1], [0, 0, 0.5], [1, 1.8, 1]),
        P.torus(0.5, 0.04, c[3], [0, 0.08, 0], [Math.PI / 2, 0, 0], 16),
      ]);
  }
}

export function mountGame(parent: HTMLElement, options?: MountGameOptions) {
  let disposed = false;
  let animId = 0;
  const world = getWorldForGrade(options?.grade ?? 3);
  const rnd = seededRandom(100 + world.grade);

  parent.innerHTML = '';

  const width = parent.clientWidth || 1280;
  const height = parent.clientHeight || 720;

  // ===================== SCENE & GRADIENT SKY DOME =====================
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(calmHex(world.skyColor));
  scene.fog = new THREE.FogExp2(calmHex(world.fogColor), 0.011);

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

  // ===================== DYNAMIC 3/4 ACTION BATTLE CAMERA =====================
  // Over-the-shoulder diagonal RPG camera: Hero in foreground-left, Boss in midground-right!
  const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 220);
  const idleCamPos = new THREE.Vector3(-4.1, 4.15, 10.6);
  const idleLookAt = new THREE.Vector3(0.45, 1.35, -0.4);
  const currentLookAt = idleLookAt.clone();
  const desiredCamPos = idleCamPos.clone();
  const desiredLookAt = idleLookAt.clone();
  camera.position.copy(idleCamPos);
  camera.lookAt(idleLookAt);

  // Renderer
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height, false);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.0;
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

  const skyTex = createSkyDomeTexture(calmHex(world.skyColor), calmHex(skyMidColor), calmHex(skyBotColor), true);
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(90, 28, 20),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, toneMapped: false, depthWrite: false })
  );
  skyDome.renderOrder = -10;
  scene.add(skyDome);

  // ===================== CEL-SHADING KIT & LIGHTING =====================
  const kit = createToonKit(0x1d1440);
  const { toonMat, addCartoonMesh, paintMat } = kit;

  const hemiLight = new THREE.HemisphereLight(0xffffff, tintTo(world.fogColor, 0xffffff, 0.35), 1.55);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff3dc, 2.1);
  sunLight.position.set(-2, 15, 12);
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
  sunLight.shadow.bias = -0.0008;
  sunLight.shadow.normalBias = 0.03;
  sunLight.shadow.radius = 2.5;
  scene.add(sunLight);

  const bossRim = new THREE.PointLight(world.bossAccent, 10, 14, 1.8);
  bossRim.position.set(4.6, 4.6, -3.2);
  scene.add(bossRim);

  // One reusable light for flashes AND projectile glow (adding/removing lights at
  // runtime would force every material to recompile -> visible hitch on phones).
  const flashLight = new THREE.PointLight(0xffe680, 0, 22, 1.6);
  flashLight.position.set(1.5, 3.5, 1.5);
  scene.add(flashLight);
  const flashHome = flashLight.position.clone();
  let flashValue = 0;

  // ===================== FLOATING BATTLE ISLAND =====================
  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  const islandGroup = new THREE.Group();
  islandGroup.position.set(0, -0.35, 0);
  worldGroup.add(islandGroup);

  // Lush outer meadow rim
  const grassTex = groundTexture(world.grassColor, 5, 30 + world.grade);
  const rimSide = toonMat(shade(world.grassColor, 0.72));
  const outerRim = new THREE.Mesh(new THREE.CylinderGeometry(8.4, 7.7, 0.85, 40), [
    rimSide,
    new THREE.MeshToonMaterial({ map: grassTex, gradientMap: kit.gradientMap }),
    rimSide,
  ]);
  outerRim.position.y = 0.72;
  outerRim.receiveShadow = true;
  islandGroup.add(outerRim);

  // Textured stone-rune battle floor
  const arenaTex = createArenaFloorTexture(tintTo(world.arenaColor, 0xffffff, 0.12), world.runeColor);
  const arenaTopMat = new THREE.MeshToonMaterial({ map: arenaTex, gradientMap: kit.gradientMap });
  const arenaSideMat = toonMat(shade(world.arenaColor, 0.7));
  const arenaMesh = new THREE.Mesh(new THREE.CylinderGeometry(6.35, 6.65, 0.35, 44), [
    arenaSideMat,
    arenaTopMat,
    arenaSideMat,
  ]);
  arenaMesh.position.y = 1.24;
  arenaMesh.receiveShadow = true;
  islandGroup.add(arenaMesh);

  // Golden arena border
  const borderRing = new THREE.Mesh(new THREE.TorusGeometry(6.42, 0.15, 8, 56), toonMat(0xffd32a, 0xffa801, 0.3));
  borderRing.rotation.x = Math.PI / 2;
  borderRing.position.y = 1.4;
  islandGroup.add(borderRing);

  // Sculpted rock underside with hanging crystals
  const rockGeo = mergeParts([
    gradientTintGeo(
      place(new THREE.ConeGeometry(7.7, 5.6, 11), [0, -2.5, 0], [Math.PI, 0, 0]),
      shade(world.rockColor, 0.55),
      world.rockColor
    ),
    gradientTintGeo(
      place(new THREE.ConeGeometry(3.2, 3.6, 7), [3.4, -2.3, 1.2], [Math.PI, 0.5, 0.12]),
      shade(world.rockColor, 0.5),
      tintTo(world.rockColor, 0xffffff, 0.12)
    ),
    gradientTintGeo(
      place(new THREE.ConeGeometry(2.6, 3.0, 7), [-3.8, -2.0, -0.6], [Math.PI, 0.2, -0.1]),
      shade(world.rockColor, 0.5),
      tintTo(world.rockColor, 0xffffff, 0.12)
    ),
    place(tintGeo(new THREE.OctahedronGeometry(0.42, 0), world.crystalColors[0]), [2.0, -3.6, 2.6], [0, 0.3, 0], [1, 2.2, 1]),
    place(tintGeo(new THREE.OctahedronGeometry(0.34, 0), world.crystalColors[1]), [-2.6, -3.1, 2.2], [0, 0.7, 0], [1, 2.2, 1]),
    place(tintGeo(new THREE.OctahedronGeometry(0.3, 0), world.crystalColors[2]), [0.2, -4.4, 1.6], [0, 0.1, 0], [1, 2.4, 1]),
  ]);
  const rockMain = new THREE.Mesh(rockGeo, paintMat);
  islandGroup.add(rockMain);

  // 4 stone pillars with magic torches around the back of the arena
  const torchFlames: THREE.Mesh[] = [];
  const pillarAngles = [-2.55, -1.9, -1.25, -0.6];
  const pillarStone = tintTo(world.arenaColor, 0xffffff, 0.3);
  const pillarParts: THREE.BufferGeometry[] = [];
  const flameGeo = mergeParts([
    P.cone(0.26, 0.62, 0xffffff, [0, 0.2, 0], undefined, 7),
    P.ball(0.26, 0xffffff, [0, -0.08, 0], [1, 0.8, 1], 7),
  ]);
  const flameMat = new THREE.MeshBasicMaterial({ color: world.runeColor });
  const glowTex = glowTexture();
  pillarAngles.forEach((ang) => {
    const px = Math.cos(ang) * 6.95;
    const pz = Math.sin(ang) * 6.95;
    pillarParts.push(
      P.cyl(0.46, 0.52, 0.3, shade(pillarStone, 0.8), [px, 1.3, pz], undefined, 8),
      P.cyl(0.29, 0.36, 2.0, pillarStone, [px, 2.3, pz], undefined, 8),
      P.cyl(0.46, 0.3, 0.24, 0xffd32a, [px, 3.4, pz], undefined, 8),
      P.cyl(0.4, 0.44, 0.1, shade(pillarStone, 0.8), [px, 3.56, pz], undefined, 8)
    );
    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(px, 3.95, pz);
    islandGroup.add(flame);
    torchFlames.push(flame);

    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: world.runeColor,
        transparent: true,
        opacity: 0.6,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    glow.scale.setScalar(2.2);
    glow.position.set(px, 3.95, pz);
    islandGroup.add(glow);
  });
  addCartoonMesh(islandGroup, mergeParts(pillarParts), paintMat, 0.03);

  // Background landmark on the far edge: crystal gate with twin towers
  const landmarkGroup = new THREE.Group();
  landmarkGroup.position.set(0.6, 1.15, -7.2);
  islandGroup.add(landmarkGroup);
  const gateStone = tintTo(world.rockColor, 0xffffff, 0.38);
  const gateDark = tintTo(world.rockColor, 0xffffff, 0.18);
  const gateParts: THREE.BufferGeometry[] = [
    P.box(4.9, 0.7, 0.9, gateStone, [0, 3.85, 0]),
    P.box(5.2, 0.2, 1.1, gateDark, [0, 4.28, 0]),
    P.box(3.4, 3.4, 0.3, shade(world.skyColor, 1.4), [0, 1.8, -0.2]),
  ];
  [-1, 1].forEach((side) => {
    gateParts.push(
      P.cyl(0.6, 0.74, 4.4, gateStone, [side * 2.3, 2.2, 0], undefined, 10),
      P.cyl(0.78, 0.6, 0.32, gateDark, [side * 2.3, 4.5, 0], undefined, 10),
      P.cone(0.95, 1.7, world.bossAccent, [side * 2.3, 5.5, 0], undefined, 10),
      P.ball(0.14, 0xffd32a, [side * 2.3, 6.4, 0], 1, 6),
      P.rbox(0.36, 0.6, 0.12, 0.05, 0xffeaa7, [side * 2.3, 3.2, 0.62])
    );
  });
  for (let i = 0; i < 5; i++) {
    gateParts.push(P.box(0.5, 0.36, 0.5, gateStone, [-1.6 + i * 0.8, 4.52, 0]));
  }
  addCartoonMesh(landmarkGroup, mergeParts(gateParts), paintMat, 0.035);
  const archGem = addCartoonMesh(
    landmarkGroup,
    new THREE.OctahedronGeometry(0.6, 0),
    toonMat(world.runeColor, world.runeColor, 0.85),
    0.035
  );
  archGem.position.set(0, 2.4, 0.2);
  archGem.scale.set(1, 1.5, 1);
  const gateGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTex,
      color: world.runeColor,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  gateGlow.scale.setScalar(5.2);
  gateGlow.position.set(0, 2.4, 0.1);
  landmarkGroup.add(gateGlow);

  // Trees, themed decorations, mushrooms & flowers around the rim
  const snowy = world.grade === 4;
  const treeItems: Placement[] = [
    { x: -6.3, y: 1.15, z: -3.7, s: 1.2, ry: 0.5 },
    { x: 6.4, y: 1.15, z: -3.6, s: 1.15, ry: 2.2 },
    { x: -7.3, y: 1.15, z: 0.5, s: 0.95, ry: 4.0 },
    { x: 7.3, y: 1.15, z: 0.9, s: 1.0, ry: 1.2 },
    { x: -4.2, y: 1.15, z: -6.2, s: 0.9, ry: 3.1 },
    { x: 5.4, y: 1.15, z: -5.6, s: 0.85, ry: 5.0 },
  ];
  scatter(
    kit,
    islandGroup,
    snowy
      ? treeGeo('pine', world.treeColor, 0xffffff, 0x7fa8d9)
      : treeGeo('round', world.treeColor, tintTo(world.treeColor, 0xffffff, 0.4), 0x9c5a3c),
    paintMat,
    treeItems,
    { ink: 0.035 }
  );

  const decoItems: Placement[] = [
    { x: -6.9, y: 1.15, z: 2.6, s: 1.0, ry: 0.6 },
    { x: 6.9, y: 1.15, z: 2.9, s: 1.1, ry: -0.8 },
    { x: -7.5, y: 1.15, z: -1.6, s: 0.85, ry: 1.0 },
    { x: 7.6, y: 1.15, z: -1.4, s: 0.9, ry: -1.2 },
    { x: -2.2, y: 1.15, z: -7.3, s: 0.9, ry: 0.2 },
    { x: 3.9, y: 1.15, z: -6.7, s: 0.8, ry: -0.3 },
  ];
  scatter(kit, islandGroup, decoGeometry(world), paintMat, decoItems, { ink: 0.028 });

  // Glowing mushrooms (one painted mesh)
  const mushParts: THREE.BufferGeometry[] = [];
  [
    [-5.9, 2.3, 0.75],
    [-5.3, 2.9, 0.5],
    [6.0, 2.1, 0.8],
    [5.2, -4.7, 0.65],
    [-5.0, -5.0, 0.6],
  ].forEach(([mx, mz, ms], idx) => {
    const col = world.crystalColors[idx % 4];
    mushParts.push(
      P.cyl(0.13 * ms, 0.18 * ms, 0.42 * ms, 0xfff5e6, [mx, 1.15 + 0.21 * ms, mz], undefined, 7),
      P.dome(0.44 * ms, col, [mx, 1.15 + 0.38 * ms, mz], [1, 0.8, 1], 10),
      P.ball(0.07 * ms, 0xffffff, [mx + 0.18 * ms, 1.15 + 0.62 * ms, mz + 0.2 * ms], 1, 5),
      P.ball(0.06 * ms, 0xffffff, [mx - 0.2 * ms, 1.15 + 0.58 * ms, mz + 0.14 * ms], 1, 5)
    );
  });
  addCartoonMesh(islandGroup, mergeParts(mushParts), paintMat, 0.022);

  const rimFlowers: Placement[] = [];
  for (let i = 0; i < 26; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 7.0 + rnd() * 0.9;
    rimFlowers.push({ x: Math.cos(a) * r, y: 1.15, z: Math.sin(a) * r, ry: rnd() * 6, s: 1.1 + rnd() * 0.7 });
  }
  addFlowers(kit, islandGroup, rimFlowers, [world.crystalColors[0], 0xffffff, world.crystalColors[1], world.crystalColors[2]]);

  // Distant floating sky islands with energy falls for depth
  const distantIslands: THREE.Group[] = [];
  const bgIslandConfigs = [
    { x: -13.5, y: 2.8, z: -15.5, s: 1.15 },
    { x: 14.2, y: 3.6, z: -17.0, s: 1.3 },
    { x: 0.5, y: 6.4, z: -24.0, s: 1.45 },
  ];
  const fallMat = new THREE.MeshBasicMaterial({ color: world.runeColor, transparent: true, opacity: 0.5 });
  const fallGeo = new THREE.CylinderGeometry(0.32, 0.14, 7.5, 8);
  bgIslandConfigs.forEach((cfg, idx) => {
    const di = new THREE.Group();
    di.position.set(cfg.x, cfg.y, cfg.z);
    di.scale.setScalar(cfg.s);
    const crown = world.crystalColors[idx % 4];
    const geo = mergeParts([
      P.cyl(2.6, 2.25, 0.65, world.grassColor, [0, 0, 0], undefined, 14),
      gradientTintGeo(
        place(new THREE.ConeGeometry(2.3, 3.2, 8), [0, -1.9, 0], [Math.PI, 0, 0]),
        shade(world.rockColor, 0.55),
        world.rockColor
      ),
      P.cyl(0.12, 0.18, 0.7, 0x9c5a3c, [-0.6, 0.65, -0.3], undefined, 6),
      P.ball(0.8, crown, [-0.6, 1.5, -0.3], 1, 9),
      P.ball(0.5, tintTo(crown, 0xffffff, 0.35), [-0.3, 2.05, -0.2], 1, 8),
      P.ball(0.42, shade(world.grassColor, 0.85), [0.9, 0.5, 0.6], [1, 0.7, 1], 7),
    ]);
    di.add(new THREE.Mesh(geo, paintMat));
    const fall = new THREE.Mesh(fallGeo, fallMat);
    fall.position.set(0.6, -3.5, 1.8);
    di.add(fall);
    scene.add(di);
    distantIslands.push(di);
  });

  // Ringed planet & drifting clouds
  const planetGroup = new THREE.Group();
  planetGroup.position.set(11.5, 9.2, -24);
  scene.add(planetGroup);
  const planetMesh = new THREE.Mesh(
    gradientTintGeo(new THREE.SphereGeometry(2.3, 20, 16), shade(world.planetColor, 0.7), tintTo(world.planetColor, 0xffffff, 0.3)),
    new THREE.MeshToonMaterial({
      color: 0xffffff,
      vertexColors: true,
      gradientMap: kit.gradientMap,
      emissive: world.planetColor,
      emissiveIntensity: 0.25,
    })
  );
  const planetRing = new THREE.Mesh(new THREE.TorusGeometry(3.5, 0.2, 8, 40), toonMat(0xffeaa7, 0xfdcb6e, 0.4));
  planetRing.rotation.x = Math.PI * 0.35;
  planetRing.rotation.y = -Math.PI * 0.18;
  planetRing.scale.z = 0.4;
  planetGroup.add(planetMesh, planetRing);

  const clouds = addClouds(kit, scene, 8, 34, 3.5, 60 + world.grade, tintTo(skyBotColor, 0xffffff, 0.7), 0.62);

  // Ambient fireflies / magic motes (single instanced mesh)
  const MOTES = 26;
  const moteMesh = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(0.09, 0),
    new THREE.MeshBasicMaterial({ color: 0xffffff }),
    MOTES
  );
  moteMesh.frustumCulled = false;
  const motes: { x: number; y: number; z: number; phase: number }[] = [];
  const tmpColor = new THREE.Color();
  for (let i = 0; i < MOTES; i++) {
    motes.push({
      x: ((i * 29) % 14) - 7,
      y: 1.5 + ((i * 17) % 5),
      z: ((i * 23) % 10) - 5,
      phase: i * 0.7,
    });
    moteMesh.setColorAt(i, tmpColor.setHex(world.crystalColors[i % 4]));
  }
  scene.add(moteMesh);
  const moteMatrix = new THREE.Matrix4();
  const moteQuat = new THREE.Quaternion();
  const motePos = new THREE.Vector3();
  const moteScale = new THREE.Vector3(1, 1, 1);
  const yAxis = new THREE.Vector3(0, 1, 0);

  // ===================== HERO (FOREGROUND-LEFT, FACING BOSS) =====================
  const heroHome = new THREE.Vector3(-2.35, 1.04, 2.25);
  const bossHome = new THREE.Vector3(2.35, 1.04, -2.05);
  const heroToBossAngle = Math.atan2(bossHome.x - heroHome.x, bossHome.z - heroHome.z);
  const bossToHeroAngle = Math.atan2(heroHome.x - bossHome.x, heroHome.z - bossHome.z);
  const HERO_SCALE = 0.96;

  const heroGroup = new THREE.Group();
  heroGroup.position.copy(heroHome);
  heroGroup.rotation.y = heroToBossAngle;
  scene.add(heroGroup);

  const heroBaseRing = new THREE.Mesh(
    new THREE.RingGeometry(0.95, 1.2, 32),
    new THREE.MeshBasicMaterial({ color: 0x00f2fe, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
  );
  heroBaseRing.rotation.x = -Math.PI / 2;
  heroBaseRing.position.y = 0.05;
  heroGroup.add(heroBaseRing);

  // Power charge pillar aura (lights up on CORRECT)
  const heroChargePillar = new THREE.Mesh(
    new THREE.CylinderGeometry(1.2, 1.3, 4.2, 20, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xffd32a,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  heroChargePillar.position.y = 2.1;
  heroGroup.add(heroChargePillar);

  // Magic shield bubble
  const heroShieldBubble = new THREE.Mesh(
    new THREE.SphereGeometry(1.8, 22, 18),
    new THREE.MeshStandardMaterial({
      color: 0x00f2fe,
      emissive: 0x00f2fe,
      emissiveIntensity: 0.5,
      transparent: true,
      opacity: 0.26,
      roughness: 0.1,
      depthWrite: false,
    })
  );
  heroShieldBubble.position.y = 1.5;
  heroShieldBubble.visible = false;
  heroShieldBubble.renderOrder = 5;
  heroGroup.add(heroShieldBubble);

  const hero = createHeroRig(
    kit,
    options?.suitColor ?? 0x3742fa,
    options?.capeColor ?? 0xff4757,
    options?.gender ?? 'boy',
    options?.avatar
  );
  hero.root.scale.setScalar(HERO_SCALE);
  heroGroup.add(hero.root);

  // Magic star wand, held in the hand nearest the battle camera
  const wandGroup = new THREE.Group();
  wandGroup.rotation.x = 1.95;
  hero.parts.leftHand.add(wandGroup);
  addCartoonMesh(
    wandGroup,
    mergeParts([
      P.cyl(0.045, 0.055, 0.95, 0xffffff, [0, 0.3, 0], undefined, 7),
      P.ball(0.08, 0xffd32a, [0, -0.18, 0], 1, 6),
      P.torus(0.07, 0.03, 0xffd32a, [0, 0.72, 0], [Math.PI / 2, 0, 0], 8),
    ]),
    paintMat,
    0.016
  );
  const wandStar = addCartoonMesh(wandGroup, starGeometry(0.27, 0.12, 0.12), toonMat(0xffe45c, 0xffc21a, 0.9), 0.02);
  wandStar.position.y = 0.98;
  const wandHalo = new THREE.Mesh(
    new THREE.TorusGeometry(0.4, 0.035, 6, 20),
    new THREE.MeshBasicMaterial({ color: 0x7ef9ff })
  );
  wandHalo.position.y = 0.98;
  wandGroup.add(wandHalo);

  // Cute floating fairy star companion
  const starPetGroup = new THREE.Group();
  starPetGroup.position.set(1.35, 2.75, -0.15);
  heroGroup.add(starPetGroup);
  const petBody = addCartoonMesh(starPetGroup, starGeometry(0.32, 0.16, 0.2), toonMat(0xffe45c, 0xffc21a, 0.7), 0.022);
  const petFace = new THREE.Mesh(
    mergeParts([
      P.ball(0.045, 0x2a1710, [-0.08, 0.02, 0.12], [1, 1.3, 0.5], 6),
      P.ball(0.045, 0x2a1710, [0.08, 0.02, 0.12], [1, 1.3, 0.5], 6),
      P.ball(0.04, 0xff8fa3, [-0.15, -0.05, 0.11], [1, 0.6, 0.4], 5),
      P.ball(0.04, 0xff8fa3, [0.15, -0.05, 0.11], [1, 0.6, 0.4], 5),
    ]),
    new THREE.MeshBasicMaterial({ vertexColors: true })
  );
  petBody.add(petFace);
  const petWingGeo = place(new THREE.SphereGeometry(0.2, 8, 6), [0.2, 0, 0], [0, 0, 0], [1, 0.55, 0.2]);
  const petWingMat = toonMat(0xffffff, 0x7ef9ff, 0.5);
  const petWingL = new THREE.Mesh(petWingGeo, petWingMat);
  petWingL.position.set(-0.2, 0.05, -0.08);
  petWingL.rotation.y = Math.PI;
  const petWingR = new THREE.Mesh(petWingGeo, petWingMat);
  petWingR.position.set(0.2, 0.05, -0.08);
  starPetGroup.add(petWingL, petWingR);

  // ===================== WORLD-SPECIFIC BOSS MONSTER (MIDGROUND-RIGHT) =====================
  const bossGroup = new THREE.Group();
  bossGroup.position.copy(bossHome);
  bossGroup.rotation.y = bossToHeroAngle;
  scene.add(bossGroup);

  const bossBaseRing = new THREE.Mesh(
    new THREE.RingGeometry(1.5, 1.85, 36),
    new THREE.MeshBasicMaterial({ color: world.bossAccent, side: THREE.DoubleSide, transparent: true, opacity: 0.8 })
  );
  bossBaseRing.rotation.x = -Math.PI / 2;
  bossBaseRing.position.y = 0.05;
  bossGroup.add(bossBaseRing);

  const bossBodyPivot = new THREE.Group();
  bossGroup.add(bossBodyPivot);

  const bossMainMat = toonMat(world.bossPrimary, world.bossPrimary, 0.16);
  const bossSubMat = toonMat(world.bossSecondary, world.bossSecondary, 0.16);
  const bossAccentMat = toonMat(world.bossAccent, world.bossAccent, 0.35);
  const bossDark = shade(world.bossPrimary, 0.5);
  const BOSS_INK = 0.04;
  const LID_OPEN = -1.2;

  const style = world.bossStyle;
  const bossTentacles: THREE.Object3D[] = [];
  const bossSpinners: { obj: THREE.Object3D; speed: number }[] = [];
  let bossPulse: THREE.Object3D | null = null;
  let leftWing: THREE.Object3D | null = null;
  let rightWing: THREE.Object3D | null = null;
  let crownSpins = true;
  let bossTopY = 4.1;
  let face = { x: 0.56, y: 2.18, z: 1.28, r: 0.4, mouthY: 1.5, mouthZ: 1.42, mouthW: 0.5 };
  let armPos: [number, number, number] = [1.6, 1.55, 0.55];

  const crownGroup = new THREE.Group();
  bossBodyPivot.add(crownGroup);

  const goldCrownGeo = () => {
    const parts: THREE.BufferGeometry[] = [P.cyl(0.66, 0.52, 0.34, 0xffd43b, [0, 0, 0], undefined, 10)];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      parts.push(P.cone(0.17, 0.42, 0xffd43b, [Math.sin(a) * 0.56, 0.34, Math.cos(a) * 0.56], undefined, 6));
      parts.push(P.ball(0.085, i % 2 === 0 ? 0xff4d6d : 0x4dd6ff, [Math.sin(a) * 0.56, 0.58, Math.cos(a) * 0.56], 1, 6));
    }
    parts.push(P.ball(0.13, 0xff4d6d, [0, 0, 0.6], [1, 1, 0.6], 6));
    return mergeParts(parts);
  };

  if (style === 'slime') {
    // Wobbly gumdrop king with candy sprinkles
    const profile: Array<[number, number]> = [
      [0, 0.02],
      [1.45, 0.04],
      [1.82, 0.3],
      [1.8, 0.8],
      [1.6, 1.6],
      [1.22, 2.3],
      [0.64, 2.8],
      [0, 2.95],
    ];
    const radiusAt = (y: number) => {
      for (let i = 1; i < profile.length; i++) {
        if (y <= profile[i][1]) {
          const [r0, y0] = profile[i - 1];
          const [r1, y1] = profile[i];
          return r0 + ((y - y0) / (y1 - y0)) * (r1 - r0);
        }
      }
      return 0;
    };
    const bodyParts: THREE.BufferGeometry[] = [
      new THREE.LatheGeometry(
        profile.map(([r, y]) => new THREE.Vector2(r, y)),
        24
      ),
    ];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + 0.3;
      bodyParts.push(
        place(new THREE.SphereGeometry(0.36, 8, 6), [Math.sin(a) * 1.78, 0.14, Math.cos(a) * 1.78], [0, 0, 0], [1.2, 0.5, 1.2])
      );
    }
    const body = addCartoonMesh(bossBodyPivot, mergeParts(bodyParts), bossMainMat, BOSS_INK);
    body.scale.z = 0.94;

    const sprinkles: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 16; i++) {
      const a = rnd() * Math.PI * 2;
      const y = 0.5 + rnd() * 2.0;
      const r = radiusAt(y) + 0.02;
      // keep the face area clear
      if (Math.abs(Math.sin(a)) < 0.75 && Math.cos(a) > 0 && y > 0.9 && y < 2.4) continue;
      sprinkles.push(
        place(
          tintGeo(new THREE.CapsuleGeometry(0.05, 0.14, 2, 5), world.crystalColors[i % 4]),
          [Math.sin(a) * r, y, Math.cos(a) * r * 0.94],
          [rnd() * 3, rnd() * 3, rnd() * 3]
        )
      );
    }
    bossBodyPivot.add(new THREE.Mesh(mergeParts(sprinkles), paintMat));

    const gloss = new THREE.Mesh(
      mergeParts([
        P.ball(0.34, 0xffffff, [-0.82, 2.25, 0.78], [1, 0.6, 0.3], 8),
        P.ball(0.13, 0xffffff, [-1.12, 1.92, 0.92], [1, 0.8, 0.3], 6),
      ]),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false })
    );
    bossBodyPivot.add(gloss);

    addCartoonMesh(crownGroup, goldCrownGeo(), paintMat, 0.03);
    crownGroup.position.set(0, 3.08, 0);
    face = { x: 0.56, y: 1.86, z: 1.3, r: 0.4, mouthY: 1.18, mouthZ: 1.5, mouthW: 0.5 };
    armPos = [1.72, 1.3, 0.55];
    bossTopY = 4.0;
  } else if (style === 'octo') {
    const head = addCartoonMesh(bossBodyPivot, new THREE.SphereGeometry(1.5, 24, 18), bossMainMat, BOSS_INK);
    head.scale.set(1.08, 1.12, 1.0);
    head.position.y = 2.0;

    const tentacleSet = (offset: number) => {
      const parts: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 3; i++) {
        const a = ((i * 2 + offset) / 6) * Math.PI * 2 + 0.26;
        const sx = Math.sin(a);
        const cz = Math.cos(a);
        const leg = place(new THREE.CapsuleGeometry(0.27, 0.8, 4, 8), [0, 0, 0], [0, 0, 1.0]);
        leg.rotateY(a - Math.PI / 2);
        leg.translate(sx * 1.2, 0.5, cz * 1.2);
        parts.push(leg);
        parts.push(place(new THREE.SphereGeometry(0.3, 8, 6), [sx * 1.78, 0.28, cz * 1.78], [0, 0, 0], [1, 0.8, 1]));
      }
      return addCartoonMesh(bossBodyPivot, mergeParts(parts), bossMainMat, BOSS_INK);
    };
    bossTentacles.push(tentacleSet(0), tentacleSet(1));

    const belly = new THREE.Mesh(new THREE.SphereGeometry(1.0, 16, 12), bossSubMat);
    belly.scale.set(1.0, 0.7, 0.4);
    belly.position.set(0, 1.25, 1.18);
    bossBodyPivot.add(belly);

    // Captain's hat
    addCartoonMesh(
      crownGroup,
      mergeParts([
        P.cyl(1.0, 0.74, 0.42, 0xffffff, [0, 0.36, 0], undefined, 16),
        P.cyl(0.76, 0.76, 0.26, 0x1f2f66, [0, 0.06, 0], undefined, 16),
        P.cyl(0.84, 0.84, 0.07, 0x141b3d, [0, -0.06, 0.34], undefined, 16),
        P.star(0.2, 0.09, 0.08, 0xffd43b, [0, 0.12, 0.78]),
        P.torus(0.77, 0.035, 0xffd43b, [0, 0.19, 0], [Math.PI / 2, 0, 0], 20),
      ]),
      paintMat,
      0.03
    );
    crownGroup.position.set(0, 3.5, 0.1);
    crownGroup.rotation.set(-0.12, 0, 0.14);
    crownSpins = false;
    face = { x: 0.58, y: 2.25, z: 1.38, r: 0.42, mouthY: 1.55, mouthZ: 1.44, mouthW: 0.46 };
    armPos = [1.66, 1.6, 0.5];
    bossTopY = 4.45;
  } else if (style === 'dragon') {
    const bodyGeo = mergeParts([
      place(new THREE.SphereGeometry(1.52, 24, 18), [0, 1.62, 0], [0, 0, 0], [1.06, 1.14, 0.98]),
      // snout
      place(new THREE.SphereGeometry(0.64, 14, 10), [0, 1.72, 1.3], [0, 0, 0], [1.25, 0.82, 1]),
      // tail
      place(new THREE.ConeGeometry(0.62, 2.0, 10), [0, 0.75, -1.9], [-1.15, 0, 0]),
      // feet
      place(new THREE.SphereGeometry(0.48, 12, 8), [-0.76, 0.26, 0.3], [0, 0, 0], [1.1, 0.6, 1.4]),
      place(new THREE.SphereGeometry(0.48, 12, 8), [0.76, 0.26, 0.3], [0, 0, 0], [1.1, 0.6, 1.4]),
    ]);
    addCartoonMesh(bossBodyPivot, bodyGeo, bossMainMat, BOSS_INK);

    const belly = new THREE.Mesh(new THREE.SphereGeometry(1.04, 18, 14), bossSubMat);
    belly.scale.set(1.0, 0.95, 0.5);
    belly.position.set(0, 1.25, 1.12);
    bossBodyPivot.add(belly);

    const cream = 0xfff0c9;
    const trimParts: THREE.BufferGeometry[] = [
      // horns
      P.cone(0.24, 1.2, cream, [-0.92, 3.1, -0.05], [-0.35, 0, 0.5], 8),
      P.cone(0.24, 1.2, cream, [0.92, 3.1, -0.05], [-0.35, 0, -0.5], 8),
      // tail tip + claws
      place(tintGeo(new THREE.OctahedronGeometry(0.4, 0), world.bossAccent), [0, 1.2, -2.85], [0.4, 0, 0], [1, 1.4, 0.6]),
    ];
    [-1, 1].forEach((side) => {
      for (let i = -1; i <= 1; i++) {
        trimParts.push(P.cone(0.1, 0.24, cream, [side * 0.76 + i * 0.24, 0.2, 0.96], [Math.PI / 2, 0, 0], 6));
      }
    });
    // back spikes
    [
      [3.15, -0.35, 0.5],
      [2.75, -1.05, 0.46],
      [2.05, -1.45, 0.42],
      [1.3, -1.6, 0.36],
    ].forEach(([y, z, s]) => {
      trimParts.push(P.cone(0.3 * s * 2, 0.9 * s * 2, world.bossAccent, [0, y, z], [-0.9 + (3.2 - y) * -0.25, 0, 0], 4));
    });
    addCartoonMesh(bossBodyPivot, mergeParts(trimParts), paintMat, 0.03);

    // Bat wings on flapping pivots
    const wGeo = wingGeometry(1.9, 1.5, world.bossSecondary, shade(world.bossPrimary, 0.8));
    const makeWing = (side: number) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 1.3, 2.05, -0.6);
      const wing = addCartoonMesh(pivot, wGeo, paintMat, 0.03);
      wing.rotation.y = side > 0 ? 0.35 : Math.PI - 0.35;
      wing.rotation.z = 0.25;
      bossBodyPivot.add(pivot);
      return pivot;
    };
    leftWing = makeWing(-1);
    rightWing = makeWing(1);

    // Flickering head flame instead of a crown
    const flame = new THREE.Mesh(
      mergeParts([
        P.cone(0.3, 0.8, 0xffb02e, [0, 0.3, 0], undefined, 7),
        P.ball(0.3, 0xffb02e, [0, -0.05, 0], [1, 0.8, 1], 7),
        P.cone(0.16, 0.46, 0xfff3b0, [0, 0.18, 0.12], undefined, 6),
      ]),
      new THREE.MeshBasicMaterial({ vertexColors: true })
    );
    crownGroup.add(flame);
    crownGroup.position.set(0, 3.5, 0.1);
    bossPulse = flame;
    face = { x: 0.6, y: 2.36, z: 1.2, r: 0.4, mouthY: 1.56, mouthZ: 1.86, mouthW: 0.44 };
    armPos = [1.55, 1.55, 0.6];
    bossTopY = 4.5;
  } else if (style === 'golem') {
    // faceted ice: per-face normals instead of the smooth sphere normals
    const facetGeo = new THREE.IcosahedronGeometry(1.58, 1);
    facetGeo.computeVertexNormals();
    const body = addCartoonMesh(bossBodyPivot, facetGeo, bossMainMat, BOSS_INK);
    body.scale.set(1.06, 1.14, 0.98);
    body.position.y = 1.66;

    const ice = world.bossAccent;
    const shardParts: THREE.BufferGeometry[] = [
      // feet + back shards
      place(tintGeo(new THREE.DodecahedronGeometry(0.52, 0), world.bossPrimary), [-0.8, 0.3, 0.25], [0.2, 0.3, 0], [1.1, 0.7, 1.3]),
      place(tintGeo(new THREE.DodecahedronGeometry(0.52, 0), world.bossPrimary), [0.8, 0.3, 0.25], [0.1, -0.3, 0], [1.1, 0.7, 1.3]),
      place(tintGeo(new THREE.OctahedronGeometry(0.5, 0), ice), [0, 2.9, -1.0], [-0.6, 0, 0], [1, 2.0, 1]),
      place(tintGeo(new THREE.OctahedronGeometry(0.4, 0), 0xffffff), [-0.8, 2.5, -1.0], [-0.6, 0, 0.4], [1, 1.9, 1]),
      place(tintGeo(new THREE.OctahedronGeometry(0.4, 0), 0xffffff), [0.8, 2.5, -1.0], [-0.6, 0, -0.4], [1, 1.9, 1]),
    ];
    addCartoonMesh(bossBodyPivot, mergeParts(shardParts), paintMat, 0.03);

    // Floating crystal shoulders
    const shoulderGeo = new THREE.OctahedronGeometry(0.62, 0);
    const makeShoulder = (side: number) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 1.85, 2.45, -0.05);
      const crystal = addCartoonMesh(pivot, shoulderGeo, bossSubMat, 0.03);
      crystal.scale.set(0.9, 1.5, 0.9);
      crystal.rotation.z = side * 0.3;
      bossBodyPivot.add(pivot);
      return pivot;
    };
    leftWing = makeShoulder(-1);
    rightWing = makeShoulder(1);

    // Glowing core
    const core = addCartoonMesh(
      bossBodyPivot,
      new THREE.OctahedronGeometry(0.34, 0),
      toonMat(0xffffff, world.bossAccent, 1.0),
      0.025
    );
    core.position.set(0, 1.0, 1.36);
    bossPulse = core;

    // Ice crystal crown
    const crownParts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      crownParts.push(
        place(
          tintGeo(new THREE.OctahedronGeometry(0.2, 0), i % 2 === 0 ? ice : 0xffffff),
          [Math.sin(a) * 0.55, 0.2, Math.cos(a) * 0.55],
          [0, a, 0],
          [1, 2.3, 1]
        )
      );
    }
    addCartoonMesh(crownGroup, mergeParts(crownParts), paintMat, 0.025);
    crownGroup.position.set(0, 3.45, 0);
    face = { x: 0.56, y: 2.22, z: 1.3, r: 0.38, mouthY: 1.6, mouthZ: 1.42, mouthW: 0.42 };
    armPos = [1.75, 1.3, 0.6];
    bossTopY = 4.6;
  } else {
    // Cosmic emperor: big-brained alien with antennae and an orbiting ring
    const profile: Array<[number, number]> = [
      [0, 0.1],
      [0.9, 0.14],
      [1.28, 0.6],
      [1.32, 1.2],
      [1.46, 1.9],
      [1.56, 2.5],
      [1.32, 3.05],
      [0.72, 3.4],
      [0, 3.5],
    ];
    const bodyGeo = mergeParts([
      new THREE.LatheGeometry(
        profile.map(([r, y]) => new THREE.Vector2(r, y)),
        24
      ),
      place(new THREE.SphereGeometry(0.42, 10, 8), [-0.6, 0.22, 0.3], [0, 0, 0], [1.1, 0.6, 1.4]),
      place(new THREE.SphereGeometry(0.42, 10, 8), [0.6, 0.22, 0.3], [0, 0, 0], [1.1, 0.6, 1.4]),
    ]);
    const body = addCartoonMesh(bossBodyPivot, bodyGeo, bossMainMat, BOSS_INK);
    body.scale.z = 0.95;

    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.9, 16, 12), bossSubMat);
    belly.scale.set(1.0, 0.8, 0.4);
    belly.position.set(0, 1.0, 1.02);
    bossBodyPivot.add(belly);

    // Antennae with glowing tips
    addCartoonMesh(
      bossBodyPivot,
      mergeParts([
        place(new THREE.CylinderGeometry(0.04, 0.05, 0.9, 6), [-0.6, 3.6, 0], [0, 0, 0.4]),
        place(new THREE.CylinderGeometry(0.04, 0.05, 0.9, 6), [0.6, 3.6, 0], [0, 0, -0.4]),
        place(new THREE.SphereGeometry(0.17, 8, 6), [-0.78, 4.05, 0]),
        place(new THREE.SphereGeometry(0.17, 8, 6), [0.78, 4.05, 0]),
      ]),
      bossAccentMat,
      0.025
    );

    // Orbiting energy ring around the waist
    const orbit = new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.09, 6, 40), bossSubMat);
    orbit.rotation.x = Math.PI / 2 - 0.3;
    const orbitPivot = new THREE.Group();
    orbitPivot.position.y = 1.25;
    orbitPivot.add(orbit);
    const orbitGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), bossAccentMat);
    orbitGem.position.set(2.05, 0, 0);
    orbit.add(orbitGem);
    bossBodyPivot.add(orbitPivot);
    bossSpinners.push({ obj: orbitPivot, speed: 1.1 });

    const halo = addCartoonMesh(crownGroup, new THREE.TorusGeometry(0.85, 0.1, 8, 28), bossAccentMat, 0.025);
    halo.rotation.x = Math.PI / 2 - 0.25;
    crownGroup.position.set(0, 3.95, 0);
    face = { x: 0.62, y: 2.5, z: 1.34, r: 0.44, mouthY: 1.78, mouthZ: 1.34, mouthW: 0.42 };
    armPos = [1.45, 1.5, 0.5];
    bossTopY = 4.6;
    bossBodyPivot.scale.setScalar(0.92);
  }

  // Waving arms
  const bossArmGeo =
    style === 'golem'
      ? new THREE.DodecahedronGeometry(0.46, 0)
      : mergeParts([
          new THREE.CapsuleGeometry(0.24, 0.6, 4, 10),
          place(new THREE.SphereGeometry(0.3, 10, 8), [0, -0.5, 0]),
        ]);
  const bossArmL = addCartoonMesh(bossBodyPivot, bossArmGeo, bossMainMat, 0.035);
  bossArmL.position.set(-armPos[0], armPos[1], armPos[2]);
  bossArmL.rotation.z = -0.7;
  bossArmL.rotation.x = -0.45;
  const bossArmR = addCartoonMesh(bossBodyPivot, bossArmGeo, bossMainMat, 0.035);
  bossArmR.position.set(armPos[0], armPos[1], armPos[2]);
  bossArmR.rotation.z = 0.7;
  bossArmR.rotation.x = -0.45;

  // Big expressive face (one painted mesh) + blinking lids
  const faceParts: THREE.BufferGeometry[] = [];
  const { x: ex, y: ey, z: ez, r: er } = face;
  [-1, 1].forEach((side) => {
    faceParts.push(P.ball(er, 0xffffff, [side * ex, ey, ez], [1, 1.14, 0.6], 14));
    faceParts.push(P.ball(er * 0.52, 0x241433, [side * (ex - er * 0.14), ey - er * 0.08, ez + er * 0.42], [1, 1.12, 0.5], 10));
    faceParts.push(P.ball(er * 0.2, 0xffffff, [side * (ex - er * 0.14) - er * 0.18, ey + er * 0.22, ez + er * 0.62], [1, 1, 0.5], 6));
    faceParts.push(
      P.rbox(er * 1.7, er * 0.34, er * 0.5, er * 0.12, bossDark, [side * ex, ey + er * 1.2, ez + er * 0.2], [0.25, 0, -side * 0.34])
    );
    faceParts.push(P.ball(er * 0.55, 0xff8fb1, [side * (ex + er * 1.35), ey - er * 1.15, ez - er * 0.25], [1, 0.6, 0.4], 8));
  });
  const { mouthY, mouthZ, mouthW } = face;
  faceParts.push(P.ball(mouthW, 0x4a1030, [0, mouthY, mouthZ - mouthW * 0.2], [1.25, 0.62, 0.45], 12));
  faceParts.push(P.ball(mouthW * 0.5, 0xff7a9a, [0, mouthY - mouthW * 0.28, mouthZ - mouthW * 0.02], [1.2, 0.5, 0.5], 8));
  faceParts.push(P.cone(mouthW * 0.2, mouthW * 0.44, 0xffffff, [-mouthW * 0.62, mouthY + mouthW * 0.14, mouthZ + mouthW * 0.06], [Math.PI, 0, 0], 6));
  faceParts.push(P.cone(mouthW * 0.2, mouthW * 0.44, 0xffffff, [mouthW * 0.62, mouthY + mouthW * 0.14, mouthZ + mouthW * 0.06], [Math.PI, 0, 0], 6));
  if (style === 'dragon') {
    faceParts.push(P.ball(0.08, 0x4a1030, [-0.26, 1.98, 1.88], [1, 0.7, 0.5], 6));
    faceParts.push(P.ball(0.08, 0x4a1030, [0.26, 1.98, 1.88], [1, 0.7, 0.5], 6));
  }
  addCartoonMesh(bossBodyPivot, mergeParts(faceParts), paintMat, 0.018).castShadow = false;

  const lidGeo = new THREE.SphereGeometry(er * 1.05, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  const bossLids: THREE.Mesh[] = [-1, 1].map((side) => {
    const lid = new THREE.Mesh(lidGeo, bossMainMat);
    lid.position.set(side * ex, ey, ez);
    lid.scale.set(1, 1.14, 0.64);
    lid.rotation.x = LID_OPEN;
    bossBodyPivot.add(lid);
    return lid;
  });

  // 5 floating heart crystals above the boss = its HP
  const hpOrbsGroup = new THREE.Group();
  hpOrbsGroup.position.set(0, bossTopY, 0.4);
  bossGroup.add(hpOrbsGroup);

  const hpOrbs: THREE.Mesh[] = [];
  const hpGeo = heartGeometry(0.3);
  const hpMat = toonMat(0xff4d6d, 0xff2d55, 0.7);
  for (let i = 0; i < 5; i++) {
    const orb = addCartoonMesh(hpOrbsGroup, hpGeo, hpMat, 0.03);
    orb.castShadow = false;
    orb.position.set((i - 2) * 0.62, 0, 0);
    hpOrbs.push(orb);
  }

  // ===================== GOLDEN TREASURE CHEST =====================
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

  const wood = 0xb5533c;
  const woodDark = 0x8a3b2a;
  const gold = 0xffd43b;
  addCartoonMesh(
    chestGroup,
    mergeParts([
      P.rbox(1.9, 1.0, 1.35, 0.08, wood, [0, 0.56, 0]),
      P.box(1.96, 0.16, 1.41, woodDark, [0, 0.14, 0]),
      P.box(1.98, 0.18, 1.43, gold, [0, 1.0, 0]),
      P.box(0.22, 1.02, 1.42, gold, [-0.62, 0.56, 0]),
      P.box(0.22, 1.02, 1.42, gold, [0.62, 0.56, 0]),
      // treasure inside
      P.ball(0.55, gold, [0, 0.95, 0], [1.4, 0.45, 1.0], 10),
      P.ball(0.16, 0x4dd6ff, [-0.35, 1.18, 0.1], 1, 6),
      P.ball(0.15, 0xff4d6d, [0.3, 1.2, -0.05], 1, 6),
      P.ball(0.13, 0x7bed9f, [0.02, 1.24, 0.25], 1, 6),
    ]),
    paintMat,
    0.035
  );

  const chestLidPivot = new THREE.Group();
  chestLidPivot.position.set(0, 1.05, -0.65);
  chestGroup.add(chestLidPivot);

  const lidHalf = (radius: number, length: number, color: number, x: number) =>
    place(
      tintGeo(new THREE.CylinderGeometry(radius, radius, length, 14, 1, false, 0, Math.PI), color),
      [x, 0, 0.65],
      [0, 0, Math.PI / 2]
    );
  addCartoonMesh(
    chestLidPivot,
    mergeParts([
      lidHalf(0.68, 1.92, wood, 0),
      lidHalf(0.71, 0.22, gold, -0.62),
      lidHalf(0.71, 0.22, gold, 0.62),
      P.rbox(0.36, 0.46, 0.2, 0.06, gold, [0, -0.05, 1.34]),
      P.ball(0.07, woodDark, [0, -0.08, 1.45], 1, 6),
    ]),
    paintMat,
    0.035
  );

  const chestGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xffe680,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  chestGlow.scale.setScalar(4.6);
  chestGlow.position.set(0, 1.5, 0);
  chestGroup.add(chestGlow);

  // ===================== PARTICLES, SHOCKWAVES, FLOATING TEXT & PROJECTILES =====================
  const particles: Particle3D[] = [];
  const shockwaves: Shockwave3D[] = [];
  const floatingTexts: FloatingText3D[] = [];
  const projectiles: Projectile3D[] = [];

  // Shared particle geometries + per-colour cached materials (nothing allocated per burst)
  const particleGeos = [
    new THREE.OctahedronGeometry(0.18, 0),
    new THREE.SphereGeometry(0.15, 8, 6),
    starGeometry(0.2, 0.09, 0.06),
    new THREE.CylinderGeometry(0.2, 0.2, 0.07, 12),
  ];
  const shockGeo = new THREE.TorusGeometry(0.6, 0.09, 8, 32);
  const particleMats = new Map<number, THREE.MeshBasicMaterial>();
  const particleMat = (color: number) => {
    let m = particleMats.get(color);
    if (!m) {
      m = new THREE.MeshBasicMaterial({ color });
      particleMats.set(color, m);
    }
    return m;
  };

  const spawnFloatingText = (text: string, pos: THREE.Vector3, fillCss: string) => {
    const sprite = createCalloutSprite(text, fillCss);
    sprite.position.copy(pos);
    scene.add(sprite);
    floatingTexts.push({ sprite, vy: 1.3, life: 0, maxLife: 1.15 });
  };

  const spawnShockwave3D = (pos: THREE.Vector3, color: number, maxScale = 4.2) => {
    const ring = new THREE.Mesh(
      shockGeo,
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false })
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
      const mesh = new THREE.Mesh(geo, particleMat(color));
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

  const disposeProjectile = (group: THREE.Group) => {
    scene.remove(group);
    disposeObject3D(group);
  };

  const flash = (color: number, intensity: number) => {
    flashLight.color.setHex(color);
    flashValue = intensity * 2.5;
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
  let victoryTimeout = 0;
  let heroFaceOffset = 0;
  let nextBossBlink = 2;
  let bossBlinkUntil = 0;

  const updateHpOrbs = () => {
    hpOrbs.forEach((orb, idx) => {
      orb.visible = idx < monsterHP;
    });
  };

  const launchCounterShot = (color: number, emissive: number, shielded: boolean) => {
    const start = bossHome.clone().add(new THREE.Vector3(-0.3, 1.8, 0.5));
    const target = heroHome.clone().add(new THREE.Vector3(0, 1.5, 0));
    const shot = new THREE.Group();
    shot.position.copy(start);
    const blob = new THREE.Mesh(
      mergeParts([
        new THREE.SphereGeometry(0.42, 10, 8),
        place(new THREE.SphereGeometry(0.22, 8, 6), [0.3, 0.2, 0.1]),
        place(new THREE.SphereGeometry(0.18, 8, 6), [-0.28, -0.14, 0.16]),
      ]),
      toonMat(color, emissive, 0.8)
    );
    shot.add(blob);
    scene.add(shot);
    projectiles.push({
      group: shot,
      start,
      target,
      arcHeight: shielded ? 1.2 : 1.35,
      progress: 0,
      speed: shielded ? 3.6 : 3.4,
      trailColors: shielded ? [0xff4757, 0xa55eea] : [0xff4757, 0xff52b9],
      onHit: () => {
        if (shielded) {
          heroShieldBubble.visible = false;
          shakeTime = 0.25;
          shakeIntensity = 0.2;
          spawnShockwave3D(target, 0x00f2fe, 3.5);
          spawnBurst3D(target, [0x00f2fe, 0xa8e6ff, 0xffffff], 26, 5.2);
          spawnFloatingText('🛡️ ĐỠ ĐÒN!', heroHome.clone().add(new THREE.Vector3(0, 3.1, 0)), '#7ef9ff');
        } else {
          heroHurtTime = 0.45;
          shakeTime = 0.35;
          shakeIntensity = 0.26;
          spawnShockwave3D(target, 0xff4757, 2.8);
          spawnBurst3D(target, [0xff4757, 0xff9ff3, 0xffd32a], 20, 4.8);
          spawnFloatingText('Ối! Thử lại!', heroHome.clone().add(new THREE.Vector3(0, 3.0, 0)), '#ff9ff3');
        }
      },
    });
  };

  // ===================== GAME COMMAND HANDLER =====================
  const handleCommand = (action: GameCommand, payload?: GameCommandPayload) => {
    if (action === 'READY' || action === 'RESET') {
      window.clearTimeout(victoryTimeout);
      monsterHP = 5;
      bossDefeated = false;
      bossGroup.visible = true;
      bossGroup.scale.setScalar(1);
      bossGroup.position.copy(bossHome);
      bossGroup.rotation.y = bossToHeroAngle;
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
      launchCounterShot(0xff4757, 0xff4757, true);
      return;
    }

    if (action === 'WRONG') {
      // Real battle feel: Boss lobs a silly slime ball at the Hero!
      bossCounterTime = 0.55;
      camMode = 'bossCounter';
      camModeTimer = 0.95;
      launchCounterShot(0xff52b9, 0xff4757, false);
      return;
    }

    if (action === 'CORRECT') {
      heroJumpTime = 0.7;
      camMode = 'heroCharge';
      camModeTimer = 1.25;
      flash(0xffd32a, 4.2);
      const heroPos = heroHome.clone().add(new THREE.Vector3(0, 1.7, 0));
      spawnShockwave3D(heroPos, 0xffd32a, 3.0);
      spawnBurst3D(heroPos, [0x00f2fe, 0x7bed9f, 0xffd32a], 28, 5.4);
      spawnFloatingText('⚡ NẠP NĂNG LƯỢNG!', heroHome.clone().add(new THREE.Vector3(0.3, 3.7, 0)), '#ffeaa7');
      return;
    }

    if (action === 'ATTACK') {
      heroDashTime = 0.5;
      camMode = 'attackTrack';
      camModeTimer = 1.2;

      const skill = ELEMENTAL_SKILLS.find((s) => s.id === payload?.skill) || ELEMENTAL_SKILLS[0];
      const isSuper = Boolean(payload?.superCombo);
      const projScale = isSuper ? 1.65 : 1.08;

      const start = heroHome.clone().add(new THREE.Vector3(0.65, 1.85, -0.55));
      const target = bossHome.clone().add(new THREE.Vector3(0, 1.7, 0.4));

      const projGroup = new THREE.Group();
      projGroup.position.copy(start);
      projGroup.scale.setScalar(projScale);

      const core = new THREE.Mesh(
        skill.id === 'ice'
          ? new THREE.IcosahedronGeometry(0.45, 0)
          : skill.id === 'thunder'
            ? starGeometry(0.5, 0.22, 0.24, 4)
            : new THREE.OctahedronGeometry(0.46, 0),
        toonMat(skill.color, skill.color, 1.4)
      );
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(0.62, 0.09, 8, 24),
        new THREE.MeshBasicMaterial({ color: skill.accentColor })
      );
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex,
          color: skill.color,
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      glow.scale.setScalar(2.6);
      projGroup.add(core, halo, glow);
      projGroup.userData.light = { color: skill.color, intensity: isSuper ? 14 : 9 };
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
          flash(skill.accentColor, isSuper ? 10.5 : 7.5);
          bossHitTime = 0.62;

          spawnShockwave3D(target, skill.color, isSuper ? 5.6 : 4.0);
          spawnFloatingText(
            isSuper ? '💥 SIÊU ĐÒN -1!' : '⚡ TRÚNG ĐÍCH -1!',
            bossHome.clone().add(new THREE.Vector3(0, bossTopY + 0.4, 0)),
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
            victoryTimeout = window.setTimeout(() => {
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
      flash(0xffd32a, 7.0);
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
  const resizeTimers: number[] = [];
  const onResize = () => {
    if (disposed) return;
    const w = Math.max(1, parent.clientWidth || 1280);
    const h = Math.max(1, parent.clientHeight || 720);
    const aspect = w / h;
    camera.aspect = aspect;
    aspectZoomFactor = Math.max(1, 1.62 / Math.max(0.8, aspect));
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    syncInkViewport(h);
  };
  const onOrientationChange = () => {
    onResize();
    resizeTimers.push(window.setTimeout(onResize, 120), window.setTimeout(onResize, 320));
  };
  const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
  resizeObserver?.observe(parent);
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', onOrientationChange);
  window.visualViewport?.addEventListener('resize', onResize);
  onResize();

  // ===================== MAIN 3D ACTION LOOP =====================
  let lastTime = performance.now();
  const lerp = THREE.MathUtils.lerp;
  const chestScaleTarget = new THREE.Vector3(1.15, 1.15, 1.15);
  const heroPos = new THREE.Vector3();
  const projPos = new THREE.Vector3();

  const animate = (now: number) => {
    if (disposed) return;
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
    archGem.position.y = 2.4 + Math.sin(t * 2.5) * 0.16;
    gateGlow.material.opacity = 0.45 + Math.sin(t * 2.5) * 0.12;

    torchFlames.forEach((f, i) => {
      f.rotation.y = t * 3 + i;
      const sc = 0.9 + Math.sin(t * 9 + i * 2) * 0.16;
      f.scale.set(sc, sc * (1.15 + Math.sin(t * 13 + i) * 0.14), sc);
    });

    distantIslands.forEach((di, i) => {
      di.position.y = bgIslandConfigs[i].y + Math.sin(t * 0.9 + i * 2.1) * 0.35;
    });

    planetGroup.rotation.y = t * 0.12;
    clouds.rotation.y = t * 0.012;

    for (let i = 0; i < MOTES; i++) {
      const m = motes[i];
      motePos.set(
        m.x + Math.cos(t * 1.3 + m.phase) * 0.3,
        m.y + Math.sin(t * 2.1 + m.phase) * 0.45,
        m.z
      );
      moteQuat.setFromAxisAngle(yAxis, t * 2.5 + m.phase);
      const s = 0.8 + Math.sin(t * 3 + m.phase) * 0.3;
      moteScale.set(s, s, s);
      moteMesh.setMatrixAt(i, moteMatrix.compose(motePos, moteQuat, moteScale));
    }
    moteMesh.instanceMatrix.needsUpdate = true;

    // Flash light decays back; it also rides along with the active skill projectile
    flashValue = Math.max(0, flashValue - dt * 38);
    let lightIntensity = flashValue;
    const litProjectile = projectiles.find((p) => p.group.userData.light);
    if (litProjectile && flashValue < 1) {
      const info = litProjectile.group.userData.light as { color: number; intensity: number };
      flashLight.color.setHex(info.color);
      flashLight.position.copy(litProjectile.group.position);
      lightIntensity = info.intensity;
    } else {
      flashLight.position.copy(flashHome);
    }
    flashLight.intensity = lightIntensity;

    // 2. Hero & Star Pet
    wandStar.rotation.z = t * 3.5;
    wandHalo.rotation.x = Math.sin(t * 3.2) * 0.8;
    wandHalo.rotation.y = t * 4.2;

    starPetGroup.position.y = 2.75 + Math.sin(t * 4.5) * 0.2;
    starPetGroup.rotation.y = Math.sin(t * 1.6) * 0.5;
    petBody.rotation.z = Math.sin(t * 3.2) * 0.25;
    petWingL.rotation.z = Math.sin(t * 15) * 0.5;
    petWingR.rotation.z = -Math.sin(t * 15) * 0.5;

    if (heroShieldBubble.visible) {
      heroShieldBubble.rotation.y = t * 1.4;
      heroShieldBubble.scale.setScalar(1 + Math.sin(t * 5) * 0.035);
    }

    // Hero charge pillar glow
    const chargeMat = heroChargePillar.material as THREE.MeshBasicMaterial;
    if (heroJumpTime > 0) {
      chargeMat.opacity = Math.min(0.1, chargeMat.opacity + dt * 0.9);
      heroChargePillar.rotation.y = t * 5;
    } else {
      chargeMat.opacity = Math.max(0, chargeMat.opacity - dt * 0.6);
    }

    let heroAnim: HeroRigAnimState = 'battle';
    let heroJumpY = 0;
    let heroRotY = heroToBossAngle;
    heroPos.copy(heroHome);
    let wandTilt = 1.95;

    // Victory: the hero turns to the player and cheers
    const celebrating = bossDefeated && heroJumpTime <= 0 && heroDashTime <= 0;
    heroFaceOffset = lerp(heroFaceOffset, celebrating ? -2.45 : 0, Math.min(1, dt * 5));
    if (celebrating) heroAnim = 'celebrate';
    heroRotY += heroFaceOffset;

    if (heroJumpTime > 0) {
      heroJumpTime = Math.max(0, heroJumpTime - dt);
      const p = 1 - heroJumpTime / 0.7;
      heroJumpY = Math.sin(p * Math.PI) * 0.9;
      heroRotY = heroToBossAngle + p * Math.PI * 2;
      heroAnim = 'charge';
      wandTilt = 3.0; // wand held high above the head
    }

    if (heroDashTime > 0) {
      heroDashTime = Math.max(0, heroDashTime - dt);
      const p = Math.sin((1 - heroDashTime / 0.5) * Math.PI);
      heroPos.lerp(bossHome, p * 0.32);
      heroAnim = 'cast';
      wandTilt = 2.7;
    }

    if (heroHurtTime > 0) {
      heroHurtTime = Math.max(0, heroHurtTime - dt);
      const recoil = Math.sin((heroHurtTime / 0.45) * Math.PI);
      heroPos.x -= recoil * 0.4;
      heroPos.z += recoil * 0.35;
      heroAnim = 'hurt';
    }

    heroGroup.position.copy(heroPos);
    hero.root.position.y = heroJumpY;
    heroGroup.rotation.y = heroRotY;
    wandGroup.rotation.x = lerp(wandGroup.rotation.x, wandTilt, Math.min(1, dt * 16));
    hero.update(t, dt, heroAnim);

    // 3. Boss Monster Alive Animations
    if (bossGroup.visible) {
      const bossBob = Math.sin(t * 2.7 + 1.2) * 0.14;
      const breathe = 1 + Math.sin(t * 2.7) * 0.025;
      if (style === 'golem') {
        if (leftWing) leftWing.position.y = 2.45 + Math.sin(t * 2.2) * 0.14;
        if (rightWing) rightWing.position.y = 2.45 + Math.sin(t * 2.2 + 1.5) * 0.14;
        if (leftWing) leftWing.rotation.y = t * 0.8;
        if (rightWing) rightWing.rotation.y = -t * 0.8;
      } else {
        if (leftWing) leftWing.rotation.y = Math.sin(t * 6.8) * 0.38;
        if (rightWing) rightWing.rotation.y = -Math.sin(t * 6.8) * 0.38;
      }
      bossArmL.rotation.x = -0.45 + Math.sin(t * 3.8) * 0.3;
      bossArmR.rotation.x = -0.45 - Math.sin(t * 3.8) * 0.3;
      if (crownSpins) crownGroup.rotation.y = t * 1.5;
      bossTentacles.forEach((tent, idx) => {
        tent.rotation.y = Math.sin(t * 3.2 + idx * Math.PI) * 0.16;
        tent.scale.y = 1 + Math.sin(t * 5.2 + idx * Math.PI) * 0.08;
      });
      bossSpinners.forEach((sp) => {
        sp.obj.rotation.y = t * sp.speed;
      });
      if (bossPulse) {
        const pulse = 1 + Math.sin(t * 7) * 0.14;
        bossPulse.scale.set(pulse, pulse * (1 + Math.sin(t * 11) * 0.08), pulse);
      }
      hpOrbs.forEach((orb, idx) => {
        orb.position.y = Math.sin(t * 4.2 + idx * 0.9) * 0.12;
        orb.rotation.y = Math.sin(t * 2.2 + idx) * 0.5;
        const beatScale = 1 + Math.max(0, Math.sin(t * 6 + idx * 0.5)) * 0.1;
        orb.scale.setScalar(beatScale);
      });

      // Blink (lids snap shut when hit)
      if (t > nextBossBlink) {
        bossBlinkUntil = t + 0.14;
        nextBossBlink = t + 2.2 + Math.random() * 2.5;
      }
      const lidTarget = bossHitTime > 0 || t < bossBlinkUntil ? 1.3 : LID_OPEN;
      bossLids.forEach((lid) => {
        lid.rotation.x = lerp(lid.rotation.x, lidTarget, Math.min(1, dt * 30));
      });

      if (bossDefeated) {
        bossGroup.scale.multiplyScalar(Math.pow(0.9, dt * 60));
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
        bossBodyPivot.scale.set(1 / Math.sqrt(breathe), breathe, 1 / Math.sqrt(breathe));
        bossBodyPivot.rotation.x = 0;
        bossGroup.rotation.y = bossToHeroAngle + Math.sin(t * 1.4) * 0.08;
      }
    }

    // 4. Treasure Chest Animations
    if (chestGroup.visible) {
      chestGroup.scale.lerp(chestScaleTarget, Math.min(1, dt * 8));
      chestGroup.position.y = bossHome.y + Math.sin(t * 3.5) * 0.09;
      chestLidPivot.rotation.x += (chestOpenTarget - chestLidPivot.rotation.x) * Math.min(1, dt * 7);
      const openness = Math.min(1, Math.abs(chestLidPivot.rotation.x) / 1.6);
      chestGlow.material.opacity = openness * (0.65 + Math.sin(t * 6) * 0.12);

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
        disposeProjectile(p.group);
        projectiles.splice(i, 1);
        p.onHit();
      } else {
        projPos.lerpVectors(p.start, p.target, p.progress);
        projPos.y += Math.sin(p.progress * Math.PI) * p.arcHeight;
        p.group.position.copy(projPos);
        p.group.rotation.z -= dt * 16;
        p.group.rotation.x += dt * 11;
        if (Math.random() < 0.78) {
          spawnBurst3D(projPos, p.trailColors, 1, 1.4, 2.0);
        }
      }
    }

    // 6. Update 3D Shockwaves
    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const sw = shockwaves[i];
      sw.life += dt;
      if (sw.life >= sw.maxLife) {
        scene.remove(sw.mesh);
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
        ft.vy *= Math.pow(0.94, dt * 60);
        const remain = 1 - ft.life / ft.maxLife;
        ft.sprite.material.opacity = Math.min(1, remain * 1.8);
        const pop = Math.min(1, ft.life * 9);
        ft.sprite.scale.set(3.4 * (0.6 + pop * 0.4), 1.06 * (0.6 + pop * 0.4), 1);
      }
    }

    // 8. Update 3D Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.life += dt;
      if (pt.life >= pt.maxLife) {
        scene.remove(pt.mesh);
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
      desiredCamPos.set(-4.9, 3.9, 8.9 * aspectZoomFactor);
      desiredLookAt.set(-1.5, 2.45, 1.3);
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

  // Hero and boss keep full colour; the island, trees and props behind them are quietened.
  markFocal(heroGroup);
  markFocal(bossGroup);
  calmScenery(scene);

  animId = requestAnimationFrame(animate);

  return () => {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(animId);
    window.clearTimeout(victoryTimeout);
    resizeTimers.forEach((id) => window.clearTimeout(id));
    window.removeEventListener(GAME_COMMAND, onWindowCommand);
    window.removeEventListener('resize', onResize);
    window.removeEventListener('orientationchange', onOrientationChange);
    window.visualViewport?.removeEventListener('resize', onResize);
    resizeObserver?.disconnect();

    // Free every GPU resource created for this battle
    particles.length = 0;
    shockwaves.length = 0;
    floatingTexts.length = 0;
    projectiles.length = 0;
    disposeObject3D(scene);
    particleGeos.forEach((g) => g.dispose());
    shockGeo.dispose();
    particleMats.forEach((m) => m.dispose());
    particleMats.clear();
    kit.dispose();
    skyTex.dispose();
    arenaTex.dispose();
    grassTex.dispose();
    glowTex.dispose();
    renderer.renderLists.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    if (renderer.domElement.parentNode === parent) {
      parent.removeChild(renderer.domElement);
    }
  };
}
