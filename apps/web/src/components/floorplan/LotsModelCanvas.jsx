import { Suspense, useLayoutEffect, useMemo } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { Html, OrbitControls, useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { modelSrc } from '../../lib/modelUrl'

// The land pages' 3D site plan (Rio Ranch): the whole subdivision, orbit and
// zoom only.
//
// Not ModelViewer. That viewer is built around buildings and units: it throws
// the model's own materials away, greys every shape nothing is tagged to and
// merges it into one piece of scenery. A lot model has no buildings, and its
// colours — lots, roads, green space, water — are the whole point, so here
// they are drawn as the file has them (scripts/prepare-lot-model.mjs sets
// them). Loaded on demand, like ModelViewer, so the page never pays for three
// unless the visitor asks for the model.

const DRACO_PATH = '/draco/'

/** Puts the camera at an angle over the site, far enough back to see all of it. */
function Frame({ object, controls }) {
  const { camera, size } = useThree()
  useLayoutEffect(() => {
    const box = new THREE.Box3().setFromObject(object)
    const centre = box.getCenter(new THREE.Vector3())
    const extent = box.getSize(new THREE.Vector3())
    const aspect = size.width / Math.max(1, size.height)
    // Fit the wider of the plan's two spans; a portrait phone needs the depth.
    const span = Math.max(extent.x / Math.max(aspect, 0.6), extent.z) * 0.62
    const distance = span / Math.tan((camera.fov * Math.PI) / 360)
    camera.position.set(centre.x, centre.y + distance * 0.8, centre.z + distance * 0.6)
    camera.near = Math.max(0.5, distance / 200)
    camera.far = distance * 10
    camera.updateProjectionMatrix()
    camera.lookAt(centre)
    if (controls) {
      controls.target.copy(centre)
      controls.maxDistance = distance * 2.5
      controls.minDistance = Math.max(20, distance * 0.08)
      controls.update()
    }
  }, [object, camera, size.width, size.height, controls])
  return null
}

function Site({ url }) {
  const { scene } = useGLTF(modelSrc(url), DRACO_PATH)
  // Cloned: useGLTF caches the source scene, and a second mount must not
  // inherit anything set on the first.
  const object = useMemo(() => scene.clone(true), [scene])
  const controls = useThree((state) => state.controls)
  return (
    <>
      <primitive object={object} />
      <Frame object={object} controls={controls} />
    </>
  )
}

function Loading() {
  return (
    <Html center>
      <span className="eyebrow whitespace-nowrap text-content/70">Loading site plan…</span>
    </Html>
  )
}

export default function LotsModelCanvas({ url, height }) {
  return (
    <div
      className={`relative isolate overflow-hidden rounded-2xl border border-line bg-surface-alt ${height}`}
      style={{ touchAction: 'pan-y', overscrollBehavior: 'contain' }}
    >
      <Canvas
        frameloop="demand"
        dpr={[1, 1.6]}
        camera={{ fov: 40, position: [0, 800, 600] }}
        gl={{ antialias: true, alpha: true, stencil: false }}
      >
        <hemisphereLight args={['#ffffff', '#c9c4bb', 1.1]} />
        <directionalLight position={[300, 600, 200]} intensity={1.6} />
        <Suspense fallback={<Loading />}>
          <Site url={url} />
        </Suspense>
        <OrbitControls
          makeDefault
          enableDamping={false}
          maxPolarAngle={Math.PI * 0.45}
          screenSpacePanning={false}
        />
      </Canvas>
    </div>
  )
}
