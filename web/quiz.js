// Before / after quiz on what to do in each alert, and the result screen.
//   before  right after the start screen: the same 5 questions with no feedback (what the player knows now)
//   after   after the survival ending: each answer is marked right or wrong with the official reason
//   result  time, mistakes and first-try clears per alert (stages.js records) + quiz score before -> after
// The answers follow 행정안전부 국민재난안전포털 (safekorea.go.kr) 민방공 경보 행동요령, the same source
// as the stages, the 문자 and the broadcast (stages.js).

export const QUESTIONS = [
  {
    alert: '경계경보',
    q: "휴대폰에 '경계경보 발령' 위급재난문자가 왔습니다. 사이렌은 울리지 않았습니다. 가장 알맞은 행동은?",
    options: [   // the first one is right; the order is shuffled on screen
      '집에서 방송을 들으며 가스 밸브를 잠그고, 방독면 등 보호장비를 점검한다',
      '곧바로 가장 가까운 지하 대피소로 뛰어간다',
      '광장에 나가 다른 주민들과 모인다',
      '높은 층 실내로 올라가 문과 창문을 닫는다',
    ],
    why: '경계경보는 적의 공격이 예상될 때 내리는 대피 준비 단계입니다. 방송을 들으며 가스 밸브를 잠그고 보호장비를 점검하며, 어린이와 노약자가 먼저 대피할 수 있게 돕습니다.',
  },
  {
    alert: '공습경보',
    q: '사이렌이 1분 동안 오르내리는 소리(파상음)로 울리고 공습경보 방송이 나옵니다. 가장 알맞은 행동은?',
    options: [
      '생존가방을 챙겨 계단으로 가까운 지하 대피소에 간다',
      '엘리베이터를 타고 빨리 지하 주차장으로 내려간다',
      '집 안에서 창문을 닫고 방송이 끝나기를 기다린다',
      '상가 건물의 높은 층 실내로 올라간다',
    ],
    why: '공습경보는 공격이 시작된 상황입니다. 생존가방을 챙겨 가까운 지하시설로 즉시 대피하고, 정전으로 멈출 수 있는 엘리베이터 대신 계단을 이용합니다. 대피한 뒤에도 방송을 듣습니다.',
  },
  {
    alert: '화생방경보',
    q: "지하 대피소에 있는데 '화학 공격이 확인되었다'는 화생방경보가 발령되었습니다. 가장 알맞은 행동은?",
    options: [
      '방독면을 쓰고 지하에서 나와 높은 층 실내로 가서 문과 창문을 닫고 환기장치를 끈다',
      '가스가 닿지 않도록 지하 더 깊은 곳으로 내려간다',
      '창문을 모두 열어 가스가 빠져나가게 한다',
      '방독면은 나중에 쓰고 먼저 넓은 광장으로 뛰어나간다',
    ],
    why: '화학 가스는 공기보다 무거워 지하와 낮은 곳에 고입니다. 방독면을 쓰고 피부를 가린 뒤 높은 층 실내로 옮기고, 문과 창문을 닫고 환기장치를 꺼서 밀폐합니다.',
  },
  {
    alert: '핵 경보',
    q: '핵 경보가 발령되어 지하 대피소로 가는 길에, 먼 하늘에서 눈부신 섬광이 번쩍였습니다. 가장 알맞은 행동은?',
    options: [
      '그 자리에 바로 엎드려 두 손으로 눈과 귀를 막고 입을 벌린다',
      '무슨 일인지 알 수 있도록 섬광이 난 쪽을 바라본다',
      '폭풍이 오기 전에 탁 트인 광장으로 뛰어간다',
      '가까운 건물의 엘리베이터를 타고 높은 층으로 올라간다',
    ],
    why: '핵 폭발의 섬광을 보면 폭풍이 오기 전 몇 초 안에 그 자리에 엎드리거나 건물 안으로 피합니다. 두 손으로 눈과 귀를 막고 입을 벌리며 배가 바닥에 닿지 않게 합니다. 폭풍이 지나가면 지하 깊은 곳으로 대피하고 출입구와 환기구를 막아 낙진을 막습니다.',
  },
  {
    alert: '경보해제',
    q: '경보해제 방송이 나왔습니다. 가장 알맞은 행동은?',
    options: [
      '방송을 계속 들으며 피해 복구와 구조 활동에 협조한다',
      '경보가 끝났으니 라디오와 TV를 끄고 더 듣지 않는다',
      '오염된 곳에 두고 온 물건부터 가지러 간다',
      '다음 경보가 올 때까지 대피소 밖으로 나가지 않는다',
    ],
    why: '경보가 해제되어도 방송을 계속 들으며 지시에 따릅니다. 오염 지역에는 가까이 가지 않고, 피해 복구와 구조 활동에 협조합니다.',
  },
];

const el = (tag, className, text) => {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
};
const shuffle = (a, rand) => {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

// One run of the quiz in the #quiz overlay. ask() resolves with [{ alert, right, picked }] per question.
export class Quiz {
  constructor(questions = QUESTIONS, { rand = Math.random } = {}) {
    this.questions = questions;
    this.rand = rand;
    this.root = document.getElementById('quiz');
    this.open = false;
    // while the quiz is up its keys (1-4, Enter) do not reach the game
    addEventListener('keydown', (e) => {
      if (!this.open) return;
      if (e.code === 'F12') return;
      e.stopImmediatePropagation();
      if (e.repeat) return;
      const n = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Numpad1: 0, Numpad2: 1, Numpad3: 2, Numpad4: 3 }[e.code];
      if (n !== undefined) this.buttons?.[n]?.click();
      if ((e.code === 'Enter' || e.code === 'Space') && this.nextBtn && !this.nextBtn.hidden) { e.preventDefault(); this.nextBtn.click(); }
    }, true);
  }

  // mode 'before': no feedback, a skip button. mode 'after': right / wrong and the reason after each answer
  ask(mode) {
    this.open = true;
    this.root.hidden = false;
    this.root.className = mode;
    const answers = [];
    return new Promise((resolve) => {
      const done = () => { this.open = false; this.root.hidden = true; this.buttons = this.nextBtn = null; resolve(answers); };
      const show = (i) => {
        if (i >= this.questions.length) { done(); return; }
        const q = this.questions[i];
        const order = shuffle(q.options.map((_, k) => k), this.rand);
        const card = el('div', 'card');
        const head = el('div', 'head');
        head.append(el('span', 'kind', mode === 'before' ? '대피 전 퀴즈' : '대피 후 퀴즈'),
                    el('span', 'count', `${i + 1} / ${this.questions.length}`), el('span', 'alert', q.alert));
        const list = el('div', 'options');
        const why = el('div', 'why');
        why.hidden = true;
        this.nextBtn = el('button', 'next', i + 1 < this.questions.length ? '다음 문제 (Enter)' : '결과 보기 (Enter)');
        this.nextBtn.hidden = true;
        this.nextBtn.onclick = () => show(i + 1);
        this.buttons = order.map((k, n) => {
          const b = el('button', 'option');
          b.append(el('kbd', '', String(n + 1)), el('span', '', q.options[k]));
          b.onclick = () => {
            if (answers.length > i) return;               // already answered
            answers.push({ alert: q.alert, right: k === 0, picked: q.options[k] });
            if (mode === 'before') { show(i + 1); return; }
            for (const [m, other] of this.buttons.entries()) {
              other.disabled = true;
              if (order[m] === 0) other.classList.add('right');
            }
            if (k !== 0) b.classList.add('wrong');
            why.replaceChildren(el('b', '', k === 0 ? '정답입니다!' : '오답입니다.'), el('span', '', q.why));
            why.className = k === 0 ? 'why ok' : 'why bad';
            why.hidden = false;
            this.nextBtn.hidden = false;
          };
          return b;
        });
        list.append(...this.buttons);
        card.append(head, el('h2', '', q.q), list, why);
        const foot = el('div', 'foot');
        if (mode === 'before') {
          const skip = el('button', 'skip', '퀴즈 건너뛰기');
          skip.onclick = () => { answers.length = 0; answers.skipped = true; done(); };
          foot.append(el('span', 'note', '지금 알고 있는 대로 고르세요. 정답은 대피를 마친 뒤 알려 드립니다.'), skip);
        } else {
          foot.append(el('span', 'note', '숫자 키 1-4로도 고를 수 있습니다.'));
        }
        foot.append(this.nextBtn);
        card.append(foot);
        this.root.replaceChildren(card);
      };
      show(0);
    });
  }
}

const score = (answers) => answers.filter((a) => a.right).length;
const FAIL_KIND = { timeout: '시간 초과', wrong: '틀린 장소', missing: '준비물 빠뜨림', flash: '섬광 때 안 엎드림' };

// numbers for the result screen and the saved file
export function summarize(machine, before, after) {
  const rows = machine.records.map((r, i) => ({
    alert: r.name,
    time: r.time,                              // seconds of the attempt that cleared it
    fails: r.fails.length,
    failKinds: r.fails.map((f) => f.kind),
    firstTry: r.cleared && r.fails.length === 0,
    before: before?.[i]?.right ?? null,
    after: after?.[i]?.right ?? null,
  }));
  return {
    date: new Date().toISOString(),
    totalTime: machine.elapsed,                // whole play from the first alert, including failed tries
    mistakes: rows.reduce((s, r) => s + r.fails, 0),
    firstTry: rows.filter((r) => r.firstTry).length,
    stages: rows.length,
    quizBefore: before?.length ? score(before) : null,
    quizAfter: after?.length ? score(after) : null,
    questions: QUESTIONS.length,
    guideUsed: machine.guideUsed ?? false,
    rows,
  };
}

const mmss = (s) => `${Math.floor(s / 60)}분 ${String(Math.round(s % 60)).padStart(2, '0')}초`;
const mark = (v) => (v === null ? '-' : v ? 'O' : 'X');

// fills the #ending screen: the summary tiles and one row per alert
export function showResult(root, res, stages) {
  const tile = (label, value, sub) => {
    const t = el('div', 'tile');
    t.append(el('div', 'label', label), el('div', 'value', value));
    if (sub) t.append(el('div', 'sub', sub));
    return t;
  };
  const quiz = res.quizAfter === null ? '-' : res.quizBefore === null ? `${res.quizAfter} / ${res.questions}`
    : `${res.quizBefore} → ${res.quizAfter}`;
  const quizSub = res.quizBefore === null ? '대피 후 퀴즈 정답 수' : `대피 전 → 후 정답 수 (${res.questions}문제)`;
  root.querySelector('.tiles').replaceChildren(
    tile('걸린 시간', mmss(res.totalTime), '실패한 시도까지 모두 포함'),
    tile('실수', `${res.mistakes}회`, '시간 초과 · 틀린 장소 · 준비물 · 섬광'),
    tile('한 번에 통과', `${res.firstTry} / ${res.stages}`, '실수 없이 60초 안에 통과한 경보'),
    tile('퀴즈', quiz, quizSub));
  root.querySelector('tbody').replaceChildren(...res.rows.map((r, i) => {
    const tr = el('tr');
    const kinds = Object.entries(r.failKinds.reduce((m, k) => ({ ...m, [k]: (m[k] ?? 0) + 1 }), {}))
      .map(([k, n]) => `${FAIL_KIND[k] ?? k} ${n}`).join(', ');
    const quizCell = el('td', 'quiz');
    if (r.before !== null) quizCell.append(el('span', r.before ? 'o' : 'x', mark(r.before)), ' → ');
    quizCell.append(el('span', r.after === null ? '' : r.after ? 'o' : 'x', mark(r.after)));
    tr.append(el('td', 'name', r.alert), el('td', '', r.time === null ? '-' : `${r.time.toFixed(1)}초`),
      el('td', r.fails ? 'bad' : '', r.fails ? `${r.fails}회 (${kinds})` : '없음'), quizCell,
      el('td', 'how', stages[i].summary.split(': ')[1]));
    return tr;
  }));
  root.hidden = false;
}

// the numbers as a JSON file (for the tester results in the report)
export function saveResult(res) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(res, null, 2)], { type: 'application/json' }));
  a.download = `result_${res.date.slice(0, 16).replace(/[-:T]/g, '')}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
