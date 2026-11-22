import * as THREE from 'three';

export interface ThreeViewportContext {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  gradientMap: THREE.DataTexture;
  outlineMat: THREE.MeshBasicMaterial;
  toonMat: (color: number, emissive?: number, emissiveIntensity?: number) => THREE.MeshToonMaterial;
  addCartoonMesh: (
    parentObj: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    outlineScale?: number
  ) => THREE.Mesh;
  spawnBurst: (pos: THREE.Vector3, colors: number[], count?: number, speed?: number) => void;
  updateParticles: (dt: number) => void;
  dispose: () => void;
}

interface CoreParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale0: number;
}

export function createSkyDomeTexture(topHex: number, midHex: number, bottomHex: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, hex(topHex));
  grad.addColorStop(0.5, hex(midHex));
  grad.addColorStop(0.85, hex(bottomHex));
  grad.addColorStop(1.0, hex(topHex));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Soft cartoon sun glow
  ctx.globalAlpha = 0.25;
  const sun = ctx.createRadialGradient(256, 210, 15, 256, 210, 190);
  sun.addColorStop(0, '#fff9db');
  sun.addColorStop(1, 'transparent');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, 512, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSignSprite(text: string, bgCss = '#261a59', borderCss = '#ffd32a'): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  // Rounded pill background
  const r = 34;
  ctx.beginPath();
  ctx.moveTo(16 + r, 16);
  ctx.lineTo(496 - r, 16);
  ctx.quadraticCurveTo(496, 16, 496, 16 + r);
  ctx.lineTo(496, 112 - r);
  ctx.quadraticCurveTo(496, 112, 496 - r, 112);
  ctx.lineTo(16 + r, 112);
  ctx.quadraticCurveTo(16, 112, 16, 112 - r);
  ctx.lineTo(16, 16 + r);
  ctx.quadraticCurveTo(16, 16, 16 + r, 16);
  ctx.closePath();

  ctx.fillStyle = bgCss;
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = borderCss;
  ctx.stroke();

  ctx.font = '900 40px "Baloo 2", Arial, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 66);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(4.8, 1.2, 1);
  return sprite;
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
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  parent.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(options.skyMid);
  scene.fog = new THREE.FogExp2(options.fogColor, options.fogDensity ?? 0.0085);

  const skyTex = createSkyDomeTexture(options.skyTop, options.skyMid, options.skyBottom);
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(140, 24, 16),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false })
  );
  scene.add(skyDome);

  const camera = new THREE.PerspectiveCamera(options.fov ?? 46, width / height, 0.2, 280);

  // Shared 3-band toon gradient map
  const gradientColors = new Uint8Array([105, 185, 255]);
  const gradientMap = new THREE.DataTexture(gradientColors, 3, 1, THREE.RedFormat);
  gradientMap.minFilter = THREE.NearestFilter;
  gradientMap.magFilter = THREE.NearestFilter;
  gradientMap.needsUpdate = true;

  const outlineMat = new THREE.MeshBasicMaterial({ color: 0x1a1238, side: THREE.BackSide });

  const toonMat = (color: number, emissive = 0x000000, emissiveIntensity = 0) =>
    new THREE.MeshToonMaterial({ color, gradientMap, emissive, emissiveIntensity });

  const addCartoonMesh = (
    parentObj: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    outlineScale = 1.06
  ) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (outlineScale > 1) {
      const outline = new THREE.Mesh(geo, outlineMat);
      outline.scale.setScalar(outlineScale);
      mesh.add(outline);
    }
    parentObj.add(mesh);
    return mesh;
  };

  // Consistent Bright Fantasy Lighting
  const hemi = new THREE.HemisphereLight(0xf6faff, 0x483b7a, 1.45);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff6e0, 2.15);
  sun.position.set(18, 28, 16);
  sun.castShadow = true;
  sun.shadow.mapSize.width = 1024;
  sun.shadow.mapSize.height = 1024;
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 90;
  const sd = 26;
  sun.shadow.camera.left = -sd;
  sun.shadow.camera.right = sd;
  sun.shadow.camera.top = sd;
  sun.shadow.camera.bottom = -sd;
  sun.shadow.bias = -0.001;
  scene.add(sun);

  // Reusable Lightweight Particle Pool
  const particles: CoreParticle[] = [];
  const pGeo = new THREE.OctahedronGeometry(0.18, 0);

  const spawnBurst = (pos: THREE.Vector3, colors: number[], count = 20, speed = 6.0) => {
    for (let i = 0; i < count; i++) {
      const c = colors[i % colors.length];
      const mesh = new THREE.Mesh(pGeo, new THREE.MeshBasicMaterial({ color: c }));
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
        (p.mesh.material as THREE.Material).dispose();
        particles.splice(i, 1);
      } else {
        p.vy -= 10.5 * dt;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        p.mesh.rotation.x += 7 * dt;
        p.mesh.rotation.y += 9 * dt;
        const remain = 1 - p.life / p.maxLife;
        p.mesh.scale.setScalar(Math.max(0.01, p.scale0 * remain));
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
  };
  const onOrient = () => {
    onResize();
    setTimeout(onResize, 150);
  };
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
  ro?.observe(parent);
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', onOrient);
  onResize();

  const dispose = () => {
    ro?.disconnect();
    window.removeEventListener('resize', onResize);
    window.removeEventListener('orientationchange', onOrient);
    pGeo.dispose();
    gradientMap.dispose();
    outlineMat.dispose();
    skyTex.dispose();
    renderer.dispose();
    if (renderer.domElement.parentNode === parent) {
      parent.removeChild(renderer.domElement);
    }
  };

  return {
    scene,
    camera,
    renderer,
    gradientMap,
    outlineMat,
    toonMat,
    addCartoonMesh,
    spawnBurst,
    updateParticles,
    dispose,
  };
}
