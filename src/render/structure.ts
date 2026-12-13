import * as THREE from 'three';

/** Placeholder hard-surface outpost: habitat dome, panel base, antenna with an emissive beacon. */
export function createOutpost(): {
  group: THREE.Group;
  beacon: THREE.PointLight;
  halfExtents: THREE.Vector3;
} {
  const group = new THREE.Group();
  const hull = new THREE.MeshStandardMaterial({ color: 0xb9bcc0, roughness: 0.45, metalness: 0.75 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2b2f34, roughness: 0.6, metalness: 0.6 });
  const glow = new THREE.MeshStandardMaterial({
    color: 0x111111,
    emissive: 0x7dffb0,
    emissiveIntensity: 4,
  });
  const warn = new THREE.MeshStandardMaterial({ color: 0xd9822b, roughness: 0.5, metalness: 0.4 });

  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
    return m;
  };

  add(new THREE.CylinderGeometry(5.2, 5.6, 0.7, 24), dark, 0, 0.35, 0);
  const dome = add(new THREE.SphereGeometry(3.4, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), hull, 0, 0.7, 0);
  dome.scale.y = 0.9;
  // ribs
  for (let i = 0; i < 6; i++) {
    const rib = add(new THREE.TorusGeometry(3.42, 0.07, 6, 32, Math.PI), dark, 0, 0.7, 0);
    rib.rotation.y = (i * Math.PI) / 6;
    rib.scale.y = 0.9;
  }
  // window band
  add(new THREE.CylinderGeometry(3.38, 3.38, 0.35, 32, 1, true), glow, 0, 1.6, 0).material = glow;
  // side module + door
  add(new THREE.BoxGeometry(2.4, 2.0, 2.8), hull, 4.3, 1.4, 0.8);
  add(new THREE.BoxGeometry(0.1, 1.5, 1.0), glow, 5.55, 1.2, 0.8);
  add(new THREE.BoxGeometry(2.6, 0.18, 3.0), warn, 4.3, 2.45, 0.8);
  // solar array
  for (let i = 0; i < 3; i++) {
    const p = add(
      new THREE.BoxGeometry(2.6, 0.08, 1.5),
      new THREE.MeshStandardMaterial({ color: 0x1b2d4a, roughness: 0.25, metalness: 0.9 }),
      -5.2,
      1.6,
      -3 + i * 1.8,
    );
    p.rotation.z = 0.5;
  }
  // antenna mast with beacon
  add(new THREE.CylinderGeometry(0.08, 0.14, 7, 8), dark, -2, 3.5, -3.2);
  const bulb = add(new THREE.SphereGeometry(0.22, 12, 8), glow, -2, 7.1, -3.2);
  bulb.castShadow = false;
  const beacon = new THREE.PointLight(0x7dffb0, 40, 22, 2);
  beacon.position.set(-2, 7.1, -3.2);
  group.add(beacon);

  return { group, beacon, halfExtents: new THREE.Vector3(5.2, 1.4, 5.2) };
}
