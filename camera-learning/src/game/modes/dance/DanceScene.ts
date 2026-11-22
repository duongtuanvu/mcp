import * as THREE from 'three';
import { createThreeViewport } from '../../core/threeCore';
import { createHeroRig, type HeroAnimState } from '../../character/HeroRig';

export interface DanceSceneController {
  setPoseAnim: (anim: HeroAnimState) => void;
  triggerSuccessBurst: () => void;
  setOutfit: (suitColor: number, capeColor: number) => void;
  dispose: () => void;
}

export function mountDanceScene(
  parent: HTMLElement,
  options: { suitColor: number; capeColor: number }
): DanceSceneController {
  const ctx = createThreeViewport(parent, {
    skyTop: 0x160b3d,
    skyMid: 0x3b1875,
    skyBottom: 0xff52b9,
    fogColor: 0x261257,
    fogDensity: 0.015,
    fov: 45,
  });

  if (!ctx) {
    return { setPoseAnim: () => {}, triggerSuccessBurst: () => {}, setOutfit: () => {}, dispose: () => {} };
  }

  let disposed = false;
  let animId = 0;

  // Concert Stage Floor
  const stageBase = ctx.addCartoonMesh(
    ctx.scene,
    new THREE.CylinderGeometry(5.5, 6.2, 0.9, 32),
    ctx.toonMat(0x2d1f66),
    1.02
  );
  stageBase.position.y = -0.45;

  const neonRing1 = new THREE.Mesh(
    new THREE.TorusGeometry(5.55, 0.14, 10, 48),
    new THREE.MeshBasicMaterial({ color: 0x00f2fe })
  );
  neonRing1.rotation.x = Math.PI / 2;
  neonRing1.position.y = 0.02;
  ctx.scene.add(neonRing1);

  const neonRing2 = new THREE.Mesh(
    new THREE.RingGeometry(2.2, 2.55, 32),
    new THREE.MeshBasicMaterial({ color: 0xff52b9, side: THREE.DoubleSide })
  );
  neonRing2.rotation.x = -Math.PI / 2;
  neonRing2.position.y = 0.03;
  ctx.scene.add(neonRing2);

  // Pulsing 3D Music Equalizer Pillars behind stage
  const eqBars: THREE.Mesh[] = [];
  const eqColors = [0x00f2fe, 0xff52b9, 0xffd32a, 0x2ed573, 0xa55eea, 0x00f2fe, 0xff52b9];
  for (let i = 0; i < 7; i++) {
    const bar = ctx.addCartoonMesh(
      ctx.scene,
      new THREE.BoxGeometry(0.95, 2.2, 0.7),
      ctx.toonMat(eqColors[i], eqColors[i], 0.55),
      1.04
    );
    bar.position.set((i - 3) * 1.45, 1.1, -5.2);
    eqBars.push(bar);
  }

  // Sweeping Stage Spotlights
  const spotL = new THREE.PointLight(0x00f2fe, 4, 18);
  spotL.position.set(-5, 6, 3);
  const spotR = new THREE.PointLight(0xff52b9, 4, 18);
  spotR.position.set(5, 6, 3);
  ctx.scene.add(spotL, spotR);

  // Cheering 3D Cartoon Audience Fans around front-sides
  const fans: { group: THREE.Group; phase: number }[] = [];
  [
    [-4.8, 3.6, 0xffd32a],
    [-3.4, 4.6, 0x00f2fe],
    [3.4, 4.6, 0xff6b81],
    [4.8, 3.6, 0x2ed573],
  ].forEach(([fx, fz, col], idx) => {
    const fg = new THREE.Group();
    fg.position.set(fx, -0.35, fz);
    fg.rotation.y = Math.atan2(-fx, -fz);
    const body = ctx.addCartoonMesh(fg, new THREE.CapsuleGeometry(0.32, 0.48, 6, 10), ctx.toonMat(col), 1.07);
    body.position.y = 0.55;
    const head = ctx.addCartoonMesh(fg, new THREE.SphereGeometry(0.35, 12, 12), ctx.toonMat(0xffdab9), 1.07);
    head.position.y = 1.25;
    ctx.scene.add(fg);
    fans.push({ group: fg, phase: idx * 1.1 });
  });

  // Main 3D Dancer Hero
  const hero = createHeroRig(ctx, options.suitColor, options.capeColor);
  hero.root.position.set(0, 0, 0);
  hero.root.scale.setScalar(1.35);
  ctx.scene.add(hero.root);

  let currentAnim: HeroAnimState = 'idle';
  let lastTime = performance.now();

  const animate = (now: number) => {
    if (disposed) return;
    animId = requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    const t = now * 0.001;

    // Pulse equalizer bars & stage lights to the beat
    eqBars.forEach((b, i) => {
      const h = 0.7 + Math.abs(Math.sin(t * 5.2 + i * 0.85)) * 2.1;
      b.scale.y = h;
      b.position.y = h * 1.1;
    });

    neonRing2.rotation.z = t * 1.1;
    spotL.position.x = -5 + Math.sin(t * 2.2) * 2.2;
    spotR.position.x = 5 + Math.cos(t * 2.2) * 2.2;

    fans.forEach((f) => {
      f.group.position.y = -0.35 + Math.abs(Math.sin(t * 6.5 + f.phase)) * 0.35;
    });

    hero.update(t, dt, currentAnim);
    ctx.updateParticles(dt);

    // Dynamic concert camera sway
    ctx.camera.position.set(Math.sin(t * 0.7) * 1.6, 3.6, 9.6);
    ctx.camera.lookAt(0, 1.55, 0);

    ctx.renderer.render(ctx.scene, ctx.camera);
  };

  animId = requestAnimationFrame(animate);

  return {
    setPoseAnim: (anim) => {
      currentAnim = anim;
    },
    triggerSuccessBurst: () => {
      ctx.spawnBurst(new THREE.Vector3(0, 2.2, 0.5), [0xffd32a, 0x00f2fe, 0xff52b9, 0x2ed573], 34, 7.2);
    },
    setOutfit: (suitColor, capeColor) => {
      hero.setOutfit(suitColor, capeColor);
    },
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(animId);
      ctx.dispose();
    },
  };
}
