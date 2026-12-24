// One scene behind the homepage: a moving surface of points that folds up into the desk
// display's screen, after which the display itself builds in around it.
// The caller owns the clock and says how far along everything is.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  LineSegments,
  type Material,
  Matrix4,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NormalBlending,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Points,
  Scene,
  ShaderMaterial,
  Shape,
  ShapeGeometry,
  type Texture,
  TextureLoader,
  Vector2,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export interface StageState {
  /** Overall strength of the points, 0 to 1. */
  field: number;
  /** 0: a single line of light. 1: the surface has opened out of it. */
  intro: number;
  /** 0: drawn for a dark page. 1: for a light one. */
  day: number;
  /** 0: open surface. 1: every point has landed on the screen. */
  morph: number;
  /** How much of the solid display has built in. */
  show: number;
  /** How far the points have scattered at the end. */
  out: number;
  /** Turn of the display, 0 to 1. */
  turn: number;
  /** Which screen, fractional while swiping. */
  page: number;
}

export interface DisplayScene {
  render(state: StageState, seconds: number): void;
  dispose(): void;
}

const SCREEN = { w: 9.5, h: 5.383 };
const CAMERA_Z = 30;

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

const fieldVertex = /* glsl */ `
  uniform float uTime, uMorph, uOut, uSpread, uSink, uPixel, uCell, uShift, uIntro, uDay, uLift;
  uniform vec2 uPointer;
  uniform mat4 uDevice;
  uniform sampler2D a, b;
  varying vec4 vColor;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

  float surface(float u, float d) {
    float t = uTime;
    return 1.9 * u * u * (0.35 + 0.65 * d)
      + 0.55 * sin(u * 3.2 + t * 0.35 + d * 4.0)
      + 0.32 * sin(u * 6.1 - t * 0.27 + d * 7.3)
      + 0.8 * sin(d * 5.0 - t * 0.2) * cos(u * 1.7);
  }

  void main() {
    vec2 g = position.xy;
    float seed = hash(g);
    float u = g.x * 2.0 - 1.0;
    float d = pow(g.y, 1.3);
    float h = surface(u, d);

    // On arrival it runs out from the centre as one line, then opens into the surface.
    float grown = clamp(uIntro * 1.75 - abs(u) * 0.75, 0.0, 1.0);
    float drawn = smoothstep(0.0, 0.22, grown);
    grown = grown * grown * (3.0 - 2.0 * grown);
    float far = mix(0.3, d, grown);
    vec3 open = vec3(
      u * mix(13.0, 40.0, far) * uSpread,
      -4.9 - uSink * (1.0 + 5.5 * far) + h * 1.35 * grown,
      mix(9.0, -55.0, far)
    );

    // The surface lifts towards the pointer.
    vec4 flatClip = projectionMatrix * viewMatrix * vec4(open, 1.0);
    vec2 away = (flatClip.xy / flatClip.w - uPointer) * vec2(1.6, 1.0);
    float lift = exp(-dot(away, away) * 14.0) * uLift;
    open.y += lift * mix(0.7, 3.0, d);

    vec3 landed = (uDevice * vec4((g.x - 0.5) * ${SCREEN.w}, (g.y - 0.5) * ${SCREEN.h}, 0.03, 1.0)).xyz;
    float m = clamp(uMorph * 1.7 - seed * 0.45 - (1.0 - g.y) * 0.25, 0.0, 1.0);
    m = m * m * (3.0 - 2.0 * m);

    vec3 drift = vec3(hash(g + 1.7), hash(g + 4.1), hash(g + 9.3)) - 0.5;
    vec3 p = mix(open, landed, m);
    p += drift * vec3(5.0, 6.0, 7.0) * sin(3.14159 * m);
    p += (drift * vec3(16.0, 10.0, 14.0) + vec3(0.0, 3.0, 0.0)) * uOut * uOut;

    vec4 view = viewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * view;
    gl_PointSize = mix(clamp(46.0 / -view.z, 1.0, 2.6) * uPixel, uCell, m) * (1.0 - 0.5 * uOut);

    vec3 cool = mix(vec3(0.24, 0.32, 0.5), vec3(0.62, 0.71, 0.9), smoothstep(-0.6, 1.2, h));
    cool = mix(cool, mix(vec3(0.56, 0.63, 0.77), vec3(0.13, 0.2, 0.38), smoothstep(-0.6, 1.2, h)), uDay);
    vec3 gold = mix(vec3(0.95, 0.76, 0.42), vec3(0.7, 0.48, 0.13), uDay);
    vec3 tone = mix(cool, gold, clamp(smoothstep(1.2, 2.4, h) + lift * 0.8, 0.0, 1.0));
    float sx = g.x + uShift;
    vec3 screen = sx < 1.0 ? textureLod(a, vec2(sx, g.y), 0.0).rgb : textureLod(b, vec2(sx - 1.0, g.y), 0.0).rgb;
    float edge = smoothstep(0.0, 0.12, g.y) * (1.0 - smoothstep(0.7, 1.0, g.y));
    edge *= drawn;
    #ifdef LINES
      vColor = vec4(tone, 0.3 * edge * (1.0 - smoothstep(0.0, 0.14, uMorph)));
    #else
      vColor = vec4(mix(tone, screen, m), mix(0.9 * edge, 1.0, m) * (1.0 - uOut));
    #endif
  }
`;

const fieldFragment = /* glsl */ `
  uniform float uField;
  varying vec4 vColor;
  void main() { gl_FragColor = vec4(vColor.rgb, vColor.a * uField); }
`;

export async function createDisplay(
  canvas: HTMLCanvasElement,
  /** The box the display should fill; also where it can be dragged. */
  view: HTMLElement,
  /** In the order the device itself has them. */
  screens: string[],
): Promise<DisplayScene> {
  const loader = new TextureLoader();
  const textures: Texture[] = await Promise.all(screens.map((src) => loader.loadAsync(src)));
  const small = innerWidth < 800;

  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  let pixel = Math.min(devicePixelRatio, small ? 1.75 : 2);
  renderer.setPixelRatio(pixel);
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
  scene.environmentIntensity = 0.6;
  pmrem.dispose();

  const key = new DirectionalLight(0xffffff, 2.4);
  key.position.set(-4, 6, 6);
  const rim = new DirectionalLight(0xe2b968, 3.4);
  rim.position.set(6, 2, -4);
  scene.add(key, rim);

  // The solid parts build in and break up through one shared noise threshold.
  const show = { value: 0 };
  const dissolving = <T extends Material>(material: T) => {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uShow = show;
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', 'varying vec3 vLocal;\nvoid main() {\nvLocal = position;')
        .trim();
      shader.fragmentShader = shader.fragmentShader
        .replace(
          'void main() {',
          `uniform float uShow; varying vec3 vLocal;
          float h3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
          float n3(vec3 p) {
            vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
              mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
          }
          void main() {
            float grain = 0.75 * n3(vLocal * 1.3) + 0.25 * n3(vLocal * 6.0);
            float left = uShow * 1.08 - grain;
            if (left < 0.0) discard;`,
        )
        .replace(
          '#include <opaque_fragment>',
          `outgoingLight += vec3(0.8, 0.55, 0.22) * (1.0 - smoothstep(0.0, 0.03, left)) * step(uShow, 0.995);
          #include <opaque_fragment>`,
        );
    };
    return material;
  };

  // Units are centimetres: a 4.3 inch 480x272 panel is about 9.5 by 5.4.
  const rig = new Group();
  rig.rotation.x = 0.07;
  const device = new Group();
  const solid = new Group();
  const shell = dissolving(
    new MeshStandardMaterial({ color: 0x2f3542, roughness: 0.5, metalness: 0.28 }),
  );
  const body = new Mesh(
    new ExtrudeGeometry(roundedRect(11.2, 7, 0.55), {
      depth: 1,
      bevelEnabled: true,
      bevelThickness: 0.14,
      bevelSize: 0.14,
      bevelSegments: 8,
      curveSegments: 24,
    }),
    shell,
  );
  body.position.z = -1.14;
  const faceShape = new ShapeGeometry(roundedRect(10.7, 6.5, 0.38), 24);
  const face = new Mesh(
    faceShape,
    dissolving(new MeshPhysicalMaterial({ color: 0x050609, roughness: 0.22, clearcoat: 1 })),
  );
  face.position.z = 0.012;
  const glass = new Mesh(
    faceShape,
    dissolving(
      new MeshPhysicalMaterial({
        color: new Color(0x000000),
        roughness: 0.08,
        transparent: true,
        opacity: 0.1,
        clearcoat: 1,
      }),
    ),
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
    shell,
  );
  foot.rotation.x = -Math.PI / 2;
  foot.position.set(0, -4.05, -1.3);

  const pages = { a: { value: textures[0] }, b: { value: textures[1] }, uShift: { value: 0 } };
  const lit = { value: 0 };
  const screen = new Mesh(
    new PlaneGeometry(SCREEN.w, SCREEN.h),
    new ShaderMaterial({
      uniforms: { ...pages, uLit: lit },
      transparent: true,
      vertexShader: `varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      // The firmware changes page with a sideways swipe, so this does too.
      fragmentShader: `uniform sampler2D a, b; uniform float uShift, uLit; varying vec2 vUv;
        void main() {
          float x = vUv.x + uShift;
          vec2 dx = dFdx(vUv); vec2 dy = dFdy(vUv);
          vec3 c = x < 1.0 ? textureGrad(a, vec2(x, vUv.y), dx, dy).rgb
                           : textureGrad(b, vec2(x - 1.0, vUv.y), dx, dy).rgb;
          gl_FragColor = vec4(c, uLit);
        }`,
    }),
  );
  screen.position.z = 0.024;
  solid.add(body, face, screen, glass, foot);
  device.add(solid);
  rig.add(device);
  scene.add(rig);

  // One grid of points in the screen's proportions; the lines join each row.
  const [cols, rows] = small ? [128, 72] : [208, 117];
  const grid = new Float32Array(cols * rows * 3);
  const joins: number[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      grid[i * 3] = (c + 0.5) / cols;
      grid[i * 3 + 1] = (r + 0.5) / rows;
      if (c < cols - 1 && r % 2 === 0) joins.push(i, i + 1);
    }
  }
  const positions = new BufferAttribute(grid, 3);
  const pointGeometry = new BufferGeometry().setAttribute('position', positions);
  const lineGeometry = new BufferGeometry().setAttribute('position', positions).setIndex(joins);
  const uniforms = {
    ...pages,
    uTime: { value: 0 },
    uMorph: { value: 0 },
    uOut: { value: 0 },
    uField: { value: 0 },
    uSpread: { value: 1 },
    /** Keeps the surface below the text on narrow or short screens. */
    uSink: { value: 0 },
    uPixel: { value: pixel },
    uCell: { value: 4 },
    uIntro: { value: 1 },
    uDay: { value: 0 },
    uPointer: { value: new Vector2() },
    /** Strength of the lift under the pointer; it fades in and out, the position never lags. */
    uLift: { value: 0 },
    uDevice: { value: new Matrix4() },
  };
  const shared = {
    uniforms,
    vertexShader: fieldVertex,
    fragmentShader: fieldFragment,
    transparent: true,
    depthWrite: false,
  };
  const points = new Points(pointGeometry, new ShaderMaterial(shared));
  const lines = new LineSegments(
    lineGeometry,
    new ShaderMaterial({ ...shared, defines: { LINES: '' }, blending: AdditiveBlending }),
  );
  points.frustumCulled = lines.frustumCulled = false;
  scene.add(lines, points);

  const camera = new PerspectiveCamera(26, 1, 0.1, 200);
  camera.position.z = CAMERA_Z;
  const worldHeight = 2 * CAMERA_Z * Math.tan((camera.fov * Math.PI) / 360);

  let width = 0;
  let height = 0;
  const resize = () => {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    uniforms.uSpread.value = Math.min(Math.max(camera.aspect / 1.6, 0.42), 1.4);
    uniforms.uSink.value =
      innerHeight < 500 ? 1 : Math.min(Math.max((1 - camera.aspect) / 0.5, 0), 1);
  };
  const sizes = new ResizeObserver(resize);
  sizes.observe(canvas);
  resize();

  // Drag to look around; it swings back on release. Vertical swipes still scroll the page.
  const drag = { active: false, x: 0, y: 0, turn: 0, tilt: 0 };
  const dragNow = { turn: 0, tilt: 0 };
  const pointer = new Vector2();
  let hovering = false;
  const abort = new AbortController();
  const { signal } = abort;
  const soft = (v: number, max: number) => max * Math.tanh(v / max);
  addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType === 'mouse') {
        pointer.set((e.clientX / width) * 2 - 1, 1 - (e.clientY / height) * 2);
        if (!hovering) uniforms.uPointer.value.copy(pointer);
        hovering = true;
      }
      if (!drag.active) return;
      drag.turn = soft((e.clientX - drag.x) * 0.008, 1.1);
      drag.tilt = soft((e.clientY - drag.y) * 0.005, 0.4);
    },
    { signal, passive: true },
  );
  document.documentElement.addEventListener('pointerleave', () => (hovering = false), { signal });
  view.addEventListener(
    'pointerdown',
    (e) => {
      if (drag.active) return;
      Object.assign(drag, { active: true, x: e.clientX, y: e.clientY });
      view.setPointerCapture(e.pointerId);
    },
    { signal },
  );
  const release = () => Object.assign(drag, { active: false, turn: 0, tilt: 0 });
  view.addEventListener('pointerup', release, { signal });
  view.addEventListener('pointercancel', release, { signal });

  let time = 0;
  let slow = 0;
  return {
    render(state, seconds) {
      if (!width || !height) return;
      time += seconds;
      // Drop the resolution, never the motion, on devices that can't keep up.
      slow = seconds > 0.024 ? slow + 1 : Math.max(slow - 1, 0);
      if (slow > 45 && pixel > 1) {
        slow = 0;
        pixel = Math.max(pixel * 0.75, 1);
        uniforms.uPixel.value = pixel;
        renderer.setPixelRatio(pixel);
        resize();
      }
      const ease = (from: number, to: number, speed: number) =>
        from + (to - from) * (1 - Math.exp(-speed * seconds));
      dragNow.turn = ease(dragNow.turn, drag.turn, drag.active ? 40 : 5);
      dragNow.tilt = ease(dragNow.tilt, drag.tilt, drag.active ? 40 : 5);
      // Just enough smoothing to hide the mouse's own steps.
      uniforms.uPointer.value.lerp(pointer, 1 - Math.exp(-45 * seconds));
      uniforms.uLift.value = ease(uniforms.uLift.value, hovering ? 1 : 0, 6);

      // Sit the display in the middle of its box, wherever the layout puts that.
      const box = view.getBoundingClientRect();
      const unit = worldHeight / height;
      const scale = Math.min(box.height / 9.6, box.width / 12.6) * unit;
      rig.scale.setScalar(scale);
      rig.position.set(
        (box.left + box.width / 2 - width / 2) * unit,
        (height / 2 - box.top - box.height / 2) * unit,
        0,
      );
      device.rotation.set(
        0.16 - Math.sin(state.turn * Math.PI) * 0.1 + dragNow.tilt,
        -0.62 + state.turn * 1.14 + dragNow.turn,
        0,
      );
      rig.updateMatrixWorld(true);

      const page = Math.min(Math.max(state.page, 0), textures.length - 1);
      const from = Math.min(Math.floor(page), textures.length - 2);
      pages.a.value = textures[from];
      pages.b.value = textures[from + 1];
      pages.uShift.value = page - from;

      show.value = state.show;
      lit.value = Math.min(Math.max((state.show - 0.45) / 0.55, 0), 1);
      solid.visible = state.show > 0;

      uniforms.uTime.value = time;
      uniforms.uIntro.value = state.intro;
      uniforms.uDay.value = state.day;
      // Added light can't be seen on a light page.
      lines.material.blending = state.day > 0.5 ? NormalBlending : AdditiveBlending;
      uniforms.uMorph.value = state.morph;
      uniforms.uOut.value = state.out;
      uniforms.uField.value = state.field * (1 - lit.value);
      uniforms.uCell.value = ((SCREEN.w * scale) / unit / cols) * pixel * 1.05;
      uniforms.uDevice.value.copy(device.matrixWorld);
      points.visible = uniforms.uField.value > 0.002;
      lines.visible = points.visible && state.morph < 0.14;

      renderer.render(scene, camera);
    },
    dispose() {
      abort.abort();
      sizes.disconnect();
      scene.traverse((o) => {
        if (!(o instanceof Mesh || o instanceof Points || o instanceof LineSegments)) return;
        o.geometry.dispose();
        (o.material as Material).dispose();
      });
      for (const t of textures) t.dispose();
      environment.dispose();
      room.dispose();
      renderer.dispose();
    },
  };
}
