"""Local cinematic 96 BPM / 150s instrumental score fallback.
Used because ElevenLabs Music API returns 402 paid_plan_required on the Free tier.
Physical-inspired felt piano + marimba + detuned analog pads + sub bass + brushed percussion
+ stereo hall convolution + sidechain + sub impact, mastered with ffmpeg loudnorm to -14 LUFS.
"""
import numpy as np
from scipy import signal
from scipy.io import wavfile
from pathlib import Path
import subprocess, json, time

ROOT = Path(__file__).resolve().parent.parent
SR = 44100
BPM = 96.0
BEAT = 60.0 / BPM          # 0.625 s
BAR = BEAT * 4             # 2.5 s
DUR = 150.0
N = int(SR * DUR)
rng = np.random.default_rng(20261224)

L = np.zeros(N, dtype=np.float32)
R = np.zeros(N, dtype=np.float32)

NOTE = {'C':0,'C#':1,'Db':1,'D':2,'D#':3,'Eb':3,'E':4,'F':5,'F#':6,'Gb':6,'G':7,'G#':8,'Ab':8,'A':9,'A#':10,'Bb':10,'B':11}
def midi(name):
    if isinstance(name, (int, float)): return int(name)
    octave = int(name[-1])
    key = name[:-1]
    return 12 * (octave + 1) + NOTE[key]
def freq(m):
    return 440.0 * (2.0 ** ((m - 69) / 12.0))

def add(buf_l, buf_r, sig, t0, pan=0.0, gain=1.0):
    i0 = int(round(t0 * SR))
    if i0 >= N or i0 + len(sig) <= 0:
        return
    s0 = max(0, -i0)
    i0 = max(0, i0)
    n = min(len(sig) - s0, N - i0)
    if n <= 0: return
    # equal-power pan
    ang = (pan + 1.0) * np.pi / 4.0
    gl, gr = np.cos(ang) * gain, np.sin(ang) * gain
    buf_l[i0:i0+n] += sig[s0:s0+n] * gl
    buf_r[i0:i0+n] += sig[s0:s0+n] * gr

def felt_piano(m, dur=3.0, vel=0.8):
    f = freq(m)
    n = int(SR * dur)
    t = np.arange(n, dtype=np.float32) / SR
    sig = np.zeros(n, dtype=np.float32)
    B = 0.00028
    for k in range(1, 9):
        fk = f * k * np.sqrt(1 + B * k * k)
        if fk > 16000: break
        amp = (1.0 / (k ** 1.55)) * np.exp(-t * (0.55 + 0.42 * k))
        phase = rng.uniform(0, 2*np.pi)
        sig += amp * np.sin(2 * np.pi * fk * t + phase)
    # felt hammer soft thump
    thump_n = min(n, int(0.04 * SR))
    thump = rng.standard_normal(thump_n).astype(np.float32) * np.exp(-np.linspace(0, 5, thump_n)).astype(np.float32) * 0.12
    sig[:thump_n] += thump
    # smooth attack 6ms & tail fade
    att = min(n, int(0.006 * SR))
    sig[:att] *= np.linspace(0, 1, att, dtype=np.float32)
    rel = min(n, int(0.35 * SR))
    sig[-rel:] *= np.linspace(1, 0, rel, dtype=np.float32) ** 1.5
    return sig * vel * 0.24

def marimba(m, dur=1.4, vel=0.8):
    f = freq(m)
    n = int(SR * dur)
    t = np.arange(n, dtype=np.float32) / SR
    sig = (
        np.sin(2*np.pi*f*t) * np.exp(-t*3.4)
        + 0.32 * np.sin(2*np.pi*f*4.0*t) * np.exp(-t*16.0)
        + 0.08 * np.sin(2*np.pi*f*9.2*t) * np.exp(-t*38.0)
    )
    att = min(n, int(0.004 * SR))
    sig[:att] *= np.linspace(0, 1, att, dtype=np.float32)
    return sig.astype(np.float32) * vel * 0.16

def bell(m, dur=4.0, vel=0.7):
    f = freq(m)
    n = int(SR * dur)
    t = np.arange(n, dtype=np.float32) / SR
    sig = (
        np.sin(2*np.pi*f*t) * np.exp(-t*1.1)
        + 0.35 * np.sin(2*np.pi*f*2.756*t) * np.exp(-t*2.2)
        + 0.18 * np.sin(2*np.pi*f*5.404*t) * np.exp(-t*4.5)
    )
    att = min(n, int(0.012 * SR))
    sig[:att] *= np.linspace(0, 1, att, dtype=np.float32)
    return (sig * vel * 0.13).astype(np.float32)

def pad_chord(notes, dur, gain=0.5, cutoff=1400.0, attack=1.4):
    n = int(SR * (dur + 1.2))
    t = np.arange(n, dtype=np.float32) / SR
    l = np.zeros(n, dtype=np.float32)
    r = np.zeros(n, dtype=np.float32)
    for nm in notes:
        f = freq(nm)
        for det, side in [(-0.0045, -1), (0.0, 0), (0.0045, 1)]:
            fd = f * (1.0 + det)
            # band-limited-ish soft saw via harmonics
            s = np.zeros(n, dtype=np.float32)
            for k in range(1, 7):
                if fd * k > 9000: break
                s += (1.0 / (k ** 1.4)) * np.sin(2*np.pi*fd*k*t + rng.uniform(0, 6.28)).astype(np.float32)
            w = 0.25 if side == 0 else 0.34
            if side < 0:
                l += s * 0.5; r += s * 0.18
            elif side > 0:
                l += s * 0.18; r += s * 0.5
            else:
                l += s * 0.3; r += s * 0.3
    # lowpass filter
    sos = signal.butter(2, cutoff / (SR/2), btype='low', output='sos')
    l = signal.sosfilt(sos, l).astype(np.float32)
    r = signal.sosfilt(sos, r).astype(np.float32)
    env = np.minimum(1.0, t / max(0.05, attack))
    rel_start = dur
    env = env * np.where(t > rel_start, np.maximum(0.0, 1.0 - (t - rel_start) / 1.2), 1.0)
    l *= env; r *= env
    norm = max(1.0, len(notes) ** 0.5 * 0.55)
    return l * gain / norm, r * gain / norm

def bass_note(m, dur, vel=0.8):
    f = freq(m)
    n = int(SR * dur)
    t = np.arange(n, dtype=np.float32) / SR
    s = np.sin(2*np.pi*f*t) + 0.28*np.sin(2*np.pi*2*f*t) + 0.1*np.sin(2*np.pi*3*f*t)
    s = np.tanh(s * 1.4)
    # 96 BPM sidechain pulse on beats
    sidechain = 1.0 - 0.38 * np.exp(-((t % BEAT)) * 11.0)
    env = np.minimum(1.0, t / 0.015) * np.minimum(1.0, np.maximum(0.0, (dur - t) / 0.12))
    return (s * sidechain * env * vel * 0.22).astype(np.float32)

def kick(vel=0.8):
    n = int(0.32 * SR)
    t = np.arange(n, dtype=np.float32) / SR
    phase = 2*np.pi*(42*t + (110-42)*(1-np.exp(-t*38))/38)
    return (np.sin(phase) * np.exp(-t*11) * vel * 0.36).astype(np.float32)

def hat(vel=0.4, decay=70.0):
    n = int(0.12 * SR)
    t = np.arange(n, dtype=np.float32) / SR
    noise = rng.standard_normal(n).astype(np.float32)
    sos = signal.butter(2, [5000/(SR/2), 12000/(SR/2)], btype='band', output='sos')
    h = signal.sosfilt(sos, noise).astype(np.float32) * np.exp(-t*decay).astype(np.float32)
    return h * vel * 0.11

def impact(t0=0.8):
    # deep sub drop + noise burst
    n = int(3.4 * SR)
    t = np.arange(n, dtype=np.float32) / SR
    f = 28.0 + 52.0 * np.exp(-t * 3.2)
    ph = 2*np.pi*np.cumsum(f)/SR
    sub = np.sin(ph) * np.exp(-t*1.35) * 0.75
    noise = rng.standard_normal(n).astype(np.float32)
    sos = signal.butter(2, 900/(SR/2), btype='low', output='sos')
    boom = signal.sosfilt(sos, noise).astype(np.float32) * np.exp(-t*4.0) * 0.65
    add(L, R, (sub + boom).astype(np.float32), t0, 0.0, 0.9)

def riser(t0, dur=2.4, gain=0.25):
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float32) / SR
    u = t / dur
    noise = rng.standard_normal(n).astype(np.float32)
    sos = signal.butter(2, [300/(SR/2), 6000/(SR/2)], btype='band', output='sos')
    ns = signal.sosfilt(sos, noise).astype(np.float32)
    sig = ns * (u ** 2.2) * np.sin(np.pi*np.minimum(1.0, u*1.1)) + 0.2*np.sin(2*np.pi*(120 + 480*u*u)*t)*(u**2)
    add(L, R, sig.astype(np.float32), t0, -0.2, gain*0.5)
    add(L, R, sig.astype(np.float32), t0+0.012, 0.2, gain*0.5)

# ---- Chord score ----
# (start_bar, bars, chord notes, bass root)
PROG = [
    # Ch0 0-15s: Dm9 Bbmaj7 Fadd9 C6
    (0, 1.5, ['D3','F3','A3','C4','E4'], 'D2'),
    (1.5, 1.5, ['Bb2','D3','F3','A3','C4'], 'Bb1'),
    (3, 1.5, ['F3','A3','C4','G4'], 'F2'),
    (4.5, 1.5, ['C3','E3','G3','A3'], 'C2'),
    # Ch1 Clockwork 15-40s: Gm9 Dm9 Bbmaj7 A7
    (6, 2, ['G3','Bb3','D4','F4','A4'], 'G2'),
    (8, 2, ['D3','F3','A3','C4','E4'], 'D2'),
    (10, 2, ['Bb2','D3','F3','A3'], 'Bb1'),
    (12, 2, ['A2','C#3','E3','G3','B3'], 'A1'),
    (14, 2, ['G3','Bb3','D4','F4','A4'], 'G2'),
    # Ch2 Ocean 40-67.5s: Bbmaj7 Cadd9 Dm9 F Gm7 Asus4
    (16, 2, ['Bb2','D3','F3','A3','C4'], 'Bb1'),
    (18, 2, ['C3','E3','G3','D4'], 'C2'),
    (20, 2, ['D3','F3','A3','C4','E4'], 'D2'),
    (22, 2, ['F2','A2','C3','E3','G3'], 'F2'),
    (24, 1.5, ['G2','Bb2','D3','F3'], 'G2'),
    (25.5, 1.5, ['A2','D3','E3','G3'], 'A1'),
    # Ch3 Black Hole 67.5-95s: Dm(add9) dark -> Bbm(maj7) -> Gm9 -> A7
    (27, 3, ['D3','E3','A3','C#4','F4'], 'D2'),  # Ddim/maj7 tension? keep dark: D F A C# -> change below
]
PROG = PROG[:-1] + [
    (27, 2.5, ['D2','F3','A3','Eb4'], 'D2'),
    (29.5, 2.5, ['Bb2','Db3','F3','A3'], 'Bb1'),
    (32, 2.5, ['G2','Bb2','D3','F3','A3'], 'G2'),
    (34.5, 2.5, ['A2','C#3','E3','Bb3'], 'A1'),
    # Ch4 Galaxy 95-122.5s: Bb C Dm F Gm Asus4 A
    (38, 2, ['Bb2','D3','F3','A3'], 'Bb1'),
    (40, 2, ['C3','E3','G3','D4'], 'C2'),
    (42, 2, ['D3','F3','A3','C4','E4'], 'D2'),
    (44, 2, ['F3','A3','C4','E4'], 'F2'),
    (46, 2, ['G2','Bb2','D3','F3'], 'G2'),
    (48, 1.5, ['A2','D3','E3','A3'], 'A1'),
    (49.5, 0.5, ['A2','C#3','E3','G3'], 'A1'),
    # Ch5 AGI Dawn in D MAJOR 122.5-150s
    (49, 2.5, ['D3','F#3','A3','C#4','E4'], 'D2'),  # 122.5 start adjust below to exact bars
]
# Fix exact bar positions for Ch5 (bar 49 = 122.5s)
PROG = [p for p in PROG if p[0] < 49] + [
    (49, 2.5, ['D3','F#3','A3','C#4','E4'], 'D2'),
    (51.5, 2.5, ['G2','B2','D3','F#3','A3'], 'G2'),
    (54, 2.5, ['B2','D3','F#3','A3'], 'B1'),
    (56.5, 2, ['A2','D3','E3','A3','C#4'], 'A1'),
    (58.5, 1.5, ['D3','F#3','A3','D4','E4'], 'D2'),
]

t0 = time.time()
print('Rendering pads & bass...', flush=True)
for bstart, blen, notes, bass in PROG:
    ts = bstart * BAR
    dur = blen * BAR
    cutoff = 900 if ts < 15 else (1500 if ts < 40 else (2200 if ts < 67.5 else (900 if ts < 95 else 2600)))
    gain = 0.36 if ts < 15 else (0.44 if ts < 67.5 else (0.34 if ts < 95 else 0.52))
    if 122.5 <= ts < 141: gain = 0.62
    pl, pr = pad_chord([midi(n) for n in notes], dur, gain=gain, cutoff=cutoff, attack=1.2 if ts>2 else 0.5)
    i0 = int(ts*SR); n = min(len(pl), N - i0)
    L[i0:i0+n] += pl[:n]; R[i0:i0+n] += pr[:n]
    # bass enters from 10s (soft) and stronger from 40s except black hole drone
    if ts >= 10:
        bvel = 0.45 if ts < 40 else (0.65 if ts < 67.5 else (0.7 if ts < 95 else 0.8))
        if ts >= 140: bvel *= 0.5
        add(L, R, bass_note(midi(bass), dur, bvel), ts, 0.0)

print('Rendering felt piano & marimba arpeggios...', flush=True)
# Piano chord stabs / sparse melody
for bstart, blen, notes, bass in PROG:
    ts = bstart * BAR
    dur = blen * BAR
    mnotes = [midi(n) for n in notes]
    # top melody voice moving slowly
    melody_pool = [mnotes[-1] + 12, mnotes[-2] + 12, mnotes[-1] + 7]
    if ts < 15:
        # sparse cold open notes
        if bstart >= 2.9:
            for k in range(int(blen*4)):
                if rng.random() < 0.45:
                    add(L, R, felt_piano(rng.choice(melody_pool) - 12, 2.8, 0.55), ts + k*BEAT*0.5, rng.uniform(-0.2,0.2))
    else:
        for k in range(int(round(dur / BEAT))):
            if k % 2 == 0 or rng.random() < 0.35:
                m = melody_pool[k % len(melody_pool)] - 12
                add(L, R, felt_piano(m, 2.4, 0.5 if ts < 122.5 else 0.65), ts + k*BEAT, rng.uniform(-0.25, 0.25))
            # low chord root on bar downbeats
            if k % 4 == 0:
                add(L, R, felt_piano(mnotes[0] - 12, 3.2, 0.6), ts + k*BEAT, -0.1)

# Marimba / pluck ostinato patterns
pat = [0, 2, 1, 3, 2, 4, 3, 1]
for step in range(int(150 / (BEAT/2))):
    ts = step * (BEAT / 2)
    if ts < 12.0: continue
    # find chord
    barpos = ts / BAR
    chord = None
    for bs, bl, notes, bass in PROG:
        if bs <= barpos < bs + bl:
            chord = notes
            break
    if not chord: continue
    idx = pat[step % len(pat)] % len(chord)
    m = midi(chord[idx]) + 12
    if 15 <= ts < 40:
        vel = 0.55 + 0.2 * ((step % 4 == 0))
        add(L, R, marimba(m, 1.2, vel), ts, (-0.35 if step % 2 == 0 else 0.35))
    elif 40 <= ts < 67.5:
        # gentler in storm build, skip some 8ths for wave feel
        if step % 2 == 0 or (50 <= ts < 60):
            add(L, R, marimba(m, 1.3, 0.38 if ts < 50 else 0.5), ts, np.sin(step*0.7)*0.4)
    elif 67.5 <= ts < 95:
        # sparse dark crystal bells on quarter notes only
        if step % 4 == 0:
            add(L, R, bell(m - 12, 4.0, 0.42), ts, np.cos(step*0.5)*0.5)
    elif 95 <= ts < 122.5:
        # sparkling 16th galaxy arpeggio every other 8th
        for sub in ([0, BEAT/4] if (96 <= ts < 114 or ts >= 116) else [0]):
            add(L, R, bell(m + 12 if sub>0 else m, 1.8, 0.34 if sub==0 else 0.2), ts + sub, rng.uniform(-0.6, 0.6))
    elif ts >= 122.5 and ts < 143:
        if step % 2 == 0:
            add(L, R, bell(m, 3.5, 0.48), ts, rng.uniform(-0.5, 0.5))

print('Rendering percussion...', flush=True)
for b in range(int(150 / BEAT)):
    ts = b * BEAT
    # soft kick pattern
    if (15 <= ts < 67.5 and not (48 <= ts < 52)) or (95 <= ts < 134):
        if b % 4 in (0, 2) or (95 <= ts < 122.5 and b % 2 == 0):
            add(L, R, kick(0.55 if ts < 95 else 0.7), ts, 0.0)
    if 15 <= ts < 134:
        # offbeat brushed hat
        add(L, R, hat(0.45 if ts >= 95 else 0.32), ts + BEAT*0.5, 0.3)
        if ts >= 95 and b % 2 == 1:
            add(L, R, hat(0.25), ts + BEAT*0.25, -0.3)

# Ignition boom & transitions & risers
impact(0.8)
for tr in [15.0, 40.0, 67.5, 95.0, 122.5, 134.0]:
    riser(tr - 2.2, 2.1, 0.32 if tr != 122.5 else 0.5)
    if tr in (40.0, 67.5, 95.0, 122.5, 134.0):
        impact(tr)

# AGI dawn extra shimmer chord at 134s
for i, n in enumerate(['D4','F#4','A4','C#5','E5','F#5']):
    add(L, R, bell(midi(n), 6.5, 0.42), 134.0 + i*0.12, (i-2.5)*0.2)

print('Convolving stereo hall reverb...', flush=True)
ir_len = int(2.8 * SR)
ir_t = np.arange(ir_len, dtype=np.float32) / SR
ir_l = rng.standard_normal(ir_len).astype(np.float32) * np.exp(-ir_t * 2.4)
ir_r = rng.standard_normal(ir_len).astype(np.float32) * np.exp(-ir_t * 2.4)
sos_ir = signal.butter(2, 4200/(SR/2), btype='low', output='sos')
ir_l = signal.sosfilt(sos_ir, ir_l).astype(np.float32)
ir_r = signal.sosfilt(sos_ir, ir_r).astype(np.float32)
# pre-delay 22ms zeroed
ir_l[:int(0.022*SR)] = 0; ir_r[:int(0.022*SR)] = 0
ir_l /= np.sqrt(np.sum(ir_l**2)); ir_r /= np.sqrt(np.sum(ir_r**2))

wet_l = signal.fftconvolve(L, ir_l, mode='full')[:N].astype(np.float32)
wet_r = signal.fftconvolve(R, ir_r, mode='full')[:N].astype(np.float32)
# cross-feed a touch for stereo glue
mix_l = L + 0.26 * wet_l + 0.05 * wet_r
mix_r = R + 0.26 * wet_r + 0.05 * wet_l

# master fades & soft clip
t_all = np.arange(N, dtype=np.float32) / SR
fade = np.minimum(1.0, t_all / 0.3) * np.minimum(1.0, np.maximum(0.0, (150.0 - t_all) / 8.0))
mix_l = np.tanh(mix_l * 1.05) * fade
mix_r = np.tanh(mix_r * 1.05) * fade
stereo = np.stack([mix_l, mix_r], axis=1)
peak = np.max(np.abs(stereo))
stereo = stereo / max(peak, 1e-6) * 0.89
wav_path = ROOT / 'assets/audio/bgm_raw_synth.wav'
wavfile.write(wav_path, SR, (stereo * 32767).astype(np.int16))

out_mp3 = ROOT / 'assets/audio/bgm.mp3'
subprocess.run([
    '/opt/homebrew/bin/ffmpeg', '-y', '-v', 'error', '-i', str(wav_path),
    '-af', 'loudnorm=I=-14.0:TP=-1.5:LRA=11',
    '-codec:a', 'libmp3lame', '-b:a', '192k', '-ar', '44100', str(out_mp3)
], check=True)
wav_path.unlink(missing_ok=True)
print('Synth BGM written:', out_mp3, 'size:', out_mp3.stat().st_size, 'elapsed:', round(time.time()-t0, 1), 's', flush=True)
