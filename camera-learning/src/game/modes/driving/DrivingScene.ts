import * as THREE from 'three';
import { createSignSprite, createThreeViewport } from '../../core/threeCore';
import type { DrivingMission } from '../../../learning/types';

export interface DrivingSceneController {
  setControls: (throttle: number, steer: number) => void;
  setActiveStop: (index: number) => void;
  setCarColors: (bodyColor: number, accentColor: number, speedBonus: number) => void;
  celebrateDelivery: () => void;
  dispose: () => void;
}

export function mountDrivingScene(
  parent: HTMLElement,
  options: {
    missions: DrivingMission[];
    bodyColor: number;
    accentColor: number;
    speedBonus: number;
    onReachStop: (stopIndex: number) => void;
    onSpeedChange?: (kmh: number) => void;
  }
): DrivingSceneController {
  const ctx = createThreeViewport(parent, {
    skyTop: 0x1e88e5,
    skyMid: 0x64b5f6,
    skyBottom: 0xfff59d,
    fogColor: 0xbbe2ff,
    fogDensity: 0.0055,
    fov: 50,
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

  // ===================== 3D CITY ROADS & INTERSECTIONS =====================
  const grass = new THREE.Mesh(new THREE.BoxGeometry(74, 1, 74), ctx.toonMat(0x4cd137));
  grass.position.y = -0.5;
  grass.receiveShadow = true;
  ctx.scene.add(grass);

  const roadMat = ctx.toonMat(0x3a3e54);
  const stripeMat = new THREE.MeshBasicMaterial({ color: 0xffeaa7 });

  // Horizontal & Vertical main roads + perimeter roads
  [-14, 0, 14].forEach((pos) => {
    const roadH = new THREE.Mesh(new THREE.BoxGeometry(44, 0.06, 5.2), roadMat);
    roadH.position.set(0, 0.03, pos);
    roadH.receiveShadow = true;
    ctx.scene.add(roadH);

    const roadV = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.06, 44), roadMat);
    roadV.position.set(pos, 0.03, 0);
    roadV.receiveShadow = true;
    ctx.scene.add(roadV);
  });

  // Road Center Dashed Stripes
  for (let d = -18; d <= 18; d += 4) {
    const s1 = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 0.22), stripeMat);
    s1.position.set(d, 0.04, 0);
    const s2 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 1.6), stripeMat);
    s2.position.set(0, 0.04, d);
    ctx.scene.add(s1, s2);
  }

  // Animated 3D Traffic Light at Center Intersection
  const tlGroup = new THREE.Group();
  tlGroup.position.set(3.4, 0, -3.4);
  ctx.scene.add(tlGroup);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 4.2, 8), ctx.toonMat(0x2d3436));
  pole.position.y = 2.1;
  const box = ctx.addCartoonMesh(tlGroup, new THREE.BoxGeometry(0.75, 1.85, 0.65), ctx.toonMat(0x1e272e), 1.05);
  box.position.y = 4.2;
  const redLight = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 10), new THREE.MeshBasicMaterial({ color: 0xff3838 }));
  redLight.position.set(0, 4.72, 0.32);
  const yellowLight = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 10), new THREE.MeshBasicMaterial({ color: 0xffd32a }));
  yellowLight.position.set(0, 4.2, 0.32);
  const greenLight = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 10), new THREE.MeshBasicMaterial({ color: 0x2ed573 }));
  greenLight.position.set(0, 3.68, 0.32);
  tlGroup.add(pole, redLight, yellowLight, greenLight);

  // Decorative City Blocks in inner quadrants
  const blockColors = [0xff9ff3, 0x54a0ff, 0xff9f43, 0x1dd1a1];
  [
    [-7, -7],
    [7, -7],
    [-7, 7],
    [7, 7],
  ].forEach(([bx, bz], i) => {
    const b = ctx.addCartoonMesh(
      ctx.scene,
      new THREE.BoxGeometry(4.4, 3.6 + (i % 2) * 1.4, 4.4),
      ctx.toonMat(blockColors[i]),
      1.04
    );
    b.position.set(bx, (3.6 + (i % 2) * 1.4) / 2, bz);
  });

  // ===================== DELIVERY STOP LANDMARKS & BEACONS =====================
  const stopBeacons: THREE.Group[] = [];
  const beaconColors = [0xffd32a, 0x00f2fe, 0xff4757];

  options.missions.forEach((m, idx) => {
    const g = new THREE.Group();
    g.position.set(m.targetPos.x, 0, m.targetPos.z);
    ctx.scene.add(g);

    // Building next to drop-off zone
    const bld = ctx.addCartoonMesh(
      g,
      new THREE.BoxGeometry(4.6, 4.0, 4.2),
      ctx.toonMat(beaconColors[idx % 3]),
      1.04
    );
    bld.position.set(m.targetPos.x < 0 ? -4.8 : 4.8, 2.0, 0);

    // Glowing Target Beacon Ring & Pillar on the road
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.7, 2.4, 28),
      new THREE.MeshBasicMaterial({ color: beaconColors[idx % 3], side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.1;

    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 1.5, 6.5, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: beaconColors[idx % 3],
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.25,
      })
    );
    beam.position.y = 3.25;

    const sign = createSignSprite(`${m.stopEmoji} ${m.stopName}`, '#1b1448', '#ffd32a');
    sign.position.set(0, 6.8, 0);

    g.add(ring, beam, sign);
    stopBeacons.push(g);
  });

  // ===================== DRIVABLE 3D CAR =====================
  const carGroup = new THREE.Group();
  carGroup.position.set(0, 0, 12);
  ctx.scene.add(carGroup);

  const carBodyMat = ctx.toonMat(options.bodyColor);
  const carAccentMat = ctx.toonMat(options.accentColor);

  const chassis = ctx.addCartoonMesh(carGroup, new THREE.BoxGeometry(1.85, 0.78, 3.3), carBodyMat, 1.05);
  chassis.position.y = 0.68;

  const cabin = ctx.addCartoonMesh(carGroup, new THREE.BoxGeometry(1.55, 0.72, 1.65), carAccentMat, 1.05);
  cabin.position.set(0, 1.38, -0.15);

  // Headlights
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff3bf });
  [-0.62, 0.62].forEach((hx) => {
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), headMat);
    hl.position.set(hx, 0.72, -1.66);
    carGroup.add(hl);
  });

  // 4 Spinning Wheels
  const wheels: THREE.Mesh[] = [];
  const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.28, 14);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheelMat = ctx.toonMat(0x222533);
  [
    [-0.98, 0.38, -1.0],
    [0.98, 0.38, -1.0],
    [-0.98, 0.38, 1.0],
    [0.98, 0.38, 1.0],
  ].forEach(([wx, wy, wz]) => {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.position.set(wx, wy, wz);
    w.castShadow = true;
    carGroup.add(w);
    wheels.push(w);
  });

  // Direction Arrow above car pointing to active delivery stop!
  const guideArrow = ctx.addCartoonMesh(
    carGroup,
    new THREE.ConeGeometry(0.34, 0.9, 6),
    ctx.toonMat(0xffd32a, 0xffa801, 0.6),
    1.08
  );
  guideArrow.rotation.x = -Math.PI / 2;
  guideArrow.position.set(0, 2.55, 0);

  // ===================== DRIVING PHYSICS & CONTROLS =====================
  let activeStop = 0;
  let stopTriggered = false;
  let speedBonus = options.speedBonus || 1.0;

  let carSpeed = 0;
  let carHeading = 0; // 0 = facing -Z
  let touchThrottle = 0;
  let touchSteer = 0;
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

  let lastTime = performance.now();
  let lastSpeedReport = 0;

  const animate = (now: number) => {
    if (disposed) return;
    animId = requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    const t = now * 0.001;

    // Cycle traffic lights every 4 seconds
    const phase = Math.floor(t / 3.5) % 3;
    (redLight.material as THREE.MeshBasicMaterial).color.setHex(phase === 0 ? 0xff3838 : 0x441111);
    (yellowLight.material as THREE.MeshBasicMaterial).color.setHex(phase === 1 ? 0xffd32a : 0x443811);
    (greenLight.material as THREE.MeshBasicMaterial).color.setHex(phase === 2 ? 0x2ed573 : 0x114422);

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
    for (const [bx, bz] of [[-7, -7], [7, -7], [-7, 7], [7, 7]]) {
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
      guideArrow.position.y = 2.55 + Math.sin(t * 5) * 0.14;

      const dist = Math.hypot(dx, dz);
      if (dist < 3.2 && !stopTriggered) {
        stopTriggered = true;
        carSpeed = 0;
        options.onReachStop(activeStop);
      }
    }

    ctx.updateParticles(dt);

    // Smooth 3rd-Person Chase Camera behind car
    const camDist = 11.2;
    const desiredCam = new THREE.Vector3(
      carGroup.position.x + Math.sin(carHeading) * camDist,
      6.4,
      carGroup.position.z + Math.cos(carHeading) * camDist
    );
    ctx.camera.position.lerp(desiredCam, Math.min(1, dt * 5.0));
    ctx.camera.lookAt(carGroup.position.x, 1.3, carGroup.position.z);

    ctx.renderer.render(ctx.scene, ctx.camera);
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
