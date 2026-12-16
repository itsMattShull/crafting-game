import * as THREE from 'three';

/**
 * The start menu's planet: a slowly turning globe drawn behind the menu, off to the right, showing how far the
 * player's world has been restored (0 = dust, dry sea beds and a brown haze; 1 = blue oceans, green land, white
 * cloud and a blue sky rim). Fully procedural (no textures) so it costs nothing to download.
 */
const NOISE = /* glsl */ `
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0);const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy));vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz);vec3 l=1.0-g;vec3 i1=min(g.xyz,l.zxy);vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx;vec3 x2=x0-i2+C.yyy;vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857;vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z);vec4 x_=floor(j*ns.z);vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy;vec4 y=y_*ns.x+ns.yyyy;vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy);vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0;vec4 s1=floor(b1)*2.0+1.0;vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x);vec3 p1=vec3(a0.zw,h.y);vec3 p2=vec3(a1.xy,h.z);vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0);m=m*m;
  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}
float fbm(vec3 p){float a=0.5;float s=0.0;for(int i=0;i<6;i++){s+=a*snoise(p);p*=2.03;a*=0.5;}return s;}
`;

const surfaceFrag = /* glsl */ `
uniform float uT; uniform vec3 uSun;
varying vec3 vP; varying vec3 vN; varying vec3 vView;
${NOISE}
void main(){
  vec3 p = normalize(vP);
  float e = fbm(p * 1.6 + vec3(3.1, 1.7, 0.4));            // elevation, about -0.8..0.8
  float detail = fbm(p * 7.0 + 11.0) * 0.5 + 0.5;
  float lat = abs(p.y);
  // the sea fills back in as the world heals
  float sea = mix(-0.55, 0.04, smoothstep(0.05, 0.75, uT));
  float water = 1.0 - smoothstep(sea - 0.015, sea + 0.015, e);
  // ruined palette: dust, rust highlands, dark dry sea beds
  vec3 dust = mix(vec3(0.46, 0.29, 0.17), vec3(0.60, 0.40, 0.24), detail);
  vec3 rust = vec3(0.34, 0.19, 0.12);
  vec3 seabed = mix(vec3(0.20, 0.14, 0.11), vec3(0.30, 0.22, 0.16), detail);
  vec3 ruined = mix(dust, rust, smoothstep(0.15, 0.5, e));
  ruined = mix(seabed, ruined, smoothstep(-0.1, 0.06, e));
  // restored palette: greens, forests, uplands, snow
  float wet = fbm(p * 3.0 + 5.0) * 0.5 + 0.5;
  vec3 grass = mix(vec3(0.30, 0.45, 0.17), vec3(0.10, 0.28, 0.11), wet * wet);
  vec3 upland = mix(grass, vec3(0.45, 0.40, 0.30), smoothstep(0.3, 0.55, e));
  vec3 rock = mix(upland, vec3(0.55, 0.53, 0.50), smoothstep(0.5, 0.7, e));
  vec3 restored = mix(rock, vec3(0.92, 0.95, 0.97), smoothstep(0.78, 0.9, lat + e * 0.15));
  // green spreads out patchily from the lowlands as restoration climbs
  float spread = smoothstep(uT * 1.25 - 0.25, uT * 1.25 - 0.05, (e + 0.6) * 0.7 + (1.0 - wet) * 0.35);
  vec3 land = mix(restored, ruined, spread);
  // ice caps come back with the climate
  land = mix(land, vec3(0.9, 0.93, 0.95), smoothstep(0.86, 0.95, lat) * smoothstep(0.25, 0.8, uT));
  vec3 deep = vec3(0.02, 0.08, 0.20);
  vec3 shallow = vec3(0.06, 0.27, 0.40);
  vec3 ocean = mix(shallow, deep, smoothstep(0.0, 0.25, sea - e));
  ocean = mix(ocean, vec3(0.32, 0.30, 0.22), 1.0 - smoothstep(0.1, 0.5, uT)); // murky early water
  vec3 col = mix(land, ocean, water);
  // light
  vec3 n = normalize(vN);
  float ndl = dot(n, uSun);
  float day = smoothstep(-0.08, 0.55, ndl);
  vec3 h = normalize(uSun + normalize(vView));
  float spec = pow(max(dot(n, h), 0.0), 60.0) * water * 0.6 * smoothstep(0.3, 0.8, uT);
  // soft limb haze in the sky's colour
  float fres = pow(1.0 - max(dot(n, normalize(vView)), 0.0), 3.0);
  vec3 haze = mix(vec3(0.75, 0.48, 0.28), vec3(0.45, 0.65, 0.95), smoothstep(0.15, 0.85, uT));
  col = col * (0.02 + day * 0.9) + spec * vec3(1.0, 0.95, 0.85) * day;
  col = mix(col, haze * day, fres * 0.6);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

const cloudFrag = /* glsl */ `
uniform float uT; uniform vec3 uSun; uniform float uTime;
varying vec3 vP; varying vec3 vN; varying vec3 vView;
${NOISE}
void main(){
  vec3 p = normalize(vP);
  // ruined: thin brown streaks of dust; restored: white swirling weather
  vec3 q = p * vec3(2.2, 5.5, 2.2) + vec3(uTime * 0.01, 0.0, 0.0);
  float streak = fbm(q) * 0.5 + 0.5;
  float swirl = fbm(p * 2.6 + vec3(0.0, uTime * 0.006, 0.0) + fbm(p * 1.3) * 0.8) * 0.5 + 0.5;
  float c = mix(smoothstep(0.55, 0.85, streak) * 0.35, smoothstep(0.5, 0.75, swirl) * 0.9, smoothstep(0.2, 0.8, uT));
  vec3 colr = mix(vec3(0.70, 0.52, 0.36), vec3(1.0), smoothstep(0.2, 0.8, uT));
  float day = smoothstep(-0.1, 0.4, dot(normalize(vN), uSun));
  gl_FragColor = vec4(colr * (0.08 + day), c * (0.25 + day * 0.75));
  #include <colorspace_fragment>
}`;

const atmoFrag = /* glsl */ `
uniform float uT; uniform vec3 uSun;
varying vec3 vN; varying vec3 vView; varying vec3 vP;
void main(){
  vec3 n = normalize(vN);
  // seen from behind (BackSide): bright just outside the limb, fading out into space
  float k = max(dot(-n, normalize(vView)), 0.0);
  float glow = pow(smoothstep(0.0, 0.42, k), 3.0) * (1.0 - smoothstep(0.42, 0.5, k) * 0.0);
  float lit = smoothstep(-0.35, 0.6, dot(n, uSun));
  vec3 c = mix(vec3(0.85, 0.52, 0.28), vec3(0.35, 0.62, 1.0), smoothstep(0.15, 0.85, uT));
  gl_FragColor = vec4(c * lit, glow * lit * 0.8);
  #include <colorspace_fragment>
}`;

const vert = /* glsl */ `
varying vec3 vP; varying vec3 vN; varying vec3 vView;
void main(){
  vP = position;
  vN = normalize(mat3(modelMatrix) * normal);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vView = cameraPosition - wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

export interface Globe {
  setRestoration(t: number, label?: string): void;
  dispose(): void;
}

export function createGlobe(parent: HTMLElement, restoration: number): Globe {
  const canvas = document.createElement('canvas');
  canvas.className = 'rg-globe';
  parent.prepend(canvas);
  const caption = document.createElement('div');
  caption.className = 'rg-globe-cap';
  parent.append(caption);
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  } catch {
    canvas.remove();
    return { setRestoration() {}, dispose() {} };
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  cam.position.set(0, 0, 6.2);
  const sun = new THREE.Vector3(-0.75, 0.35, 0.6).normalize();
  const uT = { value: restoration };
  const uSun = { value: sun };
  const uTime = { value: 0 };
  const planet = new THREE.Group();
  planet.rotation.z = 0.36;
  scene.add(planet);
  const surface = new THREE.Mesh(
    new THREE.SphereGeometry(1, 128, 96),
    new THREE.ShaderMaterial({ uniforms: { uT, uSun }, vertexShader: vert, fragmentShader: surfaceFrag }),
  );
  const clouds = new THREE.Mesh(
    new THREE.SphereGeometry(1.012, 96, 64),
    new THREE.ShaderMaterial({
      uniforms: { uT, uSun, uTime },
      vertexShader: vert,
      fragmentShader: cloudFrag,
      transparent: true,
      depthWrite: false,
    }),
  );
  const atmo = new THREE.Mesh(
    new THREE.SphereGeometry(1.16, 96, 64),
    new THREE.ShaderMaterial({
      uniforms: { uT, uSun },
      vertexShader: vert,
      fragmentShader: atmoFrag,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
    }),
  );
  planet.add(surface, clouds);
  scene.add(atmo);
  // a quiet star field behind it
  {
    const n = 900;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const z = Math.random() * 2 - 1;
      const r = 30;
      pos.set(
        [
          Math.cos(a) * Math.sqrt(1 - z * z) * r,
          Math.sin(a) * Math.sqrt(1 - z * z) * r,
          -Math.abs(z) * r - 5,
        ],
        i * 3,
      );
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    scene.add(
      new THREE.Points(
        g,
        new THREE.PointsMaterial({
          color: 0xfff4e0,
          size: 0.07,
          transparent: true,
          opacity: 0.7,
          sizeAttenuation: true,
        }),
      ),
    );
  }

  let target = restoration;
  let raf = 0;
  let last = performance.now();
  const resize = () => {
    const w = parent.clientWidth || innerWidth;
    const h = parent.clientHeight || innerHeight;
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    // the globe sits in the right part of the screen, the menu card on the left
    const off = w > h * 1.1 ? 1.15 * Math.min(1.5, w / h / 1.3) : 0;
    planet.position.x = atmo.position.x = off;
    planet.position.y = atmo.position.y = w > h * 1.1 ? 0 : 0.9;
    cam.updateProjectionMatrix();
  };
  resize();
  addEventListener('resize', resize);
  const tick = (now: number) => {
    raf = requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    uT.value += (target - uT.value) * Math.min(1, dt * 3);
    uTime.value += dt;
    surface.rotation.y += dt * 0.05;
    clouds.rotation.y += dt * 0.065;
    renderer.render(scene, cam);
  };
  raf = requestAnimationFrame(tick);

  const api: Globe = {
    setRestoration(t, label) {
      target = Math.min(1, Math.max(0, t));
      caption.textContent = label ?? '';
      caption.style.display = label ? 'block' : 'none';
    },
    dispose() {
      cancelAnimationFrame(raf);
      removeEventListener('resize', resize);
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        (m.material as THREE.Material | undefined)?.dispose?.();
      });
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      caption.remove();
    },
  };
  return api;
}
