// 핵 경보 (step 9): the nuclear flash, getting down, the blast and the fallout.
// 국민안전24 비상대비 행동요령 "4) 핵 경보 발령 시 행동 요령" (checked 2026-12-01):
//   - 핵 폭발의 섬광을 봤더라도 폭풍이 오기 전까지 몇 초 안에 바닥에 엎드리거나 건물 안으로 신속히 대피
//   - 엎드릴 때는 양손으로 눈·귀를 막고 입은 벌리며 배는 바닥에 닿지 않게
//   - 폭풍이 지나가고 파편물 낙하가 멈출 때까지 엎드려 있는다, 그다음 낙진에 대비 (지하 깊은 곳, 환기구 막기)
//
// In a stage with `flash: true` (stages.js) the flash comes once, after the player has been outdoors
// for a moment (the way from the shops to the subway always goes through the town):
//   flash   the screen goes white, the sky lights up and a fireball rises far away. The player has
//           REACT seconds to press F (or the button) and lie down, or to get into a building
//   down    the player lies face down; the countdown stops until they stand up again
//   blast   a wall of dust (the shock front) rolls along the ground from ground zero and reaches the
//           player BLAST seconds after the flash: the camera shakes hard, a deep boom, the screen
//           goes brown with dust for a moment
//   after   the player gets up; a mushroom cloud stays on the horizon, the sky turns dusty and ash falls
// Not getting down in time fails the stage (kind 'flash'), and it starts again from its alert.
// The white flash follows the N key (alerts.js): with flashes off it is a soft, slow glow instead.
import * as THREE from 'three';
import { roomAt } from './layout.js';

export const REACT = 4.0;          // s from the flash to get down ("몇 초 안에")
export const BLAST = 3.2;          // s from the flash to the shock wave
const OUTDOOR_DELAY = 1.5;         // s outdoors (timer running) before the flash comes
const STAY_DOWN = 2.5;             // s on the ground after the shock wave (debris falling)
const GROUND_ZERO = new THREE.Vector3(-200, 0, -70);    // far west of the town, ahead on the way to the subway (camera far = 300 m)
const DUSTY = new THREE.Color('#b59a82');               // the sky after the blast
const ASH = 700;                                         // falling ash particles around the player

export class NuclearFlash {
  // sky = the town's background Color (changed in place), lighting = interiors.js Lighting (its outdoor
  // values), audio = alerts.js AlertAudio (the boom goes through its master volume, M mutes it),
  // flashes() = whether bright flashes are allowed (N key), note(text) = one line on screen
  constructor(scene, renderer, machine, player, { sky, lighting, audio, flashes = () => true, note = () => {} }) {
    this.scene = scene;
    this.renderer = renderer;
    this.m = machine;
    this.player = player;
    this.sky = sky;
    this.skyBase = sky.clone();
    this.lighting = lighting;
    this.outdoorBase = { ...lighting.outdoor };
    this.audio = audio;
    this.flashes = flashes;
    this.note = note;
    this.overlay = document.getElementById('nuke-flash');
    this.prompt = document.getElementById('nuke-prompt');
    this.bar = this.prompt.querySelector('.bar i');
    this.prompt.querySelector('button').addEventListener('click', (e) => { e.stopPropagation(); this.getDown(); });
    this.prompt.addEventListener('pointerdown', (e) => e.stopPropagation());
    player.obj.rotation.order = 'YXZ';       // heading first, then the tilt forward when lying down
    this.shake = new THREE.Vector3();        // added to the camera position (main.js)
    this.active = false;                     // the current stage has a flash
    this.phase = 'wait';
    this.lie = 0;                            // 0 standing .. 1 lying face down
    this.buildCloud();
    this.buildAsh();
    this.buildShock();
    this.dust = document.getElementById('nuke-dust');
    // a light from the blast: always in the scene (adding a light later would rebuild every shader)
    this.light = new THREE.DirectionalLight(0xfff1d6, 0);
    this.light.position.copy(GROUND_ZERO).setY(60);
    scene.add(this.light, this.light.target);

    machine.on('alert', (s) => this.reset(!!s.flash));
    machine.on('fail', () => this.standUp());
    machine.on('clear', () => { this.standUp(); this.hidePrompt(); });
    machine.on('ending', () => this.reset(false));
  }

  get lockMove() { return this.phase === 'down'; }
  // main.js raises the camera toward the horizon while this is true, so the sky and the cloud are seen
  get lookUp() { return this.active && (this.phase === 'flash' || this.phase === 'down'); }

  // ---------------------------------------------------------- the mushroom cloud (unlit, no fog: it is 230 m away)
  buildCloud() {
    const mat = (c) => new THREE.MeshBasicMaterial({ color: c, fog: false, toneMapped: false, transparent: true, depthWrite: false });
    this.cloud = new THREE.Group();
    this.cloud.position.copy(GROUND_ZERO);
    this.fireball = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), mat(0xfff6dc));
    this.stem = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1, 1, 24, 1, true), mat(0x8c6f5a));
    this.cap = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), mat(0xa07c62));
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.28, 12, 40), mat(0x9b7d66));
    this.ring.rotation.x = Math.PI / 2;
    this.cloud.add(this.stem, this.cap, this.ring, this.fireball);
    this.cloud.visible = false;
    this.scene.add(this.cloud);
  }
  // the cloud t seconds after the flash: a white fireball that rises and cools into a brown cap on a stem
  drawCloud(t) {
    const k = 1 - Math.exp(-t / 4);                    // 0 -> 1 over about 12 s
    const hot = Math.exp(-t / 1.6);                    // white -> orange -> brown
    const top = 10 + 34 * k;
    this.fireball.position.y = top;
    this.fireball.scale.setScalar(6 + 7 * k);
    this.fireball.material.color.setRGB(1, 0.55 + 0.42 * hot, 0.2 + 0.7 * hot);
    this.fireball.material.opacity = Math.min(1, 0.25 + hot * 1.5);
    this.cap.position.y = top;
    this.cap.scale.set(11 + 14 * k, 6 + 5 * k, 11 + 14 * k);
    this.cap.material.opacity = 0.9 * Math.min(1, t / 1.5);
    this.stem.position.y = top / 2;
    this.stem.scale.set(2.5 + 2 * k, top, 2.5 + 2 * k);
    this.stem.material.opacity = 0.85 * Math.min(1, t / 2.5);
    this.ring.position.y = top * 0.55;
    this.ring.scale.setScalar(7 + 7 * k);
    this.ring.material.opacity = 0.6 * Math.min(1, t / 3);
  }

  // ---------------------------------------------------------- the shock front: a ring of dust on the ground
  // an open cylinder around ground zero whose radius grows so that it passes the player at BLAST.
  // A vertical gradient (canvas) makes it thick at the ground and thin at the top
  buildShock() {
    const c = document.createElement('canvas');
    c.width = 4; c.height = 64;
    const g = c.getContext('2d'), grad = g.createLinearGradient(0, 0, 0, 64);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.55, 'rgba(255,255,255,0.55)');
    grad.addColorStop(1, 'rgba(255,255,255,1)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 4, 64);
    const geo = new THREE.CylinderGeometry(1, 1, 1, 96, 1, true);
    geo.translate(0, 0.5, 0);
    this.shock = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xa88c72, map: new THREE.CanvasTexture(c),
      transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
    this.shock.position.copy(GROUND_ZERO);
    this.shock.visible = false;
    this.shock.frustumCulled = false;
    this.scene.add(this.shock);
  }
  // t seconds after the flash; dist = how far the player was from ground zero
  drawShock(t, dist, inside) {
    const r = dist * t / BLAST;                         // reaches the player at BLAST
    const past = t - BLAST;                             // s since it went by
    this.shock.visible = !inside && past < 2.5;
    if (!this.shock.visible) return;
    this.shock.scale.set(r, 7 + 5 * Math.min(1, t / BLAST), r);
    this.shock.material.opacity = 0.8 * Math.min(1, t / 0.8) * (past > 0 ? Math.max(0, 1 - past / 2.5) : 1);
  }

  // ---------------------------------------------------------- ash: points falling slowly around the player
  buildAsh() {
    const pos = new Float32Array(ASH * 3);
    for (let i = 0; i < ASH; i++) pos.set([(Math.random() - 0.5) * 40, Math.random() * 14, (Math.random() - 0.5) * 40], i * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.ash = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0x6d655e, size: 0.07, transparent: true, opacity: 0, depthWrite: false }));
    this.ash.frustumCulled = false;
    this.ash.visible = false;
    this.scene.add(this.ash);
  }
  updateAsh(dt, pos) {
    const a = this.ash.geometry.attributes.position, p = a.array;
    for (let i = 0; i < ASH; i++) {
      p[i * 3 + 1] -= dt * (0.5 + (i % 7) * 0.08);
      p[i * 3] += dt * 0.25 * Math.sin(this.t * 0.7 + i);
      if (p[i * 3 + 1] < 0) p[i * 3 + 1] += 14;
    }
    a.needsUpdate = true;
    this.ash.position.set(pos.x, 0, pos.z);
    this.ash.material.opacity = Math.min(0.85, this.ash.material.opacity + dt * 0.3);
  }

  // ---------------------------------------------------------- state
  reset(active) {
    this.active = active;
    this.phase = 'wait';       // wait | flash | down | after
    this.t = 0;                // s since the flash
    this.outdoors = 0;
    this.downT = 0;
    this.boomed = false;
    this.standUp();
    this.hidePrompt();
    this.cloud.visible = this.ash.visible = this.shock.visible = false;
    if (this.dust) this.dust.style.opacity = '0';
    this.ash.material.opacity = 0;
    this.overlay.style.opacity = '0';
    this.light.intensity = 0;
    this.renderer.toneMappingExposure = 1;
    this.setDusk(0);
    this.shake.set(0, 0, 0);
  }

  // the town's sky and sun after the blast (0 = normal, 1 = dusty); Lighting uses its outdoor values
  setDusk(k) {
    this.sky.copy(this.skyBase).lerp(DUSTY, k);
    const o = this.lighting.outdoor, b = this.outdoorBase;
    o.fog = b.fog * (1 + 1.2 * k);
    o.sun = b.sun * (1 - 0.55 * k);
    o.env = b.env * (1 - 0.35 * k);
    if (!this.lighting.current) {          // in the town now: apply at once
      this.scene.fog.color.copy(this.sky);
      this.scene.fog.density = o.fog;
      this.lighting.sun.intensity = o.sun;
      this.scene.environmentIntensity = o.env;
    }
  }

  // F or the button while the flash is on: lie face down, hands over eyes and ears
  getDown() {
    if (this.phase !== 'flash' || this.m.state !== 'running') return false;
    this.phase = 'down';
    this.downT = 0;
    this.player.lookAt = null;
    this.m.frozen = true;                  // lying down does not cost time
    this.hidePrompt();
    this.note('엎드렸습니다. 두 손으로 눈과 귀를 막고 입을 벌린 채 폭풍이 지나가기를 기다립니다.');
    return true;
  }
  standUp() {
    this.player.obj.rotation.x = 0;
    this.lie = 0;
    this.m.frozen = false;
    if (this.phase === 'down') this.phase = 'after';
  }

  flash() {
    this.phase = 'flash';
    this.t = 0;
    this.dist = Math.hypot(this.player.pos.x - GROUND_ZERO.x, this.player.pos.z - GROUND_ZERO.z);
    this.cloud.visible = true;
    this.prompt.hidden = false;
    this.prompt.classList.toggle('soft', !this.flashes());
  }
  hidePrompt() { this.prompt.hidden = true; }

  // deep boom of the shock wave: low noise and a falling sine, through the alert sounds' master volume
  boom() {
    const a = this.audio;
    if (!a?.running) return;
    const c = a.ctx, t0 = c.currentTime + 0.02, len = 3.5;
    const noise = c.createBufferSource();
    noise.buffer = c.createBuffer(1, Math.floor(c.sampleRate * len), c.sampleRate);
    const d = noise.buffer.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900, t0);
    lp.frequency.exponentialRampToValueAtTime(90, t0 + len);
    const thump = c.createOscillator();
    thump.frequency.setValueAtTime(70, t0);
    thump.frequency.exponentialRampToValueAtTime(28, t0 + 1.5);
    const env = c.createGain();
    env.gain.setValueAtTime(0, t0);
    env.gain.linearRampToValueAtTime(0.9, t0 + 0.04);
    env.gain.exponentialRampToValueAtTime(0.001, t0 + len);
    noise.connect(lp).connect(env);
    thump.connect(env);
    env.connect(a.out);
    noise.start(t0);
    thump.start(t0);
    a.track([noise, thump, lp, env], t0 + len);
  }

  // every frame, after the player moved (main.js). pos = player position
  update(dt, pos) {
    if (!this.active) return;
    const s = this.m;
    const inside = roomAt(pos.x, pos.z) !== null;
    if (this.phase === 'wait') {
      if (s.state === 'running' && !s.held && !inside) this.outdoors += dt;
      if (this.outdoors >= OUTDOOR_DELAY) this.flash();
      return;
    }
    this.t += dt;
    const soft = !this.flashes();
    // the flash itself: white screen, overexposed town, a strong light from ground zero
    const glow = soft ? 0.35 * Math.exp(-this.t / 1.2) * Math.min(1, this.t / 0.4) : Math.exp(-this.t / 0.45);
    this.overlay.style.opacity = glow.toFixed(3);
    this.renderer.toneMappingExposure = 1 + (soft ? 0.4 : 2.5) * Math.exp(-this.t / 0.6);
    this.light.intensity = (soft ? 2 : 9) * Math.exp(-this.t / 0.8);
    this.drawCloud(this.t);
    this.setDusk(Math.min(1, this.t / 6));

    if (this.phase === 'flash') {
      this.bar.style.transform = `scaleX(${Math.max(0, 1 - this.t / REACT).toFixed(3)})`;
      if (inside) {                        // got into a building in time: that is safe too
        this.phase = 'after';
        this.hidePrompt();
        this.note('건물 안으로 피했습니다. 폭풍이 지나가면 지하 깊은 곳으로 대피합니다.');
      } else if (this.t >= REACT && s.state === 'running') {
        this.hidePrompt();
        s.fail({ kind: 'flash', place: null,
                 title: '섬광을 보고도 엎드리지 않았습니다! 폭풍이 오기 전 몇 초 안에 그 자리에 엎드리거나 건물 안으로 피해야 합니다.',
                 line: s.stage.answer });
      }
    }
    // the shock wave
    this.drawShock(this.t, this.dist ?? 200, inside);
    if (!this.boomed && this.t >= BLAST) { this.boomed = true; this.boom(); }
    // the shake: a hard jolt that rolls on for 2.5 s (a low sway plus a fast rattle), and the air
    // full of brown dust for a moment as the front goes by
    const past = this.t - BLAST;
    const sh = past >= 0 ? Math.max(0, 1 - past / 2.5) ** 1.5 * (inside ? 0.06 : 0.4) : 0;
    const w = this.t * 9;
    this.shake.set((Math.sin(w) * 0.6 + (Math.random() - 0.5)) * sh, (Math.sin(w * 1.3 + 1) * 0.4 + (Math.random() - 0.5) * 0.6) * sh,
                   (Math.cos(w * 0.8) * 0.6 + (Math.random() - 0.5)) * sh);
    if (this.dust) this.dust.style.opacity = past >= 0 && !inside ? (0.55 * Math.exp(-past / 0.9)).toFixed(3) : '0';

    if (this.phase === 'down') {           // lie down in 0.4 s; get up STAY_DOWN after the blast
      this.downT += dt;
      this.lie = Math.min(1, this.lie + dt / 0.4);
      if (this.t >= BLAST + STAY_DOWN && this.downT >= 1.5) {
        this.standUp();
        this.note('폭풍이 지나갔습니다. 낙진이 내리기 전에 지하 대피소로 들어가세요.');
      }
    }
    // lying face down: tilt forward around the feet, chest a little off the ground (배는 바닥에 닿지 않게)
    this.player.obj.rotation.x = this.lie * Math.PI / 2;
    this.player.obj.position.y += this.lie * 0.12;

    this.ash.visible = this.t >= BLAST && !inside;
    if (this.ash.visible) this.updateAsh(dt, pos);
  }
}
