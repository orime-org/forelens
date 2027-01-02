// Cuts the movements of src/shared/acts.ts out of the two Universal Animation Libraries (Quaternius, CC0, the free
// "Standard" files from https://quaternius.itch.io) into src/renderer/src/engine/assets/acts.glb:
//   node scripts/pick-acts.mjs <UAL1_Standard.glb> <UAL2_Standard.glb>
import { readFileSync, writeFileSync } from 'node:fs'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

const FPS = 30
// name: [library, clip, { from, to (seconds), mirror: left and right change places from the waist up, back: played to
// the end and back }]
const PICKED = {
  phone: [2, 'Idle_TalkingPhone_Loop'],
  'fold-arms': [2, 'Idle_FoldArms_Loop'],
  drink: [2, 'Consume', { mirror: true }],
  point: [1, 'Interact', { mirror: true }],
  'shake-head': [2, 'Idle_No_Loop'],
  'thumbs-up': [2, 'Yes', { mirror: true }],
  carry: [2, 'Walk_Carry_Loop'],
  'hold-up': [1, 'Idle_Torch_Loop'],
  steer: [1, 'Driving_Loop'],
  aim: [1, 'Pistol_Idle_Loop'],
  shoot: [1, 'Pistol_Shoot'],
  punch: [1, 'Punch_Cross'],
  swing: [1, 'Sword_Attack'],
  chop: [2, 'TreeChopping_Loop'],
  throw: [2, 'OverhandThrow'],
  'get-hit': [1, 'Hit_Chest'],
  push: [1, 'Push_Loop'],
  dance: [1, 'Dance_Loop'],
  'lean-on-rail': [2, 'Idle_Rail_Loop'],
  'bend-down': [2, 'Chest_Open'],
  fall: [1, 'Death01', { to: 1.75 }],
  'knocked-down': [2, 'Hit_Knockback'],
  'get-up': [2, 'LayToIdle'],
  kneel: [1, 'Fixing_Kneeling', { from: 1, to: 4, back: true }],
}

const read = (file) => {
  const b = readFileSync(file)
  return new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '')
}
const libraries = { 1: await read(process.argv[2]), 2: await read(process.argv[3]) }
const person = await read(new URL('../src/renderer/src/engine/assets/person.glb', import.meta.url))
// The bones the figure's own clips turn.
const bones = [...new Set(person.animations.flatMap((c) => c.tracks.map((t) => t.name.split('.')[0])))].filter((n) => n !== 'root')
const upper = bones.filter((n) => !/^(pelvis|thigh|calf|foot|ball)/.test(n))
const other = (n) => n.replace(/_(l|r)$/, (_, s) => (s === 'l' ? '_r' : '_l'))

// One frame seen in a mirror. In the pose the skeleton is bound in, left and right are mirror images, which gives for
// every bone how its mirrored axes lie in the bone on the other side.
const MIRROR = new THREE.Matrix4().makeScale(-1, 1, 1)
const turnOf = (o) => new THREE.Matrix4().extractRotation(o.matrixWorld)
function mirrorer(root) {
  root.updateMatrixWorld(true)
  const own = Object.fromEntries(upper.map((n) => [n, turnOf(root.getObjectByName(n))]))
  const fit = Object.fromEntries(upper.map((n) => [n, MIRROR.clone().multiply(own[n]).invert().multiply(own[other(n)])]))
  return () => {
    root.updateMatrixWorld(true)
    const turned = Object.fromEntries(upper.map((n) => [other(n), MIRROR.clone().multiply(turnOf(root.getObjectByName(n))).multiply(fit[n])]))
    root.traverse((o) => {
      if (!turned[o.name]) return
      const parent = turned[o.parent.name] ?? turnOf(o.parent)
      o.quaternion.setFromRotationMatrix(parent.clone().invert().multiply(turned[o.name]))
    })
  }
}

const chunks = []
let bytes = 0
const json = { asset: { version: '2.0', generator: 'scripts/pick-acts.mjs' }, nodes: bones.map((name) => ({ name })), scenes: [{ nodes: bones.map((_, i) => i) }], scene: 0, buffers: [], bufferViews: [], accessors: [], animations: [] }
const store = (array, type, extra = {}) => {
  const data = Buffer.from(array.buffer, array.byteOffset, array.byteLength)
  json.bufferViews.push({ buffer: 0, byteOffset: bytes, byteLength: data.length })
  const pad = (4 - (data.length % 4)) % 4
  chunks.push(data, Buffer.alloc(pad))
  bytes += data.length + pad
  json.accessors.push({ bufferView: json.bufferViews.length - 1, componentType: array instanceof Float32Array ? 5126 : 5122, count: array.length / { SCALAR: 1, VEC3: 3, VEC4: 4 }[type], type, ...extra })
  return json.accessors.length - 1
}

for (const [name, [library, source, { from = 0, to, mirror, back } = {}]] of Object.entries(PICKED)) {
  const { scene, animations } = libraries[library]
  const clip = animations.find((c) => c.name === source).clone()
  clip.tracks = clip.tracks.filter((t) => t.name === 'pelvis.position' || (t.name.endsWith('.quaternion') && bones.includes(t.name.split('.')[0])))
  const mixer = new THREE.AnimationMixer(scene)
  const turn = mirror && mirrorer(scene)
  const action = mixer.clipAction(clip).play()
  const end = to ?? clip.duration
  const count = Math.round((end - from) * FPS)
  const frames = []
  for (let k = 0; k <= count; k++) {
    action.time = Math.min(end, from + k / FPS) - 1e-5
    action.time = Math.max(0, action.time)
    mixer.update(0)
    const kept = mirror && bones.map((n) => scene.getObjectByName(n).quaternion.clone())
    turn?.()
    frames.push({ at: scene.getObjectByName('pelvis').position.toArray(), turns: bones.map((n) => scene.getObjectByName(n).quaternion.toArray()) })
    if (kept) bones.forEach((n, i) => scene.getObjectByName(n).quaternion.copy(kept[i]))
  }
  if (back) frames.push(...frames.slice(0, -1).reverse())
  mixer.stopAllAction()
  const times = (n) => store(new Float32Array(n).map((_, k) => k / FPS), 'SCALAR', { min: [0], max: [(n - 1) / FPS] })
  const all = times(frames.length)
  const animation = { name, channels: [], samplers: [] }
  const add = (node, path, output, input) => {
    animation.channels.push({ sampler: animation.samplers.length, target: { node, path } })
    animation.samplers.push({ input, output, interpolation: 'LINEAR' })
  }
  let one
  const still = (rows) => rows.every((r) => r.every((v, i) => Math.abs(v - rows[0][i]) < 2e-4))
  const put = (node, path, rows, type, pack, extra) => {
    const few = still(rows) ? rows.slice(0, 1) : rows
    add(node, path, store(pack(few.flat()), type, extra), few.length === 1 ? (one ??= times(1)) : all)
  }
  put(bones.indexOf('pelvis'), 'translation', frames.map((f) => f.at), 'VEC3', (v) => new Float32Array(v))
  bones.forEach((_, i) => put(i, 'rotation', frames.map((f) => f.turns[i]), 'VEC4', (v) => new Int16Array(v.map((x) => Math.round(x * 32767))), { normalized: true }))
  json.animations.push(animation)
}

json.buffers.push({ byteLength: bytes })
const text = Buffer.from(JSON.stringify(json))
const head = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 32)])
const part = (kind, data) => {
  const h = Buffer.alloc(8)
  h.writeUInt32LE(data.length, 0)
  h.writeUInt32LE(kind, 4)
  return Buffer.concat([h, data])
}
const body = Buffer.concat([part(0x4e4f534a, head), part(0x004e4942, Buffer.concat(chunks))])
const start = Buffer.alloc(12)
start.write('glTF')
start.writeUInt32LE(2, 4)
start.writeUInt32LE(body.length + 12, 8)
const file = new URL('../src/renderer/src/engine/assets/acts.glb', import.meta.url)
writeFileSync(file, Buffer.concat([start, body]))
console.log(`${Object.keys(PICKED).length} movements, ${body.length + 12} bytes`)
