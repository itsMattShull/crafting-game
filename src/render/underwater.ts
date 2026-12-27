/**
 * What the Drowned City looks like with your head under: thick murky fog that clears as the zone recovers, a wall of
 * it where the world would otherwise show sky, and a tinted, swimming view (the colour grade's uUnder).
 */
import * as THREE from 'three';

/** Fog density under water: foul, then clear. About 18 m and 40 m of sight. */
const FOUL_DENSITY = 0.11;
const CLEAR_DENSITY = 0.05;
const FOUL = new THREE.Color(0.026, 0.036, 0.016);
const CLEAR = new THREE.Color(0.012, 0.075, 0.085);

export function createUnderwater(scene: THREE.Scene) {
  // beyond this the fog is total anyway; the dome hides the sky, the far ground and the horizon behind it
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(70, 24, 16),
    new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false }),
  );
  dome.frustumCulled = false;
  dome.visible = false;
  scene.add(dome);
  const color = new THREE.Color();
  return {
    dome,
    /** Built at load so the first dive does not freeze (render/warmup.ts). */
    standIns: (): THREE.Object3D[] => [new THREE.Mesh(dome.geometry, dome.material)],
    /**
     * Call after the environment has set the frame's fog. `depth` is metres of water over the eyes (0 or less:
     * above it), `clean` 0..1 how far the water has cleared, `day` 0..1 the daylight.
     */
    apply(
      depth: number,
      clean: number,
      day: number,
      fog: THREE.FogExp2,
      camera: THREE.Camera,
      grade: { uUnder: { value: number }; uUnderColor: { value: THREE.Color } },
    ) {
      const under = depth > 0;
      dome.visible = under;
      grade.uUnder.value = under ? 1 : 0;
      if (!under) return;
      // the light fades with depth and at night, never quite to black
      const light = (0.22 + 0.78 * day) * (0.35 + 0.65 * Math.exp(-depth / 11));
      color.copy(FOUL).lerp(CLEAR, clean).multiplyScalar(light);
      fog.color.copy(color);
      fog.density = THREE.MathUtils.lerp(FOUL_DENSITY, CLEAR_DENSITY, clean);
      dome.material.color.copy(color);
      dome.position.copy(camera.position);
      grade.uUnderColor.value.copy(color);
    },
  };
}
