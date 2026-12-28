import * as THREE from 'three';
import { ZONE_IDS } from '../sim/zone';
import { GLOBE_ZONES, zoneDirection } from './globe-zones';
import { getSettings } from '../settings';
import { frameLimiter } from '../render/framecap';

/**
 * The start menu's planet: a turning globe drawn behind the menu, off to the right. Each zone of the game is its own
 * part of the world, and each shows how far the saved world has restored it: 0 is dust, dry sea beds and a brown
 * haze; 1 is blue water, green land, white cloud and a blue sky rim. The Frost Spine starts as ice and thaws, the
 * Drowned City starts under water and drains. Zones not built yet stay dust. Fully procedural (no textures) so it costs nothing to download.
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
// three octaves are plenty for bending the borders
float fbm3(vec3 p){return 0.5*snoise(p)+0.25*snoise(p*2.03)+0.125*snoise(p*4.12);}
`;

const N = GLOBE_ZONES.length;
/** radians per second: a full turn in about 80 s, so every zone comes round while the player is on the menu */
const SPIN = 0.078;
const FROST = GLOBE_ZONES.findIndex((z) => z.id === 'frost');
const BASIN = GLOBE_ZONES.findIndex((z) => z.id === 'basin');
const DROWNED = GLOBE_ZONES.findIndex((z) => z.id === 'drowned');

/** Which zone a point of the planet belongs to, and how restored it is there. `p` is in the planet's own frame. */
const ZONE_GLSL = /* glsl */ `
uniform vec3 uZone[${N}]; uniform float uT[${N}];
// weights of the zones at a point: each zone takes the ground nearest its centre, with a short blend at borders
void zoneWeights(vec3 p, out float w[${N}]){
  float sum = 0.0;
  for(int i = 0; i < ${N}; i++){ w[i] = exp(38.0 * (dot(p, uZone[i]) - 1.0)) + 1e-12; sum += w[i]; }
  for(int i = 0; i < ${N}; i++) w[i] /= sum;
}
float zoneT(vec3 p){
  float w[${N}]; zoneWeights(p, w);
  float t = 0.0;
  for(int i = 0; i < ${N}; i++) t += w[i] * uT[i];
  return t;
}
`;

const surfaceFrag = /* glsl */ `
uniform vec3 uSun;
varying vec3 vP; varying vec3 vN; varying vec3 vView;
${NOISE}
${ZONE_GLSL}
void main(){
  vec3 p = normalize(vP);
  float e = fbm(p * 1.6 + vec3(3.1, 1.7, 0.4));            // elevation, about -0.8..0.8
  float detail = fbm3(p * 7.0 + 11.0) * 0.55 + 0.5;
  float wet = fbm3(p * 3.0 + 5.0) * 0.55 + 0.5;
  // ragged borders between the zones
  vec3 bend = vec3(fbm3(p * 2.3), fbm3(p * 2.3 + 7.1), fbm3(p * 2.3 + 13.7));
  vec3 q = normalize(p + bend * 0.2);
  float w[${N}]; zoneWeights(q, w);
  float t = 0.0;
  float first = 0.0; float second = 0.0;
  for(int i = 0; i < ${N}; i++){
    t += w[i] * uT[i];
    if(w[i] > first){ second = first; first = w[i]; } else if(w[i] > second){ second = w[i]; }
  }
  float frost = w[${FROST}];
  float basin = w[${BASIN}];

  // the order patches of ground come back to life in: each heals when the zone's restoration passes it
  float order = clamp(0.5 + fbm(p * 2.7 + 19.0) * 0.85 + e * 0.3 + (detail - 0.5) * 0.2, 0.0, 1.0);
  float reach = t * 1.18 - 0.09;
  float healed = 1.0 - smoothstep(reach - 0.07, reach + 0.07, order);

  // untouched dust: tan and rust, dark dry sea beds
  vec3 dust = mix(vec3(0.46, 0.29, 0.17), vec3(0.60, 0.40, 0.24), detail);
  vec3 rust = vec3(0.34, 0.19, 0.12);
  vec3 seabed = mix(vec3(0.20, 0.14, 0.11), vec3(0.30, 0.22, 0.16), detail);
  vec3 ruined = mix(dust, rust, smoothstep(0.15, 0.5, e));
  ruined = mix(seabed, ruined, smoothstep(-0.1, 0.06, e));
  // restored: greens, forests, uplands, peaks
  vec3 grass = mix(vec3(0.30, 0.45, 0.17), vec3(0.10, 0.28, 0.11), wet * wet);
  vec3 upland = mix(grass, vec3(0.45, 0.40, 0.30), smoothstep(0.3, 0.55, e));
  vec3 restored = mix(upland, vec3(0.55, 0.53, 0.50), smoothstep(0.5, 0.7, e));
  vec3 land = mix(ruined, restored, healed);

  // the seas fill back in as a zone heals
  float sea = mix(-0.55, 0.0, smoothstep(0.1, 0.8, t));
  float water = 1.0 - smoothstep(sea - 0.015, sea + 0.015, e);

  // the Dust Basin's lake: a dry bed at its heart that refills
  float bed = acos(clamp(dot(p, uZone[${BASIN}]), -1.0, 1.0)) + bend.x * 0.16 + (detail - 0.5) * 0.04;
  float lakeSize = 0.2 * smoothstep(0.12, 0.85, uT[${BASIN}]);
  vec3 crust = mix(vec3(0.50, 0.39, 0.27), vec3(0.64, 0.53, 0.39), detail);
  land = mix(land, crust, (1.0 - smoothstep(0.19, 0.22, bed)) * (1.0 - healed) * basin);
  water = max(water, (1.0 - smoothstep(lakeSize - 0.012, lakeSize + 0.012, bed))
    * step(0.001, lakeSize) * smoothstep(0.4, 0.6, basin));

  vec3 deep = vec3(0.02, 0.08, 0.20);
  vec3 shallow = vec3(0.06, 0.27, 0.40);
  vec3 ocean = mix(shallow, deep, smoothstep(0.0, 0.25, sea - e));
  ocean = mix(ocean, vec3(0.32, 0.30, 0.22), 1.0 - smoothstep(0.1, 0.5, t)); // murky early water
  vec3 col = mix(land, ocean, water);
  float shine = water * smoothstep(0.3, 0.8, t);

  // the Frost Spine: a frozen coast that thaws into tundra, dark pine and open sea, keeping snow on the heights
  if(frost > 0.005){
    float tf = uT[${FROST}];
    float melt = 1.0 - smoothstep(tf * 1.18 - 0.16, tf * 1.18 - 0.02, order);
    float crack = 1.0 - smoothstep(0.0, 0.06, abs(snoise(p * 13.0 + bend)));
    vec3 snow = mix(vec3(0.74, 0.81, 0.89), vec3(0.93, 0.95, 0.98), detail);
    vec3 rock = vec3(0.23, 0.26, 0.31);
    vec3 ice = mix(snow, rock, smoothstep(0.2, 0.42, e) * smoothstep(0.35, 0.6, fbm3(p * 9.0) * 0.55 + 0.5));
    vec3 seaIce = mix(vec3(0.52, 0.68, 0.80), vec3(0.70, 0.82, 0.90), detail);
    seaIce = mix(seaIce, vec3(0.17, 0.30, 0.45), crack * 0.7);
    float coast = 1.0 - smoothstep(-0.04, 0.0, e);
    vec3 frozen = mix(ice, seaIce, coast);
    vec3 tundra = mix(vec3(0.33, 0.36, 0.18), vec3(0.42, 0.33, 0.20), detail);
    tundra = mix(tundra, vec3(0.07, 0.19, 0.14), smoothstep(0.45, 0.65, wet));
    tundra = mix(tundra, snow, smoothstep(0.34, 0.5, e));
    vec3 cold = mix(vec3(0.05, 0.20, 0.34), vec3(0.02, 0.09, 0.22), smoothstep(0.0, 0.25, -e));
    vec3 thawed = mix(tundra, cold, coast);
    vec3 spine = mix(frozen, thawed, melt);
    col = mix(col, spine, frost);
    shine = mix(shine, coast * mix(0.35, 1.0, melt), frost);
  }

  // the Drowned City: a flooded coast with a city grid standing in it, which drains and greens
  float drowned = w[${DROWNED}];
  if(drowned > 0.005){
    float td = uT[${DROWNED}];
    vec3 c = uZone[${DROWNED}];
    vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), c));
    vec3 north = cross(c, east);
    vec2 uv = vec2(dot(p, east), dot(p, north)) * 31.0;
    float level = mix(0.17, -0.09, smoothstep(0.05, 0.8, td));
    float flood = 1.0 - smoothstep(level - 0.014, level + 0.014, e + (detail - 0.5) * 0.06);
    float back = 1.0 - smoothstep(td * 1.18 - 0.16, td * 1.18 - 0.02, order);
    vec3 silt = mix(vec3(0.27, 0.25, 0.17), vec3(0.40, 0.37, 0.26), detail);
    vec3 green = mix(vec3(0.27, 0.43, 0.18), vec3(0.10, 0.27, 0.13), wet * wet);
    vec3 ground = mix(silt, green, back);
    ground = mix(ground, vec3(0.52, 0.49, 0.42), smoothstep(0.45, 0.65, e));
    vec3 murk = mix(vec3(0.10, 0.17, 0.13), vec3(0.17, 0.25, 0.19), detail);
    vec3 clear = mix(vec3(0.05, 0.27, 0.38), vec3(0.02, 0.10, 0.22), smoothstep(0.0, 0.3, level - e));
    vec3 city = mix(ground, mix(murk, clear, smoothstep(0.2, 0.8, td)), flood);
    // blocks and towers, thickest at the old centre, standing clear of the water
    float town = 1.0 - smoothstep(4.5, 8.0, length(uv) + bend.x * 4.0);
    if(town > 0.0 && dot(p, c) > 0.0){
      vec2 cell = floor(uv), f = fract(uv);
      float r = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
      float r2 = fract(r * 41.7);
      float lot = step(0.18, f.x) * step(f.x, 0.5 + 0.34 * r2) * step(0.18, f.y) * step(f.y, 0.84 - 0.3 * r) * step(0.3, r);
      float street = 1.0 - step(0.14, f.x) * step(0.14, f.y);
      city = mix(city, vec3(0.30, 0.29, 0.26), street * town * (1.0 - flood) * 0.75);
      vec3 roof = r2 < 0.33 ? vec3(0.50, 0.24, 0.16) : r2 < 0.55 ? vec3(0.18, 0.38, 0.40) : r2 < 0.8 ? vec3(0.60, 0.53, 0.38) : vec3(0.42, 0.43, 0.45);
      roof = mix(mix(roof, vec3(0.3, 0.3, 0.26), 0.35), roof, td);
      city = mix(city, roof, lot * town);
      // long shadows from the tallest
      city *= 1.0 - 0.35 * step(0.82, r) * (1.0 - lot) * step(f.x, 0.3) * town;
    }
    // the sea wall on its western side
    float wall = smoothstep(0.32, 0.12, abs(uv.x + 8.4 + sin(uv.y * 0.42) * 0.7)) * (1.0 - smoothstep(5.8, 7.4, abs(uv.y))) * step(0.6, abs(uv.y + 1.5));
    city = mix(city, vec3(0.64, 0.61, 0.52), wall * step(0.0, dot(p, c)));
    col = mix(col, city, drowned);
    shine = mix(shine, flood * mix(0.3, 0.9, td), drowned);
  }

  // a thin line along the borders
  float edge = 1.0 - smoothstep(0.05, 0.3, (first - second) / (first + second));
  col = mix(col, vec3(1.0, 0.9, 0.7), edge * 0.2);

  // light
  vec3 n = normalize(vN);
  float ndl = dot(n, uSun);
  float day = smoothstep(-0.08, 0.55, ndl);
  vec3 h = normalize(uSun + normalize(vView));
  float spec = pow(max(dot(n, h), 0.0), 60.0) * shine * 0.6;
  // soft limb haze in the sky's colour
  float fres = pow(1.0 - max(dot(n, normalize(vView)), 0.0), 3.0);
  vec3 haze = mix(vec3(0.75, 0.48, 0.28), vec3(0.45, 0.65, 0.95), smoothstep(0.15, 0.85, t));
  col = col * (0.035 + day * 0.9) + spec * vec3(1.0, 0.95, 0.85) * day;
  col = mix(col, haze * day, fres * 0.6);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

const cloudFrag = /* glsl */ `
uniform vec3 uSun; uniform float uTime; uniform float uDrift;
varying vec3 vP; varying vec3 vN; varying vec3 vView;
${NOISE}
${ZONE_GLSL}
void main(){
  vec3 p = normalize(vP);
  // the clouds turn a little faster than the ground: find which zone is underneath
  float cs = cos(uDrift); float sn = sin(uDrift);
  float t = zoneT(vec3(cs * p.x + sn * p.z, p.y, -sn * p.x + cs * p.z));
  // ruined: thin brown streaks of dust; restored: white swirling weather
  vec3 q = p * vec3(2.2, 5.5, 2.2) + vec3(uTime * 0.01, 0.0, 0.0);
  float streak = fbm(q) * 0.5 + 0.5;
  float swirl = fbm(p * 2.6 + vec3(0.0, uTime * 0.006, 0.0) + fbm(p * 1.3) * 0.8) * 0.5 + 0.5;
  float k = smoothstep(0.2, 0.8, t);
  float c = mix(smoothstep(0.55, 0.85, streak) * 0.35, smoothstep(0.52, 0.78, swirl) * 0.66, k);
  vec3 colr = mix(vec3(0.70, 0.52, 0.36), vec3(1.0), k);
  float day = smoothstep(-0.1, 0.4, dot(normalize(vN), uSun));
  gl_FragColor = vec4(colr * (0.08 + day), c * (0.25 + day * 0.75));
  #include <colorspace_fragment>
}`;

const atmoFrag = /* glsl */ `
uniform vec3 uSun; uniform mat3 uToGround;
varying vec3 vN; varying vec3 vView; varying vec3 vP;
${ZONE_GLSL}
void main(){
  vec3 n = normalize(vN);
  // seen from behind (BackSide): bright just outside the limb, fading out into space
  float k = max(dot(-n, normalize(vView)), 0.0);
  float glow = pow(smoothstep(0.0, 0.42, k), 3.0);
  float lit = smoothstep(-0.35, 0.6, dot(n, uSun));
  // the rim takes the sky of the zones along that edge
  float t = zoneT(normalize(uToGround * n));
  vec3 c = mix(vec3(0.85, 0.52, 0.28), vec3(0.35, 0.62, 1.0), smoothstep(0.15, 0.85, t));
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

/** What one saved world looks like from space. */
export interface GlobeWorld {
  /** restoration (0..1) by zone id; a zone never visited is left out */
  zones: Partial<Record<string, number>>;
  /** shown under the planet, such as the world's name; empty hides it */
  caption: string;
}

export interface Globe {
  setWorld(world: GlobeWorld): void;
  dispose(): void;
}

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/** `facing` is the zone turned toward the player when the menu opens. */
export function createGlobe(parent: HTMLElement, world: GlobeWorld, facing = 'basin'): Globe {
  const canvas = document.createElement('canvas');
  canvas.className = 'rg-globe';
  parent.prepend(canvas);
  const labels = document.createElement('div');
  labels.className = 'rg-globe-labels';
  const caption = document.createElement('div');
  caption.className = 'rg-globe-cap';
  parent.append(labels, caption);
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  } catch {
    canvas.remove();
    labels.remove();
    caption.remove();
    return { setWorld() {}, dispose() {} };
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  cam.position.set(0, 0, 6.2);
  const sun = new THREE.Vector3(-0.6, 0.35, 0.72).normalize();
  const dirs = GLOBE_ZONES.map((z) => new THREE.Vector3(...zoneDirection(z)));
  const target = GLOBE_ZONES.map((z) => clamp01(world.zones[z.id] ?? 0));
  const uT = { value: [...target] };
  const uZone = { value: dirs };
  const uSun = { value: sun };
  const uTime = { value: 0 };
  const uDrift = { value: 0 };
  const uToGround = { value: new THREE.Matrix3() };
  const planet = new THREE.Group();
  // tipped toward the viewer a little, so the northern zones show
  planet.rotation.set(0.14, 0, 0.3);
  scene.add(planet);
  const surface = new THREE.Mesh(
    new THREE.SphereGeometry(1, 128, 96),
    new THREE.ShaderMaterial({
      uniforms: { uT, uZone, uSun },
      vertexShader: vert,
      fragmentShader: surfaceFrag,
    }),
  );
  const facingZone = GLOBE_ZONES.find((z) => z.id === facing) ?? GLOBE_ZONES[BASIN];
  // starts a touch short of the zone so it turns into view
  surface.rotation.y = (-facingZone.lon * Math.PI) / 180 - 0.2;
  const clouds = new THREE.Mesh(
    new THREE.SphereGeometry(1.012, 96, 64),
    new THREE.ShaderMaterial({
      uniforms: { uT, uZone, uSun, uTime, uDrift },
      vertexShader: vert,
      fragmentShader: cloudFrag,
      transparent: true,
      depthWrite: false,
    }),
  );
  clouds.rotation.y = surface.rotation.y;
  const atmo = new THREE.Mesh(
    new THREE.SphereGeometry(1.16, 96, 64),
    new THREE.ShaderMaterial({
      uniforms: { uT, uZone, uSun, uToGround },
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

  // one label pinned to each zone; it fades as the zone turns out of sight
  const pins = GLOBE_ZONES.map((z, i) => {
    const pin = document.createElement('div');
    pin.className = 'rg-globe-pin';
    const name = document.createElement('b');
    name.textContent = z.name;
    const status = document.createElement('small');
    pin.append(name, status);
    labels.append(pin);
    return { pin, status, dir: dirs[i] };
  });
  const describe = (w: GlobeWorld) => {
    const built: readonly string[] = ZONE_IDS;
    GLOBE_ZONES.forEach((z, i) => {
      const t = w.zones[z.id];
      target[i] = clamp01(t ?? 0);
      const { pin, status } = pins[i];
      status.textContent = !built.includes(z.id)
        ? 'Uncharted'
        : t === undefined
          ? 'Not yet visited'
          : `${Math.round(target[i] * 100)}% restored`;
      pin.classList.toggle('dim', !built.includes(z.id) || t === undefined);
    });
    caption.textContent = w.caption;
    caption.style.display = w.caption ? 'block' : 'none';
  };
  describe(world);

  const at = new THREE.Vector3();
  const out = new THREE.Vector3();
  const toEye = new THREE.Vector3();
  let width = 1;
  let height = 1;
  const placePins = () => {
    for (const { pin, dir } of pins) {
      at.copy(dir).applyMatrix4(surface.matrixWorld);
      out.copy(at).sub(planet.position).normalize();
      const front = out.dot(toEye.copy(cam.position).sub(at).normalize());
      const seen = THREE.MathUtils.smoothstep(front, 0.2, 0.5);
      at.project(cam);
      pin.style.opacity = seen.toFixed(2);
      pin.style.transform = `translate(${((at.x + 1) / 2) * width}px, ${((1 - at.y) / 2) * height}px)`;
    }
  };

  let raf = 0;
  let last = performance.now();
  const resize = () => {
    width = parent.clientWidth || innerWidth;
    height = parent.clientHeight || innerHeight;
    renderer.setSize(width, height, false);
    cam.aspect = width / height;
    // the globe sits in the right part of the screen, the menu card on the left
    const wide = width > height * 1.1;
    planet.position.x = atmo.position.x = wide ? 1.15 * Math.min(1.5, width / height / 1.3) : 0;
    planet.position.y = atmo.position.y = wide ? 0 : 0.9;
    cam.updateProjectionMatrix();
  };
  resize();
  addEventListener('resize', resize);
  const turn = new THREE.Matrix4();
  const due = frameLimiter();
  const tick = (now: number) => {
    raf = requestAnimationFrame(tick);
    if (!due(now, getSettings().fpsCap)) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    for (let i = 0; i < target.length; i++) uT.value[i] += (target[i] - uT.value[i]) * Math.min(1, dt * 3);
    uTime.value += dt;
    surface.rotation.y += dt * SPIN;
    clouds.rotation.y += dt * SPIN * 1.2;
    uDrift.value = clouds.rotation.y - surface.rotation.y;
    scene.updateMatrixWorld();
    uToGround.value.setFromMatrix4(turn.extractRotation(surface.matrixWorld)).transpose();
    placePins();
    renderer.render(scene, cam);
  };
  raf = requestAnimationFrame(tick);

  return {
    setWorld: describe,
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
      labels.remove();
      caption.remove();
    },
  };
}
