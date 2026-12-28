import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { hash2 } from '../sim/rng';

/**
 * Procedural, PBR item models: the loose resources lying on the ground, dropped items, and the pictures in the
 * backpack, containers and build menu. Each item is a few merged parts (one geometry per material), so the world
 * can draw every copy of an item with a handful of instanced draw calls. Sizes are real: a scrap pile is ~0.5 m.
 */
export interface ItemPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

// ---- small helpers ---------------------------------------------------------------------------------
const rnd = (a: number, b: number, s: number) => hash2(Math.round(a * 997), Math.round(b * 991), s);

/** Displace a geometry's vertices along their normals with smooth 3D noise (welded first so it stays closed). */
function lumpy(g: THREE.BufferGeometry, amp: number, freq: number, seed: number): THREE.BufferGeometry {
  g.deleteAttribute('uv');
  const m = mergeVertices(g);
  m.computeVertexNormals();
  const p = m.attributes.position;
  const n = m.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const k =
      Math.sin(x * freq + seed) * Math.cos(z * freq * 1.3 - seed) * 0.5 +
      Math.sin((y + x) * freq * 2.1 + seed * 2) * 0.3 +
      (rnd(x * 7, y * 7 + z * 5, seed) - 0.5) * 0.4;
    p.setXYZ(i, x + n.getX(i) * k * amp, y + n.getY(i) * k * amp, z + n.getZ(i) * k * amp);
  }
  m.computeVertexNormals();
  return m;
}

function canvasTexture(size: number, draw: (ctx: CanvasRenderingContext2D, s: number) => void, srgb = true) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d')!, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Speckled, blotchy noise painted into a canvas: rust, grime, mineral grain. */
function blotches(
  ctx: CanvasRenderingContext2D,
  s: number,
  base: string,
  spots: [string, number, number, number][],
  seed: number,
) {
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, s, s);
  let k = 0;
  for (const [col, count, r0, r1] of spots) {
    ctx.fillStyle = col;
    for (let i = 0; i < count; i++, k++) {
      const x = hash2(k, 1, seed) * s;
      const y = hash2(k, 2, seed) * s;
      const r = r0 + hash2(k, 3, seed) * (r1 - r0);
      ctx.globalAlpha = 0.25 + hash2(k, 4, seed) * 0.5;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * (0.5 + hash2(k, 5, seed)), hash2(k, 6, seed) * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

let mats: Record<string, THREE.Material> | null = null;
function materials() {
  if (mats) return mats;
  const rust = canvasTexture(256, (c, s) =>
    blotches(
      c,
      s,
      '#6e7477',
      [
        ['#8a4b26', 60, 4, 22],
        ['#5a2f18', 70, 2, 10],
        ['#a5652f', 40, 2, 8],
        ['#3a3d40', 50, 1, 5],
        ['#9aa2a6', 30, 1, 3],
      ],
      11,
    ),
  );
  const rustRough = canvasTexture(
    256,
    (c, s) =>
      blotches(
        c,
        s,
        '#a0a0a0',
        [
          ['#f0f0f0', 90, 3, 18],
          ['#606060', 60, 1, 6],
        ],
        11,
      ),
    false,
  );
  const paint = canvasTexture(256, (c, s) =>
    blotches(
      c,
      s,
      '#2f6f78',
      [
        ['#8a4b26', 40, 2, 14],
        ['#7b8487', 50, 1, 7],
        ['#1f4e55', 40, 4, 16],
      ],
      21,
    ),
  );
  const brushed = canvasTexture(256, (c, s) => {
    c.fillStyle = '#d9b46a';
    c.fillRect(0, 0, s, s);
    for (let i = 0; i < 500; i++) {
      c.globalAlpha = 0.08 + hash2(i, 9, 3) * 0.12;
      c.fillStyle = hash2(i, 8, 3) > 0.5 ? '#fff2cf' : '#8c6a30';
      c.fillRect(0, hash2(i, 7, 3) * s, s, 0.6 + hash2(i, 6, 3) * 1.2);
    }
  });
  const grain = canvasTexture(256, (c, s) =>
    blotches(
      c,
      s,
      '#5d544c',
      [
        ['#776b5f', 120, 2, 9],
        ['#3d3630', 120, 1, 5],
        ['#8b7d6c', 60, 1, 3],
      ],
      31,
    ),
  );
  const clayTex = canvasTexture(256, (c, s) =>
    blotches(
      c,
      s,
      '#a4532f',
      [
        ['#c06a3d', 70, 4, 20],
        ['#7d3a1f', 60, 2, 10],
        ['#d9895a', 30, 1, 5],
      ],
      41,
    ),
  );
  const pcb = canvasTexture(256, (c, s) => {
    c.fillStyle = '#1d5b39';
    c.fillRect(0, 0, s, s);
    c.strokeStyle = '#c9a548';
    c.lineWidth = 2;
    for (let i = 0; i < 46; i++) {
      c.globalAlpha = 0.85;
      const y = hash2(i, 1, 5) * s;
      const x = hash2(i, 2, 5) * s;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + (hash2(i, 3, 5) - 0.5) * 120, y);
      c.lineTo(x + (hash2(i, 3, 5) - 0.5) * 120, y + (hash2(i, 4, 5) - 0.5) * 90);
      c.stroke();
      c.fillStyle = '#e8c766';
      c.beginPath();
      c.arc(x, y, 3, 0, Math.PI * 2);
      c.fill();
    }
  });
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);
  mats = {
    rust: std({ map: rust, roughnessMap: rustRough, roughness: 0.85, metalness: 0.55 }),
    paint: std({ map: paint, roughness: 0.6, metalness: 0.35 }),
    darkMetal: std({ color: 0x3b3f44, roughness: 0.38, metalness: 0.9 }),
    steel: std({ color: 0xb9c0c6, roughness: 0.25, metalness: 1 }),
    alloy: std({ map: brushed, roughness: 0.28, metalness: 1, color: 0xffffff }),
    rock: std({ map: grain, roughness: 0.9, metalness: 0, flatShading: true }),
    crystal: std({
      color: 0xc4e4ee,
      roughness: 0.06,
      metalness: 0.05,
      emissive: 0x7fb6c8,
      emissiveIntensity: 0.22,
      flatShading: true,
      transparent: true,
      opacity: 0.92,
    }),
    clay: std({ map: clayTex, roughness: 0.52, metalness: 0 }),
    // water crystals: clear blue ice with a faint inner glow so they read at a distance against the dust
    ice: std({
      color: 0x2c9be8,
      roughness: 0.05,
      metalness: 0,
      emissive: 0x1466b8,
      emissiveIntensity: 0.6,
      flatShading: true,
      transparent: true,
      opacity: 0.92,
    }),
    frost: std({ color: 0xdfeef4, roughness: 0.7, metalness: 0, flatShading: true }),
    fiber: std({ color: 0x9cad5e, roughness: 0.75, metalness: 0 }),
    twine: std({ color: 0x6b4a2b, roughness: 0.9 }),
    cellBody: std({ color: 0x23282d, roughness: 0.35, metalness: 0.7 }),
    glowCyan: std({ color: 0x5ad1e6, emissive: 0x3fd8f2, emissiveIntensity: 1.6, roughness: 0.2 }),
    pcb: std({ map: pcb, roughness: 0.45, metalness: 0.1 }),
    chip: std({ color: 0x121416, roughness: 0.3, metalness: 0.2 }),
    gold: std({ color: 0xe0b552, roughness: 0.25, metalness: 1 }),
    polymer: std({
      color: 0xb784d6,
      roughness: 0.15,
      metalness: 0,
      transparent: true,
      opacity: 0.88,
      emissive: 0x4a2366,
      emissiveIntensity: 0.25,
    }),
    // seed packets and the crop pictured on each
    packetBerry: std({ color: 0xa3254f, roughness: 0.6 }),
    packetPotato: std({ color: 0x3f7a45, roughness: 0.6 }),
    packetGourd: std({ color: 0xd9771f, roughness: 0.6 }),
    packetPaper: std({ color: 0xf1e7cc, roughness: 0.75 }),
    berryPip: std({ color: 0xc02660, roughness: 0.25 }),
    spudSkin: std({ color: 0xb4854a, roughness: 0.75 }),
    gourdSkin: std({ color: 0xe8962a, roughness: 0.4 }),
    gourdStem: std({ color: 0x5f7a2c, roughness: 0.6 }),
    // algae from an Algae Tower: a wet, glossy clump in deep greens and teal
    algae: std({ color: 0x2f6a34, roughness: 0.22, metalness: 0 }),
    algaeTeal: std({
      color: 0x2b8574,
      roughness: 0.18,
      metalness: 0,
      emissive: 0x0c2e26,
      emissiveIntensity: 0.25,
    }),
    water: std({
      color: 0x5fb7e5,
      roughness: 0.1,
      transparent: true,
      opacity: 0.85,
      emissive: 0x1d5f86,
      emissiveIntensity: 0.3,
    }),
    o2: std({ color: 0x8cd3f0, roughness: 0.3, metalness: 0.6 }),
    filter: std({ color: 0x8fb3a3, roughness: 0.5, metalness: 0.2 }),
    rubber: std({ color: 0x1c1d1f, roughness: 0.85 }),
    // sea glass: frosted, tumbled glass in sea greens, with a faint glow so it reads against the dust
    seaGlass: std({
      color: 0x34c4a2,
      roughness: 0.32,
      metalness: 0,
      emissive: 0x1f9c80,
      emissiveIntensity: 0.4,
      transparent: true,
      opacity: 0.88,
    }),
    seaGlassPale: std({
      color: 0x74dcc0,
      roughness: 0.3,
      metalness: 0,
      emissive: 0x3fae98,
      emissiveIntensity: 0.3,
      transparent: true,
      opacity: 0.85,
    }),
    seaGlassDeep: std({
      color: 0x12968c,
      roughness: 0.28,
      metalness: 0,
      emissive: 0x0f7a72,
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.9,
    }),
    // cobalt ore: blue-black host rock with cubic cobalt-blue crystals and a crust of pink cobalt bloom
    cobaltRock: std({ map: grain, color: 0xc6cde2, roughness: 0.8, metalness: 0.05, flatShading: true }),
    cobalt: std({
      color: 0x3d6bff,
      roughness: 0.2,
      metalness: 0.6,
      emissive: 0x1f45d8,
      emissiveIntensity: 0.55,
      flatShading: true,
    }),
    cobaltBloom: std({ color: 0xa8708f, roughness: 0.85, metalness: 0, flatShading: true }),
    bottle: std({ color: 0xd8eef8, roughness: 0.18, metalness: 0, transparent: true, opacity: 0.42 }),
    capBlue: std({ color: 0x2c6fb0, roughness: 0.45, metalness: 0.1 }),
    // gear: canvas packs, the Breather's mask and the canteen
    canvas: std({ map: grain, color: 0xd29a52, roughness: 0.92, metalness: 0 }),
    canvasDark: std({ map: grain, color: 0x8a5a2a, roughness: 0.95, metalness: 0 }),
    canvasLight: std({ map: grain, color: 0xe6c27a, roughness: 0.9, metalness: 0 }),
    maskBlack: std({ color: 0x232327, roughness: 0.55, metalness: 0.15 }),
    cobaltPaint: std({ color: 0x3a5aa8, roughness: 0.32, metalness: 0.7 }),
    // Frost Spine: snow crust, Emberstone's warm glow, Frost Lichen, Ice Core, Titanium, broth and lining
    snow: std({ color: 0xf2f7fb, roughness: 0.82, metalness: 0 }),
    emberRock: std({ map: grain, color: 0x7a5c50, roughness: 0.85, metalness: 0, flatShading: true }),
    ember: std({
      color: 0xff8a2a,
      roughness: 0.18,
      metalness: 0,
      emissive: 0xff5a0a,
      emissiveIntensity: 1.25,
      flatShading: true,
    }),
    emberHot: std({ color: 0xffd27a, emissive: 0xffab33, emissiveIntensity: 1.7, flatShading: true }),
    lichen: std({
      color: 0x3f9c93,
      roughness: 0.7,
      metalness: 0,
      emissive: 0x0d3a37,
      emissiveIntensity: 0.35,
      flatShading: true,
    }),
    lichenSilver: std({ color: 0xbfd8d6, roughness: 0.6, metalness: 0.15, flatShading: true }),
    coreIce: std({
      color: 0x8fd4f7,
      roughness: 0.08,
      metalness: 0,
      emissive: 0x2a7fb8,
      emissiveIntensity: 0.4,
      transparent: true,
      opacity: 0.88,
    }),
    coreBand: std({
      color: 0xe6f6ff,
      roughness: 0.35,
      metalness: 0,
      emissive: 0x6fb4d8,
      emissiveIntensity: 0.3,
    }),
    titanium: std({
      color: 0xcfc6ee,
      roughness: 0.16,
      metalness: 1,
      emissive: 0x2a2148,
      emissiveIntensity: 0.35,
      flatShading: true,
    }),
    ceramic: std({ color: 0xe9ded0, roughness: 0.28, metalness: 0.05 }),
    broth: std({
      color: 0x6db39a,
      roughness: 0.15,
      metalness: 0,
      emissive: 0x17493a,
      emissiveIntensity: 0.35,
    }),
    liningOrange: std({ color: 0xd9782f, roughness: 0.75, metalness: 0 }),
    liningSilver: std({ color: 0xc3cbd2, roughness: 0.4, metalness: 0.6 }),
    liningWool: std({ color: 0xe6cfc6, roughness: 1, metalness: 0 }),
    foamOrange: std({ color: 0xf2782f, roughness: 0.72, metalness: 0 }),
    foamWhite: std({ color: 0xf1ebe0, roughness: 0.8, metalness: 0 }),
    copper: std({ color: 0xd9824a, roughness: 0.24, metalness: 1 }),
    cableGreen: std({ color: 0x1f8f6b, roughness: 0.34, metalness: 0.1 }),
    latex: std({
      color: 0xf0e3bd,
      roughness: 0.38,
      metalness: 0,
      emissive: 0x2a2414,
      emissiveIntensity: 0.35,
    }),
    bark: std({ color: 0x6b4a34, roughness: 0.92, metalness: 0, flatShading: true }),
    memoryGlow: std({
      color: 0x8f7bff,
      roughness: 0.12,
      metalness: 0.2,
      emissive: 0x6a48ff,
      emissiveIntensity: 1.1,
    }),
    memoryGlass: std({
      color: 0xb9c8ff,
      roughness: 0.05,
      metalness: 0.1,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    }),
    suitTeal: std({ color: 0x14808c, roughness: 0.55, metalness: 0.05 }),
    suitNavy: std({ color: 0x1d2b4f, roughness: 0.4, metalness: 0.15 }),
    suitViolet: std({
      color: 0x6c55d8,
      roughness: 0.3,
      metalness: 0.4,
      emissive: 0x2a1a70,
      emissiveIntensity: 0.4,
    }),
    finYellow: std({ color: 0xf3bd2b, roughness: 0.35, metalness: 0.05 }),
    tankPaint: std({ color: 0xe8ecef, roughness: 0.22, metalness: 0.55 }),
    canteenBody: std({ color: 0x5aa7c8, roughness: 0.4, metalness: 0.55 }),
    // the wrist Compass: brass case, pale dial, red north needle
    brass: std({ color: 0xc9a45a, roughness: 0.3, metalness: 0.85 }),
    dial: std({ color: 0xece4cf, roughness: 0.6, metalness: 0, emissive: 0x3a3424, emissiveIntensity: 0.25 }),
    needleRed: std({
      color: 0xe0452e,
      roughness: 0.4,
      metalness: 0.1,
      emissive: 0x7a1a0c,
      emissiveIntensity: 0.4,
    }),
  };
  return mats;
}

/** Group geometries by material name, merge each group, and centre the result on the ground. */
function assemble(pieces: [string, THREE.BufferGeometry][]): ItemPart[] {
  const m = materials();
  const by = new Map<string, THREE.BufferGeometry[]>();
  for (const [k, g] of pieces) {
    const gg = g.index ? g.toNonIndexed() : g;
    if (!gg.attributes.uv) {
      const n = gg.attributes.position.count;
      gg.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
      // box-project uvs so canvas textures read as grain
      const p = gg.attributes.position;
      const uv = gg.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < n; i++) uv.setXY(i, (p.getX(i) + p.getZ(i)) * 2.2, p.getY(i) * 2.2);
    }
    if (!gg.attributes.normal) gg.computeVertexNormals();
    for (const a of Object.keys(gg.attributes))
      if (!['position', 'normal', 'uv'].includes(a)) gg.deleteAttribute(a);
    (by.get(k) ?? by.set(k, []).get(k)!).push(gg);
  }
  const parts: ItemPart[] = [];
  const box = new THREE.Box3();
  for (const [k, list] of by) {
    const g = mergeGeometries(list)!;
    g.computeBoundingBox();
    box.union(g.boundingBox!);
    parts.push({ geometry: g, material: m[k] });
  }
  const c = box.getCenter(new THREE.Vector3());
  for (const p of parts) {
    p.geometry.translate(-c.x, -box.min.y, -c.z);
    p.geometry.computeBoundingSphere();
  }
  return parts;
}

const xf = (g: THREE.BufferGeometry, pos: number[], rot: number[] = [0, 0, 0], s = 1) => {
  g.applyMatrix4(
    new THREE.Matrix4().compose(
      new THREE.Vector3(...pos),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2])),
      new THREE.Vector3(s, s, s),
    ),
  );
  return g;
};

/** A hexagonal crystal: prism with a pyramid tip, slightly irregular. */
/** An upright paper seed packet in the crop's colour, turned a little to the viewer, with `art` on its label. */
function seedPacket(colour: string, art: [string, THREE.BufferGeometry][]): [string, THREE.BufferGeometry][] {
  const parts: [string, THREE.BufferGeometry][] = [
    [colour, new RoundedBoxGeometry(0.2, 0.26, 0.045, 3, 0.012)],
    // the folded top and the label
    ['packetPaper', new THREE.BoxGeometry(0.19, 0.022, 0.03).translate(0, 0.138, 0)],
    [
      'packetPaper',
      new THREE.CylinderGeometry(0.076, 0.076, 0.006, 32).rotateX(Math.PI / 2).translate(0, -0.012, 0.022),
    ],
    ...art.map(([m, g]): [string, THREE.BufferGeometry] => [m, g.translate(0, -0.012, 0.042)]),
  ];
  return parts.map(([m, g]) => [m, g.rotateY(0.45).translate(0, 0.14, 0)]);
}

function crystal(r: number, h: number, seed: number) {
  const prism = new THREE.CylinderGeometry(r, r * 1.08, h, 6, 1);
  prism.translate(0, h / 2, 0);
  const tip = new THREE.ConeGeometry(r, r * 1.7, 6, 1);
  tip.translate(0, h + r * 0.85, 0);
  const g = mergeGeometries([prism.toNonIndexed(), tip.toNonIndexed()])!;
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (1 + (rnd(i, seed, 3) - 0.5) * 0.08));
  g.computeVertexNormals();
  return g;
}

const builders: Record<string, (v: number) => [string, THREE.BufferGeometry][]> = {
  scrap: (v) => {
    const s = Math.floor(v * 1000);
    // a cog wheel: a disc with square teeth and a hub hole, the clearest "machine part" silhouette
    const cog = () => {
      const shape = new THREE.Shape();
      const teeth = 10;
      for (let i = 0; i < teeth * 4; i++) {
        const a = (i / (teeth * 4)) * Math.PI * 2;
        const r = i % 4 < 2 ? 0.13 : 0.105;
        if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      const hole = new THREE.Path();
      hole.absarc(0, 0, 0.035, 0, Math.PI * 2, true);
      shape.holes.push(hole);
      const g = new THREE.ExtrudeGeometry(shape, {
        depth: 0.03,
        bevelEnabled: true,
        bevelSize: 0.004,
        bevelThickness: 0.004,
        bevelSegments: 1,
      });
      g.rotateX(-Math.PI / 2);
      return g;
    };
    // a bent, bolted plate
    const plate = () => {
      const g = new THREE.BoxGeometry(0.34, 0.016, 0.22, 16, 1, 4);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        p.setY(i, p.getY(i) + Math.max(0, x - 0.04) ** 2 * 1.6 + (rnd(x, p.getZ(i), s) - 0.5) * 0.004);
      }
      g.computeVertexNormals();
      return g;
    };
    const out: [string, THREE.BufferGeometry][] = [
      ['paint', xf(plate(), [0, 0.02, 0], [0.04, v * 2, 0.05])],
      ['rust', xf(cog(), [-0.06, 0.05, 0.05], [0.28, v * 3, 0.12])],
      [
        'rust',
        xf(
          new THREE.CylinderGeometry(0.035, 0.035, 0.32, 16, 1, true),
          [0.05, 0.05, -0.1],
          [0, 0.9 + v, Math.PI / 2],
        ),
      ],
      [
        'darkMetal',
        xf(new THREE.CylinderGeometry(0.042, 0.042, 0.03, 16), [0.05, 0.05, -0.1], [0, 0.9 + v, Math.PI / 2]),
      ],
    ];
    for (let i = 0; i < 4; i++)
      out.push([
        'steel',
        xf(
          new THREE.CylinderGeometry(0.012, 0.012, 0.012, 6),
          [-0.1 + (i % 2) * 0.08, 0.035, -0.06 + Math.floor(i / 2) * 0.12],
          [0.04, v * 2, 0.05],
        ),
      ]);
    return out;
  },
  alloy: (v) => {
    const ingot = () => {
      const g = new THREE.CylinderGeometry(0.075, 0.1, 0.34, 4, 1);
      g.rotateY(Math.PI / 4);
      g.scale(1, 1, 0.55);
      g.rotateZ(Math.PI / 2);
      return g.toNonIndexed();
    };
    return [
      ['alloy', xf(ingot(), [0, 0.045, -0.06], [0, 0, 0])],
      ['alloy', xf(ingot(), [0, 0.045, 0.06], [0, 0, 0])],
      ['alloy', xf(ingot(), [0.01, 0.125, 0], [0, Math.PI / 2 + (v - 0.5) * 0.4, 0])],
      ['rock', lumpy(new THREE.IcosahedronGeometry(0.06, 1), 0.02, 9, 3).translate(-0.17, 0.02, 0.1)],
    ];
  },
  silica: (v) => {
    const s = Math.floor(v * 1000);
    const out: [string, THREE.BufferGeometry][] = [
      [
        'rock',
        lumpy(new THREE.IcosahedronGeometry(0.2, 2), 0.05, 8, s).scale(1.25, 0.5, 1).translate(0, 0.05, 0),
      ],
    ];
    const n = 6 + Math.floor(v * 3);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + v * 3;
      const lean = 0.25 + rnd(i, s, 1) * 0.45;
      const h = 0.1 + rnd(i, s, 2) * 0.18 * (i === 0 ? 1.6 : 1);
      const r = 0.028 + rnd(i, s, 3) * 0.03;
      const d = i === 0 ? 0 : 0.06 + rnd(i, s, 4) * 0.08;
      out.push([
        'crystal',
        xf(
          crystal(r, h, s + i),
          [Math.cos(a) * d, 0.08, Math.sin(a) * d],
          [Math.sin(a) * lean, 0, -Math.cos(a) * lean],
        ),
      ]);
    }
    return out;
  },
  water_crystal: (v) => {
    const s = Math.floor(v * 1000) + 77;
    const out: [string, THREE.BufferGeometry][] = [
      [
        'rock',
        lumpy(new THREE.IcosahedronGeometry(0.19, 2), 0.05, 7, s).scale(1.3, 0.42, 1.1).translate(0, 0.04, 0),
      ],
      // a rime of frost crusted on the stone round the crystals' roots
      [
        'frost',
        lumpy(new THREE.IcosahedronGeometry(0.13, 1), 0.04, 9, s + 1)
          .scale(1.4, 0.35, 1.2)
          .translate(0, 0.1, 0),
      ],
    ];
    // fewer, fatter, taller crystals than silica, clustered and leaning out like a geode shard
    const n = 4 + Math.floor(v * 3);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + v * 5;
      const lean = i === 0 ? 0.08 : 0.3 + rnd(i, s, 1) * 0.35;
      const h = i === 0 ? 0.26 + v * 0.06 : 0.1 + rnd(i, s, 2) * 0.14;
      const r = i === 0 ? 0.05 : 0.03 + rnd(i, s, 3) * 0.025;
      const d = i === 0 ? 0 : 0.05 + rnd(i, s, 4) * 0.06;
      out.push([
        'ice',
        xf(
          crystal(r, h, s + i),
          [Math.cos(a) * d, 0.1, Math.sin(a) * d],
          [Math.sin(a) * lean, 0, -Math.cos(a) * lean],
        ),
      ]);
    }
    return out;
  },
  sea_glass: (v) => {
    const s = Math.floor(v * 1000) + 313;
    const kinds = ['seaGlass', 'seaGlassPale', 'seaGlassDeep'];
    const out: [string, THREE.BufferGeometry][] = [];
    // a scatter of tumbled, rounded pebbles lying flat
    const n = 6 + Math.floor(v * 3);
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996 + v * 4;
      const d = i === 0 ? 0 : 0.09 + rnd(i, s, 1) * 0.13;
      const r = i === 0 ? 0.1 : 0.05 + rnd(i, s, 2) * 0.04;
      const g = lumpy(new THREE.IcosahedronGeometry(r, 2), r * 0.16, 9, s + i).scale(
        1.15 + rnd(i, s, 3) * 0.4,
        0.45,
        1,
      );
      out.push([
        kinds[(i + Math.floor(v * 3)) % 3],
        xf(
          g,
          [Math.cos(a) * d, r * 0.38, Math.sin(a) * d],
          [0, rnd(i, s, 4) * 6, (rnd(i, s, 5) - 0.5) * 0.3],
        ),
      ]);
    }
    // and one curved shard of an old bottle standing up out of the sand
    const shard = new THREE.CylinderGeometry(0.1, 0.11, 0.13, 20, 1, true, 0, Math.PI * (0.6 + v * 0.3));
    out.push(['seaGlass', xf(shard, [-0.14 + v * 0.05, 0.07, 0.12], [0.35, v * 3, 0.15])]);
    return out;
  },
  cobalt: (v) => {
    const s = Math.floor(v * 1000) + 541;
    const out: [string, THREE.BufferGeometry][] = [
      [
        'cobaltRock',
        lumpy(new THREE.IcosahedronGeometry(0.2, 2), 0.06, 7, s).scale(1.2, 0.55, 1).translate(0, 0.07, 0),
      ],
      [
        'cobaltRock',
        lumpy(new THREE.IcosahedronGeometry(0.1, 1), 0.03, 9, s + 1).translate(0.2, 0.03, -0.1 + v * 0.1),
      ],
      // a thin crust of pink cobalt bloom where the ore weathered
      [
        'cobaltBloom',
        lumpy(new THREE.IcosahedronGeometry(0.07, 1), 0.02, 11, s + 2)
          .scale(1.4, 0.25, 1.1)
          .translate(-0.07, 0.165, 0.1),
      ],
    ];
    // blocky cubic crystals pushing out of the stone, some stacked like stairs
    const n = 5 + Math.floor(v * 3);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + v * 4;
      const d = i === 0 ? 0.02 : 0.07 + rnd(i, s, 4) * 0.08;
      const c = i === 0 ? 0.14 : 0.055 + rnd(i, s, 3) * 0.05;
      const y = 0.15 + (i === 0 ? 0.04 : rnd(i, s, 5) * 0.03);
      const rot = [rnd(i, s, 6) * 0.9 - 0.45, rnd(i, s, 7) * 3, rnd(i, s, 8) * 0.9 - 0.45];
      out.push(['cobalt', xf(new THREE.BoxGeometry(c, c, c), [Math.cos(a) * d, y, Math.sin(a) * d], rot)]);
      if (i % 3 === 0)
        out.push([
          'cobalt',
          xf(
            new THREE.BoxGeometry(c * 0.6, c * 0.6, c * 0.6),
            [Math.cos(a) * d + c * 0.45, y + c * 0.5, Math.sin(a) * d],
            rot,
          ),
        ]);
    }
    return out;
  },
  emberstone: (v) => {
    const s = Math.floor(v * 1000) + 811;
    const out: [string, THREE.BufferGeometry][] = [
      [
        'emberRock',
        lumpy(new THREE.IcosahedronGeometry(0.19, 2), 0.05, 8, s)
          .scale(1.25, 0.45, 1.05)
          .translate(0, 0.05, 0),
      ],
      [
        'snow',
        lumpy(new THREE.IcosahedronGeometry(0.11, 2), 0.02, 9, s + 1)
          .scale(1.5, 0.28, 1.1)
          .translate(-0.14, 0.04, 0.1),
      ],
    ];
    const n = 4 + Math.floor(v * 3);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + v * 6;
      const lean = i === 0 ? 0.1 : 0.35 + rnd(i, s, 1) * 0.35;
      const h = i === 0 ? 0.19 + v * 0.05 : 0.07 + rnd(i, s, 2) * 0.1;
      const r = i === 0 ? 0.055 : 0.03 + rnd(i, s, 3) * 0.022;
      const d = i === 0 ? 0 : 0.06 + rnd(i, s, 4) * 0.05;
      out.push([
        i % 3 === 0 ? 'emberHot' : 'ember',
        xf(
          crystal(r, h, s + i),
          [Math.cos(a) * d, 0.09, Math.sin(a) * d],
          [Math.sin(a) * lean, 0, -Math.cos(a) * lean],
        ),
      ]);
    }
    return out;
  },
  frost_lichen: (v) => {
    const s = Math.floor(v * 1000) + 907;
    const out: [string, THREE.BufferGeometry][] = [
      [
        'rock',
        lumpy(new THREE.IcosahedronGeometry(0.18, 2), 0.05, 7, s).scale(1.3, 0.5, 1.1).translate(0, 0.06, 0),
      ],
    ];
    // rosettes of ruffled, forked lobes crusted over the stone
    for (let c = 0; c < 5; c++) {
      const ca = c * 2.39996 + v * 5;
      const cd = c === 0 ? 0 : 0.09 + rnd(c, s, 1) * 0.08;
      const cx = Math.cos(ca) * cd;
      const cz = Math.sin(ca) * cd;
      const cy = 0.145 - cd * cd * 2.4;
      const lobes = 7 + Math.floor(rnd(c, s, 2) * 4);
      for (let i = 0; i < lobes; i++) {
        const a = (i / lobes) * Math.PI * 2 + c;
        const len = 0.028 + rnd(i + c * 17, s, 3) * 0.03;
        const lobe = lumpy(new THREE.IcosahedronGeometry(0.02, 1), 0.008, 40, s + i + c)
          .scale(len / 0.02, 0.35, 0.75)
          .translate(len * 0.85, 0, 0);
        out.push([
          i % 3 === 0 ? 'lichenSilver' : 'lichen',
          xf(lobe, [cx, cy, cz], [0, a, 0.22 + rnd(i, s, 4) * 0.35]),
        ]);
      }
      out.push(['lichenSilver', new THREE.SphereGeometry(0.016, 8, 6).translate(cx, cy + 0.008, cz)]);
    }
    return out;
  },
  ice_core: (v) => {
    const s = Math.floor(v * 1000) + 1013;
    const out: [string, THREE.BufferGeometry][] = [];
    // two drilled cores lying crossed in a little snow, their old year bands showing
    const core = (len: number, r: number, pos: number[], rot: number[]) => {
      out.push(['coreIce', xf(new THREE.CylinderGeometry(r, r, len, 20), pos, rot)]);
      for (const k of [-0.3, -0.05, 0.28]) {
        const band = new THREE.CylinderGeometry(r * 1.015, r * 1.015, 0.012, 20, 1, true).translate(
          0,
          k * len,
          0,
        );
        out.push(['coreBand', xf(band, pos, rot)]);
      }
    };
    core(0.38, 0.055, [0, 0.07, 0], [0, 0.3 + v * 0.4, Math.PI / 2]);
    core(0.26, 0.048, [0.03, 0.15, 0.03], [0, -0.9 + v * 0.3, Math.PI / 2]);
    out.push([
      'snow',
      lumpy(new THREE.IcosahedronGeometry(0.15, 2), 0.03, 8, s).scale(1.5, 0.22, 1.1).translate(0, 0.02, 0),
    ]);
    return out;
  },
  titanium: (v) => {
    const s = Math.floor(v * 1000) + 1201;
    const out: [string, THREE.BufferGeometry][] = [
      [
        'rock',
        lumpy(new THREE.IcosahedronGeometry(0.2, 2), 0.06, 7, s).scale(1.2, 0.5, 1.05).translate(0, 0.06, 0),
      ],
    ];
    // bright, sharp facets breaking out of the stone
    const n = 6 + Math.floor(v * 3);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + v * 4;
      const d = i === 0 ? 0 : 0.07 + rnd(i, s, 1) * 0.08;
      const r = i === 0 ? 0.09 : 0.035 + rnd(i, s, 2) * 0.03;
      out.push([
        'titanium',
        xf(
          new THREE.OctahedronGeometry(r, 0).scale(1, 1.35, 0.8),
          [Math.cos(a) * d, 0.14 + (i === 0 ? 0.03 : 0), Math.sin(a) * d],
          [rnd(i, s, 3) - 0.5, rnd(i, s, 4) * 3, rnd(i, s, 5) - 0.5],
        ),
      ]);
    }
    return out;
  },
  lichen_broth: () => {
    const profile = [
      [0, 0.005],
      [0.06, 0.005],
      [0.07, 0.02],
      [0.11, 0.06],
      [0.125, 0.11],
      [0.115, 0.112],
      [0.1, 0.065],
      [0, 0.05],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const out: [string, THREE.BufferGeometry][] = [
      ['ceramic', new THREE.LatheGeometry(profile, 32)],
      ['broth', new THREE.CylinderGeometry(0.108, 0.108, 0.006, 32).translate(0, 0.092, 0)],
      ['lichenSilver', xf(new THREE.TorusGeometry(0.122, 0.005, 6, 40), [0, 0.104, 0], [Math.PI / 2, 0, 0])],
    ];
    for (let i = 0; i < 5; i++) {
      const a = i * 2.39996;
      out.push([
        'lichen',
        lumpy(new THREE.IcosahedronGeometry(0.018, 1), 0.007, 40, 5 + i)
          .scale(1.4, 0.35, 1)
          .translate(Math.cos(a) * 0.055, 0.097, Math.sin(a) * 0.055),
      ]);
    }
    return out;
  },
  lining_mk1: () => liningParts(1),
  lining_mk2: () => liningParts(2),
  lining_mk3: () => liningParts(3),
  clay: (v) => {
    const s = Math.floor(v * 1000);
    return [
      [
        'clay',
        lumpy(new THREE.SphereGeometry(0.17, 28, 18), 0.04, 11, s)
          .scale(1.2, 0.62, 1)
          .translate(0, 0.1, 0),
      ],
      [
        'clay',
        lumpy(new THREE.SphereGeometry(0.08, 18, 12), 0.02, 14, s + 3)
          .scale(1, 0.75, 1)
          .translate(0.16, 0.05, 0.08),
      ],
    ];
  },
  fiber: () => {
    const out: [string, THREE.BufferGeometry][] = [];
    for (let i = 0; i < 16; i++) {
      const a = i * 2.4;
      const r = Math.sqrt(i / 16) * 0.05;
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(-0.2, 0, Math.sin(a) * r),
        new THREE.Vector3(0, 0.03 + Math.cos(a) * r, Math.sin(a) * r * 0.6),
        new THREE.Vector3(0.22, 0.02 + Math.cos(a) * r * 1.6, Math.sin(a) * r * 1.8),
      );
      out.push(['fiber', new THREE.TubeGeometry(curve, 10, 0.006, 5)]);
    }
    out.push(['twine', xf(new THREE.TorusGeometry(0.052, 0.012, 8, 20), [0, 0.035, 0], [0, Math.PI / 2, 0])]);
    return out;
  },
  cell: () =>
    [
      ['cellBody', new THREE.CylinderGeometry(0.06, 0.06, 0.24, 24).translate(0, 0.12, 0)],
      ['glowCyan', new THREE.CylinderGeometry(0.062, 0.062, 0.05, 24).translate(0, 0.14, 0)],
      ['steel', new THREE.CylinderGeometry(0.05, 0.058, 0.03, 24).translate(0, 0.255, 0)],
      ['steel', new THREE.CylinderGeometry(0.022, 0.022, 0.02, 16).translate(0, 0.28, 0)],
      ['steel', new THREE.CylinderGeometry(0.058, 0.05, 0.02, 24).translate(0, 0.0, 0)],
    ].map(([k, g]) => [
      k as string,
      xf(g as THREE.BufferGeometry, [0, 0.08, 0], [Math.PI / 2, 0, 0.3], 1.35),
    ]),
  circuit: () => {
    const out: [string, THREE.BufferGeometry][] = [
      ['pcb', new THREE.BoxGeometry(0.3, 0.012, 0.2).translate(0, 0.006, 0)],
    ];
    const chips: number[][] = [
      [-0.06, 0.04, 0.07, 0.06],
      [0.07, -0.04, 0.09, 0.05],
      [0.08, 0.05, 0.04, 0.04],
      [-0.09, -0.05, 0.05, 0.03],
    ];
    for (const [x, z, w, d] of chips) {
      out.push(['chip', new THREE.BoxGeometry(w, 0.014, d).translate(x, 0.019, z)]);
      for (let i = 0; i < 4; i++)
        out.push([
          'gold',
          new THREE.BoxGeometry(0.004, 0.006, 0.012).translate(
            x - w / 2 + (w * (i + 0.5)) / 4,
            0.015,
            z + d / 2 + 0.004,
          ),
        ]);
    }
    out.push(['gold', new THREE.BoxGeometry(0.2, 0.004, 0.018).translate(0, 0.012, -0.095)]);
    out.push(['glowCyan', new THREE.BoxGeometry(0.012, 0.01, 0.012).translate(0.12, 0.017, 0.08)]);
    return out.map(([k, g]) => [k, xf(g, [0, 0, 0], [0.18, 0.5, 0.06])]);
  },
  polymer: (v) => {
    // a heap of glossy pellets
    const out: [string, THREE.BufferGeometry][] = [];
    for (let i = 0; i < 26; i++) {
      const a = i * 2.39996;
      const r = Math.sqrt(i / 26) * 0.12;
      const y = 0.025 + (1 - r / 0.12) * 0.07 + rnd(i, v, 3) * 0.015;
      const g = new THREE.CapsuleGeometry(0.018, 0.022, 4, 10);
      out.push([
        'polymer',
        xf(g, [Math.cos(a) * r, y, Math.sin(a) * r], [rnd(i, v, 1) * 3, rnd(i, v, 2) * 3, 0]),
      ]);
    }
    return out;
  },
  algae: (v) => {
    // a dripping clump: a few soft, flattened lobes with ribbon strands draped over and hanging off
    const s = Math.floor(v * 1000);
    const out: [string, THREE.BufferGeometry][] = [];
    const lobes = [
      [0, 0.05, 0, 0.11],
      [0.09, 0.04, 0.05, 0.08],
      [-0.08, 0.035, 0.06, 0.075],
      [0.03, 0.035, -0.08, 0.08],
    ];
    lobes.forEach(([x, y, z, r], i) =>
      out.push([
        i % 2 ? 'algaeTeal' : 'algae',
        lumpy(new THREE.SphereGeometry(r, 22, 14), r * 0.22, 26, s + i)
          .scale(1, 0.55, 1)
          .translate(x, y, z),
      ]),
    );
    for (let i = 0; i < 9; i++) {
      const a = i * 2.39996 + rnd(i, v, 1);
      const r0 = 0.03 + rnd(i, v, 2) * 0.05;
      const r1 = 0.14 + rnd(i, v, 3) * 0.06;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(a) * r0, 0.09, Math.sin(a) * r0),
        new THREE.Vector3(Math.cos(a) * (r0 + r1) * 0.55, 0.085, Math.sin(a) * (r0 + r1) * 0.55),
        new THREE.Vector3(Math.cos(a + 0.2) * r1, 0.035, Math.sin(a + 0.2) * r1),
        new THREE.Vector3(Math.cos(a + 0.3) * (r1 + 0.02), 0.004, Math.sin(a + 0.3) * (r1 + 0.02)),
      ]);
      out.push([
        i % 3 ? 'algae' : 'algaeTeal',
        new THREE.TubeGeometry(curve, 16, 0.009 + rnd(i, v, 4) * 0.006, 6),
      ]);
    }
    return out;
  },
  // a seed packet for each crop: its own colour, with the crop on the label so it never reads as the food
  seed: () =>
    seedPacket(
      'packetBerry',
      [
        [-0.028, -0.012],
        [0.028, -0.012],
        [0, 0.028],
      ].map(([x, y]) => ['berryPip', new THREE.SphereGeometry(0.03, 18, 12).translate(x, y, 0)]),
    ),
  potato_seed: () => {
    const spud = new THREE.SphereGeometry(0.047, 24, 16);
    spud.scale(1.35, 0.9, 0.55);
    return seedPacket('packetPotato', [['spudSkin', lumpy(spud, 0.006, 30, 3).rotateZ(0.35)]]);
  },
  gourd_seed: () =>
    seedPacket('packetGourd', [
      ...[-0.03, 0, 0.03].map((x): [string, THREE.BufferGeometry] => {
        const lobe = new THREE.SphereGeometry(x ? 0.036 : 0.042, 20, 14);
        lobe.scale(0.85, 1.1, 0.6);
        return ['gourdSkin', lobe.translate(x, -0.008, x ? 0 : 0.008)];
      }),
      ['gourdStem', new THREE.CylinderGeometry(0.007, 0.012, 0.028, 8).translate(0, 0.05, 0.008)],
    ]),
  water_flask: () => [
    // a clear bottle with a blue cap, three-quarters full (Matt, 2026-12-23: this look replaced the old steel flask)
    ['water', new THREE.CylinderGeometry(0.052, 0.052, 0.2, 24).translate(0, 0.105, 0)],
    ['bottle', new THREE.CylinderGeometry(0.058, 0.058, 0.26, 24).translate(0, 0.135, 0)],
    ['bottle', new THREE.CylinderGeometry(0.026, 0.058, 0.06, 24).translate(0, 0.295, 0)],
    ['capBlue', new THREE.CylinderGeometry(0.029, 0.029, 0.035, 16).translate(0, 0.34, 0)],
    ['capBlue', new THREE.CylinderGeometry(0.06, 0.06, 0.018, 24).translate(0, 0.17, 0)],
  ],
  oxygen_canister: () => [
    ['o2', new THREE.CapsuleGeometry(0.07, 0.2, 8, 20).translate(0, 0.17, 0)],
    ['darkMetal', new THREE.CylinderGeometry(0.025, 0.03, 0.05, 12).translate(0, 0.32, 0)],
    ['steel', new THREE.TorusGeometry(0.03, 0.008, 8, 16).rotateX(Math.PI / 2).translate(0, 0.35, 0)],
    ['rubber', new THREE.CylinderGeometry(0.072, 0.072, 0.03, 24).translate(0, 0.12, 0)],
  ],
  breather: () => breatherParts('filter'),
  breather_mk2: () => [
    ...breatherParts('cobaltPaint'),
    // the sea glass sight on the Mk2
    ['seaGlass', xf(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 20), [0, 0.2, 0.1], [Math.PI / 2, 0, 0])],
  ],
  canteen: () => [
    ['canteenBody', xf(new THREE.CylinderGeometry(0.11, 0.11, 0.06, 28), [0, 0.13, 0], [Math.PI / 2, 0, 0])],
    // the sea glass cooling coil wound round the flask
    ['seaGlass', xf(new THREE.TorusGeometry(0.112, 0.01, 8, 32), [0, 0.13, 0.012])],
    ['seaGlass', xf(new THREE.TorusGeometry(0.112, 0.01, 8, 32), [0, 0.13, -0.012])],
    ['darkMetal', new THREE.CylinderGeometry(0.026, 0.03, 0.05, 16).translate(0, 0.26, 0)],
    ['capBlue', new THREE.CylinderGeometry(0.032, 0.032, 0.03, 16).translate(0, 0.295, 0)],
    [
      'twine',
      xf(new THREE.TorusGeometry(0.15, 0.008, 6, 32, Math.PI * 1.2), [0, 0.13, 0], [0, 0, -0.1 * Math.PI]),
    ],
  ],
  // ---- the Drowned City's finds and gear ----
  float_foam: (v) => {
    const s = Math.floor(v * 1000) + 1501;
    const out: [string, THREE.BufferGeometry][] = [];
    // three cut blocks of closed-cell foam, orange with a white core stripe, stacked askew
    const block = (w: number, h: number, d: number, pos: number[], turn: number, k: number) => {
      const slab = (hh: number, y: number, mat: string) =>
        out.push([
          mat,
          xf(lumpy(new THREE.BoxGeometry(w, hh, d, 6, 2, 5), 0.006, 60, s + k).translate(0, y, 0), pos, [
            0,
            turn,
            0,
          ]),
        ]);
      slab(h * 0.38, h * 0.19, 'foamOrange');
      slab(h * 0.24, h * 0.5, 'foamWhite');
      slab(h * 0.38, h * 0.81, 'foamOrange');
    };
    block(0.3, 0.1, 0.17, [-0.05, 0, -0.07], 0.25 + v * 0.3, 0);
    block(0.27, 0.1, 0.17, [0.05, 0, 0.11], -0.45, 1);
    block(0.24, 0.095, 0.15, [0, 0.1, 0.01], 0.9 + v, 2);
    return out;
  },
  copper_cable: (v) => {
    const out: [string, THREE.BufferGeometry][] = [];
    // a flat coil of green cable with bare copper ends and two ties
    for (let i = 0; i < 6; i++) {
      const r = 0.155 - (i % 3) * 0.012 + rnd(i, v, 1) * 0.006;
      out.push([
        'cableGreen',
        xf(
          new THREE.TorusGeometry(r, 0.014, 8, 40),
          [(rnd(i, v, 2) - 0.5) * 0.02, 0.016 + i * 0.014, (rnd(i, v, 3) - 0.5) * 0.02],
          [Math.PI / 2 + (rnd(i, v, 4) - 0.5) * 0.09, 0, 0],
        ),
      ]);
    }
    for (const a of [0.4, 0.4 + Math.PI])
      out.push([
        'foamWhite',
        xf(
          new THREE.TorusGeometry(0.052, 0.011, 8, 18),
          [Math.cos(a) * 0.148, 0.05, Math.sin(a) * 0.148],
          [0, Math.PI / 2 - a, 0],
        ),
      ]);
    for (const side of [-1, 1]) {
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(side * 0.13, 0.09, 0.07),
        new THREE.Vector3(side * 0.2, 0.1, 0.13),
        new THREE.Vector3(side * 0.22, 0.016, 0.19),
      );
      out.push(['cableGreen', new THREE.TubeGeometry(curve, 12, 0.014, 8)]);
      for (let k = -1; k <= 1; k++)
        out.push([
          'copper',
          xf(
            new THREE.CylinderGeometry(0.0045, 0.0045, 0.06, 6),
            [side * 0.224 + k * 0.009, 0.016, 0.212],
            [Math.PI / 2, 0, k * 0.25 - side * 0.2],
          ),
        ]);
    }
    return out;
  },
  latex: (v) => {
    const s = Math.floor(v * 1000) + 1601;
    const out: [string, THREE.BufferGeometry][] = [];
    // soft cream lumps of tapped rubber on a curl of old bark
    out.push([
      'bark',
      lumpy(new THREE.CylinderGeometry(0.19, 0.19, 0.3, 18, 3, true, -0.9, 1.8), 0.015, 26, s)
        .rotateZ(Math.PI / 2)
        .translate(0, -0.15, 0)
        .rotateX(Math.PI)
        .translate(0, 0.03, 0),
    ]);
    const lobes = [
      [-0.07, 0.08, 0.01, 0.075],
      [0.06, 0.075, 0.03, 0.065],
      [0.0, 0.07, -0.06, 0.06],
      [0.01, 0.14, 0.0, 0.05],
      [0.11, 0.06, -0.03, 0.035],
    ];
    lobes.forEach(([x, y, z, r], i) =>
      out.push([
        'latex',
        lumpy(new THREE.SphereGeometry(r, 26, 18), r * 0.12, 24, s + i)
          .scale(1.08, 0.82, 1)
          .translate(x, y, z),
      ]),
    );
    return out;
  },
  memory_core: () => {
    // a glowing block held in a glass case with metal corners
    const out: [string, THREE.BufferGeometry][] = [
      ['memoryGlow', new THREE.BoxGeometry(0.11, 0.11, 0.11)],
      ['memoryGlass', new THREE.BoxGeometry(0.19, 0.19, 0.19)],
    ];
    for (const x of [-1, 1])
      for (const y of [-1, 1])
        for (const z of [-1, 1])
          out.push([
            'brass',
            new THREE.BoxGeometry(0.035, 0.035, 0.035).translate(x * 0.092, y * 0.092, z * 0.092),
          ]);
    for (const a of [-1, 1])
      for (const b of [-1, 1])
        out.push(
          ['darkMetal', new THREE.BoxGeometry(0.19, 0.012, 0.012).translate(0, a * 0.095, b * 0.095)],
          ['darkMetal', new THREE.BoxGeometry(0.012, 0.19, 0.012).translate(a * 0.095, 0, b * 0.095)],
          ['darkMetal', new THREE.BoxGeometry(0.012, 0.012, 0.19).translate(a * 0.095, b * 0.095, 0)],
        );
    return out.map(([k, g]) => [k, xf(g, [0, 0.14, 0], [0.5, 0.7, 0.3])]);
  },
  drone: () => {
    // a little mechanical dragonfly: teal-armoured thorax, camera head, jointed tail and two pairs of trussed wings
    const out: [string, THREE.BufferGeometry][] = [
      ['darkMetal', new THREE.BoxGeometry(0.07, 0.065, 0.11)],
      ['suitTeal', new THREE.BoxGeometry(0.082, 0.025, 0.085).translate(0, 0.036, 0)],
      ['darkMetal', new THREE.BoxGeometry(0.06, 0.052, 0.045).translate(0, 0.004, 0.08)],
      [
        'steel',
        new THREE.CylinderGeometry(0.022, 0.022, 0.018, 16).rotateX(Math.PI / 2).translate(0, 0.004, 0.108),
      ],
      ['glowCyan', new THREE.SphereGeometry(0.012, 12, 8).translate(0, 0.004, 0.118)],
    ];
    for (let i = 0; i < 5; i++)
      out.push([
        i % 2 ? 'steel' : 'suitTeal',
        new THREE.BoxGeometry(0.034 - i * 0.004, 0.03 - i * 0.003, 0.028).translate(
          0,
          i * 0.004,
          -0.072 - i * 0.033,
        ),
      ]);
    for (const s of [-1, 1]) {
      for (const [z, sweep] of [
        [0.028, -0.12],
        [-0.022, 0.3],
      ]) {
        const wing = (g: THREE.BufferGeometry) =>
          g
            .translate(s * 0.11, 0, 0)
            .rotateY(sweep * s)
            .rotateZ(0.2 * s)
            .translate(s * 0.03, 0.045, z);
        out.push(
          ['steel', wing(new THREE.BoxGeometry(0.2, 0.006, 0.007).translate(0, 0, 0.018))],
          ['bottle', wing(new THREE.BoxGeometry(0.2, 0.002, 0.034))],
          ['darkMetal', wing(new THREE.BoxGeometry(0.2, 0.004, 0.004).translate(0, 0, -0.018))],
        );
      }
      for (const z of [-0.03, 0.035])
        out.push([
          'steel',
          new THREE.CylinderGeometry(0.005, 0.004, 0.085, 6).rotateZ(s * 0.5).translate(s * 0.052, -0.062, z),
        ]);
    }
    return out.map(([k, g]) => [k, xf(g, [0, 0.13, 0], [0.25, 0.75, 0], 1.25)]);
  },
  rinse_tonic: () => [
    ['latex', new THREE.CylinderGeometry(0.02, 0.02, 0.02, 12).translate(0, 0.01, 0)],
    ['algaeTeal', new THREE.SphereGeometry(0.078, 28, 18).scale(1, 1.05, 1).translate(0, 0.085, 0)],
    ['bottle', new THREE.SphereGeometry(0.09, 28, 18).translate(0, 0.092, 0)],
    ['bottle', new THREE.CylinderGeometry(0.028, 0.034, 0.09, 20).translate(0, 0.21, 0)],
    ['foamWhite', new THREE.CylinderGeometry(0.032, 0.032, 0.035, 18).translate(0, 0.27, 0)],
    ['suitTeal', new THREE.TorusGeometry(0.033, 0.007, 8, 20).rotateX(Math.PI / 2).translate(0, 0.19, 0)],
  ],
  swim_fins: () => {
    const out: [string, THREE.BufferGeometry][] = [];
    // a pair of long blade fins, crossed a little
    for (const side of [-1, 1]) {
      const blade = new THREE.Shape();
      blade.moveTo(-0.035, 0);
      blade.lineTo(0.035, 0);
      blade.quadraticCurveTo(0.09, 0.19, 0.085, 0.3);
      blade.quadraticCurveTo(0, 0.25, -0.085, 0.3);
      blade.quadraticCurveTo(-0.09, 0.19, -0.035, 0);
      const flat = new THREE.ExtrudeGeometry(blade, {
        depth: 0.012,
        bevelEnabled: true,
        bevelSize: 0.008,
        bevelThickness: 0.008,
        bevelSegments: 2,
        curveSegments: 20,
      })
        .rotateX(Math.PI / 2)
        .translate(0, 0.02, -0.06);
      const place = (g: THREE.BufferGeometry) =>
        xf(g, [side * 0.09, side > 0 ? 0.004 : 0.024, 0], [0, side * 0.22, 0]);
      out.push(['finYellow', place(flat)]);
      for (const x of [-0.045, 0, 0.045])
        out.push([
          'suitNavy',
          place(new THREE.BoxGeometry(0.008, 0.012, 0.19).translate(x * 1.1, 0.034, 0.09)),
        ]);
      out.push([
        'rubber',
        place(
          new THREE.CapsuleGeometry(0.038, 0.09, 6, 16)
            .rotateX(Math.PI / 2)
            .scale(1.15, 0.75, 1)
            .translate(0, 0.035, -0.09),
        ),
      ]);
      out.push([
        'rubber',
        place(new THREE.TorusGeometry(0.046, 0.008, 8, 20, Math.PI).translate(0, 0.035, -0.17)),
      ]);
    }
    return out;
  },
  drysuit_mk1: () => suitParts(1),
  drysuit_mk2: () => suitParts(2),
  dive_tank: () => {
    const out: [string, THREE.BufferGeometry][] = [];
    for (const x of [-0.075, 0.075]) {
      out.push(['tankPaint', new THREE.CapsuleGeometry(0.066, 0.24, 8, 24).translate(x, 0.19, 0)]);
      out.push(['suitTeal', new THREE.CylinderGeometry(0.068, 0.068, 0.05, 24).translate(x, 0.27, 0)]);
      out.push(['rubber', new THREE.CylinderGeometry(0.07, 0.07, 0.05, 24).translate(x, 0.055, 0)]);
      out.push(['brass', new THREE.CylinderGeometry(0.022, 0.028, 0.04, 12).translate(x, 0.39, 0)]);
    }
    out.push(['darkMetal', new THREE.BoxGeometry(0.2, 0.035, 0.03).translate(0, 0.12, 0.052)]);
    out.push(['darkMetal', new THREE.BoxGeometry(0.2, 0.035, 0.03).translate(0, 0.22, 0.052)]);
    out.push([
      'brass',
      new THREE.CylinderGeometry(0.012, 0.012, 0.15, 10).rotateZ(Math.PI / 2).translate(0, 0.4, 0),
    ]);
    out.push([
      'brass',
      new THREE.CylinderGeometry(0.03, 0.03, 0.022, 18).rotateX(Math.PI / 2).translate(0, 0.43, 0),
    ]);
    out.push([
      'dial',
      new THREE.CylinderGeometry(0.022, 0.022, 0.026, 18).rotateX(Math.PI / 2).translate(0, 0.43, 0),
    ]);
    const hose = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.02, 0.41, 0.01),
      new THREE.Vector3(0.14, 0.45, 0.08),
      new THREE.Vector3(0.17, 0.25, 0.12),
      new THREE.Vector3(0.1, 0.06, 0.13),
    ]);
    out.push(['rubber', new THREE.TubeGeometry(hose, 28, 0.012, 8)]);
    out.push([
      'finYellow',
      new THREE.SphereGeometry(0.03, 16, 12).scale(1.2, 1, 0.8).translate(0.1, 0.05, 0.13),
    ]);
    return out;
  },
  compass: () => [
    // a wrist compass lying flat on its strap
    [
      'rubber',
      xf(
        new THREE.TorusGeometry(0.1, 0.018, 6, 28, Math.PI * 1.25),
        [0, 0.1, -0.02],
        [0, 0, Math.PI * 0.875],
      ),
    ],
    ['brass', new THREE.CylinderGeometry(0.085, 0.09, 0.035, 32).translate(0, 0.02, 0.02)],
    ['brass', xf(new THREE.TorusGeometry(0.082, 0.008, 8, 32), [0, 0.04, 0.02], [Math.PI / 2, 0, 0])],
    ['dial', new THREE.CylinderGeometry(0.074, 0.074, 0.006, 32).translate(0, 0.039, 0.02)],
    ['needleRed', xf(new THREE.ConeGeometry(0.012, 0.06, 4), [0, 0.045, -0.01], [-Math.PI / 2, 0, 0])],
    ['darkMetal', xf(new THREE.ConeGeometry(0.012, 0.06, 4), [0, 0.045, 0.05], [Math.PI / 2, 0, 0])],
    ['darkMetal', new THREE.CylinderGeometry(0.008, 0.008, 0.01, 10).translate(0, 0.048, 0.02)],
  ],
  pack_mk1: () => packParts(1),
  pack_mk2: () => packParts(2),
  pack_mk3: () => packParts(3),
  filter_mk1: () => [
    ['filter', new THREE.CylinderGeometry(0.07, 0.07, 0.12, 24).translate(0, 0.06, 0)],
    ['darkMetal', new THREE.CylinderGeometry(0.073, 0.073, 0.02, 24).translate(0, 0.12, 0)],
    ['steel', new THREE.CylinderGeometry(0.03, 0.03, 0.03, 16).translate(0, 0.14, 0)],
  ],
};

/** The black-cup Breather mask: a rounded cup, a rim, two filter canisters (`can` material) and a strap. */
function breatherParts(can: string): [string, THREE.BufferGeometry][] {
  const cup = new THREE.SphereGeometry(0.11, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.42);
  return [
    ['maskBlack', xf(cup, [0, 0.13, 0.02], [Math.PI / 2, 0, 0], 1)],
    ['rubber', xf(new THREE.TorusGeometry(0.1, 0.012, 8, 32), [0, 0.13, 0.03])],
    ['darkMetal', xf(new THREE.CylinderGeometry(0.03, 0.03, 0.04, 16), [0, 0.1, 0.12], [Math.PI / 2, 0, 0])],
    [
      can,
      xf(new THREE.CylinderGeometry(0.045, 0.045, 0.06, 20), [-0.1, 0.08, 0.07], [Math.PI / 2, 0.5, 0.5]),
    ],
    [
      can,
      xf(new THREE.CylinderGeometry(0.045, 0.045, 0.06, 20), [0.1, 0.08, 0.07], [Math.PI / 2, -0.5, -0.5]),
    ],
    ['rubber', xf(new THREE.TorusGeometry(0.12, 0.008, 6, 32, Math.PI), [0, 0.13, -0.02], [0, 0, 0])],
  ];
}

/** The Thermal Lining: a quilted vest with a high collar; Mk2 adds a silver weave and a warm cell. */
/** A dry suit, standing as if on a hanger: teal and navy for the first, navy with violet Memory Core lines for Mk2. */
function suitParts(tier: number): [string, THREE.BufferGeometry][] {
  const body = tier === 2 ? 'suitNavy' : 'suitTeal';
  const trim = tier === 2 ? 'suitViolet' : 'suitNavy';
  const out: [string, THREE.BufferGeometry][] = [
    [body, new THREE.CapsuleGeometry(0.085, 0.11, 8, 20).scale(1.1, 1, 0.62).translate(0, 0.29, 0)],
    [body, new THREE.SphereGeometry(0.082, 22, 14).scale(1.08, 0.7, 0.66).translate(0, 0.205, 0)],
    ['rubber', new THREE.TorusGeometry(0.045, 0.016, 10, 24).rotateX(Math.PI / 2).translate(0, 0.43, 0)],
    [
      trim,
      new THREE.TorusGeometry(0.083, 0.012, 8, 32)
        .rotateX(Math.PI / 2)
        .scale(1.1, 1, 0.66)
        .translate(0, 0.225, 0),
    ],
    ['steel', new THREE.BoxGeometry(0.01, 0.17, 0.012).rotateZ(-0.5).translate(0, 0.32, 0.057)],
    [trim, new THREE.BoxGeometry(0.075, 0.05, 0.02).translate(-0.035, 0.35, 0.05)],
  ];
  for (const side of [-1, 1]) {
    // sleeves and legs, with sealed cuffs and boots
    out.push([
      body,
      xf(new THREE.CapsuleGeometry(0.033, 0.18, 6, 14), [side * 0.135, 0.285, 0], [0, 0, side * 0.42]),
    ]);
    out.push([
      'rubber',
      xf(new THREE.CylinderGeometry(0.031, 0.027, 0.045, 14), [side * 0.187, 0.17, 0], [0, 0, side * 0.42]),
    ]);
    out.push([
      trim,
      xf(
        new THREE.TorusGeometry(0.038, 0.009, 8, 20),
        [side * 0.115, 0.33, 0],
        [Math.PI / 2, side * 0.42, 0],
      ),
    ]);
    out.push([
      body,
      xf(new THREE.CapsuleGeometry(0.042, 0.14, 6, 14), [side * 0.052, 0.12, 0], [0, 0, side * 0.08]),
    ]);
    out.push([trim, new THREE.BoxGeometry(0.06, 0.055, 0.02).translate(side * 0.055, 0.12, 0.038)]);
    out.push([
      'rubber',
      new THREE.CapsuleGeometry(0.032, 0.05, 6, 14)
        .rotateX(Math.PI / 2)
        .translate(side * 0.066, 0.032, 0.022),
    ]);
  }
  if (tier === 2)
    out.push(
      ['memoryGlow', new THREE.BoxGeometry(0.035, 0.035, 0.014).translate(0.04, 0.34, 0.056)],
      ['memoryGlow', new THREE.BoxGeometry(0.008, 0.1, 0.008).translate(0.072, 0.25, 0.047)],
      ['memoryGlow', new THREE.BoxGeometry(0.008, 0.1, 0.008).translate(-0.072, 0.25, 0.047)],
    );
  return out;
}

function liningParts(tier: number): [string, THREE.BufferGeometry][] {
  const body = tier >= 3 ? 'liningWool' : tier === 2 ? 'liningSilver' : 'liningOrange';
  const trim = tier >= 2 ? 'liningOrange' : 'canvasDark';
  const out: [string, THREE.BufferGeometry][] = [];
  // two front panels, each a stack of soft quilted rolls
  for (const side of [-1, 1])
    for (let i = 0; i < 5; i++) {
      const w = i === 4 ? 0.075 : 0.11;
      const roll = new THREE.CapsuleGeometry(0.03, w, 6, 12).rotateZ(Math.PI / 2).scale(1, 1, 1.15);
      out.push([body, roll.translate(side * (0.072 - (i === 4 ? 0.012 : 0)), 0.05 + i * 0.058, 0)]);
    }
  out.push([trim, new THREE.BoxGeometry(0.018, 0.27, 0.05).translate(0, 0.16, 0.014)]);
  out.push([
    trim,
    xf(new THREE.TorusGeometry(0.055, 0.022, 8, 20, Math.PI * 1.4), [0, 0.335, -0.01], [1.3, 0, -0.63]),
  ]);
  out.push([trim, new THREE.BoxGeometry(0.27, 0.032, 0.085).translate(0, 0.022, 0)]);
  out.push(['steel', new THREE.BoxGeometry(0.014, 0.03, 0.012).translate(0, 0.27, 0.045)]);
  if (tier >= 2)
    out.push([
      'ember',
      new THREE.CylinderGeometry(0.022, 0.022, 0.012, 16).rotateX(Math.PI / 2).translate(0.07, 0.22, 0.042),
    ]);
  return out;
}

/** A frame pack: canvas body and flap on rails; Mk2 adds side pouches and a cobalt frame, Mk3 a glowing lifter. */
function packParts(tier: number): [string, THREE.BufferGeometry][] {
  const h = 0.34 + tier * 0.04;
  const w = 0.24 + tier * 0.02;
  const frame = tier >= 2 ? 'cobaltPaint' : 'steel';
  const out: [string, THREE.BufferGeometry][] = [
    [tier >= 3 ? 'canvasLight' : 'canvas', new THREE.BoxGeometry(w, h, 0.14).translate(0, h / 2 + 0.02, 0)],
    ['canvasDark', xf(new THREE.BoxGeometry(w + 0.01, 0.1, 0.15), [0, h - 0.02, 0.008], [0.12, 0, 0])],
    ['canvasDark', new THREE.BoxGeometry(w * 0.7, 0.1, 0.03).translate(0, h * 0.35, 0.085)],
    [
      frame,
      new THREE.CylinderGeometry(0.01, 0.01, h + 0.08, 8).translate(-w / 2 - 0.012, h / 2 + 0.03, -0.075),
    ],
    [
      frame,
      new THREE.CylinderGeometry(0.01, 0.01, h + 0.08, 8).translate(w / 2 + 0.012, h / 2 + 0.03, -0.075),
    ],
    [
      frame,
      xf(new THREE.CylinderGeometry(0.009, 0.009, w + 0.03, 8), [0, h + 0.06, -0.075], [0, 0, Math.PI / 2]),
    ],
    ['twine', new THREE.BoxGeometry(0.03, h * 0.8, 0.012).translate(-w * 0.28, h / 2 + 0.03, -0.078)],
    ['twine', new THREE.BoxGeometry(0.03, h * 0.8, 0.012).translate(w * 0.28, h / 2 + 0.03, -0.078)],
  ];
  if (tier >= 2)
    for (const side of [-1, 1])
      out.push([
        'canvasDark',
        new THREE.BoxGeometry(0.08, h * 0.55, 0.12).translate(side * (w / 2 + 0.045), h * 0.34, 0.01),
      ]);
  // a cobalt-blue load strap across the front marks the reinforced packs
  if (tier >= 2)
    out.push(['cobaltPaint', new THREE.BoxGeometry(w + 0.02, 0.03, 0.015).translate(0, h * 0.62, 0.075)]);
  if (tier >= 3) {
    out.push(['cellBody', new THREE.BoxGeometry(w * 0.6, 0.05, 0.05).translate(0, 0.02, -0.06)]);
    out.push(['glowCyan', new THREE.BoxGeometry(w * 0.5, 0.012, 0.012).translate(0, 0.03, -0.032)]);
  }
  return out;
}

const cache = new Map<string, ItemPart[]>();
/** Variants per item (different scrap piles, crystal clusters, clay lumps). */
export const ITEM_VARIANTS = 3;

/** One instanced box per item material, the way lying items are drawn, for the loading warm-up. */
export function itemStandIns(): THREE.Object3D[] {
  const box = new THREE.BoxGeometry(0.1, 0.1, 0.1);
  return Object.values(materials()).map((m) => {
    const mesh = new THREE.InstancedMesh(box, m, 1);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  });
}

export const hasItemModel = (id: string): boolean => id in builders;
export const itemModelIds = (): string[] => Object.keys(builders);

/** Parts for an item, or a generic crate for unknown ids. `variant` 0..ITEM_VARIANTS-1. */
export function itemParts(id: string, variant = 0): ItemPart[] {
  const key = `${id}:${variant}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const b =
    builders[id] ??
    (() =>
      [['paint', new THREE.BoxGeometry(0.24, 0.18, 0.24).translate(0, 0.09, 0)]] as [
        string,
        THREE.BufferGeometry,
      ][]);
  const parts = assemble(b((variant + 0.37) / ITEM_VARIANTS));
  cache.set(key, parts);
  return parts;
}

/** A plain mesh group of an item (icons, effects). Shares geometry and materials. */
export function itemObject(id: string, variant = 0): THREE.Group {
  const g = new THREE.Group();
  for (const p of itemParts(id, variant)) {
    const m = new THREE.Mesh(p.geometry, p.material);
    m.castShadow = true;
    g.add(m);
  }
  return g;
}
