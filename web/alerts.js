// Alert delivery for each stage (step 3): the three ways a real 민방공 경보 reaches people.
//   1. 위급재난문자 on the phone   - popup like the Galaxy / iPhone wireless emergency alert,
//                                  with the 853 Hz + 960 Hz attention tone (CMAS/WEA pattern)
//   2. 경보 사이렌 (공습·핵 only)   - 파상음 1분: rises for 5 s, falls for 3 s, repeated for one minute
//   3. 민방위 경보 방송             - spoken with speechSynthesis (ko-KR) and always shown as captions
// References (checked 2026-11-30):
//   - 민방위기본법 시행규칙 [별표 3] 중앙 민방위 경보 방송문안 (law.go.kr): order of the broadcast
//     ("국민 여러분! 여기는 중앙민방위경보통제소입니다. 실제 ○○경보를 발령합니다." ... "이 방송은
//     실제상황입니다." ... "이상 중앙민방위경보통제소에서 알려드렸습니다."), siren between the
//     announcement and its repeat for 공습 and 핵 경보 (파상음 1분)
//   - [별표 5] 지역 방송문안: 경보해제 is broadcast once more from the start
//   - 국민안전24 민방위 경보 page: 공습·핵 = siren 1 min, 5 s up / 3 s down; 경계·화생방·해제 = no siren
//   - 재난문자방송: 민방공 경보 and its 해제 go out as 위급재난문자 (CBS 4370, 60 dB, cannot be
//     turned off); text style from the real 2023-05-31 문자 "[서울특별시] 오늘 6시 32분 서울지역에
//     경계경보 발령. 국민 여러분께서는 대피할 준비를 하시고, ..."
// Every sound is synthesized here (no recorded audio). Every sound also has text on screen,
// and the red flashes can be turned off (N key) for players who are sensitive to them.

const PHONE_TONE = [853, 960];          // Hz, the two tones of the emergency alert signal
// one sequence = long 2 s, short 1 s, short 1 s with 0.5 s gaps; phones play it twice
const PHONE_PATTERN = [[0, 2], [2.5, 1], [4, 1], [5.5, 2], [8, 1], [9.5, 1]];   // [start, length] s
const SIREN = { lo: 300, hi: 640, up: 5, down: 3, length: 60 };     // 파상음 1분

const pad = (n) => String(n).padStart(2, '0');
export function clockText(d = new Date()) {          // 문자: "14:05"
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function spokenTime(d = new Date()) {         // 방송: "14시 5분"
  return `${d.getHours()}시 ${d.getMinutes()}분`;
}
const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');

// ------------------------------------------------------------ synthesized sounds
export class AlertAudio {
  constructor(context) {
    this.ctx = context;
    this.out = this.ctx.createDynamicsCompressor();     // the siren and the phone tone may overlap
    this.master = this.ctx.createGain();
    this.out.connect(this.master).connect(this.ctx.destination);
    this.playing = new Set();
  }
  get running() { return this.ctx.state === 'running'; }
  setMuted(m) { this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.02); }

  track(nodes, stopAt) {             // remember what to stop when the stage ends early
    const h = { nodes, gain: nodes.at(-1) };
    this.playing.add(h);
    nodes[0].onended = () => { this.playing.delete(h); nodes.forEach((n) => n.disconnect()); };
    for (const n of nodes) if (n.stop) n.stop(stopAt);
    return h;
  }
  stop(h, fade = 0.15) {
    if (!h || !this.playing.has(h)) return;
    const t = this.ctx.currentTime;
    h.gain.gain.cancelScheduledValues(t);
    h.gain.gain.setTargetAtTime(0, t, fade / 3);
    for (const n of h.nodes) if (n.stop) n.stop(t + fade);
  }
  stopAll() { for (const h of [...this.playing]) this.stop(h); }

  // 위급재난문자 attention signal: 853 Hz + 960 Hz together, long-short-short, twice
  phoneTone(volume = 0.22) {
    const t0 = this.ctx.currentTime + 0.05;
    const env = this.ctx.createGain();
    env.gain.value = 0;
    for (const [s, len] of PHONE_PATTERN) {
      env.gain.setValueAtTime(0, t0 + s);
      env.gain.linearRampToValueAtTime(volume, t0 + s + 0.01);
      env.gain.setValueAtTime(volume, t0 + s + len - 0.01);
      env.gain.linearRampToValueAtTime(0, t0 + s + len);
    }
    const end = t0 + PHONE_PATTERN.at(-1)[0] + PHONE_PATTERN.at(-1)[1] + 0.05;
    const oscs = PHONE_TONE.map((f) => {
      const o = this.ctx.createOscillator();
      o.frequency.value = f;
      o.connect(env);
      o.start(t0);
      return o;
    });
    env.connect(this.out);
    return this.track([...oscs, env], end);
  }

  // 경보 사이렌 (파상음): a motor siren spins up, then its pitch rises for 5 s and falls for 3 s.
  // Two slightly detuned square-ish tones give the rough rotor sound; a lowpass takes off the
  // harsh top and a short feedback echo makes it sound like it comes from a loudspeaker tower.
  siren(length = SIREN.length, volume = 0.3) {
    const c = this.ctx, t0 = c.currentTime + 0.05, end = t0 + length;
    const freq = c.createConstantSource();          // one pitch curve drives both oscillators
    freq.offset.value = 60;
    const { lo, hi, up, down } = SIREN;
    freq.offset.setTargetAtTime(hi, t0, 1.6);        // spin up
    for (let t = t0 + up; t < end; t += up + down) {
      freq.offset.setTargetAtTime(lo, t, 0.9);                       // falls for 3 s
      if (t + down < end) freq.offset.setTargetAtTime(hi, t + down, 1.4);   // rises for 5 s
    }
    freq.offset.setTargetAtTime(40, end - 2.5, 1.0); // winds down at the end of the minute
    const wave = c.createPeriodicWave(new Float32Array(16),
      Float32Array.from({ length: 16 }, (_, k) => (k % 2 ? 1 / k ** 1.3 : k ? 0.12 / k : 0)));
    const mix = c.createGain();
    mix.gain.value = 0.5;
    const oscs = [1, 1.006].map((m) => {
      const o = c.createOscillator();
      o.setPeriodicWave(wave);
      o.frequency.value = 0;
      const g = c.createGain();
      g.gain.value = m;                              // frequency = curve * m
      freq.connect(g).connect(o.frequency);
      o.connect(mix);
      o.start(t0);
      return o;
    });
    freq.start(t0);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2400;
    const env = c.createGain();
    env.gain.setValueAtTime(0, t0);
    env.gain.linearRampToValueAtTime(volume, t0 + 1.5);
    env.gain.setValueAtTime(volume, end - 2);
    env.gain.linearRampToValueAtTime(0, end);
    const echo = c.createDelay(1);
    echo.delayTime.value = 0.42;
    const fb = c.createGain();
    fb.gain.value = 0.28;
    mix.connect(lp).connect(env);
    env.connect(echo).connect(fb).connect(echo);
    const wet = c.createGain();
    wet.gain.value = 0.5;
    echo.connect(wet);
    const out = c.createGain();
    env.connect(out);
    wet.connect(out);
    out.connect(this.out);
    return this.track([freq, ...oscs, mix, lp, env, echo, fb, wet, out], end + 1.5);
  }
}

// ------------------------------------------------------------ broadcast voice + captions
class Broadcast {
  constructor(captionEl) {
    this.el = captionEl;
    this.text = captionEl.querySelector('.text');
    this.synth = window.speechSynthesis ?? null;
    this.voice = null;
    this.muted = false;
    this.token = 0;
    if (this.synth) {
      const pick = () => {
        const ko = this.synth.getVoices().filter((v) => v.lang.replace('_', '-').toLowerCase().startsWith('ko'));
        // a male announcer voice sounds most like the real 민방위 방송 when the system has one
        this.voice = ko.find((v) => /InJoon|Hyunsu|male/i.test(v.name) && !/female/i.test(v.name))
          ?? ko.find((v) => /Natural|Online/i.test(v.name)) ?? ko.find((v) => /Google/i.test(v.name)) ?? ko[0] ?? null;
      };
      pick();
      this.synth.addEventListener?.('voiceschanged', pick);
    }
  }
  get hasVoice() { return !!(this.synth && this.voice); }

  // say one sentence; resolves when it is done (or after a reading-time estimate without a voice)
  say(line, token) {
    this.text.textContent = line;
    this.el.hidden = false;
    const estimate = 0.6 + line.length * 0.13;              // seconds, a calm announcer pace
    return new Promise((done) => {
      let finished = false;
      const end = () => { if (!finished) { finished = true; clearTimeout(timer); done(); } };
      const timer = setTimeout(end, (this.hasVoice && !this.muted ? estimate * 2 + 3 : estimate) * 1000);
      if (!this.hasVoice || this.muted || token !== this.token) return;
      const u = new SpeechSynthesisUtterance(line);
      u.voice = this.voice;
      u.lang = 'ko-KR';
      u.rate = 0.92;
      u.pitch = 0.95;
      u.onend = u.onerror = () => setTimeout(end, 350);     // short breath between sentences
      this.synth.speak(u);
    });
  }
  async run(lines, token) {
    for (const line of lines) {
      if (token !== this.token) return false;
      await this.say(line, token);
    }
    return token === this.token;
  }
  stop() {
    this.token++;
    this.synth?.cancel();
    this.el.hidden = true;
  }
  setMuted(m) { this.muted = m; if (m) this.synth?.cancel(); }
}

// ------------------------------------------------------------ the phone (위급재난문자)
class Phone {
  constructor(root) {
    this.root = root;
    this.style = 'galaxy';
    root.querySelectorAll('.ok').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); this.dismiss(); }));
    root.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.onDismiss = null;
  }
  setStyle(s) {
    this.style = s;
    this.root.dataset.style = s;
  }
  show(msg) {
    const now = new Date();
    const h = now.getHours();
    for (const el of this.root.querySelectorAll('.clock')) el.textContent = `${h % 12 || 12}:${pad(now.getMinutes())}`;
    this.root.querySelector('.when').textContent = `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${pad(now.getMinutes())}`;
    for (const el of this.root.querySelectorAll('.body')) el.textContent = msg;
    this.root.hidden = false;
    this.root.classList.remove('read');
    this.root.classList.remove('ring');
    void this.root.offsetWidth;                          // restart the vibration animation
    this.root.classList.add('ring');
  }
  dismiss() {
    if (this.root.hidden || this.root.classList.contains('read')) return;
    this.root.classList.add('read');                    // shrinks to a small notification
    this.onDismiss?.();
  }
  hide() { this.root.hidden = true; }
}

// ------------------------------------------------------------ everything together
export class AlertDelivery {
  // sound = Sound (its AudioContext is shared), region = place name in the messages
  constructor(machine, sound, { region = '한빛시 지역', log = null } = {}) {
    this.m = machine;
    this.sound = sound;
    this.region = region;
    this.audio = new AlertAudio(sound.listener.context);
    this.voice = new Broadcast(document.getElementById('caption'));
    this.phone = new Phone(document.getElementById('phone'));
    this.flashEl = document.getElementById('flash');
    this.flashes = true;
    this.log = log;                                       // test option: what was delivered when
    this.phone.onDismiss = () => { this.audio.stop(this.toneH, 0.05); this.note('phone-ok'); };

    machine.on('alert', (s, attempt) => this.deliver(s, attempt));
    for (const ev of ['clear', 'fail']) machine.on(ev, () => this.stop());
    machine.on('ending', () => { this.stop(); this.phone.hide(); });
  }

  note(what) { this.log?.push([Math.round(performance.now()) / 1000, what]); }

  // the real 문자 and 방송 say when the alert was issued
  vars(s) {
    const now = new Date();
    const prev = this.m.stages[this.m.index - 1];
    return { time: clockText(now), hm: spokenTime(now), region: this.region, prev: prev?.name ?? '' };
  }
  smsText(s) { return fill(s.alert.sms, this.vars(s)); }

  async deliver(s, attempt) {
    this.stop();
    const token = this.voice.token;
    const v = this.vars(s);
    const a = s.alert;
    this.note(`alert:${s.id}`);
    // 1. 위급재난문자 arrives with its tone
    this.phone.show(fill(a.sms, v));
    if (this.audio.running) this.toneH = this.audio.phoneTone();
    this.note('phone');
    await this.wait(3.0, token);                          // let the first long tone be heard
    if (token !== this.voice.token) return;
    if (this.toneH) this.toneH.gain.gain.setTargetAtTime(0.06, this.audio.ctx.currentTime, 0.2);   // keep ringing under the voice
    // 2. 민방위 경보 방송, with the siren between the announcement and its repeat (공습·핵)
    this.note('broadcast');
    if (!(await this.voice.run(a.broadcast.map((x) => fill(x, v)), token))) return;
    if (a.siren) {
      this.note('siren');
      this.sirenOn(true);
      if (this.audio.running) this.sirenH = this.audio.siren();
      this.voice.text.textContent = `(${s.name} 사이렌 · 파상음 1분: 5초 동안 올라가고 3초 동안 내려가는 소리)`;
      this.voice.el.hidden = false;
      await this.wait(SIREN.length, token);
      this.sirenOn(false);
      if (token !== this.voice.token) return;
    }
    if (a.after && !(await this.voice.run(a.after.map((x) => fill(x, v)), token))) return;
    if (a.repeat && !(await this.voice.run(a.broadcast.map((x) => fill(x, v)), token))) return;   // 해제: 1회 더
    this.note('broadcast-end');
    await this.wait(2, token);
    if (token === this.voice.token) this.voice.el.hidden = true;
  }

  wait(sec, token) {
    return new Promise((r) => {
      const t0 = performance.now();
      const tick = () => (token !== this.voice.token || performance.now() - t0 >= sec * 1000 ? r() : setTimeout(tick, 100));
      tick();
    });
  }

  sirenOn(on) {
    this.flashEl.classList.toggle('on', on && this.flashes);
    this.sirenActive = on;
  }
  toggleFlashes() {
    this.flashes = !this.flashes;
    this.flashEl.classList.toggle('on', this.flashes && !!this.sirenActive);
    return this.flashes;
  }
  setMuted(m) { this.audio.setMuted(m); this.voice.setMuted(m); }
  togglePhoneStyle() { this.phone.setStyle(this.phone.style === 'galaxy' ? 'iphone' : 'galaxy'); }
  dismissPhone() { this.phone.dismiss(); }

  stop() {
    this.voice.stop();
    this.audio.stopAll();
    this.toneH = this.sirenH = null;
    this.sirenOn(false);
  }
}
