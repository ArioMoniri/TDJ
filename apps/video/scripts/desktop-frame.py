#!/usr/bin/env python3
"""
`pnpm media:frames desktop`: draws public/frames/desktop.png, the laptop every README clip and still is framed in,
seen straight on: the whole lid (bezel, menu-bar strip with the notch, chin), the hinge, and the base's front edge,
a little wider than the lid, with its thumb notch and feet. The app area is a transparent hole. Sizes are in model
units (cm, 14-inch class) and must match `laptop()` in src/three/devices.ts.
"""
import sys
from PIL import Image, ImageDraw

S = 2560 / 30.25  # px per unit: the app area is 2560 px wide
SS = 2            # supersampling
M = 0.3           # margin around the body
LID_W, LID_H, PANEL_W, PANEL_TOP, PANEL_H = 31.26, 21.3, 30.25, 0.46, 19.64
APP_H = PANEL_W / 1.6
STRIP_H = PANEL_H - APP_H
HINGE_W, HINGE_H = 25.0, 0.2
BASE_W, BASE_H = 32.2, 0.95
W_U = BASE_W + 2 * M
H_U = M + LID_H + HINGE_H + BASE_H + 0.35
W, H = round(W_U * S), round(H_U * S)
k = S * SS
im = Image.new("RGBA", (W * SS, H * SS), (0, 0, 0, 0))
d = ImageDraw.Draw(im)
P = lambda *v: [round(x * k) for x in v]
cx = W_U / 2

def vgrad(x0, y0, x1, y1, stops, r):
    """a vertical gradient rounded rectangle, model units"""
    box = P(x0, y0, x1, y1)
    g = Image.new("RGBA", (box[2] - box[0], box[3] - box[1]))
    gd = ImageDraw.Draw(g)
    n = g.size[1]
    for i in range(n):
        t = i / max(1, n - 1)
        for (a, ca), (b, cb) in zip(stops, stops[1:]):
            if a <= t <= b:
                u = (t - a) / (b - a or 1)
                gd.line([(0, i), (g.size[0], i)], fill=tuple(round(ca[j] + (cb[j] - ca[j]) * u) for j in range(4)))
                break
    mask = Image.new("L", g.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, g.size[0] - 1, n - 1], radius=round(r * k), fill=255)
    im.paste(g, box[:2], mask)

lx0, ly0 = cx - LID_W / 2, M
lid_bottom = ly0 + LID_H
# the lid: an aluminium edge, then the black glass
d.rounded_rectangle(P(lx0, ly0, lx0 + LID_W, lid_bottom), radius=round(0.95 * k), fill=(58, 59, 64, 255))
d.rounded_rectangle(P(lx0 + 0.05, ly0 + 0.05, lx0 + LID_W - 0.05, lid_bottom - 0.05), radius=round(0.9 * k), fill=(6, 6, 8, 255))
px0, py0 = cx - PANEL_W / 2, ly0 + PANEL_TOP
# the menu-bar strip and the notch
d.rectangle(P(px0, py0, px0 + PANEL_W, py0 + STRIP_H + 0.05), fill=(17, 17, 19, 255))
d.rounded_rectangle(P(px0, py0, px0 + PANEL_W, py0 + 0.6), radius=round(0.42 * k), fill=(17, 17, 19, 255))
d.rectangle(P(px0, py0, px0 + PANEL_W, py0 + 0.3), fill=(6, 6, 8, 255))
d.rounded_rectangle(P(px0, py0, px0 + PANEL_W, py0 + 0.9), radius=round(0.42 * k), fill=(17, 17, 19, 255))
d.rounded_rectangle(P(cx - 1.05, py0 - 0.2, cx + 1.05, py0 + STRIP_H + 0.02), radius=round(0.25 * k), fill=(0, 0, 0, 255))
d.ellipse(P(cx - 0.09, py0 + 0.2, cx + 0.09, py0 + 0.38), fill=(24, 30, 44, 255))
# the hole (1 px inside the screen rectangle so the bezel covers the content's edge)
ay0 = py0 + STRIP_H
inset = 1 / S
d.rectangle(P(px0 + inset, ay0, px0 + PANEL_W - inset, ay0 + APP_H - inset), fill=(0, 0, 0, 0))
# the hinge, then the base's front edge with its thumb notch and feet
vgrad(cx - HINGE_W / 2, lid_bottom - 0.02, cx + HINGE_W / 2, lid_bottom + HINGE_H + 0.05,
      [(0, (30, 30, 33, 255)), (1, (70, 71, 76, 255))], 0.02)
by0 = lid_bottom + HINGE_H
bx0 = cx - BASE_W / 2
vgrad(bx0, by0, bx0 + BASE_W, by0 + BASE_H,
      [(0, (118, 119, 125, 255)), (0.08, (64, 65, 70, 255)), (0.6, (36, 37, 41, 255)), (1, (14, 14, 16, 255))], 0.42)
d.rounded_rectangle(P(bx0, by0, bx0 + BASE_W, by0 + 0.1), radius=round(0.05 * k), fill=(96, 97, 103, 255))
d.rounded_rectangle(P(cx - 2.1, by0 - 0.05, cx + 2.1, by0 + 0.32), radius=round(0.16 * k), fill=(28, 28, 31, 255))
for fx in (bx0 + 2.2, bx0 + BASE_W - 3.6):
    d.rounded_rectangle(P(fx, by0 + BASE_H - 0.04, fx + 1.4, by0 + BASE_H + 0.12), radius=round(0.08 * k), fill=(10, 10, 11, 255))
im = im.resize((W, H), Image.LANCZOS)
out = sys.argv[1] if len(sys.argv) > 1 else "public/frames/desktop.png"
im.save(out, optimize=True)
print(f"{out}: {W}x{H}, screen at {(px0) * S:.2f},{ay0 * S:.2f}")
