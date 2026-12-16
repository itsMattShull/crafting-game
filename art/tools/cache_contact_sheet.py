"""Contact sheet of all caches (closed | open per row pair). python cache_contact_sheet.py  -> art/previews/caches/contact_sheet.png (+ .jpg)"""
import os, sys, json
from PIL import Image, ImageDraw, ImageFont
ROOT = os.path.expanduser("~/Projects/regrowth-game/art"); P = os.path.join(ROOT, "previews", "caches")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from glb_report import rep
ITEMS = [("salvage_crate_a", ("closed", "open")), ("salvage_crate_b", ("closed", "open")), ("salvage_crate_c", ("closed", "open")), ("field_locker", ("closed", "open")),
         ("seed_box", ("closed", "open")), ("dust_mound", ("closed", "open")), ("warden_cache", ("closed", "open")), ("annex_strongbox", ("closed", "open"))]
W, H = 800, 450; cols = 4
try: F = ImageFont.truetype("arial.ttf", 26); Fs = ImageFont.truetype("arial.ttf", 19)
except Exception: F = Fs = ImageFont.load_default()
rows = (len(ITEMS) * 2 + cols - 1) // cols
sheet = Image.new("RGB", (W * cols, H * rows), (20, 17, 14)); d = ImageDraw.Draw(sheet)
n = 0
for cid, states in ITEMS:
    g = rep(os.path.join(ROOT, "export", f"cache_{cid}.glb"))
    for st in states:
        im = Image.open(os.path.join(P, f"{cid}_{st}.png")).convert("RGB").resize((W, H), Image.LANCZOS)
        x, y = (n % cols) * W, (n // cols) * H; sheet.paste(im, (x, y))
        d.rectangle((x, y, x + 330, y + 38), fill=(0, 0, 0)); d.text((x + 8, y + 5), f"{cid}  [{st}]", fill=(240, 220, 190), font=Fs)
        if st == states[0]: d.text((x + 8, y + H - 30), f"{g['tris']} tris, {g['bytes'] // 1024} KB glb", fill=(255, 255, 255), font=Fs, stroke_width=2, stroke_fill=(0, 0, 0))
        n += 1
sheet.save(os.path.join(P, "contact_sheet.png")); sheet.convert("RGB").save(os.path.join(P, "contact_sheet.jpg"), quality=88)
print("sheet", sheet.size)
