"""V8 Gate 1: Zero-browser static QA (security, syntax, 1:1 audio alignment, window fit, copy redlines, BGM TP, readonly yearbook)."""
import json, re, subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ENV_PATH = Path(__file__).resolve().parents[1] / '.env'
NODE = '/opt/homebrew/bin/node'
FFMPEG = '/opt/homebrew/bin/ffmpeg'
FFPROBE = '/opt/homebrew/bin/ffprobe'
EXPECTED_YEARBOOK_SHA256 = '2b73e9abfe84eedb73dc9e00fdb68d59ecacd1d6d02cdabe532808df6a4b9596'
TIMELINE_DURATION = 94.854

failures = []
warnings = []
metrics = {}


def probe_audio(path: Path):
    out = subprocess.check_output([
        FFPROBE, '-v', 'error',
        '-show_entries', 'format=duration,bit_rate:stream=sample_rate,channels',
        '-of', 'json', str(path)
    ]).decode()
    info = json.loads(out)
    fmt = info.get('format', {})
    st = (info.get('streams') or [{}])[0]
    return {
        'duration': float(fmt.get('duration', 0)),
        'bitrate': int(fmt.get('bit_rate', 0)) if fmt.get('bit_rate') else 0,
        'sample_rate': int(st.get('sample_rate', 0)) if st.get('sample_rate') else 0,
        'channels': int(st.get('channels', 0)) if st.get('channels') else 0,
    }


# 1. Secret key leak check (read values in memory, never print)
secrets = []
if ENV_PATH.exists():
    for line in ENV_PATH.read_text().splitlines():
        line = line.strip()
        if line and not line.startswith('#') and '=' in line:
            _, v = line.split('=', 1)
            v = v.strip().strip('"').strip("'")
            if len(v) >= 12:
                secrets.append(v)

skip_dirs = {'node_modules', 'vendor', '.git', 'screenshots'}
text_exts = {'.js', '.mjs', '.html', '.css', '.json', '.md', '.py', '.txt', '.svg'}
for p in ROOT.rglob('*'):
    if any(d in p.parts for d in skip_dirs) or not p.is_file():
        continue
    if p.name.startswith('.env'):
        failures.append(f'.env file present in deliverable: {p.relative_to(ROOT)}')
        continue
    if p.suffix.lower() not in text_exts and p.name != 'package.json':
        continue
    txt = p.read_text(errors='ignore')
    for s in secrets:
        if s in txt:
            failures.append(f'SECRET LEAK in {p.relative_to(ROOT)}')

# 2. Read-only data/yearbook.json checksum verification
yb_path = ROOT / 'data/yearbook.json'
import hashlib
yb_sha = hashlib.sha256(yb_path.read_bytes()).hexdigest()
metrics['yearbookSha256'] = yb_sha
if yb_sha != EXPECTED_YEARBOOK_SHA256:
    failures.append(f'data/yearbook.json modified! expected={EXPECTED_YEARBOOK_SHA256[:12]} actual={yb_sha[:12]}')

# 3. Runtime source syntax, forbidden words & determinism checks
src_files = sorted(list((ROOT / 'src').rglob('*.js')))
scan_files = src_files + [ROOT / 'index.html', ROOT / 'styles.css']
for p in scan_files:
    txt = p.read_text(errors='ignore')
    for i, line in enumerate(txt.splitlines(), 1):
        is_comment = line.lstrip().startswith(('//', '/*', '*'))
        if 'API 刊例价' in line:
            failures.append(f'Old term "API 刊例价" at {p.relative_to(ROOT)}:{i}')
        if '口径' in line and not is_comment:
            failures.append(f'Forbidden word "口径" at {p.relative_to(ROOT)}:{i}')
        if 'Math.random' in line:
            failures.append(f'Math.random at {p.relative_to(ROOT)}:{i}')
        if (re.search(r'\bDate\.now\s*\(', line) or re.search(r'\bperformance\.now\s*\(', line)):
            if 'src/core/' not in str(p):
                failures.append(f'Non-deterministic clock at {p.relative_to(ROOT)}:{i}')
        if re.search(r'https?://', line) and 'w3.org/2000/svg' not in line and not is_comment:
            warnings.append(f'External URL at {p.relative_to(ROOT)}:{i}: {line.strip()[:80]}')

node_ok = 0
for p in src_files:
    r = subprocess.run([NODE, '--check', str(p)], capture_output=True, text=True)
    if r.returncode != 0:
        failures.append(f'node --check failed {p.relative_to(ROOT)}: {r.stderr[:240]}')
    else:
        node_ok += 1
metrics['checkedJs'] = node_ok

# 4. subtitles.json <-> en/*.mp3 <-> manifest.json 1:1 alignment + copy & timing checks
subs = json.loads((ROOT / 'data/subtitles.json').read_text())
manifest = json.loads((ROOT / 'assets/audio/manifest.json').read_text())
voice_root = ROOT / 'assets/audio/voice'
en_dir = voice_root / 'en'
zh_dir = voice_root / 'zh'

for bad_dir in ('personal_zh', 'personal_en'):
    p = voice_root / bad_dir
    if p.exists():
        failures.append(f'Deprecated directory still exists: {p.relative_to(ROOT)}')

sub_ids = [c['id'] for c in subs]
manifest_cues = manifest.get('voice', {}).get('cues', [])
man_ids = [c['id'] for c in manifest_cues]
en_files = sorted(f.stem for f in en_dir.glob('*.mp3'))
zh_mp3s = sorted(f.stem for f in zh_dir.glob('*.mp3')) if zh_dir.exists() else []

metrics['subtitleCount'] = len(sub_ids)
metrics['enMp3Count'] = len(en_files)
metrics['zhMp3Count'] = len(zh_mp3s)
metrics['manifestCueCount'] = len(man_ids)

if len(sub_ids) != 12:
    failures.append(f'Expected 12 cues in subtitles.json, got {len(sub_ids)}: {sub_ids}')
if set(sub_ids) != set(en_files) or len(en_files) != len(sub_ids):
    failures.append(f'subtitles vs en/*.mp3 mismatch: subs={sub_ids} en={en_files}')
if zh_mp3s and (set(sub_ids) != set(zh_mp3s) or len(zh_mp3s) != len(sub_ids)):
    failures.append(f'subtitles vs zh/*.mp3 mismatch: subs={sub_ids} zh={zh_mp3s}')
if sub_ids != man_ids:
    failures.append(f'subtitles vs manifest cue order/ids mismatch: subs={sub_ids} man={man_ids}')

# Check copy redlines & audio durations inside windows
prev_end = -1.0
cue_checks = []
for c in subs:
    cid = c['id']
    start, end = float(c['start']), float(c['end'])
    win = end - start
    if start < 0 or end > TIMELINE_DURATION or win <= 0:
        failures.append(f'Cue {cid} window out of bounds: {start}..{end}')
    if start < prev_end - 0.001:
        failures.append(f'Cue {cid} overlaps previous cue: {start} < {prev_end}')
    prev_end = end

    for field in ('zh', 'en', 'ttsEn'):
        val = c.get(field) or ''
        if 'API 刊例价' in val:
            failures.append(f'Old term "API 刊例价" in subtitle {cid}.{field}')
        if field == 'zh':
            if any(w in val for w in ('你', '您', '口径')):
                failures.append(f'Forbidden zh pronoun/word in {cid}.zh: {val}')
            if re.search(r'\d(\.\d+)?B\b', val):
                failures.append(f'B unit in zh subtitle {cid}: {val}')
        else:
            if re.search(r'\b(you|your|yours)\b', val, re.I):
                failures.append(f'Forbidden en pronoun in {cid}.{field}: {val}')
            if '亿' in val:
                failures.append(f'亿 unit in en subtitle {cid}.{field}: {val}')

    mp3 = en_dir / f'{cid}.mp3'
    entry = {'id': cid, 'window': round(win, 3)}
    if mp3.exists():
        info = probe_audio(mp3)
        dur = info['duration']
        margin = round(win - dur, 3)
        entry['enDur'] = round(dur, 3)
        entry['enMargin'] = margin
        if dur >= win:
            failures.append(f'Audio en/{cid}.mp3 ({dur:.3f}s) exceeds/matches window ({win:.3f}s)')
        elif margin < 0.05:
            warnings.append(f'Audio en/{cid}.mp3 tight margin ({margin:.3f}s)')
    zh_mp3 = zh_dir / f'{cid}.mp3'
    if zh_mp3.exists():
        zi = probe_audio(zh_mp3)
        zd = zi['duration']
        zm = round(win - zd, 3)
        entry['zhDur'] = round(zd, 3)
        entry['zhMargin'] = zm
        if zd >= win:
            failures.append(f'Audio zh/{cid}.mp3 ({zd:.3f}s) exceeds/matches window ({win:.3f}s)')
        elif zm < 0.05:
            warnings.append(f'Audio zh/{cid}.mp3 tight margin ({zm:.3f}s)')
    cue_checks.append(entry)

metrics['cues'] = cue_checks

# Check personal_ references in manifest.json
man_txt = (ROOT / 'assets/audio/manifest.json').read_text()
if 'personal_' in man_txt:
    failures.append('manifest.json still contains personal_ references')

# 5. bgm.mp3 mastering & True-Peak verification
bgm = ROOT / 'assets/audio/bgm.mp3'
if not bgm.exists():
    failures.append('assets/audio/bgm.mp3 missing')
else:
    bi = probe_audio(bgm)
    eb = subprocess.run([FFMPEG, '-i', str(bgm), '-af', 'ebur128=peak=true', '-f', 'null', '-'],
                        capture_output=True, text=True).stderr
    m_i = re.findall(r'I:\s*(-?\d+(?:\.\d+)?)\s*LUFS', eb)
    m_tp = re.findall(r'Peak:\s*(-?\d+(?:\.\d+)?)\s*dBFS', eb)
    lufs = float(m_i[-1]) if m_i else None
    tp = float(m_tp[-1]) if m_tp else None
    metrics['bgm'] = {**bi, 'lufs': lufs, 'truePeakDb': tp}
    if abs(bi['duration'] - 94.854) > 0.3:
        failures.append(f'bgm.mp3 unexpected duration: {bi["duration"]:.3f}s (expected ~94.854s)')
    if bi['sample_rate'] != 44100:
        warnings.append(f'bgm.mp3 sample_rate={bi["sample_rate"]} (expected 44100)')
    if tp is None or tp > -1.5:
        failures.append(f'bgm.mp3 True Peak {tp} dBTP > -1.5 dBTP')
    if lufs is None or abs(lufs - (-14.0)) > 0.4:
        warnings.append(f'bgm.mp3 Integrated loudness {lufs} LUFS (target -14.0)')

result = {'ok': len(failures) == 0, 'metrics': metrics, 'failures': failures, 'warnings': warnings}
print(json.dumps(result, ensure_ascii=False, indent=2))
if failures:
    raise SystemExit(1)
