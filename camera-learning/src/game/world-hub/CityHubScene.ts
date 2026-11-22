import * as THREE from 'three';
import { createSignSprite, createThreeViewport } from '../core/threeCore';
import { createHeroRig, type HeroAnimState } from '../character/HeroRig';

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

export function mountCityHub(
  parent: HTMLElement,
  options: {
    suitColor: number;
    capeColor: number;
    onNearZone: (zone: CityZoneDef | null) => void;
    onFps?: (fps: number) => void;
  }
): CityHubController {
  const ctx = createThreeViewport(parent, {
    skyTop: 0x2b6cb0,
    skyMid: 0x63b3ed,
    skyBottom: 0xffeaa7,
    fogColor: 0xaad8ff,
    fogDensity: 0.006,
    fov: 48,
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

  // ===================== CITY GROUND, PLAZA & ROADS =====================
  const grass = new THREE.Mesh(
    new THREE.CylinderGeometry(42, 40, 1.2, 48),
    ctx.toonMat(0x4cd137)
  );
  grass.position.y = -0.6;
  grass.receiveShadow = true;
  ctx.scene.add(grass);

  // Outer Ring Road for moving 3D cars
  const ringRoad = new THREE.Mesh(
    new THREE.RingGeometry(21.5, 26.5, 48),
    ctx.toonMat(0x3b3f5c)
  );
  ringRoad.rotation.x = -Math.PI / 2;
  ringRoad.position.y = 0.02;
  ringRoad.receiveShadow = true;
  ctx.scene.add(ringRoad);

  // Central Plaza Circle
  const plaza = new THREE.Mesh(
    new THREE.CylinderGeometry(7.2, 7.5, 0.14, 32),
    ctx.toonMat(0xf5f0ff)
  );
  plaza.position.y = 0.03;
  plaza.receiveShadow = true;
  ctx.scene.add(plaza);

  // Glowing Central Fountain
  const fountainBase = ctx.addCartoonMesh(
    ctx.scene,
    new THREE.CylinderGeometry(2.1, 2.4, 0.75, 16),
    ctx.toonMat(0x74b9ff),
    1.04
  );
  fountainBase.position.y = 0.4;
  const fountainJet = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.75, 2.1, 12),
    ctx.toonMat(0x00f2fe, 0x00f2fe, 0.45)
  );
  fountainJet.position.y = 1.65;
  ctx.scene.add(fountainJet);

  const fountainStar = ctx.addCartoonMesh(
    ctx.scene,
    new THREE.OctahedronGeometry(0.65, 0),
    ctx.toonMat(0xffd32a, 0xffa801, 0.45),
    1.08
  );
  fountainStar.position.y = 3.2;

  // Diagonal Walkways from Plaza to the 4 Playable Zones
  CITY_ZONES.forEach((z) => {
    const len = Math.hypot(z.x, z.z);
    const path = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.08, len),
      ctx.toonMat(0xffeaa7)
    );
    path.position.set(z.x * 0.5, 0.03, z.z * 0.5);
    path.rotation.y = Math.atan2(z.x, z.z);
    path.receiveShadow = true;
    ctx.scene.add(path);
  });

  // ===================== 4 INTERACTIVE PLAYABLE 3D BUILDINGS =====================
  const portalRings: THREE.Mesh[] = [];
  CITY_ZONES.forEach((zone) => {
    const bGroup = new THREE.Group();
    bGroup.position.set(zone.x, 0, zone.z);
    ctx.scene.add(bGroup);

    // Main Stylized Building
    const body = ctx.addCartoonMesh(
      bGroup,
      new THREE.BoxGeometry(5.6, 4.4, 5.2),
      ctx.toonMat(zone.color),
      1.04
    );
    body.position.y = 2.2;

    const roof = ctx.addCartoonMesh(
      bGroup,
      new THREE.ConeGeometry(4.4, 2.6, 4),
      ctx.toonMat(0x2d1f66),
      1.04
    );
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 5.6;

    // Door & Windows
    const door = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 2.2, 0.2),
      ctx.toonMat(0xffd32a)
    );
    const faceAngle = Math.atan2(-zone.x, -zone.z);
    bGroup.rotation.y = faceAngle;
    door.position.set(0, 1.1, 2.62);
    bGroup.add(door);

    [-1.6, 1.6].forEach((wx) => {
      const win = new THREE.Mesh(
        new THREE.BoxGeometry(1.0, 1.0, 0.18),
        ctx.toonMat(0x7ef9ff, 0x7ef9ff, 0.55)
      );
      win.position.set(wx, 2.8, 2.62);
      bGroup.add(win);
    });

    // Glowing Interactive Entrance Pad in front of building
    const pad = new THREE.Mesh(
      new THREE.RingGeometry(1.4, 2.0, 28),
      new THREE.MeshBasicMaterial({ color: 0xffd32a, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
    );
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(0, 0.08, 4.3);
    bGroup.add(pad);
    portalRings.push(pad);

    // Floating Signboard
    const sign = createSignSprite(`${zone.emoji} ${zone.title}`, '#1f164d', zone.cssColor);
    sign.position.set(0, 7.8, 0);
    bGroup.add(sign);
  });

  // ===================== PHASE 2-3 CITY SKYLINE LANDMARKS (SCHOOL, POLICE, HOSPITAL, FARM, CHEF, SPACE) =====================
  const decoLandmarks = [
    { x: 0, z: -29, color: 0x54a0ff, label: '🏫 Trường Học' },
    { x: -29, z: 0, color: 0x1dd1a1, label: '🌾 Nông Trại' },
    { x: 29, z: 0, color: 0xff6b81, label: '🏥 Bệnh Viện' },
    { x: 0, z: 29, color: 0xa55eea, label: '🚀 Trạm Vũ Trụ' },
  ];
  decoLandmarks.forEach((dl) => {
    const g = new THREE.Group();
    g.position.set(dl.x, 0, dl.z);
    const b = ctx.addCartoonMesh(g, new THREE.BoxGeometry(4.8, 3.8, 4.4), ctx.toonMat(dl.color), 1.04);
    b.position.y = 1.9;
    const r = ctx.addCartoonMesh(g, new THREE.ConeGeometry(3.6, 2.0, 6), ctx.toonMat(0xffffff), 1.04);
    r.position.y = 4.7;
    const s = createSignSprite(dl.label, '#2c225c', '#ffffff');
    s.scale.set(3.8, 0.95, 1);
    s.position.y = 6.6;
    g.add(s);
    ctx.scene.add(g);
  });

  // Cartoon Trees around Plaza
  const treeCoords = [
    [-8.5, -2.5], [8.5, -2.5], [-8.5, 3.2], [8.5, 3.2],
    [-3.5, -15], [3.5, -15], [-3.5, 15], [3.5, 15],
  ];
  treeCoords.forEach(([tx, tz], i) => {
    const tr = new THREE.Group();
    tr.position.set(tx, 0, tz);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 1.3, 8), ctx.toonMat(0x8c583a));
    trunk.position.y = 0.65;
    const crown = ctx.addCartoonMesh(
      tr,
      new THREE.SphereGeometry(1.1, 12, 12),
      ctx.toonMat(i % 2 === 0 ? 0x2ed573 : 0x26de81),
      1.05
    );
    crown.position.y = 2.05;
    tr.add(trunk);
    ctx.scene.add(tr);
  });

  // ===================== MOVING 3D CARS ON RING ROAD =====================
  const cityCars: { group: THREE.Group; angle: number; speed: number; radius: number }[] = [];
  const carColors = [0xff4757, 0xffd32a, 0x00f2fe, 0xf368e0];
  carColors.forEach((col, i) => {
    const car = new THREE.Group();
    const chassis = ctx.addCartoonMesh(car, new THREE.BoxGeometry(1.5, 0.7, 2.6), ctx.toonMat(col), 1.06);
    chassis.position.y = 0.55;
    const cabin = ctx.addCartoonMesh(car, new THREE.BoxGeometry(1.25, 0.6, 1.35), ctx.toonMat(0xffffff), 1.06);
    cabin.position.set(0, 1.1, -0.1);
    ctx.scene.add(car);
    cityCars.push({
      group: car,
      angle: (i / carColors.length) * Math.PI * 2,
      speed: 0.34 + i * 0.04,
      radius: i % 2 === 0 ? 23.0 : 25.0,
    });
  });

  // ===================== LIVELY BOUNCING 3D NPCS =====================
  const npcs: { group: THREE.Group; baseX: number; baseZ: number; phase: number }[] = [];
  const npcSpots = [
    { x: -4.8, z: 4.2, color: 0xff6b81 },
    { x: 5.2, z: -3.8, color: 0xff9f1a },
    { x: -5.5, z: -5.2, color: 0x00d2d3 },
    { x: 4.6, z: 5.4, color: 0xa55eea },
  ];
  npcSpots.forEach((ns, i) => {
    const g = new THREE.Group();
    g.position.set(ns.x, 0, ns.z);
    const b = ctx.addCartoonMesh(g, new THREE.CapsuleGeometry(0.35, 0.55, 6, 10), ctx.toonMat(ns.color), 1.08);
    b.position.y = 0.65;
    const h = ctx.addCartoonMesh(g, new THREE.SphereGeometry(0.4, 12, 12), ctx.toonMat(0xffdab9), 1.07);
    h.position.y = 1.4;
    ctx.scene.add(g);
    npcs.push({ group: g, baseX: ns.x, baseZ: ns.z, phase: i * 1.4 });
  });

  // ===================== PLAYER 3D HERO =====================
  const hero = createHeroRig(ctx, options.suitColor, options.capeColor);
  hero.root.position.set(0, 0, 5.5);
  ctx.scene.add(hero.root);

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

    // Animate Fountain, Portals, Cars, NPCs
    fountainStar.rotation.y = t * 1.8;
    fountainStar.position.y = 3.2 + Math.sin(t * 3) * 0.18;
    portalRings.forEach((pr, idx) => {
      pr.rotation.z = t * 1.2 + idx;
      const sc = 1 + Math.sin(t * 4 + idx) * 0.08;
      pr.scale.setScalar(sc);
    });

    cityCars.forEach((c) => {
      c.angle += c.speed * dt;
      c.group.position.set(Math.cos(c.angle) * c.radius, 0, Math.sin(c.angle) * c.radius);
      c.group.rotation.y = -c.angle;
    });

    npcs.forEach((n) => {
      n.group.position.y = Math.abs(Math.sin(t * 3.5 + n.phase)) * 0.25;
      n.group.rotation.y = Math.sin(t * 1.2 + n.phase) * 0.6;
    });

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
      if (fDist < 2.9 && fDist > 0.01) {
        hero.root.position.x = (hero.root.position.x / fDist) * 2.9;
        hero.root.position.z = (hero.root.position.z / fDist) * 2.9;
      }
      hero.root.rotation.y = Math.atan2(nx, nz);
      animState = mag > 0.75 ? 'run' : 'walk';
    }

    hero.update(t, dt, animState);
    ctx.updateParticles(dt);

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
    const camTargetPos = new THREE.Vector3(
      hero.root.position.x * 0.85,
      10.5,
      hero.root.position.z + 13.8
    );
    ctx.camera.position.lerp(camTargetPos, Math.min(1, dt * 4.5));
    ctx.camera.lookAt(hero.root.position.x, 1.4, hero.root.position.z - 1.2);

    ctx.renderer.render(ctx.scene, ctx.camera);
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
      autoWalkTarget = new THREE.Vector3(z.x + Math.sin(angle) * 4.2, 0, z.z + Math.cos(angle) * 4.2);
      ctx.spawnBurst(hero.root.position.clone().add(new THREE.Vector3(0, 1, 0)), [0xffd32a, 0x00f2fe], 12, 4);
    },
    setOutfit: (suitColor, capeColor) => {
      hero.setOutfit(suitColor, capeColor);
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
