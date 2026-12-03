// More of the war around the town, on top of atmosphere.js:
//   Searchlights  pale beams from outside the town sweeping the smoky sky (open cones drawn with
//                 their own shader: brighter where the cone faces the camera and near the lamp)
//   AntiAir       anti-aircraft guns far away fire bursts of tracers up into the sky; some rounds
//                 burst into a flash and a black flak puff, and a dry rattle comes a little later
//   Ash           grey ash flakes falling and fluttering around the player
//   Quake         every far explosion shakes the camera a little when its sound arrives, and now and
//                 then a blast falls much closer: a big flash, a loud boom, a strong shake and dust
//   Defences      sandbag walls at the shelter entrance and at a checkpoint, olive military trucks
// Indoors nothing of it is drawn (it lives in atmosphere.root); at the 경보해제 it stops.
import * as THREE from 'three';
import { Particles } from './atmosphere.js';

// ------------------------------------------------------------ searchlights
const LIGHTS = [[-110, -70], [100, -95], [120, 60], [-105, 90]];   // lamps (x, z) outside the town
const BEAM = 170;                                                   // m long
const beamVert = /* glsl */`
  varying float vAlong;
  varying vec3 vN, vV;
  void main() {
    vAlong = uv.y;                                   // 0 at the lamp, 1 at the far end
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }`;
const beamFrag = /* glsl */`
  uniform float uOn;
  varying float vAlong;
  varying vec3 vN, vV;
  void main() {
    // a volume of light seen from the side: thickest through the middle of the cone
    float core = pow(abs(dot(normalize(vN), normalize(vV))), 2.0);
    float a = core * pow(1.0 - vAlong, 1.3) * 0.6 * uOn;
    gl_FragColor = vec4(vec3(1.0, 0.95, 0.82) * a, 1.0);
  }`;

class Searchlights {
  constructor(root) {
    const geo = new THREE.CylinderGeometry(7, 0.5, BEAM, 24, 1, true);
    geo.translate(0, BEAM / 2, 0);                   // the lamp at the origin, the beam along +y
    // CylinderGeometry's uv.y goes 1 at the top -> flip so 0 is the lamp end
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
    this.mat = new THREE.ShaderMaterial({ uniforms: { uOn: { value: 1 } }, vertexShader: beamVert, fragmentShader: beamFrag,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    this.beams = LIGHTS.map(([x, z], i) => {
      const pivot = new THREE.Object3D();
      pivot.position.set(x, 0, z);
      const m = new THREE.Mesh(geo, this.mat);
      m.frustumCulled = false;
      pivot.add(m);
      root.add(pivot);
      return { pivot, phase: i * 1.7, speed: 0.13 + 0.05 * i, base: Math.atan2(-x, -z) };   // sweep around facing the town
    });
  }
  update(t, war) {
    this.mat.uniforms.uOn.value = war;
    for (const b of this.beams) {
      b.pivot.rotation.set(0, 0, 0);
      b.pivot.rotateY(b.base + Math.sin(t * b.speed + b.phase) * 0.9);
      b.pivot.rotateX(0.35 + 0.18 * Math.sin(t * b.speed * 1.6 + b.phase * 2));   // tilt toward the town
    }
  }
}

// ------------------------------------------------------------ anti-aircraft fire
// a soft round glow (drawn once on a canvas) for the tracers and the flashes
function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.25, 'rgba(255,255,255,0.8)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
const GUNS = [[-90, -40], [85, -60], [60, 95], [-70, 85], [110, 5]];
const TRACER_SPEED = 110;           // m/s
class AntiAir {
  constructor(root, maps, audio) {
    this.audio = audio;
    const glow = glowTexture();
    this.tr = new Particles(140, glow, THREE.AdditiveBlending);
    this.vel = new Float32Array(this.tr.n * 3);
    this.tr.life.fill(0);
    this.flak = new Particles(30, maps.smoke, THREE.NormalBlending, true);
    this.flash = new Particles(30, glow, THREE.AdditiveBlending);
    this.flak.life.fill(0);
    this.big = new Float32Array(this.flak.n).fill(1);
    root.add(this.tr.points, this.flak.points, this.flash.points);
    this.next = 2;
    this.bursts = [];                                // { gun, dir, left, wait }
    this.free = 0;
    this.freeFlak = 0;
  }
  fire(dt) {
    this.next -= dt;
    if (this.next <= 0) {
      this.next = 1.5 + Math.random() * 3.5;
      const [x, z] = GUNS[Math.floor(Math.random() * GUNS.length)];
      // aim up into the sky above the town, a little to one side
      const dir = new THREE.Vector3(-x * 0.6 + (Math.random() - 0.5) * 50, 45 + Math.random() * 45, -z * 0.6 + (Math.random() - 0.5) * 50).normalize();
      this.bursts.push({ gun: new THREE.Vector3(x, 1, z), dir, left: 8 + Math.floor(Math.random() * 10), wait: 0 });
      this.rattle(x, z);
    }
    for (const b of this.bursts) {
      b.wait -= dt;
      while (b.wait <= 0 && b.left > 0) {
        b.wait += 0.08;
        b.left--;
        const i = this.free++ % this.tr.n;
        const v = b.dir.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.04, 0, (Math.random() - 0.5) * 0.04)).normalize().multiplyScalar(TRACER_SPEED);
        this.tr.pos.set([b.gun.x, b.gun.y, b.gun.z], i * 3);
        this.vel.set([v.x, v.y, v.z], i * 3);
        this.tr.age[i] = 0;
        this.tr.life[i] = 1.1 + Math.random() * 0.4;
      }
    }
    this.bursts = this.bursts.filter((b) => b.left > 0);
  }
  // a flak shell bursts at p: a short bright flash, then a black puff that spreads and fades
  // big = a blast on the ground (closeBlast): a much bigger flash and puff, rising
  burst(p, big = 1) {
    const i = this.freeFlak++ % this.flak.n;
    this.flak.pos.set([p.x, p.y, p.z], i * 3);
    this.flash.pos.set([p.x, p.y, p.z], i * 3);
    this.flak.age[i] = 0;
    this.flak.life[i] = (5 + Math.random() * 2) * (big > 1 ? 1.6 : 1);
    this.big[i] = big;
  }
  update(dt, war) {
    if (war >= 1 && this.guns) this.fire(dt);
    const t = this.tr;
    for (let i = 0; i < t.n; i++) {
      if (t.life[i] <= 0) { t.alpha[i] = 0; continue; }
      t.age[i] += dt;
      const a = t.age[i] / t.life[i];
      if (a >= 1) {
        t.life[i] = 0; t.alpha[i] = 0;
        if (i % 4 === 0) this.burst(new THREE.Vector3(t.pos[i * 3], t.pos[i * 3 + 1], t.pos[i * 3 + 2]));
        continue;
      }
      this.vel[i * 3 + 1] -= 9.8 * dt;
      for (let k = 0; k < 3; k++) t.pos[i * 3 + k] += this.vel[i * 3 + k] * dt;
      t.size[i] = 2.6;
      t.alpha[i] = Math.min(1, (1 - a) * 3) * war;
      t.color.set([1, 0.55 + 0.25 * (1 - a), 0.15], i * 3);
    }
    t.commit();
    const f = this.flak, fl = this.flash;
    for (let i = 0; i < f.n; i++) {
      if (f.life[i] <= 0) { f.alpha[i] = 0; fl.alpha[i] = 0; continue; }
      f.age[i] += dt;
      const a = f.age[i] / f.life[i];
      if (a >= 1) { f.life[i] = 0; f.alpha[i] = 0; fl.alpha[i] = 0; continue; }
      const big = this.big[i];
      f.size[i] = (3 + a * 9) * big;
      f.alpha[i] = Math.min(1, a * 12) * (1 - a) * 0.85 * war;
      f.rot[i] += f.spin[i] * dt * 0.3;
      f.pos[i * 3] += 0.8 * dt;
      if (big > 1) { f.pos[i * 3 + 1] += 2.2 * big * dt; fl.pos[i * 3 + 1] = f.pos[i * 3 + 1]; }   // a ground blast rises
      f.color.set([0.1, 0.1, 0.1], i * 3);
      fl.size[i] = 9 * big;
      fl.alpha[i] = Math.max(0, 1 - f.age[i] / (big > 1 ? 0.5 : 0.18)) * war;
      fl.color.set([1, 0.7, 0.35], i * 3);
    }
    f.commit();
    fl.commit();
  }
  // far machine-gun rattle: short noise cracks, low-passed and quiet, from the gun's side
  rattle(x, z) {
    const a = this.audio;
    if (!a?.running || !this.on) return;
    const c = a.ctx, n = 7 + Math.floor(Math.random() * 6);
    const t0 = c.currentTime + 0.3 + Math.random() * 0.3;
    const len = 0.05, buf = c.createBuffer(1, Math.floor(c.sampleRate * len), c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (d.length * 0.18));
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 900;
    const pan = c.createStereoPanner();
    pan.pan.value = THREE.MathUtils.clamp(x / 120, -0.8, 0.8);
    const g = c.createGain();
    g.gain.value = 0.22;
    lp.connect(g).connect(pan).connect(a.out);
    const cracks = [];
    for (let k = 0; k < n; k++) {
      const s = c.createBufferSource();
      s.buffer = buf;
      s.playbackRate.value = 0.8 + Math.random() * 0.3;
      s.connect(lp);
      s.start(t0 + k * 0.08);
      cracks.push(s);
    }
    // track() wants the source that ends last first (its 'ended' frees the sounds) and the volume
    // last. The old order [lp, g, pan, cracks] left the rattle in AlertAudio.playing for good with a
    // crack as its "volume", so the next stopAll() threw: from the 화생방경보 on, the new 문자, tone
    // and 방송 never came (the phone kept the 공습경보)
    a.track([cracks.at(-1), ...cracks.slice(0, -1), lp, pan, g], t0 + n * 0.08 + 0.2);
  }
}

// ------------------------------------------------------------ ash
class Ash {
  constructor(root, maps) {
    this.p = new Particles(220, maps.fire, THREE.NormalBlending, true);
    this.p.tile.fill(3);
    this.center = new THREE.Vector3();
    root.add(this.p.points);
    for (let i = 0; i < this.p.n; i++) this.spawn(i, true);
    this.dust = 0;                                   // a close blast shakes extra dust down
  }
  spawn(i, any = false) {
    const p = this.p;
    p.pos.set([this.center.x + (Math.random() - 0.5) * 36, any ? Math.random() * 12 : 10 + Math.random() * 3,
               this.center.z + (Math.random() - 0.5) * 36], i * 3);
    p.size[i] = 0.07 + Math.random() * 0.08;
    const g = 0.28 + Math.random() * 0.3;
    p.color.set([g, g * 0.97, g * 0.94], i * 3);
    p.age[i] = Math.random() * 10;
  }
  update(dt, pos, wind, war) {
    this.center.copy(pos);
    this.dust = Math.max(0, this.dust - dt * 0.25);
    const p = this.p;
    for (let i = 0; i < p.n; i++) {
      p.age[i] += dt;
      const t = p.age[i];
      p.pos[i * 3] += (wind[0] * 2.5 + Math.sin(t * 1.3 + i) * 0.5) * dt;
      p.pos[i * 3 + 1] -= (0.45 + 0.25 * Math.sin(i)) * dt * (1 + this.dust * 2);
      p.pos[i * 3 + 2] += (wind[1] * 2.5 + Math.cos(t * 1.1 + i * 2) * 0.5) * dt;
      p.rot[i] += p.spin[i] * dt * 3;
      p.alpha[i] = Math.min(1, p.pos[i * 3 + 1] * 2) * (0.55 + 0.35 * this.dust) * war;
      const far = Math.abs(p.pos[i * 3] - pos.x) > 18 || Math.abs(p.pos[i * 3 + 2] - pos.z) > 18;
      if (p.pos[i * 3 + 1] < 0 || far) this.spawn(i);
    }
    p.commit();
  }
}

// ------------------------------------------------------------ everything together
export class WarFront {
  // atmosphere = atmosphere.js Atmosphere (its root, textures, audio, wind, far explosions)
  constructor(atmosphere) {
    this.atm = atmosphere;
    const root = atmosphere.root;
    this.lights = new Searchlights(root);
    this.aa = new AntiAir(root, atmosphere.maps, atmosphere.audio);
    this.ash = new Ash(root, atmosphere.maps);
    this.shake = new THREE.Vector3();                // added to the camera position (main.js)
    this.quake = 0;                                  // shake strength in m, dies down
    this.quakes = [];                                // [seconds until it starts, strength]
    this.t = 0;
    this.nextClose = 25 + Math.random() * 15;
    // every far explosion shakes the camera a little when its rumble arrives
    const boom = atmosphere.boom.bind(atmosphere);
    atmosphere.boom = () => { boom(); this.quakes.push([1.2, 0.05]); };
  }

  // a blast much closer to town: a bright flash on the clouds, a loud boom, a hard shake, dust falls
  closeBlast() {
    const atm = this.atm;
    const ang = Math.random() * Math.PI * 2;
    atm.sky.material.uniforms.uFlashDir.value.set(Math.cos(ang), 0, Math.sin(ang));
    atm.flash = 1.8;
    // where it hits: just outside the town, a fireball and a black cloud rising over the roofs
    const r = 70 + Math.random() * 25;
    for (let k = 0; k < 7; k++) {
      this.aa.burst(new THREE.Vector3(Math.cos(ang) * r + (Math.random() - 0.5) * 10, 2 + k * 2.5, Math.sin(ang) * r + (Math.random() - 0.5) * 10), 2.6 + Math.random());
    }
    this.quakes.push([0.35, 0.28]);
    this.ash.dust = 1;
    const a = atm.audio;
    if (!a?.running || !atm.boomBuffer) return;
    const c = a.ctx, t0 = c.currentTime + 0.35;
    const src = c.createBufferSource();
    src.buffer = atm.boomBuffer;
    src.playbackRate.value = 0.85 + Math.random() * 0.15;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 2200;
    const g = c.createGain();
    g.gain.value = 1.1;
    src.connect(lp).connect(g).connect(a.out);
    src.start(t0);
    a.track([src, lp, g], t0 + atm.boomBuffer.duration / src.playbackRate.value + 0.1);
  }

  update(dt) {
    const atm = this.atm;
    this.t += dt;
    const war = 1 - (atm.peace ?? 0);
    const out = atm.root.visible;
    this.aa.on = out;
    this.aa.guns = atm.mode.guns;
    if (out) {
      this.lights.update(this.t, war);
      this.aa.update(dt, war);
      this.ash.update(dt, atm.center, atm.wind, atm.burn);
      this.nextClose -= dt;
      if (this.nextClose <= 0) {
        if (war >= 1 && atm.mode.booms) this.closeBlast();
        this.nextClose = 30 + Math.random() * 30;
      }
    }
    for (const q of this.quakes) {
      q[0] -= dt;
      if (q[0] <= 0) this.quake = Math.max(this.quake, q[1] * (out ? 1 : 0.4));   // muffled indoors
    }
    this.quakes = this.quakes.filter((q) => q[0] > 0);
    this.quake *= Math.exp(-dt * 3.5);
    if (this.quake < 0.002) { this.quake = 0; this.shake.set(0, 0, 0); return; }
    const t = this.t * 38;
    this.shake.set(Math.sin(t) * 0.6 + Math.sin(t * 2.3) * 0.4, Math.sin(t * 1.7 + 1) * 0.7, Math.sin(t * 1.3 + 2) * 0.5)
      .multiplyScalar(this.quake);
  }
}

// ------------------------------------------------------------ defences in town
// olive military vehicles parked on the roads (Kenney Car Kit, CC0, tinted in tintMilitary)
export const MILITARY = [
  { model: 'car-kit/truck.glb', pos: [-25.8, 0, 26], rotY: 180 },
  { model: 'car-kit/truck.glb', pos: [40, 0, 17.8], rotY: -90 },
  { model: 'car-kit/suv.glb', pos: [-22.2, 0, -24], rotY: 0 },
];
const OLIVE = new THREE.Color(0.42, 0.48, 0.27);
export function tintMilitary(objs) {
  for (const obj of objs) obj.traverse((o) => {
    if (!o.isMesh) return;
    o.material = o.material.clone();
    o.material.color.copy(OLIVE);
    o.material.roughness = 0.9;
    o.material.metalness = 0;
  });
}

// sandbag walls: a line of bags from (x0, z0) to (x1, z1), `rows` high, staggered like bricks.
// Returns colliders (physics.js boxes) so the player walks around them
const WALLS = [
  [-29.5, 2.9, -26.2, 2.9, 3], [-29.5, -2.9, -26.2, -2.9, 3],     // both sides of the shelter entrance
  [-18.6, -19.6, -18.6, -22.6, 3], [-18.6, -22.6, -16.8, -23.4, 3], // the checkpoint by the road block
  [33.5, -12.2, 36.5, -12.2, 2],                                   // a low wall by the east shops
];
export function buildSandbags(scene) {
  const geo = new THREE.CapsuleGeometry(0.15, 0.32, 4, 10);
  geo.rotateZ(Math.PI / 2);                          // lying along x
  geo.scale(1, 0.62, 1.25);
  const mat = new THREE.MeshStandardMaterial({ color: 0x8b7b58, roughness: 1 });
  const bags = [];
  const colliders = [];
  for (const [x0, z0, x1, z1, rows] of WALLS) {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / 0.6));
    const ang = Math.atan2(-(z1 - z0), x1 - x0);
    for (let r = 0; r < rows; r++) {
      const shift = r % 2 ? 0.5 : 0;
      for (let i = 0; i < n - (r % 2); i++) {
        const k = (i + 0.5 + shift) / n;
        bags.push([x0 + (x1 - x0) * k, 0.1 + r * 0.19, z0 + (z1 - z0) * k, ang + (Math.random() - 0.5) * 0.15]);
      }
    }
    colliders.push({ type: 'box', lo: [Math.min(x0, x1) - 0.3, Math.min(z0, z1) - 0.3],
      hi: [Math.max(x0, x1) + 0.3, Math.max(z0, z1) + 0.3], height: rows * 0.19 + 0.1 });
  }
  const mesh = new THREE.InstancedMesh(geo, mat, bags.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
  bags.forEach(([x, y, z, a], i) => mesh.setMatrixAt(i, m.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(up, a), one)));
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.name = 'sandbags';
  scene.add(mesh);
  return colliders;
}
