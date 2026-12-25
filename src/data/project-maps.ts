// The systems drawn on the project pages. Every label restates the project's own text.
export interface MapPart {
  title: string;
  note?: string;
}

export interface ProjectMap {
  /** Read out in place of the moving streams. */
  summary: string;
  parts: Record<string, MapPart>;
  /** [from, to]. A link marked 'return' runs round the outside, back to an earlier part. */
  links: [from: string, to: string, kind?: 'return'][];
  returnLabel?: string;
  /** Rows of part names, as in CSS grid-template-areas; '.' is a gap. */
  wide: string[];
  phone: string[];
}

export const projectMaps: Record<string, ProjectMap> = {
  'distributed-cv-embedded-control': {
    summary:
      'PC 1 sends video to PC 2, where it is received, analysed on two paths and turned into a trajectory. The ESP32 sends the result back to PC 1 over USB.',
    parts: {
      source: { title: 'PC 1', note: 'Video source' },
      receiver: { title: 'Receiver', note: 'Raw UDP over dedicated Ethernet, zero-copy' },
      neural: { title: 'YOLOv8', note: 'TensorRT, 60 FPS' },
      colour: { title: 'HSV colour', note: 'Up to 240 FPS' },
      tracker: { title: 'Tracker', note: 'Then the trajectory generator' },
      esp: { title: 'ESP32', note: 'Commands in at 4 Mbaud, out as a USB device' },
    },
    links: [
      ['source', 'receiver'],
      ['receiver', 'neural'],
      ['receiver', 'colour'],
      ['neural', 'tracker'],
      ['colour', 'tracker'],
      ['tracker', 'esp'],
      ['esp', 'source', 'return'],
    ],
    returnLabel: 'Back to PC 1 over USB, which closes the loop',
    wide: ['source receiver neural tracker esp', 'source receiver colour tracker esp'],
    phone: ['source source', 'receiver receiver', 'neural colour', 'tracker tracker', 'esp esp'],
  },
  'spf-k9-case-logging': {
    summary:
      'Officers use the web app, which signs them in and reads and writes the records. Photos sent through a Telegram bot pass through Cloud Functions into the same storage.',
    parts: {
      web: { title: 'Web app', note: 'Officers record cases and search past ones' },
      auth: { title: 'Firebase Auth', note: 'An administrator approves each new user' },
      store: {
        title: 'Firestore and Cloud Storage',
        note: 'Case records, and files kept with their uploader and time',
      },
      bot: { title: 'Telegram bot', note: 'Officers send photos from the field' },
      functions: { title: 'Cloud Functions', note: 'Webhook, approvals and scheduled clean-up' },
    },
    links: [
      ['web', 'auth'],
      ['web', 'store'],
      ['bot', 'functions'],
      ['functions', 'store'],
    ],
    wide: ['web auth .', 'web . store', 'bot functions store'],
    phone: ['web auth', 'store store', 'bot functions'],
  },
  'custom-e-vehicle': {
    summary:
      'The battery feeds the motor controller and motor through a battery management system.',
    parts: {
      battery: { title: 'Battery', note: 'Power needs calculated for the build' },
      bms: { title: 'BMS', note: 'Battery management, on custom wiring harnesses' },
      controller: {
        title: 'Motor controller',
        note: 'Matched to the battery’s voltage thresholds',
      },
      motor: { title: 'Motor' },
    },
    links: [
      ['battery', 'bms'],
      ['bms', 'controller'],
      ['controller', 'motor'],
    ],
    wide: ['battery bms controller motor'],
    phone: ['battery', 'bms', 'controller', 'motor'],
  },
};
