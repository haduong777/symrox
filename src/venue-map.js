import { course } from './course.js';

export function mapPoint([x, y]) {
  return [x * course.width, y * course.height];
}

export function mapPath(path) {
  return path.map((point) => mapPoint(point).join(',')).join(' ');
}

const amenityIcons = {
  water: '<path d="M0-14C-4-7-10-2-10 5a10 10 0 0 0 20 0c0-7-6-12-10-19Z"/>',
  medical: '<path d="M-4-13h8v9h9v8H4v9h-8V4h-9v-8h9Z"/>',
  restroom: '<text class="map-restroom">WC</text>',
};

const gateLabelOffsets = {
  START: [-22, -43],
  IN: [0, 81],
  OUT: [0, 81],
  'WALL BALL IN': [-105, -41],
  FINISH: [51, 16],
};

function footprint({ center, size, rotation, footprint: polygon }, className) {
  if (polygon) return `<polygon class="${className}" points="${mapPath(polygon)}"/>`;
  const [x, y] = mapPoint(center);
  const [width, height] = mapPoint(size);
  return `<rect class="${className}" x="${x - width / 2}" y="${y - height / 2}" width="${width}" height="${height}" transform="rotate(${rotation} ${x} ${y})"/>`;
}

function amenity({ center, type }) {
  return `<g class="map-amenity" transform="translate(${mapPoint(center).join(' ')})">
    <rect x="-20" y="-20" width="40" height="40" rx="5"/>${amenityIcons[type]}
  </g>`;
}

function stationNumber({ center }, index) {
  return `<g class="map-station-number" transform="translate(${mapPoint(center).join(' ')})">
    <circle r="23"/><text>${index + 1}</text>
  </g>`;
}

function gate({ point, label }) {
  const [x, y] = mapPoint(point);
  const [dx, dy] = gateLabelOffsets[label];
  return `<g class="map-gate">
    <circle cx="${x}" cy="${y}" r="11"/>
    <text x="${x + dx}" y="${y + dy}">${label}</text>
  </g>`;
}

export function renderVenueMap() {
  const gates = course.landmarks.filter(({ type }) => type === 'gate');
  const amenities = course.venueFeatures.filter(({ type }) => type in amenityIcons);

  return `<svg class="venue-map" viewBox="0 0 ${course.width + 24} ${course.height}" role="img" aria-labelledby="venue-map-title">
    <title id="venue-map-title">Anaheim course schematic with live runner position</title>
    ${course.venueFloors.map((shape) => `<polygon class="map-venue-floor" points="${mapPath(shape)}"/>`).join('')}
    <polygon class="map-race-floor" points="${mapPath(course.floor)}"/>
    ${course.venueFeatures.map((feature) => footprint(feature, `map-feature map-feature--${feature.type}`)).join('')}
    ${course.zones.map(({ points }) => `<polygon class="map-roxzone" points="${mapPath(points)}"/>`).join('')}
    ${course.stations.map((station) => footprint(station, 'map-station')).join('')}
    ${course.runPaths.map((path) => `<polyline class="map-track-bed" points="${mapPath(path)}"/>`).join('')}
    ${course.runPaths.map((path) => `<polyline class="map-run-track" points="${mapPath(path)}"/>`).join('')}
    ${course.transitionPaths.map((path) => `<polyline class="map-rox-track" points="${mapPath(path)}"/>`).join('')}
    <polyline id="map-trace" class="map-trace" points=""/>
    ${course.stations.map(stationNumber).join('')}
    ${amenities.map(amenity).join('')}
    ${gates.map(gate).join('')}
    <circle id="map-runner" r="13" cx="0" cy="0"/>
  </svg>`;
}
