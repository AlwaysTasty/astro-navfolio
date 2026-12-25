// Objects the homepage's points build beside its sections, as evenly spaced dots on a few simple
// surfaces. Each fits a sphere of about radius 1.2. Add one by adding its surfaces to `objects`.
type Spot = [x: number, y: number, z: number];

interface Surface {
  /** Its real width and height, which decide how many dots it gets. */
  size: [w: number, h: number];
  /** Where a dot goes, from 0 to 1 across and up. */
  at(u: number, v: number): Spot;
  gold?: boolean;
}

const { PI, sin, cos, abs, sqrt } = Math;
const TAU = PI * 2;

const book = (): Surface[] => {
  const leaf = (x: number) => 0.3 * sin(PI * abs(x) ** 0.55);
  return [
    { size: [2.3, 1.5], at: (u, v) => [(u * 2 - 1) * 1.15, leaf(u * 2 - 1), (v - 0.5) * 1.5] },
    // The thickness of the pages, along the near edge.
    {
      size: [2.3, 0.16],
      at: (u, v) => [(u * 2 - 1) * 1.15, leaf(u * 2 - 1) - 0.16 * (1 - v), 0.76],
    },
    // One page on its way over.
    {
      size: [1.05, 1.5],
      gold: true,
      at: (u, v) => {
        const lean = 1.95 - 0.75 * u;
        return [1.05 * u * cos(lean), 0.02 + 1.05 * u * sin(lean), (v - 0.5) * 1.5];
      },
    },
  ];
};

// City blocks. Only the sides that face the viewer are drawn, so they look solid.
const skyline = (): Surface[] => {
  const ground = -0.95;
  // Left edge, near edge, width, depth, height.
  const blocks = [
    [-1.1, 0.75, 0.42, 0.42, 0.55],
    [-0.5, 0.75, 0.36, 0.42, 0.95],
    [0.04, 0.75, 0.46, 0.42, 0.4],
    [0.68, 0.75, 0.38, 0.42, 0.75],
    [-1.1, 0.08, 0.38, 0.42, 1.25],
    [-0.52, 0.08, 0.44, 0.42, 1.6],
    [0.1, 0.08, 0.36, 0.42, 1.15],
    [0.64, 0.08, 0.42, 0.42, 1.9],
  ];
  return blocks.flatMap(([x, z, w, d, h]): Surface[] => [
    { size: [w, h], at: (u, v) => [x + u * w, ground + v * h, z] },
    { size: [d, h], at: (u, v) => [x, ground + v * h, z - u * d] },
    { size: [w, d], gold: true, at: (u, v) => [x + u * w, ground + h, z - v * d] },
  ]);
};

// A rising run of candlesticks under its trend, with no scale: a picture, not anyone's returns.
const chart = (): Surface[] => {
  // Bottom and top of each body.
  const bodies = [
    [-1.0, -0.72],
    [-0.86, -0.5],
    [-0.7, -0.54],
    [-0.64, -0.2],
    [-0.32, -0.04],
    [-0.34, -0.14],
    [-0.2, 0.26],
    [0.12, 0.56],
  ];
  const candles = bodies.flatMap(([low, high], i): Surface[] => {
    const [x, size, tall] = [-1.1 + i * 0.285, 0.19, high - low];
    return [
      { size: [size, tall], at: (u, v) => [x + u * size, low + v * tall, size / 2] },
      { size: [size, tall], at: (u, v) => [x + size, low + v * tall, size / 2 - u * size] },
      { size: [size, size], at: (u, v) => [x + u * size, high, size / 2 - v * size] },
      { size: [0.02, 0.1], at: (u, v) => [x + size / 2 + (u - 0.5) * 0.02, high + v * 0.1, 0] },
      { size: [0.02, 0.1], at: (u, v) => [x + size / 2 + (u - 0.5) * 0.02, low - v * 0.1, 0] },
    ];
  });
  // A flat bar from one point to another, and a head that comes to a point.
  type Flat = [x: number, y: number];
  const bar = ([x0, y0]: Flat, [x1, y1]: Flat, wide: number, tip = wide): Surface => {
    const long = Math.hypot(x1 - x0, y1 - y0);
    const [dx, dy] = [(x1 - x0) / long, (y1 - y0) / long];
    return {
      size: [(wide + tip) / 2, long],
      gold: true,
      at: (u, v) => {
        const off = (u - 0.5) * (wide + (tip - wide) * v);
        return [x0 + dx * long * v - dy * off, y0 + dy * long * v + dx * off, 0.1];
      },
    };
  };
  const trend: Flat[] = [
    [-1.12, -0.3],
    [-0.5, 0.04],
    [-0.24, -0.04],
    [0.24, 0.46],
    [0.46, 0.36],
    [0.86, 0.8],
  ];
  const up = (x: number, y: number, k: number) => [
    bar([x, y], [x, y + 0.34 * k], 0.13 * k),
    bar([x, y + 0.34 * k], [x, y + 0.64 * k], 0.38 * k, 0),
  ];
  return [
    ...candles,
    ...trend.slice(1).map((to, i) => bar(trend[i], to, 0.09)),
    bar([0.84, 0.78], [1.08, 1.05], 0.34, 0),
    ...up(-0.88, 0.2, 1),
    ...up(-0.42, 0.42, 0.75),
  ];
};

const medal = (): Surface[] => {
  const [radius, middle, thick] = [0.56, -0.42, 0.13];
  // Distance from the centre to the edge of a five-pointed star, in the direction `a`.
  const star = (a: number) => {
    const [point, dip, half] = [0.36, 0.15, PI / 5];
    const t = abs(((((a - PI / 2) % (2 * half)) + 3 * half) % (2 * half)) - half);
    return (point * dip * sin(half)) / (point * sin(t) + dip * sin(half - t));
  };
  const ring = (a: number, r: number, z: number): Spot => [r * cos(a), middle + r * sin(a), z];
  const ribbon = (side: number, from: number, to: number, gold = false): Surface => ({
    size: [0.36 * (to - from), 1.12],
    gold,
    at: (u, v) => {
      const across = from + (to - from) * u - 0.5;
      const wide = 0.2 + 0.18 * v;
      return [
        side * (0.06 + 0.5 * v) + across * wide,
        0.2 + v * 0.98,
        side * 0.05 + 0.07 * sin(v * 4 + across),
      ];
    },
  });
  return [
    {
      size: [2.6, 0.32],
      gold: true,
      at: (u, v) => {
        const a = u * TAU;
        return ring(a, star(a) + 0.03 + (radius - star(a) - 0.03) * v, thick / 2);
      },
    },
    { size: [1.5, 0.24], at: (u, v) => ring(u * TAU, star(u * TAU) * v, thick / 2 + 0.05) },
    {
      size: [TAU * radius, thick],
      gold: true,
      at: (u, v) => ring(u * TAU, radius, (v - 0.5) * thick),
    },
    // The loop that joins the medal to its ribbons.
    {
      size: [0.5, 0.05],
      gold: true,
      at: (u, v) => [0.08 * cos(u * TAU), 0.2 + 0.08 * sin(u * TAU), (v - 0.5) * 0.05],
    },
    ...[-1, 1].flatMap((side) => [
      ribbon(side, 0, 0.36),
      ribbon(side, 0.42, 0.58, true),
      ribbon(side, 0.64, 1),
    ]),
  ];
};

const objects = { book, skyline, chart, medal };
export type ObjectName = keyof typeof objects;

/**
 * Where each of `count` points goes: x, y, z, and 0 for unused, 1 for plain or 2 for gold.
 * Only a quarter of them are used, or an object this small would be a solid block.
 */
export function placeObject(name: ObjectName, count: number): Float32Array {
  const surfaces = objects[name]();
  const used = Math.floor(count / 4);
  const area = surfaces.reduce((sum, { size: [w, h] }) => sum + w * h, 0);
  const grids = (step: number) =>
    surfaces.map(({ size }) => size.map((s) => Math.max(Math.round(s / step), 2)));
  let step = sqrt(area / used);
  while (grids(step).reduce((sum, [w, h]) => sum + w * h, 0) > used) step *= 1.01;

  const spots = new Float32Array(count * 4);
  let n = 0;
  grids(step).forEach(([w, h], s) => {
    const { at, gold } = surfaces[s];
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        spots.set([...at(i / (w - 1), j / (h - 1)), gold ? 2 : 1], n);
        n += 16;
      }
    }
  });
  // The rest travel along with a neighbour, unseen.
  for (let i = 0; i < count; i++) {
    if (i % 4) spots.copyWithin(i * 4, (i - (i % 4)) * 4, (i - (i % 4)) * 4 + 3);
  }
  return spots;
}
