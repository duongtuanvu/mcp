import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/* ============================================================================
 * Shared toon rendering kit
 * - soft multi-step cel shading ramp
 * - "inverted hull" ink outlines extruded along smoothed normals (uniform line
 *   width on any shape, unlike the old scale-from-origin trick)
 * - vertex-colour "paint" material so multi-colour props can be merged into a
 *   single draw call
 * ========================================================================== */

export interface ToonKit {
  gradientMap: THREE.DataTexture;
  /** Default ink outline material (back-face hull). */
  outlineMat: THREE.MeshBasicMaterial;
  toonMat: (color: number, emissive?: number, emissiveIntensity?: number) => THREE.MeshToonMaterial;
  /** White toon material that renders per-vertex colours (see props.ts `tintGeo`). */
  paintMat: THREE.MeshToonMaterial;
  /**
   * Adds a shadow-casting toon mesh plus an ink outline.
   * `outline` is the ink thickness in local units (0 = no outline).
   * Legacy scale-style values (>= 1, e.g. 1.06) are mapped to the default thickness.
   */
  addCartoonMesh: (
    parentObj: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    outline?: number
  ) => THREE.Mesh;
  /** Adds an ink outline hull to an existing mesh. */
  addInk: (mesh: THREE.Mesh, thickness?: number) => void;
  /** Shared ink material for a given thickness (also works on InstancedMesh hulls). */
  inkMat: (thickness: number) => THREE.MeshBasicMaterial;
  /** Smoothed hull geometry used for ink outlines of `geo` (cached per geometry). */
  hullOf: (geo: THREE.BufferGeometry) => THREE.BufferGeometry;
  dispose: () => void;
}

export const DEFAULT_INK = 0.03;

/** Outlines never get thinner than this on screen, so distant ink stays unbroken. */
const INK_MIN_CSS_PX = 1.6;
/** Shared by every ink material: 2 * INK_MIN_CSS_PX / viewport CSS height (NDC units). */
const inkMinNdc = { value: (2 * INK_MIN_CSS_PX) / 720 };

/** Call on mount and resize with the canvas' CSS height. */
export function syncInkViewport(cssHeight: number): void {
  inkMinNdc.value = (2 * INK_MIN_CSS_PX) / Math.max(1, cssHeight);
}

function buildHullGeometry(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const bare = new THREE.BufferGeometry();
  bare.setAttribute('position', src.getAttribute('position').clone());
  if (src.index) bare.setIndex(src.index.clone());
  const hull = mergeVertices(bare, 1e-3);
  hull.computeVertexNormals();
  bare.dispose();
  return hull;
}

export function createToonKit(inkColor = 0x241a4d): ToonKit {
  // 5-step ramp: deep shade / shade / half tone / lit / lit
  const gradientMap = new THREE.DataTexture(
    new Uint8Array([120, 150, 208, 255, 255]),
    5,
    1,
    THREE.RedFormat
  );
  gradientMap.minFilter = THREE.NearestFilter;
  gradientMap.magFilter = THREE.NearestFilter;
  gradientMap.needsUpdate = true;

  const inkMats = new Map<number, THREE.MeshBasicMaterial>();
  const inkMat = (thickness: number) => {
    const key = Math.round(thickness * 1000);
    let mat = inkMats.get(key);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ color: inkColor, side: THREE.BackSide });
      const uThickness = { value: key / 1000 };
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uInkThickness = uThickness;
        shader.uniforms.uInkMinNdc = inkMinNdc;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nuniform float uInkThickness;\nuniform float uInkMinNdc;')
          .replace(
            '#include <begin_vertex>',
            [
              '#include <begin_vertex>',
              'mat4 inkMv = modelViewMatrix;',
              '#ifdef USE_INSTANCING',
              'inkMv = inkMv * instanceMatrix;',
              '#endif',
              // World size of the minimum on-screen width at this depth, converted to object space.
              'float inkDepth = max( 0.0, -( inkMv * vec4( position, 1.0 ) ).z );',
              'float inkScale = max( 1e-4, length( inkMv[ 0 ].xyz ) );',
              'float inkMin = inkDepth * uInkMinNdc / ( projectionMatrix[ 1 ][ 1 ] * inkScale );',
              'transformed += normalize( normal ) * max( uInkThickness, inkMin );',
            ].join('\n')
          );
      };
      inkMats.set(key, mat);
    }
    return mat;
  };
  const outlineMat = inkMat(DEFAULT_INK);

  const hullCache = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
  const hullGeos: THREE.BufferGeometry[] = [];

  const hullOf = (geo: THREE.BufferGeometry) => {
    let hull = hullCache.get(geo);
    if (!hull) {
      hull = buildHullGeometry(geo);
      hullCache.set(geo, hull);
      hullGeos.push(hull);
    }
    return hull;
  };

  const addInk = (mesh: THREE.Mesh, thickness = DEFAULT_INK) => {
    if (thickness <= 0) return;
    const outline = new THREE.Mesh(hullOf(mesh.geometry), inkMat(thickness));
    outline.name = 'ink';
    outline.matrixAutoUpdate = false;
    mesh.add(outline);
  };

  const toonMat = (color: number, emissive = 0x000000, emissiveIntensity = 0) =>
    new THREE.MeshToonMaterial({ color, gradientMap, emissive, emissiveIntensity });

  const paintMat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap, vertexColors: true });

  const addCartoonMesh = (
    parentObj: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    outline = DEFAULT_INK
  ) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    // Toon-ramped curved surfaces self-shadow into speckle at this shadow-map
    // resolution; characters and props only cast onto the ground surfaces.
    mesh.receiveShadow = false;
    addInk(mesh, outline >= 1 ? DEFAULT_INK : outline);
    parentObj.add(mesh);
    return mesh;
  };

  const dispose = () => {
    gradientMap.dispose();
    paintMat.dispose();
    inkMats.forEach((m) => m.dispose());
    inkMats.clear();
    hullGeos.forEach((g) => g.dispose());
    hullGeos.length = 0;
  };

  return { gradientMap, outlineMat, toonMat, paintMat, addCartoonMesh, addInk, inkMat, hullOf, dispose };
}

/** Frees every geometry, material and texture reachable from `root`. */
export function disposeObject3D(root: THREE.Object3D): void {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  root.traverse((obj) => {
    const light = obj as THREE.Light;
    if (light.isLight) {
      light.dispose();
      return;
    }
    const inst = obj as THREE.InstancedMesh;
    if (inst.isInstancedMesh) inst.dispose();
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && !(obj as THREE.Sprite).isSprite) geos.add(mesh.geometry);
    const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(material)) material.forEach((m) => mats.add(m));
    else if (material) mats.add(material);
  });
  geos.forEach((g) => g.dispose());
  mats.forEach((m) => {
    for (const value of Object.values(m)) {
      const tex = value as THREE.Texture | null;
      if (tex && tex.isTexture) tex.dispose();
    }
    m.dispose();
  });
}

/** Small deterministic PRNG so procedural scenery is stable between mounts. */
export function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const cssHex = (n: number) => '#' + (n & 0xffffff).toString(16).padStart(6, '0');

export function makeCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeat = false
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  return tex;
}

export interface ThreeViewportContext extends ToonKit {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  spawnBurst: (pos: THREE.Vector3, colors: number[], count?: number, speed?: number) => void;
  updateParticles: (dt: number) => void;
  dispose: () => void;
}

interface CoreParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  spin: number;
  life: number;
  maxLife: number;
  scale0: number;
}

export function createSkyDomeTexture(
  topHex: number,
  midHex: number,
  bottomHex: number,
  stars = false
): THREE.CanvasTexture {
  const tex = makeCanvasTexture(512, 512, (ctx) => {
    // v = 0 (canvas top) is the zenith, canvas middle is the horizon.
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0.0, cssHex(topHex));
    grad.addColorStop(0.3, cssHex(midHex));
    grad.addColorStop(0.5, cssHex(bottomHex));
    grad.addColorStop(0.62, cssHex(bottomHex));
    grad.addColorStop(1.0, cssHex(midHex));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // Soft horizon haze band
    const haze = ctx.createLinearGradient(0, 190, 0, 300);
    haze.addColorStop(0, 'rgba(255,255,255,0)');
    haze.addColorStop(0.75, 'rgba(255,255,255,0.28)');
    haze.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, 190, 512, 110);

    if (stars) {
      const rnd = seededRandom(7);
      for (let i = 0; i < 150; i++) {
        const x = rnd() * 512;
        const y = rnd() * 235;
        const r = rnd() < 0.15 ? 1.7 : 0.9;
        ctx.globalAlpha = 0.45 + rnd() * 0.55;
        ctx.fillStyle = rnd() < 0.25 ? '#ffe9a8' : '#ffffff';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  });
  tex.anisotropy = 1;
  return tex;
}

export function createSignSprite(text: string, bgCss = '#261a59', borderCss = '#ffd32a'): THREE.Sprite {
  const tex = makeCanvasTexture(512, 128, (ctx) => {
    const pill = (inset: number) => {
      const x0 = inset;
      const y0 = inset + 4;
      const x1 = 512 - inset;
      const y1 = 124 - inset - 4;
      const r = (y1 - y0) / 2;
      ctx.beginPath();
      ctx.moveTo(x0 + r, y0);
      ctx.lineTo(x1 - r, y0);
      ctx.arc(x1 - r, y0 + r, r, -Math.PI / 2, Math.PI / 2);
      ctx.lineTo(x0 + r, y1);
      ctx.arc(x0 + r, y0 + r, r, Math.PI / 2, Math.PI * 1.5);
      ctx.closePath();
    };

    // Drop shadow + border
    ctx.save();
    ctx.shadowColor = 'rgba(20,10,60,0.45)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 4;
    pill(8);
    ctx.fillStyle = borderCss;
    ctx.fill();
    ctx.restore();

    pill(15);
    ctx.fillStyle = bgCss;
    ctx.fill();

    // Glossy top highlight
    ctx.save();
    pill(15);
    ctx.clip();
    const gloss = ctx.createLinearGradient(0, 16, 0, 70);
    gloss.addColorStop(0, 'rgba(255,255,255,0.26)');
    gloss.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gloss;
    ctx.fillRect(0, 0, 512, 64);
    ctx.restore();

    ctx.font = '900 40px "Baloo 2", "Nunito", "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(15,8,50,0.55)';
    ctx.strokeText(text, 256, 66, 440);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, 256, 66, 440);
  });
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(4.8, 1.2, 1);
  return sprite;
}

/* ───────────── Calm scenery ─────────────
   Children must find the question and the characters at a glance, so the world behind them is
   painted quieter: less saturation and less glow. Subtrees marked `userData.focal = true`
   (heroes, bosses, the player's car, targets) keep their full colour and become the accent. */

/** Background saturation multiplier: 1 = untouched, 0 = grey. */
export const SCENERY_SATURATION = 0.62;
const hsl = { h: 0, s: 0, l: 0 };

/** Desaturates one colour in place and pulls extreme lightness a little toward the middle. */
export function calmColor(color: THREE.Color, saturation = SCENERY_SATURATION): THREE.Color {
  color.getHSL(hsl);
  return color.setHSL(hsl.h, hsl.s * saturation, hsl.l > 0.82 ? hsl.l * 0.97 : hsl.l);
}

/** Same as {@link calmColor} for a packed hex colour (sky and fog options). */
export function calmHex(hexColor: number, saturation = SCENERY_SATURATION): number {
  return calmColor(new THREE.Color(hexColor), saturation).getHex();
}

/** Marks an object as a focal point that {@link calmScenery} must leave at full colour. */
export function markFocal<T extends THREE.Object3D>(obj: T): T {
  obj.userData.focal = true;
  return obj;
}

/**
 * Quietens every material, vertex colour and instance colour under `root`, skipping focal
 * subtrees. Shared materials and geometries are processed once. Call after the scene is built.
 */
export function calmScenery(root: THREE.Object3D, saturation = SCENERY_SATURATION): void {
  const seen = new WeakSet<object>();
  const calmAttr = (attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined) => {
    if (!attr || seen.has(attr) || attr.itemSize < 3) return;
    seen.add(attr);
    const c = new THREE.Color();
    for (let i = 0; i < attr.count; i++) {
      c.setRGB(attr.getX(i), attr.getY(i), attr.getZ(i));
      calmColor(c, saturation);
      attr.setXYZ(i, c.r, c.g, c.b);
    }
    attr.needsUpdate = true;
  };
  const calmMaterial = (m: THREE.Material) => {
    if (seen.has(m)) return;
    seen.add(m);
    const mat = m as THREE.Material & { color?: THREE.Color; emissive?: THREE.Color; emissiveIntensity?: number };
    if (mat.color?.isColor) calmColor(mat.color, saturation);
    if (mat.emissive?.isColor) calmColor(mat.emissive, saturation);
    if (typeof mat.emissiveIntensity === 'number') mat.emissiveIntensity *= 0.6;
  };
  const visit = (obj: THREE.Object3D) => {
    if (obj.userData.focal) return;
    const mesh = obj as THREE.Mesh;
    if (mesh.material) (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach(calmMaterial);
    if (mesh.geometry?.attributes) calmAttr(mesh.geometry.attributes.color as THREE.BufferAttribute | undefined);
    const inst = obj as THREE.InstancedMesh;
    if (inst.isInstancedMesh && inst.instanceColor) calmAttr(inst.instanceColor);
    obj.children.forEach(visit);
  };
  visit(root);
}

export function createThreeViewport(
  parent: HTMLElement,
  options: {
    skyTop: number;
    skyMid: number;
    skyBottom: number;
    fogColor: number;
    fogDensity?: number;
    fov?: number;
    /** Paint stars into the sky dome (night / stage scenes). */
    stars?: boolean;
    /** Half-size of the area covered by the sun shadow map. */
    shadowRange?: number;
    sunIntensity?: number;
    hemiIntensity?: number;
    hemiGround?: number;
  }
): ThreeViewportContext | null {
  parent.innerHTML = '';
  const width = Math.max(1, parent.clientWidth || 1280);
  const height = Math.max(1, parent.clientHeight || 720);

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
  } catch {
    const fallback = document.createElement('div');
    fallback.style.cssText = 'width:100%;height:100%;background:linear-gradient(180deg,#1a1446,#31247a);';
    parent.appendChild(fallback);
    return null;
  }

  renderer.setSize(width, height, false);
  // Adaptive pixel ratio cap for smooth 30-60 FPS on mobile & low-end TVs
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  parent.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const skyTop = calmHex(options.skyTop);
  const skyMid = calmHex(options.skyMid);
  const skyBottom = calmHex(options.skyBottom);
  scene.background = new THREE.Color(skyMid);
  scene.fog = new THREE.FogExp2(calmHex(options.fogColor), options.fogDensity ?? 0.0085);

  const skyTex = createSkyDomeTexture(skyTop, skyMid, skyBottom, options.stars);
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(140, 24, 16),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, toneMapped: false, depthWrite: false })
  );
  skyDome.renderOrder = -10;
  scene.add(skyDome);

  const camera = new THREE.PerspectiveCamera(options.fov ?? 46, width / height, 0.2, 280);

  const kit = createToonKit();

  // Bright storybook lighting: sky/ground bounce + warm key light + cool rim fill
  const hemi = new THREE.HemisphereLight(0xffffff, options.hemiGround ?? 0x9a8fd0, options.hemiIntensity ?? 1.5);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff1d6, options.sunIntensity ?? 2.0);
  sun.position.set(16, 28, 18);
  sun.castShadow = true;
  sun.shadow.mapSize.width = 1024;
  sun.shadow.mapSize.height = 1024;
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 90;
  const sd = options.shadowRange ?? 26;
  sun.shadow.camera.left = -sd;
  sun.shadow.camera.right = sd;
  sun.shadow.camera.top = sd;
  sun.shadow.camera.bottom = -sd;
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 2.5;
  scene.add(sun);
  scene.add(sun.target);

  // Reusable lightweight particle pool (shared geometries, per-colour cached materials)
  const particles: CoreParticle[] = [];
  const pGeos = [
    new THREE.OctahedronGeometry(0.18, 0),
    new THREE.SphereGeometry(0.13, 8, 6),
    new THREE.BoxGeometry(0.2, 0.2, 0.05),
  ];
  const pMats = new Map<number, THREE.MeshBasicMaterial>();
  const particleMat = (c: number) => {
    let m = pMats.get(c);
    if (!m) {
      m = new THREE.MeshBasicMaterial({ color: c });
      pMats.set(c, m);
    }
    return m;
  };

  const spawnBurst = (pos: THREE.Vector3, colors: number[], count = 20, speed = 6.0) => {
    for (let i = 0; i < count; i++) {
      const c = colors[i % colors.length];
      const mesh = new THREE.Mesh(pGeos[i % pGeos.length], particleMat(c));
      mesh.position.copy(pos);
      const scale0 = 0.7 + Math.random() * 0.75;
      mesh.scale.setScalar(scale0);
      scene.add(mesh);

      const a = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const spd = speed * (0.5 + Math.random() * 0.7);
      particles.push({
        mesh,
        vx: Math.cos(a) * spd,
        vy: 3.2 + Math.random() * 4.2,
        vz: Math.sin(a) * spd,
        spin: 5 + Math.random() * 6,
        life: 0,
        maxLife: 0.65 + Math.random() * 0.45,
        scale0,
      });
    }
  };

  const updateParticles = (dt: number) => {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        scene.remove(p.mesh);
        particles.splice(i, 1);
      } else {
        p.vy -= 10.5 * dt;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        p.mesh.rotation.x += p.spin * dt;
        p.mesh.rotation.y += p.spin * 1.3 * dt;
        const remain = 1 - p.life / p.maxLife;
        p.mesh.scale.setScalar(Math.max(0.01, p.scale0 * Math.min(1, remain * 1.6)));
      }
    }
  };

  // Safe Resize & Orientation handling
  const onResize = () => {
    const w = Math.max(1, parent.clientWidth || 1280);
    const h = Math.max(1, parent.clientHeight || 720);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    syncInkViewport(h);
  };
  let orientTimer = 0;
  const onOrient = () => {
    onResize();
    window.clearTimeout(orientTimer);
    orientTimer = window.setTimeout(onResize, 150);
  };
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
  ro?.observe(parent);
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', onOrient);
  onResize();

  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    ro?.disconnect();
    window.clearTimeout(orientTimer);
    window.removeEventListener('resize', onResize);
    window.removeEventListener('orientationchange', onOrient);
    particles.length = 0;
    disposeObject3D(scene);
    pGeos.forEach((g) => g.dispose());
    pMats.forEach((m) => m.dispose());
    pMats.clear();
    kit.dispose();
    skyTex.dispose();
    renderer.renderLists.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    if (renderer.domElement.parentNode === parent) {
      parent.removeChild(renderer.domElement);
    }
  };

  return {
    ...kit,
    scene,
    camera,
    renderer,
    sun,
    hemi,
    spawnBurst,
    updateParticles,
    dispose,
  };
}
