import * as THREE from 'three';
import { loadRockKit } from './render/rocks';
import { loadVegKit } from './render/vegkit';
import { GroundCover } from './render/groundcover';
import { DrownedCity } from './render/drowned-city';
import { buildDrownedWorks } from './render/drowned-works';
import { drownedPropStandIns } from './render/drowned-props';
import { GroveRenderer } from './render/grove';
import { HiveFx, type HiveView } from './render/hive';
import { HabitatFx, type HabitatView } from './render/habitat';
import { CoopFx, type CoopView } from './render/coop';
import { GlimmerFx, type GlimmerView } from './render/glimmer';
import { PufframFx, type PufframSoundId, type ShedView } from './render/puffram';
import {
  NEST_SLOTS,
  PET_SEARCH_SECONDS,
  isPetDark,
  isPetNight,
  nestFull,
  nestOf,
  petName,
  stepPet,
} from './sim/pet';
import {
  PUFF_MAX,
  PUFF_SECONDS,
  isShed,
  puffsOf,
  readyToShear,
  woolOf,
  woolSecondsLeft,
  type Puff,
} from './sim/puffram';
import { animalNav, headingThrough, setAnimalSolids, setPetObstacles, type Walker } from './sim/petnav';
import { insideShell } from './sim/drowned-city';
import { shellAt } from './sim/companions';
import { AlgaeFx, type AlgaeView } from './render/algae';
import { isNursery, nurseryStatus, setGroveObstacles } from './sim/grove';
import { Physics } from './physics/physics';
import { createBoating } from './boating';
import { RustyPlanks } from './render/rusty-planks';
import { SILT_SPEED, inSilt } from './sim/silt';
import { aimFloating, isBoatType, standingOn } from './sim/floating';
import { createCompanions } from './companions';
import { isHaulOut, isRoost } from './sim/companions';
import { EYE_HEIGHT, PlayerBody, type PlayerInput, type SwimWater } from './physics/player';
import { BuildingRenderer, lampMaterial } from './render/buildings';
import { MachineRenderer, machineGlow, machineStandIns, type MachineInstance } from './render/machines';
import { itemStandIns } from './render/itemmodels';
import { warmEverything } from './render/warmup';
import { BeaconRenderer } from './render/beacons';
import { DecorRenderer, lampPosition } from './render/decor';
import { DroneRenderer, droneStandIns } from './render/drones';
import { bedSpawn, currentBed, isBed } from './sim/bed';
import { beaconColor, beaconName, compassMarkers, isBeacon } from './sim/beacons';
import { createCompass } from './ui/compass';
import { createBeaconPanel } from './ui/beacon';
import { createPetNamePanel } from './ui/petname';
import { CropVisuals } from './render/crops';
import { Mist } from './render/mist';
import {
  CROP_KINDS,
  CROP_STAGE_SECONDS,
  MACHINE_DATA,
  MACHINE_FAMILIES,
  aimMachineRay,
  PLANT_POT_GROW,
  cropStage,
  growerOf,
  bedsOf,
  isGrowCell,
  type Crop,
  type GrowerDef,
  findMachinePlacement,
  isPetNest,
  levelOf,
  levelFits,
  machineBox,
  nearMachine,
  needsGrass,
  type CropKind,
  type Machine,
  type MachinePlacement,
} from './sim/machines';
import { GLIMMER_SIZE } from './sim/machine-defs';
import { createEnvironment } from './render/environment';
import { createPost } from './render/post';
import { QUALITY, QUALITY_ORDER, initialQuality, saveQuality, type QualityName } from './render/quality';
import { Benchmark, Profiler } from './render/perf';
import { FarTerrain, TerrainRenderer, waterLevel } from './render/terrain';
import { installHeightFog, stormFog } from './render/heightfog';
import { createWater } from './render/water';
import { createFrostRiver, RIVER_THAW } from './render/frost-river';
import { createSnowfall } from './render/snowfall';
import {
  PIECES,
  aimRay,
  findPlacement,
  footprint,
  nearStructure,
  doorAtRay,
  isWindow,
  structureAt,
  padOf,
  terrainHeight,
  type PieceType,
  type Placement,
  rotXZ,
} from './sim/build';
import { BASIN_CENTRE, heightAt, landmarkFloor, worldToLocal } from './sim/terrain';
import { Landmarks } from './render/landmarks';
import { IceSeals } from './render/ice';
import { ICE_BY_ID, iceMelted, sealedAt } from './sim/ice';
import { CacheRenderer } from './render/caches';
import { BagRenderer } from './render/bags';
import { Viewmodel } from './render/viewmodel';
import {
  ITEMS,
  CRAFT_RECIPES,
  MENDER_RECIPES,
  KITCHEN_RECIPES,
  SCIENCE_RECIPES,
  TOOLS,
  type ItemId,
  TOOL_PATTERN_LOG,
  TOOL_UPGRADES,
  digLock,
  WORKBENCH_RECIPES,
  craftListed,
  itemListed,
  craftLevel,
  craftsUnlockedBetween,
  starterItems,
  toolStats,
  MACHINE_REACH,
  PIECE_REACH,
  type ToolId,
} from './sim/items';
import { SEED_ITEMS, seedCount } from './sim/seeds';
import { ASSEMBLER_RECIPES, ASSEMBLER_SECONDS, assemblerState, feedKey, stockOf } from './sim/assembler';
import {
  ANY_STOCK,
  DRONES_MAX,
  DRONES_WITH_DOCK,
  DRONE_CARRY,
  canCollect,
  droneCount,
  idleDrones,
  isDroneDock,
} from './sim/drones';
import { isScanner, scanReport, sweepDone } from './sim/scanner';
import { createScannerPanel, scanSummary } from './ui/scanner';
import { updateRipples } from './render/ripples';
import { inventorySlots, wearsCompass, WELL_FED_FOODS, canDiveDeep, wearsFins } from './sim/survival';
import { GroundItems, type GroundTarget } from './render/resources';
import { createContainerUI, type MachineInfo } from './ui/container';
import { createCrafterUI } from './ui/crafter';
import { itemMeta } from './ui/itemmeta';
import { iconHtml } from './ui/slots';
import { TOOL_SVG } from './ui/toolicons';
import { roomFor, slotsUsed } from './sim/inventory';
import { DIG_SECONDS } from './sim/caches';
import { LANDMARK_BY_ID, SPAWN, inLanternLane, inVaultAir, nearLandmark } from './sim/landmark-data';
import { GEAR, sameGroupSlot } from './data/gear';
import { getSettings, onSettingsChange } from './settings';
import { frameLimiter } from './render/framecap';
import { createBuildMenu } from './ui/buildmenu';
import { audio } from './audio/engine';
import { GameAudio, type Surface } from './audio/game-audio';
import { stepVitals } from './sim/survival';
import { createHud } from './ui/hud';
import { warmIcons } from './render/icons';
import { createGuide } from './ui/guide';
import { createVitalAlerts } from './ui/alerts';
import { playHud, prepaint, walkOut } from './ui/prepaint';
import { createUnlockPopup } from './ui/unlocks';
import { catchUp } from './sim/catchup';
import { createAwayZones } from './away-zones';
import { reachedLandmarks } from './sim/objectives';
import { viPerSecond, zoneFullVi } from './sim/vitality';
import { createBackpack } from './ui/backpack';
import { createArkConsole, createLogReader } from './ui/lore';
import { createTravelScreen, rowsOf } from './ui/travel';
import { ArkScene, type ArkTarget } from './flight/ark-scene';
import { createVeil, startCrossing } from './flight/crossing';
import {
  ARK_HOLD,
  ARK_HOLD_SLOTS,
  PLATFORM_COST,
  REFIT_COST,
  recommendedFor,
  arkHere,
  arkSpot,
  drownedVisited,
  openCourses,
  platformOf,
  canLaunch,
  freshTravel,
  inArkCabin,
  launchChecks,
  travelOf,
} from './sim/travel';
import {
  ARK_COST,
  DROWNED_ARRIVAL_NOTE,
  drownedExitOpen,
  FROST_ARRIVAL_NOTE,
  LOG_COUNT,
  WARDEN_KEY,
  foundIn,
  type LogId,
} from './sim/lore';
import { ARRIVAL_CRATE_ID } from './sim/frost-crate';
import { ANNEX_DOOR, INTERIOR_LAMPS } from './render/landmarks';
import './ui/ui.css';
import { createFrozenTags } from './render/frozen';
import { createColdFx } from './ui/coldfx';
import { coldRate, isHeated, isHeater, isNight, zoneStorm, zoneSurge } from './sim/cold';
import { Grapple, type GrappleTarget } from './render/grapple';
import {
  assemblerCanMake,
  dronesGrounded,
  FixedStepper,
  SIM_DT,
  addStarterBase,
  applyCommand,
  arkState,
  canBuildArk,
  hasKey,
  containerAccepts,
  containerSlots,
  createWorld,
  refreshBlueprints,
  linkedSources,
  linkedStorage,
  nearbyItems,
  packRoom,
  PACK,
  slotGrid,
  type SlotRef,
  plantCost,
  roomNear,
  stepWorld,
  worldVi,
} from './sim/world';
import { formatKw, powerState, usesEnergy } from './sim/energy';
import {
  BREATHER_RADIUS,
  COMPOST_SECONDS,
  CONDENSER_SECONDS,
  DESTROYER_SLOTS,
  EXTRACTOR_SECONDS,
  FIBER_PER_COMPOST,
  extractChoices,
  allExtractChoices,
  isCondenser,
  isCoreDrill,
  CORE_SECONDS,
  producerSlots,
  isHive,
  isAlgae,
  crustOf,
  isHabitat,
  habitatGrass,
  hoppersOf,
  HABITAT_RADIUS,
  GRASS_RADIUS,
  GRASS_CAP,
  HOPPER_MAX,
  HOPPER_SECONDS,
  isCoop,
  hensOf,
  HEN_MAX,
  HEN_SECONDS,
  COOP_EGG_CAP,
  COOP_FEATHER_CAP,
  EGG_SECONDS,
  FEATHER_SECONDS,
  ALGAE_RADIUS,
  ALGAE_SLOTS,
  ALGAE_SECONDS,
  hiveFlowers,
  busyHives,
  HIVE_RADIUS,
  HIVE_SEED_CAP,
  HIVE_HONEY_CAP,
  HIVE_HONEY_SECONDS,
  HIVE_SEED_SECONDS,
  MEADOW_SECONDS,
  isDestroyer,
  breatherAt,
  airBellAt,
  cuttableGrassAt,
  grassFullness,
  extractorOutput,
  isAssembler,
  isCompost,
  COMPOST_SLOTS,
  isCompostMk2,
  COMPOST_MK2_REACH,
  grassReady,
  grassWithin,
  isExtractor,
  isGrassSpreader,
  groundRadius,
  levelOfMachine,
} from './sim/production';
import { RadiusRing } from './render/radiusring';
import { floorsOf } from './render/floormarks';
import { MAX_MARKS, NearbyMarks, type Mark } from './render/nearbymarks';
import {
  reachOf,
  producersBeside,
  floorOf,
  isStorage,
  nearbyStorage,
  servedBy,
  usesNearby,
} from './sim/nearby';
import type { NearInfo } from './ui/nearpanel';
import { RECIPE_BY_KEY, formatViShort, lockReason, unlockedBetween } from './sim/recipes';
import { drawScreens } from './render/screens';
import { createExtractorBoards } from './render/extractorboard';
import { collectExtras, loadSave, restoreExtras, writeSave, type SaveData } from './save/store';
import { createPauseMenu, hideLoading, runStartMenu, type StartChoice } from './ui/menus';
import { ZONES, ZONE_IDS, setActiveZone, zoneOf, type ZoneId } from './sim/zone';
import { drainTarget, waterLevelOf } from './sim/drowned-water';
import { DIVE_LIMIT, FIN_SPEED, foulRate, immersion, SWIM_SPEED, type Immersion } from './sim/foul-water';
import { createUnderwater } from './render/underwater';
import { createTideChip } from './ui/tide';
import { frostSurface, type FrostSurface } from './sim/frost-terrain';
import { markZoneReady, setArrival, stashTravel, takeTravel, whenZoneReady } from './zone-travel';
import { closeMenu, escClosesMenus, isMenuOpen, isPaused, openMenu, setPaused } from './ui/state';
import { wheelStepper } from './ui/wheel';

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
  'zone',
  'ark',
  'arrive',
];
const debugBoot = params.get('menu') === '0' || DEBUG_PARAMS.some((k) => params.has(k));
// landing after a flight between zones: open the save the flight wrote, without the start menu
const flight = debugBoot ? null : takeTravel();
const flightSave = flight ? await loadSave(flight.slot).catch(() => null) : null;
if (flight && flightSave) setArrival({ from: flight.from });
const startChoice: StartChoice = debugBoot
  ? { mode: 'new', name: 'Debug', slot: -1 }
  : flightSave
    ? { mode: 'load', save: flightSave }
    : await runStartMenu();
const loadedSave: SaveData | null = startChoice.mode === 'load' ? startChoice.save : null;
const world = createWorld(Number(params.get('seed') ?? 1337));
if (loadedSave) {
  Object.assign(world, loadedSave.world);
  // machines always run now (the T pause/resume key is gone); older saves may hold paused ones
  for (const m of world.machines) m.working = true;
  // Vi levels may have been raised since it was saved: blueprints that no longer reach theirs lock again
  refreshBlueprints(world);
} else {
  // debug: ?zone=frost starts a new world already flown to that zone
  const to = params.get('zone') as ZoneId | null;
  if (to && ZONE_IDS.includes(to)) applyCommand(world, { type: 'travel', zone: to });
  applyCommand(world, { type: 'setTerraform', value: Number(params.get('t') ?? 0) });
  // debug: ?ark=built stands a finished Ark here; &arrive=1 plays the end of a flight into this zone
  if (params.get('ark') === 'built' || params.has('arrive')) {
    world.ark = { delivered: { ...ARK_COST }, built: true };
    world.travel = { ...freshTravel(), ark: zoneOf(world) };
    if (params.has('arrive'))
      Object.assign(world.travel, {
        flights: Number(params.get('arrive')) || 1,
        spent: true,
        // ?from= picks the zone flown from
        pending: (params.get('from') as ZoneId | null) ?? (zoneOf(world) === 'basin' ? 'frost' : 'basin'),
      });
  }
}
// one zone per page load: everything below (ground, landmarks, resources) is built for this one
const zone = zoneOf(world);
setActiveZone(zone);
const frost = zone === 'frost';
const basin = zone === 'basin';
const drowned = zone === 'drowned';
// every three.js loader reports here: the end of a flight waits for this to go quiet
let assetsLoading = false;
THREE.DefaultLoadingManager.onStart = () => (assetsLoading = true);
THREE.DefaultLoadingManager.onLoad = () => (assetsLoading = false);
/** Resolves once nothing has been loading for a second. */
function assetsIdle(): Promise<void> {
  return new Promise((done) => {
    let quiet = 0;
    const poll = setInterval(() => {
      quiet = assetsLoading ? 0 : quiet + 1;
      if (quiet < 4) return;
      clearInterval(poll);
      done();
    }, 250);
  });
}
// Ending a flight (or reopening a game closed during one): the crossing covers the screen while this zone builds.
const veil = createVeil();
const arriving = !!world.travel?.pending;
if (arriving) veil.set(1, 'white');
const crossing = arriving ? startCrossing(world.travel!.pending!, zone, veil) : null;
document.documentElement.classList.remove('arriving');
// The player wakes with an empty pack (the supply locker outside holds a Reclaimer's worth). ?rich=1 for testing.
if (!loadedSave && params.has('rich')) {
  world.items = { ...starterItems(), water_flask: 2, oxygen_canister: 1 };
  world.player.gear[1] = 'pack_mk2';
}
if (params.has('tools'))
  for (const t of params.get('tools')!.split(',') as ToolId[])
    if (!world.tools.includes(t)) world.tools.push(t);
world.growRate = Number(params.get('grow') ?? 1);
if (params.get('free') === '1') world.free = true; // debug: building costs nothing
// debug: every recipe unlocked (always re-read from the URL, so it never sticks to a save)
world.unlockAll = params.get('unlock') === 'all' || undefined;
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
// Opaque objects nearest first (three's default groups them by material first), with the ground last: walls,
// rocks and machines then hide the ground and props behind them before those are shaded. Inside the Vault this
// skips the whole basin behind the walls (about 2.5 ms of GPU time on a GTX 1660 at 3440x1440).
renderer.setOpaqueSort(
  (a, b) =>
    a.groupOrder - b.groupOrder ||
    a.renderOrder - b.renderOrder ||
    (a.object.userData.drawLast ? 1 : 0) - (b.object.userData.drawLast ? 1 : 0) ||
    a.z - b.z ||
    a.id - b.id,
);
renderer.setSize(innerWidth, innerHeight);

installHeightFog();
const scene = new THREE.Scene();
// far enough for the mountain rim on the other side of the basin
const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.1, 3600);
const sunNdc = new THREE.Vector3();
const env = createEnvironment(scene, renderer);
await loadRockKit();
await loadVegKit();
const terrain = new TerrainRenderer(world.seed, 3);
scene.add(terrain.group);
const farTerrain = new FarTerrain(
  world.seed,
  terrain.terraform,
  frost ? { x: 0, z: -250 } : drowned ? { x: -220, z: -150 } : BASIN_CENTRE,
  drowned ? 1700 : undefined,
  drowned ? 256 : undefined,
);
scene.add(farTerrain.mesh);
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
      level: Math.min(5, Math.max(1, Number(l) || 1)) as 1 | 2 | 3 | 4 | 5,
      x: Number(x),
      z: Number(z),
    });
  });
// Pollinator Hives: wildflowers spreading out from the Bloomers in reach, and bees flying between them
const hiveFx = new HiveFx(
  terrain.terraform,
  (x, z) => heightAt(x, z, world.seed),
  (x, y, z) =>
    y < waterLevel.value + 0.1 ||
    nearStructure(world.structures, x, z, 0.6) ||
    nearMachine(world.machines, x, z, 0.4),
);
scene.add(hiveFx.group);
// Algae Towers: crust on the ground and rocks, clear air, spores
const algaeFx = new AlgaeFx((x, z) => heightAt(x, z, world.seed), ALGAE_RADIUS);
scene.add(algaeFx.group);
// The habitat animals go round walls, machines and scenery, and into buildings by the doorways (sim/petnav.ts)
const walkerNav = (body: number) =>
  animalNav(
    () => world,
    (x, z) => physics.field(x, z),
    body,
  );
// Animal Habitats: dune hoppers grazing round them
const habitatFx = new HabitatFx(walkerNav(0.25));
scene.add(habitatFx.group);
void habitatFx.load();
// Hen Coops: hens pecking about round them
const coopFx = new CoopFx(walkerNav(0.2));
scene.add(coopFx.group);
void coopFx.load();
// Puffram grazing round each Shearing Shed (sim/puffram.ts counts them and grows their wool)
const pufframFx = new PufframFx(walkerNav(0.32));
scene.add(pufframFx.group);
void pufframFx.load();
// Glimmer, the pet of the level 3 Habitat (sim/pet.ts walks it; this draws it)
const glimmerFx = new GlimmerFx((x, z) => heightAt(x, z, world.seed));
scene.add(glimmerFx.group);
void glimmerFx.load();
// animals do not go paddling in the lake, and keep out of rocks, dead trees and landmarks as the player does
setPetObstacles((x, z) => heightAt(x, z, world.seed) < waterLevel.value + 0.05);
setAnimalSolids((x, y, z) => {
  if (terrain.propAt(x, z, 0.15) || physics.solidAt(x, y + 0.45, z, 0.2)) return true;
  // the Drowned City's buildings are walls to anything not up on the roof
  if (zone !== 'drowned' || !insideShell(x, z, world.seed, 0.15)) return false;
  const shell = shellAt(x, z, world.seed);
  return !shell || y < shell.roofY - 0.5;
});
// Sapling Nursery trees: the only living trees (sim/grove.ts); they keep out of rocks and the dead trees
const grove = new GroveRenderer(terrain.terraform);
scene.add(grove.group);
setGroveObstacles((x, z) => terrain.propAt(x, z));
let groveSolids = '';
const post = createPost(renderer, scene, camera, { ao: params.get('ao') !== '0' });
const water = createWater(scene);
// the basin's rising lakes: the other zones bring their own water
const river = frost ? createFrostRiver(world.seed) : null;
const snowfall = frost ? createSnowfall() : null;
if (snowfall) scene.add(snowfall.group);
if (river) {
  water.mesh.visible = false;
  scene.add(river.mesh);
}
// Drowned City: foul brown-green water that clears as the zone recovers, at the height the tide and drain give
if (drowned) {
  water.material.uniforms.uChop.value = 0.42;
  water.material.uniforms.uMurk.value.setRGB(0.075, 0.085, 0.045);
  water.material.uniforms.uDeep.value.setRGB(0.02, 0.12, 0.13);
  water.material.side = THREE.DoubleSide; // the player swims under it
  world.drain ??= drainTarget(worldVi(world));
  if (params.has('tide')) world.tideClock = Number(params.get('tide')); // debug: seconds into the tide cycle
  water.hold(waterLevelOf(world, worldVi(world), zoneFullVi()), 0, camera);
}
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
const extractorBoards = createExtractorBoards();
const beaconLights = new BeaconRenderer();
scene.add(beaconLights.group);
const decor = new DecorRenderer();
const drones = new DroneRenderer();
scene.add(drones.group);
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
  (basin && inLanternLane(x, z)) ||
  nearStructure(world.structures, x, z, 2.5) ||
  nearMachine(world.machines, x, z, 1.2) ||
  nearLandmark(x, z, zone);
const buildings = new BuildingRenderer();
scene.add(buildings.group);

// A small pool of real lights placed at the nearest structures (fixed count => no shader recompiles).
const lamps = Array.from({ length: QUALITY.high.lamps }, () => {
  const l = new THREE.PointLight(0xffd2a0, 0, 16, 2);
  scene.add(l);
  return l;
});

const physics = await Physics.create(world.seed);
// the Drowned City's buildings: detail and colliders stream in round the player
const city = drowned ? new DrownedCity(world.seed, terrain.terraform, physics) : null;
if (city) scene.add(city.group);
if (drowned) scene.add(buildDrownedWorks(world.seed, terrain.terraform, physics));
// Dust Basin landmarks. The Vault (bay 7 and its airlock) is where the player wakes; the rest stream in behind it.
const landmarks = new Landmarks(world.seed);
scene.add(landmarks.group);
landmarks.onDoor = (open) => {
  const [x, y, z] = landmarks.vaultPoint(0, 1.3, 4.75);
  audio.play('hatch', { pos: [x, y, z], volume: open ? 0.8 : 0.6 });
};
landmarks.onAutoDoor = (open, at) => audio.play('hatch', { pos: at, volume: open ? 0.8 : 0.6 });
landmarks.onAnnexDoor = (open) =>
  audio.play('hatch', {
    pos: landmarks.vaultPoint(ANNEX_DOOR[0], 1.3, ANNEX_DOOR[1]),
    volume: open ? 0.9 : 0.6,
    rate: 0.8,
  });
landmarks.annexUnlocked = !!world.annexOpen;
landmarks.setKeyTaken(hasKey(world, WARDEN_KEY));
if (basin) {
  await landmarks.load('vault');
  physics.setSolids('lm:vault', landmarks.items.get('vault')!.solids);
}
if (frost) {
  // the Ark lands on the Mast Station's deck: have it there before the first step
  await landmarks.load('mast_station');
  physics.setSolids('lm:mast_station', landmarks.items.get('mast_station')!.solids);
}
// drifts that thaw away take their collision with them (rebuilt on the next frame)
landmarks.onSolids = (id) => physics.clearSolids(`lm:${id}`);
const landmarksLoaded = landmarks.loadRest();
// Frost Spine: ice over the buildings until the zone is restored far enough to melt it (sim/ice.ts)
const iceSeals = frost ? new IceSeals(world.seed, physics) : null;
if (iceSeals) {
  scene.add(iceSeals.group);
  iceSeals.update(0, worldVi(world));
}
/** The cache under the crosshair; one behind unmelted ice cannot be reached. */
const aimCache = (from: THREE.Vector3, dir: THREE.Vector3) => {
  const c = caches.aim(from, dir);
  return c && frost && sealedAt(c.x, c.z, worldVi(world)) ? null : c;
};
const caches = new CacheRenderer(world.seed);
caches.height = (x, z) => (terrain.field ? terrain.field(x, z) : heightAt(x, z, world.seed));
scene.add(caches.group);
void caches.load();
physics.setCaches(caches.sites);
// bags dropped where the player died (sim: world.bags, contents in containers['bag:<id>'])
const bags = new BagRenderer();
scene.add(bags.group);
void bags.load();
const viewmodel = new Viewmodel();
void viewmodel.load();
const spawn = basin ? SPAWN : ZONES[zone].spawn;
const spawnX = spawn.x;
const spawnZ = spawn.z;
/** Feet-first height at the zone's spawn: bay 7's floor in the basin, the landing deck's ground elsewhere. */
const spawnY = () =>
  (basin ? landmarkFloor('vault', world.seed) : heightAt(spawnX, spawnZ, world.seed)) + 1.1;
// ?base=x,z adds a pre-built starter base (used to test building on slopes); the real game starts with nothing
if (params.has('base') && !loadedSave) {
  const baseAt = params.get('base')!.split(',').map(Number);
  addStarterBase(world, baseAt[0], baseAt[1]);
}
terrain.onProps = (key, solids) => physics.setProps(key, solids);
physics.builtChunk = (cx, cz) => terrain.dataOf(cx, cz);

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
/** set once there is a player to keep on top of ground that a building change reshapes */
let onGroundReshaped = () => {};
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
  // boats and Float Decks are drawn with the machines
  const drawn =
    world.boats?.length || world.decks?.length
      ? [...world.machines, ...(world.boats ?? []), ...(world.decks ?? [])]
      : world.machines;
  let h = drawn.length;
  for (const m of drawn)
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
  machines.sync(drawn);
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
    groundCover.set(
      {
        id: `m${m.id}`,
        kind: d.family === 'grass' ? 'grass' : 'flower',
        level: d.level as 1 | 2 | 3 | 4 | 5,
        x: b.cx,
        z: b.cz,
      },
      d.family === 'grass' ? grassFullness(m) : 1,
    );
  }
  for (const id of [...coverTypes.keys()])
    if (!live.has(id)) {
      groundCover.remove(`m${id}`);
      coverTypes.delete(id);
    }
  // no grass up through the straw of a Shearing Shed
  groundCover.setFloors(
    world.machines.filter(isShed).map((m) => {
      const [w, d] = m.rot & 1 ? [0.7, 1.4] : [1.4, 0.7];
      const [ox, oz] = rotXZ(0, -0.5, m.rot);
      return { x0: m.x + ox - w, x1: m.x + ox + w, z0: m.z + oz - d, z1: m.z + oz + d };
    }),
  );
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
  const reshaped = dirty.splice(0);
  for (const r of reshaped) {
    terrain.reshapeRect(...r);
    physics.reshapeRect(...r);
  }
  buildings.sync(world.structures, world.doors);
  physics.syncStructures(world.structures, world.doors);
  // taking a building away brings the old ground back, which may be higher than the floor the player stood on
  if (reshaped.length) onGroundReshaped();
}
syncStructures();

for (let i = 0; i < 30; i++) {
  terrain.update(spawnX, spawnZ, 100);
  physics.update(spawnX, spawnZ, 9);
}
city?.settle(spawnX, spawnZ);
const player = new PlayerBody(physics, spawnX, spawnY(), spawnZ);
onGroundReshaped = () => player.liftOntoGround();
/** Drowned City: the helm, and being carried by boats and decks (boating.ts). */
const boating = drowned
  ? createBoating({
      world,
      player,
      physics,
      machines,
      buildings,
      level: () => waterLevelOf(world, worldVi(world), zoneFullVi()),
      play: (id, at, volume) => audio.play(id, { pos: at, volume }),
      sustain: (id, volume, rate) => audio.sustain(id, volume > 0.01 && !isPaused(), { volume, rate }),
    })
  : null;
/** The rusted roof bridges that give way (render/rusty-planks.ts). */
const bridges = drowned ? new RustyPlanks(world.seed, physics) : null;
if (bridges) scene.add(bridges.group);
/** Drowned City: the Skerry and the Skimsail (companions.ts). */
const companions = drowned
  ? createCompanions({
      world,
      player,
      camera,
      toast,
      vi: () => worldVi(world),
      fullVi: () => zoneFullVi(),
      atHelm: () => !!boating?.helm,
      indoors: () =>
        !!structureAt(world.structures, player.pos.x, player.pos.y, player.pos.z) ||
        inArkCabin(world, player.pos.x, player.pos.y, player.pos.z),
      open: (key, title) => containerUI.open(key, title),
      openKey: () => containerUI.key,
      clear: (along) => {
        fwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
        return nothingBefore(along);
      },
    })
  : null;
if (companions) scene.add(companions.fx.group);
let bridgeTold = false;
let siltTold = false;
/** The boat whose helm E would take: the one aimed at, else the one underfoot. */
function helmTarget(aimed: Machine | null): Machine | null {
  if (!boating) return null;
  if (aimed && isBoatType(aimed.type) && boating.within(aimed)) return aimed;
  const under = standingOn(world.boats ?? [], player.pos.x, player.feetY, player.pos.z);
  return !aimed && under ? under : null;
}

let yaw = spawn.yawRad;
let pitch = 0;
if (loadedSave) {
  const p = loadedSave.player;
  yaw = p.yaw;
  pitch = p.pitch;
  terrain.update(p.x, p.z, 100);
  physics.update(p.x, p.z, 9);
  city?.settle(p.x, p.z);
  player.teleport(p.x, p.y, p.z);
  restoreExtras(loadedSave.extras);
  // never leave anyone shut inside the ice
  if (frost && sealedAt(p.x, p.z, worldVi(world))) player.teleport(spawnX, spawnY(), spawnZ);
}
// the Seed Ark: standing on its deck (either zone), its cabin, and the flights (src/flight/)
const arkScene = new ArkScene(
  {
    scene,
    physics,
    world,
    ground: (x, z) => heightAt(x, z, world.seed),
    player: () => ({ x: player.pos.x, y: player.pos.y, z: player.pos.z }),
    place: (x, y, z, to) => {
      terrain.update(x, z, 100);
      physics.update(x, z, 9);
      city?.settle(x, z);
      player.teleport(x, y, z);
      yaw = to;
      pitch = 0;
    },
    play: (id, volume = 1, rate = 1) => audio.play(id, { volume, rate }),
    sustain: (id, volume, rate = 1) => audio.sustain(id, volume > 0.01, { volume, rate }),
    cinematic: setCinematic,
    depart: (to) => void depart(to),
    arrived: () => {
      applyCommand(world, { type: 'arriveArk' });
      // no title card again: just a small note that a click gives the view back
      startEl.classList.add('resume');
      startEl.innerHTML = '<div class="resume-pill">Click to look around · E opens the ramp</div>';
      void saveGame().catch(() => {});
    },
  },
  import.meta.env.BASE_URL,
  veil,
);
// declared before rescue(): a save under the ground calls toast() while the game is still booting
let toastEl: HTMLElement | null = null;
let toastT = 0;
/** Somehow under the map: back to Vault Nine (the Seed Ark, or its landing site, in the other zones). */
function rescue() {
  const aboard = !basin && arkScene.wakeAboard();
  if (!aboard) {
    terrain.update(spawnX, spawnZ, 100);
    physics.update(spawnX, spawnZ, 9);
    player.teleport(spawnX, spawnY(), spawnZ);
    yaw = spawn.yawRad;
  }
  pitch = 0;
  const where = aboard ? 'aboard the Seed Ark' : basin ? 'in Vault Nine' : 'at the landing site';
  toast(`You fell through the ground. You are back ${where}`, 'warn');
}
if (loadedSave) {
  // a bag dropped while falling lies deep under the map: bring it up to where it can be reached
  for (const b of world.bags ?? [])
    if (physics.groundAbove(b.x, b.y + 1.5, b.z) !== null) b.y = physics.groundAbove(b.x, b.y, b.z)!;
  // a save made while falling: don't carry on falling
  physics.update(player.pos.x, player.pos.z, 9);
  if (player.fellThrough) rescue();
}
let arkTarget: ArkTarget | null = null;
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
        pitch,
        down: keys.has('KeyC'),
      };

// ---- build mode -------------------------------------------------------------------------------
type BuildTab = 'structures' | 'machines';
let buildMode = params.get('build') === '1';
/** build mode with nothing to place: F in the construction menu, just for taking things apart */
let takingApart = false;
let buildTab: BuildTab = params.get('tab') === 'machines' ? 'machines' : 'structures';
let selected: PieceType = (params.get('piece') as PieceType) ?? 'room';
let variant = Number(params.get('variant') ?? 0);
let freeRot = 0;
let placement: Placement | null = null;
// machines tab: a family (Grass Spreader, Grow Cell, ...) and its level
let famIdx = Math.max(
  0,
  MACHINE_FAMILIES.findIndex((f) => f.family === params.get('machine')),
);
let levelIdx = 0;
let machineRot = 0;
let machinePlacement: MachinePlacement | null = null;
const machineType = () => {
  const f = MACHINE_FAMILIES[famIdx];
  return f.types[Math.min(levelIdx, f.types.length - 1)];
};
const hotbar = document.getElementById('hotbar')!;
function renderHotbar() {
  // while placing, no item list: just the build ghost and a one-line reminder
  hotbar.style.display = buildMode ? 'flex' : 'none';
  const name = buildTab === 'machines' ? MACHINE_DATA[machineType()].label : PIECES[selected].label;
  hotbar.innerHTML = takingApart
    ? '<div class="hint">Take apart · Aim and press F · Right-click stop · Esc back to the construction menu</div>'
    : `<div class="hint">${name} · Click place · R rotate · F take apart · Right-click stop building · Esc back to the construction menu</div>`;
}
renderHotbar();
/** Grab the mouse again after a menu closes. Browsers refuse this after Esc (it is not a user gesture), in which
 * case play simply carries on and the next click takes the mouse back (no pause menu). */
/**
 * Take the mouse (inside a click). With the Full screen setting the page also goes full screen and locks the keyboard:
 * that is the only way browsers let Esc reach the game, so Esc can close menus without dropping the mouse.
 */
function capture() {
  relock();
  if (getSettings().fullscreen) enterFullscreen();
}
function enterFullscreen() {
  const el = document.documentElement;
  if (document.fullscreenElement || !el.requestFullscreen) return void lockKeys();
  el.requestFullscreen({ navigationUI: 'hide' })
    .then(lockKeys)
    .catch(() => {});
}
function lockKeys() {
  const kb = (navigator as unknown as { keyboard?: { lock?: (k: string[]) => Promise<void> } }).keyboard;
  kb?.lock?.(['Escape']).catch(() => {});
}
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement)
    (navigator as unknown as { keyboard?: { unlock?: () => void } }).keyboard?.unlock?.();
});
onSettingsChange((s) => {
  if (!s.fullscreen && document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  else if (s.fullscreen && entered && !document.fullscreenElement) enterFullscreen();
});
function relock() {
  if (isMenuOpen()) return;
  try {
    const r = canvas.requestPointerLock() as unknown as Promise<void> | undefined;
    r?.catch?.(() => {});
  } catch {
    /* refused: the click-to-resume overlay is showing */
  }
}
const buildMenu = createBuildMenu({
  world,
  unlockAll: params.get('unlock') === 'all',
  relock,
  onSelect: (r) => {
    buildMode = true;
    takingApart = false;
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

// HUD: harvested food, and a prompt for the machine under the crosshair
const machineHud = document.createElement('div');
machineHud.id = 'machine-hud';
document.getElementById('hud')!.appendChild(machineHud);
const machinePrompt = document.createElement('div');
machinePrompt.id = 'machine-prompt';
document.getElementById('hud')!.appendChild(machinePrompt);

// ---- survival HUD, backpack, containers -------------------------------------------------------------
const frozenTags = frost ? createFrozenTags() : null;
if (frozenTags) scene.add(frozenTags.group);
const hazardKind = frost ? 'cold' : drowned ? 'foul' : 'dust';
const hud = createHud(document.getElementById('hud')!, hazardKind);
// food and honey are pictured from their 3D models: load those in the background before the pack is first opened
// top left: Vitality Index and the opening to-do list; centre: low water/air/health warnings
const guide = createGuide(document.getElementById('hud')!);
const compass = createCompass(document.getElementById('hud')!);
guide.onDone = () => audio.play('ui-notify', { volume: 0.55 });
const vitalAlerts = createVitalAlerts((id) => audio.play(id, { volume: 0.75 }), hazardKind);
const coldFx = frost
  ? createColdFx(document.body, (phase) =>
      audio.play(phase === 'warning' ? 'surge-warning' : 'surge-hit', { volume: 0.9 }),
    )
  : null;
/** Frost Spine: does a heat source reach the player (a heater, or the Ark's cabin)? */
let warmNow = false;
const unlockPopup = createUnlockPopup();
/** Highest Vi already checked for new blueprints; null until the first check, so a loaded game announces nothing. */
let viSeen: number | null = null;
/** Announce the blueprints the basin's Vi has just unlocked (nothing in the debug unlock-all or free-build modes). */
function checkUnlocks() {
  const vi = worldVi(world);
  if (viSeen !== null && vi > viSeen && params.get('unlock') !== 'all' && !world.free) {
    // blueprints brought from a zone already left are not announced again
    const kept = world.blueprints ?? [];
    const fresh = unlockedBetween(viSeen, vi).filter((r) => r.frostGate || !kept.includes(r.key));
    const crafts = craftsUnlockedBetween(viSeen, vi).filter((r) => !kept.includes(r.id));
    if (fresh.length || crafts.length) {
      unlockPopup.show(fresh, vi, crafts);
      audio.play('stage-up', { volume: 0.8 });
    }
  }
  viSeen = Math.max(viSeen ?? vi, vi);
}
let guideAcc = 1;
let powerOk: boolean | null = null;
let containerTick = 0;
let screenTick = 0;
const LANDMARK_NAMES: Record<string, string> = {
  lantern: 'the Lantern',
  pumphouse: 'the Pumphouse',
  bone_orchard: 'the Bone Orchard',
  launch_platform: 'the Launch Platform',
  mast_station: 'Mast Station',
  lock_works: 'the Lock and Engine Works',
  icebreaker: 'the icebreaker',
  saltfall: 'Saltfall',
  sea_barrier: 'the Sea Barrier',
  road_bridge: 'the Road Bridge',
  glacier_camp: 'Glacier Camp',
  high_camp: 'High Camp',
  ferry_terminal: 'the Ferry Terminal',
  lowmarket: 'Lowmarket',
  glasshouse: 'Glasshouse Hill',
  exchange: 'the Exchange',
  central_station: 'Central Station',
  twin_towers: 'the Twin Towers',
  gatehouse: 'the Gatehouse at the Locks',
  signal_tower: 'the Signal Tower',
};
/** Say so once when the Grapple's pattern turns up (it comes with a log, not with Vi). */
let grapplePatternSeen: boolean | null = null;
function checkGrapplePattern() {
  const has = !!world.logs?.includes(TOOL_PATTERN_LOG.grapple!);
  if (grapplePatternSeen === false && has && !world.tools.includes('grapple'))
    toast('New pattern: the Grapple. Craft it in your backpack (Tab)', 'good');
  grapplePatternSeen = has;
}
const foodIds = ['berry', 'potato', 'gourd'] as const;
const packItems = () => {
  const all: Record<string, number> = {};
  for (const [k, n] of Object.entries(world.items)) if (n > 0) all[k] = n;
  for (const f of foodIds) if (world.inventory[f] > 0) all[f] = (all[f] ?? 0) + world.inventory[f];
  return all;
};
/** Drag and drop between slots (sim moveItem); a soft click when it lands. */
const moveSlot = (from: SlotRef, to: SlotRef): boolean => {
  const ok = applyCommand(world, { type: 'moveItem', from, to });
  if (ok) audio.play('place-item', { volume: 0.35, jitter: 0.08 });
  if (ok) bagEmptied(from.inv);
  return ok;
};
const packGrid = () => slotGrid(world, PACK) ?? [];
const movePack = (from: number, to: number) => moveSlot({ inv: PACK, slot: from }, { inv: PACK, slot: to });
const backpack = createBackpack(document.body, {
  items: packItems,
  grid: packGrid,
  move: movePack,
  player: () => world.player,
  equip: (id) => {
    if (applyCommand(world, { type: 'equipGear', id })) audio.play('place-item', { volume: 0.5 });
    else if (world.player.gear.includes(id)) toast(`You are already wearing a ${GEAR[id].label}`);
    else if (sameGroupSlot(world.player.gear, id) < 0 && !world.player.gear.includes(null))
      toast('Every gear slot is full');
    else toast('That smaller pack would not hold everything you carry');
  },
  unequip: (slot) => {
    if (!applyCommand(world, { type: 'unequipGear', slot })) toast('Your backpack is full');
  },
  use: (id) => {
    if (applyCommand(world, { type: 'useItem', id }) && WELL_FED_FOODS.has(id))
      toast('Well Fed: your health drains half as fast for 10 minutes', 'good');
  },
  tools: () => world.tools,
  craftGear: (id) => {
    const ok = applyCommand(world, { type: 'craftGear', id });
    if (ok) {
      audio.play('craft-complete', { volume: 0.8 });
      toast(
        world.player.gear.includes(id)
          ? `${GEAR[id].label} crafted and equipped. Your air lasts much longer outside`
          : `${GEAR[id].label} crafted. Equip it from your backpack`,
        'good',
      );
    }
    return ok;
  },
  toolLock: (tool) => {
    const pattern = TOOL_PATTERN_LOG[tool];
    if (!pattern || world.free || world.unlockAll) return null;
    // nothing to grapple in the Dust Basin
    if (basin) return 'hide';
    if (world.logs?.includes(pattern)) return null;
    return frost ? 'Pattern not found yet: look for it at the Lock and Engine Works' : 'hide';
  },
  craft: (tool) => {
    const ok = applyCommand(world, { type: 'craftTool', tool });
    if (ok) {
      audio.play('craft-complete', { volume: 0.8 });
      renderToolbar();
      toast(`${TOOLS[tool].label} crafted. Press ${toolKey(tool)} to hold it`, 'good');
    }
    return ok;
  },
  logs: () => world.logs ?? [],
  keys: () => world.keys ?? [],
  readLog: (id) => logReader.show(id),
  hasCrateNote: () => !basin && world.collected.includes(ARRIVAL_CRATE_ID),
  readCrateNote: () => showCrateNote(),
  onOpen: () => {
    keys.clear();
    document.exitPointerLock();
  },
  onClose: relock,
});
const overlayHooks = {
  onOpen: () => {
    keys.clear();
    document.exitPointerLock();
  },
  onClose: relock,
};
const logReader = createLogReader(overlayHooks);
const crateNote = drowned ? DROWNED_ARRIVAL_NOTE : FROST_ARRIVAL_NOTE;
const showCrateNote = () => logReader.showNote(crateNote.title, crateNote.author, crateNote.body);
const beaconPanel = createBeaconPanel({
  ...overlayHooks,
  change: (id, label, color) => {
    applyCommand(world, { type: 'setBeacon', id, label, color });
  },
});
const scannerPanel = createScannerPanel({ ...overlayHooks, world: () => world });
const petPanel = createPetNamePanel({
  ...overlayHooks,
  done: (name) => applyCommand(world, { type: 'petName', name }),
});

/** Is the crosshair on Glimmer, close enough to touch and with nothing solid in between? */
function aimingAtPet(): boolean {
  const p = world.pet;
  if (!p || !nestOf(world)) return false;
  const asleep = p.mode === 'sleep';
  fwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
  const to = petTo.set(p.x, p.y + (asleep ? 0.18 : 0.32) * GLIMMER_SIZE, p.z).sub(camera.position);
  const along = to.dot(fwd);
  if (along < 0.2 || along > 3.6) return false;
  // a nest rim and pile can still be picked out around a sleeping one
  if (to.addScaledVector(fwd, -along).length() > (asleep ? 0.2 : 0.32) * GLIMMER_SIZE) return false;
  return nothingBefore(along);
}
/** Is there no ground or building in the way within `along` metres of the crosshair? */
function nothingBefore(along: number): boolean {
  const hit = aimRay(world, [camera.position.x, camera.position.y, camera.position.z], [fwd.x, fwd.y, fwd.z]);
  if (!hit) return true;
  const h = hit.point;
  return (
    Math.hypot(h[0] - camera.position.x, h[1] - camera.position.y, h[2] - camera.position.z) > along - 0.35
  );
}
const petTo = new THREE.Vector3();
/** E on Glimmer. */
function touchPet() {
  const p = world.pet!;
  const carried = p.carry;
  if (!applyCommand(world, { type: 'petStroke' })) {
    if (carried) toast(`Your backpack is full, so ${petName(world)} holds on to it`);
    return;
  }
  if (carried) {
    audio.play('pickup-small', { volume: 0.5 });
    toast(`${petName(world)} drops ${itemMeta(carried).label} into your hand`, 'good');
  }
  if (!p.met) petPanel.open('');
}
function whistle() {
  const p = world.pet;
  const dog = p && nestOf(world);
  if (!dog && !companions?.any()) return;
  audio.play('glimmer-whistle', { volume: 0.6 });
  companions?.whistle();
  if (!dog) return;
  if (Math.hypot(p.x - player.pos.x, p.z - player.pos.z) > 70)
    toast(`${petName(world)} is too far away to hear you`);
  else applyCommand(world, { type: 'petWhistle' });
}
/** The crosshair line for Glimmer. */
function petText(): string {
  const p = world.pet!;
  const name = petName(world);
  if (p.carry) return `${name} · E take what it found · V whistle`;
  if (p.mode === 'sleep') return `${name} is fast asleep · E stroke gently`;
  if (p.mode === 'petted') return `${name} · E again for a belly rub`;
  return `${name} · E stroke · V whistle`;
}
/** The Puffram at the crosshair, close enough to touch and with nothing solid in between. */
function aimedPuff(): { m: Machine; i: number; puff: Puff } | null {
  if (!world.machines.some(isShed)) return null;
  fwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
  const at = pufframFx.aim(camera.position, fwd);
  const m = at && world.machines.find((x) => x.id === at.id);
  const puff = m && puffsOf(m)[at!.i];
  return m && puff && nothingBefore(at!.dist) ? { m, i: at!.i, puff } : null;
}
/** Seconds of holding on it takes to shear a full coat, and how short a press still counts as a stroke. */
const SHEAR_HOLD = 2.4;
const TAP = 0.22;
/** A Puffram under the player's hand: held down it is shorn, let go at once it is stroked. */
let shearing: { id: number; i: number; t: number; mouse: boolean } | null = null;
const handAt = new THREE.Vector3();
/** E or a click on a Puffram. */
function touchPuff(at: { m: Machine; i: number; puff: Puff }, mouse: boolean) {
  if (readyToShear(at.puff)) shearing = { id: at.m.id, i: at.i, t: 0, mouse };
  else pufframFx.pet(at.m.id, at.i, camera.position);
}
function updateShearing(dt: number) {
  if (!shearing) return;
  const s = shearing;
  const before = s.t;
  const at = pufframFx.positions(s.id)[s.i];
  const near = at && Math.hypot(at.x - camera.position.x, at.z - camera.position.z) < 3.4;
  const held =
    !buildMode && document.pointerLockElement === canvas && (s.mouse ? shearClick : keys.has('KeyE'));
  // the wool comes to where the gathering hand is: low and to the right
  handAt.set(0.22, -0.25, -0.5).applyQuaternion(camera.quaternion).add(camera.position);
  if (!held || !near) {
    shearing = null;
    if (before < TAP && near) pufframFx.pet(s.id, s.i, camera.position);
    else if (before >= TAP) pufframFx.shear(s.id, s.i, null, handAt);
    return;
  }
  // a slow frame must not turn a tap into a hold
  s.t += Math.min(dt, 0.1);
  if (s.t < TAP) return;
  if (before < TAP && slotsUsed(world.items, world.inventory) >= inventorySlots(world.player)) {
    shearing = null;
    toast('Your backpack is full: make room for the Wool first');
    return;
  }
  const done = Math.min(1, (s.t - TAP) / SHEAR_HOLD);
  pufframFx.shear(s.id, s.i, done, handAt);
  if (done < 1) return;
  shearing = null;
  const had = world.items.wool ?? 0;
  if (!applyCommand(world, { type: 'shearPuff', id: s.id, index: s.i }))
    return pufframFx.shear(s.id, s.i, null, handAt);
  pufframFx.shorn(s.id, s.i, handAt);
  audio.play('pickup-small', { volume: 0.5 });
  toast(`+${(world.items.wool ?? 0) - had} Wool`, 'good');
}
let shearClick = false;
/** G on a Puffram: a handful of Plant Fiber, and its wool grows faster for a while. */
function feedPuff(at: { m: Machine; i: number; puff: Puff }) {
  if (readyToShear(at.puff)) toast('Its coat is already full: shear it first');
  else if (at.puff.snack) toast('It is still munching: its wool is growing twice as fast');
  else if (applyCommand(world, { type: 'feedPuff', id: at.m.id, index: at.i })) {
    pufframFx.feed(at.m.id, at.i, camera.position);
    toast('It munches the Plant Fiber: its wool grows twice as fast for a while', 'good');
  } else toast('You have no Plant Fiber to give it');
}
const minutes = (s: number) => (s >= 90 ? `${Math.round(s / 60)} min` : `${Math.max(1, Math.ceil(s))}s`);
/** The crosshair line for a Puffram. */
function puffText({ m, i, puff }: { m: Machine; i: number; puff: Puff }): string {
  if (shearing && shearing.t >= TAP)
    return `Shearing · ${Math.round(Math.min(1, (shearing.t - TAP) / SHEAR_HOLD) * 100)}%`;
  const mood = pufframFx.mood(m.id, i);
  const name = mood === 'asleep' ? 'Puffram, asleep' : mood === 'puffed' ? 'Puffram, startled' : 'Puffram';
  if (readyToShear(puff)) return `${name} · full coat · hold E to shear · tap E to stroke`;
  const wool = m.working
    ? `coat full in ${minutes(woolSecondsLeft(puff))}`
    : `wool ${Math.round(woolOf(puff) * 100)}%, not growing: the shed has no power`;
  const parts = [name, wool, 'E stroke'];
  if (puff.snack) parts.push(m.working ? 'munching: wool grows twice as fast' : 'munching');
  else if ((world.items.fiber ?? 0) > 0) parts.push('G give Plant Fiber');
  return parts.join(' · ');
}
/** What a Shearing Shed is doing, for the crosshair. */
function shedStatus(m: Machine): string {
  const puffs = puffsOf(m);
  const n = puffs.length;
  const out = n ? `${n} Puffram living here` : 'no Puffram yet';
  if (!m.working) return `${out} · No power: no wool grows and none join`;
  const full = puffs.filter(readyToShear).length;
  const wool = full
    ? `${full} ready to shear`
    : n
      ? `next coat full in ${minutes(Math.min(...puffs.map(woolSecondsLeft)))}`
      : '';
  const more = n >= PUFF_MAX ? '' : `next one in ${minutes(PUFF_SECONDS - (m.progress ?? 0))}`;
  return [out, wool, more].filter(Boolean).join(' · ');
}
/** What the nest says, on its screen and at the crosshair. */
function nestStatus(m: Machine): string {
  const p = world.pet;
  const name = petName(world);
  if (!p || p.home !== m.id) return `A nest for ${name}: it is on its way`;
  const n = slotsUsed(world.containers[`machine:${m.id}`] ?? {});
  const doing = nestFull(world, m)
    ? 'the nest is full: take something out and it will search again'
    : p.mode === 'sleep'
      ? `${name} is asleep`
      : p.mode === 'search' || p.mode === 'sniff' || p.mode === 'dig'
        ? `${name} is out searching`
        : p.mode === 'carry' || p.mode === 'drop'
          ? `${name} is bringing something home`
          : isPetNight(world.time)
            ? `${name} is on the way to bed`
            : `${name} searches again in ${Math.max(1, Math.ceil((PET_SEARCH_SECONDS - p.search) / (p.boost > 0 ? 2 : 1)))}s`;
  const treat = p.boost > 0 ? ` · treat lasts ${Math.ceil(p.boost / 60)} min` : '';
  return `${n} of ${NEST_SLOTS} finds · ${doing}${treat}`;
}
/** The course set on the Ark's chart; until one is picked, the newest place there is to go. */
let course: ZoneId | null = null;
function chartCourse(): ZoneId {
  const open = openCourses(world);
  if (course && open.includes(course)) return course;
  if (open.includes('drowned') && !drownedVisited(world)) return 'drowned';
  return open.includes('basin') ? 'basin' : 'frost';
}
const travelScreen = createTravelScreen({
  ...overlayHooks,
  chart: () => {
    const t = travelOf(world);
    const hold = world.containers[ARK_HOLD] ?? {};
    const dest = chartCourse();
    return {
      here: zone,
      dest,
      courses: openCourses(world),
      checks: launchChecks(world, dest),
      refit:
        t.flights > 0 && t.spent
          ? rowsOf(REFIT_COST, t.refit, (id) => (world.items[id] ?? 0) + (hold[id] ?? 0))
          : null,
      recommended: recommendedFor(world, dest),
      holdUsed: slotsUsed(hold),
      holdSlots: ARK_HOLD_SLOTS,
      arkHere: arkHere(world),
    };
  },
  platform: () => ({
    rows: rowsOf(PLATFORM_COST, platformOf(travelOf(world), zone).delivered, (id) => world.items[id] ?? 0),
  }),
  choose: (to) => (course = to),
  refit: () => {
    const ok = applyCommand(world, { type: 'refitArk' });
    if (ok) {
      audio.play('place-item', { volume: 0.7 });
      if (!travelOf(world).spent) toast('The Seed Ark is refitted and ready to fly', 'good');
    }
    return ok;
  },
  deliverPlatform: () => {
    const from = arkSpot(world);
    if (!applyCommand(world, { type: 'deliverPlatform' })) return;
    audio.play('place-item', { volume: 0.7 });
    if (!platformOf(travelOf(world), zone).built) return;
    travelScreen.close();
    audio.play('craft-complete', { volume: 1 });
    toast('The landing platform is built: the Seed Ark moves across to it', 'good');
    arkScene.hop(from);
    void saveGame().catch(() => {});
  },
  openHold: () => containerUI.open(ARK_HOLD, 'Seed Ark hold'),
  launch: (to) => {
    if (canLaunch(world, to)) arkScene.launch(to);
  },
});
/** A flight's cinematic takes over the screen: no menus, no HUD, no control. */
function setCinematic(on: boolean) {
  document.body.classList.toggle('cinematic', on);
  if (!on) return closeMenu('flight');
  keys.clear();
  containerUI.close();
  crafterUI.close();
  if (backpack.isOpen) backpack.close();
  buildMenu.close();
  if (buildMode) {
    buildMode = false;
    renderHotbar();
  }
  openMenu('flight');
}
/** The launch has gone white: take off for real (the game saves, and reloads into the other zone). */
async function depart(to: ZoneId) {
  const before = structuredClone(world.travel);
  let ok = false;
  try {
    ok = applyCommand(world, { type: 'launchArk', to }) && (await travelTo(to));
  } catch (err) {
    console.warn('flight failed', err);
  }
  if (ok) return;
  world.travel = before;
  arkScene.abort();
  toast('The flight could not be saved, so the Ark stayed put', 'warn');
}
const arkConsole = createArkConsole({
  ...overlayHooks,
  view: () => {
    const ark = arkState(world);
    const pack: Record<string, number> = {};
    for (const k of Object.keys(ARK_COST)) pack[k] = world.items[k] ?? 0;
    return {
      logs: foundIn(world.logs ?? [], 'basin'),
      vi: worldVi(world),
      unlocked: canBuildArk(world),
      delivered: ark.delivered,
      pack,
      built: ark.built,
    };
  },
  deliver: () => {
    const ok = applyCommand(world, { type: 'deliverArk' });
    if (ok) audio.play('place-item', { volume: 0.7 });
    return ok;
  },
  build: () => {
    const ok = applyCommand(world, { type: 'buildArk' });
    if (ok) {
      audio.play('craft-complete', { volume: 1 });
      audio.play('stage-up', { volume: 0.8 });
      arkScene.clearOfHull();
      toast('The Seed Ark is built and moored on the Launch Platform', 'good');
    }
    return ok;
  },
  board: () => travelScreen.openChart(),
});
function baseMachineInfo(k: string): MachineInfo | null {
  if (k.startsWith('bag:')) {
    const n = slotsUsed(world.containers[k] ?? {});
    const room = inventorySlots(world.player) - slotsUsed(world.items, world.inventory);
    return {
      status:
        room > 0
          ? `What you were carrying when you blacked out · ${n} item${n === 1 ? '' : 's'} left`
          : `Your backpack is full · ${n} item${n === 1 ? '' : 's'} still in the bag`,
    };
  }
  if (k.startsWith('satchel:') && companions) return { status: companions.satchelStatus() };
  const m = machineOfKey(k);
  const theirs = m && companions?.machineStatus(m);
  if (theirs) return { status: theirs };
  if (m && isPetNest(m.type))
    return {
      status: nestStatus(m),
      actions: [
        {
          id: 'treat',
          label: 'Give a berry treat',
          disabled: !world.pet || world.pet.boost > 0 || (world.inventory.berry ?? 0) < 1,
        },
        { id: 'rename', label: 'Rename' },
      ],
    };
  if (
    !m ||
    (!isExtractor(m) &&
      !isCompost(m) &&
      !isCondenser(m) &&
      !isCoreDrill(m) &&
      !isDestroyer(m) &&
      !isHive(m) &&
      !isCoop(m) &&
      !isAlgae(m) &&
      !isAssembler(m))
  )
    return null;
  if (isAssembler(m)) return assemblerInfo(m);
  if (isDestroyer(m)) {
    const n = slotsUsed(world.containers[k] ?? {});
    return {
      status: !m.working
        ? "No power: the zone's machines need more energy than its generators make"
        : n === 0
          ? m.autoDestroy
            ? `Put in things you don't need: they are destroyed when all ${DESTROYER_SLOTS} slots are full`
            : "Put in things you don't need, then press Destroy"
          : `${n} of ${DESTROYER_SLOTS} slots full · Destroy removes them for good`,
      actions: [{ id: 'destroy', label: 'Destroy', danger: true, disabled: !m.working || n === 0 }],
      toggles: [{ id: 'auto', label: 'Destroy when full', on: !!m.autoDestroy }],
    };
  }
  const lvl = levelOfMachine(m);
  if (m.frozen) return { status: FROZEN_STATUS };
  if (m.off && MACHINE_DATA[m.type].family === 'melt_tower') return { status: NO_SNOW };
  if (!m.working)
    return { status: "No power: the zone's machines need more energy than its generators make" };
  if (isHive(m)) return { status: hiveStatus(m) };
  if (isCoop(m)) return { status: coopStatus(m) };
  if (isAlgae(m)) return { status: algaeStatus(m) };
  if (isCondenser(m)) {
    const full = (m.progress ?? 0) >= CONDENSER_SECONDS;
    return {
      status: full
        ? 'Full: take a flask out to keep condensing'
        : `Condensing water · next flask in ${Math.max(0, Math.ceil(CONDENSER_SECONDS - (m.progress ?? 0)))}s`,
    };
  }
  if (isCoreDrill(m)) {
    const full = (m.progress ?? 0) >= CORE_SECONDS;
    return {
      status: full
        ? 'Full: take an Ice Core out to keep drilling'
        : `Drilling the glacier · next Ice Core in ${Math.max(0, Math.ceil(CORE_SECONDS - (m.progress ?? 0)))}s`,
    };
  }
  if (isCompost(m)) {
    const fiber = world.containers[k]?.fiber ?? 0;
    const auto = isCompostMk2(m);
    const grass = auto ? grassReady(grassWithin(m, world.machines, COMPOST_MK2_REACH)) : 0;
    const composting = `Composting · ${Math.max(0, Math.ceil(COMPOST_SECONDS - (m.progress ?? 0)))}s to the next compost`;
    if (fiber + grass < FIBER_PER_COMPOST)
      return {
        status: auto
          ? `Waiting for grass within ${COMPOST_MK2_REACH} m to grow`
          : `Put in ${FIBER_PER_COMPOST} plant fiber to make 1 compost`,
      };
    const full = fiber === 0 && roomFor('compost', COMPOST_SLOTS, world.containers[k] ?? {}) < 1;
    return { status: full ? 'Full: take compost out to keep composting' : composting };
  }
  const period = EXTRACTOR_SECONDS[lvl - 1];
  const full = (m.progress ?? 0) >= period;
  const next = extractorOutput(m, world.seed);
  const glass = extractChoices(m, world.seed).includes('sea_glass');
  const what =
    lvl >= 3
      ? ''
      : lvl === 2
        ? `mostly Scrap Metal${glass ? ', some Sea Glass' : ''}`
        : `random basic resources${glass ? ' and Sea Glass' : ''}`;
  return {
    status: full
      ? `Full: take something out to keep digging`
      : `Digging${what && ` ${what}`} · next in ${Math.max(0, Math.ceil(period - (m.progress ?? 0)))}s`,
    pick: 'Digging',
    choice: next,
    choices:
      lvl >= 3 ? extractChoices(m, world.seed).map((id) => ({ id, label: itemMeta(id).label })) : undefined,
  };
}
const containerUI = createContainerUI(document.body, {
  pack: packItems,
  packSlots: () => inventorySlots(world.player),
  box: (k) => world.containers[k] ?? {},
  boxSlots: (k) => containerSlots(world, k),
  grid: (inv) => slotGrid(world, inv) ?? [],
  move: moveSlot,
  take: (k, id) => {
    const ok = applyCommand(world, { type: 'transfer', container: k, id, dir: 'take' });
    if (ok) audio.play('pickup-small', { volume: 0.5, jitter: 0.06 });
    if (ok) bagEmptied(k);
    return ok;
  },
  put: (k, id) => {
    const m = machineOfKey(k);
    const ok =
      m && isDroneDock(m)
        ? applyCommand(world, { type: 'loadDrone', id: m.id })
        : applyCommand(world, { type: 'transfer', container: k, id, dir: 'put' });
    if (ok) audio.play('place-item', { volume: 0.45, jitter: 0.06 });
    return ok;
  },
  takeAll: (k) => {
    const before = slotsUsed(world.containers[k] ?? {});
    if (!applyCommand(world, { type: 'takeAll', container: k })) return 0;
    audio.play('pickup-heavy', { volume: 0.6 });
    const moved = before - slotsUsed(world.containers[k] ?? {});
    bagEmptied(k);
    return moved;
  },
  refusePut: (k, id) => {
    if (containerAccepts(world, k, id)) return null;
    if (k.startsWith('bag:')) return 'Nothing goes back in: take your things out of the bag';
    const m = machineOfKey(k);
    if (m && isDroneDock(m)) return id === 'drone' ? null : 'Only drones go in the Drone Dock';
    if (m && isPetNest(m.type)) return `${petName(world)} fills its nest: take things out`;
    const theirs = m && companions?.refuse(m);
    if (theirs) return theirs;
    if (m && isCompost(m)) return 'Only plant fiber goes in the Compost Bin';
    if (m && isCondenser(m)) return 'The Water Condenser fills itself: take the flasks out';
    if (m && isCoreDrill(m)) return 'The Core Drill fills itself: take the Ice Cores out';
    if (m && isHive(m)) return 'The bees fill the Hive with Seeds and Honey: take them out';
    if (m && isCoop(m)) return 'The hens fill the nest boxes with Eggs and Feathers: take them out';
    if (m && isAlgae(m)) return 'The Algae Tower fills itself with Algae: take it out';
    if (m && isDestroyer(m)) return null;
    if (m && isAssembler(m)) return 'The Assembler takes what it needs from the storage around it';
    return 'The Extractor fills itself: take things out';
  },
  machineInfo: (k) => withDrones(k, baseMachineInfo(k)),
  choose: (k, id) => {
    const m = machineOfKey(k);
    if (m && isStorage(m))
      applyCommand(world, { type: 'setStock', id: m.id, item: id === 'none' ? null : id });
    else if (m && isAssembler(m))
      // picking the part it is already making stops it
      applyCommand(world, { type: 'setAssembler', id: m.id, item: m.choice === id ? null : id });
    else if (m) applyCommand(world, { type: 'setExtractorChoice', id: m.id, item: id });
  },
  act: (k, id) => {
    const m = machineOfKey(k);
    if (m && id === 'destroy') applyCommand(world, { type: 'destroyItems', id: m.id });
    if (m && (id === 'drone-add' || id === 'drone-all'))
      applyCommand(world, { type: 'loadDrone', id: m.id, all: id === 'drone-all' });
    if (m && id === 'drone-take') applyCommand(world, { type: 'unloadDrone', id: m.id });
    if (m && id === 'treat' && applyCommand(world, { type: 'petTreat' }))
      audio.play('glimmer-warble', { pos: [m.x, m.y + 0.4 * GLIMMER_SIZE, m.z], volume: 0.6 });
    if (m && id === 'rename') {
      containerUI.close();
      petPanel.open(petName(world));
    }
  },
  toggle: (k, id, on) => {
    const m = machineOfKey(k);
    if (m && id === 'auto') applyCommand(world, { type: 'setAutoDestroy', id: m.id, on });
    if (m && id === 'collect') applyCommand(world, { type: 'setCollect', id: m.id, on });
  },
  nearby: (k) => {
    const m = machineOfKey(k);
    return m && usesNearby(m) ? nearInfo(m) : null;
  },
  putNear: (k, id) => {
    const ok = applyCommand(world, { type: 'transfer', container: k, id, dir: 'put', from: 'near' });
    if (ok) audio.play('place-item', { volume: 0.45, jitter: 0.06 });
    return ok;
  },
  onOpen: () => {
    keys.clear();
    mouseHeld = false;
    document.exitPointerLock();
  },
  onClose: () => {
    relock();
    companions?.screenClosed();
  },
});
/** What a machine's screen shows about drones, on top of its own status (sim/drones.ts). */
function withDrones(k: string, info: MachineInfo | null): MachineInfo | null {
  const m = machineOfKey(k);
  if (!m) return info;
  if (isDroneDock(m)) return dockInfo(m);
  // no switches to puzzle over until there is a dock to work them
  const docks = world.machines.some(isDroneDock);
  if (isStorage(m)) return docks || m.stock ? lockerInfo(m) : info;
  if (!info || !canCollect(m) || (!docks && !m.collect)) return info;
  const fed = Object.entries(world.containers[feedKey(m)] ?? {}).filter(([, n]) => n > 0);
  return {
    ...info,
    chips: fed.length
      ? [...(info.chips ?? []), { label: 'Drones brought', items: Object.fromEntries(fed) }]
      : info.chips,
    toggles: [...(info.toggles ?? []), { id: 'collect', label: 'Drones collect', on: !!m.collect }],
  };
}
function lockerInfo(m: Machine): MachineInfo {
  const here = Object.keys(world.containers[`machine:${m.id}`] ?? {});
  const all = Object.keys(ITEMS)
    .filter(itemListed)
    .sort((a, b) => itemMeta(a).label.localeCompare(itemMeta(b).label));
  const items = [...here, ...all.filter((id) => !here.includes(id))];
  return {
    status: !m.stock
      ? 'Drones leave this locker alone'
      : m.stock === ANY_STOCK
        ? 'Drones drop anything off here, and take from it'
        : `Drones keep ${itemMeta(m.stock).label} here, and take it from here`,
    select: {
      label: 'Drones keep here',
      value: m.stock ?? 'none',
      options: [
        { id: 'none', label: 'Nothing' },
        { id: ANY_STOCK, label: 'Anything' },
        ...items.map((id) => ({ id, label: itemMeta(id).label })),
      ],
    },
  };
}
function dockInfo(m: Machine): MachineInfo {
  const total = droneCount(m);
  const jobs = m.jobs ?? [];
  const holding = jobs.filter((j) => j.phase === 'hold').length;
  const flying = jobs.length - holding;
  const spare = world.items.drone ?? 0;
  const room = DRONES_MAX - total;
  const set = world.machines.some((x) => x.collect || x.stock);
  const state = !m.working
    ? "No power: the zone's machines need more energy than its generators make"
    : dronesGrounded(world)
      ? 'Grounded until the surge passes'
      : !set
        ? 'Switch on "Drones collect" on a machine and choose what a locker holds'
        : holding
          ? 'Some are waiting for a locker with room'
          : flying
            ? 'Working'
            : 'Waiting for something to carry';
  return {
    status: `${total} of ${DRONES_MAX} drones · ${flying} flying · each carries ${DRONE_CARRY[levelOfMachine(m) - 1]} · ${state}`,
    actions: [
      {
        id: 'drone-add',
        label: `Add a drone (${spare} in backpack)`,
        disabled: room < 1 || (!world.free && !spare),
      },
      { id: 'drone-all', label: 'Add all', disabled: room < 1 || (!world.free && spare < 2) },
      { id: 'drone-take', label: 'Take one out', disabled: total <= DRONES_WITH_DOCK || idleDrones(m) < 1 },
    ],
  };
}
/** Once a dropped bag has been emptied (the sim removes it), the transfer screen closes. */
function bagEmptied(k: string) {
  if (!k.startsWith('bag:') || (world.bags ?? []).some((b) => `bag:${b.id}` === k)) return;
  // after the click handler has redrawn the screen
  setTimeout(() => {
    if (containerUI.key === k) containerUI.close();
    toast('You got everything back from your bag', 'good');
  }, 0);
}
function machineOfKey(k: string): Machine | null {
  if (!k.startsWith('machine:')) return null;
  return world.machines.find((x) => x.id === Number(k.slice(8))) ?? null;
}
/** Machines whose slots open on E or left click. */
const opensSlots = (m: Machine) =>
  MACHINE_DATA[m.type].family === 'storage' || isDroneDock(m) || producerSlots(m) > 0;
/** Items each Destroyer had destroyed when last looked at: a rise means it just shredded something. */
const destroyedSeen = new Map<number, number>();
function listenForDestroyers() {
  for (const m of world.machines) {
    if (!isDestroyer(m)) continue;
    const n = m.made ?? 0;
    const was = destroyedSeen.get(m.id);
    destroyedSeen.set(m.id, n);
    if (was !== undefined && n > was) {
      const d = MACHINE_DATA[m.type];
      audio.play('destroyer-shred', { pos: [m.x, m.y + d.h * 0.7, m.z], volume: 0.9 });
      machines.burst(m.id, 2.2);
      const what = n - was === 1 ? '1 item' : `${n - was} items`;
      toast(
        m.autoDestroy && containerUI.key !== `machine:${m.id}`
          ? `Destroyer full: ${what} destroyed`
          : `${what} destroyed`,
      );
    }
  }
}
const FROZEN_STATUS = 'Frozen: it stands still until a heater reaches it. Nothing is damaged';
const NO_SNOW = 'Idle: there is no snow to melt here';
/** The Assembler's status line and its parts to pick from. */
function assemblerInfo(m: Machine): MachineInfo {
  const s = assemblerState(m, world.machines, world.structures, world.containers);
  const status =
    s.kind === 'off'
      ? "No power: the zone's machines need more energy than its generators make"
      : s.kind === 'idle'
        ? 'Pick what it should make'
        : s.kind === 'full'
          ? 'Full: take something out to make more'
          : s.kind === 'missing'
            ? s.sources
              ? 'Waiting for'
              : 'Waiting: nothing to take materials from within reach'
            : `Making · done in ${Math.max(0, Math.ceil(ASSEMBLER_SECONDS - (m.progress ?? 0)))}s`;
  return {
    status,
    chips: s.kind === 'missing' && s.sources ? [{ items: s.missing }] : undefined,
    pick: 'Making',
    choice: m.choice ?? null,
    // what is not unlocked yet (the Drone, the Science Bench's) stays off the list; picking the current one stops it
    choices: ASSEMBLER_RECIPES.filter((r) => assemblerCanMake(world, r) || r.id === m.choice).map((r) => ({
      id: r.id,
      label: r.id === m.choice ? `${itemMeta(r.id).label} (click to stop)` : itemMeta(r.id).label,
      cost: r.cost,
    })),
  };
}
/** Assemblers and Scanners as last looked at: a finished part clunks, a finished sweep says what it found. */
const madeSeen = new Map<number, number>();
const sweepSeen = new Map<number, boolean>();
function listenForStations() {
  for (const m of world.machines) {
    if (isAssembler(m)) {
      const was = madeSeen.get(m.id);
      const n = m.made ?? 0;
      madeSeen.set(m.id, n);
      if (was !== undefined && n > was)
        audio.play('craft-complete', { pos: [m.x, m.y + 1, m.z], volume: 0.35, jitter: 0.04 });
    } else if (isScanner(m)) {
      const was = sweepSeen.get(m.id);
      const done = sweepDone(m);
      sweepSeen.set(m.id, done);
      if (was === false && done) {
        const found = scanSummary(scanReport(world, m));
        audio.play('ui-notify', { volume: 0.7 });
        if (!scannerPanel.isOpen)
          toast(
            found ? `Terra Scanner found ${found}` : 'Terra Scanner found nothing here',
            found ? 'good' : 'warn',
          );
      }
    }
  }
}
/** What the "Nearby storage" column of a machine screen shows: the Storage lockers next to machine `m`. */
function nearInfo(m: Machine): NearInfo {
  const d = MACHINE_DATA[m.type];
  const from = linkedSources(world, m.id);
  const items: Record<string, number> = {};
  for (const s of from) {
    // an Assembler's sources give only some of what they hold, and a Grass Spreader gives fiber from its grass
    const held = world.containers[`machine:${s.id}`] ?? {};
    for (const k of isGrassSpreader(s) ? ['fiber'] : Object.keys(held)) {
      const n = isAssembler(m) ? stockOf(s, k, world.containers) : held[k];
      if (n > 0) items[k] = (items[k] ?? 0) + n;
    }
  }
  return {
    machine: `this ${d.label}`,
    reach: isCompostMk2(m) ? COMPOST_MK2_REACH : undefined,
    producers: isAssembler(m),
    items,
    lockers: from.map((s) => ({
      type: s.type,
      label: `${MACHINE_DATA[s.type].label} · level ${MACHINE_DATA[s.type].level || 1}`,
      ...(isGrassSpreader(s)
        ? { used: Math.floor(s.grass ?? 0), slots: GRASS_CAP[levelOfMachine(s) - 1], unit: 'grass to take' }
        : {
            used: slotsUsed(world.containers[`machine:${s.id}`] ?? {}),
            slots: containerSlots(world, `machine:${s.id}`),
          }),
    })),
  };
}
const CROP_LABEL: Record<CropKind, string> = { berry: 'Berries', potato: 'Potatoes', gourd: 'Gourds' };
/** Why the Mender's Bench cannot fit a tool upgrade yet: no tool, or the upgrade it builds on is missing. */
function upgradeBlock(id: string, tool: ToolId | undefined): string | undefined {
  if (!tool) return undefined;
  if (!world.tools.includes(tool)) return `Craft a ${TOOLS[tool].label} first`;
  const needs = TOOL_UPGRADES[id].needs;
  if (needs && !world.free && !world.upgrades?.includes(needs))
    return `Fit the ${TOOL_UPGRADES[needs].label} first`;
  return undefined;
}
const crafterUI = createCrafterUI(document.body, {
  pack: packItems,
  packSlots: () => inventorySlots(world.player),
  packGrid,
  movePack,
  near: (id) => {
    const m = world.machines.find((x) => x.id === id);
    return m ? nearInfo(m) : { machine: 'this machine', items: {}, lockers: [] };
  },
  view: (id) => {
    const m = world.machines.find((x) => x.id === id);
    if (!m) return { hint: '', options: [] };
    // a blueprint already unlocked in a zone left behind stays unlocked (world.blueprints, by recipe id)
    const lockedAt = (unlock = 0, id = '') => {
      if (world.free || world.unlockAll) return undefined;
      const pattern = CRAFT_RECIPES.find((r) => r.id === id)?.pattern;
      if (pattern && !world.logs?.includes(pattern)) return 'Pattern: the Gatehouse log';
      return worldVi(world) >= unlock || world.blueprints?.includes(id)
        ? undefined
        : `Unlocks at ${formatViShort(unlock)}`;
    };
    if (MACHINE_DATA[m.type].family === 'menders_bench')
      return {
        hint: 'Click an upgrade to fit it',
        options: MENDER_RECIPES.filter(craftListed).map((r) => {
          const fitted = !!r.upgrade && (world.upgrades ?? []).includes(r.id);
          const tool = TOOL_UPGRADES[r.id]?.tool;
          return {
            id: r.id,
            out: r.id,
            label: itemMeta(r.id).label,
            cost: r.from ? { [r.from]: 1, ...r.cost } : r.cost,
            worn: r.from && world.player.gear.includes(r.from) ? { [r.from]: 1 } : undefined,
            verb: 'Upgrade',
            // a fitted upgrade stays on the list, with nothing left to do
            locked: fitted ? 'Fitted' : lockedAt(craftLevel(r), r.id),
            blocked: upgradeBlock(r.id, tool),
          };
        }),
      };
    if (MACHINE_DATA[m.type].family === 'science_bench')
      return {
        hint: 'Culture Bacteria from Algae, then mix it into Fertilizer for the later growers',
        options: SCIENCE_RECIPES.filter(craftListed).map((r) => ({
          id: r.id,
          out: r.id,
          label: itemMeta(r.id).label,
          cost: r.cost,
          verb: 'Make',
          locked: lockedAt(craftLevel(r), r.id),
        })),
      };
    if (MACHINE_DATA[m.type].family === 'kitchen')
      return {
        hint: 'Honey cooked with your crops: more filling, and you stay Well Fed',
        options: KITCHEN_RECIPES.filter(craftListed).map((r) => ({
          id: r.id,
          out: r.id,
          label: itemMeta(r.id).label,
          cost: r.cost,
          verb: 'Cook',
          locked: lockedAt(craftLevel(r), r.id),
        })),
      };
    if (!isGrowCell(m.type))
      return {
        hint: 'Click a recipe to make one',
        options: WORKBENCH_RECIPES.filter(craftListed).map((r) => ({
          id: r.id,
          out: r.id,
          label: itemMeta(r.id).label,
          cost: r.cost,
          verb: GEAR[r.id] ? 'Make · wear' : 'Make',
          locked: lockedAt(craftLevel(r), r.id),
        })),
      };
    // a grower: plant the next empty bed with one of the crops, or harvest every ripe bed
    const g = growerOf(m.type)!;
    const beds = bedsOf(m);
    const full = beds.every((c) => c);
    const ripe = beds.filter((c) => c && cropStage(c.growth).ripe) as Crop[];
    const one = beds.length === 1;
    const plant = CROP_KINDS.map((k) => ({
      id: k,
      out: k,
      label: `Plant ${CROP_LABEL[k]}`,
      cost: plantCost(m.type, k),
      verb: 'Plant',
      blocked: full
        ? one
          ? `${CROP_LABEL[beds[0]!.kind]} are already growing in this bed`
          : 'Every bed is planted'
        : undefined,
    }));
    const power = usesEnergy(m.type) && !m.working ? " · no power: the zone's machines need more energy" : '';
    const needs = `a seed${g.feed === 'fertilizer' ? ' and a Fertilizer' : g.feed ? ' and a scoop of compost' : ''}`;
    const harvest = ripe.length
      ? [
          {
            id: 'harvest',
            out: ripe[0].kind,
            label: one
              ? `Harvest ${CROP_LABEL[ripe[0].kind]}`
              : `Harvest ${ripe.length} ripe bed${ripe.length > 1 ? 's' : ''}`,
            cost: {},
            verb: 'Harvest',
          },
        ]
      : [];
    return {
      hint: one
        ? ripe.length
          ? 'Harvest it to plant again'
          : m.crop
            ? 'Come back when it is ripe'
            : `Pick a crop: it takes ${needs}`
        : `Pick a crop for the next bed: it takes ${needs} · each bed gives ${g.yield[0]} to ${g.yield[1]} food`,
      status: beds.map((c) => bedLine(c, g)).join(' · ') + power,
      options: [...harvest, ...(ripe.length && full ? [] : plant)],
    };
  },
  act: (id, what) => {
    const m = world.machines.find((x) => x.id === id);
    if (!m) return 'That machine is gone';
    if (isGrowCell(m.type)) return what === 'harvest' ? harvestCell(m) : plantCell(m, what as CropKind);
    if (applyCommand(world, { type: 'craftItem', machine: id, id: what })) {
      audio.play('craft-complete', { volume: 0.7 });
      // the Mender's Bench welds for a moment; the Kitchen's pot boils up and the hood fan runs hard
      const fam = MACHINE_DATA[m.type].family;
      if (fam === 'menders_bench' || fam === 'science_bench') machines.burst(id, 2.7);
      if (fam === 'kitchen') {
        machines.burst(id, 3);
        audio.play('kitchen-sizzle', { pos: [m.x, m.y + 1, m.z], volume: 0.8 });
      }
      return null;
    }
    return roomNear(world, id, what) < 1
      ? 'Your backpack and the storage next to it are full'
      : 'Could not make that';
  },
  onOpen: () => {
    keys.clear();
    mouseHeld = false;
    document.exitPointerLock();
  },
  onClose: relock,
});
const CACHE_NAMES: Record<string, string> = {
  salvage_crate_a: 'Salvage Crate',
  salvage_crate_b: 'Salvage Crate',
  salvage_crate_c: 'Salvage Crate',
  field_locker: 'Supply Locker',
  seed_box: 'Seed Box',
  dust_mound: 'Buried Cache',
  warden_cache: 'Warden Cache',
};
let opening = 0;
/** The upgrade the Shovel still needs for a buried cache here, or null. */
const digNeeds = () => (world.free ? null : digLock(zoneOf(world), world.upgrades));
function openCache(site: { id: number; kind: string; x: number; y: number; z: number; log?: LogId }) {
  const key = `cache:${site.id}`;
  const name = CACHE_NAMES[site.kind] ?? 'Cache';
  if (world.collected.includes(site.id)) {
    containerUI.open(key, name);
    return;
  }
  if (opening) return;
  if (site.kind === 'dust_mound' && viewmodel.held !== 'shovel') {
    toast(`Hold the Shovel to dig this up (press ${toolKey('shovel')})`);
    return;
  }
  const needs = site.kind === 'dust_mound' ? digNeeds() : null;
  if (needs) {
    toast(`The ground is too hard: fit the ${TOOL_UPGRADES[needs].label} at a Mender's Bench`);
    return;
  }
  const digScale = toolStats(world.upgrades).digScale;
  const secs = caches.open(site.id, digScale);
  if (site.kind === 'dust_mound') viewmodel.dig(DIG_SECONDS * digScale, performance.now() / 1000);
  const at: [number, number, number] = [site.x, site.y + 0.4, site.z];
  audio.play(site.kind === 'dust_mound' ? 'dig-stroke' : 'pry', { pos: at });
  opening = window.setTimeout(
    () => {
      opening = 0;
      const hadKey = hasKey(world, WARDEN_KEY);
      if (!applyCommand(world, { type: 'openCache', id: site.id })) return;
      audio.play('cache-open', { pos: at });
      if (site.log) {
        // a Warden log: read it first, then the cache's contents
        const gotKey = !hadKey && hasKey(world, WARDEN_KEY);
        if (gotKey) landmarks.setKeyTaken(true);
        audio.play('ui-notify', { volume: 0.8 });
        logReader.show(site.log, { count: foundIn(world.logs ?? [], zone), key: gotKey });
        logReader.onClosed = () => {
          const n = foundIn(world.logs ?? [], zone);
          toast(
            n >= LOG_COUNT
              ? 'All three Warden logs found'
              : gotKey
                ? `Warden log ${n} of ${LOG_COUNT} found. You have the Warden Key`
                : `Warden log ${n} of ${LOG_COUNT} found`,
            'good',
          );
        };
        return;
      }
      if (!basin && site.id === ARRIVAL_CRATE_ID) {
        // a Warden's note lies on top of what is in the crate
        showCrateNote();
        return;
      }
      // show what is inside if the player is still here and looking at nothing else
      if (!isMenuOpen() && Math.hypot(player.pos.x - site.x, player.pos.z - site.z) < 5)
        containerUI.open(key, name);
    },
    Math.max(0.35, secs * 0.85) * 1000,
  );
}
const cachePrompt = document.createElement('div');
cachePrompt.style.cssText =
  'position:fixed;left:50%;top:58%;transform:translateX(-50%);padding:6px 14px;border-radius:5px;background:rgba(0,0,0,.55);color:#fff;font:600 15px system-ui;z-index:15;pointer-events:none;display:none';
document.body.appendChild(cachePrompt);

function toast(text: string, tone: 'warn' | 'good' = 'warn') {
  toastEl?.remove();
  const t = document.createElement('div');
  t.style.cssText = `position:fixed;top:22%;left:50%;transform:translateX(-50%);padding:10px 22px;border-radius:6px;background:${tone === 'good' ? 'rgba(14,30,24,.84);color:#d8f3dc' : 'rgba(40,12,10,.82);color:#ffd9d4'};font:600 16px system-ui;z-index:40;pointer-events:none;transition:opacity 1s`;
  t.textContent = text;
  document.body.appendChild(t);
  toastEl = t;
  clearTimeout(toastT);
  toastT = window.setTimeout(() => (t.style.opacity = '0'), 2600);
  setTimeout(() => t.remove(), 3800);
}
const vitalsToast = (text: string) => toast(text);

// ---- Death: the pack drops as a bag where the player fell, and they wake in bay 7 (opening-hour design) ----------
const blackout = document.createElement('div');
blackout.style.cssText =
  'position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;z-index:38;transition:opacity 2.4s ease-in';
document.body.appendChild(blackout);
function blackOut() {
  // where the feet were: the bag lies on whatever the player stood on (ground, a floor, a landmark deck)
  const at = { x: player.pos.x, y: player.feetY, z: player.pos.z };
  if (player.fellThrough) at.y = physics.groundAbove(at.x, at.y, at.z) ?? at.y;
  const before = (world.bags ?? []).length;
  boating?.leave();
  applyCommand(world, { type: 'die', ...at });
  syncStructures();
  const dropped = (world.bags ?? []).length > before;
  containerUI.close();
  crafterUI.close();
  if (backpack.isOpen) backpack.close();
  // wake at the Bed if one stands with room beside it, else in bay 7
  const bed = currentBed(world);
  // in the Frost Spine a bed only counts if a heater reaches it: nobody wakes up freezing
  const atBed = bed && (!frost || isHeated(world, bed.x, bed.y, bed.z)) ? bedSpawn(world, bed) : null;
  if (atBed) {
    player.teleport(atBed.x, atBed.y + 1.1, atBed.z);
    yaw = atBed.yaw;
  } else if (!(!basin && arkScene.wakeAboard())) {
    // (in the Frost Spine you wake in the Ark's warm cabin)
    player.teleport(spawnX, spawnY(), spawnZ);
    yaw = spawn.yawRad;
  }
  pitch = 0;
  vitalAlerts.reset();
  audio.play('alert-critical', { volume: 0.5 });
  // wake up: the screen starts black and clears
  blackout.style.transition = 'none';
  blackout.style.opacity = '1';
  void blackout.offsetWidth;
  blackout.style.transition = 'opacity 2.4s ease-in';
  blackout.style.opacity = '0';
  const where = atBed ? 'in your bed' : basin ? 'in the Vault' : 'aboard the Seed Ark';
  vitalsToast(
    dropped
      ? `You blacked out and woke up ${where}. Your bag is where you fell: follow the amber light to get your things back`
      : `You blacked out and woke up ${where}`,
  );
}

// ---- Reclaimer flashlight: F while holding the Reclaimer (outside build mode) toggles it -----------------------
// One spot light that always exists, so switching it on or off never recompiles shaders (off = intensity 0). It
// comes from the Reclaimer's side of the view and points through the crosshair. No shadow map: the light sits on the
// line of sight, so anything it would shadow is hidden from view anyway, and a second shadow pass would cost frame rate.
const TORCH_CANDELA = 75;
const TORCH_BACK = 1.2;
const torch = new THREE.SpotLight(0xfff1dc, 0, 48, THREE.MathUtils.degToRad(25), 0.7, 1.5);
torch.castShadow = false;
scene.add(torch, torch.target);
let torchOn = false;
let torchNear = 1;
const torchDir = new THREE.Vector3();
function toggleTorch() {
  torchOn = !torchOn;
  audio.play('torch-click', { volume: 0.55, jitter: 0.03 });
  renderToolbar();
}
function updateTorch(dt: number) {
  const on = torchOn && viewmodel.held === 'reclaimer' && viewmodel.ready;
  viewmodel.setTorch(on);
  if (!on) {
    torch.intensity = 0;
    return;
  }
  // Toward the muzzle (as seen on screen) and aimed at what the crosshair is on. The light sits a metre behind the
  // eye: with no shadow map nothing blocks it, and the extra distance keeps a wall right in front of the player
  // from flaring white while the far end of the beam stays about as bright.
  const ndc = viewmodel.muzzleNdc;
  torchDir.set(ndc.x, ndc.y, 0.5).unproject(camera).sub(camera.position).normalize();
  torch.position.copy(camera.position).addScaledVector(torchDir, 0.3).addScaledVector(fwd, -TORCH_BACK);
  torch.target.position.copy(camera.position).addScaledVector(fwd, 30);
  torch.target.updateMatrixWorld();
  // dim it when a wall is right in front (eased, so sweeping past an edge does not flicker)
  const near = THREE.MathUtils.smoothstep(player.sightDistance(camera.position, fwd, 12), 0.3, 6);
  torchNear += (near - torchNear) * Math.min(1, dt * 10);
  torch.intensity = TORCH_CANDELA * (0.2 + 0.8 * torchNear);
}

// ---- the Grapple: anchor posts on Frost Spine's ice cliffs and the Drowned City's towers ---------------------
const grapple = frost || drowned ? new Grapple(world.seed) : null;
if (grapple) scene.add(grapple.group);
const grappleHand = new THREE.Vector3();
const grappleFwd = new THREE.Vector3();
let grappleAim: GrappleTarget | null = null;
function fireGrapple() {
  if (!grapple || grapple.active) return;
  if (!grappleAim) {
    toast(
      frost
        ? 'The Grapple needs an anchor post: look up at one on top of an ice cliff'
        : 'The Grapple needs an anchor post: look for a bright ring above you',
    );
    return;
  }
  grapple.fire(grappleAim, player.pos);
  viewmodel.fireGrapple();
  audio.play('grapple-fire', { volume: 0.9 });
}
function updateGrapple(dt: number) {
  if (!grapple) return;
  grappleFwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
  const holding = viewmodel.held === 'grapple' && !buildMode && !isMenuOpen();
  grappleAim = holding ? grapple.aim(camera.position, grappleFwd) : null;
  grapple.highlight(grappleAim, gameClock);
  if (!grapple.active) {
    audio.sustain('grapple-reel', false);
    return;
  }
  const ndc = viewmodel.muzzleNdc;
  grappleHand
    .set(ndc.x, ndc.y, 0.5)
    .unproject(camera)
    .sub(camera.position)
    .normalize()
    .multiplyScalar(0.7)
    .add(camera.position);
  const step = grapple.update(dt, grappleHand);
  if (step.hit) audio.play('grapple-hit', { volume: 0.9 });
  if (step.pos) player.teleport(step.pos.x, step.pos.y, step.pos.z);
  audio.sustain('grapple-reel', step.reeling && !isPaused(), { volume: 0.6 });
  if (step.done) {
    audio.play('grapple-release', { volume: 0.8 });
    viewmodel.stowGrapple();
  }
}

// ---- hand tools: hotbar at the bottom (number keys or mouse wheel) ---------------------------------------
const TOOL_ORDER: ToolId[] = ['reclaimer', 'shovel', 'grapple'];
/** The Grapple's slot shows once it can matter: where there are anchors, or once it is owned. */
const toolSlots = () =>
  TOOL_ORDER.filter((t) => t !== 'grapple' || frost || drowned || world.tools.includes(t));
const ownedTools = () => TOOL_ORDER.filter((t) => world.tools.includes(t));
const toolKey = (t: ToolId) => String(TOOL_ORDER.indexOf(t) + 1);
const TORCH_SVG =
  '<svg viewBox="0 0 16 12"><path d="M1 4.5h5v3H1z" fill="currentColor"/><path d="M6 3.5l3-2v9l-3-2z" fill="currentColor"/><path d="M11 2l4-1.5M11 6h4.5M11 10l4 1.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" class="rays"/></svg>';
const toolbar = document.createElement('div');
toolbar.id = 'toolbar';
document.body.appendChild(toolbar);
function renderToolbar() {
  toolbar.innerHTML = toolSlots()
    .map(
      (t, i) =>
        `<div class="tb${viewmodel.held === t ? ' on' : ''}${world.tools.includes(t) ? '' : ' none'}" title="${world.tools.includes(t) ? '' : 'Not crafted yet'}"><span class="k">${i + 1}</span>${TOOL_SVG[t]}<span class="n">${TOOLS[t].label}</span>${t === 'reclaimer' && viewmodel.held === t ? `<span class="fl${torchOn ? ' lit' : ''}" title="F: flashlight">F ${TORCH_SVG}</span>` : ''}</div>`,
    )
    .join('');
}
function holdTool(t: ToolId | 'hand') {
  viewmodel.equip(viewmodel.held === t ? 'hand' : t);
  mouseHeld = false;
  renderToolbar();
}
renderToolbar();
const packMeter = document.createElement('div');
packMeter.id = 'pack-meter';
document.body.appendChild(packMeter);
let packKey = '';

// Esc that closes a menu (backpack, construction, a container, or leaving build placement) must never also
// open the pause menu. Chrome can hand the mouse back for the relock and then drop it again for the same Esc
// press, so any mouse loss right after such an Esc is ignored.
let menuEscAt = -1e9;
addEventListener(
  'keydown',
  (e) => {
    if (e.code !== 'Escape') return;
    if ((isMenuOpen() && !isMenuOpen('pause')) || buildMode) menuEscAt = performance.now();
  },
  true,
);
addEventListener(
  'keyup',
  (e) => {
    if (e.code === 'Escape' && performance.now() - menuEscAt < 3000) menuEscAt = performance.now();
  },
  true,
);
// In a window the browser will not hand the mouse back on Esc; any other key press (a user gesture) takes it back,
// so walking off after closing a menu needs no click.
addEventListener(
  'keydown',
  (e) => {
    if (e.code === 'Escape' || e.repeat || !entered || quitting || isPaused() || isMenuOpen()) return;
    if (document.pointerLockElement !== canvas) relock();
  },
  true,
);
addEventListener('keydown', (e) => {
  if (e.repeat) return;
  if (e.code === 'KeyQ') {
    if (buildMenu.isOpen() || !isMenuOpen()) buildMenu.toggle();
  } else if (e.code === 'Escape' && buildMenu.isOpen() && escClosesMenus()) buildMenu.close();
  else if (e.code === 'KeyF' && buildMenu.isOpen()) {
    e.stopImmediatePropagation(); // this press opens the mode; it takes nothing apart yet
    buildMode = takingApart = true;
    renderHotbar();
    buildMenu.close();
  }
});
addEventListener('keydown', (e) => {
  if (isPaused()) return;
  // the transfer screen closes with Esc, Tab or E and play resumes
  if (containerUI.isOpen || crafterUI.isOpen) {
    if ((e.code === 'Escape' && escClosesMenus()) || e.code === 'Tab' || e.code === 'KeyE') {
      e.preventDefault();
      if (!e.repeat) {
        containerUI.close();
        crafterUI.close();
      }
    }
    return;
  }
  if (e.code === 'Tab') {
    e.preventDefault();
    if (e.repeat) return;
    if (backpack.isOpen) backpack.close();
    else if (!isMenuOpen() && !isPaused() && document.pointerLockElement === canvas) backpack.open();
    return;
  }
  if (e.code === 'Escape' && backpack.isOpen) {
    if (escClosesMenus()) backpack.close();
    return;
  }
  if (isMenuOpen()) return;
  if (e.code === 'Escape' && buildMode) {
    // Esc while placing goes back to the construction menu (the lock-loss handler covers it when the mouse was held)
    buildMode = false;
    renderHotbar();
    buildMenu.open();
    return;
  }
  keys.add(e.code);
  if (e.code === 'KeyB') {
    buildMode = !buildMode;
    takingApart = false;
    renderHotbar();
  }
  if (!buildMode && /^Digit[1-6]$/.test(e.code) && !e.repeat) {
    const t = TOOL_ORDER[Number(e.code.slice(5)) - 1];
    if (t && world.tools.includes(t)) holdTool(t);
    else if (t) toast(`No ${TOOLS[t].label} yet. Craft one in your backpack (Tab)`);
  }
  if (buildMode && e.code === 'KeyR') {
    if (buildTab === 'machines') machineRot++;
    else if (placement?.snapped) variant++;
    else freeRot++;
  }
  // the ramp opens even before the mouse is taken back after landing (a key press may take it)
  if (e.code === 'KeyE' && !e.repeat && arkTarget === 'ramp') {
    capture();
    arkScene.openRamp();
    return;
  }
  if (document.pointerLockElement !== canvas || e.repeat) return;
  const aim = currentAim();
  const m = aim.close;
  const door = doorAtRay(world.doors, aimOrigin, aimDir);
  if (e.code === 'KeyV') return whistle();
  if (e.code === 'KeyE' && !buildMode && boating) {
    if (boating.helm) return boating.leave();
    const boat = !door ? helmTarget(aim.machine) : null;
    if (boat) {
      yaw = boating.board(boat);
      pitch = -0.12;
      audio.play('boat-paddle', { volume: 0.35 });
      return;
    }
  }
  if (e.code === 'KeyE' && !buildMode && aimingAtPet()) return touchPet();
  if ((e.code === 'KeyE' || e.code === 'KeyG') && !buildMode) {
    const pal = companions?.aimed();
    if (pal) return e.code === 'KeyE' ? companions!.use(pal) : companions!.stroke(pal);
  }
  if ((e.code === 'KeyE' || e.code === 'KeyG') && !buildMode) {
    const puff = aimedPuff();
    if (puff) return e.code === 'KeyE' ? touchPuff(puff, false) : feedPuff(puff);
  }
  if (e.code === 'KeyF') {
    // taking things apart is a building action: only while in build mode. Otherwise, with the Reclaimer in hand,
    // F switches its flashlight on or off.
    if (buildMode) deconstruct(aim, door);
    else if (viewmodel.held === 'reclaimer') toggleTorch();
    return;
  }
  if (e.code === 'KeyE') {
    const bag = !m && !door ? bags.aim(camera.position, fwd) : null;
    const cache = !m && !door && !bag ? aimCache(camera.position, fwd) : null;
    if (bag) {
      audio.play('pickup-small', { volume: 0.45 });
      containerUI.open(`bag:${bag.id}`, 'Your dropped bag');
    } else if (cache) openCache(cache);
    else if (arkTarget === 'hold') containerUI.open(ARK_HOLD, 'Seed Ark hold');
    else if (arkTarget === 'chart') travelScreen.openChart();
    else if (arkTarget === 'platform') {
      if (platformOf(travelOf(world), zone).built) travelScreen.openChart();
      else travelScreen.openPlatform();
    } else if (m && isBeacon(m)) beaconPanel.open(m.id, m.label ?? '', beaconColor(m));
    else if (m && isScanner(m)) scannerPanel.open(m.id);
    else if (m && isBed(m)) {
      if (currentBed(world)?.id === m.id) toast('You already wake up at this bed', 'good');
      else if (applyCommand(world, { type: 'setBed', id: m.id })) {
        audio.play('ui-notify', { volume: 0.5 });
        toast(
          bedSpawn(world, m)
            ? 'You will wake up here after blacking out'
            : 'You will wake up here after blacking out. Leave a clear spot beside the bed or you wake in the Vault',
          'good',
        );
      }
    } else if (m && MACHINE_DATA[m.type].light) {
      if (applyCommand(world, { type: 'toggleLamp', id: m.id })) {
        audio.play('ui-click', { pos: [m.x, m.y + 1, m.z], volume: 0.5 });
        syncStructures();
      }
    } else if (m && opensCrafter(m) && !isGrowCell(m.type)) {
      crafterUI.open(m.id, MACHINE_DATA[m.type].label);
    } else if (m && opensSlots(m)) {
      openMachineSlots(m);
    } else if (m && isGrowCell(m.type)) {
      // E harvests what is ripe; otherwise it opens the screen, where the player picks what to plant
      if (bedsOf(m).some((c) => c && cropStage(c.growth).ripe)) {
        const err = harvestCell(m);
        if (err) toast(err);
      } else crafterUI.open(m.id, MACHINE_DATA[m.type].label);
    } else {
      const g = groundAim();
      if (g && g.kind === 'drop') tryGather(g);
      else if (onLaunchDeck()) {
        if (arkHere(world)) travelScreen.openChart();
        else arkConsole.open();
      }
    }
    return;
  }
  if (m) {
    if (e.code === 'KeyU') {
      const next = RECIPE_BY_KEY.get(`machine:${levelOf(m.type, 1)}`);
      const why =
        next && next.type !== m.type
          ? lockReason(
              next,
              worldVi(world),
              new Set(world.machines.map((x) => MACHINE_DATA[x.type].family)),
              params.get('unlock') === 'all' || !!world.free,
              world.blueprints,
            )
          : null;
      const own = (t: Machine['type']) => isPetNest(t) || isShed({ type: t }) || isHaulOut(t) || isRoost(t);
      if (next && next.type !== m.type && own(next.type))
        toast(`The ${MACHINE_DATA[next.type].label} is built new, from the construction menu`);
      else if (why) toast(`Level ${next!.level}: ${why}`);
      else if (next && next.type !== m.type && !levelFits(world, m, next.type))
        toast('No room for the bigger level here: something is too close');
      else if (
        next &&
        next.type !== m.type &&
        !applyCommand(world, { type: 'levelMachine', id: m.id, delta: 1 })
      )
        toast('Not enough resources for the next level');
    } else if (e.code === 'KeyJ') {
      if (!levelFits(world, m, levelOf(m.type, -1))) toast('No room for that level here');
      else applyCommand(world, { type: 'levelMachine', id: m.id, delta: -1 });
    }
    syncStructures();
  }
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => {
  keys.clear();
  mouseHeld = false;
});
addEventListener('contextmenu', (e) => {
  e.preventDefault();
  // a right click closes the backpack, a machine or cache screen, or the construction menu; being a click, it lets
  // the browser hand the mouse straight back (Esc in a window cannot)
  if (isPaused()) return;
  if (containerUI.isOpen || crafterUI.isOpen) {
    containerUI.close();
    crafterUI.close();
  } else if (backpack.isOpen) backpack.close();
  else if (buildMenu.isOpen()) buildMenu.close();
});
const wheelStep = wheelStepper();
addEventListener(
  'wheel',
  (e) => {
    const playing = document.pointerLockElement === canvas && !buildMode && !isMenuOpen();
    const step = wheelStep(e, e.timeStamp, playing);
    if (!step) return;
    const list: (ToolId | 'hand')[] = ['hand', ...ownedTools()];
    const i = list.indexOf(viewmodel.held as ToolId | 'hand');
    const next = list[(i + step + list.length) % list.length];
    viewmodel.equip(next);
    mouseHeld = false;
    renderToolbar();
  },
  { passive: true },
);

/**
 * Doors open by themselves when the player comes close and shut again once they have walked away. An animal on its way
 * through one gets the same, and it is not shut on one standing in the doorway.
 */
const DOOR_OPEN_R = 2.6;
const DOOR_CLOSE_R = 3.6;
const DOOR_ANIMAL_R = 1.6;
function animalsAbout(): Walker[] {
  const out = [...habitatFx.walkers(), ...coopFx.walkers(), ...pufframFx.walkers()];
  const seal = world.skerry;
  if (seal)
    out.push({
      x: seal.x,
      z: seal.z,
      legs: seal.mode === 'go' || seal.mode === 'follow' ? (seal.route?.path ?? []) : [],
    });
  const sail = world.skimsail;
  if (sail) out.push({ x: sail.x, z: sail.z, legs: sail.mode === 'walk' ? (sail.route?.path ?? []) : [] });
  return out;
}
function updateDoors() {
  let changed = false;
  const px = player.pos.x;
  const pz = player.pos.z;
  const animals = world.doors.length ? animalsAbout() : [];
  for (const d of world.doors) {
    if (isWindow(d)) continue;
    // Glimmer is let through as you are
    const pet = world.pet && nestOf(world) ? world.pet : null;
    const dist = Math.min(
      Math.hypot(d.x - px, d.z - pz),
      pet && (pet.speed > 0 || pet.path) ? Math.hypot(d.x - pet.x, d.z - pet.z) + 0.8 : Infinity,
    );
    const animal = animals.some((a) => {
      const near = Math.hypot(d.x - a.x, d.z - a.z);
      if (d.open && near < 0.9) return true;
      return near < DOOR_ANIMAL_R && headingThrough(d, [a.x, a.z], a.legs);
    });
    const want = dist < DOOR_OPEN_R || animal ? true : dist > DOOR_CLOSE_R ? false : d.open;
    if (want === d.open) continue;
    applyCommand(world, { type: 'toggleDoor', id: d.id });
    audio.play('hatch', { pos: [d.x, d.y + 1.2, d.z], volume: 0.6 });
    changed = true;
  }
  if (changed) syncStructures();
}

/** Is the building piece under the crosshair close enough to take apart? */
function pieceInReach(hit: NonNullable<ReturnType<typeof aimRay>>): boolean {
  const [x, y, z] = hit.point;
  return Math.hypot(x - camera.position.x, y - camera.position.y, z - camera.position.z) <= PIECE_REACH;
}

/** F: take apart whatever built thing is under the crosshair; its cost comes back (overflow lands on the ground). */
function deconstruct(aim: ReturnType<typeof currentAim>, door: ReturnType<typeof doorAtRay>) {
  const drops = world.drops.length;
  let what: string;
  let at: [number, number, number] = [aim.aimX, camera.position.y - 1, aim.aimZ];
  if (aim.close) {
    what = MACHINE_DATA[aim.close.type].label;
    at = [aim.close.x, aim.close.y + 0.5, aim.close.z];
    if (!applyCommand(world, { type: 'removeMachine', id: aim.close.id })) return;
  } else if (door) {
    what = isWindow(door) ? 'Window' : 'Door';
    at = [door.x, door.y + 1, door.z];
    if (!applyCommand(world, { type: 'removeDoor', id: door.id })) return;
  } else if (!aim.machine && aim.hit?.structure && pieceInReach(aim.hit)) {
    what = PIECES[aim.hit.structure.type].label;
    if (!applyCommand(world, { type: 'remove', id: aim.hit.structure.id })) return;
  } else return;
  audio.play('build-remove', { pos: at });
  syncStructures();
  const dropped = world.drops.length - drops;
  toast(
    dropped
      ? `${what} taken apart. ${dropped} item${dropped > 1 ? 's' : ''} did not fit and ${dropped > 1 ? 'are' : 'is'} on the ground`
      : `${what} taken apart. Materials returned to your backpack`,
    dropped ? 'warn' : 'good',
  );
}

// ---- Reclaimer: hold the left mouse button on a loose resource to pull it into the pack ------------------
const groundItems = new GroundItems(world.seed);
scene.add(groundItems.group);
groundItems.height = (x, z) => (terrain.field ? terrain.field(x, z) : heightAt(x, z, world.seed));
// items spilled inside a building lie on its floor, not on the ground just under it
groundItems.dropHeight = (d) =>
  structureAt(world.structures, d.x, d.y, d.z, 0)?.y ?? groundItems.height(d.x, d.z);
let mouseHeld = false;
let reclaimT = 0;
let reclaimOn: GroundTarget | null = null;
const handPos = new THREE.Vector3();
const beamAim = new THREE.Vector3();
const groundAim = () => groundItems.aim(camera.position, fwd, toolStats(world.upgrades).reach);
const ringGround = (x: number, z: number) =>
  terrain.field ? terrain.field(x, z) : heightAt(x, z, world.seed);
const ringFloors = () => floorsOf(world.structures);
const radiusRing = new RadiusRing(ringGround, ringFloors);
scene.add(radiusRing.mesh);
// placing a level 1 Animal Habitat: green discs round the Grass Spreaders show where it may stand
const grassReach = Array.from({ length: 8 }, () => new RadiusRing(ringGround, ringFloors, 0.26));
for (const r of grassReach) scene.add(r.mesh);
function showGrassReach(on: boolean, t: number) {
  const spreaders = on
    ? world.machines
        .filter((m) => MACHINE_DATA[m.type]?.family === 'grass')
        .sort(
          (a, b) =>
            Math.hypot(a.x - camera.position.x, a.z - camera.position.z) -
            Math.hypot(b.x - camera.position.x, b.z - camera.position.z),
        )
    : [];
  grassReach.forEach((r, i) => {
    const m = spreaders[i];
    if (m) r.show(m.x, m.z, HABITAT_RADIUS, 0x7cf06a, t);
    else r.hide();
  });
}
const nearbyMarks = new NearbyMarks(ringGround, ringFloors);
scene.add(nearbyMarks.group);
type Placed = Pick<Machine, 'type' | 'x' | 'y' | 'z' | 'rot'> & { id?: number };
const ZONE = 0x7dffc0;
const ZONE_DIM = 0x5f8a7a;
const LOCKER = 0xffd34d;
/** The outlines for nearby storage around `src` (a machine being looked at or placed). */
function nearbyMarksFor(src: Placed, bad: boolean): Mark[] {
  const marks: Mark[] = [];
  const floorY = (m: Placed) => (floorOf(m, world.structures) ? m.y : null);
  const zone = (m: Placed, color: number): Mark => ({
    box: machineBox(m),
    pad: reachOf(m),
    floorY: floorY(m),
    color,
    width: 0.16,
  });
  const tight = (m: Placed, color: number): Mark => ({
    box: machineBox(m),
    pad: 0.08,
    floorY: floorY(m),
    color,
    width: 0.12,
  });
  if (usesNearby(src)) {
    marks.push(zone(src, bad ? 0xff7a6a : ZONE));
    for (const l of [
      ...producersBeside(src, world.machines),
      ...nearbyStorage(src, world.machines, world.structures),
    ])
      marks.push(tight(l, LOCKER));
  } else if (isStorage(src)) {
    // a locker: the machines it feeds (bright), and others close by that it could feed (dim)
    const fed = new Set(servedBy(src, world.machines, world.structures).map((m) => m.id));
    const near = world.machines
      .filter((m) => usesNearby(m) && Math.hypot(m.x - src.x, m.z - src.z) < 9)
      .sort((a, b) => Number(fed.has(b.id)) - Number(fed.has(a.id)));
    for (const m of near) marks.push(zone(m, fed.has(m.id) ? ZONE : ZONE_DIM));
    if (fed.size) marks.push(tight(src, bad ? 0xff7a6a : LOCKER));
  }
  return marks.slice(0, MAX_MARKS);
}
/** Plant `crop` in a Grow Cell from the pack or the lockers next to it; returns an error, or null. */
function plantCell(m: Machine, crop: CropKind): string | null {
  if (!applyCommand(world, { type: 'plantCrop', id: m.id, crop })) {
    const needs = Object.keys(plantCost(m.type, crop)).map((id) => `1 ${ITEMS[id as ItemId].label}`);
    return `Planting needs ${needs.join(' and ')}, in your backpack or in storage next to the ${MACHINE_DATA[m.type].label}`;
  }
  audio.play('seed-plant', { pos: [m.x, m.y + 0.5, m.z] });
  return null;
}
/** Harvest a ripe Grow Cell into the pack (or a locker next to it); returns an error, or null. */
function harvestCell(m: Machine): string | null {
  const held = () => seedCount(world.items) + seedCount(nearbyItems(world, m.id));
  const seeds = held();
  if (!applyCommand(world, { type: 'harvest', id: m.id }))
    return 'Your backpack and the storage next to it are full';
  audio.play('pickup-small', { pos: [m.x, m.y + 0.5, m.z] });
  if (held() > seeds) toast('Harvested, and you saved a seed', 'good');
  return null;
}
/** One bed's state in a line: empty, growing (stage and time left) or ripe. */
function bedLine(c: Crop | undefined, g: GrowerDef): string {
  if (!c) return 'empty bed';
  const { stage, ripe } = cropStage(c.growth);
  if (ripe) return `${CROP_LABEL[c.kind]} ripe`;
  const left = Math.max(0, Math.ceil((CROP_STAGE_SECONDS * 3 - c.growth) / (world.growRate * g.speed)));
  return `${CROP_LABEL[c.kind]} stage ${stage}/3 · ${left}s left`;
}
/**
 * Machines with a make/plant screen (Workbench recipes, Mender's Bench upgrades, Kitchen dishes, Science Bench
 * cultures, grower crops).
 */
const opensCrafter = (m: Machine) =>
  ['workbench', 'menders_bench', 'kitchen', 'science_bench'].includes(MACHINE_DATA[m.type].family) ||
  isGrowCell(m.type);
function openMachineSlots(m: Machine) {
  containerUI.open(
    `machine:${m.id}`,
    `${MACHINE_DATA[m.type].label}${MACHINE_DATA[m.type].level ? ` · level ${MACHINE_DATA[m.type].level}` : ''}`,
  );
}
/** Shovel on the grass around a Grass Spreader: cut one plant fiber. True if the click was used. */
let cutting = 0;
function tryCutGrass(): boolean {
  const hit = currentAim().hit;
  if (!hit || cutting) return false;
  const [hx, hy, hz] = hit.point;
  if (Math.hypot(hx - camera.position.x, hy - camera.position.y, hz - camera.position.z) > 4.5) return false;
  const m = cuttableGrassAt(world.machines, hx, hz);
  if (!m) {
    const anyGrass = world.machines.some(
      (x) => MACHINE_DATA[x.type].family === 'grass' && Math.hypot(x.x - hx, x.z - hz) < 24,
    );
    if (anyGrass) toast('This grass has been cut. It grows back in a little while');
    return anyGrass;
  }
  if (packRoom(world, 'fiber') < 1) {
    toast('Your backpack is full');
    return true;
  }
  const digScale = toolStats(world.upgrades).digScale;
  viewmodel.dig(0.7 * digScale, performance.now() / 1000);
  audio.play('dig-stroke', { pos: [hx, hy + 0.1, hz] });
  cutting = window.setTimeout(() => {
    cutting = 0;
    const seeds = SEED_ITEMS.map((id) => world.items[id] ?? 0);
    const drops = world.drops.length;
    if (applyCommand(world, { type: 'cutGrass', id: m.id, at: [hx, hy, hz] })) {
      audio.play('pickup-small', { pos: [hx, hy + 0.2, hz] });
      if (world.drops.length > drops)
        toast('+1 Plant Fiber. Your backpack is full, so a seed is on the ground', 'warn');
      else {
        const got = SEED_ITEMS.find((id, i) => (world.items[id] ?? 0) > seeds[i]) as ItemId | undefined;
        toast(got ? `+1 Plant Fiber · +1 ${ITEMS[got].label.slice(0, -1)}` : '+1 Plant Fiber', 'good');
      }
    }
  }, 600 * digScale);
  return true;
}
function tryGather(t: GroundTarget): boolean {
  const ok =
    t.kind === 'node'
      ? applyCommand(world, { type: 'gather', key: t.node.key })
      : applyCommand(world, { type: 'pickupDrop', id: t.drop.id });
  if (ok) {
    groundItems.collect(t);
    audio.play('pickup-small', { pos: [t.x, t.y + 0.2, t.z], jitter: 0.05 });
  } else if (packRoom(world, t.item) < 1) toast('Your backpack is full. Store things at your base');
  return ok;
}
function updateReclaimer(dt: number) {
  const active = mouseHeld && viewmodel.held === 'reclaimer' && !buildMode && !isMenuOpen() && !isPaused();
  viewmodel.setBeam(active);
  // the tool's muzzle, a little in front of the camera
  const ndc = viewmodel.muzzleNdc;
  handPos
    .set(ndc.x, ndc.y, 0.5)
    .unproject(camera)
    .sub(camera.position)
    .normalize()
    .multiplyScalar(0.8)
    .add(camera.position);
  const pull = toolStats(world.upgrades).pullSeconds;
  const t = active ? groundAim() : null;
  const same =
    t &&
    reclaimOn &&
    ((t.kind === 'node' && reclaimOn.kind === 'node' && t.node.key === reclaimOn.node.key) ||
      (t.kind === 'drop' && reclaimOn.kind === 'drop' && t.drop.id === reclaimOn.drop.id));
  if (!same) reclaimT = 0;
  reclaimOn = t;
  // with nothing to pull, the beam reaches toward the crosshair (where the beam would land), dimmer
  beamAim.copy(camera.position).addScaledVector(fwd, toolStats(world.upgrades).reach);
  groundItems.beam(active, t, handPos, beamAim, camera.position, dt);
  // a soft held buzz while the trigger is down, rising a touch in pitch as the pull completes
  audio.sustain('reclaim-beam', active, {
    volume: 0.42,
    rate: 1 + (t ? 0.08 * Math.min(1, reclaimT / pull) : 0),
  });
  if (t) {
    reclaimT += dt;
    if (reclaimT >= pull) {
      reclaimT = 0;
      if (!tryGather(t)) mouseHeld = false;
    }
  }
  groundItems.animate(dt, handPos);
}

addEventListener('mouseup', (e) => {
  if (e.button === 0) mouseHeld = shearClick = false;
});
addEventListener('mousedown', (e) => {
  if (document.pointerLockElement !== canvas) return;
  if (!buildMode) {
    // a click on Glimmer strokes it, as E does (and does not open the nest it may be lying in)
    if (e.button === 0 && viewmodel.held !== 'grapple' && aimingAtPet()) return touchPet();
    const pal = e.button === 0 && viewmodel.held !== 'grapple' ? companions?.aimed() : null;
    if (pal) return companions!.use(pal);
    const puff = e.button === 0 && viewmodel.held !== 'grapple' ? aimedPuff() : null;
    if (puff) {
      shearClick = true;
      return touchPuff(puff, true);
    }
    if (e.button === 0) {
      // left click a Workbench: its crafting screen; an Extractor, Compost Bin, Water Condenser or locker: its slots
      const m = currentAim().close;
      if (m && opensCrafter(m)) {
        crafterUI.open(m.id, MACHINE_DATA[m.type].label);
        return;
      }
      if (m && opensSlots(m)) {
        openMachineSlots(m);
        return;
      }
      if (m && isScanner(m)) {
        scannerPanel.open(m.id);
        return;
      }
      if (m && isBeacon(m)) {
        beaconPanel.open(m.id, m.label ?? '', beaconColor(m));
        return;
      }
      if (viewmodel.held === 'shovel' && !m && tryCutGrass()) return;
      if (viewmodel.held === 'grapple') {
        fireGrapple();
        return;
      }
      mouseHeld = true;
      if (viewmodel.held !== 'reclaimer') {
        const g = groundAim();
        if (g && world.tools.includes('reclaimer'))
          toast(`Press ${toolKey('reclaimer')} to hold the Reclaimer`);
        else if (g) toast('Craft a Reclaimer (Tab, backpack) to collect resources');
      }
    }
    return;
  }
  // building: right click leaves build mode, back to plain play
  if (e.button === 2) {
    buildMode = false;
    renderHotbar();
    return;
  }
  if (e.button !== 0 || takingApart) return;
  const ray = currentAim();
  if (buildTab === 'machines') {
    if (machinePlacement) {
      const ok = applyCommand(world, {
        type: 'placeMachine',
        machine: machinePlacement.type,
        aimX: ray.aimX,
        aimZ: ray.aimZ,
        rot: machineRot,
      });
      if (ok) audio.play('place-item', { pos: [ray.aimX, camera.position.y - 1, ray.aimZ] });
      else if (machinePlacement.valid) buildMenu.say('Not enough resources');
      else if (machinePlacement.reason) buildMenu.say(machinePlacement.reason);
    }
    syncStructures();
    return;
  }
  if (placement) {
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
  }
});
const euler = new THREE.Euler(0, 0, 0, 'YXZ');
const fwdTmp = new THREE.Vector3();
const UP = { x: 0, y: 1, z: 0 };
/** how far indoors the player is for a surge's storm, 0..1 (eased, so a doorway does not pop) */
let shelter = 0;
const fwd = new THREE.Vector3();
const aimOrigin: [number, number, number] = [0, 0, 0];
const aimDir: [number, number, number] = [0, 0, 0];
function currentAim(): {
  hit: ReturnType<typeof aimRay>;
  /** what the crosshair is on, from up to 14 m: enough to name it and show what it covers */
  machine: Machine | null;
  /** the same, only when close enough to use it */
  close: Machine | null;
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
  let machine = mh && mh.dist <= hitDist + 0.3 ? mh.machine : null;
  let machineDist = machine ? mh!.dist : Infinity;
  let aimX = hit ? hit.point[0] : camera.position.x + fwd.x * 8;
  let aimZ = hit ? hit.point[2] : camera.position.z + fwd.z * 8;
  if (boating) {
    // boats and decks: only when really in front, so aiming at a room's floor never takes the deck under it
    const fh = aimFloating(boating.things(), aimOrigin, aimDir);
    let surface = Infinity;
    if (fh && fh.dist < hitDist - 0.15 && (!machine || fh.dist < mh!.dist)) {
      machine = fh.thing;
      surface = machineDist = fh.dist;
    }
    // building: aim at the water (or a deck) rather than the bed under it
    if (buildMode) {
      if (surface === Infinity && fwd.y < -0.01) {
        const t = (waterLevel.value + 0.1 - camera.position.y) / fwd.y;
        if (t > 0 && t < Math.min(hitDist, 30)) surface = t;
      }
      if (surface < Infinity) {
        aimX = camera.position.x + fwd.x * surface;
        aimZ = camera.position.z + fwd.z * surface;
      }
    }
  }
  return { hit, machine, close: machineDist <= MACHINE_REACH ? machine : null, aimX, aimZ };
}

/** Hive wildflowers and bees, and their buzz when the player is close to a Hive with bees out. */
function updateHives(dt: number) {
  const busy = busyHives(world.machines);
  const views: HiveView[] = [];
  let buzz = 0;
  for (const m of world.machines) {
    if (!isHive(m)) continue;
    views.push({
      id: m.id,
      x: m.x,
      y: m.y,
      z: m.z,
      top: m.y + MACHINE_DATA[m.type].h * 0.8,
      meadow: m.meadow ?? 0,
      busy: busy.includes(m),
      bloomers: hiveFlowers(world.machines, m).map((b) => ({
        x: b.x,
        z: b.z,
        level: Math.max(1, MACHINE_DATA[b.type].level || 1),
      })),
    });
  }
  const night = world.time < 6 || world.time > 19.5;
  hiveFx.update(views, isPaused() ? 0 : dt, night);
  for (const v of views) {
    if (!hiveFx.beesOut(v.id)) continue;
    const d = Math.hypot(v.x - player.pos.x, v.z - player.pos.z);
    buzz = Math.max(buzz, Math.pow(Math.max(0, 1 - d / 11), 2));
  }
  audio.sustain('bee-buzz', buzz > 0.01 && !isPaused(), { volume: buzz * 0.55 });
}

/** Frost Spine: the nearest stove crackles and the nearest electric heater hums; a cold player's teeth chatter. */
let shiverT = 4;
function updateColdSounds(dt: number) {
  if (!frost) return;
  let stove = 0;
  let hum = 0;
  for (const m of world.machines) {
    if (!isHeater(m.type) || !m.working) continue;
    const reach = m.type === 'ember_stove' ? 9 : 14;
    const d = Math.hypot(m.x - player.pos.x, m.y - player.pos.y, m.z - player.pos.z);
    const near = Math.pow(Math.max(0, 1 - d / reach), 1.5);
    if (m.type === 'ember_stove') stove = Math.max(stove, near);
    else hum = Math.max(hum, near);
  }
  audio.sustain('heater-stove', stove > 0.01 && !isPaused(), { volume: stove * 0.7 });
  audio.sustain('heater-hum', hum > 0.01 && !isPaused(), { volume: hum * 0.5 });
  if (world.player.vitals.hazard > 60 && !isPaused()) {
    shiverT -= dt;
    if (shiverT <= 0) {
      shiverT = 7 + Math.random() * 6;
      audio.play('shiver', { volume: 0.5, jitter: 0.06 });
    }
  }
}

/** Dune hoppers round each Animal Habitat, and their chirps and paw thumps when the player is close. */
const hopperLast = { x: 0, z: 0 };
function updateHabitats(dt: number) {
  const views: HabitatView[] = [];
  for (const m of world.machines) {
    if (!isHabitat(m)) continue;
    views.push({
      id: m.id,
      x: m.x,
      y: m.y,
      z: m.z,
      rot: m.rot,
      hoppers: hoppersOf(m),
      grass: habitatGrass(world.machines, m).map((g) => ({
        x: g.x,
        z: g.z,
        r: GRASS_RADIUS[Math.max(1, MACHINE_DATA[g.type].level || 1) - 1] ?? 6,
      })),
    });
  }
  const step = isPaused() ? 0 : dt;
  const speed = step > 0 ? Math.hypot(player.pos.x - hopperLast.x, player.pos.z - hopperLast.z) / step : 0;
  hopperLast.x = player.pos.x;
  hopperLast.z = player.pos.z;
  const night = world.time < 6 || world.time > 19.5;
  const sounds = habitatFx.update(
    views,
    step,
    night,
    new THREE.Vector3(player.pos.x, player.pos.y, player.pos.z),
    speed,
    camera.position,
  );
  for (const snd of sounds)
    audio.play(snd.id, {
      pos: snd.pos,
      volume: (snd.id === 'hopper-hop' ? 0.35 : 0.45) * Math.max(0.15, 1 - snd.dist / 14),
      jitter: 0.08,
    });
  updateCoops(dt, speed);
  updatePuffs(dt, speed);
}

const GLIMMER_VOLUME = {
  'glimmer-yip': 0.5,
  'glimmer-snuffle': 0.35,
  'glimmer-warble': 0.5,
  'glimmer-hum': 0.3,
  'glimmer-step': 0.22,
};
function glimmerView(): GlimmerView | null {
  const p = world.pet;
  const nest = nestOf(world);
  if (!p || !nest) return null;
  const finds: string[] = [];
  for (const [id, n] of Object.entries(world.containers[`machine:${nest.id}`] ?? {}))
    for (let i = 0; i < n && finds.length < NEST_SLOTS; i++) finds.push(id);
  return { ...p, nest: { x: nest.x, y: nest.y, z: nest.z, finds } };
}
function updateGlimmer(dt: number) {
  const sounds = glimmerFx.update(
    glimmerView(),
    isPaused() ? 0 : dt,
    isPetDark(world.time),
    new THREE.Vector3(player.pos.x, player.pos.y, player.pos.z),
    camera.position,
  );
  for (const snd of sounds)
    audio.play(snd.id, {
      pos: snd.pos,
      volume: GLIMMER_VOLUME[snd.id] * Math.max(0.15, 1 - snd.dist / 24),
      jitter: 0.07,
    });
}

/** What an Animal Habitat is doing, for the crosshair. */
function habitatStatus(m: Machine): string {
  const n = hoppersOf(m);
  const out = n ? `${n} dune hopper${n === 1 ? '' : 's'} living here` : 'no hoppers yet';
  if (!habitatGrass(world.machines, m).length)
    return `${out} · No grass nearby: build a Grass Spreader within ${HABITAT_RADIUS} m`;
  if (!m.working) return `${out} · No power: no new hoppers come`;
  if (n >= HOPPER_MAX) return `${out} (all ${HOPPER_MAX})`;
  return `${out} · next in ${Math.max(1, Math.ceil(HOPPER_SECONDS - (m.progress ?? 0)))}s`;
}

/** Hens round each Hen Coop, and their clucks and flapping when the player is close. */
function updateCoops(dt: number, speed: number) {
  const views: CoopView[] = [];
  for (const m of world.machines)
    if (isCoop(m)) views.push({ id: m.id, x: m.x, y: m.y, z: m.z, rot: m.rot, hens: hensOf(m) });
  if (!views.length && !coopFx.group.children.length) return;
  const night = world.time < 6 || world.time > 19.5;
  const sounds = coopFx.update(
    views,
    isPaused() ? 0 : dt,
    night,
    new THREE.Vector3(player.pos.x, player.pos.y, player.pos.z),
    speed,
    camera.position,
  );
  for (const snd of sounds)
    audio.play(snd.id, {
      pos: snd.pos,
      volume: (snd.id === 'hen-flap' ? 0.5 : 0.45) * Math.max(0.15, 1 - snd.dist / 14),
      jitter: 0.1,
    });
}

const PUFFRAM_VOLUME: Record<PufframSoundId, number> = {
  'puffram-hum': 0.45,
  'puffram-huff': 0.5,
  'puffram-pop': 0.5,
  'puffram-munch': 0.4,
  'puffram-sneeze': 0.45,
  'puffram-snip': 0.5,
  'glimmer-step': 0.2,
};
/** The Puffram round each Shearing Shed, their voices, and the player's hands in their wool. */
function updatePuffs(dt: number, speed: number) {
  const views: ShedView[] = [];
  for (const m of world.machines)
    if (isShed(m))
      views.push({
        id: m.id,
        x: m.x,
        y: m.y,
        z: m.z,
        rot: m.rot,
        puffs: puffsOf(m).map((p) => ({ wool: woolOf(p), snack: !!p.snack })),
      });
  if (!views.length && !pufframFx.busy) return;
  if (!isPaused()) updateShearing(dt);
  const pet = world.pet && nestOf(world) ? world.pet : null;
  const sounds = pufframFx.update(
    views,
    isPaused() ? 0 : dt,
    world.time < 6 || world.time > 19.5,
    {
      player: new THREE.Vector3(player.pos.x, player.pos.y, player.pos.z),
      playerSpeed: speed,
      pet: pet && { x: pet.x, z: pet.z, speed: pet.speed },
    },
    camera.position,
  );
  for (const snd of sounds)
    audio.play(snd.id, {
      pos: snd.pos,
      volume: PUFFRAM_VOLUME[snd.id] * snd.volume * Math.max(0.1, 1 - snd.dist / 18),
      rate: snd.rate,
      jitter: 0.06,
    });
}

/** What a Hen Coop is doing, for its screen and the crosshair. */
function coopStatus(m: Machine): string {
  const n = hensOf(m);
  const out = n ? `${n} hen${n === 1 ? '' : 's'} living here` : 'no hens yet';
  if (!m.working) return `${out} · No power: the hens lay nothing and no new hens come`;
  const box = world.containers[`machine:${m.id}`] ?? {};
  const each = (left: number) => Math.max(1, Math.ceil(left / Math.max(1, n)));
  const eggs =
    (box.egg ?? 0) >= COOP_EGG_CAP ? 'Eggs full' : `next Egg in ${each(EGG_SECONDS - (m.laying ?? 0))}s`;
  const feathers =
    (box.feather ?? 0) >= COOP_FEATHER_CAP
      ? 'Feathers full'
      : `next Feather in ${each(FEATHER_SECONDS - (m.moult ?? 0))}s`;
  const more =
    n >= HEN_MAX ? '' : ` · next hen in ${Math.max(1, Math.ceil(HEN_SECONDS - (m.progress ?? 0)))}s`;
  return `${out}${more} · ${eggs} · ${feathers}`;
}

/** Algae Tower crust, clear air and spores. */
function updateAlgae(dt: number) {
  const views: AlgaeView[] = [];
  for (const m of world.machines)
    if (isAlgae(m)) views.push({ id: m.id, x: m.x, y: m.y, z: m.z, crust: crustOf(m), working: !!m.working });
  algaeFx.update(views, camera.position, isPaused() ? 0 : dt);
}

/** What an Algae Tower is doing, for its screen and the crosshair. */
function algaeStatus(m: Machine): string {
  if (!m.working) return "No power: the zone's machines need more energy than its generators make";
  const c = crustOf(m);
  const crust =
    c >= 1
      ? `algae crust covers ${ALGAE_RADIUS} m, the air here is clearer`
      : `algae spreading: ${Math.round(c * ALGAE_RADIUS)} of ${ALGAE_RADIUS} m`;
  const n = world.containers[`machine:${m.id}`]?.algae ?? 0;
  const next =
    n >= ALGAE_SLOTS
      ? 'full of Algae: take some out'
      : `next Algae in ${Math.max(1, Math.ceil(ALGAE_SECONDS - (m.progress ?? 0)))}s`;
  return `${crust[0].toUpperCase()}${crust.slice(1)} · ${next}`;
}

/** A machine seen from too far off to use: just what it is, so no key is offered that would do nothing. */
function farMachineText(m: Machine): string {
  const d = MACHINE_DATA[m.type];
  return `${d.label}${d.level ? ` · level ${d.level}` : ''} · move closer`;
}
/** One line about the machine under the crosshair, and the food counter. */
function machineText(m: Machine | null): string {
  if (!m) return '';
  const d = MACHINE_DATA[m.type];
  if (m.frozen) return `${d.label} · Frozen: it needs a heater within reach`;
  if (m.off && d.family === 'melt_tower') return `${d.label} · ${NO_SNOW}`;
  const parts = [`${d.label}${d.level ? ` · level ${d.level}` : ''}`];
  if (isBeacon(m)) parts[0] = `Beacon · ${beaconName(m, world.machines)} · E name and colour`;
  if (isBed(m))
    parts.push(currentBed(world)?.id === m.id ? 'you wake up here' : 'E wake up here after blacking out');
  if (d.light)
    parts.push(m.off ? 'off · E switch on' : m.working ? 'E switch off' : 'No power · E switch off');
  if (d.family === 'plant_pot') {
    const t = Math.min(1, (m.growth ?? 0) / PLANT_POT_GROW);
    parts.push(t >= 1 ? 'fully grown' : `growing ${Math.floor(t * 100)}%`);
  }
  if (d.family === 'log_frame')
    parts.push(`${foundIn(world.logs ?? [], zone)} of ${LOG_COUNT} Warden logs found`);
  const grower = growerOf(m.type);
  if (grower) {
    const beds = bedsOf(m);
    if (beds.length > 1 || m.crop) parts.push(beds.map((c) => bedLine(c, grower)).join(' · '));
    if (beds.some((c) => c && cropStage(c.growth).ripe)) parts.push('E harvest');
    else if (beds.some((c) => !c)) parts.push('E or click to choose a crop');
  }
  if (d.family === 'workbench') parts.push('Left click to craft');
  if (d.family === 'menders_bench') parts.push('Left click to upgrade');
  if (d.family === 'kitchen') parts.push('Left click to cook');
  if (d.family === 'science_bench') parts.push('Left click to culture and mix');
  if (isScanner(m)) parts.push(`${sweepDone(m) ? 'sweep complete' : 'sweeping'} · Click or E open`);
  if (isAssembler(m)) {
    const s = assemblerState(m, world.machines, world.structures, world.containers);
    if (s.kind !== 'off')
      parts.push(
        s.kind === 'idle'
          ? 'nothing picked to make'
          : `${itemMeta(s.recipe.id).label}${s.kind === 'full' ? ': full' : s.kind === 'missing' ? ': waiting for materials' : ''}`,
      );
  } else if (isCompostMk2(m)) {
    if (grassWithin(m, world.machines, COMPOST_MK2_REACH).length) parts.push('cuts the grass near it');
    else parts.push('no spreader grass within reach');
  } else if (usesNearby(m)) {
    const n = linkedStorage(world, m.id).length;
    parts.push(n ? `uses ${n} storage locker${n > 1 ? 's' : ''} next to it` : 'no storage next to it');
  } else if (isStorage(m)) {
    const fed = servedBy(m, world.machines, world.structures);
    if (fed.length)
      parts.push(`feeds ${[...new Set(fed.map((x) => MACHINE_DATA[x.type].label))].join(', ')}`);
  }
  if (isDroneDock(m))
    parts.push(
      `${droneCount(m)} drones, ${m.jobs?.filter((j) => j.phase !== 'hold').length ?? 0} flying`,
      ...(drowned ? ['U upgrade · J downgrade'] : []),
    );
  if (m.collect) parts.push('drones collect');
  if (m.stock) parts.push(`drones keep ${m.stock === ANY_STOCK ? 'anything' : itemMeta(m.stock).label} here`);
  if (opensSlots(m)) parts.push('Click or E open');
  if (usesEnergy(m.type) && !m.working && !d.light) parts.push('No power');
  if (d.family === 'grass') {
    const n = Math.floor(m.grass ?? 0);
    parts.push(n > 0 ? `${n} grass to cut with the Shovel` : 'grass growing');
  }
  if (d.family === 'breather') parts.push(m.working ? `air within ${BREATHER_RADIUS} m` : 'no air');
  if (isNursery(m)) parts.push(nurseryStatus(world, m));
  if (isHive(m)) parts.push(hiveStatus(m));
  if (isAlgae(m)) parts.push(algaeStatus(m));
  if (isHabitat(m)) parts.push(habitatStatus(m));
  if (isPetNest(m.type)) parts.push(nestStatus(m));
  const pals = companions?.machineStatus(m);
  if (pals) parts.push(pals);
  if (isCoop(m)) parts.push(coopStatus(m));
  if (isShed(m)) parts.push(shedStatus(m));
  if (d.family === 'grass' || d.family === 'flower' || d.family === 'storage' || d.family === 'extractor')
    parts.push('U upgrade · J downgrade');
  if (buildMode) parts.push('F take apart');
  return parts.join(' · ');
}
/** What a Pollinator Hive is doing, for its screen and the crosshair. */
function hiveStatus(m: Machine): string {
  if (!m.working) return "No power: the zone's machines need more energy than its generators make";
  if (!hiveFlowers(world.machines, m).length)
    return `No flowers nearby: build a Flower Bloomer within ${HIVE_RADIUS} m`;
  const box = world.containers[`machine:${m.id}`] ?? {};
  const spread = Math.round(((m.meadow ?? 0) / MEADOW_SECONDS) * 100);
  const seeds =
    seedCount(box) >= HIVE_SEED_CAP
      ? 'Seeds full'
      : `next Seed in ${Math.max(1, Math.ceil(HIVE_SEED_SECONDS - (m.progress ?? 0)))}s`;
  const honey =
    (box.honey ?? 0) >= HIVE_HONEY_CAP
      ? 'Honey full'
      : `next Honey in ${Math.max(1, Math.ceil(HIVE_HONEY_SECONDS - (m.honey ?? 0)))}s`;
  return `Bees out · wildflowers ${spread}% spread · ${seeds} · ${honey}`;
}
let hudKey = '';

const startEl = document.getElementById('start')!;
startEl.addEventListener('click', capture);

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
let quitting = false;
/** Set once a flight has swapped the world to another zone: nothing may run on this page any more. */
let travelling = false;

/**
 * Fly to another zone. The world swaps to it (sim/world.ts `travel`), is saved with the player at the arrival spot,
 * and the page reloads into that save. Call it once the screen is covered (the flight's whiteout).
 */
async function travelTo(dest: ZoneId): Promise<boolean> {
  if (dest === zone || travelling) return false;
  if (!savingEnabled) {
    // debug boot: no save to carry the world across, so just open the other zone
    const u = new URLSearchParams(location.search);
    u.set('zone', dest);
    if (world.travel?.pending) u.set('arrive', String(world.travel.flights));
    location.search = u.toString();
    return true;
  }
  travelling = true;
  quitting = true; // no autosave from here: the player's position belongs to the zone being left
  if (!applyCommand(world, { type: 'travel', zone: dest })) {
    travelling = quitting = false;
    return false;
  }
  applyCommand(world, { type: 'setTime', hour: 10 }); // land in daylight
  const at = ZONES[dest].spawn;
  try {
    await writeSave({
      v: 1,
      name: saveName,
      slot: saveSlot,
      createdAt,
      savedAt: Date.now(),
      playSeconds: Math.round(playSeconds),
      world,
      player: { x: at.x, y: heightAt(at.x, at.z, world.seed) + 1.1, z: at.z, yaw: at.yawRad, pitch: 0 },
      extras: collectExtras(),
    });
  } catch (err) {
    applyCommand(world, { type: 'travel', zone });
    travelling = quitting = false;
    throw err;
  }
  stashTravel(saveSlot, zone);
  location.reload();
  return true;
}
const awayZones = createAwayZones(world, () => travelling);
const pauseMenu = createPauseMenu({
  resume: () => {
    resumeGame();
    if (getSettings().fullscreen) enterFullscreen();
  },
  save: async () => {
    await awayZones.refresh();
    await saveGame();
  },
  quit: async () => {
    quitting = true;
    try {
      await awayZones.refresh();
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
  relock();
}
document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  document.body.classList.toggle('playing', locked);
  if (locked) {
    if (!entered) {
      startEl.classList.add('resume');
      startEl.innerHTML = '<div class="resume-pill">Click to resume</div>';
    }
    entered = true;
    if (isMenuOpen('pause')) {
      setPaused(false);
      closeMenu('pause');
      pauseMenu.close();
    }
    return;
  }
  // Lost the mouse. Esc (or any other cause) opens the pause menu unless another menu took the mouse on purpose.
  // Decide from the state at the moment the mouse went (a slow frame can delay the timeout below).
  const menuAtLoss = isMenuOpen();
  const fromMenuEsc = performance.now() - menuEscAt < 1500;
  setTimeout(() => {
    if (!entered || quitting || menuAtLoss || isMenuOpen() || document.pointerLockElement === canvas) return;
    if (fromMenuEsc) return; // that Esc closed a menu: back to play, not pause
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
// The browser refuses to re-grab the mouse after Esc (Esc is not a user gesture). Play goes on; the screen shows
// a small "click to resume" and the next click takes the mouse back. No pause menu.
document.addEventListener('pointerlockerror', () => {});
addEventListener('keydown', (e) => {
  if (e.code !== 'Escape' || e.repeat) return;
  if (isMenuOpen('pause')) resumeGame();
  // Esc in plain play pauses. In full screen the keyboard lock delivers it with the mouse still held; in a window
  // the browser takes the mouse first (the lock-loss handler pauses) and this covers a mouse it never gave back.
  else if (entered && !quitting && !isMenuOpen() && !buildMode && performance.now() - menuEscAt > 400)
    openPause();
});
// the zones left behind are brought up to date every ten minutes of play (and on Save and Quit, above)
let awayAt = 0;
setInterval(() => {
  if (playSeconds - awayAt < 600) return;
  awayAt = playSeconds;
  void awayZones.refresh();
}, 15000);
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
  terrain.update(x, z, 100);
  physics.update(x, z, 9);
  city?.settle(x, z);
  player.teleport(x, y, z);
}
if (params.get('hud') === '0') document.getElementById('hud')!.style.display = 'none';
// the restoration and time-of-day sliders are debug tools now (?debug=1)
if (!params.has('debug')) document.getElementById('panel')!.style.display = 'none';

// Landmark solids exist only near the player (big trimeshes), and the Vault airlock door blocks until it is open
/** A blocking box in the Vault's model space (nothing where the zone has no Vault). */
function vaultBox(at: [number, number, number], hx: number, hy: number, hz: number) {
  const [x, y, z] = basin ? landmarks.vaultPoint(...at) : [0, -1000, 0];
  return { cx: x, cy: y, cz: z, hx, hy, hz };
}
const vaultDoorBox = vaultBox([0, 1.3, 4.75], 1.2, 1.4, 0.14);
/** Standing on the Launch Platform deck (lm_launchpad.py: an 18.6 x 22 m deck): the Seed Ark console is here. */
function onLaunchDeck(): boolean {
  if (!basin) return false;
  const [lx, lz] = worldToLocal(LANDMARK_BY_ID.launch_platform, player.pos.x, player.pos.z);
  return Math.abs(lx) < 9.3 && lz > -9.3 && lz < 12.8;
}
/** Close to the Vault Annex blast door, on the hall side. */
function atAnnexDoor(): boolean {
  if (!basin) return false;
  const [lx, lz] = landmarks.vaultLocal(player.pos.x, player.pos.z);
  return Math.hypot(lx - ANNEX_DOOR[0], lz - ANNEX_DOOR[1]) < 2.8 && lz > ANNEX_DOOR[1];
}
let arkWasUnlocked: boolean | null = null;
/** Once a second or so: unseal the Annex when the key holder walks up, and announce the Seed Ark unlocking. */
function checkLore() {
  if (drowned) return checkDrownedExit();
  if (!basin) return;
  if (!world.annexOpen && hasKey(world, WARDEN_KEY) && atAnnexDoor()) {
    if (applyCommand(world, { type: 'openAnnex' })) {
      landmarks.annexUnlocked = true;
      audio.play('ui-notify', { volume: 0.8 });
      toast('The Warden Key turns in the slot. The Annex blast door unseals', 'good');
    }
  }
  const unlocked = canBuildArk(world);
  if (arkWasUnlocked === false && unlocked && !arkState(world).built) {
    audio.play('stage-up', { volume: 0.9 });
    toast(
      'All the Warden logs found and the basin is half alive: build the Seed Ark at the Launch Platform',
      'good',
    );
  }
  arkWasUnlocked = unlocked;
}
let drownedWasOpen: boolean | null = null;
/** The Drowned City's way on: say so once, when the last log or the last of the Vi comes in. */
function checkDrownedExit() {
  const open = drownedExitOpen(world.logs ?? [], worldVi(world));
  if (drownedWasOpen === false && open) {
    audio.play('stage-up', { volume: 0.9 });
    toast(
      'All three logs found and the city is coming back: the way to the Glass Flats is open. The flight there comes in a later update',
      'good',
    );
  }
  drownedWasOpen = open;
}
// the Annex blast door: closed it fills the doorway; swung open the slab lies along the Annex's east side
const annexDoorBox = vaultBox([ANNEX_DOOR[0], 1.35, ANNEX_DOOR[1]], 1.2, 1.35, 0.18);
const annexOpenBox = vaultBox([-0.85, 1.35, -5.85], 0.2, 1.35, 1.1);
function syncLandmarks(dt: number, t: number) {
  landmarks.update(dt, player.pos.x, player.pos.z, t, env.night, shown);
  if (basin) {
    physics.setBlock('door:vault', landmarks.airlockBlocked, vaultDoorBox);
    physics.setBlock('door:annex', landmarks.annexBlocked, annexDoorBox);
    physics.setBlock('door:annex-open', !landmarks.annexBlocked, annexOpenBox);
  }
  arkScene.update(dt, t, env.night, camera.position);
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
  // standing on a roof or a deck over the water is not wading
  if (h < waterLevel.value + 0.15 && !(drowned && player.feetY > waterLevel.value + 0.15)) return 'water';
  if (frost) return frostFooting(x, z);
  if (drowned && player.feetY > h + 0.4) return 'metal';
  return shown > 0.3 ? 'grass' : 'dust';
};
/** Frost Spine underfoot: snow until it thaws, bare ice on the sea, river and glacier, then tundra. */
const footing: FrostSurface = { sea: 0, lead: 0, river: 0, glacier: 0 };
function frostFooting(x: number, z: number): Surface {
  const s = frostSurface(x, z, world.seed, footing);
  if (s.river > 0.5) return shown > RIVER_THAW ? 'water' : 'ice';
  if (s.lead > 0.5 && shown > 0.4) return 'water';
  if (s.sea > 0.5 || s.glacier > 0.5) return 'ice';
  return shown > 0.55 ? 'grass' : 'snow';
}
// ---- the Drowned City's water: swimming, the foul-water meter, the view under it and the tide --------------
const underwater = drowned ? createUnderwater(scene) : null;
const tideChip = drowned ? createTideChip(document.getElementById('hud')!) : null;
/** How deep the player is now (sim/foul-water.ts). */
let immersed: Immersion = 'dry';
let strokeT = 0;
let limitToldAt = -100;
let toldFoul = false;
/** The water under the player this step, for the body to swim in. */
function swimWater(): SwimWater | undefined {
  if (!drowned) return undefined;
  return {
    level: waterLevelOf(world, worldVi(world), zoneFullVi()),
    speed: wearsFins(world.player) ? FIN_SPEED : SWIM_SPEED,
    limit: canDiveDeep(world.player) ? Infinity : DIVE_LIMIT,
  };
}
/** The splash of going in, the slosh of coming up, strokes, and the two things worth telling the first time. */
function waterFeedback(was: Immersion, now: Immersion, fell: number, dt: number) {
  const deep = (i: Immersion) => i === 'swimming' || i === 'diving';
  if (!deep(was) && deep(now))
    audio.play('water-splash', { volume: Math.min(1, 0.35 + fell / 10), jitter: 0.06 });
  else if (was === 'diving' && now === 'swimming') audio.play('water-surface', { volume: 0.8, jitter: 0.05 });
  if (deep(now) && Math.hypot(player.pos.x - player.prev.x, player.pos.z - player.prev.z) > 0.01) {
    strokeT -= dt;
    if (strokeT <= 0) {
      strokeT = 1.15;
      audio.play('swim-stroke', { volume: now === 'diving' ? 0.45 : 0.7, jitter: 0.1 });
    }
  }
  if (!toldFoul && now !== 'dry') {
    toldFoul = true;
    if (world.player.vitals.hazard < 20)
      toast('The floodwater is foul: it fills your hazard meter while you are in it. Get out to dry off');
  }
  if (player.atLimit && playSeconds - limitToldAt > 8) {
    limitToldAt = playSeconds;
    toast('The water presses too hard below 6 m. A Dive Tank would take you deeper');
  }
}

const stepper = new FixedStepper(SIM_DT);
let shown = world.terraform;
let last = performance.now();
const stats = document.getElementById('stats')!;
const benchEl = document.getElementById('bench')!;
const profiler = new Profiler(renderer, stats, document.getElementById('fps')!);
profiler.instrument(post.composer);
if (params.get('perf') === '2') profiler.mode = 2;
document.body.classList.toggle('perf-detail', profiler.mode === 2);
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
    document.body.classList.toggle('perf-detail', profiler.mode === 2);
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
// landmark interior lamps (render/landmarks.ts), in world space; they only reach the player when they are inside
const interiorLamps = INTERIOR_LAMPS.filter((l) => landmarks.items.has(l.landmark));
const interiorLampPos = interiorLamps.map((l) => landmarks.point(l.landmark, ...l.at));
/** lampSort indices from here up are lamps the player built (entries of lampAt) */
const LAMP_BASE = 1_000_000;
const lampAt: { p: [number, number, number]; post: boolean; intensity?: number }[] = [];

// ---- shader and texture warm-up ---------------------------------------------------------------------
// The first time a material is drawn, the browser compiles its shaders and uploads its textures right then, which
// froze the game for up to 1.5 s when a landmark, glass case or machine part first came into view. Twice a second
// anything new in the scene is compiled in the background (KHR_parallel_shader_compile) and its textures are queued
// for upload, so by the time it is on screen it is ready.
const warmed = new WeakSet<THREE.Object3D>();
const warmedTextures = new WeakSet<THREE.Texture>();
const textureQueue: THREE.Texture[] = [];
const TEXTURE_SLOTS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'emissiveMap',
  'alphaMap',
  'bumpMap',
  'lightMap',
] as const;
let warmAcc = 1;
function warmUp(root: THREE.Object3D, cam: THREE.Camera, target: THREE.WebGLRenderTarget | null) {
  const fresh: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (warmed.has(o)) return;
    warmed.add(o);
    const mat = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    if (!mat) return;
    fresh.push(o);
    for (const m of Array.isArray(mat) ? mat : [mat])
      for (const k of TEXTURE_SLOTS) {
        const t = (m as unknown as Record<string, THREE.Texture | null | undefined>)[k];
        if (t?.isTexture && !warmedTextures.has(t)) {
          warmedTextures.add(t);
          textureQueue.push(t);
        }
      }
  });
  if (!fresh.length) return;
  // compile() walks its first argument for materials (hidden objects included) and the target scene for lights; a
  // stand-in root hands it just the new objects. It must run with the render target they are drawn into, because
  // tone mapping and colour space are part of the shader.
  const batch = new THREE.Object3D();
  batch.traverse = (cb) => fresh.forEach(cb);
  batch.traverseVisible = () => {};
  const before = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  renderer.compileAsync(batch, cam, root as THREE.Scene).catch(() => {});
  renderer.setRenderTarget(before);
}

// ---- getting ready ----------------------------------------------------------------------------------
/** The loading cover is still up: the world waits for the player. */
let booting = !arriving;
/** Nothing is drawn until every shader and texture is ready (render/warmup.ts). */
let holdRender = true;

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Everything the GPU needs, before the loading cover or the crossing lifts. */
async function getReady(): Promise<void> {
  // the first frames light the lamps, and shaders are built for that many lights
  await new Promise<void>((done) => whenZoneReady(done));
  // landmarks, the Ark and models already on their way; a slow download is not waited out behind the loading cover
  // (the crossing loops as long as it takes, and the five-minute backstop is only for one that never ends)
  await Promise.race([
    Promise.allSettled([landmarksLoaded, arkScene.ark.load(), companions?.ready]).then(assetsIdle),
    sleep(arriving ? 300_000 : 15_000),
  ]);
  // the sky's reflections are baked a few frames in; every lit shader is built around them. (Never wait for ever:
  // a bake that fails should not leave the loading cover up.)
  const bakeBy = performance.now() + 20_000;
  while (!scene.environment && performance.now() < bakeBy) await new Promise(requestAnimationFrame);
  try {
    await Promise.race([
      warmEverything({
        renderer,
        views: [
          { scene, camera, toScreen: false },
          ...(viewmodel.ready ? [{ scene: viewmodel.scene, camera: viewmodel.camera, toScreen: true }] : []),
        ],
        passes: post.shaders(),
        proxies: [
          ...(await machineStandIns()),
          ...machines.ghostStandIns(),
          ...buildings.standIns(),
          ...groundCover.standIns(),
          ...hiveFx.standIns(),
          ...habitatFx.standIns(),
          ...coopFx.standIns(),
          ...glimmerFx.standIns(),
          ...(companions?.fx.standIns() ?? []),
          ...pufframFx.standIns(),
          ...beaconLights.standIns(),
          ...droneStandIns(),
          ...(frozenTags?.standIns() ?? []),
          ...(drowned ? drownedPropStandIns(terrain.terraform) : []),
          ...itemStandIns(),
          ...(underwater?.standIns() ?? []),
          ...(bridges?.standIns() ?? []),
        ],
        // the crossing has to stay smooth; behind the loading cover nothing moves
        budget: arriving ? 6 : 40,
      }),
      sleep(60_000),
    ]);
  } catch (e) {
    console.warn('warm-up failed', e); // the game still works, it just compiles as it goes
  }
  // the pictures the backpack shows, drawn now rather than when it first opens (after the warm-up: the first of them
  // waits on the GPU, which would have the whole queue above to get through)
  await Promise.race([warmIcons(), sleep(20_000)]).catch((e) => console.warn('icons', e));
  // the Extractor's picture boards, from those pictures
  await Promise.race([
    extractorBoards.warm(renderer, allExtractChoices().filter(itemListed)),
    sleep(5_000),
  ]).catch((e) => console.warn('extractor pictures', e));
  // the build menu's pictures too (a slow download carries on once play starts rather than hold it up)
  await Promise.race([buildMenu.warm(), sleep(20_000)]).catch((e) => console.warn('build icons', e));
  // panels and warnings are painted once, too faint to see, so their first real appearance does not freeze
  await Promise.race([
    prepaint([
      hud,
      vitalAlerts,
      backpack,
      travelScreen,
      petPanel,
      buildMenu,
      pauseMenu,
      ...(arriving ? [playHud, walkOut] : []),
      ...(coldFx ? [coldFx] : []),
      ...(tideChip ? [tideChip] : []),
    ]),
    sleep(10_000),
  ]).catch((e) => console.warn('prepaint', e));
  holdRender = false;
  // the first real frames are drawn before anything lifts
  for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
}

/** ms a frame for building the next ground chunk (render/terrain.ts). */
const CHUNK_SLICE_MS = 2.5;
const frameDue = frameLimiter();
let frames = 0;
let coverFrames = 0;
function frame(now: number) {
  requestAnimationFrame(frame);
  // loading and the benchmark run flat out; everything else keeps to the player's frame rate cap
  const uncapped = booting || holdRender || arkScene.covered || bench.running;
  const cap = uncapped ? 0 : getSettings().fpsCap;
  if (!frameDue(now, cap)) return;
  if (travelling) return;
  if (++frames === 8) markZoneReady();
  // While the Esc menu is open nothing advances: dt is zero for the sim, physics, animation and shader clocks.
  const dt = isPaused() || booting ? 0 : (now - last) / 1000;
  last = now;
  gameClock += dt;
  if (entered) playSeconds += dt;

  const alpha = stepper.advance(dt, (step) => {
    boating?.before();
    stepWorld(world, !freezeTime);
    stepPet(world, { player: player.pos, time: world.time }, step);
    if (!arkScene.busy) companions?.step(step);
    listenForDestroyers();
    if (isPaused() || arkScene.busy) return;
    const swim = swimWater();
    const fall = (player.prev.y - player.pos.y) / step;
    const controls: PlayerInput = isMenuOpen() || grapple?.active ? { ...noInput(), yaw, pitch } : input();
    if (
      boating &&
      inSilt(player.pos.x, player.feetY, player.pos.z, waterLevel.value, world.seed, world.machines)
    ) {
      controls.slow = SILT_SPEED;
      if (!siltTold) toast('Deep silt drags at your boots. A Grass Spreader covers it');
      siltTold = true;
    }
    // at a helm the keys drive the boat (and the view turns with it); otherwise the player takes a step
    const turned = boating?.step(step, controls) ?? null;
    if (turned === null) player.step(step, controls, swim);
    else yaw += turned;
    if (!grapple?.active && player.fellThrough) rescue();
    const px = player.pos.x;
    const pz = player.pos.z;
    const surge = zoneSurge(world.coldClock ?? 0, worldVi(world), zoneFullVi());
    const indoors =
      !!structureAt(world.structures, px, player.pos.y, pz) ||
      inArkCabin(world, px, player.pos.y, pz) ||
      (basin && inVaultAir(...landmarks.vaultLocal(px, pz)));
    if (swim) {
      const was = immersed;
      immersed = indoors
        ? 'dry'
        : immersion(swim.level, player.feetY, player.feetY + EYE_HEIGHT, player.swimming);
      waterFeedback(was, immersed, fall, step);
    }
    stepVitals(world.player, step, {
      indoors,
      under: immersed === 'diving',
      foul: drowned ? foulRate(immersed, indoors) : undefined,
      oxygen:
        !!breatherAt(world.machines, px, pz) ||
        !!airBellAt(world.machines, px, player.pos.y, pz) ||
        inArkCabin(world, px, player.pos.y, pz),
      terraform: world.terraform,
      cold: frost
        ? coldRate({
            indoors: !!structureAt(world.structures, px, player.pos.y, pz),
            warm: (warmNow =
              isHeated(world, px, player.pos.y - 1, pz) || inArkCabin(world, px, player.pos.y, pz)),
            night: isNight(world.time),
            surge: surge.phase === 'surge',
          })
        : undefined,
    });
    const bridge = bridges?.step(step, player.pos.x, player.feetY, player.pos.z, waterLevel.value);
    if (bridge) {
      audio.play(bridge.kind === 'creak' ? 'floor-creak' : 'floor-collapse', { pos: bridge.at, volume: 0.9 });
      if (bridge.kind === 'creak' && !bridgeTold) {
        toast('Rusted iron: it will not hold you. Move!');
        bridgeTold = true;
      }
    }
    if (world.player.dead) blackOut();
  });
  updateGrapple(dt);
  // terrain first: the colliders use the meshes it has built
  // half as many frames at 30, so each builds twice as much ground to keep up with a sprint
  const slice = cap === 30 ? CHUNK_SLICE_MS * 2 : CHUNK_SLICE_MS;
  terrain.update(player.pos.x, player.pos.z, 1, slice);
  physics.update(player.pos.x, player.pos.z, 1);
  city?.update(player.pos.x, player.pos.z, slice);
  farTerrain.update(...terrain.completeSquare(player.pos.x, player.pos.z));
  hud.update(world.player.vitals, world.player.wellFed, warmNow);
  coldFx?.update({
    dt,
    cold: world.player.vitals.hazard,
    warm: warmNow,
    surge: zoneSurge(world.coldClock ?? 0, worldVi(world), zoneFullVi()),
  });
  if (!isPaused()) vitalAlerts.update(world.player.vitals);
  unlockPopup.update(dt, isPaused() || isMenuOpen());
  guideAcc += dt;
  if (guideAcc >= 0.1) {
    guideAcc = 0;
    for (const id of reachedLandmarks(world, player.pos.x, player.pos.z))
      if (applyCommand(world, { type: 'visit', id })) {
        const ice = ICE_BY_ID.get(id);
        const sealed =
          ice && !iceMelted(ice, worldVi(world))
            ? `. It is sealed in ice until Frost Spine reaches ${formatViShort(ice.vi)}`
            : '';
        toast(`You reached ${LANDMARK_NAMES[id] ?? id}${sealed}`, 'good');
      }
    guide.update(world, viPerSecond(world.machines, worldVi(world)), player.pos.x, player.pos.z, yaw);
    checkLore();
    if (!booting && !arkScene.busy) checkUnlocks(); // after a flight, once the zone is on show
    checkGrapplePattern();
    listenForStations();
    // the zone just ran out of energy (or got it back)
    const p = powerState(world.machines);
    if (powerOk !== null && p.ok !== powerOk)
      toast(
        p.ok
          ? 'Power restored: your machines are running again'
          : `Not enough energy (${formatKw(p.use)} needed, ${formatKw(p.budget)} made): all machines stopped. Build more generators.`,
        p.ok ? 'good' : 'warn',
      );
    powerOk = p.ok;
    extractorBoards.update(world.machines, machines.all, world.seed);
    // wall screens redraw twice a second
    if (
      ++screenTick % 5 === 0 &&
      world.machines.some((m) => MACHINE_DATA[m.type].procedural?.endsWith('_screen'))
    )
      drawScreens(world);
    if (containerUI.isOpen && containerUI.key?.startsWith('machine:') && ++containerTick % 5 === 0)
      containerUI.refresh();
    if (scannerPanel.isOpen) scannerPanel.refresh();
    // a Grow Cell's screen counts its crop down
    const cm = crafterUI.machine;
    if (
      cm !== null &&
      isGrowCell(world.machines.find((x) => x.id === cm)?.type ?? '') &&
      ++containerTick % 5 === 0
    )
      crafterUI.refresh();
  }
  if (!isPaused()) updateDoors();
  syncStructures();
  // cut grass drops to stubble and grows back taller as the spreader regrows it
  for (const m of world.machines)
    if (MACHINE_DATA[m.type].family === 'grass') groundCover.setFullness(`m${m.id}`, grassFullness(m));
  groundCover.update(dt);
  grove.update(world.trees ?? [], camera.position, dt);
  updateHives(dt);
  updateAlgae(dt);
  updateHabitats(dt);
  updateGlimmer(dt);
  companions?.update(isPaused() ? 0 : dt, isPetDark(world.time));
  updateColdSounds(dt);
  frozenTags?.update(world.machines, camera.position);
  if (grove.solidsKey !== groveSolids) {
    groveSolids = grove.solidsKey;
    physics.setProps('grove', grove.solids);
  }
  syncLandmarks(dt, now / 1000);
  for (const s of iceSeals?.update(dt, worldVi(world)) ?? []) {
    toast(`The ice has melted off ${s.name}`, 'good');
    audio.play('stage-up', { volume: 0.8 });
  }
  caches.update(dt, player.pos.x, player.pos.z, world);
  updateRipples(dt, env.night);
  viewmodel.update(
    dt,
    now / 1000,
    Math.hypot(player.pos.x - player.prev.x, player.pos.z - player.prev.z) * 60,
    env,
    innerWidth / innerHeight,
    !isMenuOpen() && player.grounded && ['KeyW', 'KeyA', 'KeyS', 'KeyD'].some((k) => keys.has(k)),
  );
  {
    camera.updateMatrixWorld();
    fwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
    const bag = isMenuOpen() || buildMode ? null : bags.aim(camera.position, fwd);
    const c = bag || isMenuOpen() || buildMode ? null : aimCache(camera.position, fwd);
    const g = bag || c || isMenuOpen() || buildMode ? null : groundAim();
    arkTarget = bag || c || g || buildMode || isMenuOpen() ? null : arkScene.aim(camera.position, fwd);
    let text = '';
    // looking at a wall of ice says what it takes to melt it
    let ice = null;
    if (frost && !arkTarget && !bag && !c && !g && !buildMode && !isMenuOpen()) {
      const d = player.sightDistance(camera.position, fwd, 9);
      if (d < 9) {
        const { x, z } = camera.position;
        ice = sealedAt(x + fwd.x * d, z + fwd.z * d, worldVi(world), 1.2);
      }
    }
    const boat =
      world.boats?.length && !boating?.helm && !isMenuOpen() && !buildMode && !bag && !c && !g
        ? helmTarget(currentAim().machine)
        : null;
    if (boating?.helm) text = isMenuOpen() ? '' : 'E  Let go of the helm  ·  W/S drive  ·  A/D steer';
    else if (boat) text = `E  Take the helm of the ${MACHINE_DATA[boat.type].label}`;
    else if (ice)
      text = `Sealed in ice · melts at ${formatViShort(ice.vi)} (Frost Spine is at ${formatViShort(Math.floor(worldVi(world)))})`;
    else if (arkTarget) text = arkScene.prompt(arkTarget);
    else if (bag) text = 'E  Open your dropped bag';
    else if (c) {
      const opened = world.collected.includes(c.id);
      text = opened
        ? `E  Open ${CACHE_NAMES[c.kind] ?? 'cache'}`
        : c.kind === 'dust_mound'
          ? digNeeds()
            ? `Too hard to dig · needs the ${TOOL_UPGRADES[digNeeds()!].label} (Mender's Bench)`
            : 'E  Dig up the mound'
          : `E  Open ${CACHE_NAMES[c.kind] ?? 'cache'}`;
    } else if (g) {
      const label = itemMeta(g.item).label;
      text =
        viewmodel.held === 'reclaimer'
          ? `Hold left click  Reclaim ${label}`
          : world.tools.includes('reclaimer')
            ? `${label} · press ${toolKey('reclaimer')} for the Reclaimer`
            : `${label} · craft a Reclaimer (Tab) to collect it`;
      if (g.kind === 'drop') text += ' · E pick up';
    } else if (!isMenuOpen() && !buildMode && onLaunchDeck() && !arkScene.inCabin()) {
      text = arkHere(world) ? 'E  Board the Seed Ark' : 'E  Seed Ark console';
    } else if (!isMenuOpen() && !buildMode && !world.annexOpen && atAnnexDoor()) {
      text = 'Sealed blast door · the key slot beside it is empty';
    }
    cachePrompt.style.display = text ? 'block' : 'none';
    if (text) cachePrompt.textContent = text;
  }
  groundItems.update(player.pos.x, player.pos.z, world.gathered, world.drops, builtKey);
  bags.update(dt, player.pos.x, player.pos.z, world.bags ?? []);
  updateReclaimer(dt);
  updateTorch(dt);
  {
    const used = slotsUsed(world.items, world.inventory);
    const cap = inventorySlots(world.player);
    const k = `${used}/${cap}`;
    if (k !== packKey) {
      packKey = k;
      packMeter.textContent = `Backpack ${used} / ${cap}`;
      packMeter.classList.toggle('full', used >= cap);
    }
  }
  buildings.animate(dt);
  machines.update(dt, camera, QUALITY[quality].shadowMap > 0);
  beaconLights.update(dt, world.machines, machines.all, camera, env.night, env.grade.sat);
  decor.update(world.machines, machines.all, env.night, world.logs ?? []);
  {
    const near = drones.update(world.machines, world.structures, camera, gameClock, alpha * SIM_DT).near;
    const whirr = Math.pow(Math.max(0, 1 - near / 14), 2);
    audio.sustain('drone-whirr', whirr > 0.01 && !isPaused(), { volume: whirr * 0.5 });
  }
  compass.update(
    wearsCompass(world.player) && !isMenuOpen(),
    wearsCompass(world.player) ? compassMarkers(world) : [],
    camera.position.x,
    player.pos.y,
    camera.position.z,
    yaw,
    camera,
  );
  crops.update(world.machines, machines.all, camera, gameClock);
  {
    const near: MachineInstance[] = [];
    if (mist.density > 0)
      for (const inst of machines.all.values()) if (machines.isNear(inst, camera, 40)) near.push(inst);
    mist.update(dt, camera, near, innerHeight * renderer.getPixelRatio());
  }

  shown += (world.terraform - shown) * Math.min(1, dt * 4);
  terrain.terraform.value = shown;
  boating?.frame(isPaused());
  const eye = player.eye(alpha);
  eye[1] -= boating?.eyeDrop() ?? 0;
  camera.position.set(eye[0], eye[1], eye[2]);
  euler.set(pitch + (coldFx?.shiver.x ?? 0), yaw + (coldFx?.shiver.y ?? 0), 0);
  camera.quaternion.setFromEuler(euler);
  arkScene.view(camera, now / 1000);
  arkScene.drawEffects(dt, innerHeight * renderer.getPixelRatio(), camera);

  fwdTmp.set(0, 0, -1).applyQuaternion(camera.quaternion);
  gameAudio.update({
    dt,
    paused: isPaused(),
    x: player.pos.x,
    y: eye[1],
    z: player.pos.z,
    grounded: player.grounded,
    moving:
      !player.swimming &&
      !boating?.helm &&
      !isMenuOpen() &&
      ['KeyW', 'KeyA', 'KeyS', 'KeyD'].some((k) => keys.has(k)),
    sprint: keys.has('ShiftLeft') || keys.has('ShiftRight'),
    fwd: fwdTmp,
    terraform: shown,
    hour: world.time,
    surface: arkScene.inCabin() ? 'metal' : surfaceAt(player.pos.x, player.pos.z),
    frost,
    indoors:
      arkScene.inCabin() || structureAt(world.structures, player.pos.x, eye[1], player.pos.z, 0) !== null,
    under: drowned && eye[1] < waterLevel.value,
  });
  // a surge's snow storm (none during a flight)
  const storm = frost && !arkScene.busy ? zoneStorm(world.coldClock ?? 0, worldVi(world), zoneFullVi()) : 0;
  // under a roof (yours or one of the old coast's) the storm's snow stays outside and the air is clearer
  const roofed = storm > 0 && player.sightDistance({ x: eye[0], y: eye[1], z: eye[2] }, UP, 14) < 14;
  shelter += (Number(roofed) - shelter) * Math.min(1, dt * 3);
  env.apply(shown, world.time, camera.position, storm, shelter);
  const haze = scene.fog as THREE.FogExp2;
  haze.density = Math.min(haze.density, arkScene.hazeCap);
  if (basin) water.update(shown, camera, dt * waterWarp);
  if (drowned) {
    const clean = Math.min(1, Math.max(0, (shown - 0.2) / 0.6));
    water.hold(waterLevelOf(world, worldVi(world), zoneFullVi()), clean, camera);
    underwater!.apply(
      waterLevel.value - camera.position.y,
      clean,
      1 - env.night,
      env.fog,
      camera,
      post.grade.uniforms as unknown as { uUnder: { value: number }; uUnderColor: { value: THREE.Color } },
    );
    const tide = tideChip!.update(world.tideClock ?? 0, worldVi(world) >= zoneFullVi());
    if (tide === 'warning') {
      audio.play('tide-horn', { volume: 0.9 });
      toast('The flood horn: the tide rises in 2 minutes. Get to high ground or a boat', 'warn');
    } else if (tide === 'rising') toast('The tide is coming in', 'warn');
    else if (tide === 'falling') toast('The tide is falling', 'good');
  }
  river?.update(shown, gameClock);
  snowfall?.update(
    camera,
    player.feetY,
    shown,
    env.night,
    gameClock,
    innerHeight * renderer.getPixelRatio(),
    (!arkScene.busy && arkScene.inCabin()) ||
      structureAt(world.structures, player.pos.x, eye[1], player.pos.z, 0) !== null,
    roofed ? 0 : storm,
  );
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
  // by true distance, so the Lantern's floors each get their own light
  interiorLampPos.forEach(([x, y, z], k) =>
    lampSort.push({
      d: Math.hypot(x - camera.position.x, y - camera.position.y, z - camera.position.z),
      i: -1 - k,
    }),
  );
  // lamps the player built: a real light for the nearest few, the rest glow on their own (render/decor.ts)
  lampAt.length = 0;
  for (const m of world.machines) {
    if (!m.working) continue;
    const p = lampPosition(m);
    if (!p) continue;
    lampAt.push({ p, post: m.type === 'light_post' });
    // a little ahead of the building's own ceiling strip at the same distance, so a lamp in view gets its light
    lampSort.push({
      d: Math.hypot(p[0] - camera.position.x, p[2] - camera.position.z) - 1.5,
      i: LAMP_BASE + lampAt.length - 1,
    });
  }
  for (const { p, intensity } of arkScene.lamps(env.night, camera.position)) {
    lampAt.push({ p, post: false, intensity });
    lampSort.push({
      d: Math.hypot(p[0] - camera.position.x, p[2] - camera.position.z) - 1.5,
      i: LAMP_BASE + lampAt.length - 1,
    });
  }
  lampSort.sort((a, b) => a.d - b.d);
  lamps.forEach((l, k) => {
    const e = k < activeLamps ? lampSort[k] : undefined;
    l.visible = k < activeLamps;
    if (e && e.i >= LAMP_BASE) {
      const a = lampAt[e.i - LAMP_BASE];
      l.position.set(a.p[0], a.p[1], a.p[2]);
      l.intensity = a.intensity ?? (a.post ? 3 + env.night * 13 : 1.5 + env.night * 7);
    } else if (e && e.i < 0) {
      const p = interiorLampPos[-1 - e.i];
      l.position.set(p[0], p[1], p[2]);
      l.intensity = interiorLamps[-1 - e.i].intensity;
    } else if (e) {
      const s = world.structures[e.i];
      l.position.set(s.x, s.y + PIECES[s.type].h - 0.5, s.z);
      l.intensity = 1.2 + env.night * 5;
    } else l.intensity = 0;
  });

  // build ghost
  const aim = buildMode || document.pointerLockElement === canvas ? currentAim() : null;
  if (buildMode && !takingApart && aim && buildTab === 'structures') {
    placement = findPlacement(world, selected, aim.aimX, aim.aimZ, variant, freeRot);
    buildings.showGhost(placement);
  } else {
    placement = null;
    buildings.showGhost(null);
  }
  if (buildMode && !takingApart && aim && buildTab === 'machines') {
    machinePlacement = findMachinePlacement(world, machineType(), aim.aimX, aim.aimZ, machineRot);
    machines.showGhost(machinePlacement);
  } else {
    machinePlacement = null;
    machines.showGhost(null);
  }
  showGrassReach(!!machinePlacement && needsGrass(machinePlacement.type), now / 1000);
  {
    // a Breather's air or a Grass Spreader's cover, drawn on the ground while placing or looking at one
    const src = machinePlacement ?? aim?.machine ?? null;
    const r = src ? groundRadius(src.type) : 0;
    if (src && r > 0) {
      const breather = ['breather', 'air_bell'].includes(MACHINE_DATA[src.type].family);
      const bad = machinePlacement && !machinePlacement.valid;
      radiusRing.show(src.x, src.z, r, bad ? 0xff7a6a : breather ? 0x8fe8ff : 0xa6f08a, now / 1000);
    } else radiusRing.hide();
  }
  {
    // nearby storage: the reach band around a machine that takes materials, and the lockers it uses
    const src = machinePlacement ?? aim?.machine ?? null;
    if (src && !isMenuOpen())
      nearbyMarks.show(nearbyMarksFor(src, !!machinePlacement && !machinePlacement.valid), now / 1000);
    else nearbyMarks.hide();
  }
  {
    const f = world.inventory;
    // only what you carry, dishes from the Kitchen included, as pictures with counts
    const food = [
      ...(['berry', 'potato', 'gourd'] as const).map((id) => [id, f[id] + (world.items[id] ?? 0)] as const),
      ...KITCHEN_RECIPES.map((r) => [r.id, world.items[r.id] ?? 0] as const),
    ].filter(([, n]) => n > 0);
    const text = food.map(([id, n]) => `${id}:${n}`).join();
    const aimDoor = aim && !aim.close ? doorAtRay(world.doors, aimOrigin, aimDir) : null;
    // "F take apart" only while building; doors open by themselves
    const aimPiece = aim && !aim.machine && !aimDoor && buildMode ? aim.hit?.structure : null;
    const aimPuff = aim && !buildMode ? aimedPuff() : null;
    const aimPal = aim && !buildMode ? companions?.aimed() : null;
    const prompt =
      aim && !buildMode && aimingAtPet()
        ? petText()
        : aimPal
          ? companions!.prompt(aimPal)
          : aimPuff
            ? puffText(aimPuff)
            : aimDoor
              ? buildMode
                ? `${isWindow(aimDoor) ? 'Window' : 'Door'} · F take apart`
                : ''
              : aim?.close
                ? machineText(aim.close)
                : aim?.machine
                  ? farMachineText(aim.machine)
                  : aimPiece && pieceInReach(aim!.hit!)
                    ? `${PIECES[aimPiece.type].label} · F take apart`
                    : '';
    const k = text + '|' + prompt;
    if (k !== hudKey) {
      hudKey = k;
      machineHud.innerHTML = food
        .map(([id, n]) => `<span title="${itemMeta(id).label}">${iconHtml(id)}<b>${n}</b></span>`)
        .join('');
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
    // no shafts of sunlight through a surge's snow storm
    post.grade.uniforms.uRay.value =
      sp.z < 1 && env.sunDir.y > -0.03 ? (0.35 + lowSun * 0.9) * (1 - stormFog.value) : 0;
    post.grade.uniforms.uRayColor.value.copy(env.sunColor);
  }
  post.grade.uniforms.uTime.value = gameClock % 10;
  tval.textContent = `${Math.round(shown * 100)}%`;
  hval.textContent = hourText(world.time);
  if (document.activeElement !== timeSlider) timeSlider.value = String(world.time);

  warmAcc += dt;
  if (warmAcc >= 0.5 && !holdRender) {
    warmAcc = 0;
    warmUp(scene, camera, post.composer.readBuffer);
    if (viewmodel.ready) warmUp(viewmodel.scene, viewmodel.camera, null);
  }
  // a few new textures a frame go to the GPU ahead of time, instead of all at once the first time they show
  for (let i = 0; i < 2 && textureQueue.length; i++) renderer.initTexture(textureQueue.shift()!);
  renderer.info.reset(); // autoReset is off so draw/triangle counts cover every pass, not just the last
  const r0 = performance.now();
  // under the crossing only a few frames are drawn (to compile and upload): after that the GPU is the crossing's
  if (!holdRender && (!arkScene.covered || ++coverFrames < 24)) {
    post.composer.render();
    if (viewmodel.ready && viewmodel.visible && !isMenuOpen()) {
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(viewmodel.scene, viewmodel.camera);
      renderer.autoClear = true;
    }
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
        '\nF3 hide details · F4 benchmark',
    );
  }
}
arkScene.clearOfHull();
if (arriving) {
  arkScene.beginArrival(crossing);
  audio.unlock(); // the engines, if the browser carries the last page's permission over
}
requestAnimationFrame(frame);
// The crossing loops for as long as this zone takes to get ready; otherwise the loading cover stays until then.
void getReady()
  .catch((e) => console.warn(e))
  .finally(() => {
    // the time this zone ran while the player was elsewhere; its ground is built by now, so Nursery trees dodge rocks
    if (world.catchUp) {
      viSeen ??= world.catchUp.vi; // what it unlocked meanwhile is still announced
      try {
        catchUp(world);
      } catch (e) {
        console.warn('catch-up failed', e);
      }
    }
    booting = false;
    if (arriving) arkScene.zoneReady();
    else hideLoading();
  });

(window as unknown as { __game: unknown }).__game = {
  audio,
  gameAudio,
  world,
  landmarks,
  travelTo,
  zone,
  arkScene,
  travelScreen,
  machines,
  caches,
  bags,
  physics,
  applyCommand,
  syncStructures,
  player,
  camera,
  /** tests: face a yaw and pitch in degrees, as ?cam does */
  look: (yawDeg: number, pitchDeg: number) => {
    yaw = THREE.MathUtils.degToRad(yawDeg);
    pitch = THREE.MathUtils.degToRad(pitchDeg);
  },
  renderer,
  structureAt,
  post,
  env,
  terrain,
  farTerrain,
  city,
  profiler,
  heightAt: (x: number, z: number) => heightAt(x, z, world.seed),
  containerUI,
  crafterUI,
  beaconPanel,
  petPanel,
  scannerPanel,
  backpack,
  buildMenu,
  viewmodel,
  torchLight: torch,
  groundItems,
  grove,
  hiveFx,
  habitatFx,
  coopFx,
  glimmerFx,
  pufframFx,
  companions,
  algaeFx,
  isMenuOpen,
  boating,
  /** false while the game is still getting ready behind the cover or the crossing */
  isReady: () => !booting && !holdRender,
  isPaused,
  state: () => ({
    buildMode,
    held: viewmodel.held,
    torch: torchOn,
    torchIntensity: torch.intensity,
    locked: document.pointerLockElement === canvas,
    prompt: cachePrompt.style.display === 'none' ? '' : cachePrompt.textContent,
    machinePrompt: machinePrompt.textContent,
    steps: gameAudio.steps,
  }),
  setLook: (y: number, p: number) => {
    yaw = y;
    pitch = p;
  },
  /** tests: enter build mode holding this machine's ghost */
  pickMachine: (type: string) => {
    buildMode = true;
    takingApart = false;
    buildTab = 'machines';
    famIdx = Math.max(
      0,
      MACHINE_FAMILIES.findIndex((f) => f.types.includes(type as (typeof f.types)[number])),
    );
    levelIdx = Math.max(
      0,
      MACHINE_FAMILIES[famIdx].types.indexOf(type as (typeof MACHINE_FAMILIES)[number]['types'][number]),
    );
  },
};
