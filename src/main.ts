import * as THREE from 'three';
import { Physics } from './physics/physics';
import { PlayerBody, type PlayerInput } from './physics/player';
import { createEnvironment } from './render/environment';
import { createPost } from './render/post';
import { createOutpost } from './render/structure';
import { TerrainRenderer } from './render/terrain';
import { heightAt } from './sim/terrain';
import { FixedStepper, SIM_DT, applyCommand, createWorld, stepWorld } from './sim/world';

const params = new URLSearchParams(location.search);
const world = createWorld(Number(params.get('seed') ?? 1337));
applyCommand(world, { type: 'setTerraform', value: Number(params.get('t') ?? 0) });

const canvas = document.getElementById('game') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.1, 1500);
const env = createEnvironment(scene);
const post = createPost(renderer, scene, camera);
const terrain = new TerrainRenderer(world.seed, 3);
scene.add(terrain.group);

const OUTPOST_Z = -14;
const outpost = createOutpost();
const baseY = heightAt(0, OUTPOST_Z, world.seed);
outpost.group.position.set(0, baseY, OUTPOST_Z);
scene.add(outpost.group);

const physics = await Physics.create(world.seed);
physics.addStaticBox(0, baseY + 1.6, OUTPOST_Z, 4.6, 1.6, 4.6);
physics.addStaticBox(4.3, baseY + 1.4, OUTPOST_Z + 0.8, 1.3, 1.0, 1.5);

// Prime terrain + colliders around the spawn so the first frame is complete.
const spawnZ = 6;
for (let i = 0; i < 30; i++) {
  terrain.update(0, spawnZ, 100);
  physics.update(0, spawnZ, 9);
}
const player = new PlayerBody(physics, 0, heightAt(0, spawnZ, world.seed) + 1.5, spawnZ);

let yaw = 0;
let pitch = 0;
const keys = new Set<string>();
const input = (): PlayerInput => ({
  moveX: (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0),
  moveZ: (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0),
  jump: keys.has('Space'),
  sprint: keys.has('ShiftLeft') || keys.has('ShiftRight'),
  yaw,
});

addEventListener('keydown', (e) => keys.add(e.code));
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
const startEl = document.getElementById('start')!;
startEl.addEventListener('click', () => canvas.requestPointerLock());
document.addEventListener('pointerlockchange', () =>
  document.body.classList.toggle('playing', document.pointerLockElement === canvas),
);
addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== canvas) return;
  yaw -= e.movementX * 0.0022;
  pitch = Math.max(-1.5, Math.min(1.5, pitch - e.movementY * 0.0022));
});

const slider = document.getElementById('terraform') as HTMLInputElement;
const tval = document.getElementById('tval')!;
slider.value = String(Math.round(world.terraform * 100));
slider.addEventListener('input', () =>
  applyCommand(world, { type: 'setTerraform', value: Number(slider.value) / 100 }),
);

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  post.resize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});

// Screenshot / debug hooks: ?cam=x,y,z,yaw,pitch (degrees) and ?hud=0
const camOverride = params.get('cam')?.split(',').map(Number);
if (camOverride) {
  yaw = THREE.MathUtils.degToRad(camOverride[3] ?? 0);
  pitch = THREE.MathUtils.degToRad(camOverride[4] ?? 0);
  const [x, y, z] = camOverride;
  physics.update(x, z, 9);
  terrain.update(x, z, 100);
  player.teleport(x, y, z);
}
if (params.get('hud') === '0') document.getElementById('hud')!.style.display = 'none';

const stepper = new FixedStepper(SIM_DT);
let shown = world.terraform;
let last = performance.now();
let fpsAcc = 0;
let fpsFrames = 0;
const stats = document.getElementById('stats')!;
const euler = new THREE.Euler(0, 0, 0, 'YXZ');

function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = (now - last) / 1000;
  last = now;

  const alpha = stepper.advance(dt, (step) => {
    stepWorld(world);
    player.step(step, input());
  });
  physics.update(player.pos.x, player.pos.z, 1);
  terrain.update(player.pos.x, player.pos.z, 1);

  shown += (world.terraform - shown) * Math.min(1, dt * 4);
  terrain.terraform.value = shown;
  const eye = player.eye(alpha);
  camera.position.set(eye[0], eye[1], eye[2]);
  euler.set(pitch, yaw, 0);
  camera.quaternion.setFromEuler(euler);

  env.apply(shown, camera.position);
  outpost.beacon.intensity = 30 + Math.sin(now * 0.004) * 12;
  renderer.toneMappingExposure = env.grade.exposure;
  post.bloom.strength = env.grade.bloom;
  post.grade.uniforms.uSat.value = env.grade.sat;
  tval.textContent = `${Math.round(shown * 100)}%`;

  post.composer.render();

  fpsAcc += dt;
  fpsFrames++;
  if (fpsAcc >= 0.5) {
    const i = renderer.info;
    stats.textContent = `${Math.round(fpsFrames / fpsAcc)} fps\n${i.render.calls} draws · ${(i.render.triangles / 1000).toFixed(0)}k tris\n${terrain.loadedChunks} chunks`;
    fpsAcc = 0;
    fpsFrames = 0;
  }
}
requestAnimationFrame(frame);

(window as unknown as { __game: unknown }).__game = { world, player, camera, renderer };
