// 경보해제 cleared: the sounds of the celebration at the plaza, all synthesized with WebAudio (no files),
// kept quiet under everything else:
//   applause  many short hand claps (noise bursts through a band-pass), thick at first, then thinning out
//   만세       the crowd's "와아!" on every 만세 beat (celebrate.js MANSE): a few buzzy voices at different
//             pitches through two formant filters of the vowel "아", rising a little like a shout
//   music     a short, bright tune in C major (triangle-wave melody over soft chords and a bass)
// celebration(audio) starts all three and returns { stop() }. AlertAudio (alerts.js) gives the
// context and the alert bus, so the war sounds' compressor does not squeeze it.

const MANSE = 1.6;          // s, the same beat as celebrate.js (residents and the player raise their arms)
const SHOUTS = 4;           // 만세 shouts, then only the music and the last claps
const MUSIC_VOL = 0.07, CLAP_VOL = 0.22, SHOUT_VOL = 0.05;

// one buffer of applause: claps at random times, each a 4-12 ms noise burst with a quick decay
function applauseBuffer(ctx, sec) {
  const rate = ctx.sampleRate, buf = ctx.createBuffer(2, Math.round(sec * rate), rate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let t = 0;
    while (t < sec) {
      const k = 1 - t / sec;                               // fewer claps toward the end
      t += (0.006 + Math.random() * 0.03) / (0.25 + k * k);
      const at = Math.round(t * rate), len = Math.round((0.004 + Math.random() * 0.008) * rate);
      const amp = (0.4 + Math.random() * 0.6) * (0.3 + 0.7 * k);
      for (let i = 0; i < len && at + i < d.length; i++) d[at + i] += (Math.random() * 2 - 1) * amp * Math.exp(-i / (len * 0.3));
    }
  }
  return buf;
}

export function celebration(audio) {
  const c = audio.ctx, t0 = c.currentTime + 0.05;
  const out = c.createGain();
  out.gain.value = 1;
  out.connect(audio.alertBus);
  const stops = [];

  // applause, 9 s
  const clap = c.createBufferSource();
  clap.buffer = applauseBuffer(c, 9);
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass'; bp.frequency.value = 1600; bp.Q.value = 0.7;
  const cg = c.createGain();
  cg.gain.setValueAtTime(0, t0);
  cg.gain.linearRampToValueAtTime(CLAP_VOL, t0 + 0.4);
  clap.connect(bp).connect(cg).connect(out);
  clap.start(t0);
  stops.push(clap);

  // 만세: "와아!" on each beat, when the arms go up
  const vowel = [[750, 6], [1200, 7]];                     // formants of 아
  for (let n = 0; n < SHOUTS; n++) {
    const s = t0 + n * MANSE + 0.02;
    const env = c.createGain();
    env.gain.setValueAtTime(0, s);
    env.gain.linearRampToValueAtTime(SHOUT_VOL, s + 0.08);
    env.gain.setValueAtTime(SHOUT_VOL, s + 0.35);
    env.gain.exponentialRampToValueAtTime(0.0005, s + 0.9);
    for (const [f, q] of vowel) {
      const fl = c.createBiquadFilter();
      fl.type = 'bandpass'; fl.frequency.value = f; fl.Q.value = q;
      env.connect(fl).connect(out);
    }
    for (const base of [165, 190, 220, 245, 280, 310]) {   // men's and women's voices, a little out of step
      const o = c.createOscillator();
      o.type = 'sawtooth';
      const f = base * (0.97 + Math.random() * 0.06), d = Math.random() * 0.05;
      o.frequency.setValueAtTime(f * 0.9, s + d);
      o.frequency.linearRampToValueAtTime(f * 1.12, s + d + 0.25);   // the shout goes up
      o.frequency.linearRampToValueAtTime(f, s + d + 0.8);
      o.connect(env);
      o.start(s + d);
      o.stop(s + 1);
      stops.push(o);
    }
  }

  // a short tune: 4 bars, twice (about 19 s), C - F - G - C
  const BEAT = 0.6;
  const chords = [[261.6, 329.6, 392.0], [349.2, 440.0, 523.3], [392.0, 493.9, 587.3], [261.6, 329.6, 392.0]];
  const melody = [[0, 659.3, 1], [1, 784, 1], [2, 1046.5, 1.5], [3.5, 987.8, 0.5],
                  [4, 880, 1], [5, 784, 1], [6, 698.5, 2],
                  [8, 784, 1], [9, 880, 0.5], [9.5, 987.8, 0.5], [10, 1174.7, 1.5], [11.5, 987.8, 0.5],
                  [12, 1046.5, 3]];
  const m0 = t0 + 0.8;
  const mus = c.createGain();
  mus.gain.value = MUSIC_VOL;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = 3500;
  mus.connect(lp).connect(out);
  const note = (freq, at, len, type, vol) => {
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, at + len * BEAT + 0.25);
    o.connect(g).connect(mus);
    o.start(at); o.stop(at + len * BEAT + 0.3);
    stops.push(o);
  };
  for (let rep = 0; rep < 2; rep++) {
    const r0 = m0 + rep * 16 * BEAT;
    chords.forEach((ch, i) => {
      for (const f of ch) note(f, r0 + i * 4 * BEAT, 3.8, 'sine', 0.22);    // soft chord, one per bar
      note(ch[0] / 2, r0 + i * 4 * BEAT, 1.8, 'triangle', 0.5);              // bass on beats 1 and 3
      note(ch[0] / 2, r0 + (i * 4 + 2) * BEAT, 1.8, 'triangle', 0.4);
    });
    for (const [b, f, len] of melody) note(f, r0 + b * BEAT, len, 'triangle', 0.55);
  }
  const end = m0 + 32 * BEAT + 1.5;
  out.gain.setValueAtTime(1, end - 2);
  out.gain.linearRampToValueAtTime(0, end);

  let stopped = false;
  return {
    stop(fade = 0.6) {
      if (stopped) return;
      stopped = true;
      const t = c.currentTime;
      out.gain.cancelScheduledValues(t);
      out.gain.setTargetAtTime(0, t, fade / 3);
      for (const n of stops) { try { n.stop(t + fade + 0.1); } catch { /* already stopped */ } }
      setTimeout(() => out.disconnect(), (fade + 0.3) * 1000);
    },
  };
}
