"""Generate ElevenLabs SFX (eleven_text_to_sound_v3) and bilingual voiceover (eleven_multilingual_v2).
Sequential requests only (1 worker). Never logs or writes API key.
Writes normalized MP3s + assets/audio/manifest.json.
"""
import json, subprocess, time, urllib.request, urllib.error
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
AUDIO = ROOT / 'assets/audio'
FFMPEG = '/opt/homebrew/bin/ffmpeg'
FFPROBE = '/opt/homebrew/bin/ffprobe'
VOICE_ID = 'JBFqnCBsd6RMkjVDRZzb'  # George — Warm Storyteller
TTS_MODEL = 'eleven_multilingual_v2'

env = {}
ENV_PATH = Path(__file__).resolve().parents[1] / '.env'
if not ENV_PATH.exists():
    raise SystemExit('缺少仓库根目录 .env（需包含 ELEVENLABS_API_KEY），本文件不会随仓库分发。')
for line in ENV_PATH.read_text(encoding='utf-8').splitlines():
    line = line.strip()
    if line and not line.startswith('#') and '=' in line:
        k, v = line.split('=', 1)
        env[k.strip()] = v.strip().strip('"').strip("'")
key = env['ELEVENLABS_API_KEY']

def post(url, payload, timeout=120):
    req = urllib.request.Request(url, data=json.dumps(payload).encode(), headers={'xi-api-key': key, 'Content-Type': 'application/json'}, method='POST')
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            body = e.read().decode('utf-8', errors='replace')[:400]
            print('HTTP', e.code, body[:200], flush=True)
            if e.code in (401, 402, 403, 404, 422):
                raise RuntimeError(f'HTTP {e.code}: {body}')
            time.sleep(2 * (attempt + 1))
        except Exception as e:
            print('Retry', attempt, type(e).__name__, str(e)[:120], flush=True)
            time.sleep(2 * (attempt + 1))
    raise RuntimeError('request failed after retries')

def dur_of(path):
    out = subprocess.check_output([FFPROBE, '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', str(path)])
    return float(out.decode().strip())

# 1. SFX with eleven_text_to_sound_v3
SFX = [
    ('ignition', 0.8, 2.8, 'Deep cinematic sub-bass ignition boom at impact, electric arc crackle and metallic burst, punchy low end, clean decay, no music, no melody'),
    ('warp', None, 2.2, 'Hyperspace dimensional tunnel warp whoosh, space folding suction accelerating into high speed cosmic rush, clean cinematic sound design, no music'),
    ('gear_lock', None, 1.4, 'Precision brass clockwork gear clunk locking into place with a bright crystalline bell ping, mechanical, dry, crisp'),
    ('whale', None, 4.0, 'Majestic deep whale song resonance with ethereal harmonic overtones rising over an ocean splash swell, cinematic, no music'),
    ('wormhole', None, 2.6, 'Gravitational lens lock shimmer followed by deep gravity implosion and wormhole suction rush, sci-fi cinematic, no music'),
    ('starlink', None, 2.2, 'Three ascending celestial crystal chimes followed by a warm luminous quantum gate bloom, pure harmonic bells, no vocals'),
    ('agi_dawn', None, 5.0, 'Transcendent awakening shimmer, warm luminous harmonic swell rising from deep sub drone into clear radiant dawn bells, cinematic, instrumental only'),
    ('tick', None, 0.6, 'Subtle short glassy mechanical UI click tick, dry, ultra crisp, no reverb tail, no music'),
]
(AUDIO / 'sfx').mkdir(parents=True, exist_ok=True)
sfx_manifest = {}
for name, cue_t, dur, prompt in SFX:
    rawp = AUDIO / 'sfx' / f'{name}_raw.mp3'
    outp = AUDIO / 'sfx' / f'{name}.mp3'
    if not outp.exists():
        print('SFX generating:', name, flush=True)
        data = post('https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_192', {
            'text': prompt, 'model_id': 'eleven_text_to_sound_v3', 'duration_seconds': dur, 'prompt_influence': 0.55,
        })
        rawp.write_bytes(data)
        subprocess.run([FFMPEG, '-y', '-v', 'error', '-i', str(rawp), '-af', 'loudnorm=I=-18:TP=-2.0:LRA=12', '-codec:a', 'libmp3lame', '-b:a', '192k', str(outp)], check=True)
        rawp.unlink(missing_ok=True)
    sfx_manifest[name] = {'src': f'assets/audio/sfx/{name}.mp3', 'duration': round(dur_of(outp), 3), 'cueTime': cue_t, 'model_id': 'eleven_text_to_sound_v3'}

# 2. Voiceover zh + en per cue
script = json.loads((ROOT / 'tools/narration_script.json').read_text())
for lang in ['zh', 'en']:
    (AUDIO / 'voice' / lang).mkdir(parents=True, exist_ok=True)

cues_out = []
for seg in script:
    item = {'id': seg['id'], 'start': seg['start'], 'end': seg['end'], 'zh': seg['zh'], 'en': seg['en'], 'files': {}}
    for lang in ['zh', 'en']:
        outp = AUDIO / 'voice' / lang / f"{seg['id']}.mp3"
        rawp = AUDIO / 'voice' / lang / f"{seg['id']}_raw.mp3"
        text = seg.get(f'{lang}_tts') or seg[lang]
        max_d = seg['end'] - seg['start'] - 0.12
        if not outp.exists():
            print(f'TTS {lang} {seg["id"]}', flush=True)
            data = post(f'https://api.elevenlabs.io/v1/text-to-speech/{VOICE_ID}?output_format=mp3_44100_128', {
                'text': text,
                'model_id': TTS_MODEL,
                'voice_settings': {'stability': 0.52, 'similarity_boost': 0.82, 'style': 0.28, 'use_speaker_boost': True},
            })
            rawp.write_bytes(data)
            raw_d = dur_of(rawp)
            atempo = max(1.0, min(1.18, raw_d / max_d))
            af = (
                'silenceremove=start_periods=1:start_threshold=-48dB:start_silence=0.03,'
                'areverse,silenceremove=start_periods=1:start_threshold=-48dB:start_silence=0.12,areverse,'
            )
            if atempo > 1.005:
                af += f'atempo={atempo:.4f},'
            af += 'loudnorm=I=-16.0:TP=-2.0:LRA=10'
            subprocess.run([FFMPEG, '-y', '-v', 'error', '-i', str(rawp), '-af', af, '-codec:a', 'libmp3lame', '-b:a', '128k', str(outp)], check=True)
            rawp.unlink(missing_ok=True)
        d = dur_of(outp)
        item['files'][lang] = {'src': f'assets/audio/voice/{lang}/{seg["id"]}.mp3', 'duration': round(d, 3)}
        print(f'  -> {lang} {seg["id"]} dur={d:.2f}s window={max_d:.2f}s fits={d <= max_d + 0.05}', flush=True)
    cues_out.append(item)

manifest = {
    'bgm': {
        'primary': 'assets/audio/bgm_elevenlabs.mp3',
        'fallback': 'assets/audio/bgm.mp3',
        'musicModel': 'music_v2_5',
        'musicApiStatus': '402 paid_plan_required on free tier — local 96 BPM score fallback in use',
        'bpm': 96,
        'duration': 150.0,
    },
    'sfx': sfx_manifest,
    'voice': {
        'voice_id': VOICE_ID,
        'voice_name': 'George',
        'model_id': TTS_MODEL,
        'cues': cues_out,
    },
}
(AUDIO / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2))
print('ALL AUDIO MANIFEST WRITTEN', len(cues_out), 'voice cues,', len(sfx_manifest), 'sfx', flush=True)
