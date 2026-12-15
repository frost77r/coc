#!/usr/bin/env python3
"""Convert the approved WebP icon inventory into PNGs at manifest paths."""
import argparse
import ctypes
import json
import os
import struct
import zlib
from pathlib import Path, PurePosixPath


def png_chunk(kind, data):
    body = kind + data
    return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body) & 0xffffffff)


def webp_to_png(source):
    lib = ctypes.CDLL("libwebp.so.7")
    lib.WebPDecodeRGBA.argtypes = [ctypes.POINTER(ctypes.c_uint8), ctypes.c_size_t,
                                   ctypes.POINTER(ctypes.c_int), ctypes.POINTER(ctypes.c_int)]
    lib.WebPDecodeRGBA.restype = ctypes.POINTER(ctypes.c_uint8)
    lib.WebPFree.argtypes = [ctypes.c_void_p]
    data = source.read_bytes()
    encoded = (ctypes.c_uint8 * len(data)).from_buffer_copy(data)
    width, height = ctypes.c_int(), ctypes.c_int()
    decoded = lib.WebPDecodeRGBA(encoded, len(data), ctypes.byref(width), ctypes.byref(height))
    if not decoded or width.value < 1 or height.value < 1:
        raise ValueError(f"invalid or undecodable WebP: {source}")
    try:
        stride = width.value * 4
        pixels = ctypes.string_at(decoded, stride * height.value)
    finally:
        lib.WebPFree(decoded)
    scanlines = b"".join(b"\0" + pixels[y * stride:(y + 1) * stride]
                         for y in range(height.value))
    header = struct.pack(">IIBBBBB", width.value, height.value, 8, 6, 0, 0, 0)
    png = (b"\x89PNG\r\n\x1a\n" + png_chunk(b"IHDR", header)
           + png_chunk(b"IDAT", zlib.compress(scanlines, 9)) + png_chunk(b"IEND", b""))
    return png


def safe_relative(value):
    path = PurePosixPath(value)
    if path.is_absolute() or ".." in path.parts or len(path.parts) < 2:
        raise ValueError(f"unsafe icon path: {value}")
    return Path(*path.parts)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("inventory", type=Path, help="/root/coc-icons")
    parser.add_argument("icon_root", type=Path, help="/opt/coc-api/public/icons")
    parser.add_argument("default_badge", type=Path, help="repository images/default-badge.png")
    args = parser.parse_args()

    entries = json.loads((args.inventory / "icon-list.json").read_text(encoding="utf-8"))
    manifest = json.loads((Path(__file__).resolve().parents[1] / "data/icon-manifest.json")
                          .read_text(encoding="utf-8"))
    manifest_paths = {safe_relative(value).as_posix()
                      for category, values in manifest.items()
                      if category != "fallback" and isinstance(values, dict)
                      for value in values.values() if value}
    deployed = set()
    total_bytes = 0
    for entry in entries:
        source = args.inventory / safe_relative(entry["file"])
        rel = safe_relative(entry["rel_path"])
        relative = rel.as_posix()
        if relative not in manifest_paths:
            raise ValueError(f"inventory path missing from manifest: {relative}")
        if relative in deployed:
            raise ValueError(f"duplicate deployment path: {relative}")
        deployed.add(relative)
        if entry["category"] == "misc":
            if entry["key"] != "default-badge" or relative != "images/default-badge.png":
                raise ValueError(f"unexpected misc entry: {entry}")
        if not source.is_file():
            raise FileNotFoundError(source)
        image = webp_to_png(source)
        target = args.icon_root / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(image)
        if entry["key"] == "default-badge":
            args.default_badge.parent.mkdir(parents=True, exist_ok=True)
            args.default_badge.write_bytes(image)
        total_bytes += len(image)

    if deployed != manifest_paths:
        raise ValueError(f"manifest/inventory mismatch: missing={sorted(manifest_paths-deployed)}, "
                         f"extra={sorted(deployed-manifest_paths)}")
    if len(entries) != 224 or len(deployed) != 224:
        raise ValueError(f"unexpected inventory size: {len(entries)} entries, {len(deployed)} manifest paths")
    print(f"Deployed {len(deployed)} real icons; total PNG size {total_bytes} bytes")


if __name__ == "__main__":
    main()
