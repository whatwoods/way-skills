#!/usr/bin/env python3
"""分层封面：底图 → 透明标题字 → 主体压回最上面（主体挡住一部分字，字像在画面里）。
用法：layer_cover.py <底图> <透明字层.png> <主体蒙版(白=主体)> <输出> [羽化像素，默认 1.2]
三张图取景要一致，尺寸不同会缩到底图大小。只需要 pillow。"""
import sys
from PIL import Image, ImageFilter

base, text, mask, out = sys.argv[1:5]
feather = float(sys.argv[5]) if len(sys.argv) > 5 else 1.2
im = Image.open(base).convert('RGB')
t = Image.open(text).convert('RGBA').resize(im.size, Image.LANCZOS)
m = Image.open(mask).convert('L').resize(im.size, Image.LANCZOS).filter(ImageFilter.GaussianBlur(feather))
res = Image.alpha_composite(im.convert('RGBA'), t)
res.paste(im, (0, 0), m)
res.convert('RGB').save(out)
print(out, im.size)
