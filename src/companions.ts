/**
 * The Drowned City's two companions in play: steps the Skerry and the Skimsail (sim/skerry.ts, sim/skimsail.ts), draws
 * them (render/companions.ts), and answers for them at the crosshair, on their machines' screens and to a whistle.
 */
import * as THREE from 'three';
import { audio } from './audio/engine';
import type { PlayerBody } from './physics/player';
import { CompanionFx, type CompanionSound, type SailView, type SkerryView } from './render/companions';
import { waterLevel } from './render/terrain';
import { cacheSites } from './sim/caches';
import { HAUL_SLOTS, ROOST_SLOTS, isHaulOut, isRoost, onMachine, surfaceAt } from './sim/companions';
import { waterLevelOf } from './sim/drowned-water';
import { standingOn } from './sim/floating';
import type { Machine } from './sim/machines';
import {
  SKERRY_SEARCH_SECONDS,
  haulOutOf,
  skerryBox,
  skerryCrateFull,
  skerryNight,
  stepSkerry,
} from './sim/skerry';
import { roostOf, SAIL_REACH, sailCarrying, sailLockers, satchelKey, stepSail } from './sim/skimsail';
import { applyCommand, sailRoom, type WorldState } from './sim/world';

const VOLUME: Record<CompanionSound['id'], number> = {
  'skerry-bark': 0.6,
  'skerry-coo': 0.4,
  'skerry-slap': 0.55,
  'skerry-splash': 0.5,
  'skimsail-chirp': 0.45,
  'skimsail-coo': 0.35,
  'skimsail-flutter': 0.35,
};

export interface CompanionDeps {
  world: WorldState;
  player: PlayerBody;
  camera: THREE.Camera;
  toast: (text: string, tone?: 'warn' | 'good') => void;
  /** total Vi and the Vi at which this zone is restored (the water drains as it goes) */
  vi: () => number;
  fullVi: () => number;
  atHelm: () => boolean;
  /** somewhere under a roof of your own, or in the Ark */
  indoors: () => boolean;
  /** open the slot screen */
  open: (key: string, title: string) => void;
  /** the key of the slot screen that is open */
  openKey: () => string | null;
  /** no ground or building within `along` metres of the crosshair */
  clear: (along: number) => boolean;
}

const count = (box: Record<string, number> | undefined) =>
  Object.values(box ?? {}).reduce((a, b) => a + b, 0);

const things = (n: number) => (n === 1 ? '1 thing' : `${n} things`);

function listed(box: Record<string, number> | undefined, max: number): string[] {
  const out: string[] = [];
  for (const [id, n] of Object.entries(box ?? {}))
    for (let i = 0; i < n && out.length < max; i++) out.push(id);
  return out;
}

export function createCompanions(d: CompanionDeps) {
  const { world, player, camera } = d;
  const fx = new CompanionFx();
  const ready = fx.load();
  const caches = cacheSites(world.seed);
  const fwd = new THREE.Vector3();
  const to = new THREE.Vector3();
  const feet = new THREE.Vector3();
  /** the crates it has already been announced slapping over */
  const told = new Set<number>();
  let satchelOpen = false;
  /** seconds until it next looks whether a full home has room again */
  let look = 0;

  const level = () => waterLevelOf(world, d.vi(), d.fullVi());
  const aboard = () =>
    d.atHelm() || !!standingOn(world.boats ?? [], player.pos.x, player.feetY, player.pos.z);

  function sound(id: CompanionSound['id'], x: number, y: number, z: number) {
    const far = Math.hypot(x - camera.position.x, y - camera.position.y, z - camera.position.z);
    audio.play(id, { pos: [x, y, z], volume: VOLUME[id] * Math.max(0.1, 1 - far / 34), jitter: 0.07 });
  }

  /** The Skimsail is back at its roost: empty the satchel and say where it all went. */
  function delivered() {
    const s = world.skimsail;
    if (!s) return;
    const had = count(world.containers[satchelKey(s.home)]);
    if (!had) return;
    applyCommand(world, { type: 'sailUnload' });
    const left = count(world.containers[satchelKey(s.home)]);
    const put = had - left;
    if (left)
      d.toast(`The Skimsail put ${things(put)} away. Your lockers are full, so it kept the other ${left}`);
    else d.toast(`The Skimsail put ${things(put)} away at home`, 'good');
  }

  function step(dt: number) {
    const p = { x: player.pos.x, y: player.feetY, z: player.pos.z };
    const water = level();
    const riding = aboard();
    for (const e of stepSkerry(
      world,
      {
        player: p,
        afloat: player.swimming || riding,
        time: world.time,
        tideClock: world.tideClock ?? 0,
        level: water,
        caches,
      },
      dt,
    )) {
      if (e.type === 'found') continue;
      if (e.type === 'tide') d.toast('The Skerry barks: the tide is turning to come in');
      else if (e.type === 'bark') sound('skerry-bark', e.x, e.y + 0.3, e.z);
      else if (e.type === 'slap') {
        fx.splash(e.x, e.y, e.z, true);
        sound('skerry-slap', e.x, e.y, e.z);
        const id = world.skerry?.cache;
        if (id !== undefined && !told.has(id)) {
          told.add(id);
          d.toast('The Skerry is slapping the water: something has sunk under there', 'good');
        }
      } else {
        fx.splash(e.x, e.y, e.z, e.type === 'surface');
        sound('skerry-splash', e.x, e.y, e.z);
      }
    }
    const sail = world.skimsail;
    if (sail?.full && (look -= dt) <= 0) {
      look = 2;
      // things were taken out at home, or out of the satchel
      if (!sailCarrying(world)) delete sail.full;
      else if ((sail.mode === 'wait' || sail.mode === 'perch') && !satchelOpen && sailRoom(world)) {
        if (applyCommand(world, { type: 'sailSend' }))
          d.toast('There is room at home again: the Skimsail is taking your things', 'good');
      }
    }
    camera.getWorldDirection(fwd);
    const flat = Math.hypot(fwd.x, fwd.z) || 1;
    for (const e of stepSail(
      world,
      {
        player: p,
        ahead: { x: fwd.x / flat, z: fwd.z / flat },
        boating: riding,
        open: !player.swimming && !d.indoors(),
        time: world.time,
        busy: !!d.openKey()?.startsWith('satchel:'),
        level: water,
      },
      dt,
    )) {
      if (e.type === 'home') delivered();
      else if (e.type === 'nowhere')
        d.toast('The Skimsail cannot land here: step out into the open and whistle again');
      else sound(e.type === 'chirp' ? 'skimsail-chirp' : 'skimsail-flutter', e.x, e.y, e.z);
    }
  }

  /** What the Skerry's belly finds at a point; its haul-out is flat, and an edge is not a slope. */
  function sealGround(x: number, z: number): number {
    const p = world.skerry!;
    const y = p.mode === 'rest' ? p.y : surfaceAt(world, x, z).y;
    return Math.abs(y - p.y) < 0.35 ? y : p.y;
  }

  function skerryView(): SkerryView | null {
    const p = world.skerry;
    const home = haulOutOf(world);
    if (!p || !home) return null;
    const crate = onMachine(home, 0.78, 0.14, 0.46);
    return {
      ...p,
      level: waterLevel.value,
      ground: sealGround,
      crate: { ...crate, finds: listed(world.containers[skerryBox(home)], HAUL_SLOTS) },
    };
  }

  /** What the Skimsail's paws find at a point: its own footing where that is a perch or a boat. */
  function sailGround(x: number, z: number): number {
    const p = world.skimsail!;
    const y = p.mode === 'perch' || p.dest === 'home' ? p.y : surfaceAt(world, x, z).y;
    return Math.abs(y - p.y) < 0.3 ? y : p.y;
  }

  function sailView(): SailView | null {
    const p = world.skimsail;
    const home = roostOf(world);
    if (!p || !home) return null;
    const basket = onMachine(home, 0.44, 0.06, 0.3);
    return {
      ...p,
      carrying: sailCarrying(world),
      ground: sailGround,
      basket: { ...basket, finds: listed(world.containers[`machine:${home.id}`], ROOST_SLOTS) },
    };
  }

  function update(dt: number, night: boolean) {
    feet.set(player.pos.x, player.feetY, player.pos.z);
    for (const s of fx.update(skerryView(), sailView(), dt, night, feet, camera.position))
      sound(s.id, ...s.pos);
  }

  function aimingAt(x: number, y: number, z: number, radius: number, reach: number): boolean {
    camera.getWorldDirection(fwd);
    to.set(x, y, z).sub(camera.position);
    const along = to.dot(fwd);
    if (along < 0.2 || along > reach) return false;
    return to.addScaledVector(fwd, -along).length() < radius && d.clear(along);
  }

  /** The animal at the crosshair, close enough to touch. */
  function aimed(): 'skerry' | 'skimsail' | null {
    const s = world.skerry;
    if (s && haulOutOf(world) && s.mode !== 'dive' && aimingAt(s.x, s.y + 0.27, s.z, 0.42, 3.4))
      return 'skerry';
    const b = world.skimsail;
    if (
      b &&
      roostOf(world) &&
      (b.mode === 'wait' || b.mode === 'pet' || b.mode === 'walk') &&
      aimingAt(b.x, b.y + 0.14, b.z, 0.28, 3.2)
    )
      return 'skimsail';
    return null;
  }

  function openSatchel() {
    const b = world.skimsail;
    if (!b) return;
    satchelOpen = true;
    d.open(satchelKey(b.home), 'Skimsail satchel');
  }

  return {
    fx,
    ready,
    step,
    update,
    aimed,
    /** E (or a click) on one of them */
    use(which: 'skerry' | 'skimsail') {
      if (which === 'skerry') applyCommand(world, { type: 'skerryStroke' });
      else openSatchel();
    },
    /** G */
    stroke(which: 'skerry' | 'skimsail') {
      applyCommand(world, { type: which === 'skerry' ? 'skerryStroke' : 'sailStroke' });
    },
    /** The slot screen closed: a loaded Skimsail sets off home. */
    screenClosed() {
      if (!satchelOpen) return;
      satchelOpen = false;
      if (sailCarrying(world) && !applyCommand(world, { type: 'sailSend' }))
        d.toast('No room at home: the Skimsail will carry these and stay with you');
    },
    prompt(which: 'skerry' | 'skimsail'): string {
      if (which === 'skimsail')
        return sailCarrying(world)
          ? `Skimsail · ${world.skimsail!.full ? 'your lockers are full, so it is ' : ''}carrying ${things(count(world.containers[satchelKey(world.skimsail!.home)]))} · E open satchel · G stroke`
          : 'Skimsail · E load its satchel to send things home · G stroke';
      const s = world.skerry!;
      if (s.mode === 'slap') return 'Skerry · something is sunk under here · E stroke';
      if (s.carry) return 'Skerry · taking a find home to its crate · E stroke';
      if (s.mode === 'rest' && skerryNight(world.time)) return 'The Skerry is asleep · E stroke gently';
      return 'Skerry · E stroke · V whistle';
    },
    /** Anyone to hear a whistle? Returns false if neither is built. */
    any: () => !!(world.skerry && haulOutOf(world)) || !!(world.skimsail && roostOf(world)),
    whistle() {
      const s = world.skerry;
      if (s && haulOutOf(world)) {
        if (Math.hypot(s.x - player.pos.x, s.z - player.pos.z) > 70) {
          if (!roostOf(world)) d.toast('The Skerry is too far away to hear you');
        } else if (applyCommand(world, { type: 'skerryWhistle' })) sound('skerry-bark', s.x, s.y + 0.3, s.z);
      }
      if (world.skimsail && roostOf(world)) applyCommand(world, { type: 'sailWhistle' });
    },
    /** For the crosshair and the screen of a haul-out or a roost; null for other machines. */
    machineStatus(m: Machine): string | null {
      if (isHaulOut(m.type)) {
        const box = world.containers[skerryBox(m)];
        const n = count(box);
        const s = world.skerry;
        const finds = n ? `${n} find${n === 1 ? '' : 's'} in the crate` : 'the crate is empty';
        if (skerryCrateFull(world, m)) return 'The crate is full: take things out and the Skerry dives again';
        if (!s) return `The Skerry is on its way · ${finds}`;
        if (s.mode === 'dive' || s.errand === 'search') return `The Skerry is out diving · ${finds}`;
        if (skerryNight(world.time)) return `The Skerry sleeps until morning · ${finds}`;
        const left = Math.max(1, Math.ceil(SKERRY_SEARCH_SECONDS - s.search));
        return s.mode === 'rest'
          ? `Next dive in ${left}s · ${finds}`
          : `The Skerry is out with you · ${finds}`;
      }
      if (isRoost(m.type)) {
        const n = count(world.containers[`machine:${m.id}`]);
        const where = world.skimsail?.mode === 'perch' ? 'The Skimsail is home' : 'The Skimsail is out';
        return n
          ? `${where} · ${things(n)} in the basket: there was no Storage locker at home`
          : `${where} · V whistles it to you from anywhere`;
      }
      return null;
    },
    /** Why a thing cannot be put into one of their slot screens. */
    refuse(m: Machine): string | null {
      if (isHaulOut(m.type)) return 'The Skerry fills its crate: take things out';
      if (isRoost(m.type)) return 'The Skimsail leaves things here: take them out';
      return null;
    },
    satchelStatus: () =>
      !sailLockers(world).length
        ? `Load it up, then close this. With no Storage locker within ${SAIL_REACH} m of its roost, it uses the basket there`
        : world.skimsail?.full
          ? 'Your lockers are full: the Skimsail carries these with you until there is room'
          : `Load it up, then close this: the Skimsail takes it to the lockers within ${SAIL_REACH} m of its roost and comes back`,
  };
}

export type Companions = ReturnType<typeof createCompanions>;
