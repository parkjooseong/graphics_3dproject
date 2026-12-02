// Minimap HUD: a second, top-down orthographic camera drawn into a corner viewport.
// Same idea as python/minimap.py:
//   - setViewport + setScissor restrict drawing (and clearing) to the corner rectangle
//   - the camera looks straight down with "up" = -Z, so north is up on the map
//   - three.js culls objects outside the camera frustum by itself
//   - icons live on layer 1, which only the minimap camera renders
//   - "전체 보기" (button or Tab): the map grows from the corner and shows the whole town (FULL)
import * as THREE from 'three';

export const SIZE = 240;     // CSS pixels
export const MARGIN = 16;    // CSS pixels from the window corner
export const RANGE = 24;     // half width of the map square, m
const ICON_LAYER = 1;
const Y = 40;                // icons float above everything
const FULL = { range: 66, center: new THREE.Vector3(0, 0, -2) };   // the whole town (x -62..62, z -48..48)
const GROW = 0.25;           // s to open / close the big map

function icon(geometry, color, order) {
  const m = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color, depthTest: false, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;      // lay the flat shape on the ground plane
  m.renderOrder = order;
  m.layers.set(ICON_LAYER);
  return m;
}

function arrowShape(size) {         // triangle pointing along +Y in shape space
  const s = new THREE.Shape();
  s.moveTo(0, size); s.lineTo(-0.7 * size, -0.6 * size); s.lineTo(0.7 * size, -0.6 * size); s.closePath();
  return new THREE.ShapeGeometry(s);
}

export class Minimap {
  constructor(scene) {
    this.scene = scene;
    this.camera = new THREE.OrthographicCamera(-RANGE, RANGE, RANGE, -RANGE, 1, 160);
    this.camera.up.set(0, 0, -1);
    this.camera.layers.enable(ICON_LAYER);
    this.center = new THREE.Vector3();
    const s = RANGE * 0.07;          // icon size in metres (about 8 px)
    this.icons = {
      playerBack: icon(arrowShape(s * 1.35), 0x1a1a1a, 20), player: icon(arrowShape(s), 0xffd91a, 21),
      target: icon(new THREE.RingGeometry(s * 0.45, s * 0.6, 20), 0x33ff66, 19),
    };
    const wedgeGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Array(12).fill(0), 3));
    this.wedge = new THREE.LineSegments(wedgeGeo, new THREE.LineBasicMaterial({ color: 0xffffff, depthTest: false }));
    this.wedge.renderOrder = 18;
    this.wedge.layers.set(ICON_LAYER);
    this.wedge.frustumCulled = false;
    for (const m of [...Object.values(this.icons), this.wedge]) scene.add(m);
    this.landmarks = [];
    this.size = SIZE;
    this.range = RANGE;
    this.k = 0;                      // 0 = small map around the player .. 1 = the whole town
    this.big = false;
    this.button = Object.assign(document.createElement('button'), { id: 'map-btn', type: 'button' });
    this.button.addEventListener('click', () => this.toggle());
    document.body.append(this.button);
    this.toggle(false);
  }
  toggle(on = !this.big) {
    this.big = on;
    this.button.replaceChildren(on ? '작게 보기 ' : '전체 보기 ', Object.assign(document.createElement('kbd'), { textContent: 'Tab' }));
    this.button.classList.toggle('on', on);
  }

  // a round icon with an emoji for a place (landmarks.js), drawn where the place is: off the map it is
  // not shown (open the whole map to find it)
  addLandmark([x, z], emoji, color) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(64, 64, 62, 0, Math.PI * 2); g.fill();
    g.fillStyle = color; g.beginPath(); g.arc(64, 64, 54, 0, Math.PI * 2); g.fill();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '64px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
    g.fillText(emoji, 64, 70);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const s = RANGE * 0.2;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, Y - 1, z);
    m.renderOrder = 17;
    m.layers.set(ICON_LAYER);
    this.scene.add(m);
    this.landmarks.push({ m, x, z });
  }

  rect() {   // window CSS pixels, origin top-left
    return { left: innerWidth - MARGIN - this.size, top: this.top ?? MARGIN };
  }

  place(m, p, heading = null) {
    m.position.set(p.x, Y, p.z);
    if (heading !== null) m.rotation.set(-Math.PI / 2, 0, heading + Math.PI);   // shape +Y -> model +Z
  }

  update({ player, walkTarget, mainCamera, camYaw }, dt = 1 / 60) {
    // grow / shrink: size on screen, how much of the town it shows, where it looks
    this.k = THREE.MathUtils.clamp(this.k + (this.big ? 1 : -1) * dt / GROW, 0, 1);
    const e = this.k * this.k * (3 - 2 * this.k);
    const bigTop = 112;                              // the big map starts under the stage banner
    const bigSize = Math.max(SIZE, Math.min(innerHeight - bigTop - MARGIN - 44, innerWidth - 2 * MARGIN, 640));
    this.size = Math.round(SIZE + (bigSize - SIZE) * e);
    this.top = Math.round(MARGIN + (bigTop - MARGIN) * e);
    this.range = RANGE + (FULL.range - RANGE) * e;
    const r = this.range;
    Object.assign(this.camera, { left: -r, right: r, top: r, bottom: -r });
    this.camera.updateProjectionMatrix();
    this.center.set(player.pos.x, 0, player.pos.z).lerp(FULL.center, e);
    this.camera.position.set(this.center.x, 80, this.center.z);
    this.camera.lookAt(this.center);
    this.button.style.top = `${this.top + this.size + 8}px`;
    // icons keep about the same size on screen (a little bigger on the big map)
    const iconScale = (r / RANGE) * (SIZE / this.size) * (1 + 0.4 * e);
    for (const m of [...Object.values(this.icons), ...this.landmarks.map((l) => l.m)]) m.scale.setScalar(iconScale);
    const I = this.icons;
    this.place(I.playerBack, player.pos, player.obj.rotation.y);
    this.place(I.player, player.pos, player.obj.rotation.y);
    I.target.visible = walkTarget !== null;
    if (walkTarget) this.place(I.target, walkTarget);
    // what the main camera sees: a wedge of the horizontal field of view
    const half = Math.atan(Math.tan(THREE.MathUtils.degToRad(mainCamera.fov) / 2) * mainCamera.aspect);
    const yaw = camYaw + Math.PI;       // camera forward heading
    const a = this.wedge.geometry.attributes.position;
    [yaw - half, yaw + half].forEach((h, k) => {
      a.setXYZ(2 * k, player.pos.x, Y, player.pos.z);
      a.setXYZ(2 * k + 1, player.pos.x + 12 * iconScale * Math.sin(h), Y, player.pos.z + 12 * iconScale * Math.cos(h));
    });
    a.needsUpdate = true;
  }

  render(renderer) {
    const r = this.rect();
    const SIZE = this.size;
    const x = r.left, y = innerHeight - r.top - SIZE;   // three.js viewports start at the bottom-left
    const border = 3;
    renderer.setScissorTest(true);
    renderer.setScissor(x - border, y - border, SIZE + 2 * border, SIZE + 2 * border);
    renderer.setClearColor(0x1f2924, 1);
    renderer.clear();
    renderer.setViewport(x, y, SIZE, SIZE);
    renderer.setScissor(x, y, SIZE, SIZE);
    const fog = this.scene.fog;
    this.scene.fog = null;                                // no fog from 80 m above
    renderer.render(this.scene, this.camera);
    this.scene.fog = fog;
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, innerWidth, innerHeight);
  }
}
