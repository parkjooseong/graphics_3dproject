// Guide mode (G key or the button at the top left): help for players who do not know what to do yet.
// Normal play gives no hints beyond the 문자 and the broadcast (the banner shows only the alert's
// name and the countdown). With guide mode on:
//   - an arrow path on the ground leads to the next thing to do: an object the stage still needs
//     in this room (생존가방, 방독면 ...), else the exit of a wrong room, else the target place
//   - a bobbing pin floats over the end of the path, the target place's ring turns gold
//   - a small checklist at the top left lists every action of the stage and the place to go (stageview.js)
//
// The path is found with A* on a grid over the ground (0.5 m cells). A cell is blocked when it lies
// inside a collider grown by the player's radius, or inside an entrance ring that is not the goal
// (walking into one would teleport the player). The grid path is then shortened by line of sight
// (string pulling) and drawn as a flat ribbon whose arrow texture scrolls toward the goal.
import * as THREE from 'three';
import { ELEVATOR, ROOMS, floorHeight, roomAt } from './layout.js';
import { approachPoint } from './actions.js';

const CELL = 0.5;                       // m
const AREA = { x: [-82, 82], z: [-82, 172] };   // the town (|x|, |z| <= 80) and the rooms at z = 140..165
const MARGIN = 0.45;                    // player radius (0.35) + a little air
const REPLAN = 0.25;                    // s between path updates
const WIDTH = 0.55;                     // ribbon width, m
const GOLD = 0xffc83d;
const STICKY = 1.0;                     // m: the object the guide points at changes only for one this much closer

// ------------------------------------------------------------ grid and A*
class NavGrid {
  constructor(colliders) {
    this.nx = Math.ceil((AREA.x[1] - AREA.x[0]) / CELL);
    this.nz = Math.ceil((AREA.z[1] - AREA.z[0]) / CELL);
    this.blocked = new Uint8Array(this.nx * this.nz);
    for (const c of colliders) {
      if (c.type === 'box') this.mark(c.lo[0] - MARGIN, c.lo[1] - MARGIN, c.hi[0] + MARGIN, c.hi[1] + MARGIN,
        (x, z) => true);
      else {
        const r = c.r + MARGIN;
        this.mark(c.c[0] - r, c.c[1] - r, c.c[0] + r, c.c[1] + r, (x, z) => Math.hypot(x - c.c[0], z - c.c[1]) <= r);
      }
    }
    // the entrance rings: blocked unless they are the goal (see path())
    this.rings = [];
    for (const r of Object.values(ROOMS)) this.rings.push(r.outside, r.inside);
    this.rings.push(ELEVATOR);
  }
  // cell index <-> world
  ix(x) { return Math.floor((x - AREA.x[0]) / CELL); }
  iz(z) { return Math.floor((z - AREA.z[0]) / CELL); }
  cx(i) { return AREA.x[0] + (i + 0.5) * CELL; }
  cz(k) { return AREA.z[0] + (k + 0.5) * CELL; }
  mark(x0, z0, x1, z1, inside) {
    const i0 = Math.max(0, this.ix(x0)), i1 = Math.min(this.nx - 1, this.ix(x1));
    const k0 = Math.max(0, this.iz(z0)), k1 = Math.min(this.nz - 1, this.iz(z1));
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) {
      const x = this.cx(i), z = this.cz(k);
      if (x >= x0 && x <= x1 && z >= z0 && z <= z1 && inside(x, z)) this.blocked[k * this.nx + i] = 1;
    }
  }

  // shortest path from `from` to `to` ([x, z]) inside `box` {x: [lo, hi], z: [lo, hi]}; a list of [x, z]
  path(from, to, box) {
    const { nx } = this;
    const bi0 = Math.max(0, this.ix(box.x[0])), bi1 = Math.min(nx - 1, this.ix(box.x[1]));
    const bk0 = Math.max(0, this.iz(box.z[0])), bk1 = Math.min(this.nz - 1, this.iz(box.z[1]));
    // rings that would teleport the player are walls for this search, except the one at the goal
    const ringAt = (x, z) => this.rings.some((r) => Math.hypot(x - r.at[0], z - r.at[1]) <= r.r + 0.15 &&
                                                     Math.hypot(to[0] - r.at[0], to[1] - r.at[1]) > r.r + 0.2);
    const free = (i, k) => i >= bi0 && i <= bi1 && k >= bk0 && k <= bk1 && !this.blocked[k * nx + i] &&
                           !ringAt(this.cx(i), this.cz(k));
    const near = (x, z) => this.nearestFree(this.ix(x), this.iz(z), free);
    const s = near(...from), g = near(...to);
    if (!s || !g) return null;
    this.free = free;

    const id = (i, k) => k * nx + i;
    const goal = id(...g), start = id(...s);
    const gScore = new Map([[start, 0]]), came = new Map();
    const h = (i, k) => {                     // octile distance
      const dx = Math.abs(i - g[0]), dz = Math.abs(k - g[1]);
      return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
    };
    const open = new Heap();
    open.push(start, h(...s));
    const closed = new Set();
    while (open.size) {
      const cur = open.pop();
      if (cur === goal) break;
      if (closed.has(cur)) continue;
      closed.add(cur);
      const ci = cur % nx, ck = (cur - ci) / nx, cg = gScore.get(cur);
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const ni = ci + dx, nk = ck + dz;
        if (!free(ni, nk)) continue;
        if (dx && dz && (!free(ci + dx, ck) || !free(ci, ck + dz))) continue;   // no cutting corners
        const n = id(ni, nk), ng = cg + (dx && dz ? Math.SQRT2 : 1);
        if (ng < (gScore.get(n) ?? Infinity)) {
          gScore.set(n, ng);
          came.set(n, cur);
          open.push(n, ng + h(ni, nk));
        }
      }
    }
    if (!came.has(goal) && goal !== start) return null;
    const cells = [];
    for (let c = goal; c !== undefined; c = came.get(c)) cells.push(c);
    cells.reverse();
    const pts = cells.map((c) => [this.cx(c % nx), this.cz(Math.floor(c / nx))]);
    pts[0] = from;                                  // start exactly at the player
    pts[pts.length - 1] = to;
    return this.smooth(pts);
  }

  // closest free cell to (i, k), searching outward ring by ring (up to 4 m)
  nearestFree(i, k, free) {
    for (let d = 0; d <= 8; d++) {
      let best = null, bd = Infinity;
      for (let dz = -d; dz <= d; dz++) for (let dx = -d; dx <= d; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== d || !free(i + dx, k + dz)) continue;
        const e = dx * dx + dz * dz;
        if (e < bd) { bd = e; best = [i + dx, k + dz]; }
      }
      if (best) return best;
    }
    return null;
  }

  // walk the cells along a straight segment: true when every one is free
  sees(a, b) {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (CELL * 0.5));
    for (let j = 1; j < n; j++) {
      const x = a[0] + (b[0] - a[0]) * j / n, z = a[1] + (b[1] - a[1]) * j / n;
      if (!this.free(this.ix(x), this.iz(z))) return false;
    }
    return true;
  }
  // string pulling: keep only the corners the path really needs
  smooth(pts) {
    const out = [pts[0]];
    let i = 0;
    while (i < pts.length - 1) {
      let j = pts.length - 1;
      while (j > i + 1 && !this.sees(pts[i], pts[j])) j--;
      out.push(pts[j]);
      i = j;
    }
    return out;
  }
}

// binary min-heap of (value, priority)
class Heap {
  constructor() { this.v = []; this.p = []; }
  get size() { return this.v.length; }
  push(v, p) {
    const { v: V, p: P } = this;
    let i = V.length;
    V.push(v); P.push(p);
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (P[up] <= P[i]) break;
      [V[up], V[i]] = [V[i], V[up]]; [P[up], P[i]] = [P[i], P[up]];
      i = up;
    }
  }
  pop() {
    const { v: V, p: P } = this;
    const top = V[0], lv = V.pop(), lp = P.pop();
    if (V.length) {
      V[0] = lv; P[0] = lp;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < V.length && P[l] < P[m]) m = l;
        if (r < V.length && P[r] < P[m]) m = r;
        if (m === i) break;
        [V[m], V[i]] = [V[i], V[m]]; [P[m], P[i]] = [P[i], P[m]];
        i = m;
      }
    }
    return top;
  }
}

// ------------------------------------------------------------ the arrow ribbon
function arrowTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(255, 200, 61, 0.55)';
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#fff8e0';                // a chevron pointing along +v (toward the goal)
  g.beginPath();
  g.moveTo(8, 18); g.lineTo(32, 44); g.lineTo(56, 18); g.lineTo(56, 30); g.lineTo(32, 56); g.lineTo(8, 30);
  g.closePath(); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

class Ribbon {
  constructor(scene) {
    this.tex = arrowTexture();
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({
      map: this.tex, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -2 }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }
  // pts: [x, z] corners. The segments are cut into 0.4 m pieces so the ribbon follows the stairs.
  set(pts) {
    const dense = [];
    for (let j = 0; j < pts.length - 1; j++) {
      const [a, b] = [pts[j], pts[j + 1]], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.4));
      for (let s = 0; s < n; s++) dense.push([a[0] + (b[0] - a[0]) * s / n, a[1] + (b[1] - a[1]) * s / n]);
    }
    dense.push(pts[pts.length - 1]);
    const pos = [], uv = [], idx = [];
    let v = 0;
    dense.forEach(([x, z], j) => {
      const [px, pz] = dense[Math.max(0, j - 1)], [qx, qz] = dense[Math.min(dense.length - 1, j + 1)];
      let dx = qx - px, dz = qz - pz;
      const len = Math.hypot(dx, dz) || 1;
      dx /= len; dz /= len;
      const y = floorHeight(x, z) + 0.06;
      if (j) v += Math.hypot(x - dense[j - 1][0], z - dense[j - 1][1]) / WIDTH;
      pos.push(x + dz * WIDTH / 2, y, z - dx * WIDTH / 2, x - dz * WIDTH / 2, y, z + dx * WIDTH / 2);
      uv.push(0, -v, 1, -v);              // texture v runs backwards, so the chevrons point to the goal
      if (j) { const b = 2 * j; idx.push(b - 2, b - 1, b, b - 1, b + 1, b); }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    this.mesh.geometry.dispose();
    this.mesh.geometry = geo;
    this.mesh.visible = true;
  }
  update(dt) { this.tex.offset.y += dt * 1.6; }   // chevrons flow toward the goal
}

// ------------------------------------------------------------ guide mode
export class Guide {
  // actions: Interactions (its pickables tell where each action's objects are)
  constructor(scene, machine, actions, colliders, markers) {
    this.m = machine;
    this.actions = actions;
    this.colliders = colliders;
    this.markers = markers;
    this.on = false;
    this.grid = null;               // built on first use (needs every collider)
    this.shown = null;              // the object the pin is over (see goal())
    this.t = REPLAN;
    this.ribbon = new Ribbon(scene);
    // a gold pin bobbing over the end of the path
    this.pin = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.5, 20),
      new THREE.MeshBasicMaterial({ color: GOLD, depthTest: false, transparent: true }));
    this.pin.rotation.x = Math.PI;            // point down
    this.pin.renderOrder = 10;
    this.pin.visible = false;
    scene.add(this.pin);
    this.pinY = 0;
    this.time = 0;
    this.listeners = [];

    this.button = document.getElementById('guide-btn');
    this.button.addEventListener('pointerdown', (e) => e.preventDefault());   // keep focus off it (Space / Enter)
    this.button.addEventListener('click', () => this.toggle());
    this.draw();
  }

  toggle(on = !this.on) {
    this.on = on;
    if (on && !this.grid) this.grid = new NavGrid(this.colliders);
    this.t = REPLAN;
    if (!on) this.hide();
    this.draw();
    for (const f of this.listeners) f(on);
  }
  onChange(f) { this.listeners.push(f); }

  draw() {
    this.button.classList.toggle('on', this.on);
    this.button.querySelector('b').textContent = this.on ? '켜짐' : '꺼짐';
  }
  hide() {
    this.ribbon.mesh.visible = false;
    this.pin.visible = false;
    this.markers.highlight(null);
  }

  // where to go next: { to: [x, z], top: pin height, label }, or null
  goal(pos) {
    const s = this.m.stage, room = roomAt(pos.x, pos.z), target = this.m.places[s.target];
    const targetRoom = target.room ? Object.keys(ROOMS).find((k) => ROOMS[k] === target.room) : null;
    // 1. an object the stage still needs, in this room (nearest first). The one already shown wins
    //    near-ties, so walking between two windows does not make the pin jump back and forth
    const p = new THREE.Vector3(pos.x, 0, pos.z);
    let best = null;
    for (const a of s.actions) {
      if (this.m.done.has(a)) continue;
      for (const it of this.actions.pickables) {
        if (it.obj.userData.interactable !== a) continue;
        const c = it.box.getCenter(new THREE.Vector3());
        if (roomAt(c.x, c.z) !== room) continue;
        const d = Math.hypot(c.x - pos.x, c.z - pos.z) - (it === this.shown ? STICKY : 0);
        if (!best || d < best.d) best = { d, action: a, box: it.box, c, it };
      }
    }
    this.shown = best?.it ?? null;
    if (best) {
      const ap = approachPoint(p, best.box);
      return { to: [ap.x, ap.z], top: best.box.max.y + 0.45, mark: [best.c.x, best.c.z], action: best.action };
    }
    if (this.m.arrived || (targetRoom && room === targetRoom)) return null;         // there, and nothing left in this room
    // 2. in a room that is not the target: its exit (the upper floor exits to the lobby landing)
    if (room && !(room === 'lobby' && targetRoom === 'upstairs')) {
      return { to: ROOMS[room].inside.at, top: 1.9 };
    }
    // 3. the target: its entrance in the town (the upper floor: the stairs landing in the lobby)
    if (room === 'lobby') return { to: ROOMS.upstairs.outside.at, top: 1.9 };
    return { to: target.marker ?? target.pos, top: 1.9, place: s.target };
  }

  // search box: the room the player is in, or the town
  area(pos) {
    const room = roomAt(pos.x, pos.z);
    if (!room) return { x: [-81, 81], z: [-81, 81] };
    const r = ROOMS[room];
    return { x: [r.center[0] - r.size[0] / 2 - 0.3, r.center[0] + r.size[0] / 2 + 0.3],
             z: [r.center[1] - r.size[1] / 2 - 0.3, r.center[1] + r.size[1] / 2 + 0.3] };
  }

  update(dt, pos, locked) {
    this.time += dt;
    if (!this.on) return;
    if (this.m.state !== 'running' || locked) { this.hide(); this.t = REPLAN; return; }
    this.ribbon.update(dt);
    this.markers.highlight(this.m.stage.target);
    if (this.pin.visible) this.pin.position.y = this.pinY + 0.12 * Math.sin(this.time * 4);
    if ((this.t += dt) < REPLAN) return;
    this.t = 0;
    const g = this.goal(pos);
    if (!g) { this.ribbon.mesh.visible = false; this.pin.visible = false; return; }
    const pts = this.grid.path([pos.x, pos.z], g.to, this.area(pos));
    if (pts && pts.length > 1 && Math.hypot(g.to[0] - pos.x, g.to[1] - pos.z) > 0.3) this.ribbon.set(pts);
    else this.ribbon.mesh.visible = false;
    const [mx, mz] = g.mark ?? g.to;
    this.pinY = (g.mark ? 0 : floorHeight(mx, mz)) + g.top;
    // the height too: this frame is drawn with it (y = 0 here made the pin blink on the ground 4 times a second)
    this.pin.position.set(mx, this.pinY + 0.12 * Math.sin(this.time * 4), mz);
    this.pin.visible = true;
    this.path = pts;               // for tests
  }
}

