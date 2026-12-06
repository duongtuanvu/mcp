import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { calmColor, cssHex, makeCanvasTexture, seededRandom, type ToonKit } from './threeCore';

/* ============================================================================
 * Procedural toon props.
 * Everything here is built from primitives with per-vertex colours and merged
 * into single geometries, so a whole tree / house / car costs one draw call
 * (plus one for its ink outline). Repeated props are drawn with InstancedMesh.
 * ========================================================================== */

export type V3 = readonly [number, number, number];

const _col = new THREE.Color();
const _m4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _eul = new THREE.Euler();
const _scl = new THREE.Vector3();

/** Paints a geometry with a flat vertex colour. */
export function tintGeo<T extends THREE.BufferGeometry>(geo: T, hex: number): T {
  _col.setHex(hex);
  const n = geo.getAttribute('position').count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = _col.r;
    arr[i * 3 + 1] = _col.g;
    arr[i * 3 + 2] = _col.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

/** Vertical two-colour gradient paint (bottom -> top), handy for crowns, hills, capes. */
export function gradientTintGeo<T extends THREE.BufferGeometry>(geo: T, bottomHex: number, topHex: number): T {
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const span = Math.max(1e-5, bb.max.y - bb.min.y);
  const a = new THREE.Color(bottomHex);
  const b = new THREE.Color(topHex);
  const posAttr = geo.getAttribute('position');
  const arr = new Float32Array(posAttr.count * 3);
  for (let i = 0; i < posAttr.count; i++) {
    const k = (posAttr.getY(i) - bb.min.y) / span;
    _col.copy(a).lerp(b, k);
    arr[i * 3] = _col.r;
    arr[i * 3 + 1] = _col.g;
    arr[i * 3 + 2] = _col.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

/** Bakes a transform (scale -> rotate -> translate) into a geometry. */
export function place<T extends THREE.BufferGeometry>(
  geo: T,
  pos: V3 = [0, 0, 0],
  rot: V3 = [0, 0, 0],
  scale: number | V3 = 1
): T {
  _pos.set(pos[0], pos[1], pos[2]);
  _quat.setFromEuler(_eul.set(rot[0], rot[1], rot[2]));
  if (typeof scale === 'number') _scl.setScalar(scale);
  else _scl.set(scale[0], scale[1], scale[2]);
  geo.applyMatrix4(_m4.compose(_pos, _quat, _scl));
  return geo;
}

/** Merges painted parts into one geometry (inputs are disposed). */
export function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const keep = ['position', 'normal', 'uv', 'color'];
  const norm = parts.map((p) => {
    const g = p.index ? p.toNonIndexed() : p;
    if (g !== p) p.dispose();
    const count = g.getAttribute('position').count;
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    if (!g.getAttribute('color')) tintGeo(g, 0xffffff);
    for (const name of Object.keys(g.attributes)) {
      if (!keep.includes(name)) g.deleteAttribute(name);
    }
    g.morphAttributes = {};
    return g;
  });
  const merged = mergeGeometries(norm, false);
  norm.forEach((g) => g.dispose());
  return merged;
}

/** Tinted primitive shortcuts (all return painted, transformed geometries). */
export const P = {
  box(w: number, h: number, d: number, color: number, pos?: V3, rot?: V3) {
    return place(tintGeo(new THREE.BoxGeometry(w, h, d), color), pos, rot);
  },
  /** Rounded box; `seg` 1 = cheap chamfer (108 tris), 2 = smooth corners (300 tris). */
  rbox(w: number, h: number, d: number, radius: number, color: number, pos?: V3, rot?: V3, seg = 1) {
    return place(tintGeo(new RoundedBoxGeometry(w, h, d, seg, radius), color), pos, rot);
  },
  cyl(rTop: number, rBottom: number, h: number, color: number, pos?: V3, rot?: V3, seg = 12) {
    return place(tintGeo(new THREE.CylinderGeometry(rTop, rBottom, h, seg), color), pos, rot);
  },
  cone(r: number, h: number, color: number, pos?: V3, rot?: V3, seg = 12) {
    return place(tintGeo(new THREE.ConeGeometry(r, h, seg), color), pos, rot);
  },
  ball(r: number, color: number, pos?: V3, scale: number | V3 = 1, seg = 10) {
    return place(tintGeo(new THREE.SphereGeometry(r, seg, Math.max(4, Math.round(seg * 0.75))), color), pos, [0, 0, 0], scale);
  },
  dome(r: number, color: number, pos?: V3, scale: number | V3 = 1, seg = 14) {
    return place(
      tintGeo(new THREE.SphereGeometry(r, seg, 7, 0, Math.PI * 2, 0, Math.PI / 2), color),
      pos,
      [0, 0, 0],
      scale
    );
  },
  torus(r: number, tube: number, color: number, pos?: V3, rot?: V3, seg = 20) {
    return place(tintGeo(new THREE.TorusGeometry(r, tube, 6, seg), color), pos, rot);
  },
  /** Flat ring lying on the ground (XZ plane) at height `y`. */
  ring(inner: number, outer: number, color: number, y = 0, seg = 48) {
    const g = new THREE.RingGeometry(inner, outer, seg);
    g.rotateX(-Math.PI / 2);
    g.translate(0, y, 0);
    return tintGeo(g, color);
  },
  /** Triangular prism (gable roof): ridge runs along Z, centred on origin, base at y = 0. */
  gable(w: number, h: number, d: number, color: number, pos?: V3, rot?: V3) {
    const shape = new THREE.Shape();
    shape.moveTo(-w / 2, 0);
    shape.lineTo(w / 2, 0);
    shape.lineTo(0, h);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
    geo.translate(0, 0, -d / 2);
    return place(tintGeo(geo, color), pos, rot);
  },
  star(outer: number, inner: number, depth: number, color: number, pos?: V3, rot?: V3) {
    return place(tintGeo(starGeometry(outer, inner, depth), color), pos, rot);
  },
};

/** Chunky extruded 5-point star, centred on the origin, facing +Z. */
export function starGeometry(outer: number, inner: number, depth: number, points = 5): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i * Math.PI) / points + Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const bevel = Math.min(depth * 0.35, outer * 0.12);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
    curveSegments: 1,
  });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

/* ------------------------------ Instancing ------------------------------ */

export interface Placement {
  x: number;
  y?: number;
  z: number;
  ry?: number;
  /** Uniform scale. */
  s?: number;
  /** Extra vertical stretch. */
  sy?: number;
  /** Per-instance tint (multiplies vertex colours). */
  color?: number;
}

export function scatter(
  kit: ToonKit,
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  items: Placement[],
  opts: { ink?: number; castShadow?: boolean; receiveShadow?: boolean } = {}
): THREE.InstancedMesh {
  const inst = new THREE.InstancedMesh(geo, mat, items.length);
  items.forEach((it, i) => {
    const s = it.s ?? 1;
    _pos.set(it.x, it.y ?? 0, it.z);
    _quat.setFromEuler(_eul.set(0, it.ry ?? 0, 0));
    _scl.set(s, s * (it.sy ?? 1), s);
    inst.setMatrixAt(i, _m4.compose(_pos, _quat, _scl));
    if (it.color !== undefined) inst.setColorAt(i, _col.setHex(it.color));
  });
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  inst.castShadow = opts.castShadow ?? true;
  inst.receiveShadow = opts.receiveShadow ?? false;
  inst.computeBoundingSphere();
  parent.add(inst);
  if (opts.ink && opts.ink > 0) {
    const hull = new THREE.InstancedMesh(kit.hullOf(geo), kit.inkMat(opts.ink), items.length);
    hull.instanceMatrix.copy(inst.instanceMatrix);
    hull.instanceMatrix.needsUpdate = true;
    hull.computeBoundingSphere();
    parent.add(hull);
  }
  return inst;
}

/* --------------------------------- Flora -------------------------------- */

export type TreeStyle = 'round' | 'pine' | 'puff';

export function treeGeo(style: TreeStyle, crown: number, crownLight: number, trunk = 0x9a6240): THREE.BufferGeometry {
  const dark = new THREE.Color(crown).multiplyScalar(0.8).getHex();
  if (style === 'pine') {
    return mergeParts([
      P.cyl(0.15, 0.22, 0.8, trunk, [0, 0.4, 0], undefined, 7),
      P.cone(1.0, 1.25, dark, [0, 1.25, 0], undefined, 9),
      P.cone(0.8, 1.1, crown, [0, 1.95, 0], undefined, 9),
      P.cone(0.56, 0.95, crownLight, [0, 2.6, 0], undefined, 9),
    ]);
  }
  if (style === 'puff') {
    return mergeParts([
      P.cyl(0.13, 0.2, 1.5, trunk, [0, 0.75, 0], undefined, 7),
      P.ball(0.95, crown, [0, 2.15, 0], [1, 0.92, 1]),
      P.ball(0.5, crownLight, [0.3, 2.75, 0.2]),
    ]);
  }
  return mergeParts([
    P.cyl(0.16, 0.26, 1.2, trunk, [0, 0.6, 0], undefined, 7),
    P.ball(0.92, dark, [0, 1.75, 0], 1, 8),
    P.ball(0.68, crown, [0.58, 1.6, 0.22], 1, 7),
    P.ball(0.62, crown, [-0.55, 1.68, -0.18], 1, 7),
    P.ball(0.7, crownLight, [0.08, 2.4, 0.02], 1, 7),
  ]);
}

export function bushGeo(color: number, light: number): THREE.BufferGeometry {
  const dark = new THREE.Color(color).multiplyScalar(0.82).getHex();
  return mergeParts([
    P.ball(0.55, dark, [0, 0.36, 0], [1, 0.8, 1], 7),
    P.ball(0.42, color, [0.46, 0.3, 0.1], [1, 0.82, 1], 6),
    P.ball(0.4, color, [-0.44, 0.28, -0.06], [1, 0.82, 1], 6),
    P.ball(0.3, light, [0.08, 0.68, 0.04], 1, 6),
  ]);
}

export function rockGeo(color: number): THREE.BufferGeometry {
  const light = new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.25).getHex();
  return mergeParts([
    place(tintGeo(new THREE.DodecahedronGeometry(0.5, 0), color), [0, 0.3, 0], [0.3, 0.5, 0.1], [1.15, 0.75, 1]),
    place(tintGeo(new THREE.DodecahedronGeometry(0.3, 0), light), [0.42, 0.2, 0.18], [0.8, 0.2, 0.4], [1, 0.8, 1]),
  ]);
}

export function cloudGeo(): THREE.BufferGeometry {
  const g = mergeParts([
    P.ball(1.05, 0xffffff, [0, 0, 0], [1, 0.82, 0.9], 9),
    P.ball(0.75, 0xffffff, [-0.95, -0.2, 0.1], [1, 0.8, 0.9], 8),
    P.ball(0.82, 0xffffff, [0.95, -0.16, 0.05], [1, 0.8, 0.9], 8),
    P.ball(0.62, 0xffffff, [0.38, 0.42, -0.08], 1, 7),
    P.ball(0.5, 0xffffff, [-0.48, 0.3, 0.05], 1, 7),
  ]);
  return gradientTintGeo(g, 0xcfdcff, 0xffffff);
}

/** Flower split in two geometries so petals can take a per-instance colour. */
export function flowerGeos(): { stem: THREE.BufferGeometry; petals: THREE.BufferGeometry } {
  const stem = mergeParts([
    P.cyl(0.025, 0.03, 0.3, 0x3fae5a, [0, 0.15, 0], undefined, 4),
    P.ball(0.07, 0xffe066, [0, 0.33, 0], [1, 0.7, 1], 5),
  ]);
  const petalParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    petalParts.push(P.ball(0.085, 0xffffff, [Math.cos(a) * 0.1, 0.31, Math.sin(a) * 0.1], [1, 0.5, 1], 4));
  }
  return { stem, petals: mergeParts(petalParts) };
}

/** Scatters instanced flowers (2 draw calls in total). */
export function addFlowers(
  kit: ToonKit,
  parent: THREE.Object3D,
  spots: Placement[],
  palette: number[] = [0xff7eb6, 0xffffff, 0xffd166, 0xc79bff, 0xff9770]
): void {
  if (!spots.length) return;
  const { stem, petals } = flowerGeos();
  scatter(kit, parent, stem, kit.paintMat, spots, { castShadow: false });
  scatter(
    kit,
    parent,
    petals,
    kit.paintMat,
    spots.map((s, i) => ({ ...s, color: s.color ?? palette[i % palette.length] })),
    { castShadow: false }
  );
}

/** Ring of soft rolling hills behind the playfield (1 draw call). */
export function addHills(
  kit: ToonKit,
  parent: THREE.Object3D,
  radius: number,
  colors: number[],
  count = 12,
  seed = 3,
  y = -1
): THREE.InstancedMesh {
  const rnd = seededRandom(seed);
  const geo = new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  const items: Placement[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + rnd() * 0.3;
    const r = radius * (0.92 + rnd() * 0.3);
    items.push({
      x: Math.cos(a) * r,
      y,
      z: Math.sin(a) * r,
      s: 9 + rnd() * 9,
      sy: 0.45 + rnd() * 0.5,
      color: colors[i % colors.length],
    });
  }
  return scatter(kit, parent, geo, kit.toonMat(0xffffff), items, { castShadow: false });
}

/** Drifting cloud layer (1 draw call); rotate the returned group slowly to animate. */
export function addClouds(
  kit: ToonKit,
  parent: THREE.Object3D,
  count: number,
  radius: number,
  height: number,
  seed = 11,
  tint = 0xffffff,
  size = 1
): THREE.Group {
  const rnd = seededRandom(seed);
  const group = new THREE.Group();
  const items: Placement[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + rnd() * 0.5;
    const r = radius * (0.7 + rnd() * 0.45);
    items.push({
      x: Math.cos(a) * r,
      y: height + rnd() * 6,
      z: Math.sin(a) * r,
      ry: rnd() * Math.PI,
      s: (2.2 + rnd() * 2.4) * size,
      sy: 0.85,
    });
  }
  const mat = new THREE.MeshToonMaterial({
    color: tint,
    gradientMap: kit.gradientMap,
    vertexColors: true,
    emissive: tint,
    emissiveIntensity: 0.25,
    fog: false,
  });
  scatter(kit, group, cloudGeo(), mat, items, { castShadow: false });
  parent.add(group);
  return group;
}

/* ------------------------------ Street props ----------------------------- */

export function lampGeo(pole = 0x4b4f73, glow = 0xfff3b0): THREE.BufferGeometry {
  return mergeParts([
    P.cyl(0.16, 0.2, 0.22, pole, [0, 0.11, 0], undefined, 8),
    P.cyl(0.06, 0.08, 2.5, pole, [0, 1.35, 0], undefined, 6),
    P.cyl(0.26, 0.1, 0.16, pole, [0, 2.66, 0], undefined, 8),
    P.ball(0.24, glow, [0, 2.92, 0], 1, 8),
    P.cone(0.3, 0.2, pole, [0, 3.2, 0], undefined, 8),
  ]);
}

/** Picket fence segment along X, `len` long, centred on origin. */
export function fenceGeo(len: number, color = 0xffffff): THREE.BufferGeometry {
  const shade = new THREE.Color(color).multiplyScalar(0.88).getHex();
  const parts: THREE.BufferGeometry[] = [
    P.box(len, 0.08, 0.05, shade, [0, 0.5, 0]),
    P.box(len, 0.08, 0.05, shade, [0, 0.24, 0]),
  ];
  const n = Math.max(2, Math.round(len / 0.34));
  for (let i = 0; i < n; i++) {
    const x = -len / 2 + (i + 0.5) * (len / n);
    parts.push(P.box(0.16, 0.66, 0.06, color, [x, 0.33, 0.03]));
    parts.push(P.cone(0.115, 0.14, color, [x, 0.73, 0.03], [0, Math.PI / 4, 0], 4));
  }
  return mergeParts(parts);
}

export function benchGeo(wood = 0xc98d5a, metal = 0x5a5f85): THREE.BufferGeometry {
  return mergeParts([
    P.rbox(1.5, 0.1, 0.5, 0.04, wood, [0, 0.42, 0]),
    P.rbox(1.5, 0.42, 0.09, 0.04, wood, [0, 0.76, -0.24], [-0.15, 0, 0]),
    P.box(0.09, 0.42, 0.44, metal, [-0.58, 0.21, 0]),
    P.box(0.09, 0.42, 0.44, metal, [0.58, 0.21, 0]),
  ]);
}

/* -------------------------------- Vehicles ------------------------------- */

/**
 * Cute toy car, nose pointing to -Z, wheels resting on y = 0.
 * `body` is white so it can be tinted (instance colour or material colour);
 * `trim` carries painted details (windows, wheels, lights, bumpers).
 */
export function carGeos(): { body: THREE.BufferGeometry; trim: THREE.BufferGeometry } {
  const body = mergeParts([
    P.rbox(1.6, 0.62, 2.9, 0.26, 0xffffff, [0, 0.62, 0], undefined, 2),
    P.rbox(1.36, 0.6, 1.5, 0.26, 0xffffff, [0, 1.12, 0.12], undefined, 2),
  ]);
  const glass = 0x8fd8ff;
  const tyre = 0x2b2d42;
  const trimParts: THREE.BufferGeometry[] = [
    P.rbox(1.2, 0.36, 0.1, 0.04, glass, [0, 1.16, -0.62], [0.2, 0, 0]),
    P.rbox(1.2, 0.34, 0.1, 0.04, glass, [0, 1.16, 0.86], [-0.2, 0, 0]),
    P.rbox(0.08, 0.32, 1.1, 0.03, glass, [-0.68, 1.16, 0.12]),
    P.rbox(0.08, 0.32, 1.1, 0.03, glass, [0.68, 1.16, 0.12]),
    P.rbox(1.66, 0.2, 0.22, 0.08, 0xe9ecf5, [0, 0.42, -1.4]),
    P.rbox(1.66, 0.2, 0.22, 0.08, 0xe9ecf5, [0, 0.42, 1.4]),
    P.ball(0.16, 0xfff3b0, [-0.5, 0.68, -1.42], [1, 1, 0.5], 8),
    P.ball(0.16, 0xfff3b0, [0.5, 0.68, -1.42], [1, 1, 0.5], 8),
    P.ball(0.13, 0xff5d73, [-0.54, 0.68, 1.42], [1, 1, 0.5], 8),
    P.ball(0.13, 0xff5d73, [0.54, 0.68, 1.42], [1, 1, 0.5], 8),
  ];
  for (const [wx, wz] of [
    [-0.8, -0.92],
    [0.8, -0.92],
    [-0.8, 0.92],
    [0.8, 0.92],
  ]) {
    trimParts.push(P.cyl(0.36, 0.36, 0.3, tyre, [wx, 0.36, wz], [0, 0, Math.PI / 2], 12));
    trimParts.push(P.cyl(0.17, 0.17, 0.32, 0xdfe4f2, [wx, 0.36, wz], [0, 0, Math.PI / 2], 8));
  }
  return { body, trim: mergeParts(trimParts) };
}

/* -------------------------------- Buildings ------------------------------ */

export interface HouseOpts {
  w: number;
  h: number;
  d: number;
  wall: number;
  roof: number;
  roofStyle?: 'gable' | 'pyramid' | 'flat' | 'dome';
  trim?: number;
  door?: number;
  /** Awning colour above the door (omit for none). */
  awning?: number;
  chimney?: boolean;
  /** Rows of windows on the front (default 1). */
  floors?: number;
}

/** Storybook house / shop, front facing +Z, sitting on y = 0. Single painted geometry. */
export function houseGeo(o: HouseOpts): THREE.BufferGeometry {
  const { w, h, d, wall, roof } = o;
  const trim = o.trim ?? 0xffffff;
  const doorCol = o.door ?? 0x8c5a3c;
  const glass = 0x9be7ff;
  const base = new THREE.Color(wall).multiplyScalar(0.72).getHex();
  const roofDark = new THREE.Color(roof).multiplyScalar(0.8).getHex();
  const fz = d / 2;
  const parts: THREE.BufferGeometry[] = [
    P.rbox(w, h, d, 0.16, wall, [0, h / 2 + 0.1, 0], undefined, 2),
    P.box(w + 0.14, 0.34, d + 0.14, base, [0, 0.17, 0]),
  ];

  const roofStyle = o.roofStyle ?? 'gable';
  const top = h + 0.1;
  if (roofStyle === 'gable') {
    const rh = Math.min(w, d) * 0.42;
    parts.push(P.gable(w + 0.7, rh, d + 0.6, roof, [0, top - 0.06, 0]));
    parts.push(P.box(w + 0.86, 0.16, d + 0.72, roofDark, [0, top - 0.04, 0]));
  } else if (roofStyle === 'pyramid') {
    const rr = Math.hypot(w, d) / 2 + 0.35;
    parts.push(P.cone(rr, Math.min(w, d) * 0.55, roof, [0, top + Math.min(w, d) * 0.275 - 0.05, 0], [0, Math.PI / 4, 0], 4));
    parts.push(P.box(w + 0.5, 0.16, d + 0.5, roofDark, [0, top - 0.02, 0]));
  } else if (roofStyle === 'dome') {
    parts.push(P.box(w + 0.3, 0.2, d + 0.3, roofDark, [0, top, 0]));
    parts.push(P.dome(Math.min(w, d) * 0.46, roof, [0, top + 0.08, 0], [1, 0.8, 1]));
  } else {
    parts.push(P.box(w + 0.3, 0.26, d + 0.3, roof, [0, top + 0.05, 0]));
    parts.push(P.box(w - 0.5, 0.12, d - 0.5, roofDark, [0, top + 0.2, 0]));
  }

  if (o.chimney) {
    parts.push(P.box(0.5, 1.2, 0.5, 0xc8553d, [w * 0.26, top + 0.75, -d * 0.16]));
    parts.push(P.box(0.64, 0.16, 0.64, 0xf2efe9, [w * 0.26, top + 1.38, -d * 0.16]));
  }

  // Door with arched top + step
  const dw = Math.min(1.2, w * 0.24);
  const dh = Math.min(1.9, h * 0.56);
  parts.push(P.box(dw + 0.22, dh + 0.1, 0.12, trim, [0, dh / 2 + 0.3, fz]));
  parts.push(P.cyl(dw / 2 + 0.11, dw / 2 + 0.11, 0.12, trim, [0, dh + 0.34, fz], [Math.PI / 2, 0, 0], 12));
  parts.push(P.box(dw, dh, 0.18, doorCol, [0, dh / 2 + 0.3, fz]));
  parts.push(P.cyl(dw / 2, dw / 2, 0.18, doorCol, [0, dh + 0.3, fz], [Math.PI / 2, 0, 0], 12));
  parts.push(P.ball(0.07, 0xffd43b, [dw * 0.3, dh / 2 + 0.3, fz + 0.12], 1, 6));
  parts.push(P.box(dw + 0.6, 0.14, 0.5, 0xd9d4e8, [0, 0.14, fz + 0.2]));

  if (o.awning !== undefined) {
    parts.push(
      P.box(dw + 1.1, 0.1, 0.8, o.awning, [0, dh + dw / 2 + 0.62, fz + 0.36], [0.32, 0, 0])
    );
  }

  // Windows (front + sides)
  const floors = o.floors ?? 1;
  const ws = Math.min(0.95, w * 0.2);
  const addWindow = (x: number, y: number, z: number, ry: number) => {
    parts.push(P.box(ws + 0.2, ws + 0.2, 0.12, trim, [x, y, z], [0, ry, 0]));
    parts.push(P.box(ws, ws, 0.18, glass, [x, y, z], [0, ry, 0]));
    const sillX = ry === 0 ? 0 : 0.06 * Math.sign(x);
    const sillZ = ry === 0 ? 0.06 : 0;
    parts.push(P.box(ws + 0.3, 0.09, 0.2, trim, [x + sillX, y - ws / 2 - 0.12, z + sillZ], [0, ry, 0]));
  };
  for (let f = 0; f < floors; f++) {
    const wy = floors === 1 ? h * 0.62 + 0.1 : 0.1 + h * (0.3 + (0.62 * (f + 0.5)) / floors);
    const frontXs = f === 0 ? [-w * 0.32, w * 0.32] : [-w * 0.32, 0, w * 0.32];
    frontXs.forEach((x) => addWindow(x, wy, fz, 0));
    [-d * 0.2, d * 0.2].forEach((z) => {
      addWindow(-w / 2, wy, z, Math.PI / 2);
      addWindow(w / 2, wy, z, Math.PI / 2);
    });
  }
  return mergeParts(parts);
}

/* --------------------------------- Textures ------------------------------ */

/** Calls `draw` for a spot and its 8 wrapped copies so the texture tiles seamlessly. */
function wrapSpots(size: number, x: number, y: number, draw: (px: number, py: number) => void) {
  for (const ox of [-size, 0, size]) {
    for (const oy of [-size, 0, size]) {
      draw(x + ox, y + oy);
    }
  }
}

/** Tileable painterly grass / ground texture. */
export function groundTexture(baseHex: number, repeat = 10, seed = 5): THREE.CanvasTexture {
  // Ground is the largest surface on screen, so it always uses the calm scenery palette.
  const base = calmColor(new THREE.Color(baseHex));
  const light = cssHex(base.clone().lerp(new THREE.Color(0xffffff), 0.16).getHex());
  const dark = cssHex(base.clone().multiplyScalar(0.86).getHex());
  const tex = makeCanvasTexture(
    256,
    256,
    (ctx, size) => {
      const rnd = seededRandom(seed);
      ctx.fillStyle = cssHex(base.getHex());
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 26; i++) {
        const x = rnd() * size;
        const y = rnd() * size;
        const r = 18 + rnd() * 30;
        const col = i % 2 === 0 ? light : dark;
        wrapSpots(size, x, y, (px, py) => {
          const g = ctx.createRadialGradient(px, py, 0, px, py, r);
          g.addColorStop(0, col);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.globalAlpha = 0.5;
          ctx.fillStyle = g;
          ctx.fillRect(px - r, py - r, r * 2, r * 2);
        });
      }
      // Tiny clover / pebble specks
      for (let i = 0; i < 60; i++) {
        const x = rnd() * size;
        const y = rnd() * size;
        const r = 1.6 + rnd() * 2.2;
        ctx.globalAlpha = 0.35 + rnd() * 0.3;
        ctx.fillStyle = i % 3 === 0 ? light : dark;
        wrapSpots(size, x, y, (px, py) => {
          ctx.beginPath();
          ctx.arc(px, py, r, 0, Math.PI * 2);
          ctx.fill();
        });
      }
      ctx.globalAlpha = 1;
    },
    true
  );
  tex.repeat.set(repeat, repeat);
  return tex;
}

/** Radial paving-stone texture for round plazas / stages (maps onto a disc's top cap). */
export function plazaTexture(baseHex: number, accentHex: number, lineCss = 'rgba(120,105,170,0.35)'): THREE.CanvasTexture {
  return makeCanvasTexture(512, 512, (ctx) => {
    const base = new THREE.Color(baseHex);
    const g = ctx.createRadialGradient(256, 256, 20, 256, 256, 256);
    g.addColorStop(0, cssHex(base.clone().lerp(new THREE.Color(0xffffff), 0.35).getHex()));
    g.addColorStop(1, cssHex(baseHex));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);

    // Alternating tinted ring bands
    const rings = [60, 112, 164, 212, 252];
    for (let ri = 0; ri < rings.length - 1; ri++) {
      const segs = 8 + ri * 6;
      for (let s = 0; s < segs; s++) {
        if ((s + ri) % 2 === 0) continue;
        const a0 = (s / segs) * Math.PI * 2;
        const a1 = ((s + 1) / segs) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(256, 256, rings[ri + 1], a0, a1);
        ctx.arc(256, 256, rings[ri], a1, a0, true);
        ctx.closePath();
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.fill();
      }
    }
    ctx.strokeStyle = lineCss;
    ctx.lineWidth = 3;
    rings.forEach((r, ri) => {
      ctx.beginPath();
      ctx.arc(256, 256, r, 0, Math.PI * 2);
      ctx.stroke();
      if (ri < rings.length - 1) {
        const segs = 8 + ri * 6;
        for (let s = 0; s < segs; s++) {
          const a = (s / segs) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(256 + Math.cos(a) * r, 256 + Math.sin(a) * r);
          ctx.lineTo(256 + Math.cos(a) * rings[ri + 1], 256 + Math.sin(a) * rings[ri + 1]);
          ctx.stroke();
        }
      }
    });
    // Accent rim
    ctx.strokeStyle = cssHex(accentHex);
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(256, 256, 246, 0, Math.PI * 2);
    ctx.stroke();
  });
}

/** Soft radial glow sprite texture (white core -> transparent). */
export function glowTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });
}
