import * as THREE from 'three';
import { createThreeViewport } from '../../core/threeCore';
import { createHeroRig, type HeroAnimState } from '../../character/HeroRig';

export interface BuilderSceneController {
  setStageCompleted: (stageCount: number) => void;
  setColors: (wallHex: string, roofHex: string) => void;
  celebrate: () => void;
  dispose: () => void;
}

export function mountBuilderScene(
  parent: HTMLElement,
  options: { suitColor: number; capeColor: number; wallHex: string; roofHex: string }
): BuilderSceneController {
  const ctx = createThreeViewport(parent, {
    skyTop: 0x3b82f6,
    skyMid: 0x93c5fd,
    skyBottom: 0xfef08a,
    fogColor: 0xcce8ff,
    fogDensity: 0.008,
    fov: 44,
  });

  if (!ctx) {
    return { setStageCompleted: () => {}, setColors: () => {}, celebrate: () => {}, dispose: () => {} };
  }

  let disposed = false;
  let animId = 0;

  // Construction Meadow Ground
  const ground = new THREE.Mesh(
    new THREE.CylinderGeometry(24, 22, 1.2, 40),
    ctx.toonMat(0x55d86b)
  );
  ground.position.y = -0.6;
  ground.receiveShadow = true;
  ctx.scene.add(ground);

  // Blueprint Plot Markings
  const plotDirt = new THREE.Mesh(
    new THREE.BoxGeometry(7.6, 0.08, 6.6),
    ctx.toonMat(0xe6c88c)
  );
  plotDirt.position.y = 0.04;
  plotDirt.receiveShadow = true;
  ctx.scene.add(plotDirt);

  // Materials that can be repainted live!
  const wallMat = ctx.toonMat(new THREE.Color(options.wallHex).getHex());
  const roofMat = ctx.toonMat(new THREE.Color(options.roofHex).getHex());

  // ===================== 5 BUILDABLE 3D HOUSE LAYERS =====================
  // Layer 1: Foundation
  const foundationGroup = new THREE.Group();
  foundationGroup.visible = false;
  ctx.scene.add(foundationGroup);
  const slab = ctx.addCartoonMesh(
    foundationGroup,
    new THREE.BoxGeometry(6.8, 0.55, 5.8),
    ctx.toonMat(0x95a5a6),
    1.03
  );
  slab.position.y = 0.28;

  // Layer 2: Walls
  const wallsGroup = new THREE.Group();
  wallsGroup.visible = false;
  ctx.scene.add(wallsGroup);
  const mainWalls = ctx.addCartoonMesh(
    wallsGroup,
    new THREE.BoxGeometry(6.2, 3.4, 5.2),
    wallMat,
    1.03
  );
  mainWalls.position.y = 2.25;

  // Layer 3: Door & Windows
  const openingsGroup = new THREE.Group();
  openingsGroup.visible = false;
  ctx.scene.add(openingsGroup);
  const door = ctx.addCartoonMesh(
    openingsGroup,
    new THREE.BoxGeometry(1.35, 2.2, 0.22),
    ctx.toonMat(0x8c583a),
    1.06
  );
  door.position.set(0, 1.65, 2.62);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 10), ctx.toonMat(0xffd32a));
  knob.position.set(0.42, 1.6, 2.78);
  openingsGroup.add(knob);

  const winMat = ctx.toonMat(0x7ef9ff, 0x7ef9ff, 0.55);
  const frameMat = ctx.toonMat(0xffffff);
  [
    [-1.9, 2.35, 2.62, 0],
    [1.9, 2.35, 2.62, 0],
    [-3.12, 2.35, 0, Math.PI / 2],
    [3.12, 2.35, 0, Math.PI / 2],
  ].forEach(([wx, wy, wz, ry]) => {
    const wg = new THREE.Group();
    wg.position.set(wx, wy, wz);
    wg.rotation.y = ry;
    wg.add(new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.25, 0.16), frameMat));
    const pane = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.0, 0.2), winMat);
    wg.add(pane);
    openingsGroup.add(wg);
  });

  // Layer 4: Pitched Roof + Chimney
  const roofGroup = new THREE.Group();
  roofGroup.visible = false;
  ctx.scene.add(roofGroup);
  const roofMesh = ctx.addCartoonMesh(
    roofGroup,
    new THREE.ConeGeometry(5.1, 2.8, 4),
    roofMat,
    1.03
  );
  roofMesh.rotation.y = Math.PI / 4;
  roofMesh.position.y = 5.35;
  const chimney = ctx.addCartoonMesh(
    roofGroup,
    new THREE.BoxGeometry(0.85, 1.6, 0.85),
    ctx.toonMat(0xc0392b),
    1.05
  );
  chimney.position.set(1.6, 5.4, -0.8);

  // Layer 5: Garden Trees, Fence & Stepping Stones
  const gardenGroup = new THREE.Group();
  gardenGroup.visible = false;
  ctx.scene.add(gardenGroup);
  [
    [-5.4, 2.6],
    [5.4, 2.6],
    [-5.2, -3.2],
    [5.2, -3.2],
  ].forEach(([tx, tz], i) => {
    const tGrp = new THREE.Group();
    tGrp.position.set(tx, 0, tz);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 1.1, 8), ctx.toonMat(0x8c583a));
    trunk.position.y = 0.55;
    const crown = ctx.addCartoonMesh(
      tGrp,
      new THREE.SphereGeometry(0.95, 12, 12),
      ctx.toonMat(i % 2 === 0 ? 0x2ed573 : 0x1dd1a1),
      1.05
    );
    crown.position.y = 1.75;
    tGrp.add(trunk);
    gardenGroup.add(tGrp);
  });
  for (let i = 0; i < 3; i++) {
    const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 0.1, 10), ctx.toonMat(0xffeaa7));
    stone.position.set(0, 0.06, 3.8 + i * 1.25);
    gardenGroup.add(stone);
  }

  const layers = [foundationGroup, wallsGroup, openingsGroup, roofGroup, gardenGroup];

  // Architect Hero standing proudly beside the build site
  const hero = createHeroRig(ctx, options.suitColor, options.capeColor);
  hero.root.position.set(-4.6, 0, 3.8);
  hero.root.rotation.y = 0.65;
  ctx.scene.add(hero.root);

  let currentStage = 0;
  let celebrateTimer = 0;
  let interactTimer = 0;

  let lastTime = performance.now();
  const animate = (now: number) => {
    if (disposed) return;
    animId = requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    const t = now * 0.001;

    // Smooth pop-in scale for visible house layers
    layers.forEach((grp) => {
      if (grp.visible) {
        grp.scale.lerp(new THREE.Vector3(1, 1, 1), Math.min(1, dt * 8));
      }
    });

    let heroAnim: HeroAnimState = 'idle';
    if (celebrateTimer > 0) {
      celebrateTimer = Math.max(0, celebrateTimer - dt);
      heroAnim = 'celebrate';
    } else if (interactTimer > 0) {
      interactTimer = Math.max(0, interactTimer - dt);
      heroAnim = 'interact';
    }

    hero.update(t, dt, heroAnim);
    ctx.updateParticles(dt);

    // Smooth cinematic orbit around the house (faster celebration orbit when complete)
    const orbitSpeed = currentStage >= 5 ? 0.42 : 0.14;
    const camAngle = Math.sin(t * orbitSpeed) * 0.45 - 0.18;
    const dist = currentStage >= 5 ? 14.5 : 13.8;
    ctx.camera.position.set(Math.sin(camAngle) * dist, 6.2, Math.cos(camAngle) * dist);
    ctx.camera.lookAt(0, 2.0, 0);

    ctx.renderer.render(ctx.scene, ctx.camera);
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
          grp.scale.set(0.2, 0.2, 0.2);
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
      ctx.spawnBurst(new THREE.Vector3(0, 4.5, 0), [0xffd32a, 0xff52b9, 0x00f2fe, 0x2ed573], 48, 8.5);
    },
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(animId);
      ctx.dispose();
    },
  };
}
