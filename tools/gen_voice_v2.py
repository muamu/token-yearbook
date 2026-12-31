"""V8 narration generator & manifest builder (strictly sequential, resumable, never logs API key).

Single source of truth: data/subtitles.json (12 generic cues, zero personal tracks).
- Default --lang en: ElevenLabs TTS Sarah (eleven_multilingual_v2) -> assets/audio/voice/en/<id>.mp3
- Reserved --lang zh: edge-tts (zh-CN-XiaoxiaoNeural) -> ElevenLabs STS Sarah -> assets/audio/voice/zh/<id>.mp3
- Automatically trims silence, applies gentle atempo if over cue window (margin >= 0.10s),
  loudnorm=I=-16.0:TP=-2.0:LRA=10, encodes 44.1kHz 192kbps libmp3lame.
- Cleans legacy personal_zh/personal_en dirs and stale voice files on full run.
- Rebuilds assets/audio/manifest.json aligned 1:1 with data/subtitles.json & mastered bgm.mp3.
"""
from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import re
import shutil
import subprocess
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ENV_PATH = Path(__file__).resolve().parents[1] / '.env'
SUBTITLES_PATH = ROOT / 'data/subtitles.json'
AUDIO_DIR = ROOT / 'assets/audio'
VOICE_DIR = AUDIO_DIR / 'voice'
CACHE_DIR = Path('/tmp/v2_voice_cache')
CACHE_META = VOICE_DIR / '.cache.json'
LOG_PATH = AUDIO_DIR / 'gen_voice_v2.log'
MANIFEST_PATH = AUDIO_DIR / 'manifest.json'
BGM_PATH = AUDIO_DIR / 'bgm.mp3'

FFMPEG = '/opt/homebrew/bin/ffmpeg'
FFPROBE = '/opt/homebrew/bin/ffprobe'
SARAH_ID = 'EXAVITQu4vr4xnSDxMaL'
MODEL_TTS = 'eleven_multilingual_v2'
MODEL_STS = 'eleven_multilingual_sts_v2'
ZH_SOURCE_VOICE = 'zh-CN-XiaoxiaoNeural'
ZH_SOURCE_RATE = '+18%'
QUOTA_FLOOR = 3000
WINDOW_MARGIN = 0.10
MAX_ATEMPO = 1.25


def log(msg: str) -> None:
    line = f'[{time.strftime("%H:%M:%S")}] {msg}'
    print(line, flush=True)
    LOG_PATH.parent.mkdir(parents=True, exist_ok=True)
    with open(LOG_PATH, 'a', encoding='utf-8') as f:
        f.write(line + '\n')


def load_api_key() -> str:
    env = {}
    for raw in ENV_PATH.read_text(encoding='utf-8').splitlines():
        line = raw.strip()
        if line and not line.startswith('#') and '=' in line:
            k, v = line.split('=', 1)
            env[k.strip()] = v.strip().strip('"').strip("'")
    if 'ELEVENLABS_API_KEY' not in env or not env['ELEVENLABS_API_KEY']:
        raise RuntimeError('Missing ELEVENLABS_API_KEY in .env')
    return env['ELEVENLABS_API_KEY']


def http_json(path: str, key: str) -> dict:
    req = urllib.request.Request('https://api.elevenlabs.io' + path, headers={'xi-api-key': key})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read())


def quota_check(key: str) -> tuple[int, int]:
    sub = http_json('/v1/user/subscription', key)
    used = int(sub.get('character_count', 0))
    lim = int(sub.get('character_limit', 0))
    rem = lim - used
    if rem < QUOTA_FLOOR:
        raise RuntimeError(f'Quota circuit breaker triggered: remaining {rem} chars < {QUOTA_FLOOR}')
    return used, rem


def probe_json(path: Path) -> dict:
    out = subprocess.check_output([
        FFPROBE, '-v', 'error',
        '-show_entries', 'format=duration,bit_rate,size:stream=codec_name,sample_rate,channels',
        '-of', 'json', str(path),
    ]).decode()
    return json.loads(out)


def dur_of(path: Path) -> float:
    return float(subprocess.check_output([
        FFPROBE, '-v', 'error', '-show_entries', 'format=duration',
        '-of', 'default=nw=1:nk=1', str(path),
    ]).decode().strip())


def measure_ebur128(path: Path) -> tuple[float, float, float]:
    r = subprocess.run([
        FFMPEG, '-i', str(path), '-af', 'ebur128=peak=true', '-f', 'null', '-',
    ], capture_output=True, text=True, check=True)
    tail = r.stderr[r.stderr.rfind('Summary:'):]
    mi = re.search(r'I:\s*([-\d.]+)\s*LUFS', tail)
    mp = re.search(r'Peak:\s*([-\d.]+)\s*dBFS', tail)
    ml = re.search(r'LRA:\s*([-\d.]+)\s*LU', tail)
    return float(mi.group(1)), float(mp.group(1)), float(ml.group(1))


def post_bytes(url: str, data: bytes, headers: dict, timeout: int = 120) -> bytes:
    req = urllib.request.Request(url, data=data, headers=headers, method='POST')
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            body = e.read().decode('utf-8', errors='replace')[:300]
            log(f'HTTP {e.code} {body[:140]}')
            if e.code in (401, 402, 403):
                raise RuntimeError(f'HTTP {e.code}: {body}')
            time.sleep(2 * (attempt + 1))
        except Exception as e:
            log(f'Retry {attempt}: {type(e).__name__} {str(e)[:120]}')
            time.sleep(2 * (attempt + 1))
    raise RuntimeError('Request failed after retries')


def multipart(fields: dict, file_field: str, file_bytes: bytes, filename: str) -> tuple[bytes, str]:
    boundary = '----wbv8' + hashlib.md5(str(time.time()).encode()).hexdigest()[:12]
    parts = []
    for k, v in fields.items():
        parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode())
    parts.append(
        f'--{boundary}\r\nContent-Disposition: form-data; name="{file_field}"; '
        f'filename="{filename}"\r\nContent-Type: audio/mpeg\r\n\r\n'.encode()
    )
    parts.append(file_bytes)
    parts.append(b'\r\n')
    parts.append(f'--{boundary}--\r\n'.encode())
    return b''.join(parts), f'multipart/form-data; boundary={boundary}'


def post_tts(text: str, key: str) -> bytes:
    body = json.dumps({
        'text': text,
        'model_id': MODEL_TTS,
        'voice_settings': {
            'stability': 0.65,
            'similarity_boost': 0.82,
            'style': 0.2,
            'use_speaker_boost': True,
        },
    }).encode()
    return post_bytes(
        f'https://api.elevenlabs.io/v1/text-to-speech/{SARAH_ID}?output_format=mp3_44100_128',
        body,
        {'xi-api-key': key, 'Content-Type': 'application/json'},
    )


def post_sts(audio_bytes: bytes, key: str) -> bytes:
    body, ctype = multipart({
        'model_id': MODEL_STS,
        'voice_settings': json.dumps({'stability': 0.68, 'similarity_boost': 0.85, 'style': 0.18}),
    }, 'audio', audio_bytes, 'source.mp3')
    return post_bytes(
        f'https://api.elevenlabs.io/v1/speech-to-speech/{SARAH_ID}?output_format=mp3_44100_128',
        body,
        {'xi-api-key': key, 'Content-Type': ctype},
    )


async def edge_synth(text: str, out_mp3: Path) -> None:
    import edge_tts
    comm = edge_tts.Communicate(text, ZH_SOURCE_VOICE, rate=ZH_SOURCE_RATE)
    await comm.save(str(out_mp3))


def normalize_fit(src_mp3: Path, dst_mp3: Path, max_d: float) -> tuple[float, float]:
    trim = (
        'silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.03,'
        'areverse,silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.08,areverse'
    )
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    tmp_trim = CACHE_DIR / f'trim_v8_{dst_mp3.parent.name}_{dst_mp3.stem}.wav'
    subprocess.run([
        FFMPEG, '-y', '-v', 'error', '-i', str(src_mp3),
        '-af', trim, '-ar', '44100', '-ac', '1', '-c:a', 'pcm_f32le', str(tmp_trim),
    ], check=True)
    td = dur_of(tmp_trim)
    ratio = 1.0
    if td > max_d:
        ratio = min(MAX_ATEMPO, (td / max_d) + 0.01)
    af2 = (f'atempo={ratio:.4f},' if ratio > 1.005 else '') + 'loudnorm=I=-16.0:TP=-2.0:LRA=10'
    dst_mp3.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run([
        FFMPEG, '-y', '-v', 'error', '-i', str(tmp_trim),
        '-af', af2,
        '-ar', '44100', '-codec:a', 'libmp3lame', '-b:a', '192k',
        str(dst_mp3),
    ], check=True)
    tmp_trim.unlink(missing_ok=True)
    return round(dur_of(dst_mp3), 3), round(ratio, 3)


def text_hash(lang: str, txt: str) -> str:
    salt = f'{ZH_SOURCE_VOICE}|{ZH_SOURCE_RATE}|{MODEL_STS}' if lang == 'zh' else MODEL_TTS
    return hashlib.md5(f'{txt}|{SARAH_ID}|{salt}|v8'.encode()).hexdigest()[:12]


def load_cache() -> dict:
    if CACHE_META.exists():
        return json.loads(CACHE_META.read_text(encoding='utf-8'))
    return {}


def save_cache(data: dict) -> None:
    CACHE_META.parent.mkdir(parents=True, exist_ok=True)
    CACHE_META.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def cleanup_legacy(cues: list[dict]) -> list[str]:
    removed: list[str] = []
    valid_ids = {f"{c['id']}.mp3" for c in cues}

    for obsolete_dir in ('personal_zh', 'personal_en'):
        p = VOICE_DIR / obsolete_dir
        if p.exists():
            count = sum(1 for _ in p.rglob('*') if _.is_file())
            shutil.rmtree(p)
            removed.append(f'dir assets/audio/voice/{obsolete_dir}/ ({count} files)')

    en_dir = VOICE_DIR / 'en'
    if en_dir.exists():
        for f in sorted(en_dir.iterdir()):
            if f.is_file() and f.name not in valid_ids:
                f.unlink()
                removed.append(f'assets/audio/voice/en/{f.name}')

    zh_dir = VOICE_DIR / 'zh'
    zh_dir.mkdir(parents=True, exist_ok=True)
    for f in sorted(zh_dir.iterdir()):
        if f.is_file() and f.name.endswith('.mp3'):
            f.unlink()
            removed.append(f'assets/audio/voice/zh/{f.name}')
    gitkeep = zh_dir / '.gitkeep'
    if not gitkeep.exists():
        gitkeep.write_text('', encoding='utf-8')

    return removed


def build_manifest(cues: list[dict]) -> dict:
    existing = json.loads(MANIFEST_PATH.read_text(encoding='utf-8')) if MANIFEST_PATH.exists() else {}
    sfx = dict(existing.get('sfx', {}))

    bgm_info = {}
    if BGM_PATH.exists():
        bp = probe_json(BGM_PATH)
        st = bp['streams'][0]
        fmt = bp['format']
        I, TP, LRA = measure_ebur128(BGM_PATH)
        bgm_info = {
            'primary': 'assets/audio/bgm.mp3',
            'fallback': 'assets/audio/bgm.mp3',
            'source': 'assets/audio/AGI Dawn.m4a',
            'bpm': 107.67,
            'key': 'D major',
            'downbeat': 1.37,
            'duration': round(float(fmt['duration']), 3),
            'sampleRate': int(st['sample_rate']),
            'channels': int(st['channels']),
            'bitrate': int(round(int(fmt['bit_rate']) / 1000.0)),
            'lufs': round(I, 2),
            'truePeak': round(TP, 2),
            'lra': round(LRA, 2),
            'duckWindow': [67.25, 70.47],
            'duckFilter': 'zero-phase 2nd-order Butterworth highpass 380Hz + -7dB (150ms cosine ramp)',
            'primaryPresent': True,
        }

    cues_manifest = []
    for c in cues:
        cid = c['id']
        files = {}
        en_file = VOICE_DIR / 'en' / f'{cid}.mp3'
        if en_file.exists():
            files['en'] = {
                'src': f'assets/audio/voice/en/{cid}.mp3',
                'duration': round(dur_of(en_file), 3),
            }
        zh_file = VOICE_DIR / 'zh' / f'{cid}.mp3'
        if zh_file.exists():
            files['zh'] = {
                'src': f'assets/audio/voice/zh/{cid}.mp3',
                'duration': round(dur_of(zh_file), 3),
            }
        entry = {
            'id': cid,
            'chapter': c['chapter'],
            'start': c['start'],
            'end': c['end'],
            'zh': c['zh'],
            'en': c['en'],
            'generic': c.get('generic', {'zh': c['zh'], 'en': c['en']}),
            'status': c.get('status', 'new'),
            'files': files,
        }
        if 'reuseFrom' in c:
            entry['reuseFrom'] = c['reuseFrom']
        cues_manifest.append(entry)

    tracks = ['en']
    if any('zh' in cm['files'] for cm in cues_manifest):
        tracks.append('zh')

    manifest = {
        'bgm': bgm_info,
        'sfx': sfx,
        'voice': {
            'voice_id': SARAH_ID,
            'voice_name': 'Sarah',
            'enProvider': f'ElevenLabs TTS ({MODEL_TTS} -> Sarah)',
            'zhProvider': f'edge-tts ({ZH_SOURCE_VOICE}) -> ElevenLabs Speech-to-Speech ({MODEL_STS} -> Sarah)',
            'model_id': MODEL_TTS,
            'defaultTrack': 'en',
            'tracks': tracks,
            'reservedTracks': ['zh'],
            'zhSlotPattern': 'assets/audio/voice/zh/{id}.mp3',
            'cues': cues_manifest,
        },
    }
    MANIFEST_PATH.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    return manifest


async def run(args: argparse.Namespace) -> None:
    cues = json.loads(SUBTITLES_PATH.read_text(encoding='utf-8'))
    target_ids = None
    if args.cue:
        target_ids = {item.strip() for raw in args.cue for item in raw.split(',') if item.strip()}

    lang = args.lang
    cache = load_cache()
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    selected = [c for c in cues if (target_ids is None or c['id'] in target_ids)]
    if not selected:
        raise RuntimeError(f'No matching cues for filter: {target_ids}')

    todo = []
    for c in selected:
        cid = c['id']
        tts_text = (c.get('ttsZh') or c['zh']) if lang == 'zh' else (c.get('ttsEn') or c['en'])
        h = text_hash(lang, tts_text)
        out_mp3 = VOICE_DIR / lang / f'{cid}.mp3'
        ckey = f'{lang}/{cid}'
        meta = cache.get(ckey, {})
        window = round(c['end'] - c['start'], 3)
        max_d = round(window - WINDOW_MARGIN, 3)
        cached_ok = (not args.force) and out_mp3.exists() and meta.get('hash') == h
        if cached_ok:
            d = dur_of(out_mp3)
            log(f'SKIP cached {ckey} dur={d:.3f}s window={window:.3f}s (margin={window - d:.3f}s)')
        else:
            todo.append((c, tts_text, h, out_mp3, ckey, window, max_d))

    if args.dry_run:
        log(f'DRY-RUN lang={lang}: total={len(selected)}, to_generate={len(todo)}')
        for c, tts_text, h, out_mp3, ckey, window, max_d in todo:
            log(f'  PLAN {ckey} window={window:.3f}s max={max_d:.3f}s hash={h} text="{tts_text}"')
        return

    key = load_api_key()
    used, rem = quota_check(key)
    log(f'Start V8 voice generation lang={lang}. Quota used={used}, remaining={rem}, todo={len(todo)}')

    for c, tts_text, h, out_mp3, ckey, window, max_d in todo:
        raw_cached = CACHE_DIR / f'v8_{lang}_{c["id"]}_{h}.mp3'
        if not raw_cached.exists():
            if lang == 'zh':
                edge_raw = CACHE_DIR / f'v8_edge_{c["id"]}_{h}.mp3'
                if not edge_raw.exists():
                    await edge_synth(tts_text, edge_raw)
                    await asyncio.sleep(0.3)
                audio_bytes = post_sts(edge_raw.read_bytes(), key)
            else:
                audio_bytes = post_tts(tts_text, key)
            raw_cached.write_bytes(audio_bytes)
            time.sleep(0.25)
        d, ratio = normalize_fit(raw_cached, out_mp3, max_d)
        cache[ckey] = {
            'hash': h,
            'text': tts_text,
            'duration': d,
            'atempo': ratio,
            'updatedAt': time.strftime('%Y-%m-%d %H:%M:%S'),
        }
        save_cache(cache)
        log(f'DONE {ckey} dur={d:.3f}s window={window:.3f}s (margin={window - d:.3f}s) atempo={ratio}')
        if d >= window:
            log(f'WARNING {ckey} dur={d:.3f}s >= window={window:.3f}s!')

    if not args.skip_clean and target_ids is None and lang == 'en':
        removed = cleanup_legacy(cues)
        if removed:
            log('Cleaned legacy files: ' + '; '.join(removed))

    build_manifest(cues)
    used, rem = quota_check(key)
    log(f'ALL DONE lang={lang}. Quota used={used}, remaining={rem}')


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description='V8 narration generator (reads data/subtitles.json)')
    p.add_argument('--lang', choices=['en', 'zh'], default='en')
    p.add_argument('--cue', action='append', help='Cue ID(s) to generate (comma-separated or repeatable)')
    p.add_argument('--force', action='store_true', help='Force regenerate even if hash matches')
    p.add_argument('--dry-run', action='store_true', help='Check plan without calling API or modifying files')
    p.add_argument('--skip-clean', action='store_true', help='Skip cleaning legacy directories/files')
    return p.parse_args()


if __name__ == '__main__':
    asyncio.run(run(parse_args()))
