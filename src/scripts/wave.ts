// The homepage's surface of points on its own, in plain WebGL: a few kilobytes, for the pages
// that don't need the 3D display. The shape matches the one in display-scene.ts.
export interface WaveFrame {
  /** In pixels from the canvas's top: where the highest crest may reach. */
  ceiling: number;
  /** 0: drawn for a dark page. 1: for a light one. */
  day: number;
}

const vertex = /* glsl */ `
  precision highp float;
  attribute vec2 g;
  uniform float uTime, uIntro, uDay, uNear, uFar, uAmp, uLift, uPixel, uFade, uKind;
  uniform vec2 uPointer;
  varying vec4 vColor;

  void main() {
    float u = g.x * 2.0 - 1.0;
    float d = pow(g.y, 1.3);
    float h = 0.52 * sin(u * 2.9 + d * 4.2 - uTime * 0.42)
      + 0.3 * sin(u * -4.4 + d * 6.0 - uTime * 0.31 + 1.7)
      + 0.18 * sin(u * 1.4 + d * 8.6 - uTime * 0.55 + 4.0);
    float away = 21.0 + 64.0 * d;
    float rise = uIntro * uIntro * (3.0 - 2.0 * uIntro);
    vec2 p = vec2(
      u * mix(1.6, 1.08, d),
      mix(uNear * 21.0, uFar * 85.0, d) / away + h * uAmp * mix(0.25, 1.0, rise)
    );
    vec2 off = (p - uPointer) * vec2(1.6, 1.0);
    float lift = exp(-dot(off, off) * 14.0) * uLift;
    p.y += lift * uAmp * 0.65;
    // Kind 0 is an unseen sheet just under the points, so a crest hides what is behind it.
    if (uKind < 0.5) p.y -= 0.006;
    gl_Position = vec4(p, d * 1.8 - 0.9, 1.0);
    gl_PointSize = clamp(52.0 / away, 1.1, 2.6) * uPixel;

    vec3 cool = mix(vec3(0.2, 0.28, 0.5), vec3(0.8, 0.87, 1.0), smoothstep(-0.55, 0.75, h));
    cool = mix(cool, mix(vec3(0.56, 0.63, 0.77), vec3(0.13, 0.2, 0.38), smoothstep(-0.8, 0.9, h)), uDay);
    vec3 gold = mix(vec3(0.95, 0.76, 0.42), vec3(0.7, 0.48, 0.13), uDay);
    vec3 tone = mix(cool, gold, clamp(0.5 * smoothstep(0.5, 0.9, h) + lift * 0.7, 0.0, 1.0));
    float alpha = (1.0 - smoothstep(0.74, 1.0, g.y))
      * smoothstep(0.0, 0.7, uIntro * 2.0 - length(vec2(u, d - 0.35)))
      * mix(0.55, 1.0, smoothstep(-0.7, 0.45, h))
      * smoothstep(-1.0, -1.0 + uFade, p.y + 0.001);
    vColor = vec4(tone, alpha * (uKind > 1.5 ? 0.38 : 1.0));
  }
`;

const fragment = /* glsl */ `
  precision mediump float;
  varying vec4 vColor;
  void main() { gl_FragColor = vColor; }
`;

const NAMES = [
  'uTime',
  'uIntro',
  'uDay',
  'uNear',
  'uFar',
  'uAmp',
  'uLift',
  'uPixel',
  'uFade',
  'uKind',
  'uPointer',
] as const;

/** Runs until the returned function is called. Does nothing where WebGL isn't available. */
export function createWave(
  canvas: HTMLCanvasElement,
  read: () => WaveFrame,
  options: {
    still: boolean;
    /** Share of the height that fades out at the bottom. */ fade: number;
  },
): () => void {
  const gl = canvas.getContext('webgl', { alpha: true, antialias: true });
  if (!gl) return () => {};

  const program = gl.createProgram()!;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return () => {};
  gl.useProgram(program);
  const at = Object.fromEntries(NAMES.map((n) => [n, gl.getUniformLocation(program, n)])) as Record<
    (typeof NAMES)[number],
    WebGLUniformLocation | null
  >;

  const [cols, rows] = innerWidth < 800 ? [112, 64] : [208, 100];
  const grid = new Float32Array(cols * rows * 2);
  const sheet: number[] = [];
  const joins: number[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      grid[i * 2] = (c + 0.5) / cols;
      grid[i * 2 + 1] = (r + 0.5) / rows;
      if (c === cols - 1) continue;
      if (r % 2 === 0) joins.push(i, i + 1);
      if (r < rows - 1) sheet.push(i, i + 1, i + cols, i + 1, i + cols + 1, i + cols);
    }
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, grid, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(gl.getAttribLocation(program, 'g'), 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([...sheet, ...joins]), gl.STATIC_DRAW);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);

  let pixel = Math.min(devicePixelRatio, innerWidth < 800 ? 1.75 : 2);
  let width = 0;
  let height = 0;
  const resize = () => {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = Math.round(width * pixel);
    canvas.height = Math.round(height * pixel);
    gl.viewport(0, 0, canvas.width, canvas.height);
  };

  resize();

  const pointer = { x: 0, y: 0, lift: 0, over: false };
  let time = 6;
  let intro = options.still ? 1 : 0;
  let day = read().day;
  let slow = 0;

  const draw = (dt: number) => {
    if (!width || !height) return;
    const now = read();
    time += dt;
    intro = Math.min(intro + dt / 2.4, 1);
    day = dt ? day + (now.day - day) * (1 - Math.exp(-5 * dt)) : now.day;
    pointer.lift += ((pointer.over ? 1 : 0) - pointer.lift) * (1 - Math.exp(-6 * dt));

    const top = Math.min(Math.max(1 - (2 * now.ceiling) / height, -0.8), 0.6);
    const amp = Math.min((top + 1) * 0.19, 0.18);
    gl.uniform1f(at.uTime, time);
    gl.uniform1f(at.uIntro, intro);
    gl.uniform1f(at.uDay, day);
    gl.uniform1f(at.uNear, -1.08 - amp);
    gl.uniform1f(at.uFar, top - amp);
    gl.uniform1f(at.uAmp, amp);
    gl.uniform1f(at.uLift, pointer.lift);
    gl.uniform1f(at.uPixel, pixel);
    gl.uniform1f(at.uFade, Math.max(options.fade * 2, 0.0001));
    gl.uniform2f(at.uPointer, pointer.x, pointer.y);

    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.colorMask(false, false, false, false);
    gl.uniform1f(at.uKind, 0);
    gl.drawElements(gl.TRIANGLES, sheet.length, gl.UNSIGNED_SHORT, 0);
    gl.colorMask(true, true, true, true);
    gl.depthMask(false);
    gl.uniform1f(at.uKind, 2);
    // Added light can't be seen on a light page.
    const over = day > 0.5 ? gl.ONE_MINUS_SRC_ALPHA : gl.ONE;
    gl.blendFuncSeparate(gl.SRC_ALPHA, over, gl.ONE, over);
    gl.drawElements(gl.LINES, joins.length, gl.UNSIGNED_SHORT, sheet.length * 2);
    gl.uniform1f(at.uKind, 1);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.POINTS, 0, cols * rows);
  };

  let frame = 0;
  let last = 0;
  const tick = (now: number) => {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    // Drop the resolution, never the motion, on devices that can't keep up.
    slow = dt > 0.024 ? slow + 1 : Math.max(slow - 1, 0);
    if (slow > 45 && pixel > 1) {
      slow = 0;
      pixel = Math.max(pixel * 0.75, 1);
      resize();
    }
    draw(dt);
    frame = requestAnimationFrame(tick);
  };
  const play = (on: boolean) => {
    cancelAnimationFrame(frame);
    frame = 0;
    if (!on || options.still) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  };

  const abort = new AbortController();
  const { signal } = abort;
  const redraw = () => {
    if (!frame) draw(0);
  };
  const sizes = new ResizeObserver(() => {
    resize();
    redraw();
  });
  sizes.observe(canvas);
  const seen = new IntersectionObserver(([entry]) => play(entry.isIntersecting));
  seen.observe(canvas);
  addEventListener('navfolio:theme-change', redraw, { signal });
  canvas.addEventListener('webglcontextlost', () => play(false), { signal });
  addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType !== 'mouse') return;
      const box = canvas.getBoundingClientRect();
      pointer.x = ((e.clientX - box.left) / box.width) * 2 - 1;
      pointer.y = 1 - ((e.clientY - box.top) / box.height) * 2;
      pointer.over = true;
    },
    { signal, passive: true },
  );
  document.documentElement.addEventListener('pointerleave', () => (pointer.over = false), {
    signal,
  });

  return () => {
    abort.abort();
    sizes.disconnect();
    seen.disconnect();
    cancelAnimationFrame(frame);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  };
}
