// One scene behind the homepage: a moving surface of points that folds up into the desk
// display's screen, after which the display itself builds in around it.
// The caller owns the clock and says how far along everything is.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Euler,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  LineSegments,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  NormalBlending,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Points,
  Quaternion,
  Scene,
  ShaderMaterial,
  Shape,
  ShapeGeometry,
  type Texture,
  TextureLoader,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
} from 'three';
import { createBoard } from './display-board';
import { buildObject, type ObjectName } from './point-objects';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export interface StageState {
  /** Overall strength of the points, 0 to 1. */
  field: number;
  /** How far the surface has faded in and swelled up on arrival. */
  intro: number;
  /** In pixels from the top of the window: where the highest crest may reach, before `drop`. */
  ceiling: number;
  /** In pixels: how far below its place the surface sits, as it scrolls with the page. */
  drop: number;
  /** In pixels from the top: the surface is gone by here. */
  floor: number;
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
  /** 0: facing the viewer. 1: turned round to show the back. */
  back: number;
  /** Which screen; a change is drawn in from the top. */
  page: number;
  /** How far the points have left all of the above to build an object. */
  gather?: number;
  /** Which object, and the boxes on the page that each one fills. */
  object?: number;
  boxes?: DOMRect[];
}

export interface DisplayScene {
  render(state: StageState, seconds: number): void;
  dispose(): void;
}

const SCREEN = { w: 9.5, h: 5.383 };
/** Seconds to redraw the whole screen. */
const REDRAW = 0.28;
/** Seconds for the points to rebuild one object as the next. */
const REBUILD = 1.1;
const CAMERA_Z = 30;
const FOV = 26;
/** Half the height of the view, per unit of distance from the camera. */
const HALF_VIEW = Math.tan((FOV * Math.PI) / 360).toFixed(6);

// A small panel is refreshed over its data bus a strip at a time, each filled from the left, with
// the old picture showing below until it is reached: here in 34 strips of 8 lines.
const screenColour = /* glsl */ `
  uniform sampler2D a, b;
  uniform float uDrawn;
  vec3 screenColour(vec3 before, vec3 after, vec2 at) {
    return floor((1.0 - at.y) * 34.0) + at.x < uDrawn * 34.0 ? after : before;
  }
`;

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
  ${screenColour}
  uniform float uTime, uMorph, uOut, uPixel, uCell, uIntro, uDay, uLift;
  uniform float uAspect, uNear, uFar, uAmp, uRaise, uFloor;
  uniform vec2 uPointer;
  uniform mat4 uDevice;
  // The objects beside the sections: one being taken apart, one being built.
  attribute vec4 s0, s1, s2, s3;
  uniform vec4 uFrom, uTo;
  uniform mat4 uFromPlace, uToPlace;
  uniform float uGather, uBuilt, uDot;
  varying vec4 vColor;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

  // Three long swells running the same way; never beyond -1 to 1.
  float swell(float u, float d) {
    return 0.52 * sin(u * 2.9 + d * 4.2 - uTime * 0.42)
      + 0.3 * sin(u * -4.4 + d * 6.0 - uTime * 0.31 + 1.7)
      + 0.18 * sin(u * 1.4 + d * 8.6 - uTime * 0.55 + 4.0);
  }

  // Points set off one after another; the nearest edge first.
  float share(float along, float seed, float edge) {
    float m = clamp(along * 1.7 - seed * 0.45 - edge * 0.25, 0.0, 1.0);
    return m * m * (3.0 - 2.0 * m);
  }

  void main() {
    vec2 g = position.xy;
    float seed = hash(g);
    float u = g.x * 2.0 - 1.0;
    float d = pow(g.y, 1.3);
    float h = swell(u, d);

    // Everything is sized in fractions of the view at each depth, so the surface always spans
    // the window from edge to edge and its highest crest stops at the line it was given.
    float z = mix(9.0, -55.0, d);
    float reach = (${CAMERA_Z}.0 - z) * ${HALF_VIEW};
    float level = mix(uNear * (${CAMERA_Z}.0 - 9.0), uFar * (${CAMERA_Z}.0 + 55.0), d) * ${HALF_VIEW};
    float rise = uIntro * uIntro * (3.0 - 2.0 * uIntro);
    vec3 open = vec3(
      u * mix(1.6, 1.08, d) * uAspect * reach,
      level + (h * uAmp * mix(0.25, 1.0, rise) + uRaise) * reach,
      z
    );
    // On arrival it fades in from the middle outwards.
    float drawn = smoothstep(0.0, 0.7, uIntro * 2.0 - length(vec2(u, d - 0.35)));

    // The surface lifts towards the pointer.
    vec2 away = (vec2(open.x / uAspect, open.y) / reach - uPointer) * vec2(1.6, 1.0);
    float lift = exp(-dot(away, away) * 14.0) * uLift;
    open.y += lift * uAmp * 0.65 * reach;

    #ifdef MASK
      // An unseen sheet just under the points, so a crest hides what is behind it. It drops
      // away as the points take off.
      open.y -= (0.006 + max(uMorph, uGather) * 12.0) * reach;
      gl_Position = projectionMatrix * viewMatrix * vec4(open, 1.0);
      return;
    #endif

    vec3 landed = (uDevice * vec4((g.x - 0.5) * ${SCREEN.w}, (g.y - 0.5) * ${SCREEN.h}, 0.03, 1.0)).xyz;
    float m = share(uMorph, seed, 1.0 - g.y);

    vec3 drift = vec3(hash(g + 1.7), hash(g + 4.1), hash(g + 9.3)) - 0.5;
    vec3 p = mix(open, landed, m);
    p += drift * vec3(5.0, 6.0, 7.0) * sin(3.14159 * m);
    p += (drift * vec3(16.0, 10.0, 14.0) + vec3(0.0, 3.0, 0.0)) * uOut * uOut;

    vec4 from = mat4(s0, s1, s2, s3) * uFrom;
    vec4 to = mat4(s0, s1, s2, s3) * uTo;
    float k = share(uBuilt, seed, 0.0);
    float gathered = share(uGather, seed, 0.0);
    vec3 fromAt = (uFromPlace * vec4(from.xyz, 1.0)).xyz;
    vec3 toAt = (uToPlace * vec4(to.xyz, 1.0)).xyz;
    p = mix(p, mix(fromAt, toAt, k), gathered);
    p += drift * vec3(2.4, 1.6, 3.0) * (sin(3.14159 * k) * gathered + sin(3.14159 * gathered));

    vec4 view = viewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * view;
    gl_PointSize = mix(clamp(52.0 / -view.z, 1.1, 2.6) * uPixel, uCell, m) * (1.0 - 0.5 * uOut);
    gl_PointSize = mix(gl_PointSize, uDot, gathered);

    vec3 cool = mix(vec3(0.2, 0.28, 0.5), vec3(0.8, 0.87, 1.0), smoothstep(-0.55, 0.75, h));
    cool = mix(cool, mix(vec3(0.56, 0.63, 0.77), vec3(0.13, 0.2, 0.38), smoothstep(-0.8, 0.9, h)), uDay);
    vec3 gold = mix(vec3(0.95, 0.76, 0.42), vec3(0.7, 0.48, 0.13), uDay);
    vec3 tone = mix(cool, gold, clamp(0.5 * smoothstep(0.5, 0.9, h) + lift * 0.7, 0.0, 1.0));
    vec3 screen = screenColour(textureLod(a, g.xy, 0.0).rgb, textureLod(b, g.xy, 0.0).rgb, g.xy);
    // Soft at the horizon, and gone before it reaches the floor (the page's contact details).
    float edge = (1.0 - smoothstep(0.74, 1.0, g.y)) * drawn;
    // Light gathers on the crests and drains from the troughs.
    edge *= mix(0.55, 1.0, smoothstep(-0.7, 0.45, h));
    edge *= smoothstep(uFloor - 0.04, uFloor + 0.2, gl_Position.y / gl_Position.w);
    #ifdef LINES
      vColor = vec4(tone, 0.38 * edge * (1.0 - smoothstep(0.0, 0.14, max(uMorph, uGather))));
    #else
      vColor = vec4(mix(tone, screen, m), mix(edge, 1.0, m) * (1.0 - uOut));
      // Nearer dots are stronger, which is what gives an object its form.
      float near = mix(
        (fromAt.z - uFromPlace[3].z) / length(uFromPlace[0].xyz),
        (toAt.z - uToPlace[3].z) / length(uToPlace[0].xyz),
        k
      );
      near = smoothstep(-0.8, 0.8, near);
      vec3 plain = mix(mix(vec3(0.45, 0.55, 0.82), vec3(0.86, 0.91, 1.0), near), mix(vec3(0.3, 0.39, 0.6), vec3(0.09, 0.16, 0.34), near), uDay);
      vec3 built = mix(plain, gold, mix(step(from.w, -0.001), step(to.w, -0.001), k));
      float seen = mix(abs(from.w), abs(to.w), k) * mix(0.55, 1.0, near) * (1.0 - 0.4 * sin(3.14159 * k));
      vColor = mix(vColor, vec4(built, seen), gathered);
    #endif
  }
`;

const fieldFragment = /* glsl */ `
  uniform float uField;
  varying vec4 vColor;
  void main() {
    #ifdef MASK
      gl_FragColor = vec4(0.0);
    #else
      gl_FragColor = vec4(vColor.rgb, vColor.a * uField);
    #endif
  }
`;

export async function createDisplay(
  canvas: HTMLCanvasElement,
  /** The box the display should fill; also where it can be dragged. */
  view: HTMLElement,
  /** In the order the device itself has them. */
  screens: string[],
  /** Up to four, in the order the page has them. */
  objects: ObjectName[] = [],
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
  const board = createBoard(dissolving, roundedRect, small);
  const faceShape = new ShapeGeometry(roundedRect(10.6, 6.75, 0.06), 24);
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
  const pages = { a: { value: textures[0] }, b: { value: textures[0] }, uDrawn: { value: 0 } };
  const lit = { value: 0 };
  const screen = new Mesh(
    new PlaneGeometry(SCREEN.w, SCREEN.h),
    new ShaderMaterial({
      uniforms: { ...pages, uLit: lit },
      transparent: true,
      vertexShader: `varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `${screenColour}
        uniform float uLit; varying vec2 vUv;
        void main() {
          vec3 c = screenColour(texture2D(a, vUv).rgb, texture2D(b, vUv).rgb, vUv);
          gl_FragColor = vec4(c, uLit);
        }`,
    }),
  );
  screen.position.z = 0.024;
  solid.add(board.root, face, screen, glass);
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
  // Each object's solid is never seen; it only hides the dots behind it.
  const unseen = new MeshBasicMaterial({ colorWrite: false, side: DoubleSide });
  const solids = objects.map((name, i) => {
    const { spots, corners, triangles } = buildObject(name, cols * rows);
    pointGeometry.setAttribute(`s${i}`, new BufferAttribute(spots, 4));
    const solid = new Mesh(
      new BufferGeometry()
        .setAttribute('position', new BufferAttribute(corners, 3))
        .setIndex(triangles),
      unseen,
    );
    solid.matrixAutoUpdate = false;
    solid.frustumCulled = false;
    solid.visible = false;
    scene.add(solid);
    return solid;
  });
  const lineGeometry = new BufferGeometry().setAttribute('position', positions).setIndex(joins);
  const uniforms = {
    ...pages,
    uTime: { value: 0 },
    uMorph: { value: 0 },
    uOut: { value: 0 },
    uField: { value: 0 },
    uAspect: { value: 1 },
    /** Heights in clip space, -1 (bottom) to 1 (top): the near edge, the far edge, a swell. */
    uNear: { value: -1.3 },
    uFar: { value: -0.35 },
    uAmp: { value: 0.16 },
    uRaise: { value: 0 },
    uFloor: { value: -3 },
    uPixel: { value: pixel },
    uCell: { value: 4 },
    uIntro: { value: 1 },
    uDay: { value: 0 },
    uPointer: { value: new Vector2() },
    /** Strength of the lift under the pointer; it fades in and out, the position never lags. */
    uLift: { value: 0 },
    uDevice: { value: new Matrix4() },
    uGather: { value: 0 },
    uBuilt: { value: 0 },
    uDot: { value: 2 },
    uFrom: { value: new Vector4() },
    uTo: { value: new Vector4() },
    uFromPlace: { value: new Matrix4() },
    uToPlace: { value: new Matrix4() },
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
  const sheet: number[] = [];
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const i = r * cols + c;
      sheet.push(i, i + 1, i + cols, i + 1, i + cols + 1, i + cols);
    }
  }
  const mask = new Mesh(
    new BufferGeometry().setAttribute('position', positions).setIndex(sheet),
    new ShaderMaterial({
      ...shared,
      defines: { MASK: '' },
      transparent: false,
      depthWrite: true,
      colorWrite: false,
      side: DoubleSide,
    }),
  );
  mask.renderOrder = -1;
  points.frustumCulled = lines.frustumCulled = mask.frustumCulled = false;
  scene.add(mask, lines, points);

  const camera = new PerspectiveCamera(FOV, 1, 0.1, 200);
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
    uniforms.uAspect.value = camera.aspect;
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

  // Puts an object in the middle of its box, each turning in the way that shows it best.
  const place = (matrix: Matrix4, name: ObjectName, box: DOMRect, unit: number) => {
    const sway = Math.sin(time * 0.5) + uniforms.uPointer.value.x * 0.6;
    const pose = {
      book: new Euler(0.72, -0.18 + sway * 0.2, 0),
      skyline: new Euler(0.2, -0.3 + sway * 0.13, 0),
      chart: new Euler(0.2, -0.4 + sway * 0.16, 0),
      medal: new Euler(0.08, sway * 0.55, 0),
    }[name];
    matrix.compose(
      new Vector3(
        (box.left + box.width / 2 - width / 2) * unit,
        (height / 2 - box.top - box.height / 2) * unit,
        0,
      ),
      new Quaternion().setFromEuler(pose),
      new Vector3().setScalar(Math.min(box.height / 2.35, box.width / 2.7) * unit),
    );
  };

  let time = 0;
  let slow = 0;
  let from = -1;
  let to = -1;
  let built = 0;
  let page = 0;
  let next = 0;
  let drawn = 0;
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
      const scale = Math.min(box.height / 8.4, box.width / 12.4) * unit;
      rig.scale.setScalar(scale);
      rig.position.set(
        (box.left + box.width / 2 - width / 2) * unit,
        (height / 2 - box.top - box.height / 2) * unit,
        0,
      );
      device.rotation.set(
        0.16 - Math.sin(state.turn * Math.PI) * 0.1 + dragNow.tilt,
        -0.62 + state.turn * 1.14 + state.back * (Math.PI - 0.72) + dragNow.turn,
        0,
      );
      rig.updateMatrixWorld(true);

      // One redraw at a time; a quick scroll past several screens hurries through them.
      if (!state.show) page = next = state.page;
      else if (page === next) next = state.page;
      drawn = page === next ? 0 : drawn + (seconds / REDRAW) * (next === state.page ? 1 : 3);
      if (drawn >= 1) {
        page = next;
        drawn = 0;
      }
      pages.a.value = textures[page];
      pages.b.value = textures[next];
      pages.uDrawn.value = drawn;

      show.value = state.show;
      lit.value = Math.min(Math.max((state.show - 0.45) / 0.55, 0), 1);
      solid.visible = state.show > 0;

      uniforms.uTime.value = time;
      const clip = (px: number) => 1 - (2 * px) / height;
      const top = Math.min(Math.max(clip(state.ceiling), -0.66), 0.5);
      const amp = Math.min(
        (top + 1) * 0.19,
        0.18,
        (clip(state.ceiling) - clip(state.floor - state.drop)) * 0.2,
      );
      uniforms.uAmp.value = amp;
      uniforms.uFar.value = top - amp;
      uniforms.uNear.value = -1.08 - amp;
      uniforms.uRaise.value = (-2 * state.drop) / height;
      uniforms.uFloor.value = clip(state.floor);
      uniforms.uIntro.value = state.intro;
      uniforms.uDay.value = state.day;
      // Added light can't be seen on a light page.
      lines.material.blending = state.day > 0.5 ? NormalBlending : AdditiveBlending;
      uniforms.uMorph.value = state.morph;
      uniforms.uOut.value = state.out;
      uniforms.uField.value = state.field * (1 - lit.value);
      uniforms.uCell.value = ((SCREEN.w * scale) / unit / cols) * pixel * 1.05;
      uniforms.uDevice.value.copy(device.matrixWorld);

      const { gather = 0, object = 0, boxes = [] } = state;
      uniforms.uGather.value = gather;
      for (const solid of solids) solid.visible = false;
      if (gather > 0 && boxes.length) {
        // One rebuild at a time, hurrying through any that a quick scroll has already passed.
        if (from < 0 || gather < 0.05) from = to = object;
        else if (from === to) to = object;
        built = from === to ? 0 : built + (seconds / REBUILD) * (to === object ? 1 : 3);
        if (built >= 1) {
          from = to;
          built = 0;
        }
        uniforms.uBuilt.value = built;
        uniforms.uFrom.value.set(0, 0, 0, 0).setComponent(from, 1);
        uniforms.uTo.value.set(0, 0, 0, 0).setComponent(to, 1);
        uniforms.uDot.value = (small ? 1.05 : 1.35) * pixel;
        place(uniforms.uFromPlace.value, objects[from], boxes[from], unit);
        place(uniforms.uToPlace.value, objects[to], boxes[to], unit);
        // The solid comes forward into place as the last dots land, and backs away as they leave.
        const settle = (which: number, matrix: Matrix4, ready: number) => {
          const at = Math.min(ready, (gather - 0.8) / 0.2);
          solids[which].visible = at > 0;
          solids[which].matrix.copy(matrix);
          solids[which].matrix.elements[14] -= (1 - at) * 5 + 0.03;
          solids[which].matrixWorldNeedsUpdate = true;
        };
        settle(from, uniforms.uFromPlace.value, 1 - built * 4);
        if (to !== from) settle(to, uniforms.uToPlace.value, (built - 0.7) / 0.3);
      }
      points.visible = uniforms.uField.value > 0.002;
      lines.visible = points.visible && Math.max(state.morph, gather) < 0.14;
      mask.visible = lines.visible;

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
      board.dispose();
      environment.dispose();
      room.dispose();
      renderer.dispose();
    },
  };
}
