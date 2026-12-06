import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { calmScenery, createThreeViewport, markFocal, seededRandom } from '../../core/threeCore';
import {
  addClouds,
  addFlowers,
  addHills,
  bushGeo,
  fenceGeo,
  groundTexture,
  mergeParts,
  P,
  scatter,
  treeGeo,
  type Placement,
} from '../../core/props';
import { createHeroRig, type HeroAnimState, type HeroGender } from '../../character/HeroRig';

export interface BuilderSceneController {
  setStageCompleted: (stageCount: number) => void;
  setColors: (wallHex: string, roofHex: string) => void;
  celebrate: () => void;
  dispose: () => void;
}

const easeOutBack = (p: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
};

export function mountBuilderScene(
  parent: HTMLElement,
  options: { suitColor: number; capeColor: number; wallHex: string; roofHex: string; avatar?: number; gender?: HeroGender }
): BuilderSceneController {
  const ctx = createThreeViewport(parent, {
    skyTop: 0x3a8ff5,
    skyMid: 0x8ccbff,
    skyBottom: 0xe3f4ff,
    fogColor: 0xcfeaff,
    fogDensity: 0.0065,
    fov: 44,
    shadowRange: 16,
  });

  if (!ctx) {
    return { setStageCompleted: () => {}, setColors: () => {}, celebrate: () => {}, dispose: () => {} };
  }

  let disposed = false;
  let animId = 0;
  const { scene } = ctx;
  const rnd = seededRandom(17);

  /* ---------------- Meadow ---------------- */
  const grassTex = groundTexture(0x74d85a, 12);
  const soilMat = ctx.toonMat(0x8a6a4a);
  const ground = new THREE.Mesh(new THREE.CylinderGeometry(60, 58, 1.2, 48), [
    soilMat,
    new THREE.MeshToonMaterial({ map: grassTex, gradientMap: ctx.gradientMap }),
    soilMat,
  ]);
  ground.position.y = -0.6;
  ground.receiveShadow = true;
  scene.add(ground);

  addHills(ctx, scene, 50, [0x8fdc7a, 0x79d0a2, 0xa8e68c], 12, 5);
  const clouds = addClouds(ctx, scene, 9, 46, 17);

  // Distant woods
  const woods: Placement[] = [];
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + rnd() * 0.2;
    // keep the camera side open
    if (Math.cos(a) > 0.35 && Math.abs(Math.sin(a)) < 0.75) continue;
    const r = 17 + rnd() * 9;
    woods.push({ x: Math.sin(a) * r, z: Math.cos(a) * r, ry: rnd() * 6, s: 1.2 + rnd() * 0.8 });
  }
  scatter(ctx, scene, treeGeo('pine', 0x2fae6a, 0x63d38a), ctx.paintMat, woods, { ink: 0.04 });

  /* ---------------- Building plot + site props (always visible) ---------------- */
  const plotParts: THREE.BufferGeometry[] = [
    P.rbox(8.4, 0.12, 7.4, 0.05, 0xe9cd94, [0, 0.03, 0]),
    P.rbox(7.7, 0.1, 6.7, 0.04, 0xd9b877, [0, 0.06, 0]),
  ];
  // Corner stakes with flags
  [
    [-4.2, -3.7],
    [4.2, -3.7],
    [-4.2, 3.7],
    [4.2, 3.7],
  ].forEach(([sx, sz], i) => {
    plotParts.push(P.cyl(0.06, 0.07, 1.0, 0xb8834f, [sx, 0.5, sz], undefined, 6));
    plotParts.push(P.box(0.36, 0.22, 0.03, i % 2 === 0 ? 0xff6b6b : 0xffd43b, [sx + 0.2, 0.86, sz]));
  });
  // Brick pile, cement bags, traffic cones, toolbox
  plotParts.push(
    P.box(0.8, 0.3, 0.42, 0xe2674a, [5.4, 0.15, -0.6]),
    P.box(0.8, 0.3, 0.42, 0xd9573b, [5.45, 0.45, -0.55], [0, 0.25, 0]),
    P.box(0.8, 0.3, 0.42, 0xe2674a, [5.4, 0.15, 0.05], [0, -0.2, 0]),
    P.box(0.8, 0.3, 0.42, 0xcf5236, [6.2, 0.15, -0.4], [0, 0.5, 0]),
    P.rbox(0.9, 0.34, 0.6, 0.12, 0xdcd6c8, [5.6, 0.17, 1.4], [0, 0.4, 0]),
    P.rbox(0.9, 0.34, 0.6, 0.12, 0xcfc8b8, [5.7, 0.5, 1.45], [0, 0.1, 0]),
    P.rbox(0.9, 0.5, 0.5, 0.08, 0xff6b6b, [-5.6, 0.25, 0.4], [0, 0.3, 0]),
    P.box(0.5, 0.08, 0.12, 0x4b5563, [-5.6, 0.56, 0.4], [0, 0.3, 0])
  );
  [
    [4.9, 3.9],
    [-5.0, -2.2],
  ].forEach(([cx, cz]) => {
    plotParts.push(P.cyl(0.34, 0.34, 0.07, 0xff8a1f, [cx, 0.035, cz], undefined, 10));
    plotParts.push(P.cone(0.26, 0.68, 0xff8a1f, [cx, 0.4, cz], undefined, 10));
    plotParts.push(P.cyl(0.17, 0.2, 0.12, 0xffffff, [cx, 0.36, cz], undefined, 10));
  });
  const plot = ctx.addCartoonMesh(scene, mergeParts(plotParts), ctx.paintMat, 0.03);
  plot.castShadow = false;

  // Materials that can be repainted live!
  const wallMat = ctx.toonMat(new THREE.Color(options.wallHex).getHex());
  const roofMat = ctx.toonMat(new THREE.Color(options.roofHex).getHex());

  const makeLayer = () => {
    const g = new THREE.Group();
    g.visible = false;
    scene.add(g);
    return g;
  };

  /* ---------------- Layer 1: Foundation ---------------- */
  const foundationGroup = makeLayer();
  ctx.addCartoonMesh(
    foundationGroup,
    mergeParts([
      P.rbox(7.0, 0.6, 6.0, 0.1, 0xbfc3d2, [0, 0.3, 0]),
      P.box(7.2, 0.2, 6.2, 0x9aa0b4, [0, 0.1, 0]),
      // front steps
      P.rbox(2.0, 0.24, 0.7, 0.05, 0xd5d8e3, [0, 0.12, 3.3]),
      P.rbox(1.7, 0.24, 0.5, 0.05, 0xe4e6ee, [0, 0.36, 3.15]),
    ]),
    ctx.paintMat,
    0.035
  );

  /* ---------------- Layer 2: Walls ---------------- */
  const wallsGroup = makeLayer();
  const wallsGeo = new RoundedBoxGeometry(6.2, 3.4, 5.2, 2, 0.12);
  const mainWalls = ctx.addCartoonMesh(wallsGroup, wallsGeo, wallMat, 0.035);
  mainWalls.position.y = 2.3;
  const trimParts: THREE.BufferGeometry[] = [P.box(6.36, 0.3, 5.36, 0xf7f3ea, [0, 0.75, 0])];
  [
    [-3.1, -2.6],
    [3.1, -2.6],
    [-3.1, 2.6],
    [3.1, 2.6],
  ].forEach(([px, pz]) => trimParts.push(P.rbox(0.34, 3.5, 0.34, 0.06, 0xf7f3ea, [px, 2.3, pz])));
  wallsGroup.add(new THREE.Mesh(mergeParts(trimParts), ctx.paintMat));

  /* ---------------- Layer 3: Door & Windows ---------------- */
  const openingsGroup = makeLayer();
  const wood = 0x9a5b34;
  const frame = 0xffffff;
  const glass = 0x9be7ff;
  const openingParts: THREE.BufferGeometry[] = [
    // Arched door
    P.box(1.62, 2.2, 0.14, frame, [0, 1.7, 2.6]),
    P.cyl(0.81, 0.81, 0.14, frame, [0, 2.8, 2.6], [Math.PI / 2, 0, 0], 16),
    P.box(1.36, 2.2, 0.22, wood, [0, 1.7, 2.6]),
    P.cyl(0.68, 0.68, 0.22, wood, [0, 2.8, 2.6], [Math.PI / 2, 0, 0], 16),
    P.cyl(0.3, 0.3, 0.26, glass, [0, 2.75, 2.6], [Math.PI / 2, 0, 0], 12),
    P.ball(0.09, 0xffd43b, [0.44, 1.7, 2.76], 1, 8),
    P.box(1.5, 0.05, 0.7, 0xe2674a, [0, 0.63, 3.0]),
    // Wall lamp
    P.box(0.1, 0.1, 0.24, 0x4b4f73, [1.15, 3.0, 2.72]),
    P.ball(0.15, 0xfff3b0, [1.15, 2.9, 2.86], 1, 8),
  ];
  const addWindow = (x: number, y: number, z: number, ry: number, shutters: boolean) => {
    const nx = Math.sin(ry);
    const nz = Math.cos(ry);
    const tx = Math.cos(ry);
    const tz = -Math.sin(ry);
    openingParts.push(P.rbox(1.34, 1.34, 0.14, 0.06, frame, [x, y, z], [0, ry, 0]));
    openingParts.push(P.rbox(1.08, 1.08, 0.2, 0.04, glass, [x, y, z], [0, ry, 0]));
    openingParts.push(P.box(0.07, 1.08, 0.24, frame, [x, y, z], [0, ry, 0]));
    openingParts.push(P.box(1.08, 0.07, 0.24, frame, [x, y, z], [0, ry, 0]));
    // Flower box
    openingParts.push(P.rbox(1.4, 0.26, 0.34, 0.06, 0xb8744a, [x + nx * 0.18, y - 0.82, z + nz * 0.18], [0, ry, 0]));
    const blooms = [0xff7eb6, 0xffd166, 0xff7eb6, 0xffffff];
    blooms.forEach((col, i) => {
      const off = -0.48 + i * 0.32;
      openingParts.push(P.ball(0.13, col, [x + nx * 0.2 + tx * off, y - 0.62, z + nz * 0.2 + tz * off], 1, 6));
    });
    if (shutters) {
      [-1, 1].forEach((side) => {
        openingParts.push(
          P.rbox(0.36, 1.3, 0.1, 0.04, 0x4cc9a4, [x + tx * side * 0.88, y, z + tz * side * 0.88], [0, ry, 0])
        );
      });
    }
  };
  addWindow(-1.95, 2.4, 2.62, 0, true);
  addWindow(1.95, 2.4, 2.62, 0, true);
  addWindow(-3.12, 2.4, 0, -Math.PI / 2, false);
  addWindow(3.12, 2.4, 0, Math.PI / 2, false);
  ctx.addCartoonMesh(openingsGroup, mergeParts(openingParts), ctx.paintMat, 0.028);

  /* ---------------- Layer 4: Roof + chimney ---------------- */
  const roofGroup = makeLayer();
  const roofGeo = P.gable(7.5, 2.7, 6.3, 0xffffff);
  const roofMesh = ctx.addCartoonMesh(roofGroup, roofGeo, roofMat, 0.04);
  roofMesh.position.y = 4.0;
  ctx.addCartoonMesh(
    roofGroup,
    mergeParts([
      // Eaves + ridge cap
      P.box(7.7, 0.16, 6.5, 0xf7f3ea, [0, 4.0, 0]),
      P.cyl(0.14, 0.14, 6.5, 0xf7f3ea, [0, 6.72, 0], [Math.PI / 2, 0, 0], 8),
      // Attic window
      P.cyl(0.52, 0.52, 0.14, 0xffffff, [0, 5.0, 3.16], [Math.PI / 2, 0, 0], 14),
      P.cyl(0.38, 0.38, 0.2, glass, [0, 5.0, 3.16], [Math.PI / 2, 0, 0], 12),
      // Brick chimney
      P.box(0.9, 2.0, 0.9, 0xc8553d, [2.0, 5.9, -1.2]),
      P.box(1.1, 0.24, 1.1, 0xf2efe9, [2.0, 6.96, -1.2]),
    ]),
    ctx.paintMat,
    0.03
  );

  // Chimney smoke puffs
  const smokeGeo = new THREE.SphereGeometry(0.3, 8, 6);
  const smoke: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>[] = [];
  for (let i = 0; i < 4; i++) {
    const puff = new THREE.Mesh(
      smokeGeo,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false })
    );
    roofGroup.add(puff);
    smoke.push(puff);
  }

  /* ---------------- Layer 5: Garden ---------------- */
  const gardenGroup = makeLayer();
  scatter(
    ctx,
    gardenGroup,
    treeGeo('round', 0x3fc46a, 0x7be082),
    ctx.paintMat,
    [
      { x: -6.0, z: -2.6, s: 1.25, ry: 0.4 },
      { x: 6.2, z: -3.0, s: 1.4, ry: 2.1, color: 0xeaffd6 },
      { x: 6.6, z: 3.2, s: 1.0, ry: 4.0, color: 0xfff6d0 },
    ],
    { ink: 0.04 }
  );
  scatter(
    ctx,
    gardenGroup,
    bushGeo(0x35b862, 0x7be082),
    ctx.paintMat,
    [
      { x: -3.9, z: 3.5, s: 0.95 },
      { x: 3.9, z: 3.5, s: 0.95, ry: 1.5 },
      { x: -4.3, z: -3.6, s: 1.1, ry: 3 },
      { x: 4.6, z: -1.2, s: 0.8, ry: 2 },
    ],
    { ink: 0.03 }
  );
  // Picket fence along the front with a gate gap, and down both sides
  const fenceItems: Placement[] = [];
  [-5.6, -3.6, 3.6, 5.6].forEach((fx) => fenceItems.push({ x: fx, z: 6.2 }));
  [5.2, 3.2, 1.2].forEach((fz) => {
    fenceItems.push({ x: -6.6, z: fz, ry: Math.PI / 2 });
    fenceItems.push({ x: 6.6, z: fz, ry: -Math.PI / 2 });
  });
  scatter(ctx, gardenGroup, fenceGeo(2.0), ctx.paintMat, fenceItems, { ink: 0.022 });
  // Stepping stones, mailbox
  const gardenParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    gardenParts.push(P.cyl(0.55, 0.6, 0.1, 0xf3e3bd, [(i % 2) * 0.25 - 0.12, 0.06, 4.2 + i * 1.05], undefined, 10));
  }
  gardenParts.push(
    P.cyl(0.07, 0.07, 1.1, 0xf7f3ea, [1.9, 0.55, 6.3], undefined, 6),
    P.rbox(0.5, 0.36, 0.7, 0.12, 0xff6b6b, [1.9, 1.2, 6.3]),
    P.box(0.04, 0.3, 0.2, 0xffd43b, [2.17, 1.36, 6.1])
  );
  ctx.addCartoonMesh(gardenGroup, mergeParts(gardenParts), ctx.paintMat, 0.025);
  const gardenFlowers: Placement[] = [];
  for (let i = 0; i < 26; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    gardenFlowers.push({
      x: side * (1.3 + rnd() * 4.6),
      z: 3.6 + rnd() * 2.2,
      ry: rnd() * 6,
      s: 1.3 + rnd() * 0.7,
    });
  }
  addFlowers(ctx, gardenGroup, gardenFlowers);

  const layers = [foundationGroup, wallsGroup, openingsGroup, roofGroup, gardenGroup];
  const layerPop = layers.map(() => 1);

  /* ---------------- Architect hero ---------------- */
  const hero = createHeroRig(ctx, options.suitColor, options.capeColor, options.gender ?? 'boy', options.avatar);
  // Beside the plot rather than in front of it, so the camera frames hero and house together.
  hero.root.position.set(-5.4, 0, 2.4);
  hero.root.rotation.y = 0.75;
  hero.root.scale.setScalar(0.98);
  scene.add(markFocal(hero.root));
  layers.forEach((grp) => markFocal(grp));
  calmScenery(scene);

  let currentStage = 0;
  let celebrateTimer = 0;
  let interactTimer = 0;
  let fireworkTimer = 0;

  let lastTime = performance.now();
  const animate = (now: number) => {
    if (disposed) return;
    animId = requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    const t = now * 0.001;

    // Bouncy pop-in for freshly built layers
    layers.forEach((grp, idx) => {
      if (grp.visible && layerPop[idx] < 1) {
        layerPop[idx] = Math.min(1, layerPop[idx] + dt * 2.4);
        const s = Math.max(0.05, easeOutBack(layerPop[idx]));
        grp.scale.set(s, s, s);
      }
    });

    if (roofGroup.visible) {
      smoke.forEach((puff, i) => {
        const p = (t * 0.35 + i / smoke.length) % 1;
        puff.position.set(2.0 + Math.sin(t * 1.3 + i * 2) * 0.18 + p * 0.5, 7.2 + p * 2.4, -1.2);
        puff.scale.setScalar(0.5 + p * 1.2);
        puff.material.opacity = 0.75 * (1 - p);
      });
    }
    clouds.rotation.y = t * 0.008;

    let heroAnim: HeroAnimState = 'idle';
    if (celebrateTimer > 0) {
      celebrateTimer = Math.max(0, celebrateTimer - dt);
      heroAnim = 'celebrate';
      fireworkTimer -= dt;
      if (fireworkTimer <= 0) {
        fireworkTimer = 0.55;
        ctx.spawnBurst(
          new THREE.Vector3((Math.random() - 0.5) * 9, 6 + Math.random() * 2.5, (Math.random() - 0.5) * 4),
          [0xffd32a, 0xff52b9, 0x00f2fe, 0x2ed573],
          22,
          6.5
        );
      }
    } else if (interactTimer > 0) {
      interactTimer = Math.max(0, interactTimer - dt);
      heroAnim = 'interact';
    }

    hero.update(t, dt, heroAnim);
    ctx.updateParticles(dt);

    // Smooth cinematic orbit around the house (faster celebration orbit when complete)
    const orbitSpeed = currentStage >= 5 ? 0.42 : 0.14;
    const camAngle = Math.sin(t * orbitSpeed) * 0.45 - 0.18;
    const dist = currentStage >= 5 ? 15.6 : 14.6;
    ctx.camera.position.set(Math.sin(camAngle) * dist, 6.4, Math.cos(camAngle) * dist);
    ctx.camera.lookAt(-0.6, 1.9, 0.6);

    ctx.renderer.render(scene, ctx.camera);
  };

  animId = requestAnimationFrame(animate);

  return {
    setStageCompleted: (stageCount) => {
      const prev = currentStage;
      currentStage = stageCount;
      layers.forEach((grp, idx) => {
        const shouldShow = idx < stageCount;
        if (shouldShow && !grp.visible) {
          grp.visible = true;
          grp.scale.set(0.05, 0.05, 0.05);
          layerPop[idx] = 0;
          ctx.spawnBurst(new THREE.Vector3(0, 1.5 + idx * 0.7, 0), [0xffd32a, 0x00f2fe, 0x2ed573], 28, 6.5);
        } else if (!shouldShow) {
          grp.visible = false;
        }
      });
      if (stageCount > prev) {
        interactTimer = 1.2;
      }
    },
    setColors: (wallHex, roofHex) => {
      wallMat.color.set(wallHex);
      roofMat.color.set(roofHex);
      ctx.spawnBurst(new THREE.Vector3(0, 2.6, 0), [wallMat.color.getHex(), roofMat.color.getHex(), 0xffffff], 18, 5);
    },
    celebrate: () => {
      celebrateTimer = 4.0;
      fireworkTimer = 0.3;
      ctx.spawnBurst(new THREE.Vector3(0, 4.5, 0), [0xffd32a, 0xff52b9, 0x00f2fe, 0x2ed573], 48, 8.5);
    },
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(animId);
      ctx.dispose();
    },
  };
}
