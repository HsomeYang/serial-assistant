#!/usr/bin/env python3
"""Generate docs/open-serial-assistant.gif: status-bar click -> bottom panel opens.

Layout mirrors VS Code (dark) + src/webviewHtml.ts panel (3 bars + receive output + send).

Regenerate (from repo root, requires Pillow):
  pip install pillow
  python docs/generate_open_gif.py
"""
import math
import os

from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "open-serial-assistant.gif")

W, H = 960, 560
# --- palette: VS Code dark theme ---
BG = (30, 30, 30)
SIDEBAR_BG = (37, 37, 38)
TITLE_BG = (45, 45, 48)
TAB_BG = (37, 37, 38)
TAB_ACTIVE_BG = (30, 30, 30)
PANEL_BG = (30, 30, 30)
STATUS_BG = (0, 122, 204)
FG = (204, 204, 204)
FAINT = (133, 133, 133)
DIM = (110, 110, 110)
BLUE = (0, 122, 204)
BUTTON_BG = (255, 255, 255)
BUTTON_FG = (31, 31, 31)
BUTTON_OFF_FG = (138, 138, 138)
INPUT_BG = (60, 60, 60)
INPUT_BORDER = (62, 62, 62)
OUTPUT_BG = (30, 30, 30)
OUTPUT_BORDER = (62, 62, 62)
GREEN = (115, 140, 120)
GREEN_ON = (56, 138, 52)
TX_GREEN = (78, 201, 176)
CURTAIN_FG = (160, 170, 185)

FONT_UI = "/c/Windows/Fonts/msyh.ttc"
FONT_UI_B = "/c/Windows/Fonts/msyhbd.ttc"
FONT_MONO = "/c/Windows/Fonts/consola.ttf"


def font(path, size):
    try:
        return ImageFont.truetype(path.replace("/c/", "C:/"), size)
    except (OSError, IOError):
        return ImageFont.load_default()


F_TITLE = font(FONT_UI, 13)
F_SMALL = font(FONT_UI, 12)
F_TINY = font(FONT_UI, 11)
F_BTN = font(FONT_UI, 12)
F_BTN_P = font(FONT_UI_B, 12)
F_CODE = font(FONT_MONO, 15)
F_CODE_S = font(FONT_MONO, 12)
F_MONO_T = font(FONT_MONO, 11)
F_MS = font(FONT_MONO, 9)
F_BADGE = font(FONT_UI_B, 13)
F_STATUS = font(FONT_UI, 12)


def rr(d, box, r, fill=None, outline=None, width=1):
    d.rounded_rectangle(box, radius=r, fill=fill, outline=outline, width=width)


def draw_text(d, xy, text, fnt, fill=FG, anchor=None):
    d.text(xy, text, font=fnt, fill=fill, anchor=anchor)


def _chevron(d, cx, cy, s=4):
    d.line([cx - s, cy - 2, cx, cy + 2, cx + s, cy - 2], fill=FAINT, width=2)


def draw_button(d, x, y, w, h, label, primary=False, active=False, off=False, off_strike=False):
    if primary:
        # 主按钮（开始监视/发送）蓝底白字，与真实界面一致
        rr(d, [x, y, x + w, y + h], 3, fill=(14, 99, 156), outline=(0, 0, 0, 90))
        fnt, col = F_BTN_P, (255, 255, 255)
    else:
        rr(d, [x, y, x + w, y + h], 3, fill=BUTTON_BG, outline=(0, 0, 0, 60))
        if off or off_strike:
            fnt, col = F_BTN, BUTTON_OFF_FG
        elif active:
            fnt, col = F_BTN_P, BUTTON_FG
        else:
            fnt, col = F_BTN, BUTTON_FG
    tw = d.textlength(label, font=fnt)
    draw_text(d, (x + (w - tw) / 2, y + h / 2), label, fnt, fill=col, anchor="lm")
    if off_strike:
        ty = y + h / 2
        d.line([x + 4, ty, x + w - 4, ty], fill=BUTTON_OFF_FG, width=1)


def draw_input(d, x, y, w, h, text, placeholder=False, ph_text=""):
    rr(d, [x, y, x + w, y + h], 2, fill=INPUT_BG, outline=INPUT_BORDER)
    if placeholder:
        draw_text(d, (x + 8, y + h / 2), ph_text, F_SMALL, fill=FAINT, anchor="lm")
    elif text:
        draw_text(d, (x + 8, y + h / 2), text, F_SMALL, fill=FG, anchor="lm")


# ---------- editor canvas (static, drawn once) ----------
def build_editor(width, height):
    img = Image.new("RGB", (width, height), BG)
    d = ImageDraw.Draw(img)
    # editor text lines, top-left
    line_specs = [
        (118, 92, "#569CD6", 0.85, 0.45), (108, 64, "#D4D4D4", 0.95, 0.62),
        (96, 84, "#CE9178", 0.7, 0.3), (120, 70, "#D4D4D4", 0.9, 0.55),
        (88, 60, "#569CD6", 0.8, 0.4), (132, 96, "#D4D4D4", 0.95, 0.68),
        (104, 72, "#9CDCFE", 0.75, 0.35), (114, 80, "#D4D4D4", 0.9, 0.5),
        (92, 66, "#CE9178", 0.65, 0.28), (126, 58, "#D4D4D4", 0.85, 0.45),
    ]
    y = 40
    for kw, kw2, col, a1, a2 in line_specs:
        c = tuple(int(int(col[i:i+2], 16) * a1) for i in (1, 3, 5))
        c2 = tuple(int(int(col[i:i+2], 16) * a2) for i in (1, 3, 5))
        indent = 18 if kw2 % 2 == 0 else 34
        d.rounded_rectangle([indent, y, indent + kw, y + 7], radius=3, fill=c)
        d.rounded_rectangle([indent + kw + 14, y, indent + kw + 14 + kw2, y + 7], radius=3, fill=c2)
        y += 22
    return img


EDITOR = build_editor(W, H)


# ---------- panel (static full-height render, revealed by clipping) ----------
PANEL_H = 256
PANEL_TOP = H - 22 - PANEL_H  # 282..538（底部留 22px 状态栏）


# 接收区示例数据：秒标记 + 每行毫秒列对齐 + 连续重复行 ×N 徽标 + 细线/秒分隔粗线
RX_DEMO_ROWS = [
    ("15:46:10", "117", "666", 2, True),
    (None, "397", "temp: 23.5C", 0, False),
    (None, "597", "humi: 48%", 0, False),
    (None, "886", "boot ok", 0, False),
    ("15:46:11", "100", "led on", 0, True),
]
RX_SEP = (46, 46, 46)
RX_SEC_SEP = (71, 71, 71)
RX_SEC_COL = (114, 114, 114)
RX_MS_COL = (95, 95, 95)
RX_BADGE_BG = (14, 99, 156)


def sec_stamp_width(d):
    return (d.textlength("[00:00:00", font=F_MONO_T)
            + d.textlength("收", font=F_TINY)
            + d.textlength("]", font=F_MONO_T))


def draw_sec_stamp(d, x, cy, stamp):
    left, cjk, right = stamp[:9], "收", stamp[10:]
    w1 = d.textlength(left, font=F_MONO_T)
    w2 = d.textlength(cjk, font=F_TINY)
    draw_text(d, (x, cy), left, F_MONO_T, fill=RX_SEC_COL, anchor="lm")
    draw_text(d, (x + w1, cy), cjk, F_TINY, fill=RX_SEC_COL, anchor="lm")
    draw_text(d, (x + w1 + w2, cy), right, F_MONO_T, fill=RX_SEC_COL, anchor="lm")


def draw_rx_demo(d, x0, y0, w):
    """按 webviewHtml.ts 的接收行样式绘制示例：固定时间列、隐藏秒占位对齐毫秒、×N 徽标。"""
    line_x = x0 + 6
    right_x = x0 + w - 6
    y = y0 + 4
    time_x = line_x + 4
    body_x = time_x + 132 + 8
    sec_w = sec_stamp_width(d)
    line_h = 17
    last = len(RX_DEMO_ROWS) - 1
    for i, (sec, ms, body, badge, sec_start) in enumerate(RX_DEMO_ROWS):
        has_top = sec_start and i > 0
        top_b = 2 if has_top else 0
        pad_t = 2 if has_top else 1
        bottom_b = 1 if i < last else 0
        total = top_b + pad_t + line_h + 1 + bottom_b
        if has_top:
            d.line([line_x, y, right_x, y + 1], fill=RX_SEC_SEP, width=2)
        cy = y + top_b + pad_t + line_h / 2
        if sec:
            draw_sec_stamp(d, time_x, cy, "[" + sec + "收]")
        draw_text(d, (time_x + sec_w + 4, cy), ms + " ms", F_MS, fill=RX_MS_COL, anchor="lm")
        bw = d.textlength(body, font=F_CODE_S)
        draw_text(d, (body_x, cy), body, F_CODE_S, fill=FG, anchor="lm")
        if badge:
            label = "×" + str(badge)
            tw = d.textlength(label, font=F_BADGE)
            bx = body_x + bw + 8
            bh = 18
            rr(d, [bx, cy - bh / 2, bx + tw + 16, cy + bh / 2], 10, fill=RX_BADGE_BG)
            draw_text(d, (bx + 8, cy), label, F_BADGE, fill=(255, 255, 255), anchor="lm")
        if bottom_b:
            d.line([line_x, y + total - 1, right_x, y + total - 1], fill=RX_SEP, width=1)
        y += total + (1 if i < last else 0)


def build_panel():
    img = Image.new("RGB", (W, PANEL_H), PANEL_BG)
    d = ImageDraw.Draw(img)

    # panel tab bar: tabs 问题 输出 调试控制台 终端 串口助手
    d.rectangle([0, 0, W, 30], fill=(37, 37, 38))
    tabs = [("问题", 58), ("输出", 58), ("调试控制台", 96), ("终端", 58), ("串口助手", 86)]
    x = 10
    for i, (label, w) in enumerate(tabs):
        active = label == "串口助手"
        if active:
            d.rectangle([x, 0, x + w, 30], fill=PANEL_BG)
            d.rectangle([x, 0, x + w, 1], fill=BLUE)
            col, fnt = FG, F_SMALL
        else:
            col, fnt = FAINT, F_SMALL
        tw = d.textlength(label, font=fnt)
        draw_text(d, (x + w / 2, 15), label, fnt, fill=col, anchor="mm")
        x += w + 4
    # right side icons
    icons = ["+", "∧", "…", "×"]
    ix = W - 110
    for ic in icons:
        draw_text(d, (ix + 12, 15), ic, F_SMALL, fill=FAINT, anchor="mm")
        ix += 26

    # --- bar 1: y=40 ---
    y1 = 40
    bx = 8
    draw_button(d, bx, y1, 84, 24, "更多设置"); bx += 92
    d.rectangle([bx, y1 + 3, bx + 1, y1 + 21], fill=(70, 70, 70)); bx += 9
    # 连接方式单按钮：大字当前模式（串口）/ 小字另一模式，紧挨不留空（与真实界面一致）
    rr(d, [bx, y1, bx + 66, y1 + 24], 3, fill=BUTTON_BG, outline=(128, 128, 128))
    draw_text(d, (bx + 8, y1 + 12), "串口", F_BTN_P, fill=BUTTON_FG, anchor="lm")
    draw_text(d, (bx + 40, y1 + 19), "/", F_TINY, fill=(119, 119, 119), anchor="mm")
    draw_text(d, (bx + 49, y1 + 19), "TCP", F_TINY, fill=(119, 119, 119), anchor="lm")
    bx += 74
    # port dropdown (grow-ish), text shortened to match the real UI dedup rule
    rr(d, [bx, y1, bx + 180, y1 + 24], 2, fill=INPUT_BG, outline=INPUT_BORDER)
    draw_text(d, (bx + 8, y1 + 12), "COM5 - USB-SERIAL CH340", F_SMALL, fill=FG, anchor="lm")
    _chevron(d, bx + 180 - 12, y1 + 12)
    bx += 188
    d.rectangle([bx, y1 + 3, bx + 1, y1 + 21], fill=(70, 70, 70)); bx += 9
    draw_text(d, (bx, y1 + 12), "波特率", F_TINY, fill=FAINT, anchor="lm"); bx += 36
    rr(d, [bx, y1, bx + 96, y1 + 24], 2, fill=INPUT_BG, outline=INPUT_BORDER)
    draw_text(d, (bx + 8, y1 + 12), "9600", F_SMALL, fill=FG, anchor="lm")
    _chevron(d, bx + 84, y1 + 12)
    bx += 104
    draw_button(d, bx, y1, 92, 24, "开始监视", primary=True); bx += 100
    # status pill
    rr(d, [bx, y1 + 2, bx + 72, y1 + 22], 10, fill=(128, 128, 128, 40), outline=(150, 150, 150, 90))
    draw_text(d, (bx + 36, y1 + 12), "未连接", F_TINY, fill=(170, 170, 170), anchor="mm")

    # --- bar 2 (receive): y=70 ---
    y2 = 70
    bx = 8
    draw_text(d, (bx, y2 + 12), "接收", F_TINY, fill=FAINT, anchor="lm"); bx += 28
    rr(d, [bx, y2, bx + 76, y2 + 24], 3, fill=BUTTON_BG, outline=(128, 128, 128))
    draw_text(d, (bx + 8, y2 + 12), "ASCII", F_BTN_P, fill=BUTTON_FG, anchor="lm")
    draw_text(d, (bx + 50, y2 + 19), "/", F_TINY, fill=(119, 119, 119), anchor="mm")
    draw_text(d, (bx + 59, y2 + 19), "HEX", F_TINY, fill=(119, 119, 119), anchor="lm"); bx += 84
    rr(d, [bx, y2, bx + 270, y2 + 24], 2, fill=INPUT_BG, outline=INPUT_BORDER)
    draw_text(d, (bx + 8, y2 + 12), "过滤接收内容（多个词用空格或逗号分隔）…", F_SMALL, fill=FAINT, anchor="lm")
    # 右侧操作组：过滤框占据剩余空间（group.grow），清空 / 保存靠右
    ax = W - 8 - 58 - 5 - 58
    draw_button(d, ax, y2, 58, 24, "清空")
    draw_button(d, ax + 63, y2, 58, 24, "保存")

    # --- output ---
    oy = 100
    rr(d, [8, oy, W - 8, oy + 120], 2, fill=OUTPUT_BG, outline=OUTPUT_BORDER)
    draw_rx_demo(d, 8, oy, W - 16)

    # --- bar 3 (send): y=228 ---
    y3 = 228
    bx = 8
    rr(d, [bx, y3, bx + 430, y3 + 24], 2, fill=INPUT_BG, outline=INPUT_BORDER)
    draw_text(d, (bx + 8, y3 + 12), "输入要发送到串口的内容，回车发送；Shift+回车换行", F_SMALL, fill=FAINT, anchor="lm")
    bx += 438
    draw_button(d, bx, y3, 66, 24, "发送", primary=True); bx += 74
    rr(d, [bx, y3, bx + 76, y3 + 24], 3, fill=BUTTON_BG, outline=(128, 128, 128))
    draw_text(d, (bx + 8, y3 + 12), "ASCII", F_BTN_P, fill=BUTTON_FG, anchor="lm")
    draw_text(d, (bx + 50, y3 + 19), "/", F_TINY, fill=(119, 119, 119), anchor="mm")
    draw_text(d, (bx + 59, y3 + 19), "HEX", F_TINY, fill=(119, 119, 119), anchor="lm"); bx += 84
    draw_button(d, bx, y3, 80, 24, "解析转义", active=True); bx += 88
    draw_button(d, bx, y3, 80, 24, "循环发送", off_strike=True); bx += 88
    rr(d, [bx, y3, bx + 66, y3 + 24], 2, fill=INPUT_BG, outline=INPUT_BORDER)
    draw_text(d, (bx + 33, y3 + 12), "1000", F_SMALL, fill=FG, anchor="mm")
    draw_text(d, (bx + 72, y3 + 12), "ms", F_TINY, fill=FAINT, anchor="lm")

    # top border line
    d.line([0, 0, W, 0], fill=(51, 51, 51), width=1)
    return img


PANEL = build_panel()


def draw_cursor(d, cx, cy, pressed=False):
    # simple arrow pointer
    s = 1.0 if not pressed else 0.82
    L = 18 * s
    pts = [(cx, cy), (cx + L * 0.9, cy + L * 0.9), (cx + L * 0.42, cy + L * 0.58),
           (cx + L * 0.6, cy + L), (cx + L * 0.78, cy + L * 0.92),
           (cx + L * 0.55, cy + L * 0.5), (cx + L * 0.85, cy + L * 0.5)]
    d.polygon(pts, fill=(255, 255, 255), outline=(40, 40, 40))


STATUS_ITEM_X0, STATUS_ITEM_X1 = 828, 936  # plug icon + 串口助手


def compose(panel_frac, cursor_xy=None, cursor_pressed=False, ring=None, status_highlight=False):
    img = EDITOR.copy()
    d = ImageDraw.Draw(img)

    # panel sits above the 22px status bar (panel bottom = H-22); clip grows upward
    if panel_frac > 0:
        shown = max(1, int(round(PANEL_H * panel_frac)))
        top = (H - 22) - shown
        crop = PANEL.crop((0, PANEL_H - shown, W, PANEL_H))
        img.paste(crop, (0, top))
        # top edge line where panel meets editor
        d = ImageDraw.Draw(img)
        d.line([0, top, W, top], fill=(51, 51, 51), width=1)

    # status bar (bottom, 22px) — always on top
    d.rectangle([0, H - 22, W, H], fill=STATUS_BG)
    draw_text(d, (880, H - 11), "串口助手", F_STATUS, fill=(255, 255, 255), anchor="mm")
    # plug (插头) glyph — 与真实状态栏 $(plug) 对齐
    px, py = 838, H - 11
    d.line([px, py - 5, px, py + 5], fill=(255, 255, 255), width=2)
    d.line([px - 4, py - 5, px + 4, py - 5], fill=(255, 255, 255), width=2)
    d.line([px - 4, py + 5, px + 4, py + 5], fill=(255, 255, 255), width=2)
    draw_text(d, (10, H - 11), "main*", F_TINY, fill=(255, 255, 255), anchor="lm")
    draw_text(d, (210, H - 11), "0 错误  0 警告", F_TINY, fill=(255, 255, 255), anchor="lm")

    if status_highlight:
        overlay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        od = ImageDraw.Draw(overlay)
        od.rounded_rectangle([STATUS_ITEM_X0, H - 22, STATUS_ITEM_X1, H], radius=3,
                               fill=(255, 255, 255, 45), outline=(255, 255, 255, 130), width=1)
        img = Image.alpha_composite(img.convert("RGBA"), overlay).convert("RGB")
        d = ImageDraw.Draw(img)

    if ring is not None:
        rx, ry, rr_ = ring
        for i in range(3):
            r = rr_ + i * 6
            d.ellipse([rx - r, ry - r, rx + r, ry + r], outline=(255, 255, 255), width=2)

    if cursor_xy is not None:
        draw_cursor(d, cursor_xy[0], cursor_xy[1], cursor_pressed)

    return img


def lerp(a, b, t):
    return a + (b - a) * t


def ease(t):
    return 1 - (1 - t) ** 3


def main():
    frames = []  # (image, duration_ms)

    def add(img, dur):
        frames.append((img, dur))

    # Phase A: idle on editor (0.9s)
    base = compose(0.0)
    add(base, 900)

    # Phase B: cursor moves from mid-editor toward status-bar item (~0.7s, 10 frames)
    start = (520, 240)
    end = (872, H - 16)
    n = 10
    for i in range(1, n + 1):
        t = i / n
        e = ease(t)
        cx, cy = lerp(start[0], end[0], e), lerp(start[1], end[1], e)
        add(compose(0.0, cursor_xy=(cx, cy)), 70)

    # Phase C: hover highlight + press (0.5s)
    for i in range(4):
        add(compose(0.0, cursor_xy=end, status_highlight=True), 90)
    add(compose(0.0, cursor_xy=(end[0] + 2, end[1] + 2), cursor_pressed=True, status_highlight=True), 140)
    # click ripple
    for i in range(3):
        add(compose(0.0, cursor_xy=end, status_highlight=True, ring=(end[0] + 8, end[1] + 8, 5 + i * 5)), 80)

    # Phase D: panel slides up (0.8s, 12 frames)
    n = 12
    for i in range(1, n + 1):
        t = i / n
        frac = ease(t)
        add(compose(frac, cursor_xy=(700, 470)), 65)

    # Phase E: settle, cursor drifts to the port dropdown, hold (1.3s)
    # panel local bar1 center y=52; canvas center y = PANEL_TOP + 52
    drop_y = PANEL_TOP + 52
    for i in range(3):
        t = i / 3
        cx, cy = lerp(700, 300, t), lerp(470, drop_y, t)
        add(compose(1.0, cursor_xy=(cx, cy)), 120)
    add(compose(1.0), 900)

    # Phase F: loop back - panel closes quickly then brief editor (0.5s)
    n = 6
    for i in range(1, n + 1):
        t = i / n
        frac = 1.0 - ease(t)
        add(compose(frac), 70)
    add(compose(0.0), 500)

    imgs = [f[0] for f in frames]
    durations = [f[1] for f in frames]
    print(f"frames={len(imgs)} total={sum(durations)}ms")

    imgs[0].save(
        OUT, save_all=True, append_images=imgs[1:],
        duration=durations, loop=0, optimize=True,
    )
    size = os.path.getsize(OUT)
    print(f"saved {OUT}  {size/1024:.0f} KiB")

    # dump a few key frames for visual QA (next to this script; delete after checking)
    qa = os.path.join(os.path.dirname(os.path.abspath(__file__)), "_qa")
    os.makedirs(qa, exist_ok=True)
    for idx in (0, 15, 22, 34, len(imgs) - 1):
        if 0 <= idx < len(imgs):
            imgs[idx].save(os.path.join(qa, f"frame{idx:02d}.png"))
    print("qa frames in", qa)


if __name__ == "__main__":
    main()
