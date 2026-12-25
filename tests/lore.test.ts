import { describe, expect, it } from 'vitest';
import { applyCommand, arkState, canBuildArk, createWorld, worldVi } from '../src/sim/world';
import { cacheSites, logCache } from '../src/sim/caches';
import {
  ARK_COST,
  ARK_VI_GATE,
  LOG_COUNT,
  LOG_SITES,
  WARDEN_KEY,
  WARDEN_LOGS,
  arkUnlocked,
} from '../src/sim/lore';
import { openObjectives } from '../src/sim/objectives';
import { inVaultAir } from '../src/sim/landmark-data';
import { terraformFromVi } from '../src/sim/vitality';

const SEED = 1337;
const withVi = (w: ReturnType<typeof createWorld>, vi: number) => {
  w.factors = { air: vi / 4, water: vi / 4, soil: vi / 4, life: vi / 4 };
};
const openLog = (w: ReturnType<typeof createWorld>, log: (typeof WARDEN_LOGS)[number]['id']) =>
  applyCommand(w, { type: 'openCache', id: logCache(w.seed, log)!.id });

describe('Warden logs', () => {
  it('has three logs, each in its own Warden Cache, appended after the older caches', () => {
    expect(WARDEN_LOGS).toHaveLength(3);
    expect(LOG_SITES.map((s) => s.log).sort()).toEqual(WARDEN_LOGS.map((l) => l.id).sort());
    const sites = cacheSites(SEED);
    const logs = sites.filter((c) => c.log);
    expect(logs).toHaveLength(3);
    expect(logs.every((c) => c.kind === 'warden_cache')).toBe(true);
    // ids stay stable for older saves: the log caches are the last three
    expect(logs.map((c) => c.id)).toEqual([50, 51, 52]);
    expect(sites.slice(52, -1).every((c) => c.kind === 'dust_mound')).toBe(true);
    // then the locker up the Lantern, appended after everything older saves know
    expect(sites.at(-1)!.kind).toBe('field_locker');
  });

  it('places each log cache at its landmark', () => {
    const at = (log: string) => cacheSites(SEED).find((c) => c.log === log)!;
    expect(Math.hypot(at('pumphouse').x + 330, at('pumphouse').z - 190)).toBeLessThan(15);
    expect(Math.hypot(at('bone_orchard').x - 360, at('bone_orchard').z - 300)).toBeLessThan(20);
    // inside the Annex, which is breathable like the rest of the Vault
    const annex = at('annex');
    expect(inVaultAir(annex.x, annex.z)).toBe(true);
    expect(annex.z).toBeLessThan(-4.7);
  });

  it('records a log when its cache is opened, and the Bone Orchard one gives the Warden Key', () => {
    const w = createWorld(SEED);
    expect(openLog(w, 'pumphouse')).toBe(true);
    expect(w.logs).toEqual(['pumphouse']);
    expect(w.keys).not.toContain(WARDEN_KEY);
    expect(openLog(w, 'pumphouse')).toBe(false);
    expect(openLog(w, 'bone_orchard')).toBe(true);
    expect(w.keys).toContain(WARDEN_KEY);
    expect(w.logs).toHaveLength(2);
  });

  it('only opens the Annex with the Warden Key', () => {
    const w = createWorld(SEED);
    expect(applyCommand(w, { type: 'openAnnex' })).toBe(false);
    openLog(w, 'bone_orchard');
    expect(applyCommand(w, { type: 'openAnnex' })).toBe(true);
    expect(w.annexOpen).toBe(true);
    expect(applyCommand(w, { type: 'openAnnex' })).toBe(false);
  });

  it('loads an older save that has no logs, keys or ark', () => {
    const w = createWorld(SEED);
    delete w.logs;
    delete w.keys;
    delete w.ark;
    expect(canBuildArk(w)).toBe(false);
    expect(openLog(w, 'annex')).toBe(true);
    expect(w.logs).toEqual(['annex']);
    expect(arkState(w)).toEqual({ delivered: {}, built: false });
  });
});

describe('Seed Ark gate', () => {
  it('sits at about the middle of terraformation', () => {
    expect(ARK_VI_GATE).toBe(4_000_000);
    const t = terraformFromVi(ARK_VI_GATE);
    expect(t).toBeGreaterThan(0.4);
    expect(t).toBeLessThan(0.6);
  });

  it('needs all three logs AND the Vi gate', () => {
    expect(arkUnlocked(['pumphouse', 'bone_orchard', 'annex'], ARK_VI_GATE - 1)).toBe(false);
    expect(arkUnlocked(['pumphouse', 'bone_orchard'], ARK_VI_GATE * 2)).toBe(false);
    expect(arkUnlocked(['pumphouse', 'bone_orchard', 'annex'], ARK_VI_GATE)).toBe(true);
  });

  it('takes deliveries over several trips, then builds', () => {
    const w = createWorld(SEED);
    w.items = { alloy: 5, circuit: 8, scrap: 3 };
    // locked: nothing can be delivered yet
    expect(applyCommand(w, { type: 'deliverArk' })).toBe(false);
    for (const l of WARDEN_LOGS) openLog(w, l.id);
    withVi(w, ARK_VI_GATE);
    expect(worldVi(w)).toBeCloseTo(ARK_VI_GATE);
    expect(canBuildArk(w)).toBe(true);
    // pack contents from the caches count too, so start from a known pack
    w.items = { alloy: 5, circuit: 10, scrap: 3 };
    expect(applyCommand(w, { type: 'deliverArk' })).toBe(true);
    expect(arkState(w).delivered).toEqual({ alloy: 5, circuit: 8 });
    // only what the Ark still needs leaves the pack
    expect(w.items).toEqual({ circuit: 2, scrap: 3 });
    expect(applyCommand(w, { type: 'buildArk' })).toBe(false);
    expect(applyCommand(w, { type: 'deliverArk' })).toBe(false);
    w.items = { ...ARK_COST };
    expect(applyCommand(w, { type: 'deliverArk' })).toBe(true);
    expect(w.items).toEqual({ alloy: 5, circuit: 8 });
    expect(applyCommand(w, { type: 'buildArk' })).toBe(true);
    expect(arkState(w).built).toBe(true);
    expect(applyCommand(w, { type: 'deliverArk' })).toBe(false);
  });

  it('adds the log, Annex, Vi and Ark steps to the to-do list in turn', () => {
    const w = createWorld(SEED);
    const ids = () => openObjectives(w).map((o) => o.id);
    expect(ids()).not.toContain('logs');
    w.visited = ['pumphouse'];
    expect(ids()).toEqual(expect.arrayContaining(['logs', 'vi_gate']));
    expect(ids()).not.toContain('annex');
    openLog(w, 'bone_orchard');
    expect(ids()).toContain('annex');
    applyCommand(w, { type: 'openAnnex' });
    expect(ids()).not.toContain('annex');
    for (const l of WARDEN_LOGS) openLog(w, l.id);
    expect((w.logs ?? []).length).toBe(LOG_COUNT);
    expect(ids()).not.toContain('logs');
    expect(ids()).not.toContain('ark');
    withVi(w, ARK_VI_GATE);
    expect(ids()).not.toContain('vi_gate');
    expect(ids()).toContain('ark');
  });
});
