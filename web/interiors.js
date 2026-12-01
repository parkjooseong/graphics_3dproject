// Shelter interiors and the doors that lead into them (layout.js has the positions).
//
//   buildInteriors()  loads the room models (Kenney Furniture Kit walls and furniture for the
//                     house and the upper floor, a parking garage with concrete walls, a blast
//                     door and stairs for the underground shelter) and returns their colliders
//   Doorways          entrance / exit rings: fade to black, move the player, fade back in
//   Lighting          switches sky, fog, sun and fill lights between the town and a room
//   cutaway()         lowers the walls between the camera and the player, so a third-person
//                     camera can look into a room that has no ceiling
import * as THREE from 'three';
import { ELEVATOR, floorHeight, ROOMS, roomAt, STAIRS } from './layout.js';
import { makeCollider } from './physics.js';

const MODELS = '../assets/models/';
const FURN = 'kenney-furniture-kit/';
const WALL_H = 2.58;           // Furniture Kit wall (1.29) at scale 2
const FS = 2;                  // Furniture Kit scale: 1 kit unit = 2 m, so furniture fits a 1.7 m character

// [model, dx, dz, rotY (deg), { s: scale | h: fit height, y: lift }]
// (dx, dz) = centre of the model's footprint, relative to the room centre
const FURNISH = {
  home: [
    // kitchen on the north wall: the stove is where the gas valve goes in the next step
    [FURN + 'kitchenFridge.glb', -3.45, -3.6, 0, { s: FS }],
    [FURN + 'kitchenSink.glb', -2.55, -3.5, 0, { s: FS }],
    [FURN + 'kitchenStove.glb', -1.69, -3.5, 0, { s: FS }],
    [FURN + 'kitchenCabinet.glb', -0.83, -3.5, 0, { s: FS }],
    [FURN + 'radio.glb', -0.83, -3.6, 0, { s: FS, y: 0.9 }],
    [FURN + 'table.glb', 2.2, -2.3, 0, { s: FS }],
    [FURN + 'chair.glb', 1.6, -1.4, 180, { s: FS }],
    [FURN + 'chair.glb', 2.8, -1.4, 180, { s: FS }],
    // living room
    [FURN + 'rugRectangle.glb', -1.9, 0.6, 90, { s: FS }],
    [FURN + 'loungeSofa.glb', -3.4, 0.6, 90, { s: FS }],
    [FURN + 'tableCoffee.glb', -1.9, 0.6, 90, { s: FS }],
    [FURN + 'cabinetTelevision.glb', -0.1, 0.6, -90, { s: FS }],
    [FURN + 'televisionModern.glb', -0.1, 0.6, -90, { s: FS, y: 0.62 }],
    [FURN + 'bookcaseOpen.glb', 3.65, 1.6, -90, { s: FS }],
    [FURN + 'pottedPlant.glb', 3.4, 3.4, 0, { s: FS }],
    [FURN + 'lampRoundFloor.glb', -3.5, 3.4, 0, { s: FS }],
    ['supplies/backpack.glb', 0.4, 3.45, 180, { h: 0.55 }],         // 생존가방 by the door
  ],
  upstairs: [
    // a small office on an upper floor of the east shops
    [FURN + 'desk.glb', -1.6, -3.2, 0, { s: FS }],
    [FURN + 'computerScreen.glb', -1.6, -3.45, 0, { s: FS, y: 0.76 }],
    [FURN + 'chairDesk.glb', -1.6, -2.3, 180, { s: FS }],
    [FURN + 'desk.glb', 1.2, -3.2, 0, { s: FS }],
    [FURN + 'computerScreen.glb', 1.2, -3.45, 0, { s: FS, y: 0.76 }],
    [FURN + 'chairDesk.glb', 1.2, -2.3, 180, { s: FS }],
    [FURN + 'radio.glb', -1.05, -3.3, 0, { s: FS, y: 0.76 }],
    [FURN + 'bookcaseOpen.glb', 4.65, -2.2, -90, { s: FS }],
    [FURN + 'bookcaseOpen.glb', 4.65, -1.2, -90, { s: FS }],
    [FURN + 'loungeSofa.glb', 2.2, 3.4, 180, { s: FS }],
    [FURN + 'tableCoffee.glb', 2.2, 2.1, 0, { s: FS }],
    [FURN + 'cardboardBoxClosed.glb', 4.4, 3.3, 15, { s: FS }],
    [FURN + 'cardboardBoxClosed.glb', 4.4, 2.7, -10, { s: FS }],
    [FURN + 'pottedPlant.glb', -4.4, 3.4, 0, { s: FS }],
    [FURN + 'pottedPlant.glb', 4.4, -3.4, 0, { s: FS }],
    ['supplies/water_bottle.glb', 2.0, 2.1, 0, { h: 0.3, y: 0.46 }],
    ['supplies/first_aid.glb', 2.5, 2.1, 30, { h: 0.25, y: 0.46 }],
  ],
  lobby: [
    // ground floor of the east shops: stairs on the west wall, elevator on the east wall (built below)
    [FURN + 'pottedPlant.glb', 69.0 - 70, 164.4 - 160, 0, { s: FS }],
    [FURN + 'pottedPlant.glb', 75.4 - 70, 164.4 - 160, 0, { s: FS }],
    [FURN + 'loungeSofa.glb', 3.0, -4.3, 0, { s: FS }],
    [FURN + 'tableCoffee.glb', 3.0, -3.2, 0, { s: FS }],
    [FURN + 'cardboardBoxClosed.glb', -2.6, -4.4, 10, { s: FS }],
  ],
  underground: [
    ['shelter/parking_garage.glb', 0, 0, 0, { s: 1 }],              // floor, parking lines and columns
    ['shelter/concrete_stairs.glb', -7.75, -7.75, 180, { h: 3.9 }],  // the way down from the subway entrance
    ['shelter/bunker_metal_door.glb', -3.6, -8.35, 0, { h: 2.3 }],     // blast door, left open
    ['signs/exit_sign_lowpoly.glb', -5.0, -8.4, 0, { h: 0.4, y: 2.7, sign: {           // over the way out
      title: '비상구 유도등', text: '밖으로 나가는 출구입니다. 정전이 되어도 보이도록 초록 불이 켜져 있습니다.' } }],
    ['supplies/fire_extinguisher.glb', -2.3, -8.2, 0, { h: 0.6 }],
    // bunks on the east wall, benches on the south wall
    ['shelter/bunk_bed.glb', 8.6, -5.6, 0, { h: 2.1 }],
    ['shelter/bunk_bed.glb', 8.6, -1.6, 0, { h: 2.1 }],
    ['shelter/bunk_bed.glb', 8.6, 2.4, 0, { h: 2.1 }],
    ['shelter/bench.glb', -5.5, 8.0, 180, { h: 0.85 }],
    ['shelter/bench.glb', -2.5, 8.0, 180, { h: 0.85 }],
    ['shelter/bench.glb', 0.5, 8.0, 180, { h: 0.85 }],
    ['shelter/bench.glb', 3.5, 8.0, 180, { h: 0.85 }],
    // emergency supplies in the south-west corner
    ['supplies/crate.glb', -8.9, 7.7, 0, { h: 0.6 }],
    ['supplies/crate.glb', -8.9, 6.9, 10, { h: 0.6 }],
    ['supplies/crate.glb', -8.1, 7.7, -5, { h: 0.6 }],
    ['supplies/crate.glb', -8.9, 7.7, 20, { h: 0.6, y: 0.6 }],
    ['supplies/water_bottle.glb', -8.2, 6.9, 0, { h: 0.3 }],
    ['supplies/water_bottle.glb', -7.95, 6.95, 0, { h: 0.3 }],
    ['supplies/water_bottle.glb', -8.1, 6.65, 0, { h: 0.3 }],
    ['supplies/can.glb', -8.1, 7.65, 0, { h: 0.12, y: 0.6 }],
    ['supplies/first_aid.glb', -8.9, 6.9, 0, { h: 0.25, y: 0.6 }],
    ['supplies/flashlight.glb', -8.15, 7.75, 40, { s: 0.012, y: 0.64 }],
  ],
};

// walls: one list per side, pieces of 2 m from the west (north/south) or north (east/west) end
//   w = wall, win = window, door = doorway with a closed door, open = doorway left open
const WALLS = {
  home: { north: ['w', 'win', 'win', 'w'], south: ['w', 'door', 'win', 'w'],
          west: ['w', 'win', 'w', 'w'], east: ['w', 'w', 'win', 'w'] },
  lobby: { north: ['w', 'w', 'win', 'win', 'w', 'w'], south: ['win', 'w', 'w', 'door', 'w', 'win'],
           west: ['w', 'w', 'w', 'w', 'w'], east: ['w', 'w', 'w', 'win', 'w'] },
  upstairs: { north: ['win', 'win', 'w', 'win', 'win'], south: ['w', 'win', 'w', 'win', 'w'],
              west: ['w', 'open', 'w', 'w'], east: ['w', 'w', 'win', 'w'] },
};
const PIECE = { w: 'wall.glb', win: 'wallWindow.glb', door: 'wallDoorway.glb', open: 'wallDoorway.glb' };

// how each room is lit (the town uses the scene's own sky, fog and sun)
const LIGHT = {
  home:        { bg: '#20242b', sun: 0.3, env: 0.35, fill: [[0, 0, 0xffe2b8, 10]] },
  lobby:       { bg: '#20242b', sun: 0.3, env: 0.4,  fill: [[-2, 0, 0xfff1dc, 14], [3, 0, 0xfff1dc, 10]] },
  upstairs:    { bg: '#20242b', sun: 0.3, env: 0.4,  fill: [[0, 0, 0xfff1dc, 12]] },
  underground: { bg: '#0b0d10', sun: 0.12, env: 0.3, fill: [[-5, -4, 0xdfeeff, 30], [4, -4, 0xdfeeff, 30],
                                                           [-5, 4, 0xdfeeff, 30], [4, 4, 0xdfeeff, 30]] },
};

// a model with its footprint centred on the origin and its lowest point at y = 0
async function loadFitted(loader, cache, rel, { s, h } = {}) {
  if (!cache.has(rel)) cache.set(rel, loader.loadAsync(MODELS + rel));
  const src = (await cache.get(rel)).scene.clone(true);
  const box = new THREE.Box3().setFromObject(src);
  const size = box.getSize(new THREE.Vector3());
  const k = h ? h / size.y : s ?? 1;
  const c = box.getCenter(new THREE.Vector3());
  src.position.set(-c.x, -box.min.y, -c.z);
  const fit = new THREE.Group();
  fit.add(src);
  fit.scale.setScalar(k);
  fit.name = rel.split('/').pop().replace('.glb', '');
  fit.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  return fit;
}

// the garage model has its columns baked into one mesh: find them as clusters of high vertices
function columnColliders(obj) {
  obj.updateMatrixWorld(true);
  // a column reaches from the floor to the ceiling: keep cells with both low and high vertices
  // (the light tubes hang high only, the parking lines lie low only)
  const low = new Set(), high = new Set(), v = new THREE.Vector3(), CELL = 0.25;
  obj.traverse((o) => {
    if (!o.isMesh) return;
    const p = o.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
      const key = `${Math.floor(v.x / CELL)},${Math.floor(v.z / CELL)}`;
      if (v.y < 0.5 && v.y > 0.05) low.add(key);
      if (v.y > 2.5) high.add(key);
    }
  });
  const cells = new Map([...high].filter((k) => low.has(k)).map((k) => [k, true]));
  const seen = new Set(), out = [];
  for (const key of cells.keys()) {
    if (seen.has(key)) continue;
    const stack = [key], pts = [];
    seen.add(key);
    while (stack.length) {
      const k = stack.pop(), [i, j] = k.split(',').map(Number);
      pts.push([i, j]);
      for (let di = -4; di <= 4; di++) for (let dj = -4; dj <= 4; dj++) {    // corners of one column are < 1 m apart
        const n = `${i + di},${j + dj}`;
        if (cells.has(n) && !seen.has(n)) { seen.add(n); stack.push(n); }
      }
    }
    const xs = pts.map((q) => q[0]), zs = pts.map((q) => q[1]);
    const lo = [Math.min(...xs) * CELL, Math.min(...zs) * CELL], hi = [(Math.max(...xs) + 1) * CELL, (Math.max(...zs) + 1) * CELL];
    if (hi[0] - lo[0] > 1.5 || hi[1] - lo[1] > 1.5) continue;      // not a column (a wall or a sign)
    out.push({ type: 'box', lo, hi, height: 3.9 });
  }
  return out;
}

export function label(text, w, h, { bg = '#1f7a3a', fg = '#fff', font = 'bold 120px' } = {}) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = Math.round(1024 * h / w);
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = fg; g.lineWidth = 14; g.strokeRect(18, 18, c.width - 36, c.height - 36);
  g.fillStyle = fg; g.font = `${font} system-ui, "Malgun Gothic", sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const lines = text.split('\n');
  lines.forEach((t, i) => g.fillText(t, c.width / 2, c.height / 2 + (i - (lines.length - 1) / 2) * 140));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }));
}

// side -> where the wall runs, its outward normal, and its rotation
function sideFrame(room, side) {
  const [cx, cz] = room.center, [W, D] = room.size;
  return {
    north: { len: W, start: [cx - W / 2, cz - D / 2], dir: [1, 0], rot: 0 },
    south: { len: W, start: [cx - W / 2, cz + D / 2], dir: [1, 0], rot: Math.PI },
    west:  { len: D, start: [cx - W / 2, cz - D / 2], dir: [0, 1], rot: Math.PI / 2 },
    east:  { len: D, start: [cx + W / 2, cz - D / 2], dir: [0, 1], rot: -Math.PI / 2 },
  }[side];
}

const SIDES = ['north', 'south', 'west', 'east'];

export async function buildInteriors(scene, loader) {
  const cache = new Map();
  const root = new THREE.Group();
  root.name = 'interiors';
  scene.add(root);
  const props = [], colliders = [], walls = {}, exitTags = [];

  for (const [id, room] of Object.entries(ROOMS)) {
    const [cx, cz] = room.center, [W, D] = room.size;
    walls[id] = {};
    // furniture and supplies
    for (const [model, dx, dz, rot, opt = {}] of FURNISH[id]) {
      const obj = await loadFitted(loader, cache, model, opt);
      obj.position.set(cx + dx, opt.y ?? 0, cz + dz);
      obj.rotation.y = THREE.MathUtils.degToRad(rot);
      if (opt.sign) obj.userData.sign = opt.sign;      // outlined when the mouse is on it (signs.js)
      root.add(obj);
      obj.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(obj);
      // the garage is the whole shelter (floor, ceiling, columns): picking it would hide everything inside
      if (!model.includes('parking_garage')) props.push({ obj, box });
      if (model.includes('parking_garage')) colliders.push(...columnColliders(obj));
      else if (!opt.y) {
        const c = makeCollider(obj.name, box, obj.position);
        if (c) colliders.push(c);
      }
    }

    // walls: Furniture Kit pieces in the house and office, painted concrete underground
    for (const side of SIDES) {
      const f = sideFrame(room, side);
      const g = new THREE.Group();
      g.userData.side = side;
      root.add(g);
      walls[id][side] = g;
      if (WALLS[id]) {
        WALLS[id][side].forEach((kind, i) => g.add(...wallPiece(kind, f, i)));
      } else {
        g.add(concreteWall(f));
      }
      const t = 0.15;     // collider: a thin box along the whole side
      const a = f.start, b = [a[0] + f.dir[0] * f.len, a[1] + f.dir[1] * f.len];
      colliders.push({ type: 'box', lo: [Math.min(a[0], b[0]) - t, Math.min(a[1], b[1]) - t],
                       hi: [Math.max(a[0], b[0]) + t, Math.max(a[1], b[1]) + t], height: WALL_H });
    }

    // floor (the garage brings its own)
    if (id !== 'underground') {
      const floor = new THREE.Mesh(new THREE.BoxGeometry(W, 0.1, D),
        new THREE.MeshStandardMaterial({ color: id === 'home' ? 0xc9a27a : 0xb8bcc2, roughness: 0.85 }));
      floor.position.set(cx, -0.05, cz);
      floor.receiveShadow = true;
      root.add(floor);
    }
  }

  // Furniture Kit wall pieces are loaded once; wallPiece() clones them
  const pieces = {};
  for (const k of Object.keys(PIECE)) pieces[k] = await loadFitted(loader, cache, FURN + PIECE[k], { s: FS });
  pieces.doorLeaf = await loadFitted(loader, cache, FURN + 'doorway.glb', { s: FS });
  for (const id of Object.keys(WALLS)) {
    for (const side of SIDES) {
      for (const holder of walls[id][side].children) {
        if (!holder.userData.piece) continue;
        const m = pieces[holder.userData.piece].clone(true);
        holder.add(m);
        // a window piece stays standing (see-through) when its wall goes down (cutaway):
        // it needs its own materials, the kit's are shared by every copy
        if (holder.userData.piece === 'win') m.traverse((o) => { if (o.isMesh) o.material = o.material.clone(); });
        if (holder.userData.piece === 'door') {
          const leaf = pieces.doorLeaf.clone(true);
          holder.add(leaf);
        }
      }
    }
  }

  // signs in the underground shelter
  const u = ROOMS.underground;
  const sign = label('민방위 대피소\n주민 대피시설', 3.2, 1.2);
  sign.position.set(u.center[0] + 1, 2.4, u.center[1] + u.size[1] / 2 - 0.17);
  sign.rotation.y = Math.PI;
  sign.userData.sign = { title: '민방위 대피소 표지', text: '정부가 지정한 주민 대피시설입니다. 경보가 해제될 때까지 이곳에 머무릅니다.' };
  walls.underground.south.add(sign);
  const rule = label('방송을 계속 들으세요\n안내에 따라 행동하세요', 2.6, 1.0, { bg: '#f2c230', fg: '#1b1b1b', font: 'bold 96px' });
  rule.position.set(u.center[0] - u.size[0] / 2 + 0.17, 2.0, u.center[1] + 1.5);
  rule.rotation.y = Math.PI / 2;
  rule.userData.sign = { title: '대피소 행동 안내', text: '라디오와 민방위 방송을 계속 들으며 안내에 따라 행동합니다.' };
  walls.underground.west.add(rule);

  // the way out of every room: a green ring and a label, like the entrance rings in the town.
  // A room entered from another room (the upper floor, from the lobby stairs) also gets a ring
  // there, and the elevator gets one: the two ways up look alike, so the player has to choose.
  const ringAt = ([x, z], r, text, color) => {
    const y = floorHeight(x, z);
    const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.12, r, 32),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, y + 0.03, z);
    const tag = tagSprite(text, color);
    tag.position.set(x, y + 2.2, z);
    root.add(ring, tag);
    exitTags.push(tag);
  };
  for (const r of Object.values(ROOMS)) {
    ringAt(r.inside.at, r.inside.r, r.exitTag ?? '나가기', 0x3fdc7a);
    if (r.entryTag) ringAt(r.outside.at, r.outside.r, r.entryTag, 0x4fc3ff);
  }
  ringAt(ELEVATOR.at, ELEVATOR.r, ELEVATOR.name, 0x4fc3ff);
  const stairTag = tagSprite('계단', 0x4fc3ff);
  stairTag.position.set((STAIRS.x[0] + STAIRS.x[1]) / 2, 2.0, STAIRS.foot + 0.5);
  root.add(stairTag);
  exitTags.push(stairTag);

  // the two ways up in the lobby
  colliders.push(...await buildStairs(root, loader, cache));
  colliders.push(...await buildElevator(root, loader, cache));

  return { root, props, colliders, walls, exitTags };
}

function tagSprite(text, color = 0x3fdc7a) {
  const c = document.createElement('canvas');
  c.width = 384; c.height = 72;
  const g = c.getContext('2d');
  const k = new THREE.Color(color).multiplyScalar(0.45);
  g.fillStyle = `rgba(${k.r * 255 | 0}, ${k.g * 255 | 0}, ${k.b * 255 | 0}, 0.85)`;
  g.font = 'bold 38px system-ui, "Malgun Gothic", sans-serif';
  const w = Math.min(376, g.measureText(text).width + 56);
  g.beginPath(); g.roundRect(192 - w / 2, 4, w, 64, 18); g.fill();
  g.fillStyle = '#fff';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 192, 38);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false }));
  sp.scale.set(2.1, 0.4, 1);
  return sp;
}

// ------------------------------------------------------------ stairs and elevator in the lobby
const STAIR_MODEL = 'building/staircase.glb';      // 13 steps, 0.845 rise / 1.0 run per step (model units)
const ELEVATOR_MODEL = 'building/elevator.glb';
const steel = new THREE.MeshStandardMaterial({ color: 0xb9bec4, metalness: 0.8, roughness: 0.35 });
const frameMat = new THREE.MeshStandardMaterial({ color: 0x5a5f66, metalness: 0.5, roughness: 0.5 });

// the staircase model stretched onto STAIRS (layout.js), a landing slab at the top, and a railing
async function buildStairs(root, loader, cache) {
  const s = STAIRS, out = [];
  const stairs = await loadFitted(loader, cache, STAIR_MODEL, { s: 1 });
  const box = new THREE.Box3().setFromObject(stairs);
  const size = box.getSize(new THREE.Vector3());
  // top tread of the model is at 11.12 of its 14.34 height; it ends at the model's far (-z) end
  const sy = s.height / 11.12, sz = (s.foot - s.top) / (size.z - 1.2), sx = (s.x[1] - s.x[0]) / size.x;
  stairs.scale.set(sx, sy, sz);
  stairs.position.set((s.x[0] + s.x[1]) / 2, 0, s.foot - size.z * sz / 2);
  root.add(stairs);
  // landing: from the top tread to the north wall
  const slab = new THREE.Mesh(new THREE.BoxGeometry(s.x[1] - s.x[0], 0.25, s.top - s.end),
    new THREE.MeshStandardMaterial({ color: 0xd8d4cc, roughness: 0.85 }));
  slab.position.set((s.x[0] + s.x[1]) / 2, s.height - 0.125, (s.top + s.end) / 2);
  slab.castShadow = slab.receiveShadow = true;
  const under = new THREE.Mesh(new THREE.BoxGeometry(s.x[1] - s.x[0], s.height - 0.25, s.top - s.end),
    new THREE.MeshStandardMaterial({ color: 0xcfcac2, roughness: 0.95 }));
  under.position.set((s.x[0] + s.x[1]) / 2, (s.height - 0.25) / 2, (s.top + s.end) / 2);
  root.add(slab, under);
  // railing along the open (east) side of the landing
  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, s.top - s.end), frameMat);
  rail.position.set(s.x[1] - 0.03, s.height + 0.9, (s.top + s.end) / 2);
  root.add(rail);
  for (let z = s.end + 0.2; z < s.top; z += 0.55) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.9, 0.04), frameMat);
    post.position.set(s.x[1] - 0.03, s.height + 0.45, z);
    root.add(post);
  }
  // the stairs can only be climbed from the foot: the east side is closed off (the railing)
  out.push({ type: 'box', lo: [s.x[1], s.end], hi: [s.x[1] + 0.15, s.foot - 0.6], height: s.height + 1 });
  return out;
}

// the elevator: a model when assets/models/building/elevator.glb is there, otherwise steel
// doors in a frame; a call button, the floor display and the usual warning sign around it
async function buildElevator(root, loader, cache) {
  const [wx, wz] = ELEVATOR.wall;
  const g = new THREE.Group();
  g.position.set(wx, 0, wz);
  g.rotation.y = -Math.PI / 2;          // faces west, into the lobby
  root.add(g);
  let model = null, front = 0.12, doors = null;
  try { model = await loadFitted(loader, cache, ELEVATOR_MODEL, { h: 2.5 }); } catch { /* no model yet */ }
  if (model) {
    // the model is a whole 2.5 m cabin with its doors on +z: sink it into the wall so only the
    // front stands out, like a shaft behind the wall
    const b = new THREE.Box3().setFromObject(model);
    front = 0.6;
    model.position.z = front - (b.max.z - b.min.z) / 2;
    g.add(model);
    const clip = (await cache.get(ELEVATOR_MODEL)).animations.find((a) => /open/i.test(a.name));
    if (clip) {
      const mixer = new THREE.AnimationMixer(model);
      const act = mixer.clipAction(clip);
      act.setLoop(THREE.LoopOnce, 1);
      act.clampWhenFinished = true;
      doors = { mixer, act, open: false, len: clip.duration };
    }
  } else {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.35, 0.12), frameMat);
    frame.position.set(0, 1.175, 0.0);
    g.add(frame);
    for (const side of [-1, 1]) {
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.6, 2.15, 0.05), steel);
      leaf.position.set(side * 0.305, 1.075, 0.08);
      g.add(leaf);
    }
  }
  const button = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.25, 0.03), frameMat);
  const side = model ? 1.45 : 1.0;
  button.position.set(side, 1.1, 0.1);
  const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.03, 16), new THREE.MeshBasicMaterial({ color: 0xffb347 }));
  lamp.position.set(side, 1.15, 0.12);
  const floorSign = label('▲ 1F', 0.5, 0.2, { bg: '#111', fg: '#ff9d3c', font: 'bold 400px' });
  floorSign.position.set(0, model ? 2.25 : 2.55, front + 0.01);
  const warn = label('화재 등 비상시\n엘리베이터 사용 금지\n계단을 이용하세요', 0.7, 0.55, { bg: '#c0392b', fg: '#fff', font: 'bold 110px' });
  warn.position.set(-side - 0.15, 1.5, 0.08);
  warn.userData.sign = { title: '엘리베이터 사용 금지 표지', text: '비상시에는 정전으로 엘리베이터에 갇힐 수 있습니다. 계단을 이용하세요.' };
  g.add(button, lamp, floorSign, warn);
  // the doors open while the player stands in front of them and close again when they leave
  const at = new THREE.Vector2(...ELEVATOR.at);
  elevatorDoors = !doors ? null : (dt, pos) => {
    const near = at.distanceTo(new THREE.Vector2(pos.x, pos.z)) < 2.2;
    if (near !== doors.open) {
      doors.open = near;
      const t = doors.act.isRunning() ? doors.act.time : near ? 0 : doors.len;
      doors.act.reset();
      doors.act.timeScale = near ? 1 : -1;
      doors.act.time = t;
      doors.act.play();
    }
    doors.mixer.update(dt);
  };
  return [{ type: 'box', lo: [wx - front, wz - 1.3], hi: [wx, wz + 1.3], height: 2.5 }];
}
let elevatorDoors = null;
export function updateElevator(dt, pos) { elevatorDoors?.(dt, pos); }

// The subway entrance's stairwell goes below y = 0, where the ground plane would cover it.
// Draw the entrance first, then an invisible lid over the stairwell that writes only depth:
// the ground and pavement drawn after it fail the depth test there, so the stairs show through.
export function cutStairwell(obj) {
  obj.traverse((o) => { if (o.isMesh) o.renderOrder = -2; });
  const box = new THREE.Box3().setFromObject(obj);
  const k = obj.scale.x;
  const lid = new THREE.Mesh(new THREE.PlaneGeometry(5.8 * k, 2.6 * k),
    new THREE.MeshBasicMaterial({ colorWrite: false }));
  lid.rotation.x = -Math.PI / 2;
  lid.position.set((box.min.x + box.max.x) / 2, 0.12, (box.min.z + box.max.z) / 2);
  lid.renderOrder = -1;
  obj.parent.add(lid);
  return lid;
}

function wallPiece(kind, f, i) {
  const holder = new THREE.Group();
  const d = 2 * i + 1;
  holder.position.set(f.start[0] + f.dir[0] * d, 0, f.start[1] + f.dir[1] * d);
  holder.rotation.y = f.rot;
  holder.userData.piece = kind;
  return [holder];
}

const concrete = new THREE.MeshStandardMaterial({ color: 0xa7aaa6, roughness: 0.95 });
const paint = new THREE.MeshStandardMaterial({ color: 0x5f8f6b, roughness: 0.8 });
const stripe = new THREE.MeshStandardMaterial({ color: 0xf0c419, roughness: 0.7 });
function concreteWall(f) {
  const g = new THREE.Group();
  const H = 3.9, T = 0.3;
  const add = (mat, y0, y1, inset = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(f.len, y1 - y0, T + inset), mat);
    m.position.set(f.start[0] + f.dir[0] * f.len / 2, (y0 + y1) / 2, f.start[1] + f.dir[1] * f.len / 2);
    m.rotation.y = f.dir[0] ? 0 : Math.PI / 2;
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  };
  add(paint, 0, 1.2, 0.02);       // green lower half, as in many Korean civil-defence shelters
  add(stripe, 1.2, 1.32, 0.02);
  add(concrete, 1.32, H);
  return g;
}

// ------------------------------------------------------------ lighting per place
export class Lighting {
  constructor(scene, sun, outdoor) {
    this.scene = scene; this.sun = sun;
    this.outdoor = outdoor;              // { bg, fog, sun, env } of the town
    this.current = undefined;
    for (const [id, l] of Object.entries(LIGHT)) {     // fill lights stay in their rooms (no shader rebuilds)
      const [cx, cz] = ROOMS[id].center;
      for (const [dx, dz, color, power] of l.fill) {
        const p = new THREE.PointLight(color, power, 16, 1.6);
        p.position.set(cx + dx, 3.4, cz + dz);
        scene.add(p);
      }
    }
    this.bg = new THREE.Color();
  }
  apply(id) {
    if (id === this.current) return;
    this.current = id;
    const o = this.outdoor, l = LIGHT[id];
    if (!l) {
      this.scene.background = o.bg;
      this.scene.fog.color.copy(o.bg);
      this.scene.fog.density = o.fog;
      this.sun.intensity = o.sun;
      this.scene.environmentIntensity = o.env;
    } else {
      this.bg.set(l.bg);
      this.scene.background = this.bg;
      this.scene.fog.color.copy(this.bg);
      this.scene.fog.density = 0.03;
      this.sun.intensity = o.sun * l.sun;
      this.scene.environmentIntensity = l.env;
    }
  }
}

// ------------------------------------------------------------ cutaway walls
// a wall whose outside faces the camera would hide the player: shrink it to a low strip.
// Its windows stay standing but see-through (the sash itself stays solid): the 화생방 stage asks
// the player to close them, so they must not disappear when the player walks up to them
// the "나가기" label floats between the camera and a player standing near the exit: hide it then
export function updateExitTags(tags, pos) {
  for (const t of tags) t.visible = Math.hypot(t.position.x - pos.x, t.position.z - pos.z) > 3;
}

const M = 1.5;    // a wall this close to the camera also goes down
export function cutaway(walls, roomId, camPos) {
  for (const [id, sides] of Object.entries(walls)) {
    const r = ROOMS[id], [cx, cz] = r.center, [W, D] = r.size;
    for (const side of SIDES) {
      let cut = false;
      if (id === roomId) {
        if (side === 'north') cut = camPos.z < cz - D / 2 + M;
        if (side === 'south') cut = camPos.z > cz + D / 2 - M;
        if (side === 'west') cut = camPos.x < cx - W / 2 + M;
        if (side === 'east') cut = camPos.x > cx + W / 2 - M;
      }
      sides[side].scale.y = cut ? CUT : 1;
      for (const h of sides[side].children) if (h.userData.piece === 'win') seeThroughWindow(h, cut);
    }
  }
}

const CUT = 0.06, GHOST = 0.28;   // lowered wall height (scale), opacity of a window in a lowered wall
function seeThroughWindow(holder, on) {
  holder.scale.y = on ? 1 / CUT : 1;          // undo the wall's scale: full height again
  if (holder.userData.seeThrough === on) return;
  holder.userData.seeThrough = on;
  const sash = holder.getObjectByName('window');
  holder.traverse((o) => {
    if (!o.isMesh) return;
    for (let p = o; p && p !== holder; p = p.parent) if (p === sash) return;   // the sash stays solid
    for (const m of [o.material, o.userData.baseMaterial]) {   // baseMaterial: while it glows (main.js setHighlight)
      if (!m) continue;
      m.transparent = on;
      m.opacity = on ? GHOST : 1;
      m.depthWrite = !on;
      m.needsUpdate = true;
    }
  });
}

// ------------------------------------------------------------ doors: fade, move, fade back
const FADE_OUT = 0.3, BLACK = 0.25, FADE_IN = 0.45, NOTE = 2.4;

export class Doorways {
  constructor(onMove) {
    this.onMove = onMove;     // f([x, z] arrive, [x, z] door behind the player, leaving a room?)
    this.canUse = () => true; // f(zone): false keeps the player where they are (main.js: elevator in an alert)
    this.zones = [];
    for (const [id, r] of Object.entries(ROOMS)) {
      // door = the door at the other end, so the player arrives facing away from it
      this.zones.push({ room: id, at: r.outside.at, r: r.outside.r, to: r.inside.arrive, door: r.inside.at, text: r.enterText });
      this.zones.push({ room: id, at: r.inside.at, r: r.inside.r, to: r.outside.arrive, door: r.outside.at, text: r.exitText, exit: true });
    }
    const up = ROOMS[ELEVATOR.to];
    this.zones.push({ room: ELEVATOR.to, at: ELEVATOR.at, r: ELEVATOR.r, to: up.inside.arrive, door: up.inside.at,
                      text: ELEVATOR.text, elevator: true });
    this.state = 'idle';
    this.t = 0;
    this.noteT = 0;
    this.inside = new Set();
    this.fade = document.getElementById('fade');
    this.note = document.getElementById('place-note');
  }
  zonesAt(pos) {
    return new Set(this.zones.filter((z) => Math.hypot(pos.x - z.at[0], pos.z - z.at[1]) <= z.r));
  }
  get locked() { return this.state === 'out' || this.state === 'black'; }

  // after a teleport: zones the player now stands in do not count as "entered"
  reset(pos) { this.inside = this.zonesAt(pos); }

  // black screen that fades in (stage restart)
  flash(text = '') {
    this.state = 'black'; this.t = 0;
    this.showNote(text);
    this.draw(1);
  }

  showNote(text) {
    this.note.textContent = text;
    this.note.hidden = !text;
    this.noteT = NOTE;
  }
  draw(alpha) { this.fade.style.opacity = alpha.toFixed(3); }

  update(dt, pos) {
    this.t += dt;
    if (this.noteT > 0 && (this.noteT -= dt) <= 0) this.note.hidden = true;
    if (this.state === 'idle') {
      const now = this.zonesAt(pos);
      for (const z of now) {
        if (!this.inside.has(z) && this.canUse(z)) { this.state = 'out'; this.t = 0; this.zone = z; break; }
      }
      this.inside = now;
    }
    if (this.state === 'out') {
      this.draw(Math.min(1, this.t / FADE_OUT));
      if (this.t >= FADE_OUT) {
        this.onMove(this.zone.to, this.zone.door, !!this.zone.exit);
        this.showNote(this.zone.text);
        this.state = 'black'; this.t = 0;
      }
    } else if (this.state === 'black') {
      this.draw(1);
      if (this.t >= BLACK) { this.state = 'in'; this.t = 0; }
    } else if (this.state === 'in') {
      this.draw(Math.max(0, 1 - this.t / FADE_IN));
      if (this.t >= FADE_IN) { this.state = 'idle'; this.inside = this.zonesAt(pos); }
    }
  }
}

export { roomAt };
