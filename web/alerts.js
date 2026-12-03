// Alert delivery for each stage (step 3): the three ways a real 민방공 경보 reaches people.
//   1. 위급재난문자 on the phone   - popup like the Galaxy / iPhone wireless emergency alert,
//                                  with the 853 Hz + 960 Hz attention tone (CMAS/WEA pattern)
//   2. 경보 사이렌 (공습·핵 only)   - 파상음 1분: rises for 5 s, falls for 3 s, repeated for one minute
//   3. 민방위 경보 방송             - pre-recorded neural TTS lines (assets/sounds/broadcast) played through a
//                                  loudspeaker filter; speechSynthesis (ko-KR) for lines without a file;
//                                  captions with the C key. The stage timer starts when the 문자 is closed (phonecall.js).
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
// The siren and the phone tone are synthesized here; the voice is generated TTS (no recordings of real broadcasts). Every sound also has text on screen,
// and the red flashes can be turned off (N key) for players who are sensitive to them.

import { REGION } from './stages.js';

const PHONE_TONE = [853, 960];          // Hz, the two tones of the emergency alert signal
// one sequence = long 2 s, short 1 s, short 1 s with 0.5 s gaps; phones play it twice
// [start, length] s: long-short-short once. A real phone repeats it, but in the game the broadcast
// follows right after and 10 s of the tone was too long, so it plays one round (about 4 s)
const PHONE_PATTERN = [[0, 1.8], [2.2, 0.7], [3.2, 0.7]];
const SIREN = { lo: 300, hi: 640, up: 5, down: 3, length: 60 };     // 파상음 1분
const REMIND = 14;                      // s of quiet between the repeats of the key instruction (stage.alert.remind)

const pad = (n) => String(n).padStart(2, '0');
export function clockText(d = new Date()) {          // 문자: "14:05"
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');

// ------------------------------------------------------------ synthesized sounds
export class AlertAudio {
  constructor(context) {
    this.ctx = context;
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    // two buses: the war around (fires, guns, jets, explosions: atmosphere.js, warfront.js, nuclear.js)
    // goes to `out`, the alert itself (phone tone, siren, broadcast) to `alertBus`. Each has its own
    // compressor, so a loud explosion can no longer squeeze the phone tone down to nothing, and the
    // war can be turned down while the 문자 arrives (duck)
    this.out = this.ctx.createDynamicsCompressor();
    this.warGain = this.ctx.createGain();
    this.out.connect(this.warGain).connect(this.master);
    this.alertBus = this.ctx.createDynamicsCompressor();
    this.alertBus.threshold.value = -10;
    this.alertBus.ratio.value = 4;
    this.alertBus.connect(this.master);
    this.playing = new Set();
  }
  get running() { return this.ctx.state === 'running'; }
  setMuted(m) { this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.02); }

  track(nodes, stopAt) {             // remember what to stop when the stage ends early
    const h = { nodes, gain: nodes.at(-1) };
    this.playing.add(h);
    nodes[0].onended = () => { this.playing.delete(h); nodes.forEach((n) => n.disconnect()); };
    for (const n of nodes) if (n.stop) n.stop(stopAt);   // the source stops a little after the sound ends (echo tail is cut)
    return h;
  }
  stop(h, fade = 0.15) {
    if (!h || !this.playing.has(h)) return;
    this.playing.delete(h);
    const t = this.ctx.currentTime;
    try {
      h.gain.gain?.cancelScheduledValues(t);
      h.gain.gain?.setTargetAtTime(0, t, fade / 3);
      for (const n of h.nodes) if (n.stop) n.stop(t + fade);
    } catch (err) { console.warn('[경보음] 소리 하나를 멈추지 못했습니다:', err); }   // never stops the next alert
  }
  stopAll() { for (const h of [...this.playing]) this.stop(h); }
  // the war sounds go quiet for `sec` seconds (the 문자 tone is heard clearly), then come back
  duck(sec, level = 0.25) {
    const g = this.warGain.gain, t = this.ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(level, t, 0.08);
    g.setTargetAtTime(1, t + sec, 0.8);
  }

  // 위급재난문자 attention signal: 853 Hz + 960 Hz together, long-short-short
  phoneTone(volume = 0.3) {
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
    env.connect(this.alertBus);
    return this.track([...oscs, env], end);
  }

  // short tunes for a cleared stage (rising major arpeggio) and a failed one (two falling low notes)
  jingle(kind, volume = 0.16) {
    const c = this.ctx, t0 = c.currentTime + 0.03;
    const notes = kind === 'ok' ? [[523.3, 0, 0.16], [659.3, 0.12, 0.16], [784, 0.24, 0.16], [1046.5, 0.36, 0.5]]
                                : [[311.1, 0, 0.32], [233.1, 0.3, 0.7]];
    const env = c.createGain();
    env.gain.value = 0;
    const oscs = notes.map(([f, s, len]) => {
      const o = c.createOscillator();
      o.type = kind === 'ok' ? 'triangle' : 'sawtooth';
      o.frequency.value = f;
      const g = c.createGain();
      g.gain.setValueAtTime(0, t0 + s);
      g.gain.linearRampToValueAtTime(1, t0 + s + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + s + len);
      o.connect(g).connect(env);
      o.start(t0 + s);              // every note stops at the end (track): the envelope makes it silent before
      return o;
    });
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = kind === 'ok' ? 6000 : 1400;
    env.gain.value = volume;
    env.connect(lp).connect(this.alertBus);
    const end = t0 + Math.max(...notes.map(([, s, len]) => s + len)) + 0.1;
    return this.track([...oscs, lp, env], end);
  }

  // a recorded broadcast line as heard from an outdoor PA loudspeaker: narrow band (horn speaker),
  // a little drive, and a late echo from the buildings around
  loudspeaker(buffer, volume = 0.9) {
    const c = this.ctx, t0 = c.currentTime + 0.02;
    const src = c.createBufferSource();
    src.buffer = buffer;
    const hp = c.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 320;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 3600;
    const peak = c.createBiquadFilter();
    peak.type = 'peaking'; peak.frequency.value = 1800; peak.Q.value = 0.9; peak.gain.value = 5;
    const drive = c.createWaveShaper();
    drive.curve = Float32Array.from({ length: 1024 }, (_, i) => Math.tanh(2.2 * (i / 511.5 - 1)) / Math.tanh(2.2));
    const echo = c.createDelay(1);
    echo.delayTime.value = 0.23;
    const fb = c.createGain();
    fb.gain.value = 0.17;
    const wet = c.createGain();
    wet.gain.value = 0.27;
    const out = c.createGain();
    out.gain.value = volume;
    src.connect(hp).connect(lp).connect(peak).connect(drive);
    drive.connect(out);
    drive.connect(echo).connect(fb).connect(echo);
    echo.connect(wet).connect(out);
    out.connect(this.alertBus);
    src.start(t0);
    return this.track([src, hp, lp, peak, drive, echo, fb, wet, out], t0 + buffer.duration + 1.2);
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
    out.connect(this.alertBus);
    return this.track([freq, ...oscs, mix, lp, env, echo, fb, wet, out], end + 1.5);
  }
}

// ------------------------------------------------------------ broadcast voice + captions
const VOICE_DIR = '../assets/sounds/broadcast/';
const SPEECH_RATE = 1.12;        // browser voice fallback, a little faster than normal speech
const READ_RATE = 0.1;           // s per character for captions when nothing is spoken

class Broadcast {
  // audio = AlertAudio: recorded lines play through its context with a loudspeaker filter
  constructor(captionEl, audio) {
    this.audio = audio;
    this.clips = new Map();      // sentence -> AudioBuffer (pre-recorded neural TTS, if present)
    this.el = captionEl;
    this.text = captionEl.querySelector('.text');
    this.synth = window.speechSynthesis ?? null;
    this.voice = null;
    this.muted = false;
    this.captions = false;       // broadcast captions (C key); off by default: the phone already shows the 문자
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

  // load the pre-recorded lines listed in lines.json (made by tools/make_broadcast_voice.py);
  // a sentence without a file falls back to the browser voice
  async load() {
    const list = await (await fetch(VOICE_DIR + 'lines.json')).json();
    await Promise.all(list.lines.filter((l) => l.recorded).map(async ({ text, file }) => {
      try {
        const res = await fetch(VOICE_DIR + file);
        if (!res.ok) return;
        this.clips.set(text, await this.audio.ctx.decodeAudioData(await res.arrayBuffer()));
      } catch { /* missing or broken file: use the browser voice for this line */ }
    }));
    return this.clips.size;
  }

  // say one sentence; resolves when it is done (or after a reading-time estimate without a voice)
  say(line, token) {
    this.text.textContent = line;
    if (token === this.token) console.info(`[방송] ${line}${this.clips.has(line) ? '' : ' (녹음 없음: 브라우저 음성)'}`);
    this.el.hidden = !this.captions;
    const estimate = 0.4 + line.length * READ_RATE;
    const clip = this.clips.get(line);
    return new Promise((done) => {
      let finished = false, timer = 0;
      const end = () => { if (!finished) { finished = true; clearTimeout(timer); done(); } };
      if (clip && !this.muted && this.audio.running && token === this.token) {
        this.clipH = this.audio.loudspeaker(clip);
        timer = setTimeout(end, (clip.duration + 0.1) * 1000);   // the files already end in a short pause
        return;
      }
      timer = setTimeout(end, (this.hasVoice && !this.muted ? estimate * 2 + 3 : estimate) * 1000);
      if (!this.hasVoice || this.muted || token !== this.token) return;
      const u = new SpeechSynthesisUtterance(line);
      u.voice = this.voice;
      u.lang = 'ko-KR';
      u.rate = SPEECH_RATE;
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
    this.audio.stop(this.clipH, 0.05);
    this.el.hidden = true;
  }
  setMuted(m) { this.muted = m; if (m) { this.synth?.cancel(); this.audio.stop(this.clipH, 0.05); } }
}

// ------------------------------------------------------------ the phone (위급재난문자)
// Only the content (문자, clock, Galaxy / iPhone look). When it opens and closes, the zoom to the
// full screen and the small phone button at the bottom left are phonecall.js.
class Phone {
  constructor(root) {
    this.root = root;
    this.style = 'galaxy';
    this.onShow = null;          // f(): a new 문자 arrived
    this.onOk = null;            // f(): the player pressed 확인
    root.querySelectorAll('.ok').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); this.onOk?.(); }));
  }
  setStyle(s) {
    this.style = s;
    this.root.dataset.style = s;
  }
  show(msg, kind = '') {
    const now = new Date();
    for (const el of this.root.querySelectorAll('.kind')) el.textContent = kind;   // which alert, in red under the title
    const h = now.getHours();
    for (const el of this.root.querySelectorAll('.clock')) el.textContent = `${h % 12 || 12}:${pad(now.getMinutes())}`;
    this.root.querySelector('.when').textContent = `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${pad(now.getMinutes())}`;
    for (const el of this.root.querySelectorAll('.body')) el.textContent = msg;
    this.onShow?.();
  }
}

// ------------------------------------------------------------ everything together
export class AlertDelivery {
  // sound = Sound (its AudioContext is shared), region = place name in the messages
  // holdTimer = the stage countdown waits until the player has read the 문자 (phonecall.js releases it)
  constructor(machine, sound, { region = REGION, log = null, holdTimer = true } = {}) {
    this.m = machine;
    machine.holdOnAlert = holdTimer;
    this.sound = sound;
    this.region = region;
    this.audio = new AlertAudio(sound.listener.context);
    this.voice = new Broadcast(document.getElementById('caption'), this.audio);
    this.voice.load().then((n) => this.note(`voice-lines:${n}`)).catch(() => this.note('voice-lines:0'));
    this.phone = new Phone(document.getElementById('phone'));
    this.flashEl = document.getElementById('flash');
    this.flashes = true;
    this.log = log;                                       // test option: what was delivered when

    machine.on('alert', (s, attempt) => this.deliver(s, attempt));
    for (const ev of ['clear', 'fail']) machine.on(ev, () => this.stop());
    machine.on('ending', () => this.stop());
  }

  note(what) { this.log?.push([Math.round(performance.now()) / 1000, what]); }

  // the real 문자 and 방송 say when the alert was issued
  vars(s) {
    const now = new Date();
    const prev = this.m.stages[this.m.index - 1];
    return { time: clockText(now), region: this.region, prev: prev?.name ?? '' };
  }
  smsText(s) { return fill(s.alert.sms, this.vars(s)); }

  async deliver(s, attempt) {
    try { this.stop(); } catch (err) { console.error(err); }   // the new 문자 and 방송 come whatever the old sounds did
    const token = this.voice.token;
    const v = this.vars(s);
    const a = s.alert;
    this.note(`alert:${s.id}`);
    console.info(`[경보] ${s.name}: 문자, ${a.siren ? '사이렌, ' : ''}방송 시작`);
    // 1. 위급재난문자 arrives with its tone
    this.phone.show(fill(a.sms, v), s.id === 'all-clear' ? `${v.prev} 해제` : s.name);
    const mini = document.querySelector('#phone-mini .kind');
    if (mini) mini.textContent = s.id === 'all-clear' ? '경보해제' : s.name;
    // the sounds of the alert start at once: the phone's tone and, for 공습·핵, the siren (it used to
    // come only after the first announcement, so a quick player was already safe before it played).
    // If the audio has been suspended (the browser does that to a page in the background), wake it
    // first, or the tone would be skipped
    const sounds = () => {
      if (token !== this.voice.token) return;
      if (!this.audio.running) {                       // still asleep: play as soon as the player clicks or presses a key
        console.warn('[경보음] 오디오가 꺼져 있어 다음 클릭이나 키 입력 때 재생합니다:', this.audio.ctx.state);
        const retry = () => { removeEventListener('pointerdown', retry, true); removeEventListener('keydown', retry, true);
          this.audio.ctx.resume().then(sounds).catch(() => {}); };
        addEventListener('pointerdown', retry, true);
        addEventListener('keydown', retry, true);
        return;
      }
      this.audio.duck(a.siren ? 6 : 4.5);              // the war goes quiet while the tone rings
      this.toneH = this.audio.phoneTone();
      if (a.siren) this.sirenH = this.audio.siren();
      console.info(`[경보음] ${s.name}: 휴대폰 경보음${a.siren ? ' + 사이렌' : ''} 재생`);
    };
    if (this.audio.running) sounds();
    else this.audio.ctx.resume().then(sounds).catch(() => {});
    this.note('phone');
    if (a.siren) {
      this.note('siren');
      this.sirenOn(true);
      this.wait(SIREN.length, token).then(() => { if (token === this.voice.token) this.sirenOn(false); });
    }
    await this.wait(2.0, token);                          // let the first long tone be heard
    if (token !== this.voice.token) return;
    if (this.toneH) this.toneH.gain.gain.setTargetAtTime(0.06, this.audio.ctx.currentTime, 0.2);   // keep ringing under the voice
    if (this.sirenH) this.sirenH.gain.gain.setTargetAtTime(0.45, this.audio.ctx.currentTime, 0.4);  // the siren goes on under the voice
    // 2. 민방위 경보 방송 (공습·핵: over the siren)
    this.note('broadcast');
    if (!(await this.voice.run(a.broadcast.map((x) => fill(x, v)), token))) return;
    this.note('broadcast-key');
    if (a.after && !(await this.voice.run(a.after.map((x) => fill(x, v)), token))) return;
    if (a.repeat && !(await this.voice.run([...a.broadcast, ...(a.after ?? [])].map((x) => fill(x, v)), token))) return;   // 해제: 1회 더
    this.note('broadcast-end');
    await this.wait(2, token);
    if (token === this.voice.token) this.voice.el.hidden = true;
    // 3. while the stage goes on, the loudspeakers repeat the key instruction every REMIND seconds
    //    (without it the town went silent once the first broadcast was over)
    while (a.remind && token === this.voice.token) {
      await this.wait(REMIND, token);
      if (token !== this.voice.token || this.m.state !== 'running') return;
      this.note('remind');
      if (!(await this.voice.run(a.remind.map((x) => fill(x, v)), token))) return;
      await this.wait(1.5, token);
      if (token === this.voice.token) this.voice.el.hidden = true;
    }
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
  toggleCaptions() {
    this.voice.captions = !this.voice.captions;
    if (!this.voice.captions) this.voice.el.hidden = true;
    return this.voice.captions;
  }
  togglePhoneStyle() { this.phone.setStyle(this.phone.style === 'galaxy' ? 'iphone' : 'galaxy'); }
  // the player closed the big phone. The attention tone (one long-short-short round, 4 s) still
  // plays to its end: stopping it here cut it to a blip when the 문자 was closed quickly
  phoneRead() { this.note('phone-ok'); }

  stop() {
    this.voice.stop();
    this.audio.stopAll();
    this.toneH = this.sirenH = null;
    this.sirenOn(false);
  }
}
