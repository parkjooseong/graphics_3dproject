"""Makes assets/sounds/radio_static.wav: the 찌지직 of an old radio being switched on and tuned.

Band-passed noise that flutters, crackle pops and a short tuning whistle, then it settles down under
the broadcast. Made from scratch (no recording), mono 44.1 kHz, peak -3 dBFS.
    py tools/make_radio_static.py
"""
import math, random, struct, wave
from pathlib import Path

SR = 44100
LEN = 2.4
OUT = Path(__file__).resolve().parent.parent / 'assets' / 'sounds' / 'radio_static.wav'
random.seed(7)


def biquad(xs, kind, f, q):
    """RBJ biquad filter (bandpass / highpass / lowpass)"""
    w = 2 * math.pi * f / SR
    a = math.sin(w) / (2 * q)
    c = math.cos(w)
    if kind == 'band':
        b0, b1, b2 = a, 0, -a
    elif kind == 'high':
        b0, b1, b2 = (1 + c) / 2, -(1 + c), (1 + c) / 2
    else:
        b0, b1, b2 = (1 - c) / 2, 1 - c, (1 - c) / 2
    a0, a1, a2 = 1 + a, -2 * c, 1 - a
    b0, b1, b2, a1, a2 = b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0
    y, x1, x2, y1, y2 = [], 0.0, 0.0, 0.0, 0.0
    for x in xs:
        v = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
        x2, x1, y2, y1 = x1, x, y1, v
        y.append(v)
    return y


n = int(SR * LEN)
t = [i / SR for i in range(n)]

# 1. hiss: noise through a radio-speaker band, fluttering like a station drifting in and out
noise = biquad(biquad([random.uniform(-1, 1) for _ in range(n)], 'band', 1900, 0.6), 'high', 350, 0.7)
flutter, v = [], 0.0
for i in range(n):                         # slow random wobble, 0.35..1
    if i % 441 == 0:
        target = random.uniform(0.35, 1.0)
    v += (target - v) * 0.004
    flutter.append(v)

def env(x):                                # switch on: loud at once, then sinks under the voice
    if x < 0.03:
        return x / 0.03
    if x < 0.9:
        return 1.0
    return max(0.0, 1 - (x - 0.9) / (LEN - 0.9)) ** 1.6 * 0.9 + 0.1 * max(0.0, 1 - (x - 0.9) / (LEN - 0.9))

hiss = [noise[i] * flutter[i] * env(t[i]) * 1.6 for i in range(n)]

# 2. crackles: short decaying pops, thick at the start
crack = [0.0] * n
for _ in range(140):
    at = random.random() ** 1.8 * (LEN - 0.1)
    i0, amp, tau = int(at * SR), random.uniform(0.3, 1.0) * env(at), random.uniform(0.0006, 0.004)
    sign = random.choice((-1, 1))
    for k in range(int(tau * 6 * SR)):
        if i0 + k < n:
            crack[i0 + k] += sign * amp * math.exp(-k / (tau * SR)) * random.uniform(0.3, 1)
crack = biquad(crack, 'high', 900, 0.7)

# 3. tuning whistle: a thin tone sliding down while the dial moves, 0.15-0.85 s
whistle, ph = [0.0] * n, 0.0
for i in range(n):
    x = t[i]
    if 0.15 < x < 0.85:
        f = 2600 - 1700 * (x - 0.15) / 0.7 + 60 * math.sin(x * 23)
        ph += 2 * math.pi * f / SR
        whistle[i] = math.sin(ph) * math.sin(math.pi * (x - 0.15) / 0.7) ** 2 * 0.16

out = [hiss[i] + crack[i] * 0.9 + whistle[i] for i in range(n)]
for i in range(int(0.004 * SR)):           # no click at the ends
    out[i] *= i / (0.004 * SR)
    out[-1 - i] *= i / (0.004 * SR)
peak = max(abs(x) for x in out)
scale = 10 ** (-3 / 20) / peak
with wave.open(str(OUT), 'wb') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes(b''.join(struct.pack('<h', int(x * scale * 32767)) for x in out))
print('wrote', OUT, f'{LEN} s')
