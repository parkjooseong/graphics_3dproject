// 경보해제: the war is over. While the last stage runs the town gets its colours back (Peace) and
// residents come out and gather at the plaza (Crowd); when the player reaches them everyone raises
// both arms and cheers (만세) together.
//   Peace   blends the war look into a clear day over PEACE_TIME seconds: the sky and fog colour,
//           the fog density, sun and sky light, the canvas CSS filter and the dark vignette, and
//           atmosphere.js (fires, smoke, embers, far explosions, jets) fade out. Burnt houses get
//           their colour back (main.js passes them as `restore`).
//   Crowd   Kenney Mini Characters (CC0, already used for the player) walk from around the park to a
//           ring around the plaza, then stand facing its middle. cheer(): 만세 all together.
import * as THREE from 'three';

const PEACE_TIME = 6;                        // s from the 경보해제 alert to the clear day
const PEACE_SKY = new THREE.Color('#b8d6f7');   // the starter scene's sky
const RESIDENTS = ['female-a', 'male-a', 'female-c', 'male-c', 'female-d', 'male-d', 'worker',
                   'female-e', 'male-e', 'female-f', 'male-f', 'male-g'];
const PLAZA = new THREE.Vector3(0, 0, -5);   // stages.js PLACES.plaza
const WALK = 1.6;                            // m/s

// 만세: everyone together (one shared clock, cheerClock, started by Crowd.cheer) swings both arms
// from down at the sides straight up over the head with a hop, holds them up, and lowers them
// again, once every MANSE seconds (Kenney mini characters: bones arm-left / arm-right / root; with
// no rotation the arms stick out sideways, a turn about z lifts them). Call after the mixer update
// so it wins over the clip
export const cheerClock = { t: 0 };
const MANSE = 1.6;                           // s per 만세
const ARM_DOWN = -1.2, ARM_UP = 0.95;        // rad about z: along the body .. up and out in a V (straight up hides behind the big heads)
const ease = (x) => x * x * (3 - 2 * x);
export function raiseArms(obj, t = cheerClock.t) {
  const b = obj.userData.cheerBones ??= {
    l: obj.getObjectByName('arm-left'), r: obj.getObjectByName('arm-right'), root: obj.getObjectByName('root') };
  const u = t % MANSE;
  let k;                                     // 0 = arms down .. 1 = arms up
  if (u < 0.28) k = ease(u / 0.28);          // up fast: "만세!"
  else if (u < 0.95) k = 1;                  // hold
  else k = 1 - ease(Math.min(1, (u - 0.95) / 0.45));   // down, then wait a moment
  const a = ARM_DOWN + (ARM_UP - ARM_DOWN) * k + (k === 1 ? 0.06 * Math.sin(t * 20) : 0);
  if (b.l) b.l.rotation.set(0, 0, a);
  if (b.r) b.r.rotation.set(0, 0, -a);
  if (b.root) b.root.position.y = u < 0.5 ? Math.sin((u / 0.5) * Math.PI) * 0.12 : 0;   // a hop with the arms
}

export class Peace {
  // sky = the shared sky Color, lighting = interiors.js Lighting (its outdoor values), sun = the
  // DirectionalLight, canvas = the renderer's canvas, vignette = #war-vignette, restore = meshes
  // whose material colour goes back to userData.color0 (burnt houses)
  constructor({ scene, sky, lighting, sun, atmosphere, canvas, vignette, restore = [] }) {
    Object.assign(this, { scene, sky, lighting, sun, atmosphere, canvas, vignette, restore });
    this.warSky = sky.clone();
    this.warOut = { ...lighting.outdoor };
    this.warSunColor = sun.color.clone();
    this.k = 0;
    this.want = 0;
    this.filter = getComputedStyle(canvas).filter;
  }
  set(on, now = false) {
    this.want = on ? 1 : 0;
    if (now || !on) { this.k = this.want; this.apply(); }   // back to war at once (play again)
  }
  update(dt) {
    if (this.k === this.want) { if (this.k > 0) this.apply(); return; }   // keep it (nuclear.js resets the sky on 'ending')
    this.k = Math.min(1, this.k + dt / PEACE_TIME);
    this.apply();
  }
  apply() {
    const k = this.k, e = k * k * (3 - 2 * k);            // smoothstep
    this.sky.copy(this.warSky).lerp(PEACE_SKY, e);
    const o = this.lighting.outdoor, w = this.warOut;
    o.fog = w.fog * (1 - 0.45 * e);
    o.sun = w.sun * (1 + 0.25 * e);
    o.env = w.env * (1 + 0.9 * e);
    this.sun.color.copy(this.warSunColor).lerp(new THREE.Color(1, 0.97, 0.92), e);
    if (!this.lighting.current) {                          // in the town now
      this.scene.fog.color.copy(this.sky);
      this.scene.fog.density = o.fog;
      this.sun.intensity = o.sun;
      this.scene.environmentIntensity = o.env;
    }
    this.canvas.style.filter = k ? `saturate(${0.72 + 0.33 * e}) sepia(${0.12 * (1 - e)}) contrast(${1.04 - 0.04 * e})` : '';
    this.vignette.style.opacity = String(1 - e);
    this.atmosphere.setPeace(e);
    for (const m of this.restore) {
      m.material.color.copy(m.userData.colorWar).lerp(m.userData.color0, e);
    }
  }
}

export class Crowd {
  // people = [{ obj, clips }] placed in the scene (main.js), Animator = actors.js Animator
  constructor(people, Animator) {
    this.t = 0;
    this.cheering = false;
    this.people = people.map(({ obj, clips }, i) => {
      // a ring of slots around the plaza, two rows, and a start point further out on the same line
      const ang = (i / people.length) * Math.PI * 2 + 0.3;
      const r = i % 2 ? 4.6 : 3.4;
      const slot = new THREE.Vector3(Math.sin(ang) * r, 0, Math.cos(ang) * r).add(PLAZA);
      const from = new THREE.Vector3(Math.sin(ang) * (14 + (i % 3) * 1.5), 0, Math.cos(ang) * (14 + (i % 3) * 1.5)).add(PLAZA);
      obj.visible = false;
      return { obj, anim: new Animator(obj, clips), slot, from, delay: (i % 4) * 0.7, phase: i * 1.3 };
    });
  }
  // the 경보해제 starts: everyone comes out and walks to the plaza
  start() {
    this.cheering = false;
    for (const p of this.people) {
      p.obj.visible = true;
      p.obj.position.copy(p.from);
      p.wait = p.delay;
      p.here = 0;
      p.obj.rotation.y = Math.atan2(p.slot.x - p.from.x, p.slot.z - p.from.z);
      p.anim.play('idle');
    }
  }
  hide() { this.cheering = false; for (const p of this.people) p.obj.visible = false; }
  // everyone at once (the ones still walking jump to their place)
  cheer(toward) {
    this.cheering = true;
    cheerClock.t = 0;                        // everyone (and the player) from the same 만세
    for (const p of this.people) {
      p.obj.position.copy(p.slot);
      const d = (toward ?? PLAZA).clone().sub(p.slot);
      p.obj.rotation.y = Math.atan2(d.x, d.z);
      p.anim.play('idle');
    }
  }
  update(dt) {
    this.t += dt;
    cheerClock.t += dt;
    for (const p of this.people) {
      if (!p.obj.visible) continue;
      if (!this.cheering) {
        p.wait -= dt;
        const to = p.slot.clone().sub(p.obj.position).setY(0);
        const d = to.length();
        if (p.wait <= 0 && d > 0.05) {
          p.obj.position.addScaledVector(to.normalize(), Math.min(d, WALK * dt));
          p.obj.rotation.y = Math.atan2(to.x, to.z);
          p.anim.play('walk');
        } else if (d <= 0.05) {
          const c = PLAZA.clone().sub(p.obj.position);
          p.obj.rotation.y = Math.atan2(c.x, c.z);
          p.anim.play('idle');
          p.here = (p.here ?? 0) + dt;             // arrived: already cheering, each on their own beat
        }
      }
      p.anim.update(dt);
      if (this.cheering) raiseArms(p.obj);
      else if (p.here > 0) raiseArms(p.obj, p.here + p.phase);
    }
  }
}
