// The desk display's real board, simplified: a 4.3 inch panel on a blue carrier, with a small
// ESP32 board, connectors and ribbon cables behind it. Units are centimetres; z = 0 is the glass.
import {
  BoxGeometry,
  BufferAttribute,
  CanvasTexture,
  CatmullRomCurve3,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Path,
  PlaneGeometry,
  type Shape,
  ShapeGeometry,
  SRGBColorSpace,
  Vector3,
} from 'three';

type Wrap = <T extends Material>(material: T) => T;
type Box = [x0: number, y0: number, x1: number, y1: number];

export const BOARD = { w: 12.3, h: 6.83 };
const PANEL_BACK = -0.32;
const THICK = 0.16;

// The back is laid out in the pixels of a straight-on photo of it.
const PHOTO = { x: 265, y: 515, w: 1432, h: 795 };
const CM = BOARD.w / PHOTO.w;
const X = (px: number) => (px - PHOTO.x - PHOTO.w / 2) * CM;
const Y = (px: number) => -(px - PHOTO.y - PHOTO.h / 2) * CM;

const INK = '#e6edf5';
const PAD = '#c9b37a';

const sheet = (
  w: number,
  h: number,
  scale: number,
  draw: (c: CanvasRenderingContext2D) => void,
) => {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const c = canvas.getContext('2d')!;
  c.scale(scale, scale);
  draw(c);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
};

const label = (
  c: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  turn = 0,
  align: CanvasTextAlign = 'left',
) => {
  c.save();
  c.translate(x, y);
  c.rotate(turn);
  c.font = `${size}px Arial, sans-serif`;
  c.textAlign = align;
  c.textBaseline = 'middle';
  c.fillStyle = INK;
  c.fillText(text, 0, 0);
  c.restore();
};

const line = (c: CanvasRenderingContext2D, points: [number, number][]) => {
  c.beginPath();
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.stroke();
};

const ring = (c: CanvasRenderingContext2D, x: number, y: number, r: number) => {
  c.fillStyle = PAD;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#10131a';
  c.beginPath();
  c.arc(x, y, r * 0.55, 0, Math.PI * 2);
  c.fill();
};

const solder = (c: CanvasRenderingContext2D, w: number, h: number) => {
  c.fillStyle = '#0a3163';
  c.fillRect(0, 0, w, h);
};

const RESISTORS = [1058, 1084, 1110, 1136, 1163, 1189, 1215, 1240];

const drawBack = (c: CanvasRenderingContext2D) => {
  solder(c, PHOTO.w, PHOTO.h);
  c.translate(-PHOTO.x, -PHOTO.y);

  // Copper under the solder mask: a data bus from the panel connector to the edge header...
  c.strokeStyle = '#1b5396';
  c.lineWidth = 3;
  for (let i = 0; i < 17; i++) {
    const x = 1092 - i * 13;
    const top = 790 - i * 9;
    const y = 1130 - i * 29;
    const bend = 1500 - i * 9;
    line(c, [
      [x, 812],
      [x, top],
      [bend - Math.abs(y - top), top],
      [bend, y],
      [1640, y],
    ]);
  }
  // ...and shorter runs between the smaller parts.
  for (let i = 0; i < 7; i++) {
    line(c, [
      [330, 1000 + i * 9],
      [470 + i * 6, 1000 + i * 9],
      [560 + i * 6, 1090 + i * 9],
      [760, 1090 + i * 9],
    ]);
    line(c, [
      [1284 + i * 8, 1025],
      [1284 + i * 8, 985 - i * 7],
      [1340 + i * 9, 930 - i * 7],
    ]);
    line(c, [
      [615 + i * 5, 735],
      [615 + i * 5, 700 - i * 6],
      [650 + i * 5, 665 - i * 6],
      [720, 665 - i * 6],
    ]);
  }
  for (const y of [1068, 1082, 1096]) {
    line(c, [
      [1120, y],
      [1270, y],
    ]);
  }
  c.fillStyle = '#3b74b3';
  for (const [x, y] of [
    [472, 1216],
    [732, 842],
    [1290, 872],
    [1165, 870],
    [1125, 1000],
    [1410, 1100],
    [900, 1290],
    [1190, 760],
    [430, 1150],
    [1235, 1180],
    [1480, 1060],
    [1330, 930],
  ]) {
    c.beginPath();
    c.arc(x, y, 5, 0, Math.PI * 2);
    c.fill();
  }

  // Silkscreen.
  label(c, '4.3 inch   480 x 272', 357, 606, 30);
  label(c, 'LCD interface mode select', 725, 565, 22);
  c.strokeStyle = INK;
  c.lineWidth = 2;
  const columns = [725, 763, 802, 841, 880, 936, 1032, 1280];
  const table = [
    ['41h', 'IM2', 'IM1', 'IM0', 'SPI4W', 'I/F', 'Data pin'],
    ['X', '0', '0', '1', '0', '3LINE_SPI', 'SDA:In/Out'],
    ['X', '0', '0', '1', '1', '4LINE_SPI', 'SDA:In/Out'],
    ['X', '0', '1', '0', '0', 'Dual_SPI', 'SDA:In/Out DC:In'],
    ['X', '0', '1', '1', '0', 'QSPI', 'SDA:In/Out DC:In DB0:In DB1:In'],
    ['0x01', '0', '0', '0', '0', 'MCU_8BIT', 'DB7-DB0'],
    ['0x03', '0', '0', '0', '0', 'MCU_16BIT', 'DB15-DB0'],
  ];
  table.forEach((row, r) => {
    const y = 578 + r * 24;
    row.forEach((cell, i) => {
      c.strokeRect(columns[i], y, columns[i + 1] - columns[i], 24);
      label(c, cell, columns[i] + 4, y + 13, i > 4 ? 15 : 14);
    });
  });

  // The edge header, printed upside down like the real one.
  c.strokeRect(1525, 650, 167, 496);
  const pins = [
    ['CLK', 'CS'],
    ['NC', 'PEN'],
    ['MOSI', 'MISO'],
    ['NC', 'GND'],
    ['GND', 'VDD'],
    ['VDD', 'BL'],
    ['GND', 'DB15'],
    ['DB14', 'DB13'],
    ['DB12', 'DB11'],
    ['DB10', 'DB9'],
    ['DB8', 'DB7'],
    ['DB6', 'DB5'],
    ['DB4', 'DB3'],
    ['DB2', 'DB1'],
    ['DB0', 'RST'],
    ['RD', 'WR'],
    ['RS', 'CS'],
  ];
  pins.forEach(([inner, outer], i) => {
    const y = 667 + i * 29;
    ring(c, 1646, y, 10);
    ring(c, 1675, y, 10);
    label(c, inner, 1622, y, 15, Math.PI);
    label(c, outer, 1573, y, 15, Math.PI);
  });

  const pads = (x: number, y: number) => {
    c.strokeStyle = INK;
    c.lineWidth = 1.5;
    c.strokeRect(x - 23, y - 12, 46, 24);
    c.fillStyle = '#cfd3d6';
    c.fillRect(x - 20, y - 9, 14, 18);
    c.fillRect(x + 6, y - 9, 14, 18);
  };
  RESISTORS.forEach((y, i) => {
    pads(785, y);
    label(c, `R${9 - i}`, 732, y, 18);
    label(c, String((i + 1) % 2), 820, y, 18);
  });
  [1175, 1202, 1228].forEach((y, i) => {
    pads(1353, y);
    pads(1427, y);
    label(c, ['R1', 'C2', 'C1'][i], 1302, y, 18);
    label(c, ['R15', 'R11', 'R12'][i], 1457, y, 18);
  });
  label(c, 'Q1', 1462, 1142, 18);
  label(c, 'J1', 1145, 854, 18);
  label(c, 'J2', 692, 772, 18);
  label(c, '40', 872, 796, 18);
  label(c, '1', 1105, 796, 18);
  label(c, '6     1', 608, 714, 18);
  label(c, 'TE', 1241, 891, 16);
  c.fillStyle = '#dfe3e6';
  c.beginPath();
  c.arc(1251, 863, 12, 0, Math.PI * 2);
  c.fill();

  // An unfitted chip: only its outline and pads.
  c.strokeStyle = INK;
  c.strokeRect(1274, 1044, 64, 54);
  label(c, 'U1', 1351, 1052, 16, Math.PI / 2, 'center');
  c.fillStyle = '#cfd3d6';
  for (let i = 0; i < 8; i++) {
    c.fillRect(1278 + i * 7.6, 1023, 4, 16);
    c.fillRect(1278 + i * 7.6, 1100, 4, 16);
  }
};

// Seen from the front, only the two ends of the carrier show beside the glass.
const drawFront = (c: CanvasRenderingContext2D) => {
  solder(c, PHOTO.w, PHOTO.h);
  c.strokeStyle = INK;
  c.lineWidth = 2;
  line(c, [
    [102, 0],
    [102, PHOTO.h],
  ]);
  line(c, [
    [PHOTO.w - 102, 0],
    [PHOTO.w - 102, PHOTO.h],
  ]);
  for (let i = 0; i < 17; i++) {
    ring(c, 28, 165 + i * 29, 10);
    ring(c, 57, 165 + i * 29, 10);
  }
  c.strokeRect(PHOTO.w - 84, 272, 62, 262);
  ['VDD', 'BL', 'RST', 'DC', 'SDA', 'MISO', 'PEN', 'CS'].forEach((name, i) =>
    label(c, name, PHOTO.w - 92, 289 + i * 29, 11, Math.PI / 2, 'center'),
  );
};

const drawController = (c: CanvasRenderingContext2D) => {
  c.fillStyle = '#113f8a';
  c.fillRect(0, 0, 410, 257);
  c.strokeStyle = '#2a62b0';
  c.lineWidth = 2;
  for (let i = 0; i < 8; i++) {
    line(c, [
      [20, 20 + i * 30],
      [60 + i * 4, 20 + i * 30],
      [110 + i * 6, 70 + i * 18],
      [200, 70 + i * 18],
    ]);
  }
  ['IO15', 'IO25', 'IO33', 'IO32', 'IO35', 'IO04'].forEach((name, i) => {
    ring(c, 125 + i * 25, 22, 10);
    label(c, name, 125 + i * 25, 55, 15, -Math.PI / 2, 'center');
  });
  label(c, 'ESP32', 146, 118, 25);
  label(c, 'EN', 82, 122, 15);
  label(c, 'BOOT', 70, 212, 15);
};

const drawLabel = (c: CanvasRenderingContext2D) => {
  c.fillStyle = '#101114';
  c.fillRect(0, 0, 220, 240);
  c.strokeStyle = INK;
  c.lineWidth = 2;
  c.strokeRect(6, 6, 208, 228);
  label(c, 'ESP32', 18, 36, 34);
};

/** A flat cable: `width` wide at each end, following a path of [y, z] points. */
const ribbon = (x: number, from: number, to: number, path: [number, number][]) => {
  const steps = 60;
  const curve = new CatmullRomCurve3(path.map(([y, z]) => new Vector3(0, y, z)));
  const geometry = new PlaneGeometry(1, 1, 1, steps);
  const p = geometry.attributes.position as BufferAttribute;
  for (let i = 0; i <= steps; i++) {
    const at = curve.getPointAt(i / steps);
    // Wider past the shoulder, two thirds of the way down.
    const width = i / steps < 0.6 ? from : to;
    p.setXYZ(i * 2, x - width / 2, at.y, at.z);
    p.setXYZ(i * 2 + 1, x + width / 2, at.y, at.z);
  }
  geometry.computeVertexNormals();
  return geometry;
};

const drawRibbon = (traces: number, dark: number) => (c: CanvasRenderingContext2D) => {
  const g = c.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#c98a2c');
  g.addColorStop(0.45, '#97591a');
  g.addColorStop(1, '#4f2a10');
  c.fillStyle = g;
  c.fillRect(0, 0, 256, 512);
  c.strokeStyle = 'rgba(255, 205, 120, 0.38)';
  c.lineWidth = 128 / traces;
  for (let i = 0; i < traces; i++) {
    const x = ((i + 0.5) * 256) / traces;
    line(c, [
      [x, 0],
      [x, 512],
    ]);
  }
  c.fillStyle = '#141416';
  c.fillRect(0, 512 * dark, 256, 512);
};

/** `outline` draws a rounded rectangle; `wrap` prepares each material to build in. */
export const createBoard = (
  wrap: Wrap,
  outline: (w: number, h: number, r: number) => Shape,
  small: boolean,
) => {
  const scale = small ? 1 : 1.9;
  const maps = {
    back: sheet(PHOTO.w, PHOTO.h, scale, drawBack),
    front: sheet(PHOTO.w, PHOTO.h, scale, drawFront),
    controller: sheet(410, 257, 2, drawController),
    label: sheet(220, 240, 1.5, drawLabel),
    lcd: sheet(256, 512, 1, drawRibbon(40, 2)),
    touch: sheet(256, 512, 1, drawRibbon(9, 0.62)),
  };
  const paint = (color: number, roughness = 0.55, metalness = 0) =>
    wrap(new MeshStandardMaterial({ color, roughness, metalness }));
  const print = (map: CanvasTexture, more = {}) =>
    wrap(new MeshStandardMaterial({ map, roughness: 0.42, metalness: 0.05, ...more }));
  const black = paint(0x15161a, 0.5);
  const silver = paint(0xc4c8cc, 0.32, 0.85);
  const gold = paint(0xd3b063, 0.3, 0.9);
  const white = paint(0xcfccc2, 0.6);
  const tan = paint(0x9a7a55, 0.6);
  const edge = paint(0x082447, 0.6);

  const root = new Group();

  // Carrier, with its four mounting holes.
  const shape = outline(BOARD.w, BOARD.h, 0.06);
  for (const [x, y] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ]) {
    shape.holes.push(new Path().absarc(x * 5.83, y * 3.08, 0.16, 0, Math.PI * 2, true));
  }
  const carrier = new Mesh(new ExtrudeGeometry(shape, { depth: THICK, bevelEnabled: false }), edge);
  carrier.position.z = PANEL_BACK - THICK;
  const skin = new ShapeGeometry(shape, 24);
  const p = skin.attributes.position;
  const uv = skin.attributes.uv as BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    uv.setXY(i, p.getX(i) / BOARD.w + 0.5, p.getY(i) / BOARD.h + 0.5);
  }
  const front = new Mesh(skin, print(maps.front));
  front.position.z = PANEL_BACK + 0.006;

  // The panel's metal tray.
  const tray = new Mesh(new BoxGeometry(10.5, 6.7, 0.3), silver);
  tray.position.z = PANEL_BACK / 2 - 0.005;
  root.add(carrier, front, tray);

  // Everything behind: x runs left to right as seen from the back, z towards that viewer.
  const back = new Group();
  back.rotation.y = Math.PI;
  back.position.z = PANEL_BACK - THICK;
  const backSkin = new Mesh(skin, print(maps.back));
  backSkin.position.z = 0.006;
  back.add(backSkin);
  root.add(back);

  const block = ([x0, y0, x1, y1]: Box, z0: number, z1: number, material: Material) => {
    const mesh = new Mesh(new BoxGeometry((x1 - x0) * CM, (y1 - y0) * CM, z1 - z0), material);
    mesh.position.set(X((x0 + x1) / 2), Y((y0 + y1) / 2), (z0 + z1) / 2);
    back.add(mesh);
    return mesh;
  };
  const face = ([x0, y0, x1, y1]: Box, z: number, material: Material) => {
    const mesh = new Mesh(new PlaneGeometry((x1 - x0) * CM, (y1 - y0) * CM), material);
    mesh.position.set(X((x0 + x1) / 2), Y((y0 + y1) / 2), z);
    back.add(mesh);
  };
  const copies: InstancedMesh[] = [];
  const many = (
    geometry: BoxGeometry | ConeGeometry,
    material: Material,
    at: [number, number, number][],
    parent: Group = back,
  ) => {
    const mesh = new InstancedMesh(geometry, material, at.length);
    const m = new Matrix4();
    at.forEach(([x, y, z], i) => mesh.setMatrixAt(i, m.makeTranslation(x, y, z)));
    mesh.frustumCulled = false;
    copies.push(mesh);
    parent.add(mesh);
  };

  // The ESP32 board stands off on its header, with the module on its underside.
  block([370, 717, 590, 960], 0.42, 0.7, silver);
  face([374, 721, 586, 956], 0.705, print(maps.label));
  block([290, 788, 700, 1045], 0.72, 0.84, edge);
  face([290, 788, 700, 1045], 0.846, print(maps.controller));
  block([240, 790, 322, 1045], 0, 1.05, black);
  const rows = Array.from({ length: 8 }, (_, i) => 806 + i * 32);
  many(
    new BoxGeometry(0.07, 0.07, 0.16),
    gold,
    rows.flatMap((y): [number, number, number][] => [
      [X(258), Y(y), 1.08],
      [X(288), Y(y), 1.08],
    ]),
  );
  many(
    new BoxGeometry(0.26, 0.07, 0.05),
    silver,
    rows.map((y) => [X(330), Y(y), 0.88]),
  );
  // Regulator, USB serial chip and its legs, buttons, capacitors.
  block([622, 806, 664, 880], 0.85, 1.02, black);
  block([664, 822, 690, 864], 0.85, 0.92, silver);
  block([497, 946, 540, 988], 0.85, 0.94, black);
  many(
    new BoxGeometry(0.03, 0.09, 0.03),
    silver,
    Array.from({ length: 12 }, (_, i) => [X(501 + (i % 6) * 7), Y(i < 6 ? 942 : 992), 0.865]),
  );
  for (const y of [938, 978]) {
    block([370, y - 17, 416, y + 17], 0.85, 0.98, silver);
    const cap = new Mesh(new CylinderGeometry(0.09, 0.09, 0.08, 20), black);
    cap.rotation.x = Math.PI / 2;
    cap.position.set(X(393), Y(y), 1.01);
    back.add(cap);
  }
  many(new BoxGeometry(0.2, 0.12, 0.1), tan, [
    [X(577), Y(826), 0.9],
    [X(577), Y(846), 0.9],
    [X(577), Y(866), 0.9],
    [X(610), Y(895), 0.9],
    [X(674), Y(895), 0.9],
    [X(517), Y(936), 0.9],
    [X(481), Y(1010), 0.9],
  ]);
  // USB-C: a flattened tube, open towards the middle of the board.
  const tube = outline(0.9, 0.32, 0.155);
  tube.holes.push(new Path(outline(0.8, 0.22, 0.105).getPoints(12).reverse()));
  const usb = new Mesh(new ExtrudeGeometry(tube, { depth: 0.8, bevelEnabled: false }), silver);
  usb.rotation.set(Math.PI / 2, Math.PI / 2, 0, 'YXZ');
  usb.rotation.set(0, Math.PI / 2, 0);
  usb.rotateZ(Math.PI / 2);
  usb.position.set(X(602), Y(973), 1.01);
  back.add(usb);
  block([608, 945, 682, 1001], 0.99, 1.03, black);

  // Panel connector with its forty contacts, and the small touch connector.
  block([862, 838, 1108, 885], 0, 0.2, white);
  block([838, 828, 862, 890], 0, 0.17, silver);
  block([1108, 828, 1130, 890], 0, 0.17, silver);
  many(
    new BoxGeometry(0.022, 0.24, 0.03),
    silver,
    Array.from({ length: 40 }, (_, i) => [X(869 + i * 5.95), Y(823), 0.03]),
  );
  block([590, 754, 672, 790], 0, 0.2, white);
  many(
    new BoxGeometry(0.03, 0.18, 0.03),
    silver,
    Array.from({ length: 6 }, (_, i) => [X(616 + i * 6), Y(745), 0.03]),
  );

  // Ribbon cables, folding round the bottom edge to the panel.
  const fold: [number, number][] = [
    [-3.36, 0.06],
    [-3.53, -0.02],
    [-3.55, -0.2],
    [-3.38, -0.3],
  ];
  const cable = { side: DoubleSide, roughness: 0.3 };
  back.add(
    new Mesh(
      ribbon(X(988), 2.12, 2.36, [
        [Y(882), 0.13],
        [-0.35, 0.42],
        [-1.3, 0.3],
        [-2.5, 0.07],
        ...fold,
      ]),
      print(maps.lcd, cable),
    ),
    new Mesh(
      ribbon(X(628), 1.34, 1.36, [[Y(800), 0.12], [0, 0.2], [-1.2, 0.12], [-2.4, 0.08], ...fold]),
      print(maps.touch, cable),
    ),
  );
  block([595, 1115, 670, 1190], 0.09, 0.2, black);

  // Resistors that are fitted, a transistor, and loose passives.
  const fitted = [1058, 1136, 1189, 1215].map((y): [number, number] => [785, y]);
  fitted.push([1353, 1175], [1427, 1175], [1427, 1202], [1427, 1228]);
  many(
    new BoxGeometry(0.32, 0.15, 0.07),
    silver,
    fitted.map(([x, y]) => [X(x), Y(y), 0.04]),
  );
  many(
    new BoxGeometry(0.2, 0.155, 0.08),
    black,
    fitted.map(([x, y]) => [X(x), Y(y), 0.045]),
  );
  block([1412, 1132, 1442, 1156], 0.01, 0.1, black);

  // The header's solder joints come through to the front.
  const joint = new ConeGeometry(0.07, 0.13, 10);
  joint.rotateX(Math.PI / 2);
  many(
    joint,
    silver,
    rows.flatMap((_, i): [number, number, number][] => [
      [BOARD.w / 2 - 0.34, 0.95 - i * 0.249, PANEL_BACK + 0.06],
      [BOARD.w / 2 - 0.59, 0.95 - i * 0.249, PANEL_BACK + 0.06],
    ]),
    root,
  );

  return {
    root,
    dispose() {
      for (const map of Object.values(maps)) map.dispose();
      for (const mesh of copies) mesh.dispose();
    },
  };
};
