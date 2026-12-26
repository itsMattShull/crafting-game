/**
 * A coat that grows: the Puffram is sculpted freshly sheared, and its fleece is that skin pushed out into lumpy wool
 * with curly locks drawn over it as shells (render/fur.ts). One number takes it from striped skin to full cloud, and
 * beyond when it puffs itself up. Attributes from art/tools/creature_puffram.py: _wool = (thickness of a full fleece in
 * metres, 1 where the hair is always curly, 1 where the clippers leave stripes).
 */
import * as THREE from 'three';
import { addCoatGlow } from './fur';

export interface Coat {
  skin: THREE.MeshStandardMaterial;
  fur: THREE.MeshStandardMaterial;
  /** 0 just sheared .. 1 full fleece; puff 0..1 on top */
  set(wool: number, puff: number): void;
  shells: { value: number };
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function hash(x: number, y: number, z: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

function noise(x: number, y: number, z: number): number {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const f = [x - i, y - j, z - k].map((t) => t * t * (3 - 2 * t));
  let v = 0;
  for (let c = 0; c < 8; c++) {
    const [a, b, d] = [c & 1, (c >> 1) & 1, c >> 2];
    v += hash(i + a, j + b, k + d) * (a ? f[0] : 1 - f[0]) * (b ? f[1] : 1 - f[1]) * (d ? f[2] : 1 - f[2]);
  }
  return v;
}

/** Work out once where a full fleece puts every bit of skin, and which way that surface faces. */
export function growFleece(g: THREE.BufferGeometry) {
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const wool = g.getAttribute('_wool');
  const out = new Float32Array(pos.count * 3);
  const full = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    // round tufts: ridged noise, so they bulge between creases
    const big = 1 - Math.abs(noise(x * 26, y * 26, z * 26) * 2 - 1);
    const small = 1 - Math.abs(noise(x * 58 + 9, y * 58, z * 58) * 2 - 1);
    const t = wool.getX(i) * (0.62 + 0.42 * big + 0.2 * small);
    out[i * 3] = nor.getX(i) * t;
    out[i * 3 + 1] = nor.getY(i) * t;
    out[i * 3 + 2] = nor.getZ(i) * t;
    full[i * 3] = x + out[i * 3];
    full[i * 3 + 1] = y + out[i * 3 + 1];
    full[i * 3 + 2] = z + out[i * 3 + 2];
  }
  const lumpy = new THREE.BufferGeometry();
  lumpy.setAttribute('position', new THREE.BufferAttribute(full, 3));
  lumpy.setIndex(g.index);
  lumpy.computeVertexNormals();
  g.setAttribute('_fleece', new THREE.BufferAttribute(out, 3));
  g.setAttribute('_fleecenormal', lumpy.getAttribute('normal'));
}

function material(shell: boolean, uCoat: { value: THREE.Vector3 }, uShells: { value: number }) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  m.onBeforeCompile = (shader) => {
    addCoatGlow(shader);
    shader.uniforms.uCoat = uCoat;
    shader.uniforms.uShells = uShells;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute float _furlen;
attribute vec3 _flow;
attribute vec3 _wool;
attribute vec3 _fleece;
attribute vec3 _fleecenormal;
uniform vec3 uCoat; // how far out the fleece stands, how curly the coat is, how plain the clipper stripes are
uniform float uShells;
varying float vShell;
varying float vFur;
varying float vCurl;
varying float vStripe;
varying vec3 vRoot;`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
float fleeced = smoothstep( 0.004, 0.02, _wool.x );
objectNormal = normalize( mix( objectNormal, _fleecenormal, min( 1.0, uCoat.x ) * fleeced ) + 1e-5 );
vec3 outward = objectNormal; // as the coat stands at rest, before the bones turn it`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vCurl = max( _wool.y, fleeced * uCoat.y );
vStripe = _wool.z * uCoat.z;
vRoot = position;
transformed += _fleece * uCoat.x;
vFur = mix( _furlen, max( _furlen, 0.021 ), vCurl );
${
  shell
    ? `vShell = ( float( gl_InstanceID ) + 1.0 ) / uShells;
vec3 lie = normalize( outward * ( 1.0 - 0.45 * vShell ) + _flow * ( 0.35 + vShell ) * ( 1.0 - 0.8 * vCurl ) );
transformed += lie * vFur * vShell;`
    : 'vShell = 0.0;'
}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying float vShell;
varying float vFur;
varying float vCurl;
varying float vStripe;
varying vec3 vRoot;
float furHash( vec3 p ) {
  p = fract( p * 0.3183099 + vec3( 0.11, 0.17, 0.13 ) );
  p *= 17.0;
  return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) );
}
float furNoise( vec3 p ) {
  vec3 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( furHash( i ), furHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( furHash( i + vec3( 0, 1, 0 ) ), furHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
    mix( mix( furHash( i + vec3( 0, 0, 1 ) ), furHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( furHash( i + vec3( 0, 1, 1 ) ), furHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float clip = 0.5 + 0.5 * sin( vRoot.y * 40.0 - vRoot.z * 120.0 );
vec3 bare = mix( diffuseColor.rgb, vec3( 0.60, 0.42, 0.37 ), 0.35 ) * mix( 1.0, 0.62, smoothstep( 0.62, 0.95, clip ) );
diffuseColor.rgb = mix( diffuseColor.rgb, bare, vStripe );
${
  shell
    ? `float grain = furHash( floor( vRoot * 520.0 ) + 7.0 );
diffuseColor.rgb *= mix( mix( 0.74, 1.22, vShell ) * ( 0.92 + 0.16 * grain ), mix( 0.6, 1.18, sqrt( vShell ) ) * ( 0.88 + 0.24 * grain ), vCurl );`
    : 'diffuseColor.rgb *= mix( 1.0, 0.72, vCurl );'
}`,
      );
    if (shell)
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
if ( vFur < 0.0008 ) discard;
vec3 cell = vRoot * 520.0;
float blur = smoothstep( 0.6, 1.6, length( fwidth( cell ) ) );
if ( vCurl > 0.5 ) {
  // wool: crimped fibres that wind about themselves on the way out, gathered into locks
  float turn = 6.2832 * furHash( floor( vRoot * 80.0 ) );
  vec3 wind = vec3( sin( vShell * 9.0 + turn ), cos( vShell * 9.0 + turn ), sin( vShell * 7.0 + turn * 2.0 ) );
  cell = vRoot * 460.0 + wind * 0.5;
  float lock = smoothstep( 0.2, 0.75, furNoise( vRoot * 150.0 + wind * 0.25 ) );
  float tall = mix( 0.3 + 0.7 * lock, 0.35 + 0.65 * furHash( floor( cell ) ), 0.45 );
  float thick = mix( 0.8 * ( 1.0 - 0.55 * vShell / tall ), 0.66 - 0.3 * vShell, blur );
  if ( vShell > mix( tall, 0.3 + 0.7 * lock, blur ) || length( fract( cell ) - 0.5 ) > thick ) discard;
} else {
  vec3 id = floor( cell );
  float tall = 0.35 + 0.65 * furHash( id );
  float thick = mix( 0.78 * ( 1.0 - 0.7 * vShell / tall ), 0.62 - 0.3 * vShell, blur );
  if ( vShell > mix( tall, 0.8, blur ) || length( fract( cell ) - 0.5 ) > thick ) discard;
}`,
      );
  };
  m.customProgramCacheKey = () => (shell ? 'puffram-wool' : 'puffram-skin');
  return m;
}

/** One animal's own coat: every Puffram has as much wool as it has grown. */
export function makeCoat(): Coat {
  const uCoat = { value: new THREE.Vector3(1, 1, 0) };
  const shells = { value: 16 };
  return {
    skin: material(false, uCoat, shells),
    fur: material(true, uCoat, shells),
    shells,
    set(wool, puff) {
      // striped skin, then a fuzz that hides the stripes, then it fills out
      uCoat.value.set(
        wool * (1 + 1.1 * puff) + 0.45 * puff,
        Math.max(smooth(0.12, 0.4, wool), puff * 0.4),
        1 - smooth(0.05, 0.3, wool),
      );
    },
  };
}
