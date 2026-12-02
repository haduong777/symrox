import assert from 'node:assert/strict';
import test from 'node:test';

import { course, distanceModel, segments } from '../src/course.js';

const running = segments.filter((segment) => segment.kind === 'run');

test('every 2026 race phase connects from the start tunnel to the finish', () => {
  assert.equal(running.length, 8);
  assert.equal(segments.filter((segment) => segment.kind === 'station').length, 8);
  assert.equal(segments.filter((segment) => segment.kind === 'roxzone').length, 16);
  assert.deepEqual(segments[0].path[0], course.start);
  assert.deepEqual(segments.at(-1).path.at(-1), course.finish);

  for (let index = 1; index < segments.length; index += 1) {
    assert.deepEqual(segments[index - 1].path.at(-1), segments[index].path[0]);
  }
});

test('the Standard route exits on the assigned gate encounter for each run', () => {
  const [entry, exit, wallEntry] = course.gates;
  for (const run of running) {
    const gate = run.number === 8 ? wallEntry : entry;
    const gateSightings = run.number === 1 ? 3 : 2;
    const encounters = run.path.filter(([x, y]) => x === gate[0] && y === gate[1]);

    assert.deepEqual(run.path.at(-1), gate);
    if (run.number > 1) assert.deepEqual(run.path[0], exit);
    assert.equal(run.gateLabel, run.number === 8 ? 'WALL BALL IN' : 'IN');
    assert.equal(run.gateSightings, gateSightings);
    assert.equal(encounters.length, gateSightings);
    assert.deepEqual(run.laps.map(({ gateSighting }) => gateSighting), run.number === 1 ? [1, 2, 3] : [1, 2]);
    assert.equal(run.laps.at(-1).endProgress, 1);
    for (const lap of run.laps.slice(1)) assert.ok(Math.abs(lap.distanceM - distanceModel.lapM) < 0.01);
    assert.ok(Math.abs(run.laps.reduce((total, lap) => total + lap.distanceM, 0) - run.distanceM) < 0.01);
  }

  // Regular IN lies before OUT on the running straight. Reaching it from OUT requires almost a full lap.
  for (const run of running.slice(1, -1)) {
    assert.ok(run.laps[0].distanceM > distanceModel.lapM * 0.8);
    assert.ok(run.laps[0].distanceM < distanceModel.lapM);
  }
  assert.ok(running.at(-1).laps[0].distanceM < distanceModel.lapM / 2);
});

test('map tracing calibrates the eight runs to 8 km and tracks Roxzone meters separately', () => {
  const total = running.reduce((metres, run) => metres + run.distanceM, 0);
  const roxzone = segments.filter((segment) => segment.kind === 'roxzone');
  const roxzoneTotal = roxzone.reduce((metres, segment) => metres + segment.distanceM, 0);
  assert.equal(distanceModel.totalRunM, 8000);
  assert.ok(Math.abs(total - distanceModel.totalRunM) < 0.01);
  assert.equal(roxzoneTotal, distanceModel.totalRoxzoneM);
  assert.ok(roxzone.every((segment) => segment.distanceSource === 'estimated'));
});
