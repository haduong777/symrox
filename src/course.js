import { RACE_FLOOR, VENUE_FEATURES, VENUE_FLOORS, VENUE_LANDMARKS } from "./venue-layout.js";

const MAP = { left: 45, top: 143, width: 1330, height: 958 };
const PATH_SCALE = [MAP.width, MAP.height];
const START = [499, 357];
const START_MERGE = [476, 482];
const OUT = [1027, 936];
const IN = [688, 936];
const WALL_IN = [1070, 219];
const FINISH = [1191, 334];
const START_SPUR = [START, [474, 388], [474, 432], START_MERGE];

// Centerlines digitized from the December 2026 venue map. Track runs east along the bottom edge.
const TRACK = [
  OUT, [1281, 936], [1299, 933], [1316, 923], [1328, 908], [1334, 892],
  [1335, 881], [1335, 325], [1331, 307], [1322, 289], [1308, 275],
  [1291, 266], [1277, 262], WALL_IN, [879, 180], [866, 179], [733, 179],
  [714, 182], [696, 191], [682, 203], [530, 393], [507, 423], [489, 452],
  START_MERGE, [474, 507], [474, 884], [478, 905], [490, 922], [507, 933],
  [525, 936], IN,
];
const TRACK_LOOP = [...TRACK, OUT];

const ROX_AISLE_Y = 889;
const WALL_BALLS = [1065, 320];
const WALL_APPROACH = [WALL_IN, [1070, 244], [989, 244], [989, 310], [1002, 310], WALL_BALLS];
const FINISH_CHUTE = [WALL_BALLS, [1140, 334], FINISH];

const SKI = [556, 738];
const PUSH = [679, 696];
const PULL = [806, 666];
const ROW = [1133, 753];
const CARRY_LAP = [[1193, 851], [1193, 594.6], [1211, 594.6], [1211, 851], [1193, 851]];

function sledLengths(start, end) {
  return [start, end, start, end, start];
}

const STATIONS = [
  {
    name: "SkiErg", type: "ski", center: [550, 723], size: [292, 48], rotation: 90,
    workload: "1,000 m", defaultDuration: 235, path: [SKI],
    entry: [[566, 871], [566, 755], SKI], exit: [SKI, [533, 755], [533, 871]],
  },
  {
    name: "Sled Push", type: "sledPush", center: [657, 689], size: [112, 358],
    workload: "50 m · 4 × 12.5 m", defaultDuration: 180, distanceM: 50,
    path: sledLengths(PUSH, [679, 627.4]),
    entry: [[690, 871], [690, 709], PUSH],
    exit: [PUSH, [679, 520], [717, 520], [717, 871]],
  },
  {
    name: "Sled Pull", type: "sledPull", center: [782, 669], size: [101, 400],
    footprint: [[705, 467], [834, 467], [834, 871], [717, 871], [717, 508], [705, 508]],
    workload: "50 m · 4 × 12.5 m", defaultDuration: 225, distanceM: 50,
    path: sledLengths(PULL, [806, 597.4]),
    entry: [[821, 871], [821, 682], PULL],
    exit: [PULL, [806, 477], [717, 477], [717, 871]],
  },
  {
    name: "Burpee Broad Jumps", type: "burpee", center: [1027, 744], size: [88, 249],
    workload: "80 m", defaultDuration: 280, distanceM: 80,
    path: [[995, 851], [995, 666], [1064, 666], [1064, 851]],
    entry: [[995, 871], [995, 851]], exit: [[1064, 851], [1064, 871]],
  },
  {
    name: "Rowing", type: "row", center: [1130, 744], size: [249, 62], rotation: 90,
    workload: "1,000 m", defaultDuration: 240, path: [ROW],
    entry: [[1151, 871], [1151, 770], ROW], exit: [ROW, [1107, 770], [1107, 871]],
  },
  {
    name: "Farmers Carry", type: "carry", center: [1201, 709], size: [37, 321],
    workload: "200 m · 2 laps", defaultDuration: 125, distanceM: 200,
    path: [...CARRY_LAP, ...CARRY_LAP.slice(1)],
    entry: [[1193, 871], CARRY_LAP[0]], exit: [CARRY_LAP.at(-1), [1211, 861], [1211, 871]],
  },
  {
    name: "Sandbag Lunges", type: "lunges", center: [1278, 709], size: [62, 321],
    workload: "100 m", defaultDuration: 255, distanceM: 100,
    path: [[1258, 852], [1258, 596.2], [1295, 596.2], [1295, 852]],
    entry: [[1258, 871], [1258, 852]], exit: [[1295, 852], [1295, 871]],
  },
  {
    name: "Wall Balls", type: "wallBalls", center: [1072, 359], size: [178, 128],
    workload: "100 reps", defaultDuration: 330, path: [WALL_BALLS],
  },
];

function normalize([x, y]) {
  return [(x - MAP.left) / MAP.width, (y - MAP.top) / MAP.height];
}

function normalizeSize([width, height]) {
  return [width / MAP.width, height / MAP.height];
}

function pathLength(path) {
  let length = 0;
  for (let index = 1; index < path.length; index += 1) {
    const [x, y] = path[index];
    const [previousX, previousY] = path[index - 1];
    length += Math.hypot(x - previousX, y - previousY);
  }
  return length;
}

function trackBetween(start, end) {
  const first = TRACK.indexOf(start);
  const last = TRACK.indexOf(end);
  if (first < last) return TRACK.slice(first, last + 1);
  return [...TRACK.slice(first), ...TRACK.slice(0, last + 1)];
}

const runPaces = [285, 290, 300, 305, 310, 315, 320, 315];

const runs = runPaces.map((defaultPace, index) => {
  const first = index === 0;
  const last = index === runPaces.length - 1;
  const gate = last ? WALL_IN : IN;
  const gateLabel = last ? "WALL BALL IN" : "IN";
  const gateSightings = first ? 3 : 2;
  const approach = first
    ? [...START_SPUR, ...trackBetween(START_MERGE, gate).slice(1)]
    : trackBetween(OUT, gate);
  const lap = trackBetween(gate, gate);
  const approachLabel = first ? "Start to IN" : last ? "OUT to Wall Ball IN" : "OUT to IN";
  const parts = [
    { label: approachLabel, path: approach },
    ...Array.from({ length: gateSightings - 1 }, (_, lapIndex) => ({ label: `Lap ${lapIndex + 1}`, path: lap })),
  ];

  return {
    path: parts.flatMap(({ path }, partIndex) => partIndex === 0 ? path : path.slice(1)),
    parts,
    gateLabel,
    gateSightings,
    defaultPace,
  };
});

const nominalRunM = 8000;
const tracedRunPixels = runs.reduce((sum, run) => sum + pathLength(run.path), 0);
const metresPerPixel = nominalRunM / tracedRunPixels;

function measuredSegment(id, kind, label, path, values) {
  return {
    id,
    kind,
    label,
    path: path.map(normalize),
    pathScale: PATH_SCALE,
    distanceM: pathLength(path) * metresPerPixel,
    distanceSource: "estimated",
    ...values,
  };
}

function roxSegment(id, label, path) {
  return measuredSegment(id, "roxzone", label, path, { defaultPace: 360 });
}

export const segments = STATIONS.flatMap((station, index) => {
  const number = index + 1;
  const run = runs[index];
  const distanceM = pathLength(run.path) * metresPerPixel;
  let cumulativeDistance = 0;
  const laps = run.parts.map(({ label, path }, partIndex) => {
    const lapDistance = pathLength(path) * metresPerPixel;
    const startProgress = cumulativeDistance / distanceM;
    cumulativeDistance += lapDistance;
    return {
      label,
      distanceM: lapDistance,
      gateSighting: partIndex + 1,
      startProgress,
      endProgress: partIndex === run.parts.length - 1 ? 1 : cumulativeDistance / distanceM,
    };
  });

  const runSegment = measuredSegment(`run-${number}`, "run", `Run ${number}`, run.path, {
    number, defaultPace: run.defaultPace, gateLabel: run.gateLabel, gateSightings: run.gateSightings, laps,
  });
  const workout = {
    id: `station-${number}`,
    kind: "station",
    label: station.name,
    number,
    path: station.path.map(normalize),
    pathScale: PATH_SCALE,
    distanceM: station.distanceM ?? 0,
    distanceSource: "official",
    defaultDuration: station.defaultDuration,
    workload: station.workload,
  };

  if (!station.entry) {
    return [
      runSegment,
      roxSegment(`rox-in-${number}`, "Wall Balls approach", WALL_APPROACH),
      workout,
      roxSegment("finish-chute", "Finish chute", FINISH_CHUTE),
    ];
  }

  return [
    runSegment,
    roxSegment(`rox-in-${number}`, `Roxzone to ${station.name}`, [
      IN, [IN[0], ROX_AISLE_Y], [station.entry[0][0], ROX_AISLE_Y], ...station.entry,
    ]),
    workout,
    roxSegment(`rox-out-${number}`, `Roxzone to Run ${number + 1}`, [
      ...station.exit, [station.exit.at(-1)[0], ROX_AISLE_Y], [OUT[0], ROX_AISLE_Y], OUT,
    ]),
  ];
});

const runPath = TRACK_LOOP.map(normalize);

export const course = {
  width: MAP.width,
  height: MAP.height,
  floor: RACE_FLOOR.map(normalize),
  venueFloors: VENUE_FLOORS.map((polygon) => polygon.map(normalize)),
  venueFeatures: VENUE_FEATURES.map(({ center, size, footprint, rotation = 0, ...feature }) => ({
    ...feature,
    center: normalize(center),
    size: normalizeSize(size),
    footprint: footprint?.map(normalize),
    rotation,
  })),
  landmarks: VENUE_LANDMARKS.map(({ point, ...landmark }) => ({ ...landmark, point: normalize(point) })),
  runPath,
  runPaths: [runPath, START_SPUR.map(normalize)],
  gates: [IN, OUT, WALL_IN].map(normalize),
  transitionPaths: segments.filter((segment) => segment.kind === "roxzone").map((segment) => segment.path),
  start: normalize(START),
  finish: normalize(FINISH),
  stations: STATIONS.map((station, index) => ({
    id: `station-${index + 1}`,
    name: station.name,
    type: station.type,
    center: normalize(station.center),
    size: normalizeSize(station.size),
    rotation: station.rotation ?? 0,
    footprint: station.footprint?.map(normalize),
  })),
  zones: [
    { type: "roxzone", points: [[501, 871], [1311, 871], [1305, 891], [1296, 902], [1285, 906], [532, 906], [517, 901], [506, 889]].map(normalize) },
  ],
};

const totalRoxzoneM = segments.reduce((sum, segment) => sum + (segment.kind === "roxzone" ? segment.distanceM : 0), 0);
const totalStationM = STATIONS.reduce((sum, station) => sum + (station.distanceM ?? 0), 0);

export const distanceModel = {
  metresPerPixel,
  lapM: pathLength(TRACK_LOOP) * metresPerPixel,
  totalRunM: nominalRunM,
  totalRoxzoneM,
  totalStationM,
  totalCourseM: nominalRunM + totalRoxzoneM + totalStationM,
};
