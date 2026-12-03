// The three places the alerts send the player to, made easy to find from a distance:
//   광장 (주민 집결지)  a round paved square (canvas brick texture) with a stone border around the
//                      monument, benches, street lights and flower beds on its edge (PLAZA_PROPS,
//                      models placed by main.js like scene.json props)
//   지하 대피소        a big glowing green 민방위 대피소 sign over the subway entrance, a yellow
//                      guide line with arrows on the ground from the square to it, and during an
//                      alert a green light beam and a bobbing marker above it
//   상가 건물 (고층)    the east shop building gets a tower on top (blue glass, window grid), a lit
//                      sign and red aviation lights that blink on its roof, and a sign over its door
// Each also gets an icon on the minimap (minimap.js addLandmark), kept at the map's edge when far.
import * as THREE from 'three';
import { ROOMS } from './layout.js';

export const PLAZA_CENTER = [0, -3];               // the paving (the gathering ring is at 0, -5: stages.js)
const PLAZA_R = 7;
const SHELTER = [-30, 0];                         // the subway entrance (scene.json)
const TOWER = [36, 0];                            // building-d, the east shops with the lobby door (layout.js)

// benches, lights and flower beds on the square's edge, on the diagonals (the paths run north-south
// and east-west through it)
export const PLAZA_PROPS = (() => {
  const [cx, cz] = PLAZA_CENTER, out = [];
  for (const deg of [45, 135, 225, 315]) {
    const a = THREE.MathUtils.degToRad(deg), dx = Math.sin(a), dz = Math.cos(a);
    out.push({ model: 'city-kit-roads/light-square.glb', pos: [cx + dx * 7.7, 0, cz + dz * 7.7], rotY: deg + 180 });
    out.push({ model: 'city-kit-suburban/planter.glb', pos: [cx + dx * 5.6, 0, cz + dz * 5.6], rotY: deg, scale: 0.7 });
    for (const side of [-1, 1]) {             // two benches beside each flower bed, facing the middle
      const b = a + side * 0.42;
      out.push({ model: 'shelter/bench.glb', pos: [cx + Math.sin(b) * 5.9, 0, cz + Math.cos(b) * 5.9],
        rotY: THREE.MathUtils.radToDeg(b) + 180, scale: 1.5 });
    }
  }
  return out;
})();

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const FONT = 'system-ui, "Malgun Gothic", sans-serif';

// a glowing sign: unlit (MeshBasic) so it reads in the smoke and at night, a dark frame behind
function glowSign(text, sub, w, h, { bg = '#0f8a3c', fg = '#ffffff', icon = null } = {}) {
  const tex = canvasTex(1024, Math.round(1024 * h / w), (g, W, H) => {
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.strokeStyle = fg; g.lineWidth = 12; g.strokeRect(14, 14, W - 28, H - 28);
    let x0 = 0;
    if (icon) { icon(g, 40, 30, H - 60); x0 = H - 30; }
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    const cx = (W + x0) / 2;
    g.font = `900 ${Math.round(H * (sub ? 0.42 : 0.55))}px ${FONT}`;
    g.fillText(text, cx, H * (sub ? 0.4 : 0.52));
    if (sub) { g.font = `700 ${Math.round(H * 0.2)}px ${FONT}`; g.fillText(sub, cx, H * 0.78); }
  });
  const g = new THREE.Group();
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  face.position.z = 0.06;
  const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, h + 0.16, 0.1), new THREE.MeshStandardMaterial({ color: 0x2a2d30, roughness: 0.6 }));
  g.add(frame, face);
  return g;
}

// pictogram of the 민방위 대피소 sign: a person going down into a shelter
function shelterIcon(g, x, y, s) {
  g.fillStyle = '#fff';
  g.beginPath(); g.moveTo(x, y + s * 0.45); g.lineTo(x + s * 0.5, y); g.lineTo(x + s, y + s * 0.45); g.closePath(); g.fill();   // roof
  g.fillRect(x + s * 0.12, y + s * 0.45, s * 0.76, s * 0.55);
  g.fillStyle = '#0f8a3c';
  g.fillRect(x + s * 0.3, y + s * 0.55, s * 0.4, s * 0.45);                    // doorway
  g.fillStyle = '#fff';
  g.beginPath(); g.arc(x + s * 0.5, y + s * 0.63, s * 0.06, 0, Math.PI * 2); g.fill();   // head
  g.fillRect(x + s * 0.46, y + s * 0.7, s * 0.08, s * 0.2);                     // body
}

export class Landmarks {
  // props = main.js props ({ obj, box }), machine = stages.js StageMachine
  constructor(scene, props, machine) {
    this.root = new THREE.Group();
    this.root.name = 'landmarks';
    scene.add(this.root);
    this.t = 0;
    this.signs = [];                                 // posts as colliders (main.js)
    this.buildPlaza();
    this.buildShelter();
    this.buildTower(props.find((p) => p.obj.name === 'building-d'));
    this.alert = false;
    machine.on('alert', (s) => { this.alert = s.id !== 'all-clear'; });
    machine.on('ending', () => { this.alert = false; });
  }

  // ---------------------------------------------------------- 광장
  buildPlaza() {
    const [cx, cz] = PLAZA_CENTER;
    // warm brick paving in rings, darker joints, a lighter centre medallion
    const tex = canvasTex(1024, 1024, (g, W) => {
      const c = W / 2;
      g.fillStyle = '#b9a58e'; g.fillRect(0, 0, W, W);
      for (let r = 40, k = 0; r < c; r += 38, k++) {
        const n = Math.round((2 * Math.PI * r) / 46);
        for (let i = 0; i < n; i++) {
          const a0 = (i + (k % 2) * 0.5) / n * Math.PI * 2, a1 = a0 + (Math.PI * 2) / n * 0.92;
          const v = 150 + ((i * 37 + k * 11) % 40);
          g.fillStyle = k % 6 === 5 ? '#d9cfc0' : `rgb(${v + 30}, ${v - 5}, ${v - 35})`;
          g.beginPath(); g.arc(c, c, r + 34, a0, a1); g.arc(c, c, r, a1, a0, true); g.closePath(); g.fill();
        }
      }
      g.fillStyle = '#e4dccf'; g.beginPath(); g.arc(c, c, 40, 0, Math.PI * 2); g.fill();
    });
    const disk = new THREE.Mesh(new THREE.CircleGeometry(PLAZA_R, 72), new THREE.MeshStandardMaterial({
      map: tex, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1 }));
    disk.rotation.x = -Math.PI / 2;
    disk.position.set(cx, 0.1, cz);                  // above the path tiles under it (the middle one's top is at 0.08:
    // at 0.075 the grey tile showed through the paving from some camera angles)
    disk.receiveShadow = true;
    const border = new THREE.Mesh(new THREE.RingGeometry(PLAZA_R, PLAZA_R + 0.4, 72), new THREE.MeshStandardMaterial({
      color: 0xe8e2d6, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -1 }));
    border.rotation.x = -Math.PI / 2;
    border.position.set(cx, 0.105, cz);
    border.receiveShadow = true;
    this.root.add(disk, border);
  }

  // a sign board on two posts; at = [x, z], rot = heading of its face (rad)
  postSign(text, sub, at, rot, { bg = '#0f8a3c', w = 2.6, h = 1.0, top = 3.0, title, text: info, icon = null } = {}) {
    const g = new THREE.Group();
    g.position.set(at[0], 0, at[1]);
    g.rotation.y = rot;
    const post = new THREE.MeshStandardMaterial({ color: 0x7d848a, metalness: 0.6, roughness: 0.4 });
    for (const dx of [-w / 2 + 0.15, w / 2 - 0.15]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, top, 10), post);
      p.position.set(dx, top / 2, 0);
      p.castShadow = true;
      g.add(p);
    }
    const board = glowSign(text, sub, w, h, { bg, icon });
    board.position.y = top + h / 2 - 0.1;
    board.userData.sign = { title, text: info };
    g.add(board);
    this.root.add(g);
    const c = Math.cos(rot), s = Math.sin(rot);
    for (const dx of [-w / 2 + 0.15, w / 2 - 0.15]) this.signs.push({ type: 'circle', c: [at[0] + dx * c, at[1] - dx * s], r: 0.12, height: top });
    return g;
  }

  // ---------------------------------------------------------- 지하 대피소
  buildShelter() {
    const [sx, sz] = SHELTER;
    // the big sign over the entrance, facing east (the road and the square)
    const sign = glowSign('민방위 대피소', 'CIVIL DEFENSE SHELTER · 지하', 3.6, 1.15, { icon: shelterIcon });
    sign.position.set(sx + 1.2, 4.2, sz);
    sign.rotation.y = Math.PI / 2;
    sign.userData.sign = { title: '민방위 대피소', text: '지하철역 지하에 있는 주민 대피시설입니다. 공습경보·핵 경보 때 이 계단으로 내려갑니다.', shelter: true };
    const glow = new THREE.PointLight(0x33ff77, 4, 9, 1.6);   // the sign lights the pavement green
    glow.position.set(sx + 2.2, 3.6, sz);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 4.2, 10), new THREE.MeshStandardMaterial({ color: 0x7d848a, metalness: 0.6, roughness: 0.4 }));
    pole.position.set(sx + 1.2, 2.1, sz - 2.0);
    this.signs.push({ type: 'circle', c: [sx + 1.2, sz - 2.0], r: 0.12, height: 4.2 });
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 2.0), pole.material);
    arm.position.set(sx + 1.2, 4.2 + 0.62, sz - 1.0);
    this.root.add(sign, glow, pole, arm);

    // a yellow guide line with arrows on the ground: from the square's west edge to the entrance
    const ARROW = canvasTex(256, 128, (g, W, H) => {
      g.clearRect(0, 0, W, H);
      g.fillStyle = '#ffd23a';
      g.fillRect(0, H * 0.4, W, H * 0.2);
      g.beginPath(); g.moveTo(W * 0.15, H * 0.12); g.lineTo(W * 0.55, H * 0.5); g.lineTo(W * 0.15, H * 0.88);
      g.lineTo(W * 0.3, H * 0.88); g.lineTo(W * 0.7, H * 0.5); g.lineTo(W * 0.3, H * 0.12); g.closePath(); g.fill();
    });
    ARROW.wrapS = THREE.RepeatWrapping;
    const x0 = PLAZA_CENTER[0] - PLAZA_R - 0.6, x1 = ROOMS.underground.outside.at[0] + 1.3, len = x0 - x1;
    ARROW.repeat.set(len / 1.4, 1);
    const line = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.7), new THREE.MeshBasicMaterial({
      map: ARROW, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, toneMapped: false }));
    line.rotation.set(-Math.PI / 2, 0, Math.PI);     // arrows point west (-x)
    line.position.set((x0 + x1) / 2, 0.05, sz + 1.6);
    this.root.add(line);

    // during an alert: a green beam of light and a bobbing marker above the entrance
    const beamTex = canvasTex(8, 256, (g, W, H) => {
      const gr = g.createLinearGradient(0, H, 0, 0);
      gr.addColorStop(0, 'rgba(40,255,110,0.8)'); gr.addColorStop(0.5, 'rgba(40,230,100,0.3)'); gr.addColorStop(1, 'rgba(40,230,100,0)');
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
    });
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, 40, 24, 1, true), new THREE.MeshBasicMaterial({
      map: beamTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, fog: false }));
    this.beam.position.set(sx, 26, sz);                // from above the sign up into the sky
    this.marker = new THREE.Mesh(new THREE.OctahedronGeometry(0.55), new THREE.MeshBasicMaterial({ color: 0x3dff7a, toneMapped: false }));
    this.marker.position.set(sx + 1.2, 6.0, sz);
    this.beam.visible = this.marker.visible = false;
    this.root.add(this.beam, this.marker);
  }

  // ---------------------------------------------------------- 상가 건물 (고층)
  buildTower(base) {
    if (!base) return;
    // the round turbine vent on the building's lower roof goes to the other side of that roof: the
    // model is one mesh, so its vertices (a small box in the model's own units) are moved over
    base.obj.traverse((m) => {
      if (!m.isMesh) return;
      m.geometry = m.geometry.clone();
      const p = m.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        if (x > -0.3 && x < -0.2 && y > 0.79 && y < 0.9 && z > -0.3 && z < -0.18) p.setX(i, x + 0.503);
      }
      p.needsUpdate = true;
      m.geometry.computeBoundingBox();
      m.geometry.computeBoundingSphere();
    });
    const b = base.box, top = b.max.y;
    const w = (b.max.x - b.min.x) * 0.82, d = (b.max.z - b.min.z) * 0.82, H = 16;
    const [cx, cz] = [(b.min.x + b.max.x) / 2, (b.min.z + b.max.z) / 2];
    // blue glass with a window grid, lit windows here and there
    const win = canvasTex(256, 512, (g, W, Hh) => {
      g.fillStyle = '#2a6fc4'; g.fillRect(0, 0, W, Hh);
      for (let r = 0; r < 8; r++) for (let c = 0; c < 4; c++) {
        const lit = (r * 7 + c * 3) % 5 === 0;
        g.fillStyle = lit ? '#ffe7a3' : '#9fd0ff';
        g.fillRect(c * 64 + 8, r * 64 + 10, 48, 44);
      }
      g.fillStyle = '#e9eef3'; for (let r = 0; r <= 8; r++) g.fillRect(0, r * 64, W, 6);
    });
    win.wrapS = win.wrapT = THREE.RepeatWrapping;
    const mats = [w, w, null, null, w, w].map((_, i) => {
      const t = win.clone();
      t.needsUpdate = true;
      t.repeat.set((i < 2 ? d : w) / 4, H / 8);
      return new THREE.MeshStandardMaterial({ map: t, roughness: 0.35, metalness: 0.2, emissive: 0x0c2a55, emissiveIntensity: 0.6 });
    });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x55606b, roughness: 0.8 });
    mats[2] = mats[3] = roofMat;
    const tower = new THREE.Mesh(new THREE.BoxGeometry(d, H, w), mats);   // building faces west: its depth runs along x
    tower.position.set(cx, top + H / 2, cz);
    tower.castShadow = tower.receiveShadow = true;
    tower.name = 'tower';
    this.root.add(tower);
    this.tower = { box: new THREE.Box3().setFromObject(tower) };
    // the lit sign on the roof edge, facing west (the square)
    const sign = glowSign('한빛타워', '고층 건물 · 위층 대피', 6.2, 1.8, { bg: '#1d5fa8' });
    sign.position.set(cx - d / 2 - 0.05, top + H + 1.1, cz);
    sign.rotation.y = -Math.PI / 2;
    sign.userData.sign = { title: '한빛타워 (상가 건물)', text: '주변에서 가장 높은 건물입니다. 화생방경보 때는 계단으로 이 건물 위층 실내에 대피합니다.' };
    // red aviation lights on the four roof corners (blink in update)
    this.avLights = [];
    for (const [sx, sz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), new THREE.MeshBasicMaterial({ color: 0xff2a2a, toneMapped: false }));
      m.position.set(cx + sx * (d / 2 - 0.3), top + H + 0.25, cz + sz * (w / 2 - 0.3));
      this.avLights.push(m);
      this.root.add(m);
    }
    // a sign over the lobby door
    const dz = ROOMS.lobby.outside.at[1];
    const door = glowSign('상가 건물 (고층)', '입구 · 계단으로 위층', 2.6, 0.8, { bg: '#1d5fa8' });
    door.position.set(b.min.x - 0.12, 3.3, dz);
    door.rotation.y = -Math.PI / 2;
    door.userData.sign = { title: '상가 건물 입구', text: '로비에서 계단으로 위층에 올라갑니다. 경보 중에는 엘리베이터를 타지 않습니다.' };
    this.root.add(sign, door);
  }

  update(dt) {
    this.t += dt;
    const on = this.alert;
    this.beam.visible = this.marker.visible = on;
    if (on) {
      this.beam.material.opacity = 0.45 + 0.2 * Math.sin(this.t * 3);
      this.marker.position.y = 6.0 + Math.sin(this.t * 2.4) * 0.35;
      this.marker.rotation.y += dt * 1.8;
    }
    const blink = (this.t % 1.5) < 0.35;            // aviation lights: a short flash every 1.5 s
    for (const m of this.avLights ?? []) m.visible = blink;
  }
}
