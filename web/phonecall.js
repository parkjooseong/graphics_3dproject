// The 위급재난문자 at the start of every alert, as one scene instead of text in three places:
//   1. ring  - the phone buzzes; the character takes it out (right arm raised in front of the chest
//              with a phone in the hand, head bent down to look at it). The countdown waits.
//   2. big   - the phone's screen grows from the hand in the 3D view to the middle of the window
//              (projected position -> CSS transform), over a dimmed scene. The countdown still waits
//              and the character stays where it is. A click anywhere, Space or P closes it; the
//              first close starts the stage's 60 s (StageMachine.releaseTimer).
//   3. small - the screen shrinks into the phone button at the bottom left and the character puts
//              the phone away. The button (or P) opens the same 문자 again; the countdown waits again
//              while it is open.
// The 문자 itself (text, clock, Galaxy / iPhone look) and its sound are alerts.js.
import * as THREE from 'three';

const RING = 1.3;          // s the character looks at the ringing phone before the screen opens
const TILT = 0.35;         // rad the head bends down to look at the phone
// the arms of the mini characters point along -x of their node in the rest pose (T-pose); holding the
// phone, the right arm points forward, a little inward and down, in the torso's frame
const ARM = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0.35, 0.1, 1).normalize());
const PHONE_H = 470;       // CSS px, the phone's own height (index.html #phone); it is scaled to the window

// a small phone built from boxes, held in the right hand; the screen glows while it rings
function phoneModel() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.15, 0.012),
    new THREE.MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.4, metalness: 0.5 }));
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.064, 0.135),
    new THREE.MeshBasicMaterial({ color: 0xbfe0ff }));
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
    this.root = document.getElementById('phone');
    this.dim = document.getElementById('phone-dim');
    this.mini = document.getElementById('phone-mini');
    this.listeners = [];

    // the phone in the hand: a child of the right arm, so it follows the arm animation
    this.model = phoneModel();
    this.model.visible = false;
    this.arm = player.obj.getObjectByName('arm-right');
    this.head = player.obj.getObjectByName('head');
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
    for (const ev of ['clear', 'fail']) machine.on(ev, () => { if (this.state === 'ring' || this.state === 'big') this.close(true); });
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

  // where the screen grows from: the phone in the hand, projected to the window
  handOnScreen() {
    const p = this.model.getWorldPosition(new THREE.Vector3()).project(this.camera);
    return [(p.x + 1) / 2 * innerWidth, (1 - p.y) / 2 * innerHeight];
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

  open([x, y]) {
    this.state = 'big';
    this.t = 0;
    this.m.reading = true;
    this.player.pose = 'holding-right';
    this.model.visible = true;
    this.mini.hidden = true;
    document.body.classList.add('phone-big');
    this.root.style.transition = 'none';
    this.root.hidden = false;
    this.place(x, y, 0.05);
    this.root.style.opacity = '0.3';
    void this.root.offsetWidth;                          // start the transition from the hand
    this.root.style.transition = '';
    this.place(innerWidth / 2, innerHeight / 2, this.bigScale());
    this.root.style.opacity = '1';
    this.dim.hidden = false;
    this.emit();
  }

  // shrink into the button at the bottom left; the character puts the phone away.
  // While it still rings a key or click does nothing (the 문자 always opens and is seen once);
  // force = the stage ended (clear / fail)
  close(force = false) {
    if (!this.isOpen) return;
    if (this.state === 'ring' && !force) return;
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
    if (first) {
      this.alerts.phoneRead();                        // the attention tone stops once it is read
      this.m.releaseTimer();                          // and the 60 s start now (the 문자 has been read)
    }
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
