import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';

/**
 * Colour grade, light shafts, then the output transform (ACES tone mapping and sRGB) in the same full-screen pass.
 * The output transform used to be its own pass; folding it in saves one read and write of the whole frame.
 */
function gradeMaterial() {
  return new THREE.RawShaderMaterial({
    name: 'Grade',
    glslVersion: THREE.GLSL3,
    defines: { ACES_FILMIC_TONE_MAPPING: '', SRGB_TRANSFER: '' },
    uniforms: {
      tDiffuse: { value: null },
      toneMappingExposure: { value: 1 },
      uSat: { value: 1 },
      uVignette: { value: 0.35 },
      uTime: { value: 0 },
      uTint: { value: new THREE.Color(1, 1, 1) },
      uSun: { value: new THREE.Vector2(0.5, 0.5) },
      uRay: { value: 0 },
      uRayColor: { value: new THREE.Color(1, 0.8, 0.55) },
      uUnder: { value: 0 },
      uUnderColor: { value: new THREE.Color() },
    },
    vertexShader: /* glsl */ `
      precision highp float;
      uniform mat4 modelViewMatrix; uniform mat4 projectionMatrix;
      in vec3 position; in vec2 uv; out vec2 vUv;
      void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D tDiffuse; uniform float uSat; uniform float uVignette; uniform float uTime; uniform vec3 uTint; uniform vec2 uSun; uniform float uRay; uniform vec3 uRayColor;
      uniform float uUnder; uniform vec3 uUnderColor;
      #include <tonemapping_pars_fragment>
      #include <colorspace_pars_fragment>
      in vec2 vUv;
      out vec4 outColor;
      float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
      void main(){
        // head under water: the view swims a little (the Drowned City)
        vec2 swim = uUnder * 0.0022 * vec2(sin(vUv.y * 31.0 + uTime * 1.8850), cos(vUv.x * 23.0 + uTime * 1.2566));
        vec4 c = texture(tDiffuse, vUv + swim);
        float dSun = distance(vUv, uSun);
        if (uRay > 0.001 && dSun < 1.6) {
          // light shafts: march toward the sun and gather bright, unoccluded sky
          vec2 dl = (uSun - vUv) / 20.0;
          float j = rnd(vUv * 91.0 + uTime);
          // only steps within 0.32 of the sun can add anything (see the weight below), so skip the ones before that:
          // same result, a fraction of the texture reads for most of the screen
          int i0 = int(max(0.0, floor(20.0 * (1.0 - 0.32 / max(dSun, 1e-4)) - j)));
          vec2 uv = vUv + dl * (float(i0) + j);
          float acc = 0.0, w = pow(0.94, float(i0));
          for (int i = i0; i < 20; i++) {
            vec3 s = textureLod(tDiffuse, uv, 0.0).rgb;
            float sl = dot(s, vec3(0.2126, 0.7152, 0.0722));
            // only the sky right around the sun casts shafts; bright lamps elsewhere on screen (the Lantern) must not
            acc += smoothstep(1.2, 4.0, sl) * w * smoothstep(0.32, 0.08, distance(uv, uSun));
            w *= 0.94;
            uv += dl;
          }
          float fall = smoothstep(1.6, 0.0, dSun);
          c.rgb += uRayColor * acc * 0.04 * uRay * fall;
        }
        float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
        c.rgb = mix(vec3(l), c.rgb, uSat);
        // split toning: cool shadows, warm highlights, scaled by uTint
        c.rgb *= mix(vec3(0.93, 1.0, 1.07), vec3(1.07, 1.0, 0.93), smoothstep(0.02, 0.9, l)) * uTint;
        // the water takes the reds first and lays its own colour over everything
        c.rgb = mix(c.rgb, c.rgb * vec3(0.62, 0.95, 0.92) + uUnderColor * 0.35, uUnder);
        float v = smoothstep(0.95, 0.22, distance(vUv, vec2(0.5)));
        c.rgb *= mix(1.0 - uVignette, 1.0, v);
        c.rgb += (rnd(vUv * 1000.0 + uTime) - 0.5) * 0.012;
        // output transform (what three's OutputPass did): tone mapping, then sRGB
        c.rgb = ACESFilmicToneMapping(c.rgb);
        outColor = sRGBTransferOETF(c);
      }`,
  });
}

/**
 * View-space normals rebuilt from the scene depth, once per frame at the AO's resolution. GTAO and its denoiser
 * would otherwise rebuild them from nine depth reads at every one of their samples.
 */
function normalFromDepthMaterial() {
  return new THREE.ShaderMaterial({
    name: 'NormalFromDepth',
    uniforms: {
      tDepth: { value: null },
      cameraProjectionMatrixInverse: { value: new THREE.Matrix4() },
    },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
    fragmentShader: /* glsl */ `
      uniform highp sampler2D tDepth;
      uniform mat4 cameraProjectionMatrixInverse;
      varying vec2 vUv;
      #include <packing>
      vec3 viewPos(vec2 uv, float depth) {
        vec4 p = cameraProjectionMatrixInverse * vec4(vec3(uv, depth) * 2.0 - 1.0, 1.0);
        return p.xyz / p.w;
      }
      float fd(ivec2 p) { return texelFetch(tDepth, p, 0).r; }
      void main() {
        vec2 size = vec2(textureSize(tDepth, 0));
        ivec2 p = ivec2(vUv * size);
        vec2 uv = (vec2(p) + 0.5) / size;
        float c0 = fd(p);
        float l2 = fd(p - ivec2(2, 0)), l1 = fd(p - ivec2(1, 0)), r1 = fd(p + ivec2(1, 0)), r2 = fd(p + ivec2(2, 0));
        float b2 = fd(p - ivec2(0, 2)), b1 = fd(p - ivec2(0, 1)), t1 = fd(p + ivec2(0, 1)), t2 = fd(p + ivec2(0, 2));
        // pick the side whose depth continues smoothly, so silhouettes do not smear normals across an edge
        float dl = abs((2.0 * l1 - l2) - c0), dr = abs((2.0 * r1 - r2) - c0);
        float db = abs((2.0 * b1 - b2) - c0), dt = abs((2.0 * t1 - t2) - c0);
        vec3 ce = viewPos(uv, c0);
        vec2 px = vec2(1.0 / size.x, 0.0), py = vec2(0.0, 1.0 / size.y);
        vec3 dpdx = dl < dr ? ce - viewPos(uv - px, l1) : viewPos(uv + px, r1) - ce;
        vec3 dpdy = db < dt ? ce - viewPos(uv - py, b1) : viewPos(uv + py, t1) - ce;
        gl_FragColor = vec4(packNormalToRGB(normalize(cross(dpdx, dpdy))), 1.0);
      }`,
  });
}

/** Ambient occlusion only within this many metres of the camera. */
const AO_RANGE = 180;

export function createPost(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  opts: { ao: boolean },
) {
  const size = renderer.getSize(new THREE.Vector2());
  // The scene pass keeps its depth in a texture, so ambient occlusion can read it instead of drawing the whole world
  // a second time with a normal material (that second draw was about a quarter of the CPU frame time).
  const pr = renderer.getPixelRatio();
  const rt = new THREE.WebGLRenderTarget(size.x * pr, size.y * pr, { type: THREE.HalfFloatType });
  rt.texture.name = 'EffectComposer.rt1';
  rt.depthTexture = new THREE.DepthTexture(size.x * pr, size.y * pr);
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  let gtao: GTAOPass | null = null;
  const aoShaders: THREE.Material[] = []; // those not reachable through a pass
  if (opts.ao) {
    const normalRT = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: false,
    });
    // the scene depth, point-sampled down to the AO's resolution: AO and its denoiser read depth many times per
    // pixel, and reading the small copy is much kinder to the GPU's caches than the full-size depth buffer
    const depthRT = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.FloatType,
      format: THREE.RedFormat,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: false,
    });
    const depthQuad = new FullScreenQuad(
      new THREE.ShaderMaterial({
        name: 'DepthDown',
        uniforms: { tDepth: { value: null }, cameraNear: { value: 0.1 }, cameraFar: { value: 1000 } },
        vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
        // beyond AO_RANGE metres the depth reads as sky, so AO skips it: occlusion there is far below a pixel, and the
        // distant mountains' depth is too coarse for clean normals (they showed faceted patches through the haze)
        fragmentShader: /* glsl */ `
          #include <packing>
          uniform highp sampler2D tDepth; uniform float cameraNear; uniform float cameraFar; varying vec2 vUv;
          void main(){
            float d = texelFetch(tDepth, ivec2(vUv * vec2(textureSize(tDepth, 0))), 0).r;
            if (-perspectiveDepthToViewZ(d, cameraNear, cameraFar) > ${AO_RANGE.toFixed(1)}) d = 1.0;
            gl_FragColor = vec4(d);
          }`,
      }),
    );
    const depthMat = depthQuad.material as THREE.ShaderMaterial;
    const normalQuad = new FullScreenQuad(normalFromDepthMaterial());
    const normalMat = normalQuad.material as THREE.ShaderMaterial;
    aoShaders.push(depthMat, normalMat);
    gtao = new GTAOPass(scene, camera, size.x, size.y, {
      depthTexture: depthRT.texture as unknown as THREE.DepthTexture,
      normalTexture: normalRT.texture,
    });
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
    // Depth and normals come from the scene pass's depth (no second draw of the world). The AO is multiplied straight into the scene
    // colour instead of copying the whole frame to the other buffer first, so the pass needs no buffer swap.
    gtao.output = GTAOPass.OUTPUT.Off;
    gtao.needsSwap = false;
    const g = gtao as unknown as {
      gtaoMaterial: THREE.ShaderMaterial;
      pdMaterial: THREE.ShaderMaterial;
      blendMaterial: THREE.ShaderMaterial;
      pdRenderTarget: THREE.WebGLRenderTarget;
      _renderPass(r: THREE.WebGLRenderer, m: THREE.Material, t: THREE.WebGLRenderTarget | null): void;
    };
    const aoRender = gtao.render.bind(gtao);
    gtao.render = (r, writeBuffer, readBuffer, dt, mask) => {
      // the scene pass draws into readBuffer, whichever of the two buffers that is this frame
      depthMat.uniforms.tDepth.value = readBuffer.depthTexture;
      depthMat.uniforms.cameraNear.value = (camera as THREE.PerspectiveCamera).near;
      depthMat.uniforms.cameraFar.value = (camera as THREE.PerspectiveCamera).far;
      r.setRenderTarget(depthRT);
      depthQuad.render(r);
      normalMat.uniforms.tDepth.value = depthRT.texture;
      normalMat.uniforms.cameraProjectionMatrixInverse.value.copy(
        (camera as THREE.PerspectiveCamera).projectionMatrixInverse,
      );
      r.setRenderTarget(normalRT);
      normalQuad.render(r);
      aoRender(r, writeBuffer, readBuffer, dt, mask);
      g.blendMaterial.uniforms.intensity.value = gtao!.blendIntensity;
      g.blendMaterial.uniforms.tDiffuse.value = g.pdRenderTarget.texture;
      g._renderPass(r, g.blendMaterial, readBuffer);
    };
    // AO is soft and edge-aware denoised, so it is computed at reduced resolution (the biggest single post cost on big
    // displays) and upsampled; ?aoscale=1 restores full resolution for comparison
    const aoScale = Math.min(
      1,
      Math.max(0.25, Number(new URLSearchParams(location.search).get('aoscale') ?? 0.5)),
    );
    const aoSetSize = gtao.setSize.bind(gtao);
    gtao.setSize = (w: number, h: number) => {
      const aw = Math.max(1, Math.round(w * aoScale));
      const ah = Math.max(1, Math.round(h * aoScale));
      aoSetSize(aw, ah);
      normalRT.setSize(aw, ah);
      depthRT.setSize(aw, ah);
    };
    composer.addPass(gtao);
  }
  const bloom = new UnrealBloomPass(size, 0.3, 0.7, 1.05);
  composer.addPass(bloom);
  const grade = new ShaderPass(gradeMaterial());
  const gradeRender = grade.render.bind(grade);
  grade.render = (r, writeBuffer, readBuffer, dt, mask) => {
    grade.uniforms.toneMappingExposure.value = r.toneMappingExposure;
    gradeRender(r, writeBuffer, readBuffer, dt, mask);
  };
  composer.addPass(grade);
  const smaa = new SMAAPass();
  composer.addPass(smaa);
  return {
    composer,
    bloom,
    grade,
    smaa,
    gtao,
    /** The materials of the full-screen passes, so their shaders can be compiled before the first frame. */
    shaders(): { material: THREE.Material; toScreen: boolean }[] {
      const found = new Set<THREE.Material>(aoShaders);
      for (const pass of composer.passes)
        for (const v of Object.values(pass as unknown as Record<string, unknown>))
          for (const m of Array.isArray(v) ? v : [(v as { material?: unknown })?.material ?? v])
            if ((m as THREE.Material)?.isMaterial) found.add(m as THREE.Material);
      // whichever pass comes last draws to the screen, which changes its shader: compile both ways
      return [...found].flatMap((material) => [
        { material, toScreen: false },
        { material, toScreen: true },
      ]);
    },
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
