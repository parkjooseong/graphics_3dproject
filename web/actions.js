// What the player does after reaching a place (step 5): the objects a stage asks for.
//   경계경보  집: 라디오 켜기, 가스 밸브 잠그기, 방독면 점검
//   공습경보  집: 생존가방 챙기기 (then the underground shelter) / 지하 대피소: 라디오로 방송 듣기,
//             다친 주민 응급처치 (구급상자)
//   화생방경보 지하 대피소: 방독면 쓰기 / 위층 사무실: 문과 창문 닫기, 환기장치 끄기
//   핵 경보   지하 대피소: 환기구 막기 (비닐과 알루미늄 테이프, 낙진 차단)
//
// Only these objects are interactable (they glow yellow when picked, main.js). Clicking one walks
// the player up to it; within reach it is used. An object the current stage asks for changes
// (valve turns, bag goes on the back, windows close ...) and the stage machine counts the action
// (stages.js completeAction). Any other time it only says what it is.
//
// Every object goes back to its "before" look when a stage starts (or starts again after a
// failure), except what earlier stages already did: ?stage=3 starts with the bag on the back.
import * as THREE from 'three';
import { ROOMS } from './layout.js';

export const REACH = 1.2;
const OPEN_SASH = 1.1;        // rad, an open window sash      // m from the player to the object's box (on the ground) to use it

// ------------------------------------------------------------ small models built from primitives
const rubber = new THREE.MeshStandardMaterial({ color: 0x2a2e31, roughness: 0.75 });
const lens = new THREE.MeshStandardMaterial({ color: 0xa8d4e6, roughness: 0.08, metalness: 0.4,
                                               transparent: true, opacity: 0.8 });
const olive = new THREE.MeshStandardMaterial({ color: 0x5c6b3b, roughness: 0.6 });
const gasYellow = new THREE.MeshStandardMaterial({ color: 0xf2c230, roughness: 0.45, metalness: 0.3 });
const red = new THREE.MeshStandardMaterial({ color: 0xc62f2f, roughness: 0.5 });
const grey = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.55, metalness: 0.4 });
const dark = new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.6, metalness: 0.3 });

const mesh = (geo, mat, [x, y, z] = [0, 0, 0]) => {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
};

// 방독면: a rounded rubber face piece, two lenses and the filter canister in front (+z), about 25 cm
export function gasMask() {
  const g = new THREE.Group();
  const face = mesh(new THREE.SphereGeometry(0.1, 24, 16), rubber);
  face.scale.set(1, 1.2, 0.75);
  g.add(face);
  for (const s of [-1, 1]) {
    const l = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 20), lens, [s * 0.042, 0.035, 0.066]);
    l.rotation.x = Math.PI / 2;
    const rim = mesh(new THREE.TorusGeometry(0.036, 0.007, 8, 20), rubber, [s * 0.042, 0.035, 0.074]);
    g.add(l, rim);
  }
  const can = mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.06, 20), olive, [0, -0.07, 0.085]);
  can.rotation.x = Math.PI / 2;
  const valve = mesh(new THREE.CylinderGeometry(0.022, 0.03, 0.03, 16), rubber, [0, -0.07, 0.05]);
  valve.rotation.x = Math.PI / 2;
  const strap = mesh(new THREE.TorusGeometry(0.098, 0.008, 8, 32), rubber, [0, 0.02, -0.02]);
  g.add(can, valve, strap);
  g.name = 'gasMask';
  return g;
}

// a text plate (canvas texture)
function plate(text, w, h, { bg = '#1b1b1b', fg = '#fff', px = 120 } = {}) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = Math.round(512 * h / w);
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = fg; g.font = `bold ${px}px system-ui, "Malgun Gothic", sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const lines = text.split('\n');
  lines.forEach((t, i) => g.fillText(t, c.width / 2, c.height / 2 + (i - (lines.length - 1) / 2) * px * 1.15));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 }));
}

// LED: green when on, red when off (unlit material, so it reads as a light)
function led(r = 0.015) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), new THREE.MeshBasicMaterial({ color: 0x3ee86b }));
  m.set = (on) => m.material.color.set(on ? 0x3ee86b : 0xff3b30);
  return m;
}

// ------------------------------------------------------------ interactions
export class Interactions {
  // props: the room props from buildInteriors (kitchen stove, radio, backpack are found by name);
  // walls: buildInteriors walls (the office windows and its stair door)
  constructor(scene, machine, { props, walls }, player) {
    this.m = machine;
    this.player = player;
    this.items = {};             // action id -> { objs, state, set(done) }
    this.pickables = [];         // { obj, box } for main.js picking, like the other props
    this.colliders = [];
    this.spin = [];              // fans that turn while the ventilation runs
    this.note = () => {};        // f(text): one line on screen (main.js: the place note)
    this.sound = () => {};       // f(role, pos)
    this.root = new THREE.Group();
    this.root.name = 'interactions';
    scene.add(this.root);

    const find = (name, room) => props.find((p) => p.obj.name === name &&
      Math.abs(p.box.getCenter(new THREE.Vector3()).x - ROOMS[room].center[0]) < ROOMS[room].size[0] / 2 + 1);
    this.buildHome(find);
    this.buildShelter();
    this.buildVent();
    this.buildShelterTasks();
    this.buildOffice(walls.upstairs);
    this.attachments();

    machine.on('alert', () => this.resetForStage());
  }

  // register an object the player can click for `action`
  pick(action, obj, box = null) {
    obj.updateMatrixWorld(true);
    box ??= new THREE.Box3().setFromObject(obj);
    obj.userData.interactable = action;
    this.pickables.push({ obj, box });
  }

  add(action, objs, set, text) {
    this.items[action] = { action, objs, set, done: false, ...text };
  }

  // ---------------------------------------------------------- 집 (경계경보, 공습경보)
  buildHome(find) {
    const [cx, cz] = ROOMS.home.center;
    const northWall = cz - ROOMS.home.size[1] / 2 + 0.16;

    // radio on the kitchen cabinet: a green light when it plays
    const radio = find('radio', 'home');
    const radioLed = led(0.018);
    const rb = radio.box;
    radioLed.position.set(rb.max.x - 0.04, rb.max.y - 0.03, rb.max.z + 0.005);
    radioLed.visible = false;
    this.root.add(radioLed);
    this.pick('radio', radio.obj, radio.box);
    this.add('radio', [radio.obj], (on) => { radioLed.visible = on; }, {
      did: '라디오를 켰습니다. 방송을 계속 들으며 안내에 따릅니다.',
      info: '라디오: 정전이 되어도 건전지로 민방위 방송을 들을 수 있습니다.',
      again: '라디오에서 방송이 나오고 있습니다.', sound: ['switch', 'radio'] });   // click, then the 찌지직 of tuning in

    // gas valve: a yellow gas pipe on the wall beside the stove; open = lever along the pipe,
    // closed = lever across it (as on real 중간 밸브)
    const stove = find('kitchenStove', 'home');
    const valve = new THREE.Group();
    const sc = stove.box.getCenter(new THREE.Vector3());
    valve.position.set(sc.x + 0.28, stove.box.max.y, northWall);     // on the wall behind the stove, under the window
    const pipe = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 12), gasYellow, [0, 0.25, 0.035]);
    const hose = mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.22, 8), dark, [-0.09, 0.03, 0.05]);
    hose.rotation.z = Math.PI / 2.3;
    const body = mesh(new THREE.BoxGeometry(0.07, 0.08, 0.07), gasYellow, [0, 0.16, 0.04]);
    const lever = new THREE.Group();
    lever.position.set(0, 0.16, 0.085);
    lever.add(mesh(new THREE.BoxGeometry(0.03, 0.15, 0.02), red, [0, 0.055, 0]));
    const tag = plate('가스 밸브', 0.2, 0.07, { bg: '#f2c230', fg: '#1b1b1b', px: 120 });
    tag.position.set(-0.17, 0.38, 0.03);
    valve.add(pipe, hose, body, lever, tag);
    this.root.add(valve);
    // the valve itself is small: its pick box reaches a little further, and the stove counts too
    valve.updateMatrixWorld(true);
    this.pick('gas-valve', valve, new THREE.Box3().setFromObject(valve).expandByScalar(0.08));
    this.pick('gas-valve', stove.obj, stove.box);
    this.add('gas-valve', [valve, stove.obj], (closed) => { lever.rotation.z = closed ? -Math.PI / 2 : 0; }, {
      did: '가스 밸브를 잠갔습니다. 손잡이가 배관과 직각이면 잠긴 것입니다.',
      info: '가스 밸브: 손잡이가 배관과 나란하면 열림, 직각이면 잠김입니다.',
      again: '가스 밸브는 이미 잠겨 있습니다.', sound: 'valve' });

    // 방독면 on the dining table, lying face up; checked = set upright
    const table = find('table', 'home');
    const mask = gasMask();
    mask.scale.setScalar(1.3);
    const tc = table.box.getCenter(new THREE.Vector3());
    const top = table.box.max.y;
    this.root.add(mask);
    this.homeMask = mask;
    const setMask = (checked) => {
      mask.position.set(tc.x - 0.25, top + (checked ? 0.16 : 0.1), tc.z);
      mask.rotation.set(checked ? 0 : -Math.PI / 2, checked ? 0.4 : 0, 0);
    };
    setMask(false);
    this.pick('gear-check', mask, new THREE.Box3().setFromObject(mask).expandByScalar(0.12));
    this.add('gear-check', [mask], setMask, {
      did: '방독면을 점검했습니다. 정화통 유효기간과 끈, 렌즈에 이상이 없습니다.',
      info: '방독면: 화생방 공격 때 씁니다. 경보가 울리기 전에 미리 점검해 둡니다.',
      again: '방독면은 이미 점검했습니다.', sound: 'check' });

    // 생존가방 by the front door: taken = on the player's back
    const bag = find('backpack', 'home');
    this.bag = bag.obj;
    this.pick('survival-bag', bag.obj, bag.box);
    this.add('survival-bag', [bag.obj], (taken) => { bag.obj.visible = !taken; if (this.carryBag) this.carryBag.visible = taken; }, {
      did: '생존가방을 챙겼습니다. 물, 비상식량, 손전등, 구급약, 라디오가 들어 있습니다.',
      info: '생존가방: 물, 비상식량, 손전등, 구급약, 라디오. 대피할 때 챙깁니다.',
      again: '생존가방은 이미 메고 있습니다.', sound: 'bag' });
  }

  // ---------------------------------------------------------- 지하 대피소 (화생방경보)
  // a red 방독면 cabinet standing right in front of the foot of the stairs, facing them, three masks
  // hanging in front: the first thing seen on coming down (the camera then looks into the room)
  buildShelter() {
    const u = ROOMS.underground;
    const [ax, az] = u.inside.arrive;
    const [x, z] = [ax + 3.7, az + 2.2];            // ahead and to the left of the camera, not behind the player
    const cab = new THREE.Group();
    cab.position.set(x, 0, z);
    cab.rotation.y = Math.atan2(ax - x, az - z);    // front (+z) turned to the foot of the stairs
    const box = mesh(new THREE.BoxGeometry(1.0, 1.6, 0.36), red, [0, 0.8, 0]);
    const inner = mesh(new THREE.BoxGeometry(0.9, 1.0, 0.02), dark, [0, 0.95, 0.18]);
    const sign = plate('방독면', 0.8, 0.22, { bg: '#ffffff', fg: '#c62f2f', px: 150 });
    sign.position.set(0, 1.62 - 0.17, 0.185);
    sign.userData.sign = { title: '방독면 보관함', text: '화생방경보 때 이곳의 방독면을 꺼내 씁니다.' };
    cab.add(box, inner, sign);
    const masks = [-0.27, 0, 0.27].map((dx) => {
      const mk = gasMask();
      mk.position.set(dx, 0.95, 0.27);
      cab.add(mk);
      return mk;
    });
    this.root.add(cab);
    this.pick('gas-mask', cab);
    const b = new THREE.Box3().setFromObject(cab);
    this.colliders.push({ type: 'box', lo: [b.min.x, b.min.z], hi: [b.max.x, b.max.z], height: 1.6 });
    this.add('gas-mask', [cab], (worn) => { masks[1].visible = !worn; if (this.wornMask) this.wornMask.visible = worn; }, {
      did: '방독면을 썼습니다. 턱부터 밀착하고 끈을 조인 뒤 정화통 입구를 막고 숨을 들이쉬어 확인합니다.',
      info: '방독면 보관함: 대피소에는 주민용 방독면이 비치되어 있습니다.',
      again: '방독면을 이미 쓰고 있습니다.', sound: 'cloth' });
  }

  // ---------------------------------------------------------- 지하 대피소 (공습경보)
  // After coming down the player is not done: 국민안전24 says to keep listening to the broadcast in
  // the shelter, and the people there help each other. A portable radio on a crate by the benches,
  // and a resident sitting on a bench with a bleeding knee, a first-aid kit beside them
  // (the resident's model comes later from main.js: addInjured)
  buildShelterTasks() {
    const [cx, cz] = ROOMS.underground.center;
    // radio: a small box radio with a handle, antenna and speaker grille on a wooden crate
    const radio = new THREE.Group();
    radio.position.set(cx + 5.6, 0, cz + 7.9);
    radio.rotation.y = Math.PI;                       // faces north, into the room
    const crate = mesh(new THREE.BoxGeometry(0.6, 0.5, 0.45), new THREE.MeshStandardMaterial({ color: 0x8a6a4a, roughness: 0.8 }), [0, 0.25, 0]);
    const body = mesh(new THREE.BoxGeometry(0.42, 0.24, 0.14), red, [0, 0.62, 0]);
    const grille = mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.01, 20), dark, [-0.08, 0.62, 0.071]);
    grille.rotation.x = Math.PI / 2;
    const dial = mesh(new THREE.BoxGeometry(0.12, 0.05, 0.01), new THREE.MeshBasicMaterial({ color: 0xffe6a0 }), [0.11, 0.66, 0.071]);
    const handle = mesh(new THREE.TorusGeometry(0.1, 0.012, 6, 16, Math.PI), dark, [0, 0.74, 0]);
    const antenna = mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.45, 6), grey, [0.17, 0.92, 0]);
    antenna.rotation.z = -0.35;
    const lamp = led(0.014);
    lamp.position.set(0.16, 0.6, 0.072);
    const label = plate('라디오', 0.3, 0.09, { bg: '#24303a', fg: '#fff', px: 120 });
    label.position.set(0, 0.36, 0.228);
    radio.add(crate, body, grille, dial, handle, antenna, lamp, label);
    this.root.add(radio);
    radio.updateMatrixWorld(true);
    const rb = new THREE.Box3().setFromObject(crate);
    this.colliders.push({ type: 'box', lo: [rb.min.x, rb.min.z], hi: [rb.max.x, rb.max.z], height: 0.5 });
    this.pick('shelter-radio', radio, new THREE.Box3().setFromObject(radio).expandByScalar(0.08));
    this.add('shelter-radio', [radio], (on) => { lamp.set(on); dial.material.color.set(on ? 0xfff4c8 : 0x8a7a50); }, {
      did: '라디오를 켰습니다. 대피소 안에서도 정부의 안내 방송을 계속 들으며 다음 지시를 기다립니다.',
      info: '휴대용 라디오: 지하에서는 휴대폰이 잘 안 터질 수 있어 라디오로 방송을 듣습니다.',
      again: '라디오에서 안내 방송이 나오고 있습니다.', sound: ['switch', 'radio'] });

    // the injured resident's bench spot, with a first-aid kit on the floor beside it
    this.injuredAt = new THREE.Vector3(cx - 2.5, 0, cz + 8.0);   // the second bench from the west (interiors.js)
    const kit = new THREE.Group();
    kit.position.set(cx - 1.35, 0, cz + 7.75);
    kit.add(mesh(new THREE.BoxGeometry(0.34, 0.2, 0.22), new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 0.5 }), [0, 0.1, 0]));
    kit.add(mesh(new THREE.BoxGeometry(0.16, 0.05, 0.005), red, [0, 0.11, 0.111]));
    kit.add(mesh(new THREE.BoxGeometry(0.05, 0.16, 0.005), red, [0, 0.11, 0.111]));
    kit.add(mesh(new THREE.BoxGeometry(0.16, 0.005, 0.05), red, [0, 0.202, 0]));
    kit.add(mesh(new THREE.BoxGeometry(0.05, 0.005, 0.16), red, [0, 0.202, 0]));
    this.root.add(kit);
    this.aidKit = kit;
  }

  // the injured resident (a Kenney mini character, main.js) sitting on the bench: a red wound on the
  // knee, a white bandage once helped
  addInjured({ obj, clips }, Animator) {
    obj.position.copy(this.injuredAt);
    obj.rotation.y = Math.PI;                         // faces north, into the room
    const anim = new Animator(obj, clips);
    anim.play('sit');
    this.injured = { obj, anim, cheer: 0 };
    const k = 1 / obj.scale.x;
    const leg = obj.getObjectByName('leg-right') ?? obj;
    const wound = mesh(new THREE.BoxGeometry(0.13 * k, 0.07 * k, 0.13 * k), new THREE.MeshBasicMaterial({ color: 0xb01818 }));
    const bandage = mesh(new THREE.BoxGeometry(0.15 * k, 0.09 * k, 0.15 * k), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }));
    for (const m of [wound, bandage]) { m.position.set(0, -0.12 * k, 0.02 * k); leg.add(m); }
    bandage.visible = false;
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj).union(new THREE.Box3().setFromObject(this.aidKit)).expandByScalar(0.05);
    this.pick('first-aid', obj, box);
    this.pick('first-aid', this.aidKit, new THREE.Box3().setFromObject(this.aidKit).expandByScalar(0.1));
    this.add('first-aid', [obj, this.aidKit], (done) => {
      wound.visible = !done;
      bandage.visible = done;
      this.aidKit.visible = !done;
      if (done) { anim.play('emote-yes', { loop: false, restart: true }); this.injured.cheer = anim.duration('emote-yes'); }
      else anim.play('sit');
    }, {
      did: '구급상자로 다친 주민의 상처를 깨끗이 하고 붕대를 감았습니다. 대피소에서는 서로 돕습니다.',
      info: '다친 주민: 대피하다 무릎을 다쳤습니다. 구급상자로 응급처치를 도울 수 있습니다.',
      again: '이미 붕대를 감아 드렸습니다.', sound: ['bag', 'cloth'] });
  }

  // ---------------------------------------------------------- 지하 대피소 (핵 경보)
  // an air vent high on the north wall with a roll of aluminium tape and folded plastic sheet on a
  // small box under it. Sealed = the sheet covers the grille, taped down on all four edges
  buildVent() {
    const u = ROOMS.underground;
    const x = u.center[0] + 4.8, z = u.center[1] - u.size[1] / 2 + 0.16;   // north wall, between two columns
    const vent = new THREE.Group();
    vent.position.set(x, 0, z);
    const W = 0.9, H = 0.55, Y = 1.75;
    vent.add(mesh(new THREE.BoxGeometry(W + 0.08, H + 0.08, 0.05), grey, [0, Y, 0.025]));
    for (let i = 0; i < 6; i++) {                     // slanted slats of the grille
      const slat = mesh(new THREE.BoxGeometry(W - 0.06, 0.035, 0.07), dark, [0, Y - H / 2 + 0.07 + i * 0.083, 0.06]);
      slat.rotation.x = -0.6;
      vent.add(slat);
    }
    const label = plate('환기구', 0.42, 0.12, { bg: '#24303a', fg: '#fff', px: 120 });
    label.position.set(0, Y + H / 2 + 0.14, 0.03);
    // the cover: a milky plastic sheet and four strips of aluminium tape
    const sheetMat = new THREE.MeshStandardMaterial({ color: 0xe8eef2, roughness: 0.35, transparent: true, opacity: 0.82 });
    const tapeMat = new THREE.MeshStandardMaterial({ color: 0xc9ced3, roughness: 0.25, metalness: 0.85 });
    const cover = new THREE.Group();
    cover.add(mesh(new THREE.BoxGeometry(W + 0.2, H + 0.2, 0.01), sheetMat, [0, Y, 0.105]));
    for (const [w, h, dx, dy] of [[W + 0.3, 0.07, 0, H / 2 + 0.1], [W + 0.3, 0.07, 0, -H / 2 - 0.1],
                                  [0.07, H + 0.3, W / 2 + 0.1, 0], [0.07, H + 0.3, -W / 2 - 0.1, 0]]) {
      cover.add(mesh(new THREE.BoxGeometry(w, h, 0.012), tapeMat, [dx, Y + dy, 0.115]));
    }
    // supplies on a box below: a roll of tape and a folded sheet (gone once used)
    const crate = mesh(new THREE.BoxGeometry(0.55, 0.45, 0.4), new THREE.MeshStandardMaterial({ color: 0x8a6a4a, roughness: 0.8 }), [0, 0.225, 0.3]);
    const roll = mesh(new THREE.TorusGeometry(0.06, 0.03, 10, 20), tapeMat, [-0.12, 0.48, 0.3]);
    roll.rotation.x = Math.PI / 2;
    const folded = mesh(new THREE.BoxGeometry(0.24, 0.05, 0.2), sheetMat, [0.1, 0.475, 0.3]);
    const supplies = new THREE.Group();
    supplies.add(roll, folded);
    vent.add(label, cover, crate, supplies);
    this.root.add(vent);
    vent.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(crate);
    this.colliders.push({ type: 'box', lo: [b.min.x, b.min.z], hi: [b.max.x, b.max.z], height: 0.45 });
    this.pick('seal-vents', vent, new THREE.Box3().setFromObject(vent).expandByScalar(0.05));
    this.add('seal-vents', [vent], (sealed) => { cover.visible = sealed; supplies.visible = !sealed; }, {
      did: '비닐로 환기구를 덮고 알루미늄 테이프로 틈을 막았습니다. 낙진이 들어오지 않습니다.',
      info: '환기구: 바깥 공기가 들어오는 곳입니다. 핵 공격 뒤에는 막아서 낙진이 들어오지 않게 합니다.',
      again: '환기구는 이미 막혀 있습니다.', sound: 'cloth' });
  }

  // ---------------------------------------------------------- 위층 사무실 (화생방경보)
  buildOffice(walls) {
    const r = ROOMS.upstairs, [cx, cz] = r.center;
    // windows: the Furniture Kit window has its sash as a child node ("window") hinged on its left
    // edge: open = swung into the room, closed = flush. The open stair doorway gets a door leaf.
    const sashes = [], holders = [];
    let doorway = null;
    for (const g of Object.values(walls)) {
      for (const h of g.children) {
        const sash = h.userData.piece === 'win' && h.getObjectByName('window');
        if (sash) { sashes.push(sash); holders.push(h); }
        if (h.userData.piece === 'open') doorway = h;
      }
    }
    const leaf = mesh(new THREE.BoxGeometry(0.9, 2.05, 0.05),
      new THREE.MeshStandardMaterial({ color: 0x8a6a4a, roughness: 0.7 }), [0, 1.025, 0]);
    const knob = mesh(new THREE.SphereGeometry(0.035, 10, 8), grey, [0.33, 1.0, 0.05]);
    leaf.add(knob);
    leaf.visible = false;
    doorway?.add(leaf);
    for (const h of holders) this.pick('close-windows', h);
    this.add('close-windows', holders, (closed) => {
      for (const w of sashes) w.rotation.y = closed ? 0 : OPEN_SASH;
      leaf.visible = closed;
    }, {
      did: '문과 창문을 모두 닫았습니다. 오염된 공기가 들어오지 않게 틈을 막습니다.',
      info: '창문: 화학 가스가 들어오지 않게 하려면 닫아야 합니다.',
      again: '문과 창문은 이미 닫혀 있습니다.', sound: 'window' });

    // ventilation: a control panel on the north wall between the two desks, a wall fan above it.
    // That wall is in full view on coming in by the stair door (on the west wall by the door it was
    // behind the camera, its wall cut away, and the fan looked like a ring on the floor)
    const px = cx - 0.2, wallZ = cz - r.size[1] / 2 + 0.16;
    const vent = new THREE.Group();
    vent.position.set(px, 0, wallZ);        // faces into the room (+z)
    const panel = mesh(new THREE.BoxGeometry(0.42, 0.55, 0.06), grey, [0, 1.35, 0.03]);
    const label = plate('환기장치', 0.36, 0.1, { bg: '#24303a', fg: '#fff', px: 110 });
    label.position.set(0, 1.55, 0.062);
    const sw = new THREE.Group();
    sw.position.set(0, 1.3, 0.065);
    sw.add(mesh(new THREE.BoxGeometry(0.08, 0.14, 0.03), dark, [0, 0.03, 0]));
    const lamp = led(0.018);
    lamp.position.set(0.12, 1.3, 0.07);
    const fanFrame = mesh(new THREE.TorusGeometry(0.28, 0.035, 10, 32), grey, [0, 2.15, 0.04]);
    const fan = new THREE.Group();
    fan.position.set(0, 2.15, 0.05);
    for (let i = 0; i < 4; i++) {
      const blade = mesh(new THREE.BoxGeometry(0.08, 0.24, 0.01), dark, [0, 0.13, 0]);
      const arm = new THREE.Group();
      arm.rotation.z = i * Math.PI / 2;
      blade.rotation.y = 0.5;
      arm.add(blade);
      fan.add(arm);
    }
    fan.add(mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.04, 12), dark).rotateX(Math.PI / 2));
    vent.add(panel, label, sw, lamp, fanFrame, fan);
    this.root.add(vent);
    this.spin.push(fan);
    vent.updateMatrixWorld(true);
    this.pick('ventilation-off', vent, new THREE.Box3().setFromObject(panel).expandByScalar(0.1)
      .union(new THREE.Box3().setFromObject(fanFrame)));
    this.add('ventilation-off', [vent], (off) => {
      fan.userData.on = !off;
      sw.rotation.x = off ? 0.6 : -0.6;
      lamp.set(!off);
    }, {
      did: '환기장치를 껐습니다. 바깥 공기가 들어오지 않습니다.',
      info: '환기장치: 바깥 공기를 실내로 들여보냅니다.',
      again: '환기장치는 이미 꺼져 있습니다.', sound: 'switch' });
  }

  // the bag on the player's back and the mask on the face (hidden until taken)
  attachments() {
    const o = this.player.obj;
    const k = 1 / o.scale.x;               // bone space is in model units: give sizes in metres
    const torso = o.getObjectByName('torso') ?? o, head = o.getObjectByName('head') ?? o;
    this.carryBag = this.bag.clone(true);
    this.carryBag.position.set(0, 0.2 * k, -0.27 * k);
    this.carryBag.rotation.set(0, 0, 0);
    this.carryBag.scale.multiplyScalar(k * 1.1);
    this.carryBag.visible = false;
    torso.add(this.carryBag);
    this.wornMask = gasMask();
    this.wornMask.scale.setScalar(k * 2);
    this.wornMask.position.set(0, 0.3 * k, 0.4 * k);
    this.wornMask.visible = false;
    head.add(this.wornMask);
  }

  // ---------------------------------------------------------- state
  stageOf(action) { return this.m.stages.findIndex((s) => s.actions.includes(action)); }

  // a stage (re)starts: what it asks for goes back to "not done"; earlier stages' results stay
  resetForStage() {
    for (const it of Object.values(this.items)) {
      const i = this.stageOf(it.action);
      it.done = i >= 0 && i < this.m.index;
      it.set(it.done);
    }
  }

  itemOf(obj) { return this.items[obj?.userData.interactable] ?? null; }

  // the player reached the object: do it if the stage asks for it now, otherwise explain it
  use(obj) {
    const it = this.itemOf(obj);
    if (!it) return;
    const where = new THREE.Box3().setFromObject(obj).getCenter(new THREE.Vector3());
    if (it.done) { this.note(it.again); return; }
    const s = this.m.stage;
    if (this.m.state !== 'running' || !s.actions.includes(it.action)) { this.note(it.info); return; }
    it.done = true;
    it.set(true);
    for (const role of [].concat(it.sound)) this.sound(role, where);
    this.note(it.did);
    this.m.completeAction(it.action);
  }

  update(dt) {
    for (const f of this.spin) if (f.userData.on !== false) f.rotation.z -= dt * 9;
    const p = this.injured;
    if (p) {
      if (p.cheer > 0 && (p.cheer -= dt) <= 0) p.anim.play('sit');   // nods thanks, then sits again
      p.anim.update(dt);
    }
  }
}

// distance on the ground from (x, z) to a box, 0 inside it
export function groundDistance(pos, box) {
  const dx = Math.max(box.min.x - pos.x, 0, pos.x - box.max.x);
  const dz = Math.max(box.min.z - pos.z, 0, pos.z - box.max.z);
  return Math.hypot(dx, dz);
}

// where to walk to use an object: in front of the box, on the player's side
export function approachPoint(pos, box, gap = 0.7) {
  const cx = THREE.MathUtils.clamp(pos.x, box.min.x, box.max.x);
  const cz = THREE.MathUtils.clamp(pos.z, box.min.z, box.max.z);
  const d = new THREE.Vector2(pos.x - cx, pos.z - cz);
  if (d.lengthSq() < 1e-6) return new THREE.Vector3(pos.x, 0, pos.z);
  d.normalize().multiplyScalar(gap);
  return new THREE.Vector3(cx + d.x, 0, cz + d.y);
}
