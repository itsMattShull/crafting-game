/**
 * The picture boards on a level 3 Extractor (Matt, 2026-12-28): one on the front and one on the back, showing the
 * resource it is digging, so it can be read without opening the machine. Hung on the machine's own model, so it is
 * culled and removed with it. The materials match the wall screens' (render/screens.ts), so loading warms them up.
 */
import * as THREE from 'three';
import { itemIcon } from './icons';
import type { MachineInstance } from './machines';
import { extractorOutput, isExtractor, levelOfMachine } from '../sim/production';
import type { Machine } from '../sim/machines';

/** Metres, on the level 3 model: the board's side, its height off the ground and how far out from the auger. */
const SIZE = 0.72;
const HEIGHT = 1.72;
const OUT = 0.7;
const PX = 256;

const pictures = new Map<string, THREE.MeshBasicMaterial>();
/** Settles once an item's picture has been drawn onto its texture. */
const painted = new Map<string, Promise<void>>();

function picture(item: string): THREE.MeshBasicMaterial {
  let mat = pictures.get(item);
  if (mat) return mat;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = PX;
  // kept in ordinary memory: reading a GPU canvas back to upload it stalls a frame
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const paint = (img?: HTMLImageElement) => {
    const glow = g.createRadialGradient(PX / 2, PX / 2, 10, PX / 2, PX / 2, PX * 0.7);
    glow.addColorStop(0, '#31504e');
    glow.addColorStop(1, '#0b1416');
    g.fillStyle = glow;
    g.fillRect(0, 0, PX, PX);
    g.strokeStyle = '#9fe3b0';
    g.lineWidth = 6;
    g.strokeRect(9, 9, PX - 18, PX - 18);
    if (img) g.drawImage(img, 20, 20, PX - 40, PX - 40);
    tex.needsUpdate = true;
  };
  paint();
  const url = itemIcon(item);
  if (url) {
    const img = new Image();
    img.src = url;
    painted.set(
      item,
      img
        .decode()
        .then(() => paint(img))
        .catch(() => {}),
    );
  }
  mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  // an item whose picture is not ready yet is tried again the next time it is asked for
  if (url) pictures.set(item, mat);
  return mat;
}

const metal = new THREE.MeshStandardMaterial({ color: 0x2d3337, metalness: 0.6, roughness: 0.45 });
const trim = new THREE.MeshStandardMaterial({ color: 0xc08a3e, metalness: 0.4, roughness: 0.5 });
const frameGeo = new THREE.BoxGeometry(SIZE + 0.08, SIZE + 0.08, 0.06);
const armGeo = new THREE.BoxGeometry(0.07, 0.07, OUT);
const lipGeo = new THREE.BoxGeometry(SIZE + 0.08, 0.035, 0.08);
const faceGeo = new THREE.PlaneGeometry(SIZE, SIZE);

function build() {
  const root = new THREE.Group();
  root.name = 'extractor_boards';
  const faces: THREE.Mesh[] = [];
  const add = (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    y: number,
    z: number,
  ) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  for (const turn of [0, Math.PI]) {
    const side = new THREE.Group();
    side.rotation.y = turn;
    root.add(side);
    add(side, armGeo, metal, HEIGHT, OUT / 2);
    add(side, frameGeo, metal, HEIGHT, OUT);
    add(side, lipGeo, trim, HEIGHT + SIZE / 2 + 0.05, OUT);
    add(side, lipGeo, trim, HEIGHT - SIZE / 2 - 0.05, OUT);
    const face = new THREE.Mesh(faceGeo, metal);
    face.position.set(0, HEIGHT, OUT + 0.032);
    side.add(face);
    faces.push(face);
  }
  return { root, faces };
}

export function createExtractorBoards() {
  const boards = new WeakMap<THREE.Group, { faces: THREE.Mesh[]; item: string }>();
  return {
    /**
     * Draws and uploads the pictures while loading still covers the screen: several uploaded in the frame the first
     * boards appeared stalled it for 100 ms.
     */
    async warm(renderer: THREE.WebGLRenderer, items: readonly string[]) {
      for (const item of items) {
        const mat = picture(item);
        await painted.get(item);
        if (mat.map) renderer.initTexture(mat.map);
        await new Promise(requestAnimationFrame);
      }
    },
    /** Hang boards on new level 3 Extractors and repaint those whose resource changed. */
    update(machines: readonly Machine[], instances: ReadonlyMap<number, MachineInstance>, seed: number) {
      for (const m of machines) {
        if (!isExtractor(m) || levelOfMachine(m) < 3) continue;
        const group = instances.get(m.id)?.group;
        if (!group) continue;
        let board = boards.get(group);
        if (!board) {
          const { root, faces } = build();
          group.add(root);
          board = { faces, item: '' };
          boards.set(group, board);
        }
        const item = extractorOutput(m, seed);
        if (item === board.item) continue;
        const mat = picture(item);
        for (const f of board.faces) f.material = mat;
        // left unmarked until the picture exists, so it is painted when it does
        board.item = pictures.has(item) ? item : '';
      }
    },
  };
}
