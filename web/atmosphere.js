// The town at war: a smoky sky with moving clouds, smoke columns from fires far away, a burning car
// in town, embers in the air and far explosions now and then. Nothing here is an asset file:
//   WarSky      a sphere around the camera drawn with its own shader: a gradient from the hazy
//               horizon (the `sky` Color, which is also the fog colour, so the town fades into it)
//               to a dark smoky top, and clouds from fractal value noise (fbm) seen on a plane
//               high above (direction / height), drifting with the wind. A far explosion lights
//               the clouds near the horizon in its direction for a moment.
//   Smoke       one THREE.Points per fire: particles rise, grow and fade (a soft round sprite made
//               on a canvas), with an orange glow at the bottom that flickers.
//   Embers      small orange sparks drifting up around the player.
// Indoors (the shelter rooms) none of this is drawn: main.js calls setIndoor.
// The nuclear stage changes the same `sky` Color (nuclear.js setDusk), and the dome follows it.
import * as THREE from 'three';

const R = 280;                                     // dome radius (camera far = 300)
const ZENITH = new THREE.Color('#3f4048');          // smoke-dark top of the sky
// fires far outside the town (x, z, how big): their smoke columns stand on the horizon
const FAR_FIRES = [[-95, -80, 1.6], [70, -110, 2.0], [120, 30, 1.3], [-120, 60, 1.5], [20, 120, 1.2]];
const CAR_FIRE = [-26, -32];                         // the sedan on the road south-west of the plaza (scene.json)
const BOOM_EVERY = [7, 16];                          // s between far explosions (random in this range)

// ------------------------------------------------------------ sky dome
const skyVert = /* glsl */`
  varying vec3 vDir;
  void main() {
    vDir = normalize((modelMatrix * vec4(position, 1.0)).xyz - cameraPosition);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
const skyFrag = /* glsl */`
  uniform vec3 uHorizon, uZenith, uSunDir, uFlashDir;
  uniform float uTime, uFlash;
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
function softDot() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.45, 'rgba(255,255,255,0.55)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  return t;
}
const pointVert = /* glsl */`
  attribute float aSize, aAlpha;
  attribute vec3 aColor;
  uniform float uScale;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uScale / -mv.z;           // size in metres -> pixels at this distance
    gl_Position = projectionMatrix * mv;
    vAlpha = aAlpha; vColor = aColor;
  }`;
const pointFrag = /* glsl */`
  uniform sampler2D uMap;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    float a = texture2D(uMap, gl_PointCoord).a * vAlpha;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor, a);
    #include <colorspace_fragment>
  }`;

class Particles {
  // n particles; blending: THREE.NormalBlending (smoke) or AdditiveBlending (fire, embers)
  constructor(n, map, blending) {
    this.n = n;
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 3);
    this.size = new Float32Array(n);
    this.alpha = new Float32Array(n);
    this.color = new Float32Array(n * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.color, 3));
    this.uniforms = { uMap: { value: map }, uScale: { value: 600 } };
    this.points = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: pointVert, fragmentShader: pointFrag,
      transparent: true, depthWrite: false, blending }));
    this.points.frustumCulled = false;
    this.age = new Float32Array(n);
    this.life = new Float32Array(n);
  }
  commit() {
    const a = this.points.geometry.attributes;
    for (const k of ['position', 'aSize', 'aAlpha', 'aColor']) a[k].needsUpdate = true;
  }
}

// one smoke column (and its fire glow) at (x, z); k = how big
class Fire {
  constructor(x, z, k, map, { smoke = 60, height = 60, near = false } = {}) {
    this.x = x; this.z = z; this.k = k; this.height = height * k;
    this.smoke = new Particles(smoke, map, THREE.NormalBlending);
    this.fire = new Particles(near ? 40 : 8, map, THREE.AdditiveBlending);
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
      s.pos[i * 3 + 1] = y + (this.near ? 1.8 : 0);
      s.pos[i * 3 + 2] = this.z + wind[1] * y * 0.5 + sz * (0.4 + a * H * 0.12);
      s.size[i] = (this.near ? 1.2 : 9) * k * (0.6 + a * 3.2);
      s.alpha[i] = Math.min(1, a * 8) * (1 - a * a) * (this.near ? 0.75 : 0.95);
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
      f.pos[i * 3 + 1] = (this.near ? 0.7 + a * 2.2 : a * 6 * k);
      f.pos[i * 3 + 2] = this.z + Math.sin(ang) * r;
      f.size[i] = (this.near ? 2.2 : 8) * k * (1 - a * 0.6) * (0.85 + 0.3 * Math.sin(t * 17 + i * 3));
      f.alpha[i] = (1 - a) * (this.near ? 0.9 : 0.55);
      f.color.set([1.0, 0.25 + (this.near ? 0.35 : 0.15) * (1 - a), 0.05], i * 3);
    }
    f.commit();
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
        uFlashDir: { value: new THREE.Vector3(1, 0, 0) }, uFlash: { value: 0 }, uTime: { value: 0 },
      },
      vertexShader: skyVert, fragmentShader: skyFrag, side: THREE.BackSide, depthWrite: false, fog: false }));
    this.sky.renderOrder = -10;                         // first, behind everything
    this.sky.frustumCulled = false;
    this.root.add(this.sky);

    const map = softDot();
    this.fires = FAR_FIRES.map(([x, z, k]) => new Fire(x, z, k, map));
    this.fires.push(new Fire(carPos[0], carPos[1], 1, map, { smoke: 50, height: 9, near: true }));
    for (const f of this.fires) this.root.add(f.group);
    // the burning car lights the road around it (a light that is always there: no shader rebuilds)
    this.carLight = new THREE.PointLight(0xff7a2a, 6, 12, 1.6);
    this.carLight.position.set(carPos[0], 1.2, carPos[1]);
    this.root.add(this.carLight);

    this.embers = new Particles(120, map, THREE.AdditiveBlending);
    this.root.add(this.embers.points);
    this.center = new THREE.Vector3();
    for (let i = 0; i < this.embers.n; i++) this.respawnEmber(i, true);

    this.nextBoom = 4;
    this.flash = 0;
    // a recorded far explosion ("Explosion somewhere far" by pauliuw, CC0, OpenGameArt); until it
    // loads (or if it fails) the rumble is synthesized
    this.boomBuffer = null;
    if (audio) fetch('../assets/sounds/explosion_far.mp3').then((r) => r.arrayBuffer())
      .then((b) => audio.ctx.decodeAudioData(b)).then((buf) => { this.boomBuffer = buf; }).catch(() => {});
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
  update(dt, camPos, pos) {
    this.t += dt;
    this.sky.position.copy(camPos);
    const u = this.sky.material.uniforms;
    u.uTime.value = this.t;
    if (!this.root.visible) return;
    for (const f of this.fires) f.update(dt, this.t, this.wind);
    this.carLight.intensity = 5 + 2.5 * Math.sin(this.t * 13) * Math.sin(this.t * 7.3);

    // embers drift up and with the wind around the player
    this.center.copy(pos);
    const e = this.embers;
    for (let i = 0; i < e.n; i++) {
      e.age[i] += dt;
      e.pos[i * 3] += (this.wind[0] * 2 + Math.sin(this.t * 2 + i) * 0.3) * dt;
      e.pos[i * 3 + 1] += 0.6 * dt;
      e.pos[i * 3 + 2] += (this.wind[1] * 2 + Math.cos(this.t * 1.7 + i) * 0.3) * dt;
      const a = e.age[i] / e.life[i];
      e.alpha[i] = Math.min(1, a * 5) * (1 - a) * (0.6 + 0.4 * Math.sin(this.t * 9 + i));
      const far = Math.abs(e.pos[i * 3] - pos.x) > 16 || Math.abs(e.pos[i * 3 + 2] - pos.z) > 16;
      if (a >= 1 || far) this.respawnEmber(i);
    }
    e.commit();

    // far explosions now and then
    this.nextBoom -= dt;
    if (this.nextBoom <= 0) {
      this.boom();
      this.nextBoom = BOOM_EVERY[0] + Math.random() * (BOOM_EVERY[1] - BOOM_EVERY[0]);
    }
    this.flash = Math.max(0, this.flash - dt * 0.8);
    u.uFlash.value = this.flash * (0.75 + 0.25 * Math.sin(this.t * 40));
  }
}
