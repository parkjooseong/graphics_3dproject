// Debug view of the BVH over the town's occluder boxes (bvh.js, used by signs.js), like the W10 lab
// "1_bvh_boxes.py" level slider:
//   V        show / hide the BVH boxes (also on the minimap, which looks straight down)
//   [ and ]  one level up / down (level 0 = the root box around the whole town)
//   K        signs.js with the BVH off / on (every box tested one by one), to compare the counts
// The boxes of the shown level are coloured by the frustum test against the main camera
// (bvh.js classifyBox): green = fully in view, orange = crossing the edge, grey = outside (skipped
// with everything under it). A panel at the bottom left (above the phone button) gives the counts.
//
// ?bvhbench=1 runs bvhBench() once after loading: BVH against testing every box, on the same
// random queries, checking that both give the same answers and timing them (for the report).
import * as THREE from 'three';
import { INSIDE, OUTSIDE, frustumPlanes } from './bvh.js';
import { colliderTree, pushOut, slabStats } from './physics.js';

const COLOURS = { [INSIDE]: new THREE.Color(0x3ddc84), [OUTSIDE]: new THREE.Color(0x8a8f96), 2: new THREE.Color(0xff9d2e) };

export class BvhView {
  constructor(scene, camera, signs, colliders) {
    this.scene = scene;
    this.camera = camera;
    this.signs = signs;
    this.tree = signs.tree;
    this.colliders = colliders;
    this.level = 3;
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);
    this.planes = [];
    this.classes = new Map();
    this.inView = [];

    this.panel = document.createElement('div');
    this.panel.id = 'bvh-panel';
    Object.assign(this.panel.style, { position: 'fixed', left: '12px', bottom: '64px', zIndex: 40, display: 'none',
      padding: '8px 10px', background: 'rgba(15,18,22,0.82)', color: '#e8ecef', borderRadius: '6px',
      font: '12px/1.5 ui-monospace, Consolas, monospace', whiteSpace: 'pre', pointerEvents: 'none' });
    document.body.append(this.panel);

    this.last = { t: performance.now(), frames: 0, sign: { ...this.tree.stats }, col: null };
    addEventListener('keydown', (e) => {
      if (e.repeat || e.target?.tagName === 'INPUT') return;
      if (e.code === 'KeyV') this.toggle();
      if (e.code === 'BracketLeft') this.setLevel(this.level - 1);
      if (e.code === 'BracketRight') this.setLevel(this.level + 1);
      if (e.code === 'KeyK') { signs.useBVH = !signs.useBVH; this.panelText(); }
    });
    const loop = () => { this.update(); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  toggle() {
    this.group.visible = !this.group.visible;
    this.panel.style.display = this.group.visible ? 'block' : 'none';
    if (this.group.visible) this.setLevel(this.level);
  }

  setLevel(n) {
    this.level = Math.max(0, Math.min(this.tree.depth, n));
    for (const h of this.group.children) { h.geometry.dispose(); h.material.dispose(); }
    this.group.clear();
    for (const node of this.tree.level(this.level)) {
      const h = new THREE.Box3Helper(new THREE.Box3(node.min.clone(), node.max.clone()), 0xffffff);
      h.userData.node = node;
      h.material.depthTest = false;                 // seen through the buildings
      h.material.transparent = true;
      h.renderOrder = 40;
      this.group.add(h);
    }
    this.panelText();
  }

  update() {
    this.last.frames++;
    if (!this.group.visible) return;
    // which nodes the frustum test keeps, skips or takes whole (own test, not three.js)
    this.camera.updateMatrixWorld();
    frustumPlanes(this.camera, this.planes);
    this.classes.clear();
    const s = this.tree.stats, before = { ...s };
    this.tree.frustum(this.planes, this.inView, this.classes);
    this.frustumTests = s.boxTests - before.boxTests;
    Object.assign(s, before);                       // keep the signs' counts clean
    for (const h of this.group.children) {
      // a node under an OUTSIDE or INSIDE node was never classified: it takes that ancestor's answer
      const c = this.classOf(h.userData.node);
      h.material.color.copy(COLOURS[c]);
      h.material.opacity = c === OUTSIDE ? 0.35 : 1;
    }
    const now = performance.now();
    if (now - this.last.t > 500) this.panelText(now);
  }

  classOf(node) {
    for (let n = node; n; n = n.parent) if (this.classes.has(n)) return this.classes.get(n);
    return OUTSIDE;
  }

  panelText(now = performance.now()) {
    const L = this.last, s = this.tree.stats;
    const frames = Math.max(1, L.frames);
    const q = s.queries - L.sign.queries, tests = s.boxTests - L.sign.boxTests, brute = s.brute - L.sign.brute;
    const col = colliderTree(this.colliders).stats;
    const cq = col.queries - (L.col?.queries ?? col.queries), ct = col.boxTests - (L.col?.boxTests ?? col.boxTests);
    const n = this.tree.items.length, cn = this.colliders.length;
    this.panel.textContent = [
      `BVH  상자 ${n}개, 노드 ${this.tree.nodeCount}개, 깊이 ${this.tree.depth}   [ ] 단계 ${this.level}/${this.tree.depth}  V 끄기`,
      `표지판 가림 광선 (K: BVH ${this.signs.useBVH ? '켜짐' : '꺼짐'})`,
      this.signs.useBVH
        ? `  광선 ${(q / frames).toFixed(1)}개/프레임, 상자 검사 ${(tests / Math.max(1, q)).toFixed(1)}번/광선 (전부 검사하면 최대 ${n}번)`
        : `  상자를 하나씩 검사하는 중 (개발 패널의 ray-AABB tests 참고)`,
      cq ? `플레이어 충돌  한 번 밀어낼 때 상자 검사 ${(ct / cq).toFixed(1)}번 (전부 검사하면 ${cn}번)`
         : `플레이어 충돌  (움직일 때 계산, 전부 검사하면 ${cn}번)`,
      `시야 절두체  보이는 상자 ${this.inView.length}/${n}개, 상자 검사 ${this.frustumTests ?? 0}번`,
      `색: 초록 = 전부 시야 안, 주황 = 걸침, 회색 = 밖 (아래는 검사 안 함)`,
    ].join('\n');
    this.last = { t: now, frames: 0, sign: { ...s }, col: { ...col } };
  }
}

// ------------------------------------------------------------ ?bvhbench=1
// Same random queries, answered box by box and with the BVH: answers must agree, then counts and times.
export function bvhBench(signs, colliders, camera) {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const tree = signs.tree, out = {};

  // 1. occlusion rays: camera-like origins in the town toward points in the town
  const rays = [];
  for (let i = 0; i < 20000; i++) {
    const o = new THREE.Vector3(rnd() * 140 - 70, 1 + rnd() * 10, rnd() * 140 - 70);
    const p = new THREE.Vector3(rnd() * 140 - 70, rnd() * 4, rnd() * 140 - 70);
    const d = p.clone().sub(o);
    rays.push([new THREE.Ray(o, d.clone().normalize()), d.length()]);
  }
  const run = (useBVH) => {
    signs.useBVH = useBVH;
    const tests = slabStats.tests, before = performance.now(), res = rays.map(([r, t]) => signs.blocked(r, t));
    return { ms: performance.now() - before, res, tests: slabStats.tests - tests };
  };
  const brute = run(false), fast = run(true);
  signs.useBVH = true;
  out.rays = { count: rays.length, boxes: tree.items.length, nodes: tree.nodeCount, depth: tree.depth,
    same: brute.res.every((v, i) => v === fast.res[i]),
    bruteTests: brute.tests, bvhTests: fast.tests,
    bruteMs: +brute.ms.toFixed(2), bvhMs: +fast.ms.toFixed(2) };

  // 2. player collision: like a real frame, a player standing clear of everything takes one step
  // (up to 0.15 m) and is pushed out, box by box and with the BVH broad phase
  const col = colliderTree(colliders);
  const pts = [];
  while (pts.length < 20000) {
    const p = new THREE.Vector3(rnd() * 160 - 80, 0, rnd() * 160 - 80);
    const q = pushOut(pushOut(p.clone(), 0.35, colliders, true), 0.35, colliders, true);
    if (q.distanceTo(pushOut(q.clone(), 0.35, colliders, true)) > 1e-9) continue;   // still stuck: skip
    const a = rnd() * Math.PI * 2, d = rnd() * 0.15;
    pts.push(q.add(new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d)));
  }
  const push = (brute) => {
    col.resetStats();
    const before = performance.now(), res = pts.map((p) => pushOut(p.clone(), 0.35, colliders, brute));
    return { ms: performance.now() - before, res };
  };
  const b2 = push(true), f2 = push(false);
  out.collision = { count: pts.length, colliders: colliders.length,
    same: b2.res.every((v, i) => v.distanceTo(f2.res[i]) < 1e-9),
    bruteTests: pts.length * colliders.length, bvhTests: col.stats.boxTests,
    bruteMs: +b2.ms.toFixed(2), bvhMs: +f2.ms.toFixed(2) };

  // 3. view frustum: the camera turned around the town, every box vs the tree walk
  const cam = camera.clone(), planes = [], found = [];
  let bruteN = 0, treeTests = 0, same = true;
  for (let i = 0; i < 200; i++) {
    cam.position.set(rnd() * 120 - 60, 2 + rnd() * 20, rnd() * 120 - 60);
    cam.lookAt(rnd() * 120 - 60, 0, rnd() * 120 - 60);
    cam.updateMatrixWorld();
    frustumPlanes(cam, planes);
    tree.resetStats();
    tree.frustum(planes, found);
    treeTests += tree.stats.boxTests;
    const all = tree.items.map((b, k) => k).filter((k) => classifyAny(planes, tree.items[k]));
    bruteN += tree.items.length;
    const a = new Set(found);
    same &&= all.length === a.size && all.every((k) => a.has(k));
  }
  out.frustum = { views: 200, same, bruteTests: bruteN, bvhTests: treeTests };
  tree.resetStats();
  console.log('[bvhbench]', JSON.stringify(out));
  document.body.dataset.bvhbench = JSON.stringify(out);
  return out;
}

// three.js check used only to verify my frustum walk in the benchmark
const fr = new THREE.Frustum();
function classifyAny(planes, box) {
  fr.planes.forEach((p, k) => p.set(planes[k].n, planes[k].d));
  return fr.intersectsBox(box);
}
