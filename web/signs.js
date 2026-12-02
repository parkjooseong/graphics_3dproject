// Signs (대피소 표지, 비상구, 안내문): the sign under the mouse gets an outline and a tooltip, and a
// shelter sign in the town that is hidden behind a building shows a dashed outline through it.
//
// Both use the ray–AABB test (slab method, physics.js raySlab), no three.js Raycaster:
//   hover      ray from the camera through the mouse pixel -> nearest sign box it enters,
//              unless an occluder box (building, tree, furniture) is entered first
//   occlusion  ray from the camera to the centre of a shelter sign -> hidden when an
//              occluder box is entered before the sign box
// A sign's AABB is its own local box (an oriented box around the sign) carried to world space
// every frame: the 8 corners are transformed and the min / max taken. Walls that hold signs
// sink in cutaway() (interiors.js), so the boxes cannot be computed once.
//
// Both questions are asked against a BVH over the occluder boxes (bvh.js), not box by box: a ray
// that misses a group's box skips every building in it. The view test before the occlusion ray is
// my own frustum test too (bvh.js frustumPlanes / classifyBox, the p / n vertex test).
// K switches the BVH off and on (box by box again) to compare the number of tests.
//
// Any object with userData.sign = { title, text, shelter? } is a sign (interiors.js, actions.js,
// and the town signs built here). O turns the whole thing off, for the fps comparison (?bench=1).
import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { label } from './interiors.js';
import { mouseRay, raySlab, rayAABB, slabStats } from './physics.js';
import { BVH, OUTSIDE, classifyBox, frustumPlanes } from './bvh.js';

export const OUTLINE_LAYER = 2;      // only the main camera draws outlines, not the minimap
const PAD = 0.04;                    // outline 4 cm outside the sign
const XRAY_RANGE = 45;               // m: hidden shelter signs further than this stay hidden
// thin or flat things never hide a sign: their AABB is mostly empty air (a street light's arm)
const FOLIAGE = ['tree', 'bush', 'hedge', 'shrub', 'cactus'];   // not walls for the dashed outline
const SEE_THROUGH = ['light', 'traffic', 'parasol', 'flower', 'grass', 'plant', 'road', 'tile', 'driveway', 'path'];

// shelter signs in the town: a green 민방위 대피소 plate on a post, facing the road
const TOWN = [
  { at: [-26.6, -2.4], rot: 90, text: '민방위 대피소\n지하 대피시설', w: 1.5, h: 0.8,
    info: { title: '민방위 대피소 표지', text: '정부가 지정한 주민 대피시설 입구입니다. 공습경보나 화생방경보가 울리면 이 계단으로 지하에 대피합니다.', shelter: true } },
  { at: [-15.8, 2.6], rot: 90, text: '↑ 민방위 대피소\n지하철역 지하 11m', w: 1.5, h: 0.7,
    info: { title: '대피소 방향 표지', text: '가장 가까운 민방위 대피소로 가는 방향과 거리입니다.', shelter: true } },
];

// returns the posts as colliders
export function buildTownSigns(scene) {
  const post = new THREE.MeshStandardMaterial({ color: 0x8a9096, roughness: 0.5, metalness: 0.6 });
  const back = new THREE.MeshStandardMaterial({ color: 0x5d6368, roughness: 0.7 });
  for (const s of TOWN) {
    const g = new THREE.Group();
    g.name = 'sign';
    g.position.set(s.at[0], 0, s.at[1]);
    g.rotation.y = THREE.MathUtils.degToRad(s.rot);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 10), post);
    pole.position.y = 1.2;
    const board = new THREE.Group();          // the part that is outlined: plate + its back
    board.position.y = 2.4 + s.h / 2 - 0.1;
    const plate = new THREE.Mesh(new THREE.BoxGeometry(s.w + 0.06, s.h + 0.06, 0.04), back);
    const face = label(s.text, s.w, s.h, { font: 'bold 104px' });
    face.position.z = 0.021;
    board.add(plate, face);
    board.userData.sign = s.info;
    g.add(pole, board);
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    scene.add(g);
  }
  return TOWN.map((s) => ({ type: 'circle', c: s.at, r: 0.12, height: 3 }));
}

// the box around an object in its own frame (all meshes below it), padded by PAD metres
function localBox(obj) {
  obj.updateMatrixWorld(true);
  const inv = obj.matrixWorld.clone().invert(), box = new THREE.Box3(), part = new THREE.Box3(), m = new THREE.Matrix4();
  obj.traverse((o) => {
    if (!o.isMesh || o.isLineSegments2) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    box.union(part.copy(o.geometry.boundingBox).applyMatrix4(m.multiplyMatrices(inv, o.matrixWorld)));
  });
  const s = obj.getWorldScale(new THREE.Vector3());
  return box.expandByVector(new THREE.Vector3(PAD / s.x, PAD / s.y, PAD / s.z));
}

// the 12 edges of a box as line segments
function boxEdges(b) {
  const c = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z]);
  const e = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  return e.flatMap(([a, b2]) => [...c[a], ...c[b2]]);
}

function isShown(o) {
  for (; o; o = o.parent) if (!o.visible) return false;
  return true;
}

export class Signs {
  // props: [{ obj, box }] world AABBs of everything that can stand in front of a sign
  constructor(scene, props, camera) {
    this.camera = camera;
    this.enabled = true;
    this.mouse = null;                 // pixel under the mouse, or null when it left the window
    this.hovered = null;
    this.stats = { tests: 0, ms: 0 };
    this.tip = document.getElementById('sign-tip');
    camera.layers.enable(OUTLINE_LAYER);

    const mat = (color, width, dashed) => new LineMaterial({ color, linewidth: width, dashed, dashSize: 0.12, gapSize: 0.08,
      transparent: true, opacity: dashed ? 0.85 : 1, depthTest: false, depthWrite: false });
    this.mats = [mat(0xffd35c, 4, false), mat(0x5fe3ff, 2.5, true)];
    this.resize();
    addEventListener('resize', () => this.resize());

    this.signs = [];
    scene.traverse((o) => { if (o.userData.sign) this.signs.push(o); });
    this.signs = this.signs.map((obj) => {
      const local = localBox(obj);
      const geo = new LineSegmentsGeometry().setPositions(boxEdges(local));
      const lines = this.mats.map((m, i) => {
        const l = new LineSegments2(geo, m);
        if (i === 1) l.computeLineDistances();
        l.layers.set(OUTLINE_LAYER);
        l.renderOrder = 30;
        l.visible = false;
        obj.add(l);
        return l;
      });
      return { obj, info: obj.userData.sign, local, box: new THREE.Box3(), live: false, outline: lines[0], xray: lines[1] };
    });
    // occluders: prop boxes that are not signs and do not hold one (the 방독면 cabinet holds its plate)
    const holds = (o) => this.signs.some((s) => { for (let p = s.obj; p; p = p.parent) if (p === o) return true; return false; });
    const occ = props.filter((p) => !SEE_THROUGH.some((k) => p.obj.name.includes(k))
      && p.box.max.y - p.box.min.y > 0.4 && !holds(p.obj));
    this.occluders = occ.map((p) => p.box);
    this.tree = new BVH(this.occluders);  // the boxes do not move (rest pose), so it is built once
    // the dashed outline is only for a sign behind a building: a tree's box is mostly air around the
    // leaves, and an outline drawn over a tree looked like a bug
    this.walls = occ.filter((p) => !FOLIAGE.some((k) => p.obj.name.includes(k))).map((p) => p.box);
    this.wallTree = new BVH(this.walls);
    this.useBVH = true;
    this.planes = [];
  }

  resize() {
    for (const m of this.mats) m.resolution.set(innerWidth, innerHeight);
  }

  setEnabled(on) {
    this.enabled = on;
    if (!on) for (const s of this.signs) s.outline.visible = s.xray.visible = false;
    this.hovered = null;
    this.showTip(null);
  }

  // true when an occluder box is entered in front of t (boxes the ray starts inside do not count:
  // the camera can be inside a tree's box)
  // walls = only buildings and other solid things count (not trees), for the dashed outline
  blocked(ray, t, walls = false) {
    if (this.useBVH) return (walls ? this.wallTree : this.tree).raycast(ray, t, (i, near) => near >= 0);
    for (const b of walls ? this.walls : this.occluders) {
      const h = raySlab(ray, b);
      if (h && h.near >= 0 && h.near < t) return true;
    }
    return false;
  }

  update(dt, playerPos) {
    if (!this.enabled) return;
    const t0 = performance.now(), tests0 = slabStats.tests;
    for (const s of this.signs) {                 // world AABB from the sign's own box
      s.live = isShown(s.obj);
      if (!s.live) continue;
      s.box.copy(s.local).applyMatrix4(s.obj.matrixWorld);
      s.live = s.box.max.y - s.box.min.y > 0.1;   // its wall is lowered (cutaway)
    }

    // 1. hover: nearest sign under the mouse, not behind anything
    let best = null, bestT = Infinity;
    if (this.mouse) {
      const ray = mouseRay(this.mouse[0], this.mouse[1], innerWidth, innerHeight, this.camera);
      for (const s of this.signs) {
        if (!s.live) continue;
        const t = rayAABB(ray, s.box);
        if (t !== null && t < bestT) { best = s; bestT = t; }
      }
      if (best && this.blocked(ray, bestT)) best = null;
    }

    // 2. occlusion: shelter signs near the player and in view, hidden behind a building
    frustumPlanes(this.camera, this.planes);
    const ray = new THREE.Ray(), centre = new THREE.Vector3();
    for (const s of this.signs) {
      let hidden = false;
      if (s.live && s.info.shelter && s !== best && classifyBox(this.planes, s.box) !== OUTSIDE) {
        s.box.getCenter(centre);
        if (centre.distanceTo(playerPos) < XRAY_RANGE) {
          ray.origin.copy(this.camera.position);
          ray.direction.subVectors(centre, ray.origin).normalize();
          const t = rayAABB(ray, s.box);
          hidden = t !== null && this.blocked(ray, t, true);
        }
      }
      s.xray.visible = hidden;
      s.outline.visible = s === best;
    }
    this.mats[1].dashOffset -= dt * 0.25;          // marching dashes

    if (best !== this.hovered) this.showTip(best);
    this.hovered = best;
    if (best && this.mouse && this.tip) {          // next to the mouse, kept inside the window
      const x = Math.min(this.mouse[0] + 16, innerWidth - this.tip.offsetWidth - 8);
      const y = Math.min(this.mouse[1] + 18, innerHeight - this.tip.offsetHeight - 8);
      this.tip.style.transform = `translate(${x}px, ${y}px)`;
    }
    this.stats.tests = slabStats.tests - tests0;
    this.stats.ms = performance.now() - t0;
  }

  showTip(s) {
    if (!this.tip) return;
    this.tip.hidden = !s;
    if (s) this.tip.replaceChildren(Object.assign(document.createElement('b'), { textContent: s.info.title }),
                                    Object.assign(document.createElement('div'), { textContent: s.info.text }));
  }
}
