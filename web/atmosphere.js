// The town at war: a smoky sky with moving clouds, smoke columns from fires far away, a burning car
// and small grass fires in town (main.js adds burning houses, ruins and burnt trees with addFire),
// embers in the air, far explosions and a jet now and then:
//   WarSky      a sphere around the camera drawn with its own shader: a gradient from the hazy
//               horizon (the `sky` Color, which is also the fog colour, so the town fades into it)
//               to a dark smoky top, and clouds from fractal value noise (fbm) seen on a plane
//               high above (direction / height), drifting with the wind. A far explosion lights
//               the clouds near the horizon in its direction for a moment.
//   Smoke       one THREE.Points per fire: particles rise, grow, turn and fade, with flames at the
//               bottom that flicker. The sprites come from texture atlases (2 x 2 tiles of the
//               Kenney Particle Pack, CC0): each particle picks a tile and an angle, and the
//               fragment shader rotates gl_PointCoord and maps it into that tile.
//   Embers      small orange sparks drifting up around the player.
//   Sounds      the burning car crackles (a loop, louder and panned by where it is from the
//               player), far explosions rumble after their flash, a jet passes over now and then.
// Indoors (the shelter rooms) none of this is drawn: main.js calls setIndoor.
// The nuclear stage changes the same `sky` Color (nuclear.js setDusk), and the dome follows it.
import * as THREE from 'three';

const R = 280;                                     // dome radius (camera far = 300)
const ZENITH = new THREE.Color('#3f4048');          // smoke-dark top of the sky
// fires far outside the town (x, z, how big): their smoke columns stand on the horizon
const FAR_FIRES = [[-95, -80, 1.6], [70, -110, 2.0], [120, 30, 1.3], [-120, 60, 1.5], [20, 120, 1.2]];
const CAR_FIRE = [-26, -32];                         // the sedan on the road south-west of the plaza (scene.json)
// small grass fires on the lawns (x, z, how big), each on a black burn mark
const GRASS_FIRES = [[-13.5, 8.5, 0.6], [15.8, -2.2, 0.55], [-9.8, 12.2, 0.45], [12.5, 12.0, 0.5], [-43.5, -31.0, 0.65],
                     [24.5, -31.2, 0.55], [45.8, 31.2, 0.65], [-25.0, 31.5, 0.55], [3.0, 31.0, 0.45]];
const BOOM_EVERY = [7, 16];                          // s between far explosions (random in this range)
const JET_EVERY = [16, 30];                          // s between jets passing over
const TEX = '../assets/textures/particles/';

// ------------------------------------------------------------ sky dome
const skyVert = /* glsl */`
  varying vec3 vDir;
  void main() {
    vDir = normalize((modelMatrix * vec4(position, 1.0)).xyz - cameraPosition);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
const skyFrag = /* glsl */`
  uniform vec3 uHorizon, uZenith, uSunDir, uFlashDir;
  uniform float uTime, uFlash, uPeace;
  varying vec3 vDir;
  // value noise: random values on the integer grid, smoothly interpolated
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  // fractal Brownian motion: 5 octaves, each twice as fine and half as strong
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
    return v;
  }
  void main() {
    vec3 d = normalize(vDir);
    float h = max(d.y, 0.0);
    vec3 col = mix(uHorizon, uZenith, pow(h, 0.55));
    // a dim, reddish sun behind the smoke
    float s = max(dot(d, uSunDir), 0.0);
    col += vec3(1.0, 0.55, 0.3) * (pow(s, 300.0) * 0.9 + pow(s, 12.0) * 0.18);
    // clouds on a plane above: the direction is stretched by 1 / height, so they shrink to the horizon
    vec2 uv = d.xz / (d.y + 0.12) * 1.6 + vec2(uTime * 0.012, uTime * 0.004);
    float n = fbm(uv) * 0.7 + fbm(uv * 2.7 - vec2(uTime * 0.02, 0.0)) * 0.3;
    float cloud = smoothstep(0.42, 0.78, n) * smoothstep(0.0, 0.18, d.y);
    vec3 cloudCol = mix(vec3(0.22, 0.21, 0.22), uHorizon * 0.95, 0.35 + 0.4 * n);
    // 경보해제 (celebrate.js): white clouds, fewer of them, a blue top
    cloudCol = mix(cloudCol, vec3(0.97, 0.98, 1.0), uPeace);
    cloud *= 1.0 - 0.45 * uPeace;
    col = mix(col, mix(uHorizon, vec3(0.36, 0.58, 0.88), pow(h, 0.6)), uPeace);
    // far explosion: the clouds and the haze in its direction glow orange for a moment
    float toward = pow(max(dot(normalize(vec3(d.x, 0.0, d.z)), uFlashDir), 0.0), 6.0);
    float low = 1.0 - smoothstep(0.0, 0.45, d.y);
    vec3 glow = vec3(1.0, 0.45, 0.15) * uFlash * toward * low;
    col = mix(col, cloudCol, cloud * 0.85) + glow * (0.6 + cloud);
    // below the horizon: the haze colour (the ground plane ends at 80 m)
    if (d.y < 0.0) col = uHorizon;
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// ------------------------------------------------------------ smoke and fire particles
const pointVert = /* glsl */`
  attribute float aSize, aAlpha, aTile, aRot;
  attribute vec3 aColor;
  uniform float uScale;
  varying float vAlpha, vTile, vRot;
  varying vec3 vColor;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uScale / -mv.z;           // size in metres -> pixels at this distance
    gl_Position = projectionMatrix * mv;
    vAlpha = aAlpha; vColor = aColor; vTile = aTile; vRot = aRot;
  }`;
const pointFrag = /* glsl */`
  uniform sampler2D uMap;
  uniform float uAtlas;                              // 1 = the map is a 2 x 2 atlas, 0 = one picture
  varying float vAlpha, vTile, vRot;
  varying vec3 vColor;
  void main() {
    // turn the sprite by vRot around its centre; corners that leave the square are cut
    vec2 p = gl_PointCoord - 0.5;
    float c = cos(vRot), s = sin(vRot);
    p = vec2(c * p.x - s * p.y, s * p.x + c * p.y) + 0.5;
    if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) discard;
    vec2 uv = p;
    if (uAtlas > 0.5) {                              // tile 0 1 / 2 3 of the atlas (image rows go down)
      vec2 cell = vec2(mod(vTile, 2.0), floor(vTile / 2.0));
      uv = (vec2(p.x, 1.0 - p.y) * 0.998 + 0.001 + cell) * 0.5;
      uv.y = 1.0 - uv.y;
    }
    float a = texture2D(uMap, uv).a * vAlpha;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor, a);
    #include <colorspace_fragment>
  }`;

export class Particles {
  // n particles; blending: THREE.NormalBlending (smoke) or AdditiveBlending (fire, embers)
  // map: a 2 x 2 atlas (atlas = true; each particle's tile 0..3) or one picture
  constructor(n, map, blending, atlas = false) {
    this.n = n;
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 3);
    this.size = new Float32Array(n);
    this.alpha = new Float32Array(n);
    this.color = new Float32Array(n * 3);
    this.tile = new Float32Array(n).map(() => Math.floor(Math.random() * 4));
    this.rot = new Float32Array(n).map(() => Math.random() * Math.PI * 2);
    this.spin = new Float32Array(n).map(() => (Math.random() - 0.5) * 0.8);   // rad/s
    geo.setAttribute('aTile', new THREE.BufferAttribute(this.tile, 1));
    geo.setAttribute('aRot', new THREE.BufferAttribute(this.rot, 1));
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.color, 3));
    this.uniforms = { uMap: { value: map }, uScale: { value: 600 }, uAtlas: { value: atlas ? 1 : 0 } };
    this.points = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: pointVert, fragmentShader: pointFrag,
      transparent: true, depthWrite: false, blending }));
    this.points.frustumCulled = false;
    this.age = new Float32Array(n);
    this.life = new Float32Array(n);
  }
  commit() {
    const a = this.points.geometry.attributes;
    for (const k of ['position', 'aSize', 'aAlpha', 'aColor', 'aRot', 'aTile']) a[k].needsUpdate = true;
  }
}

// one smoke column (and its fire glow) at (x, z); k = how big. maps = { smoke, fire } atlases
class Fire {
  // near fires (in town) stand on y0: the car's bonnet, a roof, the grass
  constructor(x, z, k, maps, { smoke = 60, height = 60, near = false, y0 = 0.6, flames = 40 } = {}) {
    this.x = x; this.z = z; this.k = k; this.height = height * k; this.y0 = y0;
    this.fade = 1;                                  // 경보해제: the fires go out (Atmosphere.setPeace)
    this.smoke = new Particles(smoke, maps.smoke, THREE.NormalBlending, true);
    this.fire = new Particles(near ? flames : 8, maps.fire, THREE.AdditiveBlending, true);
    // flames: tiles 0-2 of the fire atlas (tile 3 is a spark), nearly upright
    for (let i = 0; i < this.fire.n; i++) { this.fire.tile[i] = i % 3; this.fire.rot[i] = (Math.random() - 0.5) * 0.5; }
    this.near = near;
    this.group = new THREE.Group();
    this.group.add(this.smoke.points, this.fire.points);
    for (let i = 0; i < smoke; i++) { this.smoke.life[i] = 1; this.smoke.age[i] = Math.random(); this.place(i, true); }
    for (let i = 0; i < this.fire.n; i++) { this.fire.life[i] = 1; this.fire.age[i] = Math.random(); }
  }
  // a smoke puff starts again at the bottom
  place(i, spread = false) {
    this.smoke.seed ??= new Float32Array(this.smoke.n * 2);
    this.smoke.seed[i * 2] = (Math.random() - 0.5) * 2;
    this.smoke.seed[i * 2 + 1] = (Math.random() - 0.5) * 2;
    if (!spread) this.smoke.age[i] = 0;
  }
  update(dt, t, wind) {
    const s = this.smoke, k = this.k, H = this.height;
    const rise = this.near ? 0.12 : 0.05;               // fraction of the life per second
    for (let i = 0; i < s.n; i++) {
      s.age[i] += dt * rise * (0.7 + 0.3 * ((i * 7) % 5) / 5);
      if (s.age[i] >= 1) this.place(i);
      const a = s.age[i];
      const y = a * H;
      // the wind bends the column more the higher it goes; puffs spread out as they rise
      const sx = s.seed[i * 2], sz = s.seed[i * 2 + 1];
      s.pos[i * 3] = this.x + wind[0] * y * 0.5 + sx * (0.4 + a * H * 0.12);
      s.pos[i * 3 + 1] = y + (this.near ? this.y0 + 1.2 * k : 0);
      s.pos[i * 3 + 2] = this.z + wind[1] * y * 0.5 + sz * (0.4 + a * H * 0.12);
      s.size[i] = (this.near ? 1.2 : 9) * k * (0.6 + a * 3.2);
      s.alpha[i] = Math.min(1, a * 8) * (1 - a * a) * (this.near ? 0.75 : 0.95) * this.fade;
      s.rot[i] += s.spin[i] * dt;                       // puffs turn slowly as they rise
      const dark = 0.08 + a * 0.2;                      // black at the bottom, grey up high
      s.color.set([dark, dark * 0.95, dark * 0.92], i * 3);
    }
    s.commit();
    const f = this.fire;
    for (let i = 0; i < f.n; i++) {
      f.age[i] += dt * (this.near ? 1.6 : 0.9);
      if (f.age[i] >= 1) f.age[i] -= 1;
      const a = f.age[i], ang = i * 2.4;
      const r = (this.near ? 0.9 : 2.5) * k * (1 - a);
      f.pos[i * 3] = this.x + Math.cos(ang) * r;
      f.pos[i * 3 + 1] = (this.near ? this.y0 + k * (0.1 + a * 2.2) : a * 6 * k);
      f.pos[i * 3 + 2] = this.z + Math.sin(ang) * r;
      f.size[i] = (this.near ? 2.2 : 8) * k * (1 - a * 0.6) * (0.85 + 0.3 * Math.sin(t * 17 + i * 3));
      f.alpha[i] = (1 - a) * (this.near ? 0.9 * Math.min(1, 0.45 + 0.55 * k) : 0.55) * this.fade;   // small fires: fewer, fainter flames (no white blob)
      f.color.set([1.0, 0.25 + (this.near ? 0.35 : 0.15) * (1 - a), 0.05], i * 3);
    }
    f.commit();
  }
}

// ------------------------------------------------------------ chemical gas on the streets (화생방경보)
// big smoke puffs over the whole town, a sickly yellow-green grey, drifting with the wind and
// slowly turning, in two layers: a thick one on the ground and a thinner one up to rooftop
// height. They belong to the town (they do not follow the player) and fade in and out with setGas
const GAS_AREA = [-62, -40, 62, 40];                 // x0, z0, x1, z1: the town
class GroundGas {
  constructor(map, n = 900) {
    this.p = new Particles(n, map, THREE.NormalBlending, true);
    this.level = 0;                                  // 0 = none .. 1 = full
    this.want = 0;
    const [x0, z0, x1, z1] = GAS_AREA;
    this.home = new Float32Array(n * 2);
    this.peak = new Float32Array(n);                 // how dense each puff is at most
    for (let i = 0; i < n; i++) {
      const high = i % 3 === 2;                      // every third puff floats higher
      this.home[i * 2] = x0 + Math.random() * (x1 - x0);
      this.home[i * 2 + 1] = z0 + Math.random() * (z1 - z0);
      this.p.pos[i * 3 + 1] = high ? 2.2 + Math.random() * 3.5 : 0.2 + Math.random() * 1.6;
      this.p.size[i] = high ? 9 + Math.random() * 9 : 7 + Math.random() * 8;
      this.peak[i] = high ? 0.6 : 0.92;
      const g = 0.5 + Math.random() * 0.14;
      this.p.color.set([g * 0.92, g, g * 0.38], i * 3);
      this.p.age[i] = Math.random() * 100;
    }
    this.p.points.visible = false;
  }
  update(dt, wind) {
    this.level += Math.sign(this.want - this.level) * Math.min(Math.abs(this.want - this.level), dt / 2.5);
    this.p.points.visible = this.level > 0.001;
    if (!this.p.points.visible) return;
    const [x0, z0, x1, z1] = GAS_AREA, w = x1 - x0, d = z1 - z0;
    for (let i = 0; i < this.p.n; i++) {
      this.p.age[i] += dt;
      const t = this.p.age[i];
      // drift with the wind, wrapping around the town
      const x = x0 + ((((this.home[i * 2] - x0) + t * wind[0] * 1.5) % w) + w) % w;
      const z = z0 + ((((this.home[i * 2 + 1] - z0) + t * wind[1] * 1.5) % d) + d) % d;
      this.p.pos[i * 3] = x + Math.sin(t * 0.3 + i) * 1.2;
      this.p.pos[i * 3 + 2] = z + Math.cos(t * 0.27 + i * 1.7) * 1.2;
      this.p.rot[i] += this.p.spin[i] * dt * 0.3;
      // thinner near the wrap-around edges so puffs do not pop in
      const edge = Math.min(x - x0, x1 - x, z - z0, z1 - z) / 6;
      this.p.alpha[i] = this.level * this.peak[i] * Math.min(1, edge) * (0.8 + 0.2 * Math.sin(t * 0.5 + i));
    }
    this.p.commit();
  }
}

// 화생방경보 in the underground shelter: the gas is heavier than air and creeps down the stairs.
// Low yellow puffs start at the stair foot (inlet) and spread over the floor during the first
// SEEP_TIME seconds, staying thin (the player is told to put on the 방독면 and get out). Not part of
// Atmosphere.root, which is hidden indoors
const SEEP_TIME = 35;
export class SeepGas {
  constructor(scene, map, room, inlet, n = 160) {
    this.p = new Particles(n, map, THREE.NormalBlending, true);
    this.inlet = inlet;
    this.t = 0;
    this.on = false;
    this.level = 0;
    this.home = new Float32Array(n * 2);
    const [cx, cz] = room.center, [w, d] = room.size;
    for (let i = 0; i < n; i++) {
      this.home[i * 2] = cx + (Math.random() - 0.5) * (w - 1.5);
      this.home[i * 2 + 1] = cz + (Math.random() - 0.5) * (d - 1.5);
      this.p.pos[i * 3 + 1] = 0.15 + Math.random() * Math.random() * 1.6;   // mostly near the floor
      this.p.size[i] = 2.2 + Math.random() * 2.8;
      const g = 0.55 + Math.random() * 0.12;
      this.p.color.set([g * 0.92, g, g * 0.38], i * 3);
      this.p.age[i] = Math.random() * 100;
      this.p.life[i] = Math.random();                // how far from the inlet this puff gets (0 = first)
    }
    this.p.points.visible = false;
    scene.add(this.p.points);
  }
  start(on) { this.on = on; if (on) { this.t = 0; this.level = 0; } }
  update(dt) {
    this.level += Math.sign((this.on ? 1 : 0) - this.level) * Math.min(Math.abs((this.on ? 1 : 0) - this.level), dt / (this.on ? 6 : 2));
    this.p.points.visible = this.level > 0.001;
    if (!this.p.points.visible) return;
    if (this.on) this.t += dt;
    const spread = Math.min(1, this.t / SEEP_TIME);
    const [ix, iz] = this.inlet;
    for (let i = 0; i < this.p.n; i++) {
      this.p.age[i] += dt;
      const t = this.p.age[i];
      // a puff leaves the inlet once the spread passes its turn, then slides toward its spot
      const k = THREE.MathUtils.clamp((spread * 1.3 - this.p.life[i] * 0.9) * 2, 0, 1);
      const e = k * k * (3 - 2 * k);
      this.p.pos[i * 3] = ix + (this.home[i * 2] - ix) * e + Math.sin(t * 0.25 + i) * 0.5;
      this.p.pos[i * 3 + 2] = iz + (this.home[i * 2 + 1] - iz) * e + Math.cos(t * 0.21 + i * 1.7) * 0.5;
      this.p.rot[i] += this.p.spin[i] * dt * 0.25;
      this.p.alpha[i] = this.level * (k > 0 ? 0.42 : 0) * (0.75 + 0.25 * Math.sin(t * 0.6 + i));
    }
    this.p.commit();
  }
}

// ------------------------------------------------------------ everything together
export class Atmosphere {
  // sky = the town's background / fog Color (shared with nuclear.js), sunDir = direction the sun
  // shines (main.js), audio = alerts.js AlertAudio for the far explosions (M mutes it)
  constructor(scene, { sky, sunDir, audio = null, carPos = CAR_FIRE }) {
    this.audio = audio;
    this.t = 0;
    this.wind = [0.35, 0.12];
    this.root = new THREE.Group();
    this.root.name = 'atmosphere';
    scene.add(this.root);

    this.sky = new THREE.Mesh(new THREE.SphereGeometry(R, 48, 24), new THREE.ShaderMaterial({
      uniforms: {
        uHorizon: { value: sky }, uZenith: { value: ZENITH },
        uSunDir: { value: sunDir.clone().negate().normalize() },
        uFlashDir: { value: new THREE.Vector3(1, 0, 0) }, uFlash: { value: 0 }, uTime: { value: 0 }, uPeace: { value: 0 },
      },
      vertexShader: skyVert, fragmentShader: skyFrag, side: THREE.BackSide, depthWrite: false, fog: false }));
    this.sky.renderOrder = -10;                         // first, behind everything
    this.sky.frustumCulled = false;
    this.root.add(this.sky);

    const load = (f) => { const t = new THREE.TextureLoader().load(TEX + f); t.colorSpace = THREE.SRGBColorSpace; return t; };
    const maps = { smoke: load('smoke_atlas.png'), fire: load('fire_atlas.png') };
    this.fires = FAR_FIRES.map(([x, z, k]) => new Fire(x, z, k, maps));
    this.fires.push(new Fire(carPos[0], carPos[1], 1, maps, { smoke: 50, height: 9, near: true }));
    // a burn mark on the road under the car (Kenney scorch_02), just above the asphalt
    const scorch = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.MeshBasicMaterial({
      map: load('scorch.png'), color: 0x000000, transparent: true, opacity: 0.85, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2 }));
    scorch.rotation.x = -Math.PI / 2;
    scorch.position.set(carPos[0], 0.03, carPos[1]);
    this.root.add(scorch);
    this.maps = maps;
    this.scorchMap = scorch.material.map;
    this.near = [new THREE.Vector3(carPos[0], 1, carPos[1])];   // where fires crackle (the loudest one is heard)
    for (const [x, z, k] of GRASS_FIRES) this.addFire(x, z, 0, k, { smoke: 18, height: 7, scorch: 5 * k + 1.5 });
    for (const f of this.fires) this.root.add(f.group);
    // the burning car lights the road around it (a light that is always there: no shader rebuilds)
    this.carLight = new THREE.PointLight(0xff7a2a, 6, 12, 1.6);
    this.carLight.position.set(carPos[0], 1.2, carPos[1]);
    this.carLight.userData.base = 5;
    this.root.add(this.carLight);
    this.lights = [this.carLight];

    this.gas = new GroundGas(maps.smoke);
    this.root.add(this.gas.p.points);

    this.embers = new Particles(120, maps.fire, THREE.AdditiveBlending, true);
    this.embers.tile.fill(3);                           // the spark tile
    this.root.add(this.embers.points);
    this.center = new THREE.Vector3();
    for (let i = 0; i < this.embers.n; i++) this.respawnEmber(i, true);

    this.nextBoom = 4;
    this.flash = 0;
    // a recorded far explosion ("Explosion somewhere far" by pauliuw, CC0, OpenGameArt); until it
    // loads (or if it fails) the rumble is synthesized
    this.boomBuffer = null;
    const sound = (f) => fetch('../assets/sounds/' + f).then((r) => r.arrayBuffer()).then((b) => audio.ctx.decodeAudioData(b));
    if (audio) {
      sound('explosion_far.mp3').then((buf) => { this.boomBuffer = buf; }).catch(() => {});
      // the burning car: "Trees and bush burning in a wildfire" by Legand569 (CC0, Freesound), 24 s loop
      sound('fire_loop.mp3').then((buf) => this.startFireLoop(buf)).catch(() => {});
      // "Jet Plane Flyby" by qubodup (CC0, Freesound)
      sound('jet_flyby.mp3').then((buf) => { this.jetBuffer = buf; }).catch(() => {});
    }
    this.carPos = new THREE.Vector3(carPos[0], 1, carPos[1]);
    this.nextJet = 20;
    this.mode = { fire: false, booms: false, guns: false, jets: false };   // setStage
    this.fireK = 0;
    this.burn = 0;
  }

  // a fire in town at (x, y, z): a burning house, a ruin, a patch of grass. scorch = size of a
  // burn mark under it on the ground (0 = none), light = an orange point light that flickers
  addFire(x, z, y, k, { smoke = 40, height = 10, scorch = 0, light = 0 } = {}) {
    const f = new Fire(x, z, k, this.maps, { smoke, height, near: true, y0: y, flames: Math.min(40, Math.round(6 + 30 * k * k)) });
    this.fires.push(f);
    this.root.add(f.group);
    this.near.push(new THREE.Vector3(x, y + 1, z));
    if (scorch) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(scorch, scorch), new THREE.MeshBasicMaterial({
        map: this.scorchMap, color: 0x000000, transparent: true, opacity: 0.8, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -2 }));
      m.rotation.set(-Math.PI / 2, 0, Math.random() * Math.PI * 2);
      m.position.set(x, 0.035, z);
      this.root.add(m);
    }
    if (light) {
      const l = new THREE.PointLight(0xff7a2a, light, 14, 1.6);
      l.position.set(x, y + 1.2, z);
      l.userData.base = light;
      this.root.add(l);
      this.lights.push(l);
    }
    return f;
  }

  // the fire's crackle never stops; its volume and left/right follow the player (update)
  startFireLoop(buf) {
    const c = this.audio.ctx;
    const src = c.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    this.fireGain = c.createGain();
    this.fireGain.gain.value = 0;
    this.firePan = c.createStereoPanner();
    src.connect(this.fireGain).connect(this.firePan).connect(this.audio.out);   // not tracked: stopAll() leaves it
    src.start();
  }

  // a jet passes over the town: the sound sweeps from one side to the other
  jet() {
    const a = this.audio;
    if (!this.jetBuffer || !a?.running || !this.root.visible) return;
    const c = a.ctx, t0 = c.currentTime + 0.05, len = this.jetBuffer.duration;
    const src = c.createBufferSource();
    src.buffer = this.jetBuffer;
    const pan = c.createStereoPanner();
    const dir = Math.random() < 0.5 ? -1 : 1;
    pan.pan.setValueAtTime(-0.8 * dir, t0);
    pan.pan.linearRampToValueAtTime(0.8 * dir, t0 + len);
    const g = c.createGain();
    g.gain.value = 0.45;
    src.connect(g).connect(pan).connect(a.out);
    src.start(t0);
    a.track([src, pan, g], t0 + len);   // track(): the volume node last
  }

  respawnEmber(i, anyHeight = false) {
    const e = this.embers;
    e.pos[i * 3] = this.center.x + (Math.random() - 0.5) * 30;
    e.pos[i * 3 + 1] = anyHeight ? Math.random() * 8 : 0;
    e.pos[i * 3 + 2] = this.center.z + (Math.random() - 0.5) * 30;
    e.age[i] = 0;
    e.life[i] = 4 + Math.random() * 5;
    e.size[i] = 0.05 + Math.random() * 0.06;
    e.color.set([1, 0.45 + Math.random() * 0.3, 0.12], i * 3);
  }

  setIndoor(on) { this.root.visible = !on; }
  // what is going on in this stage (main.js on every alert). 경계경보 = an attack may come, nothing
  // has happened yet: no fires, no explosions or gunfire, no jets. Jets fly only in the 공습경보
  setStage(id) {
    const calm = id === 'alert';
    this.mode = { fire: !calm, booms: !calm, guns: !calm, jets: id === 'air-raid' };
    if (calm) this.fireK = 0;                         // a new game starts without fires at once
    if (this.mode.jets) this.nextJet = 5;             // the first jet comes soon after the siren
  }
  // 경보해제 (celebrate.js): 0 = war .. 1 = peace: the fires and smoke go out, no more explosions or jets
  setPeace(k) {
    this.peace = k;
    this.sky.material.uniforms.uPeace.value = k;
    if (k > 0) this.setGas(false, true);
  }
  // 화생방경보: gas over the streets (fades in / out over a few seconds); now = no fade
  setGas(on, now = false) { this.gas.want = on ? 1 : 0; if (now) this.gas.level = this.gas.want; }

  // a far explosion: the horizon flashes in its direction, a low rumble comes a little later
  boom() {
    const ang = Math.random() * Math.PI * 2;
    this.sky.material.uniforms.uFlashDir.value.set(Math.cos(ang), 0, Math.sin(ang));
    this.flash = 1;
    const a = this.audio;
    if (!a?.running || !this.root.visible) return;
    const c = a.ctx, t0 = c.currentTime + 0.8 + Math.random() * 0.8, len = 3;   // sound comes after the light
    if (this.boomBuffer) {              // the recording, a little slower or faster each time, low-passed by distance
      const src = c.createBufferSource();
      src.buffer = this.boomBuffer;
      src.playbackRate.value = 0.75 + Math.random() * 0.35;
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 500 + Math.random() * 700;
      const g = c.createGain();
      g.gain.value = 0.35 + Math.random() * 0.3;
      src.connect(lp).connect(g).connect(a.out);
      src.start(t0);
      a.track([src, lp, g], t0 + this.boomBuffer.duration / src.playbackRate.value + 0.1);
      return;
    }
    const noise = c.createBufferSource();
    noise.buffer = c.createBuffer(1, Math.floor(c.sampleRate * len), c.sampleRate);
    const d = noise.buffer.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(260, t0);
    lp.frequency.exponentialRampToValueAtTime(50, t0 + len);
    const env = c.createGain();
    env.gain.setValueAtTime(0, t0);
    env.gain.linearRampToValueAtTime(0.16 + Math.random() * 0.1, t0 + 0.15);
    env.gain.exponentialRampToValueAtTime(0.001, t0 + len);
    noise.connect(lp).connect(env).connect(a.out);
    noise.start(t0);
    a.track([noise, lp, env], t0 + len);
  }

  // every frame; camPos = camera position (the dome stays around it), pos = player position
  update(dt, camPos, pos, camQuat = null) {
    this.t += dt;
    this.camQuat = camQuat;
    this.sky.position.copy(camPos);
    const u = this.sky.material.uniforms;
    u.uTime.value = this.t;
    if (!this.root.visible) {
      this.fireGain?.gain.setTargetAtTime(0, this.audio.ctx.currentTime, 0.1);
      return;
    }
    const war = 1 - (this.peace ?? 0);
    // the fires burn up / go out over a few seconds when the stage changes (setStage, setPeace)
    this.fireK += Math.sign(+this.mode.fire - this.fireK) * Math.min(Math.abs(+this.mode.fire - this.fireK), dt / 3);
    const burn = war * this.fireK;
    this.burn = burn;
    for (const f of this.fires) {
      f.fade = burn;
      f.group.visible = burn > 0.001;
      if (f.group.visible) f.update(dt, this.t, this.wind);
    }
    this.embers.points.visible = burn > 0.001;
    this.gas.update(dt, this.wind);
    this.lights.forEach((l, i) => { l.intensity = burn * l.userData.base * (1 + 0.5 * Math.sin(this.t * 13 + i * 2) * Math.sin(this.t * 7.3 + i)); });

    // embers drift up and with the wind around the player
    this.center.copy(pos);
    const e = this.embers;
    for (let i = 0; i < e.n; i++) {
      e.age[i] += dt;
      e.pos[i * 3] += (this.wind[0] * 2 + Math.sin(this.t * 2 + i) * 0.3) * dt;
      e.pos[i * 3 + 1] += 0.6 * dt;
      e.pos[i * 3 + 2] += (this.wind[1] * 2 + Math.cos(this.t * 1.7 + i) * 0.3) * dt;
      const a = e.age[i] / e.life[i];
      e.alpha[i] = Math.min(1, a * 5) * (1 - a) * (0.6 + 0.4 * Math.sin(this.t * 9 + i)) * burn;
      const far = Math.abs(e.pos[i * 3] - pos.x) > 16 || Math.abs(e.pos[i * 3 + 2] - pos.z) > 16;
      if (a >= 1 || far) this.respawnEmber(i);
    }
    e.commit();

    // the car fire's crackle: louder near it, panned to its side of the camera
    if (this.fireGain) {
      let d = Infinity;                                  // the nearest fire is the one heard
      for (const n of this.near) { const dn = n.distanceTo(pos); if (dn < d) { d = dn; this.carPos.copy(n); } }
      const k = 1 / (1 + Math.max(0, d - 3) / 4);
      this.fireGain.gain.setTargetAtTime(this.root.visible ? 0.9 * k * burn : 0, this.audio.ctx.currentTime, 0.1);
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camQuat ?? new THREE.Quaternion());
      const to = this.carPos.clone().sub(camPos).setY(0).normalize();
      this.firePan.pan.setTargetAtTime(THREE.MathUtils.clamp(to.dot(right), -1, 1) * 0.8, this.audio.ctx.currentTime, 0.1);
    }
    this.nextJet -= dt;
    if (this.nextJet <= 0) {
      if (war >= 1 && this.mode.jets) this.jet();
      this.nextJet = JET_EVERY[0] + Math.random() * (JET_EVERY[1] - JET_EVERY[0]);
    }

    // far explosions now and then
    this.nextBoom -= dt;
    if (this.nextBoom <= 0) {
      if (war >= 1 && this.mode.booms) this.boom();
      this.nextBoom = BOOM_EVERY[0] + Math.random() * (BOOM_EVERY[1] - BOOM_EVERY[0]);
    }
    this.flash = Math.max(0, this.flash - dt * 0.8);
    // 흔들림·섬광 줄이기 (main.js calm): a dim, steady glow instead of a bright flickering one
    u.uFlash.value = this.calm ? Math.min(this.flash, 1) * 0.25 : this.flash * (0.75 + 0.25 * Math.sin(this.t * 40));
  }
}
