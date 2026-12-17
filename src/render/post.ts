import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { injectGrow } from './grow';
import type { TerraformUniform } from './terrain';

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uSat: { value: 1 },
    uVignette: { value: 0.35 },
    uTime: { value: 0 },
    uTint: { value: new THREE.Color(1, 1, 1) },
    uSun: { value: new THREE.Vector2(0.5, 0.5) },
    uRay: { value: 0 },
    uRayColor: { value: new THREE.Color(1, 0.8, 0.55) },
  },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uSat; uniform float uVignette; uniform float uTime; uniform vec3 uTint; uniform vec2 uSun; uniform float uRay; uniform vec3 uRayColor;
    varying vec2 vUv;
    float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      if (uRay > 0.001) {
        // light shafts: march toward the sun and gather bright, unoccluded sky
        vec2 dl = (uSun - vUv) / 20.0;
        vec2 uv = vUv + dl * rnd(vUv * 91.0 + uTime);
        float acc = 0.0, w = 1.0;
        for (int i = 0; i < 20; i++) {
          vec3 s = texture2D(tDiffuse, uv).rgb;
          float sl = dot(s, vec3(0.2126, 0.7152, 0.0722));
          // only the sky right around the sun casts shafts; bright lamps elsewhere on screen (the Lantern) must not
          acc += smoothstep(1.2, 4.0, sl) * w * smoothstep(0.32, 0.08, distance(uv, uSun));
          w *= 0.94;
          uv += dl;
        }
        float fall = smoothstep(1.6, 0.0, distance(vUv, uSun));
        c.rgb += uRayColor * acc * 0.04 * uRay * fall;
      }
      float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      c.rgb = mix(vec3(l), c.rgb, uSat);
      // split toning: cool shadows, warm highlights, scaled by uTint
      c.rgb *= mix(vec3(0.93, 1.0, 1.07), vec3(1.07, 1.0, 0.93), smoothstep(0.02, 0.9, l)) * uTint;
      float v = smoothstep(0.95, 0.22, distance(vUv, vec2(0.5)));
      c.rgb *= mix(1.0 - uVignette, 1.0, v);
      c.rgb += (rnd(vUv * 1000.0 + uTime) - 0.5) * 0.012;
      gl_FragColor = c;
    }`,
};

export function createPost(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  terraform: TerraformUniform,
  opts: { ao: boolean },
) {
  const size = renderer.getSize(new THREE.Vector2());
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  let gtao: GTAOPass | null = null;
  if (opts.ao) {
    gtao = new GTAOPass(scene, camera, size.x, size.y);
    gtao.updateGtaoMaterial({
      radius: 1.4,
      distanceExponent: 1.6,
      thickness: 2,
      scale: 1.3,
      samples: 12,
      distanceFallOff: 1,
      screenSpaceRadius: false,
    });
    gtao.updatePdMaterial({
      lumaPhi: 10,
      depthPhi: 2,
      normalPhi: 3,
      radius: 6,
      radiusExponent: 1,
      rings: 2,
      samples: 12,
    });
    gtao.blendIntensity = 1;
    // same grow-in scaling as the visible plants, so unsprouted ones cast no ghost occlusion
    gtao.normalMaterial.onBeforeCompile = (shader) => injectGrow(shader, terraform);
    gtao.normalMaterial.customProgramCacheKey = () => 'gtao-veg';
    // alpha-cut leaf cards would render as solid quads in the override normal pass: keep them out of AO
    const g = gtao as unknown as { _overrideVisibility(): void; _visibilityCache: THREE.Object3D[] };
    const base = g._overrideVisibility.bind(gtao);
    g._overrideVisibility = () => {
      base();
      scene.traverse((o) => {
        if (!o.visible) return;
        // sprites, points and see-through effects would draw as solid world-aligned quads with the normal material
        // (the Lantern's glow became a huge black square from behind)
        const m = (o as THREE.Mesh).material as THREE.Material | undefined;
        const fx =
          (o as THREE.Sprite).isSprite ||
          (o as THREE.Points).isPoints ||
          (m && !Array.isArray(m) && m.transparent && !m.depthWrite);
        if (o.userData.noAO || fx) {
          o.visible = false;
          g._visibilityCache.push(o);
          return;
        }
        // the shared normal material applies the plant grow-in scale (attribute aThr); instanced meshes without it
        // (rocks, loose resources, props) would read 0 and collapse to nothing, so their AO showed whatever was
        // behind them (trees and the Vault arch "through" the rocks). Give them an always-present value.
        const im = o as THREE.InstancedMesh;
        if (im.isInstancedMesh) {
          const geo = im.geometry;
          const need = im.instanceMatrix.count;
          const a = geo.getAttribute('aThr') as THREE.InstancedBufferAttribute | undefined;
          if (!a || (geo.userData.aoThr && a.count < need)) {
            geo.setAttribute('aThr', new THREE.InstancedBufferAttribute(new Float32Array(need).fill(2), 1));
            geo.userData.aoThr = true;
          }
        }
      });
    };
    // AO is soft and edge-aware denoised, so it is computed at reduced resolution (the biggest single post cost on big
    // displays) and upsampled; ?aoscale=1 restores full resolution for comparison
    const aoScale = Math.min(
      1,
      Math.max(0.25, Number(new URLSearchParams(location.search).get('aoscale') ?? 0.5)),
    );
    const aoSetSize = gtao.setSize.bind(gtao);
    gtao.setSize = (w: number, h: number) =>
      aoSetSize(Math.max(1, Math.round(w * aoScale)), Math.max(1, Math.round(h * aoScale)));
    composer.addPass(gtao);
  }
  const bloom = new UnrealBloomPass(size, 0.3, 0.7, 1.05);
  composer.addPass(bloom);
  const grade = new ShaderPass(GradeShader);
  composer.addPass(grade);
  composer.addPass(new OutputPass()); // applies renderer tone mapping + sRGB
  const smaa = new SMAAPass();
  composer.addPass(smaa);
  return {
    composer,
    bloom,
    grade,
    smaa,
    gtao,
    resize(w: number, h: number) {
      composer.setSize(w, h);
    },
    /** Turn the heavy passes on/off and set AO sample count (quality presets). */
    setEffects(fx: { aoSamples: number; bloom: boolean; smaa: boolean }) {
      if (gtao) {
        gtao.enabled = fx.aoSamples > 0;
        if (fx.aoSamples > 0) {
          gtao.updateGtaoMaterial({ samples: fx.aoSamples });
          gtao.updatePdMaterial({ samples: fx.aoSamples });
        }
      }
      bloom.enabled = fx.bloom;
      smaa.enabled = fx.smaa;
    },
  };
}
