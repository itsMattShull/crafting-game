"""
Shrink the textures embedded in Meshopt-compressed GLBs: re-encode each image as JPEG (or PNG when it really has
alpha) at no more than MAX_SIZE pixels, and rebuild the BIN chunk. Geometry bytes are copied untouched, so the
Meshopt streams and every accessor stay valid. The exporter embeds 2048 px PNG ambient-occlusion maps, which is
~2 MB per machine; AO is low-frequency, so a 1024 px JPEG looks the same and costs ~100 KB.

    python tools/shrink_glb_textures.py file.glb [more.glb ...]    (rewrites in place; safe to run twice)

SMALL (a regular expression on image names) holds those images to SMALL_SIZE instead: maps that barely show the
difference, at a quarter of the graphics memory.
"""

import io
import json
import re
import struct
import sys

from PIL import Image

import os
MAX_SIZE = int(os.environ.get("MAX_SIZE", "1024"))
JPEG_QUALITY = int(os.environ.get("JPEG_QUALITY", "88"))
SMALL = os.environ.get("SMALL", "")
SMALL_SIZE = int(os.environ.get("SMALL_SIZE", "1024"))


def read_glb(path):
    data = open(path, "rb").read()
    magic, version, _ = struct.unpack_from("<4sII", data, 0)
    assert magic == b"glTF" and version == 2
    jlen, jtype = struct.unpack_from("<I4s", data, 12)
    assert jtype == b"JSON"
    doc = json.loads(data[20 : 20 + jlen])
    off = 20 + jlen
    blen, btype = struct.unpack_from("<I4s", data, off)
    assert btype == b"BIN\x00"
    return doc, data[off + 8 : off + 8 + blen]


def write_glb(path, doc, blob):
    js = json.dumps(doc, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    blob += b"\x00" * (-len(blob) % 4)
    total = 12 + 8 + len(js) + 8 + len(blob)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, total))
        f.write(struct.pack("<I4s", len(js), b"JSON") + js)
        f.write(struct.pack("<I4s", len(blob), b"BIN\x00") + blob)


def reencode(raw, max_size):
    im = Image.open(io.BytesIO(raw))
    im.load()
    if im.mode in ("I;16", "I", "F"):
        im = im.convert("L")
    if max(im.size) > max_size:
        k = max_size / max(im.size)
        im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
    out = io.BytesIO()
    has_alpha = im.mode in ("RGBA", "LA") and im.getchannel("A").getextrema()[0] < 255
    if has_alpha:
        im.save(out, "PNG", optimize=True)
        return out.getvalue(), "image/png"
    if im.mode not in ("RGB", "L"):
        im = im.convert("RGB")
    im.save(out, "JPEG", quality=JPEG_QUALITY, optimize=True, subsampling=0)
    return out.getvalue(), "image/jpeg"


def shrink(path):
    doc, blob = read_glb(path)
    views = doc["bufferViews"]
    new_images = {}
    for img in doc.get("images", []):
        bv = img["bufferView"]
        v = views[bv]
        raw = blob[v.get("byteOffset", 0) : v.get("byteOffset", 0) + v["byteLength"]]
        small = SMALL and re.search(SMALL, img.get("name", ""))
        out, mime = reencode(raw, SMALL_SIZE if small else MAX_SIZE)
        if len(out) < len(raw):
            new_images[bv] = out
            img["mimeType"] = mime
    if not new_images:
        return 0, 0
    # collect every byte range of buffer 0 in file order, swapping in the new image bytes
    ranges = []  # (old_start, bytes, setter)
    for i, v in enumerate(views):
        ext = v.get("extensions", {}).get("EXT_meshopt_compression")
        if ext and ext["buffer"] == 0:
            ranges.append((ext["byteOffset"], blob[ext["byteOffset"] : ext["byteOffset"] + ext["byteLength"]], ext, i))
        elif not ext and v["buffer"] == 0:
            start = v.get("byteOffset", 0)
            data = new_images.get(i, blob[start : start + v["byteLength"]])
            ranges.append((start, data, v, i))
    ranges.sort(key=lambda r: r[0])
    out = bytearray()
    for _, data, holder, i in ranges:
        out += b"\x00" * (-len(out) % 4)
        holder["byteOffset"] = len(out)
        holder["byteLength"] = len(data)
        out += data
    before = len(blob)
    doc["buffers"][0]["byteLength"] = len(out)
    write_glb(path, doc, bytes(out))
    return before, len(out)


if __name__ == "__main__":
    for p in sys.argv[1:]:
        a, b = shrink(p)
        print(f"{p}: {a // 1024} KB -> {b // 1024} KB" if a else f"{p}: unchanged")
