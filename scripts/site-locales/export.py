import os
from pathlib import Path
import subprocess

root = Path("screens")
locales = Path(__file__).with_name("locales.txt").read_text().split()
# The overview's screens, then the homepage's one day (testDay) with the whole rest between two sets.
names = ("training", "readiness-parts", "gym-day", "food-day", "sleep-need", "health",
         "today", "sleep", "week-plan", "bedtime", "training-set", "training-set-2", *(f"training-rest-{i}" for i in range(9)), "coach", "today-cards")
if os.environ.get("ONLY") == "views":
    names = ("coach", "today-cards")
for locale in locales:
    lang = locale.split("_")[0]
    folder = root / "web" / lang
    folder.mkdir(parents=True, exist_ok=True)
    for suffix in ("", "-dark"):
        images = []
        for name in names:
            stem = name + suffix
            src = root / "originals" / lang / (stem + ".png")
            dst = folder / (stem + ".webp")
            width, height, deviation = subprocess.check_output([
                "magick", str(src), "-gravity", "north", "-chop", "0x170",
                "-format", "%w %h %[fx:standard_deviation]", "info:"
            ], text=True).split()
            if (width, height) != ("1206", "2452") or float(deviation) < 0.01:
                raise SystemExit(f"Unexpected size or blank screen: {src}")
            subprocess.run(["magick", str(src), "-gravity", "north", "-chop", "0x170",
                            "-filter", "Lanczos", "-resize", "600x", "-quality", "80",
                            "-define", "webp:method=6", str(dst)], check=True)
            images.append(str(dst))
        subprocess.run(["magick", "montage", *images, "-tile", "7x", "-geometry", "320x660+3+3",
                        str(root / (lang + suffix + ".jpg"))], check=True)
