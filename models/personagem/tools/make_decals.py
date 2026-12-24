"""Desenha os logos nítidos (RGBA) que substituem os borrados da textura do Tripo.

Uso: python -I make_decals.py <pasta_saida>
"""
import os
import sys

from PIL import Image, ImageDraw, ImageFont

out = sys.argv[1]
os.makedirs(out, exist_ok=True)
FONTS = 'C:/Windows/Fonts/'
WHITE = (222, 222, 220, 255)


def fit_text(text, font_file, width, height, fill):
    """Texto recortado na própria caixa e esticado para (width, height)."""
    font = ImageFont.truetype(FONTS + font_file, 400)
    box = font.getbbox(text)
    tile = Image.new('RGBA', (box[2] - box[0], box[3] - box[1]), (0, 0, 0, 0))
    ImageDraw.Draw(tile).text((-box[0], -box[1]), text, font=font, fill=fill)
    return tile.resize((width, height), Image.LANCZOS)


def vans():
    """Marca "VANS" com o braço do V esticado sobre as letras."""
    img = Image.new('RGBA', (1000, 400), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    draw.polygon([(0, 95), (110, 95), (170, 268), (250, 15), (995, 15), (995, 75), (335, 75),
                  (228, 390), (112, 390)], fill=WHITE)
    img.alpha_composite(fit_text('ANS', 'arialbd.ttf', 660, 280, WHITE), (330, 110))
    img.save(os.path.join(out, 'vans.png'))


def adidas():
    """Três barras inclinadas sobre o nome."""
    img = Image.new('RGBA', (1000, 900), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    for bottom, top, height in ((60, 60, 190), (330, 250, 390), (600, 440, 590)):
        rise = height
        lean = rise * 0.56
        base = 620
        draw.polygon([(bottom + 40, base), (bottom + 250, base),
                      (bottom + 250 - lean, base - rise), (bottom + 40 - lean, base - rise)], fill=WHITE)
    box = img.getbbox()
    bars = img.crop(box).resize((820, 560), Image.LANCZOS)
    img = Image.new('RGBA', (1000, 900), (0, 0, 0, 0))
    img.alpha_composite(bars, (90, 0))
    img.alpha_composite(fit_text('adidas', 'GOTHICB.TTF', 990, 310, WHITE), (5, 580))
    img.save(os.path.join(out, 'adidas.png'))


def tongue():
    """Etiqueta branca da língua do tênis."""
    img = Image.new('RGBA', (600, 450), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    draw.rounded_rectangle([0, 0, 599, 449], radius=50, fill=(225, 224, 220, 255))
    img.alpha_composite(fit_text('VANS', 'arialbd.ttf', 460, 170, (25, 25, 25, 255)), (70, 80))
    img.alpha_composite(fit_text('OFF THE WALL', 'arial.ttf', 440, 60, (60, 60, 60, 255)), (80, 310))
    img.save(os.path.join(out, 'etiqueta.png'))


vans()
adidas()
tongue()
