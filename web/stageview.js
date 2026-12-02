// What the player sees of the stage machine (stages.js):
//   - a glowing ring and a name label at every entrance (shelters) or open-air place (plaza)
//   - a top banner with only the current alert's name and the countdown
//   - guide mode: a small checklist at the top left (the stage's actions and the place to go)
//   - clear: a short celebration (big 통과!, falling confetti) before the next alert
//   - fail: a red see-through screen over the stopped game ("실패하셨습니다" and the reason), then
//     after the restart the reason and the answer stay at the top for a few seconds
//   (the ending's result screen is in quiz.js)
// All places look the same, so the markers never give the answer away
// (guide mode turns the target's ring gold and lists every action: guide.js).
import * as THREE from 'three';
import { ACTIONS, ACTION_AT } from './stages.js';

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
const RETRY_MSG = 6;     // s the reason and the answer stay at the top after a failed stage restarts
const LAST_BANNER_DELAY = 3.5;   // s of 만세 before the last 성공 banner covers the plaza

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
    this.kind = this.root.querySelector('.kind');
    this.list = document.getElementById('checklist');
    this.items = this.list.querySelector('ul');
    this.guide = false;          // guide mode (guide.js): show the checklist
    this.msg = document.getElementById('stage-msg');
    this.end = document.getElementById('ending');
    this.banner = document.getElementById('result-flash');
    this.retry = null;           // the last failure, shown again at the top after the restart
    this.note = () => {};        // f(text): one line on screen (main.js: the place note)

    machine.on('alert', (s) => {
      this.root.hidden = false;
      this.title.textContent = s.name;
      this.root.classList.toggle('siren', s.alert.siren);
      const clear = s.id === 'all-clear';                  // 경보해제: green, no blinking
      this.root.classList.toggle('clear', clear);
      this.kind.textContent = clear ? '실제상황 · 민방위 경보 해제' : '실제상황 · 민방위 경보 발령';
      this.hideBanner();
      this.hideMsg();
      if (this.retry) {          // the stage starts again: what went wrong, and the answer
        this.showMsg('bad', this.retry.title, this.retry.line);
        clearTimeout(this.msgTimer);
        this.msgTimer = setTimeout(() => this.hideMsg(), RETRY_MSG * 1000);
        this.retry = null;
      }
      this.drawList();
    });
    machine.on('action', () => this.drawList());
    machine.on('arrive', (s) => {
      this.drawList();
      // without guide mode nothing else says that something is still missing here
      const left = s.actions.filter((a) => !this.m.done.has(a)).length;
      if (left && !this.guide) this.note(`도착했습니다. 아직 해야 할 일이 ${left}가지 남았습니다.`);
    });
    machine.on('clear', (s, rec) => {
      this.drawList();
      this.hideMsg();
      const last = this.m.index + 1 >= this.m.stages.length;
      const show = () => this.showBanner(last ? 'ok low' : 'ok', last ? '성공하셨습니다!' : '통과!',
        last ? `모든 경보에서 무사히 대피했습니다 · ${rec.time.toFixed(1)}초` : `${s.name} 대응 성공 · ${rec.time.toFixed(1)}초`, s.summary,
        this.m.waitKey ? (last ? '아무 키나 누르면 결과를 봅니다' : '아무 키나 누르면 다음 경보로 넘어갑니다') : '');
      if (!last) { show(); return; }
      // the last one: first the residents' 만세 with nothing in front of it, then the banner
      // (a key press counts from when the banner shows, so it cannot skip past the cheering)
      this.m.shownAt = performance.now() + LAST_BANNER_DELAY * 1000;
      clearTimeout(this.lastTimer);
      this.lastTimer = setTimeout(() => { if (this.m.state === 'cleared') show(); }, LAST_BANNER_DELAY * 1000);
    });
    machine.on('fail', (s, info) => {
      this.hideMsg();
      this.root.hidden = false;           // the alert name and timer stay on top of the red screen
      this.showBanner('bad', '실패하셨습니다', info.title, '', this.m.waitKey ? '아무 키나 누르면 경보가 처음부터 다시 시작됩니다' : '');
    });
    machine.on('restart', (s, info) => { this.retry = info; });
    machine.on('ending', () => this.showEnding());
  }

  setGuide(on) {
    this.guide = on;
    this.drawList();
  }
  // guide mode: every action of the stage and the place to go, done ones checked, the next one gold
  drawList() {
    const running = ['running', 'cleared', 'failed'].includes(this.m.state);
    this.list.hidden = !running;
    if (this.list.hidden) return;
    const s = this.m.stage;
    // in the order they are done: what to take along, going to the place, then what to do there.
    // Without guide mode only the last word shows until it is done; the rest is a blank to fill in
    // (an underline about as long as the hidden words: "______ 챙기기")
    const label = (text, ok) => (this.guide || ok ? text : { blank: text.slice(0, text.lastIndexOf(' ')).length, rest: text.split(' ').pop() });
    const act = (a) => [label(ACTIONS[a], this.m.done.has(a)), this.m.done.has(a)];
    const there = (a) => (ACTION_AT[a] ?? s.target) === s.target;
    const rows = [...s.actions.filter((a) => !there(a)).map(act),
      [label(`${toward(this.m.places[s.target].name)} 가기`, this.m.arrived), this.m.arrived],
      ...s.actions.filter(there).map(act)];
    const next = rows.findIndex(([, ok]) => !ok);
    this.items.replaceChildren(...rows.map(([text, ok], i) => {
      const li = Object.assign(document.createElement('li'), { className: ok ? 'ok' : i === next ? 'next' : '' });
      if (typeof text === 'string') li.textContent = text;
      else {
        const b = Object.assign(document.createElement('span'), { className: 'blank' });
        b.style.width = `${Math.max(2.5, Math.min(7, text.blank * 0.75))}em`;
        li.append(b, ` ${text.rest}`);
      }
      return li;
    }));
  }
  showMsg(kind, title, text) {
    this.msg.className = kind;
    this.msg.replaceChildren(Object.assign(document.createElement('b'), { textContent: title }),
                             Object.assign(document.createElement('div'), { textContent: text }));
    this.msg.hidden = false;
  }
  hideMsg() { this.msg.hidden = true; clearTimeout(this.msgTimer); }

  // the clear / fail screen in the middle (kind 'ok' with confetti, 'bad' over a red background)
  // hint = the blinking last line (what to press)
  showBanner(kind, big, sub, small, hint = '') {
    const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls, textContent: text });
    const card = el('div', 'card', '');
    card.append(el('div', 'big', big), el('div', 'sub', sub));
    if (small) card.append(el('div', 'small', small));
    if (hint) card.append(el('div', 'hint', hint));
    const parts = [card];
    if (kind.startsWith('ok')) {
      const colors = ['#ffd35c', '#4fc3ff', '#5ee08a', '#ff7a7a', '#c99bff', '#ffffff'];
      for (let i = 0; i < 70; i++) {
        const c = el('i', 'confetti', '');
        c.style.left = `${Math.random() * 100}%`;
        c.style.background = colors[i % colors.length];
        c.style.animationDelay = `${(Math.random() * 0.6).toFixed(2)}s`;
        c.style.animationDuration = `${(1.6 + Math.random() * 1.2).toFixed(2)}s`;
        c.style.setProperty('--spin', `${Math.round(360 + Math.random() * 720) * (Math.random() < 0.5 ? -1 : 1)}deg`);
        c.style.setProperty('--drift', `${Math.round((Math.random() - 0.5) * 160)}px`);
        parts.push(c);
      }
    }
    this.banner.className = kind;
    this.banner.replaceChildren(...parts);
    this.banner.hidden = false;
  }
  hideBanner() { this.banner.hidden = true; this.banner.replaceChildren(); }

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
    this.hideBanner();
  }
  hideEnding() { this.end.hidden = true; }
}
