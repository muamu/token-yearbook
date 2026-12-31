"""Generate V8 high-quality cinematic SFX via ElevenLabs Sound Generation (eleven_text_to_sound_v3).
Sequential single worker, resumable, loudnorm normalized, quota circuit breaker, never prints API key.
Updates assets/audio/sfx/*.mp3 and assets/audio/manifest.json['sfx'].
"""
import json, subprocess, time, urllib.request, urllib.error
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
AUDIO = ROOT / 'assets/audio'
SFX_DIR = AUDIO / 'sfx'
MANIFEST_PATH = AUDIO / 'manifest.json'
ENV_PATH = Path(__file__).resolve().parents[1] / '.env'
FFMPEG = '/opt/homebrew/bin/ffmpeg'
FFPROBE = '/opt/homebrew/bin/ffprobe'
MODEL_ID = 'eleven_text_to_sound_v3'

env = {}
for line in ENV_PATH.read_text().splitlines():
    line = line.strip()
    if line and not line.startswith('#') and '=' in line:
        k, v = line.split('=', 1)
        env[k.strip()] = v.strip().strip('"').strip("'")
KEY = env['ELEVENLABS_API_KEY']

SFX_SPECS = [
    ('glass_shatter', 1.6, 0.65,
     'Cinematic 3D crystal glass numerals shattering with a punchy low sub impact followed by crisp sparkling shards raining down, high fidelity studio sound design, no music, no vocals'),
    ('inhale_riser', 2.5, 0.62,
     'Tense cinematic reverse suction whoosh riser pulling air inward and building low-end pressure before a sudden drop, clean sci-fi sound design, no melody, no vocals'),
    ('bass_drop', 1.6, 0.62,
     'Massive deep sci-fi gravitational sub-bass drop impact boom with metallic sheen and tight controlled decay, cinema trailer hit, no music'),
    ('portal_whoosh', 1.5, 0.58,
     'Luminous cosmic star ring portal flythrough whoosh with airy stereo sweep and subtle crystalline harmonic shimmer, sci-fi cinematic, no music'),
    ('dive_plunge', 1.8, 0.60,
     'Plunging swiftly from air into deep ocean water, splash impact morphing instantly into muffled underwater pressure rush and rising fine bubbles, realistic foley, no music'),
    ('surf_glide', 2.4, 0.62,
     'Crisp ocean surfboard carving smoothly along a wave face, rich foamy water spray hiss and rolling swell rush, realistic close-mic water foley, no music'),
    ('lip_spray', 1.1, 0.62,
     'Sharp burst of ocean water spray whipping upward off a wave crest lip as a surfboard launches into air, crisp high-speed splash foley, no music'),
    ('land_splash', 1.8, 0.65,
     'Powerful heavy surfboard stomp landing slamming onto a curling ocean wave, punchy water slap, booming foam burst and wet spray tail, realistic foley, no music'),
    ('whale_breach', 2.2, 0.62,
     'Colossal humpback whale surging powerfully out of the ocean surface, massive rushing water column and subtle deep resonant low rumble, cinematic nature foley, no music'),
    ('whale_splash_in', 2.5, 0.65,
     'Giant humpback whale body crashing back down into the open sea, thunderous deep water slam explosion and wide foaming wave wash decay, realistic nature foley, no music'),
    ('ice_freeze', 1.6, 0.65,
     'Instant magical flash-freeze of rippling water turning into solid ice, crisp cracking frost crystals, sharp glassy shimmer and sudden cold stillness, cinematic foley, no music'),
    ('clock_tick', 0.6, 0.72,
     'Single ultra-crisp luxury Swiss mechanical watch escapement tick, dry metallic precision horology transient, zero reverb, studio macro recording, no music'),
    ('gem_chime', 1.4, 0.58,
     'Delicate pure faceted gemstone sparkle chime, high crystalline harmonic bell ping with silky airy tail, luxury cinematic, no melody'),
    ('poster_open', 1.5, 0.58,
     'Sleek heavy art paper and frosted glass gallery panel softly unfolding with a refined warm golden chime accent, minimal luxury UI foley, no music'),
]


def http_json(path):
    req = urllib.request.Request('https://api.elevenlabs.io' + path, headers={'xi-api-key': KEY})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read())


def quota_check():
    sub = http_json('/v1/user/subscription')
    used, lim = sub.get('character_count', 0), sub.get('character_limit', 0)
    rem = lim - used
    if rem < 3000:
        raise RuntimeError(f'Quota circuit breaker: remaining={rem} < 3000')
    return used, rem


def post_sound(prompt, dur, influence):
    url = 'https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_192'
    body = json.dumps({
        'text': prompt,
        'model_id': MODEL_ID,
        'duration_seconds': dur,
        'prompt_influence': influence,
    }).encode()
    req = urllib.request.Request(url, data=body, headers={'xi-api-key': KEY, 'Content-Type': 'application/json'}, method='POST')
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            err = e.read().decode('utf-8', errors='replace')[:240]
            print(f'  HTTP {e.code}: {err}', flush=True)
            if e.code in (401, 402, 403, 422):
                raise RuntimeError(f'HTTP {e.code}: {err}')
            time.sleep(2 * (attempt + 1))
        except Exception as e:
            print(f'  Retry {attempt}: {type(e).__name__}: {str(e)[:120]}', flush=True)
            time.sleep(2 * (attempt + 1))
    raise RuntimeError('sound-generation failed after retries')


def dur_of(p: Path) -> float:
    out = subprocess.check_output([
        FFPROBE, '-v', 'error', '-show_entries', 'format=duration',
        '-of', 'default=nw=1:nk=1', str(p)
    ]).decode().strip()
    return float(out)


def main():
    SFX_DIR.mkdir(parents=True, exist_ok=True)
    used0, rem0 = quota_check()
    print(f'START V8 ElevenLabs SFX: used={used0}, remaining={rem0}', flush=True)

    manifest = json.loads(MANIFEST_PATH.read_text())
    sfx_map = dict(manifest.get('sfx', {}))

    for name, dur, infl, prompt in SFX_SPECS:
        outp = SFX_DIR / f'{name}.mp3'
        rawp = SFX_DIR / f'{name}_raw.mp3'
        if outp.exists() and outp.stat().st_size > 2000:
            d = round(dur_of(outp), 3)
            print(f'SKIP existing {name}.mp3 ({d}s)', flush=True)
        else:
            print(f'GEN {name} ({dur}s)...', flush=True)
            data = post_sound(prompt, dur, infl)
            rawp.write_bytes(data)
            # Gentle trim only on lip_spray; keep dry watch click intact so ffmpeg never empties it
            if name == 'lip_spray':
                af = 'silenceremove=start_periods=1:start_threshold=-55dB:start_silence=0.01,loudnorm=I=-16.0:TP=-2.0:LRA=10'
            else:
                af = 'loudnorm=I=-16.5:TP=-2.0:LRA=12'
            subprocess.run([
                FFMPEG, '-y', '-v', 'error', '-i', str(rawp),
                '-af', af, '-ar', '44100', '-codec:a', 'libmp3lame', '-b:a', '192k', str(outp)
            ], check=True)
            rawp.unlink(missing_ok=True)
            d = round(dur_of(outp), 3)
            print(f'  OK {name}.mp3 dur={d}s size={outp.stat().st_size}B', flush=True)
            time.sleep(0.25)

        sfx_map[name] = {
            'src': f'assets/audio/sfx/{name}.mp3',
            'duration': round(dur_of(outp), 3),
            'cueTime': sfx_map.get(name, {}).get('cueTime'),
            'model_id': MODEL_ID,
        }

    manifest['sfx'] = sfx_map
    MANIFEST_PATH.write_text(json.dumps(manifest, ensure_ascii=False, indent=2))
    used1, rem1 = quota_check()
    print(f'DONE! total_sfx={len(sfx_map)}, used={used1} (+{used1-used0}), remaining={rem1}', flush=True)


if __name__ == '__main__':
    main()
