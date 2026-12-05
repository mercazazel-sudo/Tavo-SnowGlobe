"""Собирает dist/winter-snow-globe.tpg из src/ и js-src/."""
import json
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "dist" / "winter-snow-globe.tpg"


def main() -> int:
    try:
        src = ROOT / "src"
        script = "\n".join((ROOT / "js-src" / name).read_text(encoding="utf-8") for name in ("snow.js", "widget.js"))
        script = "(() => {\n'use strict';\n" + script + "})();\n"
        (src / "js").mkdir(exist_ok=True)
        (src / "js" / "globe.js").write_text(script, encoding="utf-8", newline="\n")
        for path in [src / "manifest.json", *(src / "locales").glob("*.json")]:
            json.loads(path.read_text(encoding="utf-8"))
        OUT.parent.mkdir(exist_ok=True)
        with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as archive:
            for path in sorted(p for p in src.rglob("*") if p.is_file()):
                archive.write(path, path.relative_to(src).as_posix())
        print(f"{OUT} ({OUT.stat().st_size // 1024} КБ)")
        return 0
    except (OSError, ValueError) as error:
        print(f"Сборка не удалась: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
