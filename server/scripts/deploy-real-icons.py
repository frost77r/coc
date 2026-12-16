#!/usr/bin/env python3
"""Copy approved WebP icons to the manifest's WebP paths without transcoding."""
import argparse
import json
import shutil
from pathlib import Path, PurePosixPath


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
        # Inventory keeps the historical PNG rel_path; deployment follows the
        # manifest extension so WebP can be served without transcoding. The
        # hard-coded fallback badge remains a real PNG for existing clients.
        relative = rel.as_posix() if entry["key"] == "default-badge" else rel.with_suffix('.webp').as_posix()
        if relative not in manifest_paths:
            raise ValueError(f"inventory path missing from manifest: {relative}")
        if relative in deployed:
            raise ValueError(f"duplicate deployment path: {relative}")
        deployed.add(relative)
        if entry["category"] == "misc":
            if entry["key"] != "default-badge" or rel.as_posix() != "images/default-badge.png":
                raise ValueError(f"unexpected misc entry: {entry}")
        if not source.is_file():
            raise FileNotFoundError(source)
        target = args.icon_root / Path(relative)
        if entry["key"] == "default-badge":
            if not target.is_file() or not args.default_badge.is_file():
                raise FileNotFoundError("preserved PNG default badge is required")
            total_bytes += target.stat().st_size
            continue
        if entry["key"] == "default-badge":
            if not target.is_file() or not args.default_badge.is_file():
                raise FileNotFoundError("preserved PNG default badge is required")
            total_bytes += target.stat().st_size
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, target)
        old_png = args.icon_root / Path(relative[:-5] + ".png")
        if old_png.exists():
            old_png.unlink()
        total_bytes += target.stat().st_size

    if deployed != manifest_paths:
        raise ValueError(f"manifest/inventory mismatch: missing={sorted(manifest_paths-deployed)}, "
                         f"extra={sorted(deployed-manifest_paths)}")
    if len(entries) != 224 or len(deployed) != 224:
        raise ValueError(f"unexpected inventory size: {len(entries)} entries, {len(deployed)} manifest paths")
    print(f"Deployed {len(deployed)} real icons; total WebP/PNG size {total_bytes} bytes")


if __name__ == "__main__":
    main()
