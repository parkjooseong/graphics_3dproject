// Alert stages and the state machine that runs them in order.
//   경계 -> 공습 -> 화생방 -> 핵 -> 해제 -> survival ending
// Each stage has a time limit. Entering the target place clears it (later: also the
// required actions). Timing out or entering a wrong place fails it: the game stops on a red
// screen with the reason, then the same stage starts again from its alert (the answer stays
// on screen for a few seconds after the restart).
//
// The machine knows nothing about three.js or the DOM. Other parts (HUD, alert
// delivery, guide mode, result screen) listen to its events:
//   alert(stage, attempt)        a stage starts (first time or after a failure)
//   timer(stage)                 the countdown starts (if holdOnAlert: when the player first closes the 문자);
//                                it also stops while the phone fills the screen (reading)
//   clear(stage, record)         target reached and every action done
//   fail(stage, info)            info = { kind: 'timeout' | 'wrong' | 'flash', place, title, line }
//                                ('flash' = did not get down when the nuclear flash came: nuclear.js)
//                                (title = what went wrong, line = the answer and its reason)
//   restart(stage, info)         the failed stage starts again (player goes back to stage.spawn)
//   blocked(stage, carry)        the player tried to leave a room without what the stage needs from it
//                                (생존가방, 방독면): the door stays shut, it counts as a mistake ('missing'),
//                                and the player can still go back and take it
//   ending(records)              all stages cleared (then the result screen: result.js)
//   arrive(stage, place)         player entered the target place (actions may still be missing)
//   action(stage, id)            a required action was done (actions.js)

import { ELEVATOR, ROOMS } from './layout.js';

export const REGION = '한빛시 지역';  // the (made-up) town named in the 문자 and 방송
export const TIME_LIMIT = 60;       // seconds per stage
export const CLEAR_PAUSE = 3;       // test mode (no waitKey): seconds of the success screen before the next alert
export const FAIL_PAUSE = 2;        // test mode: seconds of the red failure screen (everything stops) before the restart
export const MIN_SHOW = 0.6;        // waitKey: the clear / fail screen stays at least this long (no skipping it by accident)

// Things to do on the way or after arriving (actions.js has the objects). The HUD shows the
// ones already done and how many are left.
export const ACTIONS = {
  'radio':           '라디오 켜기',
  'gas-valve':       '가스 밸브 잠그기',
  'gear-check':      '방독면 점검',
  'survival-bag':    '생존가방 챙기기',
  'shelter-radio':   '라디오로 방송 듣기',
  'first-aid':       '다친 주민 응급처치',
  'gas-mask':        '방독면 쓰기',
  'close-windows':   '문과 창문 닫기',
  'ventilation-off': '환기장치 끄기',
  'seal-vents':      '환기구 막기',
};
// the room each action's object is in (actions.js): the checklist puts the ones in the stage's
// target after "go there" and the ones to take along before it
export const ACTION_AT = {
  'radio': 'home', 'gas-valve': 'home', 'gear-check': 'home', 'survival-bag': 'home',
  'shelter-radio': 'underground', 'first-aid': 'underground',
  'gas-mask': 'underground', 'seal-vents': 'underground', 'close-windows': 'upstairs', 'ventilation-off': 'upstairs',
};

// Places the stages ask for. The three shelters are rooms behind an entrance (layout.js):
// being inside the room is being at the place. The plaza is an open-air ring in the town.
//   room places: { name, room, marker, r }   marker/r = the entrance ring in the town
//   ring places: { name, pos, r }            x, z on the ground and radius in m
const room = (id) => ({ name: ROOMS[id].name, room: ROOMS[id], marker: ROOMS[id].outside.at, r: ROOMS[id].outside.r });
export const PLACES = {
  home:        room('home'),
  underground: room('underground'),
  upstairs:    { ...room('upstairs'), marker: ROOMS.lobby.outside.at, r: ROOMS.lobby.outside.r },   // through the lobby
  // the elevator ring in the lobby: a wrong choice in every alert (marked in the lobby itself, not here)
  elevator:    { name: ELEVATOR.name, pos: ELEVATOR.at, r: ELEVATOR.r, noMarker: true },
  plaza:       { name: '광장 (주민 집결지)', pos: [0, -5], r: 1.6 },
};

// Correct places and actions follow 국민안전24 민방공경보 행동요령.
// alert = how the stage reaches the player (alerts.js):
//   sms        위급재난문자 text, real style "[행정안전부] 오늘 14:05 ○○지역에 경계경보 발령. ..."
//   broadcast  민방위 경보 방송 up to the key instruction, one sentence per line, in the order of
//              the official 방송문안
//   siren      공습 and 핵: 파상음 1분 between `broadcast` and `after`
//   after      the rest of the broadcast, heard while the timer runs
//   repeat     broadcast + after once more from the start (경보해제)
//   remind     the key lines again every few seconds while the stage runs (alerts.js REMIND); only
//              sentences that are already recorded, so no new voice files are needed
//   {time} {region} {prev} are filled in when the alert goes out. The voice lines carry no clock
//   time, so they can be pre-recorded (assets/sounds/broadcast, see tools/make_broadcast_voice.py).
export const STAGES = [
  {
    id: 'alert', name: '경계경보',
    spawn: [0, 6],
    alert: {siren: false,
             sms: '[행정안전부] 오늘 {time} {region}에 경계경보 발령. 국민 여러분께서는 대피할 준비를 하시고 어린이와 노약자가 우선 대피할 수 있도록 해 주시기 바랍니다.',
             broadcast: ['국민 여러분!', '여기는 중앙민방위경보통제소입니다.', '실제 경계경보를 발령합니다.',
               '{region}에 적의 항공기 공격이 예상되므로 경계경보를 발령합니다.',
               '국민 여러분께서는 집에서 방송을 들으시면서 가스 밸브를 잠그고, 방독면 등 보호장비를 점검하시기 바랍니다.'],
             after: ['이 방송은 실제상황입니다.', '다시 알려드립니다. {region}에 실제 경계경보를 발령합니다.',
               '어린이와 노약자가 우선 대피할 수 있도록 해 주시기 바랍니다.', '이상 중앙민방위경보통제소에서 알려드렸습니다.'],
             remind: ['다시 알려드립니다. {region}에 실제 경계경보를 발령합니다.',
               '국민 여러분께서는 집에서 방송을 들으시면서 가스 밸브를 잠그고, 방독면 등 보호장비를 점검하시기 바랍니다.'] },
    target: 'home',
    wrong: [
      { place: 'underground', why: '경계경보는 대피를 준비하는 단계입니다. 지하 대피소는 공습경보 때 갑니다.' },
      { place: 'upstairs', why: '경계경보 때는 밖에 머물지 말고 집에서 방송을 들으며 대비합니다.' },
      { place: 'plaza', why: '광장은 경보가 해제된 뒤 모이는 곳입니다. 지금은 집에서 대비하세요.' },
      { place: 'elevator', title: '엘리베이터를 타면 안 됩니다!', why: '경보가 울리면 정전으로 엘리베이터가 멈춰 갇힐 수 있습니다. 계단을 이용하세요.' },
    ],
    actions: ['radio', 'gas-valve', 'gear-check'],
    guide: '집으로 가서 방송을 듣고, 가스 밸브를 잠그고, 보호장비를 점검하세요.',
    summary: '경계경보: 집에서 방송 청취, 가스 밸브 잠금, 보호장비 점검',
    answer: '정답: 집(실내). 방송을 들으며 가스 밸브를 잠그고 보호장비를 점검합니다.',
  },
  {
    id: 'air-raid', name: '공습경보',
    spawn: ROOMS.home.inside.arrive,          // the 경계경보 ended at home
    alert: { siren: true,
             sms: '[행정안전부] 오늘 {time} {region}에 공습경보 발령. 국민 여러분께서는 가까운 지하 대피소로 즉시 대피하시기 바랍니다. 엘리베이터 대신 계단 이용.',
             broadcast: ['국민 여러분!', '여기는 중앙민방위경보통제소입니다.', '실제 공습경보를 발령합니다.',
               '{region}에 적의 항공기 공격이 시작되었으므로 공습경보를 발령합니다.'],
             // after the siren (파상음 1분), as in the official order
             after: ['이 방송은 실제상황입니다.', '다시 알려드립니다. {region}에 실제 공습경보를 발령합니다.',
               '국민 여러분께서는 생존가방을 챙겨 가까운 지하 대피소로 즉시 대피하시기 바랍니다.',
               '엘리베이터 대신 계단을 이용하시고, 대피한 뒤에도 방송을 계속 들으시기 바랍니다.', '이상 중앙민방위경보통제소에서 알려드렸습니다.'],
             remind: ['다시 알려드립니다. {region}에 실제 공습경보를 발령합니다.',
               '국민 여러분께서는 생존가방을 챙겨 가까운 지하 대피소로 즉시 대피하시기 바랍니다.',
               '엘리베이터 대신 계단을 이용하시고, 대피한 뒤에도 방송을 계속 들으시기 바랍니다.'] },
    target: 'underground',
    wrong: [
      { place: 'home', why: '지상 주택은 공습을 막지 못합니다.' },
      { place: 'upstairs', why: '공습 때 지상 건물 위층은 가장 위험합니다.' },
      { place: 'elevator', title: '엘리베이터를 타면 안 됩니다!', why: '경보가 울리면 정전으로 엘리베이터가 멈춰 갇힐 수 있습니다. 계단을 이용하세요.' },
    ],
    actions: ['survival-bag', 'first-aid', 'shelter-radio'],   // in the order they come in the shelter (checklist)
    time: 75,         // s: the shelter has two more things to do (stages without `time` get TIME_LIMIT)
    // trying to leave the house without the bag: the door stays shut (a mistake), go back for it
    carry: [{ action: 'survival-bag', leave: 'home', title: '생존가방을 챙기지 않았습니다!',
              why: '대피할 때는 물, 비상식량, 손전등, 구급약이 든 생존가방을 챙깁니다.' }],
    guide: '생존가방을 챙겨 가까운 지하 대피소로 가세요. 엘리베이터 대신 계단을 이용하고, 대피소에서는 라디오로 방송을 들으며 다친 주민을 도우세요.',
    summary: '공습경보: 생존가방을 챙겨 지하시설로 대피, 계단 이용, 대피 후 방송 청취와 응급처치',
    answer: '정답: 지하 대피소. 생존가방을 챙겨 계단으로 가까운 지하시설에 대피하고, 대피소에서는 라디오로 방송을 들으며 다친 사람을 돕습니다.',
  },
  {
    id: 'cbr', name: '화생방경보',
    spawn: ROOMS.underground.inside.arrive,   // in the shelter after the 공습경보
    alert: { siren: false,
             sms: '[행정안전부] 오늘 {time} {region}에 화생방경보 발령. 방독면을 착용하고 지하에서 나와 높은 층 실내로 대피, 문과 창문을 닫으시기 바랍니다.',
             broadcast: ['국민 여러분!', '여기는 중앙민방위경보통제소입니다.', '실제 화생방경보를 발령합니다.',
               '{region}에 적의 화학 공격이 확인되었으므로 화생방경보를 발령합니다.',
               '즉시 방독면을 착용하시고, 지하에 계신 분은 밖으로 나와 높은 층 실내로 이동하시기 바랍니다.'],
             after: ['이 방송은 실제상황입니다.', '다시 알려드립니다. {region}에 실제 화생방경보를 발령합니다.',
               '비옷이나 담요로 피부를 가리시고, 문과 창문을 닫고 환기장치를 끄시기 바랍니다.', '이상 중앙민방위경보통제소에서 알려드렸습니다.'],
             remind: ['다시 알려드립니다. {region}에 실제 화생방경보를 발령합니다.',
               '즉시 방독면을 착용하시고, 지하에 계신 분은 밖으로 나와 높은 층 실내로 이동하시기 바랍니다.',
               '비옷이나 담요로 피부를 가리시고, 문과 창문을 닫고 환기장치를 끄시기 바랍니다.'] },
    target: 'upstairs',
    wrong: [
      { place: 'underground', why: '화학 가스는 공기보다 무거워 지하에 고입니다.' },
      { place: 'elevator', title: '엘리베이터를 타면 안 됩니다!', why: '경보가 울리면 정전으로 엘리베이터가 멈춰 갇힐 수 있습니다. 계단을 이용하세요.' },
    ],
    actions: ['gas-mask', 'close-windows', 'ventilation-off'],
    carry: [{ action: 'gas-mask', leave: 'underground', title: '방독면을 쓰지 않았습니다!',
              why: '화학 가스가 퍼진 밖으로 나가기 전에 방독면부터 씁니다.' }],
    guide: '방독면을 쓰고 지하에서 나와 상가 건물 위층 실내로 가세요. 엘리베이터 대신 계단을 이용하고, 도착하면 문과 창문을 닫으세요.',
    summary: '화생방경보: 방독면 착용, 지하에서 나와 높은 층 실내로, 문·창문 닫고 환기장치 끄기',
    answer: '정답: 상가 건물 위층. 방독면을 쓰고 지하에서 나와 계단으로 높은 층 실내에 간 뒤 문과 창문을 닫고 환기장치를 끕니다.',
  },
  {
    // 핵 경보 (국민안전24 비상대비 행동요령 4) 핵 경보 발령 시): 생존가방을 가지고 지하철역 등 지하 깊은
    // 곳으로, 고층 건물에서는 계단으로. 섬광을 보면 폭풍이 오기 전 몇 초 안에 그 자리에 엎드리거나
    // 건물 안으로 (flash: nuclear.js), 대피한 뒤에는 출입구와 환기구를 막아 낙진이 들어오지 않게 한다.
    // 민방위기본법 시행규칙의 방송문안에는 핵 경보가 없어서 공습경보 문안의 순서를 따랐다.
    id: 'nuclear', name: '핵 경보',
    spawn: ROOMS.upstairs.inside.arrive,      // upstairs after the 화생방경보
    alert: { siren: true,
             sms: '[행정안전부] 오늘 {time} {region}에 핵 경보 발령. 계단을 이용해 가까운 지하 대피소로 즉시 대피하시기 바랍니다. 섬광이 보이면 그 자리에 엎드리십시오.',
             broadcast: ['국민 여러분!', '여기는 중앙민방위경보통제소입니다.', '실제 핵 경보를 발령합니다.',
               '{region}에 적의 핵 공격이 임박하였으므로 핵 경보를 발령합니다.'],
             after: ['이 방송은 실제상황입니다.', '다시 알려드립니다. {region}에 실제 핵 경보를 발령합니다.',
               '국민 여러분께서는 엘리베이터 대신 계단을 이용하여 가까운 지하 대피소로 즉시 대피하시기 바랍니다.',
               '섬광이 보이면 그 자리에 엎드려 두 손으로 눈과 귀를 막고 입을 벌리시기 바랍니다.',
               '대피한 뒤에는 출입구와 환기구를 막아 낙진이 들어오지 않게 하시기 바랍니다.', '이상 중앙민방위경보통제소에서 알려드렸습니다.'],
             remind: ['다시 알려드립니다. {region}에 실제 핵 경보를 발령합니다.',
               '국민 여러분께서는 엘리베이터 대신 계단을 이용하여 가까운 지하 대피소로 즉시 대피하시기 바랍니다.',
               '섬광이 보이면 그 자리에 엎드려 두 손으로 눈과 귀를 막고 입을 벌리시기 바랍니다.',
               '대피한 뒤에는 출입구와 환기구를 막아 낙진이 들어오지 않게 하시기 바랍니다.'] },
    target: 'underground',
    wrong: [
      { place: 'home', why: '지상 주택은 핵 폭발의 폭풍과 열, 방사선을 막지 못합니다. 지하 깊은 곳으로 가세요.' },
      { place: 'upstairs', why: '지상 건물의 높은 층은 폭풍과 유리 파편에 가장 위험합니다. 지하 깊은 곳으로 가세요.' },
      { place: 'plaza', why: '트인 광장에서는 섬광과 열, 낙진을 그대로 맞습니다. 지하 깊은 곳으로 가세요.' },
      { place: 'elevator', title: '엘리베이터를 타면 안 됩니다!', why: '경보가 울리면 정전으로 엘리베이터가 멈춰 갇힐 수 있습니다. 계단을 이용하세요.' },
    ],
    actions: ['seal-vents'],
    flash: true,      // nuclear.js: a flash in the sky once the player is outdoors; F = get down
    guide: '계단으로 내려가 지하 대피소로 가세요. 섬광이 보이면 바로 엎드리고(F), 대피소에 도착하면 환기구를 막으세요.',
    summary: '핵 경보: 계단으로 지하 대피소로, 섬광이 보이면 엎드리기, 환기구 막기',
    answer: '정답: 지하 대피소. 계단으로 내려와 지하 깊은 곳에 대피하고, 섬광이 보이면 바로 엎드리며, 도착하면 환기구를 막아 낙진을 막습니다.',
  },
  {
    id: 'all-clear', name: '경보해제',
    spawn: ROOMS.underground.inside.arrive,   // in the shelter after the 핵 경보
    alert: { siren: false,
             sms: '[행정안전부] 오늘 {time} {region}에 발령된 {prev} 해제. 방송을 계속 들으시며 피해 복구와 구조 활동에 협조해 주시기 바랍니다.',
             broadcast: ['국민 여러분!', '여기는 중앙민방위경보통제소입니다.', '실제 {prev}를 해제합니다.',
               '{region}에 발령된 {prev}를 해제합니다.',
               '국민 여러분께서는 방송을 계속 들으시면서 피해 복구와 구조 활동에 협조해 주시기 바랍니다.'],
             after: ['국민 여러분께서는 일상생활로 복귀하시기 바랍니다.', '이상 중앙민방위경보통제소에서 알려드렸습니다.'],
             repeat: true,       // 지역 방송문안: 해제 방송은 처음부터 1회 더
             remind: ['{region}에 발령된 {prev}를 해제합니다.',
               '국민 여러분께서는 방송을 계속 들으시면서 피해 복구와 구조 활동에 협조해 주시기 바랍니다.'] },
    target: 'plaza',
    wrong: [],
    actions: [],
    guide: '방송을 계속 들으며 광장 집결지로 가서 복구와 구조에 협조하세요.',
    summary: '경보해제: 방송 지시에 따라 복구와 구조에 협조',
    answer: '정답: 광장 집결지. 해제 뒤에도 방송을 들으며 복구와 구조에 협조합니다.',
  },
];

// 은/는 after a Korean word, by whether its last syllable ends in a consonant
const topic = (word) => {
  const base = word.replace(/\s*\(.*\)$/, '');      // "광장 (주민 집결지)" -> particle follows 광장
  const c = base.charCodeAt(base.length - 1) - 0xac00;
  return word + (c >= 0 && c < 11172 && c % 28 ? '은' : '는');
};

export class StageMachine {
  constructor(stages = STAGES, places = PLACES, { timeLimit = TIME_LIMIT } = {}) {
    this.stages = stages;
    this.places = places;
    this.timeLimit = timeLimit;
    this.listeners = {};
    this.state = 'idle';        // idle | running | cleared | failed | ending
    this.index = 0;
    this.timeLeft = timeLimit;
    this.pause = 0;             // seconds left on the clear / fail line
    this.inside = new Set();    // places the player is in now (to find "enter" moments)
    this.holdOnAlert = false;   // true: each stage's timer waits for releaseTimer()
    this.waitKey = false;       // true: the clear / fail screen stays until proceed() (any key or click, main.js)
    this.held = false;
    this.frozen = false;        // true: the countdown stops for a moment (nuclear.js: lying down until the blast passes)
    this.reading = false;       // true: the 문자 fills the screen (phonecall.js), the countdown waits
    this.reset();
  }

  reset() {   // forget every result (play again from the start)
    this.state = 'idle';
    this.elapsed = 0;           // seconds from the first alert to the ending, failed tries included (result screen)
    this.records = this.stages.map((s) => ({ id: s.id, name: s.name, fails: [], time: null, cleared: false }));
  }

  get stage() { return this.stages[this.index]; }
  get limit() { return this.stage.time ?? this.timeLimit; }   // seconds for the current stage

  on(event, fn) { (this.listeners[event] ??= []).push(fn); return this; }
  // one listener that throws must not stop the others: before, an error in an early 'alert' listener
  // left the 문자 and the broadcast of the new stage undelivered (the phone kept the last one)
  emit(event, ...args) {
    for (const fn of this.listeners[event] ?? []) {
      try { fn(...args); } catch (err) { console.error(`[stages] ${event} listener failed:`, err); }
    }
  }

  placesAt(pos) {
    const ids = new Set();
    for (const [id, p] of Object.entries(this.places)) {
      const r = p.room;
      const at = r ? Math.abs(pos.x - r.center[0]) <= r.size[0] / 2 && Math.abs(pos.z - r.center[1]) <= r.size[1] / 2
                   : Math.hypot(pos.x - p.pos[0], pos.z - p.pos[1]) <= p.r;
      if (at) ids.add(id);
    }
    return ids;
  }

  // start (or restart) stage i; pos = where the player is, so a place the player
  // already stands in does not count as "entered"
  start(i = 0, pos = null) {
    this.index = i;
    this.state = 'running';
    this.timeLeft = this.limit;
    this.frozen = false;
    this.reading = false;
    this.held = this.holdOnAlert;   // phonecall.js calls releaseTimer() when the 문자 is first closed
    this.arrived = false;
    this.done = new Set();
    this.warned = new Set();      // carry items the player already tried to leave without (leaving())
    this.inside = pos ? this.placesAt(pos) : new Set();
    this.emit('alert', this.stage, this.records[i].fails.length + 1);
  }

  // actions.js reports actions like 'gas-mask' here
  completeAction(id) {
    if (this.state !== 'running' || !this.stage.actions.includes(id) || this.done.has(id)) return;
    this.done.add(id);
    this.emit('action', this.stage, id);
    this.checkClear();
  }

  // the player is about to leave `room` (a shelter's exit ring). A stage that needs something taken
  // along (생존가방, 방독면) keeps the door shut while it is still missing: returns true then (the
  // player stays inside and can go back for it). The first time in a try counts as a mistake
  leaving(room) {
    if (this.state !== 'running') return false;
    const c = (this.stage.carry ?? []).find((x) => x.leave === room && !this.done.has(x.action));
    if (!c) return false;
    if (!this.warned.has(c.action)) {
      this.warned.add(c.action);
      this.records[this.index].fails.push({ kind: 'missing', place: room, at: this.limit - this.timeLeft });
    }
    this.emit('blocked', this.stage, c);
    return true;
  }

  update(dt, pos) {
    if (this.state !== 'idle' && this.state !== 'ending') this.elapsed += dt;
    if (this.state === 'running') {
      if (!this.held && !this.frozen && !this.reading) this.timeLeft -= dt;
      const now = this.placesAt(pos);
      for (const id of now) if (!this.inside.has(id)) this.enter(id);
      this.inside = now;
      if (this.state === 'running' && this.timeLeft <= 0) {
        this.timeLeft = 0;
        this.fail({ kind: 'timeout', place: null, title: '시간 초과!', line: this.stage.answer });
      }
    } else if (this.state === 'cleared' || this.state === 'failed') {
      this.pause -= dt;
      if (this.pause <= 0 && !this.waitKey) this.next(pos);
    }
  }

  enter(id) {
    const s = this.stage;
    if (id === s.target) {
      if (!this.arrived) { this.arrived = true; this.emit('arrive', s, id); }
      this.checkClear();
      return;
    }
    const w = s.wrong.find((x) => x.place === id);
    if (w) this.fail({ kind: 'wrong', place: id, title: `${w.title ?? topic(this.places[id].name) + ' 틀린 장소입니다.'} ${w.why}`, line: s.answer });
  }

  checkClear() {
    const s = this.stage;
    if (!this.arrived || !s.actions.every((a) => this.done.has(a))) return;
    const rec = this.records[this.index];
    rec.cleared = true;
    rec.time = this.limit - this.timeLeft;
    this.state = 'cleared';
    this.pause = CLEAR_PAUSE;
    this.shownAt = performance.now();
    this.emit('clear', s, rec);
  }

  fail(info) {
    this.records[this.index].fails.push({ kind: info.kind, place: info.place, at: this.limit - this.timeLeft });
    this.state = 'failed';
    this.failInfo = info;
    this.pause = FAIL_PAUSE;
    this.shownAt = performance.now();
    this.emit('fail', this.stage, info);
  }

  releaseTimer() { if (this.held) { this.held = false; this.emit('timer', this.stage); } }

  // Enter: start the timer without waiting for the broadcast, or skip the clear / fail line
  skip() {
    if (this.state === 'running') this.releaseTimer();
    if (this.state === 'cleared' || this.state === 'failed') this.pause = 0;
  }

  // waitKey: the player pressed a key on the clear / fail screen: the next alert, or the same one again
  // (once it has been up MIN_SHOW seconds of real time). Returns true if it went on
  proceed(pos) {
    if (this.state !== 'cleared' && this.state !== 'failed') return false;
    if (performance.now() - this.shownAt < MIN_SHOW * 1000) return false;
    this.next(pos);
    return true;
  }

  next(pos) {
    if (this.state === 'failed') {
      this.emit('restart', this.stage, this.failInfo);
      this.start(this.index, { x: this.stage.spawn[0], z: this.stage.spawn[1] });
    } else if (this.index + 1 < this.stages.length) {
      this.start(this.index + 1, pos);
    } else {
      this.state = 'ending';
      this.emit('ending', this.records);
    }
  }
}
