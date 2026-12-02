import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const colors = {
  pale: '#b9b9b9',
  steel: '#7f7f7f',
  black: '#131313',
  display: '#d4d4d4',
  line: '#6a6a6a',
  yellow: '#f9ed32',
  yellowTrim: '#ded03c',
  yellowShade: '#baa437',
}

export const stationPalette = { floor: '#2e2e2e', edge: '#7b7b7b' }

export function createModelKit() {
  const box = new BoxGeometry(1, 1, 1)
  const sphere = new SphereGeometry(1, 8, 6)
  const cylinder = new CylinderGeometry(1, 1, 1, 8)
  const handle = new TorusGeometry(1, 0.16, 4, 12)
  const materials = new Map()
  const vertical = new Vector3(0, 1, 0)

  function material(color) {
    const hex = colors[color] ?? color
    if (!materials.has(hex)) materials.set(hex, new MeshLambertMaterial({ color: hex }))
    return materials.get(hex)
  }

  function piece(group, geometry, color, x, y, z, w, h, d) {
    const mesh = new Mesh(geometry, material(color))
    mesh.position.set(x, y, z)
    mesh.scale.set(w, h, d)
    group.add(mesh)
    return mesh
  }

  return {
    box: (group, color, x, y, z, w, h, d) => piece(group, box, color, x, y, z, w, h, d),
    ball: (group, color, x, y, z, radius) => piece(group, sphere, color, x, y, z, radius, radius, radius),
    cylinder: (group, color, x, y, z, radius, height) => piece(group, cylinder, color, x, y, z, radius, height, radius),
    handle: (group, color, x, y, z, radius) => piece(group, handle, color, x, y, z, radius, radius, radius),
    rod(group, color, from, to, radius) {
      const a = new Vector3(...from)
      const b = new Vector3(...to)
      const center = a.clone().lerp(b, 0.5)
      const direction = b.sub(a)
      const rod = piece(group, cylinder, color, center.x, center.y, center.z, radius, direction.length(), radius)
      rod.quaternion.setFromUnitVectors(vertical, direction.normalize())
      return rod
    },
  }
}

function ski(kit, group) {
  const { box, rod } = kit
  box(group, 'black', 0, 0.12, 0, 1.25, 0.2, 1.6)
  box(group, 'yellowTrim', 0, 1.66, -0.48, 0.2, 3.12, 0.2)
  box(group, 'black', 0, 1.42, -0.36, 0.35, 0.34, 0.21)
  box(group, 'display', 0, 1.45, -0.235, 0.23, 0.16, 0.04)
  for (const direction of [-1, 1]) {
    rod(group, 'yellow', [0, 2.76, -0.48], [direction * 0.51, 3.12, -0.33], 0.06)
    rod(group, 'pale', [direction * 0.51, 3.12, -0.33], [direction * 0.38, 2.11, 0.02], 0.022)
    box(group, 'yellow', direction * 0.38, 2.13, 0.02, 0.1, 0.18, 0.1)
  }
}

function sled(kit, group, pull) {
  const { box, cylinder, rod } = kit
  box(group, 'black', 0, 0.12, 0, 1.06, 0.2, 1.46)
  cylinder(group, 'steel', 0, 0.45, 0, 0.12, 0.62)
  cylinder(group, 'yellowShade', 0, 0.35, 0.05, 0.42, 0.22)
  cylinder(group, 'yellow', 0, 0.52, 0.05, 0.32, 0.13)
  for (const x of [-0.46, 0.46]) {
    box(group, 'pale', x, 0.13, 0, 0.1, 0.12, 1.55)
    if (!pull) box(group, 'yellowTrim', x, 0.65, -0.58, 0.13, 1.13, 0.13)
  }
  if (pull) {
    rod(group, 'yellowShade', [0, 0.22, 0.67], [0.08, 0.06, 2], 0.043)
    rod(group, 'yellowShade', [0.08, 0.06, 2], [-0.14, 0.06, 3.03], 0.043)
  }
}

function rower(kit, group) {
  const { box, cylinder, rod } = kit
  box(group, 'black', 0, 0.15, -1.12, 0.88, 0.2, 0.16)
  box(group, 'black', 0, 0.13, 1.03, 0.81, 0.18, 0.17)
  box(group, 'yellowTrim', 0, 0.42, 0.13, 0.16, 0.15, 2.2)
  box(group, 'black', 0, 0.55, 0.47, 0.48, 0.14, 0.3)
  const flywheel = cylinder(group, 'yellow', 0, 0.57, -0.98, 0.4, 0.37)
  flywheel.rotation.z = Math.PI / 2
  const cover = cylinder(group, 'black', 0, 0.57, -0.98, 0.27, 0.37)
  cover.rotation.z = Math.PI / 2
  rod(group, 'pale', [0, 0.82, -0.95], [0, 1.05, -0.63], 0.045)
  box(group, 'display', 0, 1.08, -0.61, 0.23, 0.09, 0.17)
}

function kettlebell(kit, group, x, z) {
  kit.ball(group, 'yellowTrim', x, 0.27, z, 0.27)
  kit.handle(group, 'yellow', x, 0.58, z, 0.16)
}

function wallBall(kit, group) {
  const { box, cylinder, ball } = kit
  box(group, 'black', 0, 0.08, -0.47, 1.15, 0.14, 0.62)
  box(group, 'steel', 0, 1.67, -0.54, 0.11, 3.25, 0.11)
  const target = cylinder(group, 'yellow', 0, 3.05, -0.46, 0.32, 0.07)
  target.rotation.x = Math.PI / 2
  const middle = cylinder(group, 'black', 0, 3.05, -0.412, 0.089, 0.025)
  middle.rotation.x = Math.PI / 2
  ball(group, 'yellowTrim', 0, 0.23, 0.22, 0.23)
}

function combineEquipment(content) {
  const parts = new Map()
  content.updateWorldMatrix(true, true)
  const inverse = content.matrixWorld.clone().invert()
  const model = new Matrix4()
  content.traverse((object) => {
    if (!object.isMesh) return
    if (!parts.has(object.material)) parts.set(object.material, [])
    model.multiplyMatrices(inverse, object.matrixWorld)
    parts.get(object.material).push(object.geometry.clone().applyMatrix4(model))
  })
  content.clear()
  for (const [material, geometries] of parts) {
    const mesh = new Mesh(mergeGeometries(geometries), material)
    mesh.renderOrder = 9
    content.add(mesh)
    geometries.forEach((geometry) => geometry.dispose())
  }
}

const stationTypes = [
  /ski/i,
  /push/i,
  /pull/i,
  /burpee|jump/i,
  /row/i,
  /carry|farmer/i,
  /lunge|sandbag/i,
  /wall.?ball/i,
]

export function stationTypeIndex(station, fallback) {
  const index = stationTypes.findIndex((pattern) => pattern.test(station.type ?? station.name ?? station.id))
  return index === -1 ? fallback % stationTypes.length : index
}

export function addStationEquipment(kit, group, type, width, depth) {
  const { box } = kit
  const rotateLanes = (type !== 0 && type !== 4 && type !== 7) && width > depth * 1.2
  const content = new Group()
  group.add(content)
  if (rotateLanes) {
    content.rotation.y = Math.PI / 2
    const laneLength = width
    width = depth
    depth = laneLength
  }

  const rows = type === 0 || type === 4 || type === 7 ? (depth > 12 ? 2 : 1) : 1
  const mobility = type === 3 || type === 5 || type === 6
  const laneCount = Math.max(2, Math.min(14, Math.floor(width / (mobility ? 2.8 : 2.1))))
  const laneWidth = width / laneCount
  const laneDepth = depth / rows
  const modelScale = Math.min(1.36, laneWidth * 0.69, laneDepth * 0.68)

  for (let lane = 0; lane < laneCount; lane += 1) {
    const x = (lane + 0.5) * laneWidth - width / 2
    if (lane > 0) {
      box(content, 'line', x - laneWidth / 2, 0.155, 0, 0.034, 0.024, depth * 0.9)
    }

    if (mobility || type === 1 || type === 2) {
      for (const end of [-1, 1]) {
        box(content, 'line', x, 0.159, end * depth * 0.38, laneWidth * 0.85, 0.022, 0.11)
      }
    }

    for (let row = 0; row < rows; row += 1) {
      const equipment = new Group()
      const z = (row + 0.5) * laneDepth - depth / 2
      equipment.position.set(x, 0.15, z + (type === 1 || type === 2 ? -depth * 0.24 : 0))
      equipment.scale.setScalar(modelScale)
      content.add(equipment)

      switch (type) {
        case 0:
          ski(kit, equipment)
          break
        case 1:
        case 2:
          sled(kit, equipment, type === 2)
          break
        case 3:
          for (const end of [-1, 1]) {
            box(equipment, 'yellowTrim', 0, 0.025, end * depth * 0.29 / modelScale, 0.63, 0.035, 0.58)
          }
          break
        case 4:
          rower(kit, equipment)
          break
        case 5:
          for (const side of [-1, 1]) {
            kettlebell(kit, equipment, side * 0.34, -depth * 0.25 / modelScale)
          }
          break
        case 6:
          for (const side of [-1, 1]) {
            const position = -depth * 0.25 / modelScale + side * 0.38
            const bag = new Group()
            bag.position.z = position
            bag.rotation.y = side * 0.16
            equipment.add(bag)
            box(bag, 'yellowTrim', 0, 0.16, 0, 0.78, 0.27, 0.3)
            box(bag, 'black', 0, 0.31, 0, 0.23, 0.05, 0.09)
          }
          break
        case 7:
          wallBall(kit, equipment)
          break
        default:
          break
      }
    }
  }
  combineEquipment(content)
}
