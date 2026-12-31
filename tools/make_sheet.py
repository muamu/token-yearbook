"""Build contact sheet (sheet.png) from a screenshots round folder using PIL."""
import sys, math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
round_name = sys.argv[1] if len(sys.argv) > 1 else 'r1'
src = ROOT / 'screenshots' / round_name
files = sorted([p for p in src.glob('*.png') if not p.name.startswith('_') and not p.name.startswith('sheet') and p.name != 'cover.png'])
if not files:
    print('No screenshots found in', src)
    sys.exit(0)

portrait_count = 0
for p in files:
    with Image.open(p) as im0:
        if im0.height > im0.width:
            portrait_count += 1
is_portrait = portrait_count > len(files) / 2

if is_portrait:
    cols = 5
    tw, th = 270, 480
else:
    cols = 4
    tw, th = 480, 270
label_h = 34
rows = math.ceil(len(files) / cols)
sheet = Image.new('RGB', (cols * tw, rows * (th + label_h)), (6, 10, 20))
draw = ImageDraw.Draw(sheet)
try:
    font = ImageFont.truetype('/System/Library/Fonts/Menlo.ttc', 15)
except Exception:
    font = ImageFont.load_default()

for i, p in enumerate(files):
    im = Image.open(p).convert('RGB')
    im.thumbnail((tw, th), Image.Resampling.LANCZOS)
    x = (i % cols) * tw
    y = (i // cols) * (th + label_h)
    ox = x + (tw - im.width) // 2
    oy = y + (th - im.height) // 2
    sheet.paste(im, (ox, oy))
    draw.rectangle([x, y + th, x + tw, y + th + label_h], fill=(9, 16, 30))
    draw.text((x + 10, y + th + 8), p.stem[:52], fill=(210, 228, 255), font=font)
    draw.rectangle([x, y, x + tw - 1, y + th + label_h - 1], outline=(28, 44, 72), width=1)

out = src / 'sheet.png'
sheet.save(out)
print('Wrote contact sheet:', out, sheet.size)
