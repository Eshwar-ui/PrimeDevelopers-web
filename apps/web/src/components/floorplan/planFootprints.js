import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { modelSrc } from '../../lib/modelUrl'

/**
 * The top-down footprint of named shapes in a site model, for the info page's
 * SVG plan: no renderer, no WebGL, only the geometry.
 *
 * Same file and decoders the 3D viewer uses (served from this origin — the CSP
 * allows no third-party WASM). The parsed model is kept per URL, so switching
 * buildings on the page reads it once.
 */
const scenes = new Map()

function loadScene(url) {
  if (!scenes.has(url)) {
    const draco = new DRACOLoader().setDecoderPath('/draco/')
    const loader = new GLTFLoader().setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder)
    const pending = loader.loadAsync(modelSrc(url)).then(
      (gltf) => {
        draco.dispose()
        gltf.scene.updateMatrixWorld(true)
        return gltf.scene
      },
      (err) => {
        scenes.delete(url) // a failed load may be retried
        draco.dispose()
        throw err
      },
    )
    scenes.set(url, pending)
  }
  return scenes.get(url)
}

/**
 * `Map<meshName, { points: [[x, z], ...], low, high }>` in world space, for the
 * names asked for. `low` and `high` are the shape's own heights: what tells a
 * second floor from the ground floor it stands on.
 */
export async function loadFootprints(url, meshNames) {
  const scene = await loadScene(url)
  const out = new Map()
  const v = new THREE.Vector3()
  scene.traverse((object) => {
    if (!object.isMesh) return
    // A shape with several materials loads as a group of meshes under its name.
    const name = meshNames.has(object.name) ? object.name : meshNames.has(object.parent?.name) ? object.parent.name : null
    const position = name && object.geometry?.attributes?.position
    if (!position) return
    const shape = out.get(name) ?? { points: [], low: Infinity, high: -Infinity }
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(object.matrixWorld)
      shape.points.push([v.x, v.z])
      if (v.y < shape.low) shape.low = v.y
      if (v.y > shape.high) shape.high = v.y
    }
    out.set(name, shape)
  })
  return out
}
