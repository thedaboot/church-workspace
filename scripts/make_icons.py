"""로고 그림 한 벌 — 원본 한 장(scripts/brand/logo-source.png · 투명 바탕 검정)에서 자리마다 쓰는 색으로 굽는다.

실행: python scripts/make_icons.py   (Pillow 필요)
자리와 색은 사용자가 시안에서 골랐다(2026-12-06 · https://claude.ai/artifact/2YzTVpEhhvnnk6TncsCDe7):
  src/assets/logo-light.webp  글자색(#1a1815) — 로그인 · 헤더 · 워크스페이스 바탕 위(로딩·홈·출석 화면)
  src/assets/logo-dark.webp   같은 자리의 어두운 화면(#eeedea)
  src/assets/logo-navy.webp   흰 종이(주보 · 순모임 가이드 · 새가족 카드) — 남색 #213183
  public/ 아이콘 · 파비콘 · og.png — 파스텔 바탕(하늘·분홍·라벤더) 위 글자색(검정)
로딩에서 그려지는 로고는 그림이 아니라 벡터다(src/components/logoMark.js · index.html) — 원본 모양이 바뀌면 그쪽도 다시 딴다.
"""
from PIL import Image, ImageDraw, ImageFilter

SRC = 'scripts/brand/logo-source.png'
INK, PAPER, NAVY = (0x1a, 0x18, 0x15), (0xee, 0xed, 0xea), (0x21, 0x31, 0x83)
# 파스텔 네 모서리(좌상 하늘 → 우상 분홍 → 우하 라벤더) — 예전 아이콘과 같은 바탕
TL, TR, BL, BR = (175, 210, 241), (240, 219, 236), (237, 238, 244), (230, 215, 245)

_src = Image.open(SRC).convert('RGBA')
ALPHA = _src.getchannel('A').crop(_src.getchannel('A').getbbox())   # 글자 모양(여백 없이)


def bilinear(size, corners):
    """네 모서리 색을 잇는 바탕 — 2x2로 그린 뒤 키운다."""
    w, h = size if isinstance(size, tuple) else (size, size)
    small = Image.new('RGB', (2, 2))
    for xy, c in zip([(0, 0), (1, 0), (0, 1), (1, 1)], corners):
        small.putpixel(xy, c)
    return small.resize((w, h), Image.BICUBIC)


def logo(height, color):
    """color: (r,g,b) 한 색, 또는 색 셋(대각선 그라데이션)."""
    w = round(ALPHA.width * height / ALPHA.height)
    a = ALPHA.resize((w, height), Image.LANCZOS)
    if isinstance(color, list):
        c0, c1, c2 = color
        mid = tuple((p + q) // 2 for p, q in zip(c0, c2))
        # 가운데 색을 대각선 한가운데에 — 2x2 대신 3x3으로 세 색을 지난다
        g = Image.new('RGB', (3, 3))
        for y in range(3):
            for x in range(3):
                t = (x + y) / 4
                a_, b_, u = (c0, c1, t * 2) if t <= .5 else (c1, c2, t * 2 - 1)
                g.putpixel((x, y), tuple(round(p + (q - p) * u) for p, q in zip(a_, b_)))
        fill = g.resize((w, height), Image.BICUBIC)
    else:
        fill = Image.new('RGB', (w, height), color)
    fill.putalpha(a)
    return fill


def asset(name, color, height=360):
    im = logo(height, color)
    im.save(f'src/assets/{name}.webp', lossless=True, method=6)   # 무손실(VP8L) — 손실+알파(VP8X·ALPH)로 구웠을 때 아이폰 사파리에서 로그인 로고가 안 떴다(2026-12-06)
    print(name, im.size)


def icon(size, ratio, out, radius=0.0, flat=True):
    """ratio: 캔버스 높이 대비 로고 높이 · radius: 모서리 둥글기(0=사각 — OS가 알아서 깎는다)"""
    canvas = bilinear(size, [TL, TR, BL, BR]).convert('RGBA')
    lg = logo(round(size * ratio), INK)
    canvas.alpha_composite(lg, ((size - lg.width) // 2, (size - lg.height) // 2))
    if radius > 0:
        mask = Image.new('L', (size * 4, size * 4), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, size * 4 - 1, size * 4 - 1], radius=int(size * 4 * radius), fill=255)
        canvas.putalpha(mask.resize((size, size), Image.LANCZOS))
    elif flat:
        canvas = canvas.convert('RGB')
    canvas.save(out, optimize=True)
    print(out, canvas.size)


def og(out):
    W, H = 1200, 630
    canvas = bilinear((W, H), [TL, TR, BL, BR]).convert('RGBA')
    lg = logo(330, INK)
    pos = ((W - lg.width) // 2, (H - lg.height) // 2)
    shadow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    sh = Image.new('RGBA', lg.size, INK + (0,))
    sh.putalpha(lg.getchannel('A').point(lambda v: v * 0.22))
    shadow.alpha_composite(sh, (pos[0], pos[1] + 14))
    canvas.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(16)))
    canvas.alpha_composite(lg, pos)
    canvas.convert('RGB').save(out, optimize=True)
    print(out, (W, H))


asset('logo-light', INK)
asset('logo-dark', PAPER)
asset('logo-navy', NAVY)
# 홈 화면/설치 아이콘: OS가 알아서 깎으므로 꽉 찬 사각형
icon(192, 0.60, 'public/icon-192.png')
icon(512, 0.60, 'public/icon-512.png')
# Android maskable: 안전 영역(가운데 80%) 안에만 로고
icon(512, 0.46, 'public/icon-maskable-512.png')
# iOS 홈 화면(사파리가 스스로 둥글린다) — 투명 없이
icon(180, 0.60, 'public/apple-touch-icon.png')
# 브라우저 탭 — 작게 보이므로 로고를 크게, 모서리는 우리가 둥글린다
icon(128, 0.74, 'public/favicon.png', radius=0.22)
og('public/og.png')
