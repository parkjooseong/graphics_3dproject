// What the player sees of the stage machine (stages.js):
//   - a glowing ring and a name label at every entrance (shelters) or open-air place (plaza)
//   - a top banner with the current alert, stage progress and the countdown, and the actions done so far
//   - a one-line message for clear / fail, and the survival ending
// All places look the same, so the markers never give the answer away
// (guide mode turns the target's ring gold and lists every action: guide.js).
import * as THREE from 'three';
import { ACTIONS } from './stages.js';

function label(text) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(20, 30, 40, 0.75)';
  g.beginPath(); g.roundRect(4, 4, 504, 88, 20); g.fill();
  g.fillStyle = '#fff';
  g.font = 'bold 48px system-ui, "Malgun Gothic", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 256, 50);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false }));
  s.scale.set(3.2, 0.6, 1);
  return s;
}

export class PlaceMarkers {
  constructor(scene, places) {
    this.group = new THREE.Group();
    this.byId = {};
    for (const [id, p] of Object.entries(places)) {
      if (p.noMarker) continue;                  // drawn by its room (the lobby elevator)
      const m = new THREE.Group();
      const [x, z] = p.marker ?? p.pos;          // a shelter's ring sits at its entrance
      m.position.set(x, 0, z);
      const ring = new THREE.Mesh(new THREE.RingGeometry(p.r - 0.18, p.r, 40),
        new THREE.MeshBasicMaterial({ color: 0x4fc3ff, transparent: true, opacity: 0.9, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.05;
      const wall = new THREE.Mesh(new THREE.CylinderGeometry(p.r, p.r, 1.6, 40, 1, true),
        new THREE.MeshBasicMaterial({ color: 0x4fc3ff, transparent: true, opacity: 0.14,
                                      side: THREE.DoubleSide, depthWrite: false }));
      wall.position.y = 0.8;
      const tag = label(p.name);
      tag.position.y = 2.6;
      m.add(ring, wall, tag);
      this.group.add(m);
      this.byId[id] = { group: m, ring, wall };
    }
    scene.add(this.group);
    this.t = 0;
  }
  // guide mode: the target place glows gold (null = all the same again)
  highlight(id) {
    if (id === this.lit) return;
    this.lit = id;
    for (const [k, m] of Object.entries(this.byId)) {
      const c = k === id ? 0xffc83d : 0x4fc3ff;
      m.ring.material.color.set(c);
      m.wall.material.color.set(c);
    }
  }
  update(dt) {           // slow pulse so the places catch the eye
    this.t += dt;
    const k = 0.1 + 0.06 * Math.sin(this.t * 3);
    for (const [id, m] of Object.entries(this.byId)) m.wall.material.opacity = id === this.lit ? 2.2 * k : k;
  }
}

export class StageHud {
  constructor(machine) {
    this.m = machine;
    this.root = document.getElementById('stage');
    this.title = this.root.querySelector('.name');
    this.timer = this.root.querySelector('.timer');
    this.steps = this.root.querySelector('.steps');
    this.sms = this.root.querySelector('.sms');
    this.todo = this.root.querySelector('.todo');
    this.hint = this.root.querySelector('.guide');
    this.guide = false;          // guide mode (guide.js): list every action and show the stage's guide line
    this.msg = document.getElementById('stage-msg');
    this.end = document.getElementById('ending');
    this.steps.innerHTML = machine.stages.map((s) => `<span>${s.name.replace('경보', '')}</span>`).join('');

    machine.on('alert', (s, attempt) => {
      this.root.hidden = false;
      this.title.textContent = attempt > 1 ? `${s.name} (다시 ${attempt - 1})` : s.name;
      this.sms.textContent = this.smsText ? this.smsText(s) : s.alert.sms;   // filled in by alerts.js
      this.root.classList.toggle('siren', s.alert.siren);
      this.hideMsg();
      this.drawSteps();
      this.drawTodo();
    });
    machine.on('action', () => this.drawTodo());
    machine.on('arrive', () => this.drawTodo());
    machine.on('clear', (s, rec) => this.showMsg('ok', `통과! ${rec.time.toFixed(1)}초`, s.summary));
    machine.on('fail', (s, info) => this.showMsg('bad', info.title, info.line));
    machine.on('ending', (records) => this.showEnding(records));
  }

  drawSteps() {
    [...this.steps.children].forEach((el, i) => {
      el.className = this.m.records[i].cleared ? 'done' : i === this.m.index ? 'now' : '';
    });
  }
  setGuide(on) {
    this.guide = on;
    if (this.m.state !== 'idle') this.drawTodo();
  }
  // actions done (with a check) and how many are left; the names of the missing ones stay hidden,
  // the 문자 and the broadcast say what to do. Guide mode lists them all, and the stage's guide line
  drawTodo() {
    const s = this.m.stage, done = s.actions.filter((a) => this.m.done.has(a));
    const left = s.actions.length - done.length;
    const span = (className, textContent) => Object.assign(document.createElement('span'), { className, textContent });
    this.hint.hidden = !this.guide;
    this.hint.textContent = s.guide;
    this.root.classList.toggle('guided', this.guide);
    this.todo.hidden = !s.actions.length;
    if (this.guide) {
      const next = s.actions.find((a) => !this.m.done.has(a));
      this.todo.replaceChildren(...s.actions.map((a) => span(this.m.done.has(a) ? 'ok' : a === next ? 'todo-item next' : 'todo-item', ACTIONS[a])));
      this.todo.classList.remove('need');
      return;
    }
    this.todo.replaceChildren(...done.map((a) => Object.assign(document.createElement('span'), { className: 'ok', textContent: ACTIONS[a] })),
      Object.assign(document.createElement('span'), { className: 'left',
        textContent: left ? `${this.m.arrived ? '도착! ' : ''}남은 행동 ${left}가지` : '행동 완료' }));
    this.todo.classList.toggle('need', this.m.arrived && left > 0);
  }
  showMsg(kind, title, text) {
    this.msg.className = kind;
    this.msg.replaceChildren(Object.assign(document.createElement('b'), { textContent: title }),
                             Object.assign(document.createElement('div'), { textContent: text }));
    this.msg.hidden = false;
    this.drawSteps();
  }
  hideMsg() { this.msg.hidden = true; }

  update() {
    if (this.m.state === 'idle' || this.m.state === 'ending') return;
    const t = Math.max(0, this.m.timeLeft);
    // while the broadcast holds the timer it simply shows the full time (Enter still starts it)
    this.timer.textContent = `${Math.floor(Math.ceil(t) / 60)}:${String(Math.ceil(t) % 60).padStart(2, '0')}`;
    this.timer.classList.toggle('low', this.m.state === 'running' && t <= 10);
  }

  showEnding(records) {
    this.root.hidden = true;
    this.hideMsg();
    const rows = records.map((r, i) => `<tr><td>${r.name}</td><td>${r.time === null ? '-' : r.time.toFixed(1) + '초'}</td>` +
      `<td>${r.fails.length}회</td><td>${this.m.stages[i].summary.split(': ')[1]}</td></tr>`).join('');
    this.end.querySelector('tbody').innerHTML = rows;
    this.end.hidden = false;
  }
  hideEnding() { this.end.hidden = true; }
}
