/** A small "Frozen" tag over every crop or water machine no heater reaches (Frost Spine). */
import * as THREE from 'three';
import { MACHINE_DATA } from '../sim/machine-defs';
import type { Machine } from '../sim/machines';

const SHOW_WITHIN = 35;

function tagTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 72;
  const g = c.getContext('2d')!;
  g.fillStyle = 'rgba(10,28,46,0.82)';
  g.strokeStyle = 'rgba(160,220,255,0.9)';
  g.lineWidth = 3;
  g.beginPath();
  g.roundRect(3, 3, 250, 66, 14);
  g.fill();
  g.stroke();
  g.fillStyle = '#dff3ff';
  g.font = '700 34px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('❄ Frozen', 128, 38);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createFrozenTags() {
  const group = new THREE.Group();
  const material = new THREE.SpriteMaterial({ map: tagTexture(), depthWrite: false, transparent: true });
  const pool: THREE.Sprite[] = [];
  return {
    group,
    /** For the loading warm-up. */
    standIns: (): THREE.Object3D[] => [new THREE.Sprite(material)],
    update(machines: readonly Machine[], eye: THREE.Vector3) {
      let n = 0;
      for (const m of machines) {
        if (!m.frozen || Math.hypot(m.x - eye.x, m.z - eye.z) > SHOW_WITHIN) continue;
        let s = pool[n];
        if (!s) {
          s = new THREE.Sprite(material);
          s.scale.set(0.9, 0.25, 1);
          pool.push(s);
          group.add(s);
        }
        s.visible = true;
        s.position.set(m.x, m.y + MACHINE_DATA[m.type].h + 0.35, m.z);
        n++;
      }
      for (let i = n; i < pool.length; i++) pool[i].visible = false;
    },
  };
}
