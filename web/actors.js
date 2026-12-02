// The player character (W13 observer pattern: the player calls onStep once per footstep,
// and main.js connects sound effects to it).
import * as THREE from 'three';
import { pushOut } from './physics.js';
import { raiseArms } from './celebrate.js';

export function turnToward(heading, target, rate, dt) {
  let d = (target - heading + Math.PI) % (2 * Math.PI);
  if (d < 0) d += 2 * Math.PI;
  d -= Math.PI;
  const step = rate * dt;
  return Math.abs(d) <= step ? target : heading + Math.sign(d) * step;
}

// heading whose forward (+Z of the model) points along v on the ground
export const headingOf = (v) => Math.atan2(v.x, v.z);

// Wraps an AnimationMixer so that play(name) cross-fades like python/gltf.py Animator.
export class Animator {
  constructor(root, clips) {
    this.mixer = new THREE.AnimationMixer(root);
    this.actions = {};
    for (const c of clips) this.actions[c.name] = this.mixer.clipAction(c);
    this.current = null;
  }
  has(name) { return name in this.actions; }
  play(name, { fade = 0.2, loop = true, restart = false } = {}) {
    const next = this.actions[name];
    if (!next || (next === this.current && !restart)) return;
    next.reset();
    next.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    next.clampWhenFinished = !loop;
    next.play();
    if (this.current && this.current !== next) this.current.crossFadeTo(next, fade, false);
    this.current = next;
  }
  duration(name) { return this.actions[name].getClip().duration; }
  update(dt) { this.mixer.update(dt); }
}

export class Player {
  static WALK = 2.2; static SPRINT = 5.0; static TURN = 10.0;
  static RADIUS = 0.35;                 // m, for collision

  constructor(obj, anim, colliders = []) {
    this.obj = obj;
    this.anim = anim;
    this.colliders = colliders;
    this.anim.play('idle');
    this.emote = 0;          // seconds left in a one-shot emote
    this.lookAt = null;      // point to turn toward while standing still
    this.pose = null;        // clip to hold instead of idle while standing (phonecall.js: looking at the phone)
    this.cheering = false;   // 경보해제 cleared: both arms up with the residents (celebrate.js raiseArms)
    this.t = 0;
    this.onStep = [];        // observers: f(player), once per footstep
    this.stride = 0;
  }
  get pos() { return this.obj.position; }

  oneShot(clip, repeat = 1) {
    if (!this.anim.has(clip)) return;
    this.anim.play(clip, { fade: 0.1, loop: false, restart: true });
    this.emote = this.anim.duration(clip) * repeat;
  }
  wave(toward = null) {
    this.oneShot('emote-yes', 2);
    this.lookAt = toward ? toward.clone() : null;
  }
  update(dt, move, sprint) {
    let speed = 0;
    if (move.lengthSq() > 1e-12) {
      speed = sprint ? Player.SPRINT : Player.WALK;
      const bx = this.obj.position.x, bz = this.obj.position.z;
      this.obj.position.addScaledVector(move, speed * dt);
      pushOut(this.obj.position, Player.RADIUS, this.colliders);
      this.stride += Math.hypot(this.obj.position.x - bx, this.obj.position.z - bz);
      if (this.stride > (sprint ? 1.25 : 0.75)) {          // metres between footsteps
        this.stride = 0;
        for (const f of this.onStep) f(this);
      }
      this.obj.rotation.y = turnToward(this.obj.rotation.y, headingOf(move), Player.TURN, dt);
      this.lookAt = null;
    } else if (this.lookAt) {
      const d = this.lookAt.clone().sub(this.obj.position);
      this.obj.rotation.y = turnToward(this.obj.rotation.y, headingOf(d), Player.TURN * 0.5, dt);
    }
    if (this.emote > 0) {
      this.emote -= dt;
      if (speed > 0) this.emote = 0;
    }
    this.t += dt;
    const cheer = this.cheering && speed === 0;
    if (cheer) { this.emote = 0; this.anim.play('idle'); }
    else if (this.emote <= 0) this.anim.play(speed === 0 ? (this.pose ?? 'idle') : sprint ? 'sprint' : 'walk');
    this.anim.update(dt);
    if (cheer) raiseArms(this.obj, this.t);
    else if (this.obj.userData.cheerBones?.root) this.obj.userData.cheerBones.root.position.y = 0;
  }
}
