"""The screens the app opens in the homepage's day on the dial (public/site/home/home.js), from real captures.

python3 scripts/site-home-reel.py <unzipped Aurin-localized> <unzipped Aurin-screens>

The first artifact has the plain screens (originals/<lang>/*.png), the second one the pictures of the smoke test
(smoke/*.png). Both are 1206 x 2622. The coach's question and answer are cut from the app's own chat and drawn on its
own background; the measures printed at the end belong to TALK in src/site-home.js. The long English screens that
scroll (readiness, sleep, tonight and their title and buttons) are joined by hand from scrolled captures and stay as
they are; the readiness one ends above the coach's card, whose text changes with the sample day. Check the Czech
sleep-need after a new capture: "Naplánovat noc" must lie where DAY in home.js taps (y 1503). Needs Pillow and NumPy.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parent.parent / "public/site/home/reel"
TOP, BOTTOM = 372, 2262         # the chat between its header and its text field
FIELD = (2290, 2405)            # the text field's words
SMOKE = {"en": ("4-33-jidlo-2", "4-36-kouc-odpoved", "4-38-kouc-odpoved-3", "4-39-kouc-odpoved-4"),
         "cs": ("2-05-jidlo-sbaleny-pruh", "5-23-kouc-odpoved", "5-25-kouc-odpoved-3", "5-26-kouc-odpoved-4")}
PLAIN = {"en": {"training": "training", "week": "week-plan"},
         "cs": {"training": "training", "week": "week-plan", "readiness": "readiness-parts", "sleep": "sleep-need", "tonight": "bedtime"}}


def read(path):
    return np.asarray(Image.open(path).convert("RGB")).copy()


def background(a, top, bottom, left=0, right=1206):
    """Paints the rows with the colours found at their two ends."""
    l = a[top:bottom, 12:20].mean(1) if left < 9 else a[top:bottom, left - 6:left + 1].mean(1)
    r = a[top:bottom, 1186:1194].mean(1) if right > 1189 else a[top:bottom, right:right + 7].mean(1)
    t = np.linspace(0, 1, right - left)[None, :, None]
    a[top:bottom, left:right] = (l[:, None] * (1 - t) + r[:, None] * t).astype(np.uint8)


def ink(a):
    """The chat's texts and bubbles alone, white where there is only background."""
    paper = a.copy()
    background(paper, TOP, BOTTOM)
    share = np.clip(a / np.maximum(paper, 1), 0, 1)
    return (np.where(share > .992, 1, share) * 255).astype(np.uint8)


def rows(a, start):
    """Where each line of the chat starts and ends."""
    found = np.where((a[start:BOTTOM].min(2) < 235).any(1))[0] + start
    return [(int(p[0]), int(p[-1])) for p in np.split(found, np.where(np.diff(found) > 14)[0] + 1)]


def moved(before, after):
    """How far the chat moved up between two captures."""
    def off(d):
        return np.abs(before[420 + d:2020, 70:1130:3].astype(int) - after[420:2020 - d, 70:1130:3]).mean()
    return min(range(300, 800), key=off)


def main(localized, screens):
    talk = {}
    for lang, (meals, clean, before, after) in SMOKE.items():
        def save(a, name, quality=84):
            path = OUT / ("" if lang == "en" else lang) / (name + ".webp")
            path.parent.mkdir(parents=True, exist_ok=True)
            image = Image.fromarray(a)
            image.resize((round(image.width * 900 / 1206), round(image.height * 900 / 1206)), Image.LANCZOS).save(path, "WEBP", quality=quality, method=6)

        def smoke(name):
            return read(screens / "smoke" / (name + ".png"))

        for name, source in PLAIN[lang].items():
            a = read(localized / "originals" / lang / (source + ".png"))
            a[380:, 1174:] = a[380:, 1168:1169]         # the scroll bar
            save(a, name)
        a = smoke(meals)
        a[:, 1174:] = a[:, 1168:1169]
        save(a, "meals")

        paper = smoke(clean)
        background(paper, TOP, BOTTOM)
        field = paper[FIELD[0]:FIELD[1], 190:980].astype(int)
        words = np.where(np.abs(field - np.median(field, 1, keepdims=True)).max(2).max(0) > 14)[0]
        left, right = 190 + int(words[0]) - 14, 190 + int(words[-1]) + 14
        save(paper[FIELD[0]:FIELD[1], left:right].copy(), "coach-ph", 92)
        background(paper, *FIELD, left, right)
        save(paper, "coach", 88)

        first, second = smoke(before), smoke(after)
        by, first, second = moved(first, second), ink(first), ink(second)
        lines = rows(second, 1300)
        ask = [r for r in lines if 90 < r[1] - r[0] < 150 and r[0] > 1450][-1]
        mark, *answer, icons = [r for r in lines if r[0] > ask[1]]
        end = rows(first, 1300)[-1][0] - 20             # without the icons under the last answer
        start, stop = mark[0] - 26, min(icons[1] + 20, 2255)
        save(first[TOP:end], "coach-old", 88)
        save(second[ask[0] - 8:ask[1] + 9], "coach-q", 88)
        save(second[start:stop], "coach-a", 88)

        typed = second[ask[0] + 14:ask[1] - 14, 60:1190].astype(float)
        typed = np.clip(typed / np.median(typed[:, 700:1080].reshape(-1, 3), 0), 0, 1)
        dark = np.where((typed.min(2) < .55).any(0))[0]
        typed = typed[:, dark[0] - 6:dark[-1] + 8]
        save((np.where(typed > .985, 1, typed) * 255).astype(np.uint8), "coach-type", 92)

        ends = []
        for i, (top, bottom) in enumerate(answer):
            below = answer[i + 1][0] if i + 1 < len(answer) else bottom + 24
            wide = int(np.where((second[top:bottom, 40:1190].min(2) < 200).any(0))[0][-1]) + 50
            ends.append([round(((bottom + below) / 2 - start) / (stop - start), 3), wide])
        talk[lang] = {"by": by, "old": end - TOP, "q": ask[0] - 8, "a": start, "ph": [left, right - left], "type": typed.shape[1], "lines": ends}
    print(json.dumps(talk))


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
