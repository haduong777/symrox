import { Box3, Color, OrthographicCamera, Scene, Vector3, WebGLRenderer } from 'three'
import { SVGRenderer } from 'three/addons/renderers/SVGRenderer.js'
import { buildCourseGeometry, courseYellow } from './course-geometry.js'
import './course-scene.css'

const defaultOrbit = { yaw: 0.46, pitch: 0.53, zoom: 1 }
const topView = { yaw: 0, pitch: Math.PI / 2 - 0.001, zoom: 1 }
const minZoom = 0.72
const maxZoom = 2.9
const fastOrbitSpeed = 0.0018
const refitQuietPeriod = 85
const refitRampDuration = 130
const refitTolerance = 0.025
const stationHighlight = new Color(courseYellow)
const clamp = (value, min, max) => Math.max(min, Math.min(max, value))

function keepInFrame(center, min, max, span) {
  const half = span / 2
  return max - min <= span ? clamp(center, max - half, min + half) : (min + max) / 2
}

function createRenderer() {
  try {
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('webgl2', { alpha: true, antialias: true })
    if (context) {
      const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true })
      renderer.setClearColor(0x000000, 0)
      return renderer
    }
  } catch {
    // Use a projected vector scene where WebGL is unavailable.
  }

  const renderer = new SVGRenderer()
  renderer.setPrecision(2)
  renderer.setQuality('high')
  return renderer
}

function createStationLabel(station, onSelect) {
  const pin = document.createElement('button')
  pin.type = 'button'
  pin.className = 'course-scene__pin'
  pin.setAttribute('aria-label', `Station ${station.number}, ${station.name}`)

  const number = document.createElement('span')
  number.className = 'course-scene__pin-number'
  number.textContent = String(station.number).padStart(2, '0')
  const text = document.createElement('span')
  text.className = 'course-scene__pin-label'
  text.textContent = station.name
  text.setAttribute('aria-hidden', 'true')
  pin.append(number, text)
  pin.addEventListener('click', () => onSelect?.(station.id))
  return pin
}

function createAnnotation(text, type) {
  const annotation = document.createElement('span')
  annotation.className = `course-scene__annotation course-scene__annotation--${type}`
  annotation.textContent = text
  annotation.hidden = true
  if (type === 'station') annotation.setAttribute('aria-hidden', 'true')
  return annotation
}

const gateShifts = [[0, -10], [0, -29], [0, 18], [24, -10], [-24, -10]]
const pinShifts = [
  [0, 0], [0, 13], [0, -13], [13, 0], [-13, 0],
  [13, 13], [-13, 13], [13, -13], [-13, -13],
  [24, 0], [-24, 0], [0, 24], [0, -24],
]
const annotationShifts = [
  [0, 0], [0, -16], [0, 16], [-25, 0], [25, 0],
  [-24, -15], [24, -15], [-24, 15], [24, 15], [0, -31], [0, 31],
  [37, 0], [-37, 0], [37, -23], [-37, -23], [37, 23], [-37, 23],
]

function shortestAngle(from, to) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from))
}

function disposeScene(scene) {
  const geometries = new Set()
  const materials = new Set()
  scene.traverse((object) => {
    if (object.geometry) geometries.add(object.geometry)
    const entries = Array.isArray(object.material) ? object.material : [object.material]
    entries.filter(Boolean).forEach((material) => materials.add(material))
  })
  geometries.forEach((geometry) => geometry.dispose())
  materials.forEach((material) => material.dispose())
}

export function createCourseScene(container, { course, onStationSelect } = {}) {
  const root = document.createElement('div')
  root.className = 'course-scene'

  const surface = document.createElement('div')
  surface.className = 'course-scene__surface'
  surface.tabIndex = 0
  surface.setAttribute('role', 'region')
  surface.setAttribute('aria-label', 'Interactive 3D course. Drag or use the arrow keys to rotate. Scroll or use plus and minus to zoom. Home resets the view.')
  surface.setAttribute('aria-keyshortcuts', 'ArrowUp ArrowDown ArrowLeft ArrowRight + - Home')
  const labels = document.createElement('div')
  labels.className = 'course-scene__labels'
  root.append(surface, labels)
  container.append(root)

  const renderer = createRenderer()
  const vectorFallback = !renderer.isWebGLRenderer
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.domElement.classList.add('course-scene__model')
  renderer.domElement.setAttribute('aria-hidden', 'true')
  surface.append(renderer.domElement)

  const scene = new Scene()
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.2, 800)
  const geometry = buildCourseGeometry(scene, course, vectorFallback)
  const stations = geometry.stations.map((station) => {
    const pin = createStationLabel(station, onStationSelect)
    const nameplate = createAnnotation(station.name, 'station')
    labels.append(pin, nameplate)
    return { ...station, pin, nameplate, progressAngle: 0, progressPercent: 0 }
  })
  const landmarks = geometry.landmarks.map((landmark) => {
    const annotation = createAnnotation(landmark.label, landmark.type)
    labels.append(annotation)
    return { ...landmark, annotation }
  })
  const gates = landmarks.filter((landmark) => landmark.type === 'gate')
  const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)')
  const framePoints = (vertices) => vertices.flatMap((point) => [point.clone().setY(-1.75), point.clone().setY(3.5)])
  const coursePoints = [...framePoints(geometry.floor), ...gates.map((gate) => gate.location)]
  const venuePoints = [...coursePoints, ...framePoints(geometry.venueFloors.flat()), ...landmarks.map((place) => place.location)]
  const coursePivot = new Box3().setFromPoints(coursePoints).getCenter(new Vector3()).setY(0)
  const venuePivot = new Box3().setFromPoints(venuePoints).getCenter(new Vector3()).setY(0)
  const projected = new Vector3()
  const target = { ...defaultOrbit }
  const pose = { ...defaultOrbit }
  let savedOrbit = { ...defaultOrbit }
  let mode = 'orbit'
  let showVenue = false
  let showLabels = true
  let activeStation
  let width = 0
  let height = 0
  let frame = 0
  let lastFrame = 0
  let previousPose = ''
  let framing
  let refitPending = false
  let lastFastOrbit = -Infinity
  let orbitInput = false
  let disposed = false

  function updateHighlight() {
    for (const station of stations) {
      const isActive = station.id === activeStation
      if (isActive) station.pin.setAttribute('aria-current', 'step')
      else station.pin.removeAttribute('aria-current')
      station.pin.classList.toggle('is-active', isActive)
      station.edge.material.color.copy(isActive ? stationHighlight : station.borderColor)
    }
  }

  function updateStationProgress(progress) {
    for (const station of stations) {
      const value = progress[station.id]
      const fraction = Number.isFinite(value) ? clamp(value, 0, 1) : 0
      const angle = Math.floor(fraction * 360)
      const percent = fraction === 1 ? 100 : Math.min(99, Math.round(fraction * 100))
      if (angle !== station.progressAngle) {
        station.progressAngle = angle
        station.pin.style.setProperty('--pin-sweep', `${angle}deg`)
        station.pin.classList.toggle('is-progressing', angle > 0 && angle < 360)
        station.pin.classList.toggle('is-complete', angle === 360)
      }
      if (percent !== station.progressPercent) {
        station.progressPercent = percent
        if (percent) station.pin.setAttribute('aria-description', `${percent}% complete`)
        else station.pin.removeAttribute('aria-description')
      }
    }
  }

  function fitCamera(now, frameTime, reducedMotion) {
    const pivot = showVenue ? venuePivot : coursePivot
    const reach = 250
    const flatDistance = reach * Math.cos(pose.pitch)
    camera.position.set(
      Math.sin(pose.yaw) * flatDistance,
      Math.sin(pose.pitch) * reach,
      Math.cos(pose.yaw) * flatDistance,
    ).add(pivot)
    camera.lookAt(pivot)
    camera.updateMatrixWorld()

    let left = Infinity
    let right = -Infinity
    let top = -Infinity
    let bottom = Infinity
    for (const point of showVenue ? venuePoints : coursePoints) {
      projected.copy(point).applyMatrix4(camera.matrixWorldInverse)
      left = Math.min(left, projected.x)
      right = Math.max(right, projected.x)
      top = Math.max(top, projected.y)
      bottom = Math.min(bottom, projected.y)
    }
    const aspect = width / height
    const nextHeight = Math.max(
      (top - bottom) * (mode === 'top' ? 1.17 : 1.13),
      (right - left) * 1.13 / aspect,
      1,
    )
    const centerX = (right + left) / 2
    const centerY = (top + bottom) / 2
    const quietTime = now - lastFastOrbit
    const settling = framing && Math.max(
      Math.abs(nextHeight - framing.height),
      Math.abs(centerX - framing.x),
      Math.abs(centerY - framing.y),
    ) > refitTolerance

    if (!settling || (reducedMotion && quietTime >= refitQuietPeriod)) {
      framing = { height: nextHeight, x: centerX, y: centerY }
    } else if (!reducedMotion) {
      // Let rotation lead the automatic reframing. Explicit zoom is applied separately below.
      const blend = clamp((quietTime - refitQuietPeriod) / refitRampDuration, 0, 1)
      const scaleStep = 1 - Math.exp(-frameTime * (0.0005 + blend * 0.0105))
      const centerStep = 1 - Math.exp(-frameTime * (0.005 + blend * 0.0105))
      framing.height += (nextHeight - framing.height) * scaleStep
      framing.x += (centerX - framing.x) * centerStep
      framing.y += (centerY - framing.y) * centerStep
    }

    const viewHeight = framing.height / pose.zoom
    const viewWidth = viewHeight * aspect
    const keepEdgesVisible = pose.zoom <= 1 && !reducedMotion
    const viewX = keepEdgesVisible ? keepInFrame(framing.x, left, right, viewWidth) : framing.x
    const viewY = keepEdgesVisible ? keepInFrame(framing.y, bottom, top, viewHeight) : framing.y
    camera.left = viewX - viewWidth / 2
    camera.right = viewX + viewWidth / 2
    camera.top = viewY + viewHeight / 2
    camera.bottom = viewY - viewHeight / 2
    camera.updateProjectionMatrix()
    return Boolean(settling) && (!reducedMotion || quietTime < refitQuietPeriod)
  }

  function placeLabels() {
    const occupied = []
    const compact = width < 580
    const margin = 5
    const pinSize = compact ? 19 : 23

    function project(location) {
      projected.copy(location).project(camera)
      return [(projected.x + 1) * width / 2, (1 - projected.y) * height / 2]
    }

    function place(element, anchor, w, h, shifts, priority = false) {
      const [x, y] = anchor
      element.hidden = true
      if (x < 0 || x > width || y < 0 || y > height || width < w + margin * 2 || height < h + margin * 2) return null
      const candidates = shifts.map(([dx, dy]) => [
        clamp(x + dx, w / 2 + margin, width - w / 2 - margin),
        clamp(y + dy, h / 2 + margin, height - h / 2 - margin),
      ])
      const location = candidates.find(([left, top]) => occupied.every((rect) => (
        Math.abs(left - rect.x) >= (w + rect.w) / 2 + 3 || Math.abs(top - rect.y) >= (h + rect.h) / 2 + 3
      ))) ?? (priority ? candidates[0] : null)
      if (!location) return null
      const [left, top] = location
      occupied.push({ x: left, y: top, w, h })
      element.style.translate = `${left.toFixed(1)}px ${top.toFixed(1)}px`
      element.hidden = false
      return location
    }

    function annotationWidth(element, type) {
      if (type === 'gate') return element.textContent.length * (compact ? 6.5 : 7.25) + 13
      if (type === 'section') return element.textContent.length * (compact ? 5.65 : 6.6) + 10
      return element.textContent.length * (compact ? 5.45 : 6) + 9
    }

    for (const { corners, onCourse } of geometry.amenityTops) {
      if (!onCourse && !showVenue) continue
      const points = corners.map(project)
      const xs = points.map(([x]) => x)
      const ys = points.map(([, y]) => y)
      const left = Math.min(...xs)
      const right = Math.max(...xs)
      const top = Math.min(...ys)
      const bottom = Math.max(...ys)
      occupied.push({ x: (left + right) / 2, y: (top + bottom) / 2, w: right - left, h: bottom - top })
    }

    for (const { location, annotation } of gates) {
      place(annotation, project(location), annotationWidth(annotation, 'gate'), compact ? 18 : 21, gateShifts, true)
    }

    const pinPositions = stations.map(({ label, pin }) => {
      const position = place(pin, project(label), pinSize, pinSize, pinShifts, true)
      pin.classList.toggle('course-scene__pin--flip', (position?.[0] ?? 0) > width * 0.8)
      return position
    })

    for (const { type, location, onCourse, annotation } of landmarks) {
      if (type !== 'section') continue
      if (showLabels && (showVenue || onCourse)) {
        place(annotation, project(location), annotationWidth(annotation, type), 15, annotationShifts)
      } else annotation.hidden = true
    }

    for (const [index, { nameplate, pin }] of stations.entries()) {
      nameplate.hidden = true
      const origin = pinPositions[index]
      if (showLabels && origin) {
        const w = annotationWidth(nameplate, 'station')
        const shift = w / 2 + pinSize / 2 + 4
        place(nameplate, origin, w, 14, [[shift, 0], [-shift, 0], [0, -22], [0, 22], [shift, -15], [-shift, -15]])
      }
      pin.classList.toggle('has-visible-name', !nameplate.hidden)
    }
  }

  function render(now) {
    frame = 0
    if (!width || !height) return
    if (vectorFallback && now - lastFrame < 30) {
      scheduleRender()
      return
    }
    const frameTime = clamp(now - lastFrame, 1, 32)
    const reducedMotion = motionPreference.matches
    const animationStep = reducedMotion ? 1 : 1 - Math.exp(-frameTime * 0.027)
    lastFrame = now
    const yawDelta = shortestAngle(pose.yaw, target.yaw)
    const pitchDelta = target.pitch - pose.pitch
    const zoomDelta = target.zoom - pose.zoom
    const moving = Math.max(Math.abs(yawDelta), Math.abs(pitchDelta), Math.abs(zoomDelta)) > 0.0006
    const step = moving ? animationStep : 1
    const orbitSpeed = Math.hypot(yawDelta, pitchDelta) * step / frameTime
    if (orbitInput && orbitSpeed > fastOrbitSpeed) lastFastOrbit = now
    if (!moving) orbitInput = false
    pose.yaw += yawDelta * step
    pose.pitch += pitchDelta * step
    pose.zoom += zoomDelta * step

    const cameraState = `${width}/${height}/${pose.yaw}/${pose.pitch}/${pose.zoom}/${mode}/${showVenue}/${showLabels}`
    if (cameraState !== previousPose || refitPending) {
      refitPending = fitCamera(now, frameTime, reducedMotion)
      placeLabels()
      previousPose = cameraState
    }
    renderer.render(scene, camera)
    if ((moving && !reducedMotion) || refitPending) scheduleRender()
  }

  function scheduleRender() {
    if (!frame && !disposed) frame = window.requestAnimationFrame(render)
  }

  function changeZoom(factor) {
    target.zoom = clamp(target.zoom * factor, minZoom, maxZoom)
    scheduleRender()
  }

  function moveCamera(nextPose) {
    orbitInput = false
    lastFastOrbit = -Infinity
    Object.assign(target, nextPose)
    scheduleRender()
  }

  function setView(nextMode) {
    if (nextMode !== 'top' && nextMode !== 'orbit') return
    if (mode === nextMode) return
    if (mode === 'orbit') savedOrbit = { ...target }
    mode = nextMode
    root.dataset.mode = mode
    moveCamera(mode === 'top' ? topView : savedOrbit)
  }

  function resetView() {
    mode = 'orbit'
    savedOrbit = { ...defaultOrbit }
    root.dataset.mode = mode
    moveCamera(defaultOrbit)
  }

  function rotate(dx, dy) {
    if (mode !== 'orbit') return
    orbitInput = true
    target.yaw = (target.yaw - dx + 2 * Math.PI) % (2 * Math.PI)
    target.pitch = clamp(target.pitch + dy, 0.21, 1.38)
    scheduleRender()
  }

  const pointers = new Map()
  const listeners = new AbortController()
  const signal = listeners.signal
  const pinchDistance = () => {
    const [a, b] = pointers.values()
    return Math.hypot(a.x - b.x, a.y - b.y)
  }

  surface.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    surface.setPointerCapture(event.pointerId)
    root.classList.toggle('is-dragging', mode === 'orbit')
  }, { signal })

  surface.addEventListener('pointermove', (event) => {
    const previous = pointers.get(event.pointerId)
    if (!previous) return
    const pinching = pointers.size === 2
    const originalDistance = pinching ? pinchDistance() : null
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pinching) {
      if (originalDistance > 0) changeZoom(pinchDistance() / originalDistance)
    } else if (pointers.size === 1) {
      rotate((event.clientX - previous.x) * 0.008, (event.clientY - previous.y) * 0.006)
    }
  }, { signal })

  for (const eventName of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    surface.addEventListener(eventName, (event) => {
      pointers.delete(event.pointerId)
      root.classList.toggle('is-dragging', mode === 'orbit' && pointers.size > 0)
    }, { signal })
  }

  surface.addEventListener('wheel', (event) => {
    const factor = Math.exp(-event.deltaY * (event.deltaMode === 0 ? 0.0018 : 0.028))
    if ((target.zoom <= minZoom && factor < 1) || (target.zoom >= maxZoom && factor > 1)) return
    event.preventDefault()
    changeZoom(factor)
  }, { passive: false, signal })

  const keyboardCommands = {
    ArrowUp: () => rotate(0, 0.09),
    ArrowDown: () => rotate(0, -0.09),
    ArrowLeft: () => rotate(-0.15, 0),
    ArrowRight: () => rotate(0.15, 0),
    '+': () => changeZoom(1.14),
    '=': () => changeZoom(1.14),
    '-': () => changeZoom(1 / 1.14),
    Home: () => moveCamera(mode === 'top' ? topView : defaultOrbit),
  }
  surface.addEventListener('keydown', (event) => {
    const command = keyboardCommands[event.key]
    if (!command) return
    event.preventDefault()
    command()
  }, { signal })

  const resize = new ResizeObserver(() => {
    const { clientWidth, clientHeight } = root
    if (!clientWidth || !clientHeight || (width === clientWidth && height === clientHeight)) return
    width = clientWidth
    height = clientHeight
    framing = undefined
    renderer.setSize(width, height, false)
    scheduleRender()
  })
  resize.observe(root)

  root.dataset.mode = mode
  geometry.setRunner(course.start)
  scheduleRender()

  return {
    setView,
    resetView,
    setVenue(show) {
      if (showVenue === Boolean(show)) return
      showVenue = Boolean(show)
      geometry.setVenue(showVenue)
      framing = undefined
      target.zoom = 1
      savedOrbit.zoom = 1
      scheduleRender()
    },
    setLabels(enabled) {
      showLabels = Boolean(enabled)
      scheduleRender()
    },
    setPosition(point, { trail, stationId, stationProgress } = {}) {
      geometry.setRunner(point, trail)
      if (stationProgress) updateStationProgress(stationProgress)
      if (activeStation !== stationId) {
        activeStation = stationId
        updateHighlight()
      }
      scheduleRender()
    },
    dispose() {
      disposed = true
      resize.disconnect()
      listeners.abort()
      if (frame) window.cancelAnimationFrame(frame)
      disposeScene(scene)
      renderer.dispose?.()
      root.remove()
    },
  }
}
