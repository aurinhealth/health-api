"""The homepage's pictures (src/site-home.js) from the "Localized website screens" artifact.

python3 scripts/site-home-pictures.py <unzipped Aurin-localized>

Takes the full light screens with their status bar (originals/<lang>/*.png, 1206 x 2622) into
public/site/home/app[/cs]: the phones, Today's two cards, the coach's chat without its messages and the rest
between two sets, whose clock runs on the page. Its figures are cut from the app's own screens, so every digit is
the app's. A screen missing from the artifact keeps the picture it has. Needs Pillow.
"""
import sys
from pathlib import Path
from PIL import Image, ImageChops

SIZE = (1206, 2622)
WIDTH = 900
BAR = 170                       # the status bar's height
PHONES = ("today", "sleep", "food-day", "health", "gym-day", "training-set", "training-set-2", "coach")
# In today-cards.png: the three dials, and the coach's card down to its advice.
CARDS = {"en": {"signals": (63, 1425, 1145, 1850), "advice": (63, 1892, 1145, 2335)},
         "cs": {"signals": (63, 1425, 1145, 1889), "advice": (63, 1931, 1145, 2374)}}
# The rest's clock on the button and on the line between the sets.
CLOCKS = {"rest-clock": (679, 2349, 897, 2486), "rest-chip": (551, 1253, 655, 1304)}
CHAT = (340, 2255)              # the coach's messages, between the chat's header and its text field


def save(image, path, width=None, **options):
    path.parent.mkdir(parents=True, exist_ok=True)
    if width:
        image = image.resize((width, round(image.height * width / image.width)), Image.LANCZOS)
    image.save(path, "WEBP", method=6, **(options or {"quality": 82}))


def glyphs(mask):
    """Where each figure of the clock starts and ends."""
    columns = [max(mask.crop((x, 0, x + 1, mask.height)).tobytes()) > 70 for x in range(mask.width)] + [False]
    found, start = [], None
    for x, ink in enumerate(columns):
        if ink and start is None:
            start = x
        elif not ink and start is not None:
            found.append((start, x))
            start = None
    return found


def rest(screens, target):
    """Rows 0 to 8 are 1:29 to 0:09 as taken every ten seconds, rows 9 to 13 the last five seconds."""
    for name, box in CLOCKS.items():
        masks = [s.crop(box).getchannel("R").point(lambda v: max(0, min(255, round((v - 75) * 255 / 163)))) for s in screens]
        places = [glyphs(m) for m in masks]
        assert all(len(p) == 4 for p in places), (name, places)
        last = places[8][3]
        rows = list(masks)
        for tens in range(5, 0, -1):            # the 5 of 0:59 stands where 0:05 needs it
            source = 8 - tens
            start, end = places[source][2]
            figure = masks[source].crop((start - 1, 0, end + 1, masks[source].height))
            row = masks[8].copy()
            row.paste(0, (last[0] - 1, 0, last[1] + 1, row.height))
            row.paste(figure, (round((last[0] + last[1] - figure.width) / 2), 0))
            rows.append(row)
        w, h = rows[0].size
        sheet = Image.new("L", (w, h * len(rows)))
        for i, row in enumerate(rows):
            sheet.paste(row, (0, i * h))
        ink = Image.new("RGBA", sheet.size, (246, 243, 236, 0))
        ink.putalpha(sheet)
        save(ink, target / (name + ".webp"), lossless=True)
    still = screens[0].copy()
    still.paste((23, 19, 16), (672, 2353, 885, 2482))
    still.paste((30, 106, 82), CLOCKS["rest-chip"])
    still.paste((252, 250, 248), (100, 1262, 126, 1292))
    pixels = still.load()
    for y in range(2330, 2506):                 # the first second of green on the button
        for x in range(257, 304):
            r, g, _ = pixels[x, y]
            if g > r + 18 and r < 70:
                pixels[x, y] = (23, 19, 16)
    save(still, target / "rest.webp", WIDTH)


def main(root):
    out = Path(__file__).resolve().parent.parent / "public/site/home/app"
    for lang in ("en", "cs"):
        source, target = root / "originals" / lang, out if lang == "en" else out / lang

        def screen(name):
            path = source / (name + ".png")
            if not path.exists():
                return None
            image = Image.open(path).convert("RGB")
            assert image.size == SIZE, path
            return image

        for name in PHONES:
            image = screen(name)
            if image is None:
                continue
            if name == "coach":
                # The chat is drawn by a test without the system's status bar: it gets the same one as Today.
                bar = Image.open(target / "today.webp").convert("RGB").resize(SIZE, Image.LANCZOS).crop((0, 0, SIZE[0], BAR))
                paper = bar.crop((0, 0, 1, BAR)).resize(bar.size)
                image.paste(ImageChops.multiply(image.crop((0, 0, SIZE[0], BAR)), ImageChops.invert(ImageChops.subtract(paper, bar))), (0, 0))
                empty = image.copy()
                empty.paste(image.crop((4, CHAT[0], 5, CHAT[1])).resize((SIZE[0], CHAT[1] - CHAT[0])), (0, CHAT[0]))
                save(empty, target / "coach-empty.webp", WIDTH)
            save(image, target / (name + ".webp"), WIDTH)
        cards = screen("today-cards")
        if cards:
            for name, box in CARDS[lang].items():
                save(cards.crop(box), target / (name + ".webp"), WIDTH)
        pauses = [screen(f"training-rest-{i}") for i in range(9)]
        if all(pauses):
            rest(pauses, target)


if __name__ == "__main__":
    main(Path(sys.argv[1]))
