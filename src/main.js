import '@fontsource/barlow-semi-condensed/latin-700.css';
import '@fontsource/barlow-semi-condensed/latin-800.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import '@fontsource-variable/source-sans-3/wght.css';
import {
  ArrowLeftRight, ArrowUpRight, Box, ChevronDown, ChevronRight, createIcons, Crosshair,
  Focus, Mouse, Pause, Play, RotateCcw, Ruler, Share2, X,
} from 'lucide';
import symroxLogo from '../assets/icon.svg?no-inline';
import { createCourseScene } from './CourseScene.js';
import { course, distanceModel, segments } from './course.js';
import {
  advanceElapsed, averagePace, buildTimeline, formatTime, getRaceState, getStationProgress,
  PLAYBACK_SPEEDS, parseTime, positionAtProgress, tracePathAtProgress,
} from './simulation.js';
import { setRollingNumber } from './rolling-number.js';
import { decodePlan, encodePlan } from './share-plan.js';
import { mapPath, mapPoint, renderVenueMap } from './venue-map.js';
import './style.css';

const icons = {
  ArrowLeftRight, ArrowUpRight, Box, ChevronDown, ChevronRight, Crosshair,
  Focus, Mouse, Pause, Play, RotateCcw, Ruler, Share2, X,
};
const icon = (name) => `<i data-lucide="${name}" aria-hidden="true"></i>`;
const mountIcons = (root = document) => createIcons({ icons, root });
const select = (query) => document.querySelector(query);
const count = new Intl.NumberFormat('en-US');
const metres = (value) => `${count.format(Math.round(value))} m`;
const kilometres = (value) => `${(value / 1000).toFixed(2)} km`;
const clock = (value) => formatTime(value, true);
const split = (value) => formatTime(Math.round(value));
const categories = { run: 'Runs', station: 'Stations', roxzone: 'Roxzone' };
const paceUnits = {
  km: { name: 'kilometre', kilometres: 1 },
  mi: { name: 'mile', kilometres: 1.609344 },
};
const paceAverages = {
  run: { label: 'Average run', scope: 'all eight runs' },
  roxzone: { label: 'Average Roxzone', scope: 'all Roxzone legs' },
};
const mapPdf = 'https://hyrox.com/wp-content/uploads/2026/11/HYROX_Anaheim_VenueMap_PRINT_79x73-2.pdf';
const storageKey = 'symrox.anaheim-2026.v1';
const previousStorageKey = 'rox-route.anaheim-2025.v1';
const rulebook = 'https://maintain.hyrox.com/rulebooks/HYROX_RulebookDoubles_EN.pdf#page=24';
const raceInstructions = 'https://hyroxus.com/event/centr-hyrox-anaheim-26-27/#:~:text=Laps%20to%20run';
const independentEstimate = 'https://hybridracedata.com/course/anaheim-2026';
const gateRuleGroups = [['Run 1', 'run-1'], ['Runs 2–7', 'run-2'], ['Run 8', 'run-8']];
const sightingOrdinals = ['', '1st', '2nd', '3rd'];

function loadPlan() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (!saved) {
      const previous = JSON.parse(localStorage.getItem(previousStorageKey));
      return { paces: previous?.paces ?? {}, distances: {}, paceUnit: 'km' };
    }
    return {
      paces: saved.paces ?? {},
      distances: saved.distances ?? {},
      paceUnit: saved.paceUnit === 'mi' ? 'mi' : 'km',
    };
  } catch {
    return { paces: {}, distances: {}, paceUnit: 'km' };
  }
}

function currentSharePayload() {
  return new URLSearchParams(window.location.hash.slice(1)).get('p');
}

function loadSharedPlan(payload) {
  if (payload === null) return null;
  try {
    return decodePlan(payload);
  } catch {
    return null;
  }
}

let sharePayload = currentSharePayload();
const sharedPlan = loadSharedPlan(sharePayload);
const plan = sharedPlan ?? loadPlan();
let timeline;
let elapsed = 0;
let speed = PLAYBACK_SPEEDS[0];
let playing = false;
let previousFrame = 0;
let frameId = 0;
let paceCategory = 'run';
let activeSegmentId;
let totalLapM;
const mobileLayout = window.matchMedia('(max-width: 720px)');
const initialCamera = mobileLayout.matches ? 'top' : 'orbit';
const initialLabels = !mobileLayout.matches;

select('#app').innerHTML = `
  <a class="skip-link" href="#main">Skip to simulator</a>
  <header class="topbar shell">
    <div class="wordmark">
      <img src="${symroxLogo}" alt="" width="36" height="36">
      <span>Symrox</span>
    </div>
    <div class="header-actions">
      <button class="quiet-button share-button" type="button" id="open-share" aria-label="Share plan">
        ${icon('Share2')} Share plan
      </button>
      <button class="quiet-button method-button" type="button" data-open-distances>
        ${icon('Ruler')} Course distances
      </button>
    </div>
  </header>

  ${sharePayload === null ? '' : `
    <div class="shared-plan-bar shell">
      <p id="shared-plan-status" role="status">${sharedPlan ? 'Shared plan' : 'This plan link could not be opened. Your saved plan is open.'}</p>
      ${sharedPlan ? '<a id="my-plan-link">My plan</a>' : ''}
    </div>
  `}

  <main class="shell" id="main" tabindex="-1">
    <div class="course-field">
      <section class="event-rail" aria-labelledby="event-heading">
        <div class="event-identity">
          <p class="event-series">CENTR HYROX</p>
          <h1 id="event-heading">ANAHEIM</h1>
          <p class="event-location">Anaheim Convention Center</p>
          <p class="event-date">December 3–6, 2026</p>
        </div>
        <div class="projection">
          <div class="projection-label">Projected finish</div>
          <output id="projected-finish" aria-label="Projected finish time">00:00:00</output>
        </div>
        <div class="course-controls">
          <div class="view-toggle" role="group" aria-label="Camera view">
            <button class="${initialCamera === 'orbit' ? 'selected' : ''}" type="button" data-camera="orbit" aria-pressed="${initialCamera === 'orbit'}">${icon('Box')} 3D</button>
            <button class="${initialCamera === 'top' ? 'selected' : ''}" type="button" data-camera="top" aria-pressed="${initialCamera === 'top'}">${icon('Focus')} Top</button>
          </div>
          <details class="view-options" ${mobileLayout.matches ? '' : 'open'}>
            <summary class="quiet-button">View options ${icon('ChevronDown')}</summary>
            <div class="view-option-items">
              <button class="quiet-button station-labels" type="button" id="station-labels" aria-label="Course labels" aria-pressed="${initialLabels}">Labels</button>
              <button class="quiet-button" type="button" id="camera-reset">${icon('Crosshair')} Reset view</button>
            </div>
          </details>
        </div>
      </section>

      <section class="course-stage" aria-label="Course view">
        <div class="viewport">
          <div id="course-scene"></div>
          <div class="viewport-cue" id="viewport-cue">${icon('Mouse')} Drag to orbit <span>·</span> Scroll to zoom</div>
        </div>
      </section>

      <section class="playback" aria-label="Race playback">
        <div class="playback-toolbar">
          <div class="play-actions">
            <button class="play-button" type="button" id="play-button">${icon('Play')} <span>Play race</span></button>
            <button class="icon-button" type="button" id="reset-race" aria-label="Reset race" title="Reset race">${icon('RotateCcw')}</button>
          </div>
          <div class="race-cursor">
            <span id="current-zone" aria-live="polite">Run 1</span>
            <span id="current-detail"></span>
          </div>
          <div class="speed-controls" role="group" aria-label="Playback speed">
            <span class="speed-caption">Speed</span>
            <div class="speed-segments">
              ${PLAYBACK_SPEEDS.map((value) => `<button type="button" data-speed="${value}" aria-pressed="${value === speed}" class="${value === speed ? 'selected' : ''}">${value}×</button>`).join('')}
            </div>
            <div class="mobile-speed">
              <select id="playback-speed" aria-label="Playback speed">
                ${PLAYBACK_SPEEDS.map((value) => `<option value="${value}">${value}×</option>`).join('')}
              </select>
              ${icon('ChevronDown')}
            </div>
          </div>
        </div>
        <div class="timeline">
          <span class="elapsed" id="elapsed">00:00:00</span>
          <div class="scrubber">
            <div class="timeline-cells" id="timeline-cells" aria-hidden="true"></div>
            <input type="range" id="scrub" aria-label="Race timeline" min="0" max="1" step="any" value="0">
          </div>
          <span id="timeline-end">00:00:00</span>
        </div>
      </section>

      <details class="pace-panel" open>
        <summary class="pace-heading"><h2>Pace plan</h2>${icon('ChevronDown')}</summary>
        <div class="pace-body">
          <div class="pace-tabs" role="group" aria-label="Pace plan zone">
            ${Object.entries(categories).map(([kind, label]) => `<button type="button" data-category="${kind}" aria-pressed="${kind === 'run'}" class="${kind === 'run' ? 'selected' : ''}">${label}</button>`).join('')}
          </div>
          <div class="average-pace" id="average-pace-control">
            <label id="average-pace-label" for="average-pace">Average run</label>
            <div class="pace-value">
              <input class="pace-input" id="average-pace" type="text" autocomplete="off" spellcheck="false">
              <span class="pace-value-display" aria-hidden="true"><span></span></span>
            </div>
            <span class="average-unit">/km</span>
          </div>
          <div class="pace-labels">
            <span>Zone / distance</span>
            <span>
              <button class="pace-unit-toggle" id="pace-unit-toggle" type="button">
                <span>min/km</span>${icon('ArrowLeftRight')}
              </button>
              <span id="workout-time-label" hidden>Time</span>
            </span>
            <span>Split</span>
          </div>
          <div class="pace-list" id="pace-list"></div>
          <p class="pace-note" id="pace-note" role="status"></p>
          <button class="quiet-button pace-reset" type="button" id="reset-paces" hidden>${icon('RotateCcw')} Reset paces</button>
        </div>
      </details>
    </div>

    <section class="venue-section" aria-labelledby="map-heading">
      <header class="map-heading">
        <h2 id="map-heading">Venue map</h2>
        <a class="quiet-button source-link" href="${mapPdf}" target="_blank" rel="noopener">Official PDF ${icon('ArrowUpRight')}</a>
      </header>
      <div class="map-layout">
        ${renderVenueMap()}
        <div class="map-data">
          <dl class="distance-list">
            <div><dt id="running-distance-label">Nominal running</dt><dd id="distance-running"></dd></div>
            <div><dt id="lap-distance-label">Estimated full lap</dt><dd id="distance-lap"></dd></div>
            <div><dt>Modeled Roxzone travel</dt><dd id="distance-roxzone"></dd></div>
          </dl>
          <p class="source-note" id="distance-source-note"></p>
          <button class="detail-button" type="button" data-open-distances>Course distances ${icon('ChevronRight')}</button>
          <div class="map-key">
            <span><i class="legend-line run"></i> Running loop</span>
            <span><i class="legend-line roxzone"></i> Roxzone paths</span>
            <span><i class="legend-gate"></i> Course gates</span>
            <span><i class="legend-runner"></i> Runner &amp; trail</span>
          </div>
        </div>
      </div>
    </section>

    <footer class="footer">Independent race simulator · Season 26/27</footer>
  </main>

  <dialog id="distances-dialog" aria-labelledby="dialog-heading">
    <div class="dialog-top">
      <div class="panel-title"><span class="panel-icon">${icon('Ruler')}</span><h2 id="dialog-heading">Course distances</h2></div>
      <button type="button" class="icon-button" id="close-distances" aria-label="Close course distances" autofocus>${icon('X')}</button>
    </div>
    <form id="distance-form">
      <div class="dialog-body">
        <p>Standard Singles and Doubles gate instructions. Count each sighting of the relevant sign.</p>
        <dl class="gate-rules" aria-label="Official Anaheim entry rules">
          ${gateRuleGroups.map(([label, id]) => {
            const run = segments.find((segment) => segment.id === id);
            return `<div><dt>${label}</dt><dd>${sightingOrdinals[run.gateSightings]} ${run.gateLabel}</dd></div>`;
          }).join('')}
        </dl>
        <p>Follow the course signage and marshals on race day.</p>
        <div class="calibration">
          <label for="measured-lap"><strong>Full lap</strong><span>Updates the map scale for runs and Roxzone travel.</span></label>
          <div class="distance-input"><input id="measured-lap" name="full-lap" type="number" min="1" max="5000" step="0.1" placeholder="0"><span>m</span></div>
        </div>
        <details class="method-disclosure">
          <summary>How distances were estimated</summary>
          <div id="method-copy"></div>
        </details>
        <div class="distance-table" id="distance-table"></div>
      </div>
      <div class="dialog-footer">
        <button type="button" class="quiet-button" id="restore-distances">${icon('RotateCcw')} Restore estimates</button>
        <button type="submit" class="play-button">Apply distances</button>
      </div>
    </form>
  </dialog>

  <dialog class="share-dialog" id="share-dialog" aria-labelledby="share-dialog-title" aria-describedby="share-description">
    <div class="share-content">
      <div class="dialog-top">
        <div class="panel-title"><span class="panel-icon">${icon('Share2')}</span><h2 id="share-dialog-title">Share plan</h2></div>
        <button type="button" class="icon-button" id="close-share" aria-label="Close share plan">${icon('X')}</button>
      </div>
      <p id="share-description">Anyone with the link can open an editable copy.</p>
      <div>
        <label class="share-url-label" for="share-url">Plan link</label>
        <div class="share-link-preview">
          <textarea id="share-url" rows="3" readonly aria-describedby="share-feedback"></textarea>
        </div>
      </div>
      <div class="share-actions">
        <p id="share-feedback" role="status"></p>
        <button type="button" id="copy-share" autofocus>Copy link</button>
      </div>
    </div>
  </dialog>
`;

const paceList = select('#pace-list');
const distanceDialog = select('#distances-dialog');
const distanceForm = select('#distance-form');
const scrub = select('#scrub');
const mapTrace = select('#map-trace');
const mapRunner = select('#map-runner');
const playButton = select('#play-button');
const resetRace = select('#reset-race');
const speedSelect = select('#playback-speed');
const viewOptions = select('.view-options');
const elapsedDisplay = select('#elapsed');
const currentZone = select('#current-zone');
const currentDetail = select('#current-detail');
const pacePanel = select('.pace-panel');
const resetPaces = select('#reset-paces');
const averagePaceControl = select('#average-pace-control');
const averagePaceLabel = select('#average-pace-label');
const averagePaceInput = select('#average-pace');
const averagePaceUnit = select('.average-unit');
const paceUnitToggle = select('#pace-unit-toggle');
const workoutTimeLabel = select('#workout-time-label');
const shareDialog = select('#share-dialog');
const shareUrlInput = select('#share-url');
const shareFeedback = select('#share-feedback');
const copyShare = select('#copy-share');
const sharedPlanStatus = select('#shared-plan-status');
mobileLayout.addEventListener('change', ({ matches }) => { viewOptions.open = !matches; });

function paintPaceInput(input, value) {
  setRollingNumber(input.nextElementSibling.firstElementChild, value);
}

function setPaceInput(input, value) {
  if (input.value !== value) input.value = value;
  input.removeAttribute('aria-invalid');
  paintPaceInput(input, value);
}

function formatPace(secondsPerKilometre) {
  return split(secondsPerKilometre * paceUnits[plan.paceUnit].kilometres);
}

function otherPaceUnit() {
  return plan.paceUnit === 'km' ? 'mi' : 'km';
}

function basePlanUrl() {
  return new URL(window.location.pathname, window.location.origin);
}

function createPlanLink() {
  const url = basePlanUrl();
  url.hash = `p=${encodePlan(plan)}`;
  return url;
}

function savePlan() {
  if (sharedPlan) {
    try {
      const url = createPlanLink();
      window.history.replaceState(window.history.state, '', url);
      sharePayload = currentSharePayload();
      if (sharedPlanStatus.textContent !== 'Shared plan') sharedPlanStatus.textContent = 'Shared plan';
    } catch {
      sharedPlanStatus.textContent = 'These edits could not be saved to the link.';
    }
    return;
  }
  try {
    localStorage.setItem(storageKey, JSON.stringify(plan));
  } catch {
    // The session can still be planned and replayed without persistent storage.
  }
}

function openShareDialog() {
  try {
    shareUrlInput.value = createPlanLink().href;
    copyShare.disabled = false;
    shareFeedback.textContent = '';
  } catch {
    shareUrlInput.value = '';
    copyShare.disabled = true;
    shareFeedback.textContent = 'This plan could not be encoded.';
  }
  shareDialog.showModal();
}

function positiveOverride(value) {
  return Number.isFinite(value) && value > 0 ? value : null;
}

function rebuildTimeline(keepPosition = true) {
  const previous = timeline && getRaceState(timeline, elapsed);
  const lapEstimate = distanceModel.lapM;
  totalLapM = positiveOverride(plan.distances['full-lap']) ?? lapEstimate;
  const factor = totalLapM / lapEstimate;
  const adjusted = segments.map((segment) => {
    if (segment.kind === 'station') return segment;
    const distanceM = positiveOverride(plan.distances[segment.id]) ?? segment.distanceM * factor;
    const laps = segment.laps?.map((lap) => ({
      ...lap,
      distanceM: lap.distanceM * distanceM / segment.distanceM,
    }));
    return { ...segment, distanceM, laps };
  });
  timeline = buildTimeline(adjusted, plan.paces);

  if (previous?.segment && keepPosition) {
    const matching = timeline.segments[previous.segmentIndex];
    elapsed = matching.startTime + previous.progress * matching.duration;
  }

  const finishTime = clock(Math.round(timeline.totalDuration));
  setRollingNumber(select('#projected-finish'), finishTime);
  setRollingNumber(select('#timeline-end'), finishTime);
  scrub.max = timeline.totalDuration;
  select('#timeline-cells').innerHTML = timeline.segments.map((segment) =>
    `<i class="timeline-cell ${segment.kind}" style="flex-grow:${segment.duration}"></i>`
  ).join('');

  const totalFor = (kind) => timeline.segments
    .filter((segment) => segment.kind === kind)
    .reduce((total, segment) => total + segment.distanceM, 0);
  setRollingNumber(select('#distance-running'), kilometres(totalFor('run')));
  setRollingNumber(select('#distance-lap'), metres(totalLapM));
  setRollingNumber(select('#distance-roxzone'), metres(totalFor('roxzone')));
  const runningAdjusted = plan.distances['full-lap'] || Object.keys(plan.distances).some((id) => id.startsWith('run-'));
  select('#running-distance-label').textContent = runningAdjusted ? 'Modeled running' : 'Nominal running';
  select('#lap-distance-label').textContent = plan.distances['full-lap'] ? 'Entered full lap' : 'Estimated full lap';
  select('#distance-source-note').textContent = Object.keys(plan.distances).length
    ? 'The forecast uses your measurements and venue-map estimates for the remaining sections.'
    : 'HYROX designates 8 km of running. Lap, run and Roxzone distances are map estimates. Roxzone is timed separately.';
}

function shortLabel(segment) {
  if (segment.kind === 'roxzone') return segment.label.replace(/^Roxzone to /, 'To ');
  return segment.label;
}

function renderPace() {
  const shown = timeline.segments.filter((segment) => segment.kind === paceCategory);
  const average = paceAverages[paceCategory];
  const unit = paceUnits[plan.paceUnit];
  averagePaceControl.hidden = !average;
  paceUnitToggle.hidden = !average;
  workoutTimeLabel.hidden = Boolean(average);
  if (average) {
    const alternate = paceUnits[otherPaceUnit()];
    const toggleLabel = `Switch pace from minutes per ${unit.name} to minutes per ${alternate.name}`;
    paceUnitToggle.firstElementChild.textContent = `min/${plan.paceUnit}`;
    paceUnitToggle.setAttribute('aria-label', toggleLabel);
    paceUnitToggle.title = toggleLabel;
    averagePaceLabel.textContent = average.label;
    averagePaceUnit.textContent = `/${plan.paceUnit}`;
    averagePaceInput.setAttribute('aria-label', `${average.label} pace per ${unit.name}`);
    averagePaceInput.title = `Average pace weighted by distance. Edit to set ${average.scope}.`;
    setPaceInput(averagePaceInput, formatPace(averagePace(timeline, paceCategory)));
  }
  select('#pace-note').textContent = average
    ? `Edit the average to set ${average.scope}. Select a zone to jump there.`
    : 'Enter your time for each workout.';
  if (paceList.dataset.category !== paceCategory) {
    paceList.dataset.category = paceCategory;
    paceList.innerHTML = shown.map((segment) => `
      <div class="pace-row" data-pace-row="${segment.id}">
        <button type="button" class="zone-jump" data-jump="${segment.id}">
          <span class="zone-copy"><strong>${shortLabel(segment)}</strong><small></small></span>
        </button>
        <div class="pace-value">
          <input type="text" class="pace-input" data-pace="${segment.id}"
            autocomplete="off" spellcheck="false">
          <span class="pace-value-display" aria-hidden="true"><span></span></span>
        </div>
        <output class="row-split" data-split="${segment.id}"></output>
      </div>
    `).join('');
  }
  for (const [index, segment] of shown.entries()) {
    const row = paceList.children[index];
    const input = row.querySelector('[data-pace]');
    const valueLabel = average ? `pace per ${unit.name}` : 'workout time';
    input.setAttribute('aria-label', `${segment.label} ${valueLabel}`);
    setPaceInput(input, average ? formatPace(segment.value) : split(segment.value));
    setRollingNumber(row.querySelector('[data-split]'), split(segment.duration));
    setRollingNumber(row.querySelector('small'), segment.workload ?? metres(segment.distanceM));
  }
  resetPaces.hidden = Object.keys(plan.paces).length === 0;
  paintActivePace();
}

function paintActivePace() {
  for (const row of paceList.children) {
    const active = row.dataset.paceRow === activeSegmentId;
    row.classList.toggle('current', active);
    const button = row.querySelector('button');
    if (active) button.setAttribute('aria-current', 'step');
    else button.removeAttribute('aria-current');
  }
}

function setCategory(category) {
  if (!categories[category] || paceCategory === category) return;
  paceCategory = category;
  for (const button of document.querySelectorAll('[data-category]')) {
    const selected = button.dataset.category === category;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', selected);
  }
  paceList.scrollTop = 0;
  renderPace();
}

function recentTrace(segment, progress) {
  if (!segment?.path?.length) return [];
  const tailStart = Math.max(0, progress - 180 / Math.max(1, segment.distanceM));
  const ratio = segment.pathScale;
  const trace = tracePathAtProgress(segment.path, progress, ratio);
  if (tailStart === 0) return trace;
  const head = tracePathAtProgress(segment.path, tailStart, ratio);
  return [positionAtProgress(segment.path, tailStart, ratio), ...trace.slice(head.length - 1)];
}

function renderRace() {
  const state = getRaceState(timeline, elapsed);
  const { segment, progress, position, finished } = state;
  const changedSegment = activeSegmentId !== segment?.id;
  activeSegmentId = segment?.id;
  if (changedSegment) paintActivePace();

  const clockLabel = clock(finished ? Math.round(elapsed) : elapsed);
  setRollingNumber(elapsedDisplay, clockLabel);
  setRollingNumber(currentZone, finished ? 'Finish' : segment?.label ?? 'Ready');
  const nextSighting = segment?.laps?.find((lap) => progress < lap.endProgress)?.gateSighting ?? segment?.gateSightings;
  const gatePrompt = nextSighting === segment?.gateSightings ? 'Enter at next' : 'Next';
  const detail = finished
    ? 'Race complete'
    : segment?.kind === 'station'
      ? `${formatTime(segment.duration * progress)} / ${split(segment.duration)}`
      : segment?.gateSightings
        ? `${gatePrompt} ${segment.gateLabel} ${nextSighting}/${segment.gateSightings}`
        : metres(segment?.distanceM ?? 0);
  setRollingNumber(currentDetail, detail);
  const playLabel = playing ? 'Pause race' : finished ? 'Replay race' : 'Play race';
  if (playButton.dataset.label !== playLabel) {
    playButton.dataset.label = playLabel;
    playButton.innerHTML = `${icon(playing ? 'Pause' : 'Play')} <span>${playLabel}</span>`;
    mountIcons(playButton);
  }
  resetRace.disabled = elapsed === 0;
  scrub.value = elapsed;
  const scrubLabel = `${clockLabel} of ${clock(Math.round(timeline.totalDuration))}`;
  if (scrub.getAttribute('aria-valuetext') !== scrubLabel) scrub.setAttribute('aria-valuetext', scrubLabel);
  if (!position) return;

  const trail = recentTrace(segment, progress);
  const stationId = segment.kind === 'station' ? segment.stationId ?? segment.id : undefined;
  const stationProgress = getStationProgress(timeline, state.elapsed);
  scene?.setPosition(position, { trail, stationId, stationProgress });
  const [mapX, mapY] = mapPoint(position);
  mapTrace.setAttribute('points', mapPath(trail));
  mapRunner.setAttribute('cx', mapX);
  mapRunner.setAttribute('cy', mapY);
}

function seek(segmentId) {
  const segment = timeline.segments.find((item) => item.id === segmentId);
  if (!segment) return;
  elapsed = segment.startTime;
  renderRace();
}

function step(now) {
  if (!playing) return;
  elapsed = advanceElapsed(elapsed, (now - previousFrame) / 1000, speed, timeline.totalDuration);
  previousFrame = now;
  if (elapsed >= timeline.totalDuration) setPlaying(false);
  else {
    renderRace();
    frameId = requestAnimationFrame(step);
  }
}

function setPlaying(next) {
  cancelAnimationFrame(frameId);
  playing = next;
  if (playing) {
    if (elapsed >= timeline.totalDuration) elapsed = 0;
    previousFrame = performance.now();
    frameId = requestAnimationFrame(step);
  }
  renderRace();
}

function distanceRows(useEstimates = false) {
  const rows = useEstimates ? segments : timeline.segments;
  const inputs = useEstimates ? {} : plan.distances;
  return rows.map((segment) => {
    const measured = inputs[segment.id] ?? '';
    const breakdown = segment.laps?.length ? `
      <details class="lap-disclosure">
        <summary>Lap breakdown</summary>
        <dl>${segment.laps.map((lap) => `<div><dt>${lap.label}</dt><dd>${metres(lap.distanceM)}</dd></div>`).join('')}</dl>
      </details>` : '';
    const source = segment.kind === 'station' ? 'Official workload'
      : measured ? 'Entered distance'
      : inputs['full-lap'] ? 'Calibrated map estimate'
      : 'Map estimate';
    return `<div class="distance-row">
      <div><strong>${segment.label}</strong><span class="row-source">${source}</span>${breakdown}</div>
      ${segment.kind === 'station'
        ? `<span class="official-workload">${segment.workload}</span>`
        : `<div class="distance-input"><input name="${segment.id}" type="number" min="0.1" max="25000" step="0.1" placeholder="${Math.round(segment.distanceM)}" value="${measured}" aria-label="${segment.label} measured distance"><span>m</span></div>`}
    </div>`;
  }).join('');
}

function openDistances() {
  const measuredLap = select('#measured-lap');
  measuredLap.placeholder = String(Math.round(distanceModel.lapM));
  measuredLap.value = plan.distances['full-lap'] ?? '';
  select('#distance-table').innerHTML = distanceRows();
  select('#method-copy').innerHTML = `
    <p>Each run first follows the track from START or OUT to its entry sign. That approach counts as the first sighting. Each subsequent sighting adds one full loop.</p>
    <p>Symrox traces the 2026 map’s running centerline and scales the eight runs together to the nominal 8,000 m. It applies that scale to each Roxzone leg and the finish chute, which have separate pace settings.</p>
    <p>Hybrid Race Data estimates about 520 m for a full loop using 1 km for the middle six runs as its calibration. The venue-specific distances here are planning estimates.</p>
    <p>Enter a measured lap or section distance to update your forecast. If you enter a full run distance, its approach and laps retain their proportions from the map.</p>
    <p class="method-links"><a href="${mapPdf}" target="_blank" rel="noopener">Venue map</a>
      <a href="${rulebook}" target="_blank" rel="noopener">HYROX rulebook</a>
      <a href="${raceInstructions}" target="_blank" rel="noopener">Official gate instructions</a>
      <a href="${independentEstimate}" target="_blank" rel="noopener">Independent loop estimate</a></p>`;
  distanceDialog.showModal();
}

function setCamera(view) {
  scene?.setView(view);
  for (const button of document.querySelectorAll('[data-camera]')) {
    const selected = button.dataset.camera === view;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', selected);
  }
  const cue = select('#viewport-cue');
  cue.innerHTML = `${icon('Mouse')} ${view === 'orbit' ? 'Drag to orbit <span>·</span> Scroll to zoom' : 'Top view locked <span>·</span> Scroll to zoom'}`;
  mountIcons(cue);
}

function pickStation(id) {
  pacePanel.open = true;
  setCategory('station');
  const segment = timeline.segments.find((item) => item.kind === 'station' && (item.stationId === id || item.id === id));
  if (segment) seek(segment.id);
}

const scene = createCourseScene(select('#course-scene'), {
  course, onStationSelect: pickStation, initialView: initialCamera, initialLabels,
});

function setPlaybackSpeed(nextSpeed) {
  speed = nextSpeed;
  speedSelect.value = speed;
  const rollDuration = `${Math.round(850 / speed)}ms`;
  elapsedDisplay.style.setProperty('--rolling-duration', rollDuration);
  currentDetail.style.setProperty('--rolling-duration', rollDuration);
  for (const button of document.querySelectorAll('[data-speed]')) {
    const selected = Number(button.dataset.speed) === speed;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', selected);
  }
}

document.addEventListener('click', (event) => {
  const trigger = event.target.closest('button');
  if (!trigger) return;
  if (trigger.hasAttribute('data-open-distances')) openDistances();
  if (trigger.dataset.camera) setCamera(trigger.dataset.camera);
  if (trigger.dataset.category) setCategory(trigger.dataset.category);
  if (trigger.dataset.jump) seek(trigger.dataset.jump);
  if (trigger.dataset.speed) setPlaybackSpeed(Number(trigger.dataset.speed));
});

playButton.addEventListener('click', () => setPlaying(!playing));
speedSelect.addEventListener('change', () => setPlaybackSpeed(Number(speedSelect.value)));
resetRace.addEventListener('click', () => {
  elapsed = 0;
  setPlaying(false);
});
select('#camera-reset').addEventListener('click', () => scene?.resetView());
select('#station-labels').addEventListener('click', (event) => {
  const button = event.currentTarget;
  const enabled = button.getAttribute('aria-pressed') !== 'true';
  button.setAttribute('aria-pressed', enabled);
  scene.setLabels(enabled);
});
scrub.addEventListener('input', () => {
  elapsed = Number(scrub.value);
  if (elapsed >= timeline.totalDuration) setPlaying(false);
  else renderRace();
});
paceUnitToggle.addEventListener('click', () => {
  plan.paceUnit = otherPaceUnit();
  savePlan();
  renderPace();
});

function readPaceInput(input, kind) {
  const seconds = parseTime(input.value);
  const unitScale = paceAverages[kind] ? paceUnits[plan.paceUnit].kilometres : 1;
  const minSeconds = Math.round(unitScale);
  const maxSeconds = Math.round(3600 * unitScale);
  if (seconds >= minSeconds && seconds <= maxSeconds) return Math.min(3600, seconds / unitScale);
  input.setAttribute('aria-invalid', 'true');
  paintPaceInput(input, input.value);
  select('#pace-note').textContent = `Enter a time from ${split(minSeconds)} to ${split(maxSeconds)}.`;
  return null;
}

function applyAveragePace() {
  const average = paceAverages[paceCategory];
  if (!average) return false;
  const seconds = readPaceInput(averagePaceInput, paceCategory);
  if (!seconds) return false;
  const pacedSegments = timeline.segments.filter((segment) => segment.kind === paceCategory);
  const currentPace = pacedSegments[0].value;
  if (pacedSegments.every((segment) => segment.value === currentPace) && formatPace(currentPace) === formatPace(seconds)) {
    setPaceInput(averagePaceInput, formatPace(currentPace));
    return true;
  }
  for (const segment of pacedSegments) plan.paces[segment.id] = seconds;
  savePlan();
  rebuildTimeline();
  renderPace();
  renderRace();
  select('#pace-note').textContent = `Average pace applied to ${average.scope}.`;
  return true;
}

averagePaceInput.addEventListener('change', applyAveragePace);
averagePaceInput.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  if (applyAveragePace()) averagePaceInput.blur();
});
paceList.addEventListener('change', (event) => {
  const input = event.target;
  const timed = timeline.segments.find((segment) => segment.id === input.dataset.pace);
  if (!timed) return;
  const seconds = readPaceInput(input, timed.kind);
  if (!seconds) return;
  const display = paceAverages[timed.kind] ? formatPace : split;
  if (display(seconds) === display(timed.value)) {
    setPaceInput(input, display(timed.value));
    return;
  }
  plan.paces[timed.id] = seconds;
  savePlan();
  rebuildTimeline();
  renderPace();
  renderRace();
});
paceList.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && event.target.dataset.pace) event.target.blur();
});
resetPaces.addEventListener('click', () => {
  plan.paces = {};
  savePlan();
  rebuildTimeline();
  renderPace();
  renderRace();
});
select('#open-share').addEventListener('click', openShareDialog);
select('#close-share').addEventListener('click', () => shareDialog.close());
copyShare.addEventListener('click', async () => {
  const link = shareUrlInput.value;
  try {
    await navigator.clipboard.writeText(link);
    if (shareDialog.open && shareUrlInput.value === link) shareFeedback.textContent = 'Link copied.';
  } catch {
    if (!shareDialog.open || shareUrlInput.value !== link) return;
    shareUrlInput.focus();
    shareUrlInput.select();
    shareFeedback.textContent = 'Link selected. Copy it manually.';
  }
});
if (sharedPlan) select('#my-plan-link').href = basePlanUrl().href;
select('.skip-link').addEventListener('click', (event) => {
  if (sharePayload === null) return;
  event.preventDefault();
  const main = select('#main');
  main.focus();
  main.scrollIntoView();
});
window.addEventListener('hashchange', () => {
  if (currentSharePayload() !== sharePayload) window.location.reload();
});
select('#close-distances').addEventListener('click', () => distanceDialog.close());
select('#restore-distances').addEventListener('click', () => {
  select('#measured-lap').value = '';
  select('#distance-table').innerHTML = distanceRows(true);
});
distanceForm.addEventListener('submit', (event) => {
  event.preventDefault();
  plan.distances = Object.fromEntries(
    [...new FormData(distanceForm)].filter(([, value]) => value).map(([id, value]) => [id, Number(value)])
  );
  savePlan();
  rebuildTimeline();
  renderPace();
  renderRace();
  distanceDialog.close();
});

mountIcons();
setPlaybackSpeed(speed);
rebuildTimeline(false);
renderPace();
renderRace();
