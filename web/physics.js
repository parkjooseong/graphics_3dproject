// Collision and mouse picking with rays.
// Same rules and numbers as python/physics.py.
//
// Colliders live on the ground plane (x, z), because characters only walk:
//   { type: 'box', lo: [x, z], hi: [x, z], height }      from an AABB (houses, cars, fences)
//   { type: 'circle', c: [x, z], r, height }            a trunk (trees)
import * as THREE from 'three';
import { BVH } from './bvh.js';

// models that never block anyone (flat or tiny)
const SKIP = ['flower', 'grass', 'plant', 'mushroom', 'path', 'driveway', 'ground', 'lily', 'crop', 'road', 'tile'];
// models where only a thin trunk or pole at the model origin blocks: [name part, radius in m]
const POLES = [['tree', 0.35], ['light', 0.2], ['sign', 0.15], ['parasol', 0.15], ['pole', 0.2]];

export function makeCollider(name, box, pos) {
  const height = box.max.y - box.min.y;
  if (SKIP.some((k) => name.includes(k)) || height < 0.4) return null;
  for (const [part, r] of POLES) {             // wide canopy or arm, only the pole blocks
    if (name.includes(part)) return { type: 'circle', c: [pos.x, pos.z], r, height };
  }
  return { type: 'box', lo: [box.min.x, box.min.z], hi: [box.max.x, box.max.z], height };
}

// Move a circle (pos.xz, radius) out of every collider. Sliding along walls comes
// for free: only the component into the wall is removed.
//
// Broad phase with a BVH (bvh.js): the colliders' boxes are put in a tree once (again when more
// colliders are added), and only those whose box overlaps a square around the player (grown by
// SLACK, since each push moves the circle a little) go to the exact test below. They are tested
// in their original order, so the result is the same as testing all of them (?bvhbench=1 checks).
// brute = true tests every collider, for that comparison.
const SLACK = 0.5;                              // m, more than one push moves the player in a frame
const trees = new WeakMap();                    // colliders array -> { n, bvh, hits }
const query = { min: new THREE.Vector3(0, -Infinity, 0), max: new THREE.Vector3(0, Infinity, 0) };

export function colliderBox(c) {
  return c.type === 'box'
    ? { min: new THREE.Vector3(c.lo[0], 0, c.lo[1]), max: new THREE.Vector3(c.hi[0], c.height, c.hi[1]) }
    : { min: new THREE.Vector3(c.c[0] - c.r, 0, c.c[1] - c.r), max: new THREE.Vector3(c.c[0] + c.r, c.height, c.c[1] + c.r) };
}

export function colliderTree(colliders) {
  let t = trees.get(colliders);
  if (!t || t.n !== colliders.length) {
    t = { n: colliders.length, bvh: new BVH(colliders.map(colliderBox)), hits: [] };
    trees.set(colliders, t);
  }
  return t.bvh;
}

export function pushOut(pos, radius, colliders, brute = false) {
  let px = pos.x, pz = pos.z;
  let n = colliders.length, hits = null;
  if (!brute) {
    const bvh = colliderTree(colliders);
    const r = radius + SLACK;
    query.min.x = px - r; query.max.x = px + r;
    query.min.z = pz - r; query.max.z = pz + r;
    hits = bvh.overlap(query, trees.get(colliders).hits).sort((a, b) => a - b);
    n = hits.length;
  }
  for (let k = 0; k < n; k++) {
    const c = colliders[hits ? hits[k] : k];
    if (c.type === 'box') {
      const qx = Math.min(Math.max(px, c.lo[0]), c.hi[0]);   // closest point of the box
      const qz = Math.min(Math.max(pz, c.lo[1]), c.hi[1]);
      const dx = px - qx, dz = pz - qz;
      const dist = Math.hypot(dx, dz);
      if (dist >= radius) continue;
      if (dist > 1e-9) {                        // outside the box, but too close
        px = qx + (dx / dist) * radius; pz = qz + (dz / dist) * radius;
      } else {                                  // centre inside: leave by the nearest side
        const gaps = [px - c.lo[0], c.hi[0] - px, pz - c.lo[1], c.hi[1] - pz];
        const g = gaps.indexOf(Math.min(...gaps));
        if (g === 0) px = c.lo[0] - radius;
        else if (g === 1) px = c.hi[0] + radius;
        else if (g === 2) pz = c.lo[1] - radius;
        else pz = c.hi[1] + radius;
      }
    } else {
      const dx = px - c.c[0], dz = pz - c.c[1];
      const dist = Math.hypot(dx, dz);
      if (dist < c.r + radius) {
        const nx = dist > 1e-9 ? dx / dist : 1, nz = dist > 1e-9 ? dz / dist : 0;
        px = c.c[0] + nx * (c.r + radius); pz = c.c[1] + nz * (c.r + radius);
      }
    }
  }
  pos.x = px; pos.z = pz;
  return pos;
}

// ------------------------------------------------------------ picking
// World-space ray through pixel (mx, my). Pixel y grows downward.
export function mouseRay(mx, my, width, height, camera) {
  const ndc = new THREE.Vector2((2 * mx) / width - 1, 1 - (2 * my) / height);
  const ray = new THREE.Raycaster();
  ray.setFromCamera(ndc, camera);
  return ray.ray;
}

// ------------------------------------------------------------ ray vs AABB (slab method)
// An axis-aligned box is where three slabs overlap: lo.x <= x <= hi.x, and the same for y and z.
// Along the ray p(t) = o + t d, each slab is crossed between
//     t1 = (lo - o) / d   and   t2 = (hi - o) / d      (swapped when d < 0)
// so the ray is inside the box from the largest entry to the smallest exit:
//     tNear = max(t1x, t1y, t1z),  tFar = min(t2x, t2y, t2z)
// The ray misses when tNear > tFar (the slabs never overlap) or tFar < 0 (the box is behind).
// A ray parallel to an axis (d = 0) is inside that slab for every t, or for none.
// Only 6 subtractions, 3 divisions and comparisons per box. signs.js runs it on the nodes of a BVH
// over the building boxes (bvh.js), so most buildings are never tested one by one.
export const slabStats = { tests: 0 };        // tests since the last reset (debug panel)
const slabHit = { near: 0, far: 0 };
// { near, far } (near < 0 when the ray starts inside the box), or null. The object is reused.
export function raySlab(ray, box) {
  slabStats.tests++;
  const o = ray.origin, d = ray.direction, lo = box.min, hi = box.max;
  let tNear = -Infinity, tFar = Infinity, t1, t2, s;
  // x slab
  if (d.x !== 0) {
    t1 = (lo.x - o.x) / d.x; t2 = (hi.x - o.x) / d.x;
    if (t1 > t2) { s = t1; t1 = t2; t2 = s; }
    tNear = t1; tFar = t2;
    if (tFar < 0) return null;
  } else if (o.x < lo.x || o.x > hi.x) return null;   // parallel to the slab and outside it
  // y slab
  if (d.y !== 0) {
    t1 = (lo.y - o.y) / d.y; t2 = (hi.y - o.y) / d.y;
    if (t1 > t2) { s = t1; t1 = t2; t2 = s; }
    if (t1 > tNear) tNear = t1;
    if (t2 < tFar) tFar = t2;
    if (tNear > tFar || tFar < 0) return null;          // early out: no overlap, or behind the ray
  } else if (o.y < lo.y || o.y > hi.y) return null;
  // z slab
  if (d.z !== 0) {
    t1 = (lo.z - o.z) / d.z; t2 = (hi.z - o.z) / d.z;
    if (t1 > t2) { s = t1; t1 = t2; t2 = s; }
    if (t1 > tNear) tNear = t1;
    if (t2 < tFar) tFar = t2;
    if (tNear > tFar || tFar < 0) return null;
  } else if (o.z < lo.z || o.z > hi.z) return null;
  slabHit.near = tNear; slabHit.far = tFar;
  return slabHit;
}

// distance to the first hit in front of the ray origin (the exit point when it starts inside), or null
export function rayAABB(ray, box) {
  const h = raySlab(ray, box);
  return h ? (h.near >= 0 ? h.near : h.far) : null;
}

export function rayGround(ray) {
  if (Math.abs(ray.direction.y) < 1e-9) return null;
  const t = -ray.origin.y / ray.direction.y;
  return t > 0 ? t : null;
}
