// P3 Starter (three.js): walk around a Kenney town.
// Run a local server in the P3-Starter-Pack folder:  python -m http.server 8000
// then open http://localhost:8000/web/
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { Animator, Player, headingOf } from './actors.js';
import { makeCollider, mouseRay, rayAABB, rayGround } from './physics.js';
import { Minimap } from './minimap.js';
import { Sound } from './sound.js';
import { StageMachine } from './stages.js';
import { PlaceMarkers, StageHud } from './stageview.js';
import { AlertDelivery } from './alerts.js';
import { buildInteriors, cutaway, cutStairwell, Doorways, Lighting, roomAt, updateElevator, updateExitTags } from './interiors.js';
import { floorHeight, ROOMS } from './layout.js';
import { approachPoint, groundDistance, Interactions, REACH } from './actions.js';
import { Guide } from './guide.js';
import { buildTownSigns, Signs } from './signs.js';
import { saveResult, showResult, summarize } from './result.js';
import { NuclearFlash } from './nuclear.js';
import { PhoneCall } from './phonecall.js';
import { Atmosphere, SeepGas } from './atmosphere.js';
import { Peace, Crowd } from './celebrate.js';
import { celebration } from './cheersound.js';
import { Landmarks, PLAZA_PROPS, PLAZA_CENTER } from './landmarks.js';
import { WarFront, MILITARY, tintMilitary, buildSandbags } from './warfront.js';
import { BvhView, bvhBench } from './bvhview.js';

const MODELS = '../assets/models/';
const params = new URLSearchParams(location.search);   // test options: cam, demo, t, stage, nogate, alertlog, phone, phonehold, debug, at, guide, bench, mouse, finish, bvhbench
const CLICK_PIXELS = 5;   // a press that moves less than this is a click, not a camera drag

// ------------------------------------------------------------ renderer and scene
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 300);
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

const data = await (await fetch('../' + (params.get('scene') ?? 'scene.json'))).json();   // ?scene=other.json
// a town at war: smoky, dusty haze at the horizon (the fog fades into the same colour); the clouds,
// smoke columns, fires and far explosions are atmosphere.js
const sky = new THREE.Color('#9d867c');
scene.background = sky;
scene.fog = new THREE.FogExp2(sky, 0.014);

// image-based ambient light from an HDRI (Poly Haven, CC0)
const hdr = await new RGBELoader().loadAsync('../assets/hdri/kloofendal_overcast_puresky_1k.hdr');   // overcast: flat grey light, no blue sky
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromEquirectangular(hdr).texture;
scene.environmentIntensity = 0.45;          // less light from a sky full of smoke
hdr.dispose();

// sun with a shadow camera that follows the player
const sunDir = new THREE.Vector3(...data.sun.direction).normalize();
// the sun through the smoke: weaker and more orange than in the starter scene
const sun = new THREE.DirectionalLight(new THREE.Color(...data.sun.color).multiply(new THREE.Color(1, 0.82, 0.66)), data.sun.intensity * 1.05);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 140 });
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);

const ground = new THREE.Mesh(new THREE.PlaneGeometry(data.ground.size, data.ground.size),
  new THREE.MeshStandardMaterial({ color: data.ground.color, roughness: 1 }));
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.02;     // 2 cm below y = 0, so road tiles never fight with the grass
ground.receiveShadow = true;
scene.add(ground);

// ------------------------------------------------------------ models
const loader = new GLTFLoader();
const cache = new Map();
function loadGLB(rel) {
  if (!cache.has(rel)) cache.set(rel, loader.loadAsync(MODELS + rel));
  return cache.get(rel);
}

async function place(desc) {
  const gltf = await loadGLB(desc.model);
  const kit = desc.model.split('/')[0];
  // SkeletonUtils.clone also copies bones, so skinned characters can be instanced
  const obj = SkeletonUtils.clone(gltf.scene);
  obj.name = desc.model.split('/').pop().replace('.glb', '');
  obj.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = o.receiveShadow = true;
      if (o.material.map) o.material.map.magFilter = THREE.NearestFilter;   // crisp color atlas
    }
  });
  // only objects the player really handles (gas mask, gas valve, ...) can be picked and glow when selected.
  // scene.json marks them with "interactable": true or an action id such as "gas-mask"
  if (desc.interactable) obj.userData.interactable = desc.interactable;
  obj.position.set(...(desc.pos ?? [0, 0, 0]));
  obj.rotation.y = THREE.MathUtils.degToRad(desc.rotY ?? 0);
  obj.scale.setScalar((desc.scale ?? 1) * (data.kitScale[kit] ?? 1));
  scene.add(obj);
  return { obj, clips: gltf.animations };
}

data.props.push(...PLAZA_PROPS);             // benches, lights and flower beds around the square (landmarks.js)
data.props.push(...MILITARY);                // olive army trucks on the roads (warfront.js)
const props = await Promise.all(data.props.map(place));
tintMilitary(props.slice(-MILITARY.length).map((p) => p.obj));
const signPosts = buildTownSigns(scene);    // 민방위 대피소 signs by the subway entrance (signs.js)
// world-space AABBs (rest pose): picking, and ground-plane colliders (see physics.js)
for (const p of props) { p.obj.updateMatrixWorld(true); p.box = new THREE.Box3().setFromObject(p.obj); }
const colliders = props.map((p) => makeCollider(p.obj.name, p.box, p.obj.position)).filter(Boolean);

// shelter rooms behind the entrances (interiors.js): their furniture is picked like the town
// props, their walls and furniture block the player, and each room has its own lighting
const interiors = await buildInteriors(scene, loader);
for (const p of props) if (p.obj.name === 'subway_entrance_small') cutStairwell(p.obj);   // see into the stairwell
props.push(...interiors.props);
colliders.push(...interiors.colliders, ...signPosts, ...buildSandbags(scene));   // sandbag walls (warfront.js)
const lighting = new Lighting(scene, sun, { bg: sky, fog: scene.fog.density, sun: sun.intensity, env: scene.environmentIntensity });

const p = await place(data.player);
const player = new Player(p.obj, new Animator(p.obj, p.clips), colliders);

// sound effects are observers: they react to player events
const sound = new Sound(scene);
sound.load().catch((e) => console.warn('sound off:', e));   // load in the background; the game starts silent
// hard ground (roads, pavements, plazas) for footstep sounds: footprints of road and tile pieces
const hardGround = props.filter((p) => p.obj.name.includes('road') || p.obj.name.includes('tile')).map((p) => p.box);
const surface = (q) => (roomAt(q.x, q.z) || hardGround.some((b) => q.x >= b.min.x && q.x <= b.max.x && q.z >= b.min.z && q.z <= b.max.z) ? 'hard' : 'grass');
const up = (q, h) => q.clone().add(new THREE.Vector3(0, h, 0));
player.onStep.push((pl) => sound.play('step_' + surface(pl.pos), pl.pos.clone()));
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => sound.resume());

// collider outlines for the B key
const colliderView = new THREE.Group();
colliderView.visible = false;
for (const c of colliders) {
  const box = c.type === 'box'
    ? new THREE.Box3(new THREE.Vector3(c.lo[0], 0, c.lo[1]), new THREE.Vector3(c.hi[0], c.height, c.hi[1]))
    : new THREE.Box3(new THREE.Vector3(c.c[0] - c.r, 0, c.c[1] - c.r), new THREE.Vector3(c.c[0] + c.r, c.height, c.c[1] + c.r));
  colliderView.add(new THREE.Box3Helper(box, 0xff4433));
}
scene.add(colliderView);

// ------------------------------------------------------------ picking and using objects
// The player walks up to an object with the keys; the nearest interactable object within REACH
// glows and a prompt shows, and Space or a click on it uses it. (walkTarget and using are only
// for the scripted demos, which walk the player around.)
let selected = null;        // the object in reach (glows)
let walkTarget = null;      // scripted demo: walk to this point on the ground
let using = null;           // scripted demo: walk up to this interactable and use it
let stuck = 0;
const marker = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.3, 24),
  new THREE.MeshBasicMaterial({ color: 0x33ff66 }));
marker.rotation.x = -Math.PI / 2;
marker.visible = false;
scene.add(marker);

function setHighlight(obj, on) {
  obj.traverse((o) => {
    // only lit materials glow: an unlit one (the ventilation lamp's MeshBasicMaterial) or a sign
    // outline (LineMaterial) has no emissive uniform, and giving it one breaks the renderer
    if (!o.isMesh || !(o.userData.baseMaterial ?? o.material).emissive) return;
    if (on) {               // materials are shared between copies: give this one its own
      o.userData.baseMaterial ??= o.material;
      o.material = o.material.clone();
      o.material.emissive = new THREE.Color(0.55, 0.42, 0.05);
    } else if (o.userData.baseMaterial) {
      o.material.dispose();
      o.material = o.userData.baseMaterial;
    }
  });
}
function select(obj) {
  if (selected) setHighlight(selected, false);
  selected = obj;
  if (selected) setHighlight(selected, true);
  document.getElementById('selected').textContent = selected ? selected.name : '-';   // debug panel
}

const minimap = new Minimap(scene);

// ------------------------------------------------------------ alert stages (stages.js)
const stages = new StageMachine();
stages.waitKey = !params.get('t');      // real play: the 통과 / 실패 screen waits for a key (test runs go on by themselves)
// the things each stage asks for (radio, gas valve, 방독면, 생존가방, windows, ventilation): actions.js
const actions = new Interactions(scene, stages, interiors, player);
props.push(...actions.pickables);
const useTip = document.getElementById('use-tip');
colliders.push(...actions.colliders);
const markers = new PlaceMarkers(scene, stages.places);
const stageHud = new StageHud(stages);
// 위급재난문자 + 사이렌 + 민방위 경보 방송 for every alert (alerts.js)
const alerts = new AlertDelivery(stages, sound, { log: params.get('alertlog') ? [] : null,
  holdTimer: !params.get('t') });   // test mode (?t) keeps the old fixed 60 s from the alert
actions.sound = (role, pos) => sound.play(role, pos);
if (alerts.log) window.alertsForTest = alerts;
if (params.get('phone') === 'iphone') alerts.togglePhoneStyle();
// every alert: the phone rings in the character's hand, then the 문자 fills the screen (phonecall.js).
// Test runs (?t) close it by themselves after a second unless ?phonehold=1
const phoneCall = new PhoneCall(stages, alerts, player, camera,
  { autoClose: params.get('t') && !params.get('phonehold') ? 1 : null });
// entrances and exits: fade to black, move the player, fade back in (interiors.js)
const doors = new Doorways((to, door, leaving) => {
  const away = new THREE.Vector3(to[0] - door[0], 0, to[1] - door[1]);   // face into the room / away from the door
  teleport(to, null);
  player.obj.rotation.y = headingOf(away);
  // entering: camera behind the player. Leaving: behind it is the building, so look back at the door
  cam.yaw = leaving ? Math.atan2(away.x, away.z) : Math.atan2(-away.x, -away.z);
});
// the elevator works, except in an alert that says to take the stairs: then walking into it
// fails the stage (stages.js) and the player stays in the lobby
// leaving a room without what the stage needs from it (생존가방, 방독면) fails the stage there
doors.canUse = (z) => {
  if (z.exit && stages.leaving(z.room)) return false;
  return !z.elevator || !['running', 'failed'].includes(stages.state) || !stages.stage.wrong.some((w) => w.place === 'elevator');
};
actions.note = (text) => doors.showNote(text);
stageHud.note = (text) => doors.showNote(text);
function teleport([x, z], note = '') {
  player.pos.set(x, floorHeight(x, z), z);
  walkTarget = null;
  using = null;
  doors.reset(player.pos);
  cam.target.copy(player.pos).y += 1.4;      // no camera swoop across the map
  if (note !== null) doors.flash(note);       // a (re)started stage fades in from black
}
stages.on('restart', (s) => teleport(s.spawn));     // a failed stage starts again from its alert
// 화생방경보 starts at the foot of the shelter stairs: look into the room, at the 방독면 cabinet (actions.js)
stages.on('alert', (s) => { if (s.id === 'cbr' && !params.get('cam')) cam.yaw = Math.PI; });
// leaving the house without the 생존가방 (or the shelter without the 방독면): the door stays shut, go back for it
stages.on('blocked', (s, c) => { doors.showNote(`${c.title} ${c.why} 돌아가서 챙기세요.`); alerts.audio.jingle('bad', 0.08); });
// a cleared stage: the character waves while the 통과! screen shows (stageview.js); a failed one: a low tune
stages.on('clear', () => { player.wave(); alerts.audio.jingle('ok'); });
stages.on('fail', () => { try { alerts.audio.jingle('bad'); } catch (err) { console.error(err); } });
// the 통과 / 실패 screen stays until any key or a click: then the next alert, or the same one again
function proceedStage() {
  const wasFailed = stages.state === 'failed';
  try { if (!stages.proceed(player.pos)) return; } catch (err) { console.error(err); }
  if (wasFailed) updateCamera(1);     // restarted: the camera jumps to the spawn
  stageHud.update();
}
const onResultScreen = () => stages.waitKey && (stages.state === 'cleared' || stages.state === 'failed');
addEventListener('pointerdown', () => { if (onResultScreen()) proceedStage(); });
// guide mode (G or the button): a path to the next thing to do and the full list of actions (guide.js).
// Off by default: normal play gives only the 문자, the broadcast and the number of actions left
const guide = new Guide(scene, stages, actions, colliders, markers);
guide.onChange((on) => {
  stageHud.setGuide(on);
  if (on && stages.state !== 'idle') stages.guideUsed = true;   // noted on the result screen's saved file
});
if (params.get('guide')) guide.toggle(true);
if (params.get('guide')) window.guideForTest = guide;
// signs: the one under the mouse is outlined, a hidden shelter sign shows through buildings (signs.js)
// the square, the shelter entrance and the tall shop building, easy to find (landmarks.js)
const landmarks = new Landmarks(scene, props, stages);
colliders.push(...landmarks.signs);
if (landmarks.tower) props.push({ obj: landmarks.root.getObjectByName('tower'), box: landmarks.tower.box });   // hides signs behind it
minimap.addLandmark([PLAZA_CENTER[0], -5], 'plaza');   // 광장 (주민 집결지)
minimap.addLandmark([-30, 0], 'shelter');                  // 민방위 대피소 (지하철역)
minimap.addLandmark([36, 0], 'tower');                   // 고층 건물
minimap.addLandmark([12, -27], 'home');                  // 우리 집
const signs = new Signs(scene, props, camera);
new BvhView(scene, camera, signs, colliders);         // V: the BVH boxes by level, K: BVH off / on (bvhview.js)
if (params.get('bvhbench')) bvhBench(signs, colliders, camera);
renderer.domElement.addEventListener('pointermove', (e) => { signs.mouse = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerleave', () => { signs.mouse = null; });
if (params.get('mouse')) signs.mouse = params.get('mouse').split(',').map(Number);   // test option: ?mouse=x,y
// 핵 경보: the flash once the player is outdoors, F to get down, the blast and the fallout (nuclear.js)
const nuclear = new NuclearFlash(scene, renderer, stages, player, { sky, lighting, audio: alerts.audio,
  flashes: () => alerts.flashes, note: (text) => doors.showNote(text) });
// the war around the town: cloudy smoky sky, smoke columns, a burning car, embers, far explosions (atmosphere.js)
const burnt = props.find((q) => q.obj.name === 'sedan' && Math.hypot(q.obj.position.x + 26, q.obj.position.z + 32) < 1);
const atmosphere = new Atmosphere(scene, { sky, sunDir, audio: alerts.audio,
  carPos: burnt ? [burnt.obj.position.x, burnt.obj.position.z] : undefined });
// searchlights, anti-aircraft tracers and flak, falling ash, camera shake from the blasts (warfront.js)
const front = new WarFront(atmosphere);
// 흔들림·섬광 줄이기 (button next to 안내 모드, or N): for players sensitive to light and motion the
// camera no longer shakes, nothing on screen blinks (siren flash, banner glow: body.calm in index.html),
// the nuclear flash is a soft slow glow (nuclear.js, through alerts.flashes) and far blasts only glow dimly
let calm = false;
const calmBtn = document.getElementById('calm-btn');
function setCalm(on) {
  calm = on;
  if (alerts.flashes === on) alerts.toggleFlashes();       // flashes are allowed when calm is off
  atmosphere.calm = on;
  document.body.classList.toggle('calm', on);
  calmBtn.classList.toggle('on', on);
  calmBtn.querySelector('b').textContent = on ? '켜짐' : '꺼짐';
  doors.showNote(on ? '흔들림·섬광 줄이기를 켰습니다. 화면이 흔들리거나 깜빡이지 않습니다.' : '흔들림·섬광 줄이기를 껐습니다.');
}
calmBtn.addEventListener('pointerdown', (e) => e.preventDefault());   // keep focus off it (Space)
calmBtn.addEventListener('click', () => setCalm(!calm));
if (params.get('calm')) setCalm(true);
if (burnt) char(burnt.obj, 1);                     // the burning car is charred
// what the fire has reached in town: 2 houses burning from the roof, the 3 ruins still smouldering,
// burnt trees (some still smoking); the small grass fires are atmosphere.js. None of them is a
// place a stage sends the player to (home, subway, east shops)
const at = (name, x, z) => props.find((q) => q.obj.name === name && Math.hypot(q.obj.position.x - x, q.obj.position.z - z) < 1);
const burntHouses = [];                             // their meshes (colour back at the 경보해제)
for (const [name, x, z] of [['building-type-g', 48, -27], ['building-type-i', -36, 27]]) {
  const h = at(name, x, z);
  if (!h) continue;
  char(h.obj, 0.85, burntHouses);
  const top = h.box.max.y, c = h.box.getCenter(new THREE.Vector3());
  const front = c.z < 0 ? 1 : -1, face = front > 0 ? h.box.max.z : h.box.min.z;   // the side facing the road
  atmosphere.addFire(c.x - 1.2, c.z + front * 0.8, top * 0.78, 1.3, { smoke: 50, height: 14, light: 7 });   // through the roof
  atmosphere.addFire(c.x + 1.8, face + front * 0.2, 0.9, 0.7, { smoke: 20, height: 6, scorch: 4 });           // out of a window
}
for (const q of props.filter((q) => q.obj.name === 'ruin')) {
  const c = q.box.getCenter(new THREE.Vector3());
  char(q.obj, 0.8);
  atmosphere.addFire(c.x + 0.8, c.z - 0.6, 0.3, 1.0, { smoke: 35, height: 12, scorch: 8, light: 3 });
}
for (const [name, x, z, smoke] of [['tree-large', -45.72, -34.84, true], ['tree-large', -17.73, -35.14, false],
  ['tree-large', 44.4, -35.08, false], ['tree-large', -35.04, 35.51, true], ['tree-large', 53.62, 34.97, false],
  ['tree-small', -52.6, -23.5, false], ['tree_pineRoundB', -18.48, -6.1, true], ['tree_pineRoundB', 17.25, -10.35, false]]) {
  const t = at(name, x, z);
  if (!t) continue;
  char(t.obj, 1);
  if (smoke) atmosphere.addFire(x, z, t.box.max.y * 0.5, 0.3, { smoke: 14, height: 9, scorch: 3 });
}
// fire-blackened: k = 1 coal-black, less keeps some of the colour. keep = a list for the meshes whose
// colour comes back at the 경보해제 (celebrate.js Peace)
function char(obj, k, keep = null) {
  obj.traverse((o) => {
    if (!o.isMesh) return;
    o.material = o.material.clone();
    if (keep) { o.userData.color0 = o.material.color.clone(); keep.push(o); }
    const black = new THREE.Color(0x1c1816);
    if (k >= 1) { o.material.color.copy(black); o.material.map = null; }
    else o.material.color.lerp(black, k);
    o.material.roughness = 1;
    o.material.needsUpdate = true;
    if (keep) o.userData.colorWar = o.material.color.clone();
  });
}
// 화생방경보: chemical gas lies low over the streets (atmosphere.js)
// and the town's haze thickens (nuclear.js resets the outdoor fog on every alert, before this)
const GAS_TINT = new THREE.Color('#878a52');
const gasFog = (on) => {
  lighting.outdoor.fog = nuclear.outdoorBase.fog * (on ? 2.6 : 1);
  sky.copy(nuclear.skyBase);                         // the haze (and sky) turns a sickly yellow-green
  if (on) sky.lerp(GAS_TINT, 0.45);
  if (!lighting.current) { scene.fog.density = lighting.outdoor.fog; scene.fog.color.copy(sky); }
};
// and it creeps down into the underground shelter where this stage starts (atmosphere.js SeepGas)
const seep = new SeepGas(scene, atmosphere.maps.smoke, ROOMS.underground, ROOMS.underground.inside.at);
stages.on('alert', (s) => { atmosphere.setStage(s.id); atmosphere.setGas(s.id === 'cbr'); seep.start(s.id === 'cbr'); if (s.id === 'cbr') gasFog(true); });
stages.on('clear', (s) => { if (s.id === 'cbr') { atmosphere.setGas(false); seep.start(false); gasFog(false); } });
// 경보해제: the town gets its colours back, residents gather at the plaza, and when the player gets
// there everyone cheers with both arms up (celebrate.js; Kenney Mini Characters, CC0)
const peace = new Peace({ scene, sky, lighting, sun, atmosphere, canvas: renderer.domElement,
  vignette: document.getElementById('war-vignette'), restore: burntHouses });
const crowd = new Crowd(await Promise.all(['female-a', 'male-a', 'female-c', 'male-c', 'female-d', 'male-d', 'worker',
  'female-e', 'male-e', 'female-f', 'male-f', 'male-g'].map((n) => place({ model: `mini-characters/character-${n}.glb` }))), Animator);
// 공습경보: a resident hurt on the way down sits on a shelter bench, waiting for first aid (actions.js)
actions.addInjured(await place({ model: 'mini-characters/character-male-b.glb' }), Animator);
let party = null;                 // the celebration sounds (cheersound.js): applause, 만세 shouts, a short tune
stages.on('alert', (s) => {
  const last = s.id === 'all-clear';
  peace.set(last);
  if (last) crowd.start(); else crowd.hide();
  player.cheering = false;
  party?.stop(0.2);
  party = null;
});
stages.on('clear', (s) => {
  if (s.id !== 'all-clear') return;
  crowd.cheer(player.pos);
  // the player cheers with them, turned to the camera so the raised arms are seen from the front
  player.cheering = true;
  player.lookAt = camera.position.clone();
  if (actions.wornMask) actions.wornMask.visible = false;   // the danger is over: the 방독면 comes off
  try { party = celebration(alerts.audio); } catch (err) { console.error(err); }
});
if (params.get('stagelog')) {                       // test option: record the machine's events
  stages.log = [];
  for (const ev of ['alert', 'arrive', 'clear', 'fail', 'restart', 'ending']) {
    stages.on(ev, (s, x) => stages.log.push([Math.round(simT * 100) / 100, ev, ev === 'ending' ? '' : s.id, x?.kind ?? '']));
  }
}
function startStages(i = 0) {
  stageHud.hideEnding();
  stages.reset();
  stages.guideUsed = guide.on;
  teleport(stages.stages[i].spawn);
  stages.start(i, player.pos);
}

// ------------------------------------------------------------ result screen (result.js)
// one page after the ending: the total time and what to do in each alert
let result = null;
const endingEl = document.getElementById('ending');
stages.on('ending', async () => {
  result = summarize(stages);
  showResult(endingEl, result, stages.stages);
  if (params.get('stagelog')) document.body.dataset.result = JSON.stringify(result);
});
function playAgain() {
  startStages(0);
}
endingEl.querySelector('.again').onclick = playAgain;
endingEl.querySelector('.save').onclick = () => result && saveResult(result);

// the interactable object nearest to the player within REACH; one in front of the player wins
// over one behind (the windows of the upper floor stand close together)
function inReach() {
  const fwd = new THREE.Vector3(Math.sin(player.obj.rotation.y), 0, Math.cos(player.obj.rotation.y));
  let best = null, bestScore = Infinity;
  for (const it of actions.pickables) {
    const d = groundDistance(player.pos, it.box);
    if (d > REACH) continue;
    const to = it.box.getCenter(new THREE.Vector3()).sub(player.pos).setY(0);
    const score = d + (to.lengthSq() > 1e-6 && to.normalize().dot(fwd) < 0 ? 0.6 : 0);
    if (score < bestScore) { best = it; bestScore = score; }
  }
  return best;
}
function useObject(it) {
  walkTarget = null;
  using = null;
  player.lookAt = it.box.getCenter(new THREE.Vector3());
  actions.use(it.obj);
}

// the nearest object under the mouse. An interactable one within reach is used, one further
// away only says to come closer. Clicking the ground does nothing (no click-to-move)
function pick(mx, my) {
  const ray = mouseRay(mx, my, innerWidth, innerHeight, camera);
  let best = null, bestT = rayGround(ray) ?? Infinity;
  for (const it of props) {
    const t = rayAABB(ray, it.box);
    if (t !== null && t < bestT) { best = it; bestT = t; }
  }
  return best?.obj.userData.interactable ? best : null;
}
function click(mx, my) {
  if (phoneCall.isOpen || doors.locked) return;
  const it = pick(mx, my);
  if (!it) return;
  if (groundDistance(player.pos, it.box) <= REACH) useObject(it);
  else doors.showNote('조금 더 가까이 가서 사용하세요.');
}
// Space: use the object in reach
function useNearest() {
  if (phoneCall.isOpen || doors.locked || nuclear.lockMove) return;
  const it = inReach();
  if (it) useObject(it);
}

// ------------------------------------------------------------ follow camera
// pitch = outdoors; indoors the camera keeps its own pitch (pitchIn, starts higher so it stays over
// the room), and a vertical drag changes the one in use
const cam = { yaw: THREE.MathUtils.degToRad(data.camera?.yaw ?? 0), pitch: 0.35, pitchIn: 0.75, dist: 9,
              target: player.pos.clone().add(new THREE.Vector3(0, 1.4, 0)), lift: 0 };
if (params.get('cam')) {
  const [y, pt, r] = params.get('cam').split(',').map(Number);
  Object.assign(cam, { yaw: THREE.MathUtils.degToRad(y), pitch: pt, dist: r });
}
const camForward = () => new THREE.Vector3(-Math.sin(cam.yaw), 0, -Math.cos(cam.yaw));
function updateCamera(dt) {
  // the last 만세: the camera looks a little below the player, so the player (arms up) stands above
  // the 성공하셨습니다! card at the bottom of the screen instead of behind it
  cam.lift += ((player.cheering ? 1 : 0) - cam.lift) * (1 - Math.exp(-3 * dt));
  const goal = player.pos.clone().add(new THREE.Vector3(0, 1.4, 0));
  cam.target.lerp(goal, 1 - Math.exp(-10 * dt));
  // indoors the camera comes closer and looks down more, so it stays over the room
  // (a ?cam= test view keeps its own numbers)
  const room = roomAt(player.pos.x, player.pos.z), near = room && !params.get('cam');
  const dist = near ? Math.min(cam.dist, 7) : cam.dist;
  const pitch = (near ? cam.pitchIn : cam.pitch) + (0.5 - cam.pitch) * cam.lift * (near ? 0 : 1);   // over the crowd's heads
  const cp = Math.cos(pitch);
  camera.position.set(Math.sin(cam.yaw) * cp, Math.sin(pitch), Math.cos(cam.yaw) * cp)
    .multiplyScalar(dist).add(cam.target);
  camera.lookAt(cam.target.x, cam.target.y - 0.9 * cam.lift, cam.target.z);
  camera.updateMatrixWorld();
  lighting.apply(room);
  atmosphere.setIndoor(!!room);
  cutaway(interiors.walls, room, camera.position);   // lower the walls in front of the camera
  updateExitTags(interiors.exitTags, player.pos);
  // keep the shadow camera centred on the player
  sun.target.position.copy(player.pos);
  sun.position.copy(player.pos).addScaledVector(sunDir, -60);
}

// ------------------------------------------------------------ input
const keys = new Set();
const ARROWS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
const down = (...codes) => codes.some((c) => keys.has(c));
addEventListener('keydown', (e) => {
  if (ARROWS.has(e.code)) e.preventDefault();            // arrow keys move the player, not the page
  if (onResultScreen() && !['F12', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight'].includes(e.code)) {
    e.preventDefault();                                  // the 통과 / 실패 screen: any key goes on (and does nothing else)
    if (!e.repeat) proceedStage();
    return;
  }
  keys.add(e.code);
  if (e.code === 'Tab') { e.preventDefault(); if (!e.repeat) minimap.toggle(); }   // the whole map
  if (e.code === 'KeyG' && !e.repeat) guide.toggle();
  if (e.code === 'KeyB') colliderView.visible = !colliderView.visible;
  if (e.code === 'KeyO' && !e.repeat) signs.setEnabled(!signs.enabled);   // sign outlines off / on (fps comparison)
  if (e.code === 'Backquote' && !e.repeat) hud.hidden = !hud.hidden;   // developer panel
  if (e.code === 'KeyE' && !e.repeat) player.wave();
  if (e.code === 'KeyF' && !e.repeat && nuclear.getDown()) { walkTarget = null; using = null; }   // 핵 경보 섬광: 엎드리기
  if (e.code === 'KeyM' && !e.repeat) { sound.toggleMute(); alerts.setMuted(sound.muted); }
  if (e.code === 'Space') {                    // close the big 문자, else use the object in reach
    e.preventDefault();
    if (e.repeat) return;
    phoneCall.isOpen ? phoneCall.close() : useNearest();
  }
  if (e.code === 'KeyP' && !e.repeat) phoneCall.toggle();          // the 문자 again
  if (e.code === 'KeyI' && !e.repeat) alerts.togglePhoneStyle();   // Galaxy / iPhone look
  if (e.code === 'KeyC' && !e.repeat) doors.showNote(alerts.toggleCaptions() ? '방송 자막을 켰습니다.' : '방송 자막을 껐습니다.');
  if (e.code === 'KeyN' && !e.repeat) setCalm(!calm);
  if (e.code === 'Enter') stages.skip();
  if (e.code === 'KeyR' && !endingEl.hidden) playAgain();
  if (e.code === 'F12') {
    e.preventDefault();
    const a = document.createElement('a');
    a.href = renderer.domElement.toDataURL('image/png');
    a.download = `shot_${Date.now()}.png`;
    a.click();
  }
});
addEventListener('keyup', (e) => keys.delete(e.code));
let dragged = 0;
renderer.domElement.addEventListener('pointerdown', () => { dragged = 0; });
renderer.domElement.addEventListener('pointermove', (e) => {
  if (!(e.buttons & 1)) return;
  dragged += Math.abs(e.movementX) + Math.abs(e.movementY);
  if (dragged >= CLICK_PIXELS) {
    cam.yaw -= e.movementX * 0.005;
    if (roomAt(player.pos.x, player.pos.z)) cam.pitchIn = THREE.MathUtils.clamp(cam.pitchIn + e.movementY * 0.005, 0.3, 1.35);
    else cam.pitch = THREE.MathUtils.clamp(cam.pitch + e.movementY * 0.005, 0.05, 1.35);
  }
});
renderer.domElement.addEventListener('pointerup', (e) => {
  if (e.button === 0 && dragged < CLICK_PIXELS) click(e.clientX, e.clientY);
});
addEventListener('wheel', (e) => {
  cam.dist = THREE.MathUtils.clamp(cam.dist * 0.9 ** (-Math.sign(e.deltaY)), 3, 30);
});

function moveInput() {
  const fwd = camForward();
  const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
  const m = new THREE.Vector3()
    .addScaledVector(fwd, (down('KeyW', 'ArrowUp') ? 1 : 0) - (down('KeyS', 'ArrowDown') ? 1 : 0))
    .addScaledVector(right, (down('KeyD', 'ArrowRight') ? 1 : 0) - (down('KeyA', 'ArrowLeft') ? 1 : 0));
  if (m.lengthSq() > 0) walkTarget = null;              // keys override click-to-move
  else if (walkTarget) {
    m.subVectors(walkTarget, player.pos).setY(0);
    if (m.length() < 0.2) { walkTarget = null; m.set(0, 0, 0); }
  }
  return m.lengthSq() > 0 ? m.normalize() : m;
}

// ------------------------------------------------------------ scripted demo (?demo=demo.json)
// same format as python/main.py Demo: {"t": 0, "walk": [x, z]}, {"click": [x, y, z]} ...
let demo = null, camGoal = null;
if (params.get('demo')) demo = (await (await fetch(params.get('demo'))).json()).sort((a, b) => a.t - b.t);
function demoStep(t, dt) {
  while (demo.length && demo[0].t <= t) {
    const e = demo.shift();
    if (e.walk) { walkTarget = new THREE.Vector3(e.walk[0], 0, e.walk[1]); stuck = 0; }
    if (e.click) {                                      // walk up to the object at that point and use it
      const c = new THREE.Vector3(...e.click).project(camera);
      using = pick((c.x + 1) / 2 * innerWidth, (1 - c.y) / 2 * innerHeight);
      if (using) {
        walkTarget = groundDistance(player.pos, using.box) <= REACH ? null : approachPoint(player.pos, using.box);
        stuck = 0;
      }
    }
    if (e.mapclick) { walkTarget = new THREE.Vector3(e.mapclick[0], 0, e.mapclick[1]); stuck = 0; }   // walk there
    if (e.cam) {
      camGoal = [THREE.MathUtils.degToRad(e.cam[0]), e.cam[1], e.cam[2]];
      if (e.cut) [cam.yaw, cam.pitch, cam.dist] = camGoal;
    }
    if ('boxes' in e) colliderView.visible = e.boxes;
    if (e.deselect) select(null);
  }
  if (camGoal) {                                        // ease the camera toward the goal
    const k = 1 - Math.exp(-2.5 * dt);
    let dy = (camGoal[0] - cam.yaw + Math.PI) % (2 * Math.PI);
    if (dy < 0) dy += 2 * Math.PI;
    cam.yaw += (dy - Math.PI) * k;
    cam.pitch += (camGoal[1] - cam.pitch) * k;
    cam.dist += (camGoal[2] - cam.dist) * k;
  }
}

// ------------------------------------------------------------ loop
let simT = 0;
let lookPitch = null;      // the camera pitch before the nuclear flash raised it
if (params.get('soundlog')) sound.log = [];
function step(dt) {
  simT += dt;
  sound.time = simT;
  if (stages.state === 'failed') {    // a failed stage: everything stops under the red screen until the restart
    doors.update(dt, player.pos);       // (a fade that was running still finishes)
    try { stages.update(dt, player.pos); } catch (err) { console.error(err); }
    if (stages.state !== 'failed') updateCamera(1);   // restarted: the camera jumps to the spawn
    stageHud.update();
    return;
  }
  if (demo) demoStep(simT, dt);
  const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const before = player.pos.clone();
  doors.update(dt, player.pos);
  const still = doors.locked || nuclear.lockMove;      // no walking while the screen goes black or lying down
  if (still) walkTarget = null;
  const reading = phoneCall.lockMove;                   // the character stops to read the 문자 (a demo walk waits)
  const cheering = stages.state === 'cleared';          // the 통과! screen: the character stops and waves
  player.update(dt, still || reading || cheering ? new THREE.Vector3() : moveInput(), sprint);
  player.pos.y = floorHeight(player.pos.x, player.pos.z);   // 0 except on the lobby stairs
  nuclear.update(dt, player.pos);                       // after the height: lying down lifts the body a little
  updateElevator(dt, player.pos);
  if (walkTarget && !reading) {                         // blocked by a wall for a while: give up
    const moved = Math.hypot(player.pos.x - before.x, player.pos.z - before.z);
    stuck = moved < 0.3 * Player.WALK * dt ? stuck + dt : 0;
    if (stuck > 0.6) { walkTarget = null; using = null; }
  }
  if (using && !doors.locked && groundDistance(player.pos, using.box) <= REACH) useObject(using);   // demo: close enough
  phoneCall.update(dt);                                 // after player.update: the head looks down at the phone
  // the object in reach glows, and a prompt says Space uses it
  const near = phoneCall.isOpen || doors.locked ? null : inReach();
  if ((near?.obj ?? null) !== selected) {
    select(near?.obj ?? null);
    useTip.hidden = !near;
    if (near) useTip.replaceChildren(Object.assign(document.createElement('kbd'), { textContent: 'Space' }),
      actions.itemOf(near.obj).info.split(':')[0]);
  }
  marker.visible = walkTarget !== null;
  if (walkTarget) marker.position.copy(walkTarget).setY(0.02);
  if (nuclear.lookUp) {                                 // 핵 섬광: the camera looks up at the horizon for a while
    lookPitch ??= cam.pitch;
    cam.pitch += (0.08 - cam.pitch) * (1 - Math.exp(-3 * dt));
  } else if (lookPitch !== null) {                      // then back to where the player had it
    cam.pitch += (lookPitch - cam.pitch) * (1 - Math.exp(-3 * dt));
    if (Math.abs(lookPitch - cam.pitch) < 0.01) lookPitch = null;
  }
  updateCamera(dt);
  if (nuclear.shake.lengthSq() && !calm) { camera.position.add(nuclear.shake); camera.updateMatrixWorld(); }   // shock wave
  front.update(dt);
  if (front.shake.lengthSq() && !calm) { camera.position.add(front.shake); camera.updateMatrixWorld(); }   // blasts nearby
  atmosphere.update(dt, camera.position, player.pos, camera.quaternion);
  seep.update(dt);
  peace.update(dt);
  landmarks.update(dt);
  crowd.update(dt);
  // third-person games put the ears on the character and turn them with the camera
  sound.setListener(up(player.pos, 1.4), camera.quaternion);
  minimap.update({ player, walkTarget, mainCamera: camera, camYaw: cam.yaw }, dt);
  stages.update(dt, player.pos);
  markers.update(dt);
  guide.update(dt, player.pos, doors.locked);
  actions.update(dt);
  signs.update(dt, player.pos);
  stageHud.update();
}

function renderFrame() {
  renderer.render(scene, camera);
  minimap.render(renderer);                   // HUD, drawn last on top
}

// ?bench=1: fps with the sign outlines off and on (5 s each, twice, after 3 s of warm-up), same view.
// cpu = ms of step() + render() per frame on the JavaScript side; sign = ms of signs.update()
const BENCH = [['warm', 3], ['off', 5], ['on', 5], ['off', 5], ['on', 5]];
let bench = params.get('bench') ? { i: 0, t: 0, frames: 0, cpu: 0, sign: 0, tests: 0, res: { off: [], on: [] } } : null;
function benchFrame(dt, cpu) {
  const b = bench;
  b.t += dt; b.frames++; b.cpu += cpu; b.sign += signs.enabled ? signs.stats.ms : 0; b.tests = Math.max(b.tests, signs.enabled ? signs.stats.tests : 0);
  document.getElementById('bench').textContent = `bench: ${BENCH[b.i][0]} ${b.t.toFixed(1)} s`;
  if (b.t < BENCH[b.i][1]) return;
  if (BENCH[b.i][0] !== 'warm') b.res[BENCH[b.i][0]].push([b.frames / b.t, b.cpu / b.frames, b.sign / b.frames]);
  b.i++; b.t = b.frames = b.cpu = b.sign = 0;
  if (b.i < BENCH.length) { signs.setEnabled(BENCH[b.i][0] !== 'off'); return; }
  const avg = (rows, k) => rows.reduce((s, r) => s + r[k], 0) / rows.length;
  const out = {};
  for (const k of ['off', 'on']) out[k] = { fps: +avg(b.res[k], 0).toFixed(1), cpuMs: +avg(b.res[k], 1).toFixed(3), signMs: +avg(b.res[k], 2).toFixed(4) };
  out.tests = b.tests;
  document.getElementById('bench').textContent = `bench: off ${out.off.fps} fps (${out.off.cpuMs} ms) / on ${out.on.fps} fps (${out.on.cpuMs} ms), `
    + `signs.update ${out.on.signMs} ms, ${out.tests} tests/frame`;
  console.log('[bench]', JSON.stringify(out));
  document.body.dataset.bench = JSON.stringify(out);
  bench = null;
  signs.setEnabled(true);
}

const hud = document.getElementById('hud');
hud.hidden = !params.get('debug');            // players never see it; ?debug=1 for development
const hudFps = document.getElementById('fps');
const clock = new THREE.Clock();
let frames = 0, fpsTime = 0;
const firstStage = THREE.MathUtils.clamp(Number(params.get('stage') ?? 1), 1, stages.stages.length) - 1;   // ?stage=2 starts at 공습경보
if (params.get('t') || params.get('nogate')) {
  startStages(firstStage);
  if (params.get('finish')) {      // test option: jump to the ending with made-up records (?finish=1)
    stages.records.forEach((r, i) => Object.assign(r, { cleared: true, time: [24.3, 41.8, 52.6, 47.5, 18.2][i] ?? 30,
      fails: i === 1 ? [{ kind: 'wrong', place: 'home', at: 12 }] : i === 2 ? [{ kind: 'missing', place: 'underground', at: 8 }, { kind: 'timeout', place: null, at: 60 }]
      : i === 3 ? [{ kind: 'flash', place: null, at: 21 }] : [] }));
    stages.elapsed = 287;
    stages.state = 'ending';
    stages.emit('ending', stages.records);
  }
}
else {
  // browsers allow sound only after a click or key press, so the first alert waits for one
  const gate = document.getElementById('gate');
  gate.hidden = false;
  const go = async (e) => {
    if (e.type === 'keydown' && e.code === 'F12') return;
    removeEventListener('keydown', go, true);
    gate.removeEventListener('click', go);
    gate.hidden = true;
    await sound.listener.context.resume().catch(() => {});
    startStages(firstStage);
  };
  addEventListener('keydown', go, true);
  gate.addEventListener('click', go);
}
if (params.get('at')) teleport(params.get('at').split(',').map(Number), null);   // test option: ?at=x,z
updateCamera(0);

if (params.get('t')) {
  // test mode: simulate a fixed number of 1/60 s steps, then keep showing that frame
  const n = Math.round(Number(params.get('t')) * 60);
  for (let i = 0; i < n; i++) step(1 / 60);
  renderer.setAnimationLoop(renderFrame);
  if (stages.log) document.body.dataset.stages = JSON.stringify(stages.log);
  document.body.dataset.player = [player.pos.x, player.pos.y, player.pos.z].map((v) => v.toFixed(2)).join(',');
  if (sound.log) document.body.dataset.sounds = JSON.stringify(sound.log.map(([t, r]) => [Math.round(t * 100) / 100, r]));
  document.title = 'READY';
} else {
  const hudSigns = document.getElementById('signinfo');
  renderer.setAnimationLoop(() => {
    const raw = clock.getDelta(), dt = Math.min(raw, 0.05);
    const t0 = performance.now();
    try { step(dt); } catch (err) { console.error(err); }   // one bad frame must not stop the game for good
    renderFrame();
    if (bench) benchFrame(raw, performance.now() - t0);
    frames++; fpsTime += raw;
    if (fpsTime > 0.5) {
      hudFps.textContent = `${Math.round(frames / fpsTime)} fps`;
      hudSigns.textContent = signs.enabled ? `signs: on, ${signs.stats.tests} ray-AABB tests, ${signs.stats.ms.toFixed(3)} ms` : 'signs: off';
      frames = 0; fpsTime = 0;
    }
  });
}
