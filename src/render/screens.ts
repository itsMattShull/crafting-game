import * as THREE from 'three';
import { FACTORS, FACTOR_LABEL, factorRates, formatVi, viTotal, zoneFullVi } from '../sim/vitality';
import { energyCost, energyMade, formatKw, powerState } from '../sim/energy';
import { ensureFactors, type WorldState } from '../sim/world';

/**
 * The buildable Vitality and Energy screens: a slim stand with a display panel, built in code. Every screen of a
 * kind shows the same zone-wide readout, so each kind shares ONE canvas texture, redrawn a couple of times a second.
 */
export type ScreenKind = 'vi_screen' | 'energy_screen';

const W = 640;
const H = 400;
const canvases = new Map<ScreenKind, { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture }>();

function surface(kind: ScreenKind) {
  let s = canvases.get(kind);
  if (!s) {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    s = { canvas, tex };
    canvases.set(kind, s);
    paint(kind, null);
  }
  return s;
}

const BG = '#0b1416';
const DIM = '#7f9a94';
const GREEN = '#9fe3b0';
const AMBER = '#f3d98b';
const RED = '#ff8f7a';
const FACTOR_COLOR = { air: '#8fe8ff', water: '#6cb8ff', soil: '#d9a45f', life: '#9fe38a' } as const;

function frame(g: CanvasRenderingContext2D, title: string, accent: string) {
  g.fillStyle = BG;
  g.fillRect(0, 0, W, H);
  // faint scanlines
  g.fillStyle = 'rgba(255,255,255,0.025)';
  for (let y = 0; y < H; y += 4) g.fillRect(0, y, W, 1);
  g.fillStyle = accent;
  g.font = '700 30px system-ui, sans-serif';
  g.textBaseline = 'alphabetic';
  g.fillText(title, 28, 52);
  g.fillRect(28, 64, W - 56, 2);
}

function paint(kind: ScreenKind, world: WorldState | null) {
  const { canvas, tex } = surface(kind);
  const g = canvas.getContext('2d')!;
  if (kind === 'vi_screen') {
    frame(g, 'VITALITY INDEX', GREEN);
    const f = world ? ensureFactors(world) : { air: 0, water: 0, soil: 0, life: 0 };
    const rates = world ? factorRates(world.machines) : { air: 0, water: 0, soil: 0, life: 0 };
    FACTORS.forEach((k, i) => {
      const y = 112 + i * 52;
      g.fillStyle = FACTOR_COLOR[k];
      g.fillRect(28, y - 22, 10, 26);
      g.font = '600 26px system-ui, sans-serif';
      g.fillStyle = '#e8f1ee';
      g.fillText(FACTOR_LABEL[k], 52, y);
      g.font = '600 24px ui-monospace, monospace';
      g.textAlign = 'right';
      g.fillStyle = '#e8f1ee';
      g.fillText(formatVi(f[k]), 400, y);
      g.fillStyle = rates[k] > 0 ? GREEN : DIM;
      g.fillText(`+${formatVi(rates[k])}/s`, W - 28, y);
      g.textAlign = 'left';
    });
    const total = viTotal(f);
    const rate = viTotal(rates);
    g.fillStyle = 'rgba(159,227,176,0.35)';
    g.fillRect(28, 316, W - 56, 2);
    g.font = '700 22px system-ui, sans-serif';
    g.fillStyle = DIM;
    g.fillText('TOTAL', 28, 360);
    g.font = '700 38px ui-monospace, monospace';
    g.fillStyle = '#ffffff';
    g.fillText(formatVi(total), 120, 364);
    g.font = '600 24px ui-monospace, monospace';
    g.textAlign = 'right';
    g.fillStyle = rate > 0 ? GREEN : DIM;
    g.fillText(`+${formatVi(rate)}/s`, W - 28, 362);
    g.textAlign = 'left';
    // restoration progress along the bottom edge
    const p = Math.min(1, total / zoneFullVi());
    g.fillStyle = 'rgba(255,255,255,0.08)';
    g.fillRect(28, 380, W - 56, 6);
    g.fillStyle = GREEN;
    g.fillRect(28, 380, (W - 56) * p, 6);
  } else {
    frame(g, 'ZONE ENERGY', AMBER);
    const p = world ? powerState(world.machines) : { budget: 0, use: 0, ok: true };
    const gens = world ? world.machines.filter((m) => energyMade(m.type) > 0) : [];
    const users = world ? world.machines.filter((m) => energyCost(m.type) > 0) : [];
    const row = (label: string, value: string, y: number, color: string) => {
      g.font = '600 26px system-ui, sans-serif';
      g.fillStyle = '#e8f1ee';
      g.fillText(label, 28, y);
      g.font = '700 32px ui-monospace, monospace';
      g.textAlign = 'right';
      g.fillStyle = color;
      g.fillText(value, W - 28, y);
      g.textAlign = 'left';
    };
    row('Budget (generators)', formatKw(p.budget), 120, AMBER);
    row('Machines draw', formatKw(p.use), 174, p.ok ? '#e8f1ee' : RED);
    row('Spare', formatKw(Math.max(0, p.budget - p.use)), 228, p.ok ? GREEN : RED);
    // bar: use against budget
    const max = Math.max(p.budget, p.use, 1);
    g.fillStyle = 'rgba(255,255,255,0.08)';
    g.fillRect(28, 258, W - 56, 22);
    g.fillStyle = AMBER;
    g.fillRect(28, 258, ((W - 56) * p.budget) / max, 22);
    g.fillStyle = p.ok ? 'rgba(232,241,238,0.85)' : RED;
    g.fillRect(28, 262, ((W - 56) * p.use) / max, 14);
    g.font = '600 22px system-ui, sans-serif';
    g.fillStyle = DIM;
    g.fillText(
      `${gens.length} generator${gens.length === 1 ? '' : 's'} · ${users.length} other machines`,
      28,
      320,
    );
    g.font = '700 26px system-ui, sans-serif';
    g.fillStyle = p.ok ? GREEN : RED;
    g.fillText(p.ok ? 'All machines running' : 'OVER BUDGET: every machine is off', 28, 366);
  }
  tex.needsUpdate = true;
}

/** Redraw both screens from the world (call ~2 times a second while any screen exists). */
export function drawScreens(world: WorldState) {
  for (const kind of canvases.keys()) paint(kind, world);
}

const metal = () => new THREE.MeshStandardMaterial({ color: 0x2d3337, metalness: 0.6, roughness: 0.45 });
const trim = () => new THREE.MeshStandardMaterial({ color: 0xc08a3e, metalness: 0.4, roughness: 0.5 });

/** The model: a foot plate, a slim post and a framed display facing +z. Origin on the floor, centred. */
export function buildScreenModel(kind: ScreenKind): THREE.Group {
  const root = new THREE.Group();
  root.name = `proc_${kind}`;
  const body = metal();
  const accent = trim();
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  };
  box(0.7, 0.05, 0.3, 0, 0.025, -0.01, body);
  box(0.12, 1.1, 0.1, 0, 0.6, -0.1, body);
  box(1.3, 0.86, 0.1, 0, 1.58, -0.1, body);
  box(1.3, 0.04, 0.11, 0, 2.03, -0.1, accent);
  box(1.3, 0.04, 0.11, 0, 1.13, -0.1, accent);
  const scr = new THREE.Mesh(
    new THREE.PlaneGeometry(1.2, 0.75),
    new THREE.MeshBasicMaterial({ map: surface(kind).tex, toneMapped: false }),
  );
  scr.position.set(0, 1.58, -0.048);
  scr.name = 'screen';
  root.add(scr);
  return root;
}
