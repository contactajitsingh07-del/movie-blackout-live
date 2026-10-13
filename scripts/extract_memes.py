#!/usr/bin/env python3
"""Extract the 20 meme illustrations from the Movie Blackout deck.

Usage:  python3 scripts/extract_memes.py path/to/Movie_Blackout_with_Meme_Images.pptx

Each "CASE FILE" slide in the deck embeds exactly one illustration. This script
walks the slides in order, pulls each embedded image out of its own slide
(no contact sheet), upscales it 2x with Lanczos resampling for crisper display,
and writes optimized WebP files to public/assets/memes/case-NN.webp.

File names deliberately use the deck's case order (case-01 ... case-20) rather
than movie titles, because image URLs are visible to players and must never
leak the answer.
"""
from __future__ import annotations

import io
import json
import sys
from pathlib import Path

from PIL import Image, ImageFilter
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "public" / "assets" / "memes"
MANIFEST = ROOT / "src" / "data" / "meme-manifest.json"

# Deck case order -> question slug, plus answer-free alt text.
CASES = [
    ("H01", "Two-button meme: a sweating man dabs his forehead while choosing between a red button and a blue button."),
    ("H02", "Expectation vs reality split: a relaxed worker on a sunny beach beside the same person exhausted at a cluttered desk at night."),
    ("B01", "Distracted boyfriend meme: a man on a city street turns to look at another woman while his partner looks on, shocked."),
    ("H03", "Galaxy brain meme: four glowing brains in a row, each brighter and more cosmic than the last."),
    ("B02", "Group chat leak: a phone bursting with message bubbles and profile pictures as the chat spills out of the screen."),
    ("H04", "This is fine meme: a cartoon dog in a hat sits calmly at a table with a mug while the room around him is on fire."),
    ("B03", "UNO reverse card: a red reverse card with two curved arrows flips the situation back."),
    ("H05", "Always has been meme: one astronaut looks at Earth while a second astronaut stands behind him holding a gun."),
    ("H06", "Pointing Spider-Men meme: three identical red-and-blue costumed heroes point accusingly at each other."),
    ("B04", "Change my mind meme: a man sits at an outdoor table with a mug behind a blank sign, ready to debate."),
    ("H07", "Red string board: a cork board covered in photos, notes and newspaper clippings connected by red string around a silhouette."),
    ("B05", "Family group chat: a phone full of green message bubbles surrounded by relatives' faces, hearts and laughing emoji."),
    ("B06", "Red flag meme: a thoughtful young man rests his chin in his hand in front of a long row of red flags."),
    ("H08", "I have a plan meme: four panels of a man presenting a plan with a lightbulb, gears, a rising chart and finally a red cross."),
    ("B07", "Main character syndrome: a lone figure with a backpack stands heroically on a rock above a city skyline at sunset."),
    ("H09", "Office meme: a tired employee in a shirt and tie stares blankly from a desk in an open-plan office."),
    ("B08", "It was me all along reveal: a smiling man in black adjusts his hair while a hooded figure lurks in the shadows behind him."),
    ("H10", "Too much coffee meme: a frazzled, wide-eyed man surrounded by towers of coffee cups."),
    ("B09", "Touch grass meme: a man with a backpack leaves a dark room of monitors and steps through a door into a sunny green field."),
    ("B10", "New phone, who dis meme: a confused young man holds a phone while a large screen shows an unread message and question marks."),
]

SCALE = 2


def main(pptx_path: str) -> None:
    prs = Presentation(pptx_path)
    images: list[bytes] = []
    for slide in prs.slides:
        pics = [s for s in slide.shapes if s.shape_type == MSO_SHAPE_TYPE.PICTURE]
        title = " ".join(
            s.text_frame.text for s in slide.shapes if s.has_text_frame
        )
        if "CASE FILE" in title and pics:
            images.append(pics[0].image.blob)
    if len(images) != len(CASES):
        sys.exit(f"Expected {len(CASES)} case-file images, found {len(images)}")

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    manifest = []
    for idx, (blob, (slug, alt)) in enumerate(zip(images, CASES), start=1):
        im = Image.open(io.BytesIO(blob)).convert("RGB")
        w, h = im.size
        # Normalize to a fixed 2:1 aspect so the frame never shifts layout.
        target_h = round(w / 2)
        if h != target_h:
            top = max(0, (h - target_h) // 2)
            im = im.crop((0, top, w, top + target_h))
        im = im.resize((w * SCALE, target_h * SCALE), Image.LANCZOS)
        im = im.filter(ImageFilter.UnsharpMask(radius=1.2, percent=60, threshold=2))
        name = f"case-{idx:02d}.webp"
        im.save(OUT_DIR / name, "WEBP", quality=84, method=6)
        manifest.append(
            {
                "assetId": f"case-{idx:02d}",
                "path": f"/assets/memes/{name}",
                "alt": alt,
                "questionSlug": slug,
                "width": im.size[0],
                "height": im.size[1],
                "bytes": (OUT_DIR / name).stat().st_size,
                "attribution": "Generated illustration supplied with the Movie Blackout presentation deck (internal event use).",
            }
        )
        print(f"{name}  {slug}  {im.size}  {(OUT_DIR / name).stat().st_size // 1024} KB")

    MANIFEST.parent.mkdir(parents=True, exist_ok=True)
    MANIFEST.write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"Wrote {MANIFEST.relative_to(ROOT)}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
