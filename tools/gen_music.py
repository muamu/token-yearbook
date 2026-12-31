import json, time, urllib.request, urllib.error
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ENV_PATH = Path(__file__).resolve().parents[1] / '.env'
env = {}
for line in ENV_PATH.read_text().splitlines():
    line = line.strip()
    if line and not line.startswith('#') and '=' in line:
        k, v = line.split('=', 1)
        env[k.strip()] = v.strip().strip('"').strip("'")
key = env['ELEVENLABS_API_KEY']

prompt = (
    "Cinematic warm editorial electronic-orchestral hybrid, 96 BPM, 4/4, 150 seconds, instrumental. "
    "Felt piano, muted marimba, warm analog synth pads, rounded deep sub bass, brushed percussion and soft cinematic pulse, "
    "with restrained wonder, cosmic scale and an inspiring dawn finale. No vocals, no lyrics, no artist references. "
    "Structure: 0-15s mysterious sparse felt piano pulse building to a deep cinematic sub-bass ignition at 0.8s and accelerating arpeggios; "
    "15-40s precise clockwork marimba and pizzicato ostinato, mechanical momentum; "
    "40-67.5s oceanic wide pads, rolling waves rhythm, dramatic storm tension around 50-60s, soaring strings-like synth swell for a whale breach; "
    "67.5-95s deep space gravity, sub-bass drone, dark crystalline bells and gravitational pull; "
    "95-122.5s luminous cosmic collision, sparkling arpeggios, driving hopeful momentum and rising harmonic layers; "
    "122.5-150s transcendent AGI dawn, radiant warm chords, choir-like synth pad without voices, majestic resolution and gentle fade from 140-150s."
)
body = {
    "prompt": prompt,
    "model_id": "music_v2_5",
    "music_length_ms": 150000,
    "force_instrumental": True,
}
out_status = ROOT / 'assets/audio/music_status.json'
t0 = time.time()
req = urllib.request.Request(
    'https://api.elevenlabs.io/v1/music?output_format=mp3_44100_192',
    data=json.dumps(body).encode('utf-8'),
    headers={'xi-api-key': key, 'Content-Type': 'application/json'},
    method='POST',
)
try:
    with urllib.request.urlopen(req, timeout=540) as r:
        audio = r.read()
        out = ROOT / 'assets/audio/bgm_raw.mp3'
        out.write_bytes(audio)
        out_status.write_text(json.dumps({"ok": True, "model_id": "music_v2_5", "bytes": len(audio), "elapsed_s": round(time.time()-t0, 1), "prompt": prompt}, indent=2))
        print('MUSIC OK', len(audio), 'bytes in', round(time.time()-t0, 1), 's')
except urllib.error.HTTPError as e:
    msg = e.read().decode('utf-8', errors='replace')[:800]
    out_status.write_text(json.dumps({"ok": False, "http_code": e.code, "error": msg, "elapsed_s": round(time.time()-t0, 1), "prompt": prompt}, indent=2))
    print('MUSIC HTTP ERROR', e.code, msg[:300])
except Exception as e:
    out_status.write_text(json.dumps({"ok": False, "error": f"{type(e).__name__}: {str(e)[:300]}", "elapsed_s": round(time.time()-t0, 1), "prompt": prompt}, indent=2))
    print('MUSIC ERR', type(e).__name__, str(e)[:200])
