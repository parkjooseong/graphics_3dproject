// What the player sees of the stage machine (stages.js):
//   - a glowing ring and a name label at every entrance (shelters) or open-air place (plaza)
//   - a top banner with only the current alert's name and the countdown
//   - guide mode: a small checklist at the top left (the stage's actions and the place to go)
//   - a one-line message for clear / fail (the ending's result screen is in quiz.js)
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

// The top banner shows only the alert's name, large, and the countdown: the 문자 is on the phone
// (phonecall.js) and the broadcast is heard. Guide mode adds a small checklist at the top left.
// "집" -> "집으로", "지하 대피소" -> "지하 대피소로" (a final consonant other than ㄹ takes 으로);
// a note in brackets is dropped: "광장 (주민 집결지)" -> "광장으로"
function toward(name) {
  const w = name.replace(/\s*\(.*\)$/, '');
  const c = w.charCodeAt(w.length - 1) - 0xac00, jong = c >= 0 && c < 11172 ? c % 28 : 0;
  return w + (jong && jong !== 8 ? '으로' : '로');
}

export class StageHud {
  constructor(machine) {
    this.m = machine;
    this.root = document.getElementById('stage');
    this.title = this.root.querySelector('.name');
    this.timer = this.root.querySelector('.timer');
    this.list = document.getElementById('checklist');
    this.items = this.list.querySelector('ul');
    this.guide = false;          // guide mode (guide.js): show the checklist
    this.msg = document.getElementById('stage-msg');
    this.end = document.getElementById('ending');
    this.note = () => {};        // f(text): one line on screen (main.js: the place note)

    machine.on('alert', (s) => {
      this.root.hidden = false;
      this.title.textContent = s.name;
      this.root.classList.toggle('siren', s.alert.siren);
      this.hideMsg();
      this.drawList();
    });
    machine.on('action', () => this.drawList());
    machine.on('arrive', (s) => {
      this.drawList();
      // without guide mode nothing else says that something is still missing here
      const left = s.actions.filter((a) => !this.m.done.has(a)).length;
      if (left && !this.guide) this.note(`도착했습니다. 아직 해야 할 일이 ${left}가지 남았습니다.`);
    });
    machine.on('clear', (s, rec) => { this.drawList(); this.showMsg('ok', `통과! ${rec.time.toFixed(1)}초`, s.summary); });
    machine.on('fail', (s, info) => this.showMsg('bad', info.title, info.line));
    machine.on('ending', () => this.showEnding());
  }

  setGuide(on) {
    this.guide = on;
    this.drawList();
  }
  // guide mode: every action of the stage and the place to go, done ones checked, the next one gold
  drawList() {
    const running = ['running', 'cleared', 'failed'].includes(this.m.state);
    this.list.hidden = !this.guide || !running;
    if (this.list.hidden) return;
    const s = this.m.stage;
    const rows = s.actions.map((a) => [ACTIONS[a], this.m.done.has(a)]);
    rows.push([`${toward(this.m.places[s.target].name)} 가기`, this.m.arrived]);
    const next = rows.findIndex(([, ok]) => !ok);
    this.items.replaceChildren(...rows.map(([text, ok], i) =>
      Object.assign(document.createElement('li'), { textContent: text, className: ok ? 'ok' : i === next ? 'next' : '' })));
  }
  showMsg(kind, title, text) {
    this.msg.className = kind;
    this.msg.replaceChildren(Object.assign(document.createElement('b'), { textContent: title }),
                             Object.assign(document.createElement('div'), { textContent: text }));
    this.msg.hidden = false;
  }
  hideMsg() { this.msg.hidden = true; }

  update() {
    if (this.m.state === 'idle' || this.m.state === 'ending') return;
    const t = Math.max(0, this.m.timeLeft);
    // while the broadcast holds the timer it simply shows the full time (Enter still starts it)
    this.timer.textContent = `${Math.floor(Math.ceil(t) / 60)}:${String(Math.ceil(t) % 60).padStart(2, '0')}`;
    this.timer.classList.toggle('low', this.m.state === 'running' && t <= 10);
  }

  // the stage banner goes away; main.js runs the after-quiz and shows the result screen (quiz.js)
  showEnding() {
    this.root.hidden = true;
    this.list.hidden = true;
    this.hideMsg();
  }
  hideEnding() { this.end.hidden = true; }
}
