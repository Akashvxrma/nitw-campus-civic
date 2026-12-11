// Loads the hand-modelled landmark .glb files (Draco-aware) and stands each one in the scene. Lazy chunk only.
import type { LandmarkManifest } from '@nitw/shared';
import { Group, MathUtils } from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

type Entry = LandmarkManifest['landmarks'][number];

export function createModelLoader() {
  const draco = new DRACOLoader().setDecoderPath('/draco/');
  const loader = new GLTFLoader().setDRACOLoader(draco);
  return {
    /** The model in a holder named by its OSM id at `at` (scene metres), turned to its bearing and scaled. */
    async load(entry: Entry, at: [number, number, number]): Promise<Group> {
      const gltf = await loader.loadAsync(entry.modelUrl);
      gltf.scene.rotation.x = Math.PI / 2; // glTF is +Y up; the scene is +Z up, +Y north.
      const holder = new Group();
      holder.name = entry.osmId;
      holder.position.set(...at);
      holder.rotation.z = -MathUtils.degToRad(entry.bearingDeg); // Compass bearings turn clockwise.
      holder.scale.setScalar(entry.scale);
      holder.add(gltf.scene);
      return holder;
    },
    dispose: () => draco.dispose(),
  };
}
