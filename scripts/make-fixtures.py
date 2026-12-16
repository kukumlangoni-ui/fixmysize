#!/usr/bin/env python3
"""Generate deterministic image fixtures for the browser test suite.

Run: npm run fixtures
Output: test/fixtures/ (git-ignored)
"""
import os
import random

from PIL import Image, ImageDraw

OUT = os.path.join(os.path.dirname(__file__), "..", "test", "fixtures")
os.makedirs(OUT, exist_ok=True)
random.seed(7)


def noisy_photo(width, height, path, quality=92):
    """Photo-like image: gradient + noise + shapes, so JPEG can't cheat."""
    img = Image.new("RGB", (width, height))
    px = img.load()
    for y in range(height):
        for x in range(0, width):
            r = (x * 255) // width
            g = (y * 255) // height
            b = ((x + y) * 255) // (width + height)
            n = random.randint(-18, 18)
            px[x, y] = (max(0, min(255, r + n)), max(0, min(255, g + n)), max(0, min(255, b + n)))
    draw = ImageDraw.Draw(img)
    for i in range(12):
        x0 = random.randint(0, width - 1)
        y0 = random.randint(0, height - 1)
        draw.ellipse([x0, y0, x0 + width // 6, y0 + height // 6], outline=(255, 255, 255), width=8)
    img.save(path, "JPEG", quality=quality)


noisy_photo(4000, 3000, os.path.join(OUT, "big-photo.jpg"))
noisy_photo(2000, 3000, os.path.join(OUT, "portrait.jpg"))
noisy_photo(3000, 2000, os.path.join(OUT, "landscape.jpg"))
noisy_photo(6000, 4000, os.path.join(OUT, "huge.jpg"))

# Transparent PNG — exercises the PNG → JPEG conversion path
tp = Image.new("RGBA", (1200, 1200), (0, 0, 0, 0))
d = ImageDraw.Draw(tp)
d.ellipse([200, 200, 1000, 1000], fill=(237, 113, 32, 255))
d.rectangle([400, 400, 800, 800], fill=(15, 23, 42, 180))
tp.save(os.path.join(OUT, "transparent.png"), "PNG")

# Large RGBA PNG — forces the PNG → JPEG conversion to do real work
lp = Image.new("RGBA", (1600, 1600))
lpx = lp.load()
for y in range(1600):
    for x in range(0, 1600, 2):
        v = random.randint(0, 255)
        lpx[x, y] = (v, (x * 7) % 200, (y * 5) % 200, 255 if (x // 16 + y // 16) % 2 else 90)
lp.save(os.path.join(OUT, "transparent-large.png"), "PNG")

# Already-small image
sm = Image.new("RGB", (120, 120), (120, 180, 240))
sm.save(os.path.join(OUT, "small.jpg"), "JPEG", quality=80)

# WebP and a synthetic ink sample for format and signature regressions.
sm.save(os.path.join(OUT, "small.webp"), "WEBP", quality=80)
sig = Image.new("RGB", (900, 420), "white")
ink = ImageDraw.Draw(sig)
ink.line([(150, 270), (210, 105), (255, 265), (315, 145), (350, 260),
          (390, 190), (485, 255), (545, 135), (575, 265), (745, 210)], fill="black", width=8)
sig.save(os.path.join(OUT, "signature.png"), "PNG")

# Truncated file: valid JPEG header, missing body
with open(os.path.join(OUT, "big-photo.jpg"), "rb") as f:
    head = f.read(4096)
with open(os.path.join(OUT, "corrupt.jpg"), "wb") as f:
    f.write(head[:2048])

# Unsupported format
with open(os.path.join(OUT, "note.txt"), "w") as f:
    f.write("this is not an image\n")

for name in sorted(os.listdir(OUT)):
    print(name, os.path.getsize(os.path.join(OUT, name)), "bytes")
