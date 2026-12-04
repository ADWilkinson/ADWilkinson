from base64 import b64encode
from itertools import product
from pathlib import Path
import json

root = Path(__file__).resolve().parents[1]
assets = root / json.loads((root / "scripts/voyage.config.json").read_text())["assets"]
font = b64encode((assets / "fonts/JetBrainsMono.woff2").read_bytes()).decode()
license_text = (assets / "fonts/OFL.txt").read_text()
if "SIL OPEN FONT LICENSE" not in license_text:
    raise SystemExit("Missing font license")
for layout, theme in product(("narrow", "wide"), ("dark", "light")):
    drawing = assets / f"voyage-{layout}-{theme}.svg"
    if f"data:font/woff2;base64,{font}" not in drawing.read_text():
        raise SystemExit(f"{drawing.name} does not embed the checked-in font")
