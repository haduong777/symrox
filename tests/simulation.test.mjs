import { deepEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import {
  PLAYBACK_SPEEDS,
  advanceElapsed,
  averagePace,
  buildTimeline,
  formatTime,
  getRaceState,
  getStationProgress,
  parseTime,
  positionAtProgress,
  tracePathAtProgress,
} from "../src/simulation.js";

test("average pace weights the distances within each pace category", () => {
  const segments = [
    { id: "short-run", kind: "run", distanceM: 1000, defaultPace: 300 },
    { id: "long-run", kind: "run", distanceM: 2000, defaultPace: 360 },
    { id: "entry", kind: "roxzone", distanceM: 100, defaultPace: 360 },
    { id: "exit", kind: "roxzone", distanceM: 300, defaultPace: 480 },
    { id: "workout", kind: "station", distanceM: 200, defaultDuration: 180 },
  ];

  const baseline = buildTimeline(segments);
  equal(averagePace(baseline, "run"), 340);
  equal(averagePace(baseline, "roxzone"), 450);

  const evenRoxzone = buildTimeline(segments, { entry: 405, exit: 405 });
  equal(averagePace(evenRoxzone, "roxzone"), 405);
  equal(averagePace(evenRoxzone, "run"), 340);
});

test("station progress clears on rewind and completes exactly at the workout boundary", () => {
  const timeline = buildTimeline([
    { id: "run", kind: "run", distanceM: 503, defaultPace: 299 },
    { id: "station-1", kind: "station", defaultDuration: 31 },
    { id: "exit", kind: "roxzone", distanceM: 80, defaultPace: 400 },
    { id: "station-2", kind: "station", defaultDuration: 40 },
  ]);
  const firstWorkout = timeline.segments[1];
  const end = timeline.totalDuration;

  deepEqual(getStationProgress(timeline, end), { "station-1": 1, "station-2": 1 });
  deepEqual(getStationProgress(timeline, firstWorkout.endTime), { "station-1": 1, "station-2": 0 });
  deepEqual(getStationProgress(timeline, firstWorkout.startTime + 15.5), { "station-1": 0.5, "station-2": 0 });
  deepEqual(getStationProgress(timeline, 0), { "station-1": 0, "station-2": 0 });
});

test("pace and workout settings use their own units and preserve route distances", () => {
  const timeline = buildTimeline([
    { id: "run", kind: "run", distanceM: 1000, defaultPace: 300, path: [[0, 0], [8, 0]] },
    { id: "entry", kind: "roxzone", distanceM: 100, defaultPace: 400, path: [[8, 0], [9, 0]] },
    { id: "wall-balls", kind: "station", distanceM: 0, defaultDuration: 180, path: [[9, 0]] },
  ], { run: 270, "wall-balls": 200 });

  deepEqual(timeline.segments.map(({ startTime, endTime }) => [startTime, endTime]), [
    [0, 270],
    [270, 310],
    [310, 510],
  ]);
  equal(timeline.totalDistance, 1100);

  const atEntry = getRaceState(timeline, 270);
  equal(atEntry.segment.id, "entry");
  equal(atEntry.progress, 0);
  deepEqual(atEntry.position, [8, 0]);

  const atStation = getRaceState(timeline, 410);
  equal(atStation.segment.id, "wall-balls");
  equal(atStation.progress, 0.5);
  equal(atStation.distance, 1100);
  deepEqual(atStation.position, [9, 0]);

  const finish = getRaceState(timeline, 600);
  equal(finish.finished, true);
  equal(finish.elapsed, 510);
  equal(finish.progress, 1);
});

test("path progress follows distance even with unequal edges and repeated points", () => {
  const path = [[0, 0], [0, 0], [2, 0], [2, 8]];

  deepEqual(positionAtProgress(path, 0.5), [2, 3]);
  deepEqual(tracePathAtProgress(path, 0.5), [...path.slice(0, 3), [2, 3]]);
  deepEqual(tracePathAtProgress(path, 0.2), path.slice(0, 3));
  deepEqual(tracePathAtProgress(path, 1), path);
  deepEqual(tracePathAtProgress(path, -1), [path[0]]);
  deepEqual(positionAtProgress([[1, 2], [1, 2]], 0.9), [1, 2]);
  equal(positionAtProgress([], 1), null);
});

test("normalized coordinates retain physical distances along both axes", () => {
  const path = [[0, 0], [1, 0], [1, 1]];
  const pathScale = [300, 100];
  const timeline = buildTimeline([{ id: "run", kind: "run", path, pathScale, distanceM: 1000 }]);

  deepEqual(positionAtProgress(path, 0.75, pathScale), [1, 0]);
  deepEqual(tracePathAtProgress(path, 0.75, pathScale), path.slice(0, 2));
  deepEqual(getRaceState(timeline, 225).position, [1, 0]);
});

test("playback rate changes do not move the athlete past the finish", () => {
  deepEqual(PLAYBACK_SPEEDS, [16, 32]);
  for (const speed of PLAYBACK_SPEEDS) equal(advanceElapsed(5, 2, speed, 100), 5 + 2 * speed);
  equal(advanceElapsed(10, 3, 32, 50), 50);
  equal(advanceElapsed(10, -1, 16, 50), 10);
  equal(advanceElapsed(5, 2, 4, 100), 37);
});

test("clock formatting and pace input agree on time units", () => {
  equal(formatTime(270.9), "4:30");
  equal(formatTime(270.9, true), "00:04:30");
  equal(formatTime(3631), "01:00:31");
  equal(parseTime(" 4:30 "), 270);
  equal(parseTime("01:00:31"), 3631);
  equal(parseTime("270"), 270);
  equal(parseTime("4:60"), null);
});
