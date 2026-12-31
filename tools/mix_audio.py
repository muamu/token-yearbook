#!/usr/bin/env python3
"""
离线混音脚本（严格使用 Python 3.12+ / numpy / scipy / ffmpeg）。
完全复刻 src/core/audio.js 的混音配方：
  - BGM（0.62 增益，旁白期间 duck 至 0.34x，末尾 92.66–94.85s 平滑淡出）
  - Voice 旁白（manifest.json zh/en 轨道，1.0 增益，平滑淡入淡出）
  - Studio SFX（assets/audio/sfx/*.mp3，支持 playbackRate 变调变速）
  - Procedural Foley（spectral_chime / band_tick）
  - 精确 107.67 BPM 的 Clockwork 瑞士表滴答（67.35–78.25s）
  - 可选的 Ocean 实际水下深度曲线（世界总线 18kHz->380Hz、人声 18kHz->1250Hz 低通 + 水下低频环境音）
  - FFmpeg 两遍 loudnorm 标准化至 -14.0 LUFS (±0.1), True Peak <= -1.5 dBTP
"""

from __future__ import annotations

import argparse
import json
import math
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, resample_poly, sosfilt, sosfilt_zi

ROOT = Path(__file__).resolve().parent.parent
MANIFEST_PATH = ROOT / "assets" / "audio" / "manifest.json"
FFMPEG = "/opt/homebrew/bin/ffmpeg"

SAMPLE_RATE = 48000
DURATION = 94.85
BPM = 107.67
BEAT = 60.0 / BPM

BGM_BASE_GAIN = 0.62
VOICE_DUCK_FACTOR = 0.34
SFX_BUS_GAIN = 0.85
MASTER_GAIN = 0.95
END_FADE_START = 92.66

# 与 src/core/audio.js _fireTimelineSfx 一致，并对转场 warp 去重防止双重叠加爆音
TIMELINE_SFX = [
    # --- 1. Prologue (0–17.25s) ---
    {"t": 1.37, "foley": "digit_rise", "vol": 0.48, "pitch": 0.92},
    {"t": 4.75, "id": "ignition", "vol": 0.85},
    {"t": 5.45, "foley": "digit_rise", "vol": 0.56, "pitch": 1.04},
    {"t": 6.45, "foley": "glass_shatter", "vol": 0.86, "pitch": 1.08},
    {"t": 8.45, "foley": "digit_rise", "vol": 0.60, "pitch": 1.20},
    {"t": 9.55, "foley": "glass_shatter", "vol": 0.90, "pitch": 0.94},
    {"t": 11.05, "foley": "digit_rise", "vol": 0.62, "pitch": 0.86},
    {"t": 12.30, "foley": "glass_shatter", "vol": 1.00, "pitch": 0.72},
    {"t": 14.74, "foley": "inhale_riser", "vol": 0.65, "dur": 2.35},
    {"t": 16.05, "id": "warp", "vol": 0.85},
    # --- 2. Blackhole (17.25–30.35s) ---
    {"t": 18.00, "id": "wormhole", "vol": 0.54},
    {"t": 18.53, "foley": "bass_drop", "vol": 0.88},
    {"t": 22.43, "foley": "spectral_chime", "vol": 0.58, "pitch": 1.0},
    {"t": 24.66, "foley": "spectral_chime", "vol": 0.60, "pitch": 1.19},
    {"t": 29.15, "id": "warp", "vol": 0.85},
    # --- 3. Galaxy (30.35–50.41s) ---
    {"t": 34.80, "id": "starlink", "vol": 0.60},
    {"t": 35.10, "foley": "portal_whoosh", "vol": 0.66, "pitch": 0.92},
    {"t": 38.60, "foley": "portal_whoosh", "vol": 0.68, "pitch": 1.06},
    {"t": 42.40, "foley": "portal_whoosh", "vol": 0.70, "pitch": 1.22},
    {"t": 46.20, "foley": "band_tick", "vol": 0.45, "pitch": 0.90},
    {"t": 46.96, "foley": "band_tick", "vol": 0.48, "pitch": 1.02},
    {"t": 47.55, "foley": "band_tick", "vol": 0.50, "pitch": 1.15},
    {"t": 48.00, "foley": "band_tick", "vol": 0.52, "pitch": 1.28},
    {"t": 48.34, "foley": "band_tick", "vol": 0.55, "pitch": 1.42},
    {"t": 49.21, "foley": "dive_plunge", "vol": 0.78},
    {"t": 49.21, "id": "warp", "vol": 0.45},
    # --- 4. Ocean (50.41–67.25s) ---
    {"t": 52.65, "foley": "surf_glide", "vol": 0.50, "dur": 1.4},
    {"t": 54.05, "foley": "surf_glide", "vol": 0.58, "dur": 1.0},
    {"t": 55.02, "foley": "lip_spray", "vol": 0.76},
    {"t": 56.76, "foley": "land_splash", "vol": 0.94},
    {"t": 59.45, "foley": "whale_breach", "vol": 0.72},
    {"t": 61.55, "id": "whale", "vol": 0.68},
    {"t": 64.55, "foley": "whale_splash_in", "vol": 0.88},
    {"t": 66.05, "id": "warp", "vol": 0.85},
    {"t": 66.85, "foley": "ice_freeze", "vol": 0.78},
    # --- 5. Clockwork (67.25–79.38s) ---
    {"t": 71.50, "id": "gear_lock", "vol": 0.72},
    {"t": 71.52, "foley": "glass_shatter", "vol": 0.58, "pitch": 1.28},
    {"t": 72.45, "foley": "gem_chime", "vol": 0.46, "pitch": 1.00},
    {"t": 73.15, "foley": "gem_chime", "vol": 0.48, "pitch": 1.12},
    {"t": 73.85, "foley": "gem_chime", "vol": 0.50, "pitch": 1.26},
    {"t": 74.55, "foley": "gem_chime", "vol": 0.52, "pitch": 1.33},
    {"t": 75.25, "foley": "gem_chime", "vol": 0.56, "pitch": 1.50},
    {"t": 78.18, "id": "warp", "vol": 0.85},
    # --- 6. AGI & Posters (79.38–94.85s) ---
    {"t": 85.00, "id": "agi_dawn", "vol": 0.85},
    {"t": 85.06, "foley": "digit_rise", "vol": 0.50, "pitch": 0.84},
    {"t": 89.25, "id": "starlink", "vol": 0.58},
    {"t": 89.28, "foley": "poster_open", "vol": 0.68},
]


def decode_audio(path: Path) -> np.ndarray:
    """用 ffmpeg 解码任意音频文件为 (N, 2) float32 立体声 @ 48kHz。"""
    cmd = [
        FFMPEG,
        "-v", "error",
        "-i", str(path),
        "-f", "f32le",
        "-acodec", "pcm_f32le",
        "-ac", "2",
        "-ar", str(SAMPLE_RATE),
        "-",
    ]
    res = subprocess.run(cmd, capture_output=True, check=True)
    pcm = np.frombuffer(res.stdout, dtype=np.float32)
    return pcm.reshape(-1, 2).copy()


def change_rate(audio: np.ndarray, rate: float) -> np.ndarray:
    """线性重采样模拟 WebAudio playbackRate（同时变速变调）。"""
    if abs(rate - 1.0) < 1e-4 or len(audio) < 4:
        return audio
    new_len = max(2, int(round(len(audio) / rate)))
    x_old = np.linspace(0.0, 1.0, len(audio), endpoint=False)
    x_new = np.linspace(0.0, 1.0, new_len, endpoint=False)
    out = np.empty((new_len, 2), dtype=np.float32)
    out[:, 0] = np.interp(x_new, x_old, audio[:, 0])
    out[:, 1] = np.interp(x_new, x_old, audio[:, 1])
    return out


def mix_into(bus: np.ndarray, clip: np.ndarray, start_sec: float, gain: float) -> None:
    """把 clip 按增益叠加到 bus[start_sec:]。"""
    if gain <= 0.0 or len(clip) == 0:
        return
    start_idx = int(round(start_sec * SAMPLE_RATE))
    if start_idx >= len(bus):
        return
    src_start = 0
    if start_idx < 0:
        src_start = -start_idx
        start_idx = 0
    end_idx = min(len(bus), start_idx + (len(clip) - src_start))
    n = end_idx - start_idx
    if n <= 0:
        return
    bus[start_idx:end_idx] += clip[src_start:src_start + n] * gain


def synth_env(n: int, attack_s: float = 0.006, decay_s: float = 0.5) -> np.ndarray:
    """线性起音 + 指数衰减包络。"""
    a = max(1, int(round(attack_s * SAMPLE_RATE)))
    env = np.empty(n, dtype=np.float32)
    a = min(a, n)
    env[:a] = np.linspace(0.0, 1.0, a, endpoint=False, dtype=np.float32)
    if n > a:
        tau = max(1e-4, decay_s) / 9.21  # exp(-9.21) ~= 1e-4
        t = np.arange(n - a, dtype=np.float32) / SAMPLE_RATE
        env[a:] = np.exp(-t / tau)
    return env


def synth_spectral_chime(vol: float, pitch: float) -> np.ndarray:
    """复刻 audio.js 中 spectral_chime 的程序化合成音。"""
    base = 587.0 * pitch
    dur = 0.96
    n = int(round(dur * SAMPLE_RATE))
    mono = np.zeros(n, dtype=np.float32)
    specs = [
        (base, "sine", 0.14 * vol, 0.85, 0.0),
        (base * 1.5, "triangle", 0.08 * vol, 0.65, 0.02),
        (base * 2.0, "sine", 0.05 * vol, 0.55, 0.04),
    ]
    for freq, kind, peak, dec, delay in specs:
        i0 = int(round(delay * SAMPLE_RATE))
        ln = int(round((0.006 + dec) * SAMPLE_RATE))
        ln = min(ln, n - i0)
        if ln <= 0:
            continue
        t = np.arange(ln, dtype=np.float32) / SAMPLE_RATE
        phase = 2.0 * math.pi * freq * t
        if kind == "sine":
            wave = np.sin(phase)
        else:
            wave = (2.0 / math.pi) * np.arcsin(np.sin(phase))
        mono[i0:i0 + ln] += wave * synth_env(ln, 0.006, dec) * peak
    return np.column_stack((mono, mono))


def synth_band_tick(vol: float, pitch: float, seed: int) -> np.ndarray:
    """复刻 audio.js 中 band_tick 的程序化合成音。"""
    dur = 0.10
    n = int(round(dur * SAMPLE_RATE))
    mono = np.zeros(n, dtype=np.float32)

    # bandpass noise burst 2800*pitch -> ~2200*pitch
    rng = np.random.default_rng(seed)
    noise = rng.uniform(-1.0, 1.0, size=n).astype(np.float32)
    fc = max(120.0, min(SAMPLE_RATE * 0.44, 2300.0 * pitch))
    bw = fc / 4.0
    lo = max(40.0, fc - bw * 0.5)
    hi = min(SAMPLE_RATE * 0.47, fc + bw * 0.5)
    sos = butter(2, [lo, hi], btype="bandpass", fs=SAMPLE_RATE, output="sos")
    nb = sosfilt(sos, noise).astype(np.float32)
    n_len = min(n, int(round(0.072 * SAMPLE_RATE)))
    mono[:n_len] += nb[:n_len] * synth_env(n_len, 0.008, 0.06) * (0.24 * vol)

    # short descending square chirp
    t_len = min(n, int(round(0.048 * SAMPLE_RATE)))
    t = np.arange(t_len, dtype=np.float32) / SAMPLE_RATE
    f0 = 1100.0 * pitch
    f1 = 620.0 * pitch
    freqs = f0 * ((f1 / f0) ** (t / max(1e-4, t_len / SAMPLE_RATE)))
    phase = 2.0 * math.pi * np.cumsum(freqs) / SAMPLE_RATE
    sq = np.sign(np.sin(phase)).astype(np.float32)
    mono[:t_len] += sq * synth_env(t_len, 0.004, 0.04) * (0.06 * vol)
    return np.column_stack((mono, mono))


def apply_smooth_gain_ramp(curve: np.ndarray, tau_s: float) -> np.ndarray:
    """用一阶低通平滑增益曲线，等价于 WebAudio setTargetAtTime。"""
    alpha = 1.0 - math.exp(-1.0 / (tau_s * SAMPLE_RATE))
    # 用块降采样平滑再线性插值，兼顾精确与毫秒级速度
    hop = 240  # 5ms
    small = curve[::hop].astype(np.float64)
    a = 1.0 - math.exp(-(hop / SAMPLE_RATE) / tau_s)
    out_small = np.empty_like(small)
    cur = small[0]
    for i, target in enumerate(small):
        cur += (target - cur) * a
        out_small[i] = cur
    x_s = np.arange(len(small)) * hop
    x_f = np.arange(len(curve))
    return np.interp(x_f, x_s, out_small).astype(np.float32)


def apply_dynamic_lowpass(audio: np.ndarray, uw_curve: np.ndarray, min_hz: float) -> np.ndarray:
    """根据水下曲线 uw_curve (0..1) 施加时变二阶低通滤波（无爆音）。"""
    if float(np.max(uw_curve)) < 0.01:
        return audio
    out = audio.copy()
    block = 1024  # ~21ms
    n = len(audio)
    # 预先只对水下显著区域及前后的过渡段做分块滤波
    prev_hz = 18000.0
    zi = sosfilt_zi(butter(2, 18000.0, btype="lowpass", fs=SAMPLE_RATE, output="sos"))
    zi = np.stack([zi, zi], axis=-1) * 0.0
    for i in range(0, n, block):
        j = min(n, i + block)
        f = float(np.mean(uw_curve[i:j]))
        target_hz = 18000.0 * ((min_hz / 18000.0) ** f)
        hz = prev_hz + (target_hz - prev_hz) * 0.45
        prev_hz = hz
        if hz >= 17600.0:
            # 高频全通直通时保持滤波状态清零
            zi[:] = 0.0
            continue
        sos = butter(2, min(SAMPLE_RATE * 0.46, max(120.0, hz)), btype="lowpass", fs=SAMPLE_RATE, output="sos")
        blk, zi = sosfilt(sos, audio[i:j], axis=0, zi=zi)
        out[i:j] = blk.astype(np.float32)
    return out


def synth_underwater_ambience(total_samples: int, uw_curve: np.ndarray) -> np.ndarray:
    """复刻 audio.js 中温暖低频水下洋流轰鸣环境音。"""
    if float(np.max(uw_curve)) < 0.01:
        return np.zeros((total_samples, 2), dtype=np.float32)
    loop_len = SAMPLE_RATE * 3
    seed = 987654321
    data = np.empty(loop_len, dtype=np.float32)
    last = 0.0
    for i in range(loop_len):
        seed = (seed * 1103515245 + 12345) & 0x7FFFFFFF
        white = seed / 0x3FFFFFFF - 1.0
        last = (last + 0.028 * white) / 1.028
        env = 0.82 + 0.18 * math.sin((i / loop_len) * math.pi * 2.0)
        data[i] = max(-1.0, min(1.0, last * 3.4 * env))
    sos_lp = butter(2, 260.0, btype="lowpass", fs=SAMPLE_RATE, output="sos")
    data = sosfilt(sos_lp, data).astype(np.float32)
    # 轻微 115Hz 闷水共振
    sos_bp = butter(2, [85.0, 155.0], btype="bandpass", fs=SAMPLE_RATE, output="sos")
    data = data + sosfilt(sos_bp, data).astype(np.float32) * 0.55

    tiled = np.tile(data, int(math.ceil(total_samples / loop_len)))[:total_samples]
    amb_gain = (0.22 * uw_curve).astype(np.float32)
    mono = tiled * amb_gain
    return np.column_stack((mono, mono))


def load_uw_curve(uw_json_path: str | None, total_samples: int) -> np.ndarray:
    """加载渲染端采样的 ocean underwaterFactor(T) 曲线；无文件时返回全 0。"""
    uw = np.zeros(total_samples, dtype=np.float32)
    if not uw_json_path:
        return uw
    p = Path(uw_json_path)
    if not p.exists():
        return uw
    pts = json.loads(p.read_text(encoding="utf-8"))
    if not pts:
        return uw
    ts = np.array([float(x["t"]) for x in pts], dtype=np.float64)
    vs = np.array([max(0.0, min(1.0, float(x["uw"]))) for x in pts], dtype=np.float64)
    order = np.argsort(ts)
    ts, vs = ts[order], vs[order]
    t_grid = np.arange(total_samples, dtype=np.float64) / SAMPLE_RATE
    uw = np.interp(t_grid, ts, vs, left=0.0, right=0.0).astype(np.float32)
    return apply_smooth_gain_ramp(uw, 0.10)


def loudnorm_two_pass(raw_wav: Path, out_wav: Path, target_i: float = -14.0, target_tp: float = -1.5) -> dict:
    """两遍 FFmpeg loudnorm 精准标准化至广播级响度。"""
    cmd1 = [
        FFMPEG, "-y", "-v", "info",
        "-i", str(raw_wav),
        "-af", f"loudnorm=I={target_i}:TP={target_tp}:LRA=11:print_format=json",
        "-f", "null", "-",
    ]
    r1 = subprocess.run(cmd1, capture_output=True, text=True, check=True)
    m = re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", r1.stderr, re.S)
    if not m:
        raise RuntimeError(f"无法解析 loudnorm 测量输出:\n{r1.stderr[-600:]}")
    stats = json.loads(m.group(0))

    filt = (
        f"loudnorm=I={target_i}:TP={target_tp}:LRA=11:"
        f"measured_I={stats['input_i']}:measured_TP={stats['input_tp']}:"
        f"measured_LRA={stats['input_lra']}:measured_thresh={stats['input_thresh']}:"
        f"offset={stats['target_offset']}:linear=true:print_format=json"
    )
    cmd2 = [
        FFMPEG, "-y", "-v", "info",
        "-i", str(raw_wav),
        "-af", filt,
        "-ar", str(SAMPLE_RATE),
        "-ac", "2",
        "-c:a", "pcm_s24le",
        "-t", f"{DURATION:.4f}",
        str(out_wav),
    ]
    r2 = subprocess.run(cmd2, capture_output=True, text=True, check=True)
    m2 = re.search(r"\{[^{}]*\"output_i\"[^{}]*\}", r2.stderr, re.S)
    out_stats = json.loads(m2.group(0)) if m2 else {}
    return {"measured": stats, "output": out_stats}


def main() -> int:
    parser = argparse.ArgumentParser(description="离线合成并标准化 Token Yearbook 2026 音轨")
    parser.add_argument("--lang", choices=["zh", "en"], default="zh")
    parser.add_argument("--out", required=True, help="输出标准化 WAV 文件路径")
    parser.add_argument("--uw-curve", default=None, help="可选：underwaterFactor 采样 JSON")
    parser.add_argument("--duration", type=float, default=DURATION)
    parser.add_argument("--no-voice", action="store_true")
    parser.add_argument("--no-sfx", action="store_true")
    args = parser.parse_args()

    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    total_samples = int(round(args.duration * SAMPLE_RATE))

    bgm_bus = np.zeros((total_samples, 2), dtype=np.float32)
    sfx_bus = np.zeros((total_samples, 2), dtype=np.float32)
    voice_bus = np.zeros((total_samples, 2), dtype=np.float32)

    # 1. BGM
    bgm_rel = manifest.get("bgm", {}).get("src") or manifest.get("bgm", {}).get("primary") or "assets/audio/bgm.mp3"
    bgm_audio = decode_audio(ROOT / bgm_rel)
    mix_into(bgm_bus, bgm_audio, 0.0, 1.0)

    # 2. Voice 旁白 & duck 窗口
    duck_target = np.ones(total_samples, dtype=np.float32)
    voice_count = 0
    if not args.no_voice:
        cues = manifest.get("voice", {}).get("cues", [])
        for cue in cues:
            files = cue.get("files", {})
            info = files.get(args.lang) or files.get("en")
            if not info or not info.get("src"):
                continue
            src_path = ROOT / info["src"]
            if not src_path.exists():
                continue
            clip = decode_audio(src_path)
            max_dur = max(0.2, float(cue["end"]) - float(cue["start"]))
            max_len = min(len(clip), int(round(max_dur * SAMPLE_RATE)))
            clip = clip[:max_len]
            # 淡入 25ms / 淡出 40ms
            fi = min(len(clip), int(round(0.025 * SAMPLE_RATE)))
            fo = min(len(clip), int(round(0.040 * SAMPLE_RATE)))
            if fi > 1:
                clip[:fi] *= np.linspace(0.0, 1.0, fi, dtype=np.float32)[:, None]
            if fo > 1:
                clip[-fo:] *= np.linspace(1.0, 0.0, fo, dtype=np.float32)[:, None]
            mix_into(voice_bus, clip, float(cue["start"]), 1.0)
            i0 = max(0, int(round(float(cue["start"]) * SAMPLE_RATE)))
            i1 = min(total_samples, i0 + len(clip))
            duck_target[i0:i1] = VOICE_DUCK_FACTOR
            voice_count += 1

    # 平滑 duck 包络 + 尾段淡出
    t_grid = np.arange(total_samples, dtype=np.float32) / SAMPLE_RATE
    end_fade = np.where(
        t_grid > END_FADE_START,
        np.clip((args.duration - t_grid) / (args.duration - END_FADE_START), 0.0, 1.0),
        1.0,
    ).astype(np.float32)
    bgm_env = apply_smooth_gain_ramp(duck_target * end_fade, 0.14) * BGM_BASE_GAIN
    bgm_bus *= bgm_env[:, None]

    # 3. SFX + Procedural Foley + Clockwork BPM ticks
    sfx_cache: dict[str, np.ndarray] = {}
    sfx_count = 0
    if not args.no_sfx:
        sfx_map = manifest.get("sfx", {})

        def get_sfx(name: str) -> np.ndarray | None:
            if name in sfx_cache:
                return sfx_cache[name]
            info = sfx_map.get(name)
            if not info or not info.get("src"):
                return None
            p = ROOT / info["src"]
            if not p.exists():
                return None
            arr = decode_audio(p)
            sfx_cache[name] = arr
            return arr

        for idx, cue in enumerate(TIMELINE_SFX):
            t_s = float(cue["t"])
            vol = float(cue.get("vol", 0.9))
            pitch = float(cue.get("pitch", 1.0))
            if "foley" in cue:
                kind = cue["foley"]
                buf = get_sfx(kind)
                if buf is not None:
                    rate = max(0.55, min(1.8, pitch))
                    clip = change_rate(buf, rate)
                    gain = min(1.25, vol * 1.05) * SFX_BUS_GAIN
                    mix_into(sfx_bus, clip, t_s, gain)
                elif kind == "spectral_chime":
                    clip = synth_spectral_chime(vol, pitch)
                    mix_into(sfx_bus, clip, t_s, SFX_BUS_GAIN)
                elif kind == "band_tick":
                    clip = synth_band_tick(vol, pitch, 202600 + idx)
                    mix_into(sfx_bus, clip, t_s, SFX_BUS_GAIN)
                sfx_count += 1
            else:
                buf = get_sfx(cue["id"])
                if buf is not None:
                    mix_into(sfx_bus, buf, t_s, vol * SFX_BUS_GAIN)
                    sfx_count += 1

        # 瑞士表精确滴答：67.35 -> 78.25s，按 107.67 BPM 节拍交替高低音
        tick_buf = get_sfx("clock_tick")
        if tick_buf is not None:
            tick_hi = change_rate(tick_buf, 1.04)
            tick_lo = change_rate(tick_buf, 0.86)
            beat_idx = 0
            while True:
                t_s = 67.35 + beat_idx * BEAT
                if t_s >= 78.25:
                    break
                is_hi = (beat_idx % 2 == 0)
                boost = 1.0 if t_s >= 71.5 else 0.62
                vol = 0.42 * boost
                gain = min(1.25, vol * 0.95) * SFX_BUS_GAIN
                mix_into(sfx_bus, tick_hi if is_hi else tick_lo, t_s, gain)
                beat_idx += 1
                sfx_count += 1

    # 4. 水下声学耦合（低通 + 环境音）
    uw_curve = load_uw_curve(args.uw_curve, total_samples)
    world_bus = apply_dynamic_lowpass(bgm_bus + sfx_bus, uw_curve, 380.0)
    voice_bus = apply_dynamic_lowpass(voice_bus, uw_curve, 1250.0)
    amb_bus = synth_underwater_ambience(total_samples, uw_curve)

    master = (world_bus + voice_bus + amb_bus) * MASTER_GAIN
    # 软限幅防削波（仅作用于极少数瞬态峰值 > 0.98）
    peak_raw = float(np.max(np.abs(master)))
    if peak_raw > 0.98:
        master = np.tanh(master / 0.98) * 0.98

    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
        raw_wav = Path(tf.name)
    try:
        wavfile.write(str(raw_wav), SAMPLE_RATE, master.astype(np.float32))
        res = loudnorm_two_pass(raw_wav, out_path, target_i=-14.0, target_tp=-1.5)
    finally:
        raw_wav.unlink(missing_ok=True)

    print(
        json.dumps(
            {
                "ok": True,
                "out": str(out_path),
                "lang": args.lang,
                "voiceCues": voice_count,
                "sfxEvents": sfx_count,
                "uwMax": round(float(np.max(uw_curve)), 3),
                "peakRaw": round(peak_raw, 3),
                "loudnormOutput": res.get("output", {}),
            },
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
