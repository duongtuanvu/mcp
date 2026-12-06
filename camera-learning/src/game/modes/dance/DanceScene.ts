import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { calmScenery, createThreeViewport, makeCanvasTexture, markFocal, seededRandom } from '../../core/threeCore';
import { glowTexture, mergeParts, P } from '../../core/props';
import {
  createBuddyFactory,
  createHeroRig,
  type HeroAnimState,
  type HeroGender,
} from '../../character/HeroRig';

export interface DanceSceneController {
  setPoseAnim: (anim: HeroAnimState) => void;
  triggerSuccessBurst: () => void;
  setOutfit: (suitColor: number, capeColor: number) => void;
  dispose: () => void;
}

// Stage accents are deliberately soft: the dancer and the question are the bright things on screen.
const NEON = [0x7fcfe0, 0xe79ac4, 0xf0d27f, 0x8fd3a4, 0xb59ae0];

function discoFloorTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(512, 512, (c) => {
    c.fillStyle = '#2a2350';
    c.fillRect(0, 0, 512, 512);
    const palette = ['#5f86b8', '#8a6fb0', '#6f5f9e', '#7c94c4'];
    const rings = [44, 92, 140, 188, 236];
    const rnd = seededRandom(21);
    for (let ri = 0; ri < rings.length - 1; ri++) {
      const segs = 8 + ri * 4;
      for (let s = 0; s < segs; s++) {
        const a0 = (s / segs) * Math.PI * 2 + 0.02;
        const a1 = ((s + 1) / segs) * Math.PI * 2 - 0.02;
        c.beginPath();
        c.arc(256, 256, rings[ri + 1] - 3, a0, a1);
        c.arc(256, 256, rings[ri] + 3, a1, a0, true);
        c.closePath();
        c.globalAlpha = 0.28 + rnd() * 0.22;
        c.fillStyle = palette[(s + ri * 2) % palette.length];
        c.fill();
      }
    }
    c.globalAlpha = 1;
    // Centre star
    const glow = c.createRadialGradient(256, 256, 4, 256, 256, 44);
    glow.addColorStop(0, '#fff6c9');
    glow.addColorStop(1, '#f0b35a');
    c.fillStyle = glow;
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 40 : 17;
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      if (i === 0) c.moveTo(256 + Math.cos(a) * r, 256 + Math.sin(a) * r);
      else c.lineTo(256 + Math.cos(a) * r, 256 + Math.sin(a) * r);
    }
    c.closePath();
    c.fill();
  });
}

function curtainTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(512, 256, (c, w, h) => {
    const base = c.createLinearGradient(0, 0, 0, h);
    base.addColorStop(0, '#3e3470');
    base.addColorStop(0.6, '#5a4383');
    base.addColorStop(1, '#2a2350');
    c.fillStyle = base;
    c.fillRect(0, 0, w, h);
    // Soft vertical folds
    for (let x = 0; x < w; x += 32) {
      const fold = c.createLinearGradient(x, 0, x + 32, 0);
      fold.addColorStop(0, 'rgba(20,5,60,0.38)');
      fold.addColorStop(0.5, 'rgba(220,200,255,0.10)');
      fold.addColorStop(1, 'rgba(20,5,60,0.38)');
      c.fillStyle = fold;
      c.fillRect(x, 0, 32, h);
    }
    // Sparkles
    const rnd = seededRandom(9);
    c.fillStyle = '#fff3c4';
    for (let i = 0; i < 28; i++) {
      c.globalAlpha = 0.18 + rnd() * 0.3;
      const r = 1 + rnd() * 2.2;
      c.beginPath();
      c.arc(rnd() * w, rnd() * h * 0.85, r, 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
  });
}

function noteTexture(glyph: string): THREE.CanvasTexture {
  return makeCanvasTexture(96, 96, (c) => {
    c.font = '900 76px "Segoe UI Symbol", "Arial Unicode MS", Arial, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    c.lineWidth = 10;
    c.strokeStyle = 'rgba(40,16,90,0.9)';
    c.strokeText(glyph, 48, 52);
    c.fillStyle = '#ffffff';
    c.fillText(glyph, 48, 52);
  });
}

export function mountDanceScene(
  parent: HTMLElement,
  options: { suitColor: number; capeColor: number; avatar?: number; gender?: HeroGender }
): DanceSceneController {
  const ctx = createThreeViewport(parent, {
    skyTop: 0x16123a,
    skyMid: 0x2c2560,
    skyBottom: 0x5a4383,
    fogColor: 0x231d4c,
    fogDensity: 0.012,
    fov: 45,
    stars: true,
    shadowRange: 9,
    sunIntensity: 1.7,
    hemiIntensity: 1.25,
    hemiGround: 0x7a4fd0,
  });

  if (!ctx) {
    return { setPoseAnim: () => {}, triggerSuccessBurst: () => {}, setOutfit: () => {}, dispose: () => {} };
  }

  let disposed = false;
  let animId = 0;
  const { scene } = ctx;

  // Key light from the front so the dancer's face is always readable
  ctx.sun.color.setHex(0xfff0fa);
  ctx.sun.position.set(4, 14, 12);

  /* ---------------- Venue floor ---------------- */
  const venue = new THREE.Mesh(new THREE.CircleGeometry(40, 40), ctx.toonMat(0x1d1148));
  venue.rotation.x = -Math.PI / 2;
  venue.position.y = -0.9;
  venue.receiveShadow = true;
  scene.add(venue);

  /* ---------------- Stage ---------------- */
  const floorTex = discoFloorTexture();
  const stageTopMat = new THREE.MeshToonMaterial({
    map: floorTex,
    gradientMap: ctx.gradientMap,
    emissive: 0xffffff,
    emissiveMap: floorTex,
    emissiveIntensity: 0.2,
  });
  const stageSideMat = ctx.toonMat(0x3a2a86);
  const stageBase = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 5.9, 0.9, 40), [
    stageSideMat,
    stageTopMat,
    stageSideMat,
  ]);
  stageBase.position.y = -0.45;
  stageBase.receiveShadow = true;
  scene.add(stageBase);

  const stageTrim = new THREE.Mesh(
    mergeParts([
      P.torus(5.52, 0.13, 0x00f2fe, [0, 0.02, 0], [Math.PI / 2, 0, 0], 48),
      P.torus(5.86, 0.1, 0xff52b9, [0, -0.84, 0], [Math.PI / 2, 0, 0], 48),
    ]),
    new THREE.MeshBasicMaterial({ vertexColors: true })
  );
  scene.add(stageTrim);

  // Bulb lights around the stage skirt
  const bulbGeo = new THREE.SphereGeometry(0.13, 8, 6);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, 24);
  const bulbMatrix = new THREE.Matrix4();
  const bulbColor = new THREE.Color();
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    bulbMatrix.makeTranslation(Math.sin(a) * 5.74, -0.42, Math.cos(a) * 5.74);
    bulbs.setMatrixAt(i, bulbMatrix);
    bulbs.setColorAt(i, bulbColor.setHex(NEON[i % 3]));
  }
  scene.add(bulbs);

  const spotRing = new THREE.Mesh(
    new THREE.RingGeometry(1.75, 2.0, 40),
    new THREE.MeshBasicMaterial({ color: 0xfff3b0, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
  );
  spotRing.rotation.x = -Math.PI / 2;
  spotRing.position.y = 0.03;
  scene.add(spotRing);

  /* ---------------- Backdrop: curtain, truss, equalizer ---------------- */
  const curtainTex = curtainTexture();
  curtainTex.wrapS = THREE.RepeatWrapping;
  curtainTex.repeat.set(2, 1);
  const curtain = new THREE.Mesh(
    new THREE.CylinderGeometry(11.5, 11.5, 13, 28, 1, true, Math.PI - 1.15, 2.3),
    new THREE.MeshBasicMaterial({ map: curtainTex, side: THREE.BackSide })
  );
  curtain.position.y = 5.2;
  scene.add(curtain);

  const metal = 0x3c3288;
  const trussParts: THREE.BufferGeometry[] = [
    P.cyl(0.32, 0.4, 9.4, metal, [-7.2, 3.8, -5.6], undefined, 8),
    P.cyl(0.32, 0.4, 9.4, metal, [7.2, 3.8, -5.6], undefined, 8),
    P.box(15.4, 0.5, 0.5, metal, [0, 8.5, -5.6]),
    P.box(15.4, 0.14, 0.14, 0xffd32a, [0, 8.86, -5.6]),
    P.cyl(0.55, 0.62, 0.36, 0xffd32a, [-7.2, -0.72, -5.6], undefined, 8),
    P.cyl(0.55, 0.62, 0.36, 0xffd32a, [7.2, -0.72, -5.6], undefined, 8),
  ];
  const beamXs = [-5.2, -1.8, 1.8, 5.2];
  beamXs.forEach((bx) => {
    trussParts.push(P.cyl(0.3, 0.42, 0.6, 0x231b5c, [bx, 8.0, -5.5], [0.5, 0, 0], 10));
    trussParts.push(P.cyl(0.24, 0.24, 0.08, 0xfff3b0, [bx, 7.72, -5.34], [0.5, 0, 0], 10));
  });
  ctx.addCartoonMesh(scene, mergeParts(trussParts), ctx.paintMat, 0.04);

  // Sweeping light beams (additive, no real lights involved)
  const beamGeo = new THREE.ConeGeometry(2.0, 10, 14, 1, true);
  beamGeo.translate(0, -5, 0);
  const beams: THREE.Mesh[] = beamXs.map((bx, i) => {
    const beam = new THREE.Mesh(
      beamGeo,
      new THREE.MeshBasicMaterial({
        color: NEON[i % NEON.length],
        transparent: true,
        opacity: 0.05,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
      })
    );
    beam.position.set(bx, 7.8, -5.3);
    scene.add(beam);
    return beam;
  });

  // Pulsing equalizer pillars behind the stage
  const eqBars: THREE.Mesh[] = [];
  const eqColors = [0x6f9fc8, 0x9b83c4, 0x7f8fd0, 0x8a7bc0, 0x7f8fd0, 0x9b83c4, 0x6f9fc8];
  const eqGeo = new RoundedBoxGeometry(0.95, 1, 0.7, 2, 0.16);
  eqGeo.translate(0, 0.5, 0);
  for (let i = 0; i < 7; i++) {
    const bar = ctx.addCartoonMesh(scene, eqGeo, ctx.toonMat(eqColors[i], eqColors[i], 0.15), 0.035);
    bar.position.set((i - 3) * 1.45, -0.9, -5.4);
    bar.castShadow = false;
    eqBars.push(bar);
  }

  // Speaker stacks
  const speakerGeo = mergeParts([
    P.rbox(1.7, 2.1, 1.3, 0.14, 0x2a2066, [0, 1.05, 0]),
    P.rbox(1.5, 1.4, 1.2, 0.14, 0x34287c, [0, 2.8, 0]),
    P.cyl(0.58, 0.58, 0.12, 0x141033, [0, 1.0, 0.66], [Math.PI / 2, 0, 0], 16),
    P.cyl(0.36, 0.36, 0.16, 0x8f7dff, [0, 1.0, 0.68], [Math.PI / 2, 0, 0], 14),
    P.cyl(0.42, 0.42, 0.12, 0x141033, [0, 2.8, 0.61], [Math.PI / 2, 0, 0], 14),
    P.cyl(0.24, 0.24, 0.16, 0xff7ad1, [0, 2.8, 0.63], [Math.PI / 2, 0, 0], 12),
  ]);
  const speakers: THREE.Mesh[] = [-1, 1].map((side) => {
    const sp = ctx.addCartoonMesh(scene, speakerGeo, ctx.paintMat, 0.04);
    sp.position.set(side * 6.6, -0.9, -2.6);
    sp.rotation.y = -side * 0.5;
    return sp;
  });

  // Disco ball
  const discoBall = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.85, 2),
    new THREE.MeshStandardMaterial({
      color: 0xe6ebff,
      metalness: 0.35,
      roughness: 0.22,
      flatShading: true,
      emissive: 0x7a6cff,
      emissiveIntensity: 0.4,
    })
  );
  discoBall.position.set(0, 7.1, -1.6);
  scene.add(discoBall);
  const ballCord = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.6, 5), ctx.toonMat(0xffd32a));
  ballCord.position.set(0, 8.3, -1.6);
  scene.add(ballCord);

  const glowTex = glowTexture();
  const ballGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xbfd0ff,
      transparent: true,
      opacity: 0.25,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    })
  );
  ballGlow.scale.setScalar(4.2);
  ballGlow.position.copy(discoBall.position);
  scene.add(ballGlow);

  // Halo behind the dancer
  const heroGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xff8ad8,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    })
  );
  heroGlow.scale.set(9, 9, 1);
  heroGlow.position.set(0, 2.6, -4.6);
  scene.add(heroGlow);

  // Sweeping coloured stage lights
  const spotL = new THREE.PointLight(0xbfdcff, 10, 18, 1.6);
  spotL.position.set(-5, 6, 3);
  const spotR = new THREE.PointLight(0xf3d2ff, 10, 18, 1.6);
  spotR.position.set(5, 6, 3);
  scene.add(spotL, spotR);

  /* ---------------- Floating music notes ---------------- */
  const noteTextures = ['♪', '♫', '★'].map(noteTexture);
  const notes: { sprite: THREE.Sprite; x: number; z: number; phase: number; speed: number }[] = [];
  const noteRnd = seededRandom(4);
  for (let i = 0; i < 5; i++) {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: noteTextures[i % noteTextures.length],
        color: NEON[i % NEON.length],
        transparent: true,
        depthWrite: false,
        fog: false,
      })
    );
    const side = i % 2 === 0 ? -1 : 1;
    const x = side * (2.6 + noteRnd() * 3.4);
    const z = -3.5 + noteRnd() * 3.5;
    sprite.scale.setScalar(0.7 + noteRnd() * 0.4);
    scene.add(sprite);
    notes.push({ sprite, x, z, phase: noteRnd() * 5, speed: 0.5 + noteRnd() * 0.45 });
  }

  /* ---------------- Cheering audience ---------------- */
  const buddyFactory = createBuddyFactory(ctx);
  const fans: { group: THREE.Group; phase: number }[] = [];
  const fanDefs: Array<[number, number, number, number, boolean]> = [
    // x, z, shirt, hair, girl
    [-6.2, 2.6, 0xffd32a, 0x3b2417, false],
    [-5.0, 4.0, 0x00d2d3, 0x6b3a1e, true],
    [-3.5, 5.1, 0xff9f43, 0x2d1b12, false],
    [3.5, 5.1, 0xa55eea, 0x4a2a1b, true],
    [5.0, 4.0, 0xff6b81, 0x3b2417, false],
    [6.2, 2.6, 0x2ed573, 0x7a4a2a, true],
  ];
  fanDefs.forEach(([fx, fz, shirt, hair, girl], idx) => {
    const fan = buddyFactory.create({ shirt, hair, girl, cheer: true, stick: NEON[idx % NEON.length] });
    // Pushed back and smaller so the crowd frames the stage instead of filling the corners.
    fan.position.set(fx * 1.05, -0.9, fz - 1.4);
    fan.rotation.y = Math.atan2(-fx, -fz);
    fan.scale.setScalar(1.05);
    scene.add(fan);
    fans.push({ group: fan, phase: idx * 1.1 });
  });

  /* ---------------- Dancer ---------------- */
  const hero = createHeroRig(ctx, options.suitColor, options.capeColor, options.gender ?? 'boy', options.avatar);
  hero.root.position.set(0, 0, 0);
  hero.root.scale.setScalar(1.15);
  scene.add(markFocal(hero.root));
  markFocal(heroGlow);
  markFocal(spotRing);
  calmScenery(scene);

  let currentAnim: HeroAnimState = 'idle';
  let lastTime = performance.now();
  let burstGlow = 0;

  const animate = (now: number) => {
    if (disposed) return;
    animId = requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    const t = now * 0.001;
    const beat = Math.abs(Math.sin(t * 5.2));

    eqBars.forEach((b, i) => {
      b.scale.y = 2.2 + Math.abs(Math.sin(t * 2.6 + i * 0.85)) * 1.6;
    });
    speakers.forEach((sp) => {
      const s = 1 + beat * 0.035;
      sp.scale.set(s, s, s);
    });

    stageTopMat.emissiveIntensity = 0.16 + beat * 0.06 + burstGlow;
    burstGlow = Math.max(0, burstGlow - dt * 1.4);
    spotRing.rotation.z = t * 0.9;
    spotRing.scale.setScalar(1 + beat * 0.05);

    beams.forEach((beam, i) => {
      beam.rotation.z = Math.sin(t * 0.9 + i * 1.7) * 0.5;
      beam.rotation.x = 0.42 + Math.cos(t * 0.7 + i) * 0.16;
    });
    discoBall.rotation.y = t * 0.8;
    ballGlow.material.opacity = 0.18 + beat * 0.08;
    heroGlow.material.opacity = 0.36 + beat * 0.18;

    spotL.position.x = -5 + Math.sin(t * 2.2) * 2.2;
    spotR.position.x = 5 + Math.cos(t * 2.2) * 2.2;

    for (let i = 0; i < bulbs.count; i++) {
      const lit = (i + Math.floor(t * 1.2)) % 3;
      bulbs.setColorAt(i, bulbColor.setHex(NEON[lit]));
    }
    if (bulbs.instanceColor) bulbs.instanceColor.needsUpdate = true;

    notes.forEach((n) => {
      const cycle = (t * n.speed + n.phase) % 5;
      n.sprite.position.set(n.x + Math.sin(t * 1.6 + n.phase) * 0.35, 0.6 + cycle * 1.25, n.z);
      n.sprite.material.opacity = Math.min(1, cycle * 1.2) * Math.min(1, (5 - cycle) * 0.9);
      n.sprite.material.rotation = Math.sin(t * 2 + n.phase) * 0.3;
    });

    fans.forEach((f) => {
      const hop = Math.abs(Math.sin(t * 6.5 + f.phase));
      f.group.position.y = -0.9 + hop * 0.32;
      f.group.rotation.z = Math.sin(t * 3.25 + f.phase) * 0.08;
    });

    hero.update(t, dt, currentAnim);
    ctx.updateParticles(dt);

    // Dynamic concert camera sway
    ctx.camera.position.set(Math.sin(t * 0.35) * 0.5, 3.6, 9.6);
    ctx.camera.lookAt(0, 1.7, 0);

    ctx.renderer.render(scene, ctx.camera);
  };

  animId = requestAnimationFrame(animate);

  return {
    setPoseAnim: (anim) => {
      currentAnim = anim;
    },
    triggerSuccessBurst: () => {
      burstGlow = 0.7;
      ctx.spawnBurst(new THREE.Vector3(0, 2.6, 0.5), [0xffd32a, 0x00f2fe, 0xff52b9, 0x2ed573], 34, 7.2);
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
