from PIL import Image, ImageDraw, ImageFilter
import math, sys
OUT = sys.argv[1]
S = 4  # supersample

DARK = (20, 52, 38)
OLIVE = (79, 123, 0)
LIME = (163, 214, 92)
WHITE = (255, 255, 255)

def gradient(size):
    w = h = size
    img = Image.new('RGB', (w, h))
    px = img.load()
    for y in range(h):
        for x in range(w):
            t = (x + y) / (2 * (w - 1))
            t = t * t * (3 - 2 * t)
            px[x, y] = tuple(int(DARK[i] + (OLIVE[i] - DARK[i]) * t) for i in range(3))
    return img

def bezier(p0, p1, p2, p3, n=200):
    pts = []
    for i in range(n + 1):
        t = i / n
        a = (1 - t) ** 3; b = 3 * (1 - t) ** 2 * t; c = 3 * (1 - t) * t ** 2; d = t ** 3
        pts.append((a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]))
    return pts

def mark(size, scale=1.0, pin=WHITE, inner=LIME, route=LIME, shadow=True):
    """The logo mark on a transparent canvas: a route line that ends in a location pin with a navigation arrow."""
    W = size * S
    img = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    cx, cy = W / 2, W / 2
    u = W * scale / 100.0  # 100 units across the drawing area
    def P(x, y):
        return (cx + (x - 50) * u, cy + (y - 50) * u)

    # route: dashed curve from bottom-left up to the pin's point, drawn by stamping round dots
    d = ImageDraw.Draw(img)
    raw = bezier((14, 86), (28, 60), (40, 94), (57, 80), 2000)
    rr = 3.1 * u
    dash, gap, acc = 6.0, 10.0, 0.0
    prev = raw[0]
    for p in raw:
        acc += math.dist(prev, p); prev = p
        if acc % (dash + gap) < dash:
            x, y = P(*p)
            d.ellipse((x - rr, y - rr, x + rr, y + rr), fill=route)
    r0 = 5.8 * u
    sx, sy = P(14, 86)
    d.ellipse((sx - r0, sy - r0, sx + r0, sy + r0), fill=route)
    d.ellipse((sx - r0 * 0.45, sy - r0 * 0.45, sx + r0 * 0.45, sy + r0 * 0.45), fill=pin)

    # pin: round head joined to its point along the tangent lines
    hx, hy, hr = 58, 38, 24
    tipx, tipy = 58, 80
    pin_layer = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    pd = ImageDraw.Draw(pin_layer)
    al = math.acos(hr / (tipy - hy))
    t1 = P(hx + hr * math.sin(al), hy + hr * math.cos(al))
    t2 = P(hx - hr * math.sin(al), hy + hr * math.cos(al))
    poly = [P(tipx, tipy), t1, t2]
    hx0, hy0 = P(hx - hr, hy - hr); hx1, hy1 = P(hx + hr, hy + hr)
    pd.polygon(poly, fill=pin)
    pd.ellipse((hx0, hy0, hx1, hy1), fill=pin)
    circle = [P(hx + hr * math.cos(t * math.pi / 60), hy + hr * math.sin(t * math.pi / 60)) for t in range(120)]
    poly = circle + poly
    if shadow:
        sh = Image.new('RGBA', (W, W), (0, 0, 0, 0))
        shd = ImageDraw.Draw(sh)
        shd.polygon([(x + 1.5 * u, y + 2.5 * u) for x, y in poly[120:]], fill=(0, 0, 0, 90))
        shd.polygon([(x + 1.5 * u, y + 2.5 * u) for x, y in poly[:120]], fill=(0, 0, 0, 90))
        sh = sh.filter(ImageFilter.GaussianBlur(3 * u))
        img = Image.alpha_composite(img, sh)
    img = Image.alpha_composite(img, pin_layer)
    d = ImageDraw.Draw(img)
    # inner disc with a navigation arrow
    ir = 15
    x0, y0 = P(hx - ir, hy - ir); x1, y1 = P(hx + ir, hy + ir)
    d.ellipse((x0, y0, x1, y1), fill=inner)
    arrow = [(0, -10), (7.5, 9), (0, 4.8), (-7.5, 9)]
    rot = math.radians(35)
    pts = []
    for ax, ay in arrow:
        rx = ax * math.cos(rot) - ay * math.sin(rot)
        ry = ax * math.sin(rot) + ay * math.cos(rot)
        pts.append(P(hx + rx, hy + ry))
    d.polygon(pts, fill=DARK)
    return img

def down(img, size):
    return img.resize((size, size), Image.LANCZOS)

def rounded_mask(size, radius):
    m = Image.new('L', (size * S, size * S), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, size * S - 1, size * S - 1), radius=radius * S, fill=255)
    return m

# 1. app icon, full bleed square (stores and launchers apply their own shape)
bg = gradient(1024).resize((1024 * S, 1024 * S)).convert('RGBA')
icon = Image.alpha_composite(bg, mark(1024, 0.80))
down(icon, 1024).convert('RGB').save(f'{OUT}/icon.png')

# 2. adaptive icon: background and transparent foreground within the 66% safe zone
gradient(1024).save(f'{OUT}/adaptive-bg.png')
down(mark(1024, 0.56), 1024).save(f'{OUT}/adaptive-icon.png')

# 3. splash: the mark on its own, coloured, on a transparent canvas
down(mark(512, 0.92, pin=OLIVE, inner=LIME, route=(120, 170, 40), shadow=False), 512).save(f'{OUT}/splash-icon.png')

# 4. in-app logo: rounded tile
tile = Image.alpha_composite(gradient(256).resize((256 * S, 256 * S)).convert('RGBA'), mark(256, 0.80))
tile.putalpha(rounded_mask(256, 58))
down(tile, 256).save(f'{OUT}/logo.png')

# 5. favicon for web builds
down(icon, 48).convert('RGB').save(f'{OUT}/favicon.png')
print('ok')
