// The 위급재난문자 at the start of every alert, as one scene instead of text in three places:
//   1. ring  - the phone buzzes; the character takes it out (right arm raised in front of the chest
//              with a phone in the hand, head bent down to look at it). The countdown waits.
//              Meanwhile the camera moves in over the character's right shoulder toward the phone,
//              so the player sees what the character is looking at (closeUp(), main.js blends it in).
//   2. big   - the phone's screen grows from the phone in the 3D view to the middle of the window
//              (projected position and size -> CSS transform), over a dimmed scene. The countdown
//              still waits and the character stays where it is. A click anywhere, Space or P closes it.
//   3. small - the screen shrinks into the phone button at the bottom left, the character puts
//              the phone away and the camera goes back to its place behind the character. The button (or P) opens the same 문자 again; the countdown waits again
//              while it is open.
// The 문자 itself (text, clock, Galaxy / iPhone look) and its sound are alerts.js.
import * as THREE from 'three';

const RING = 1.3;          // s the character looks at the ringing phone before the screen opens
const TILT = 0.35;         // rad the head bends down to look at the phone
// the arms of the mini characters point along -x of their node in the rest pose (T-pose); holding the
// phone, the right arm points forward, a little inward and down, in the torso's frame
const ARM = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0.35, 0.1, 1).normalize());
const PHONE_H = 470;       // CSS px, the phone's own height (index.html #phone); it is scaled to the window
const ZOOM_IN = 1.1;       // s for the camera to move in to the phone (a little shorter than RING)
const ZOOM_OUT = 0.6;      // s back to the follow camera after the phone is put away
const PHONE_LEN = 0.15;    // the phone model's height in its own units (phoneModel)
const EYE = [0.1, 0.5];    // m forward and up from the head joint (the neck) to the character's eyes
const HEAD_R = 0.45;       // m, about the radius of the head around its centre (HEAD_R above the neck)

// what the 3D phone shows while it rings (seen up close by the close-up camera): the alert's
// title on a dark screen, like the first moment of the real 위급재난문자
function screenTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 270;
  const g = c.getContext('2d');
  g.fillStyle = '#1a2233'; g.fillRect(0, 0, 128, 270);
  g.fillStyle = '#fafafa';
  g.beginPath(); g.roundRect(8, 84, 112, 96, 12); g.fill();
  g.fillStyle = '#e5322d';
  g.beginPath(); g.moveTo(64, 96); g.lineTo(82, 128); g.lineTo(46, 128); g.closePath(); g.fill();
  g.fillStyle = '#fff'; g.fillRect(62, 105, 4, 12); g.fillRect(62, 120, 4, 4);
  g.fillStyle = '#111'; g.font = 'bold 17px system-ui, "Malgun Gothic", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('위급재난문자', 64, 150);
  g.fillStyle = '#666'; g.font = '11px system-ui, "Malgun Gothic", sans-serif';
  g.fillText('[행정안전부]', 64, 168);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// a small phone built from boxes, held in the right hand; the screen glows while it rings
function phoneModel() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.15, 0.012),
    new THREE.MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.4, metalness: 0.5 }));
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.064, 0.135),
    new THREE.MeshBasicMaterial({ color: 0xbfe0ff, map: screenTexture() }));
  screen.position.z = 0.0065;
  g.add(body, screen);
  g.screen = screen;
  return g;
}

export class PhoneCall {
  // alerts: AlertDelivery (its phone holds the 문자), camera: to find the hand on the screen
  constructor(machine, alerts, player, camera, { autoClose = null } = {}) {
    this.m = machine;
    this.alerts = alerts;
    this.player = player;
    this.camera = camera;
    this.autoClose = autoClose;   // test option: close by itself this many seconds after it opened
    this.state = 'off';           // off | ring | big | small
    this.t = 0;
    this.zoom = 0;                // 0 = follow camera .. 1 = close-up on the phone (closeUp)
    this.root = document.getElementById('phone');
    this.dim = document.getElementById('phone-dim');
    this.mini = document.getElementById('phone-mini');
    this.listeners = [];

    // the phone in the hand: a child of the right arm, so it follows the arm animation
    this.model = phoneModel();
    this.model.visible = false;
    this.arm = player.obj.getObjectByName('arm-right');
    this.head = player.obj.getObjectByName('head');
    this.headMesh = player.obj.getObjectByName('head-mesh');
    (this.arm ?? player.obj).add(this.model);
    // in the arm's frame the hand is at the end of -x (about 0.28 units); the screen (+z of the model)
    // turns to +x, back along the arm toward the face. The character is scaled up by its kit (x2.2),
    // so the phone is sized in the arm's space
    this.model.position.set(-0.3, 0.04, 0);
    this.model.rotation.set(0, Math.PI / 2, 0);
    this.model.scale.setScalar(0.9);
    this.x0 = this.model.position.x;

    this.dim.addEventListener('click', () => this.close());
    this.root.addEventListener('click', (e) => { e.stopPropagation(); this.close(); });
    this.root.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.mini.addEventListener('pointerdown', (e) => e.preventDefault());   // keep focus off it (Space)
    this.mini.addEventListener('click', () => this.toggle());
    alerts.phone.onOk = () => this.close();

    machine.on('alert', () => this.ring());
    for (const ev of ['clear', 'fail']) machine.on(ev, () => { if (this.state === 'ring' || this.state === 'big') this.close(); });
    machine.on('ending', () => this.reset());
  }

  get isOpen() { return this.state === 'ring' || this.state === 'big'; }
  get lockMove() { return this.isOpen; }      // the character stops to read
  onChange(f) { this.listeners.push(f); }
  emit() { for (const f of this.listeners) f(this.state); }

  // a new 문자: the phone rings in the hand first
  ring() {
    this.reset();
    this.state = 'ring';
    this.t = 0;
    this.m.reading = true;
    this.player.pose = 'holding-right';
    this.player.lookAt = null;
    this.model.visible = true;
    this.emit();
  }

  // P or the button: open the last 문자 again, or close it
  toggle() {
    if (this.state === 'small') this.open(this.miniCenter());
    else if (this.isOpen) this.close();
  }

  // where the screen grows from: the phone in the hand, projected to the window, and its height there
  // in pixels (both ends of the phone projected), so the 2D phone starts as big as the 3D one
  handOnScreen() {
    const px = (v) => { v.project(this.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; };
    const [x, y] = px(this.model.getWorldPosition(new THREE.Vector3()));
    const [x1, y1] = px(this.model.localToWorld(new THREE.Vector3(0, PHONE_LEN / 2, 0)));
    const [x2, y2] = px(this.model.localToWorld(new THREE.Vector3(0, -PHONE_LEN / 2, 0)));
    return [x, y, Math.hypot(x1 - x2, y1 - y2) / PHONE_H];
  }

  // the close-up camera: where the character's eyes are, looking down at the phone in its hand.
  // eye and look are set in world space; main.js moves the follow camera toward them by `zoom`.
  // The mini character's head is as big as its body, so the camera ends up inside it: the head
  // (and what hangs on it, like the gas mask) is hidden while the camera is that close (hideHead)
  closeUp(eye, look) {
    const o = this.player.obj;
    this.model.getWorldPosition(look);
    (this.head ?? o).getWorldPosition(eye);
    const f = new THREE.Vector3(Math.sin(o.rotation.y), 0, Math.cos(o.rotation.y));     // the way the character faces
    eye.addScaledVector(f, EYE[0]).y += EYE[1];
  }
  hideHead(camPos) {
    if (!this.head) return;
    const c = this.head.getWorldPosition(new THREE.Vector3());
    c.y += HEAD_R;
    const show = camPos.distanceTo(c) > HEAD_R * 1.5;
    if (show === this.head.visible) return;
    this.head.visible = show;
    if (this.headMesh) this.headMesh.visible = show;
  }
  miniCenter() {
    const r = this.mini.getBoundingClientRect();
    return r.width ? [r.left + r.width / 2, r.top + r.height / 2] : [40, innerHeight - 40];
  }
  // CSS transform of #phone (fixed at the window's centre) to sit at (x, y) with scale s
  place(x, y, s) {
    this.root.style.transform = `translate(${x - innerWidth / 2}px, ${y - innerHeight / 2}px) translate(-50%, -50%) scale(${s})`;
  }
  bigScale() { return Math.min(innerHeight * 0.86 / PHONE_H, innerWidth * 0.9 / (PHONE_H * 9 / 18.5)); }

  open([x, y, s0 = 0.05]) {
    this.state = 'big';
    this.t = 0;
    this.m.reading = true;
    this.player.pose = 'holding-right';
    this.model.visible = true;
    this.mini.hidden = true;
    document.body.classList.add('phone-big');
    this.root.style.transition = 'none';
    this.root.hidden = false;
    this.place(x, y, THREE.MathUtils.clamp(s0, 0.05, this.bigScale()));
    this.root.style.opacity = '0.5';
    void this.root.offsetWidth;                          // start the transition from the hand
    this.root.style.transition = '';
    this.place(innerWidth / 2, innerHeight / 2, this.bigScale());
    this.root.style.opacity = '1';
    this.dim.hidden = false;
    this.emit();
  }

  // shrink into the button at the bottom left; the character puts the phone away
  close() {
    if (!this.isOpen) return;
    const first = this.state === 'ring' || !this.read;
    this.state = 'small';
    this.read = true;
    this.m.reading = false;
    this.player.pose = null;
    this.model.visible = false;
    this.dim.hidden = true;
    document.body.classList.remove('phone-big');
    this.mini.hidden = false;
    const [x, y] = this.miniCenter();
    this.place(x, y, 0.08);
    this.root.style.opacity = '0';
    clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(() => { if (this.state === 'small') this.root.hidden = true; }, 450);
    if (first) this.alerts.phoneRead();               // the attention tone stops once it is read
    this.emit();
  }

  reset() {
    this.state = 'off';
    this.read = false;
    this.m.reading = false;
    this.player.pose = null;
    this.model.visible = false;
    this.root.hidden = true;
    this.dim.hidden = true;
    this.mini.hidden = true;
    document.body.classList.remove('phone-big');
    this.emit();
  }

  // after player.update: the head looks down at the phone, the phone buzzes while it rings
  update(dt) {
    this.t += dt;
    // the camera moves in while the phone is out, and back when it is put away
    this.zoom = this.isOpen ? Math.min(1, this.zoom + dt / ZOOM_IN) : Math.max(0, this.zoom - dt / ZOOM_OUT);
    // over the clip (holding-right moves only the arms): raise the right arm, bend the head
    if (this.isOpen && this.head) this.head.rotation.x = TILT;
    if (this.isOpen && this.arm) this.arm.quaternion.copy(ARM);
    if (this.state === 'ring') {
      this.model.position.x = this.x0 + (Math.sin(this.t * 90) > 0 ? 0.004 : -0.004);
      this.model.screen.material.color.set(Math.sin(this.t * 12) > 0 ? 0xffffff : 0x9cc8ff);
      if (this.t >= RING) {
        this.model.position.x = this.x0;
        this.open(this.handOnScreen());
      }
    } else if (this.state === 'big' && this.autoClose !== null && this.t >= this.autoClose) this.close();
  }
}
