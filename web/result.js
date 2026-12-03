// The result screen after the survival ending, on one page: how long the whole evacuation took
// and, for every alert, the time, the mistakes and what to do (the stage's `summary`, which follows
// 행정안전부 국민재난안전포털 (safekorea.go.kr) 민방공 경보 행동요령, the same source as the stages,
// the 문자 and the broadcast: stages.js). The numbers can be saved as JSON for the report.
// (A before / after quiz used to come with it; it was dropped: the game is a simulator, not a test.)

const el = (tag, className, text) => {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
};

const FAIL_KIND = { timeout: '시간 초과', wrong: '틀린 장소', missing: '준비물 빠뜨림', flash: '섬광 때 안 엎드림' };

// numbers for the result screen and the saved file
export function summarize(machine) {
  const rows = machine.records.map((r) => ({
    alert: r.name,
    time: r.time,                              // seconds of the attempt that cleared it
    fails: r.fails.length,
    failKinds: r.fails.map((f) => f.kind),
    firstTry: r.cleared && r.fails.length === 0,
  }));
  return {
    date: new Date().toISOString(),
    totalTime: machine.elapsed,                // whole play from the first alert, including failed tries
    mistakes: rows.reduce((s, r) => s + r.fails, 0),
    firstTry: rows.filter((r) => r.firstTry).length,
    stages: rows.length,
    guideUsed: machine.guideUsed ?? false,
    rows,
  };
}

// fills the #ending screen: the total time, then one short row per alert
export function showResult(root, res, stages) {
  const total = Math.round(res.totalTime);
  root.querySelector('.total').textContent = `${total}초`;
  root.querySelector('.total-sub').textContent =
    `${total >= 60 ? `${Math.floor(total / 60)}분 ${total % 60}초 · ` : ''}실수 ${res.mistakes}회 · 한 번에 통과 ${res.firstTry} / ${res.stages}`;
  root.querySelector('tbody').replaceChildren(...res.rows.map((r, i) => {
    const tr = el('tr');
    const kinds = Object.entries(r.failKinds.reduce((m, k) => ({ ...m, [k]: (m[k] ?? 0) + 1 }), {}))
      .map(([k, n]) => `${FAIL_KIND[k] ?? k} ${n}`).join(', ');
    const time = el('td', 'time', r.time === null ? '-' : `${r.time.toFixed(1)}초`);
    if (r.fails) time.append(el('div', 'bad', `실수 ${kinds}`));
    tr.append(el('td', 'name', r.alert), time, el('td', 'how', stages[i].summary.split(': ')[1]));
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
