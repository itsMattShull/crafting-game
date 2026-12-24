/**
 * The basin's old plants heal as restoration rises (Matt, 2026-12-24): dead trees, shrubs and logs stay in the world
 * and green over instead of disappearing. Per-instance attribute aHeal is the restoration level at which a plant
 * starts to recover (0 = no healing, e.g. Nursery trees, which are alive already):
 *  - bark: moss climbs from the roots and settles on upward-facing wood, in patches
 *  - leaf: dry, sparse grey-brown leaves turn green and fill out
 *  - tuft: buds and leaf sprigs on dead trees, ferns on logs, unfold from their branch (aCard = attachment, stage);
 *    later stages start later, so a few buds come first and the crown fills in over time
 * Must be applied after injectGrow, which declares uTerraform and the instancing attributes.
 */
export type HealMode = 'bark' | 'leaf' | 'tuft';

/** How far (in restoration) one plant's recovery runs from its start to fully healed. */
export const HEAL_SPAN = 0.35;
/** Tufts: later sprigs start up to this much later than the first, and each takes this long to unfold. */
export const TUFT_STAGGER = 0.26;
export const TUFT_GROW = 0.12;

const NOISE = /* glsl */ `
float healHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float healNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(healHash(i), healHash(i + vec3(1, 0, 0)), f.x), mix(healHash(i + vec3(0, 1, 0)), healHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(healHash(i + vec3(0, 0, 1)), healHash(i + vec3(1, 0, 1)), f.x), mix(healHash(i + vec3(0, 1, 1)), healHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}`;

export function injectHeal(shader: { vertexShader: string; fragmentShader: string }, mode: HealMode): void {
  const span = HEAL_SPAN.toFixed(3);
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
      #ifdef USE_INSTANCING
      attribute float aHeal;
      #endif
      ${mode === 'tuft' ? 'attribute vec4 aCard;' : ''}
      varying float vHeal;
      varying vec3 vHealPos;
      varying float vHealUp;`,
    )
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vHealPos = position;
      vHealUp = normal.y;
      vHeal = -1.0;
      #ifdef USE_INSTANCING
      ${
        mode === 'tuft'
          ? `{
        float st = aHeal + aCard.w * ${TUFT_STAGGER.toFixed(3)};
        float g = smoothstep(st, st + ${TUFT_GROW.toFixed(3)}, uTerraform);
        transformed = aCard.xyz + (transformed - aCard.xyz) * g;
        vHeal = g;
      }`
          : `if (aHeal > 0.0) vHeal = smoothstep(aHeal, aHeal + ${span}, uTerraform);`
      }
      #endif`,
    );
  const frag =
    mode === 'bark'
      ? `if (vHeal >= 0.0) {
        // moss climbs from the roots as the plant heals, thickest on wood that faces up
        float lim = 0.3 + vHeal * 3.6;
        float climb = 1.0 - smoothstep(lim - 1.4, lim, vHealPos.y);
        float n = healNoise(vHealPos * 3.4) * 0.6 + healNoise(vHealPos * 11.0) * 0.4;
        float up = smoothstep(-0.5, 0.85, vHealUp);
        float edge = 1.18 - vHeal * 0.6;
        float cover = smoothstep(edge - 0.22, edge + 0.08, n + up * 0.3);
        float moss = climb * cover * smoothstep(0.0, 0.08, vHeal);
        // keep the bark's grain under the moss so it reads as a growth on the wood, not paint
        float grain = clamp(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)) * 1.7, 0.35, 1.2);
        vec3 mossCol = mix(vec3(0.1, 0.17, 0.04), vec3(0.2, 0.29, 0.08), healNoise(vHealPos * 6.0)) * grain;
        diffuseColor.rgb = mix(diffuseColor.rgb, mossCol, moss * 0.85);
      }`
      : mode === 'leaf'
        ? `if (vHeal >= 0.0) {
        // dry, sparse leaves turn green and fill out
        float dry = 1.0 - vHeal;
        float l = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
        vec3 dryCol = vec3(l * 1.22, l * 0.98, l * 0.66);
        diffuseColor.rgb = mix(diffuseColor.rgb, dryCol, dry * 0.92);
        diffuseColor.a *= 1.0 - dry * 0.3;
      }`
        : `{
        // fresh buds are pale yellow-green and darken as the sprig opens
        diffuseColor.rgb *= mix(vec3(1.3, 1.25, 0.75), vec3(1.0), clamp(vHeal, 0.0, 1.0));
      }`;
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
      varying float vHeal;
      varying vec3 vHealPos;
      varying float vHealUp;
      ${mode === 'bark' ? NOISE : ''}`,
    )
    .replace('#include <color_fragment>', `#include <color_fragment>\n${frag}`);
}

/** Restoration level at which a world plant starts to heal, from its scatter threshold (0..1). */
export const healStart = {
  /** dead trees: moss early; buds and leaves come later (tufts) */
  deadBark: (t: number) => 0.05 + t * 0.2,
  deadTufts: (t: number) => 0.24 + t * 0.24,
  shrub: (t: number) => 0.04 + t * 0.26,
  logBark: (t: number) => 0.04 + t * 0.16,
  logTufts: (t: number) => 0.16 + t * 0.2,
};
