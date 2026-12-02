// Raw pixels on the 1422 × 1314 render of the December 2026 CENTR Anaheim plan.
// Course geometry normalizes these coordinates against the published map crop.
export const RACE_FLOOR = [
  [319, 367], [501, 150], [1372, 150], [1372, 979], [399, 979], [399, 411],
];

export const VENUE_FLOORS = [
  [[48, 249], [298, 150], [1372, 150], [1372, 1041], [354, 1041]],
];

export const VENUE_FEATURES = [
  {
    type: "area", label: "Athlete warm-up", center: [491, 258], size: [234, 155],
    footprint: [[319, 367], [501, 150], [667, 150], [488, 367]],
  },
  {
    type: "area", label: "Finish zone", center: [1217, 391], size: [119, 190],
    footprint: [[1163, 294], [1245, 294], [1282, 334], [1282, 450], [1244, 484], [1163, 484]],
  },
  { type: "tunnel", label: "Red Bull start tunnel", center: [499.5, 357.5], size: [39, 83] },
  { type: "stage", label: "Ceremony stage", center: [637.5, 321.5], size: [58, 30], rotation: -51 },
  { type: "grandstand", label: "Grandstand", center: [1096, 284], size: [135, 20] },
  { type: "grandstand", label: "Grandstand", center: [1096, 435], size: [135, 20] },
  {
    type: "crossing", label: "Course crossing", center: [472, 535], size: [137, 22],
    footprint: [[403, 524], [540, 524], [540, 546], [403, 546]],
  },
  {
    type: "crossing", label: "Wall Balls crossing", center: [989, 267], size: [15, 21],
    footprint: [[982, 257], [997, 257], [997, 278], [982, 278]],
  },
  { type: "restroom", label: "Restrooms", center: [928, 267], size: [24, 24] },
  { type: "restroom", label: "Restrooms", center: [928, 595], size: [24, 24] },
  { type: "medical", label: "Medic zone", center: [1103, 188], size: [24, 24] },
  { type: "medical", label: "Medic zone", center: [904, 859], size: [24, 24] },
  { type: "water", label: "Water station", center: [767, 895], size: [24, 24] },
  { type: "water", label: "Water station", center: [928, 895], size: [24, 24] },
  { type: "service", label: "Red Bull Energy Station", center: [796, 895], size: [24, 24] },
  { type: "service", label: "Food court", center: [714, 355], size: [24, 24] },
  { type: "service", label: "Beverages", center: [742, 355], size: [24, 24] },
  { type: "service", label: "Food court", center: [1048, 496], size: [24, 24] },
  { type: "service", label: "Beverages", center: [1075, 496], size: [24, 24] },
  { type: "booth", label: "Factor", center: [726, 414], size: [45, 25] },
  { type: "booth", label: "InBody", center: [772, 414], size: [44, 25] },
  { type: "booth", label: "Go Brewing", center: [830, 414], size: [66, 25] },
  { type: "booth", label: "Amazfit", center: [929, 332.5], size: [25, 49] },
  { type: "booth", label: "Feed", center: [929, 374.5], size: [25, 31] },
  { type: "booth", label: "Surf", center: [929, 409], size: [25, 34] },
  { type: "booth", label: "CENTR", center: [1016.5, 560], size: [39, 25] },
  { type: "service", label: "Recovery", center: [1115.5, 560], size: [59, 25] },
  { type: "room", label: "Bag drop", center: [291.5, 534.5], size: [78, 35] },
  { type: "expo", label: "HYROX World Store", center: [337, 678.5], size: [170, 121] },
  { type: "room", label: "Changing room", center: [436, 795.5], size: [24, 24] },
  { type: "room", label: "Athlete registration", center: [300, 854], size: [79, 35], rotation: 68 },
  { type: "service", label: "Help desk", center: [322, 927], size: [24, 24], rotation: -22 },
  { type: "room", label: "Spectator check-in", center: [350, 985], size: [79, 35], rotation: 68 },
  { type: "entrance", label: "Main entrance", center: [819, 1041], size: [58, 10] },
  { type: "entrance", label: "Exit only", center: [642, 1041], size: [68, 10] },
  { type: "barrier", center: [209, 552], size: [86, 2] },
  { type: "barrier", center: [252, 442], size: [2, 149] },
  { type: "barrier", center: [879.5, 1003], size: [2, 76] },
  { type: "barrier", center: [734, 973], size: [2, 16] },
  { type: "barrier", center: [734, 1031], size: [2, 20] },
];

export const VENUE_LANDMARKS = [
  { label: "START", type: "gate", point: [499.5, 357.5], direction: [-53, 64] },
  { label: "IN", type: "gate", point: [688, 906], direction: [0, -1], span: 34 },
  { label: "OUT", type: "gate", point: [1027, 906], direction: [0, 1], span: 34 },
  { label: "WALL BALL IN", type: "gate", point: [1070, 220], direction: [0, 1], span: 30 },
  { label: "FINISH", type: "gate", point: [1191, 334], direction: [1, 0], span: 27 },
  { label: "Run course", type: "section", point: [792, 178] },
  { label: "Roxzone", type: "section", point: [842, 900] },
  { label: "Finish zone", type: "section", point: [1219, 456] },
];
