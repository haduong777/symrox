const VERSION = 1;
const ANAHEIM_2026_REVISION = 1;
const KM_PER_MILE = 1.609344;
const MAX_SECONDS = 3600;
const DEFAULTS = 0;
const UNIFORM = 1;
const SPARSE = 2;
const INDIVIDUAL = 3;
const MILE_DISPLAY = 0x40;
const HAS_DISTANCES = 0x80;

// Revision 1 fixes both the field order and the default values for existing links.
const runIds = numberedIds('run');
const stationIds = numberedIds('station');
const roxzoneIds = Array.from({ length: 8 }, (_, index) => {
  const station = index + 1;
  return ['rox-in-' + station, station === 8 ? 'finish-chute' : 'rox-out-' + station];
}).flat();
const groups = [
  { ids: runIds, defaults: [285, 290, 300, 305, 310, 315, 320, 315], pace: true },
  { ids: roxzoneIds, defaults: Array(16).fill(360), pace: true },
  { ids: stationIds, defaults: [235, 180, 225, 280, 240, 125, 255, 330], pace: false },
];
const paceIds = new Set(groups.flatMap(({ ids }) => ids));
const distanceIds = ['full-lap', ...runIds, ...roxzoneIds];
const knownDistances = new Set(distanceIds);
const distanceMaskWidth = Math.ceil(distanceIds.length / 8);
const maxBytes = 3 + paceIds.size * 9 + distanceMaskWidth + distanceIds.length * 3;
const maxPayloadLength = Math.ceil(maxBytes * 4 / 3);

function numberedIds(prefix) {
  return Array.from({ length: 8 }, (_, index) => prefix + '-' + (index + 1));
}

function encodeVarint(value) {
  const bytes = [];
  while (value >= 128) {
    bytes.push((value & 127) | 128);
    value >>>= 7;
  }
  bytes.push(value);
  return bytes;
}

function readByte(reader) {
  if (reader.offset === reader.bytes.length) throw new Error('The shared plan is incomplete.');
  return reader.bytes[reader.offset++];
}

function readVarint(reader) {
  let value = 0;
  for (let shift = 0; shift <= 14; shift += 7) {
    const byte = readByte(reader);
    value |= (byte & 127) << shift;
    if (byte < 128) {
      if (shift && byte === 0) throw new Error('The shared plan has an invalid number.');
      return value;
    }
  }
  throw new Error('The shared plan has an invalid number.');
}

function encodeMask(mask, width) {
  return Array.from({ length: width }, (_, index) => (mask >>> (index * 8)) & 255);
}

function readMask(reader, slots, width) {
  let mask = 0;
  for (let index = 0; index < width; index += 1) {
    mask |= readByte(reader) << (index * 8);
  }
  if (!mask || mask >>> slots) throw new Error('The shared plan has an invalid field mask.');
  return mask;
}

function validateSeconds(value) {
  if (!Number.isFinite(value) || value <= 0 || value > MAX_SECONDS) {
    throw new Error('Pace and workout values must be positive and at most 60 minutes.');
  }
  return value;
}

function encodeSeconds(value, pace) {
  if (Number.isInteger(value)) return encodeVarint(pace ? value * 2 : value);
  const mileSeconds = Math.round(value * KM_PER_MILE);
  if (pace && mileSeconds > 0 && mileSeconds / KM_PER_MILE === value) {
    return encodeVarint(mileSeconds * 2 + 1);
  }

  // Zero is reserved for a Float64 when neither integer representation is exact.
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setFloat64(0, value, true);
  return [0, ...bytes];
}

function readSeconds(reader, pace) {
  const code = readVarint(reader);
  if (code === 0) {
    const length = 8;
    if (reader.offset + length > reader.bytes.length) throw new Error('The shared plan is incomplete.');
    const view = new DataView(reader.bytes.buffer, reader.bytes.byteOffset + reader.offset, length);
    reader.offset += length;
    return validateSeconds(view.getFloat64(0, true));
  }

  if (!pace) return validateSeconds(code);
  const wholeSeconds = code >>> 1;
  return validateSeconds(code & 1 ? wholeSeconds / KM_PER_MILE : wholeSeconds);
}

function encodeGroup(paces, { ids, defaults, pace }) {
  const values = ids.map((id, index) => Object.hasOwn(paces, id) ? validateSeconds(paces[id]) : defaults[index]);
  let mask = 0;
  for (let index = 0; index < values.length; index += 1) {
    if (values[index] !== defaults[index]) mask |= 1 << index;
  }
  if (!mask) return { mode: DEFAULTS, bytes: [] };
  if (values.every((value) => value === values[0])) {
    return { mode: UNIFORM, bytes: encodeSeconds(values[0], pace) };
  }

  const encoded = values.map((value) => encodeSeconds(value, pace));
  const individual = encoded.flat();
  const sparse = [
    ...encodeMask(mask, Math.ceil(ids.length / 8)),
    ...encoded.flatMap((bytes, index) => mask & (1 << index) ? bytes : []),
  ];
  return sparse.length < individual.length
    ? { mode: SPARSE, bytes: sparse }
    : { mode: INDIVIDUAL, bytes: individual };
}

function decodeGroup(reader, { ids, defaults, pace }, mode, paces) {
  if (mode === DEFAULTS) return;
  const uniform = mode === UNIFORM ? readSeconds(reader, pace) : null;
  const mask = mode === SPARSE
    ? readMask(reader, ids.length, Math.ceil(ids.length / 8))
    : (1 << ids.length) - 1;
  for (let index = 0; index < ids.length; index += 1) {
    if (!(mask & (1 << index))) continue;
    const value = uniform ?? readSeconds(reader, pace);
    if (value !== defaults[index]) paces[ids[index]] = value;
  }
}

function validateDistance(decimetres, id) {
  const min = id === 'full-lap' ? 10 : 1;
  const max = id === 'full-lap' ? 50000 : 250000;
  if (!Number.isInteger(decimetres) || decimetres < min || decimetres > max) {
    throw new Error('The shared plan has an invalid measured distance.');
  }
  return decimetres;
}

function encodeDistances(distances) {
  let mask = 0;
  const bytes = [];
  for (const [index, id] of distanceIds.entries()) {
    if (!Object.hasOwn(distances, id)) continue;
    const distance = distances[id];
    if (!Number.isFinite(distance)) throw new Error('The shared plan has an invalid measured distance.');
    mask |= 1 << index;
    bytes.push(...encodeVarint(validateDistance(Math.round(distance * 10), id)));
  }
  return mask ? [...encodeMask(mask, distanceMaskWidth), ...bytes] : [];
}

function decodeDistances(reader) {
  const distances = {};
  const mask = readMask(reader, distanceIds.length, distanceMaskWidth);
  for (const [index, id] of distanceIds.entries()) {
    if (mask & (1 << index)) distances[id] = validateDistance(readVarint(reader), id) / 10;
  }
  return distances;
}

function validateFields(record, knownFields) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    throw new Error('The shared plan must contain valid settings.');
  }
  if (Object.keys(record).some((id) => !knownFields.has(id))) {
    throw new Error('The shared plan contains a field from another course.');
  }
}

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Encodes the current plan as an unpadded Base64URL payload. */
export function encodePlan({ paces = {}, distances = {}, paceUnit = 'km' } = {}) {
  validateFields(paces, paceIds);
  validateFields(distances, knownDistances);
  if (paceUnit !== 'km' && paceUnit !== 'mi') throw new Error('The shared plan has an invalid pace unit.');

  const encodedGroups = groups.map((group) => encodeGroup(paces, group));
  const encodedDistances = encodeDistances(distances);
  let flags = paceUnit === 'mi' ? MILE_DISPLAY : 0;
  if (encodedDistances.length) flags |= HAS_DISTANCES;
  for (const [index, { mode }] of encodedGroups.entries()) flags |= mode << (index * 2);

  return base64url([VERSION, ANAHEIM_2026_REVISION, flags, ...encodedGroups.flatMap(({ bytes }) => bytes), ...encodedDistances]);
}

/** Decodes a plan, throwing if the payload is invalid or for an unsupported revision. */
export function decodePlan(payload) {
  if (typeof payload !== 'string' || payload.length < 4 || payload.length > maxPayloadLength || !/^[A-Za-z0-9_-]+$/.test(payload)) {
    throw new Error('The shared plan has an invalid format.');
  }

  let bytes;
  try {
    bytes = Uint8Array.from(atob(payload.replace(/-/g, '+').replace(/_/g, '/')), (character) => character.charCodeAt(0));
  } catch {
    throw new Error('The shared plan has an invalid format.');
  }
  if (base64url(bytes) !== payload) throw new Error('The shared plan has an invalid format.');

  const reader = { bytes, offset: 0 };
  if (readByte(reader) !== VERSION) throw new Error('This shared plan uses an unsupported version.');
  if (readByte(reader) !== ANAHEIM_2026_REVISION) throw new Error('This shared plan is for a different course revision.');
  const flags = readByte(reader);
  const paces = {};
  for (const [index, group] of groups.entries()) {
    decodeGroup(reader, group, (flags >>> (index * 2)) & 3, paces);
  }
  const distances = flags & HAS_DISTANCES ? decodeDistances(reader) : {};
  if (reader.offset !== bytes.length) throw new Error('The shared plan has unexpected data.');
  return { paces, distances, paceUnit: flags & MILE_DISPLAY ? 'mi' : 'km' };
}
