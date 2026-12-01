import * as THREE from 'three';
import { makeCanvasTexture, type ToonKit } from '../core/threeCore';
import { mergeParts, P, place, starGeometry, tintGeo } from '../core/props';

export type HeroGender = 'boy' | 'girl';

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

/** Extra poses used by the battle arena and the driving scene. */
export type HeroRigAnimState = HeroAnimState | 'battle' | 'charge' | 'cast' | 'hurt' | 'drive';

export interface HeroRigParts {
  body: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  /** Empty anchors at the palms — attach held items (wand, balloon...) here. */
  leftHand: THREE.Group;
  rightHand: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  cape: THREE.Group;
}

export interface HeroRigInstance {
  root: THREE.Group;
  gender: HeroGender;
  parts: HeroRigParts;
  setOutfit: (suitColor: number, capeColor: number) => void;
  update: (t: number, dt: number, state: HeroRigAnimState) => void;
  dispose: () => void;
}

/* ------------------------------- Face atlas ------------------------------ */

type FaceMood = 'open' | 'blink' | 'happy' | 'hurt';
const MOOD_CELL: Record<FaceMood, [number, number]> = {
  open: [0, 0],
  blink: [1, 0],
  happy: [0, 1],
  hurt: [1, 1],
};

// The face patch covers longitudes -50°..+50° and latitudes +40°..-60° of the
// head sphere; all coordinates below are in a 512 x 512 cell (5.12 px / degree).
const EYE_X = 112;
const EYE_Y = 246;

function ellipsePath(c: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
}

function drawFace(c: CanvasRenderingContext2D, mood: FaceMood, gender: HeroGender, simple = false) {
  const girl = gender === 'girl';
  const ink = '#2a1710';
  c.lineCap = 'round';
  c.lineJoin = 'round';

  // Rosy cheeks
  for (const side of [-1, 1]) {
    const bx = 256 + side * 170;
    const by = 326;
    const blush = c.createRadialGradient(bx, by, 4, bx, by, 54);
    blush.addColorStop(0, girl ? 'rgba(255,105,140,0.62)' : 'rgba(255,120,120,0.5)');
    blush.addColorStop(1, 'rgba(255,120,140,0)');
    c.save();
    c.translate(bx, by);
    c.scale(1, 0.62);
    c.translate(-bx, -by);
    c.fillStyle = blush;
    c.fillRect(bx - 60, by - 60, 120, 120);
    c.restore();
  }

  const rx = 41;
  const ry = girl ? 63 : 58;

  for (const side of [-1, 1]) {
    const cx = 256 + side * EYE_X;
    const cy = EYE_Y;

    if (mood === 'open') {
      // Big glossy anime eye
      c.fillStyle = ink;
      ellipsePath(c, cx, cy, rx, ry);
      c.fill();
      const iris = c.createLinearGradient(0, cy - ry, 0, cy + ry);
      iris.addColorStop(0.2, '#3b2015');
      iris.addColorStop(0.7, girl ? '#a45a34' : '#8f5a2a');
      iris.addColorStop(1, girl ? '#f0a070' : '#e0a650');
      c.fillStyle = iris;
      ellipsePath(c, cx, cy + 5, rx - 7, ry - 9);
      c.fill();
      c.fillStyle = '#170c08';
      ellipsePath(c, cx, cy - 2, rx * 0.44, ry * 0.42);
      c.fill();
      // Highlights
      c.fillStyle = '#ffffff';
      ellipsePath(c, cx - 14, cy - 27, 15, 17);
      c.fill();
      ellipsePath(c, cx + 15, cy + 25, 7, 8);
      c.fill();
      if (!simple) {
        // Upper lid line
        c.strokeStyle = ink;
        c.lineWidth = girl ? 11 : 9;
        c.beginPath();
        c.ellipse(cx, cy + 2, rx + 3, ry + 3, 0, Math.PI * 1.08, Math.PI * 1.92);
        c.stroke();
        if (girl) {
          // Eyelashes flicking outwards
          c.lineWidth = 7;
          const ox = cx + side * (rx + 1);
          const oy = cy - ry * 0.42;
          c.beginPath();
          c.moveTo(ox - side * 4, oy);
          c.quadraticCurveTo(ox + side * 12, oy - 6, ox + side * 22, oy - 20);
          c.moveTo(ox - side * 12, oy - 16);
          c.quadraticCurveTo(ox + side * 2, oy - 24, ox + side * 8, oy - 38);
          c.stroke();
        }
      }
    } else if (mood === 'blink') {
      c.strokeStyle = ink;
      c.lineWidth = 10;
      c.beginPath();
      c.ellipse(cx, cy - 6, rx, 26, 0, Math.PI * 0.12, Math.PI * 0.88);
      c.stroke();
      if (girl) {
        c.lineWidth = 6;
        const ox = cx + side * (rx - 4);
        c.beginPath();
        c.moveTo(ox, cy + 8);
        c.lineTo(ox + side * 16, cy + 16);
        c.stroke();
      }
    } else if (mood === 'happy') {
      // ^_^ arcs
      c.strokeStyle = ink;
      c.lineWidth = 12;
      c.beginPath();
      c.ellipse(cx, cy + 26, rx - 2, 40, 0, Math.PI * 1.12, Math.PI * 1.88);
      c.stroke();
      if (girl) {
        c.lineWidth = 6;
        const ox = cx + side * (rx - 6);
        c.beginPath();
        c.moveTo(ox, cy + 6);
        c.lineTo(ox + side * 17, cy - 4);
        c.stroke();
      }
    } else {
      // > < squeezed eyes
      c.strokeStyle = ink;
      c.lineWidth = 12;
      c.beginPath();
      c.moveTo(cx + side * 30, cy - 26);
      c.lineTo(cx - side * 22, cy);
      c.lineTo(cx + side * 30, cy + 26);
      c.stroke();
    }

    // Eyebrows
    if (!simple) {
      c.strokeStyle = girl ? '#4a2a1a' : '#33190f';
      c.lineWidth = girl ? 7 : 10;
      const by = cy - ry - (mood === 'hurt' ? 8 : 26);
      c.beginPath();
      if (mood === 'hurt') {
        c.moveTo(cx - side * 30, by + 14);
        c.lineTo(cx + side * 26, by - 8);
      } else {
        c.moveTo(cx - side * 28, by + (girl ? 4 : 8));
        c.quadraticCurveTo(cx, by - (girl ? 12 : 8), cx + side * 30, by + (girl ? 2 : 0));
      }
      c.stroke();
    }
  }

  // Mouth
  const mx = 256;
  const my = 334;
  if (mood === 'happy') {
    c.fillStyle = '#8a2a3a';
    c.beginPath();
    c.moveTo(mx - 44, my - 10);
    c.quadraticCurveTo(mx, my + 2, mx + 44, my - 10);
    c.quadraticCurveTo(mx + 36, my + 52, mx, my + 54);
    c.quadraticCurveTo(mx - 36, my + 52, mx - 44, my - 10);
    c.closePath();
    c.fill();
    c.save();
    c.clip();
    c.fillStyle = '#ff8fa3';
    ellipsePath(c, mx, my + 52, 26, 18);
    c.fill();
    c.fillStyle = '#ffffff';
    c.fillRect(mx - 30, my - 12, 60, 13);
    c.restore();
    c.strokeStyle = '#5a1826';
    c.lineWidth = 6;
    c.stroke();
  } else if (mood === 'hurt') {
    c.strokeStyle = '#7a3326';
    c.lineWidth = 9;
    c.beginPath();
    c.moveTo(mx - 34, my + 14);
    c.quadraticCurveTo(mx - 17, my - 6, mx, my + 12);
    c.quadraticCurveTo(mx + 17, my + 30, mx + 34, my + 8);
    c.stroke();
  } else {
    // Gentle open smile
    c.fillStyle = '#8a2a3a';
    c.beginPath();
    c.moveTo(mx - 30, my - 2);
    c.quadraticCurveTo(mx, my + 8, mx + 30, my - 2);
    c.quadraticCurveTo(mx + 22, my + 30, mx, my + 31);
    c.quadraticCurveTo(mx - 22, my + 30, mx - 30, my - 2);
    c.closePath();
    c.fill();
    c.save();
    c.clip();
    c.fillStyle = '#ff8fa3';
    ellipsePath(c, mx, my + 32, 17, 11);
    c.fill();
    c.restore();
    c.strokeStyle = '#5a1826';
    c.lineWidth = 6;
    c.beginPath();
    c.moveTo(mx - 37, my - 6);
    c.quadraticCurveTo(mx, my + 10, mx + 37, my - 6);
    c.stroke();
  }
}

function createFaceAtlas(gender: HeroGender): THREE.CanvasTexture {
  const tex = makeCanvasTexture(1024, 1024, (c) => {
    (Object.keys(MOOD_CELL) as FaceMood[]).forEach((mood) => {
      const [col, row] = MOOD_CELL[mood];
      c.save();
      c.translate(col * 512, row * 512);
      c.beginPath();
      c.rect(8, 8, 496, 496);
      c.clip();
      // enlarge features a touch around the face centre
      c.translate(256, 280);
      c.scale(1.12, 1.12);
      c.translate(-256, -280);
      drawFace(c, mood, gender);
      c.restore();
    });
  });
  tex.repeat.set(0.5, 0.5);
  tex.offset.set(0, 0.5);
  return tex;
}

/** Single-expression face used by background characters (shared by a whole crowd). */
export function createBuddyFaceTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(256, 256, (c) => {
    c.scale(0.5, 0.5);
    drawFace(c, 'open', 'boy', true);
  });
}

const HEAD_R = 0.62;
const HEAD_SQUASH: readonly [number, number, number] = [1, 0.95, 0.97];
const deg = Math.PI / 180;

function facePatchGeometry(radius: number): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, 14, 12, Math.PI / 2 - 50 * deg, 100 * deg, 50 * deg, 100 * deg);
  geo.scale(HEAD_SQUASH[0], HEAD_SQUASH[1], HEAD_SQUASH[2]);
  return geo;
}

function faceMaterial(map: THREE.Texture): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}

/* ------------------------------- Geometry -------------------------------- */

function lathe(profile: Array<[number, number]>, segments = 18): THREE.BufferGeometry {
  return new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r, y)),
    segments
  );
}

/** A hair lock placed on the head at a longitude (0 = front), hanging from height `y`. */
function hairLock(
  shape: 'spike' | 'lobe',
  lonDeg: number,
  y: number,
  radial: number,
  size: readonly [number, number, number],
  tilt: readonly [number, number, number]
): THREE.BufferGeometry {
  const geo =
    shape === 'spike'
      ? new THREE.ConeGeometry(0.5, 1, 7)
      : new THREE.SphereGeometry(0.5, 10, 8);
  place(geo, [0, y, radial], [Math.PI + tilt[0], tilt[1], tilt[2]], size);
  geo.rotateY(lonDeg * deg);
  return geo;
}

function hairCapGeometry(theta: number, tiltBack: number, scale: readonly [number, number, number]): THREE.BufferGeometry {
  const cap = new THREE.SphereGeometry(HEAD_R * 1.06, 20, 10, 0, Math.PI * 2, 0, theta);
  place(cap, [0, 0.01, -0.01], [-tiltBack, 0, 0], scale);
  return cap;
}

function boyHairGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [hairCapGeometry(Math.PI * 0.55, 0.44, [1.02, 1.0, 1.03])];
  // Swept spiky fringe
  const fringe: Array<[number, number, number, number]> = [
    // lon, y, length, sweep
    [-58, 0.36, 0.4, 0.5],
    [-32, 0.44, 0.44, 0.38],
    [-6, 0.5, 0.5, 0.3],
    [22, 0.46, 0.44, 0.1],
    [48, 0.4, 0.4, -0.2],
    [70, 0.3, 0.36, -0.4],
  ];
  fringe.forEach(([lon, y, len, sweep]) => {
    parts.push(hairLock('spike', lon, y, 0.56, [0.36, len, 0.2], [-0.34, 0, sweep]));
  });
  // Crown spikes (hero tuft)
  const crown: Array<[number, number, number, number, number, number]> = [
    // x, y, z, tiltX, tiltZ, length
    [0.02, 0.62, 0.2, 0.75, -0.1, 0.5],
    [-0.24, 0.6, 0.02, 0.2, 0.6, 0.42],
    [0.26, 0.6, -0.02, 0.15, -0.65, 0.44],
    [0.0, 0.6, -0.26, -0.7, 0.05, 0.46],
    [-0.36, 0.4, -0.34, -0.8, 0.7, 0.4],
    [0.36, 0.4, -0.34, -0.8, -0.7, 0.4],
    [0, 0.26, -0.56, -1.25, 0, 0.4],
  ];
  crown.forEach(([x, y, z, tx, tz, len]) => {
    parts.push(place(new THREE.ConeGeometry(0.2, len, 7), [x, y, z], [tx, 0, tz]));
  });
  return mergeParts(parts);
}

function girlHairGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [hairCapGeometry(Math.PI * 0.57, 0.46, [1.03, 1.0, 1.04])];
  // Soft rounded fringe
  const fringe: Array<[number, number, number, number]> = [
    // lon, y, width, drop
    [-44, 0.3, 0.46, 0.44],
    [-14, 0.36, 0.44, 0.4],
    [16, 0.36, 0.44, 0.38],
    [46, 0.3, 0.46, 0.44],
  ];
  fringe.forEach(([lon, y, w, drop]) => {
    parts.push(hairLock('lobe', lon, y, 0.53, [w, drop, 0.24], [-0.3, 0, lon * 0.006]));
  });
  // Face-framing side locks
  [-1, 1].forEach((side) => {
    parts.push(hairLock('lobe', side * 76, 0.02, 0.55, [0.2, 0.62, 0.2], [0.1, 0, 0]));
  });
  return mergeParts(parts);
}

function pigtailGeometry(): THREE.BufferGeometry {
  // Teardrop hanging down from the origin
  return lathe(
    [
      [0, -0.86],
      [0.1, -0.78],
      [0.2, -0.62],
      [0.235, -0.44],
      [0.2, -0.24],
      [0.12, -0.08],
      [0.06, 0.02],
      [0, 0.04],
    ],
    10
  );
}

function bowGeometry(size: number): THREE.BufferGeometry {
  const loop = (side: number) =>
    place(new THREE.ConeGeometry(0.5, 1, 8), [side * 0.5, 0, 0], [0, 0, side * (Math.PI / 2)], [0.82, 1, 0.42]);
  const g = mergeParts([loop(-1), loop(1), new THREE.SphereGeometry(0.2, 8, 6)]);
  g.scale(size, size, size);
  return g;
}

/** Closed, slightly thick cape shell hanging from the origin (pivot at the collar). */
function capeGeometry(length: number): THREE.BufferGeometry {
  const cols = 10;
  const rows = 7;
  const positions: number[] = [];
  const index: number[] = [];
  const layer = (inset: number) => {
    for (let j = 0; j <= rows; j++) {
      const v = j / rows;
      const halfAngle = THREE.MathUtils.lerp(0.8, 0.98, v);
      const radius = THREE.MathUtils.lerp(0.3, 0.58, v) - inset;
      for (let i = 0; i <= cols; i++) {
        const u = (i / cols) * 2 - 1;
        const a = u * halfAngle;
        const scallop = v * 0.07 * (1 - Math.cos(u * Math.PI * 2)) * 0.5;
        positions.push(Math.sin(a) * radius, -v * length - scallop + inset * 0.3, -Math.cos(a) * radius + 0.3);
      }
    }
  };
  layer(0);
  layer(0.045);
  const stride = cols + 1;
  const layerSize = stride * (rows + 1);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = j * stride + i;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      // outer faces point away from the body (-Z), inner faces towards it
      index.push(a, b, c, b, d, c);
      index.push(layerSize + a, layerSize + c, layerSize + b, layerSize + b, layerSize + c, layerSize + d);
    }
  }
  const stitch = (o0: number, o1: number) => {
    const i0 = layerSize + o0;
    const i1 = layerSize + o1;
    index.push(o0, i0, o1, o1, i0, i1);
  };
  for (let i = 0; i < cols; i++) {
    stitch(i + 1, i); // top edge
    stitch(rows * stride + i, rows * stride + i + 1); // bottom edge
  }
  for (let j = 0; j < rows; j++) {
    stitch(j * stride, (j + 1) * stride); // left edge
    stitch((j + 1) * stride + cols, j * stride + cols); // right edge
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

const SKIN = 0xffd9bd;
const HAIR: Record<HeroGender, number> = { boy: 0x4a2a1b, girl: 0x5e3520 };
const INK = 0.026;
const INK_FINE = 0.02;
const PIGTAIL_SPLAY = 0.32;

export function createHeroRig(
  ctx: ToonKit,
  suitColor = 0x3742fa,
  capeColor = 0xff4757,
  gender: HeroGender = 'boy'
): HeroRigInstance {
  const girl = gender === 'girl';
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const suitMat = ctx.toonMat(suitColor);
  const capeMat = ctx.toonMat(capeColor);
  const skinMat = ctx.toonMat(SKIN, 0xff8f6b, 0.2);
  const hairMat = ctx.toonMat(HAIR[gender]);
  const goldMat = ctx.toonMat(0xffd32a, 0xffa801, 0.3);
  const whiteMat = ctx.toonMat(0xffffff);

  /* ---------------- Legs (tall hero boots) ---------------- */
  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(-0.18, 0.54, 0);
  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(0.18, 0.54, 0);
  bodyPivot.add(leftLegPivot, rightLegPivot);

  const bootGeo = mergeParts([
    place(new THREE.CapsuleGeometry(0.15, 0.2, 3, 8), [0, -0.27, 0]),
    place(new THREE.SphereGeometry(0.17, 8, 6), [0, -0.42, 0.09], [0, 0, 0], [1, 0.72, 1.35]),
  ]);
  const cuffGeo = place(new THREE.TorusGeometry(0.15, 0.045, 5, 10), [0, -0.22, 0], [Math.PI / 2, 0, 0]);
  [leftLegPivot, rightLegPivot].forEach((pivot) => {
    ctx.addCartoonMesh(pivot, bootGeo, capeMat, INK);
    const cuff = new THREE.Mesh(cuffGeo, whiteMat);
    pivot.add(cuff);
  });

  /* ---------------- Torso / outfit ---------------- */
  const torsoGroup = new THREE.Group();
  torsoGroup.scale.set(1, 1, 0.86);
  bodyPivot.add(torsoGroup);

  let beltY: number;
  let beltR: number;
  if (girl) {
    // One-piece hero dress with a flared skirt
    const dress = lathe([
      [0, 0.52],
      [0.5, 0.47],
      [0.63, 0.45],
      [0.66, 0.5],
      [0.56, 0.66],
      [0.4, 0.82],
      [0.35, 0.92],
      [0.36, 1.08],
      [0.31, 1.22],
      [0.2, 1.32],
      [0, 1.35],
    ]);
    ctx.addCartoonMesh(torsoGroup, dress, suitMat, INK);
    const hem = place(new THREE.TorusGeometry(0.645, 0.05, 6, 20), [0, 0.5, 0], [Math.PI / 2, 0, 0]);
    const collar = place(new THREE.TorusGeometry(0.22, 0.065, 6, 14), [0, 1.3, 0], [Math.PI / 2, 0, 0]);
    torsoGroup.add(new THREE.Mesh(mergeParts([hem, collar]), capeMat));
    beltY = 0.86;
    beltR = 0.385;
  } else {
    // Hero jumpsuit with short trouser legs
    const torso = lathe([
      [0, 0.47],
      [0.28, 0.48],
      [0.385, 0.56],
      [0.4, 0.7],
      [0.395, 0.86],
      [0.375, 1.06],
      [0.31, 1.22],
      [0.2, 1.32],
      [0, 1.35],
    ]);
    const shortLeg = (side: number) =>
      place(new THREE.CapsuleGeometry(0.19, 0.1, 3, 8), [side * 0.185, 0.47, 0], [0, 0, 0], [1, 1, 1.12]);
    ctx.addCartoonMesh(torsoGroup, mergeParts([torso, shortLeg(-1), shortLeg(1)]), suitMat, INK);
    const collar = place(new THREE.TorusGeometry(0.22, 0.065, 6, 14), [0, 1.3, 0], [Math.PI / 2, 0, 0]);
    torsoGroup.add(new THREE.Mesh(collar, capeMat));
    beltY = 0.78;
    beltR = 0.405;
  }

  // Belt + buckle + chest star (one gold mesh)
  const goldParts = [
    place(new THREE.CylinderGeometry(beltR + 0.012, beltR + 0.012, 0.1, 18, 1, true), [0, beltY, 0]),
    place(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 10), [0, beltY, beltR + 0.02], [Math.PI / 2, 0, 0]),
    place(starGeometry(0.16, 0.07, 0.05), [0, 1.08, girl ? 0.36 : 0.375]),
  ];
  goldMat.side = THREE.DoubleSide;
  torsoGroup.add(new THREE.Mesh(mergeParts(goldParts), goldMat));

  /* ---------------- Cape ---------------- */
  const capePivot = new THREE.Group();
  capePivot.position.set(0, 1.28, -0.2);
  bodyPivot.add(capePivot);
  ctx.addCartoonMesh(capePivot, capeGeometry(girl ? 0.84 : 0.92), capeMat, INK);

  /* ---------------- Head ---------------- */
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.86, 0);
  bodyPivot.add(headGroup);

  const skullParts: THREE.BufferGeometry[] = [
    place(new THREE.SphereGeometry(HEAD_R, 20, 14), [0, 0, 0], [0, 0, 0], HEAD_SQUASH),
  ];
  [-1, 1].forEach((side) => {
    skullParts.push(
      place(new THREE.SphereGeometry(0.13, 6, 5), [side * 0.6, -0.1, 0.02], [0, 0, 0], [0.55, 1, 0.8])
    );
  });
  ctx.addCartoonMesh(headGroup, mergeParts(skullParts), skinMat, INK);

  const faceTex = createFaceAtlas(gender);
  const face = new THREE.Mesh(facePatchGeometry(HEAD_R * 1.004), faceMaterial(faceTex));
  face.renderOrder = 2;
  headGroup.add(face);

  ctx.addCartoonMesh(headGroup, girl ? girlHairGeometry() : boyHairGeometry(), hairMat, INK);

  // Pigtails (girl) sway on their own pivots
  const pigtails: THREE.Group[] = [];
  if (girl) {
    const pigGeo = pigtailGeometry();
    const tieParts: THREE.BufferGeometry[] = [];
    [-1, 1].forEach((side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.68, 0.14, -0.12);
      pivot.rotation.z = side * PIGTAIL_SPLAY;
      pivot.userData.side = side;
      headGroup.add(pivot);
      ctx.addCartoonMesh(pivot, pigGeo, hairMat, INK);
      pigtails.push(pivot);
      tieParts.push(place(new THREE.SphereGeometry(0.14, 8, 6), [side * 0.67, 0.15, -0.12]));
    });
    // Big hero bow + hair ties in the cape colour
    tieParts.push(place(bowGeometry(0.4), [0.08, 0.74, 0.08], [-0.2, 0, -0.14]));
    ctx.addCartoonMesh(headGroup, mergeParts(tieParts), capeMat, INK_FINE);
  }

  /* ---------------- Arms ---------------- */
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.4, 1.2, 0);
  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.4, 1.2, 0);
  bodyPivot.add(leftArmPivot, rightArmPivot);

  const sleeveGeo = place(new THREE.CapsuleGeometry(0.115, 0.3, 3, 8), [0, -0.22, 0]);
  const handGeo = place(new THREE.SphereGeometry(0.135, 8, 6), [0, -0.55, 0]);
  const makeArm = (pivot: THREE.Group) => {
    ctx.addCartoonMesh(pivot, sleeveGeo, suitMat, INK_FINE);
    ctx.addCartoonMesh(pivot, handGeo, skinMat, INK_FINE);
    const hand = new THREE.Group();
    hand.position.set(0, -0.55, 0);
    pivot.add(hand);
    return hand;
  };
  const leftHand = makeArm(leftArmPivot);
  const rightHand = makeArm(rightArmPivot);

  /* ---------------- Animation ---------------- */
  const lerp = THREE.MathUtils.lerp;
  let mood: FaceMood = 'open';
  let shownMood: FaceMood | null = null;
  let nextBlink = 1.5;
  let blinkUntil = 0;
  let capeX = 0.2;
  let squash = 1;
  let pigSwing = 0;

  const showMood = (m: FaceMood) => {
    if (m === shownMood) return;
    shownMood = m;
    const [col, row] = MOOD_CELL[m];
    faceTex.offset.set(col * 0.5, 0.5 - row * 0.5);
  };
  showMood('open');

  const setOutfit = (nextSuit: number, nextCape: number) => {
    suitMat.color.setHex(nextSuit);
    capeMat.color.setHex(nextCape);
  };

  const update = (t: number, dt: number, state: HeroRigAnimState) => {
    const k = Math.min(1, dt * 12);

    // Soft idle breathing as the base layer
    let targetY = Math.sin(t * 2.6) * 0.02;
    let targetSquash = 1 + Math.sin(t * 2.6) * 0.012;
    let bodyX = 0;
    let bodyZ = 0;
    let bodyYaw = 0;
    let lLegX = 0;
    let rLegX = 0;
    let lArmX = 0;
    let lArmZ = -0.26 + Math.sin(t * 2.6) * 0.03;
    let rArmX = 0;
    let rArmZ = 0.26 - Math.sin(t * 2.6) * 0.03;
    let headX = 0;
    let headY = Math.sin(t * 0.55) * 0.14;
    let headZ = Math.sin(t * 0.9) * 0.05;
    let capeTarget = 0.2 + Math.sin(t * 2.1) * 0.04;
    let pigTarget = Math.sin(t * 2.2) * 0.06;
    mood = 'open';

    if (state === 'walk' || state === 'run') {
      const run = state === 'run';
      const freq = run ? 12 : 8.5;
      const amp = run ? 0.8 : 0.52;
      const s = Math.sin(t * freq);
      targetY = Math.abs(s) * (run ? 0.16 : 0.09);
      targetSquash = 1 + Math.abs(s) * 0.04;
      bodyX = run ? 0.2 : 0.08;
      bodyZ = s * 0.04;
      lLegX = s * amp;
      rLegX = -s * amp;
      lArmX = -s * amp * 0.9;
      rArmX = s * amp * 0.9;
      lArmZ = -0.18;
      rArmZ = 0.18;
      headY = 0;
      headZ = -s * 0.04;
      capeTarget = (run ? 0.95 : 0.5) + Math.sin(t * 9) * 0.1;
      pigTarget = Math.sin(t * freq + 0.8) * (run ? 0.3 : 0.18) + (run ? 0.2 : 0.08);
    } else if (state === 'jump') {
      targetY = 0.65 + Math.sin(t * 10) * 0.25;
      targetSquash = 1.06;
      lArmZ = -2.6;
      rArmZ = 2.6;
      lLegX = 0.4;
      rLegX = -0.4;
      capeTarget = 0.9;
      pigTarget = 0.55;
      mood = 'happy';
    } else if (state === 'interact') {
      rArmX = -1.5 + Math.sin(t * 8) * 0.28;
      rArmZ = 0.1;
      lArmZ = -0.4;
      bodyX = 0.08;
      headX = 0.08;
      headY = 0;
    } else if (state === 'celebrate') {
      const hop = Math.abs(Math.sin(t * 6.2));
      targetY = hop * 0.42;
      targetSquash = 0.92 + hop * 0.14;
      lArmZ = -2.55 - Math.sin(t * 12.4) * 0.3;
      rArmZ = 2.55 + Math.sin(t * 12.4) * 0.3;
      lLegX = hop * 0.25;
      rLegX = -hop * 0.25;
      headZ = Math.sin(t * 6.2) * 0.14;
      headY = 0;
      bodyYaw = Math.sin(t * 3.1) * 0.25;
      capeTarget = 0.55 + hop * 0.5;
      pigTarget = 0.15 + hop * 0.5;
      mood = 'happy';
    } else if (state === 'dance_left' || state === 'dance_right') {
      const dir = state === 'dance_left' ? -1 : 1;
      const beat = Math.abs(Math.sin(t * 7));
      targetY = beat * 0.14;
      targetSquash = 0.97 + beat * 0.06;
      bodyZ = -dir * 0.14;
      headZ = -dir * 0.16;
      headY = dir * 0.12;
      if (dir < 0) {
        lArmZ = -2.75 + Math.sin(t * 7) * 0.12;
        rArmZ = 0.75;
        rLegX = -0.15;
      } else {
        rArmZ = 2.75 - Math.sin(t * 7) * 0.12;
        lArmZ = -0.75;
        lLegX = -0.15;
      }
      capeTarget = 0.35 + beat * 0.2;
      pigTarget = 0.1 + beat * 0.2;
    } else if (state === 'dance_both') {
      const beat = Math.abs(Math.sin(t * 8));
      targetY = beat * 0.26;
      targetSquash = 0.95 + beat * 0.1;
      lArmZ = -2.35 + Math.sin(t * 8) * 0.16;
      rArmZ = 2.35 + Math.sin(t * 8) * 0.16;
      headZ = Math.sin(t * 4) * 0.1;
      headY = 0;
      capeTarget = 0.4 + beat * 0.4;
      pigTarget = 0.12 + beat * 0.4;
      mood = 'happy';
    } else if (state === 'dance_cross') {
      const beat = Math.abs(Math.sin(t * 6));
      targetY = beat * 0.1;
      bodyZ = Math.sin(t * 6) * 0.07;
      lArmX = -1.2;
      lArmZ = 0.9;
      rArmX = -1.2;
      rArmZ = -0.9;
      headZ = Math.sin(t * 6) * 0.1;
      headY = 0;
      pigTarget = beat * 0.15;
    } else if (state === 'dance_punch') {
      targetY = 0.1 + Math.abs(Math.sin(t * 8)) * 0.05;
      bodyYaw = -0.3;
      bodyX = 0.1;
      rArmX = -1.6;
      rArmZ = -0.1;
      lArmX = 0.5;
      lArmZ = -0.5;
      lLegX = 0.3;
      rLegX = -0.3;
      headY = 0.25;
      capeTarget = 0.6;
      pigTarget = 0.2;
    } else if (state === 'battle') {
      // Ready stance: wand arm (screen-side hand) pointing at the foe
      const bounce = Math.abs(Math.sin(t * 3.4));
      targetY = bounce * 0.07;
      targetSquash = 0.98 + bounce * 0.03;
      bodyX = 0.07;
      lArmX = -0.95 + Math.sin(t * 3.4) * 0.1;
      lArmZ = 0.12;
      rArmX = 0.25;
      rArmZ = 0.7;
      rLegX = 0.2;
      lLegX = -0.22;
      headY = 0;
      headZ = 0;
      capeTarget = 0.36 + Math.sin(t * 5.2) * 0.1;
      pigTarget = bounce * 0.12;
    } else if (state === 'charge') {
      // Power-up: wand raised high, big smile
      targetSquash = 1.05;
      lArmX = -0.15;
      lArmZ = -2.75;
      rArmZ = 1.1;
      rArmX = -0.3;
      lLegX = 0.3;
      rLegX = -0.3;
      headX = -0.12;
      headY = 0;
      headZ = 0;
      capeTarget = 0.95;
      pigTarget = 0.5;
      mood = 'happy';
    } else if (state === 'cast') {
      targetY = 0.08;
      bodyX = 0.26;
      lArmX = -1.5;
      lArmZ = 0.05;
      rArmX = 0.8;
      rArmZ = 0.6;
      rLegX = -0.55;
      lLegX = 0.5;
      headY = 0;
      headZ = 0;
      capeTarget = 1.05;
      pigTarget = 0.5;
    } else if (state === 'hurt') {
      targetY = 0.05;
      targetSquash = 0.94;
      bodyX = -0.32;
      lArmZ = -1.5;
      rArmZ = 1.5;
      lArmX = -0.4;
      rArmX = -0.4;
      headX = -0.15;
      headY = 0;
      headZ = Math.sin(t * 30) * 0.06;
      capeTarget = 0.1;
      pigTarget = 0.45;
      mood = 'hurt';
    } else if (state === 'drive') {
      targetY = Math.sin(t * 9) * 0.012;
      lArmX = -1.25;
      lArmZ = 0.22;
      rArmX = -1.25;
      rArmZ = -0.22;
      headY = 0;
      headZ = 0;
    }

    // Blink
    if (mood === 'open') {
      if (t > nextBlink) {
        blinkUntil = t + 0.13;
        nextBlink = t + 2.4 + Math.random() * 2.6;
      }
      showMood(t < blinkUntil ? 'blink' : 'open');
    } else {
      showMood(mood);
    }

    bodyPivot.position.y = lerp(bodyPivot.position.y, targetY, k);
    squash = lerp(squash, targetSquash, k);
    const wide = 1 / Math.sqrt(squash);
    bodyPivot.scale.set(wide, squash, wide);
    bodyPivot.rotation.x = lerp(bodyPivot.rotation.x, bodyX, k);
    bodyPivot.rotation.z = lerp(bodyPivot.rotation.z, bodyZ, k);
    bodyPivot.rotation.y = lerp(bodyPivot.rotation.y, bodyYaw, k);
    leftLegPivot.rotation.x = lerp(leftLegPivot.rotation.x, lLegX, k);
    rightLegPivot.rotation.x = lerp(rightLegPivot.rotation.x, rLegX, k);
    leftArmPivot.rotation.x = lerp(leftArmPivot.rotation.x, lArmX, k);
    leftArmPivot.rotation.z = lerp(leftArmPivot.rotation.z, lArmZ, k);
    rightArmPivot.rotation.x = lerp(rightArmPivot.rotation.x, rArmX, k);
    rightArmPivot.rotation.z = lerp(rightArmPivot.rotation.z, rArmZ, k);
    headGroup.rotation.x = lerp(headGroup.rotation.x, headX, k);
    headGroup.rotation.y = lerp(headGroup.rotation.y, headY, k);
    headGroup.rotation.z = lerp(headGroup.rotation.z, headZ, k);
    capeX = lerp(capeX, capeTarget, Math.min(1, dt * 7));
    capePivot.rotation.x = capeX;
    if (pigtails.length) {
      pigSwing = lerp(pigSwing, pigTarget, Math.min(1, dt * 8));
      pigtails.forEach((p) => {
        const side = p.userData.side as number;
        p.rotation.z = side * (PIGTAIL_SPLAY + pigSwing);
        p.rotation.x = Math.sin(t * 2.7 + side) * 0.05 - bodyPivot.rotation.x * 0.6;
      });
    }
  };

  const dispose = () => {
    faceTex.dispose();
    face.material.dispose();
    [suitMat, capeMat, skinMat, hairMat, goldMat, whiteMat].forEach((m) => m.dispose());
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      // ink hull geometries/materials are owned (and freed) by the toon kit
      if (mesh.isMesh && mesh.name !== 'ink') mesh.geometry.dispose();
    });
  };

  return {
    root,
    gender,
    parts: {
      body: bodyPivot,
      head: headGroup,
      leftArm: leftArmPivot,
      rightArm: rightArmPivot,
      leftHand,
      rightHand,
      leftLeg: leftLegPivot,
      rightLeg: rightLegPivot,
      cape: capePivot,
    },
    setOutfit,
    update,
    dispose,
  };
}

/* ============================================================================
 * Background buddies (NPC townsfolk / dance fans): one painted mesh + one face
 * decal each, animated only as a whole (bounce, turn, squash).
 * ========================================================================== */

export interface BuddyOptions {
  shirt: number;
  hair?: number;
  skin?: number;
  girl?: boolean;
  /** Arms raised (cheering) instead of relaxed. */
  cheer?: boolean;
  /** Colour of a glow stick held up when cheering. */
  stick?: number;
}

export interface BuddyFactory {
  create: (opts: BuddyOptions) => THREE.Group;
}

export function createBuddyFactory(ctx: ToonKit): BuddyFactory {
  const faceMat = faceMaterial(createBuddyFaceTexture());
  const faceGeo = new THREE.SphereGeometry(0.405, 10, 8, Math.PI / 2 - 50 * deg, 100 * deg, 50 * deg, 100 * deg);

  const create = (o: BuddyOptions) => {
    const skin = o.skin ?? SKIN;
    const hair = o.hair ?? 0x4a2a1b;
    const pants = new THREE.Color(o.shirt).multiplyScalar(0.62).getHex();
    const parts: THREE.BufferGeometry[] = [
      // legs / shoes
      P.ball(0.15, pants, [-0.13, 0.12, 0.03], [1, 0.8, 1.3], 6),
      P.ball(0.15, pants, [0.13, 0.12, 0.03], [1, 0.8, 1.3], 6),
      // body
      place(
        tintGeo(
          lathe(
            o.girl
              ? [
                  [0, 0.2],
                  [0.36, 0.18],
                  [0.4, 0.24],
                  [0.27, 0.52],
                  [0.25, 0.7],
                  [0.16, 0.84],
                  [0, 0.86],
                ]
              : [
                  [0, 0.16],
                  [0.25, 0.18],
                  [0.3, 0.34],
                  [0.28, 0.62],
                  [0.17, 0.84],
                  [0, 0.86],
                ],
            12
          ),
          o.shirt
        ),
        [0, 0, 0],
        [0, 0, 0],
        [1, 1, 0.9]
      ),
      // head + hair
      P.ball(0.4, skin, [0, 1.18, 0], [1, 0.95, 0.97], 12),
      place(
        tintGeo(new THREE.SphereGeometry(0.43, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), hair),
        [0, 1.19, -0.01],
        [-0.45, 0, 0]
      ),
      P.ball(0.2, hair, [0, 1.4, 0.3], [1.9, 0.7, 0.6], 8),
    ];
    if (o.girl) {
      parts.push(P.ball(0.15, hair, [-0.42, 1.2, -0.08], [1, 1.5, 1], 8));
      parts.push(P.ball(0.15, hair, [0.42, 1.2, -0.08], [1, 1.5, 1], 8));
    } else {
      parts.push(P.cone(0.12, 0.24, hair, [0.04, 1.62, 0.05], [0.4, 0, -0.2], 6));
    }
    // arms
    if (o.cheer) {
      parts.push(P.ball(0.1, o.shirt, [-0.34, 0.86, 0], [1, 2.3, 1], 6));
      parts.push(P.ball(0.1, o.shirt, [0.34, 0.86, 0], [1, 2.3, 1], 6));
      parts.push(P.ball(0.1, skin, [-0.36, 1.1, 0], 1, 6));
      parts.push(P.ball(0.1, skin, [0.36, 1.1, 0], 1, 6));
      if (o.stick !== undefined) {
        parts.push(P.cyl(0.045, 0.045, 0.5, o.stick, [0.36, 1.38, 0], [0, 0, -0.2], 6));
      }
    } else {
      parts.push(P.ball(0.1, o.shirt, [-0.33, 0.56, 0], [1, 2.1, 1], 6));
      parts.push(P.ball(0.1, o.shirt, [0.33, 0.56, 0], [1, 2.1, 1], 6));
      parts.push(P.ball(0.095, skin, [-0.35, 0.36, 0], 1, 6));
      parts.push(P.ball(0.095, skin, [0.35, 0.36, 0], 1, 6));
    }

    const group = new THREE.Group();
    ctx.addCartoonMesh(group, mergeParts(parts), ctx.paintMat, 0.022);
    const face = new THREE.Mesh(faceGeo, faceMat);
    face.position.set(0, 1.18, 0);
    face.scale.set(1, 0.95, 0.97);
    face.renderOrder = 2;
    group.add(face);
    return group;
  };

  return { create };
}
