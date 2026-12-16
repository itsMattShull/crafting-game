import * as THREE from 'three';
import { loadRockKit } from './render/rocks';
import { loadVegKit } from './render/vegkit';
import { GroundCover } from './render/groundcover';
import { Physics } from './physics/physics';
import { PlayerBody, type PlayerInput } from './physics/player';
import { BuildingRenderer, lampMaterial } from './render/buildings';
import { MachineRenderer, machineGlow, type MachineInstance } from './render/machines';
import { CropVisuals } from './render/crops';
import { Mist } from './render/mist';
import {
  CROP_KINDS,
  CROP_STAGE_SECONDS,
  MACHINE_DATA,
  MACHINE_FAMILIES,
  aimMachineRay,
  cropStage,
  findMachinePlacement,
  isStatic,
  machineBox,
  nearMachine,
  type CropKind,
  type Machine,
  type MachinePlacement,
} from './sim/machines';
import { createEnvironment } from './render/environment';
import { createPost } from './render/post';
import { QUALITY, QUALITY_ORDER, initialQuality, saveQuality, type QualityName } from './render/quality';
import { Benchmark, Profiler } from './render/perf';
import { TerrainRenderer, waterLevel } from './render/terrain';
import { createWater } from './render/water';
import {
  PIECES,
  aimRay,
  findPlacement,
  footprint,
  nearStructure,
  doorAtRay,
  structureAt,
  padOf,
  terrainHeight,
  type PieceType,
  type Placement,
} from './sim/build';
import { heightAt, landmarkFloor } from './sim/terrain';
import { Landmarks } from './render/landmarks';
import { CacheRenderer } from './render/caches';
import { Viewmodel } from './render/viewmodel';
import { ITEMS } from './sim/items';
import { DIG_SECONDS } from './sim/caches';
import { LANDMARKS, SPAWN, inVaultAir } from './sim/landmark-data';
import { createBuildMenu } from './ui/buildmenu';
import { audio } from './audio/engine';
import { GameAudio, type Surface } from './audio/game-audio';
import { stepVitals, respawnPlayer } from './sim/survival';
import { createHud } from './ui/hud';
import { createBackpack } from './ui/backpack';
import './ui/ui.css';
import { FixedStepper, SIM_DT, addStarterBase, applyCommand, createWorld, stepWorld } from './sim/world';
import { collectExtras, restoreExtras, writeSave, type SaveData } from './save/store';
import { createPauseMenu, hideLoading, runStartMenu, type StartChoice } from './ui/menus';
import { closeMenu, isMenuOpen, isPaused, openMenu, setPaused } from './ui/state';

const params = new URLSearchParams(location.search);
// Debug/screenshot URLs skip the start menu and never write saves. ?menu=0 forces this.
const DEBUG_PARAMS = [
  'cam',
  'build',
  'machines',
  'bench',
  't',
  'time',
  'seed',
  'base',
  'spreaders',
  'perf',
  'hud',
  'freeze',
];
const debugBoot = params.get('menu') === '0' || DEBUG_PARAMS.some((k) => params.has(k));
const startChoice: StartChoice = debugBoot ? { mode: 'new', name: 'Debug', slot: -1 } : await runStartMenu();
const loadedSave: SaveData | null = startChoice.mode === 'load' ? startChoice.save : null;
const world = createWorld(Number(params.get('seed') ?? 1337));
if (loadedSave) Object.assign(world, loadedSave.world);
else {
  applyCommand(world, { type: 'setTerraform', value: Number(params.get('t') ?? 0) });
}
if (!loadedSave && !params.has('rich')) {
  // The player wakes with almost nothing: enough scrap for a first dome, the rest is out there to be found
  for (const k of ['alloy', 'clay', 'fiber', 'cell', 'circuit', 'polymer', 'seed']) delete world.items[k];
  world.items.scrap = 16;
  world.items.silica = 8;
}
world.growRate = Number(params.get('grow') ?? 1);
if (params.get('free') === '1') world.free = true; // debug: building costs nothing
if (params.has('time') && !loadedSave)
  applyCommand(world, { type: 'setTime', hour: Number(params.get('time')) });
const waterWarp = Number(params.get('waterwarp') ?? 1); // debug: speed up the water rise
const freezeTime = params.get('freeze') === '1';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.info.autoReset = false;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.setSize(innerWidth, innerHeight);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.1, 1500);
const sunNdc = new THREE.Vector3();
const env = createEnvironment(scene, renderer);
await loadRockKit();
await loadVegKit();
const terrain = new TerrainRenderer(world.seed, 3);
scene.add(terrain.group);
// Machine-grown grass/flowers. Debug: ?spreaders=x,z,kind,level;... (kind g|f) until the machines exist.
const groundCover = new GroundCover(terrain.terraform, (x, z) => heightAt(x, z, world.seed));
scene.add(groundCover.group);
(params.get('spreaders') ?? '')
  .split(';')
  .filter(Boolean)
  .forEach((t, i) => {
    const [x, z, k, l] = t.split(',');
    groundCover.set({
      id: `dbg${i}`,
      kind: k === 'f' ? 'flower' : 'grass',
      level: Math.min(4, Math.max(1, Number(l) || 1)) as 1 | 2 | 3 | 4,
      x: Number(x),
      z: Number(z),
    });
  });
const post = createPost(renderer, scene, camera, terrain.terraform, { ao: params.get('ao') !== '0' });
const water = createWater(scene);
{
  // in-the-moment alert only: no forecasts or markers (design decision), just a warning and the rise itself
  const toast = document.createElement('div');
  toast.style.cssText =
    'position:fixed;top:14%;left:50%;transform:translateX(-50%);padding:8px 18px;border-radius:6px;background:rgba(10,30,40,.72);color:#cfeeff;font:600 15px system-ui;letter-spacing:.04em;opacity:0;transition:opacity .6s;pointer-events:none;z-index:20';
  document.body.appendChild(toast);
  let hide = 0;
  water.onEvent((e) => {
    toast.textContent =
      e.phase === 'warning'
        ? 'The water will rise in 2 minutes'
        : e.phase === 'rising'
          ? 'The water is rising'
          : 'The water has settled';
    toast.style.opacity = '1';
    clearTimeout(hide);
    hide = window.setTimeout(() => (toast.style.opacity = '0'), e.phase === 'rising' ? 8000 : 5000);
  });
}
water.material.uniforms.uSunDir.value = env.sunDir;
water.material.uniforms.uHorizon.value = env.horizon;
water.material.uniforms.uZenith.value = env.zenith;
water.material.uniforms.uSunColor.value = env.sunColor;
water.material.uniforms.uFogColor.value = env.fog.color;

const machines = new MachineRenderer();
scene.add(machines.group);
const crops = new CropVisuals();
const mist = new Mist();
scene.add(mist.points);

// ---- quality presets ----------------------------------------------------------------------------
let quality: QualityName = initialQuality(params.get('quality'));
let activeLamps: number = QUALITY[quality].lamps;
function applyQuality(name: QualityName) {
  quality = name;
  saveQuality(name);
  const q = QUALITY[name];
  const pr = Math.min(devicePixelRatio * q.resolutionScale, q.maxPixelRatio);
  renderer.setPixelRatio(pr);
  post.composer.setPixelRatio(pr);
  renderer.setSize(innerWidth, innerHeight);
  post.resize(innerWidth, innerHeight);
  env.setShadowMap(q.shadowMap);
  env.setReflections(q.reflectionSize, q.reflectionIntervalMs);
  post.setEffects({ aoSamples: params.get('ao') === '0' ? 0 : q.aoSamples, bloom: q.bloom, smaa: q.smaa });
  terrain.radius = q.terrainRadius;
  terrain.vegRadius = q.vegRadius;
  terrain.vegDensity = q.vegDensity;
  terrain.resetVegetation();
  activeLamps = q.lamps;
  machines.options = { drawRadius: q.machineDraw, animRadius: q.machineAnim };
  mist.density = q.mist;
  qualitySelect.value = name;
}
const qualitySelect = document.getElementById('quality') as HTMLSelectElement;
qualitySelect.innerHTML = QUALITY_ORDER.map((n) => `<option value="${n}">${QUALITY[n].label}</option>`).join(
  '',
);
qualitySelect.addEventListener('change', () => {
  applyQuality(qualitySelect.value as QualityName);
  qualitySelect.blur();
});
applyQuality(quality);

terrain.blocked = (x, z) =>
  nearStructure(world.structures, x, z, 2.5) ||
  nearMachine(world.machines, x, z, 1.2) ||
  LANDMARKS.some((l) => {
    const dx = x - l.x;
    const dz = z - l.z;
    const r = Math.hypot(l.foot.x1 - l.foot.x0, l.foot.z1 - l.foot.z0) / 2 + 3;
    return dx * dx + dz * dz < r * r;
  });
const buildings = new BuildingRenderer();
scene.add(buildings.group);

// A small pool of real lights placed at the nearest structures (fixed count => no shader recompiles).
const lamps = Array.from({ length: QUALITY.high.lamps }, () => {
  const l = new THREE.PointLight(0xffd2a0, 0, 16, 2);
  scene.add(l);
  return l;
});

const physics = await Physics.create(world.seed);
// Dust Basin landmarks. The Vault (bay 7 and its airlock) is where the player wakes; the rest stream in behind it.
const landmarks = new Landmarks(world.seed);
scene.add(landmarks.group);
landmarks.onDoor = (open) => {
  const [x, y, z] = landmarks.vaultPoint(0, 1.3, 4.75);
  audio.play('hatch', { pos: [x, y, z], volume: open ? 0.8 : 0.6 });
};
await landmarks.load('vault');
physics.setSolids('lm:vault', landmarks.items.get('vault')!.solids);
void landmarks.loadRest();
const caches = new CacheRenderer(world.seed);
scene.add(caches.group);
void caches.load();
const viewmodel = new Viewmodel();
void viewmodel.load();
const spawnX = SPAWN.x;
const spawnZ = SPAWN.z;
// ?base=x,z adds a pre-built starter base (used to test building on slopes); the real game starts with nothing
if (params.has('base') && !loadedSave) {
  const baseAt = params.get('base')!.split(',').map(Number);
  addStarterBase(world, baseAt[0], baseAt[1]);
}
terrain.onProps = (key, solids) => physics.setProps(key, solids);

// Debug: ?machines=type,x,z,rot;... places machines (type is a key of MACHINE_DATA, e.g. grass_2 or grow_cell)
(params.get('machines') ?? '')
  .split(';')
  .filter(Boolean)
  .forEach((t) => {
    const [type, x, z, rot] = t.split(',');
    if (MACHINE_DATA[type] && !loadedSave)
      applyCommand(world, {
        type: 'placeMachine',
        machine: type,
        aimX: Number(x),
        aimZ: Number(z),
        rot: Number(rot ?? 0),
      });
  });

let builtKey = '';
let machineKey = '';
const coverTypes = new Map<number, string>();
let footprints = new Map<number, (typeof world.structures)[number]>();
const invalidate = (st: (typeof world.structures)[number]) => {
  const f = footprint(st);
  terrain.invalidateRect(f.x0 - 3, f.z0 - 3, f.x1 + 3, f.z1 + 3);
  // the ground under and around the piece is levelled (or restored), so reshape terrain and colliders there
  const p = padOf(st, world.seed);
  dirty.push([p.x0 - p.fall, p.z0 - p.fall, p.x1 + p.fall, p.z1 + p.fall]);
};
const dirty: [number, number, number, number][] = [];
function syncMachines() {
  // cheap change signature: ids, types and working flags
  let h = world.machines.length;
  for (const m of world.machines)
    h =
      (Math.imul(h, 31) +
        m.id * 7 +
        m.type.length * 131 +
        m.type.charCodeAt(m.type.length - 1) +
        (m.working ? 1 : 0)) |
      0;
  const key = String(h);
  if (key === machineKey) return;
  machineKey = key;
  machines.sync(world.machines);
  physics.syncMachines(world.machines);
  // grass and flower machines spread ground cover around themselves
  const live = new Set<number>();
  for (const m of world.machines) {
    const d = MACHINE_DATA[m.type];
    if (d.family !== 'grass' && d.family !== 'flower') continue;
    live.add(m.id);
    if (coverTypes.get(m.id) === m.type) continue;
    coverTypes.set(m.id, m.type);
    const b = machineBox(m);
    groundCover.set({
      id: `m${m.id}`,
      kind: d.family === 'grass' ? 'grass' : 'flower',
      level: d.level as 1 | 2 | 3 | 4,
      x: b.cx,
      z: b.cz,
    });
  }
  for (const id of [...coverTypes.keys()])
    if (!live.has(id)) {
      groundCover.remove(`m${id}`);
      coverTypes.delete(id);
    }
}

function syncStructures() {
  syncMachines();
  const key = `${world.nextId}:${world.structures.length}:${world.doors.map((d) => (d.open ? 'o' : 'c') + d.id).join('')}`;
  if (key === builtKey) return;
  builtKey = key;
  // rebuild props where pieces were added or removed
  const now = new Map(world.structures.map((st) => [st.id, st]));
  for (const [id, st] of footprints) if (!now.has(id)) invalidate(st);
  for (const [id, st] of now) if (!footprints.has(id)) invalidate(st);
  footprints = now;
  const field = terrainHeight(world);
  terrain.field = field;
  physics.field = field;
  for (const r of dirty.splice(0)) {
    terrain.reshapeRect(...r);
    physics.reshapeRect(...r);
  }
  buildings.sync(world.structures, world.doors);
  physics.syncStructures(world.structures, world.doors);
}
syncStructures();

for (let i = 0; i < 30; i++) {
  terrain.update(spawnX, spawnZ, 100);
  physics.update(spawnX, spawnZ, 9);
}
const player = new PlayerBody(physics, spawnX, landmarkFloor('vault', world.seed) + 1.1, spawnZ);

let yaw = SPAWN.yawRad;
let pitch = 0;
if (loadedSave) {
  const p = loadedSave.player;
  yaw = p.yaw;
  pitch = p.pitch;
  terrain.update(p.x, p.z, 100);
  physics.update(p.x, p.z, 9);
  player.teleport(p.x, p.y, p.z);
  restoreExtras(loadedSave.extras);
}
const keys = new Set<string>();
const noInput = (): PlayerInput => ({ moveX: 0, moveZ: 0, jump: false, sprint: false, yaw: 0 });
const input = (): PlayerInput =>
  isMenuOpen()
    ? { moveX: 0, moveZ: 0, jump: false, sprint: false, yaw }
    : {
        moveX: (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0),
        moveZ: (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0),
        jump: keys.has('Space'),
        sprint: keys.has('ShiftLeft') || keys.has('ShiftRight'),
        yaw,
      };

// ---- build mode -------------------------------------------------------------------------------
type BuildTab = 'structures' | 'machines';
let buildMode = params.get('build') === '1';
let buildTab: BuildTab = params.get('tab') === 'machines' ? 'machines' : 'structures';
let selected: PieceType = (params.get('piece') as PieceType) ?? 'room';
let variant = Number(params.get('variant') ?? 0);
let freeRot = 0;
let placement: Placement | null = null;
// machines tab: a family (Grass Spreader, Grow Cell, ...), its level, and the crop a Grow Cell will be planted with
let famIdx = Math.max(
  0,
  MACHINE_FAMILIES.findIndex((f) => f.family === params.get('machine')),
);
let levelIdx = 0;
let machineRot = 0;
let machinePlacement: MachinePlacement | null = null;
let cropPick: CropKind = 'berry';
const machineType = () => {
  const f = MACHINE_FAMILIES[famIdx];
  return f.types[Math.min(levelIdx, f.types.length - 1)];
};
const hotbar = document.getElementById('hotbar')!;
function renderHotbar() {
  // while placing, no item list: just the build ghost and a one-line reminder
  hotbar.style.display = buildMode ? 'flex' : 'none';
  const name = buildTab === 'machines' ? MACHINE_DATA[machineType()].label : PIECES[selected].label;
  hotbar.innerHTML = `<div class="hint">${name} · Click place · Right-click remove · R rotate · Esc: back to construction menu</div>`;
}
renderHotbar();
const buildMenu = createBuildMenu({
  world,
  unlockAll: params.get('unlock') === 'all',
  relock: () => {
    if (!isMenuOpen()) void canvas.requestPointerLock?.();
  },
  onSelect: (r) => {
    buildMode = true;
    if (r.kind === 'piece') {
      buildTab = 'structures';
      selected = r.type as PieceType;
      variant = 0;
    } else {
      buildTab = 'machines';
      famIdx = Math.max(
        0,
        MACHINE_FAMILIES.findIndex((f) => f.types.includes(r.type)),
      );
      levelIdx = Math.max(0, MACHINE_FAMILIES[famIdx].types.indexOf(r.type));
    }
    renderHotbar();
  },
});
addEventListener('keydown', (e) => {
  if (e.repeat) return;
  if (e.code === 'KeyQ') {
    if (buildMenu.isOpen() || !isMenuOpen()) buildMenu.toggle();
  } else if (e.code === 'Escape' && buildMenu.isOpen()) buildMenu.close();
});

// HUD: harvested food, and a prompt for the machine under the crosshair
const machineHud = document.createElement('div');
machineHud.id = 'machine-hud';
document.getElementById('hud')!.appendChild(machineHud);
const machinePrompt = document.createElement('div');
machinePrompt.id = 'machine-prompt';
document.getElementById('hud')!.appendChild(machinePrompt);

// ---- survival HUD and backpack ----------------------------------------------------------------
const hud = createHud(document.getElementById('hud')!);
const foodIds = ['berry', 'potato', 'gourd'] as const;
const backpack = createBackpack(document.body, {
  items: () => {
    const all: Record<string, number> = { ...world.items };
    for (const f of foodIds) if (world.inventory[f] > 0) all[f] = (all[f] ?? 0) + world.inventory[f];
    return all;
  },
  player: () => world.player,
  equip: (id) => void applyCommand(world, { type: 'equipGear', id }),
  unequip: (slot) => void applyCommand(world, { type: 'unequipGear', slot }),
  use: (id) => void applyCommand(world, { type: 'useItem', id }),
  onOpen: () => {
    keys.clear();
    document.exitPointerLock();
  },
  onClose: () => canvas.requestPointerLock(),
});
const lootLabel = (k: string) =>
  k === 'water_flask'
    ? 'Water Flask'
    : k === 'oxygen_canister'
      ? 'Oxygen Canister'
      : (ITEMS[k as keyof typeof ITEMS]?.label ?? k);
function openCache(site: {
  id: number;
  kind: string;
  x: number;
  y: number;
  z: number;
  loot: Record<string, number>;
}) {
  if (site.kind === 'dust_mound' && viewmodel.held !== 'shovel') {
    vitalsToast('Equip the Shovel to dig this up (press 2)');
    return;
  }
  const secs = caches.open(site.id);
  if (site.kind === 'dust_mound') viewmodel.dig(DIG_SECONDS, performance.now() / 1000);
  const at: [number, number, number] = [site.x, site.y + 0.4, site.z];
  audio.play(site.kind === 'dust_mound' ? 'dig-stroke' : 'pry', { pos: at });
  setTimeout(() => {
    if (!applyCommand(world, { type: 'collectCache', id: site.id })) return;
    audio.play('cache-open', { pos: at });
    audio.play('pickup-small', { pos: at, volume: 0.7 });
    const t = document.createElement('div');
    t.style.cssText =
      'position:fixed;top:26%;left:50%;transform:translateX(-50%);padding:10px 22px;border-radius:6px;background:rgba(14,30,24,.82);color:#d8f3dc;font:600 16px system-ui;z-index:20;pointer-events:none;transition:opacity 1s;text-align:center';
    t.textContent =
      'Found: ' +
      Object.entries(site.loot)
        .map(([k, n]) => `${n} ${lootLabel(k)}`)
        .join(' � ');
    document.body.appendChild(t);
    setTimeout(() => (t.style.opacity = '0'), 4200);
    setTimeout(() => t.remove(), 5400);
  }, secs * 1000);
}
const cachePrompt = document.createElement('div');
cachePrompt.style.cssText =
  'position:fixed;left:50%;top:58%;transform:translateX(-50%);padding:6px 14px;border-radius:5px;background:rgba(0,0,0,.55);color:#fff;font:600 15px system-ui;z-index:15;pointer-events:none;display:none';
document.body.appendChild(cachePrompt);

function vitalsToast(text: string) {
  const t = document.createElement('div');
  t.style.cssText =
    'position:fixed;top:22%;left:50%;transform:translateX(-50%);padding:10px 22px;border-radius:6px;background:rgba(40,12,10,.8);color:#ffd9d4;font:600 16px system-ui;z-index:20;pointer-events:none;transition:opacity 1s';
  t.textContent = text;
  document.body.appendChild(t);
  setTimeout(() => (t.style.opacity = '0'), 3500);
  setTimeout(() => t.remove(), 4600);
}

addEventListener('keydown', (e) => {
  if (isPaused()) return;
  if (e.code === 'Tab') {
    e.preventDefault();
    if (e.repeat) return;
    if (backpack.isOpen) backpack.close();
    else if (!isMenuOpen() && !isPaused() && document.pointerLockElement === canvas) backpack.open();
    return;
  }
  if (e.code === 'Escape' && backpack.isOpen) {
    backpack.close();
    return;
  }
  if (isMenuOpen()) return;
  keys.add(e.code);
  if (e.code === 'KeyB') {
    buildMode = !buildMode;
    renderHotbar();
  }
  if (!buildMode && (e.code === 'Digit1' || e.code === 'Digit2'))
    viewmodel.equip(e.code === 'Digit1' ? 'hand' : 'shovel');
  if (buildMode && e.code === 'KeyR') {
    if (buildTab === 'machines') machineRot++;
    else if (placement?.snapped) variant++;
    else freeRot++;
  }
  // machine interaction works in or out of build mode
  if (document.pointerLockElement === canvas && !e.repeat) {
    const m = currentAim().machine;
    const door = doorAtRay(world.doors, aimOrigin, aimDir);
    const cache = !m && !door ? caches.aim(camera.position, fwd, world.collected) : null;
    if (e.code === 'KeyE' && cache) openCache(cache);
    if (e.code === 'KeyE' && door && !m) {
      applyCommand(world, { type: 'toggleDoor', id: door.id });
      audio.play('hatch', { pos: [door.x, door.y + 1.2, door.z], volume: 0.7 });
      syncStructures();
    }
    if (e.code === 'KeyC') {
      cropPick = CROP_KINDS[(CROP_KINDS.indexOf(cropPick) + 1) % CROP_KINDS.length];
    } else if (m) {
      if (e.code === 'KeyF') {
        if (m.type === 'grow_cell') {
          audio.play(m.crop ? 'pickup-small' : 'seed-plant', { pos: [m.x, m.y + 0.5, m.z] });
          if (!m.crop) applyCommand(world, { type: 'plantCrop', id: m.id, crop: cropPick });
          else applyCommand(world, { type: 'harvest', id: m.id });
        }
      } else if (e.code === 'KeyT') {
        audio.play('hatch', { pos: [m.x, m.y + 0.5, m.z], volume: 0.6 });
        applyCommand(world, { type: 'toggleMachine', id: m.id });
      } else if (e.code === 'KeyU') applyCommand(world, { type: 'levelMachine', id: m.id, delta: 1 });
      else if (e.code === 'KeyJ') applyCommand(world, { type: 'levelMachine', id: m.id, delta: -1 });
      syncStructures();
    }
  }
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('mousedown', (e) => {
  if (!buildMode || document.pointerLockElement !== canvas) return;
  const ray = currentAim();
  if (buildTab === 'machines') {
    if (e.button === 0 && machinePlacement) {
      const ok = applyCommand(world, {
        type: 'placeMachine',
        machine: machinePlacement.type,
        aimX: ray.aimX,
        aimZ: ray.aimZ,
        rot: machineRot,
      });
      if (ok) audio.play('place-item', { pos: [ray.aimX, camera.position.y - 1, ray.aimZ] });
      else if (machinePlacement.valid) buildMenu.say('Not enough resources');
    } else if (e.button === 2 && ray.machine) {
      audio.play('build-remove', { pos: [ray.aimX, camera.position.y - 1, ray.aimZ] });
      applyCommand(world, { type: 'removeMachine', id: ray.machine.id });
    }
    syncStructures();
    return;
  }
  if (e.button === 0 && placement) {
    const ok = applyCommand(world, {
      type: 'place',
      piece: selected,
      aimX: ray.aimX,
      aimZ: ray.aimZ,
      variant,
      rot: freeRot,
    });
    if (ok)
      audio.play(placement.snapped ? 'build-snap' : 'place-item', {
        pos: [ray.aimX, camera.position.y - 1, ray.aimZ],
      });
    else if (placement.valid) buildMenu.say('Not enough resources');
    syncStructures();
  } else if (e.button === 2 && doorAtRay(world.doors, aimOrigin, aimDir)) {
    const door = doorAtRay(world.doors, aimOrigin, aimDir)!;
    audio.play('build-remove', { pos: [door.x, door.y + 1, door.z] });
    applyCommand(world, { type: 'removeDoor', id: door.id });
    syncStructures();
  } else if (e.button === 2 && ray.hit?.structure) {
    audio.play('build-remove', { pos: [ray.aimX, camera.position.y - 1, ray.aimZ] });
    applyCommand(world, { type: 'remove', id: ray.hit.structure.id });
    syncStructures();
  }
});

const euler = new THREE.Euler(0, 0, 0, 'YXZ');
const fwdTmp = new THREE.Vector3();
const fwd = new THREE.Vector3();
const aimOrigin: [number, number, number] = [0, 0, 0];
const aimDir: [number, number, number] = [0, 0, 0];
function currentAim(): {
  hit: ReturnType<typeof aimRay>;
  machine: Machine | null;
  aimX: number;
  aimZ: number;
} {
  fwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
  aimOrigin[0] = camera.position.x;
  aimOrigin[1] = camera.position.y;
  aimOrigin[2] = camera.position.z;
  aimDir[0] = fwd.x;
  aimDir[1] = fwd.y;
  aimDir[2] = fwd.z;
  const hit = aimRay(world, aimOrigin, aimDir);
  // a machine in front of the terrain or building hit is what the player is pointing at
  const mh = aimMachineRay(world.machines, aimOrigin, aimDir);
  const hitDist = hit
    ? Math.hypot(
        hit.point[0] - camera.position.x,
        hit.point[1] - camera.position.y,
        hit.point[2] - camera.position.z,
      )
    : Infinity;
  const machine = mh && mh.dist <= hitDist + 0.3 ? mh.machine : null;
  const aimX = hit ? hit.point[0] : camera.position.x + fwd.x * 8;
  const aimZ = hit ? hit.point[2] : camera.position.z + fwd.z * 8;
  return { hit, machine, aimX, aimZ };
}

/** One line about the machine under the crosshair, and the food counter. */
function machineText(m: Machine | null): string {
  if (!m) return '';
  const d = MACHINE_DATA[m.type];
  const parts = [
    `${d.label}${d.level ? ` · level ${d.level}` : ''}${isStatic(m.type) ? '' : m.working ? '' : ' (paused)'}`,
  ];
  if (m.type === 'grow_cell') {
    if (!m.crop) parts.push(`F plant ${cropPick} · C change crop`);
    else {
      const { stage, ripe } = cropStage(m.crop.growth);
      parts.push(
        ripe
          ? `${m.crop.kind} ripe · F harvest`
          : `${m.crop.kind} stage ${stage}/3 · ${Math.max(0, Math.ceil((CROP_STAGE_SECONDS * 3 - m.crop.growth) / world.growRate))}s left`,
      );
    }
  }
  if (!isStatic(m.type)) parts.push('T pause/resume');
  if (d.family === 'grass' || d.family === 'flower' || d.family === 'storage')
    parts.push('U upgrade · J downgrade');
  return parts.join(' · ');
}
let hudKey = '';

const startEl = document.getElementById('start')!;
startEl.addEventListener('click', () => canvas.requestPointerLock());

// ---- saving, pause menu ---------------------------------------------------------------------------
let playSeconds = loadedSave?.playSeconds ?? 0;
const createdAt = loadedSave?.createdAt ?? Date.now();
const saveSlot = startChoice.mode === 'load' ? startChoice.save.slot : startChoice.slot;
const saveName = startChoice.mode === 'load' ? startChoice.save.name : startChoice.name;
const savingEnabled = !debugBoot && saveSlot >= 0;
let lastSaveAt = performance.now();

async function saveGame(): Promise<void> {
  if (!savingEnabled) return;
  await writeSave({
    v: 1,
    name: saveName,
    slot: saveSlot,
    createdAt,
    savedAt: Date.now(),
    playSeconds: Math.round(playSeconds),
    world,
    player: { x: player.pos.x, y: player.pos.y, z: player.pos.z, yaw, pitch },
    extras: collectExtras(),
  });
  lastSaveAt = performance.now();
}

let entered = false;
let hinted = false;
let quitting = false;
const pauseMenu = createPauseMenu({
  resume: () => resumeGame(),
  save: saveGame,
  quit: async () => {
    quitting = true;
    try {
      await saveGame();
    } catch (err) {
      quitting = false;
      throw err;
    }
    location.reload(); // back to the start menu with everything freshly reset
  },
  setQuality: (q) => applyQuality(q),
  devPanel: document.getElementById('panel') ?? undefined,
});
function openPause() {
  if (isMenuOpen('pause')) return;
  keys.clear();
  setPaused(true);
  openMenu('pause');
  pauseMenu.open();
  if (document.pointerLockElement) document.exitPointerLock();
}
function resumeGame() {
  setPaused(false);
  closeMenu('pause');
  pauseMenu.close();
  canvas.requestPointerLock();
}
document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  document.body.classList.toggle('playing', locked);
  if (locked) {
    entered = true;
    if (!loadedSave && !debugBoot && !hinted) {
      hinted = true;
      const h = document.createElement('div');
      h.style.cssText =
        'position:fixed;left:50%;bottom:16%;transform:translateX(-50%);max-width:560px;padding:14px 22px;border-radius:8px;background:rgba(10,18,20,.78);color:#e9f1ee;font:500 16px/1.5 system-ui;z-index:20;pointer-events:none;text-align:center;transition:opacity 1.2s';
      h.innerHTML =
        '<b>Vault Nine, bay 7.</b> The air out there will not last: scavenge and come back to breathe.<br>' +
        'Walk to the airlock, then look for crates and mounds. <b>E</b> open � <b>2</b> Shovel � <b>Q</b> build � <b>Tab</b> backpack � <b>Esc</b> pause<br>' +
        'The amber light to the south is the Lantern.';
      document.body.appendChild(h);
      setTimeout(() => (h.style.opacity = '0'), 16000);
      setTimeout(() => h.remove(), 17500);
    }
    if (isMenuOpen('pause')) {
      setPaused(false);
      closeMenu('pause');
      pauseMenu.close();
    }
    return;
  }
  // Lost the mouse. Esc (or any other cause) opens the pause menu unless another menu took the mouse on purpose.
  setTimeout(() => {
    if (!entered || quitting || isMenuOpen() || document.pointerLockElement === canvas) return;
    if (buildMode) {
      // Esc while placing a build item goes back to the construction menu, not the pause menu
      buildMode = false;
      renderHotbar();
      buildMenu.open();
      return;
    }
    openPause();
  }, 0);
});
// the browser refuses a re-lock right after Esc: fall back to the menu so nothing is lost
document.addEventListener('pointerlockerror', () => {
  if (entered && !quitting && !isMenuOpen('pause')) openPause();
});
addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && isMenuOpen('pause')) resumeGame();
});
// autosave: every 3 minutes, and when the tab is hidden or closed
setInterval(() => {
  if (!isPaused() && performance.now() - lastSaveAt > 180000) void saveGame().catch(() => {});
}, 15000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && entered && !quitting) void saveGame().catch(() => {});
});
addEventListener('pagehide', () => {
  if (entered && !quitting) void saveGame().catch(() => {});
});
hideLoading();
if (loadedSave || !debugBoot) startEl.querySelector('p')!.textContent = 'Click to enter the world';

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
const timeSlider = document.getElementById('hour') as HTMLInputElement;
const hval = document.getElementById('hval')!;
timeSlider.addEventListener('input', () =>
  applyCommand(world, { type: 'setTime', hour: Number(timeSlider.value) }),
);

addEventListener('resize', () => {
  applyQuality(quality);
  post.resize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});

// Screenshot / debug hooks: ?cam=x,y,z,yawDeg,pitchDeg  ?hud=0  ?time=hour  ?freeze=1  ?ao=0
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
// the restoration and time-of-day sliders are debug tools now (?debug=1)
if (!params.has('debug')) document.getElementById('panel')!.style.display = 'none';

// Landmark solids exist only near the player (big trimeshes), and the Vault airlock door blocks until it is open
const vaultDoorBox = (() => {
  const [x, y, z] = landmarks.vaultPoint(0, 1.3, 4.75);
  return { cx: x, cy: y, cz: z, hx: 1.2, hy: 1.4, hz: 0.14 };
})();
function syncLandmarks(dt: number, t: number) {
  landmarks.update(dt, player.pos.x, player.pos.z, t, env.night);
  physics.setBlock('door:vault', landmarks.airlockBlocked, vaultDoorBox);
  let built = 0;
  for (const l of landmarks.items.values()) {
    if (!l.loaded) continue;
    const key = `lm:${l.def.id}`;
    const d = Math.hypot(l.def.x - player.pos.x, l.def.z - player.pos.z);
    if (d < l.radius + 90 && !physics.hasSolids(key) && built < 1) {
      physics.setSolids(key, l.solids);
      built++;
    } else if (d > l.radius + 260 && physics.hasSolids(key) && l.def.id !== 'vault') physics.clearSolids(key);
  }
}

const gameAudio = new GameAudio();
const surfaceAt = (x: number, z: number): Surface => {
  if (nearStructure(world.structures, x, z, 0.2)) return 'metal';
  const h = heightAt(x, z, world.seed);
  if (h < waterLevel.value + 0.15) return 'water';
  return shown > 0.3 ? 'grass' : 'dust';
};
const stepper = new FixedStepper(SIM_DT);
let shown = world.terraform;
let last = performance.now();
const stats = document.getElementById('stats')!;
const benchEl = document.getElementById('bench')!;
const profiler = new Profiler(renderer, stats, document.getElementById('fps')!);
profiler.instrument(post.composer);
if (params.get('perf') === '2') profiler.mode = 2;
const bench = new Benchmark(
  profiler,
  applyQuality,
  () => quality,
  () =>
    `${profiler.gpuName} · ${innerWidth}x${innerHeight} @${devicePixelRatio}x · ${world.structures.length} pieces`,
);
let benchText = '';
bench.onDone = (text) => {
  benchText = text;
  console.log(text);
  benchEl.style.display = 'block';
  benchEl.textContent = `${text}\n\nPress Esc, then click this box to copy it. Paste it to Claude.`;
};
benchEl.addEventListener('click', () => {
  void navigator.clipboard?.writeText(benchText);
  benchEl.style.display = 'none';
});
addEventListener('keydown', (e) => {
  if (e.code === 'F3') {
    e.preventDefault();
    profiler.mode = profiler.mode === 1 ? 2 : 1;
  }
  if (e.code === 'F4') {
    e.preventDefault();
    benchEl.style.display = 'none';
    bench.start(performance.now());
  }
});
if (params.get('bench') === '1') setTimeout(() => bench.start(performance.now()), 2500);
let statsAcc = 0;
let gameClock = 0;
const hourText = (h: number) =>
  `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
const lampSort: { d: number; i: number }[] = [];
// interior lamps of the Vault hall and airlock (model-local x, y, z); they only reach the player when he is inside
const VAULT_LAMPS = [
  [0, 2.5, -2.2],
  [0.6, 2.5, 1.6],
  [0, 2.4, 6],
];
const vaultLampPos: [number, number, number][] = [];

function frame(now: number) {
  requestAnimationFrame(frame);
  // While the Esc menu is open nothing advances: dt is zero for the sim, physics, animation and shader clocks.
  const dt = isPaused() ? 0 : (now - last) / 1000;
  last = now;
  gameClock += dt;
  if (entered) playSeconds += dt;

  const alpha = stepper.advance(dt, (step) => {
    stepWorld(world, !freezeTime);
    if (isPaused()) return;
    player.step(step, isMenuOpen() ? noInput() : input());
    const px = player.pos.x;
    const pz = player.pos.z;
    stepVitals(world.player, step, {
      indoors:
        !!structureAt(world.structures, px, player.pos.y, pz) || inVaultAir(...landmarks.vaultLocal(px, pz)),
      terraform: world.terraform,
    });
    if (world.player.dead) {
      respawnPlayer(world.player);
      player.teleport(spawnX, landmarkFloor('vault', world.seed) + 1.1, spawnZ);
      yaw = SPAWN.yawRad;
      vitalsToast('You blacked out and woke up back at the start');
    }
  });
  physics.update(player.pos.x, player.pos.z, 1);
  terrain.update(player.pos.x, player.pos.z, 1);
  hud.update(world.player.vitals);
  syncStructures();
  syncLandmarks(dt, now / 1000);
  caches.update(dt, player.pos.x, player.pos.z, world.collected);
  viewmodel.update(
    dt,
    now / 1000,
    Math.hypot(player.pos.x - player.prev.x, player.pos.z - player.prev.z) * 60,
    env,
    innerWidth / innerHeight,
  );
  {
    camera.updateMatrixWorld();
    fwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
    const c = isMenuOpen() ? null : caches.aim(camera.position, fwd, world.collected);
    cachePrompt.style.display = c ? 'block' : 'none';
    if (c) cachePrompt.textContent = c.kind === 'dust_mound' ? 'E  Dig up the mound' : 'E  Open';
  }
  buildings.animate(dt);
  machines.update(dt, camera, QUALITY[quality].shadowMap > 0);
  crops.update(world.machines, machines.all, camera, gameClock);
  {
    const near: MachineInstance[] = [];
    if (mist.density > 0)
      for (const inst of machines.all.values()) if (machines.isNear(inst, camera, 40)) near.push(inst);
    mist.update(dt, camera, near, innerHeight * renderer.getPixelRatio());
  }

  shown += (world.terraform - shown) * Math.min(1, dt * 4);
  terrain.terraform.value = shown;
  const eye = player.eye(alpha);
  camera.position.set(eye[0], eye[1], eye[2]);
  euler.set(pitch, yaw, 0);
  camera.quaternion.setFromEuler(euler);

  fwdTmp.set(0, 0, -1).applyQuaternion(camera.quaternion);
  gameAudio.update({
    dt,
    paused: isPaused(),
    x: player.pos.x,
    y: eye[1],
    z: player.pos.z,
    grounded: player.grounded,
    sprint: keys.has('ShiftLeft') || keys.has('ShiftRight'),
    fwd: fwdTmp,
    terraform: shown,
    hour: world.time,
    surface: surfaceAt(player.pos.x, player.pos.z),
    indoors: structureAt(world.structures, player.pos.x, eye[1], player.pos.z, 0) !== null,
  });
  env.apply(shown, world.time, camera.position);
  water.update(shown, camera, dt * waterWarp);
  water.material.uniforms.uTime.value = gameClock;
  water.material.uniforms.uFogDensity.value = env.fog.density;
  water.material.uniforms.uDay.value = 1 - env.night;

  // artificial light ramps up at night; lamps glow a little by day
  lampMaterial.emissiveIntensity = 0.6 + env.night * 0.7;
  machineGlow.value = 0.7 + env.night * 0.9;
  lampSort.length = 0;
  world.structures.forEach((s, i) =>
    lampSort.push({ d: Math.hypot(s.x - camera.position.x, s.z - camera.position.z), i }),
  );
  VAULT_LAMPS.forEach((p, k) => {
    const [x, y, z] = landmarks.vaultPoint(p[0], p[1], p[2]);
    vaultLampPos[k] = [x, y, z];
    lampSort.push({ d: Math.hypot(x - camera.position.x, z - camera.position.z), i: -1 - k });
  });
  lampSort.sort((a, b) => a.d - b.d);
  lamps.forEach((l, k) => {
    const e = k < activeLamps ? lampSort[k] : undefined;
    l.visible = k < activeLamps;
    if (e && e.i < 0) {
      const p = vaultLampPos[-1 - e.i];
      l.position.set(p[0], p[1], p[2]);
      l.intensity = 45;
    } else if (e) {
      const s = world.structures[e.i];
      l.position.set(s.x, s.y + PIECES[s.type].h - 0.5, s.z);
      l.intensity = 1.2 + env.night * 5;
    } else l.intensity = 0;
  });

  // build ghost
  const aim = buildMode || document.pointerLockElement === canvas ? currentAim() : null;
  if (buildMode && aim && buildTab === 'structures') {
    placement = findPlacement(world, selected, aim.aimX, aim.aimZ, variant, freeRot);
    buildings.showGhost(placement);
  } else {
    placement = null;
    buildings.showGhost(null);
  }
  if (buildMode && aim && buildTab === 'machines') {
    machinePlacement = findMachinePlacement(world, machineType(), aim.aimX, aim.aimZ, machineRot);
    machines.showGhost(machinePlacement);
  } else {
    machinePlacement = null;
    machines.showGhost(null);
  }
  {
    const f = world.inventory;
    const text = `Food · berries ${f.berry} · potatoes ${f.potato} · gourds ${f.gourd}`;
    const aimDoor = aim && !aim.machine ? doorAtRay(world.doors, aimOrigin, aimDir) : null;
    const prompt = aimDoor ? `E: ${aimDoor.open ? 'close' : 'open'} door` : machineText(aim?.machine ?? null);
    const k = text + '|' + prompt;
    if (k !== hudKey) {
      hudKey = k;
      machineHud.textContent = text;
      machinePrompt.textContent = prompt;
    }
  }

  renderer.toneMappingExposure = env.grade.exposure;
  post.bloom.strength = env.grade.bloom;
  post.grade.uniforms.uSat.value = env.grade.sat;
  {
    const sp = sunNdc.copy(camera.position).addScaledVector(env.sunDir, 800).project(camera);
    post.grade.uniforms.uSun.value.set(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5);
    const lowSun = Math.exp(-Math.pow(env.sunDir.y / 0.35, 2));
    post.grade.uniforms.uRay.value = sp.z < 1 && env.sunDir.y > -0.03 ? 0.35 + lowSun * 0.9 : 0;
    post.grade.uniforms.uRayColor.value.copy(env.sunColor);
  }
  post.grade.uniforms.uTime.value = gameClock % 10;
  tval.textContent = `${Math.round(shown * 100)}%`;
  hval.textContent = hourText(world.time);
  if (document.activeElement !== timeSlider) timeSlider.value = String(world.time);

  renderer.info.reset(); // autoReset is off so draw/triangle counts cover every pass, not just the last
  const r0 = performance.now();
  post.composer.render();
  if (viewmodel.ready && viewmodel.visible && !isMenuOpen()) {
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(viewmodel.scene, viewmodel.camera);
    renderer.autoClear = true;
  }
  profiler.cpuRenderMs += (performance.now() - r0 - profiler.cpuRenderMs) * 0.1;
  profiler.tick(now);
  const benchStatus = bench.tick(now);

  statsAcc += dt;
  if (statsAcc >= 0.25) {
    statsAcc = 0;
    profiler.render(
      `${QUALITY[quality].label} quality · ${terrain.loadedChunks} chunks · ${world.structures.length} pieces` +
        (benchStatus ? `\n${benchStatus}` : '') +
        (profiler.mode === 1 ? '\nF3 details · F4 benchmark · Q build' : ''),
    );
  }
}
requestAnimationFrame(frame);

(window as unknown as { __game: unknown }).__game = {
  audio,
  gameAudio,
  world,
  landmarks,
  caches,
  physics,
  applyCommand,
  syncStructures,
  player,
  camera,
  renderer,
  structureAt,
  post,
  env,
  terrain,
  profiler,
  setLook: (y: number, p: number) => {
    yaw = y;
    pitch = p;
  },
};
