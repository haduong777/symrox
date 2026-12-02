export const PLAYBACK_SPEEDS = Object.freeze([16, 32]);

const BASE_SETTINGS = {
  run: 300,
  roxzone: 360,
  station: 180,
};
const UNIT_SCALE = [1, 1];

function isPositiveNumber(value) {
  return Number.isFinite(value) && value > 0;
}

function clamp(value, upperBound) {
  if (typeof value !== "number" || Number.isNaN(value)) return 0;
  return Math.min(upperBound, Math.max(0, value));
}

/**
 * Build an ordered timeline from route segments. Run and Roxzone settings are
 * seconds per kilometer. Station settings are seconds for the full workout.
 */
export function buildTimeline(segments, settings = {}) {
  let totalDuration = 0;
  let totalDistance = 0;

  const timedSegments = segments.map((segment) => {
    const { id, kind, defaultDuration, defaultPace } = segment;
    const isStation = kind === "station";
    const distanceM = isPositiveNumber(segment.distanceM) ? segment.distanceM : 0;
    const setting = settings[id];
    const defaultSetting = isStation ? defaultDuration : defaultPace;
    const fallback = isPositiveNumber(defaultSetting) ? defaultSetting : BASE_SETTINGS[kind];
    const value = isPositiveNumber(setting) ? setting : fallback;
    const duration = isStation ? value : (distanceM / 1000) * value;
    const startTime = totalDuration;
    const startDistance = totalDistance;

    totalDuration += duration;
    totalDistance += distanceM;

    return {
      ...segment,
      distanceM,
      value,
      duration,
      startTime,
      endTime: totalDuration,
      startDistance,
      endDistance: totalDistance,
    };
  });

  return { segments: timedSegments, totalDuration, totalDistance };
}

export function averagePace(timeline, kind) {
  let seconds = 0;
  let metres = 0;
  for (const segment of timeline.segments) {
    if (segment.kind !== kind) continue;
    seconds += segment.duration;
    metres += segment.distanceM;
  }
  return metres ? seconds * 1000 / metres : 0;
}

/** Derive completion from the playhead so replay and backward seeks rewind the markers. */
export function getStationProgress(timeline, elapsed) {
  const progress = {};
  for (const segment of timeline.segments) {
    if (segment.kind !== "station") continue;
    progress[segment.stationId ?? segment.id] = elapsed >= segment.endTime
      ? 1
      : clamp((elapsed - segment.startTime) / segment.duration, 1);
  }
  return progress;
}

function pathCursor(path, progress, [scaleX, scaleZ] = UNIT_SCALE) {
  if (!path?.length) return { position: null, completedPoints: 0 };

  const fraction = clamp(progress, 1);
  const lastIndex = path.length - 1;
  if (fraction === 0 || lastIndex === 0) return { position: path[0], completedPoints: 1 };
  if (fraction === 1) return { position: path[lastIndex], completedPoints: path.length };

  let totalLength = 0;
  const lengths = [];
  for (let index = 0; index < lastIndex; index += 1) {
    const [startX, startZ] = path[index];
    const [endX, endZ] = path[index + 1];
    const length = Math.hypot((endX - startX) * scaleX, (endZ - startZ) * scaleZ);
    lengths.push(length);
    totalLength += length;
  }

  if (totalLength === 0) return { position: path[0], completedPoints: 1 };

  let distance = fraction * totalLength;
  for (let index = 0; index < lastIndex; index += 1) {
    const length = lengths[index];
    if (length === 0 || distance > length) {
      distance -= length;
      continue;
    }

    if (distance === length) return { position: path[index + 1], completedPoints: index + 2 };

    const [startX, startZ] = path[index];
    const [endX, endZ] = path[index + 1];
    const ratio = distance / length;

    return {
      position: [startX + (endX - startX) * ratio, startZ + (endZ - startZ) * ratio],
      completedPoints: index + 1,
      betweenPoints: true,
    };
  }

  return { position: path[lastIndex], completedPoints: path.length };
}

/** Interpolate along a polyline by its traveled length, scaled to its physical aspect ratio. */
export function positionAtProgress(path, progress, pathScale) {
  return pathCursor(path, progress, pathScale).position;
}

/** Return the traveled polyline and its current endpoint. */
export function tracePathAtProgress(path, progress, pathScale) {
  if (!path?.length) return [];
  const { position, completedPoints, betweenPoints } = pathCursor(path, progress, pathScale);
  const trace = path.slice(0, completedPoints);
  if (betweenPoints) trace.push(position);
  return trace;
}

export function getRaceState(timeline, elapsedSeconds) {
  const { segments, totalDuration } = timeline;
  const elapsed = clamp(elapsedSeconds, totalDuration);
  const finished = elapsed >= totalDuration;
  const segmentIndex = finished
    ? segments.length - 1
    : segments.findIndex((segment) => elapsed < segment.endTime);
  const segment = segments[segmentIndex] ?? null;
  let progress = 0;
  if (segment) progress = finished ? 1 : clamp((elapsed - segment.startTime) / segment.duration, 1);

  return {
    elapsed,
    segment,
    segmentIndex,
    progress,
    distance: segment ? segment.startDistance + progress * segment.distanceM : 0,
    position: positionAtProgress(segment?.path, progress, segment?.pathScale),
    finished,
  };
}

/** Advance by wall clock seconds at a supported playback rate. */
export function advanceElapsed(elapsed, deltaSeconds, speed, totalDuration) {
  const rate = PLAYBACK_SPEEDS.includes(speed) ? speed : PLAYBACK_SPEEDS[0];
  const delta = clamp(deltaSeconds, totalDuration);
  return clamp(clamp(elapsed, totalDuration) + delta * rate, totalDuration);
}

/** Format seconds as M:SS or HH:MM:SS. Fractional seconds are truncated. */
export function formatTime(seconds, forceHours = false) {
  const totalSeconds = Math.floor(clamp(seconds, Number.MAX_SAFE_INTEGER));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const secondsText = String(totalSeconds % 60).padStart(2, "0");
  if (forceHours || hours > 0) {
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${secondsText}`;
  }
  return `${minutes}:${secondsText}`;
}

/** Parse a seconds count, M:SS, or H:MM:SS. Invalid values return null. */
export function parseTime(value) {
  if (typeof value !== "string") return null;
  const input = value.trim();
  if (!/^\d+(?::[0-5]?\d){0,2}$/.test(input)) return null;

  const seconds = input.split(":").reduce((total, part) => total * 60 + Number(part), 0);
  return Number.isSafeInteger(seconds) ? seconds : null;
}
