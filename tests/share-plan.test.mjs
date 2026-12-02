import assert from 'node:assert/strict';
import test from 'node:test';

import { segments } from '../src/course.js';
import { decodePlan, encodePlan } from '../src/share-plan.js';
import { buildTimeline } from '../src/simulation.js';

const header = (payload) => Buffer.from(payload, 'base64url')[2];
const pack = (...bytes) => Buffer.from(bytes).toString('base64url');
const mile = (seconds) => seconds / 1.609344;

test('the default revision is compact and matches the course forecast', () => {
  const payload = encodePlan();
  assert.equal(payload.length, 4);
  assert.equal(header(payload), 0);
  assert.deepEqual(decodePlan(payload), { paces: {}, distances: {}, paceUnit: 'km' });

  const paces = Object.fromEntries(segments.map(({ id, defaultPace, defaultDuration }) => [id, defaultPace ?? defaultDuration]));
  assert.equal(encodePlan({ paces }), payload);
  const defaultMile = decodePlan(encodePlan({ paceUnit: 'mi' }));
  assert.equal(defaultMile.paceUnit, 'mi');
  assert.equal(buildTimeline(segments, defaultMile.paces).totalDuration, buildTimeline(segments).totalDuration);
});

test('mixed kilometre, mile and fractional settings round-trip without rounding', () => {
  const plan = {
    paces: {
      'run-1': mile(480),
      'run-4': 312,
      'run-8': 300.032,
      'rox-in-1': mile(600),
      'rox-out-1': 401,
      'rox-in-8': mile(499),
      'finish-chute': 390,
      'station-1': 250,
      'station-8': 357.125,
    },
    distances: { 'full-lap': 532.4, 'run-8': 745.2, 'rox-out-1': 79.8, 'finish-chute': 18.9 },
    paceUnit: 'mi',
  };
  const payload = encodePlan(plan);
  assert.match(payload, /^[A-Za-z0-9_-]+$/);
  assert.deepEqual(decodePlan(payload), plan);
  assert.equal(buildTimeline(segments, decodePlan(payload).paces).totalDuration, buildTimeline(segments, plan.paces).totalDuration);
});

test('default, uniform, sparse and individual modes are selected per group', () => {
  const runs = segments.filter(({ kind }) => kind === 'run');
  const roxzone = segments.filter(({ kind }) => kind === 'roxzone');
  const stations = segments.filter(({ kind }) => kind === 'station');
  const paces = {
    ...Object.fromEntries(runs.map(({ id }) => [id, mile(578)])),
    ...Object.fromEntries(roxzone.map(({ id }, index) => [id, 400 + index])),
    [stations.at(-1).id]: 322,
  };

  const payload = encodePlan({ paces });
  assert.equal(header(payload) & 0x3f, 0b10_11_01);
  assert.deepEqual(decodePlan(payload).paces, paces);

  const uniform = encodePlan({ paces: Object.fromEntries(runs.map(({ id }) => [id, 333])) });
  const individual = encodePlan({ paces: Object.fromEntries(runs.map(({ id }, index) => [id, 333 + index])) });
  assert.equal(uniform.length, 7);
  assert.ok(uniform.length < individual.length);

  const nearUniform = encodePlan({
    paces: Object.fromEntries(runs.map(({ id }, index) => [id, index === 0 ? 333.01 : 333])),
  });
  assert.equal(header(nearUniform) & 3, 3);
  assert.notEqual(decodePlan(nearUniform).paces['run-1'], decodePlan(nearUniform).paces['run-2']);
});

test('all distance slots and the maximum-size plan decode in fixed course order', () => {
  const distances = { 'full-lap': 5000 };
  const paces = {};
  for (const [index, segment] of segments.entries()) {
    paces[segment.id] = 100.001 + index;
    if (segment.kind !== 'station') distances[segment.id] = 25000 - index / 10;
  }
  const plan = { paces, distances, paceUnit: 'km' };
  const payload = encodePlan(plan);

  assert.equal(payload.length, 494);
  assert.deepEqual(decodePlan(payload), plan);
  assert.equal(encodePlan(decodePlan(payload)), payload);
});

test('malformed or unsupported shared payloads are rejected', () => {
  const payload = encodePlan({ paces: { 'run-1': 390 } });
  const examples = [
    null,
    '',
    'A',
    'AQEA=',
    'A'.repeat(495),
    pack(2, 1, 0), // Unsupported format version.
    pack(1, 2, 0), // Unsupported course revision.
    pack(1, 1, 0, 0), // Trailing byte.
    pack(1, 1, 2, 0), // Empty sparse mask.
    pack(1, 1, 1, 128, 0), // Redundant varint.
    pack(1, 1, 1, 255, 255, 255), // Varint exceeds three bytes.
    pack(1, 1, 1, 0), // Missing Float64.
    pack(1, 1, 1, 1), // Zero seconds in mile encoding.
    pack(1, 1, 128, 0, 0, 0, 2), // Unknown distance mask bit.
    pack(1, 1, 128, 1, 0, 0, 0, 0), // Invalid measured lap.
    payload.slice(0, -2),
  ];
  for (const example of examples) assert.throws(() => decodePlan(example), Error);
});

test('unknown fields and unsupported plan values cannot be encoded', () => {
  assert.throws(() => encodePlan({ paces: { 'run-9': 300 } }), /another course/);
  assert.throws(() => encodePlan({ paces: { 'run-1': -60 } }), /positive/);
  assert.throws(() => encodePlan({ distances: { 'station-1': 80 } }), /another course/);
  assert.throws(() => encodePlan({ distances: { 'full-lap': 0.5 } }), /invalid measured distance/);
  assert.throws(() => encodePlan({ paceUnit: 'm' }), /invalid pace unit/);
});
