// Collision and mouse picking with rays.
// Same rules and numbers as python/physics.py.
//
// Colliders live on the ground plane (x, z), because characters only walk:
//   { type: 'box', lo: [x, z], hi: [x, z], height }      from an AABB (houses, cars, fences)
//   { type: 'circle', c: [x, z], r, height }            a trunk (trees)
import * as THREE from 'three';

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
export function pushOut(pos, radius, colliders) {
  let px = pos.x, pz = pos.z;
  for (const c of colliders) {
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
        const k = gaps.indexOf(Math.min(...gaps));
        if (k === 0) px = c.lo[0] - radius;
        else if (k === 1) px = c.hi[0] + radius;
        else if (k === 2) pz = c.lo[1] - radius;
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

// Slab method: distance to the first hit, or null (THREE.Ray.intersectBox does the same).
export function rayAABB(ray, box) {
  const hit = ray.intersectBox(box, new THREE.Vector3());
  return hit ? hit.distanceTo(ray.origin) : null;
}

export function rayGround(ray) {
  if (Math.abs(ray.direction.y) < 1e-9) return null;
  const t = -ray.origin.y / ray.direction.y;
  return t > 0 ? t : null;
}
