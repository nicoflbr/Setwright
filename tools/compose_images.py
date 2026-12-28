"""Builds docs/images/story-images.png and social-preview.png from the results of screenshots.mjs. Needs Pillow."""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
IMAGES = ROOT / "docs" / "images"


def font(name, size):
    return ImageFont.truetype("C:/Windows/Fonts/" + name, size)


def stories():
    height, gap = 1100, 40
    width = round(1080 * height / 1920)
    canvas = Image.new("RGB", (2 * width + 3 * gap, height + 2 * gap), "#101010")
    for i, name in enumerate(("story-workout.png", "story-totals.png")):
        image = Image.open(IMAGES / name).convert("RGB").resize((width, height), Image.LANCZOS)
        canvas.paste(image, (gap + i * (width + gap), gap))
        (IMAGES / name).unlink()
    canvas.save(IMAGES / "story-images.png", optimize=True)


def phone():
    width, height, gap = 390, 780, 36
    canvas = Image.new("RGB", (3 * width + 4 * gap, height + 2 * gap), "#101010")
    corners = Image.new("L", (width, height), 0)
    ImageDraw.Draw(corners).rounded_rectangle((0, 0, width - 1, height - 1), 34, fill=255)
    for i, name in enumerate(("phone-exercise.png", "phone-rest.png", "phone-overview.png")):
        image = Image.open(IMAGES / name).convert("RGB").resize((width, height), Image.LANCZOS)
        canvas.paste(image, (gap + i * (width + gap), gap), corners)
        (IMAGES / name).unlink()
    canvas.save(IMAGES / "phone.png", optimize=True)


def social_preview():
    canvas = Image.new("RGB", (1280, 640), "#000")
    draw = ImageDraw.Draw(canvas)
    logo = Image.open(ROOT / "assets" / "logo.png").resize((110, 110), Image.LANCZOS)
    canvas.paste(logo, (70, 150), logo)
    draw.text((205, 150), "Setwright", font=font("seguisb.ttf", 84), fill="#f5f5f5")
    draw.text((72, 300), "Strength training,\nset by set.", font=font("segoeui.ttf", 50), fill="#f5f5f5")
    draw.text((72, 460), "Plans in Excel. Data on your PC.", font=font("segoeui.ttf", 30), fill="#9a9a9a")
    shot = Image.open(IMAGES / "workout.png").convert("RGB")
    canvas.paste(shot.resize((900, round(shot.height * 900 / shot.width)), Image.LANCZOS), (660, 90))
    canvas.save(IMAGES / "social-preview.png", optimize=True)


if __name__ == "__main__":
    stories()
    phone()
    social_preview()
