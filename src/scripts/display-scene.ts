// The desk display as a 3D object, showing the screens its real firmware draws.
// Loaded only when the section is near the screen. Renders only while something moves.
import {
  CanvasTexture,
  Color,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  Shape,
  ShapeGeometry,
  type Texture,
  TextureLoader,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export interface DisplayScene {
  /** progress 0 to 1 turns the device; page is the screen to swipe to. */
  set(progress: number, page: number): void;
  dispose(): void;
}

const roundedRect = (w: number, h: number, r: number) => {
  const s = new Shape();
  const [x, y] = [-w / 2, -h / 2];
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - r);
  s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  s.lineTo(x + r, y + h);
  s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + r);
  s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
};

const shadowTexture = () => {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(8,12,24,.55)');
  g.addColorStop(0.45, 'rgba(8,12,24,.2)');
  g.addColorStop(1, 'rgba(8,12,24,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return new CanvasTexture(c);
};

export async function createDisplay(
  canvas: HTMLCanvasElement,
  /** In the order the device itself has them. */
  screens: string[],
  firstPage: number,
): Promise<DisplayScene> {
  const loader = new TextureLoader();
  const textures: Texture[] = await Promise.all(screens.map((src) => loader.loadAsync(src)));

  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));

  for (const t of textures) {
    t.generateMipmaps = true;
    t.minFilter = LinearMipmapLinearFilter;
    t.magFilter = LinearFilter;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  }

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, 0.04);
  scene.environment = environment.texture;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();

  const key = new DirectionalLight(0xffffff, 2.2);
  key.position.set(-4, 6, 6);
  const rim = new DirectionalLight(0xe2b968, 2.6);
  rim.position.set(6, 2, -4);
  scene.add(key, rim);

  // Units are centimetres: a 4.3 inch 480x272 panel is about 9.5 by 5.4.
  const device = new Group();
  const bodyShape = roundedRect(11.2, 7, 0.55);
  const body = new Mesh(
    new ExtrudeGeometry(bodyShape, {
      depth: 1,
      bevelEnabled: true,
      bevelThickness: 0.14,
      bevelSize: 0.14,
      bevelSegments: 8,
      curveSegments: 24,
    }),
    new MeshStandardMaterial({ color: 0x2b303b, roughness: 0.52, metalness: 0.25 }),
  );
  body.position.z = -1.14;

  const face = new Mesh(
    new ShapeGeometry(roundedRect(10.7, 6.5, 0.38), 24),
    new MeshPhysicalMaterial({ color: 0x050609, roughness: 0.22, clearcoat: 1 }),
  );
  face.position.z = 0.012;

  const screenMaterial = new ShaderMaterial({
    uniforms: {
      a: { value: textures[0] },
      b: { value: textures[1] },
      shift: { value: 0 },
    },
    vertexShader: `varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    // The firmware changes page with a sideways swipe, so this does too.
    fragmentShader: `uniform sampler2D a; uniform sampler2D b; uniform float shift; varying vec2 vUv;
      void main() {
        float x = vUv.x + shift;
        vec2 dx = dFdx(vUv); vec2 dy = dFdy(vUv);
        vec3 c = x < 1.0 ? textureGrad(a, vec2(x, vUv.y), dx, dy).rgb
                         : textureGrad(b, vec2(x - 1.0, vUv.y), dx, dy).rgb;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const screen = new Mesh(new PlaneGeometry(9.5, 5.383), screenMaterial);
  screen.position.z = 0.024;

  const glass = new Mesh(
    new ShapeGeometry(roundedRect(10.7, 6.5, 0.38), 24),
    new MeshPhysicalMaterial({
      color: new Color(0x000000),
      roughness: 0.08,
      transparent: true,
      opacity: 0.1,
      clearcoat: 1,
    }),
  );
  glass.position.z = 0.05;

  const foot = new Mesh(
    new ExtrudeGeometry(roundedRect(6.4, 3.4, 0.4), {
      depth: 0.35,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.08,
      bevelSegments: 4,
    }),
    body.material,
  );
  foot.rotation.x = -Math.PI / 2;
  foot.position.set(0, -4.05, -1.3);

  device.add(body, face, screen, glass, foot);
  scene.add(device);

  const shadow = new Mesh(
    new PlaneGeometry(14.5, 7),
    new MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, -4.12, -0.6);
  scene.add(shadow);

  const camera = new PerspectiveCamera(26, 1, 0.1, 200);

  const target = { turn: -0.62, tilt: 0.16, page: firstPage };
  const now = { ...target };
  const drag = { active: false, x: 0, y: 0, turn: 0, tilt: 0 };
  const dragNow = { turn: 0, tilt: 0 };
  let frame = 0;
  let last = 0;

  const draw = () => {
    const page = Math.min(Math.max(now.page, 0), textures.length - 1);
    const from = Math.min(Math.floor(page), textures.length - 2);
    screenMaterial.uniforms.a.value = textures[from];
    screenMaterial.uniforms.b.value = textures[from + 1];
    screenMaterial.uniforms.shift.value = page - from;
    device.rotation.set(now.tilt + dragNow.tilt, now.turn + dragNow.turn, 0);
    renderer.render(scene, camera);
  };

  const tick = (time: number) => {
    const dt = Math.min((time - last) / 1000, 0.05);
    last = time;
    const ease = (from: number, to: number, speed: number) =>
      from + (to - from) * (1 - Math.exp(-speed * dt));
    now.turn = ease(now.turn, target.turn, 7);
    now.tilt = ease(now.tilt, target.tilt, 7);
    now.page = ease(now.page, target.page, 9);
    dragNow.turn = ease(dragNow.turn, drag.turn, drag.active ? 18 : 5);
    dragNow.tilt = ease(dragNow.tilt, drag.tilt, drag.active ? 18 : 5);
    draw();
    const moving =
      Math.abs(now.turn - target.turn) +
        Math.abs(now.tilt - target.tilt) +
        Math.abs(now.page - target.page) +
        Math.abs(dragNow.turn - drag.turn) +
        Math.abs(dragNow.tilt - drag.tilt) >
      0.0008;
    frame = moving ? requestAnimationFrame(tick) : 0;
  };
  const wake = () => {
    if (frame) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  };

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Keep the whole device, including its turned corners, inside the canvas.
    const half = Math.tan((camera.fov * Math.PI) / 360);
    const distance = Math.max(5.6 / half, 7 / (half * camera.aspect));
    camera.position.set(0, 1.2, distance);
    camera.lookAt(0, -0.5, 0);
    camera.updateProjectionMatrix();
    draw();
  };
  const sizes = new ResizeObserver(resize);
  sizes.observe(canvas);

  // Drag to look around; it swings back on release. Vertical swipes still scroll the page.
  const abort = new AbortController();
  const { signal } = abort;
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      if (drag.active) return;
      Object.assign(drag, { active: true, x: e.clientX, y: e.clientY });
      canvas.setPointerCapture(e.pointerId);
    },
    { signal },
  );
  canvas.addEventListener(
    'pointermove',
    (e) => {
      if (!drag.active) return;
      const soft = (v: number, max: number) => max * Math.tanh(v / max);
      drag.turn = soft((e.clientX - drag.x) * 0.008, 1.1);
      drag.tilt = soft((e.clientY - drag.y) * 0.005, 0.4);
      wake();
    },
    { signal },
  );
  const release = () => {
    Object.assign(drag, { active: false, turn: 0, tilt: 0 });
    wake();
  };
  canvas.addEventListener('pointerup', release, { signal });
  canvas.addEventListener('pointercancel', release, { signal });

  resize();

  return {
    set(progress, page) {
      target.turn = -0.62 + progress * 1.14;
      target.tilt = 0.16 - Math.sin(progress * Math.PI) * 0.1;
      target.page = page;
      wake();
    },
    dispose() {
      cancelAnimationFrame(frame);
      abort.abort();
      sizes.disconnect();
      scene.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        o.geometry.dispose();
        o.material.dispose();
      });
      for (const t of textures) t.dispose();
      environment.dispose();
      room.dispose();
      renderer.dispose();
    },
  };
}
