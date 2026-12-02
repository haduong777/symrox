import {
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  RingGeometry,
  Shape,
  ShapeGeometry,
  Vector3,
} from 'three'
import { addStationEquipment, createModelKit, stationPalette, stationTypeIndex } from './course-models.js'

const standardFloor = [[0, 0], [1, 0], [1, 1], [0, 1]]
const maxTrailPoints = 300

export const courseYellow = '#f9ed32'
const traceColor = '#49cfff'

export function readPoint(point) {
  if (!point) return null
  const x = point.x ?? point[0]
  const y = point.y ?? point[1]
  return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null
}

function basic(color, options = {}) {
  return new MeshBasicMaterial({ color, side: DoubleSide, ...options })
}

function shapeFor(points) {
  const shape = new Shape()
  points.forEach(({ x, z }, i) => i === 0 ? shape.moveTo(x, -z) : shape.lineTo(x, -z))
  shape.closePath()
  return shape
}

function flatPolygon(parent, points, color, y, options) {
  const geometry = new ShapeGeometry(shapeFor(points))
  geometry.rotateX(-Math.PI / 2)
  const mesh = new Mesh(geometry, basic(color, options))
  mesh.position.y = y
  parent.add(mesh)
  return mesh
}

function connect(points, close = false) {
  const pairs = []
  for (let index = 1; index < points.length; index += 1) {
    pairs.push([points[index - 1], points[index]])
  }
  if (close) pairs.push([points.at(-1), points[0]])
  return pairs
}

function stroke(parent, pairs, color, y, opacity = 1) {
  if (!pairs.length) return
  const coordinates = pairs.flatMap(([a, b]) => [a.x, y, a.z, b.x, y, b.z])
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(coordinates), 3))
  const material = new LineBasicMaterial({ color, transparent: opacity < 1, opacity })
  const line = new LineSegments(geometry, material)
  parent.add(line)
  return line
}

function setBandSection(values, offset, a, b, width, height) {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const ratio = width / 2 / (Math.hypot(dx, dz) || 1)
  const x = -dz * ratio
  const z = dx * ratio
  values.set([
    a.x + x, height, a.z + z, a.x - x, height, a.z - z, b.x + x, height, b.z + z,
    b.x + x, height, b.z + z, a.x - x, height, a.z - z, b.x - x, height, b.z - z,
  ], offset)
}

function band(parent, pairs, width, color, height, options = {}) {
  if (!pairs.length) return
  const values = new Float32Array(pairs.length * 18)
  pairs.forEach(([a, b], index) => setBandSection(values, index * 18, a, b, width, height))
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(values, 3))
  const mesh = new Mesh(geometry, basic(color, options))
  parent.add(mesh)
  return mesh
}

function pathBand(parent, points, width, color, height, order) {
  const closed = points.length > 3 && points[0].distanceToSquared(points.at(-1)) < 0.00001
  const path = closed ? points.slice(0, -1) : points
  const normalFor = (a, b) => new Vector3(a.z - b.z, 0, b.x - a.x).normalize()
  const joints = path.map((point, index) => {
    const previous = index > 0 ? path[index - 1] : closed ? path.at(-1) : null
    const next = index < path.length - 1 ? path[index + 1] : closed ? path[0] : null
    const incoming = previous ? normalFor(previous, point) : normalFor(point, next)
    const outgoing = next ? normalFor(point, next) : incoming
    const joint = outgoing.clone().add(incoming).normalize()
    const length = width / 2 / Math.max(0.45, joint.dot(outgoing))
    return [point.clone().addScaledVector(joint, length), point.clone().addScaledVector(joint, -length)]
  })
  const values = connect(joints, closed).flatMap(([[a, b], [c, d]]) => [a, b, c, c, b, d].flatMap(
    (point) => [point.x, height, point.z],
  ))
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(values), 3))
  const mesh = new Mesh(geometry, basic(color))
  mesh.renderOrder = order
  parent.add(mesh)
}

function dashed(pairs, dash, gap) {
  const result = []
  let cursor = 0
  let drawing = true
  for (const [a, b] of pairs) {
    const length = a.distanceTo(b)
    let local = 0
    while (local + 0.0001 < length) {
      const remainder = (drawing ? dash : gap) - cursor
      const step = Math.min(remainder, length - local)
      if (drawing) result.push([a.clone().lerp(b, local / length), a.clone().lerp(b, (local + step) / length)])
      local += step
      cursor += step
      if (step >= remainder - 0.0001) {
        cursor = 0
        drawing = !drawing
      }
    }
  }
  return result
}

function addArrows(parent, pairs, step) {
  const arrows = []
  let travelled = step / 2
  for (const [a, b] of pairs) {
    const direction = b.clone().sub(a)
    const length = direction.length()
    if (length < 0.001) continue
    direction.normalize()
    const right = new Vector3(-direction.z, 0, direction.x)
    for (; travelled < length; travelled += step) {
      if (travelled < 0.9 || length - travelled < 0.9) continue
      const center = a.clone().addScaledVector(direction, travelled)
      const point = center.clone().addScaledVector(direction, 0.27)
      const base = center.clone().addScaledVector(direction, -0.24)
      arrows.push([base.clone().addScaledVector(right, 0.28), point])
      arrows.push([base.addScaledVector(right, -0.28), point])
    }
    travelled -= length
  }
  const marker = band(parent, arrows, 0.15, '#e4e4e4', 0.083)
  if (marker) marker.renderOrder = 6
}

function addGrid(parent, floor) {
  const edges = connect(floor, true)
  const grid = []
  for (const axis of ['x', 'z']) {
    const cross = axis === 'x' ? 'z' : 'x'
    const coordinates = floor.map((point) => point[axis])
    const first = Math.ceil(Math.min(...coordinates) / 7) * 7
    for (let value = first; value < Math.max(...coordinates); value += 7) {
      const crossings = []
      for (const [a, b] of edges) {
        if ((a[axis] > value) === (b[axis] > value)) continue
        const t = (value - a[axis]) / (b[axis] - a[axis])
        crossings.push(a.clone().lerp(b, t))
      }
      crossings.sort((a, b) => a[cross] - b[cross])
      for (let index = 1; index < crossings.length; index += 2) {
        grid.push([crossings[index - 1], crossings[index]])
      }
    }
  }
  const lines = stroke(parent, grid, '#303030', 0.015)
  if (lines) lines.renderOrder = 2
}

function addFloor(parent, floor, extension = false) {
  const shadow = floor.map((point) => point.clone().add(new Vector3(0.5, 0, 0.4)))
  flatPolygon(parent, shadow, '#020202', -2.5, { transparent: true, opacity: 0.62 }).renderOrder = -1
  const slab = new ExtrudeGeometry(shapeFor(floor), {
    depth: 1.75,
    bevelEnabled: false,
  })
  slab.rotateX(-Math.PI / 2)
  const perimeter = new Mesh(slab, [
    new MeshBasicMaterial({ visible: false }),
    new MeshLambertMaterial({ color: '#282828' }),
  ])
  perimeter.position.y = -1.75
  parent.add(perimeter)
  flatPolygon(parent, floor, extension ? '#1a1a1a' : '#1d1d1d', 0).renderOrder = 1
  const floorEdges = connect(floor, true)
  band(parent, floorEdges, 0.18, '#565656', 0.018).renderOrder = 2
  band(parent, floorEdges, 0.075, '#434343', -1.53).renderOrder = 2
  addGrid(parent, floor)
}

const zoneColors = {
  roxzone: { fill: '#2b2b2b', edge: '#676767' },
  public: { fill: '#232323', edge: '#4c4c4c' },
  neutral: { fill: '#242424', edge: '#414141' },
}

function addZones(parent, zones, toWorld) {
  for (const zone of zones) {
    const points = zone.points?.map(readPoint).filter(Boolean).map((point) => toWorld(point)) || []
    if (points.length < 3) continue
    const colors = zoneColors[zone.type] ?? zoneColors.neutral
    flatPolygon(parent, points, colors.fill, 0.025).renderOrder = 3
    band(parent, connect(points, true), 0.14, colors.edge, 0.03).renderOrder = 3
  }
}

function addStation(parent, kit, station, index, toWorld, width, depth) {
  const { id, name, center, size = [0.1, 0.1], rotation = 0 } = station
  const position = toWorld(center)
  const stationWidth = Math.max(width * size[0], 2)
  const stationDepth = Math.max(depth * size[1], 2)
  const group = new Group()
  group.position.copy(position)
  group.rotation.y = -rotation * Math.PI / 180
  parent.add(group)

  const type = stationTypeIndex(station, index)
  const colors = stationPalette
  const footprint = station.footprint?.map(readPoint).filter(Boolean).map((point) => toWorld(point))
  const floor = footprint?.length >= 3
    ? flatPolygon(parent, footprint, colors.floor, 0.135)
    : kit.box(group, colors.floor, 0, 0.065, 0, stationWidth, 0.15, stationDepth)
  floor.renderOrder = 7
  const left = -stationWidth / 2
  const right = stationWidth / 2
  const front = stationDepth / 2
  const rear = -front
  const rim = [
    new Vector3(left, 0, rear), new Vector3(right, 0, rear),
    new Vector3(right, 0, front), new Vector3(left, 0, front),
  ]
  const borderColor = new Color(colors.edge)
  const edge = footprint?.length >= 3
    ? band(parent, connect(footprint, true), 0.18, borderColor, 0.148)
    : band(group, connect(rim, true), 0.18, borderColor, 0.148)
  edge.renderOrder = 8

  addStationEquipment(kit, group, type, stationWidth * 0.9, stationDepth * 0.89)
  const localLabel = station.label ? null : new Vector3(
    -stationWidth * 0.33,
    Math.min(3.2, 0.6 + (type === 0 || type === 7 ? 2.2 : 0.9)),
    stationDepth * 0.29,
  )
  group.updateMatrixWorld(true)
  const label = station.label ? toWorld(station.label, localLabel?.y ?? 2.1) : group.localToWorld(localLabel)

  return { id, name, label, edge, borderColor, number: station.number ?? index + 1 }
}

function addAmenityCube(group, kit, type, side) {
  const size = Math.min(side, 2.95)
  const iconElevation = size + 0.02
  const dark = '#111111'
  const local = (points) => points.map(([x, z]) => new Vector3(x * size, 0, z * size))
  kit.box(group, '#dedede', 0, size / 2, 0, size, size, size)
  const top = local([[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]])
  flatPolygon(group, top, '#f8f8f8', size + 0.005).renderOrder = 8

  if (type === 'medical') {
    const cross = [
      [-0.11, -0.34], [0.11, -0.34], [0.11, -0.11], [0.34, -0.11], [0.34, 0.11], [0.11, 0.11],
      [0.11, 0.34], [-0.11, 0.34], [-0.11, 0.11], [-0.34, 0.11], [-0.34, -0.11], [-0.11, -0.11],
    ]
    flatPolygon(group, local(cross), dark, iconElevation).renderOrder = 9
  } else if (type === 'water') {
    const drop = [
      [0, -0.36], [0.15, -0.15], [0.23, 0], [0.25, 0.13], [0.22, 0.24], [0.12, 0.32], [0, 0.35],
      [-0.12, 0.32], [-0.22, 0.24], [-0.25, 0.13], [-0.23, 0], [-0.15, -0.15],
    ]
    flatPolygon(group, local(drop), dark, iconElevation).renderOrder = 9
  } else {
    const w = [[-0.41, -0.22], [-0.33, 0.2], [-0.23, -0.075], [-0.12, 0.2], [-0.035, -0.22]]
    const c = [[0.39, -0.2], [0.18, -0.2], [0.1, -0.13], [0.1, 0.13], [0.18, 0.2], [0.39, 0.2]]
    for (const letter of [w, c]) band(group, connect(local(letter)), size * 0.077, dark, iconElevation).renderOrder = 9
  }
  return top.map((point) => group.localToWorld(point.setY(iconElevation)))
}

function addVenueFeature(parent, kit, feature, toWorld, width, depth) {
  const group = new Group()
  group.position.copy(toWorld(feature.center))
  group.rotation.y = -(feature.rotation || 0) * Math.PI / 180
  parent.add(group)
  const w = width * feature.size[0]
  const d = depth * feature.size[1]
  const side = Math.min(w, d)
  const wall = Math.min(0.25, side * 0.12)
  const footprint = feature.footprint?.map(readPoint).filter(Boolean).map((point) => toWorld(point))
  const { box } = kit

  if (footprint?.length >= 3) {
    flatPolygon(parent, footprint, '#292929', 0.10).renderOrder = 3
    band(parent, connect(footprint, true), 0.13, '#5c5c5c', 0.115).renderOrder = 3
  }

  switch (feature.type) {
    case 'grandstand':
    case 'stairs': {
      const alongDepth = feature.type === 'stairs' ? d > w : w > d
      const rows = feature.type === 'stairs' ? 5 : 4
      const tread = (alongDepth ? d : w) / rows
      for (let row = 0; row < rows; row += 1) {
        const step = tread * (row - (rows - 1) / 2)
        const height = (row + 1) * 0.32
        box(group, row % 2 ? '#424242' : '#505050', alongDepth ? 0 : step, height / 2,
          alongDepth ? step : 0, alongDepth ? w : tread, height, alongDepth ? tread : d)
      }
      break
    }
    case 'water':
    case 'medical':
    case 'restroom':
      return addAmenityCube(group, kit, feature.type, side)
    case 'crossing': {
      const spacing = Math.max(0.20, Math.min(0.85, side * 0.43))
      const stripes = []
      for (let middle = -w / 2 - d / 2 + spacing; middle < w / 2 + d / 2; middle += spacing) {
        const x0 = Math.max(-w / 2, middle - d / 2)
        const x1 = Math.min(w / 2, middle + d / 2)
        if (x1 > x0) stripes.push([new Vector3(x0, 0, middle - x0), new Vector3(x1, 0, middle - x1)])
      }
      const hatch = band(group, stripes, Math.min(0.07, side * 0.08), '#8d8d8d', 0.159)
      if (hatch) hatch.renderOrder = 8
      break
    }
    case 'barrier':
      box(group, '#565656', 0, 0.44, 0, w, 0.88, d)
      break
    case 'entrance':
      for (const direction of [-1, 1]) {
        box(group, '#606060', direction * w * 0.43, 0.78, 0, w * 0.13, 1.56, d * 0.72)
      }
      box(group, '#777777', 0, 1.57, 0, w, 0.2, d * 0.74)
      break
    case 'room':
    case 'booth':
    case 'service':
    case 'expo': {
      if (!footprint?.length) box(group, '#303030', 0, 0.095, 0, w, 0.19, d)
      const height = Math.min(1.55, side * 0.35)
      if (feature.type === 'room') {
        box(group, '#4b4b4b', 0, 0.19 + height / 2, -d / 2 + wall / 2, w, height, wall)
        for (const direction of [-1, 1]) {
          box(group, '#464646', direction * (w / 2 - wall / 2), 0.19 + height / 2, 0, wall, height, d)
        }
      } else {
        box(group, '#484848', 0, 0.23 + height / 2, d * 0.18, w * 0.86, height, d * 0.31)
        box(group, '#606060', 0, 0.26 + height, d * 0.18, w * 0.91, 0.1, d * 0.38)
        box(group, '#404040', 0, 0.24 + height * 0.32, -d * 0.30, w * 0.92, height * 0.62, d * 0.14)
      }
      break
    }
    case 'stage':
      box(group, '#5d5d5d', 0, 0.36, 0, w, 0.72, d)
      box(group, '#727272', 0, 0.78, 0, w * 0.97, 0.12, d * 0.96)
      for (const direction of [-1, 1]) {
        box(group, '#222222', direction * w * 0.37, 1.24, -d * 0.28, side * 0.23, 0.92, side * 0.22)
      }
      break
    default:
      if (!footprint?.length) box(group, '#353535', 0, 0.25, 0, w, 0.5, d)
  }
  group.children.forEach((mesh) => { mesh.renderOrder ||= 7 })
}

function addStartTunnel(gate, kit, width, length) {
  const { box } = kit
  const height = Math.min(2.82, width * 0.78)
  const side = width * 0.46
  const end = length * 0.47
  box(gate, '#343434', 0, 0.055, 0, width, 0.10, length)
  for (const x of [-side, side]) {
    box(gate, '#222222', x, 0.37, 0, 0.2, 0.6, length)
    box(gate, courseYellow, x, height + 0.08, 0, 0.16, 0.2, length)
    for (const z of [-end, -end / 2, 0, end / 2, end]) {
      box(gate, Math.abs(z) === end ? courseYellow : '#9a932e', x, height / 2, z, 0.21, height, 0.22)
    }
  }
  for (const z of [-end, end]) box(gate, courseYellow, 0, height, z, width, 0.36, 0.32)
  for (const z of [-end / 2, 0, end / 2]) box(gate, '#77733a', 0, height + 0.07, z, width, 0.17, 0.13)

  // The paired roof panels leave an open slot over the runner's centerline.
  for (const x of [-width * 0.36, width * 0.36]) {
    for (let panel = -2; panel <= 2; panel += 1) {
      box(gate, '#333333', x, height + 0.19, panel * length * 0.2, width * 0.26, 0.13, length * 0.105)
    }
  }
  for (const z of [-end, end]) box(gate, courseYellow, 0, 0.117, z, width * 0.87, 0.03, 0.19)
  return gate.localToWorld(new Vector3(0, height + 0.5, -end))
}

function addGate(parent, kit, point, direction, label, tunnelDimensions, span) {
  const gate = new Group()
  gate.position.copy(point)
  if (direction) gate.rotation.y = -Math.atan2(direction.z, direction.x) + Math.PI / 2
  parent.add(gate)
  if (tunnelDimensions) {
    const anchor = addStartTunnel(gate, kit, tunnelDimensions.x, tunnelDimensions.z)
    gate.children.forEach((mesh) => { mesh.renderOrder = 10 })
    return anchor
  }
  const finish = /finish/i.test(label)
  const width = span ?? (finish ? 4.7 : 5.4)
  const height = span ? Math.min(3.15, Math.max(1.65, span * 0.78)) : finish ? 2.8 : 3.15
  for (const x of [-width / 2, width / 2]) {
    kit.box(gate, 'black', x, 0.13, 0, 0.73, 0.24, 0.76)
    kit.box(gate, courseYellow, x, height / 2, 0, 0.27, height, 0.34)
  }
  kit.box(gate, courseYellow, 0, height, 0, width + 0.32, 0.44, 0.39)
  for (let column = -3; column < 4; column += 1) {
    const tile = width / 7
    kit.box(gate, column % 2 === 0 && finish ? 'black' : courseYellow, column * tile, 0.094, 0, tile, 0.04, 0.36)
  }
  gate.children.forEach((mesh) => { mesh.renderOrder = 10 })
  return point.clone().setY(height + 0.55)
}

function onCourseFloor(point, floor) {
  let inside = false
  for (const [a, b] of connect(floor, true)) {
    if ((a.z > point.z) === (b.z > point.z)) continue
    const crossing = a.x + (b.x - a.x) * (point.z - a.z) / (b.z - a.z)
    if (point.x < crossing) inside = !inside
  }
  return inside
}

function addLandmarks(stage, kit, course, toWorld, floor) {
  const definitions = (course.landmarks ?? []).filter(({ label, point }) => label && readPoint(point))
  const startTunnel = (course.venueFeatures ?? course.features ?? []).find((feature) => feature.type === 'tunnel')
  const defaults = [
    { label: 'IN', point: course.gates?.[0], direction: [-1, 0] },
    { label: 'OUT', point: course.gates?.[1], direction: [1, 0] },
    { label: 'Wall Ball IN', point: course.gates?.[2], direction: [1, -0.35] },
    { label: 'Start', point: course.start, direction: [0, -1] },
    { label: 'Finish', point: course.finish, direction: [-0.4, -1] },
  ]
  for (const gate of defaults) {
    if (!readPoint(gate.point)) continue
    const duplicate = definitions.some((place) => place.type === 'gate' && (
      place.label.toLowerCase() === gate.label.toLowerCase() ||
      toWorld(place.point).distanceToSquared(toWorld(gate.point)) < 4
    ))
    if (!duplicate) definitions.push({ ...gate, type: 'gate' })
  }
  return definitions.map(({ label, type, point, direction, span }) => {
    const location = toWorld(point, type === 'section' ? 0.65 : 1.5)
    if (type !== 'gate') return { label, type, location, onCourse: onCourseFloor(location, floor) }
    const heading = readPoint(direction)
    const vector = heading ? new Vector3(heading[0], 0, heading[1]) : null
    const isStart = /start/i.test(label)
    const center = isStart && readPoint(startTunnel?.center) ? toWorld(startTunnel.center) : location.setY(0)
    const tunnelDimensions = isStart ? toWorld(startTunnel?.size ?? [0.04, 0.11]).sub(toWorld([0, 0])) : null
    const gateSpan = Number.isFinite(span) && span > 0 ? (span * 100) / (course.width || 1) : undefined
    return { label, type, location: addGate(stage, kit, center, vector, label, tunnelDimensions, gateSpan) }
  })
}

export function buildCourseGeometry(scene, course, vectorFallback) {
  const width = 100
  const depth = width * (course.height || 1) / (course.width || 1)
  const toWorld = (point, elevation = 0) => {
    const [x, y] = readPoint(point) ?? [0.5, 0.5]
    return new Vector3((x - 0.5) * width, elevation, (y - 0.5) * depth)
  }
  const footprint = Array.isArray(course.floor) && course.floor.length >= 3 ? course.floor : standardFloor
  const floor = footprint.map((point) => toWorld(point))
  const venueFloors = (course.venueFloors ?? []).map((polygon) => polygon.map(readPoint).filter(Boolean)
    .map((point) => toWorld(point))).filter((polygon) => polygon.length >= 3)
  const stage = new Group()
  const venue = new Group()
  const raceFloor = new Group()
  const kit = createModelKit()
  scene.add(stage, venue)
  stage.add(raceFloor)
  venue.visible = false
  scene.add(new AmbientLight('#cccccc', 1.6))
  const key = new DirectionalLight('#ffffff', vectorFallback ? 0.72 : 2.1)
  key.position.set(-38, 72, 51)
  scene.add(key)
  const lip = new DirectionalLight('#999999', vectorFallback ? 0.21 : 0.6)
  lip.position.set(50, 15, -48)
  scene.add(lip)

  addFloor(raceFloor, floor)
  const center = floor.reduce((sum, point) => sum.add(point), new Vector3()).divideScalar(floor.length)
  const includesRaceFloor = venueFloors.some((polygon) => onCourseFloor(center, polygon))
  for (const venueFloor of venueFloors) addFloor(venue, venueFloor, !onCourseFloor(center, venueFloor))
  const zones = (course.zones ?? []).filter((zone) => !course.venueFeatures || zone.type === 'roxzone')
  addZones(stage, zones, toWorld)
  const southEdge = Math.max(...floor.map((point) => point.z))
  const amenityTops = []
  for (const feature of course.venueFeatures ?? course.features ?? []) {
    if (feature.type === 'tunnel' || !readPoint(feature.center) || !readPoint(feature.size)) continue
    const extendsSouth = feature.footprint?.some((point) => toWorld(point).z > southEdge + 0.4)
    const zone = !extendsSouth && onCourseFloor(toWorld(feature.center), floor) ? stage : venue
    const top = addVenueFeature(zone, kit, feature, toWorld, width, depth)
    if (top) amenityTops.push({ corners: top, onCourse: zone === stage })
  }
  const route = course.runPaths?.length ? course.runPaths : [course.runPath ?? []]
  const run = route.map((path) => (path.points ?? path).map(readPoint).filter(Boolean).map((point) => toWorld(point)))
  for (const path of run) {
    const unique = path.filter((point, index) => !index || point.distanceToSquared(path[index - 1]) > 0.00001)
    if (unique.length < 2) continue
    pathBand(stage, unique, 4.3, '#555555', 0.047, 4)
    pathBand(stage, unique, 4.0, '#3e3e3e', 0.056, 5)
    pathBand(stage, unique, 0.12, '#848484', 0.073, 6)
    addArrows(stage, connect(unique), 9)
  }
  const visited = new Set()
  for (const entry of course.transitionPaths ?? []) {
    const path = (entry.points ?? entry).map(readPoint).filter(Boolean)
    const key = path.map((point) => point.join(',')).join(';')
    if (visited.has(key)) continue
    visited.add(key)
    const pairs = connect(path.map((point) => toWorld(point)))
    const marker = band(stage, dashed(pairs, 0.66, 0.56), 0.19, '#c4c4c4', 0.085)
    if (marker) marker.renderOrder = 6
  }

  const stations = (course.stations ?? []).filter((station) => readPoint(station.center)).map(
    (station, index) => addStation(stage, kit, station, index, toWorld, width, depth),
  )
  const landmarks = addLandmarks(stage, kit, course, toWorld, floor)

  const runner = new Group()
  const halo = new Mesh(new RingGeometry(0.85, 1.19, 24), basic(traceColor, { transparent: true, opacity: 0.74 }))
  halo.rotation.x = -Math.PI / 2
  halo.position.y = 0.04
  runner.add(halo)
  kit.ball(runner, '#242424', 0, 0.55, 0, 0.68)
  kit.ball(runner, traceColor, 0, 0.82, 0, 0.53)
  runner.children.forEach((mesh) => { mesh.renderOrder = 12 })
  stage.add(runner)

  const values = new Float32Array((maxTrailPoints - 1) * 18)
  const trailGeometry = new BufferGeometry()
  trailGeometry.setAttribute('position', new BufferAttribute(values, 3))
  trailGeometry.setDrawRange(0, 0)
  trailGeometry.addGroup(0, 0, 0)
  const trail = new Mesh(trailGeometry, basic(traceColor))
  trail.frustumCulled = false
  trail.renderOrder = 11
  stage.add(trail)

  return {
    stations,
    floor,
    venueFloors,
    landmarks,
    amenityTops,
    setVenue(show) {
      venue.visible = show
      raceFloor.visible = !show || !includesRaceFloor
    },
    setRunner(point, trace) {
      const position = readPoint(point)
      runner.visible = Boolean(position)
      if (position) runner.position.copy(toWorld(position, 0.17))

      const points = Array.isArray(trace) ? trace.slice(-maxTrailPoints + 1).map(readPoint).filter(Boolean) : []
      if (position && points.length) points.push(position)
      const pairs = connect(points.map((item) => toWorld(item)))
      pairs.forEach(([a, b], index) => setBandSection(values, index * 18, a, b, 0.58, 0.165))
      trailGeometry.setDrawRange(0, pairs.length * 6)
      trailGeometry.groups[0].count = pairs.length * 6
      trailGeometry.attributes.position.needsUpdate = true
    },
  }
}
