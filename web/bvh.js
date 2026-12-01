// BVH (Bounding Volume Hierarchy) over axis-aligned boxes, from the W10 lecture
// "Visibility and Spatial Data Structures", written by hand (no three-mesh-bvh, no Raycaster).
//
// Why: the town has a few hundred boxes (houses, trees, cars, furniture). Asking "does this ray
// hit any of them?" or "which of them touch the player?" box by box costs n tests every time.
// A BVH groups nearby boxes under one bigger box, and those under bigger ones, up to one root box.
// When a ray misses a group's box, nothing inside it can be hit, so the whole subtree is skipped.
//
// Building (the lecture's BuildBVH, top down):
//   1. the node's AABB = min / max over the boxes it holds
//   2. split along the longest axis of that AABB, at its middle, by each box's centre
//   3. if one side is empty (all centres on one side), sort by centre and split by count (median)
//   4. recurse on both halves; a node with LEAF boxes or fewer is a leaf
//
// Using it:
//   raycast(ray, tMax, hit)   ray vs the tree with the slab test (physics.js raySlab): a node is
//                             opened only when the ray enters its box before tMax. Signs use it
//                             for "is a building in front of this sign?" (signs.js)
//   overlap(box, out)         AABB vs AABB (min_a <= max_b and min_b <= max_a on all 3 axes):
//                             the broad phase of the player collision (physics.js pushOut)
//   frustum(planes, out)      view frustum culling with the p / n vertex test (classifyBox below):
//                             outside -> skip the subtree, inside -> take it whole, else go down
//
// stats counts box tests since the last reset, next to the brute force count (n per query),
// for the developer panel and the report.
import * as THREE from 'three';
import { raySlab } from './physics.js';

const LEAF = 2;                       // boxes per leaf (the lecture splits down to 1 triangle;
                                      // 2 keeps the tree half as deep for a few hundred boxes)

export class BVHNode {
  constructor(level) {
    this.min = new THREE.Vector3(Infinity, Infinity, Infinity);
    this.max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
    this.left = null;
    this.right = null;
    this.items = null;                // leaf only: indices into bvh.items
    this.parent = null;
    this.level = level;
  }
  get isLeaf() { return this.items !== null; }
}

export class BVH {
  // items: [{ min: Vector3, max: Vector3, ... }] (THREE.Box3 works). They are not copied: build
  // again (or call refit) if they move. Leaves keep indices, so payloads stay with the caller.
  constructor(items) {
    this.items = items;
    this.nodeCount = 0;
    this.depth = 0;
    this.stats = { queries: 0, boxTests: 0, brute: 0 };
    this.stack = [];
    const centres = items.map((b) => new THREE.Vector3().addVectors(b.min, b.max).multiplyScalar(0.5));
    this.root = items.length ? this.build(items.map((_, i) => i), centres, 0) : null;
  }

  build(idx, centres, level) {
    const node = new BVHNode(level);
    this.nodeCount++;
    this.depth = Math.max(this.depth, level);
    for (const i of idx) { node.min.min(this.items[i].min); node.max.max(this.items[i].max); }   // 1. AABB
    if (idx.length <= LEAF) { node.items = idx; return node; }

    // 2. longest axis, middle of the node box
    const ext = new THREE.Vector3().subVectors(node.max, node.min);
    const axis = ext.x >= ext.y && ext.x >= ext.z ? 'x' : ext.y >= ext.z ? 'y' : 'z';
    const mid = 0.5 * (node.min[axis] + node.max[axis]);
    let left = idx.filter((i) => centres[i][axis] <= mid);
    let right = idx.filter((i) => centres[i][axis] > mid);
    // 3. every centre on one side (one huge box next to small ones): split by count instead
    if (!left.length || !right.length) {
      const sorted = [...idx].sort((a, b) => centres[a][axis] - centres[b][axis]);
      const half = sorted.length >> 1;
      left = sorted.slice(0, half);
      right = sorted.slice(half);
    }
    node.left = this.build(left, centres, level + 1);    // 4. recurse
    node.right = this.build(right, centres, level + 1);
    node.left.parent = node.right.parent = node;
    return node;
  }

  // ------------------------------------------------------------ ray
  // Visits the items whose box the ray enters in front of tMax.
  // hit(i, near, far) gets each such item (near < 0 when the ray starts inside it) and may return
  // true to stop the walk (an "any hit" query). Returns true when it was stopped.
  raycast(ray, tMax, hit) {
    this.stats.queries++;
    this.stats.brute += this.items.length;
    if (!this.root) return false;
    // depth first with an explicit stack (no recursion, no garbage): pop a node, test its box,
    // push its children only when the ray enters the box before tMax
    const stack = this.stack;
    let top = 0;
    stack[top++] = this.root;
    while (top > 0) {
      const node = stack[--top];
      this.stats.boxTests++;
      const h = raySlab(ray, node);         // the node is a box too: { min, max }
      if (!h || h.near >= tMax) continue;   // missed, or only entered behind tMax: skip the subtree
      if (node.items) {
        for (const i of node.items) {
          this.stats.boxTests++;
          const b = raySlab(ray, this.items[i]);
          if (b && b.near < tMax && hit(i, b.near, b.far)) return true;
        }
      } else {
        stack[top++] = node.right;
        stack[top++] = node.left;
      }
    }
    return false;
  }

  // ------------------------------------------------------------ box
  // indices of the items whose AABB overlaps box ({ min, max }), into out (cleared first)
  overlap(box, out = []) {
    out.length = 0;
    this.stats.queries++;
    this.stats.brute += this.items.length;
    if (this.root) this.overlapNode(this.root, box, out);
    return out;
  }

  overlapNode(node, box, out) {
    this.stats.boxTests++;
    if (!aabbOverlap(node, box)) return;   // the whole subtree is skipped here
    if (node.isLeaf) {
      for (const i of node.items) {
        this.stats.boxTests++;
        if (aabbOverlap(this.items[i], box)) out.push(i);
      }
      return;
    }
    this.overlapNode(node.left, box, out);
    this.overlapNode(node.right, box, out);
  }

  // ------------------------------------------------------------ view frustum
  // indices of the items that may be in view (inside or crossing the frustum), into out.
  // classes (optional Map node -> OUTSIDE / INSIDE / CROSSING) records what was decided where,
  // for the debug view (bvhview.js)
  frustum(planes, out = [], classes = null) {
    out.length = 0;
    this.stats.queries++;
    this.stats.brute += this.items.length;
    if (this.root) this.frustumNode(this.root, planes, out, classes);
    return out;
  }

  frustumNode(node, planes, out, classes) {
    this.stats.boxTests++;
    const c = classifyBox(planes, node);
    if (classes) classes.set(node, c);
    if (c === OUTSIDE) return;                         // nothing below can be seen
    if (c === INSIDE) { this.collect(node, out); return; }   // everything below is seen, no more tests
    if (node.isLeaf) {
      for (const i of node.items) {
        this.stats.boxTests++;
        if (classifyBox(planes, this.items[i]) !== OUTSIDE) out.push(i);
      }
      return;
    }
    this.frustumNode(node.left, planes, out, classes);
    this.frustumNode(node.right, planes, out, classes);
  }

  collect(node, out) {
    if (node.isLeaf) out.push(...node.items);
    else { this.collect(node.left, out); this.collect(node.right, out); }
  }

  // nodes of one level (leaves above it count as theirs), for the debug view
  level(n, out = []) {
    const walk = (node) => {
      if (node.level === n || node.isLeaf) out.push(node);
      else { walk(node.left); walk(node.right); }
    };
    if (this.root) walk(this.root);
    return out;
  }

  resetStats() { this.stats.queries = this.stats.boxTests = this.stats.brute = 0; }
}

// Two AABBs overlap when their intervals overlap on every axis:
//   a.min <= b.max and b.min <= a.max, for x, y and z. One separated axis is enough to say no.
export function aabbOverlap(a, b) {
  return a.min.x <= b.max.x && b.min.x <= a.max.x
      && a.min.y <= b.max.y && b.min.y <= a.max.y
      && a.min.z <= b.max.z && b.min.z <= a.max.z;
}

// ------------------------------------------------------------ frustum planes and the p / n vertex test
export const OUTSIDE = 0, INSIDE = 1, CROSSING = 2;

// The 6 planes (n . x + d >= 0 inside) of a camera's view frustum, from M = projection * view.
// A world point x is in view when -w <= x_clip, y_clip, z_clip <= w, with clip = M x. Each of the
// six inequalities is a plane: row4 + row1 >= 0 (left), row4 - row1 >= 0 (right), and so on
// (Gribb & Hartmann). Normalised so that n has length 1.
export function frustumPlanes(camera, planes = []) {
  const m = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements;
  // column-major: row r, column c is m[c * 4 + r]
  const row = (r) => [m[r], m[4 + r], m[8 + r], m[12 + r]];
  const [r1, r2, r3, r4] = [row(0), row(1), row(2), row(3)];
  const combos = [[r4, r1, 1], [r4, r1, -1], [r4, r2, 1], [r4, r2, -1], [r4, r3, 1], [r4, r3, -1]];
  combos.forEach(([a, b, s], k) => {
    const p = planes[k] ?? (planes[k] = { n: new THREE.Vector3(), d: 0 });
    p.n.set(a[0] + s * b[0], a[1] + s * b[1], a[2] + s * b[2]);
    const len = p.n.length();
    p.n.divideScalar(len);
    p.d = (a[3] + s * b[3]) / len;
  });
  return planes;
}

// Box against the frustum with only 2 of its 8 corners per plane:
//   p vertex: on each axis the max where n is positive, the min where it is negative
//             (the corner furthest along n, so the most "inside" one)
//   n vertex: the opposite corner (the most "outside" one)
// Every other corner lies between them, so
//   p vertex outside one plane  -> the whole box is outside (stop at once)
//   n vertex inside all planes  -> the whole box is inside
//   otherwise                   -> it crosses the frustum
export function classifyBox(planes, box) {
  let inside = true;
  for (const { n, d } of planes) {
    const px = n.x >= 0 ? box.max.x : box.min.x;
    const py = n.y >= 0 ? box.max.y : box.min.y;
    const pz = n.z >= 0 ? box.max.z : box.min.z;
    if (n.x * px + n.y * py + n.z * pz + d < 0) return OUTSIDE;
    const nx = n.x >= 0 ? box.min.x : box.max.x;
    const ny = n.y >= 0 ? box.min.y : box.max.y;
    const nz = n.z >= 0 ? box.min.z : box.max.z;
    if (n.x * nx + n.y * ny + n.z * nz + d < 0) inside = false;
  }
  return inside ? INSIDE : CROSSING;
}
