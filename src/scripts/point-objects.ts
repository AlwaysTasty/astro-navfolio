// Objects the homepage's points build beside its sections: dots on simple surfaces, with denser
// lines along the edges. Each also has an unseen solid, so near parts hide what is behind them.
// Add one by describing its parts and listing it in `objects`; it is centred and scaled to fit.
type Spot = [x: number, y: number, z: number];

interface Part {
  /** Where a dot goes, from 0 to 1 across and up. */
  at(u: number, v: number): Spot;
  /** Its real width and height, which decide how many dots it gets. A line has no height. */
  size: [w: number, h: number];
  /** How strong the dots are, 0 to 1. */
  ink?: number;
  gold?: boolean;
  /** Share of the dots that are lit windows. */
  lit?: number;
  /** Space between dots across and up, against the usual 1. */
  gaps?: [across: number, up: number];
  /** Pieces the unseen solid needs to follow a curve; 0 for none. */
  bend?: [across: number, up: number] | 0;
}

const { PI, sin, cos, abs, sqrt, hypot } = Math;
const TAU = PI * 2;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const noise = (n: number) => abs((sin(n * 127.1) * 43758.5453) % 1);

const curve = (length: number, at: (t: number) => Spot, more: Partial<Part> = {}): Part => ({
  size: [length, 0],
  at: (u) => at(u),
  ...more,
});
const line = (a: Spot, b: Spot, more?: Partial<Part>) =>
  curve(
    hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]),
    (t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)],
    more,
  );
/** A flat four-sided face: bottom left, bottom right, top right, top left. */
const face = (a: Spot, b: Spot, c: Spot, d: Spot, more?: Partial<Part>): Part => {
  const between = (p: Spot, q: Spot, t: number) => p.map((n, i) => mix(n, q[i], t)) as Spot;
  const long = (p: Spot, q: Spot) => hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
  return {
    size: [(long(a, b) + long(d, c)) / 2, (long(a, d) + long(b, c)) / 2],
    at: (u, v) => between(between(a, b, u), between(d, c, u), v),
    ...more,
  };
};
/** An upright block with its edges drawn; only the sides that can be seen. */
const block = (
  corners: [x: number, z: number][],
  low: number,
  high: number | ((x: number, z: number) => number),
  { taper = 1, side = {}, roof = {}, edge = {} }: BlockStyle = {},
): Part[] => {
  const n = corners.length;
  const mx = corners.reduce((s, c) => s + c[0], 0) / n;
  const mz = corners.reduce((s, c) => s + c[1], 0) / n;
  const top = corners.map(([x, z]): Spot => {
    const [tx, tz] = [mx + (x - mx) * taper, mz + (z - mz) * taper];
    return [tx, typeof high === 'number' ? high : high(tx, tz), tz];
  });
  const foot = corners.map(([x, z]): Spot => [x, low, z]);
  const parts: Part[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    parts.push(line(top[i], top[j], edge));
    // Corners run anticlockwise seen from above, so this points outwards.
    const out: Spot = [-(foot[j][2] - foot[i][2]), 0, foot[j][0] - foot[i][0]];
    if (out[2] < 0.001 && abs(out[0]) < 0.001) continue;
    if (out[2] + abs(out[0]) * 0.6 < 0) continue;
    parts.push(
      face(foot[i], foot[j], top[j], top[i], side),
      line(foot[i], top[i], edge),
      line(foot[j], top[j], edge),
    );
  }
  for (let i = 1; i < n - 1; i += 2) {
    parts.push(face(top[0], top[i], top[i + 1], top[(i + 2) % n], roof));
  }
  return parts;
};
interface BlockStyle {
  taper?: number;
  side?: Partial<Part>;
  roof?: Partial<Part>;
  edge?: Partial<Part>;
}
/** The corners of a rectangle, for `block`. */
const plan = (x: number, z: number, w: number, d: number, turn = 0): [number, number][] =>
  [
    [-1, 1],
    [1, 1],
    [1, -1],
    [-1, -1],
  ].map(([i, j]) => {
    const [px, pz] = [(i * w) / 2, (j * d) / 2];
    return [x + px * cos(turn) + pz * sin(turn), z - px * sin(turn) + pz * cos(turn)];
  });

// An open book with a quill at the end of a written line.
const book = (): Part[] => {
  const [half, deep] = [1.15, 0.78];
  const leaf = (x: number) => 0.27 * sin(PI * (abs(x) / half) ** 0.55);
  const parts: Part[] = [
    {
      size: [2 * half, 2 * deep],
      ink: 0.2,
      bend: [40, 1],
      at: (u, v) => [mix(-half, half, u), leaf(mix(-half, half, u)), mix(deep, -deep, v)],
    },
    {
      size: [2 * half, 0.15],
      ink: 0.6,
      gaps: [0.8, 1.1],
      bend: [40, 1],
      at: (u, v) => {
        const x = mix(-half, half, u);
        return [x, leaf(x) - 0.15 * (1 - v), deep];
      },
    },
    curve(0.95 * 2 * half, (t) => [mix(-half, half, t), leaf(mix(-half, half, t)), -deep]),
    curve(2 * half, (t) => [mix(-half, half, t), leaf(mix(-half, half, t)), deep]),
    curve(2 * half, (t) => {
      const x = mix(-half, half, t);
      return [x, leaf(x) - 0.16, deep];
    }),
    line([0, 0, deep], [0, 0, -deep]),
  ];
  for (const s of [-1, 1]) {
    parts.push(
      line([s * half, 0, deep], [s * half, 0, -deep]),
      line([s * half, -0.16, deep], [s * half, -0.16, -deep]),
      face(
        [s * half, -0.15, deep],
        [s * half, -0.15, -deep],
        [s * half, 0, -deep],
        [s * half, 0, deep],
        {
          ink: 0.6,
          gaps: [0.8, 1.1],
        },
      ),
    );
    // Lines of text, the last one of each paragraph cut short.
    for (let i = 0; i < 11; i++) {
      const z = -0.62 + i * 0.115;
      if (s > 0 && i > 6) break;
      const from = s < 0 ? -1.03 : 0.14;
      const to = from + 0.89 * (i % 5 === 4 ? 0.45 : 0.9 + 0.1 * noise(i + s));
      parts.push(
        curve(to - from, (t) => [mix(from, to, t), leaf(mix(from, to, t)) + 0.01, z], {
          ink: 0.75,
          gaps: [1.5, 1],
        }),
      );
    }
  }
  // Handwriting, up to the nib.
  const nib: Spot = [0.66, leaf(0.66) + 0.02, 0.32];
  parts.push(
    curve(
      0.9,
      (t) => {
        const x = mix(0.16, nib[0], t) + 0.03 * sin(t * 46);
        return [
          x,
          leaf(x) + 0.015,
          nib[2] + (0.03 + 0.02 * sin(t * 17)) * cos(t * 46) * (1 - t ** 6),
        ];
      },
      { gold: true, gaps: [0.8, 1] },
    ),
  );
  // The quill leans back and curves; `along` runs from the nib to the tip.
  const shaft = (t: number): Spot => [
    nib[0] + 0.62 * t + 0.14 * t * t,
    nib[1] + 1.42 * t - 0.22 * t * t,
    nib[2] - 0.38 * t,
  ];
  const vane = (side: number, reach: number): Part => ({
    size: [1.25, reach],
    gold: true,
    ink: 0.8,
    gaps: [0.95, 0.55],
    bend: 0,
    at: (u, v) => {
      // Barbs sweep towards the tip, with a few splits along the edge.
      const split = u > 0.3 && [0.38, 0.62, 0.8].some((s) => abs(u - s) < 0.014) ? 0.55 : 1;
      const wide = reach * sin(PI * Math.min(u * 0.93 + 0.07, 1)) ** 0.6 * split * v;
      const [x, y, z] = shaft(0.2 + 0.8 * Math.min(u + wide * 0.42 * (1 - u), 1));
      return [x + side * wide * 0.88, y - side * wide * 0.46, z + wide * 0.12];
    },
  });
  parts.push(
    curve(1.5, shaft, { gold: true, gaps: [0.6, 1] }),
    curve(0.3, (t) => shaft(t * 0.2).map((n, i) => n + (i ? 0 : 0.014)) as Spot, { gold: true }),
    vane(1, 0.2),
    vane(-1, 0.26),
  );
  return parts;
};

// Singapore across Marina Bay: the towers of Raffles Place, Marina Bay Sands under its SkyPark,
// the lotus of the ArtScience Museum, the Flyer, and the water in front.
const skyline = (): Part[] => {
  const glass: BlockStyle = { side: { ink: 0.5, lit: 0.1 }, roof: { ink: 0.3 } };
  const floors: BlockStyle = {
    side: { ink: 0.6, lit: 0.07, gaps: [0.7, 1.7] },
    roof: { ink: 0.3 },
  };
  const fins: BlockStyle = {
    side: { ink: 0.55, lit: 0.07, gaps: [1.7, 0.7] },
    roof: { ink: 0.3 },
  };
  const slope =
    (x0: number, y0: number, x1: number, y1: number) =>
    (x: number): number =>
      mix(y0, y1, (x - x0) / (x1 - x0));

  const centre = [
    ...block(plan(-1.36, -0.05, 0.2, 0.2), 0, 0.82, floors),
    // Stacked, each tier turned against the last (UOB Plaza).
    ...block(plan(-1.12, -0.22, 0.24, 0.24), 0, 0.72, fins),
    ...block(plan(-1.12, -0.22, 0.2, 0.2, PI / 4), 0.72, 1.2, fins),
    ...block(plan(-1.12, -0.22, 0.17, 0.17), 1.2, 1.62, fins),
    // Three banks of windows between two piers (OCBC Centre).
    ...[0, 0.33, 0.66].flatMap((y) => block(plan(-0.9, 0.12, 0.2, 0.1), y, y + 0.27, floors)),
    ...[-1.015, -0.785].flatMap((x) => block(plan(x, 0.12, 0.035, 0.14), 0, 1.0)),
    // Narrows as it rises (Republic Plaza).
    ...block(plan(-0.7, -0.26, 0.25, 0.25), 0, 0.95, glass),
    ...block(plan(-0.7, -0.26, 0.25, 0.25), 0.95, 1.7, { ...glass, taper: 0.66 }),
    // A wedge (One Raffles Place).
    ...block(plan(-0.5, 0.02, 0.18, 0.2), 0, slope(-0.59, 1.2, -0.41, 1.44), fins),
    // Slanted roofs of the financial centre.
    ...block(plan(-0.3, -0.28, 0.18, 0.2), 0, slope(-0.39, 1.36, -0.21, 1.2), floors),
    ...block(plan(-0.11, -0.3, 0.16, 0.2), 0, slope(-0.19, 0.96, -0.03, 1.1), glass),
    // Low blocks along the river.
    ...block(plan(-1.2, 0.26, 0.24, 0.12), 0, 0.26, floors),
    ...block(plan(-0.68, 0.28, 0.2, 0.12), 0, 0.34, floors),
    ...block(plan(-0.38, 0.28, 0.24, 0.12), 0, 0.2, floors),
  ];

  const roof = 1.14;
  const front = (v: number) => 0.09 + 0.05 * (1 - v) ** 2;
  const rear = (v: number) => -0.09 - 0.24 * (1 - v) ** 2;
  const sands = [0.24, 0.53, 0.82].flatMap((x): Part[] => {
    const [l, r] = [x - 0.1, x + 0.1];
    const leg = (z: (v: number) => number, thick: number): Part => ({
      size: [thick, roof],
      ink: 0.75,
      bend: [1, 8],
      at: (u, v) => [r, v * roof, z(v) - thick * u],
    });
    return [
      {
        size: [0.2, roof],
        ink: 0.6,
        lit: 0.14,
        gaps: [0.75, 1.3],
        bend: [1, 8],
        at: (u, v) => [mix(l, r, u), v * roof, front(v)],
      },
      leg(front, 0.09),
      leg((v) => rear(v) + 0.09, 0.09),
      ...[l, r].map((e) => curve(roof, (t) => [e, t * roof, front(t)])),
      curve(roof, (t) => [r, t * roof, rear(t)]),
      curve(roof * 0.7, (t) => [r, t * roof * 0.7, front(t * 0.7) - 0.09], { ink: 0.8 }),
      line([l, 0, front(0)], [r, 0, front(0)]),
    ];
  });
  // The SkyPark: a long hull, overhanging at the near end.
  const [bow, stern] = [-0.06, 1.0];
  const beam = (u: number) => 0.13 * sqrt(Math.max(1 - abs(u * 2 - 1) ** 3.4, 0));
  const mid = (u: number) => 0.05 * sin(PI * u) - 0.02;
  const rim = (side: number, y: number) =>
    curve(stern - bow, (t) => [mix(bow, stern, t), y, mid(t) + side * beam(t)], { gold: true });
  const park: Part[] = [
    {
      size: [stern - bow, 0.24],
      gold: true,
      ink: 0.7,
      bend: [24, 1],
      at: (u, v) => [mix(bow, stern, u), roof + 0.1, mid(u) + (1 - v * 2) * beam(u)],
    },
    {
      size: [stern - bow, 0.12],
      gold: true,
      gaps: [0.8, 0.8],
      bend: [24, 3],
      at: (u, v) => {
        const a = (v * PI) / 2;
        return [mix(bow, stern, u), roof + 0.1 * sin(a), mid(u) + beam(u) * mix(0.5, 1, sin(a))];
      },
    },
    rim(1, roof + 0.1),
    rim(-1, roof + 0.1),
  ];

  // Petals of different heights around a small base.
  const lotus = Array.from({ length: 9 }, (_, i): Part[] => {
    const a = (i / 9) * TAU + 0.35;
    const tall = 0.17 + 0.09 * noise(i + 3);
    const petal = (u: number, v: number): Spot => {
      const out = 0.04 + 0.24 * sin(v * 1.4);
      const wide = (u - 0.5) * 0.19 * sin(PI * (0.12 + 0.8 * v)) ** 0.7;
      return [
        0.0 + out * cos(a) - wide * sin(a),
        0.03 + tall * v ** 1.7,
        0.46 + out * sin(a) + wide * cos(a),
      ];
    };
    return [
      { size: [0.15, 0.32], bend: [2, 5], ink: 0.9, gaps: [0.7, 0.7], at: petal },
      curve(0.15, (t) => petal(t, 1)),
    ];
  }).flat();

  // The wheel, its cabins and its legs.
  const [wx, wy, wz, wr] = [1.33, 0.52, -0.05, 0.4];
  const wheel = (a: number, r: number, z = wz): Spot => [wx + r * cos(a), wy + r * sin(a), z];
  const flyer: Part[] = [
    ...[-0.02, 0.02].map((z) => curve(TAU * wr, (t) => wheel(t * TAU, wr, wz + z))),
    curve(TAU * wr * 0.93, (t) => wheel(t * TAU, wr * 0.93), { ink: 0.6 }),
    ...Array.from({ length: 14 }, (_, i) =>
      line(wheel((i / 14) * TAU, 0.03), wheel((i / 14) * TAU, wr * 0.93), {
        ink: 0.4,
        gaps: [2, 1],
      }),
    ),
    ...Array.from({ length: 28 }, (_, i) =>
      curve(
        0.1,
        (t) => {
          const [x, y, z] = wheel((i / 28) * TAU, wr + 0.035);
          return [x + 0.014 * cos(t * TAU), y + 0.014 * sin(t * TAU), z];
        },
        { gold: true },
      ),
    ),
    ...[-0.17, 0.17].flatMap((x) => [
      line([wx, wy, wz + 0.04], [wx + x, 0, wz + 0.14]),
      line([wx, wy, wz - 0.04], [wx + x, 0, wz - 0.14], { ink: 0.6 }),
    ]),
    ...block(plan(wx, wz, 0.42, 0.2), 0, 0.07, floors),
  ];

  // Ripples, with the lights of the shore in them.
  const water = Array.from({ length: 9 }, (_, i): Part => {
    const z = 0.68 + i * 0.1;
    const reach = 1.62 - 0.05 * i;
    return curve(
      2 * reach,
      (t) => {
        const x = mix(-reach, reach, t);
        return [x + 0.05, 0.012 * sin(x * 9 + i * 2.1), z + 0.016 * sin(x * 13 + i * 1.3)];
      },
      { ink: 0.75 - 0.06 * i, gaps: [1.6 + 0.22 * i, 1], lit: 0.16 - 0.014 * i },
    );
  });
  const quay = [
    line([-1.55, 0, 0.6], [1.65, 0, 0.6], { ink: 0.9 }),
    line([-1.55, -0.03, 0.6], [1.65, -0.03, 0.6], { ink: 0.6 }),
  ];
  return [...centre, ...sands, ...park, ...lotus, ...flyer, ...quay, ...water];
};

// Candlesticks climbing in front of a price grid, and the trend above them as a solid arrow.
// It has no scale: a picture, not anyone's returns.
const chart = (): Part[] => {
  const [left, right, floor, back, near] = [-1.25, 1.25, -1, -0.3, 0.32];
  const faint = { ink: 0.34, gaps: [1.5, 1] as [number, number] };
  const parts: Part[] = [
    ...Array.from({ length: 6 }, (_, i) =>
      line([left, floor + i * 0.4, back], [right, floor + i * 0.4, back], faint),
    ),
    ...Array.from({ length: 7 }, (_, i) => {
      const x = mix(left, right, i / 6);
      return [
        line([x, floor, back], [x, floor + 2, back], faint),
        line([x, floor, back], [x, floor, near], faint),
      ];
    }).flat(),
    line([left, floor, near], [right, floor, near], { ink: 0.7 }),
    line([left, floor, 0.01], [right, floor, 0.01], faint),
  ];

  // Each candle opens where the last one closed: close, highest, lowest.
  const days = [
    [-0.7, -0.64, -0.93],
    [-0.58, -0.5, -0.76],
    [-0.67, -0.53, -0.73],
    [-0.44, -0.38, -0.72],
    [-0.27, -0.2, -0.49],
    [-0.36, -0.21, -0.43],
    [-0.13, -0.07, -0.4],
    [0.05, 0.11, -0.18],
    [-0.05, 0.12, -0.11],
    [0.22, 0.29, -0.09],
    [0.46, 0.53, 0.16],
  ];
  const [gap, wide] = [0.207, 0.13];
  days.forEach(([close, high, low], i) => {
    const open = i ? days[i - 1][0] : -0.87;
    const x = -1.07 + i * gap;
    const rising = close > open;
    const [lower, upper] = [Math.min(open, close), Math.max(open, close)];
    parts.push(
      ...block(plan(x, 0, wide, wide), lower, upper, {
        // A falling day is left hollow.
        side: rising ? { gaps: [0.45, 0.45] } : { ink: 0.16 },
        roof: rising ? { ink: 0.5, gaps: [0.45, 0.45] } : { ink: 0.16 },
        edge: { gaps: [0.8, 1] },
      }),
      line([x, upper, 0], [x, high, 0], { gaps: [0.7, 1] }),
      line([x, low, 0], [x, lower, 0], { gaps: [0.7, 1] }),
    );
  });

  // The trend is a bent bar with a head, thick enough to catch the light on top.
  const [deep, thick] = [0.09, 0.075];
  const path = (t: number) => ({
    x: mix(-1.18, 0.86, t),
    y: -0.47 + 1.1 * t ** 1.55 + 0.045 * sin(t * 12.5),
  });
  const slab = (z: (v: number) => number, y: (v: number) => number): Part => ({
    size: [2.4, 0.13],
    gold: true,
    gaps: [0.5, 0.5],
    bend: [40, 1],
    at: (u, v) => [path(u).x, path(u).y + y(v), z(v)],
  });
  parts.push(
    slab(
      () => deep,
      (v) => (v - 0.5) * thick,
    ),
    slab(
      (v) => mix(deep, -deep, v),
      () => thick / 2,
    ),
    ...[
      [thick / 2, deep],
      [-thick / 2, deep],
      [thick / 2, -deep],
    ].map(([y, z]) =>
      curve(2.4, (t) => [path(t).x, path(t).y + y, z], { gold: true, gaps: [0.7, 1] }),
    ),
  );
  /** A solid arrowhead with its base at (x, y), pointing along `turn`. */
  const head = (x: number, y: number, turn: number, k: number, d: number): Part[] => {
    const point = (along: number, across: number, z: number): Spot => [
      x + k * (along * cos(turn) - across * sin(turn)),
      y + k * (along * sin(turn) + across * cos(turn)),
      z,
    ];
    const gold = { gold: true, gaps: [0.45, 0.45] as [number, number] };
    const sharp = { gold: true, gaps: [0.7, 1] as [number, number] };
    const [a, b, tip] = [0.46, -0.46, 1.3];
    return [
      // Filled in rows that shorten towards the tip.
      ...Array.from({ length: 26 }, (_, i) => {
        const t = i / 26;
        return line(point(tip * t, b * (1 - t), d), point(tip * t, a * (1 - t), d), {
          ...gold,
          ink: 0.75,
        });
      }),
      face(point(0, b, d), point(0, a, d), point(tip, 0, d), point(tip, 0, d), {
        gold: true,
        ink: 0,
        gaps: [9, 9],
      }),
      face(point(0, a, d), point(tip, 0, d), point(tip, 0, -d), point(0, a, -d), gold),
      line(point(0, a, d), point(0, b, d), sharp),
      line(point(0, a, d), point(tip, 0, d), sharp),
      line(point(0, b, d), point(tip, 0, d), sharp),
      line(point(0, a, -d), point(tip, 0, -d), sharp),
      line(point(0, a, d), point(0, a, -d), sharp),
    ];
  };
  const [end, before] = [path(1), path(0.97)];
  parts.push(...head(end.x, end.y, Math.atan2(end.y - before.y, end.x - before.x), 0.36, 0.035));
  // Small arrows under the days the climb picks up again.
  for (const i of [3, 6, 9]) {
    const [x, y] = [-1.07 + i * gap, days[i][2] - 0.2];
    parts.push(
      ...head(x, y, PI / 2, 0.15, 0.012),
      face(
        [x - 0.02, y - 0.09, 0.03],
        [x + 0.02, y - 0.09, 0.03],
        [x + 0.02, y, 0.03],
        [x - 0.02, y, 0.03],
        {
          gold: true,
          gaps: [0.4, 0.4],
        },
      ),
    );
  }
  return parts;
};

const medal = (): Part[] => {
  const [radius, middle, thick] = [0.56, -0.42, 0.13];
  // Distance from the centre to the edge of a five-pointed star, in the direction `a`.
  const star = (a: number) => {
    const [point, dip, half] = [0.36, 0.15, PI / 5];
    const t = abs(((((a - PI / 2) % (2 * half)) + 3 * half) % (2 * half)) - half);
    return (point * dip * sin(half)) / (point * sin(t) + dip * sin(half - t));
  };
  const ring = (a: number, r: number, z: number): Spot => [r * cos(a), middle + r * sin(a), z];
  const ribbon = (side: number, from: number, to: number, more?: Partial<Part>): Part => ({
    size: [0.36 * (to - from), to > from ? 1.12 : 0],
    bend: [2, 8],
    at: (u, v) => {
      const across = mix(from, to, u) - 0.5;
      return [
        side * (0.06 + 0.5 * v) + across * (0.2 + 0.18 * v),
        0.2 + v * 0.98,
        side * 0.05 + 0.07 * sin(v * 4 + across),
      ];
    },
    ...more,
  });
  const edge = (side: number, across: number) => {
    const { at } = ribbon(side, across, across);
    return curve(1.12, (t) => at(0, t));
  };
  return [
    {
      size: [2.6, 0.32],
      gold: true,
      ink: 0.7,
      bend: [60, 1],
      at: (u, v) => ring(u * TAU, mix(star(u * TAU) + 0.03, radius, v), thick / 2),
    },
    {
      size: [1.5, 0.24],
      ink: 0.7,
      bend: [60, 1],
      at: (u, v) => ring(u * TAU, star(u * TAU) * mix(0.12, 1, v), thick / 2 + 0.05),
    },
    curve(2.6, (t) => ring(t * TAU, star(t * TAU), thick / 2 + 0.05)),
    ...[radius, radius * 0.9].map((r) =>
      curve(TAU * r, (t) => ring(t * TAU, r, thick / 2), { gold: true, gaps: [0.7, 1] }),
    ),
    {
      size: [TAU * radius, thick],
      gold: true,
      bend: [40, 1],
      at: (u, v) => ring(u * TAU, radius, (v - 0.5) * thick),
    },
    // The loop that joins the medal to its ribbons.
    ...[-0.02, 0.02].map((z) =>
      curve(0.5, (t) => [0.08 * cos(t * TAU), 0.2 + 0.08 * sin(t * TAU), z], {
        gold: true,
        gaps: [0.7, 1],
      }),
    ),
    ...[-1, 1].flatMap((side) => [
      ribbon(side, 0, 0.36, { ink: 0.6 }),
      ribbon(side, 0.42, 0.58, { gold: true }),
      ribbon(side, 0.64, 1, { ink: 0.6 }),
      edge(side, 0),
      edge(side, 1),
    ]),
  ];
};

const objects = { book, skyline, chart, medal };
export type ObjectName = keyof typeof objects;

export interface PointObject {
  /** For every point: x, y, z, and its strength, which is negative for gold and 0 for unused. */
  spots: Float32Array;
  /** The unseen solid. */
  corners: Float32Array;
  triangles: number[];
}

/** Builds an object from as many of `count` points as it has room for. */
export function buildObject(name: ObjectName, count: number): PointObject {
  const parts = objects[name]();
  const grids = (step: number) =>
    parts.map(({ size: [w, h], gaps: [across, up] = [1, 1] }) =>
      h
        ? [Math.max(Math.round(w / (step * across)), 2), Math.max(Math.round(h / (step * up)), 2)]
        : [Math.max(Math.round(w / (step * 0.55 * across)), 2), 1],
    );
  const total = (step: number) => grids(step).reduce((sum, [w, h]) => sum + w * h, 0);
  let step = 0.018;
  while (total(step) > count * 0.95) step *= 1.02;

  const dots: number[] = [];
  const corners: number[] = [];
  const triangles: number[] = [];
  grids(step).forEach(([w, h], p) => {
    const { at, size, ink = size[1] ? 0.75 : 1, gold, lit = 0, bend = [1, 1] } = parts[p];
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const shine = gold || (lit > 0 && noise(i * 7.3 + j * 3.1 + p * 1.7) < lit);
        dots.push(...at(i / (w - 1), h > 1 ? j / (h - 1) : 0), shine ? -(gold ? ink : 1) : ink);
      }
    }
    if (!size[1] || !bend) return;
    const [across, up] = bend;
    const first = corners.length / 3;
    for (let j = 0; j <= up; j++) {
      for (let i = 0; i <= across; i++) {
        corners.push(...at(i / across, j / up));
        if (i === across || j === up) continue;
        const a = first + j * (across + 1) + i;
        triangles.push(a, a + 1, a + across + 1, a + 1, a + across + 2, a + across + 1);
      }
    }
  });

  // Centre it and scale it to 2.5 wide or 2.15 high.
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < dots.length; i++) {
    if (i % 4 === 3) continue;
    low[i % 4] = Math.min(low[i % 4], dots[i]);
    high[i % 4] = Math.max(high[i % 4], dots[i]);
  }
  const scale = Math.min(2.5 / (high[0] - low[0]), 2.15 / (high[1] - low[1]));
  const fit = (n: number, axis: number) => (n - (low[axis] + high[axis]) / 2) * scale;

  // The dots are shared out evenly among the points; the rest travel with a neighbour, unseen.
  const spots = new Float32Array(count * 4);
  const used = dots.length / 4;
  for (let i = 0; i < count; i++) {
    const dot = Math.floor((i * used) / count);
    for (let axis = 0; axis < 3; axis++) spots[i * 4 + axis] = fit(dots[dot * 4 + axis], axis);
    const first = i === 0 || Math.floor(((i - 1) * used) / count) !== dot;
    if (first) spots[i * 4 + 3] = dots[dot * 4 + 3];
  }
  return { spots, corners: new Float32Array(corners.map((n, i) => fit(n, i % 3))), triangles };
}
