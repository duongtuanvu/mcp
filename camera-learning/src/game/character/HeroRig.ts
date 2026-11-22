import * as THREE from 'three';
import type { ThreeViewportContext } from '../core/threeCore';

export type HeroAnimState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'jump'
  | 'interact'
  | 'celebrate'
  | 'dance_left'
  | 'dance_right'
  | 'dance_both'
  | 'dance_cross'
  | 'dance_punch';

export interface HeroRigInstance {
  root: THREE.Group;
  setOutfit: (suitColor: number, capeColor: number) => void;
  update: (t: number, dt: number, state: HeroAnimState) => void;
}

export function createHeroRig(
  ctx: ThreeViewportContext,
  suitColor = 0x3742fa,
  capeColor = 0xff4757
): HeroRigInstance {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const suitMat = ctx.toonMat(suitColor);
  const capeMat = ctx.toonMat(capeColor);
  const skinMat = ctx.toonMat(0xffdab9);
  const goldMat = ctx.toonMat(0xffd32a, 0xffa801, 0.25);

  // Legs / Boots Pivots
  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(-0.28, 0.55, 0);
  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(0.28, 0.55, 0);
  bodyPivot.add(leftLegPivot, rightLegPivot);

  const bootGeo = new THREE.CapsuleGeometry(0.18, 0.28, 6, 10);
  const leftBoot = ctx.addCartoonMesh(leftLegPivot, bootGeo, capeMat, 1.08);
  leftBoot.position.set(0, -0.32, 0.04);
  const rightBoot = ctx.addCartoonMesh(rightLegPivot, bootGeo, capeMat, 1.08);
  rightBoot.position.set(0, -0.32, 0.04);

  // Torso
  const torso = ctx.addCartoonMesh(
    bodyPivot,
    new THREE.CylinderGeometry(0.45, 0.52, 0.95, 16),
    suitMat,
    1.07
  );
  torso.position.y = 1.02;

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.53, 0.54, 0.15, 16), goldMat);
  belt.position.y = 0.72;
  bodyPivot.add(belt);

  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), goldMat);
  star.position.set(0, 1.08, 0.48);
  star.scale.set(1, 1, 0.45);
  bodyPivot.add(star);

  // Cape
  const cape = ctx.addCartoonMesh(bodyPivot, new THREE.ConeGeometry(0.72, 1.32, 10), capeMat, 1.05);
  cape.position.set(0, 0.98, -0.42);
  cape.rotation.x = 0.36;
  cape.scale.set(1, 1, 0.28);

  // Head
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.92, 0);
  bodyPivot.add(headGroup);

  ctx.addCartoonMesh(headGroup, new THREE.SphereGeometry(0.58, 20, 20), skinMat, 1.06);
  const helmet = ctx.addCartoonMesh(
    headGroup,
    new THREE.SphereGeometry(0.63, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.58),
    suitMat,
    1.05
  );
  helmet.rotation.x = -0.2;

  const crest = ctx.addCartoonMesh(headGroup, new THREE.ConeGeometry(0.2, 0.48, 4), goldMat, 1.08);
  crest.position.set(0, 0.58, 0.4);
  crest.rotation.x = 0.35;

  // Eyes
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1a1829 });
  const shineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const makeEye = (x: number) => {
    const g = new THREE.Group();
    g.position.set(x, 0.02, 0.53);
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 10), eyeMat);
    iris.scale.set(1, 1.25, 0.5);
    const shine = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), shineMat);
    shine.position.set(-0.025, 0.04, 0.045);
    g.add(iris, shine);
    headGroup.add(g);
    return g;
  };
  const eyeL = makeEye(-0.2);
  const eyeR = makeEye(0.2);

  // Arms Pivots (fully articulated for walk, dance poses, punch, celebrate!)
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.56, 1.32, 0);
  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.56, 1.32, 0);
  bodyPivot.add(leftArmPivot, rightArmPivot);

  const armGeo = new THREE.CapsuleGeometry(0.14, 0.44, 6, 10);
  const armL = ctx.addCartoonMesh(leftArmPivot, armGeo, suitMat, 1.08);
  armL.position.set(0, -0.26, 0);
  const handL = ctx.addCartoonMesh(leftArmPivot, new THREE.SphereGeometry(0.14, 10, 10), skinMat, 1.08);
  handL.position.set(0, -0.54, 0);

  const armR = ctx.addCartoonMesh(rightArmPivot, armGeo, suitMat, 1.08);
  armR.position.set(0, -0.26, 0);
  const handR = ctx.addCartoonMesh(rightArmPivot, new THREE.SphereGeometry(0.14, 10, 10), skinMat, 1.08);
  handR.position.set(0, -0.54, 0);

  const lerp = THREE.MathUtils.lerp;

  const setOutfit = (nextSuit: number, nextCape: number) => {
    suitMat.color.setHex(nextSuit);
    capeMat.color.setHex(nextCape);
  };

  const update = (t: number, dt: number, state: HeroAnimState) => {
    const k = Math.min(1, dt * 12);
    const blink = Math.sin(t * 1.8) > 0.97 ? 0.14 : 1;
    eyeL.scale.y = blink;
    eyeR.scale.y = blink;

    let targetY = Math.sin(t * 3.2) * 0.05;
    let lLegX = 0;
    let rLegX = 0;
    let lArmX = 0;
    let lArmZ = 0.25;
    let rArmX = 0;
    let rArmZ = -0.25;
    let headY = 0;

    if (state === 'walk' || state === 'run') {
      const freq = state === 'run' ? 12 : 8.5;
      const amp = state === 'run' ? 0.75 : 0.5;
      targetY = Math.abs(Math.sin(t * freq)) * (state === 'run' ? 0.22 : 0.12);
      lLegX = Math.sin(t * freq) * amp;
      rLegX = -Math.sin(t * freq) * amp;
      lArmX = -Math.sin(t * freq) * amp * 0.85;
      rArmX = Math.sin(t * freq) * amp * 0.85;
    } else if (state === 'jump') {
      targetY = 0.65 + Math.sin(t * 10) * 0.25;
      lArmZ = 2.5;
      rArmZ = -2.5;
      lLegX = 0.35;
      rLegX = -0.35;
    } else if (state === 'interact') {
      rArmX = -1.25 + Math.sin(t * 8) * 0.25;
      lArmZ = 0.4;
    } else if (state === 'celebrate') {
      targetY = Math.abs(Math.sin(t * 9)) * 0.45;
      lArmZ = 2.75 + Math.sin(t * 12) * 0.25;
      rArmZ = -2.75 - Math.sin(t * 12) * 0.25;
      headY = Math.sin(t * 6) * 0.25;
    } else if (state === 'dance_left') {
      targetY = Math.abs(Math.sin(t * 7)) * 0.16;
      lArmZ = 2.85;
      rArmZ = -0.35;
      headY = 0.22;
    } else if (state === 'dance_right') {
      targetY = Math.abs(Math.sin(t * 7)) * 0.16;
      rArmZ = -2.85;
      lArmZ = 0.35;
      headY = -0.22;
    } else if (state === 'dance_both') {
      targetY = Math.abs(Math.sin(t * 8)) * 0.28;
      lArmZ = 2.9;
      rArmZ = -2.9;
    } else if (state === 'dance_cross') {
      targetY = Math.abs(Math.sin(t * 6)) * 0.12;
      lArmX = -1.15;
      lArmZ = -0.85;
      rArmX = -1.15;
      rArmZ = 0.85;
    } else if (state === 'dance_punch') {
      targetY = 0.14;
      rArmX = -1.55;
      lArmX = -0.55;
      lArmZ = 0.5;
    }

    bodyPivot.position.y = lerp(bodyPivot.position.y, targetY, k);
    leftLegPivot.rotation.x = lerp(leftLegPivot.rotation.x, lLegX, k);
    rightLegPivot.rotation.x = lerp(rightLegPivot.rotation.x, rLegX, k);
    leftArmPivot.rotation.x = lerp(leftArmPivot.rotation.x, lArmX, k);
    leftArmPivot.rotation.z = lerp(leftArmPivot.rotation.z, lArmZ, k);
    rightArmPivot.rotation.x = lerp(rightArmPivot.rotation.x, rArmX, k);
    rightArmPivot.rotation.z = lerp(rightArmPivot.rotation.z, rArmZ, k);
    headGroup.rotation.y = lerp(headGroup.rotation.y, headY, k);
    cape.rotation.x = 0.36 + (state === 'run' ? 0.35 : 0) + Math.sin(t * 5) * 0.08;
  };

  return { root, setOutfit, update };
}
