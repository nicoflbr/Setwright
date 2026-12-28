"""Draws the logo (three rising bars) in all sizes the program and the installer need. Needs Pillow."""
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
BARS = ((0.23, 0.34, "#79c3e6"), (0.43, 0.50, "#c6f3c0"), (0.63, 0.66, "#f5c27f"))  # left edge, height, colour
SCALE = 8


def logo(size, background="#0a0a0a", radius=0.23):
    big = size * SCALE
    image = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((0, 0, big - 1, big - 1), radius * big, fill=background)
    for left, height, colour in BARS:
        draw.rounded_rectangle((left * big, (0.82 - height) * big, (left + 0.14) * big, 0.82 * big), 0.045 * big, fill=colour)
    return image.resize((size, size), Image.LANCZOS)


def main():
    assets = ROOT / "assets"
    assets.mkdir(exist_ok=True)
    logo(256).save(ROOT / "setwright" / "web" / "icon.png", optimize=True)
    logo(512).save(assets / "logo.png", optimize=True)
    sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]
    images = [logo(s) for s in sizes]
    images[-1].save(assets / "setwright.ico", sizes=[(s, s) for s in sizes], append_images=images[:-1])
    for name, size in (("wizard-small.bmp", 55), ("wizard-small-2x.bmp", 110)):
        flat = Image.new("RGB", (size, size), "white")
        icon = logo(size)
        flat.paste(icon, (0, 0), icon)
        flat.save(assets / name)


if __name__ == "__main__":
    main()
