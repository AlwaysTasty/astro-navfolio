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

const helix = (): Surface[] => {
  const [long, radius, wire] = [2.5, 0.52, 0.06];
  const turn = (v: number) => (v - 0.5) * TAU * 1.5;
  const strand = (phase: number): Surface => ({
    size: [0.42, 5.4],
    at: (u, v) => {
      const a = turn(v) + phase;
      const r = radius + wire * cos(u * TAU);
      return [r * cos(a), (v - 0.5) * long + wire * sin(u * TAU), r * sin(a)];
    },
  });
  const gap = PI * 0.82;
  const rungs = Array.from({ length: 18 }, (_, i): Surface => {
    const v = (i + 0.5) / 18;
    const [a, b] = [turn(v), turn(v) + gap];
    return {
      size: [0.96, 0.05],
      gold: true,
      at: (u, w) => [
        radius * (cos(a) + (cos(b) - cos(a)) * u),
        (v - 0.5) * long + (w - 0.5) * 0.05,
        radius * (sin(a) + (sin(b) - sin(a)) * u),
      ],
    };
  });
  return [strand(0), strand(gap), ...rungs];
};

const cup = (): Surface[] => {
  // Radius at each height, from the foot to the rim.
  const outline = [
    [0, -1],
    [0.5, -1],
    [0.48, -0.86],
    [0.2, -0.76],
    [0.1, -0.6],
    [0.1, -0.36],
    [0.3, -0.22],
    [0.54, 0.02],
    [0.66, 0.36],
    [0.7, 0.95],
  ];
  const lengths = outline
    .slice(1)
    .map(([r, y], i) => Math.hypot(r - outline[i][0], y - outline[i][1]));
  const total = lengths.reduce((a, b) => a + b);
  const wall = (v: number) => {
    let left = v * total;
    let i = 0;
    while (i < lengths.length - 1 && left > lengths[i]) left -= lengths[i++];
    const t = Math.min(left / lengths[i], 1);
    const [[r0, y0], [r1, y1]] = [outline[i], outline[i + 1]];
    return [r0 + (r1 - r0) * t, y0 + (y1 - y0) * t];
  };
  const handle = (side: number): Surface => ({
    size: [0.36, 1.3],
    gold: true,
    at: (u, v) => {
      const a = v * PI;
      const out = 1 + 0.13 * cos(u * TAU);
      return [
        side * (0.62 + 0.44 * sin(a) * out),
        0.44 + 0.34 * cos(a) * out,
        0.055 * sin(u * TAU),
      ];
    },
  });
  return [
    {
      size: [2.7, total],
      at: (u, v) => {
        const [r, y] = wall(v);
        return [r * cos(u * TAU), y, r * sin(u * TAU)];
      },
    },
    handle(-1),
    handle(1),
  ];
};

const objects = { book, skyline, helix, cup };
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
